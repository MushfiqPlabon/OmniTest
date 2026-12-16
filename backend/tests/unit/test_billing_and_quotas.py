"""Unit tests for Stripe, SSLCommerz, Demo billing, webhooks, and 402 daily quotas."""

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


@pytest.mark.asyncio
async def test_stripe_gateway_checkout_portal_and_hmac(monkeypatch):
    monkeypatch.setattr(settings, "STRIPE_SECRET_KEY", "sk_test_mock")
    monkeypatch.setattr(settings, "STRIPE_WEBHOOK_SECRET", "whsec_unit_test_secret")

    fake_client = SimpleNamespace(
        v1=SimpleNamespace(
            checkout=SimpleNamespace(
                sessions=SimpleNamespace(
                    create_async=AsyncMock(return_value=SimpleNamespace(url="https://checkout.stripe.test/1", id="cs_test_1"))
                )
            ),
            billing_portal=SimpleNamespace(
                sessions=SimpleNamespace(create_async=AsyncMock(return_value=SimpleNamespace(url="https://billing.stripe.test/portal")))
            ),
        )
    )
    monkeypatch.setattr(stripe_gateway, "_stripe_client", lambda _k: fake_client)

    user = SimpleNamespace(id=5, email="u@test.com", full_name="Student")
    url, sid = await stripe_gateway.create_checkout_session(user, PLAN_CATALOG["pro"], "tran_1")
    assert url.endswith("/1")
    assert sid == "cs_test_1"
    portal = await stripe_gateway.create_portal_session("cus_123")
    assert portal.endswith("/portal")

    body = json.dumps({"id": "evt_1", "object": "event", "type": "checkout.session.completed", "data": {"object": {"id": "cs_1"}}}).encode()
    evt = stripe_gateway.verify_webhook_event(body, _stripe_sig(body, "whsec_unit_test_secret"))
    assert evt.id == "evt_1"

    with pytest.raises(ValidationError, match="Invalid Stripe webhook signature"):
        stripe_gateway.verify_webhook_event(body, "t=1,v1=deadbeef")


@pytest.mark.asyncio
async def test_sslcommerz_initiate_and_amount_tamper_guard(monkeypatch):
    monkeypatch.setattr(settings, "SSLCOMMERZ_STORE_ID", "demo_store")
    monkeypatch.setattr(settings, "SSLCOMMERZ_STORE_PASS", "demo_pass")
    monkeypatch.setattr(settings, "SSLCOMMERZ_SANDBOX", True)

    class _FakeResp:
        def __init__(self, data):
            self._data = data

        def raise_for_status(self):
            return None

        def json(self):
            return self._data

    def _client_factory(response_data):
        class _Client:
            async def __aenter__(self):
                return self

            async def __aexit__(self, *_a):
                return None

            async def post(self, *_a, **_kw):
                return _FakeResp(response_data)

            async def get(self, *_a, **_kw):
                return _FakeResp(response_data)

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
        id=77,
        user_id=5,
        provider="demo",
        plan="pro",
        provider_ref="ref_1",
        amount_minor=900,
        currency="USD",
        status="pending",
        created_at="2026-12-16T00:00:00Z",
    )
    sub_row = SimpleNamespace(
        plan="pro",
        status="active",
        provider="demo",
        provider_customer_id="cus_1",
        current_period_end=None,
        cancel_at_period_end=False,
    )
    repo = SimpleNamespace(
        session=SimpleNamespace(commit=AsyncMock(), rollback=AsyncMock()),
        get_plan_and_daily_usage=AsyncMock(return_value=("free", 15, 1, 0)),
        get_subscription=AsyncMock(return_value=None),
        get_subscription_by_customer=AsyncMock(return_value=SimpleNamespace(user_id=5, plan="pro")),
        upsert_subscription=AsyncMock(return_value=sub_row),
        save_payment=AsyncMock(return_value=payment),
        get_payment_by_id=AsyncMock(return_value=payment),
        get_payment_by_ref=AsyncMock(return_value=payment),
        list_recent_payments=AsyncMock(return_value=[]),
        record_webhook_once=AsyncMock(return_value=True),
    )
    return repo, payment, sub_row


