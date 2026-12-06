"""Custom application exceptions and global FastAPI error handlers.

Services raise simple domain errors (`NotFoundError`, `ConflictError`, etc.);
these global handlers turn every failure into consistent `ErrorResponse` JSON.
"""

import logging
from typing import Any

from fastapi import FastAPI, Request
from fastapi.encoders import jsonable_encoder
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from google.genai.errors import APIError as GeminiAPIError
from starlette.exceptions import HTTPException as StarletteHTTPException

from app.core.schemas import ErrorResponse

logger = logging.getLogger("omnitest.errors")

_HTTP_ERROR_TYPES = {
    401: "unauthorized",
    403: "forbidden",
    404: "not_found",
    409: "conflict",
    422: "validation_error",
}


class AppException(Exception):
    """Base domain error mapped automatically to structured JSON HTTP responses."""

    status_code: int = 500
    error_type: str = "internal_error"
    default_headers: dict[str, str] | None = None

    def __init__(self, message: str, details: dict[str, Any] | None = None, headers: dict[str, str] | None = None):
        super().__init__(message)
        self.message = message
        self.details = details or {}
        self.headers = headers if headers is not None else self.default_headers


class NotFoundError(AppException):
    """Raised when a requested record does not exist (HTTP 404)."""

    status_code = 404
    error_type = "not_found"


class ConflictError(AppException):
    """Raised on duplicate unique resources such as existing emails (HTTP 409)."""

    status_code = 409
    error_type = "conflict"


class UnauthorizedError(AppException):
    """Raised when authentication credentials are missing, expired, or wrong (HTTP 401)."""

    status_code = 401
    error_type = "unauthorized"
    default_headers = {"WWW-Authenticate": "Bearer"}


class ForbiddenError(AppException):
    """Raised when an authenticated user lacks the required role (HTTP 403)."""

    status_code = 403
    error_type = "forbidden"


class ValidationError(AppException):
    """Raised on domain-level input validation failures (HTTP 422)."""

    status_code = 422
    error_type = "validation_error"


def _error_response(
    status_code: int,
    error: str,
    message: str,
    details: dict[str, Any] | None = None,
    headers: dict[str, str] | None = None,
) -> JSONResponse:
    """Build a uniform JSON-safe `ErrorResponse` HTTP payload."""
    body = ErrorResponse(error=error, message=message, details=jsonable_encoder(details or {})).model_dump()
    return JSONResponse(status_code=status_code, content=body, headers=headers)


async def app_exception_handler(request: Request, exc: Any) -> JSONResponse:
    """Convert any `AppException` subclass into a uniform `ErrorResponse` JSON response."""
    return _error_response(exc.status_code, exc.error_type, exc.message, exc.details, exc.headers)


async def validation_exception_handler(request: Request, exc: Any) -> JSONResponse:
    """Convert FastAPI request validation errors into a uniform 422 `ErrorResponse`."""
    return _error_response(
        422, "validation_error", "Invalid request parameters or payload", {"errors": exc.errors()}
    )


async def http_exception_handler(request: Request, exc: Any) -> JSONResponse:
    """Convert Starlette/FastAPI HTTP exceptions while preserving status and response headers."""
    error_type = _HTTP_ERROR_TYPES.get(exc.status_code, "http_error")
    return _error_response(exc.status_code, error_type, str(exc.detail), headers=exc.headers)


def _map_gemini_status(upstream_code: int) -> tuple[int, str, str]:
    """Map a Google GenAI status code into a safe HTTP status, error slug, and message."""
    if upstream_code == 429:
        return 429, "ai_rate_limited", "AI service rate limit exceeded. Please try again shortly."
    if upstream_code >= 500:
        return 503, "ai_unavailable", "AI service is temporarily unavailable. Please try again shortly."
    return 502, "ai_upstream_error", "AI service request failed. Check AI provider configuration."


async def gemini_exception_handler(request: Request, exc: Any) -> JSONResponse:
    """Map upstream Gemini API failures into sanitized 429/503/502 `ErrorResponse` payloads."""
    upstream_code = int(exc.code or 502)
    logger.warning(
        "Gemini API error %s on %s %s (%s): %s",
        upstream_code,
        request.method,
        request.url.path,
        exc.status or "ERROR",
        getattr(exc, "message", "") or "No upstream detail",
    )
    status_code, error_type, message = _map_gemini_status(upstream_code)
    return _error_response(status_code, error_type, message, {"upstream_status": upstream_code})


async def generic_exception_handler(request: Request, exc: Exception) -> JSONResponse:
    """Log unexpected server errors privately and return a sanitized 500 JSON payload."""
    logger.exception("Unhandled exception on %s %s", request.method, request.url.path, exc_info=exc)
    return _error_response(500, "internal_server_error", "An unexpected error occurred. Please try again later.")


def register_exception_handlers(app: FastAPI) -> None:
    """Register all global FastAPI exception mappers in one place."""
    app.add_exception_handler(AppException, app_exception_handler)
    app.add_exception_handler(RequestValidationError, validation_exception_handler)
    app.add_exception_handler(StarletteHTTPException, http_exception_handler)
    app.add_exception_handler(GeminiAPIError, gemini_exception_handler)
    app.add_exception_handler(Exception, generic_exception_handler)
