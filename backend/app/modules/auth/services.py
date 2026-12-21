"""Authentication business logic for signup, login, and user profiles."""

from datetime import UTC, datetime, timedelta

from app.core.exceptions import ConflictError, NotFoundError, UnauthorizedError, ValidationError
from app.core.security import (
    create_access_token,
    generate_opaque_token,
    hash_password_async,
    log_security_event,
    verify_password_async,
)
from app.integrations.email import deliver_email_safe, send_verification_email
from app.modules.auth.repositories import AuthRepository
from app.modules.auth.schemas import LoginRequest, LoginResponse, RegisterRequest, TokenResponse, UserResponse
from app.modules.auth.token_repositories import AuthTokenRepository


class AuthService:
    """Coordinates password hashing, JWT creation, verification email, and role checks."""

    def __init__(self, repo: AuthRepository, token_repo: AuthTokenRepository | None = None):
        self.repo = repo
        self._token_repo = token_repo

    async def register(self, req: RegisterRequest) -> TokenResponse:
        """Register a new student account, send a 24h verification email, and issue a Bearer token."""
        role_id, email_taken = await self.repo.get_signup_prereqs(req.email)
        if email_taken:
            raise ConflictError("User with this email already exists")
        if role_id is None:
            raise NotFoundError("Default 'student' role not configured in database")
        await self.repo.release_transaction()

        pw_hash = await hash_password_async(req.password)
        user = await self.repo.create_user(
            email=req.email,
            password_hash=pw_hash,
            full_name=req.full_name,
            role_id=role_id,
        )
        raw_token, token_hash = generate_opaque_token()
        token_repo = self._token_repo or AuthTokenRepository(self.repo.session)
        await token_repo.create_token(user.id, "verify_email", token_hash, datetime.now(UTC) + timedelta(hours=24))
        await deliver_email_safe(send_verification_email, user.email, user.full_name, raw_token)
        log_security_event("user_registered", user_id=user.id)
        return TokenResponse(access_token=create_access_token(user.id), role="student", email=user.email)

    async def login(self, req: LoginRequest) -> LoginResponse:
        """Authenticate password in constant time and return either Bearer JWT or 2FA challenge."""
        creds = await self.repo.get_login_credentials(req.email)
        user_id, email, role_name, is_active, totp_on, stored_hash = creds if creds else (0, "", "student", False, False, None)
        await self.repo.release_transaction()

        is_valid = await verify_password_async(req.password, stored_hash)
        if not user_id or not is_valid:
            log_security_event("login_failed", email=req.email)
            raise UnauthorizedError("Invalid email or password")
        if not is_active:
            log_security_event("login_disabled_account", user_id=user_id)
            raise UnauthorizedError("Account is disabled")
        if totp_on:
            challenge = create_access_token(user_id, expires_delta=timedelta(minutes=5), scope="2fa_challenge")
            return LoginResponse(role=role_name, email=email, requires_2fa=True, challenge_token=challenge)
        return LoginResponse(access_token=create_access_token(user_id), role=role_name, email=email)

    async def get_user_by_id(self, user_id: int) -> UserResponse:
        """Return one public user profile by ID or raise 404."""
        user = await self.repo.get_public_user(user_id)
        if user is None:
            raise NotFoundError(f"User with id {user_id} not found")
        return user

    async def set_user_active(self, user_id: int, is_active: bool, acting_admin_id: int) -> UserResponse:
        """Enable or disable a user account (blocking self-deactivation)."""
        if user_id == acting_admin_id and not is_active:
            raise ValidationError("Cannot deactivate your own admin account")
        updated = await self.repo.set_active_by_id(user_id, is_active)
        if updated is None:
            raise NotFoundError(f"User with id {user_id} not found")
        log_security_event("user_status_changed", target_user_id=user_id, is_active=is_active, admin_id=acting_admin_id)
        return updated
