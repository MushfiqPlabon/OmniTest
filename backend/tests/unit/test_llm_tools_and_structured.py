"""Unit tests for LLM tool schemas, closure isolation, JSON fence stripping, and math utils."""

import json
from types import SimpleNamespace

import pytest
from pydantic_ai.exceptions import ModelHTTPError
from pydantic_ai.messages import ModelRequest, ModelResponse, ToolCallPart, ToolReturnPart
from pydantic_ai.models.test import TestModel
from starlette.requests import Request

from app.core.exceptions import NotFoundError, ai_exception_handler
from app.core.security import verify_password_async
from app.core.utils import calculate_percentage, chunk_text, normalize_vector
from app.integrations import embedding as embedding_mod
from app.integrations.ai import extract_tool_calls, to_model_messages
from app.modules.chat import tools as chat_tools
from app.modules.chat.schemas import ChatMessageSchema, ChatRequest, GenerateQuizArgs, SearchMaterialsArgs
from app.modules.chat.services import ChatService, format_tutor_prompt
from app.modules.chat.tools import get_tutor_agent
from app.modules.essays.schemas import CriterionScore, EssayEvaluationResult, EssayRubric, RubricCriterion
from app.modules.essays.services import _clamp_criteria_scores


def test_agent_tool_schemas_never_expose_user_id():
    agent = get_tutor_agent()
    quiz_tool = agent._function_toolset.tools["generate_practice_quiz"]
    props = quiz_tool.function_schema.json_schema["properties"]
    assert set(props.keys()) == {"subject", "topic", "difficulty", "num_questions", "question_type"}
    assert "user_id" not in props
    assert "ctx" not in props


@pytest.mark.asyncio
async def test_tutor_agent_uses_bound_deps_and_sanitizes_tool_errors(monkeypatch):
    bound_ids: list[int] = []

    async def _fake_quiz(user_id: int, args: GenerateQuizArgs):
        bound_ids.append(user_id)
        if args.topic == "boom":
            raise RuntimeError("SECRET_SQL_ERROR: password=leaked")
        return {"status": "success", "quiz_id": 77, "title": "Quiz", "questions_count": args.num_questions}

    monkeypatch.setattr(chat_tools, "run_generate_practice_quiz", _fake_quiz)
    res = await get_tutor_agent().run(
        "Create a quiz",
        deps=99,
        model=TestModel(call_tools=["generate_practice_quiz"]),
    )
    calls = extract_tool_calls(res.new_messages())
    assert bound_ids == [99]
    assert calls[0].tool == "generate_practice_quiz"
    assert calls[0].result == {"status": "success", "quiz_id": 77, "title": "Quiz", "questions_count": 5}

    err = await chat_tools._safe_tool("generate_practice_quiz", _fake_quiz(99, GenerateQuizArgs(subject="math", topic="boom")))
    assert err == {"status": "error", "message": "Tool execution failed."}
    assert "SECRET_SQL_ERROR" not in str(err)


def test_extract_tool_calls_and_history_conversion():
    msgs = to_model_messages([{"role": "user", "content": "hi"}, {"role": "assistant", "content": "hello"}])
    assert isinstance(msgs[0], ModelRequest) and isinstance(msgs[1], ModelResponse)
    pairs = extract_tool_calls([
        ModelResponse(parts=[ToolCallPart(tool_name="t1", args='{"a": 1}', tool_call_id="c1")]),
        ModelRequest(parts=[ToolReturnPart(tool_name="t1", content={"ok": True}, tool_call_id="c1")]),
    ])
    assert len(pairs) == 1 and pairs[0].tool == "t1" and pairs[0].arguments == {"a": 1} and pairs[0].result == {"ok": True}
    assert calculate_percentage(3, 4) == 75.0
    assert calculate_percentage(1, 0) == 0.0


def test_build_contents_signals_missing_rag_context():
    prompt = format_tutor_prompt("What is tungsten?", rag_context=None)
    assert "No relevant study materials were found" in prompt


