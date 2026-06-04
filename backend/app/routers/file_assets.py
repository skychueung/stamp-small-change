"""File Assets Router (v1.2-lab-production-fast)."""

from __future__ import annotations

import io
import tarfile
from pathlib import Path as FsPath
from typing import Annotated, Optional

from fastapi import APIRouter, Depends, HTTPException, Path, Query, status
from fastapi.responses import FileResponse, StreamingResponse
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.public_safety import require_file_asset_registration_enabled
from app.crud.file_assets import create_asset, get_asset, list_assets_by_batch, list_assets_by_job
from app.database import get_db
from app.models.orm import FileAsset
from app.models.schemas import ApiResponse

router = APIRouter(prefix="/api/v1/assets", tags=["File Assets"])


def _storage_root() -> FsPath:
    return FsPath(settings.file_asset_storage_root).expanduser().resolve()


def _is_within(path: FsPath, root: FsPath) -> bool:
    try:
        path.relative_to(root)
        return True
    except ValueError:
        return False


def _normalize_relative_storage_path(storage_path: str) -> str:
    if not storage_path or not storage_path.strip():
        raise HTTPException(status_code=400, detail="storage_path is required")
    candidate = FsPath(storage_path)
    if candidate.is_absolute():
        raise HTTPException(status_code=400, detail="Absolute storage paths are not allowed")
    if ".." in candidate.parts:
        raise HTTPException(status_code=400, detail="Parent directory traversal is not allowed")
    normalized = candidate.as_posix().lstrip("/")
    if normalized in {"", "."}:
        raise HTTPException(status_code=400, detail="storage_path is invalid")
    return normalized


def _generated_storage_path(batch_id: str | None, job_id: str | None, original_filename: str) -> str:
    scope = batch_id or job_id or "unassigned"
    safe_name = FsPath(original_filename or "asset.bin").name or "asset.bin"
    return f"{scope}/{safe_name}"


def _resolve_storage_path(storage_path: str) -> FsPath:
    root = _storage_root()
    relative = _normalize_relative_storage_path(storage_path)
    resolved = (root / relative).resolve(strict=False)
    if not _is_within(resolved, root):
        raise HTTPException(status_code=400, detail="Storage path escapes the configured asset root")
    return resolved


def _resolve_existing_asset_file(asset: FileAsset) -> FsPath:
    if asset.storage_backend != "local_fs":
        raise HTTPException(status_code=400, detail="Only local_fs assets can be downloaded")
    file_path = _resolve_storage_path(asset.storage_path)
    if not file_path.exists():
        raise HTTPException(status_code=404, detail="Asset file not found")
    if not file_path.is_file():
        raise HTTPException(status_code=400, detail="Asset path is not a file")
    return file_path


def _metadata_storage_path(asset: FileAsset) -> str:
    try:
        _resolve_storage_path(asset.storage_path)
    except HTTPException:
        return "[invalid-or-out-of-scope]"
    return asset.storage_path


@router.post(
    "",
    status_code=status.HTTP_201_CREATED,
    summary="Register a file asset",
)
async def create_asset_endpoint(
    job_id: Annotated[Optional[str], Query()] = None,
    candidate_id: Annotated[Optional[str], Query()] = None,
    batch_id: Annotated[Optional[str], Query()] = None,
    file_type: Annotated[str, Query(...)] = "log",
    original_filename: Annotated[str, Query(...)] = "",
    storage_path: Annotated[Optional[str], Query()] = None,
    size_bytes: Annotated[int, Query(...)] = 0,
    sha256: Annotated[Optional[str], Query()] = None,
    storage_backend: Annotated[str, Query()] = "local_fs",
    _: None = Depends(require_file_asset_registration_enabled),
    db: Session = Depends(get_db),
) -> ApiResponse[dict]:
    """Register a file asset in the registry.

    Public builds disable this endpoint by default. When explicitly enabled for
    trusted local use, storage_path is treated as a relative key under the
    configured file asset root; absolute paths and traversal are rejected.
    """
    if storage_backend != "local_fs":
        raise HTTPException(status_code=400, detail="Only local_fs storage is supported")

    relative_path = (
        _normalize_relative_storage_path(storage_path)
        if storage_path
        else _generated_storage_path(batch_id, job_id, original_filename)
    )
    _resolve_storage_path(relative_path)

    asset = create_asset(
        db, job_id, candidate_id, batch_id, file_type,
        FsPath(original_filename or relative_path).name, relative_path,
        size_bytes, sha256, storage_backend,
    )
    return ApiResponse.success(data={
        "asset_id": asset.id,
        "file_type": asset.file_type,
        "storage_path": asset.storage_path,
        "size_bytes": asset.size_bytes,
        "sha256": asset.sha256,
    })


