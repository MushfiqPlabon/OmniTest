"""FastAPI application entry point, CORS configuration, and router wiring."""

import logging
from collections.abc import AsyncGenerator
from contextlib import asynccontextmanager

from fastapi import APIRouter, FastAPI, Request, Response
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import RedirectResponse
from fastapi_pagination import add_pagination
from starlette.middleware.base import RequestResponseEndpoint
from starlette.routing import Route

from app.core.config import settings
from app.core.database import engine
from app.core.exceptions import register_exception_handlers
from app.core.schemas import HealthResponse
from app.mcp.server import mcp
from app.modules.analytics.controllers import router as analytics_router
from app.modules.auth.controllers import router as auth_router
from app.modules.billing.controllers import router as billing_router
from app.modules.chat.controllers import router as chat_router
from app.modules.essays.controllers import router as essays_router
from app.modules.materials.controllers import router as materials_router
from app.modules.quizzes.controllers import router as quizzes_router

logging.basicConfig(level=settings.LOG_LEVEL.upper())

mcp_app = mcp.http_app(path="/mcp", stateless_http=True, json_response=True)


@asynccontextmanager
async def lifespan(app: FastAPI) -> AsyncGenerator[None]:
    """Manage FastMCP sub-app lifespan and dispose SQLAlchemy pools on shutdown."""
    try:
        async with mcp_app.lifespan(app):
            yield
    finally:
        await engine.dispose()


app = FastAPI(
    title="OmniTest API",
    description="GED/SAT AI Prep Platform with RAG, Tool Calling, and MCP",
    version="1.0.0",
    docs_url="/docs",
    redoc_url="/redoc",
    lifespan=lifespan,
)

# Bearer JWT uses Authorization headers (no cookies), so restrict origins explicitly.
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins_list,
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)

register_exception_handlers(app)
add_pagination(app)


@app.middleware("http")
async def add_security_headers(request: Request, call_next: RequestResponseEndpoint) -> Response:
    """Attach DoD/OWASP baseline HTTP security headers on every API response."""
    response = await call_next(request)
    response.headers.setdefault("X-Content-Type-Options", "nosniff")
    response.headers.setdefault("X-Frame-Options", "DENY")
    response.headers.setdefault("Referrer-Policy", "strict-origin-when-cross-origin")
    if request.url.path.startswith("/api/v1/auth"):
        response.headers.setdefault("Cache-Control", "no-store")
    return response

api_v1_router = APIRouter(prefix="/api/v1")
api_v1_router.include_router(auth_router)
api_v1_router.include_router(materials_router)
api_v1_router.include_router(quizzes_router)
api_v1_router.include_router(essays_router)
api_v1_router.include_router(chat_router)
api_v1_router.include_router(analytics_router)
api_v1_router.include_router(billing_router)


@api_v1_router.get("/health", response_model=HealthResponse, tags=["Health"])
async def v1_health_check() -> HealthResponse:
    """Return service readiness under `/api/v1/health`."""
    return HealthResponse(service="omnitest", version=app.version, environment=settings.ENVIRONMENT)


app.include_router(api_v1_router)
app.router.routes.append(Route("/mcp", endpoint=mcp_app, methods=["GET", "POST", "DELETE"], include_in_schema=False))


@app.get("/", include_in_schema=False)
async def root() -> RedirectResponse:
    """Redirect root browser visits directly to interactive Swagger docs."""
    return RedirectResponse(url="/docs")


if __name__ == "__main__":
    import uvicorn

    uvicorn.run(
        "app.main:app",
        host=settings.HOST,
        port=settings.PORT,
        reload=(settings.ENVIRONMENT == "development"),
    )
