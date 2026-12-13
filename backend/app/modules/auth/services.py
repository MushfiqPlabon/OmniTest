"""Authentication business logic for signup, login, and user profiles."""

from app.core.constants import DEFAULT_HISTORY_LIMIT
from app.core.exceptions import ConflictError, NotFoundError, UnauthorizedError, ValidationError
from app.core.security import create_access_token, hash_password_async, verify_password_async
from app.modules.auth.repositories import AuthRepository
from app.modules.auth.schemas import LoginRequest, RegisterRequest, TokenResponse, UserResponse


class AuthService:
    """Coordinates password hashing, JWT creation, and role checks with `AuthRepository`."""

    def __init__(self, repo: AuthRepository):
        self.repo = repo

    def _build_token_response(self, user_id: int, email: str, role_name: str) -> TokenResponse:
        """Sign a JWT containing user ID, email, and role and wrap it in `TokenResponse`."""
        token = create_access_token(subject=user_id, extra_claims={"email": email, "role": role_name})
        return TokenResponse(access_token=token, token_type="bearer", role=role_name, email=email)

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
        return self._build_token_response(user.id, user.email, "student")

    async def login(self, req: LoginRequest) -> TokenResponse:
        """Authenticate email + password in constant time and issue a Bearer token."""
        user = await self.repo.get_user_by_email(req.email)
        user_id = user.id if user else 0
        email = user.email if user else ""
        role_name = user.role_name if user else "student"
        is_active = user.is_active if user else False
        stored_hash = user.password_hash if user else None
        await self.repo.release_transaction()

        is_valid = await verify_password_async(req.password, stored_hash)
        if not user_id or not is_valid:
            raise UnauthorizedError("Invalid email or password")
        if not is_active:
            raise UnauthorizedError("Account is disabled")
        return self._build_token_response(user_id, email, role_name)

    async def list_users(
        self,
        role: str | None = None,
        limit: int = DEFAULT_HISTORY_LIMIT,
        offset: int = 0,
    ) -> list[UserResponse]:
        """List registered accounts for admin institutional oversight."""
        return await self.repo.list_users(role=role, limit=limit, offset=offset)

    async def set_user_active(self, user_id: int, is_active: bool, acting_admin_id: int) -> UserResponse:
        """Enable or disable a user account (blocking self-deactivation)."""
        if user_id == acting_admin_id and not is_active:
            raise ValidationError("Cannot deactivate your own admin account")
        updated = await self.repo.set_active_by_id(user_id, is_active)
        if updated is None:
            raise NotFoundError(f"User with id {user_id} not found")
        return updated
