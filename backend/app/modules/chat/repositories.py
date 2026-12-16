"""Async database queries for chat sessions and persistent message history."""

from collections.abc import Sequence

from sqlalchemy import ColumnElement, Float, case, cast, delete, func, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import InstrumentedAttribute, Mapped, selectinload
from sqlalchemy.sql.selectable import Subquery

from app.core.constants import DEFAULT_HISTORY_LIMIT, MAX_HISTORY_TURNS
from app.core.repository import BaseRepository
from app.core.schemas import JsonDict
from app.modules.chat.models import ChatMessage, ChatSession
from app.modules.essays.models import Essay, EssayPrompt
from app.modules.quizzes.models import Quiz, QuizAttempt

type MessageItem = tuple[str, str, list[JsonDict] | None]


def _score_stats_subquery(
    model: type[QuizAttempt] | type[Essay],
    user_id: int,
    *,
    parent_rel: InstrumentedAttribute[object],
    parent_subject_col: Mapped[str],
    subject: str | None,
    prefix: str,
) -> Subquery:
    pct_expr: ColumnElement[float] = case(
        (model.max_score > 0, (cast(model.score, Float) / model.max_score) * 100.0), else_=0.0
    )
    stmt = select(func.count(model.id).label(f"{prefix}_count"), func.avg(pct_expr).label(f"{prefix}_avg")).where(
        model.user_id == user_id
    )
    if subject is not None:
        stmt = stmt.join(parent_rel).where(parent_subject_col == subject)
    return stmt.subquery()


async def fetch_student_progress_stats(
    session: AsyncSession, user_id: int, subject: str | None
) -> tuple[int, float | None, int, float | None]:
    """Fetch quiz and essay count/average for one student in a single SQL query."""
    q_sq = _score_stats_subquery(
        QuizAttempt, user_id, parent_rel=QuizAttempt.quiz, parent_subject_col=Quiz.subject, subject=subject, prefix="q"
    )
    e_sq = _score_stats_subquery(
        Essay, user_id, parent_rel=Essay.prompt, parent_subject_col=EssayPrompt.subject, subject=subject, prefix="e"
    )
    row = (await session.execute(select(q_sq.c.q_count, q_sq.c.q_avg, e_sq.c.e_count, e_sq.c.e_avg))).one()
    return int(row[0] or 0), float(row[1]) if row[1] is not None else None, int(row[2] or 0), float(row[3]) if row[3] is not None else None


class ChatRepository(BaseRepository[ChatSession]):
    """Handles chat session CRUD, single-RTT recent history, and batched persistence."""

    model = ChatSession

    async def get_owned_session(
        self, session_id: int, user_id: int, *, include_messages: bool = False
    ) -> ChatSession | None:
        """Load an owned chat session, fetching only `(role, content)` when messages are requested."""
        stmt = select(ChatSession).where(ChatSession.id == session_id, ChatSession.user_id == user_id)
        if include_messages:
            stmt = stmt.options(
                selectinload(ChatSession.messages).load_only(
                    ChatMessage.id, ChatMessage.session_id, ChatMessage.role, ChatMessage.content
                )
            )
        return (await self.session.execute(stmt)).scalars().first()

    async def get_owned_session_with_recent(
        self, session_id: int, user_id: int, limit: int = MAX_HISTORY_TURNS
    ) -> list[dict[str, str]] | None:
        """Verify ownership and fetch the newest `limit` `(role, content)` turns in 1 SQL round-trip."""
        stmt = (
            select(ChatSession.id, ChatMessage.role, ChatMessage.content)
            .outerjoin(ChatMessage, ChatMessage.session_id == ChatSession.id)
            .where(ChatSession.id == session_id, ChatSession.user_id == user_id)
            .order_by(ChatMessage.id.desc())
            .limit(limit)
        )
        rows = (await self.session.execute(stmt)).all()
        if not rows:
            return None
        return [{"role": role, "content": content} for _, role, content in reversed(rows) if role is not None]

    async def delete_owned_session(self, session_id: int, user_id: int) -> bool:
        """Delete one owned session in SQL (Postgres cascades child messages) and report success."""
        stmt = (
            delete(ChatSession)
            .where(ChatSession.id == session_id, ChatSession.user_id == user_id)
            .returning(ChatSession.id)
        )
        deleted_id = (await self.session.execute(stmt)).scalar_one_or_none()
        await self.session.commit()
        return deleted_id is not None

    async def list_user_sessions(
        self,
        user_id: int,
        limit: int = DEFAULT_HISTORY_LIMIT,
        offset: int = 0,
    ) -> list[ChatSession]:
        """Return chat sessions belonging to a user, newest first via `(user_id, id DESC)` index."""
        stmt = (
            select(ChatSession)
            .where(ChatSession.user_id == user_id)
            .order_by(ChatSession.id.desc())
            .limit(limit)
            .offset(offset)
        )
        return list((await self.session.execute(stmt)).scalars().all())

    async def add_messages(self, session_id: int, items: Sequence[MessageItem]) -> None:
        """Persist user and assistant messages together in a single database commit."""
        msgs = [
            ChatMessage(session_id=session_id, role=role, content=content, tool_calls=tool_calls)
            for role, content, tool_calls in items
        ]
        self.session.add_all(msgs)
        await self.session.commit()

    async def create_session_with_messages(
        self,
        user_id: int,
        title: str,
        items: Sequence[MessageItem],
    ) -> ChatSession:
        """Create a new chat session and its initial turns atomically in one commit."""
        session = ChatSession(
            user_id=user_id,
            title=title,
            messages=[ChatMessage(role=r, content=c, tool_calls=t) for r, c, t in items],
        )
        return await self.save(session)
