"""Password hashing (Argon2id), JWT authentication, opaque tokens, and security audit logging."""

import asyncio
import hashlib
import logging
import secrets
from datetime import UTC, datetime, timedelta
from functools import lru_cache
from typing import Literal

import jwt
from pwdlib import PasswordHash
from pwdlib.exceptions import PwdlibError
from pydantic import JsonValue

from app.core.config import settings
from app.core.exceptions import UnauthorizedError
from app.core.schemas import JsonDict

_password_hash = PasswordHash.recommended()
audit_log = logging.getLogger("omnitest.audit")


def log_security_event(event: str, **fields: object) -> None:
    """Emit structured security audit events without logging credentials or tokens."""
    pairs = " ".join(f"{k}={v!r}" for k, v in fields.items())
    audit_log.info("SECURITY_EVENT event=%s %s", event, pairs)


@lru_cache(maxsize=1)
def _get_dummy_hash() -> str:
    """Compute a dummy Argon2id hash lazily so CLI imports avoid CPU startup cost."""
    return _password_hash.hash("omnitest-dummy-timing-guard")


async def hash_password_async(password: str) -> str:
    """Hash a plaintext password using Argon2id off the asyncio event loop."""
    return await asyncio.to_thread(_password_hash.hash, password)


def _verify_or_dummy(plain_password: str, hashed_password: str | None) -> bool:
    """Run Argon2id verification synchronously against the real or cached dummy hash."""
    target_hash = hashed_password if hashed_password is not None else _get_dummy_hash()
    try:
        verified = _password_hash.verify(plain_password, target_hash)
    except PwdlibError:
        verified = False
    return hashed_password is not None and verified


async def verify_password_async(plain_password: str, hashed_password: str | None) -> bool:
    """Verify a password off the event loop in constant time even when user is missing."""
    return await asyncio.to_thread(_verify_or_dummy, plain_password, hashed_password)


def hash_opaque_token(raw_token: str) -> str:
    """Return a SHA-256 hex digest for storing one-time email/reset tokens safely."""
    return hashlib.sha256(raw_token.encode("utf-8")).hexdigest()


def generate_opaque_token() -> tuple[str, str]:
    """Generate `(raw_urlsafe_token, sha256_hex_digest)` for email links."""
    raw = secrets.token_urlsafe(32)
    return raw, hash_opaque_token(raw)


def create_access_token(
    subject: str | int,
    expires_delta: timedelta | None = None,
    scope: Literal["access", "2fa_challenge"] = "access",
) -> str:
    """Create a signed JWT token with `sub`, `scope`, `iat`, and `exp` claims."""
    now = datetime.now(UTC)
    expire = now + (expires_delta or timedelta(minutes=settings.ACCESS_TOKEN_EXPIRE_MINUTES))
    to_encode: dict[str, JsonValue | datetime] = {"sub": str(subject), "scope": scope, "iat": now, "exp": expire}
    return jwt.encode(to_encode, settings.SECRET_KEY, algorithm=settings.ALGORITHM)


def decode_access_token(token: str, expected_scope: str = "access") -> JsonDict:
    """Decode, validate, and verify scope on a JWT token."""
    try:
        payload = jwt.decode(
            token,
            settings.SECRET_KEY,
            algorithms=[settings.ALGORITHM],
            options={"require": ["exp", "sub"]},
        )
    except jwt.ExpiredSignatureError:
        raise UnauthorizedError("Token has expired") from None
    except jwt.InvalidTokenError:
        raise UnauthorizedError("Invalid token") from None
    if payload.get("scope", "access") != expected_scope:
        raise UnauthorizedError("Invalid token scope")
    return payload


def extract_user_id_from_token(token: str, expected_scope: str = "access") -> int:
    """Decode a JWT and parse its numeric `sub` user ID, raising `UnauthorizedError` if invalid."""
    payload = decode_access_token(token, expected_scope=expected_scope)
    user_id_raw = payload.get("sub")
    if not isinstance(user_id_raw, str) or not user_id_raw:
        raise UnauthorizedError("Invalid token payload")
    try:
        return int(user_id_raw)
    except ValueError:
        raise UnauthorizedError("Invalid token subject") from None
