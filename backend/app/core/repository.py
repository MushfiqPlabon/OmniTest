"""Shared async CRUD base repository and SQL aggregation helpers."""

from collections.abc import Mapping, Sequence

from fastapi_filter.contrib.sqlalchemy import Filter
from fastapi_pagination import Page, Params
from fastapi_pagination.ext.sqlalchemy import apaginate
from pydantic import BaseModel
from sqlalchemy import ColumnElement, Select, func, select
from sqlalchemy import delete as sa_delete
from sqlalchemy import update as sa_update
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import InstrumentedAttribute
from sqlalchemy.orm.interfaces import ORMOption

from app.core.base import Base, IdBase
from app.core.database import release_transaction as release_db_transaction
from app.core.exceptions import NotFoundError
from app.core.schemas import KeysetPage


class BaseRepository[ModelT: IdBase]:
    """Shared async persistence, filtering, pagination, and keyset queries."""

    model: type[ModelT]

    def __init__(self, session: AsyncSession):
        self.session = session

    async def release_transaction(self) -> None:
        """Close any open read transaction before long external API calls."""
        await release_db_transaction(self.session)

    async def save[T: Base](self, entity: T) -> T:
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
        """Return a deterministically ordered page of rows matching filters in 1 SQL round-trip."""
        stmt = filters.filter(select(self.model).order_by(self.model.id.desc()))
        if options:
            stmt = stmt.options(*options)
        inline_count: ColumnElement[int] = func.count().over()
        return await apaginate(
            self.session,
            stmt,
            params=params,
            inline_count=inline_count,
            subquery_count=False,
            transformer=lambda items: [schema.model_validate(item) for item in items],
        )

    async def keyset_page[*Ts, SchemaT: BaseModel](
        self,
        stmt: Select[*Ts],
        id_col: InstrumentedAttribute[int],
        *,
        limit: int,
        before_id: int | None,
        schema: type[SchemaT],
    ) -> KeysetPage[SchemaT]:
        """Execute an O(log N) keyset query (`id_col < before_id`) and validate rows into `KeysetPage`."""
        if before_id is not None:
            stmt = stmt.where(id_col < before_id)
        rows = (await self.session.execute(stmt.order_by(id_col.desc()).limit(limit + 1))).mappings().all()
        has_more = len(rows) > limit
        items = [schema.model_validate(r) for r in rows[:limit]]
        next_before = int(rows[limit - 1]["id"]) if has_more and rows else None
        return KeysetPage(items=items, next_before_id=next_before)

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
