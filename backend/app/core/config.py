"""
STAMP Platform — Configuration Management

Uses Pydantic-settings for environment-aware configuration.
All paths are resolved relative to the project root so that the app
works both in local development and inside a Docker container.
"""

from __future__ import annotations

import os
from pathlib import Path
from typing import Any, Final

from pydantic import field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


# ---------------------------------------------------------------------------
# Path helpers
# ---------------------------------------------------------------------------

PROJECT_ROOT: Final[Path] = Path(__file__).resolve().parents[2]
"""Absolute path to ``backend/`` (two levels above ``core/config.py``)."""

DATA_DIR: Final[Path] = PROJECT_ROOT / "data"
"""Directory containing JSON data files (shared with / mounted from frontend)."""


# ---------------------------------------------------------------------------
# Settings
# ---------------------------------------------------------------------------


class Settings(BaseSettings):
    """Application settings loaded from environment variables and ``.env``.

    Priority order (highest → lowest):
        1. Environment variables
        2. ``.env`` file (if present)
        3. Default values defined below
    """

    model_config = SettingsConfigDict(
        env_file=str(PROJECT_ROOT / ".env"),
        env_file_encoding="utf-8",
        extra="ignore",
    )

    # --- Application identity ----------------------------------------------

    app_name: str = "STAMP Platform API"
    """Display name used in OpenAPI documentation."""

    app_version: str = "0.6.0"
    """API version (semantic versioning)."""

    app_description: str = (
        "STAMP (Synergistic Targeting Antimicrobial Peptide) "
        "platform backend. Assembles targeting peptides (PepMLM), "
        "rigid linkers (EAAAK), and AMP killing domains into hybrid "
        "candidates. No mock experimental data is ever fabricated."
    )
    """Long description shown in the automatic API docs."""

    debug: bool = False
    """Enable debug mode (stack traces in error responses)."""

    # --- HTTP / CORS -------------------------------------------------------

    host: str = "0.0.0.0"
    port: int = 8000

    cors_origins: list[str] = ["http://localhost:18323", "http://127.0.0.1:18323"]
    """Allowed origins for CORS. Override explicitly in production."""

    cors_allow_credentials: bool = True
    cors_allow_methods: list[str] = ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"]
    cors_allow_headers: list[str] = ["*"]

    # --- Public release safety defaults ------------------------------------

    public_demo_mode: bool = True
    """When true, risky write/compute features stay disabled by default."""

    enable_write_endpoints: bool = False
    enable_compute_endpoints: bool = False
    enable_file_asset_registration: bool = False
    file_asset_storage_root: str = str(DATA_DIR / "file_assets")

    @field_validator("cors_origins", "cors_allow_methods", "cors_allow_headers", mode="before")
    @classmethod
    def _parse_csv_list(cls, value: Any) -> Any:
        if isinstance(value, str):
            return [item.strip() for item in value.split(",") if item.strip()]
        return value

    # --- Data file paths ---------------------------------------------------

    # Relative paths under DATA_DIR; override via env vars if mounted elsewhere.
    pepmlm_candidates_file: str = "pepmlm_generated_targeting_peptides.json"
    priority_amp_library_file: str = "priority_amp_library.json"
    stamp_hybrid_candidates_file: str = "stamp_hybrid_candidates.json"
    amp_structure_manifest_file: str = "amp_structure_manifest.json"
    real_amp_candidates_file: str = "real_amp_candidates.json"
    stamp_template_library_file: str = "stamp_template_library.json"
    pepmlm_oprf_top10_file: str = "pepmlm_oprf_top10.json"

    @property
    def pepmlm_candidates_path(self) -> Path:
        """Resolved absolute path to PepMLM candidates JSON."""
        return DATA_DIR / self.pepmlm_candidates_file

    @property
    def priority_amp_library_path(self) -> Path:
        """Resolved absolute path to priority AMP library JSON."""
        return DATA_DIR / self.priority_amp_library_file

    @property
    def stamp_hybrid_candidates_path(self) -> Path:
        """Resolved absolute path to STAMP hybrid candidates JSON."""
        return DATA_DIR / self.stamp_hybrid_candidates_file

    @property
    def amp_structure_manifest_path(self) -> Path:
        """Resolved absolute path to AMP structure manifest JSON."""
        return DATA_DIR / self.amp_structure_manifest_file

    @property
    def real_amp_candidates_path(self) -> Path:
        """Resolved absolute path to real AMP candidates JSON."""
        return DATA_DIR / self.real_amp_candidates_file

    @property
    def stamp_template_library_path(self) -> Path:
        """Resolved absolute path to STAMP template library JSON."""
        return DATA_DIR / self.stamp_template_library_file

    @property
    def pepmlm_oprf_top10_path(self) -> Path:
        """Resolved absolute path to simplified Top-10 JSON."""
        return DATA_DIR / self.pepmlm_oprf_top10_file


# ---------------------------------------------------------------------------
# Global singleton
# ---------------------------------------------------------------------------

settings = Settings()
"""Singleton settings instance imported by routers and services."""
