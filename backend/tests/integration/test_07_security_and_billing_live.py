"""Live integration tests for Mailpit email, TOTP 2FA + backup rotation, password reset, CSV export, and billing."""

import os
import re
import secrets
from urllib.parse import unquote

import httpx
import pyotp
import pytest

from tests.integration.helpers import api

pytestmark = pytest.mark.integration
MAILPIT_API = os.getenv("MAILPIT_API_URL", "http://127.0.0.1:8025")


async def _fetch_mailpit_token(recipient: str, path_segment: str) -> str:
    """Fetch latest email sent to `recipient` from Mailpit and extract `?token=` query value."""
    async with httpx.AsyncClient(base_url=MAILPIT_API, timeout=15.0) as client:
        r_list = await client.get("/api/v1/messages", params={"limit": 50})
        assert r_list.status_code == 200, r_list.text
        messages = r_list.json().get("messages", [])
        match_id = next((m["ID"] for m in messages if any(recipient in t.get("Address", "") for t in m.get("To", []))), None)
        assert match_id is not None, f"No email delivered to {recipient} in Mailpit"
        r_msg = await client.get(f"/api/v1/message/{match_id}")
        assert r_msg.status_code == 200, r_msg.text
        text_body = r_msg.json().get("Text", "") + "\n" + r_msg.json().get("HTML", "")
    hit = re.search(rf"{re.escape(path_segment)}\?token=([A-Za-z0-9_\-%.]+)", text_body)
    assert hit is not None, f"Verification/reset token link not found in email for {recipient}"
    return unquote(hit.group(1))


async def _verify_totp_and_password_roundtrip(email: str, password: str, headers: dict[str, str]) -> dict[str, str]:
    r_setup = await api("post", "/api/v1/auth/2fa/setup", headers=headers)
    assert r_setup.status_code == 200, r_setup.text
    secret = r_setup.json()["secret"]
    r_confirm = await api("post", "/api/v1/auth/2fa/confirm", headers=headers, json={"code": pyotp.TOTP(secret).now()})
    assert r_confirm.status_code == 200, r_confirm.text
    backup_codes = r_confirm.json()["backup_codes"]
    assert len(backup_codes) == 8

    r_login = await api("post", "/api/v1/auth/login", json={"email": email, "password": password})
    assert r_login.status_code == 200
    assert r_login.json()["requires_2fa"] is True
    challenge = r_login.json()["challenge_token"]
    assert (await api("get", "/api/v1/auth/me", headers={"Authorization": f"Bearer {challenge}"})).status_code == 401

    r_2fa = await api("post", "/api/v1/auth/2fa/verify", json={"challenge_token": challenge, "code": backup_codes[0]})
    assert r_2fa.status_code == 200, r_2fa.text
    fresh_headers = {"Authorization": f"Bearer {r_2fa.json()['access_token']}"}

    r_dis = await api("post", "/api/v1/auth/2fa/disable", headers=fresh_headers, json={"password": password, "code": backup_codes[1]})
    assert r_dis.status_code == 200, r_dis.text
    assert (await api("post", "/api/v1/auth/change-password", headers=fresh_headers, json={"current_password": password, "new_password": "MidPass123!"})).status_code == 200
    return fresh_headers


