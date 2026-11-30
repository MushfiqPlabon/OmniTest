"""Idempotent study material ingestion CLI for chunking and pgvector indexing.

When it runs: Executes on container boot (`docker-compose.yml`) or manually (`python -m scripts.ingest`).
How & why: Reads `data/materials/*.md`, skips unchanged files that already have stored
chunks, and reuses `MaterialService.try_ingest_chunks` so repeated runs save API quota.
"""

import asyncio
from pathlib import Path

from sqlalchemy import func, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import AsyncSessionLocal
from app.modules.materials.models import KnowledgeChunk, StudyMaterial
from app.modules.materials.repositories import MaterialRepository
from app.modules.materials.services import MaterialService

DATA_DIR = Path(__file__).resolve().parent.parent / "data" / "materials"


def _infer_subject(stem: str) -> str:
    """Guess a subject category from a markdown filename like `ged_math_fractions.md`."""
    if "math" in stem:
        return "math"
    if "grammar" in stem or "writing" in stem:
        return "writing"
    return "general"


def _extract_title(content: str, fallback_stem: str) -> str:
    """Use the first markdown heading line as the document title."""
    lines = content.splitlines()
    return lines[0].replace("#", "").strip() if lines else fallback_stem


async def _prefetch_existing(session: AsyncSession) -> tuple[dict[str, tuple[int, str]], dict[int, int]]:
    """Load existing material contents and chunk counts upfront as plain Python dicts."""
    mat_rows = (await session.execute(select(StudyMaterial.title, StudyMaterial.id, StudyMaterial.content))).all()
    existing_by_title = {title: (mat_id, text) for title, mat_id, text in mat_rows}

    count_rows = (
        await session.execute(
            select(KnowledgeChunk.material_id, func.count(KnowledgeChunk.id)).group_by(KnowledgeChunk.material_id)
        )
    ).all()
    chunk_counts = {mat_id: int(count) for mat_id, count in count_rows}
    return existing_by_title, chunk_counts


async def _update_existing_document(
    session: AsyncSession,
    service: MaterialService,
    mat_id: int,
    old_content: str,
    chunk_count: int,
    title: str,
    content: str,
    filename: str,
) -> None:
    """Skip unchanged documents or update text in SQL and re-embed changed files."""
    if old_content == content and chunk_count > 0:
        print(f"  [skip] Unchanged '{title}' ({filename}) -> {chunk_count} chunk(s)")
        return
    await session.execute(update(StudyMaterial).where(StudyMaterial.id == mat_id).values(content=content))
    await session.commit()
    await service.try_ingest_chunks(mat_id, content)
    print(f"  [ok] Updated '{title}' ({filename}) -> Material ID {mat_id}")


async def _create_new_document(
    repo: MaterialRepository,
    service: MaterialService,
    file_path: Path,
    title: str,
    content: str,
) -> int:
    """Insert a brand-new study material from markdown and embed its chunks."""
    material = StudyMaterial(
        title=title,
        subject=_infer_subject(file_path.stem),
        topic=file_path.stem.replace("_", " "),
        difficulty="medium",
        content=content,
        source=file_path.name,
    )
    saved = await repo.create(material)
    mat_id = saved.id
    await service.try_ingest_chunks(mat_id, saved.content)
    print(f"  [ok] Ingested '{title}' ({file_path.name}) -> Material ID {mat_id}")
    return mat_id


async def _upsert_document(
    session: AsyncSession,
    repo: MaterialRepository,
    service: MaterialService,
    file_path: Path,
    existing_by_title: dict[str, tuple[int, str]],
    chunk_counts: dict[int, int],
) -> None:
    """Insert or update one markdown document and rebuild its chunks only when text changed."""
    content = file_path.read_text(encoding="utf-8").strip()
    if not content:
        return
    title = _extract_title(content, file_path.stem)
    existing = existing_by_title.get(title)
    if existing:
        mat_id, old_content = existing
        await _update_existing_document(
            session, service, mat_id, old_content, chunk_counts.get(mat_id, 0), title, content, file_path.name
        )
    else:
        new_id = await _create_new_document(repo, service, file_path, title, content)
        existing_by_title[title] = (new_id, content)


async def ingest_documents() -> None:
    """Scan `data/materials/*.md` and ingest every markdown file into PostgreSQL."""
    if not DATA_DIR.exists():
        print(f"Directory {DATA_DIR} does not exist.")
        return

    print("Ingesting study material documents into RAG vector knowledge base...")
    async with AsyncSessionLocal() as session:
        repo = MaterialRepository(session)
        service = MaterialService(repo)
        existing_by_title, chunk_counts = await _prefetch_existing(session)
        for file_path in sorted(DATA_DIR.glob("*.md")):
            await _upsert_document(session, repo, service, file_path, existing_by_title, chunk_counts)
    print("Ingestion complete.")


if __name__ == "__main__":
    asyncio.run(ingest_documents())
