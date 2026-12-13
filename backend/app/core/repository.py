"""Shared async CRUD base repository for SQLAlchemy ORM models."""

from collections.abc import Sequence
from typing import Any, Protocol

from fastapi_filter.contrib.sqlalchemy import Filter
from fastapi_pagination import Page, Params
from fastapi_pagination.ext.sqlalchemy import apaginate
from pydantic import BaseModel
from sqlalchemy import Float, case, cast, delete, func, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import Mapped

from app.core.exceptions import NotFoundError
from app.core.schemas import normalize_optional_slug


async def compute_score_stats(
    session: AsyncSession,
    model: Any,
    user_id: int,
    *,
    parent_rel: Any,
    parent_subject_col: Any,
    subject: str | None = None,
) -> tuple[int, float]:
    """Compute total count and average percentage directly in PostgreSQL."""
    pct_expr = case((model.max_score > 0, (cast(model.score, Float) / model.max_score) * 100.0), else_=0.0)
    stmt = select(func.count(model.id), func.avg(pct_expr)).where(model.user_id == user_id)
    clean_subject = normalize_optional_slug(subject)
    if clean_subject is not None:
        stmt = stmt.join(parent_rel).where(parent_subject_col == clean_subject)
    count, avg_pct = (await session.execute(stmt)).one()
    return int(count or 0), round(float(avg_pct or 0.0), 1)


class HasId(Protocol):
    """Minimal structural protocol for ORM models with an integer primary key."""

    id: Mapped[int]


class BaseRepository[ModelT: HasId]:
    """Shared async persistence, filtering, pagination, and existence checks."""

    model: type[ModelT]

    def __init__(self, session: AsyncSession):
        self.session = session

    async def save(self, entity: Any, refresh_attrs: Sequence[str] = ()) -> Any:
        """Insert or update a row, commit, and reload requested relationships."""
        self.session.add(entity)
        await self.session.commit()
        if refresh_attrs:
            await self.session.refresh(entity, list(refresh_attrs))
        return entity

    async def ensure_exists(self, entity_id: int, label: str = "Resource") -> None:
        """Raise `NotFoundError` (HTTP 404) if no row matches `entity_id`."""
        exists = (await self.session.execute(select(self.model.id).where(self.model.id == entity_id))).scalar_one_or_none()
        if exists is None:
            raise NotFoundError(f"{label} with id {entity_id} not found")

    async def get_by_id(self, entity_id: int, options: Sequence[Any] = ()) -> ModelT | None:
        """Return one row by primary key ID, or `None` if absent."""
        stmt = select(self.model).where(self.model.id == entity_id)
        if options:
            stmt = stmt.options(*options)
        result = await self.session.execute(stmt)
        return result.scalars().first()

    async def get_or_404(self, entity_id: int, label: str = "Resource", options: Sequence[Any] = ()) -> ModelT:
        """Return one row by ID or raise `NotFoundError` (HTTP 404)."""
        entity = await self.get_by_id(entity_id, options=options)
        if not entity:
            raise NotFoundError(f"{label} with id {entity_id} not found")
        return entity

    async def list_filtered(
        self,
        *,
        filters: Filter | None = None,
        params: Params | None = None,
        schema: type[BaseModel] | None = None,
    ) -> Page[Any]:
        """Return a deterministically ordered page of rows matching optional filters."""
        stmt = select(self.model).order_by(self.model.id.desc())
        if filters is not None:
            stmt = filters.filter(stmt)

        page_params = params or Params(page=1, size=20)
        transformer = (lambda items: [schema.model_validate(item) for item in items]) if schema else None
        return await apaginate(self.session, stmt, params=page_params, transformer=transformer)

    async def update(self, entity: ModelT, update_data: dict[str, Any]) -> ModelT:
        """Apply explicit PATCH field values and commit."""
        for key, value in update_data.items():
            if hasattr(entity, key):
                setattr(entity, key, value)
        return await self.save(entity)

    async def delete_by_id(self, entity_id: int, label: str = "Resource") -> None:
        """Delete one row by ID in a single SQL query or raise `NotFoundError`."""
        stmt = delete(self.model).where(self.model.id == entity_id).returning(self.model.id)
        deleted_id = (await self.session.execute(stmt)).scalar_one_or_none()
        await self.session.commit()
        if deleted_id is None:
            raise NotFoundError(f"{label} with id {entity_id} not found")
