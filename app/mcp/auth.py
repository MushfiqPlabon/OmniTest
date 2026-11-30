"""ASGI Bearer JWT authentication middleware and OpenAPI metadata for `/mcp`.

Why this exists:
FastMCP runs as a Starlette sub-app outside FastAPI's `Depends(get_current_user)`.
This middleware verifies the Bearer JWT, confirms the user is active in Postgres,
and exposes `current_mcp_user_id` via a request-scoped `ContextVar`.
"""

import json
from contextvars import ContextVar
from typing import Any

from sqlalchemy import select
from starlette.types import ASGIApp, Receive, Scope, Send

from app.core.database import AsyncSessionLocal
from app.core.exceptions import UnauthorizedError
from app.core.schemas import ErrorResponse
from app.core.security import extract_user_id_from_token
from app.modules.auth.models import User

current_mcp_user_id: ContextVar[int | None] = ContextVar("current_mcp_user_id", default=None)


def _extract_bearer_token(headers: list[tuple[bytes, bytes]]) -> str | None:
    """Read the Bearer token from raw ASGI request headers."""
    for raw_key, raw_value in headers:
        if raw_key.lower() == b"authorization":
            scheme, _, token = raw_value.decode("latin-1").partition(" ")
            if scheme.lower() == "bearer" and token.strip():
                return token.strip()
    return None


async def _is_active_user(user_id: int) -> bool:
    """Confirm the token's user still exists and is active in PostgreSQL."""
    async with AsyncSessionLocal() as session:
        stmt = select(User.is_active).where(User.id == user_id)
        return bool((await session.execute(stmt)).scalar_one_or_none())


async def _send_unauthorized(send: Send, message: str) -> None:
    """Send a uniform 401 `ErrorResponse` JSON body with `WWW-Authenticate: Bearer`."""
    payload = ErrorResponse(error="unauthorized", message=message).model_dump()
    body = json.dumps(payload).encode("utf-8")
    headers = [
        (b"content-type", b"application/json"),
        (b"www-authenticate", b"Bearer"),
        (b"content-length", str(len(body)).encode("ascii")),
    ]
    await send({"type": "http.response.start", "status": 401, "headers": headers})
    await send({"type": "http.response.body", "body": body})


class MCPBearerAuthMiddleware:
    """Pure ASGI middleware verifying active-user JWT Bearer tokens for `/mcp`."""

    def __init__(self, app: ASGIApp):
        self.app = app

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http":
            await self.app(scope, receive, send)
            return

        token = _extract_bearer_token(list(scope.get("headers", [])))
        if not token:
            await _send_unauthorized(send, "Authentication token is required")
            return

        try:
            user_id = extract_user_id_from_token(token)
        except UnauthorizedError:
            await _send_unauthorized(send, "Invalid or expired token")
            return

        if not await _is_active_user(user_id):
            await _send_unauthorized(send, "Account is inactive or missing")
            return

        ctx_token = current_mcp_user_id.set(user_id)
        try:
            await self.app(scope, receive, send)
        finally:
            current_mcp_user_id.reset(ctx_token)


def document_mcp_openapi(schema: dict[str, Any]) -> dict[str, Any]:
    """Document the `/mcp` FastMCP Streamable HTTP endpoint in OpenAPI & Swagger."""
    schema.setdefault("paths", {})["/mcp"] = {
        "post": {
            "tags": ["MCP"],
            "summary": "Model Context Protocol (Streamable HTTP)",
            "description": (
                "Authenticated FastMCP Streamable HTTP endpoint (also accepts GET/DELETE for session streams). "
                "Exposes tools (`search_study_materials`, `generate_practice_quiz`), resource "
                "(`study-material://{material_id}`), and prompt (`ged_sat_tutor_prompt`)."
            ),
            "security": [{"HTTPBearer": []}],
            "requestBody": {
                "required": True,
                "content": {
                    "application/json": {
                        "schema": {"type": "object"},
                        "example": {
                            "jsonrpc": "2.0",
                            "id": 1,
                            "method": "initialize",
                            "params": {
                                "protocolVersion": "2024-11-05",
                                "capabilities": {},
                                "clientInfo": {"name": "swagger", "version": "1.0"},
                            },
                        },
                    }
                },
            },
            "responses": {
                "200": {"description": "MCP JSON-RPC response"},
                "401": {"description": "Missing, invalid, expired, or inactive Bearer JWT"},
            },
        }
    }
    return schema
