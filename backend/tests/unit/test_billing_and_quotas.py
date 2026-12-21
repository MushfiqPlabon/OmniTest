"""Unit tests for 3-tier pricing, Stripe/SSLCommerz webhooks, CSV export, and daily quotas."""

import hashlib
import hmac
import json
import time
from types import SimpleNamespace
from unittest.mock import AsyncMock

import pytest
from httpx import ASGITransport, AsyncClient

from app.core.config import settings
from app.core.exceptions import PaymentRequiredError, ValidationError
from app.main import app
from app.modules.analytics.controllers import get_analytics_repo
from app.modules.auth.dependencies import get_current_user
from app.modules.billing import sslcommerz_gateway, stripe_gateway
from app.modules.billing.controllers import get_billing_service, get_webhook_service
from app.modules.billing.plans import PLAN_CATALOG
from app.modules.billing.schemas import CheckoutRequest
from app.modules.billing.services import BillingService
from app.modules.billing.webhook_services import BillingWebhookService


def _stripe_sig(payload: bytes, secret: str) -> str:
    ts = str(int(time.time()))
    digest = hmac.new(secret.encode(), f"{ts}.".encode() + payload, hashlib.sha256).hexdigest()
    return f"t={ts},v1={digest}"


def _stripe_event_bytes(event_id: str, event_type: str, obj: dict[str, object]) -> bytes:
    return json.dumps({"id": event_id, "object": "event", "type": event_type, "data": {"object": obj}}).encode()


@pytest.mark.asyncio
async def test_stripe_gateway_checkout_session_cancel_portal_and_hmac(monkeypatch):
    monkeypatch.setattr(settings, "STRIPE_SECRET_KEY", "sk_test_mock")
    monkeypatch.setattr(settings, "STRIPE_WEBHOOK_SECRET", "whsec_unit_test_secret")

    fake_client = SimpleNamespace(
        v1=SimpleNamespace(
            checkout=SimpleNamespace(
                sessions=SimpleNamespace(
                    create_async=AsyncMock(return_value=SimpleNamespace(url="https://checkout.stripe.test/1", id="cs_test_1")),
                    retrieve_async=AsyncMock(return_value=SimpleNamespace(id="cs_test_1", client_reference_id="5", payment_status="paid", customer="cus_1", subscription="sub_1")),
                )
            ),
            subscriptions=SimpleNamespace(cancel_async=AsyncMock()),
            billing_portal=SimpleNamespace(
                sessions=SimpleNamespace(create_async=AsyncMock(return_value=SimpleNamespace(url="https://billing.stripe.test/portal")))
            ),
        )
    )
    monkeypatch.setattr(stripe_gateway, "_stripe_client", lambda _k: fake_client)

    user = SimpleNamespace(id=5, email="u@test.com", full_name="Student")
    url, sid = await stripe_gateway.create_checkout_session(user, PLAN_CATALOG["unlimited"], "tran_1")
    assert url.endswith("/1")
    assert sid == "cs_test_1"
    retrieved = await stripe_gateway.retrieve_checkout_session("cs_test_1")
    assert retrieved.payment_status == "paid"
    await stripe_gateway.cancel_subscription("sub_1")
    assert fake_client.v1.subscriptions.cancel_async.await_count == 1
    assert (await stripe_gateway.create_portal_session("cus_123")).endswith("/portal")

    body = _stripe_event_bytes("evt_1", "checkout.session.completed", {"id": "cs_1"})
    evt = stripe_gateway.verify_webhook_event(body, _stripe_sig(body, "whsec_unit_test_secret"))
    assert evt.id == "evt_1"

    with pytest.raises(ValidationError, match="Invalid Stripe webhook signature"):
        stripe_gateway.verify_webhook_event(body, "t=1,v1=deadbeef")


