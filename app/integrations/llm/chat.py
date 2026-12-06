"""Two-turn Gemini chat gateway with RAG context framing and validated tools."""

import logging
from collections.abc import Sequence
from typing import Any

from google.genai import types
from pydantic import ValidationError as PydanticValidationError

from app.core.config import settings
from app.core.constants import MAX_CHAT_OUTPUT_TOKENS, MAX_HISTORY_TURNS
from app.integrations.llm.client import get_gemini_client
from app.integrations.llm.tools import ToolCallRecord, ToolSpec, build_function_declaration

logger = logging.getLogger("omnitest.gemini")

SYSTEM_INSTRUCTION = """You are an expert GED and Digital SAT tutor.
Your role is to help students learn by answering questions, generating practice quizzes, and searching study materials.

Guidelines:
- Ground curriculum answers in the provided study materials and cite their document titles.
- If no relevant study materials were found, explicitly inform the student that no matching study materials were found in the knowledge base instead of guessing from memory.
- Use `search_study_materials` when a follow-up question needs additional guide content.
- Use `generate_practice_quiz` when the student asks to generate or create a practice quiz.
- Use `get_student_progress` when the student asks about their quiz or essay scores or progress.
- Keep explanations clear, accurate, and encouraging.
"""


def _build_chat_config(tools: Sequence[ToolSpec] | None = None) -> types.GenerateContentConfig:
    """Build Gemini chat config with system prompt, token cap, and optional tools."""
    gemini_tools = [types.Tool(function_declarations=[build_function_declaration(s) for s in tools])] if tools else None
    return types.GenerateContentConfig(
        system_instruction=SYSTEM_INSTRUCTION,
        tools=gemini_tools,
        temperature=0.3,
        max_output_tokens=MAX_CHAT_OUTPUT_TOKENS,
    )


def _build_contents(history: list[dict[str, str]], message: str, rag_context: str | None) -> list[types.Content]:
    """Convert chat history, retrieved study chunks, and user message to Gemini Contents."""
    contents = [
        types.Content(
            role="user" if turn.get("role") == "user" else "model",
            parts=[types.Part.from_text(text=turn.get("content", ""))],
        )
        for turn in history[-MAX_HISTORY_TURNS:]
        if turn.get("role") != "system"
    ]
    context_block = (
        f"<study_materials>\n{rag_context}\n</study_materials>"
        if rag_context
        else "No relevant study materials were found in the knowledge base."
    )
    contents.append(types.Content(role="user", parts=[types.Part.from_text(text=f"{context_block}\n\nQuestion: {message}")]))
    return contents


async def _run_single_tool(spec: ToolSpec | None, fn_name: str, fn_args: dict[str, Any]) -> dict[str, Any]:
    """Validate arguments against `spec.args_schema`, invoke handler, and sanitize errors."""
    if spec is None:
        return {"status": "error", "message": f"Unknown tool '{fn_name}'"}
    try:
        validated = spec.args_schema.model_validate(fn_args)
    except PydanticValidationError:
        return {"status": "error", "message": f"Invalid arguments for tool '{fn_name}'"}
    try:
        return await spec.handler(validated)
    except Exception:
        logger.exception("Chat tool '%s' execution failed", fn_name)
        return {"status": "error", "message": "Tool execution failed."}


async def _execute_tool_calls(
    function_calls: list[Any],
    tool_map: dict[str, ToolSpec],
) -> tuple[list[dict[str, Any]], list[types.Part]]:
    """Run Gemini-requested tools and package sanitized results for follow-up synthesis."""
    executed: list[dict[str, Any]] = []
    parts: list[types.Part] = []

    for tool_call in function_calls:
        tool_name = tool_call.name
        tool_args = dict(tool_call.args or {})
        result_data = await _run_single_tool(tool_map.get(tool_name), tool_name, tool_args)
        executed.append(ToolCallRecord(tool=tool_name, arguments=tool_args, result=result_data).model_dump())
        parts.append(types.Part.from_function_response(name=tool_name, response={"result": result_data}))

    return executed, parts


async def chat_with_tools(
    message: str,
    history: list[dict[str, str]],
    rag_context: str | None,
    tools: Sequence[ToolSpec],
) -> tuple[str, list[dict[str, Any]]]:
    """Send a chat turn to Gemini, execute any requested tools, and return the final reply."""
    client = get_gemini_client()
    contents = _build_contents(history, message, rag_context)
    response = await client.aio.models.generate_content(
        model=settings.GEMINI_MODEL, contents=contents, config=_build_chat_config(tools)
    )
    if not response.function_calls or not response.candidates or not response.candidates[0].content:
        reply = (getattr(response, "text", None) or "").strip()
        return reply or "I am here to help you study for GED and SAT exams.", []

    executed_calls, tool_parts = await _execute_tool_calls(response.function_calls, {s.name: s for s in tools})
    contents.append(response.candidates[0].content)
    contents.append(types.Content(role="user", parts=tool_parts))

    final = await client.aio.models.generate_content(
        model=settings.GEMINI_MODEL, contents=contents, config=_build_chat_config()
    )
    final_reply = (getattr(final, "text", None) or "").strip()
    return final_reply or "Completed requested action.", executed_calls
