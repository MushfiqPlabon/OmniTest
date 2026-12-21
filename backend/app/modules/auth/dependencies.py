"""FastAPI authentication and role guards injected via `Depends()`."""

from typing import Annotated

from fastapi import Depends
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db_session
from app.core.exceptions import ForbiddenError, UnauthorizedError
from app.core.security import extract_user_id_from_token
from app.modules.auth.models import User
from app.modules.auth.repositories import AuthRepository
from app.modules.auth.services import AuthService

# `auto_error=False` lets us raise `UnauthorizedError` so errors use `ErrorResponse` JSON.
security_bearer = HTTPBearer(auto_error=False)


def get_auth_repo(session: AsyncSession = Depends(get_db_session)) -> AuthRepository:
    """Provide an `AuthRepository` bound to the active request's DB session."""
    return AuthRepository(session)


def get_auth_service(repo: AuthRepository = Depends(get_auth_repo)) -> AuthService:
    """Provide an `AuthService` wired with `AuthRepository`."""
    return AuthService(repo)


async def get_current_user(
    credentials: Annotated[HTTPAuthorizationCredentials | None, Depends(security_bearer)],
    repo: Annotated[AuthRepository, Depends(get_auth_repo)],
) -> User:
    """Validate the Bearer JWT and return the active database `User` row."""
    if not credentials:
        raise UnauthorizedError("Authentication token is required")
    user_id = extract_user_id_from_token(credentials.credentials)
    user = await repo.get_active_auth_user(user_id)
    if not user:
        raise UnauthorizedError("User no longer exists")
    if not user.is_active:
        raise UnauthorizedError("Account is inactive")
    return user


async def require_admin(current_user: Annotated[User, Depends(get_current_user)]) -> User:
    """Reject non-admin accounts with HTTP 403 Forbidden."""
    if not current_user.is_admin:
        raise ForbiddenError("Access forbidden: requires 'admin' role")
    return current_user


CurrentUser = Annotated[User, Depends(get_current_user)]
AdminUser = Annotated[User, Depends(require_admin)]
