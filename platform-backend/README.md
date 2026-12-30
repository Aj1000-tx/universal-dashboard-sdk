# Universal Dashboard Platform API

Dashboard Studio uses this local API for connection management, metadata discovery
and visual questions. The dashboard editor combines mock widgets with fresh
question results. DashboardConfig stores only SDK bindings to question IDs
and result positions, without credentials, filter literals or result rows.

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
array. Native SQL and REST are implemented. Operational indicates connector
availability, not that a particular destination or credential has been tested.
Metabase remains planned. Discovery never contacts external systems.

## Presentation walkthrough

Use three PowerShell terminals. In the first two, start in platform-backend.
Use the installed PostgreSQL 18 binaries or set PG_DEMO_BIN to their bin directory.
The demo server uses a separate loopback port and creates only synthetic data.
Do not point the demo setup script at an existing cluster.

1. First terminal, run the following once. Choose a unique reader password when
   prompted. Setup refuses an occupied port or existing data/presentation-pg
   directory. It starts a private cluster and creates dashboard_synthetic with
   80 district_sales records. The generated owner password is discarded.
   The reader role only receives SELECT on the demo table.

```powershell
.\.venv\Scripts\python.exe demo_postgres.py setup
.\.venv\Scripts\python.exe -m app.main
```

2. Second terminal, start the local synthetic API.

```powershell
.\.venv\Scripts\python.exe demo_api.py
```

3. Third terminal, start Studio from the repository root as above. Add a card
   and choose Data Sources, then Add Data Source. Choose PostgreSQL and enter
   a display name, 127.0.0.1, 55432, dashboard_synthetic, dashboard_reader and
   the password you chose. Test, save, discover schemas, choose public and
   district_sales and preview up to 50 rows.
4. Add a REST API connection using GET http://127.0.0.1:8011/districts.
   Test and select data.records before saving. Optional query key district
   accepts North, South, East or West. For POST choose http://127.0.0.1:8011/query
   and enter {} in the optional masked JSON field. Confirm only an authorized
   read-only request. Returning to Studio preserves the dashboard draft.
5. Stop the three foreground processes with Ctrl+C. Stop the demo database
   separately and use start instead of setup for subsequent presentations.

```powershell
.\.venv\Scripts\python.exe demo_postgres.py stop
.\.venv\Scripts\python.exe demo_postgres.py start
```

## Source API

All routes below are relative to /api/sources. See /docs for request shapes.

| Method | Path | Operation |
| --- | --- | --- |
| GET, POST | empty | List or create |
| POST | /test | Test an unsaved source |
| GET, PUT, DELETE | /{id} | Read public settings, replace settings or remove local metadata |
| POST | /{id}/test | Test a saved source |
| POST | /{id}/schemas | Discover schemas |
| POST | /{id}/tables | Discover tables using schema_name |
| POST | /{id}/columns | Inspect types using schema_name and table |
| POST | /{id}/preview | Preview database rows or JSON |

Use JSON objects for operations, including an empty object when no parameters
are needed. POST to the remote API requires confirm_post set to true for each
test or preview. Saving and opening settings never execute a request.
The path selector uses dotted object keys and array indexes. Preview path
changes on a saved connection are local until edited and saved.

## Local security and limits

* Only configure trusted destinations. PLATFORM_DATABASE_TARGETS is a comma-separated
  list of numeric IPv4:port entries. Default 127.0.0.1:55432. To enable an authorized
  local MariaDB or MySQL service, append its confirmed address and port in .env
  and restart FastAPI. For those engines schema discovery is scoped to the
  configured database. Use a SELECT-only account on every engine.
* PLATFORM_API_TARGETS contains exact comma-separated method and URL pairs.
  Defaults are the two demo URLs above. Use numeric IPv4 or localhost.
  HTTP is loopback-only. HTTPS needs a trusted certificate valid for the IP.
  No variable hostnames, redirects, compressed responses or URL credentials.
  Query parameters are entered separately. Use headers for tokens because
  upstream systems can log URLs. Use only endpoints that do not echo secrets.
* Request timeout 1 to 15 seconds. REST response limit 256 KiB, arrays limited
  to 50 items. Database preview uses 50 rows, 200 columns maximum and truncates
  long display strings. No arbitrary SQL input. SQLAlchemy quotes discovered
  identifiers. Connections use read-only transactions and close after each action.
* SQLite stores public name, engine, address, username and other public options
  only, in data_sources and source_settings. Never put secrets in public fields.
  Passwords, header values, parameters and request bodies are held only in the
  single backend process. Re-enter them on each edit and after a restart.
  Echoed private values may be redacted even if they also occur in business data.
