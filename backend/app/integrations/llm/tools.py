"""Pure domain-agnostic Gemini tool schemas and cached `FunctionDeclaration` builder."""

from collections.abc import Awaitable, Callable
from dataclasses import dataclass
from functools import lru_cache
from typing import Any

from google.genai import types
from pydantic import BaseModel, Field


class ToolCallRecord(BaseModel):
    """Audit record of a validated DB tool executed during a chat response."""

    tool: str
    arguments: dict[str, Any] = Field(default_factory=dict)
    result: Any = None


@dataclass(frozen=True)
class ToolSpec:
    """Explicit pairing of Gemini schema metadata with a validated async handler."""

    name: str
    description: str
    args_schema: type[BaseModel]
    handler: Callable[[Any], Awaitable[dict[str, Any]]]


@lru_cache(maxsize=32)
def _cached_json_schema(schema_cls: type[BaseModel]) -> dict[str, Any]:
    """Serialize and cache a Pydantic tool parameter JSON schema once per class."""
    return schema_cls.model_json_schema()


def build_function_declaration(spec: ToolSpec) -> types.FunctionDeclaration:
    """Convert a `ToolSpec` into a Gemini `FunctionDeclaration` exposing only safe args."""
    return types.FunctionDeclaration(
        name=spec.name,
        description=spec.description,
        parameters_json_schema=_cached_json_schema(spec.args_schema),
    )