@pytest.mark.asyncio
async def test_sslcommerz_initiate_and_amount_tamper_guard(monkeypatch):
    monkeypatch.setattr(settings, "SSLCOMMERZ_STORE_ID", "demo_store")
    monkeypatch.setattr(settings, "SSLCOMMERZ_STORE_PASS", "demo_pass")
    monkeypatch.setattr(settings, "SSLCOMMERZ_SANDBOX", True)

    def _client_factory(response_data):
        class _Client:
            async def __aenter__(self):
                return self

            async def __aexit__(self, *_a):
                return None

            async def post(self, *_a, **_kw):
                return SimpleNamespace(raise_for_status=lambda: None, json=lambda: response_data)

            async def get(self, *_a, **_kw):
                return SimpleNamespace(raise_for_status=lambda: None, json=lambda: response_data)

        return _Client()

    user = SimpleNamespace(email="u@test.com", full_name="Rahim")
    monkeypatch.setattr(
        sslcommerz_gateway.httpx,
        "AsyncClient",
        lambda **_kw: _client_factory({"status": "SUCCESS", "GatewayPageURL": "https://sandbox.sslcommerz.com/pay/123"}),
    )
    url = await sslcommerz_gateway.initiate_session(user, PLAN_CATALOG["pro"], "tran_1")
    assert url.endswith("/123")

    monkeypatch.setattr(
        sslcommerz_gateway.httpx,
        "AsyncClient",
        lambda **_kw: _client_factory({"status": "VALID", "tran_id": "tran_1", "currency_type": "BDT", "amount": "990.00"}),
    )
    assert await sslcommerz_gateway.validate_order("val_1", "tran_1", 99000, "BDT") is True

    monkeypatch.setattr(
        sslcommerz_gateway.httpx,
        "AsyncClient",
        lambda **_kw: _client_factory({"status": "VALID", "tran_id": "tran_1", "currency_type": "BDT", "amount": "1.00"}),
    )
    assert await sslcommerz_gateway.validate_order("val_1", "tran_1", 99000, "BDT") is False


def _billing_repo_mock():
    payment = SimpleNamespace(
        id=77, user_id=5, provider="stripe", plan="pro", provider_ref="ref_1",
        amount_minor=900, currency="USD", status="pending", created_at="2026-12-16T00:00:00Z",
    )
    sub_row = SimpleNamespace(
        user_id=5, plan="pro", status="active", provider="stripe",
        provider_customer_id="cus_1", provider_subscription_id="sub_1",
        current_period_end=None, cancel_at_period_end=False,
    )
    repo = SimpleNamespace(
        session=SimpleNamespace(commit=AsyncMock(), rollback=AsyncMock()),
        get_plan_and_daily_usage=AsyncMock(return_value=("free", 15, 1, 0)),
        get_subscription=AsyncMock(return_value=None),
        get_subscription_by_customer=AsyncMock(return_value=sub_row),
        upsert_subscription=AsyncMock(return_value=sub_row),
        save_payment=AsyncMock(return_value=payment),
        get_payment_by_id_or_ref=AsyncMock(return_value=payment),
        get_payment_by_ref=AsyncMock(return_value=payment),
        list_recent_payments=AsyncMock(return_value=[]),
        record_webhook_once=AsyncMock(return_value=True),
    )
    return repo, payment, sub_row


@pytest.mark.asyncio
async def test_three_tier_quotas_and_checkout(monkeypatch):
    student = SimpleNamespace(id=5, email="s@test.com", full_name="Student", is_admin=False)
    admin = SimpleNamespace(id=1, email="a@test.com", full_name="Admin", is_admin=True)
    repo, _, _ = _billing_repo_mock()

    svc = BillingService(repo)
    assert [p.id for p in svc.get_catalog().plans] == ["free", "pro", "unlimited"]

    with pytest.raises(PaymentRequiredError, match="Starter Free"):
        await svc.enforce_quota(student, "chat")
    repo.get_plan_and_daily_usage.return_value = ("pro", 100, 1, 0)
    with pytest.raises(PaymentRequiredError, match="Student Pro"):
        await svc.enforce_quota(student, "chat")
    repo.get_plan_and_daily_usage.return_value = ("unlimited", 500, 100, 50)
    await svc.enforce_quota(student, "chat")
    await svc.enforce_quota(admin, "chat")

    with pytest.raises(ValidationError, match="USD"):
        await svc.create_checkout(student, CheckoutRequest(plan="pro", provider="stripe", currency="BDT"))
    with pytest.raises(ValidationError, match="BDT"):
        await svc.create_checkout(student, CheckoutRequest(plan="pro", provider="sslcommerz", currency="USD"))

    monkeypatch.setattr(stripe_gateway, "create_checkout_session", AsyncMock(return_value=("https://checkout.stripe.test/s", "cs_live_1")))
    monkeypatch.setattr(sslcommerz_gateway, "initiate_session", AsyncMock(return_value="https://sandbox.sslcommerz.com/pay/s"))
    assert (await svc.create_checkout(student, CheckoutRequest(plan="unlimited", provider="stripe", currency="USD"))).provider_ref == "cs_live_1"
    assert (await svc.create_checkout(student, CheckoutRequest(plan="pro", provider="sslcommerz", currency="BDT"))).checkout_url.endswith("/s")