@pytest.mark.asyncio
async def test_embedding_service_batches_and_normalizes(monkeypatch):
    calls: list[tuple[str, list[str]]] = []

    class _FakeEmbedder:
        async def embed_documents(self, docs):
            calls.append(("docs", list(docs)))
            return SimpleNamespace(embeddings=[[3.0, 4.0] + [0.0] * 382 for _ in docs])

        async def embed_query(self, q):
            calls.append(("query", list(q)))
            return SimpleNamespace(embeddings=[[3.0, 4.0] + [0.0] * 382])

    monkeypatch.setattr(embedding_mod, "get_embedder", lambda: _FakeEmbedder())
    vecs = await embedding_mod.embed_texts(["chunk one", "chunk two"])
    assert len(vecs) == 2 and len(vecs[0]) == 384
    assert vecs[0][:3] == pytest.approx([0.6, 0.8, 0.0])
    assert calls[0] == ("docs", ["chunk one", "chunk two"])

    qvec = await embedding_mod.embed_query("search question")
    assert len(qvec) == 384 and calls[1] == ("query", ["search question"])


def test_chunk_text_overlap_large_input_and_vector_dimension_validation():
    assert chunk_text("   ") == []
    chunks = chunk_text("Alpha sentence one. " * 20 + "\n\n" + "Beta sentence two. " * 20, chunk_size=200, chunk_overlap=30)
    assert len(chunks) >= 2
    assert all(len(c) <= 200 for c in chunks)
    large = ("Paragraph text segment. " * 25 + "\n\n") * 70
    large_chunks = chunk_text(large, chunk_size=500, chunk_overlap=50)
    assert len(large_chunks) > 50 and all(len(c) <= 500 for c in large_chunks)
    spaceless = chunk_text("Title line\n" + "x" * 600, chunk_size=500, chunk_overlap=50)
    assert len(spaceless) == 2 and all(len(c) > 50 for c in spaceless)
    with pytest.raises(ValueError, match="384-dimensional"):
        normalize_vector([1.0, 2.0])


@pytest.mark.asyncio
async def test_rag_context_dedupes_titles_and_search_tool_uses_min_similarity(monkeypatch):
    seen: dict[str, Any] = {}
    chunks = [
        SimpleNamespace(material_id=1, chunk_index=0, material_title="Guide B", content="b", similarity=0.81),
        SimpleNamespace(material_id=2, chunk_index=1, material_title="Guide A", content="a", similarity=0.79),
        SimpleNamespace(material_id=3, chunk_index=2, material_title=None, content="x", similarity=0.75),
        SimpleNamespace(material_id=1, chunk_index=3, material_title="Guide B", content="b2", similarity=0.74),
    ]

    class _FakeMatSvc:
        async def search_chunks(self, query: str, limit: int = 5, min_similarity: float = 0.0):
            seen["min_similarity"] = min_similarity
            return chunks

    ctx, titles = await ChatService(SimpleNamespace(), _FakeMatSvc())._build_rag_context("slope")
    assert ctx and "Guide B" in ctx
    assert titles == ["Guide B", "Guide A"]
    assert seen["min_similarity"] == 0.70

    class _FakeSession:
        async def __aenter__(self):
            return self

        async def __aexit__(self, *_a):
            return None

    monkeypatch.setattr(chat_tools, "AsyncSessionLocal", lambda: _FakeSession())
    monkeypatch.setattr(chat_tools, "MaterialRepository", lambda s: s)
    monkeypatch.setattr(chat_tools, "MaterialService", lambda r: _FakeMatSvc())
    seen.clear()
    await chat_tools.run_search_study_materials(SearchMaterialsArgs(query="slope", limit=3))
    assert seen["min_similarity"] == 0.70

    args = GenerateQuizArgs(subject="  MATH ", topic=" Algebra ")
    assert (args.subject, args.topic) == ("math", "algebra")


@pytest.mark.asyncio
async def test_verify_password_async_handles_missing_user_dummy_hash():
    assert await verify_password_async("any-password", None) is False


