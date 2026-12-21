"""Database queries for study materials and Hybrid RAG search (pgvector HNSW + PG full-text RRF)."""

from collections.abc import Mapping

from pgvector.sqlalchemy import Vector
from sqlalchemy import bindparam, delete, text
from sqlalchemy import update as sa_update
from sqlalchemy.dialects.postgresql import insert as pg_insert

from app.core.constants import EMBEDDING_DIM
from app.core.exceptions import NotFoundError
from app.core.repository import BaseRepository
from app.modules.materials.models import KnowledgeChunk, StudyMaterial

_HYBRID_SEARCH_SQL = text("""
WITH q AS (
    SELECT CASE WHEN NULLIF(TRIM(:qtext), '') IS NOT NULL
                THEN websearch_to_tsquery('english', :qtext)
           END AS tsq
),
vec_top AS (
    SELECT kc.id, 1.0 - (kc.embedding <=> :qvec) AS vec_sim
    FROM knowledge_chunks kc
    ORDER BY kc.embedding <=> :qvec
    LIMIT GREATEST(:lim * 4, 20)
),
vec AS (
    SELECT id, vec_sim, ROW_NUMBER() OVER () AS v_rank FROM vec_top
),
lex_top AS (
    SELECT kc.id, ts_rank_cd(to_tsvector('english', kc.content), q.tsq) AS lex_score
    FROM knowledge_chunks kc CROSS JOIN q
    WHERE q.tsq IS NOT NULL AND to_tsvector('english', kc.content) @@ q.tsq
    ORDER BY lex_score DESC
    LIMIT GREATEST(:lim * 4, 20)
),
lex AS (
    SELECT id, lex_score, ROW_NUMBER() OVER () AS l_rank FROM lex_top
),
fused AS (
    SELECT COALESCE(v.id, l.id) AS chunk_id,
           v.vec_sim,
           COALESCE(l.lex_score, 0.0) AS lex_score,
           (COALESCE(1.0 / (60.0 + v.v_rank), 0.0) + COALESCE(1.0 / (60.0 + l.l_rank), 0.0)) AS rrf_score
    FROM vec v
    FULL OUTER JOIN lex l ON l.id = v.id
),
scored AS (
    SELECT kc.id, kc.material_id, kc.content, kc.chunk_index, sm.title, f.rrf_score,
           LEAST(
               1.0,
               COALESCE(f.vec_sim, 1.0 - (kc.embedding <=> :qvec))
               + CASE WHEN f.lex_score > 0 THEN LEAST(0.15, f.lex_score * 0.25) ELSE 0.0 END
           ) AS similarity
    FROM fused f
    JOIN knowledge_chunks kc ON kc.id = f.chunk_id
    JOIN study_materials sm ON sm.id = kc.material_id
)
SELECT id, material_id, content, chunk_index, title, similarity
FROM scored
WHERE similarity >= :min_sim
ORDER BY rrf_score DESC, similarity DESC
LIMIT :lim
""").bindparams(bindparam("qvec", type_=Vector(EMBEDDING_DIM)))


class MaterialRepository(BaseRepository[StudyMaterial]):
    """Inherits CRUD/filtering from `BaseRepository` and adds RAG chunk indexing & hybrid search."""

    model = StudyMaterial

    async def update_with_content_flag(
        self, material_id: int, update_data: Mapping[str, object]
    ) -> tuple[StudyMaterial, bool]:
        """Update material in 1 SQL query and report whether `content` changed without transferring old TOAST."""
        old = StudyMaterial.__table__.alias("old")
        stmt = (
            sa_update(StudyMaterial)
            .where(StudyMaterial.id == material_id, old.c.id == material_id)
            .values(**update_data)
            .returning(StudyMaterial, old.c.content.is_distinct_from(StudyMaterial.content))
        )
        row = (await self.session.execute(stmt)).first()
        await self.session.commit()
        if row is None:
            raise NotFoundError(f"Study material with id {material_id} not found")
        return row[0], bool(row[1])

    async def replace_chunks(self, material_id: int, chunks: list[tuple[str, int, list[float]]]) -> None:
        """Delete existing chunks for one material and bulk-insert newly embedded vectors."""
        await self.session.execute(delete(KnowledgeChunk).where(KnowledgeChunk.material_id == material_id))
        if chunks:
            await self.session.execute(
                pg_insert(KnowledgeChunk).values(
                    [{"material_id": material_id, "content": c, "chunk_index": idx, "embedding": vec} for c, idx, vec in chunks]
                )
            )
        await self.session.commit()

    async def search_similar_chunks(
        self, query_vec: list[float], query_text: str = "", limit: int = 5, min_similarity: float = 0.0
    ) -> list[tuple[int, int, str, int, str, float]]:
        """Find top chunks by Hybrid RRF (pgvector cosine + PG full-text) in 1 SQL query."""
        rows = (
            await self.session.execute(
                _HYBRID_SEARCH_SQL,
                {"qvec": query_vec, "qtext": query_text, "lim": limit, "min_sim": min_similarity},
            )
        ).all()
        return [(int(cid), int(mid), str(c), int(idx), str(title), float(sim)) for cid, mid, c, idx, title, sim in rows]
