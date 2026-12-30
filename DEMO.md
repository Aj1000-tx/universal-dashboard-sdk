# Metabase Hybrid presentation

Metabase supplies a modeled question result through a backend-only card adapter.
The local GET source exposes its projected snapshot to the existing bounded REST
query engine. Studio lists that source and the saved horizontal chart question.
The SDK renders the card alongside PostgreSQL KPIs, a native bar chart and a REST
table. Filters operate on the snapshot locally. No iframe or upstream query runs
on viewer load. The banner identifies the mock or imported snapshot.

## Run from this worktree

Use Windows PowerShell, Node.js with the lockfile packages installed, Python 3.13
with platform-backend/requirements.txt and PostgreSQL 18 binaries. PG_DEMO_BIN
can point to a different PostgreSQL bin directory. The launcher prefers this
worktree's platform-backend/.venv and otherwise uses the sibling
universal-dashboard-sdk interpreter. Each worktree owns all runtime data.

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\demo.ps1
```

- [Studio](http://127.0.0.1:4202/?edit=dc518fd227d155b8b132c75066f23473)
- [Published viewer](http://127.0.0.1:4202/view/dc518fd227d155b8b132c75066f23473)

The same loopback process serves Studio, API and feed. PostgreSQL listens on
55442. Start each edition in a separate terminal before presenting. Switch
between the two viewer tabs. Use Ctrl+C to stop the launcher and its cluster.
If interrupted abruptly with the web port free but the cluster still running,
use PostgreSQL pg_ctl status and stop only for this worktree's
platform-backend/data/executive-pg directory before restarting.

Append `-Build` to rebuild the production apps after code changes.
Append `-SeedOnly` to initialize without serving. Normal startup restores
the reserved sources and questions, reconnects sessions, and keeps dashboard
edits. To recover the original published layout, stop this edition and run

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\demo.ps1 -Reset
```

Reset keeps other dashboards and copies. Never commit the generated SQLite
metadata, local demo reader key or PostgreSQL cluster in platform-backend/data.
Keep the prototype on loopback. Local editing APIs have no user authentication.

## Rehearsal

Start at 63,080 sales and 80 transactions. Select East for 15,940. Reset,
click the North bar for 15,260, then choose 1 to 31 October 2026 for 2,840.
The REST feed and mock card use the first 40 transactions through 10 November.
PostgreSQL covers 80 transactions through 20 December. Open in Studio,
duplicate before experimenting, and try editing a title or exporting JSON.

## Optional real card

Use a dedicated, authorized, non-sensitive demo question. The projected rows
are readable on the local demo GET endpoint. Set MB_URL to a trusted HTTPS
origin (loopback HTTP is allowed), MB_CARD_ID to a positive integer and
MB_API_KEY through a private process environment. Use a least-privilege group.
Never put the key into dashboard JSON or source control. Start with `-Live`
to explicitly POST once to /api/card/{id}/query/json. The card needs 1 to 50
rows with district (East, North, South or West), sale_date (ISO date) and
numeric sales within 256 KiB. No redirects. Re-run to refresh the snapshot.
If import fails the launcher stops. Omit -Live for the labeled local mock.

The [card API](https://www.metabase.com/docs/latest/api/card) and
[API key guidance](https://www.metabase.com/docs/latest/people-and-groups/api-keys)
describe an unversioned API. Verify the actual target instance's /api/docs
and test its version before promising compatibility. Only mocked HTTP was
verified here. No Metabase distribution, branded assets, signed embeds or
premium features are included. Review [OSS AGPL and commercial terms](https://www.metabase.com/license/)
before distribution or embedding. No license clearance is implied.
