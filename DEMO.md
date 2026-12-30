# Independent BI presentation

FastAPI compiles the visual query model to parameterized SQL against
read-only PostgreSQL and queries a bounded local REST feed. The provider list
defaults to native SQL and REST only. No external BI server, BI account,
embedding key or iframe is needed. Angular controls the layout, styling for all
13 SDK widget types, cross-filtering and JSON import/export. Existing third-party
library licenses still apply.

## Run from this worktree

Use Windows PowerShell, Node.js with the lockfile packages installed, Python 3.13
with platform-backend/requirements.txt and PostgreSQL 18 binaries. PG_DEMO_BIN
can point to a different PostgreSQL bin directory. The launcher prefers this
worktree's platform-backend/.venv and otherwise uses the sibling
universal-dashboard-sdk interpreter. Each worktree owns all runtime data.

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\demo.ps1
```

- [Studio](http://127.0.0.1:4201/?edit=90013a35ebef578aba0a948371f939fb)
- [Published viewer](http://127.0.0.1:4201/view/90013a35ebef578aba0a948371f939fb)

The same loopback process serves Studio, API and feed. PostgreSQL listens on
55441. Start each edition in a separate terminal before presenting. Switch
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
