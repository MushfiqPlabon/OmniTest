"""Authentication business logic for signup, login, and user profiles."""

from app.core.exceptions import ConflictError, NotFoundError, UnauthorizedError, ValidationError
from app.core.security import create_access_token, hash_password_async, log_security_event, verify_password_async
from app.modules.auth.repositories import AuthRepository
from app.modules.auth.schemas import LoginRequest, RegisterRequest, TokenResponse, UserResponse


class AuthService:
    """Coordinates password hashing, JWT creation, and role checks with `AuthRepository`."""

    def __init__(self, repo: AuthRepository):
        self.repo = repo

    def _build_token_response(self, user_id: int, email: str, role_name: str) -> TokenResponse:
        """Sign a minimal JWT (`sub`/`iat`/`exp`) and return role/email in `TokenResponse`."""
        token = create_access_token(subject=user_id)
        return TokenResponse(access_token=token, role=role_name, email=email)

    async def register(self, req: RegisterRequest) -> TokenResponse:
        """Register a new student account, rejecting duplicate emails with HTTP 409 Conflict."""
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
        log_security_event("user_registered", user_id=user.id)
        return self._build_token_response(user.id, user.email, "student")

    async def login(self, req: LoginRequest) -> TokenResponse:
        """Authenticate email + password in constant time and issue a Bearer token."""
        creds = await self.repo.get_login_credentials(req.email)
        user_id, email, role_name, is_active, stored_hash = creds if creds else (0, "", "student", False, None)
        await self.repo.release_transaction()

        is_valid = await verify_password_async(req.password, stored_hash)
        if not user_id or not is_valid:
            log_security_event("login_failed", email=req.email)
            raise UnauthorizedError("Invalid email or password")
        if not is_active:
            log_security_event("login_disabled_account", user_id=user_id)
            raise UnauthorizedError("Account is disabled")
        return self._build_token_response(user_id, email, role_name)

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
