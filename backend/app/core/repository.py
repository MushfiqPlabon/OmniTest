"""Shared async CRUD base repository and SQL aggregation helpers."""

from collections.abc import Callable, Mapping, Sequence

from fastapi_filter.contrib.sqlalchemy import Filter
from fastapi_pagination import Page, Params
from fastapi_pagination.ext.sqlalchemy import apaginate
from pydantic import BaseModel
from sqlalchemy import ColumnElement, Float, case, cast, func, select
from sqlalchemy import delete as sa_delete
from sqlalchemy import update as sa_update
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import InstrumentedAttribute, Mapped
from sqlalchemy.orm.interfaces import ORMOption
from sqlalchemy.sql.selectable import Subquery

from app.core.base import IdBase, ScoredModel
from app.core.database import release_transaction as release_db_transaction
from app.core.exceptions import NotFoundError
from app.core.schemas import normalize_optional_slug


def build_score_stats_subquery(
    model: type[ScoredModel],
    user_id: int,
    *,
    parent_rel: InstrumentedAttribute[object],
    parent_subject_col: Mapped[str] | InstrumentedAttribute[str],
    subject: str | None = None,
    prefix: str = "s",
) -> Subquery:
    """Return a SQLAlchemy subquery `(count, avg_pct)` for one user, optionally filtered by subject."""
    pct_expr: ColumnElement[float] = case(
        (model.max_score > 0, (cast(model.score, Float) / model.max_score) * 100.0), else_=0.0
    )
    stmt = select(
        func.count(model.id).label(f"{prefix}_count"),
        func.avg(pct_expr).label(f"{prefix}_avg"),
    ).where(model.user_id == user_id)
    clean_subject = normalize_optional_slug(subject)
    if clean_subject is not None:
        stmt = stmt.join(parent_rel).where(parent_subject_col == clean_subject)
    return stmt.subquery()


def slice_keyset[T](rows: Sequence[T], limit: int, get_id: Callable[[T], int]) -> tuple[list[T], int | None]:
    """Slice `limit + 1` rows into `(page_items, next_before_id)` for O(log N) keyset pagination."""
    has_more = len(rows) > limit
    items = list(rows[:limit])
    next_before = int(get_id(items[-1])) if has_more and items else None
    return items, next_before


class BaseRepository[ModelT: IdBase]:
    """Shared async persistence, filtering, pagination, and existence checks."""

    model: type[ModelT]

    def __init__(self, session: AsyncSession):
        self.session = session

    async def release_transaction(self) -> None:
        """Close any open read transaction before long external API calls."""
        await release_db_transaction(self.session)

    async def save(self, entity: ModelT) -> ModelT:
        """Insert or update a row and commit."""
        self.session.add(entity)
        await self.session.commit()
        return entity

    async def ensure_exists(self, entity_id: int, label: str = "Resource") -> None:
        """Raise `NotFoundError` (HTTP 404) if no row matches `entity_id`."""
        exists = (await self.session.execute(select(self.model.id).where(self.model.id == entity_id))).scalar_one_or_none()
        if exists is None:
            raise NotFoundError(f"{label} with id {entity_id} not found")

    async def get_by_id(self, entity_id: int, options: Sequence[ORMOption] = ()) -> ModelT | None:
        """Return one row by primary key (uses SQLAlchemy identity map when cached)."""
        return await self.session.get(self.model, entity_id, options=options or None)

    async def get_or_404(self, entity_id: int, label: str = "Resource", options: Sequence[ORMOption] = ()) -> ModelT:
        """Return one row by ID or raise `NotFoundError` (HTTP 404)."""
        entity = await self.get_by_id(entity_id, options=options)
        if not entity:
            raise NotFoundError(f"{label} with id {entity_id} not found")
        return entity

    async def list_filtered[SchemaT: BaseModel](
        self,
        *,
        filters: Filter,
        params: Params,
        schema: type[SchemaT],
        options: Sequence[ORMOption] = (),
    ) -> Page[SchemaT]:
        """Return a deterministically ordered page of rows matching filters."""
        stmt = filters.filter(select(self.model).order_by(self.model.id.desc()))
        if options:
            stmt = stmt.options(*options)
        return await apaginate(
            self.session,
            stmt,
            params=params,
            transformer=lambda items: [schema.model_validate(item) for item in items],
        )

    async def update_by_id(self, entity_id: int, update_data: Mapping[str, object], label: str = "Resource") -> ModelT:
        """Apply partial updates in a single `UPDATE ... RETURNING` query or raise `NotFoundError`."""
        if not update_data:
            return await self.get_or_404(entity_id, label)
        stmt = (
            sa_update(self.model)
            .where(self.model.id == entity_id)
            .values(**update_data)
            .returning(self.model)
        )
        updated = (await self.session.execute(stmt)).scalar_one_or_none()
        await self.session.commit()
        if updated is None:
            raise NotFoundError(f"{label} with id {entity_id} not found")
        return updated

    async def delete_by_id(self, entity_id: int, label: str = "Resource") -> None:
        """Delete one row by ID in a single SQL query or raise `NotFoundError`."""
        stmt = sa_delete(self.model).where(self.model.id == entity_id).returning(self.model.id)
        deleted_id = (await self.session.execute(stmt)).scalar_one_or_none()
        await self.session.commit()
        if deleted_id is None:
            raise NotFoundError(f"{label} with id {entity_id} not found")
