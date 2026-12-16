"""Pydantic schemas for registration, login, JWT responses, and user profiles.

Every incoming auth request normalizes email casing and checks password length
before `AuthService` hashes or touches the database.
"""

from datetime import datetime
from typing import Annotated, Literal

from pydantic import AfterValidator, AliasChoices, BaseModel, ConfigDict, EmailStr, Field, StringConstraints

from app.core.security import validate_password_byte_length

NormalizedEmail = Annotated[EmailStr, AfterValidator(str.lower)]
ValidatedPassword = Annotated[str, AfterValidator(validate_password_byte_length)]


class RegisterRequest(BaseModel):
    """Payload validated when registering a new student account."""

    email: NormalizedEmail
    password: Annotated[ValidatedPassword, Field(min_length=6, description="User password (max 72 UTF-8 bytes)")]
    full_name: Annotated[str, StringConstraints(strip_whitespace=True, min_length=2, max_length=100)]


class LoginRequest(BaseModel):
    """Credentials sent to `/api/v1/auth/login`."""

    email: NormalizedEmail
    password: Annotated[ValidatedPassword, Field(min_length=1)]


class TokenResponse(BaseModel):
    """JWT Bearer token bundle returned on successful registration or login."""

    access_token: str
    token_type: Literal["bearer"] = "bearer"
    role: str
    email: EmailStr


class UserResponse(BaseModel):
    """Safe public user profile (never exposes `password_hash`)."""

    id: int
    email: EmailStr
    full_name: str
    role: str = Field(validation_alias=AliasChoices("role_name", "role"))
    is_active: bool
    created_at: datetime

    model_config = ConfigDict(from_attributes=True)


class UserStatusUpdate(BaseModel):
    """Admin `PATCH` payload for enabling or disabling a student account."""

    is_active: bool
