"""STAMP Platform ??Epitope Filter Baseline Tests (P3-A / P3-B).

These tests document behaviour before and after P3-B default filter relaxation.
Tests that assert "Baseline" document pre-fix behaviour that is still reachable
via explicit strict parameters.  Tests that assert "Relaxed" document post-fix
behaviour with the new system defaults.

DO NOT modify production code to make these tests pass.
"""

from __future__ import annotations

import pytest
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.database import Base
from app.models.orm import PipelineRun, PipelineStep
from app.services.pipeline_orchestrator import create_pipeline_run, run_target_input_step, run_epitope_screening_step
from app.services.pipeline_epitope_filter import (
    DEFAULT_EPITOPE_FILTER_CONFIG,
    generate_epitope_candidates,
    filter_epitope_candidates,
    normalize_epitope_filter_config,
    rerun_pipeline_epitope_filter,
    load_upstream_epitope_candidates,
)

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
def demo_sequence() -> str:
    """Original demo sequence used in existing tests."""
    return "MKKLLPTAAAGLLLLAAQPAMA"


@pytest.fixture
def no_cys_sequence() -> str:
    """A target sequence with zero Cysteine residues."""
    return "ACDEFGHIKLMNPQRSTVWY"


@pytest.fixture
def high_cys_sequence() -> str:
    """A target sequence with multiple Cysteines spread out."""
    return "MACCDEFGHIKLMNPQRSTVWYAM"


# ---------------------------------------------------------------------------
# 1. min_cys ????????3-B ??????
# ---------------------------------------------------------------------------

def test_default_filter_profile_does_not_require_two_cys(no_cys_sequence: str):
    """P3-B: System default min_cys is 0, so a no-Cys sequence still produces candidates."""
    config = dict(DEFAULT_EPITOPE_FILTER_CONFIG)
    candidates = generate_epitope_candidates(no_cys_sequence, config)
    assert len(candidates) > 0, (
        "P3-B expectation: default config (min_cys=0) should allow candidates from no-Cys sequence."
    )


def test_explicit_min_cys_2_still_applies_strict_filter(no_cys_sequence: str):
    """P3-B: When user explicitly sets min_cys=2, strict filtering is still applied."""
    config = dict(DEFAULT_EPITOPE_FILTER_CONFIG)
    config["min_cys"] = 2
    candidates = generate_epitope_candidates(no_cys_sequence, config)
    assert candidates == [], (
        "Explicit min_cys=2 on no-Cys sequence should still filter all candidates."
    )


def test_default_filter_profile_recovers_candidates_for_no_cys_sequence(no_cys_sequence: str):
    """P3-B: Default relaxed config recovers candidates on no-Cys sequence."""
    candidates = generate_epitope_candidates(no_cys_sequence, DEFAULT_EPITOPE_FILTER_CONFIG)
    assert len(candidates) > 0, "Default relaxed config should produce candidates."


def test_default_filter_profile_recovers_candidates_for_demo_sequence(demo_sequence: str):
    """P3-B: Default relaxed config recovers candidates on demo sequence.
    Before P3-B this was empty due to min_cys=2, pi_max=10.0, max_gravy=1.0.
    """
    candidates = generate_epitope_candidates(demo_sequence, DEFAULT_EPITOPE_FILTER_CONFIG)
    assert len(candidates) > 0, (
        "P3-B expectation: demo sequence should produce candidates with relaxed defaults."
    )


def test_explicit_strict_profile_still_blocks_demo_sequence(demo_sequence: str):
    """P3-B: Old strict defaults (min_cys=2, pi_max=10.0, max_gravy=1.0) still block demo sequence.
    This proves strict mode is preserved.
    """
    strict_config = {
        "length_min": 10,
        "length_max": 15,
        "fixed_length": None,
        "charge_min": -3,
        "charge_max": 6,
        "max_gravy": 1.0,
        "pi_min": 4.0,
        "pi_max": 10.0,
        "min_cys": 2,
        "candidate_limit": 1000,
    }
    candidates = generate_epitope_candidates(demo_sequence, strict_config)
    assert candidates == [], (
        "Old strict config should still block demo sequence."
    )


# ---------------------------------------------------------------------------
# 2. cys ????????min_cys ???????????????P3-B ??? scoring??# ---------------------------------------------------------------------------

