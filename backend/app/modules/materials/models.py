"""SQLAlchemy ORM tables for study guides (`study_materials`) and RAG chunks (`knowledge_chunks`)."""

from datetime import datetime

from pgvector.sqlalchemy import Vector
from sqlalchemy import DateTime, ForeignKey, Index, Integer, String, Text
from sqlalchemy.orm import Mapped, mapped_column

from app.core.base import Base, CurriculumMixin, TimestampMixin, utc_now
from app.core.constants import EMBEDDING_DIM


class StudyMaterial(Base, CurriculumMixin, TimestampMixin):
    """Top-level study guide document created or uploaded by an admin."""

    __tablename__ = "study_materials"
    __table_args__ = (
        Index("ix_study_materials_subj_diff_id", "subject", "difficulty", "id"),
        Index("ix_study_materials_diff_id", "difficulty", "id"),
        Index("ix_study_materials_title_trgm", "title", postgresql_using="gin", postgresql_ops={"title": "gin_trgm_ops"}),
        Index(
            "ix_study_materials_content_trgm",
            "content",
            postgresql_using="gin",
            postgresql_ops={"content": "gin_trgm_ops"},
        ),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    title: Mapped[str] = mapped_column(String(255), nullable=False)
    content: Mapped[str] = mapped_column(Text, nullable=False)
    source: Mapped[str | None] = mapped_column(String(255), nullable=True)


class KnowledgeChunk(Base):
    """Text segment (~500 chars) + 384-d Gemini embedding vector used for pgvector RAG."""

    __tablename__ = "knowledge_chunks"
    __table_args__ = (
        Index(
            "ix_knowledge_chunks_embedding_hnsw",
            "embedding",
            postgresql_using="hnsw",
            postgresql_ops={"embedding": "vector_cosine_ops"},
        ),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    material_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("study_materials.id", ondelete="CASCADE"), nullable=False, index=True
    )
    content: Mapped[str] = mapped_column(Text, nullable=False)
    chunk_index: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    embedding: Mapped[list[float]] = mapped_column(Vector(EMBEDDING_DIM), nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utc_now, nullable=False)
