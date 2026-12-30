"""Opt-in integration test uses an isolated database cluster on loopback only."""
import os
import secrets
import tempfile
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

import demo_postgres as demo
from app.core.config import Settings
from app.main import create_app


@pytest.mark.skipif(os.environ.get("RUN_SYNTHETIC_PG") != "1", reason="requires unused 55432 and PostgreSQL binaries")
def test_synthetic_database(monkeypatch):
    demo.DATA.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(dir=demo.DATA.parent) as directory:
        monkeypatch.setattr(demo, "DATA", Path(directory) / "isolated")
        password = secrets.token_urlsafe(24)
        demo.setup(password)
        try:
            settings = Settings(db=Path(directory) / "test.sqlite")
            with TestClient(create_app(settings), base_url="http://127.0.0.1") as client:
                config = dict(name="Sales", kind="postgresql", host="127.0.0.1", port=55432,
                              database="dashboard_synthetic", username="dashboard_reader", password=password)
                assert client.post("/api/sources/test", json={"source": config}).status_code == 200
                created = client.post("/api/sources", json=config).json()
                url = "/api/sources/" + created["source"]["id"]
                assert client.post(url + "/schemas", json={}).json()["schemas"] == ["public"]
                target = {"schema_name": "public", "table": "district_sales"}
                assert client.post(url + "/tables", json=target).json()["tables"] == ["district_sales"]
                assert len(client.post(url + "/columns", json=target).json()["columns"]) == 4
                assert len(client.post(url + "/preview", json=target).json()["rows"]) == 50
                assert client.post(url + "/preview", json={**target, "table": "missing"}).status_code == 400
                assert client.delete(url).status_code == 200
                assert client.post("/api/sources/test", json={"source": config}).status_code == 200
        finally:
            demo.control("stop")
