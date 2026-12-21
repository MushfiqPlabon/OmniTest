"""Stripe Checkout, Session Verification, Cancellation, Customer Portal, and Webhooks."""

from functools import lru_cache

import stripe
from stripe.params.checkout import SessionCreateParamsLineItem

from app.core.config import settings
from app.core.exceptions import ValidationError
from app.modules.auth.models import User
from app.modules.billing.plans import PlanSpec


@lru_cache(maxsize=1)
def _stripe_client(api_key: str) -> stripe.StripeClient:
    return stripe.StripeClient(api_key, http_client=stripe.HTTPXClient())


def _price_id_for(plan_id: str) -> str:
    if plan_id == "pro":
        return settings.STRIPE_PRICE_PRO
    if plan_id == "unlimited":
        return settings.STRIPE_PRICE_UNLIMITED
    return ""


async def create_checkout_session(user: User, plan: PlanSpec, tran_ref: str) -> tuple[str, str]:
    """Create a Stripe Checkout subscription session and return `(checkout_url, session_id)`."""
    if not settings.STRIPE_SECRET_KEY:
        raise ValidationError("Stripe checkout is not configured on this deployment")
    client = _stripe_client(settings.STRIPE_SECRET_KEY)
    price_id = _price_id_for(plan.id)
    line_item: SessionCreateParamsLineItem = (
        {"price": price_id, "quantity": 1}
        if price_id
        else {
            "quantity": 1,
            "price_data": {
                "currency": "usd",
                "unit_amount": plan.usd_minor,
                "recurring": {"interval": "month"},
                "product_data": {"name": f"OmniTest {plan.name}", "description": plan.tagline},
            },
        }
    )
    app_base = settings.APP_BASE_URL.rstrip("/")
    session = await client.v1.checkout.sessions.create_async(
        params={
            "mode": "subscription",
            "customer_email": user.email,
            "client_reference_id": str(user.id),
            "line_items": [line_item],
            "metadata": {"user_id": str(user.id), "plan": plan.id, "tran_ref": tran_ref},
            "success_url": f"{app_base}/billing?status=success&session_id={{CHECKOUT_SESSION_ID}}",
            "cancel_url": f"{app_base}/billing?status=cancel",
        }
    )
    if not session.url:
        raise ValidationError("Stripe did not return a checkout URL")
    return session.url, session.id


async def retrieve_checkout_session(session_id: str) -> stripe.checkout.Session:
    """Retrieve a Stripe Checkout session server-side to verify redirect completion."""
    if not settings.STRIPE_SECRET_KEY:
        raise ValidationError("Stripe is not configured on this deployment")
    return await _stripe_client(settings.STRIPE_SECRET_KEY).v1.checkout.sessions.retrieve_async(session_id)


async def cancel_subscription(subscription_id: str) -> None:
    """Cancel an active Stripe subscription remotely."""
    if not settings.STRIPE_SECRET_KEY:
        raise ValidationError("Stripe is not configured on this deployment")
    await _stripe_client(settings.STRIPE_SECRET_KEY).v1.subscriptions.cancel_async(subscription_id)


async def create_portal_session(customer_id: str) -> str:
    """Create a Stripe Customer Portal URL for managing or canceling subscriptions."""
    if not settings.STRIPE_SECRET_KEY:
        raise ValidationError("Stripe portal is not configured on this deployment")
    portal = await _stripe_client(settings.STRIPE_SECRET_KEY).v1.billing_portal.sessions.create_async(
        params={"customer": customer_id, "return_url": f"{settings.APP_BASE_URL.rstrip('/')}/billing"}
    )
    return portal.url


def verify_webhook_event(raw_body: bytes, signature: str) -> stripe.Event:
    """Verify raw webhook bytes HMAC signature with `STRIPE_WEBHOOK_SECRET`."""
    if not settings.STRIPE_WEBHOOK_SECRET:
        raise ValidationError("Stripe webhook secret is not configured")
    try:
        return stripe.Webhook.construct_event(raw_body, signature, settings.STRIPE_WEBHOOK_SECRET)
    except (ValueError, stripe.SignatureVerificationError) as exc:
        raise ValidationError("Invalid Stripe webhook signature") from exc