def test_baseline_cys_scoring_conflicts_with_min_cys_filter(high_cys_sequence: str):
    """Scoring gives cys==0 a weight of 1.0 and cys>0 a weight of 0.5,
    but the hard filter (when explicitly set) requires cys >= min_cys.
    This design-level contradiction remains; P3-B only changed the default.
    """
    config = dict(DEFAULT_EPITOPE_FILTER_CONFIG)
    config["min_cys"] = 0  # allow all so we can inspect scores
    candidates = generate_epitope_candidates(high_cys_sequence, config)

    cys_0 = [c for c in candidates if c["cys_count"] == 0]
    cys_2plus = [c for c in candidates if c["cys_count"] >= 2]

    assert cys_0, "Need at least one cys==0 candidate to prove scoring bias."
    assert cys_2plus, "Need at least one cys>=2 candidate to prove scoring bias."

    top = max(candidates, key=lambda x: x["priority_score"])
    assert top["cys_count"] == 0, (
        "Scoring prefers cys==0. "
        f"Top candidate has cys_count={top['cys_count']} with score={top['priority_score']}."
    )

    # With explicit min_cys=2, that top-scoring candidate would be hard-filtered out
    config_strict = dict(DEFAULT_EPITOPE_FILTER_CONFIG)
    config_strict["min_cys"] = 2
    filtered = generate_epitope_candidates(high_cys_sequence, config_strict)
    top_filtered_ids = {c["sequence"] for c in filtered[:5]}
    assert top["sequence"] not in top_filtered_ids, (
        "The top-scoring (cys==0) peptide should NOT appear when min_cys=2 hard filter is on."
    )


# ---------------------------------------------------------------------------
# 3. ??????????EPITOPE_SCREENING FAILED???????????? P3-C??# ---------------------------------------------------------------------------

def test_baseline_empty_candidates_are_empty_result_not_failed(db_session, no_cys_sequence: str):
    """P3-C: Empty candidates should be EMPTY_RESULT, not FAILED.
    We force empty candidates by using explicit strict config.
    """
    run = create_pipeline_run(db_session, None, "empty-cands", no_cys_sequence)
    assert run_target_input_step(db_session, run) is True

    strict_config = dict(DEFAULT_EPITOPE_FILTER_CONFIG)
    strict_config["min_cys"] = 2  # force empty on no-Cys sequence
    ok = run_epitope_screening_step(db_session, run, top_k=5, filter_config=strict_config)
    assert ok is False, "Empty candidates => step returns False (pipeline stops)."

    db_session.refresh(run)
    assert run.status == "EMPTY_RESULT", (
        f"P3-C: empty candidates => run EMPTY_RESULT, got {run.status}."
    )

    step = db_session.query(PipelineStep).filter(
        PipelineStep.pipeline_run_id == run.id,
        PipelineStep.step_name == "EPITOPE_SCREENING",
    ).first()
    assert step.status == "EMPTY_RESULT", (
        f"P3-C: step itself should be EMPTY_RESULT, got {step.status}."
    )
    assert step.output_json is not None
    assert step.output_json.get("result_status") == "EMPTY_RESULT"
    assert step.output_json.get("candidate_count") == 0
    assert "no candidates" in step.output_json.get("message", "").lower()


# ---------------------------------------------------------------------------
# 4. ??? 10??5 ????????3-B ??????
# ---------------------------------------------------------------------------

def test_baseline_default_10_15_on_demo_sequence_is_no_longer_empty(demo_sequence: str):
    """P3-B: Relaxed defaults allow demo sequence to produce candidates.
    Before P3-B this was empty due to min_cys=2 / pi_max=10.0 / max_gravy=1.0.
    """
    cands = generate_epitope_candidates(demo_sequence, DEFAULT_EPITOPE_FILTER_CONFIG)
    assert len(cands) > 0, "P3-B: demo sequence should produce candidates with relaxed defaults."

    for c in cands:
        assert 10 <= c["length"] <= 15, f"Candidate length {c['length']} outside default 10-15."


def test_baseline_default_10_15_on_balanced_sequence(no_cys_sequence: str):
    """Default 10-15 aa on a balanced sequence works with relaxed defaults."""
    candidates = generate_epitope_candidates(no_cys_sequence, DEFAULT_EPITOPE_FILTER_CONFIG)
    assert len(candidates) > 0, "Balanced sequence should produce candidates with default config."

    for c in candidates:
        assert 10 <= c["length"] <= 15, f"Candidate length {c['length']} outside default 10-15."


# ---------------------------------------------------------------------------
# 5. ?????17??9 ??????
# ---------------------------------------------------------------------------

def test_baseline_custom_17_19_epitope_filter_behavior(no_cys_sequence: str):
    """Record 17-19 aa range behaviour."""
    config = dict(DEFAULT_EPITOPE_FILTER_CONFIG)
    config["length_min"] = 17
    config["length_max"] = 19
    candidates = generate_epitope_candidates(no_cys_sequence, config)
    assert len(candidates) > 0, "17-19 range should still produce some candidates."
    for c in candidates:
        assert 17 <= c["length"] <= 19, f"Length {c['length']} outside 17-19."


