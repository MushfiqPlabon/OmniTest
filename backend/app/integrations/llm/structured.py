"""Structured JSON generation helpers backed by Gemini constrained decoding."""

import json
import re
from types import GenericAlias

from google.genai import types
from pydantic import BaseModel

from app.core.config import settings
from app.core.constants import MAX_STRUCTURED_OUTPUT_TOKENS
from app.integrations.llm.client import get_gemini_client

_FENCE_RE = re.compile(r"^```(?:json)?\s*|\s*```$")


def strip_markdown_fences(raw: str) -> str:
    """Remove optional ```json ... ``` fences surrounding model JSON output in one pass."""
    return _FENCE_RE.sub("", raw.strip()).strip()


async def _request_structured(prompt: str, schema: types.SchemaUnion) -> types.GenerateContentResponse:
    client = get_gemini_client()
    return await client.aio.models.generate_content(
        model=settings.GEMINI_MODEL,
        contents=prompt,
        config=types.GenerateContentConfig(
            response_mime_type="application/json",
            response_schema=schema,
            temperature=0.2,
            max_output_tokens=MAX_STRUCTURED_OUTPUT_TOKENS,
        ),
    )


def _read_raw_json(response: types.GenerateContentResponse) -> str:
    raw = strip_markdown_fences(response.text or "")
    if not raw:
        raise ValueError("Gemini returned an empty structured response")
    return raw


async def generate_structured[T: BaseModel](prompt: str, response_type: type[T]) -> T:
    """Ask Gemini for JSON matching `response_type`; returns a validated `BaseModel` instance."""
    response = await _request_structured(prompt, response_type)
    if isinstance(response.parsed, response_type):
        return response.parsed
    return response_type.model_validate_json(_read_raw_json(response))


async def generate_structured_list[T: BaseModel](prompt: str, item_type: type[T]) -> list[T]:
    """Ask Gemini for a JSON array of `item_type` objects and return validated models."""
    response = await _request_structured(prompt, GenericAlias(list, (item_type,)))
    if isinstance(response.parsed, list):
        return [item for item in response.parsed if isinstance(item, item_type)]
    decoded = json.loads(_read_raw_json(response))
    if not isinstance(decoded, list):
        raise ValueError("Expected JSON array from Gemini structured response")
    return [item_type.model_validate(item) for item in decoded]
