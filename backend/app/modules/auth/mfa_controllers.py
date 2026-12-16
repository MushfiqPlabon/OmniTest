"""HTTP route handlers for email verification, password reset, and TOTP 2FA."""

from typing import Annotated

from fastapi import APIRouter, Depends, status

from app.modules.auth.dependencies import CurrentUser, get_auth_repo
from app.modules.auth.mfa_services import TotpMfaService
from app.modules.auth.recovery_services import AccountRecoveryService
from app.modules.auth.repositories import AuthRepository
from app.modules.auth.schemas import (
    ChangePasswordRequest,
    ForgotPasswordRequest,
    MessageResponse,
    RegenerateBackupCodesRequest,
    ResetPasswordRequest,
    TokenResponse,
    TotpConfirmRequest,
    TotpConfirmResponse,
    TotpDisableRequest,
    TotpSetupResponse,
    TotpVerifyRequest,
    VerifyEmailRequest,
)

mfa_router = APIRouter(tags=["Account Security & 2FA"])


def get_recovery_service(repo: AuthRepository = Depends(get_auth_repo)) -> AccountRecoveryService:
    """Assemble `AccountRecoveryService` with user and token repositories."""
    return AccountRecoveryService(repo)


def get_totp_service(repo: AuthRepository = Depends(get_auth_repo)) -> TotpMfaService:
    """Assemble `TotpMfaService` with user repository."""
    return TotpMfaService(repo)


RecoveryDep = Annotated[AccountRecoveryService, Depends(get_recovery_service)]
TotpDep = Annotated[TotpMfaService, Depends(get_totp_service)]


@mfa_router.post("/verify-email", response_model=MessageResponse, status_code=status.HTTP_200_OK)
async def verify_email(payload: VerifyEmailRequest, service: RecoveryDep) -> MessageResponse:
    """Confirm a user's email address using a single-use token."""
    await service.verify_email(payload.token)
    return MessageResponse(message="Email verified successfully.")


@mfa_router.post("/resend-verification", response_model=MessageResponse, status_code=status.HTTP_200_OK)
async def resend_verification(current_user: CurrentUser, service: RecoveryDep) -> MessageResponse:
    """Resend an email verification link (60s cooldown)."""
    await service.resend_verification(current_user)
    return MessageResponse(message="Verification email sent.")


@mfa_router.post("/forgot-password", response_model=MessageResponse, status_code=status.HTTP_200_OK)
async def forgot_password(payload: ForgotPasswordRequest, service: RecoveryDep) -> MessageResponse:
    """Send a password reset email if an active account matches."""
    await service.forgot_password(payload.email)
    return MessageResponse(message="If an account with that email exists, a reset link has been sent.")


@mfa_router.post("/reset-password", response_model=MessageResponse, status_code=status.HTTP_200_OK)
async def reset_password(payload: ResetPasswordRequest, service: RecoveryDep) -> MessageResponse:
    """Set a new password using a valid password reset token."""
    await service.reset_password(payload.token, payload.new_password)
    return MessageResponse(message="Password updated successfully.")


@mfa_router.post("/2fa/setup", response_model=TotpSetupResponse, status_code=status.HTTP_200_OK)
async def setup_totp(current_user: CurrentUser, service: TotpDep) -> TotpSetupResponse:
    """Generate a TOTP secret and provisioning URI for authenticator apps."""
    return await service.setup_totp(current_user)


@mfa_router.post("/2fa/confirm", response_model=TotpConfirmResponse, status_code=status.HTTP_200_OK)
async def confirm_totp(payload: TotpConfirmRequest, current_user: CurrentUser, service: TotpDep) -> TotpConfirmResponse:
    """Enable TOTP 2FA after validating the first 6-digit code and return backup codes."""
    return await service.confirm_totp(current_user, payload.code)


@mfa_router.post("/2fa/verify", response_model=TokenResponse, status_code=status.HTTP_200_OK)
async def verify_2fa(payload: TotpVerifyRequest, service: TotpDep) -> TokenResponse:
    """Complete login by exchanging a 2FA challenge token and TOTP/backup code."""
    return await service.verify_2fa_login(payload.challenge_token, payload.code)


@mfa_router.post("/2fa/disable", response_model=MessageResponse, status_code=status.HTTP_200_OK)
async def disable_totp(payload: TotpDisableRequest, current_user: CurrentUser, service: TotpDep) -> MessageResponse:
    """Disable TOTP 2FA after confirming account password and active code."""
    await service.disable_totp(current_user, payload.password, payload.code)
    return MessageResponse(message="Two-factor authentication disabled.")


@mfa_router.post("/change-password", response_model=MessageResponse, status_code=status.HTTP_200_OK)
async def change_password(payload: ChangePasswordRequest, current_user: CurrentUser, service: RecoveryDep) -> MessageResponse:
    """Change the signed-in user's password after verifying the current password."""
    await service.change_password(current_user, payload.current_password, payload.new_password)
    return MessageResponse(message="Password updated successfully.")


@mfa_router.post("/2fa/backup-codes", response_model=TotpConfirmResponse, status_code=status.HTTP_200_OK)
async def regenerate_backup_codes(
    payload: RegenerateBackupCodesRequest, current_user: CurrentUser, service: TotpDep
) -> TotpConfirmResponse:
    """Rotate 8 single-use backup codes after confirming password and live authenticator code."""
    return await service.regenerate_backup_codes(current_user, payload.password, payload.code)