async def _verify_billing_and_entitlements(headers: dict[str, str], admin_headers: dict[str, str]) -> None:
    r_plans = await api("get", "/api/v1/billing/plans")
    assert r_plans.status_code == 200
    plans_data = r_plans.json()
    assert [p["id"] for p in plans_data["plans"]] == ["free", "pro", "unlimited"]
    assert "stripe_enabled" in plans_data
    assert "sslcommerz_enabled" in plans_data
    assert "demo_enabled" not in plans_data

    r_me = await api("get", "/api/v1/billing/me", headers=headers)
    assert r_me.status_code == 200
    me_data = r_me.json()
    assert me_data["subscription"]["plan"] == "free"
    assert (me_data["usage"]["chat"]["limit"], me_data["usage"]["essay"]["limit"], me_data["usage"]["quiz_gen"]["limit"]) == (15, 5, 3)

    assert (await api("post", "/api/v1/billing/checkout", headers=headers, json={"plan": "pro", "provider": "demo", "currency": "USD"})).status_code == 422
    assert (await api("post", "/api/v1/billing/checkout", headers=headers, json={"plan": "pro", "provider": "stripe", "currency": "BDT"})).status_code == 422
    assert (await api("post", "/api/v1/billing/checkout", headers=headers, json={"plan": "pro", "provider": "sslcommerz", "currency": "USD"})).status_code == 422
    if not plans_data["stripe_enabled"]:
        assert (await api("post", "/api/v1/billing/checkout", headers=headers, json={"plan": "pro", "provider": "stripe", "currency": "USD"})).status_code == 422

    assert (await api("post", "/api/v1/billing/webhooks/stripe", content=b"{}", headers={"stripe-signature": "t=1,v1=invalid"})).status_code == 422
    r_cb = await api("post", "/api/v1/billing/callbacks/sslcommerz/cancel", data={"tran_id": "t_none"}, follow_redirects=False)
    assert r_cb.status_code == 303
    assert "status=cancel" in r_cb.headers["location"]
    assert (await api("post", "/api/v1/billing/cancel", headers=headers)).status_code == 404

    assert (await api("get", "/api/v1/analytics/me/export", headers=headers)).status_code == 402
    assert (await api("post", "/mcp", headers={**headers, "Accept": "application/json, text/event-stream"}, json={"jsonrpc": "2.0", "id": 1, "method": "initialize", "params": {"protocolVersion": "2024-11-05", "capabilities": {}, "clientInfo": {"name": "test", "version": "1.0"}}})).status_code == 401

    r_csv = await api("get", "/api/v1/analytics/me/export", headers=admin_headers)
    assert r_csv.status_code == 200
    assert "recorded_at" in r_csv.text
    r_mcp = await api("post", "/mcp", headers={**admin_headers, "Accept": "application/json, text/event-stream"}, json={"jsonrpc": "2.0", "id": 1, "method": "initialize", "params": {"protocolVersion": "2024-11-05", "capabilities": {}, "clientInfo": {"name": "test", "version": "1.0"}}})
    assert r_mcp.status_code not in (401, 404)


@pytest.mark.asyncio
async def test_email_verification_totp_2fa_password_reset_and_billing_live(admin_headers: dict[str, str]):
    unique_email = f"saas_{secrets.token_hex(4)}@omnitest.com"
    r_reg = await api(
        "post",
        "/api/v1/auth/register",
        json={"email": unique_email, "password": "FirstPass123!", "full_name": "SaaS Tester"},
    )
    assert r_reg.status_code == 201, r_reg.text
    headers = {"Authorization": f"Bearer {r_reg.json()['access_token']}"}
    assert (await api("get", "/api/v1/auth/me", headers=headers)).json()["email_verified"] is False

    verify_token = await _fetch_mailpit_token(unique_email, "/verify-email")
    assert (await api("post", "/api/v1/auth/verify-email", json={"token": verify_token})).status_code == 200
    assert (await api("get", "/api/v1/auth/me", headers=headers)).json()["email_verified"] is True

    fresh_headers = await _verify_totp_and_password_roundtrip(unique_email, "FirstPass123!", headers)

    assert (await api("post", "/api/v1/auth/forgot-password", json={"email": unique_email})).status_code == 200
    reset_token = await _fetch_mailpit_token(unique_email, "/reset-password")
    assert (await api("post", "/api/v1/auth/reset-password", json={"token": reset_token, "new_password": "SecondPass123!"})).status_code == 200
    r_relogin = await api("post", "/api/v1/auth/login", json={"email": unique_email, "password": "SecondPass123!"})
    assert r_relogin.status_code == 200
    assert r_relogin.json()["access_token"]

    await _verify_billing_and_entitlements(fresh_headers, admin_headers)
