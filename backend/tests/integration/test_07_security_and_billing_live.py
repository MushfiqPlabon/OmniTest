"""Live integration tests for Mailpit email verification, password reset, TOTP 2FA, and billing."""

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


async def _verify_totp_roundtrip(email: str, password: str, headers: dict[str, str]) -> dict[str, str]:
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
    return fresh_headers


@pytest.mark.asyncio
async def test_email_verification_totp_2fa_password_reset_and_demo_billing_live():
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

    fresh_headers = await _verify_totp_roundtrip(unique_email, "FirstPass123!", headers)

    assert (await api("post", "/api/v1/auth/forgot-password", json={"email": unique_email})).status_code == 200
    reset_token = await _fetch_mailpit_token(unique_email, "/reset-password")
    assert (await api("post", "/api/v1/auth/reset-password", json={"token": reset_token, "new_password": "SecondPass123!"})).status_code == 200
    r_relogin = await api("post", "/api/v1/auth/login", json={"email": unique_email, "password": "SecondPass123!"})
    assert r_relogin.status_code == 200
    assert r_relogin.json()["access_token"]

    assert (await api("get", "/api/v1/billing/plans")).status_code == 200
    r_chk = await api("post", "/api/v1/billing/checkout", headers=fresh_headers, json={"plan": "pro", "provider": "demo", "currency": "BDT"})
    assert r_chk.status_code == 201, r_chk.text
    r_done = await api("post", f"/api/v1/billing/demo/complete/{r_chk.json()['payment_id']}", headers=fresh_headers)
    assert r_done.status_code == 200, r_done.text
    assert r_done.json()["subscription"]["plan"] == "pro"
    assert r_done.json()["recent_payments"][0]["status"] == "succeeded"

    r_cancel = await api("post", "/api/v1/billing/cancel", headers=fresh_headers)
    assert r_cancel.status_code == 200, r_cancel.text
    assert r_cancel.json()["plan"] == "free"
