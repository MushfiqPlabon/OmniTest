"""Custom application exceptions and global FastAPI error handlers."""

import logging
from collections.abc import Mapping
from typing import ClassVar

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import Response
from pydantic import ValidationError as PydanticValidationError
from pydantic_ai.exceptions import ModelHTTPError
from starlette.exceptions import HTTPException as StarletteHTTPException

from app.core.schemas import ErrorResponse, JsonDict, format_validation_errors

logger = logging.getLogger("omnitest.errors")
_HTTP_TOO_MANY = 429
_HTTP_SERVER_ERROR = 500


class AppException(Exception):
    """Base domain error mapped automatically to structured JSON HTTP responses."""

    status_code: ClassVar[int] = _HTTP_SERVER_ERROR
    error_type: ClassVar[str] = "internal_server_error"
    default_headers: ClassVar[dict[str, str] | None] = None

    def __init__(self, message: str):
        super().__init__(message)
        self.message = message


class NotFoundError(AppException):
    """HTTP 404 resource not found."""
    status_code, error_type = 404, "not_found"


class ConflictError(AppException):
    """HTTP 409 unique conflict."""
    status_code, error_type = 409, "conflict"


class UnauthorizedError(AppException):
    """HTTP 401 missing/invalid credentials."""
    status_code, error_type = 401, "unauthorized"
    default_headers: ClassVar[dict[str, str] | None] = {"WWW-Authenticate": "Bearer"}


class PaymentRequiredError(AppException):
    """HTTP 402 daily quota exceeded."""
    status_code, error_type = 402, "quota_exceeded"


class ForbiddenError(AppException):
    """HTTP 403 insufficient permissions or state."""
    status_code, error_type = 403, "forbidden"


class ValidationError(AppException):
    """HTTP 422 domain validation failure."""
    status_code, error_type = 422, "validation_error"


class TooManyRequestsError(AppException):
    """HTTP 429 cooldown or brute-force lockout."""
    status_code, error_type = 429, "too_many_requests"


_HTTP_ERROR_TYPES = {cls.status_code: cls.error_type for cls in AppException.__subclasses__()}


def _error_response(
    status_code: int,
    error: str,
    message: str,
    details: JsonDict | None = None,
    headers: Mapping[str, str] | None = None,
) -> Response:
    """Build a uniform JSON-safe `ErrorResponse` HTTP payload in one Rust JSON pass."""
    content = ErrorResponse(error=error, message=message, details=details or {}).model_dump_json(fallback=str)
    return Response(content=content, status_code=status_code, media_type="application/json", headers=headers)


async def app_exception_handler(_request: Request, exc: Exception) -> Response:
    """Convert any `AppException` subclass into a uniform `ErrorResponse` JSON response."""
    if not isinstance(exc, AppException):
        raise exc
    return _error_response(exc.status_code, exc.error_type, exc.message, headers=exc.default_headers)


async def validation_exception_handler(_request: Request, exc: Exception) -> Response:
    """Convert request or Pydantic schema validation errors into a uniform 422 `ErrorResponse`."""
    if not isinstance(exc, (RequestValidationError, PydanticValidationError)):
        raise exc
    return _error_response(
        422, "validation_error", "Invalid request parameters or payload", {"errors": format_validation_errors(exc.errors())}
    )


async def http_exception_handler(_request: Request, exc: Exception) -> Response:
    """Convert Starlette/FastAPI HTTP exceptions while preserving status and response headers."""
    if not isinstance(exc, StarletteHTTPException):
        raise exc
    error_type = _HTTP_ERROR_TYPES.get(exc.status_code, "http_error")
    return _error_response(exc.status_code, error_type, str(exc.detail), headers=exc.headers)


def map_ai_status(upstream_code: int) -> tuple[int, str, str]:
    """Map an upstream AI HTTP status code into a safe status, error slug, and message."""
    if upstream_code == _HTTP_TOO_MANY:
        return _HTTP_TOO_MANY, "ai_rate_limited", "AI service rate limit exceeded. Please try again shortly."
    if upstream_code >= _HTTP_SERVER_ERROR:
        return 503, "ai_unavailable", "AI service is temporarily unavailable. Please try again shortly."
    return 502, "ai_upstream_error", "AI service request failed. Check AI provider configuration."


async def ai_exception_handler(request: Request, exc: Exception) -> Response:
    """Map upstream AI provider failures into sanitized 429/503/502 `ErrorResponse` payloads."""
    if not isinstance(exc, ModelHTTPError):
        raise exc
    upstream_code = int(exc.status_code or 502)
    logger.warning("AI provider error %s on %s %s (%s)", upstream_code, request.method, request.url.path, exc.model_name)
    status_code, error_type, message = map_ai_status(upstream_code)
    return _error_response(status_code, error_type, message, {"upstream_status": upstream_code})


async def generic_exception_handler(request: Request, exc: Exception) -> Response:
    """Log unexpected server errors privately and return a sanitized 500 JSON payload."""
    logger.exception("Unhandled exception on %s %s", request.method, request.url.path, exc_info=exc)
    return _error_response(500, "internal_server_error", "An unexpected error occurred. Please try again later.")


def register_exception_handlers(app: FastAPI) -> None:
    """Register all global FastAPI exception mappers in one place."""
    app.add_exception_handler(AppException, app_exception_handler)
    app.add_exception_handler(RequestValidationError, validation_exception_handler)
    app.add_exception_handler(PydanticValidationError, validation_exception_handler)
    app.add_exception_handler(StarletteHTTPException, http_exception_handler)
    app.add_exception_handler(ModelHTTPError, ai_exception_handler)
    app.add_exception_handler(Exception, generic_exception_handler)
