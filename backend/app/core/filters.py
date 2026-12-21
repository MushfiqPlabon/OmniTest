"""Shared base fastapi-filter definition for curriculum list endpoints."""

from typing import Annotated

from fastapi_filter.contrib.sqlalchemy import Filter
from pydantic import BeforeValidator

from app.core.schemas import normalize_optional_slug


def _strip_optional_text(value: object) -> str | None:
    if value is None:
        return None
    clean = str(value).strip()
    return clean or None


OptionalSlug = Annotated[str | None, BeforeValidator(normalize_optional_slug)]
OptionalSearch = Annotated[str | None, BeforeValidator(_strip_optional_text)]


class SearchFilterFields(Filter):
    """Shared filter query fields for study materials, quizzes, and essay prompts."""

    subject: OptionalSlug = None
    topic: OptionalSlug = None
    difficulty: OptionalSlug = None
    search: OptionalSearch = None
