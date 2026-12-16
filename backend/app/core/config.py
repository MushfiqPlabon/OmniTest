"""Application configuration loader.

Reads OS environment variables first and `.env` second into `Settings`.
"""

from typing import Annotated, Literal, Self

from pydantic import BeforeValidator, Field, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

from app.core.base import DEFAULT_DATABASE_URL, normalize_async_database_url


def _empty_to_none(value: object) -> object:
    return None if isinstance(value, str) and not value.strip() else value


OptionalStr = Annotated[str | None, BeforeValidator(_empty_to_none)]
DatabaseUrl = Annotated[str, BeforeValidator(normalize_async_database_url)]


class Settings(BaseSettings):
    """Typed settings loaded once at startup from OS env vars and `.env`."""

    model_config = SettingsConfigDict(env_file=".env", env_file_encoding="utf-8", extra="ignore")

    SECRET_KEY: str = Field(..., min_length=16, description="Cryptographic secret key for JWTs & TOTP")
    LLM_API_KEY: str = Field(..., min_length=1, description="OpenAI-compatible LLM API key")

    LLM_BASE_URL: OptionalStr = Field(default=None, description="OpenAI-compatible base URL")
    LLM_MODEL: str = Field(default="gpt-4o-mini", description="Primary chat model")
    LLM_FALLBACK_MODEL: OptionalStr = Field(default=None, description="Optional fallback model")
    LLM_FALLBACK_BASE_URL: OptionalStr = Field(default=None, description="Optional fallback base URL")
    LLM_FALLBACK_API_KEY: OptionalStr = Field(default=None, description="Optional fallback API key")

    EMBEDDING_MODEL: str = Field(default="text-embedding-3-small", description="Embedding model name")
    EMBEDDING_BASE_URL: OptionalStr = Field(default=None, description="Optional embedding base URL")
    EMBEDDING_API_KEY: OptionalStr = Field(default=None, description="Optional embedding API key")

    DATABASE_URL: DatabaseUrl = Field(default=DEFAULT_DATABASE_URL, description="Async PostgreSQL URL")
    DB_USE_NULL_POOL: bool = Field(default=False, description="Force NullPool for serverless runtimes")

    ACCESS_TOKEN_EXPIRE_MINUTES: int = 60
    ALGORITHM: Literal["HS256", "HS384", "HS512"] = "HS256"

    APP_BASE_URL: str = Field(default="http://localhost:5173", description="Public frontend base URL")
    API_PUBLIC_URL: str = Field(default="http://localhost:8000", description="Public backend base URL")
    CORS_ORIGINS: str = Field(default="http://localhost:5173", description="Comma-separated CORS origins")
    ENABLE_DEMO_ACCOUNTS: bool = Field(default=True, description="Seed default demo accounts")

    EMAIL_PROVIDER: Literal["console", "brevo", "smtp"] = "console"
    EMAIL_FROM: str = "OmniTest <no-reply@omnitest.local>"
    BREVO_API_KEY: str = ""
    SMTP_HOST: str = "localhost"
    SMTP_PORT: int = 1025
    SMTP_USER: str = ""
    SMTP_PASSWORD: str = ""
    SMTP_USE_TLS: bool = False

    STRIPE_SECRET_KEY: str = ""
    STRIPE_WEBHOOK_SECRET: str = ""
    STRIPE_PRICE_PRO: str = ""
    STRIPE_PRICE_INSTITUTIONAL: str = ""
    SSLCOMMERZ_STORE_ID: str = ""
    SSLCOMMERZ_STORE_PASS: str = ""
    SSLCOMMERZ_SANDBOX: bool = True
    ENABLE_DEMO_BILLING: bool = True

    ENVIRONMENT: str = "development"
    LOG_LEVEL: str = "INFO"
    HOST: str = "127.0.0.1"
    PORT: int = 8000

    @model_validator(mode="after")
    def _validate_runtime_settings(self) -> Self:
        """Enforce 32+ char SECRET_KEY in production."""
        _min_prod_secret_len = 32
        if self.ENVIRONMENT.lower() == "production" and len(self.SECRET_KEY) < _min_prod_secret_len:
            raise ValueError("SECRET_KEY must be at least 32 characters in production")
        return self

    @property
    def cors_origins_list(self) -> list[str]:
        """Parse comma-separated `CORS_ORIGINS` into a clean list for Starlette middleware."""
        return [origin.strip() for origin in self.CORS_ORIGINS.split(",") if origin.strip()]


settings = Settings()
