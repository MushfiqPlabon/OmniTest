"""Database queries for essay prompts (`BaseRepository` CRUD) and student submissions."""

from sqlalchemy import select
from sqlalchemy.orm import selectinload

from app.core.constants import DEFAULT_HISTORY_LIMIT
from app.core.repository import BaseRepository
from app.modules.essays.models import Essay, EssayPrompt


class EssayRepository(BaseRepository[EssayPrompt]):
    """Handles CRUD for `EssayPrompt` (inherited) plus saving/listing student `Essay` rows."""

    model = EssayPrompt

    async def get_user_essays(
        self,
        user_id: int | None = None,
        subject: str | None = None,
        limit: int = DEFAULT_HISTORY_LIMIT,
        offset: int = 0,
    ) -> list[Essay]:
        """Return essay submissions filtered by student and/or subject, newest first."""
        stmt = select(Essay).options(selectinload(Essay.prompt))
        if user_id is not None:
            stmt = stmt.where(Essay.user_id == user_id)
        if subject is not None:
            stmt = stmt.join(Essay.prompt).where(EssayPrompt.subject == subject.strip().lower())
        stmt = stmt.order_by(Essay.created_at.desc()).limit(limit).offset(offset)
        res = await self.session.execute(stmt)
        return list(res.scalars().all())

    async def get_progress_stats(self, user_id: int, subject: str | None = None) -> tuple[int, float]:
        """Compute total essay count and mean percentage directly in PostgreSQL."""
        return await self.score_stats(
            Essay, user_id, parent_rel=Essay.prompt, parent_subject_col=EssayPrompt.subject, subject=subject
        )
