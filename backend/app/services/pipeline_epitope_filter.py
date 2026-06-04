"""STAMP Platform — Epitope filter persistence and rerun helpers (P2)."""

from __future__ import annotations

import csv
import json
import os
import uuid
from datetime import datetime, timezone
from typing import Any, Mapping

from sqlalchemy.orm import Session

from app.models.orm import EpitopeCandidate, EpitopeScan, PipelineRun, PipelineStep, TargetProtein
from app.services.biophys import calculate_pi
from app.services.sequence_validator import compute_gravy, compute_net_charge

DEFAULT_EPITOPE_FILTER_CONFIG: dict[str, Any] = {
    "length_min": 10,
    "length_max": 15,
    "fixed_length": None,
    "charge_min": -3,
    "charge_max": 6,
    "max_gravy": 2.5,
    "pi_min": 4.0,
    "pi_max": 12.0,
    "min_cys": 0,
    "candidate_limit": 1000,
}

MAX_CANDIDATE_LIMIT = 5000
VALID_AA = set("ACDEFGHIKLMNPQRSTVWY")


def _utc_now() -> datetime:
    return datetime.now(timezone.utc)


def _artifact_dir(run_id: str, rerun_id: str | None = None) -> str:
    base = os.environ.get("STAMP_DATA_DIR", "data")
    path = os.path.join(base, "pipeline_runs", run_id)
    if rerun_id:
        path = os.path.join(path, "epitope_filter_reruns", rerun_id)
    os.makedirs(path, exist_ok=True)
    return path


def _safe_int(value: Any, fallback: int) -> int:
    try:
        return int(value)
    except (TypeError, ValueError):
        return fallback


def _safe_float(value: Any, fallback: float) -> float:
    try:
        return float(value)
    except (TypeError, ValueError):
        return fallback


def normalize_epitope_filter_config(raw: Mapping[str, Any] | None) -> dict[str, Any]:
    base = dict(DEFAULT_EPITOPE_FILTER_CONFIG)
    if raw:
        base.update(dict(raw))

    length_min = _safe_int(base.get("length_min"), DEFAULT_EPITOPE_FILTER_CONFIG["length_min"])
    length_max = _safe_int(base.get("length_max"), DEFAULT_EPITOPE_FILTER_CONFIG["length_max"])
    fixed_length = base.get("fixed_length")
    if fixed_length in ("", 0):
        fixed_length = None
    fixed_length = None if fixed_length is None else _safe_int(fixed_length, 0)
    charge_min = _safe_int(base.get("charge_min"), DEFAULT_EPITOPE_FILTER_CONFIG["charge_min"])
    charge_max = _safe_int(base.get("charge_max"), DEFAULT_EPITOPE_FILTER_CONFIG["charge_max"])
    max_gravy = _safe_float(base.get("max_gravy"), DEFAULT_EPITOPE_FILTER_CONFIG["max_gravy"])
    pi_min = _safe_float(base.get("pi_min"), DEFAULT_EPITOPE_FILTER_CONFIG["pi_min"])
    pi_max = _safe_float(base.get("pi_max"), DEFAULT_EPITOPE_FILTER_CONFIG["pi_max"])
    min_cys = max(0, _safe_int(base.get("min_cys"), DEFAULT_EPITOPE_FILTER_CONFIG["min_cys"]))
    candidate_limit = _safe_int(base.get("candidate_limit"), DEFAULT_EPITOPE_FILTER_CONFIG["candidate_limit"])

    if fixed_length is not None:
        if fixed_length < 1:
            raise ValueError("fixed_length must be positive")
        length_min = fixed_length
        length_max = fixed_length
    elif length_min > length_max:
        raise ValueError("length_min must be less than or equal to length_max")

    if charge_min > charge_max:
        raise ValueError("charge_min must be less than or equal to charge_max")
    if pi_min > pi_max:
        raise ValueError("pi_min must be less than or equal to pi_max")
    if candidate_limit < 1 or candidate_limit > MAX_CANDIDATE_LIMIT:
        raise ValueError(f"candidate_limit must be between 1 and {MAX_CANDIDATE_LIMIT}")

    return {
        "length_min": length_min,
        "length_max": length_max,
        "fixed_length": fixed_length,
        "charge_min": charge_min,
        "charge_max": charge_max,
        "max_gravy": max_gravy,
        "pi_min": pi_min,
        "pi_max": pi_max,
        "min_cys": min_cys,
        "candidate_limit": candidate_limit,
    }


