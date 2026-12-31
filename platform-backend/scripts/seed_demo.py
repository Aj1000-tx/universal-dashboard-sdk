"""Own the isolated presentation cluster, seed reserved IDs and serve the production UI."""
import argparse
from datetime import date, timedelta
import json
import os
from pathlib import Path
import secrets
import socket
from threading import Thread
from time import sleep
import sys
from uuid import uuid5, NAMESPACE_URL

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
import uvicorn
from fastapi.responses import HTMLResponse
from fastapi.staticfiles import StaticFiles

import demo_postgres as pg
from scripts import government
from app.api.dashboards import encode, now
from app.core.config import Settings
from app.main import create_app
from app.providers.source import Source
from app.queries.model import Query
from app.storage.metadata import MetadataStore

PORT = 4202
EDITION = "Metabase Hybrid"
BASE = f"http://127.0.0.1:{PORT}"
DATA = ROOT / "data"
WEB = ROOT.parent / "dist/dashboard-studio/browser"


def uid(key):
    return uuid5(NAMESPACE_URL, EDITION + "/" + key).hex


def build():
    title = "Sales Executive Overview \u2014 " + EDITION
    filters = [
        dict(key="district", label="District", type="dropdown", options=[], optionSource=dict(
            kind="database", id=uid("postgres"), schema_name="public", table="district_sales", field="district")),
        dict(key="period", label="Date Range", type="date-range"),
    ]
    mappings = [
        dict(filterKey="district", target="field", op="eq", field="district"),
        dict(filterKey="period", filterField="startDate", target="field", op="gte", field="sale_date"),
        dict(filterKey="period", filterField="endDate", target="field", op="lte", field="sale_date"),
    ]
    widgets, queries = [], {}

    def add(key, label, kind, source, measure, x, y, width, height, color):
        card = kind == "statistic-card"
        table = kind == "data-table"
        query = dict(source_id=uid(source), group_by=[] if card else ["district"],
                     aggregates=[dict(function=measure, column="sales")],
                     sort=[] if card else [dict(column="district")])
        if source == "postgres":
            query.update(schema_name="public", table="district_sales")
        queries[key] = (label, Query(**query))
        path = "q" + uid(key) + "."
        widget = dict(id=key, title=label, type=kind, filterMappings=mappings,
                      layout=dict(column=x, row=y, columnSpan=width, rowSpan=height),
                      style=dict(backgroundColor=color if card else "#ffffff",
                                 textColor="white" if card else "#173653", borderRadius=14,
                                 padding=16, titleFontSize=16, shadow="small"))
        if card:
            widget.update(binding=dict(value=path + "scalar0"))
        elif table:
            widget.update(binding=dict(rows=path + "rows"), columns=[
                dict(key="c0", label="District", sortable=True), dict(key="c1", label="Sales", sortable=True)])
        else:
            widget.update(binding=dict(labels=path + "labels0", values=path + "values1"),
                          selection=dict(filterKey="district"), barColors=color)
        widgets.append(widget)

    add("revenue", "Total Sales | PostgreSQL", "statistic-card", "postgres", "sum", 1, 1, 6, 2, "#153b62")
    add("transactions", "Transactions | PostgreSQL", "statistic-card", "postgres", "count", 7, 1, 6, 2, "#08675f")
    add("sales", "Sales by district", "bar-chart", "postgres", "sum", 1, 3, 6, 5, "#087f80")
    add("upstream", "Metabase | Sales", "horizontal-bar-chart", "card", "sum", 7, 3, 6, 5, "#5b50ab")
    add("regional", "Regional Sales | REST | 40 records, 2 Oct to 10 Nov", "data-table", "rest", "sum", 1, 8, 12, 4, "")
    return dict(schemaVersion=1, title=title, description="PostgreSQL covers 80 transactions. Regional Sales uses 40 REST records. One set of filters controls both and the Metabase card.",
                layout=dict(columns=12, rowHeight=66, padding=12, rowSpacing=14),
                filters=filters, widgets=widgets), queries


def seed(settings, storage, sources, reset=False):
    MetadataStore(settings.db).initialize()
    config, queries = build()
    if "government" in sources and "feed" in sources:
        queries.update(government.questions(uid))
    payload = encode(storage, config)
    stamp = now()
    with storage.transaction() as db:
        db.execute("BEGIN IMMEDIATE")
        for key, src in sources.items():
            db.execute("""INSERT INTO data_sources VALUES (?,?,?) ON CONFLICT(id)
                          DO UPDATE SET name=excluded.name, provider_id=excluded.provider_id""",
                       (uid(key), src.name, src.provider))
            db.execute("INSERT OR REPLACE INTO source_settings VALUES (?,?)", (uid(key), json.dumps(src.public())))
        for key, (label, query) in queries.items():
            db.execute("""INSERT INTO saved_questions VALUES (?,?,?) ON CONFLICT(id)
                          DO UPDATE SET name=excluded.name, source_id=excluded.source_id""",
                       (uid(key), label, query.source_id))
            db.execute("INSERT OR REPLACE INTO question_definitions VALUES (?,?)",
                       (uid(key), query.model_dump_json()))
        db.execute("""INSERT INTO dashboards
            (id,name,schema_version,config_json,description,is_published,published_at,created_at,updated_at)
            VALUES (?,?,1,?,?,1,?,?,?) ON CONFLICT(id) DO UPDATE SET
            name=excluded.name,config_json=excluded.config_json,description=excluded.description,
            is_published=1,published_at=excluded.published_at,updated_at=excluded.updated_at WHERE ?""",
                   (uid("dashboard"), config["title"], payload, config["description"], stamp, stamp, stamp, reset))
    storage.sessions.update({uid(key): src for key, src in sources.items()})


