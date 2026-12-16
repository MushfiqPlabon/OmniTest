"""Canonical DB-backed tool runners and `pydantic-ai` GED/SAT Tutor Agent."""

import logging
from collections.abc import Awaitable
from typing import Annotated

from pydantic import Field
from pydantic_ai import Agent, RunContext
from sqlalchemy import select

from app.core.constants import MAX_CHAT_OUTPUT_TOKENS, MIN_RAG_SIMILARITY
from app.core.database import AsyncSessionLocal
from app.core.repository import build_score_stats_subquery
from app.core.schemas import DifficultyLevel, JsonDict, QuestionType, SlugField, normalize_optional_slug
from app.integrations.ai import get_chat_model, loop_cached
from app.modules.chat.schemas import GenerateQuizArgs, GetProgressArgs, SearchMaterialsArgs
from app.modules.essays.models import Essay, EssayPrompt
from app.modules.materials.repositories import MaterialRepository
from app.modules.materials.schemas import KnowledgeChunkResponse
from app.modules.materials.services import MaterialService
from app.modules.quizzes.models import Quiz, QuizAttempt
from app.modules.quizzes.repositories import QuizRepository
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
    """Generate and persist a practice quiz for `user_id` in an isolated DB session."""
    async with AsyncSessionLocal() as session:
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


async def run_get_student_progress(user_id: int, args: GetProgressArgs) -> JsonDict:
    """Summarize quiz and essay analytics in a single SQL query for one student."""
    clean_subject = normalize_optional_slug(args.subject)
    quiz_sq = build_score_stats_subquery(
        QuizAttempt, user_id, parent_rel=QuizAttempt.quiz, parent_subject_col=Quiz.subject, subject=clean_subject, prefix="q"
    )
    essay_sq = build_score_stats_subquery(
        Essay, user_id, parent_rel=Essay.prompt, parent_subject_col=EssayPrompt.subject, subject=clean_subject, prefix="e"
    )
    async with AsyncSessionLocal() as session:
        q_count, q_avg, e_count, e_avg = (
            await session.execute(select(quiz_sq.c.q_count, quiz_sq.c.q_avg, essay_sq.c.e_count, essay_sq.c.e_avg))
        ).one()
    return {
        "status": "success",
        "subject_filter": clean_subject,
        "quiz_attempts": int(q_count or 0),
        "avg_quiz_score": round(float(q_avg or 0.0), 1),
        "essay_submissions": int(e_count or 0),
        "avg_essay_score": round(float(e_avg or 0.0), 1),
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
    async def generate_practice_quiz(
        ctx: RunContext[int],
        subject: SlugField,
        topic: SlugField,
        difficulty: DifficultyLevel = "medium",
        num_questions: Annotated[int, Field(ge=1, le=10)] = 5,
        question_type: QuestionType = "mcq",
    ) -> JsonDict:
        """Generate and save a practice quiz for the logged-in student."""
        args = GenerateQuizArgs(
            subject=subject, topic=topic, difficulty=difficulty, num_questions=num_questions, question_type=question_type
        )
        return await _safe_tool("generate_practice_quiz", run_generate_practice_quiz(ctx.deps, args))

    @agent.tool
    async def get_student_progress(ctx: RunContext[int], subject: str | None = None) -> JsonDict:
        """Get the current student's quiz and essay progress analytics."""
        return await _safe_tool("get_student_progress", run_get_student_progress(ctx.deps, GetProgressArgs(subject=subject)))

    @agent.tool_plain
    async def search_study_materials(
        query: Annotated[str, Field(min_length=1, max_length=500)],
        limit: Annotated[int, Field(ge=1, le=20)] = 5,
    ) -> JsonDict:
        """Search curriculum study materials by semantic meaning and keywords."""
        return await _safe_tool(
            "search_study_materials", run_search_study_materials(SearchMaterialsArgs(query=query, limit=limit))
        )

    return agent
