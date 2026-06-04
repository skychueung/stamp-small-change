"""STAMP Platform — Epitope filter API tests (P2)."""

from __future__ import annotations

import pytest
import pytest_asyncio
from fastapi import status
from httpx import ASGITransport, AsyncClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.database import Base, get_db
from app.main import create_app
from app.models.orm import PipelineRun, PipelineStep
from app.services.pipeline_orchestrator import create_pipeline_run
from app.services.pipeline_epitope_filter import DEFAULT_EPITOPE_FILTER_CONFIG

TEST_DB_URL = 'sqlite:///:memory:'
_test_engine = create_engine(
    TEST_DB_URL,
    echo=False,
    future=True,
    connect_args={'check_same_thread': False},
    poolclass=StaticPool,
)


@pytest.fixture(scope='function')
def db_session():
    Base.metadata.create_all(bind=_test_engine)
    SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=_test_engine)
    session = SessionLocal()
    yield session
    session.close()
    Base.metadata.drop_all(bind=_test_engine)


@pytest.fixture
def test_app(db_session):
    app = create_app()

    def override_get_db():
        try:
            yield db_session
        finally:
            pass

    app.dependency_overrides[get_db] = override_get_db
    return app


@pytest_asyncio.fixture
async def async_client(test_app):
    transport = ASGITransport(app=test_app)
    async with AsyncClient(transport=transport, base_url='http://test') as client:
        yield client


def _seed_step6_candidates(db_session, run: PipelineRun, candidates: list[dict]):
    for step in db_session.query(PipelineStep).filter(PipelineStep.pipeline_run_id == run.id).all():
        if step.step_name == 'EPITOPE_SCREENING':
            step.status = 'SUCCEEDED'
            step.output_json = {
                'record_count': len(candidates),
                'artifact_files': ['epitope_candidates.json', 'epitope_candidates.csv'],
                'candidates': candidates,
            }
        elif step.step_name in {'TARGET_INPUT', 'PEPTIDE_GENERATION', 'PEPTIDE_OPTIMIZATION', 'STAMP_ASSEMBLY'}:
            step.status = 'SUCCEEDED'
        else:
            step.status = 'PENDING'
    db_session.commit()


@pytest.mark.asyncio
async def test_get_default_epitope_filter_config(async_client: AsyncClient, db_session):
    run = create_pipeline_run(db_session, None, 'config-default', 'MKKLLPTAAAGLLLLAAQPAMA')

    resp = await async_client.get(f'/api/v1/pipeline-runs/{run.id}/epitope-filter/config')
    assert resp.status_code == status.HTTP_200_OK, resp.text
    data = resp.json()['data']

    assert data['run_id'] == run.id
    assert data['source'] == 'default'
    for key, value in DEFAULT_EPITOPE_FILTER_CONFIG.items():
        assert data[key] == value


@pytest.mark.asyncio
async def test_save_valid_epitope_filter_config(async_client: AsyncClient, db_session):
    run = create_pipeline_run(db_session, None, 'config-save', 'MKKLLPTAAAGLLLLAAQPAMA')
    payload = {
        'length_min': 18,
        'length_max': 18,
        'fixed_length': 18,
        'charge_min': -3,
        'charge_max': 6,
        'max_gravy': 1.0,
        'pi_min': 4.0,
        'pi_max': 10.0,
        'min_cys': 2,
        'candidate_limit': 1000,
    }

    resp = await async_client.put(f'/api/v1/pipeline-runs/{run.id}/epitope-filter/config', json=payload)
    assert resp.status_code == status.HTTP_200_OK, resp.text
    data = resp.json()['data']

    assert data['run_id'] == run.id
    assert data['source'] == 'saved'
    assert data['fixed_length'] == 18
    assert data['length_min'] == 18
    assert data['length_max'] == 18


