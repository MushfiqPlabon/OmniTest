"""Unit tests for email delivery, opaque verification/reset tokens, password change, and TOTP 2FA."""

from datetime import UTC, datetime, timedelta
from types import SimpleNamespace
from unittest.mock import AsyncMock

import pyotp
import pytest

from app.core.config import settings
from app.core.exceptions import (
    ConflictError,
    ForbiddenError,
    TooManyRequestsError,
    UnauthorizedError,
    ValidationError,
)
from app.core.security import (
    create_access_token,
    extract_user_id_from_token,
    generate_opaque_token,
    hash_opaque_token,
    hash_password_async,
)
from app.core.totp import (
    build_provisioning_uri,
    consume_backup_code,
    decrypt_totp_secret,
    encrypt_totp_secret,
    generate_backup_codes,
    generate_totp_secret,
    hash_backup_codes,
    verify_totp_step,
)
from app.integrations import email as email_mod
from app.modules.auth.mfa_services import TotpMfaService
from app.modules.auth.recovery_services import AccountRecoveryService


def test_totp_crypto_replay_and_backup_codes():
    secret = generate_totp_secret()
    enc = encrypt_totp_secret(secret)
    assert decrypt_totp_secret(enc) == secret
    assert "otpauth://totp/OmniTest:" in build_provisioning_uri(secret, "u@test.com")

    now_ts = 1_700_000_000
    code = pyotp.TOTP(secret).at(now_ts)
    step = verify_totp_step(secret, code, last_step=None, now_ts=now_ts)
    assert step is not None
    assert verify_totp_step(secret, code, last_step=step, now_ts=now_ts) is None
    assert verify_totp_step(secret, "abc", now_ts=now_ts) is None

    raw_token, token_hash = generate_opaque_token()
    assert len(token_hash) == 64
    assert hash_opaque_token(raw_token) == token_hash

    challenge = create_access_token(42, timedelta(minutes=5), scope="2fa_challenge")
    with pytest.raises(UnauthorizedError, match="scope"):
        extract_user_id_from_token(challenge, expected_scope="access")
    assert extract_user_id_from_token(challenge, expected_scope="2fa_challenge") == 42


@pytest.mark.asyncio
async def test_backup_code_single_use_consumption():
    codes = generate_backup_codes(4)
    assert len(codes) == 4
    assert all("-" in c for c in codes)
    hashes = await hash_backup_codes(codes)
    assert await consume_backup_code("", hashes) is None
    assert await consume_backup_code(codes[1], None) is None

    remaining = await consume_backup_code(codes[1].lower(), hashes)
    assert remaining is not None
    assert len(remaining) == 3
    assert await consume_backup_code(codes[1], remaining) is None


@pytest.mark.asyncio
async def test_email_console_and_smtp_transports(monkeypatch):
    monkeypatch.setattr(settings, "EMAIL_PROVIDER", "console")
    await email_mod.send_verification_email("a@test.com", "Alice", "tok123")
    await email_mod.send_password_reset_email("a@test.com", "Alice", "tok456")

    events = []

    def _make_smtp(kind: str):
        class _FakeSmtp:
            def __init__(self, host, port, timeout=15):
                events.append((kind, host, port))

            def __enter__(self):
                return self

            def __exit__(self, *_a):
                return None

            def starttls(self):
                events.append("starttls")

            def login(self, user, _pw):
                events.append(("login", user))

            def send_message(self, msg):
                events.append(("send", msg["To"]))

        return _FakeSmtp

    monkeypatch.setattr(settings, "EMAIL_PROVIDER", "smtp")
    monkeypatch.setattr(email_mod.smtplib, "SMTP", _make_smtp("plain"))
    monkeypatch.setattr(email_mod.smtplib, "SMTP_SSL", _make_smtp("ssl"))

    monkeypatch.setattr(settings, "SMTP_HOST", "smtp.example.com")
    monkeypatch.setattr(settings, "SMTP_PORT", 587)
    monkeypatch.setattr(settings, "SMTP_USE_SSL", False)
    monkeypatch.setattr(settings, "SMTP_USE_TLS", True)
    monkeypatch.setattr(settings, "SMTP_USER", "u@example.com")
    await email_mod.send_email("a@test.com", "Subj", "<p>Hi</p>", "Hi")

    monkeypatch.setattr(settings, "SMTP_PORT", 465)
    monkeypatch.setattr(settings, "SMTP_USE_SSL", True)
    await email_mod.send_email("b@test.com", "Subj", "<p>Hi</p>", "Hi")

    monkeypatch.setattr(settings, "SMTP_USE_SSL", False)
    monkeypatch.setattr(settings, "SMTP_USE_TLS", False)
    monkeypatch.setattr(settings, "SMTP_USER", "")
    await email_mod.send_email("c@test.com", "Subj", "<p>Hi</p>", "Hi")

    assert events == [
        ("plain", "smtp.example.com", 587),
        "starttls",
        ("login", "u@example.com"),
        ("send", "a@test.com"),
        ("ssl", "smtp.example.com", 465),
        ("login", "u@example.com"),
        ("send", "b@test.com"),
        ("plain", "smtp.example.com", 465),
        ("send", "c@test.com"),
    ]

    async def _boom(*_a):
        raise RuntimeError("smtp down")

    await email_mod.deliver_email_safe(_boom, "arg1")