# ---------------------------------------------------------------------------
# 6. fixed 18 ????????3-B ??????
# ---------------------------------------------------------------------------

def test_baseline_fixed_18_epitope_filter_behavior(no_cys_sequence: str):
    """Record fixed_length=18 behaviour."""
    config = dict(DEFAULT_EPITOPE_FILTER_CONFIG)
    config["fixed_length"] = 18
    candidates = generate_epitope_candidates(no_cys_sequence, config)
    assert len(candidates) > 0, "fixed 18 with relaxed defaults should produce candidates."
    for c in candidates:
        assert c["length"] == 18, f"fixed_length=18 should force length==18, got {c['length']}."


def test_baseline_fixed_18_priority_over_length_min_max(no_cys_sequence: str):
    """When fixed_length is set, length_min/length_max are ignored."""
    config = {
        "length_min": 10,
        "length_max": 15,
        "fixed_length": 18,
        "charge_min": -3,
        "charge_max": 6,
        "max_gravy": 2.5,
        "pi_min": 4.0,
        "pi_max": 12.0,
        "min_cys": 0,
        "candidate_limit": 1000,
    }
    normalized = normalize_epitope_filter_config(config)
    assert normalized["length_min"] == 18
    assert normalized["length_max"] == 18

    candidates = generate_epitope_candidates(no_cys_sequence, config)
    for c in candidates:
        assert c["length"] == 18, "All candidates must be exactly 18 when fixed_length=18."


def test_baseline_fixed_18_with_explicit_min_cys_2_on_no_cys_is_empty(no_cys_sequence: str):
    """fixed 18 + explicit min_cys=2 on a no-Cys sequence is empty.
    This documents that strict mode still works."""
    config = dict(DEFAULT_EPITOPE_FILTER_CONFIG)
    config["fixed_length"] = 18
    config["min_cys"] = 2
    candidates = generate_epitope_candidates(no_cys_sequence, config)
    assert candidates == [], (
        "Explicit min_cys=2 + fixed 18 + no-Cys sequence => empty. "
        "This proves strict mode is preserved."
    )


# ---------------------------------------------------------------------------
# 7. rerun ????????????# ---------------------------------------------------------------------------

def test_baseline_rerun_filters_existing_candidates_only(db_session, no_cys_sequence: str):
    """rerun_pipeline_epitope_filter uses load_upstream_epitope_candidates,
    which only looks at EPITOPE_SCREENING step output or EpitopeScan DB rows.
    It NEVER calls generate_epitope_candidates from the target_sequence again.
    """
    run = create_pipeline_run(db_session, None, "rerun-filter", no_cys_sequence)
    assert run_target_input_step(db_session, run) is True
    # Run epitope screening with relaxed defaults so we get some upstream candidates
    ok = run_epitope_screening_step(
        db_session, run, top_k=5,
        filter_config=DEFAULT_EPITOPE_FILTER_CONFIG,
    )
    assert ok is True

    upstream = load_upstream_epitope_candidates(db_session, run)
    assert len(upstream) > 0, "Need upstream candidates for this baseline test."

    # Now rerun with fixed 18 (stricter) ??it should filter from existing upstream
    result = rerun_pipeline_epitope_filter(
        db_session, run.id,
        config={**DEFAULT_EPITOPE_FILTER_CONFIG, "fixed_length": 18},
    )
    # P3-E: rerun may return EMPTY_RESULT if stricter config filters everything
    assert result["status"] in ("SUCCEEDED", "EMPTY_RESULT"), (
        f"rerun from existing upstream should succeed or be empty, got {result['status']}."
    )
    assert "existing upstream candidates" in result["message"].lower(), (
        "Baseline: rerun message should mention 'existing upstream candidates'."
    )


# ---------------------------------------------------------------------------
# 8. ??? upstream candidates ??rerun BLOCKED
# ---------------------------------------------------------------------------

def test_baseline_rerun_without_upstream_candidates_is_blocked_or_empty(db_session, no_cys_sequence: str):
    """When upstream candidates are missing, rerun returns BLOCKED."""
    run = create_pipeline_run(db_session, None, "rerun-no-upstream", no_cys_sequence)
    # Do NOT run epitope screening, so upstream is empty

    result = rerun_pipeline_epitope_filter(
        db_session, run.id,
        config=dict(DEFAULT_EPITOPE_FILTER_CONFIG),
    )
    assert result["status"] == "BLOCKED", (
        "Baseline: no upstream candidates => rerun BLOCKED."
    )
    assert result["reason"] == "UPSTREAM_CANDIDATES_MISSING", (
        f"Expected UPSTREAM_CANDIDATES_MISSING, got {result.get('reason')}."
    )
    assert result["candidate_count"] == 0


