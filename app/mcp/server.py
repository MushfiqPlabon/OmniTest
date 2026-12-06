"""Model Context Protocol (MCP) server exposing OmniTest tools, resources, and prompts.

External AI clients connect over authenticated HTTP (`/mcp`) or local stdio
(`python -m app.mcp.server`), delegating directly to `app.modules.chat.tools`.
"""

from typing import Annotated

from fastmcp import FastMCP
from fastmcp.server.auth import AccessToken, TokenVerifier
from fastmcp.server.dependencies import get_access_token
from pydantic import Field
from sqlalchemy import select

from app.core.database import AsyncSessionLocal
from app.core.exceptions import UnauthorizedError
from app.core.schemas import DifficultyLevel, QuestionType
from app.core.security import extract_user_id_from_token
from app.integrations.llm.tools import GenerateQuizArgs, SearchMaterialsArgs
from app.modules.auth.models import User
from app.modules.chat.tools import run_generate_practice_quiz, run_search_study_materials
from app.modules.materials.repositories import MaterialRepository


async def _is_active_user(user_id: int) -> bool:
    """Confirm the token's user still exists and is active in PostgreSQL."""
    async with AsyncSessionLocal() as session:
        stmt = select(User.is_active).where(User.id == user_id)
        return bool((await session.execute(stmt)).scalar_one_or_none())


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
    data = await run_search_study_materials(SearchMaterialsArgs(query=query, limit=limit))
    results = data["results"]
    if not results:
        return "No matching study materials found."
    lines = [
        f"[Material #{item['material_id']} '{item['title']}' (sim: {item['similarity'] or 0.0:.2f})]: "
        f"{item['content_preview']}"
        for item in results
    ]
    return "\n\n".join(lines)


@mcp.tool()
async def generate_practice_quiz(
    subject: str,
    topic: str,
    difficulty: DifficultyLevel = "medium",
    num_questions: Annotated[int, Field(ge=1, le=10)] = 3,
    question_type: QuestionType = "mcq",
    user_id: int | None = None,
) -> str:
    """Generate and save an AI practice quiz in PostgreSQL for GED/SAT prep."""
    # On HTTP `/mcp`, derive user_id strictly from the verified JWT (never caller input).
    access = get_access_token()
    effective_user_id = int(access.client_id) if access else user_id
    if effective_user_id is None:
        return "Authentication required: provide user_id in stdio mode or a Bearer token over HTTP."

    args = GenerateQuizArgs(
        subject=subject,
        topic=topic,
        difficulty=difficulty,
        num_questions=num_questions,
        question_type=question_type,
    )
    quiz_info = await run_generate_practice_quiz(effective_user_id, args)
    return (
        f"Successfully created Quiz ID {quiz_info['quiz_id']}: "
        f"'{quiz_info['title']}' with {quiz_info['questions_count']} questions."
    )


@mcp.resource("study-material://{material_id}")
async def get_study_material_resource(material_id: str) -> str:
    """Read complete study material content from PostgreSQL by ID."""
    try:
        parsed_id = int(material_id)
    except ValueError:
        return "Invalid material_id format"

    async with AsyncSessionLocal() as session:
        material = await MaterialRepository(session).get_by_id(parsed_id)
        if not material:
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
