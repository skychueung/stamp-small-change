"""Compute wrappers for STAMP v1.2-lab-production-fast.

Wrappers parse real compute artifacts. No fabricated metrics.
"""

from app.services.compute_wrappers.colabfold_wrapper import parse_colabfold_artifact
from app.services.compute_wrappers.foldx_wrapper import parse_foldx_artifact
from app.services.compute_wrappers.flexpepdock_wrapper import parse_flexpepdock_artifact
from app.services.compute_wrappers.mmgbsa_wrapper import parse_mmgbsa_artifact

__all__ = [
    "parse_colabfold_artifact",
    "parse_foldx_artifact",
    "parse_flexpepdock_artifact",
    "parse_mmgbsa_artifact",
]
