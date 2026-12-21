"""SSLCommerz Hosted Checkout and server-to-server Order Validation API client (BDT)."""

from decimal import Decimal, InvalidOperation

import httpx

from app.core.config import settings
from app.core.exceptions import ValidationError
from app.modules.auth.models import User
from app.modules.billing.plans import PlanSpec


def _base_url() -> str:
    return "https://sandbox.sslcommerz.com" if settings.SSLCOMMERZ_SANDBOX else "https://securepay.sslcommerz.com"


async def initiate_session(user: User, plan: PlanSpec, tran_id: str) -> str:
    """Initialize an SSLCommerz BDT checkout session and return `GatewayPageURL`."""
    if not settings.SSLCOMMERZ_STORE_ID or not settings.SSLCOMMERZ_STORE_PASS:
        raise ValidationError("SSLCommerz is not configured on this deployment")
    api_base = settings.API_PUBLIC_URL.rstrip("/")
    payload = {
        "store_id": settings.SSLCOMMERZ_STORE_ID,
        "store_passwd": settings.SSLCOMMERZ_STORE_PASS,
        "total_amount": f"{plan.bdt_minor / 100:.2f}",
        "currency": "BDT",
        "tran_id": tran_id,
        "success_url": f"{api_base}/api/v1/billing/callbacks/sslcommerz/success",
        "fail_url": f"{api_base}/api/v1/billing/callbacks/sslcommerz/fail",
        "cancel_url": f"{api_base}/api/v1/billing/callbacks/sslcommerz/cancel",
        "ipn_url": f"{api_base}/api/v1/billing/webhooks/sslcommerz/ipn",
        "shipping_method": "NO",
        "product_name": f"OmniTest {plan.name}",
        "product_category": "Education",
        "product_profile": "non-physical-goods",
        "cus_name": user.full_name,
        "cus_email": user.email,
        "cus_add1": "Dhaka",
        "cus_city": "Dhaka",
        "cus_country": "Bangladesh",
        "cus_phone": "01700000000",
    }
    async with httpx.AsyncClient(timeout=20.0) as client:
        resp = await client.post(f"{_base_url()}/gwprocess/v4/api.php", data=payload)
        resp.raise_for_status()
        data = resp.json()
    if data.get("status") != "SUCCESS" or not data.get("GatewayPageURL"):
        raise ValidationError(str(data.get("failedreason") or "SSLCommerz session initialization failed"))
    return str(data["GatewayPageURL"])


async def validate_order(val_id: str, expected_tran_id: str, expected_minor: int, expected_currency: str) -> bool:
    """Verify payment authenticity server-to-server via SSLCommerz Order Validation API."""
    if not val_id or not settings.SSLCOMMERZ_STORE_ID or not settings.SSLCOMMERZ_STORE_PASS:
        return False
    params = {
        "val_id": val_id,
        "store_id": settings.SSLCOMMERZ_STORE_ID,
        "store_passwd": settings.SSLCOMMERZ_STORE_PASS,
        "format": "json",
    }
    async with httpx.AsyncClient(timeout=20.0) as client:
        resp = await client.get(f"{_base_url()}/validator/api/validationserverAPI.php", params=params)
        resp.raise_for_status()
        data = resp.json()
    if str(data.get("status", "")).upper() not in ("VALID", "VALIDATED"):
        return False
    if str(data.get("tran_id", "")) != expected_tran_id:
        return False
    if str(data.get("currency_type", expected_currency)).upper() != expected_currency.upper():
        return False
    try:
        paid_minor = round(Decimal(str(data.get("amount", "0"))) * 100)
    except (InvalidOperation, ValueError):
        return False
    return paid_minor == expected_minor
