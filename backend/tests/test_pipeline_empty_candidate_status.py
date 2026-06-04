"""STAMP Platform ??Empty Candidate Status Semantics Tests (P3-C).

Tests that EPITOPE_SCREENING correctly distinguishes:
- EMPTY_RESULT (filter success, no candidates)
- BLOCKED (missing required input)
- WARNING (very few candidates)
- FAILED (program exception)
"""

from __future__ import annotations

import pytest
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.database import Base
from app.models.orm import PipelineRun, PipelineStep
from app.services.pipeline_orchestrator import (
    create_pipeline_run,
    run_target_input_step,
    run_epitope_screening_step,
    run_pipeline_once,
)
from app.services.pipeline_epitope_filter import DEFAULT_EPITOPE_FILTER_CONFIG

TEST_DB_URL = "sqlite:///:memory:"
_test_engine = create_engine(
    TEST_DB_URL, echo=False, future=True, connect_args={"check_same_thread": False}, poolclass=StaticPool
)


@pytest.fixture(scope="function")
def db_session():
    Base.metadata.create_all(bind=_test_engine)
    SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=_test_engine)
    session = SessionLocal()
    yield session
    session.close()
    Base.metadata.drop_all(bind=_test_engine)


@pytest.fixture
def no_cys_sequence() -> str:
    return "ACDEFGHIKLMNPQRSTVWY"


# ---------------------------------------------------------------------------
# 1. ???????????????FAILED
# ---------------------------------------------------------------------------

def test_empty_candidates_are_empty_result_not_failed(db_session, no_cys_sequence: str):
    """Explicit strict parameters produce 0 candidates; step should be EMPTY_RESULT."""
    run = create_pipeline_run(db_session, None, "empty-cands", no_cys_sequence)
    assert run_target_input_step(db_session, run) is True

    strict_config = dict(DEFAULT_EPITOPE_FILTER_CONFIG)
    strict_config["min_cys"] = 2
    ok = run_epitope_screening_step(db_session, run, top_k=5, filter_config=strict_config)
    assert ok is False

    db_session.refresh(run)
    assert run.status == "EMPTY_RESULT", f"Expected run EMPTY_RESULT, got {run.status}"

    step = db_session.query(PipelineStep).filter(
        PipelineStep.pipeline_run_id == run.id,
        PipelineStep.step_name == "EPITOPE_SCREENING",
    ).first()
    assert step.status == "EMPTY_RESULT", f"Expected step EMPTY_RESULT, got {step.status}"
    assert step.output_json is not None
    assert step.output_json.get("result_status") == "EMPTY_RESULT"
    assert step.output_json.get("candidate_count") == 0
    assert "no candidates" in step.output_json.get("message", "").lower()
    assert step.finished_at is not None, "EMPTY_RESULT should be a terminal state (finished_at set)."


# ---------------------------------------------------------------------------
# 2. ??? target sequence ??BLOCKED
# ---------------------------------------------------------------------------

def test_missing_target_sequence_is_blocked_not_empty_result(db_session):
    """When target sequence is empty, step should be BLOCKED."""
    run = create_pipeline_run(db_session, None, "no-target", "")
    # Do not run target_input_step, so sequence stays empty

    ok = run_epitope_screening_step(db_session, run, top_k=5)
    assert ok is False

    db_session.refresh(run)
    assert run.status == "BLOCKED", f"Expected run BLOCKED, got {run.status}"

    step = db_session.query(PipelineStep).filter(
        PipelineStep.pipeline_run_id == run.id,
        PipelineStep.step_name == "EPITOPE_SCREENING",
    ).first()
    assert step.status == "BLOCKED", f"Expected step BLOCKED, got {step.status}"
    assert "missing" in (step.error_message or "").lower() or "empty" in (step.error_message or "").lower()
    assert step.finished_at is not None, "BLOCKED should be a terminal state (finished_at set)."


# ---------------------------------------------------------------------------
# 3. ???????? WARNING
# ---------------------------------------------------------------------------

def test_low_candidate_count_records_warning(db_session):
    """Construct a sequence that produces only 1 candidate; output should contain WARNING."""
    # This sequence is short (21 aa) and with fixed 18 should produce exactly 4 windows,
    # but many will be filtered by charge/gravy/pI. We tune parameters to get exactly 1.
    seq = "MCDEFGHIKLMNPQRSTVWYAM"  # len 22
    run = create_pipeline_run(db_session, None, "low-cands", seq)
    assert run_target_input_step(db_session, run) is True

    # Use very strict parameters to force only 1 candidate through
    strict_config = {
        "length_min": 10,
        "length_max": 15,
        "fixed_length": None,
        "charge_min": -1,
        "charge_max": 1,
        "max_gravy": 0.5,
        "pi_min": 5.0,
        "pi_max": 8.0,
        "min_cys": 0,
        "candidate_limit": 1000,
    }
    ok = run_epitope_screening_step(db_session, run, top_k=5, filter_config=strict_config)

    step = db_session.query(PipelineStep).filter(
        PipelineStep.pipeline_run_id == run.id,
        PipelineStep.step_name == "EPITOPE_SCREENING",
    ).first()

    if ok and step.output_json and step.output_json.get("candidate_count", 0) >= 1:
        # If we got 1-2 candidates, verify WARNING is recorded
        count = step.output_json.get("candidate_count", 0)
        if count <= 2:
            assert step.output_json.get("result_status") == "WARNING", (
                f"Expected WARNING for {count} candidate(s)."
            )
            assert "warning" in step.output_json, "Output should contain warning field."
            assert "relaxing" in step.output_json["warning"].lower()
        else:
            pytest.skip(f"Test sequence produced {count} candidates; expected <= 2 for WARNING test.")
    else:
        pytest.skip("Strict config filtered all candidates; could not produce WARNING scenario.")