def epitope_filter_window_sizes(config: Mapping[str, Any]) -> list[int]:
    if config.get("fixed_length") is not None:
        return [int(config["fixed_length"])]
    length_min = int(config["length_min"])
    length_max = int(config["length_max"])
    return list(range(length_min, length_max + 1))


def _gravy_from_candidate(candidate: Mapping[str, Any]) -> float | None:
    if candidate.get("gravy") is not None:
        return _safe_float(candidate.get("gravy"), 0.0)
    if candidate.get("hydrophobic_ratio") is not None:
        return _safe_float(candidate.get("hydrophobic_ratio"), 0.0) * 9.0 - 4.5
    if candidate.get("hydrophobicity") is not None:
        return _safe_float(candidate.get("hydrophobicity"), 0.0) * 9.0 - 4.5
    return None


def _candidate_score(candidate: Mapping[str, Any]) -> float:
    for key in ("ranking_score", "priority_score", "rank_score"):
        value = candidate.get(key)
        if value is not None:
            return _safe_float(value, 0.0)
    return 0.0


def _normalize_filter_status(status: Any) -> str:
    if not status:
        return "Pass"
    text = str(status).strip().lower()
    if text in {"pass", "passed", "pass_basic_filters"}:
        return "Pass"
    if text in {"warning", "warn"}:
        return "Warning"
    if text in {"fail", "failed"}:
        return "Fail"
    return str(status)


def _candidate_from_raw(candidate: Mapping[str, Any], source: str = "saved") -> dict[str, Any]:
    sequence = str(candidate.get("sequence") or "").strip().upper()
    gravy = _gravy_from_candidate(candidate)
    hydrophobic_ratio = None
    if candidate.get("hydrophobic_ratio") is not None:
        hydrophobic_ratio = _safe_float(candidate.get("hydrophobic_ratio"), 0.0)
    elif candidate.get("hydrophobicity") is not None:
        hydrophobic_ratio = _safe_float(candidate.get("hydrophobicity"), 0.0)
    elif gravy is not None:
        hydrophobic_ratio = (gravy + 4.5) / 9.0

    metrics = dict(candidate.get("metrics") or {})
    if gravy is not None and metrics.get("gravy") is None:
        metrics["gravy"] = round(gravy, 3)
    if hydrophobic_ratio is not None and metrics.get("hydrophobic_ratio") is None:
        metrics["hydrophobic_ratio"] = round(hydrophobic_ratio, 3)
    metrics.setdefault("source", source)

    return {
        "candidate_id": candidate.get("candidate_id") or candidate.get("id"),
        "start": _safe_int(candidate.get("start"), 0),
        "end": _safe_int(candidate.get("end"), len(sequence)),
        "sequence": sequence,
        "length": _safe_int(candidate.get("length"), len(sequence)),
        "net_charge": candidate.get("net_charge"),
        "pi": candidate.get("pi") if candidate.get("pi") is not None else candidate.get("pI"),
        "gravy": gravy,
        "hydrophobicity": hydrophobic_ratio,
        "cys_count": candidate.get("cys_count") if candidate.get("cys_count") is not None else candidate.get("cysteine_count"),
        "ranking_score": _candidate_score(candidate),
        "filter_status": _normalize_filter_status(candidate.get("filter_status")),
        "metrics": metrics,
        "source": source,
    }


