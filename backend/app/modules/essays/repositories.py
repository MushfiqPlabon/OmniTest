"""Database queries for essay prompts (`BaseRepository` CRUD) and keyset essay submissions."""

from sqlalchemy import select

from app.core.constants import DEFAULT_HISTORY_LIMIT
from app.core.repository import BaseRepository, slice_keyset
from app.core.schemas import normalize_optional_slug
from app.modules.essays.models import Essay, EssayPrompt
from app.modules.essays.schemas import EssayResponse


class EssayRepository(BaseRepository[EssayPrompt]):
    """Handles CRUD for `EssayPrompt` (inherited) plus keyset-paginated student `Essay` queries."""

    model = EssayPrompt

    async def get_essays(
        self,
        *,
        user_id: int | None = None,
        subject: str | None = None,
        limit: int = DEFAULT_HISTORY_LIMIT,
        before_id: int | None = None,
    ) -> tuple[list[EssayResponse], int | None]:
        """Fetch student essays via single `JOIN essay_prompts` + O(log N) keyset cursor."""
        stmt = select(
            Essay.id,
            Essay.user_id,
            Essay.prompt_id,
            EssayPrompt.subject,
            Essay.response_text,
            Essay.score,
            Essay.max_score,
            Essay.feedback,
            Essay.criteria_scores,
            Essay.created_at,
        ).join(Essay.prompt)

        if user_id is not None:
            stmt = stmt.where(Essay.user_id == user_id)
        clean_subject = normalize_optional_slug(subject)
        if clean_subject is not None:
            stmt = stmt.where(EssayPrompt.subject == clean_subject)
        if before_id is not None:
            stmt = stmt.where(Essay.id < before_id)

        stmt = stmt.order_by(Essay.id.desc()).limit(limit + 1)
        rows, next_before = slice_keyset((await self.session.execute(stmt)).all(), limit, lambda r: r[0])
        items = [
            EssayResponse(
                id=eid,
                user_id=uid,
                prompt_id=pid,
                subject=subj,
                response_text=text,
                score=score,
                max_score=max_score,
                feedback=feedback,
                criteria_scores=crit,
                created_at=created_at,
            )
            for eid, uid, pid, subj, text, score, max_score, feedback, crit, created_at in rows
        ]
        return items, next_before