@router.get(
    "/{asset_id}",
    summary="Get asset metadata",
)
async def get_asset_endpoint(
    asset_id: Annotated[str, Path(...)],
    db: Session = Depends(get_db),
) -> ApiResponse[dict]:
    """Get file asset metadata."""
    asset = get_asset(db, asset_id)
    if asset is None:
        raise HTTPException(status_code=404, detail="Asset not found")
    return ApiResponse.success(data={
        "asset_id": asset.id,
        "job_id": asset.job_id,
        "candidate_id": asset.candidate_id,
        "batch_id": asset.batch_id,
        "file_type": asset.file_type,
        "original_filename": asset.original_filename,
        "storage_path": _metadata_storage_path(asset),
        "size_bytes": asset.size_bytes,
        "sha256": asset.sha256,
        "storage_backend": asset.storage_backend,
        "created_at": asset.created_at.isoformat() if asset.created_at else None,
    })


@router.get(
    "",
    summary="List assets",
)
async def list_assets_endpoint(
    job_id: Annotated[Optional[str], Query()] = None,
    batch_id: Annotated[Optional[str], Query()] = None,
    db: Session = Depends(get_db),
) -> ApiResponse[list[dict]]:
    """List assets filtered by job or batch."""
    if job_id:
        assets = list_assets_by_job(db, job_id)
    elif batch_id:
        assets = list_assets_by_batch(db, batch_id)
    else:
        raise HTTPException(status_code=400, detail="Provide job_id or batch_id")
    return ApiResponse.success(data=[
        {
            "asset_id": a.id,
            "file_type": a.file_type,
            "original_filename": a.original_filename,
            "size_bytes": a.size_bytes,
            "sha256": a.sha256,
        }
        for a in assets
    ])


@router.get(
    "/{asset_id}/download",
    summary="Download a file asset",
)
async def download_asset_endpoint(
    asset_id: Annotated[str, Path(...)],
    db: Session = Depends(get_db),
) -> FileResponse:
    asset = get_asset(db, asset_id)
    if asset is None:
        raise HTTPException(status_code=404, detail="Asset not found")
    file_path = _resolve_existing_asset_file(asset)
    return FileResponse(
        file_path,
        media_type="application/octet-stream",
        filename=FsPath(asset.original_filename).name or file_path.name,
    )


@router.post(
    "/bundles/{batch_id}",
    summary="Create a tar.gz bundle for a batch",
)
async def create_bundle_endpoint(
    batch_id: Annotated[str, Path(...)],
    db: Session = Depends(get_db),
) -> StreamingResponse:
    """Create and download a tar.gz bundle of all assets in a batch."""
    assets = list_assets_by_batch(db, batch_id)
    if not assets:
        raise HTTPException(status_code=404, detail="No assets found for batch")

    buffer = io.BytesIO()
    with tarfile.open(fileobj=buffer, mode="w:gz") as tar:
        for asset in assets:
            file_path = _resolve_existing_asset_file(asset)
            arcname = FsPath(asset.original_filename).name or file_path.name
            tar.add(file_path, arcname=arcname, recursive=False)
    buffer.seek(0)
    return StreamingResponse(
        buffer,
        media_type="application/gzip",
        headers={"Content-Disposition": f'attachment; filename="batch_{batch_id}.tar.gz"'},
    )
