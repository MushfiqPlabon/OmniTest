"""Stateless TOTP 2FA enrollment, challenge verification, lockout, and disable services."""

from datetime import UTC, datetime, timedelta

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
    log_security_event,
    verify_password_async,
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
from app.modules.auth.models import User
from app.modules.auth.repositories import AuthRepository
from app.modules.auth.schemas import TokenResponse, TotpConfirmResponse, TotpSetupResponse

_MAX_TOTP_ATTEMPTS = 5
_LOCK_MINUTES = 15


class TotpMfaService:
    """Coordinates TOTP secret setup, confirmation, login challenges, and disable."""

    def __init__(self, user_repo: AuthRepository):
        self.user_repo = user_repo

    async def setup_totp(self, user: User) -> TotpSetupResponse:
        """Generate an encrypted TOTP secret for a verified account (`totp_enabled` stays False)."""
        if not user.email_verified:
            raise ForbiddenError("Verify your email before enabling 2FA")
        if user.totp_enabled:
            raise ConflictError("Two-factor authentication is already enabled")
        secret = generate_totp_secret()
        user.totp_secret_enc = encrypt_totp_secret(secret)
        await self.user_repo.session.commit()
        return TotpSetupResponse(secret=secret, otpauth_uri=build_provisioning_uri(secret, user.email))

    async def confirm_totp(self, user: User, code: str) -> TotpConfirmResponse:
        """Verify first authenticator code, activate 2FA, and return 8 one-time backup codes."""
        if user.totp_enabled or not user.totp_secret_enc:
            raise ValidationError("Start 2FA setup before confirming")
        step = verify_totp_step(decrypt_totp_secret(user.totp_secret_enc), code)
        if step is None:
            raise ValidationError("Invalid authenticator verification code")
        plain_codes = generate_backup_codes(8)
        user.backup_code_hashes = await hash_backup_codes(plain_codes)
        user.totp_enabled = True
        user.totp_last_step = step
        user.totp_failed_attempts = 0
        user.totp_locked_until = None
        await self.user_repo.session.commit()
        log_security_event("totp_enabled", user_id=user.id)
        return TotpConfirmResponse(backup_codes=plain_codes)

    async def _verify_second_factor(self, user: User, code: str) -> None:
        now = datetime.now(UTC)
        if user.totp_locked_until and user.totp_locked_until > now:
            raise TooManyRequestsError("Too many invalid 2FA codes. Try again in 15 minutes.")
        if user.totp_secret_enc:
            secret = decrypt_totp_secret(user.totp_secret_enc)
            if (step := verify_totp_step(secret, code, user.totp_last_step)) is not None:
                user.totp_last_step = step
                user.totp_failed_attempts = 0
                user.totp_locked_until = None
                return
        if (remaining := await consume_backup_code(code, user.backup_code_hashes)) is not None:
            user.backup_code_hashes = remaining
            user.totp_failed_attempts = 0
            user.totp_locked_until = None
            return
        user.totp_failed_attempts += 1
        if user.totp_failed_attempts >= _MAX_TOTP_ATTEMPTS:
            user.totp_locked_until = now + timedelta(minutes=_LOCK_MINUTES)
        await self.user_repo.session.commit()
        raise UnauthorizedError("Invalid 2FA verification or backup code")

    async def verify_2fa_login(self, challenge_token: str, code: str) -> TokenResponse:
        """Exchange a `2fa_challenge` JWT plus TOTP/backup code for a full access JWT."""
        user_id = extract_user_id_from_token(challenge_token, expected_scope="2fa_challenge")
        user = await self.user_repo.get_by_id(user_id)
        if user is None or not user.is_active or not user.totp_enabled:
            raise UnauthorizedError("Invalid 2FA session")
        await self._verify_second_factor(user, code)
        await self.user_repo.session.commit()
        log_security_event("login_2fa_verified", user_id=user.id)
        return TokenResponse(access_token=create_access_token(user.id), role=user.role_name, email=user.email)

    async def disable_totp(self, user: User, password: str, code: str) -> None:
        """Disable 2FA after verifying both account password and an active TOTP/backup code."""
        if not user.totp_enabled:
            raise ValidationError("Two-factor authentication is not enabled")
        stored_hash = await self.user_repo.get_password_hash(user.id)
        if not await verify_password_async(password, stored_hash):
            raise UnauthorizedError("Invalid account password")
        await self._verify_second_factor(user, code)
        full_user = user
        full_user.totp_enabled = False
        full_user.totp_secret_enc = None
        full_user.totp_last_step = None
        full_user.backup_code_hashes = None
        await self.user_repo.session.commit()
        log_security_event("totp_disabled", user_id=full_user.id)

    async def regenerate_backup_codes(self, user: User, password: str, code: str) -> TotpConfirmResponse:
        """Rotate 8 Argon2id recovery codes after confirming password and live TOTP code."""
        if not user.totp_enabled or not user.totp_secret_enc:
            raise ValidationError("Enable two-factor authentication before regenerating backup codes")
        stored_hash = await self.user_repo.get_password_hash(user.id)
        if not await verify_password_async(password, stored_hash):
            raise UnauthorizedError("Invalid account password")
        step = verify_totp_step(decrypt_totp_secret(user.totp_secret_enc), code, user.totp_last_step)
        if step is None:
            raise UnauthorizedError("Invalid 6-digit authenticator code")
        plain_codes = generate_backup_codes(8)
        user.totp_last_step = step
        user.backup_code_hashes = await hash_backup_codes(plain_codes)
        await self.user_repo.session.commit()
        log_security_event("totp_backup_codes_regenerated", user_id=user.id)
        return TotpConfirmResponse(backup_codes=plain_codes)
