"""HTTP endpoints for pricing plans, quotas, multi-gateway checkout, and webhooks."""

from typing import Annotated

from fastapi import APIRouter, Depends, Form, Header, Request, status
from fastapi.responses import RedirectResponse
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.core.database import get_db_session
from app.modules.auth.dependencies import CurrentUser
from app.modules.billing.repositories import BillingRepository
from app.modules.billing.schemas import (
    BillingMeResponse,
    CheckoutRequest,
    CheckoutResponse,
    PlansCatalogResponse,
    PortalResponse,
    SubscriptionResponse,
)
from app.modules.billing.services import BillingService
from app.modules.billing.webhook_services import BillingWebhookService

router = APIRouter(prefix="/billing", tags=["Billing & Subscriptions"])


def get_billing_service(session: AsyncSession = Depends(get_db_session)) -> BillingService:
    """Provide a `BillingService` backed by the request DB session."""
    return BillingService(BillingRepository(session))


def get_webhook_service(session: AsyncSession = Depends(get_db_session)) -> BillingWebhookService:
    """Provide a `BillingWebhookService` backed by the request DB session."""
    return BillingWebhookService(BillingRepository(session))


BillingServiceDep = Annotated[BillingService, Depends(get_billing_service)]
WebhookServiceDep = Annotated[BillingWebhookService, Depends(get_webhook_service)]


@router.get("/plans", response_model=PlansCatalogResponse, status_code=status.HTTP_200_OK)
async def list_plans(service: BillingServiceDep) -> PlansCatalogResponse:
    """List pricing tiers, quotas, and configured gateway flags."""
    return service.get_catalog()


@router.get("/me", response_model=BillingMeResponse, status_code=status.HTTP_200_OK)
async def get_my_billing(current_user: CurrentUser, service: BillingServiceDep) -> BillingMeResponse:
    """Return current subscription, daily usage meters, and recent transactions."""
    return await service.get_billing_summary(current_user)


@router.post("/checkout", response_model=CheckoutResponse, status_code=status.HTTP_201_CREATED)
async def start_checkout(
    payload: CheckoutRequest, current_user: CurrentUser, service: BillingServiceDep
) -> CheckoutResponse:
    """Create a checkout session on Stripe, SSLCommerz, or Instant Demo."""
    return await service.create_checkout(current_user, payload)


@router.post("/portal", response_model=PortalResponse, status_code=status.HTTP_200_OK)
async def open_portal(current_user: CurrentUser, service: BillingServiceDep) -> PortalResponse:
    """Create a Stripe Customer Portal link for subscription management."""
    return PortalResponse(portal_url=await service.create_portal(current_user))


@router.post("/cancel", response_model=SubscriptionResponse, status_code=status.HTTP_200_OK)
async def cancel_subscription(current_user: CurrentUser, service: BillingServiceDep) -> SubscriptionResponse:
    """Cancel an active paid plan back to Starter Free."""
    return await service.cancel_subscription(current_user)


@router.post("/demo/complete/{payment_id}", response_model=BillingMeResponse, status_code=status.HTTP_200_OK)
async def complete_demo_payment(
    payment_id: int, current_user: CurrentUser, service: WebhookServiceDep
) -> BillingMeResponse:
    """Complete a simulated checkout payment through the live webhook/ledger path."""
    return await service.complete_demo_payment(current_user, payment_id)


@router.post("/stripe/verify/{session_id}", response_model=BillingMeResponse, status_code=status.HTTP_200_OK)
async def verify_stripe_checkout_session(
    session_id: str, current_user: CurrentUser, service: WebhookServiceDep
) -> BillingMeResponse:
    """Verify a returning Stripe Checkout Session ID server-side and sync subscription."""
    return await service.verify_stripe_session(current_user, session_id)


@router.post("/webhooks/stripe", status_code=status.HTTP_200_OK)
async def stripe_webhook(
    request: Request,
    service: WebhookServiceDep,
    stripe_signature: Annotated[str, Header(alias="stripe-signature")] = "",
) -> dict[str, bool]:
    """Verify and process raw-body Stripe webhook events idempotently."""
    await service.handle_stripe_webhook(await request.body(), stripe_signature)
    return {"received": True}


@router.post("/webhooks/sslcommerz/ipn", status_code=status.HTTP_200_OK)
async def sslcommerz_ipn(
    service: WebhookServiceDep,
    tran_id: Annotated[str, Form()] = "",
    val_id: Annotated[str, Form()] = "",
    status_value: Annotated[str, Form(alias="status")] = "",
) -> dict[str, bool]:
    """Receive asynchronous SSLCommerz IPN and verify via server-to-server Order Validation."""
    outcome = "success" if status_value.upper() in ("VALID", "VALIDATED") else "fail"
    validated = await service.handle_sslcommerz_validation(tran_id, val_id, outcome)
    return {"validated": validated}


@router.post("/callbacks/sslcommerz/{outcome}", status_code=status.HTTP_303_SEE_OTHER)
async def sslcommerz_callback(
    outcome: str,
    service: WebhookServiceDep,
    tran_id: Annotated[str, Form()] = "",
    val_id: Annotated[str, Form()] = "",
) -> RedirectResponse:
    """Validate SSLCommerz browser redirect callback and send user back to `/billing`."""
    safe_status = outcome if outcome in ("success", "fail", "cancel") else "fail"
    if safe_status == "success":
        ok = await service.handle_sslcommerz_validation(tran_id, val_id, "success")
        safe_status = "success" if ok else "fail"
    elif tran_id:
        await service.handle_sslcommerz_validation(tran_id, val_id, safe_status)
    target = f"{settings.APP_BASE_URL.rstrip('/')}/billing?status={safe_status}"
    return RedirectResponse(url=target, status_code=status.HTTP_303_SEE_OTHER)
