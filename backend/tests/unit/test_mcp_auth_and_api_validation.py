"""Unit tests for `/mcp` Bearer authentication and API boundary validation."""

from types import SimpleNamespace

import pytest
from httpx import ASGITransport, AsyncClient

from app.core.database import get_db_session
from app.core.exceptions import ValidationError
from app.core.security import create_access_token
from app.main import app, lifespan
import app.mcp.server as mcp_server
from app.mcp.server import JWTAuth
from app.modules.auth.dependencies import get_auth_service, get_current_user, require_admin
from app.modules.auth.services import AuthService
from app.modules.chat.dependencies import get_chat_service
from app.modules.essays.dependencies import get_essay_service
from app.modules.quizzes.dependencies import get_quiz_service


@pytest.mark.asyncio
async def test_mcp_rejects_missing_and_invalid_tokens():
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
        r_no_auth = await client.post("/mcp", json={"jsonrpc": "2.0", "id": 1, "method": "initialize"})
        assert r_no_auth.status_code == 401
        assert "Bearer" in r_no_auth.headers.get("www-authenticate", "")

        r_bad_auth = await client.post(
            "/mcp",
            headers={"Authorization": "Bearer fake.jwt.token"},
            json={"jsonrpc": "2.0", "id": 1, "method": "initialize"},
        )
        assert r_bad_auth.status_code == 401
        assert r_bad_auth.json()["error"] == "invalid_token"


@pytest.mark.asyncio
async def test_mcp_jwt_verifier_and_authenticated_http_call(monkeypatch):
    verifier = JWTAuth()
    token = create_access_token(subject=77, extra_claims={"role": "student"})

    async def _active(_uid: int) -> bool:
        return True

    async def _inactive(_uid: int) -> bool:
        return False

    monkeypatch.setattr(mcp_server, "_is_active_user", _active)
    access = await verifier.verify_token(token)
    assert access is not None and access.client_id == "77"

    async with lifespan(app), AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
        ok_resp = await client.post(
            "/mcp",
            headers={"Authorization": f"Bearer {token}", "Accept": "application/json, text/event-stream"},
            json={
                "jsonrpc": "2.0",
                "id": 1,
                "method": "initialize",
                "params": {"protocolVersion": "2024-11-05", "capabilities": {}, "clientInfo": {"name": "test", "version": "1"}},
            },
        )
        assert ok_resp.status_code == 200

        monkeypatch.setattr(mcp_server, "_is_active_user", _inactive)
        assert await verifier.verify_token(token) is None
        blocked = await client.post("/mcp", headers={"Authorization": f"Bearer {token}"})
        assert blocked.status_code == 401


@pytest.mark.asyncio
async def test_chat_session_delete_and_ownership_enforced():
    fake_student = SimpleNamespace(id=7, role=SimpleNamespace(name="student"), is_active=True)
    deleted: list[int] = []

    class _FakeChatService:
        async def delete_session(self, session_id: int, user_id: int) -> None:
            from app.core.exceptions import NotFoundError

            if session_id != 1 or user_id != 7:
                raise NotFoundError(f"Chat session with id {session_id} not found")
            deleted.append(session_id)

    app.dependency_overrides[get_current_user] = lambda: fake_student
    app.dependency_overrides[get_chat_service] = lambda: _FakeChatService()
    try:
        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
            r_ok = await client.delete("/api/v1/chat/sessions/1")
            assert r_ok.status_code == 204
            assert deleted == [1]

            r_missing = await client.delete("/api/v1/chat/sessions/999")
            assert r_missing.status_code == 404
    finally:
        app.dependency_overrides.clear()


