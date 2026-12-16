"""Application configuration loader.

Reads OS environment variables first and `.env` second into the typed
`Settings` object used across the backend. Missing required secrets
(`SECRET_KEY`, `LLM_API_KEY`) stop the application immediately at startup.
"""

from typing import Literal, Self

from pydantic import Field, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

from app.core.base import DEFAULT_DATABASE_URL, normalize_async_database_url


class Settings(BaseSettings):
    """Typed settings loaded once at startup from OS env vars and `.env`."""

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    # Required secrets: the app refuses to boot if either is missing.
    SECRET_KEY: str = Field(..., min_length=16, description="Cryptographic secret key for signing JWTs")
    LLM_API_KEY: str = Field(..., min_length=1, description="OpenAI-compatible LLM API key")

    # Provider-agnostic OpenAI-compatible AI settings; leave BASE_URL unset for OpenAI.
    LLM_BASE_URL: str | None = Field(default=None, description="OpenAI-compatible base URL (Gemini, Ollama, OpenRouter)")
    LLM_MODEL: str = Field(default="gpt-4o-mini", description="Primary chat and structured output model")
    LLM_FALLBACK_MODEL: str | None = Field(default=None, description="Optional fallback model on 429/503 errors")
    LLM_FALLBACK_BASE_URL: str | None = Field(default=None, description="Optional fallback OpenAI-compatible base URL")
    LLM_FALLBACK_API_KEY: str | None = Field(default=None, description="Optional fallback API key (defaults to LLM_API_KEY)")

    EMBEDDING_MODEL: str = Field(default="text-embedding-3-small", description="Embedding model name")
    EMBEDDING_BASE_URL: str | None = Field(default=None, description="Optional embedding base URL (defaults to LLM_BASE_URL)")
    EMBEDDING_API_KEY: str | None = Field(default=None, description="Optional embedding API key (defaults to LLM_API_KEY)")

    # Database
    DATABASE_URL: str = Field(
        default=DEFAULT_DATABASE_URL,
        description="Async PostgreSQL connection string",
    )

    # JWT settings
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 60
    ALGORITHM: Literal["HS256", "HS384", "HS512"] = "HS256"

    # Security & demo toggles
    CORS_ORIGINS: str = Field(default="http://localhost:5173", description="Comma-separated allowed CORS origins")
    ENABLE_DEMO_ACCOUNTS: bool = Field(default=True, description="Seed default demo accounts in non-production setups")

    # App server
    ENVIRONMENT: str = "development"
    LOG_LEVEL: str = "INFO"
    HOST: str = "0.0.0.0"
    PORT: int = 8000

    @model_validator(mode="after")
    def _validate_runtime_settings(self) -> Self:
        """Normalize blank AI overrides, normalize DATABASE_URL, and enforce strong SECRET_KEY."""
        for field_name in (
            "LLM_BASE_URL",
            "LLM_FALLBACK_MODEL",
            "LLM_FALLBACK_BASE_URL",
            "LLM_FALLBACK_API_KEY",
            "EMBEDDING_BASE_URL",
            "EMBEDDING_API_KEY",
        ):
            val = getattr(self, field_name)
            if isinstance(val, str) and not val.strip():
                setattr(self, field_name, None)
        self.DATABASE_URL = normalize_async_database_url(self.DATABASE_URL)
        if self.ENVIRONMENT.lower() == "production" and len(self.SECRET_KEY) < 32:
            raise ValueError("SECRET_KEY must be at least 32 characters in production")
        return self

    @property
    def cors_origins_list(self) -> list[str]:
        """Parse comma-separated `CORS_ORIGINS` into a clean list for Starlette middleware."""
        return [origin.strip() for origin in self.CORS_ORIGINS.split(",") if origin.strip()]


settings = Settings()
