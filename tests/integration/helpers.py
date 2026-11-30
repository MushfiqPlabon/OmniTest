"""Shared test environment bootstrap and HTTP transport helpers for live integration tests."""

import os

from dotenv import load_dotenv
from httpx import ASGITransport, AsyncClient

LIVE_API_URL = os.getenv("LIVE_API_URL", "").strip().rstrip("/")
if not LIVE_API_URL:
    load_dotenv(override=True)
    os.environ["ENVIRONMENT"] = "testing"


async def api(method: str, path: str, **kwargs):
    """Send a test request either to `LIVE_API_URL` or the in-process FastAPI app."""
    if LIVE_API_URL:
        async with AsyncClient(base_url=LIVE_API_URL, timeout=60.0, follow_redirects=True) as client:
            return await getattr(client, method)(path, **kwargs)

    from app.main import app

    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
        return await getattr(client, method)(path, **kwargs)
