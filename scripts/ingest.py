"""Idempotent study material ingestion CLI for chunking and pgvector indexing.

Reads `data/materials/*.md`, skips unchanged files that already have chunks,
and reuses `MaterialService.try_ingest_chunks` so repeated runs save API quota.
"""

import asyncio
from pathlib import Path

from sqlalchemy import func, select, update

from app.core.database import AsyncSessionLocal, engine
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


async def ingest_documents() -> None:
    """Scan `data/materials/*.md` and ingest every changed or new markdown file."""
    if not DATA_DIR.exists():
        print(f"Directory {DATA_DIR} does not exist.")
        return

    docs: list[tuple[Path, str, str]] = []
    for file_path in sorted(DATA_DIR.glob("*.md")):
        content = file_path.read_text(encoding="utf-8").strip()
        if content:
            lines = content.splitlines()
            title = lines[0].replace("#", "").strip() if lines else file_path.stem
            docs.append((file_path, title, content))
    if not docs:
        return

    print("Ingesting study material documents into RAG vector knowledge base...")
    try:
        async with AsyncSessionLocal() as session:
            repo = MaterialRepository(session)
            service = MaterialService(repo)
            titles = [title for _, title, _ in docs]
            mat_rows = (
                await session.execute(
                    select(StudyMaterial.title, StudyMaterial.id, StudyMaterial.content).where(StudyMaterial.title.in_(titles))
                )
            ).all()
            existing_by_title = {title: (mat_id, text) for title, mat_id, text in mat_rows}
            mat_ids = [mat_id for _, mat_id, _ in mat_rows]
            chunk_counts: dict[int, int] = {}
            if mat_ids:
                count_rows = (
                    await session.execute(
                        select(KnowledgeChunk.material_id, func.count(KnowledgeChunk.id))
                        .where(KnowledgeChunk.material_id.in_(mat_ids))
                        .group_by(KnowledgeChunk.material_id)
                    )
                ).all()
                chunk_counts = {mat_id: int(count) for mat_id, count in count_rows}

            for file_path, title, content in docs:
                existing = existing_by_title.get(title)
                if existing:
                    mat_id, old_content = existing
                    count = chunk_counts.get(mat_id, 0)
                    if old_content == content and count > 0:
                        print(f"  [skip] Unchanged '{title}' ({file_path.name}) -> {count} chunk(s)")
                        continue
                    await session.execute(update(StudyMaterial).where(StudyMaterial.id == mat_id).values(content=content))
                    await session.commit()
                    await service.try_ingest_chunks(mat_id, content)
                    print(f"  [ok] Updated '{title}' ({file_path.name}) -> Material ID {mat_id}")
                    continue

                material = StudyMaterial(
                    title=title,
                    subject=_infer_subject(file_path.stem),
                    topic=file_path.stem.replace("_", " "),
                    difficulty="medium",
                    content=content,
                    source=file_path.name,
                )
                saved = await repo.save(material)
                mat_id, saved_content = saved.id, saved.content
                await service.try_ingest_chunks(mat_id, saved_content)
                existing_by_title[title] = (mat_id, saved_content)
                print(f"  [ok] Ingested '{title}' ({file_path.name}) -> Material ID {mat_id}")
    finally:
        await engine.dispose()
    print("Ingestion complete.")


if __name__ == "__main__":
    asyncio.run(ingest_documents())
