"""Unified idempotent startup bootstrap combining seed data and RAG ingestion."""

import asyncio
import logging

from sqlalchemy import case, delete, func, select, update
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.core.database import AsyncSessionLocal, engine
from app.core.security import hash_password_async
from app.core.utils import chunk_text
from app.integrations import embedding
from app.modules.auth.models import Role, User
from app.modules.essays.models import EssayPrompt
from app.modules.materials.models import KnowledgeChunk, StudyMaterial
from app.modules.quizzes.models import Quiz
from scripts.data import MATERIALS_DATA, build_seed_prompts, build_seed_quizzes, load_markdown_materials

logger = logging.getLogger("omnitest.bootstrap")


async def _ensure_roles_and_users(session: AsyncSession) -> int | None:
    """Upsert `student`/`admin` roles and optional demo users in minimal SQL calls."""
    role_rows = [{"name": n, "description": f"{n.capitalize()} account role"} for n in ("student", "admin")]
    await session.execute(pg_insert(Role).values(role_rows).on_conflict_do_nothing(index_elements=["name"]))
    roles = dict((await session.execute(select(Role.name, Role.id))).all())
    if not settings.ENABLE_DEMO_ACCOUNTS:
        return None
    users = [
        ("admin@omnitest.com", "AdminPass123!", "OmniTest Administrator", roles["admin"]),
        ("student@omnitest.com", "StudentPass123!", "GED SAT Student", roles["student"]),
    ]
    rows = (await session.execute(select(User.email, User.id).where(User.email.in_([u[0] for u in users])))).all()
    existing_ids = {email: uid for email, uid in rows}
    missing_specs = [(em, pw, fn, rid) for em, pw, fn, rid in users if em not in existing_ids]
    if missing_specs:
        hashes = await asyncio.gather(*(hash_password_async(pw) for _, pw, _, _ in missing_specs))
        vals = [
            {"email": em, "password_hash": h, "full_name": fn, "role_id": rid}
            for (em, _, fn, rid), h in zip(missing_specs, hashes, strict=True)
        ]
        ins = await session.execute(pg_insert(User).values(vals).on_conflict_do_nothing(index_elements=["email"]).returning(User.email, User.id))
        existing_ids.update(ins.all())
    return existing_ids.get("admin@omnitest.com")


async def _sync_curriculum_and_collect_pending(session: AsyncSession, admin_id: int | None) -> list[tuple[int, str, bool]]:
    """Insert missing seed quizzes/prompts/materials and return `(id, content, has_chunks)` to embed."""
    quizzes = build_seed_quizzes(admin_id)
    q_existing = set((await session.execute(select(Quiz.title).where(Quiz.title.in_([q.title for q in quizzes])))).scalars())
    session.add_all([q for q in quizzes if q.title not in q_existing])

    prompts = build_seed_prompts(admin_id)
    p_existing = set((await session.execute(select(EssayPrompt.prompt_text).where(EssayPrompt.prompt_text.in_([p.prompt_text for p in prompts])))).scalars())
    session.add_all([p for p in prompts if p.prompt_text not in p_existing])

    md_docs = load_markdown_materials()
    md_by_title = {d["title"]: d["content"] for d in md_docs}
    all_docs = [*MATERIALS_DATA, *md_docs]

    # Only read `StudyMaterial.content` when unchunked or tracked as a local `.md` guide.
    chunk_cnt = func.count(KnowledgeChunk.id)
    cond_content = case(
        ((chunk_cnt == 0) | StudyMaterial.title.in_(list(md_by_title.keys()) or ["__none__"]), StudyMaterial.content),
        else_=None,
    )
    rows = (
        await session.execute(
            select(StudyMaterial.id, StudyMaterial.title, chunk_cnt, cond_content)
            .outerjoin(KnowledgeChunk, KnowledgeChunk.material_id == StudyMaterial.id)
            .where(StudyMaterial.title.in_([d["title"] for d in all_docs]))
            .group_by(StudyMaterial.id)
        )
    ).all()
    by_title = {title: (mid, int(cnt), content) for mid, title, cnt, content in rows}

    pending: list[tuple[int, str, bool]] = []
    added: list[StudyMaterial] = []
    updates: list[dict[str, object]] = []
    seen_titles: set[str] = set()
    for item in all_docs:
        title = item["title"]
        if title in seen_titles:
            continue
        seen_titles.add(title)
        existing = by_title.get(title)
        if existing is None:
            mat = StudyMaterial(**item, created_by=admin_id)
            session.add(mat)
            added.append(mat)
            continue
        mid, cnt, old_content = existing
        md_content = md_by_title.get(title)
        if md_content is not None and old_content != md_content:
            updates.append({"id": mid, "content": md_content})
            pending.append((mid, md_content, cnt > 0))
        elif cnt == 0:
            pending.append((mid, (md_content if md_content is not None else old_content) or "", False))

    if updates:
        await session.execute(update(StudyMaterial), updates)
    if added:
        await session.flush()
        pending.extend((mat.id, mat.content, False) for mat in added)
    await session.commit()
    return pending


async def _batch_embed(session: AsyncSession, pending: list[tuple[int, str, bool]]) -> None:
    """Chunk all pending materials, embed in one batch, and replace chunks in one commit."""
    items: list[tuple[int, int, str]] = []
    stale_ids: list[int] = []
    for mid, content, has_chunks in pending:
        if chunks := chunk_text(content):
            if has_chunks:
                stale_ids.append(mid)
            items.extend((mid, idx, text) for idx, text in enumerate(chunks))
    if not items:
        return
    try:
        vectors = await embedding.embed_texts([text for _, _, text in items])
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
    """Seed relational data idempotently and batch-embed any unchunked or modified guides."""
    print("Running unified OmniTest bootstrap...")
    try:
        async with AsyncSessionLocal() as session:
            admin_id = await _ensure_roles_and_users(session)
            pending = await _sync_curriculum_and_collect_pending(session, admin_id)
            await _batch_embed(session, pending)
    finally:
        await engine.dispose()
    print("OmniTest bootstrap complete.")


if __name__ == "__main__":
    asyncio.run(bootstrap())