def generate_epitope_candidates(sequence: str, config: Mapping[str, Any], window_sizes: list[int] | None = None) -> list[dict[str, Any]]:
    normalized = normalize_epitope_filter_config(config)
    windows = window_sizes or epitope_filter_window_sizes(normalized)
    seq = sequence.strip().upper()
    candidates: list[dict[str, Any]] = []

    for wsize in windows:
        for start in range(0, len(seq) - wsize + 1):
            window = seq[start:start + wsize]
            if any(aa not in VALID_AA for aa in window):
                continue

            net_charge = compute_net_charge(window)
            gravy = compute_gravy(window)
            pi = calculate_pi(window)
            cys = window.count("C")
            aromatic = sum(window.count(aa) for aa in "FWY")
            basic = sum(window.count(aa) for aa in "KRH")
            acidic = sum(window.count(aa) for aa in "DE")

            instability = 0.0
            if window.count("P") > 2:
                instability += 0.3
            if abs(net_charge) > 4:
                instability += 0.2

            priority = (
                0.25 * max(0, 1 - abs(net_charge) / 4)
                + 0.25 * max(0, 1 - abs(gravy))
                + 0.20 * (1 if cys == 0 else 0.5)
                + 0.15 * (aromatic / wsize)
                + 0.15 * max(0, 1 - instability)
            )

            if not (normalized["charge_min"] <= net_charge <= normalized["charge_max"]):
                continue
            if gravy > normalized["max_gravy"]:
                continue
            if not (normalized["pi_min"] <= pi <= normalized["pi_max"]):
                continue
            if cys < normalized["min_cys"]:
                continue

            hydrophobic_ratio = (gravy + 4.5) / 9.0
            candidates.append({
                "start": start,
                "end": start + wsize - 1,
                "sequence": window,
                "length": wsize,
                "net_charge": round(net_charge, 2),
                "pi": round(pi, 2),
                "gravy": round(gravy, 3),
                "hydrophobic_ratio": round(hydrophobic_ratio, 3),
                "hydrophobicity": round(hydrophobic_ratio, 3),
                "aromatic_count": aromatic,
                "basic_count": basic,
                "acidic_count": acidic,
                "cys_count": cys,
                "instability_proxy": round(instability, 3),
                "conservation": "NOT_AVAILABLE",
                "surface_accessibility": "NOT_AVAILABLE",
                "priority_score": round(priority, 4),
                "filter_status": "Pass",
                "metrics": {
                    "gravy": round(gravy, 3),
                    "hydrophobic_ratio": round(hydrophobic_ratio, 3),
                    "source": "pipeline_epitope_screening_v2",
                },
                "source": "pipeline_epitope_screening_v2",
            })

    candidates.sort(key=lambda x: x["priority_score"], reverse=True)
    return candidates


def filter_epitope_candidates(candidates: list[Mapping[str, Any]], config: Mapping[str, Any]) -> list[dict[str, Any]]:
    normalized = normalize_epitope_filter_config(config)
    filtered: list[dict[str, Any]] = []

    for candidate in candidates:
        normalized_candidate = _candidate_from_raw(candidate, source=str(candidate.get("source") or "saved"))
        length = normalized_candidate["length"]
        if normalized["fixed_length"] is not None and length != normalized["fixed_length"]:
            continue
        if not (normalized["length_min"] <= length <= normalized["length_max"]):
            continue
        net_charge = normalized_candidate["net_charge"]
        if net_charge is None or not (normalized["charge_min"] <= net_charge <= normalized["charge_max"]):
            continue
        gravy = normalized_candidate["gravy"]
        if gravy is None:
            continue
        if gravy > normalized["max_gravy"]:
            continue
        pi = normalized_candidate["pi"]
        if pi is None or not (normalized["pi_min"] <= pi <= normalized["pi_max"]):
            continue
        cys = normalized_candidate["cys_count"] or 0
        if cys < normalized["min_cys"]:
            continue
        normalized_candidate["filter_status"] = "Pass"
        filtered.append(normalized_candidate)

    filtered.sort(key=lambda item: item["ranking_score"], reverse=True)
    return filtered[: normalized["candidate_limit"]]


