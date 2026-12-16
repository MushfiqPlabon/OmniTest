"""Database queries for essay prompts (`BaseRepository` CRUD) and keyset essay submissions."""

from sqlalchemy import select

from app.core.constants import DEFAULT_HISTORY_LIMIT
from app.core.repository import BaseRepository
from app.core.schemas import KeysetPage, normalize_optional_slug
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
    ) -> KeysetPage[EssayResponse]:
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
        if (clean_subject := normalize_optional_slug(subject)) is not None:
            stmt = stmt.where(EssayPrompt.subject == clean_subject)
        return await self.keyset_page(stmt, Essay.id, limit=limit, before_id=before_id, schema=EssayResponse)
