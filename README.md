# STAMP Small Change

STAMP Small Change is an engineering reproduction branch for an epitope-guided STAMP workflow UI and FastAPI backend. It focuses on parameterized epitope filtering, pipeline status semantics, local reproducibility, and public-release safety defaults.

## Safety First

This public-prep version is intended for engineering reproduction and interface or workflow validation only.

- It does not include real model run results.
- It does not include experimental validation results.
- Demo candidates, mock scores, test fixtures, and test output must not be interpreted as real candidate peptides.
- Test output must not be treated as Kd, MIC, MM-GBSA, ipTM, pLDDT, RMSD, RMSF, or wet-lab conclusions.
- If real models are connected later, the run source, parameters, timestamp, software version, and validation method must be recorded separately.

Do not connect this project to the author server. Use your own local backend URL from `.env.example`.

## Security Defaults

Risky unauthenticated capabilities are disabled by default:

```env
PUBLIC_DEMO_MODE=true
ENABLE_WRITE_ENDPOINTS=false
ENABLE_COMPUTE_ENDPOINTS=false
ENABLE_FILE_ASSET_REGISTRATION=false
```

For trusted local development only, set `PUBLIC_DEMO_MODE=false` and enable the specific capability you need. Do not use those settings for public deployments without authentication, authorization, CORS hardening, rate limiting, and file storage isolation.

## What Is Not Included

The public-ready source should not include databases, logs, reports, runtime artifacts, uploads, model caches, model weights, `dist/`, or `node_modules/`. Those are intentionally ignored.

## Local Ports

- Frontend dev server: `http://localhost:18323`
- Backend API: `http://localhost:18324`

## Frontend Setup

```bash
npm install
cp .env.example .env
npm run dev -- --host 127.0.0.1 --port 18323
```

## Backend Setup

```bash
cd backend
python -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
cp .env.example .env
uvicorn app.main:app --host 127.0.0.1 --port 18324
```

## Environment Variables

See `.env.example` and `backend/.env.example`. Production CORS must be configured with explicit trusted origins, for example:

```env
CORS_ORIGINS=http://localhost:18323,http://127.0.0.1:18323
CORS_ALLOW_CREDENTIALS=true
```

Wildcard origins must not be combined with credentials.

## Tests

```bash
pytest backend/tests/test_file_assets_security.py -q
pytest backend/tests -q
npm run build
```

The full backend test suite can enable trusted local capabilities explicitly when needed:

```bash
PUBLIC_DEMO_MODE=false ENABLE_WRITE_ENDPOINTS=true ENABLE_COMPUTE_ENDPOINTS=true ENABLE_FILE_ASSET_REGISTRATION=true pytest backend/tests -q
```

## Reproduction and Security Docs

- Reproduction: `docs/REPRODUCE.md`
- Security: `docs/SECURITY.md`

## Public Release Warning

The old git history may contain private deployment metadata. Do not publish the historical worktree directly. Create a clean export repository containing only the sanitized source and public documentation, then run a second defensive red-team audit before publication.
