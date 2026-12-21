"""SQLAlchemy ORM tables for study guides (`study_materials`) and RAG chunks (`knowledge_chunks`)."""

from pgvector.sqlalchemy import Vector
from sqlalchemy import ForeignKey, Index, Integer, String, Text, desc, text
from sqlalchemy.orm import Mapped, mapped_column

from app.core.base import CreatedAtMixin, CurriculumMixin, IdBase, TimestampMixin
from app.core.constants import EMBEDDING_DIM


class StudyMaterial(IdBase, CurriculumMixin, TimestampMixin):
    """Top-level study guide document created or uploaded by an admin."""

    __tablename__ = "study_materials"
    __table_args__ = (
        Index("ix_study_materials_subj_diff_id", "subject", "difficulty", desc("id")),
        Index("ix_study_materials_diff_id", "difficulty", desc("id")),
        Index("ix_study_materials_title_trgm", "title", postgresql_using="gin", postgresql_ops={"title": "gin_trgm_ops"}),
        Index(
            "ix_study_materials_content_trgm",
            "content",
            postgresql_using="gin",
            postgresql_ops={"content": "gin_trgm_ops"},
        ),
    )

    title: Mapped[str] = mapped_column(String(255), nullable=False)
    content: Mapped[str] = mapped_column(Text, nullable=False)
    source: Mapped[str | None] = mapped_column(String(255), nullable=True)


class KnowledgeChunk(IdBase, CreatedAtMixin):
    """Text segment (~500 chars) + 384-d embedding vector used for Hybrid RAG."""

    __tablename__ = "knowledge_chunks"
    __table_args__ = (
        Index(
            "ix_knowledge_chunks_embedding_hnsw",
            "embedding",
            postgresql_using="hnsw",
            postgresql_ops={"embedding": "vector_cosine_ops"},
        ),
        Index(
            "ix_knowledge_chunks_content_fts",
            text("to_tsvector('english', content)"),
            postgresql_using="gin",
        ),
    )

    material_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("study_materials.id", ondelete="CASCADE"), nullable=False, index=True
    )
    content: Mapped[str] = mapped_column(Text, nullable=False)
    chunk_index: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    embedding: Mapped[list[float]] = mapped_column(Vector(EMBEDDING_DIM), nullable=False)
