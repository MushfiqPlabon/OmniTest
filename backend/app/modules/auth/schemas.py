"""Pydantic schemas for registration, login, email verification, password reset, and TOTP 2FA."""

from datetime import datetime
from typing import Annotated, Literal

from pydantic import AfterValidator, AliasChoices, BaseModel, ConfigDict, EmailStr, Field, StringConstraints

from app.core.constants import DEFAULT_PASSWORD_MAX_LEN

NormalizedEmail = Annotated[EmailStr, AfterValidator(str.lower)]


class RegisterRequest(BaseModel):
    """Payload validated when registering a new student account."""

    email: NormalizedEmail
    password: str = Field(min_length=6, max_length=DEFAULT_PASSWORD_MAX_LEN)
    full_name: Annotated[str, StringConstraints(strip_whitespace=True, min_length=2, max_length=100)]


class LoginRequest(BaseModel):
    """Credentials sent to `/api/v1/auth/login`."""

    email: NormalizedEmail
    password: str = Field(min_length=1, max_length=DEFAULT_PASSWORD_MAX_LEN)


class TokenResponse(BaseModel):
    """JWT Bearer token bundle returned on registration or verified authentication."""

    access_token: str
    token_type: Literal["bearer"] = Field(default="bearer")
    role: str
    email: EmailStr


class LoginResponse(BaseModel):
    """Login result containing either an `access_token` or a 2FA `challenge_token`."""

    access_token: str | None = None
    token_type: Literal["bearer"] = Field(default="bearer")
    role: str
    email: EmailStr
    requires_2fa: bool = False
    challenge_token: str | None = None


class UserResponse(BaseModel):
    """Safe public user profile (never exposes password hashes or TOTP secrets)."""

    id: int
    email: EmailStr
    full_name: str
    role: str = Field(validation_alias=AliasChoices("role_name", "role"))
    is_active: bool
    email_verified: bool = False
    totp_enabled: bool = False
    plan: str = Field(default="free", validation_alias=AliasChoices("active_plan", "plan"))
    backup_codes_remaining: int = 0
    created_at: datetime

    model_config = ConfigDict(from_attributes=True)


class UserStatusUpdate(BaseModel):
    """Admin `PATCH` payload for enabling or disabling a student account."""

    is_active: bool


class MessageResponse(BaseModel):
    """Standard status message response."""

    message: str


class VerifyEmailRequest(BaseModel):
    """Token payload for activating an account email address."""

    token: str = Field(min_length=16, max_length=256)


class ForgotPasswordRequest(BaseModel):
    """Email address requesting a password reset link."""

    email: NormalizedEmail


class ResetPasswordRequest(BaseModel):
    """Reset token plus replacement password."""

    token: str = Field(min_length=16, max_length=256)
    new_password: str = Field(min_length=6, max_length=DEFAULT_PASSWORD_MAX_LEN)


class TotpSetupResponse(BaseModel):
    """Manual Base32 seed and `otpauth://` provisioning URI for authenticator enrollment."""

    secret: str
    otpauth_uri: str


class TotpConfirmRequest(BaseModel):
    """First 6-digit authenticator code proving enrollment."""

    code: str = Field(min_length=6, max_length=16)


class TotpConfirmResponse(BaseModel):
    """One-time plain backup codes displayed immediately after enabling 2FA."""

    backup_codes: list[str]


class TotpVerifyRequest(BaseModel):
    """Login challenge JWT plus 6-digit TOTP or `XXXX-XXXX` backup code."""

    challenge_token: str = Field(min_length=16, max_length=1024)
    code: str = Field(min_length=6, max_length=32)


class TotpDisableRequest(BaseModel):
    """Account password and active TOTP/backup code required to disable 2FA."""

    password: str = Field(min_length=1, max_length=DEFAULT_PASSWORD_MAX_LEN)
    code: str = Field(min_length=6, max_length=32)


class ChangePasswordRequest(BaseModel):
    """Current and replacement passwords for signed-in password updates."""

    current_password: str = Field(min_length=1, max_length=DEFAULT_PASSWORD_MAX_LEN)
    new_password: str = Field(min_length=6, max_length=DEFAULT_PASSWORD_MAX_LEN)


class RegenerateBackupCodesRequest(BaseModel):
    """Password and active TOTP code required to rotate 2FA recovery codes."""

    password: str = Field(min_length=1, max_length=DEFAULT_PASSWORD_MAX_LEN)
    code: str = Field(min_length=6, max_length=16)
