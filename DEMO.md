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

## January 5 walkthrough

The unfiltered PostgreSQL KPIs cover 80 transactions from 2 October to
20 December 2026. Regional Sales uses the first 40 REST records through
10 November. Each selection applies to the records available in that source.

| Action | Total Sales (PostgreSQL) | Transactions | Regional Sales (REST) |
| --- | ---: | ---: | --- |
| Start or Reset Filters | 63,080 | 80 | Four districts |
| Choose East | 15,940 | 20 | 4,570 |
| Reset Filters, then click the North bar | 15,260 | 20 | 4,230 |
| Keep North and select 1 to 31 October 2026 | 2,840 | 8 | 2,840 |

Choose Reset Filters and Open in Studio. Show an edit, Undo, then use
Dashboards and Duplicate to experiment on an unpublished copy.
To recover, stop just that terminal with Ctrl+C, run the reset command
above and refresh its viewer. Other saved copies remain intact.

## Repeatable verification

Build both editions first with `-Build` and stop them. With both sibling
worktrees in their original folders, run `node .\rehearse.cjs` from either
root using Node 24 and Chrome (override the executable with CHROME_PATH).
This runs both editions together in offline mode, twice. Startup is timed
from launching PowerShell with -Reset through the first successful published
API response. It excludes builds and browser rendering. Chrome checks the
figures, edits, undo and duplication. The second run verifies that reset
restores the complete original configuration and publication state.

The test uses fresh SQLite metadata under ignored platform-backend/data
and the local synthetic PostgreSQL clusters. It writes a real draft to
that isolated dashboard. It leaves browser profiles and test databases in
ignored rehearsal directories. It refuses to start if a demo port is busy.

The offline card mirrors Regional Sales. The banner and chart identify it
as **Local Mock Snapshot (Offline Demo Mode)**. With a real card, compare
its own dates and aggregation before comparing figures. The card adapter
lets a team keep its saved question in Metabase and control layout, per-widget
styling and cross-filtering in Angular. This prototype uses API data only.
It does not exercise an embedding plan or grant licensing rights.

## Switch to a live Metabase card in three steps

1. Verify the target version's card export endpoint and identify a read-only
   demo question. Use a least-privilege API group. Only non-sensitive demo
   rows are appropriate because the projected snapshot is available locally.
2. Stop Hybrid with Ctrl+C. Set `MB_URL` to its trusted HTTPS origin (HTTP
   only on loopback), `MB_CARD_ID` to the positive question ID and
   `MB_API_KEY` via your private process environment. Never paste the key
   into the command line, dashboard JSON or repository.
3. Run `powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\demo.ps1 -Live`.
   Check for **Live Metabase Card Snapshot** on the viewer and horizontal
   chart. The launcher explicitly requests the saved card once per start.
   Restart without -Live for offline mode. A failed import stops startup.

The adapter sends POST /api/card/{id}/query/json. It accepts 1 to 50 rows,
up to 256 KiB, with district (East, North, South or West), sale_date (ISO date)
and numeric sales. Redirects are disabled. Dashboard clicks filter the local
snapshot without sending additional card requests.

The [card API](https://www.metabase.com/docs/latest/api/card) and
[API key guidance](https://www.metabase.com/docs/latest/people-and-groups/api-keys)
describe an unversioned API. Verify the actual target instance's /api/docs
and test its version before promising compatibility. Only mocked HTTP was
verified here. No Metabase distribution, branded assets, signed embeds or
premium features are included. Review [OSS AGPL and commercial terms](https://www.metabase.com/license/)
before distribution or embedding. No license clearance is implied.
