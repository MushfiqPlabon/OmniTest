"""Live infrastructure, PostgreSQL/pgvector/FTS, and OpenAI-compatible AI smoke tests."""

import math

import pytest
from pydantic_ai import Agent
from sqlalchemy import text
from sqlalchemy.ext.asyncio import create_async_engine

from app.core.config import settings
from app.integrations.ai import extract_tool_calls, get_chat_model, to_model_messages
from app.integrations.embedding import embed_texts
from app.modules.quizzes.schemas import GenerateQuizArgs
from tests.integration.helpers import api

pytestmark = pytest.mark.integration


@pytest.mark.asyncio
async def test_01_database_connection_pgvector_and_fts():
    """Real Postgres: connects, pgvector + pg_trgm + FTS index are active."""
    engine = create_async_engine(settings.DATABASE_URL, echo=False)
    async with engine.connect() as conn:
        assert await conn.scalar(text("SELECT 1")) == 1
        assert await conn.scalar(text("SELECT extname FROM pg_extension WHERE extname='vector'")) == "vector"
        assert await conn.scalar(text("SELECT extname FROM pg_extension WHERE extname='pg_trgm'")) == "pg_trgm"
        idx = await conn.scalar(
            text("SELECT indexname FROM pg_indexes WHERE indexname='ix_knowledge_chunks_content_fts'")
        )
        assert idx == "ix_knowledge_chunks_content_fts"
    await engine.dispose()


@pytest.mark.asyncio
async def test_02_health_endpoint():
    """GET /api/v1/health -> 200 with correct service name."""
    r = await api("get", "/api/v1/health")
    assert r.status_code == 200
    assert r.json()["status"] == "healthy"
    assert r.json()["service"] == "omnitest"


@pytest.mark.asyncio
async def test_03_llm_generates_text():
    """OpenAI-compatible LLM endpoint responds accurately."""
    agent = Agent(get_chat_model(), instructions="You are a concise GED Math tutor.")
    res = await agent.run(
        "Context: slope-intercept form is y = mx + b.\n\nQuestion: What is the standard slope-intercept form of a line?"
    )
    assert any(w in res.output.lower() for w in ["y = mx + b", "slope", "intercept"]), f"Unexpected: {res.output}"
    assert extract_tool_calls(res.new_messages()) == []


@pytest.mark.asyncio
async def test_04_llm_multiturn_history():
    """LLM recalls conversation history via `to_model_messages`."""
    history = to_model_messages([
        {"role": "user", "content": "I am studying for the GED Math exam."},
        {"role": "assistant", "content": "GED Math covers algebra, geometry, and arithmetic. How can I help?"},
    ])
    agent = Agent(get_chat_model(), instructions="You are a concise GED Math tutor.")
    res = await agent.run("Which exam did I say I am preparing for?", message_history=history)
    assert "ged" in res.output.lower(), f"Model should recall GED from history, got: {res.output}"


@pytest.mark.asyncio
async def test_05_llm_tool_calling_fires():
    """OpenAI-compatible LLM invokes `pydantic-ai` registered tool."""
    fired: dict[str, str] = {}
    agent = Agent(get_chat_model(), instructions="Call generate_practice_quiz when asked to generate a quiz.")

    @agent.tool_plain
    async def generate_practice_quiz(subject: str, topic: str, num_questions: int = 3) -> dict[str, object]:
        args = GenerateQuizArgs(subject=subject, topic=topic, num_questions=num_questions)
        fired["subject"] = args.subject
        fired["topic"] = args.topic
        return {"status": "success", "quiz_id": 999, "title": f"Quiz on {args.topic}", "questions_count": 3}

    res = await agent.run("Please generate and save a practice quiz on algebra for GED math with 3 questions.")
    calls = extract_tool_calls(res.new_messages())
    assert fired.get("subject"), f"Tool was not called. Reply: {res.output}"
    assert any(tc.tool == "generate_practice_quiz" for tc in calls)


@pytest.mark.asyncio
async def test_06_embedding_shape_and_norm():
    """OpenAI-compatible embedding returns 384-dimensional normalized vector."""
    vecs = await embed_texts(["The quadratic formula solves ax^2+bx+c=0"])
    assert len(vecs) == 1
    assert len(vecs[0]) == 384
    norm = math.sqrt(sum(x * x for x in vecs[0]))
    assert 0.98 <= norm <= 1.02