@pytest.mark.asyncio
async def test_quotas_checkout_webhooks_and_demo_lifecycle(monkeypatch):
    monkeypatch.setattr(settings, "ENABLE_DEMO_BILLING", True)
    monkeypatch.setattr(settings, "STRIPE_WEBHOOK_SECRET", "whsec_unit")
    student = SimpleNamespace(id=5, email="s@test.com", full_name="Student", is_admin=False)
    admin = SimpleNamespace(id=1, email="a@test.com", full_name="Admin", is_admin=True)
    repo, payment, sub_row = _billing_repo_mock()

    svc = BillingService(repo)
    assert len(svc.get_catalog().plans) == 3

    with pytest.raises(PaymentRequiredError, match="Daily free limit reached"):
        await svc.enforce_quota(student, "chat")
    await svc.enforce_quota(student, "essay")
    await svc.enforce_quota(admin, "chat")

    repo.get_plan_and_daily_usage.return_value = ("pro", 500, 100, 50)
    await svc.enforce_quota(student, "chat")

    with pytest.raises(ValidationError, match="USD"):
        await svc.create_checkout(student, CheckoutRequest(plan="pro", provider="stripe", currency="BDT"))

    chk = await svc.create_checkout(student, CheckoutRequest(plan="pro", provider="demo", currency="USD"))
    assert chk.payment_id == 77

    wh = BillingWebhookService(repo)
    summary = await wh.complete_demo_payment(student, 77)
    assert summary.subscription.plan == "pro"
    assert payment.status == "succeeded"

    body = json.dumps(
        {
            "id": "evt_dup",
            "object": "event",
            "type": "checkout.session.completed",
            "data": {"object": {"id": "ref_1", "customer": "cus_1", "subscription": "sub_1"}},
        }
    ).encode()
    repo.record_webhook_once.return_value = False
    await wh.handle_stripe_webhook(body, _stripe_sig(body, "whsec_unit"))
    repo.upsert_subscription.reset_mock()
    repo.record_webhook_once.return_value = True
    await wh.handle_stripe_webhook(body, _stripe_sig(body, "whsec_unit"))
    assert repo.upsert_subscription.await_count == 1

    monkeypatch.setattr(sslcommerz_gateway, "validate_order", AsyncMock(return_value=True))
    assert await wh.handle_sslcommerz_validation("ref_1", "val_ok", "success") is True

    repo.get_subscription.return_value = sub_row
    canceled = await svc.cancel_subscription(student)
    assert canceled is not None


@pytest.mark.asyncio
async def test_billing_http_endpoints_contract():
    fake_user = SimpleNamespace(
        id=5, email="s@test.com", full_name="Student", role=SimpleNamespace(name="student"), is_admin=False, is_active=True
    )

    class _FakeBilling:
        def get_catalog(self):
            return {"plans": [], "stripe_enabled": False, "sslcommerz_enabled": False, "demo_enabled": True}

    class _FakeWebhook:
        async def handle_sslcommerz_validation(self, _tran_id, _val_id, _outcome):
            return False

    app.dependency_overrides[get_current_user] = lambda: fake_user
    app.dependency_overrides[get_billing_service] = lambda: _FakeBilling()
    app.dependency_overrides[get_webhook_service] = lambda: _FakeWebhook()
    try:
        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
            r_plans = await client.get("/api/v1/billing/plans")
            assert r_plans.status_code == 200
            assert r_plans.json()["demo_enabled"] is True
            r_cb = await client.post("/api/v1/billing/callbacks/sslcommerz/cancel", data={"tran_id": "t1"}, follow_redirects=False)
            assert r_cb.status_code == 303
            assert "status=cancel" in r_cb.headers["location"]
    finally:
        app.dependency_overrides.clear()
