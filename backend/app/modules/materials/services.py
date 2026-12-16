"""Business logic for study guides, chunking, and pgvector RAG search."""

import logging

from fastapi_pagination import Page, Params
from sqlalchemy.orm import defer

from app.core.utils import chunk_text
from app.integrations import embedding
from app.modules.materials.models import StudyMaterial
from app.modules.materials.repositories import MaterialRepository
from app.modules.materials.schemas import (
    IngestResponse,
    KnowledgeChunkResponse,
    MaterialCreate,
    MaterialResponse,
    MaterialSummaryResponse,
    MaterialUpdate,
    StudyMaterialFilter,
)

logger = logging.getLogger("omnitest.materials")


class MaterialService:
    """Manages study guides and converts text content into searchable vector chunks."""

    def __init__(self, repo: MaterialRepository):
        self.repo = repo

    async def create_material(self, data: MaterialCreate, user_id: int | None = None) -> MaterialResponse:
        """Save a new study guide and immediately generate searchable vector chunks."""
        material = StudyMaterial(**data.model_dump(), created_by=user_id)
        saved = await self.repo.save(material)
        response = MaterialResponse.model_validate(saved)
        await self.try_ingest_chunks(response.id, response.content)
        return response

    async def get_by_id(self, material_id: int) -> MaterialResponse:
        """Fetch one study guide or raise HTTP 404 NotFoundError."""
        material = await self.repo.get_or_404(material_id, "Study material")
        return MaterialResponse.model_validate(material)

    async def list_materials(
        self,
        filters: StudyMaterialFilter,
        params: Params,
    ) -> Page[MaterialSummaryResponse]:
        """Return paginated study guide metadata (deferring TOAST `content` blobs)."""
        return await self.repo.list_filtered(
            filters=filters,
            params=params,
            schema=MaterialSummaryResponse,
            options=(defer(StudyMaterial.content),),
        )

    async def update_material(self, material_id: int, data: MaterialUpdate) -> MaterialResponse:
        """Partially update fields sent by the caller and re-embed chunks only if content changed."""
        update_dict = data.model_dump(exclude_unset=True)
        if "content" in update_dict:
            updated, content_changed = await self.repo.update_with_content_flag(material_id, update_dict)
        else:
            updated = await self.repo.update_by_id(material_id, update_dict, "Study material")
            content_changed = False
        response = MaterialResponse.model_validate(updated)

        if content_changed:
            await self.try_ingest_chunks(response.id, response.content)
        return response

    async def delete_material(self, material_id: int) -> None:
        """Delete a study guide (child chunks cascade-delete in PostgreSQL)."""
        await self.repo.delete_by_id(material_id, "Study material")

    async def try_ingest_chunks(self, material_id: int, content: str) -> None:
        """Best-effort chunk ingestion so transient API errors or rollbacks never abort boot loops."""
        try:
            await self.ingest_material_chunks(material_id, content)
        except Exception as exc:
            await self.repo.release_transaction()
            logger.warning("Failed to ingest chunks for material %s: %s", material_id, exc)

    async def ingest_material_chunks(self, material_id: int, content: str) -> int:
        """Split material text into overlapping chunks, embed them, and replace stored vectors."""
        raw_chunks = chunk_text(content)
        await self.repo.release_transaction()
        if not raw_chunks:
            await self.repo.replace_chunks(material_id, [])
            return 0
        vectors = await embedding.embed_texts(raw_chunks)
        if len(vectors) != len(raw_chunks):
            raise ValueError("Embedding count did not match chunk count")

        chunk_tuples = [(text, idx, vectors[idx]) for idx, text in enumerate(raw_chunks)]
        await self.repo.replace_chunks(material_id, chunk_tuples)
        return len(chunk_tuples)

    async def reingest_material(self, material_id: int) -> IngestResponse:
        """Regenerate chunk vectors for an existing material from its saved content."""
        material = await self.repo.get_or_404(material_id, "Study material")
        mat_id, mat_content = material.id, material.content
        chunks_created = await self.ingest_material_chunks(mat_id, mat_content)
        return IngestResponse(material_id=mat_id, chunks_created=chunks_created)

    async def search_chunks(
        self,
        query: str,
        limit: int = 5,
        min_similarity: float = 0.0,
    ) -> list[KnowledgeChunkResponse]:
        """Embed a query, run Hybrid RRF search, and return matching chunks."""
        await self.repo.release_transaction()
        query_vec = await embedding.embed_query(query)
        rows = await self.repo.search_similar_chunks(query_vec, query_text=query, limit=limit, min_similarity=min_similarity)
        return [
            KnowledgeChunkResponse(
                id=chunk_id,
                material_id=material_id,
                material_title=material_title,
                content=content,
                chunk_index=chunk_index,
                similarity=round(similarity, 4),
            )
            for chunk_id, material_id, content, chunk_index, material_title, similarity in rows
        ]
