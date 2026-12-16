"""Provider-agnostic OpenAI-compatible AI factory (`pydantic-ai`), message adapters, and structured output."""

import asyncio
import json
import os
import weakref
from collections.abc import Callable, Mapping, Sequence

from pydantic import BaseModel, Field, JsonValue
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
from pydantic_ai.providers.openai import OpenAIProvider

from app.core.config import settings
from app.core.constants import MAX_HISTORY_TURNS, MAX_STRUCTURED_OUTPUT_TOKENS
from app.core.schemas import JsonDict

os.environ.setdefault("PYDANTIC_AI_NO_BANNER", "1")
os.environ.setdefault("PYDANTIC_AI_NO_VERSION_CHECK", "1")


class ToolCallRecord(BaseModel):
    """Audit record of a validated DB tool executed during a chat response."""

    tool: str
    arguments: JsonDict = Field(default_factory=dict)
    result: JsonDict | None = None


def _as_json_value(value: object) -> JsonValue:
    if value is None or isinstance(value, (bool, int, float, str)):
        return value
    if isinstance(value, list):
        return [_as_json_value(item) for item in value]
    if isinstance(value, dict):
        return {str(k): _as_json_value(v) for k, v in value.items()}
    return str(value)


def _to_json_dict(raw: object) -> JsonDict:
    if isinstance(raw, dict):
        return {str(k): _as_json_value(v) for k, v in raw.items()}
    if isinstance(raw, str):
        try:
            parsed = json.loads(raw)
            if isinstance(parsed, dict):
                return {str(k): _as_json_value(v) for k, v in parsed.items()}
        except ValueError:
            pass
        return {"text": raw}
    return {} if raw is None else {"value": str(raw)}


def build_openai_chat_model(model_name: str, base_url: str | None, api_key: str) -> OpenAIChatModel:
    """Create an OpenAI-compatible chat model pointing at OpenAI, Gemini, Ollama, or OpenRouter."""
    return OpenAIChatModel(model_name, provider=OpenAIProvider(base_url=base_url or None, api_key=api_key))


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
                calls.append((part.tool_name, _to_json_dict(part.args), part.tool_call_id))
            elif isinstance(part, ToolReturnPart):
                returns[part.tool_call_id] = _to_json_dict(part.content)
    return [ToolCallRecord(tool=name, arguments=args, result=returns.get(cid)) for name, args, cid in calls]


async def generate_structured[T: BaseModel](prompt: str, response_type: type[T], *, model: Model | None = None) -> T:
    """Run one typed structured generation call returning a validated `BaseModel` instance."""
    agent = Agent(
        model or get_chat_model(),
        output_type=response_type,
        model_settings={"temperature": 0.2, "max_tokens": MAX_STRUCTURED_OUTPUT_TOKENS},
    )
    result = await agent.run(prompt)
    return result.output
