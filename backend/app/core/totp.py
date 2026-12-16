"""Stateless TOTP authenticator and Argon2id single-use backup code helpers."""

import asyncio
import base64
import hashlib
import hmac
import secrets
import time

import pyotp
from cryptography.fernet import Fernet

from app.core.config import settings
from app.core.security import hash_password_async, verify_password_async

_BACKUP_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"
_TOTP_STEP_SECONDS = 30
_TOTP_CODE_LEN = 6


def _fernet() -> Fernet:
    """Derive a deterministic Fernet cipher key from `SECRET_KEY` without extra env vars."""
    digest = hashlib.sha256(f"omnitest-totp:{settings.SECRET_KEY}".encode()).digest()
    return Fernet(base64.urlsafe_b64encode(digest))


def encrypt_totp_secret(secret: str) -> str:
    """Encrypt a Base32 TOTP seed for at-rest storage in PostgreSQL."""
    return _fernet().encrypt(secret.encode()).decode()


def decrypt_totp_secret(ciphertext: str) -> str:
    """Decrypt a stored Fernet-encrypted Base32 TOTP seed."""
    return _fernet().decrypt(ciphertext.encode()).decode()


def generate_totp_secret() -> str:
    """Generate a random RFC 4226/6238 Base32 secret."""
    return pyotp.random_base32()


def build_provisioning_uri(secret: str, email: str) -> str:
    """Build an `otpauth://` URI compatible with Google/Microsoft Authenticator & 1Password."""
    return pyotp.TOTP(secret).provisioning_uri(name=email, issuer_name="OmniTest")


def verify_totp_step(secret: str, code: str, last_step: int | None = None, now_ts: int | None = None) -> int | None:
    """Verify a 6-digit TOTP code (`[-1, 0, +1]` step window) and reject replayed time steps."""
    clean = code.strip().replace(" ", "").replace("-", "")
    if len(clean) != _TOTP_CODE_LEN or not clean.isdigit():
        return None
    ts = int(now_ts if now_ts is not None else time.time())
    base_step = ts // _TOTP_STEP_SECONDS
    totp = pyotp.TOTP(secret)
    for offset in (-1, 0, 1):
        step = base_step + offset
        expected = totp.at(step * _TOTP_STEP_SECONDS)
        if hmac.compare_digest(expected, clean):
            if last_step is not None and step <= last_step:
                return None
            return step
    return None


def generate_backup_codes(count: int = 8) -> list[str]:
    """Generate unambiguous `XXXX-XXXX` single-use recovery codes."""
    return [
        f"{''.join(secrets.choice(_BACKUP_ALPHABET) for _ in range(4))}-"
        f"{''.join(secrets.choice(_BACKUP_ALPHABET) for _ in range(4))}"
        for _ in range(count)
    ]


async def hash_backup_codes(codes: list[str]) -> list[str]:
    """Hash all recovery codes concurrently using Argon2id."""
    return list(await asyncio.gather(*(hash_password_async(c) for c in codes)))


async def consume_backup_code(raw_code: str, stored_hashes: list[str] | None) -> list[str] | None:
    """Consume one matching backup code and return remaining hashes, or `None` if unmatched."""
    if not stored_hashes:
        return None
    normalized = raw_code.strip().upper()
    if not normalized:
        return None
    matches = await asyncio.gather(*(verify_password_async(normalized, h) for h in stored_hashes))
    for idx, matched in enumerate(matches):
        if matched:
            return [h for pos, h in enumerate(stored_hashes) if pos != idx]
    return None
