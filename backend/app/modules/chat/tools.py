"""Canonical DB-backed tool runners and user-scoped chat tool factories."""

from sqlalchemy import select

from app.core.constants import MIN_RAG_SIMILARITY
from app.core.database import AsyncSessionLocal
from app.core.repository import build_score_stats_subquery
from app.core.schemas import JsonDict, normalize_optional_slug
from app.integrations.llm.tools import ToolSpec, ToolSpecProtocol
from app.modules.chat.schemas import GenerateQuizArgs, GetProgressArgs, SearchMaterialsArgs
from app.modules.essays.models import Essay, EssayPrompt
from app.modules.materials.repositories import MaterialRepository
from app.modules.materials.schemas import KnowledgeChunkResponse
from app.modules.materials.services import MaterialService
from app.modules.quizzes.models import Quiz, QuizAttempt
from app.modules.quizzes.repositories import QuizRepository
from app.modules.quizzes.services import QuizService


async def run_generate_practice_quiz(user_id: int, args: GenerateQuizArgs) -> JsonDict:
    """Generate and persist a practice quiz for `user_id` in an isolated DB session."""
    async with AsyncSessionLocal() as session:
        service = QuizService(QuizRepository(session))
        quiz = await service.generate_ai_practice_quiz(user_id=user_id, args=args)
    return {
        "status": "success",
        "quiz_id": quiz.id,
        "title": quiz.title,
        "questions_count": len(quiz.questions),
    }


async def search_study_chunks(query: str, limit: int = 5) -> list[KnowledgeChunkResponse]:
    """Search study material chunks via pgvector similarity in an isolated DB session."""
    async with AsyncSessionLocal() as session:
        service = MaterialService(MaterialRepository(session))
        return await service.search_chunks(query=query, limit=limit, min_similarity=MIN_RAG_SIMILARITY)


async def run_search_study_materials(args: SearchMaterialsArgs) -> JsonDict:
    """Search study materials via pgvector similarity for LLM tool calls."""
    chunks = await search_study_chunks(query=args.query, limit=args.limit)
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


async def run_get_student_progress(user_id: int, args: GetProgressArgs) -> JsonDict:
    """Summarize quiz and essay analytics in a single SQL query for one student."""
    clean_subject = normalize_optional_slug(args.subject)
    quiz_sq = build_score_stats_subquery(
        QuizAttempt, user_id, parent_rel=QuizAttempt.quiz, parent_subject_col=Quiz.subject, subject=clean_subject, prefix="q"
    )
    essay_sq = build_score_stats_subquery(
        Essay, user_id, parent_rel=Essay.prompt, parent_subject_col=EssayPrompt.subject, subject=clean_subject, prefix="e"
    )
    stmt = select(quiz_sq.c.q_count, quiz_sq.c.q_avg, essay_sq.c.e_count, essay_sq.c.e_avg)
    async with AsyncSessionLocal() as session:
        q_count, q_avg, e_count, e_avg = (await session.execute(stmt)).one()

    return {
        "status": "success",
        "subject_filter": clean_subject,
        "quiz_attempts": int(q_count or 0),
        "avg_quiz_score": round(float(q_avg or 0.0), 1),
        "essay_submissions": int(e_count or 0),
        "avg_essay_score": round(float(e_avg or 0.0), 1),
    }


def build_chat_tools(user_id: int) -> list[ToolSpecProtocol]:
    """Return the validated chat tool suite strictly bound to `user_id`."""

    async def _quiz(args: GenerateQuizArgs) -> JsonDict:
        return await run_generate_practice_quiz(user_id, args)

    async def _progress(args: GetProgressArgs) -> JsonDict:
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
