"""Targeted branch-coverage unit tests for Wave 2-3 security, repository, schema, and analytics paths."""

from datetime import UTC, datetime
from types import SimpleNamespace

import pytest
from fastapi import FastAPI
from httpx import ASGITransport, AsyncClient
from pydantic import BaseModel, ConfigDict, MISSING
from sqlalchemy import select

from app.core.repository import BaseRepository
from app.core.security import log_security_event
from app.main import add_security_headers
from app.modules.analytics.repositories import AnalyticsRepository
from app.modules.materials.models import StudyMaterial
from app.modules.materials.schemas import MaterialUpdate
from app.modules.materials.services import MaterialService


@pytest.mark.asyncio
async def test_security_headers_middleware_and_audit_log(caplog):
    mini = FastAPI()
    mini.middleware("http")(add_security_headers)

    @mini.get("/api/v1/auth/me")
    async def _auth_me():
        return {"ok": True}

    @mini.get("/api/v1/health")
    async def _health():
        return {"ok": True}

    async with AsyncClient(transport=ASGITransport(app=mini), base_url="http://test") as client:
        r_auth = await client.get("/api/v1/auth/me")
        assert r_auth.headers["X-Content-Type-Options"] == "nosniff"
        assert r_auth.headers["X-Frame-Options"] == "DENY"
        assert r_auth.headers["Referrer-Policy"] == "strict-origin-when-cross-origin"
        assert r_auth.headers["Cache-Control"] == "no-store"
        r_health = await client.get("/api/v1/health")
        assert "Cache-Control" not in r_health.headers

    with caplog.at_level("INFO", logger="omnitest.audit"):
        log_security_event("login_failed", user_id=7, detail="invalid_credentials")
    assert any("login_failed" in rec.message and "user_id=7" in rec.message for rec in caplog.records)


def test_patch_field_missing_excludes_unset_fields():
    partial = MaterialUpdate(title="Updated Title")
    assert partial.model_dump() == {"title": "Updated Title"}
    assert partial.content is MISSING


@pytest.mark.asyncio
async def test_material_whitespace_update_clears_chunks():
    deleted: list[int] = []

    class _FakeRepo:
        async def release_transaction(self) -> None:
            return None

        async def update_with_content_flag(self, mid: int, data: dict[str, object]):
            now = datetime.now(UTC)
            return (
                SimpleNamespace(
                    id=mid,
                    title="Blank",
                    subject="math",
                    topic="algebra",
                    difficulty="easy",
                    content=data["content"],
                    source=None,
                    created_by=1,
                    created_at=now,
                    updated_at=now,
                    chunks=[],
                ),
                True,
            )

        async def replace_chunks(self, mid: int, chunks):
            deleted.append(mid)
            return chunks

    svc = MaterialService(_FakeRepo())  # type: ignore[arg-type]
    await svc.update_material(5, MaterialUpdate(content="          "))
    assert deleted == [5]


@pytest.mark.asyncio
async def test_analytics_repo_parses_single_rtt_payload():
    sample_student_json = {
        "quiz_count": 2,
        "avg_quiz_pct": 85,
        "essay_count": 1,
        "avg_essay_pct": 90,
        "median_pct": 90,
        "std_dev_pct": 5.0,
        "streak": {"current_streak": 2, "active_days": 2},
        "slope": 10.0,
        "intercept": 70.0,
        "weakest_subject": {"subject": "math", "avg": 85},
        "subjects": [{"subject": "math", "quiz_avg": 85, "essay_avg": None, "combined_avg": 85}],
        "trend_quiz_scores": [70, 80, 90],
        "trend_essay_scores": [90],
        "heatmap": [{"date": "2026-12-01", "count": 2}],
        "recent_attempts": [],
        "recent_essays": [],
        "sorted_scores": [80, 90, 90],
    }
    sample_admin_json = {
        "catalog": {"materials": 1, "quizzes": 1, "prompts": 1},
        "kpis": {
            "total_students": 1,
            "active_students": 1,
            "total_attempts": 2,
            "avg_quiz_pct": 85,
            "total_essays": 1,
            "avg_essay_pct": 90,
            "pass_rate_pct": 100,
            "at_risk_count": 0,
            "median_pct": 90,
            "iqr_pct": 5,
            "std_dev_pct": 5.0,
            "quiz_essay_correlation": None,
            "tier_counts": {"needs_focus": 0, "developing": 0, "ready": 1, "honors": 0},
        },
        "slope": None,
        "intercept": None,
        "histogram": [0, 0, 0, 1, 1],
        "scatter": [{"x": 85, "y": 90}],
        "subjects": [],
        "trend_quiz_scores": [80],
        "trend_essay_scores": [90],
        "heatmap": [],
        "difficulty_matrix": [],
        "recent_feed": [],
    }

    class _FakeSession:
        def __init__(self, value):
            self.value = value

        async def execute(self, _stmt, _params=None):
            return SimpleNamespace(scalar_one=lambda: self.value)

    st = await AnalyticsRepository(_FakeSession(sample_student_json)).get_student_analytics(1)  # type: ignore[arg-type]
    assert st.quiz_count == 2 and st.forecast is not None and len(st.heatmap) == 1
    ad = await AnalyticsRepository(_FakeSession(sample_admin_json)).get_admin_analytics()  # type: ignore[arg-type]
    assert ad.kpis.total_students == 1 and ad.forecast is None and len(ad.scatter) == 1


@pytest.mark.asyncio
async def test_base_repository_keyset_page_truncates_and_sets_cursor():
    class _FakeSession:
        async def execute(self, _stmt):
            return SimpleNamespace(mappings=lambda: SimpleNamespace(all=lambda: [{"id": 10}, {"id": 9}, {"id": 8}]))

    class _MatRepo(BaseRepository[StudyMaterial]):
        model = StudyMaterial

    class _Item(BaseModel):
        id: int
        model_config = ConfigDict(from_attributes=True)

    page = await _MatRepo(_FakeSession()).keyset_page(select(StudyMaterial), StudyMaterial.id, limit=2, before_id=None, schema=_Item)  # type: ignore[arg-type]
    assert [i.id for i in page.items] == [10, 9]
    assert page.next_before_id == 9