* Keep this unauthenticated prototype on loopback with trusted local users.
  Anyone with local API access can use active sessions. Before deployment add
  identity, tenant isolation, authorization, a secret manager, network egress
  controls and transport security for business databases.

## Verification

With the demo cluster stopped and port 55432 free, opt into a separate temporary
PostgreSQL integration test. Ordinary tests also run a local HTTP server and
mock the MariaDB/MySQL driver boundary.

```powershell
$env:RUN_SYNTHETIC_PG = '1'
.\.venv\Scripts\python.exe -m pytest -q
Remove-Item Env:RUN_SYNTHETIC_PG
.\.venv\Scripts\python.exe -m pip check
```

## Verified environment

Python 3.13.15 with bundled SQLite 3.50.4. Runtime dependencies are FastAPI
0.170.6, Pydantic 2.14.4, Uvicorn 0.58.0 and python-dotenv 1.2.5. SQLAlchemy 2.1.10 uses psycopg 3.3.11 with its binary distribution and PyMySQL 1.2.4 with RSA support. Tests use
pytest 9.2.0 and HTTPX 0.29.0. requirements.txt pins the complete Windows
environment including transitive dependencies. Starlette currently emits a
deprecation warning for HTTPX in its test client.

## Visual questions

Start the backend, synthetic data services and Studio as above. Save a PostgreSQL
connection and a GET connection before opening Questions.

1. Choose the PostgreSQL connection, public and district_sales. Select district,
   click + Aggregation and choose SUM and sales. The checked field becomes
   the grouping key. Sort by district and run. Expect East 15940, North 15260,
   South 15600 and West 16280 from all 80 records.
2. Choose a title and Bar chart, then Add to Dashboard. This saves the query
   definition locally. The SDK grid auto-places the new widget. Refresh in
   the widget list to re-run it. Use Edit layout to move or resize.
3. For REST select the saved connection and Inspect response. Choose data.records,
   district and sales, then Run Query. Choose Data table and add it alongside
   the chart. Aggregates here cover only the local response sample. Arrays
   are capped at 50 items. No pagination or remote total is inferred.

POST /api/questions/run accepts a query object with source_id, schema_name
and table or a REST path, columns, group_by, aggregates, filters, sort and limit.
Filters are combined with AND. Dates use ISO format and booleans use true or false.
The result limit is 1 to 1000, applied after aggregation. Decimal values are
returned as strings to preserve precision. Chart values are converted to finite
JavaScript numbers. Database previews display parameterized SQL only.

POST /api/questions saves a named definition in SQLite. GET /api/questions lists
definitions. POST /api/questions/{id}/run resolves the source from backend memory
and fetches current results. POST-backed sources require confirm_post on each
execution. Loading an exported dashboard cannot authorize an external POST.

Question definitions include ordinary filter values in local SQLite. Do not use
credentials or sensitive values as filters. Editing a query saves a new definition.
Sources referenced by saved questions cannot be deleted. No question deletion
or revision management is provided yet. Reusing an exported dashboard requires
the same platform metadata, active source sessions and a host supplying the SDK
data bindings. The Studio adapter handles this automatically for live sessions.

## Saved dashboards and viewer

Start Studio and FastAPI on the same local machine. Keep Node.js on the backend
PATH and the repository's existing npm dependencies available. Saving or duplicating
a dashboard invokes the checked-in v1 JSON Schema with Ajv via stdin. The backend
upgrades the original SQLite dashboard table in place at startup.

1. Open **Dashboards**, enter a name and description, then choose **Save**.
2. **Save** updates the active record. **Save As** creates an unpublished record
   from the current canvas. **Duplicate** copies a saved record and opens the copy.
3. Choose **Publish**, then **Open viewer**. The link field selects its text on click.
   A static web server must serve Studio's index.html for direct visits to
   `/view/<id>`. Angular's development server handles this automatically.
4. **Open in Studio** reopens that record. Saving updates the published dashboard
   for subsequent loads. **Unpublish** returns 404 on new viewer requests.
   Already loaded tabs retain their current data until reloaded.

The published endpoint is gated by publication state. The local editing API is
still accessible to local clients. Keep this prototype on loopback. Publishing
does not add authentication, access roles or a public hosting service.

Save question bindings instead of inline source requests or opaque extensions.
Private request settings, live result rows, fetched dropdown values and current
filter selections stay out of the saved dashboard. Do not paste credentials into
labels, manual options or other display text. After a backend restart, reconnect
sources in **Data Sources** and reload the viewer. POST questions require manual
confirmation in Studio and are unavailable in the viewer.