@pytest.mark.asyncio
async def test_save_invalid_epitope_filter_config_returns_422(async_client: AsyncClient, db_session):
    run = create_pipeline_run(db_session, None, 'config-invalid', 'MKKLLPTAAAGLLLLAAQPAMA')
    payload = {
        'length_min': 10,
        'length_max': 15,
        'fixed_length': 18,
        'charge_min': -3,
        'charge_max': 6,
        'max_gravy': 1.0,
        'pi_min': 4.0,
        'pi_max': 10.0,
        'min_cys': 2,
        'candidate_limit': 1000,
    }

    resp = await async_client.put(f'/api/v1/pipeline-runs/{run.id}/epitope-filter/config', json=payload)
    assert resp.status_code == status.HTTP_422_UNPROCESSABLE_ENTITY, resp.text


@pytest.mark.asyncio
async def test_rerun_blocked_when_upstream_candidates_missing(async_client: AsyncClient, db_session):
    run = create_pipeline_run(db_session, None, 'rerun-blocked', 'MKKLLPTAAAGLLLLAAQPAMA')

    resp = await async_client.post(
        f'/api/v1/pipeline-runs/{run.id}/epitope-filter/rerun',
        json={
            'config': {
                'length_min': 10,
                'length_max': 15,
                'fixed_length': None,
                'charge_min': -3,
                'charge_max': 6,
                'max_gravy': 1.0,
                'pi_min': 4.0,
                'pi_max': 10.0,
                'min_cys': 2,
                'candidate_limit': 1000,
            },
            'mode': 'step6_only',
            'preserve_previous': True,
        },
    )
    assert resp.status_code == status.HTTP_200_OK, resp.text
    data = resp.json()['data']

    assert data['status'] == 'BLOCKED'
    assert data['reason'] == 'UPSTREAM_CANDIDATES_MISSING'
    assert data['candidate_count'] == 0
    assert data['top_candidates'] == []


@pytest.mark.asyncio
async def test_rerun_filters_existing_candidates_without_touching_previous_steps(async_client: AsyncClient, db_session):
    run = create_pipeline_run(db_session, None, 'rerun-success', 'MKKLLPTAAAGLLLLAAQPAMA')
    candidates = [
        {
            'candidate_id': 'cand-18',
            'start': 1,
            'end': 18,
            'sequence': 'ACDEFGHIKLMNPQRCST',
            'length': 18,
            'net_charge': 0,
            'pi': 7.0,
            'gravy': 0.0,
            'hydrophobicity': 0.5,
            'cys_count': 2,
            'ranking_score': 0.91,
            'filter_status': 'Pass',
            'metrics': {'source': 'saved'},
            'source': 'saved',
        },
        {
            'candidate_id': 'cand-19',
            'start': 2,
            'end': 20,
            'sequence': 'ACDEFGHIKLMNPQRCSTA',
            'length': 19,
            'net_charge': 0,
            'pi': 7.1,
            'gravy': 0.1,
            'hydrophobicity': 0.51,
            'cys_count': 2,
            'ranking_score': 0.88,
            'filter_status': 'Pass',
            'metrics': {'source': 'saved'},
            'source': 'saved',
        },
    ]
    _seed_step6_candidates(db_session, run, candidates)

    before_statuses = {
        step.step_name: step.status
        for step in db_session.query(PipelineStep).filter(PipelineStep.pipeline_run_id == run.id).all()
    }

    resp = await async_client.post(
        f'/api/v1/pipeline-runs/{run.id}/epitope-filter/rerun',
        json={
            'config': {
                'length_min': 18,
                'length_max': 18,
                'fixed_length': 18,
                'charge_min': -3,
                'charge_max': 6,
                'max_gravy': 1.0,
                'pi_min': 4.0,
                'pi_max': 10.0,
                'min_cys': 2,
                'candidate_limit': 1000,
            },
            'mode': 'step6_only',
            'preserve_previous': True,
        },
    )
    assert resp.status_code == status.HTTP_200_OK, resp.text
    data = resp.json()['data']

    assert data['status'] == 'SUCCEEDED'
    assert data['candidate_count'] == 1
    assert len(data['top_candidates']) == 1
    assert data['top_candidates'][0]['sequence'] == 'ACDEFGHIKLMNPQRCST'
    assert data['top_candidates'][0]['length'] == 18
    assert data['config']['fixed_length'] == 18

    after_statuses = {
        step.step_name: step.status
        for step in db_session.query(PipelineStep).filter(PipelineStep.pipeline_run_id == run.id).all()
    }
    assert after_statuses == before_statuses
