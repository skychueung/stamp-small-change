from __future__ import annotations

from pathlib import Path

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

from app.core.config import settings
from app.crud.file_assets import create_asset
from app.database import get_db
from app.models.orm import Base
from app.routers.file_assets import router


@pytest.fixture()
def file_asset_client(tmp_path, monkeypatch):
    storage_root = tmp_path / "asset-root"
    storage_root.mkdir()
    db_path = tmp_path / "assets.db"
    engine = create_engine(
        f"sqlite:///{db_path}",
        connect_args={"check_same_thread": False},
        future=True,
    )
    TestingSessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)
    Base.metadata.create_all(bind=engine)

    monkeypatch.setattr(settings, "public_demo_mode", False)
    monkeypatch.setattr(settings, "enable_file_asset_registration", True)
    monkeypatch.setattr(settings, "file_asset_storage_root", str(storage_root))

    app = FastAPI()

    def override_get_db():
        db = TestingSessionLocal()
        try:
            yield db
        finally:
            db.close()

    app.dependency_overrides[get_db] = override_get_db
    app.include_router(router)

    with TestClient(app) as client:
        yield client, storage_root, TestingSessionLocal


def _register(client: TestClient, storage_path: str, batch_id: str = "batch-1"):
    return client.post(
        "/api/v1/assets",
        params={
            "batch_id": batch_id,
            "file_type": "log",
            "original_filename": "asset.txt",
            "storage_path": storage_path,
            "size_bytes": 10,
        },
    )


def test_rejects_absolute_system_path(file_asset_client):
    client, _, _ = file_asset_client

    response = _register(client, "/etc/passwd")

    assert response.status_code == 400


def test_rejects_absolute_home_path(file_asset_client):
    client, _, _ = file_asset_client
    sensitive_home_path = "/home/" + "xh/private.txt"

    response = _register(client, sensitive_home_path)

    assert response.status_code == 400


def test_rejects_parent_directory_traversal(file_asset_client):
    client, _, _ = file_asset_client

    response = _register(client, "../outside.txt")

    assert response.status_code == 400


def test_rejects_symlink_escape(file_asset_client, tmp_path):
    client, storage_root, _ = file_asset_client
    outside = tmp_path / "outside.txt"
    outside.write_text("secret", encoding="utf-8")
    (storage_root / "escape.txt").symlink_to(outside)

    response = _register(client, "escape.txt")

    assert response.status_code == 400


def test_storage_root_file_can_be_registered_and_downloaded(file_asset_client):
    client, storage_root, _ = file_asset_client
    (storage_root / "ok.txt").write_text("safe content", encoding="utf-8")

    created = _register(client, "ok.txt")

    assert created.status_code == 201
    asset_id = created.json()["data"]["asset_id"]
    downloaded = client.get(f"/api/v1/assets/{asset_id}/download")
    assert downloaded.status_code == 200
    assert downloaded.content == b"safe content"


def test_bundle_rejects_out_of_root_asset(file_asset_client, tmp_path):
    client, _, TestingSessionLocal = file_asset_client
    with TestingSessionLocal() as db:
        create_asset(
            db,
            job_id=None,
            candidate_id=None,
            batch_id="batch-outside",
            file_type="log",
            original_filename="outside.txt",
            storage_path="/tmp/outside.txt",
            size_bytes=1,
        )

    response = client.post("/api/v1/assets/bundles/batch-outside")

    assert response.status_code == 400