@pytest.mark.asyncio
async def test_chat_service_uses_minimal_db_queries():
    class _FakeChatRepo:
        def __init__(self):
            self.calls: list[tuple[Any, ...]] = []

        async def get_owned_session(self, session_id: int, user_id: int, *, include_messages: bool = False):
            self.calls.append(("get_owned_session", session_id, user_id, include_messages))
            return SimpleNamespace(
                id=session_id,
                user_id=user_id,
                title="Algebra",
                created_at="2026-01-01",
                messages=[SimpleNamespace(role="user", content="full")],
            )

        async def get_owned_session_with_recent(self, session_id: int, user_id: int, limit: int = 20):
            self.calls.append(("get_owned_session_with_recent", session_id, user_id, limit))
            return [{"role": "user", "content": "db_turn"}]

        async def delete_owned_session(self, session_id: int, user_id: int) -> bool:
            self.calls.append(("delete_owned_session", session_id, user_id))
            return session_id == 1

    repo = _FakeChatRepo()
    svc = ChatService(repo, SimpleNamespace())

    await svc.delete_session(1, 7)
    assert repo.calls == [("delete_owned_session", 1, 7)]
    with pytest.raises(NotFoundError):
        await svc.delete_session(999, 7)

    await svc.get_session(2, 7)
    assert repo.calls[-1] == ("get_owned_session", 2, 7, True)

    sid_exp, hist_exp = await svc._resolve_session_and_history(
        7, ChatRequest(message="Hi", session_id=2, history=[ChatMessageSchema(role="user", content="client_turn")])
    )
    assert (sid_exp, hist_exp) == (2, [{"role": "user", "content": "client_turn"}])
    assert repo.calls[-1] == ("get_owned_session", 2, 7, False)

    sid_db, hist_db = await svc._resolve_session_and_history(7, ChatRequest(message="Hi", session_id=2, history=[]))
    assert (sid_db, hist_db) == (2, [{"role": "user", "content": "db_turn"}])
    assert repo.calls[-1] == ("get_owned_session_with_recent", 2, 7, 20)


def test_essay_criteria_clamping_ignores_unknown_and_defaults_missing():
    ev = EssayEvaluationResult(
        score=12,
        criteria_scores=[CriterionScore(name="Thesis", score=99.0), CriterionScore(name="Invented", score=4.0)],
        feedback="Solid opening.",
    )
    rubric = EssayRubric(
        max_score=12,
        criteria=[RubricCriterion(name="Thesis", max=4), RubricCriterion(name="Evidence", max=4)],
    )
    assert _clamp_criteria_scores(ev, rubric, 12) == {"Thesis": 4.0, "Evidence": 0.0}


@pytest.mark.asyncio
async def test_ai_exception_handler_maps_status_codes_safely():
    req = Request({"type": "http", "method": "POST", "path": "/api/v1/chat", "headers": []})
    cases = [
        (429, 429, "ai_rate_limited"),
        (503, 503, "ai_unavailable"),
        (404, 502, "ai_upstream_error"),
    ]
    for upstream, expected_status, expected_slug in cases:
        exc = ModelHTTPError(upstream, "openai:gpt-4o-mini", {"message": "secret-upstream-detail"})
        resp = await ai_exception_handler(req, exc)
        payload = json.loads(bytes(resp.body))
        assert resp.status_code == expected_status
        assert payload["error"] == expected_slug
        assert payload["details"] == {"upstream_status": upstream}
        assert "secret-upstream-detail" not in payload["message"]


@pytest.mark.asyncio
async def test_reingest_material_does_not_read_expired_orm_after_release(monkeypatch):
    from app.modules.materials import services as mat_svc_mod

    state = {"expired": False}

    class _ExpiringMaterial:
        @property
        def id(self) -> int:
            if state["expired"]:
                raise RuntimeError("expired ORM attribute accessed after release_transaction")
            return 15

        @property
        def content(self) -> str:
            if state["expired"]:
                raise RuntimeError("expired ORM content accessed")
            return "Photosynthesis converts light energy into chemical energy."

    class _FakeRepo:
        async def release_transaction(self) -> None:
            state["expired"] = True

        async def get_or_404(self, material_id: int, label: str = "Resource"):
            return _ExpiringMaterial()

        async def replace_chunks(self, material_id: int, chunks):
            state["expired"] = True
            return []

    async def _fake_embed_texts(texts):
        return [[0.1] * 384 for _ in texts]

    monkeypatch.setattr(embedding_mod, "embed_texts", _fake_embed_texts)
    result = await mat_svc_mod.MaterialService(_FakeRepo()).reingest_material(15)
    assert result.material_id == 15
    assert result.chunks_created == 1
