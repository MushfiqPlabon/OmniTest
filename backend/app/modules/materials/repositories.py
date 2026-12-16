"""Database queries for study materials and Hybrid RAG search (pgvector HNSW + PG full-text RRF).

When it runs: During material updates/uploads and RAG lookups from chat or MCP.
How & why: Combines pgvector cosine similarity with PostgreSQL `tsvector` lexical ranking
in a single SQL Reciprocal Rank Fusion (RRF) CTE so both semantic concepts and exact
formulas/terms rank accurately with 1 DB round-trip.
"""

from sqlalchemy import delete, text

from app.core.repository import BaseRepository
from app.modules.materials.models import KnowledgeChunk, StudyMaterial

_HYBRID_SEARCH_SQL = text("""
WITH vec AS (
    SELECT kc.id,
           1.0 - (kc.embedding <=> CAST(:qvec AS vector)) AS vec_sim,
           ROW_NUMBER() OVER (ORDER BY kc.embedding <=> CAST(:qvec AS vector)) AS v_rank
    FROM knowledge_chunks kc
    ORDER BY kc.embedding <=> CAST(:qvec AS vector)
    LIMIT GREATEST(:lim * 4, 20)
),
lex AS (
    SELECT kc.id,
           ts_rank_cd(to_tsvector('english', kc.content), websearch_to_tsquery('english', :qtext)) AS lex_score,
           ROW_NUMBER() OVER (
               ORDER BY ts_rank_cd(to_tsvector('english', kc.content), websearch_to_tsquery('english', :qtext)) DESC
           ) AS l_rank
    FROM knowledge_chunks kc
    WHERE NULLIF(TRIM(:qtext), '') IS NOT NULL
      AND to_tsvector('english', kc.content) @@ websearch_to_tsquery('english', :qtext)
    ORDER BY lex_score DESC
    LIMIT GREATEST(:lim * 4, 20)
),
fused AS (
    SELECT COALESCE(v.id, l.id) AS chunk_id,
           COALESCE(l.lex_score, 0.0) AS lex_score,
           (COALESCE(1.0 / (60.0 + v.v_rank), 0.0) + COALESCE(1.0 / (60.0 + l.l_rank), 0.0)) AS rrf_score
    FROM vec v
    FULL OUTER JOIN lex l ON l.id = v.id
)
SELECT kc.id,
       kc.material_id,
       kc.content,
       kc.chunk_index,
       sm.title,
       LEAST(
           1.0,
           (1.0 - (kc.embedding <=> CAST(:qvec AS vector)))
           + CASE WHEN f.lex_score > 0 THEN LEAST(0.15, f.lex_score * 0.25) ELSE 0.0 END
       ) AS similarity
FROM fused f
JOIN knowledge_chunks kc ON kc.id = f.chunk_id
JOIN study_materials sm ON sm.id = kc.material_id
ORDER BY f.rrf_score DESC, similarity DESC
LIMIT :lim
""")


class MaterialRepository(BaseRepository[StudyMaterial]):
    """Inherits CRUD/filtering from `BaseRepository` and adds RAG chunk indexing & hybrid search."""

    model = StudyMaterial

    async def replace_chunks(self, material_id: int, chunks: list[tuple[str, int, list[float]]]) -> None:
        """Delete existing chunks for one material and insert newly embedded vectors."""
        await self.session.execute(delete(KnowledgeChunk).where(KnowledgeChunk.material_id == material_id))
        new_chunks = [
            KnowledgeChunk(material_id=material_id, content=content, chunk_index=idx, embedding=vec)
            for content, idx, vec in chunks
        ]
        self.session.add_all(new_chunks)
        await self.session.commit()

    async def search_similar_chunks(
        self, query_vec: list[float], query_text: str = "", limit: int = 5
    ) -> list[tuple[int, int, str, int, str, float]]:
        """Find top chunks by Hybrid RRF (pgvector cosine + PG full-text) in 1 SQL query."""
        qvec_literal = "[" + ",".join(f"{float(v):.8f}" for v in query_vec) + "]"
        rows = (
            await self.session.execute(
                _HYBRID_SEARCH_SQL,
                {"qvec": qvec_literal, "qtext": query_text, "lim": limit},
            )
        ).all()
        return [(int(cid), int(mid), str(c), int(idx), str(title), float(sim)) for cid, mid, c, idx, title, sim in rows]
