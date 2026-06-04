# Security Policy

## Public Deployment Warning

Do not publicly deploy the default application as an unauthenticated service. The public-prep defaults intentionally disable risky write, compute, and file asset registration capabilities.

```env
PUBLIC_DEMO_MODE=true
ENABLE_WRITE_ENDPOINTS=false
ENABLE_COMPUTE_ENDPOINTS=false
ENABLE_FILE_ASSET_REGISTRATION=false
```

Only enable these capabilities in a trusted local environment with authentication, authorization, request limits, and isolated storage.

## CORS

Configure explicit origins. Do not combine wildcard origins with credentials.

```env
CORS_ORIGINS=http://localhost:18323,http://127.0.0.1:18323
CORS_ALLOW_CREDENTIALS=true
```

## File Upload and Download Boundaries

File assets are restricted to the configured storage root. Public/demo mode disables client-side file asset registration. When enabled for trusted local use, asset paths must be relative, cannot contain parent traversal, cannot be absolute paths, and are resolved before download or bundling.

## Do Not Commit

Never commit:

- `.env` files
- API keys or tokens
- SQLite or other databases
- logs
- reports with private machine paths
- runtime artifacts
- uploads
- model caches or model weights
- `dist/`
- `node_modules/`

## Vulnerability Reports

Report vulnerabilities through the project maintainer contact or security advisory channel for the clean public repository. If no channel is configured yet, do not publish exploit details publicly; open a private maintainer report first.

## Pre-Publication Checks

```bash
git status --short
git status --ignored --short
grep -RInE "<server-host>|<server-user>|</path/to/project>" README.md docs .env.example backend/.env.example || true
grep -RInE "OPENAI_API_KEY|ANTHROPIC_API_KEY|GITHUB_TOKEN|HF_TOKEN|AWS_ACCESS_KEY|AWS_SECRET|PRIVATE KEY|BEGIN OPENSSH" . --exclude-dir=.git --exclude-dir=node_modules --exclude-dir=dist --exclude-dir=reports || true
pytest backend/tests/test_file_assets_security.py -q
```

The historical worktree may contain private deployment metadata. Public release should use a clean export repository and pass a second defensive red-team audit.
