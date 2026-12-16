"""HTTP endpoints for study guides and file uploads (`/api/v1/materials`)."""

from typing import Annotated

from fastapi import APIRouter, Depends, File, Form, UploadFile, status
from fastapi_filter import FilterDepends
from fastapi_pagination import Page
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db_session
from app.core.dependencies import PageParams
from app.core.security import log_security_event
from app.modules.auth.dependencies import AdminUser, get_current_user, require_admin
from app.modules.materials.repositories import MaterialRepository
from app.modules.materials.schemas import (
    IngestResponse,
    MaterialCreate,
    MaterialResponse,
    MaterialSummaryResponse,
    MaterialUpdate,
    MaterialUploadMeta,
    StudyMaterialFilter,
)
from app.modules.materials.services import MaterialService
from app.modules.materials.uploads import parse_uploaded_material

router = APIRouter(prefix="/materials", tags=["Study Materials"])


def get_material_service(session: AsyncSession = Depends(get_db_session)) -> MaterialService:
    """Create a per-request `MaterialService` backed by `MaterialRepository`."""
    return MaterialService(MaterialRepository(session))


MaterialServiceDep = Annotated[MaterialService, Depends(get_material_service)]


@router.get(
    "",
    response_model=Page[MaterialSummaryResponse],
    status_code=status.HTTP_200_OK,
    dependencies=[Depends(get_current_user)],
)
async def list_materials(
    service: MaterialServiceDep,
    filters: Annotated[StudyMaterialFilter, FilterDepends(StudyMaterialFilter)],
    params: PageParams,
) -> Page[MaterialSummaryResponse]:
    """List study material metadata with optional filters, search, and paging."""
    return await service.list_materials(filters=filters, params=params)


@router.post("", response_model=MaterialResponse, status_code=status.HTTP_201_CREATED)
async def create_material(
    payload: MaterialCreate,
    current_user: AdminUser,
    service: MaterialServiceDep,
) -> MaterialResponse:
    """Create a new study material from a JSON body (admin only)."""
    return await service.create_material(payload, user_id=current_user.id)


@router.post("/upload", response_model=MaterialResponse, status_code=status.HTTP_201_CREATED)
async def upload_material_file(
    meta: Annotated[MaterialUploadMeta, Form()],
    current_user: AdminUser,
    service: MaterialServiceDep,
    file: Annotated[UploadFile, File()],
) -> MaterialResponse:
    """Upload a `.md` or `.txt` study file (max 2 MB) as a new study material (admin only)."""
    create_dto = await parse_uploaded_material(file, meta)
    return await service.create_material(create_dto, user_id=current_user.id)


@router.get(
    "/{material_id}",
    response_model=MaterialResponse,
    status_code=status.HTTP_200_OK,
    dependencies=[Depends(get_current_user)],
)
async def get_material(material_id: int, service: MaterialServiceDep) -> MaterialResponse:
    """Fetch a single study material (including full markdown body) by ID."""
    return await service.get_by_id(material_id)


@router.patch(
    "/{material_id}",
    response_model=MaterialResponse,
    status_code=status.HTTP_200_OK,
    dependencies=[Depends(require_admin)],
)
async def update_material(
    material_id: int,
    payload: MaterialUpdate,
    service: MaterialServiceDep,
) -> MaterialResponse:
    """Partially update a study material and re-embed chunks only when content changed (admin only)."""
    return await service.update_material(material_id, payload)


@router.delete(
    "/{material_id}",
    status_code=status.HTTP_204_NO_CONTENT,
)
async def delete_material(material_id: int, current_user: AdminUser, service: MaterialServiceDep) -> None:
    """Delete a study material and cascade-delete all of its vector chunks (admin only)."""
    await service.delete_material(material_id)
    log_security_event("material_deleted", material_id=material_id, admin_id=current_user.id)


@router.post(
    "/{material_id}/ingest",
    response_model=IngestResponse,
    status_code=status.HTTP_200_OK,
    dependencies=[Depends(require_admin)],
)
async def reingest_material(material_id: int, service: MaterialServiceDep) -> IngestResponse:
    """Rebuild vector embeddings for an existing material (admin only)."""
    return await service.reingest_material(material_id)
