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

## Rehearsal

Start at 63,080 sales and 80 transactions. Select East for 15,940. Reset,
click the North bar for 15,260, then choose 1 to 31 October 2026 for 2,840.
The REST feed uses the first 40 transactions through 10 November.
PostgreSQL covers 80 transactions through 20 December. Open in Studio,
duplicate before experimenting, and try editing a title or exporting JSON.
