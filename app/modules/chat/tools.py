"""Canonical DB-backed tool runners and user-scoped chat tool factories.

When it runs: Shared by both `ChatService.chat` (`POST /chat`) and the FastMCP server.
How & why: Locks `user_id` inside closures so Gemini cannot request another
student's ID, and opens an isolated `AsyncSessionLocal()` per tool call.
"""

from typing import Any

from app.core.database import AsyncSessionLocal
from app.core.utils import average_percentage
from app.integrations.llm.tools import GenerateQuizArgs, GetProgressArgs, SearchMaterialsArgs, ToolSpec
from app.modules.essays.repositories import EssayRepository
from app.modules.essays.services import EssayService
from app.modules.materials.repositories import MaterialRepository
from app.modules.materials.services import MaterialService
from app.modules.quizzes.repositories import QuizRepository
from app.modules.quizzes.services import QuizService


async def run_generate_practice_quiz(user_id: int, args: GenerateQuizArgs) -> dict[str, Any]:
    """Generate and persist a practice quiz for `user_id` in an isolated DB session."""
    async with AsyncSessionLocal() as session:
        service = QuizService(QuizRepository(session))
        quiz = await service.generate_ai_practice_quiz(
            user_id=user_id,
            subject=args.subject,
            topic=args.topic,
            difficulty=args.difficulty,
            num_questions=args.num_questions,
            question_type=args.question_type,
        )
    return {
        "status": "success",
        "quiz_id": quiz.id,
        "title": quiz.title,
        "questions_count": len(quiz.questions),
    }


async def run_search_study_materials(args: SearchMaterialsArgs) -> dict[str, Any]:
    """Search study materials via pgvector similarity in an isolated DB session."""
    async with AsyncSessionLocal() as session:
        service = MaterialService(MaterialRepository(session))
        chunks = await service.search_chunks(query=args.query, limit=args.limit)
    return {
        "status": "success",
        "results": [
            {
                "material_id": chunk.material_id,
                "title": chunk.material_title,
                "content_preview": chunk.content[:200],
                "similarity": chunk.similarity,
            }
            for chunk in chunks
        ],
    }


async def run_get_student_progress(user_id: int, args: GetProgressArgs) -> dict[str, Any]:
    """Summarize quiz and essay analytics for one student, optionally filtered by subject."""
    clean_subject = args.subject.strip().lower() if args.subject else None
    async with AsyncSessionLocal() as session:
        quiz_attempts = await QuizService(QuizRepository(session)).get_attempts(user_id=user_id, subject=clean_subject)
        essays = await EssayService(EssayRepository(session)).get_student_essays(user_id=user_id, subject=clean_subject)

    return {
        "status": "success",
        "subject_filter": clean_subject,
        "quiz_attempts": len(quiz_attempts),
        "avg_quiz_score": average_percentage([(a.score, a.max_score) for a in quiz_attempts]),
        "essay_submissions": len(essays),
        "avg_essay_score": average_percentage([(e.score, e.max_score) for e in essays]),
    }


def build_chat_tools(user_id: int) -> list[ToolSpec]:
    """Return the validated chat tool suite strictly bound to `user_id`."""

    async def _quiz(args: GenerateQuizArgs) -> dict[str, Any]:
        return await run_generate_practice_quiz(user_id, args)

    async def _progress(args: GetProgressArgs) -> dict[str, Any]:
        return await run_get_student_progress(user_id, args)

    return [
        ToolSpec(
            name="generate_practice_quiz",
            description="Generate and save a practice quiz for the student in the database.",
            args_schema=GenerateQuizArgs,
            handler=_quiz,
        ),
        ToolSpec(
            name="get_student_progress",
            description="Get the current student's quiz and essay progress analytics.",
            args_schema=GetProgressArgs,
            handler=_progress,
        ),
        ToolSpec(
            name="search_study_materials",
            description="Search study materials by semantic meaning using pgvector.",
            args_schema=SearchMaterialsArgs,
            handler=run_search_study_materials,
        ),
    ]
