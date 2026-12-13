"""Domain-agnostic two-turn Gemini chat gateway with concurrent tool execution."""

import asyncio
import logging
from collections.abc import Sequence
from functools import lru_cache

from google.genai import types
from pydantic import ValidationError as PydanticValidationError

from app.core.config import settings
from app.core.constants import MAX_CHAT_OUTPUT_TOKENS, MAX_HISTORY_TURNS
from app.core.schemas import JsonDict
from app.integrations.llm.client import get_gemini_client
from app.integrations.llm.tools import ToolCallRecord, ToolSpecProtocol, build_function_declaration

logger = logging.getLogger("omnitest.gemini")


@lru_cache(maxsize=8)
def _no_tools_config(system_instruction: str) -> types.GenerateContentConfig:
    """Cache follow-up synthesis configs per system instruction."""
    return types.GenerateContentConfig(
        system_instruction=system_instruction,
        temperature=0.3,
        max_output_tokens=MAX_CHAT_OUTPUT_TOKENS,
    )


def _build_chat_config(
    system_instruction: str, tools: Sequence[ToolSpecProtocol] | None = None
) -> types.GenerateContentConfig:
    """Build Gemini chat config with system prompt, token cap, and optional tools."""
    if not tools:
        return _no_tools_config(system_instruction)
    return types.GenerateContentConfig(
        system_instruction=system_instruction,
        tools=[types.Tool(function_declarations=[build_function_declaration(s) for s in tools])],
        temperature=0.3,
        max_output_tokens=MAX_CHAT_OUTPUT_TOKENS,
    )


def _build_contents(history: list[dict[str, str]], user_prompt: str) -> list[types.Content]:
    """Convert recent history turns and formatted user prompt to Gemini `Content`s."""
    contents = [
        types.Content(
            role="user" if turn.get("role") == "user" else "model",
            parts=[types.Part.from_text(text=turn.get("content", ""))],
        )
        for turn in history[-MAX_HISTORY_TURNS:]
    ]
    contents.append(types.Content(role="user", parts=[types.Part.from_text(text=user_prompt)]))
    return contents


async def _run_single_tool(spec: ToolSpecProtocol | None, fn_name: str, fn_args: JsonDict) -> JsonDict:
    """Validate arguments against `spec.args_schema`, invoke handler, and sanitize errors."""
    if spec is None:
        return {"status": "error", "message": f"Unknown tool '{fn_name}'"}
    try:
        return await spec.invoke(fn_args)
    except PydanticValidationError:
        return {"status": "error", "message": f"Invalid arguments for tool '{fn_name}'"}
    except Exception:
        logger.exception("Chat tool '%s' execution failed", fn_name)
        return {"status": "error", "message": "Tool execution failed."}


async def _execute_tool_calls(
    function_calls: Sequence[types.FunctionCall],
    tool_map: dict[str, ToolSpecProtocol],
) -> tuple[list[ToolCallRecord], list[types.Part]]:
    """Run Gemini-requested tools concurrently via `asyncio.gather` and package responses."""
    parsed: list[tuple[str, JsonDict]] = [(fc.name or "", dict(fc.args or {})) for fc in function_calls]
    results = await asyncio.gather(*(_run_single_tool(tool_map.get(name), name, args) for name, args in parsed))
    executed = [ToolCallRecord(tool=name, arguments=args, result=res) for (name, args), res in zip(parsed, results, strict=True)]
    parts = [
        types.Part.from_function_response(name=name, response={"result": res})
        for (name, _), res in zip(parsed, results, strict=True)
    ]
    return executed, parts


async def chat_with_tools(
    system_instruction: str,
    user_prompt: str,
    history: list[dict[str, str]],
    tools: Sequence[ToolSpecProtocol],
) -> tuple[str, list[ToolCallRecord]]:
    """Send a chat turn to Gemini, execute any requested tools concurrently, and return reply."""
    client = get_gemini_client()
    contents = _build_contents(history, user_prompt)
    response = await client.aio.models.generate_content(
        model=settings.GEMINI_MODEL,
        contents=contents,
        config=_build_chat_config(system_instruction, tools),
    )
    if not response.function_calls or not response.candidates or not response.candidates[0].content:
        reply = (getattr(response, "text", None) or "").strip()
        return reply or "I am here to help you study.", []

    executed_calls, tool_parts = await _execute_tool_calls(response.function_calls, {s.name: s for s in tools})
    contents.append(response.candidates[0].content)
    contents.append(types.Content(role="user", parts=tool_parts))

    final = await client.aio.models.generate_content(
        model=settings.GEMINI_MODEL,
        contents=contents,
        config=_build_chat_config(system_instruction),
    )
    final_reply = (getattr(final, "text", None) or "").strip()
    return final_reply or "Completed requested action.", executed_calls
