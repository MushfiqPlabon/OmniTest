"""Canonical DB-backed tool runners and `pydantic-ai` GED/SAT Tutor Agent."""

import logging
from collections.abc import Awaitable

from pydantic_ai import Agent, RunContext

from app.core.constants import MAX_CHAT_OUTPUT_TOKENS, MIN_RAG_SIMILARITY
from app.core.database import AsyncSessionLocal
from app.core.exceptions import PaymentRequiredError
from app.core.schemas import JsonDict, normalize_optional_slug
from app.integrations.ai import get_chat_model, loop_cached
from app.modules.analytics.repositories import fetch_student_progress_stats
from app.modules.auth.repositories import AuthRepository
from app.modules.billing.repositories import BillingRepository
from app.modules.billing.services import BillingService
from app.modules.chat.schemas import SearchMaterialsArgs
from app.modules.materials.repositories import MaterialRepository
from app.modules.materials.schemas import KnowledgeChunkResponse
from app.modules.materials.services import MaterialService
from app.modules.quizzes.repositories import QuizRepository
from app.modules.quizzes.schemas import GenerateQuizArgs
from app.modules.quizzes.services import QuizService

logger = logging.getLogger("omnitest.chat.tools")

TUTOR_SYSTEM_INSTRUCTION = """You are an expert GED and Digital SAT tutor.
Your role is to help students learn by answering questions, generating practice quizzes, and searching study materials.

Guidelines:
- Ground curriculum answers in the provided study materials and cite their document titles.
- If no relevant study materials were found, explicitly inform the student that no matching study materials were found in the knowledge base instead of guessing from memory.
- Use `search_study_materials` when a follow-up question needs additional guide content.
- Use `generate_practice_quiz` when the student asks to generate or create a practice quiz.
- Use `get_student_progress` when the student asks about their quiz or essay scores or progress.
- Keep explanations clear, accurate, and encouraging.
"""


async def run_generate_practice_quiz(user_id: int, args: GenerateQuizArgs) -> JsonDict:
    """Generate and persist a practice quiz for `user_id` after verifying daily quota."""
    async with AsyncSessionLocal() as session:
        user = await AuthRepository(session).get_active_auth_user(user_id)
        if user is not None:
            try:
                await BillingService(BillingRepository(session)).enforce_quota(user, "quiz_gen")
            except PaymentRequiredError as exc:
                return {"status": "quota_exceeded", "message": exc.message}
        quiz = await QuizService(QuizRepository(session)).generate_ai_practice_quiz(user_id=user_id, args=args)
    return {"status": "success", "quiz_id": quiz.id, "title": quiz.title, "questions_count": len(quiz.questions)}


async def search_study_chunks(query: str, limit: int = 5) -> list[KnowledgeChunkResponse]:
    """Search study material chunks via Hybrid RAG in an isolated DB session."""
    async with AsyncSessionLocal() as session:
        service = MaterialService(MaterialRepository(session))
        return await service.search_chunks(query=query, limit=limit, min_similarity=MIN_RAG_SIMILARITY)


async def run_search_study_materials(args: SearchMaterialsArgs) -> JsonDict:
    """Search study materials for LLM tool calls."""
    chunks = await search_study_chunks(query=args.query, limit=args.limit)
    return {
        "status": "success",
        "results": [
            {
                "material_id": c.material_id,
                "title": c.material_title,
                "content_preview": c.content[:200],
                "similarity": c.similarity,
            }
            for c in chunks
        ],
    }


async def run_get_student_progress(user_id: int, subject: str | None = None) -> JsonDict:
    """Summarize quiz and essay analytics in a single SQL query for one student."""
    clean_subject = normalize_optional_slug(subject)
    async with AsyncSessionLocal() as session:
        q_count, q_avg, e_count, e_avg = await fetch_student_progress_stats(session, user_id, clean_subject)
    return {
        "status": "success",
        "subject_filter": clean_subject,
        "quiz_attempts": q_count,
        "avg_quiz_score": round(q_avg or 0.0, 1),
        "essay_submissions": e_count,
        "avg_essay_score": round(e_avg or 0.0, 1),
    }


async def _safe_tool(name: str, coro: Awaitable[JsonDict]) -> JsonDict:
    try:
        return await coro
    except Exception:
        logger.exception("Chat tool '%s' execution failed", name)
        return {"status": "error", "message": "Tool execution failed."}


@loop_cached
def get_tutor_agent() -> Agent[int, str]:
    """Return the cached `pydantic-ai` Tutor Agent with `user_id` strictly scoped via `RunContext[int]`."""
    agent: Agent[int, str] = Agent(
        get_chat_model(),
        deps_type=int,
        output_type=str,
        instructions=TUTOR_SYSTEM_INSTRUCTION,
        model_settings={"temperature": 0.3, "max_tokens": MAX_CHAT_OUTPUT_TOKENS},
    )

    @agent.tool
    async def generate_practice_quiz(ctx: RunContext[int], args: GenerateQuizArgs) -> JsonDict:
        """Generate and save a practice quiz for the logged-in student."""
        return await _safe_tool("generate_practice_quiz", run_generate_practice_quiz(ctx.deps, args))

    @agent.tool
    async def get_student_progress(ctx: RunContext[int], subject: str | None = None) -> JsonDict:
        """Get the current student's quiz and essay progress analytics."""
        return await _safe_tool("get_student_progress", run_get_student_progress(ctx.deps, subject))

    @agent.tool_plain
    async def search_study_materials(args: SearchMaterialsArgs) -> JsonDict:
        """Search curriculum study materials by semantic meaning and keywords."""
        return await _safe_tool("search_study_materials", run_search_study_materials(args))

    return agent