def _normalize_step_candidate(raw: Mapping[str, Any]) -> dict[str, Any]:
    candidate = _candidate_from_raw(raw, source=str(raw.get("source") or raw.get("metrics", {}).get("source") or "saved"))
    if candidate["candidate_id"] is None:
        candidate["candidate_id"] = raw.get("candidate_id") or raw.get("id")
    return candidate


def load_upstream_epitope_candidates(db: Session, run: PipelineRun) -> list[dict[str, Any]]:
    step = (
        db.query(PipelineStep)
        .filter(PipelineStep.pipeline_run_id == run.id, PipelineStep.step_name == "EPITOPE_SCREENING")
        .first()
    )
    if step and step.status == "SUCCEEDED":
        output = step.output_json or {}
        candidates = output.get("candidates") or []
        if candidates:
            return [_normalize_step_candidate(c) for c in candidates]

    scan = _latest_epitope_scan(db, run)
    if not scan:
        return []

    rows = (
        db.query(EpitopeCandidate)
        .filter(EpitopeCandidate.scan_id == scan.id)
        .order_by(EpitopeCandidate.ranking_score.desc())
        .all()
    )
    if not rows:
        return []

    return [
        _candidate_from_raw({
            "candidate_id": row.id,
            "start": row.start,
            "end": row.end,
            "sequence": row.sequence,
            "length": len(row.sequence),
            "net_charge": row.net_charge,
            "pi": row.pi,
            "hydrophobicity": row.hydrophobicity,
            "cys_count": row.cys_count,
            "ranking_score": row.ranking_score,
            "filter_status": row.filter_status,
            "metrics": row.metrics or {},
            "source": (row.metrics or {}).get("source", "saved"),
        }, source=(row.metrics or {}).get("source", "saved"))
        for row in rows
    ]


def _latest_epitope_scan(db: Session, run: PipelineRun) -> EpitopeScan | None:
    target_sequence = run.target_sequence.strip().upper()
    return (
        db.query(EpitopeScan)
        .join(TargetProtein, TargetProtein.id == EpitopeScan.target_protein_id)
        .filter(
            EpitopeScan.project_id == run.project_id,
            TargetProtein.sequence == target_sequence,
        )
        .order_by(EpitopeScan.created_at.desc())
        .first()
    )


def get_run_epitope_filter_config(db: Session, run_id: str) -> dict[str, Any]:
    run = db.query(PipelineRun).filter(PipelineRun.id == run_id).first()
    if not run:
        raise ValueError(f"PipelineRun {run_id} not found")

    payload = run.output_json or {}
    rerun = payload.get("epitope_filter_last_rerun") or {}
    config = rerun.get("config") or payload.get("epitope_filter_config") or DEFAULT_EPITOPE_FILTER_CONFIG
    normalized = normalize_epitope_filter_config(config)
    source = rerun.get("source") or payload.get("epitope_filter_config_source") or "default"
    if source not in {"default", "saved", "rerun"}:
        source = "saved"
    if config == DEFAULT_EPITOPE_FILTER_CONFIG:
        source = "default"
    return {"run_id": run.id, **normalized, "source": source}


def save_run_epitope_filter_config(db: Session, run_id: str, config: Mapping[str, Any], source: str = "saved") -> dict[str, Any]:
    run = db.query(PipelineRun).filter(PipelineRun.id == run_id).first()
    if not run:
        raise ValueError(f"PipelineRun {run_id} not found")

    normalized = normalize_epitope_filter_config(config)
    payload = dict(run.output_json or {})
    payload["epitope_filter_config"] = normalized
    payload["epitope_filter_config_source"] = source
    payload["epitope_filter_config_saved_at"] = _utc_now().isoformat()
    run.output_json = payload
    db.commit()
    db.refresh(run)
    return {"run_id": run.id, **normalized, "source": source}


