"""HTTP route handlers for user registration, login, and profile inspection.

Mounted under `/api/v1/auth`. Controllers stay intentionally thin: FastAPI
validates JSON bodies via Pydantic schemas and passes `Depends(...)` services
into the handler, which delegates business rules to `AuthService`.
"""

from typing import Annotated

from fastapi import APIRouter, Depends, status

from app.core.dependencies import HistoryPaging
from app.modules.auth.dependencies import AdminUser, CurrentUser, get_auth_service, require_admin
from app.modules.auth.models import User
from app.modules.auth.schemas import LoginRequest, RegisterRequest, TokenResponse, UserResponse, UserStatusUpdate
from app.modules.auth.services import AuthService

router = APIRouter(prefix="/auth", tags=["Authentication"])
AuthServiceDep = Annotated[AuthService, Depends(get_auth_service)]


@router.post("/register", response_model=TokenResponse, status_code=status.HTTP_201_CREATED)
async def register(payload: RegisterRequest, service: AuthServiceDep) -> TokenResponse:
    """Create a new student account and immediately return a signed JWT access token."""
    return await service.register(payload)


@router.post("/login", response_model=TokenResponse, status_code=status.HTTP_200_OK)
async def login(payload: LoginRequest, service: AuthServiceDep) -> TokenResponse:
    """Verify email + password and return a fresh JWT access token."""
    return await service.login(payload)


@router.get("/me", response_model=UserResponse, status_code=status.HTTP_200_OK)
async def get_me(current_user: CurrentUser) -> User:
    """Return the logged-in user's public profile from their Bearer token."""
    return current_user


@router.get(
    "/users",
    response_model=list[UserResponse],
    status_code=status.HTTP_200_OK,
    dependencies=[Depends(require_admin)],
)
async def list_users(
    service: AuthServiceDep,
    paging: HistoryPaging,
    role: str | None = None,
) -> list[UserResponse]:
    """List registered user accounts with optional role filter (admin only)."""
    return await service.list_users(role=role, limit=paging.limit, offset=paging.offset)


@router.patch("/users/{user_id}", response_model=UserResponse, status_code=status.HTTP_200_OK)
async def set_user_active(
    user_id: int,
    payload: UserStatusUpdate,
    current_user: AdminUser,
    service: AuthServiceDep,
) -> UserResponse:
    """Enable or disable a user account for institutional access control (admin only)."""
    return await service.set_user_active(user_id, payload.is_active, current_user.id)
