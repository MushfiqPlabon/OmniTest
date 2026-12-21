"""Model Context Protocol (MCP) server exposing OmniTest tools, resources, and prompts."""

from typing import Annotated

from fastmcp import FastMCP
from fastmcp.server.auth import AccessToken, TokenVerifier
from fastmcp.server.dependencies import get_access_token
from pydantic import Field
from sqlalchemy import and_, or_, select

from app.core.database import AsyncSessionLocal
from app.core.exceptions import UnauthorizedError
from app.core.schemas import DifficultyLevel, QuestionType, SlugField
from app.core.security import extract_user_id_from_token
from app.modules.auth.models import Role, User
from app.modules.billing.models import Subscription
from app.modules.chat.tools import (
    run_generate_practice_quiz,
    search_study_chunks,
)
from app.modules.materials.repositories import MaterialRepository
from app.modules.quizzes.schemas import GenerateQuizArgs


async def _is_active_user(user_id: int) -> bool:
    """Confirm the token's user is active and holds Unlimited Mastery or Admin access."""
    stmt = (
        select(User.id)
        .join(User.role)
        .outerjoin(Subscription, Subscription.user_id == User.id)
        .where(
            User.id == user_id,
            User.is_active.is_(True),
            or_(
                Role.name == "admin",
                and_(Subscription.plan == "unlimited", Subscription.status.in_(("active", "trialing"))),
            ),
        )
    )
    async with AsyncSessionLocal() as session:
        return (await session.execute(stmt)).scalar_one_or_none() is not None


class JWTAuth(TokenVerifier):
    """Bearer JWT verifier for FastMCP HTTP requests."""

    async def verify_token(self, token: str) -> AccessToken | None:
        """Validate the JWT signature/expiry and confirm the user is active."""
        try:
            user_id = extract_user_id_from_token(token)
        except UnauthorizedError:
            return None
        if not await _is_active_user(user_id):
            return None
        return AccessToken(token=token, client_id=str(user_id), scopes=[])


mcp = FastMCP("OmniTest MCP Server", auth=JWTAuth())


@mcp.tool()
async def search_study_materials(
    query: Annotated[str, Field(min_length=1, max_length=500)],
    limit: Annotated[int, Field(ge=1, le=20)] = 5,
) -> str:
    """Search the OmniTest knowledge base by semantic similarity using pgvector."""
    chunks = await search_study_chunks(query=query, limit=limit)
    if not chunks:
        return "No matching study materials found."
    lines = [
        f"[Material #{c.material_id} '{c.material_title}' (sim: {c.similarity or 0.0:.2f})]: {c.content[:200]}"
        for c in chunks
    ]
    return "\n\n".join(lines)


@mcp.tool()
async def generate_practice_quiz(
    subject: SlugField,
    topic: SlugField,
    difficulty: DifficultyLevel = "medium",
    num_questions: Annotated[int, Field(ge=1, le=10)] = 5,
    question_type: QuestionType = "mcq",
) -> str:
    """Generate and save an AI practice quiz in PostgreSQL for GED/SAT prep."""
    access = get_access_token()
    if access is None:
        return "Authentication required: valid Bearer token missing."

    args = GenerateQuizArgs(
        subject=subject,
        topic=topic,
        difficulty=difficulty,
        num_questions=num_questions,
        question_type=question_type,
    )
    quiz_info = await run_generate_practice_quiz(int(access.client_id), args)
    return (
        f"Successfully created Quiz ID {quiz_info['quiz_id']}: "
        f"'{quiz_info['title']}' with {quiz_info['questions_count']} questions."
    )


@mcp.resource("study-material://{material_id}")
async def get_study_material_resource(material_id: int) -> str:
    """Read complete study material content through `MaterialRepository`."""
    async with AsyncSessionLocal() as session:
        material = await MaterialRepository(session).get_by_id(material_id)
    if material is None:
        return f"Study material #{material_id} not found."
    return (
        f"Title: {material.title}\n"
        f"Subject: {material.subject}\n"
        f"Topic: {material.topic}\n"
        f"Difficulty: {material.difficulty}\n"
        f"Content:\n{material.content}"
    )


@mcp.prompt()
def ged_sat_tutor_prompt(subject: str, topic: str) -> str:
    """Prompt template for tutoring a student on a specific GED or SAT topic."""
    return (
        f"You are OmniTest Tutor. Guide the student through '{topic}' for GED/SAT {subject}.\n"
        "1. Start with an intuitive definition and real-world example.\n"
        "2. Present 1 high-yield rule or formula.\n"
        "3. Walk through 1 typical exam problem step-by-step.\n"
        "4. Ask the student to solve a practice question to test understanding."
    )


if __name__ == "__main__":
    mcp.run()
