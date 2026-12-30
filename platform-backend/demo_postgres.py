"""Create an isolated demo cluster once. Never attach to a pre-existing database."""
import getpass
import os
from pathlib import Path
import secrets
import socket
import subprocess
import sys
import tempfile

import psycopg
from psycopg import sql

BIN = Path(os.environ.get("PG_DEMO_BIN", r"C:\Program Files\PostgreSQL\18\bin"))
DATA = Path(__file__).resolve().parent / "data" / "presentation-pg"
PORT = 55432


def control(action):
    if not (DATA / "PG_VERSION").is_file():
        raise SystemExit("Run setup first.")
    args = [BIN / "pg_ctl.exe", "-D", DATA, "-w", action]
    if action == "start":
        args += ["-l", DATA.parent / "phase4-pg.log", "-o", f"-p {PORT} -h 127.0.0.1"]
    subprocess.run(args, check=True)


def setup(password):
    if len(password) < 12:
        raise SystemExit("Choose a demo-only password of at least 12 characters.")
    with socket.socket() as probe:
        probe.bind(("127.0.0.1", PORT))
    DATA.mkdir(parents=True, exist_ok=False)
    admin = secrets.token_urlsafe(30)
    with tempfile.NamedTemporaryFile(mode="w", dir=DATA.parent, delete_on_close=False) as temp:
        temp.write(admin + "\n")
        temp.close()
        subprocess.run([BIN / "initdb.exe", "-D", DATA, "-U", "demo_owner",
                        "--auth=scram-sha-256", "--encoding=UTF8", "--locale=C",
                        "--pwfile=" + temp.name], check=True)
    control("start")
    try:
        opts = dict(host="127.0.0.1", port=PORT, user="demo_owner", password=admin,
                    connect_timeout=5, autocommit=True)
        with psycopg.connect(dbname="postgres", **opts) as db:
            db.execute("CREATE DATABASE dashboard_synthetic")
        with psycopg.connect(dbname="dashboard_synthetic", **opts) as db:
            verifier = db.pgconn.encrypt_password(password.encode(), b"dashboard_reader", b"scram-sha-256")
            db.execute(sql.SQL("CREATE ROLE dashboard_reader LOGIN PASSWORD {}").format(sql.Literal(verifier.decode())))
            db.execute("ALTER ROLE dashboard_reader SET default_transaction_read_only = on")
            db.execute("REVOKE CREATE ON SCHEMA public FROM PUBLIC")
            db.execute("""CREATE TABLE district_sales AS
                SELECT i AS id, (ARRAY['North','South','East','West'])[1+(i-1)%4] AS district,
                       100 + i * 17 AS sales, DATE '2026-10-01' + i AS sale_date
                FROM generate_series(1,80) AS i""")
            db.execute("GRANT SELECT ON district_sales TO dashboard_reader")
    except Exception:
        control("stop")
        raise
    print(f"Synthetic database ready on 127.0.0.1:{PORT}.")


if __name__ == "__main__":
    match sys.argv[1:]:
        case ["setup"]:
            setup(getpass.getpass("Choose a new demo reader password (12+ characters): "))
        case ["start" | "stop" as action]:
            control(action)
        case _:
            raise SystemExit("Use setup, start or stop.")
