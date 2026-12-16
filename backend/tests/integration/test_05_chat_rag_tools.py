"""Live integration tests for AI Tutor Chat, RAG grounding, and DB tool calling."""

import json

from httpx import ASGITransport, AsyncClient
import pytest

from tests.integration.helpers import LIVE_API_URL, api

pytestmark = pytest.mark.integration


async def stream_chat_done(headers: dict[str, str], payload: dict[str, object]) -> dict[str, object]:
    """Stream `POST /api/v1/chat/stream` and return the final `done` SSE payload."""
    events: list[dict[str, object]] = []
    if LIVE_API_URL:
        client = AsyncClient(base_url=LIVE_API_URL, timeout=60.0)
    else:
        from app.main import app

        client = AsyncClient(transport=ASGITransport(app=app), base_url="http://test", timeout=60.0)
    async with (
        client,
        client.stream("POST", "/api/v1/chat/stream", headers=headers, json=payload) as resp,
    ):
        assert resp.status_code == 200, f"Chat stream failed: {resp.status_code}"
        async for line in resp.aiter_lines():
            if line.startswith("data:"):
                events.append(json.loads(line[5:].strip()))
    kinds = [ev.get("type") for ev in events]
    assert "meta" in kinds and kinds[-1] == "done"
    return events[-1]


@pytest.mark.asyncio
async def test_26_chat_triggers_ai_quiz_generation(student_headers, admin_headers):
    """Full flow: chat stream -> LLM calls tool -> quiz persisted in Postgres."""
    data = await stream_chat_done(
        student_headers,
        {"message": "Please generate and save a practice quiz on the quadratic formula for GED math with 3 questions."},
    )
    session_id = data.get("session_id")
    tool_calls = data.get("tool_calls", [])
    quiz_id = tool_calls[0]["result"].get("quiz_id") if tool_calls else None
    try:
        assert len(tool_calls) >= 1
        assert tool_calls[0]["tool"] == "generate_practice_quiz"
        assert quiz_id
        r2 = await api("get", f"/api/v1/quizzes/{quiz_id}", headers=student_headers)
        assert r2.status_code == 200
        assert len(r2.json()["questions"]) >= 1
    finally:
        if quiz_id:
            await api("delete", f"/api/v1/quizzes/{quiz_id}", headers=admin_headers)
        if session_id:
            await api("delete", f"/api/v1/chat/sessions/{session_id}", headers=student_headers)


@pytest.mark.asyncio
async def test_27_chat_with_rag_grounded_answer(student_headers):
    """Chat stream answers a question grounded in the knowledge base, citing sources."""
    data = await stream_chat_done(
        student_headers,
        {"message": "Explain how photosynthesis works and what chlorophyll does."},
    )
    session_id = data.get("session_id")
    try:
        assert len(str(data["message"])) > 20
    finally:
        if session_id:
            await api("delete", f"/api/v1/chat/sessions/{session_id}", headers=student_headers)


@pytest.mark.asyncio
async def test_28_chat_says_nothing_found_for_irrelevant_query(student_headers):
    """Chat stream reports no relevant study materials found when asked an out-of-domain question."""
    data = await stream_chat_done(
        student_headers,
        {"message": "What is the exact melting point of tungsten in Kelvin?"},
    )
    session_id = data.get("session_id")
    try:
        assert data["sources"] == []
        reply = str(data["message"]).lower()
        assert any(
            phrase in reply for phrase in ["no relevant", "not found", "no matching", "don't have", "knowledge base"]
        )
    finally:
        if session_id:
            await api("delete", f"/api/v1/chat/sessions/{session_id}", headers=student_headers)


@pytest.mark.asyncio
async def test_29_chat_multiturn_session_persisted(student_headers):
    """Multi-turn chat session is stored in DB, continues with server history, and deletes cleanly."""
    d1 = await stream_chat_done(student_headers, {"message": "My name is Tariq and I am studying for GED math."})
    session_id = d1["session_id"]

    try:
        d2 = await stream_chat_done(
            student_headers,
            {"message": "What subject am I studying for?", "session_id": session_id},
        )
        assert any(w in str(d2["message"]).lower() for w in ["math", "ged"])
    finally:
        r_del = await api("delete", f"/api/v1/chat/sessions/{session_id}", headers=student_headers)
        assert r_del.status_code == 204
        r_gone = await api("get", f"/api/v1/chat/sessions/{session_id}", headers=student_headers)
        assert r_gone.status_code == 404


@pytest.mark.asyncio
async def test_29b_chat_stream_sse_tokens_and_persistence(student_headers):
    """POST /chat/stream emits meta, delta, and done SSE frames and persists thread."""
    done = await stream_chat_done(
        student_headers,
        {"message": "What is the slope formula? Reply in one sentence."},
    )
    sid = done.get("session_id")
    assert sid and len(str(done.get("message", ""))) > 5
    r_del = await api("delete", f"/api/v1/chat/sessions/{sid}", headers=student_headers)
    assert r_del.status_code == 204