def sales():
    regions = ["North", "South", "East", "West"]
    return [dict(district=regions[(i - 1) % 4], sale_date=(date(2026, 10, 1) + timedelta(days=i)).isoformat(),
                 sales=100 + i * 17) for i in range(1, 41)]


def main():
    pg.PORT = 55442
    pg.DATA = DATA / "executive-gov-v1"
    parser = argparse.ArgumentParser()
    parser.add_argument("--reset", action="store_true", help="Restore only the reserved presentation dashboard")
    parser.add_argument("--seed-only", action="store_true")
    parser.add_argument("--live", action="store_true", help="Explicitly query the configured Metabase card once")
    args = parser.parse_args()
    with socket.socket() as probe:
        probe.bind(("127.0.0.1", PORT))
    DATA.mkdir(exist_ok=True)
    # Browser rehearsals use disposable metadata so edits and copies never reach the presentation.
    run = os.getenv("DEMO_REHEARSAL_ID")
    folder = DATA / ("rehearsal-" + str(int(run))) if run else DATA
    settings = Settings(port=PORT, db=folder / "executive.sqlite3", origins=(BASE,),
                        database_targets=(f"127.0.0.1:{pg.PORT}",),
                        api_targets=("GET " + BASE + "/demo/government", "GET " + BASE + "/demo/sales", "GET " + BASE + "/demo/card"))
    app = create_app(settings)
    from app.providers.registry import REGISTRY
    mode = "Local Mock Snapshot (Offline Demo Mode)"
    snapshot = sales()
    if args.live:
        try:
            snapshot = REGISTRY["metabase"].run(os.environ["MB_URL"], os.environ["MB_CARD_ID"],
                                                os.environ["MB_API_KEY"])
        except Exception:
            raise SystemExit("Card import failed. Check configuration or omit --live for mock mode.") from None
        mode = "Live Metabase Card Snapshot"
    print(mode, flush=True)

    @app.get("/demo/card")
    def card():
        return snapshot

    @app.get("/demo/sales")
    def feed():
        return sales()

    password_file = DATA / "executive-gov-v1.key"
    if not pg.DATA.exists():
        password_file.write_text(secrets.token_urlsafe(32), encoding="ascii")
        pg.setup(password_file.read_text(encoding="ascii"), government=True)
    else:
        pg.control("start")
    try:
        sources = {
            "postgres": Source(name="Executive sales | PostgreSQL", kind="postgresql", host="127.0.0.1",
                               port=pg.PORT, database="dashboard_synthetic", username="dashboard_reader",
                               password=password_file.read_text(encoding="ascii")),
            "rest": Source(name="Regional sales | REST", kind="rest", url=BASE + "/demo/sales"),
            "card": Source(name=mode, kind="rest", url=BASE + "/demo/card"),
        }
        sources["government"] = sources["postgres"].model_copy(update={"name": "Executive services"})
        sources["feed"] = Source(name="District snapshot", kind="rest", url=BASE + "/demo/government")
        app.state.sources.government_demo_id = uid("government")
        snapshot_rows = government.records(sources["government"])
        seed(settings, app.state.sources, sources, args.reset)

        @app.get("/demo/government")
        def government_feed():
            return snapshot_rows

        @app.get("/api/demo/government")
        def government_catalog():
            return {key.removeprefix("gov-"): uid(key) for key in government.questions(uid)}

        print("Studio", BASE + "/?edit=" + uid("dashboard"), flush=True)
        print("Viewer", BASE + "/view/" + uid("dashboard"), flush=True)
        if args.seed_only:
            return
        index = (WEB / "index.html").read_text(encoding="utf8").replace("http://127.0.0.1:8000", BASE)
        upstream = uid("upstream")
        index = index.replace("</head>", f'<meta name="card-mode" data-question="{upstream}" content="{mode}"></head>')
        index = index.replace("<body>", '<body><div style="background:#252451;color:white;padding:8px 3vw">' + mode + '</div>')
        @app.get("/view/{key}", response_class=HTMLResponse)
        @app.get("/", response_class=HTMLResponse)
        def shell():
            return index

        app.mount("/", StaticFiles(directory=WEB))
        server = uvicorn.Server(uvicorn.Config(app, host="127.0.0.1", port=PORT, access_log=False))
        if run:
            def watch_stop():
                while not (folder / "stop").exists():
                    sleep(0.1)
                server.should_exit = True

            Thread(target=watch_stop, daemon=True).start()
        server.run()
    except KeyboardInterrupt:
        pass
    finally:
        pg.control("stop")


if __name__ == "__main__":
    main()
