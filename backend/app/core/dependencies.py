"""Shared FastAPI pagination query parameters and type aliases."""

from dataclasses import dataclass
from typing import Annotated

from fastapi import Depends, Query
from fastapi_pagination import Params

from app.core.constants import DEFAULT_HISTORY_LIMIT, MAX_HISTORY_LIMIT


@dataclass
class HistoryParams:
    """Offset pagination query parameters (`?limit=...&offset=...`) for user/session lists."""

    limit: Annotated[int, Query(ge=1, le=MAX_HISTORY_LIMIT)] = DEFAULT_HISTORY_LIMIT
    offset: Annotated[int, Query(ge=0)] = 0


@dataclass
class KeysetParams:
    """O(log N) keyset cursor parameters (`?limit=...&before_id=...`) for descending feeds."""

    limit: Annotated[int, Query(ge=1, le=MAX_HISTORY_LIMIT)] = DEFAULT_HISTORY_LIMIT
    before_id: Annotated[int | None, Query(ge=1)] = None


HistoryPaging = Annotated[HistoryParams, Depends()]
KeysetPaging = Annotated[KeysetParams, Depends()]
PageParams = Annotated[Params, Depends()]