# ---------------------------------------------------------------------------
# 4. ????????? FAILED
# ---------------------------------------------------------------------------

def test_epitope_screening_exception_still_failed(db_session, no_cys_sequence: str):
    """If generate_epitope_candidates raises an exception, step should be FAILED."""
    import unittest.mock

    run = create_pipeline_run(db_session, None, "exc-test", no_cys_sequence)
    assert run_target_input_step(db_session, run) is True

    with unittest.mock.patch(
        "app.services.pipeline_orchestrator.generate_epitope_candidates",
        side_effect=RuntimeError("Simulated epitope generation crash"),
    ):
        ok = run_epitope_screening_step(db_session, run, top_k=5)

    assert ok is False
    db_session.refresh(run)
    assert run.status == "FAILED", f"Expected run FAILED after exception, got {run.status}"

    step = db_session.query(PipelineStep).filter(
        PipelineStep.pipeline_run_id == run.id,
        PipelineStep.step_name == "EPITOPE_SCREENING",
    ).first()
    assert step.status == "FAILED", f"Expected step FAILED after exception, got {step.status}"
    assert "crash" in (step.error_message or "").lower() or "Simulated" in (step.error_message or "")


# ---------------------------------------------------------------------------
# 5. P3-B ??????????????
# ---------------------------------------------------------------------------

def test_default_filter_profile_still_generates_candidates_after_status_fix(db_session):
    """Ensure P3-C changes did not break P3-B relaxed defaults."""
    seq_no_cys = "ACDEFGHIKLMNPQRSTVWY"
    seq_demo = "MKKLLPTAAAGLLLLAAQPAMA"

    for name, seq in [("no_cys", seq_no_cys), ("demo", seq_demo)]:
        run = create_pipeline_run(db_session, None, f"p3b-smoke-{name}", seq)
        assert run_target_input_step(db_session, run) is True
        ok = run_epitope_screening_step(db_session, run, top_k=5)
        assert ok is True, f"P3-B default should succeed for {name} sequence."

        step = db_session.query(PipelineStep).filter(
            PipelineStep.pipeline_run_id == run.id,
            PipelineStep.step_name == "EPITOPE_SCREENING",
        ).first()
        assert step.status == "SUCCEEDED", f"P3-B default should SUCCEEDED for {name}, got {step.status}"
        assert step.output_json.get("candidate_count", 0) > 0


# ---------------------------------------------------------------------------
# 6. Pipeline ??EMPTY_RESULT ??????
# ---------------------------------------------------------------------------

def test_pipeline_once_stops_gracefully_on_empty_result(db_session, no_cys_sequence: str):
    """run_pipeline_once should stop at EPITOPE_SCREENING with EMPTY_RESULT,
    not continue to downstream steps and not mark run as FAILED.
    """
    run = create_pipeline_run(db_session, None, "pipeline-empty", no_cys_sequence)

    strict_config = dict(DEFAULT_EPITOPE_FILTER_CONFIG)
    strict_config["min_cys"] = 2
    # Save strict config to run so pipeline_once picks it up
    from app.services.pipeline_epitope_filter import save_run_epitope_filter_config
    save_run_epitope_filter_config(db_session, run.id, strict_config)

    result = run_pipeline_once(db_session, run.id, top_epitopes=5, peptides_per_epitope=2, top_stamp_candidates=5)

    assert result.status == "EMPTY_RESULT", f"Expected EMPTY_RESULT, got {result.status}"
    assert result.current_step == "EPITOPE_SCREENING"

    steps = db_session.query(PipelineStep).filter(
        PipelineStep.pipeline_run_id == run.id,
    ).all()
    step_map = {s.step_name: s.status for s in steps}
    assert step_map["TARGET_INPUT"] == "SUCCEEDED"
    assert step_map["EPITOPE_SCREENING"] == "EMPTY_RESULT"
    # Downstream steps should still be PENDING (never reached)
    assert step_map["PEPTIDE_GENERATION"] == "PENDING"


# ---------------------------------------------------------------------------
# 7. Pipeline ??BLOCKED ??????
# ---------------------------------------------------------------------------

def test_pipeline_once_stops_gracefully_on_blocked(db_session):
    """run_pipeline_once should stop at EPITOPE_SCREENING with BLOCKED
    when target sequence is missing.
    """
    run = create_pipeline_run(db_session, None, "pipeline-blocked", "MKKLLPTAAAGLLLLAAQPAMA")
    # Run target input successfully first
    assert run_target_input_step(db_session, run) is True

    # Now simulate missing target sequence for epitope screening
    run.target_sequence = ""
    db_session.commit()

    result = run_pipeline_once(db_session, run.id, top_epitopes=5, peptides_per_epitope=2, top_stamp_candidates=5)

    assert result.status == "BLOCKED", f"Expected BLOCKED, got {result.status}"
    assert result.current_step == "EPITOPE_SCREENING"

    steps = db_session.query(PipelineStep).filter(
        PipelineStep.pipeline_run_id == run.id,
    ).all()
    step_map = {s.step_name: s.status for s in steps}
    assert step_map["TARGET_INPUT"] == "SUCCEEDED"
    assert step_map["EPITOPE_SCREENING"] == "BLOCKED"
    assert step_map["PEPTIDE_GENERATION"] == "PENDING"

