"""Email verification and password reset flows backed by `auth_tokens`."""

from datetime import UTC, datetime, timedelta

from app.core.exceptions import ConflictError, TooManyRequestsError, UnauthorizedError, ValidationError
from app.core.security import (
    generate_opaque_token,
    hash_opaque_token,
    hash_password_async,
    log_security_event,
    verify_password_async,
)
from app.integrations.email import deliver_email_safe, send_password_reset_email, send_verification_email
from app.modules.auth.models import AuthToken, User
from app.modules.auth.repositories import AuthRepository
from app.modules.auth.token_repositories import AuthTokenRepository

_COOLDOWN_SECONDS = 60


class AccountRecoveryService:
    """Handles single-use email verification and password reset tokens."""

    def __init__(self, user_repo: AuthRepository, token_repo: AuthTokenRepository | None = None):
        self.user_repo = user_repo
        self.token_repo = token_repo or AuthTokenRepository(user_repo.session)

    async def _require_token(self, raw_token: str, purpose: str) -> AuthToken:
        row = await self.token_repo.get_by_hash(hash_opaque_token(raw_token), purpose)
        if row is None or row.expires_at < datetime.now(UTC):
            raise ValidationError("Token is invalid or has expired")
        return row

    async def _enforce_cooldown(self, user_id: int, purpose: str) -> None:
        latest = await self.token_repo.get_latest_created_at(user_id, purpose)
        if latest and (datetime.now(UTC) - latest).total_seconds() < _COOLDOWN_SECONDS:
            raise TooManyRequestsError("Please wait 60 seconds before requesting another email.")

    async def verify_email(self, raw_token: str) -> None:
        """Consume an email verification token and mark the user's email verified."""
        tok = await self._require_token(raw_token, "verify_email")
        user = await self.user_repo.get_by_id(tok.user_id)
        if user is None:
            raise ValidationError("Invalid verification token")
        now = datetime.now(UTC)
        user.email_verified_at = user.email_verified_at or now
        tok.used_at = now
        await self.user_repo.session.commit()
        log_security_event("email_verified", user_id=user.id)

    async def resend_verification(self, user: User) -> None:
        """Send a fresh verification email if not already verified and outside cooldown."""
        if user.email_verified:
            raise ConflictError("Email is already verified")
        await self._enforce_cooldown(user.id, "verify_email")
        now = datetime.now(UTC)
        await self.token_repo.invalidate_user_tokens(user.id, "verify_email", now)
        raw_token, token_hash = generate_opaque_token()
        await self.token_repo.create_token(user.id, "verify_email", token_hash, now + timedelta(hours=24))
        await deliver_email_safe(send_verification_email, user.email, user.full_name, raw_token)

    async def forgot_password(self, email: str) -> None:
        """Send a 30-minute reset link silently when the account exists."""
        user = await self.user_repo.get_by_email(email)
        if user is None or not user.is_active:
            return
        latest = await self.token_repo.get_latest_created_at(user.id, "reset_password")
        if latest and (datetime.now(UTC) - latest).total_seconds() < _COOLDOWN_SECONDS:
            return
        now = datetime.now(UTC)
        await self.token_repo.invalidate_user_tokens(user.id, "reset_password", now)
        raw_token, token_hash = generate_opaque_token()
        await self.token_repo.create_token(user.id, "reset_password", token_hash, now + timedelta(minutes=30))
        await deliver_email_safe(send_password_reset_email, user.email, user.full_name, raw_token)
        log_security_event("password_reset_requested", user_id=user.id)

    async def reset_password(self, raw_token: str, new_password: str) -> None:
        """Validate a password reset token and update the user's Argon2id password hash."""
        tok = await self._require_token(raw_token, "reset_password")
        user = await self.user_repo.get_by_id(tok.user_id)
        if user is None:
            raise ValidationError("Invalid reset token")
        user.password_hash = await hash_password_async(new_password)
        tok.used_at = datetime.now(UTC)
        await self.user_repo.session.commit()
        log_security_event("password_reset_completed", user_id=user.id)

    async def change_password(self, user: User, current_password: str, new_password: str) -> None:
        """Verify current password via Argon2id and persist replacement password hash."""
        stored_hash = await self.user_repo.get_password_hash(user.id)
        if not await verify_password_async(current_password, stored_hash):
            raise UnauthorizedError("Current password is incorrect")
        new_hash = await hash_password_async(new_password)
        await self.user_repo.update_password_hash(user.id, new_hash)
        log_security_event("password_changed", user_id=user.id)
