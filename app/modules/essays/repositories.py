"""Database queries for essay prompts (`BaseRepository` CRUD) and student submissions."""

from sqlalchemy import Float, case, cast, func, select
from sqlalchemy.orm import selectinload

from app.core.constants import DEFAULT_HISTORY_LIMIT
from app.core.repository import BaseRepository
from app.modules.essays.models import Essay, EssayPrompt


class EssayRepository(BaseRepository[EssayPrompt]):
    """Handles CRUD for `EssayPrompt` (inherited) plus saving/listing student `Essay` rows."""

    model = EssayPrompt

    async def create_essay(self, essay: Essay) -> Essay:
        """Persist a newly graded student essay and reload database defaults."""
        return await self.save(essay)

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
        pct_expr = case((Essay.max_score > 0, (cast(Essay.score, Float) / Essay.max_score) * 100.0), else_=0.0)
        stmt = select(func.count(Essay.id), func.avg(pct_expr)).where(Essay.user_id == user_id)
        if subject is not None:
            stmt = stmt.join(Essay.prompt).where(EssayPrompt.subject == subject.strip().lower())
        count, avg_pct = (await self.session.execute(stmt)).one()
        return int(count or 0), round(float(avg_pct or 0.0), 1)
