"""Provider-agnostic OpenAI-compatible AI factory (`pydantic-ai`), message adapters, and structured output."""

import asyncio
import os
import weakref
from collections.abc import Callable, Mapping, Sequence

import httpx2
from openai import AsyncOpenAI
from pydantic import BaseModel, Field
from pydantic_ai import Agent
from pydantic_ai.messages import (
    ModelMessage,
    ModelRequest,
    ModelResponse,
    TextPart,
    ToolCallPart,
    ToolReturnPart,
    UserPromptPart,
)
from pydantic_ai.models import Model
from pydantic_ai.models.fallback import FallbackModel
from pydantic_ai.models.openai import OpenAIChatModel
from pydantic_ai.providers import Provider
from pydantic_ai.providers.openai import OpenAIProvider
from pydantic_ai.providers.openai_compatible import OpenAICompatibleProvider
from pydantic_core import to_jsonable_python

from app.core.config import settings
from app.core.constants import MAX_HISTORY_TURNS
from app.core.schemas import JsonDict

os.environ.setdefault("PYDANTIC_AI_NO_BANNER", "1")
os.environ.setdefault("PYDANTIC_AI_NO_VERSION_CHECK", "1")


class ToolCallRecord(BaseModel):
    """Audit record of a validated DB tool executed during a chat response."""

    tool: str
    arguments: JsonDict = Field(default_factory=dict)
    result: JsonDict | None = None


def _as_json_dict(raw: object) -> JsonDict:
    data = to_jsonable_python(raw, fallback=str)
    return data if isinstance(data, dict) else {}


_AI_TIMEOUT = httpx2.Timeout(60.0, connect=10.0)


def build_openai_provider(base_url: str | None, api_key: str) -> Provider[AsyncOpenAI]:
    """Build an OpenAI or OpenAI-compatible provider with bounded HTTP timeouts."""
    http = httpx2.AsyncClient(timeout=_AI_TIMEOUT)
    if base_url:
        return OpenAICompatibleProvider("openai-compatible", base_url=base_url, api_key=api_key, http_client=http)
    return OpenAIProvider(api_key=api_key, http_client=http)


def build_openai_chat_model(model_name: str, base_url: str | None, api_key: str) -> OpenAIChatModel:
    """Create an OpenAI-compatible chat model pointing at OpenAI, Gemini, Ollama, or OpenRouter."""
    return OpenAIChatModel(model_name, provider=build_openai_provider(base_url, api_key))


def loop_cached[T](factory: Callable[[], T]) -> Callable[[], T]:
    """Cache `factory()` per active event loop so HTTP pools never outlive a closed loop."""
    cache: weakref.WeakKeyDictionary[asyncio.AbstractEventLoop, T] = weakref.WeakKeyDictionary()

    def _get() -> T:
        try:
            loop = asyncio.get_running_loop()
        except RuntimeError:
            return factory()
        if (cached := cache.get(loop)) is None:
            cached = cache[loop] = factory()
        return cached

    return _get


@loop_cached
def get_chat_model() -> Model:
    """Return primary chat model, wrapped in `FallbackModel` if a backup model is configured."""
    primary = build_openai_chat_model(settings.LLM_MODEL, settings.LLM_BASE_URL, settings.LLM_API_KEY)
    if not settings.LLM_FALLBACK_MODEL:
        return primary
    fallback = build_openai_chat_model(
        settings.LLM_FALLBACK_MODEL,
        settings.LLM_FALLBACK_BASE_URL or settings.LLM_BASE_URL,
        settings.LLM_FALLBACK_API_KEY or settings.LLM_API_KEY,
    )
    return FallbackModel(primary, fallback)


def to_model_messages(history: Sequence[Mapping[str, str]]) -> list[ModelMessage]:
    """Convert recent `{role, content}` turns to typed `pydantic-ai` `ModelMessage` objects."""
    messages: list[ModelMessage] = []
    for turn in history[-MAX_HISTORY_TURNS:]:
        content = turn.get("content", "")
        if turn.get("role") == "user":
            messages.append(ModelRequest(parts=[UserPromptPart(content=content)]))
        else:
            messages.append(ModelResponse(parts=[TextPart(content=content)]))
    return messages


def extract_tool_calls(messages: Sequence[ModelMessage]) -> list[ToolCallRecord]:
    """Extract ordered `ToolCallRecord` items from `pydantic-ai` run messages in `O(T)`."""
    returns: dict[str, JsonDict] = {}
    calls: list[tuple[str, JsonDict, str]] = []
    for msg in messages:
        for part in msg.parts:
            if isinstance(part, ToolCallPart):
                calls.append((part.tool_name, _as_json_dict(part.args_as_dict()), part.tool_call_id))
            elif isinstance(part, ToolReturnPart):
                returns[part.tool_call_id] = _as_json_dict(part.model_response_object())
    return [ToolCallRecord(tool=name, arguments=args, result=returns.get(cid)) for name, args, cid in calls]


@loop_cached
def _get_structured_agent() -> Agent[None, str]:
    return Agent(get_chat_model(), model_settings={"temperature": 0.2})


async def generate_structured[T: BaseModel](prompt: str, response_type: type[T]) -> T:
    """Run one typed structured generation call returning a validated `BaseModel` instance."""
    result = await _get_structured_agent().run(prompt, output_type=response_type)
    return result.output
