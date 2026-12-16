"""Shared FastAPI pagination query parameters and type aliases."""

from dataclasses import dataclass
from typing import Annotated

from fastapi import Depends, Query
from fastapi_pagination import LimitOffsetParams, Params

from app.core.constants import DEFAULT_HISTORY_LIMIT, MAX_HISTORY_LIMIT


@dataclass
class KeysetParams:
    """O(log N) keyset cursor parameters (`?limit=...&before_id=...`) for descending feeds."""

    limit: Annotated[int, Query(ge=1, le=MAX_HISTORY_LIMIT)] = DEFAULT_HISTORY_LIMIT
    before_id: Annotated[int | None, Query(ge=1)] = None


HistoryPaging = Annotated[LimitOffsetParams, Depends()]
KeysetPaging = Annotated[KeysetParams, Depends()]
PageParams = Annotated[Params, Depends()]
