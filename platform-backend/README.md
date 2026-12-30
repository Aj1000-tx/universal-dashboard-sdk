# Universal Dashboard Platform API

Phase 3 supplies local health checks, provider discovery and a platform metadata
schema. Both Studio variants can use it without any analytics service installed.
The SDK still consumes DashboardConfig v1 and DashboardData. The API does not
receive drafts, credentials or business data.

## Windows development

From the repository root, set up an isolated environment once on a fresh checkout.

```powershell
Set-Location .\platform-backend
py -3.13 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
.\.venv\Scripts\python.exe -m pytest -q
.\.venv\Scripts\python.exe -m app.main
```

On subsequent starts run only the last command from platform-backend. Stop with
Ctrl+C. In a separate terminal at the repository root with existing Angular dependencies:

```powershell
npm.cmd run build -- dashboard-sdk --configuration production
npm.cmd start -- dashboard-studio --port 4200
```

Open http://localhost:4200 and http://127.0.0.1:8000/docs. Swagger UI uses CDN
assets. The local OpenAPI definition is available at /openapi.json.

## Configuration

Defaults are in app/core/config.py. Optionally copy .env.example to .env and edit
it locally. Process environment variables take precedence. Restart after changes.

| Setting | Meaning |
| --- | --- |
| PLATFORM_NAME | Public app name in health and OpenAPI |
| PLATFORM_ENV | Environment label, defaults to development |
| PLATFORM_HOST, PLATFORM_PORT | Uvicorn bind address and port, default 127.0.0.1 and 8000 |
| PLATFORM_ORIGINS | Comma-separated exact HTTP(S) origins, no trailing slash or wildcard. Defaults to localhost and 127.0.0.1 on 4200, 4201 and 4202. Empty disables cross-origin access. |
| PLATFORM_DB | Local SQLite file, relative to platform-backend or absolute. Default data/platform.sqlite3 |
| PLATFORM_PROVIDERS | Comma-separated catalog IDs native-sql, rest, metabase. Empty hides all entries. Listing a provider never enables execution. |

Configure the Studio API base in the platform-api meta element of
projects/dashboard-studio/src/index.html before building. Use a trusted local
origin without a path suffix of /api. Studio checks immediately and every 10
seconds with a 3-second timeout. Retry checks immediately. Offline editing uses
the same local draft and mock data. The API URL is separate from exported JSON.

## HTTP and storage

GET /api/health checks that the metadata tables exist. Success returns HTTP 200.

```json
{"status":"ok","name":"Universal Dashboard Platform","version":"0.1.0"}
```

An unavailable store returns HTTP 503 with status unavailable and no database
details. GET /api/providers returns HTTP 200 with status ok and a providers
array. Each entry has id, name, status and operational. All three descriptors
are planned and operational is false. The catalog has no external calls.

Startup creates data_sources (including the provider reference), saved_questions
and dashboards (including schema version and configuration JSON) if absent.
This SQLite file is exclusively for platform metadata. There are no write APIs,
connector clients or credential fields. Before adding persistence, validate
DashboardConfig against the SDK fixtures and reject embedded secrets.

## Local boundary

Keep the unauthenticated prototype on loopback. CORS limits browser origins
and does not authenticate callers. Add identity, tenant isolation and server-side
resource permissions before exposing customer operations. Require read-only
business database credentials, bound parameters, identifier allowlists, query
timeouts and resource limits. Future HTTP connectors need outbound destination
controls, redirect and DNS checks. Keep secrets in backend secret storage and
only opaque references in metadata. Never log connection details or tokens.

## Verified environment

Python 3.13.15 with bundled SQLite 3.50.4. Runtime dependencies are FastAPI
0.170.6, Pydantic 2.14.4, Uvicorn 0.58.0 and python-dotenv 1.2.5. Tests use
pytest 9.2.0 and HTTPX 0.29.0. requirements.txt pins the complete Windows
environment including transitive dependencies. Starlette currently emits a
deprecation warning for HTTPX in its test client.