def _fake_user_and_repos(latest_delta: timedelta):
    session = SimpleNamespace(commit=AsyncMock(), rollback=AsyncMock())
    user = SimpleNamespace(
        id=9,
        email="s@test.com",
        full_name="Student",
        role_name="student",
        is_active=True,
        password_hash="old_hash",
        email_verified_at=None,
        email_verified=False,
        totp_enabled=False,
        totp_secret_enc=None,
        totp_last_step=None,
        totp_failed_attempts=0,
        totp_locked_until=None,
        backup_code_hashes=None,
    )
    tok_row = SimpleNamespace(user_id=9, expires_at=datetime.now(UTC) + timedelta(minutes=10), used_at=None)

    async def _upd_pw(_uid: int, new_hash: str) -> None:
        user.password_hash = new_hash

    user_repo = SimpleNamespace(
        session=session,
        get_by_id=AsyncMock(return_value=user),
        get_by_email=AsyncMock(return_value=user),
        get_password_hash=AsyncMock(side_effect=lambda _uid: user.password_hash),
        update_password_hash=AsyncMock(side_effect=_upd_pw),
    )
    token_repo = SimpleNamespace(
        get_by_hash=AsyncMock(return_value=tok_row),
        get_latest_created_at=AsyncMock(return_value=datetime.now(UTC) - latest_delta),
        invalidate_user_tokens=AsyncMock(),
        create_token=AsyncMock(),
    )
    return user, tok_row, user_repo, token_repo


@pytest.mark.asyncio
async def test_recovery_and_change_password_lifecycle():
    user, tok_row, user_repo, token_repo = _fake_user_and_repos(timedelta(seconds=10))
    recovery = AccountRecoveryService(user_repo, token_repo)
    with pytest.raises(TooManyRequestsError):
        await recovery.resend_verification(user)

    token_repo.get_latest_created_at.return_value = datetime.now(UTC) - timedelta(seconds=120)
    await recovery.resend_verification(user)
    assert token_repo.create_token.await_count == 1

    await recovery.verify_email("raw_tok")
    assert user.email_verified_at is not None
    assert tok_row.used_at is not None
    user.email_verified = True
    with pytest.raises(ConflictError):
        await recovery.resend_verification(user)

    await recovery.forgot_password("s@test.com")
    await recovery.reset_password("raw_tok", "NewPass123!")
    assert user.password_hash != "old_hash"

    with pytest.raises(UnauthorizedError):
        await recovery.change_password(user, "WrongCurrent!", "Updated123!")
    await recovery.change_password(user, "NewPass123!", "Updated123!")
    assert user_repo.update_password_hash.await_count == 1

    token_repo.get_by_hash.return_value = None
    with pytest.raises(ValidationError):
        await recovery.verify_email("bad")


@pytest.mark.asyncio
async def test_mfa_setup_lockout_regenerate_and_disable():
    user, _tok_row, user_repo, _token_repo = _fake_user_and_repos(timedelta(minutes=5))
    with pytest.raises(ForbiddenError):
        await TotpMfaService(user_repo).setup_totp(user)

    user.email_verified = True
    user.password_hash = await hash_password_async("Pass123!")
    mfa = TotpMfaService(user_repo)
    setup = await mfa.setup_totp(user)
    confirm = await mfa.confirm_totp(user, pyotp.TOTP(setup.secret).now())
    assert len(confirm.backup_codes) == 8
    assert user.totp_enabled is True

    challenge = create_access_token(9, timedelta(minutes=5), scope="2fa_challenge")
    for _ in range(5):
        with pytest.raises(UnauthorizedError):
            await mfa.verify_2fa_login(challenge, "000000")
    with pytest.raises(TooManyRequestsError):
        await mfa.verify_2fa_login(challenge, confirm.backup_codes[0])

    user.totp_locked_until = None
    user.totp_failed_attempts = 0
    tok = await mfa.verify_2fa_login(challenge, confirm.backup_codes[0])
    assert tok.access_token
    assert len(user.backup_code_hashes) == 7

    # Regenerate backup codes replaces old hashes with 8 fresh ones
    user.totp_last_step = 0
    regen = await mfa.regenerate_backup_codes(user, "Pass123!", pyotp.TOTP(setup.secret).now())
    assert len(regen.backup_codes) == 8
    assert len(user.backup_code_hashes) == 8

    await mfa.disable_totp(user, "Pass123!", regen.backup_codes[0])
    assert user.totp_enabled is False
    assert user.totp_secret_enc is None
