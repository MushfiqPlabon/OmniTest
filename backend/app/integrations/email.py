"""Platform-agnostic transactional email delivery (`console` logger or standard stdlib SMTP)."""

import asyncio
import html
import logging
import smtplib
from collections.abc import Awaitable, Callable
from email.message import EmailMessage
from urllib.parse import quote

from app.core.config import settings

logger = logging.getLogger("omnitest.email")


def _send_smtp_sync(to_email: str, subject: str, html_body: str, text_body: str) -> None:
    msg = EmailMessage()
    msg["From"] = settings.EMAIL_FROM
    msg["To"] = to_email
    msg["Subject"] = subject
    msg.set_content(text_body)
    msg.add_alternative(html_body, subtype="html")
    client_cls = smtplib.SMTP_SSL if settings.SMTP_USE_SSL else smtplib.SMTP
    with client_cls(settings.SMTP_HOST, settings.SMTP_PORT, timeout=15) as server:
        if not settings.SMTP_USE_SSL and settings.SMTP_USE_TLS:
            server.starttls()
        if settings.SMTP_USER:
            server.login(settings.SMTP_USER, settings.SMTP_PASSWORD)
        server.send_message(msg)


async def send_email(to_email: str, subject: str, html_body: str, text_body: str) -> None:
    """Deliver a transactional email via configured `EMAIL_PROVIDER` (`console` or `smtp`)."""
    if settings.EMAIL_PROVIDER == "console":
        logger.info("DEV EMAIL to=%s subject=%r body=%s", to_email, subject, text_body)
        return
    await asyncio.to_thread(_send_smtp_sync, to_email, subject, html_body, text_body)


def _action_email_bodies(full_name: str, heading: str, intro: str, cta_label: str, action_url: str) -> tuple[str, str]:
    safe_name = html.escape(full_name)
    safe_url = html.escape(action_url, quote=True)
    text_body = f"Hi {full_name},\n\n{intro}\n\n{cta_label}: {action_url}\n\nIf you did not request this, ignore this email."
    html_body = (
        f"<html><body style='font-family:sans-serif;line-height:1.5;color:#111'>"
        f"<h2>{html.escape(heading)}</h2>"
        f"<p>Hi {safe_name},</p><p>{html.escape(intro)}</p>"
        f"<p><a href='{safe_url}' style='display:inline-block;padding:10px 18px;"
        f"background:#4f46e5;color:#fff;text-decoration:none;border-radius:8px;font-weight:600'>"
        f"{html.escape(cta_label)}</a></p>"
        f"<p style='font-size:12px;color:#666'>Direct link: {safe_url}</p>"
        f"</body></html>"
    )
    return html_body, text_body


async def send_verification_email(to_email: str, full_name: str, raw_token: str) -> None:
    """Send account activation email with a 24-hour verification link."""
    url = f"{settings.APP_BASE_URL.rstrip('/')}/verify-email?token={quote(raw_token)}"
    html_body, text_body = _action_email_bodies(
        full_name,
        "Verify your OmniTest email",
        "Confirm your email address to enable 2FA and secure account recovery (valid for 24 hours).",
        "Verify Email",
        url,
    )
    await send_email(to_email, "Verify your OmniTest email", html_body, text_body)


async def send_password_reset_email(to_email: str, full_name: str, raw_token: str) -> None:
    """Send a 30-minute single-use password reset link."""
    url = f"{settings.APP_BASE_URL.rstrip('/')}/reset-password?token={quote(raw_token)}"
    html_body, text_body = _action_email_bodies(
        full_name,
        "Reset your OmniTest password",
        "Use the link below to set a new password. This link expires in 30 minutes.",
        "Reset Password",
        url,
    )
    await send_email(to_email, "Reset your OmniTest password", html_body, text_body)


async def deliver_email_safe(sender: Callable[..., Awaitable[None]], *args: str) -> None:
    """Best-effort email dispatch wrapper so unreachable SMTP never crashes signup/resets."""
    try:
        await sender(*args)
    except Exception as exc:
        logger.warning("Best-effort email delivery failed: %s", exc)
