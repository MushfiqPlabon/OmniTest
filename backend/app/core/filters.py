"""Shared base fastapi-filter definition for curriculum list endpoints."""

from fastapi_filter.contrib.sqlalchemy import Filter
from pydantic import field_validator

from app.core.schemas import normalize_optional_slug


class SearchFilterFields(Filter):
    """Shared filter query fields for study materials, quizzes, and essay prompts."""

    subject: str | None = None
    topic: str | None = None
    difficulty: str | None = None
    search: str | None = None

    @field_validator("subject", "topic", "difficulty", mode="after")
    @classmethod
    def _normalize_slug_fields(cls, value: str | None) -> str | None:
        """Normalize optional slug filters and convert blank values to `None`."""
        return normalize_optional_slug(value)

    @field_validator("search", mode="after")
    @classmethod
    def _normalize_search_field(cls, value: str | None) -> str | None:
        """Trim keyword searches and drop empty strings so SQL avoids `ILIKE '%%'` scans."""
        if value is None:
            return None
        clean = value.strip()
        return clean or None