def rerun_pipeline_epitope_filter(
    db: Session,
    run_id: str,
    config: Mapping[str, Any] | None = None,
    preserve_previous: bool = True,
) -> dict[str, Any]:
    run = db.query(PipelineRun).filter(PipelineRun.id == run_id).first()
    if not run:
        raise ValueError(f"PipelineRun {run_id} not found")

    normalized = normalize_epitope_filter_config(config or (run.output_json or {}).get("epitope_filter_config") or DEFAULT_EPITOPE_FILTER_CONFIG)
    upstream = load_upstream_epitope_candidates(db, run)
    if not upstream:
        return {
            "run_id": run.id,
            "status": "BLOCKED",
            "reason": "UPSTREAM_CANDIDATES_MISSING",
            "message": "Cannot rerun step 6 because upstream candidate epitopes are missing.",
            "config": {"run_id": run.id, **normalized, "source": "rerun"},
            "candidate_count": 0,
            "top_candidates": [],
        }

    rerun_candidates = filter_epitope_candidates(upstream, normalized)
    rerun_id = str(uuid.uuid4())
    artifact_dir = _artifact_dir(run.id, rerun_id)
    json_path = os.path.join(artifact_dir, "epitope_filter_rerun.json")
    csv_path = os.path.join(artifact_dir, "epitope_filter_rerun.csv")

    payload = {
        "run_id": run.id,
        "rerun_id": rerun_id,
        "status": "SUCCEEDED" if rerun_candidates else "EMPTY_RESULT",
        "message": (
            "Step 6 epitope filtering rerun completed using existing upstream candidates."
            if rerun_candidates
            else "Step 6 epitope filtering rerun completed using existing upstream candidates, but no candidates passed the current filters."
        ),
        "config": {"run_id": run.id, **normalized, "source": "rerun"},
        "candidate_count": len(rerun_candidates),
        "top_candidates": rerun_candidates,
    }

    with open(json_path, "w", encoding="utf-8") as f:
        json.dump(payload, f, indent=2, ensure_ascii=False, default=str)

    with open(csv_path, "w", newline="", encoding="utf-8") as f:
        writer = csv.writer(f)
        writer.writerow(["rank", "candidate_id", "start", "end", "sequence", "length", "net_charge", "pi", "gravy", "cys_count", "ranking_score", "filter_status", "source"])
        for i, candidate in enumerate(rerun_candidates):
            writer.writerow([
                i + 1,
                candidate.get("candidate_id") or "",
                candidate["start"],
                candidate["end"],
                candidate["sequence"],
                candidate["length"],
                candidate.get("net_charge"),
                candidate.get("pi"),
                candidate.get("gravy"),
                candidate.get("cys_count"),
                candidate.get("ranking_score"),
                candidate.get("filter_status"),
                candidate.get("source"),
            ])

    run_payload = dict(run.output_json or {})
    run_payload["epitope_filter_config"] = normalized
    run_payload["epitope_filter_config_source"] = "rerun"
    run_payload["epitope_filter_last_rerun"] = {
        "rerun_id": rerun_id,
        "status": "SUCCEEDED",
        "message": payload["message"],
        "config": {"run_id": run.id, **normalized, "source": "rerun"},
        "candidate_count": len(rerun_candidates),
        "artifact_files": ["epitope_filter_rerun.json", "epitope_filter_rerun.csv"],
        "top_candidates": rerun_candidates[:20],
        "source": "rerun",
    }
    history = list(run_payload.get("epitope_filter_reruns") or [])
    record = dict(run_payload["epitope_filter_last_rerun"])
    if preserve_previous:
        history.append(record)
    else:
        history = [record]
    run_payload["epitope_filter_reruns"] = history
    run.output_json = run_payload
    db.commit()
    db.refresh(run)

    return payload
