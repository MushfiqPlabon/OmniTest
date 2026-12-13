"""Pure domain-agnostic Gemini tool schemas and cached `FunctionDeclaration` builder."""

from collections.abc import Awaitable, Callable
from dataclasses import dataclass
from functools import lru_cache
from typing import Protocol

from google.genai import types
from pydantic import BaseModel, Field

from app.core.schemas import JsonDict


class ToolCallRecord(BaseModel):
    """Audit record of a validated DB tool executed during a chat response."""

    tool: str
    arguments: JsonDict = Field(default_factory=dict)
    result: JsonDict | None = None


class ToolSpecProtocol(Protocol):
    """Type-erased interface for heterogeneous validated tool specs."""

    @property
    def name(self) -> str: ...

    @property
    def description(self) -> str: ...

    @property
    def args_schema(self) -> type[BaseModel]: ...

    async def invoke(self, raw_args: JsonDict) -> JsonDict: ...


@dataclass(frozen=True)
class ToolSpec[ArgsT: BaseModel]:
    """Explicit pairing of Gemini schema metadata with a validated async handler."""

    name: str
    description: str
    args_schema: type[ArgsT]
    handler: Callable[[ArgsT], Awaitable[JsonDict]]

    async def invoke(self, raw_args: JsonDict) -> JsonDict:
        """Validate raw JSON arguments against `args_schema` and invoke the handler."""
        return await self.handler(self.args_schema.model_validate(raw_args))


@lru_cache(maxsize=32)
def _cached_json_schema(schema_cls: type[BaseModel]) -> JsonDict:
    """Serialize and cache a Pydantic tool parameter JSON schema once per class."""
    return schema_cls.model_json_schema()


def build_function_declaration(spec: ToolSpecProtocol) -> types.FunctionDeclaration:
    """Convert a `ToolSpecProtocol` into a Gemini `FunctionDeclaration` exposing only safe args."""
    return types.FunctionDeclaration(
        name=spec.name,
        description=spec.description,
        parameters_json_schema=_cached_json_schema(spec.args_schema),
    )