# ---------------------------------------------------------------------------
# 9. localStorage ????????? Run?????????
# ---------------------------------------------------------------------------

def test_baseline_localstorage_params_are_submitted_to_new_pipeline_run():
    """Frontend test placeholder.

    The localStorage pollution issue is a frontend behaviour bug.
    Current project does not have a confirmed frontend unit-test framework.
    P3-D should either implement this with the existing framework or add one.
    """
    pytest.skip("Frontend test framework not confirmed; defer to P3-D.")


# ---------------------------------------------------------------------------
# 10. API ?????????
# ---------------------------------------------------------------------------

def test_baseline_epitope_filter_config_field_mapping():
    """Verify that normalize_epitope_filter_config accepts both frontend
    camelCase-like keys and backend snake_case keys without loss.
    """
    backend_payload = {
        "length_min": 12,
        "length_max": 16,
        "fixed_length": None,
        "charge_min": -3,
        "charge_max": 6,
        "max_gravy": 1.0,
        "pi_min": 4.0,
        "pi_max": 10.0,
        "min_cys": 1,
        "candidate_limit": 500,
    }
    norm_backend = normalize_epitope_filter_config(backend_payload)
    assert norm_backend["length_min"] == 12
    assert norm_backend["length_max"] == 16
    assert norm_backend["fixed_length"] is None
    assert norm_backend["min_cys"] == 1

    # Verify defaults are applied when partial payload is given
    partial = {"length_min": 8}
    norm_partial = normalize_epitope_filter_config(partial)
    assert norm_partial["length_min"] == 8
    assert norm_partial["length_max"] == 15  # from DEFAULT
    assert norm_partial["min_cys"] == 0       # from DEFAULT (P3-B relaxed)


def test_baseline_normalize_rejects_invalid_length_range():
    """normalize_epitope_filter_config raises ValueError when length_min > length_max."""
    with pytest.raises(ValueError, match="length_min must be less than or equal to length_max"):
        normalize_epitope_filter_config({"length_min": 20})


# ---------------------------------------------------------------------------
# 11. ?????????????3-B ??????
# ---------------------------------------------------------------------------

def test_baseline_candidate_count_varies_by_config(no_cys_sequence: str):
    """Document candidate counts for key configs to detect regressions."""
    configs = [
        ("default_10_15", dict(DEFAULT_EPITOPE_FILTER_CONFIG)),
        ("fixed_18", {**DEFAULT_EPITOPE_FILTER_CONFIG, "fixed_length": 18}),
        ("custom_17_19", {**DEFAULT_EPITOPE_FILTER_CONFIG, "length_min": 17, "length_max": 19}),
    ]
    results = {}
    for name, cfg in configs:
        cands = generate_epitope_candidates(no_cys_sequence, cfg)
        results[name] = len(cands)

    assert results["default_10_15"] > 0, "default => non-zero candidates (P3-B)."
    assert results["fixed_18"] > 0, "fixed 18 => non-zero candidates (P3-B)."
    assert results["custom_17_19"] > 0, "17-19 => non-zero candidates (P3-B)."

    print(f"\nBaseline candidate counts for {no_cys_sequence}:")
    for name, count in results.items():
        print(f"  {name}: {count}")


# ---------------------------------------------------------------------------
# 12. demo sequence ????????????P3-B ??????
# ---------------------------------------------------------------------------

def test_baseline_demo_sequence_no_longer_empty_with_relaxed_defaults(demo_sequence: str):
    """P3-B: demo sequence MKKLLPTAAAGLLLLAAQPAMA now produces candidates
    because pi_max was raised from 10.0 to 12.0 and max_gravy from 1.0 to 2.5.
    """
    cands = generate_epitope_candidates(demo_sequence, DEFAULT_EPITOPE_FILTER_CONFIG)
    assert len(cands) > 0, (
        "P3-B: demo sequence should produce candidates with relaxed defaults."
    )


def test_baseline_demo_sequence_empty_with_strict_profile():
    """Old strict profile (pre-P3-B defaults) still blocks demo sequence.
    This proves strict mode is preserved for users who explicitly want it.
    """
    strict = {
        "length_min": 10,
        "length_max": 15,
        "fixed_length": None,
        "charge_min": -3,
        "charge_max": 6,
        "max_gravy": 1.0,
        "pi_min": 4.0,
        "pi_max": 10.0,
        "min_cys": 2,
        "candidate_limit": 1000,
    }
    seq = "MKKLLPTAAAGLLLLAAQPAMA"
    cands = generate_epitope_candidates(seq, strict)
    assert cands == [], (
        "Old strict profile should still block demo sequence."
    )

