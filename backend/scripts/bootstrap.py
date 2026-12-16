"""Unified idempotent startup bootstrap combining seed data and RAG ingestion."""

import asyncio
import logging
from datetime import UTC, datetime

from sqlalchemy import case, delete, func, select, update
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.core.database import AsyncSessionLocal, engine
from app.core.security import hash_password_async
from app.core.utils import chunk_text
from app.integrations import embedding
from app.modules.auth.models import Role, User
from app.modules.billing.models import Subscription
from app.modules.essays.models import EssayPrompt
from app.modules.materials.models import KnowledgeChunk, StudyMaterial
from app.modules.quizzes.models import Quiz
from scripts.data import MATERIALS_DATA, build_seed_prompts, build_seed_quizzes, load_markdown_materials

logger = logging.getLogger("omnitest.bootstrap")


async def _ensure_roles_and_users(session: AsyncSession) -> int | None:
    """Upsert `student`/`admin` roles, verified demo users, and initial subscription rows."""
    role_rows = [{"name": n, "description": f"{n.capitalize()} account role"} for n in ("student", "admin")]
    await session.execute(pg_insert(Role).values(role_rows).on_conflict_do_nothing(index_elements=["name"]))
    roles = dict((await session.execute(select(Role.name, Role.id))).all())
    if not settings.ENABLE_DEMO_ACCOUNTS:
        return None
    users = [
        ("admin@omnitest.com", "AdminPass123!", "OmniTest Administrator", roles["admin"], "institutional"),
        ("student@omnitest.com", "StudentPass123!", "GED SAT Student", roles["student"], "free"),
    ]
    rows = (await session.execute(select(User.email, User.id).where(User.email.in_([u[0] for u in users])))).all()
    existing_ids = {email: uid for email, uid in rows}
    missing = [u for u in users if u[0] not in existing_ids]
    if missing:
        now = datetime.now(UTC)
        hashes = await asyncio.gather(*(hash_password_async(pw) for _, pw, _, _, _ in missing))
        vals = [
            {"email": em, "password_hash": h, "full_name": fn, "role_id": rid, "email_verified_at": now}
            for (em, _, fn, rid, _), h in zip(missing, hashes, strict=True)
        ]
        ins = pg_insert(User).values(vals).on_conflict_do_nothing(index_elements=["email"]).returning(User.email, User.id)
        existing_ids.update((await session.execute(ins)).all())
    sub_vals = [
        {"user_id": existing_ids[em], "plan": plan, "status": "active", "provider": "free"}
        for em, _, _, _, plan in users
        if em in existing_ids
    ]
    if sub_vals:
        await session.execute(pg_insert(Subscription).values(sub_vals).on_conflict_do_nothing(index_elements=["user_id"]))
    return existing_ids.get("admin@omnitest.com")


async def _seed_quizzes_and_prompts(session: AsyncSession, admin_id: int | None) -> None:
    """Insert missing seed quizzes and essay prompts."""
    quizzes = build_seed_quizzes(admin_id)
    q_existing = set((await session.execute(select(Quiz.title).where(Quiz.title.in_([q.title for q in quizzes])))).scalars())
    session.add_all([q for q in quizzes if q.title not in q_existing])
    prompts = build_seed_prompts(admin_id)
    p_stmt = select(EssayPrompt.prompt_text).where(EssayPrompt.prompt_text.in_([p.prompt_text for p in prompts]))
    p_existing = set((await session.execute(p_stmt)).scalars())
    session.add_all([p for p in prompts if p.prompt_text not in p_existing])


async def _sync_materials(session: AsyncSession, admin_id: int | None) -> list[tuple[int, str, bool]]:
    """Sync seed/markdown guides and return `(id, content, has_chunks)` requiring embeddings."""
    md_docs = load_markdown_materials()
    md_by_title = {d["title"]: d["content"] for d in md_docs}
    all_docs = [*MATERIALS_DATA, *md_docs]
    chunk_cnt = func.count(KnowledgeChunk.id)
    in_md = StudyMaterial.title.in_(list(md_by_title.keys()) or ["__none__"])
    stmt = (
        select(StudyMaterial.id, StudyMaterial.title, chunk_cnt, case(((chunk_cnt == 0) | in_md, StudyMaterial.content), else_=None))
        .outerjoin(KnowledgeChunk, KnowledgeChunk.material_id == StudyMaterial.id)
        .where(StudyMaterial.title.in_([d["title"] for d in all_docs]))
        .group_by(StudyMaterial.id)
    )
    by_title = {title: (mid, int(cnt), content) for mid, title, cnt, content in (await session.execute(stmt)).all()}
    pending, added, updates, seen_titles = [], [], [], set()
    for doc in all_docs:
        if (item := doc["title"]) in seen_titles:
            continue
        seen_titles.add(item)
        if (existing := by_title.get(item)) is None:
            mat = StudyMaterial(**doc, created_by=admin_id)
            session.add(mat)
            added.append(mat)
            continue
        mid, cnt, old_content = existing
        if (md_content := md_by_title.get(item)) is not None and old_content != md_content:
            updates.append({"id": mid, "content": md_content})
            pending.append((mid, md_content, cnt > 0))
        elif cnt == 0:
            pending.append((mid, (old_content or md_content) or "", False))
    if updates:
        await session.execute(update(StudyMaterial), updates)
    if added:
        await session.flush()
        pending.extend((mat.id, mat.content, False) for mat in added)
    return pending


async def _batch_embed(session: AsyncSession, pending: list[tuple[int, str, bool]]) -> None:
    """Chunk all pending materials, embed in one batch, and replace chunks in one commit."""
    items, stale_ids = [], []
    for mid, content, has_chunks in pending:
        if chunks := chunk_text(content):
            if has_chunks:
                stale_ids.append(mid)
            items.extend((mid, idx, text) for idx, text in enumerate(chunks))
    if not items:
        return
    try:
        vectors = await embedding.embed_texts([t for _, _, t in items])
        if stale_ids:
            await session.execute(delete(KnowledgeChunk).where(KnowledgeChunk.material_id.in_(stale_ids)))
        rows = [{"material_id": m, "chunk_index": i, "content": t, "embedding": v} for (m, i, t), v in zip(items, vectors, strict=True)]
        await session.execute(pg_insert(KnowledgeChunk).values(rows))
        await session.commit()
        print(f"  [ok] Embedded {len(items)} chunk(s) across {len(pending)} guide(s) in 1 batch.")
    except Exception as exc:
        await session.rollback()
        logger.warning("Best-effort bootstrap embedding skipped: %s", exc)


async def bootstrap() -> None:
    """Seed relational data idempotently and batch-embed guides."""
    print("Running unified OmniTest bootstrap...")
    try:
        async with AsyncSessionLocal() as session:
            admin_id = await _ensure_roles_and_users(session)
            await _seed_quizzes_and_prompts(session, admin_id)
            pending = await _sync_materials(session, admin_id)
            await session.commit()
            await _batch_embed(session, pending)
    finally:
        await engine.dispose()
    print("OmniTest bootstrap complete.")

if __name__ == "__main__":
    asyncio.run(bootstrap())
