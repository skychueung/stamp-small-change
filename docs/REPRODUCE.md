# Reproduce STAMP Small Change Locally

This guide is for local engineering reproduction. It does not require the author server and must not connect to it.

## 1. Clone and Enter the Project

```bash
git clone <repository-url>
cd <repository-directory>
```

For public release, prefer a clean export repository rather than an old worktree with historical private deployment metadata.

## 2. Configure Environment Files

```bash
cp .env.example .env
cp backend/.env.example backend/.env
```

Keep these defaults unless you are in a trusted local environment:

```env
PUBLIC_DEMO_MODE=true
ENABLE_WRITE_ENDPOINTS=false
ENABLE_COMPUTE_ENDPOINTS=false
ENABLE_FILE_ASSET_REGISTRATION=false
```

Use your own local backend URL:

```env
VITE_API_BASE_URL=http://localhost:18324/api/v1
```

## 3. Backend Setup

```bash
cd backend
python -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
uvicorn app.main:app --host 127.0.0.1 --port 18324
```

## 4. Frontend Setup

From the project root:

```bash
npm install
npm run dev -- --host 127.0.0.1 --port 18323
```

Open `http://localhost:18323`.

## 5. Run Tests

```bash
pytest backend/tests/test_file_assets_security.py -q
pytest backend/tests -q
npm run build
```

If full backend tests need write or compute endpoints, enable them explicitly for that test run only:

```bash
PUBLIC_DEMO_MODE=false ENABLE_WRITE_ENDPOINTS=true ENABLE_COMPUTE_ENDPOINTS=true ENABLE_FILE_ASSET_REGISTRATION=true pytest backend/tests -q
```

## 6. Mock and Example Data

Use mock or example data only. Do not copy private databases, logs, artifacts, uploads, model caches, model weights, generated reports, or runtime output into the public repository.

## 7. Scientific Boundary

This repository is for engineering reproduction and interface or workflow validation.

- It does not include real model run results.
- It does not include experimental validation results.
- Demo candidates, mock scores, and test outputs cannot be interpreted as real candidate peptides.
- Test output must not be treated as Kd, MIC, MM-GBSA, ipTM, pLDDT, RMSD, RMSF, or wet-lab evidence.
- Real model integration requires separate provenance records: input, model version, parameters, timestamp, runtime environment, and validation method.

## 8. Common Issues

- CORS errors: set `CORS_ORIGINS` to the exact frontend origin.
- Write endpoints return 403: this is expected while `PUBLIC_DEMO_MODE=true`.
- Compute endpoints return 403: this is expected unless explicitly enabled in a trusted local environment.
- File asset registration returns 403: this is expected by default; enable only for trusted local tests.