@pytest.mark.asyncio
async def test_billing_webhooks_sslcommerz_and_cancel(monkeypatch):
    monkeypatch.setattr(settings, "STRIPE_WEBHOOK_SECRET", "whsec_unit")
    student = SimpleNamespace(id=5, email="s@test.com", full_name="Student", is_admin=False)
    repo, payment, sub_row = _billing_repo_mock()
    svc = BillingService(repo)
    wh = BillingWebhookService(repo)
    payment.plan = "unlimited"
    repo.get_plan_and_daily_usage.return_value = ("unlimited", 0, 0, 0)
    repo.get_subscription.return_value = sub_row
    monkeypatch.setattr(stripe_gateway, "retrieve_checkout_session", AsyncMock(return_value=SimpleNamespace(client_reference_id="5", payment_status="paid", customer="cus_1", subscription="sub_1")))
    assert (await wh.verify_stripe_session(student, "cs_live_1")).subscription.plan == "unlimited"
    assert payment.status == "succeeded"

    for ev_id, ev_type, obj in [
        ("evt_chk", "checkout.session.completed", {"id": "cs_live_1", "customer": "cus_1", "subscription": "sub_1"}),
        ("evt_up", "customer.subscription.updated", {"customer": "cus_1", "status": "active", "cancel_at_period_end": True}),
        ("evt_paid", "invoice.paid", {"customer": "cus_1"}),
        ("evt_fail", "invoice.payment_failed", {"customer": "cus_1"}),
        ("evt_del", "customer.subscription.deleted", {"customer": "cus_1"}),
    ]:
        raw = _stripe_event_bytes(ev_id, ev_type, obj)
        await wh.handle_stripe_webhook(raw, _stripe_sig(raw, "whsec_unit"))

    monkeypatch.setattr(sslcommerz_gateway, "validate_order", AsyncMock(return_value=True))
    assert await wh.handle_sslcommerz_validation("tran_1", "val_1", "success") is True
    assert await wh.handle_sslcommerz_validation("tran_1", "val_1", "fail") is False

    cancel_remote = AsyncMock()
    monkeypatch.setattr(stripe_gateway, "cancel_subscription", cancel_remote)
    repo.get_subscription.return_value = sub_row
    await svc.cancel_subscription(student)
    assert cancel_remote.await_count == 1


@pytest.mark.asyncio
async def test_analytics_csv_export_and_billing_http_contracts():
    fake_free = SimpleNamespace(
        id=5, email="s@test.com", full_name="Student", role=SimpleNamespace(name="student"),
        is_admin=False, is_active=True, active_plan="free",
    )
    fake_unlim = SimpleNamespace(
        id=5, email="s@test.com", full_name="Student", role=SimpleNamespace(name="student"),
        is_admin=False, is_active=True, active_plan="unlimited",
    )

    class _FakeBilling:
        def get_catalog(self):
            return {"plans": [], "stripe_enabled": False, "sslcommerz_enabled": False}

    class _FakeWebhook:
        async def handle_sslcommerz_validation(self, _tran_id, _val_id, _outcome):
            return False

    fake_analytics = SimpleNamespace(get_progress_export_rows=AsyncMock(return_value=[("quiz", "math", "Algebra", 9, 10, "2026-12-16T00:00:00Z")]))
    app.dependency_overrides[get_billing_service] = lambda: _FakeBilling()
    app.dependency_overrides[get_webhook_service] = lambda: _FakeWebhook()
    app.dependency_overrides[get_analytics_repo] = lambda: fake_analytics
    try:
        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
            app.dependency_overrides[get_current_user] = lambda: fake_free
            assert (await client.get("/api/v1/analytics/me/export")).status_code == 402

            app.dependency_overrides[get_current_user] = lambda: fake_unlim
            r_csv = await client.get("/api/v1/analytics/me/export")
            assert r_csv.status_code == 200
            assert "Algebra" in r_csv.text

            r_cb = await client.post("/api/v1/billing/callbacks/sslcommerz/cancel", data={"tran_id": "t1"}, follow_redirects=False)
            assert r_cb.status_code == 303
            assert "status=cancel" in r_cb.headers["location"]
    finally:
        app.dependency_overrides.clear()