@pytest.mark.asyncio
async def test_pagination_bounds_and_upload_validation_return_422():
    fake_admin = SimpleNamespace(id=1, role=SimpleNamespace(name="admin"), is_active=True)

    async def _fake_db():
        yield None

    app.dependency_overrides[get_current_user] = lambda: fake_admin
    app.dependency_overrides[require_admin] = lambda: fake_admin
    app.dependency_overrides[get_db_session] = _fake_db
    try:
        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
            r_page = await client.get("/api/v1/materials?page=0&size=500")
            assert r_page.status_code == 422
            assert r_page.json()["error"] == "validation_error"

            r_quiz_page = await client.get("/api/v1/quizzes?page=0")
            assert r_quiz_page.status_code == 422

            r_ext = await client.post(
                "/api/v1/materials/upload",
                data={"title": "Test", "subject": "math", "topic": "algebra", "difficulty": "easy"},
                files={"file": ("malware.exe", b"not allowed content")},
            )
            assert r_ext.status_code == 422
            assert r_ext.json()["error"] == "validation_error"

            r_bad_diff = await client.post(
                "/api/v1/materials/upload",
                data={"title": "Valid Title", "subject": "math", "topic": "algebra", "difficulty": "impossible"},
                files={"file": ("notes.md", b"Valid study notes content here.")},
            )
            assert r_bad_diff.status_code == 422

            r_bad_utf8 = await client.post(
                "/api/v1/materials/upload",
                data={"title": "Valid Title", "subject": "math", "topic": "algebra", "difficulty": "easy"},
                files={"file": ("notes.md", b"\xff\xfe\xfd\x80")},
            )
            assert r_bad_utf8.status_code == 422

            r_short = await client.post(
                "/api/v1/materials/upload",
                data={"title": "Valid Title", "subject": "math", "topic": "algebra", "difficulty": "easy"},
                files={"file": ("notes.md", b"tiny")},
            )
            assert r_short.status_code == 422 and "errors" in r_short.json()["details"]

            assert (await client.patch("/api/v1/materials/1", json={"title": None})).status_code == 422
            assert (await client.patch("/api/v1/quizzes/1", json={"difficulty": None})).status_code == 422
            assert (await client.patch("/api/v1/essays/prompts/1", json={"rubric": None})).status_code == 422
    finally:
        app.dependency_overrides.clear()

    from app.modules.materials.schemas import MaterialUpdate

    assert MaterialUpdate.model_validate({"source": None}).model_dump(exclude_unset=True) == {"source": None}


@pytest.mark.asyncio
async def test_admin_oversight_endpoints_rbac_and_self_lock_guard():
    fake_student = SimpleNamespace(id=2, role=SimpleNamespace(name="student"), is_admin=False, is_active=True)
    fake_admin = SimpleNamespace(id=1, role=SimpleNamespace(name="admin"), is_admin=True, is_active=True)
    sample_user = {
        "id": 2,
        "email": "student@omnitest.com",
        "full_name": "Demo Student",
        "role": "student",
        "is_active": True,
        "created_at": "2026-11-23T08:00:00Z",
    }

    class _FakeAuthSvc:
        async def list_users(self, **_kwargs):
            return [sample_user]

        async def set_user_active(self, user_id: int, is_active: bool, acting_admin_id: int):
            return {**sample_user, "id": user_id, "is_active": is_active}

    class _FakeQuizSvc:
        async def get_attempts(self, **_kwargs):
            return {"items": [], "next_before_id": None}

    class _FakeEssaySvc:
        async def get_student_essays(self, **_kwargs):
            return {"items": [], "next_before_id": None}

    app.dependency_overrides[get_current_user] = lambda: fake_student
    try:
        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
            assert (await client.get("/api/v1/auth/users")).status_code == 403
            assert (await client.patch("/api/v1/auth/users/2", json={"is_active": False})).status_code == 403
            assert (await client.get("/api/v1/quizzes/attempts")).status_code == 403
            assert (await client.get("/api/v1/essays")).status_code == 403

        app.dependency_overrides[get_current_user] = lambda: fake_admin
        app.dependency_overrides[get_auth_service] = lambda: _FakeAuthSvc()
        app.dependency_overrides[get_quiz_service] = lambda: _FakeQuizSvc()
        app.dependency_overrides[get_essay_service] = lambda: _FakeEssaySvc()

        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
            r_users = await client.get("/api/v1/auth/users")
            assert r_users.status_code == 200 and r_users.json()[0]["email"] == "student@omnitest.com"
            r_patch = await client.patch("/api/v1/auth/users/2", json={"is_active": False})
            assert r_patch.status_code == 200 and r_patch.json()["is_active"] is False
            assert (await client.get("/api/v1/quizzes/attempts")).json()["items"] == []
            assert (await client.get("/api/v1/essays")).json()["items"] == []
    finally:
        app.dependency_overrides.clear()

    with pytest.raises(ValidationError, match="own admin account"):
        await AuthService(SimpleNamespace()).set_user_active(1, False, acting_admin_id=1)


def test_slice_keyset_and_slug_field():
    from pydantic import TypeAdapter
    from app.core.repository import slice_keyset
    from app.core.schemas import SlugField

    items, next_cursor = slice_keyset([10, 9, 8], 2, lambda x: x)
    assert items == [10, 9]
    assert next_cursor == 9
    items2, next_cursor2 = slice_keyset([10, 9], 2, lambda x: x)
    assert items2 == [10, 9]
    assert next_cursor2 is None
    assert TypeAdapter(SlugField).validate_python("  ALGEBRA ") == "algebra"
