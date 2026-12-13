"""Password hashing (Argon2id) and JWT authentication utilities.

Security properties:
- `verify_password_async` runs Argon2id against a lazily cached dummy hash when
  the account does not exist, preventing timing-based email enumeration.
- `validate_password_byte_length` caps passwords at 72 UTF-8 bytes to block hashing DoS.
- `extract_user_id_from_token` provides one shared JWT decode path for REST and MCP.
"""

import asyncio
from collections.abc import Mapping
from datetime import UTC, datetime, timedelta
from functools import lru_cache

import jwt
from pwdlib import PasswordHash
from pydantic import JsonValue

from app.core.config import settings
from app.core.exceptions import UnauthorizedError
from app.core.schemas import JsonDict

_password_hash = PasswordHash.recommended()


@lru_cache(maxsize=1)
def _get_dummy_hash() -> str:
    """Compute a dummy Argon2id hash lazily so CLI imports avoid CPU startup cost."""
    return _password_hash.hash("omnitest-dummy-timing-guard")


def validate_password_byte_length(password: str) -> str:
    """Enforce a 72 UTF-8 byte ceiling on passwords so hashing cannot be DoS-abused."""
    if len(password.encode("utf-8")) > 72:
        raise ValueError("Password must be at most 72 bytes in UTF-8")
    return password


def hash_password(password: str) -> str:
    """Hash a plaintext password using Argon2id."""
    return _password_hash.hash(password)


def verify_password(plain_password: str, hashed_password: str) -> bool:
    """Verify a plaintext password against an Argon2id hash."""
    try:
        return _password_hash.verify(plain_password, hashed_password)
    except Exception:
        return False


async def hash_password_async(password: str) -> str:
    """Hash a password off the asyncio event loop."""
    return await asyncio.to_thread(hash_password, password)


def _verify_or_dummy(plain_password: str, hashed_password: str | None) -> bool:
    """Run Argon2id verification synchronously against the real or cached dummy hash."""
    target_hash = hashed_password if hashed_password is not None else _get_dummy_hash()
    verified = verify_password(plain_password, target_hash)
    return hashed_password is not None and verified


async def verify_password_async(plain_password: str, hashed_password: str | None) -> bool:
    """Verify a password off the event loop in constant time even when user is missing."""
    return await asyncio.to_thread(_verify_or_dummy, plain_password, hashed_password)


def create_access_token(
    subject: str | int,
    extra_claims: Mapping[str, JsonValue] | None = None,
    expires_delta: timedelta | None = None,
) -> str:
    """Create a signed JWT access token with an expiration timestamp."""
    now = datetime.now(UTC)
    delta = expires_delta or timedelta(minutes=settings.ACCESS_TOKEN_EXPIRE_MINUTES)
    expire = now + delta

    to_encode: JsonDict = {
        **(extra_claims or {}),
        "sub": str(subject),
        "iat": int(now.timestamp()),
        "exp": int(expire.timestamp()),
    }

    return jwt.encode(to_encode, settings.SECRET_KEY, algorithm=settings.ALGORITHM)


def decode_access_token(token: str) -> JsonDict:
    """Decode and validate a JWT access token, raising UnauthorizedError on failure."""
    try:
        return jwt.decode(
            token,
            settings.SECRET_KEY,
            algorithms=[settings.ALGORITHM],
            options={"require": ["exp", "sub"]},
        )
    except jwt.ExpiredSignatureError:
        raise UnauthorizedError("Token has expired") from None
    except jwt.InvalidTokenError:
        raise UnauthorizedError("Invalid token") from None


def extract_user_id_from_token(token: str) -> int:
    """Decode a JWT and parse its numeric `sub` user ID, raising `UnauthorizedError` if invalid."""
    payload = decode_access_token(token)
    user_id_raw = payload.get("sub")
    if not isinstance(user_id_raw, str) or not user_id_raw:
        raise UnauthorizedError("Invalid token payload")
    try:
        return int(user_id_raw)
    except ValueError:
        raise UnauthorizedError("Invalid token subject") from None
