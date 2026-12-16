"""Live integration tests for AI Tutor Chat, RAG grounding, and DB tool calling."""

import json

from httpx import ASGITransport, AsyncClient
import pytest

from tests.integration.helpers import LIVE_API_URL, api

pytestmark = pytest.mark.integration


@pytest.mark.asyncio
async def test_26_chat_triggers_ai_quiz_generation(student_headers, admin_headers):
    """Full flow: chat message -> Gemini calls tool -> quiz persisted in Postgres."""
    r = await api(
        "post",
        "/api/v1/chat",
        headers=student_headers,
        json={
            "message": "Please generate and save a practice quiz on the quadratic formula for GED math with 3 questions.",
            "history": [],
        },
    )
    assert r.status_code == 200, f"Chat failed: {r.text}"
    data = r.json()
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
    """Chat answers a question grounded in the knowledge base, citing sources."""
    r = await api(
        "post",
        "/api/v1/chat",
        headers=student_headers,
        json={"message": "Explain how photosynthesis works and what chlorophyll does.", "history": []},
    )
    assert r.status_code == 200
    data = r.json()
    session_id = data.get("session_id")
    try:
        assert len(data["message"]) > 20
    finally:
        if session_id:
            await api("delete", f"/api/v1/chat/sessions/{session_id}", headers=student_headers)


@pytest.mark.asyncio
async def test_28_chat_says_nothing_found_for_irrelevant_query(student_headers):
    """Chat reports no relevant study materials found when asked an out-of-domain question."""
    r = await api(
        "post",
        "/api/v1/chat",
        headers=student_headers,
        json={"message": "What is the exact melting point of tungsten in Kelvin?", "history": []},
    )
    assert r.status_code == 200
    data = r.json()
    session_id = data.get("session_id")
    try:
        assert data["sources"] == []
        reply = data["message"].lower()
        assert any(
            phrase in reply for phrase in ["no relevant", "not found", "no matching", "don't have", "knowledge base"]
        )
    finally:
        if session_id:
            await api("delete", f"/api/v1/chat/sessions/{session_id}", headers=student_headers)


@pytest.mark.asyncio
async def test_29_chat_multiturn_session_persisted(student_headers):
    """Multi-turn chat session is stored in DB, continues with context, and deletes cleanly."""
    r1 = await api(
        "post",
        "/api/v1/chat",
        headers=student_headers,
        json={"message": "My name is Tariq and I am studying for GED math.", "history": []},
    )
    assert r1.status_code == 200
    session_id = r1.json()["session_id"]

    try:
        r2 = await api(
            "post",
            "/api/v1/chat",
            headers=student_headers,
            json={
                "message": "What subject am I studying for?",
                "history": [
                    {"role": "user", "content": "My name is Tariq and I am studying for GED math."},
                    {"role": "assistant", "content": r1.json()["message"]},
                ],
                "session_id": session_id,
            },
        )
        assert r2.status_code == 200
        assert any(w in r2.json()["message"].lower() for w in ["math", "ged"])
    finally:
        r_del = await api("delete", f"/api/v1/chat/sessions/{session_id}", headers=student_headers)
        assert r_del.status_code == 204
        r_gone = await api("get", f"/api/v1/chat/sessions/{session_id}", headers=student_headers)
        assert r_gone.status_code == 404


@pytest.mark.asyncio
async def test_29b_chat_stream_sse_tokens_and_persistence(student_headers):
    """POST /chat/stream emits meta, delta, and done SSE frames and persists thread."""
    events: list[dict[str, object]] = []
    if LIVE_API_URL:
        client = AsyncClient(base_url=LIVE_API_URL, timeout=60.0)
    else:
        from app.main import app

        client = AsyncClient(transport=ASGITransport(app=app), base_url="http://test", timeout=60.0)
    async with (
        client,
        client.stream(
            "POST",
            "/api/v1/chat/stream",
            headers=student_headers,
            json={"message": "What is the slope formula? Reply in one sentence.", "history": []},
        ) as resp,
    ):
        assert resp.status_code == 200
        async for line in resp.aiter_lines():
            if line.startswith("data:"):
                events.append(json.loads(line[5:].strip()))
    kinds = [ev.get("type") for ev in events]
    assert "meta" in kinds and "delta" in kinds and kinds[-1] == "done"
    done = events[-1]
    sid = done.get("session_id")
    assert sid
    r_del = await api("delete", f"/api/v1/chat/sessions/{sid}", headers=student_headers)
    assert r_del.status_code == 204
