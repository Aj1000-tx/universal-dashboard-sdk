import json
import sqlite3

import pytest
from fastapi.testclient import TestClient

from app.core.config import Settings
from app.main import create_app

BASE = "/api/dashboards"
CONFIG = {"schemaVersion": 1, "title": "Sales", "widgets": [
    {"id": "sales", "title": "Total", "type": "statistic-card", "binding": {"value": "summary.value"}}]}
BODY = {"name": " Sales ", "description": "Districts", "config": CONFIG}


@pytest.fixture
def client(tmp_path):
    with TestClient(create_app(Settings(db=tmp_path / "meta.sqlite")), base_url="http://127.0.0.1") as api:
        yield api


def test_lifecycle(client):
    created = client.post(BASE, json=BODY)
    assert created.status_code == 201
    item = created.json()
    url = BASE + "/" + item["id"]
    public = "/api/published/" + item["id"]
    assert client.get(public).status_code == 404
    assert client.get(url).json()["name"] == "Sales"
    assert client.put(url, json={"description": None}).json()["description"] is None
    assert client.post(url + "/publish", json={"published": True}).json()["published_at"]
    assert client.get(public).json()["config"] == CONFIG
    copy = client.post(url + "/duplicate", json={})
    assert copy.status_code == 201
    other = copy.json()
    assert other["id"] != item["id"] and other["name"] == "Sales (Copy)"
    assert not other["is_published"] and not other["published_at"]
    assert other["config"] == CONFIG
    assert client.put(url, json={"name": "Updated", "config": dict(CONFIG, widgets=[])}).status_code == 200
    first, second = client.get(BASE).json()["dashboards"]
    assert first["name"] == "Updated" and first["widget_count"] == 0
    assert second["widget_count"] == 1 and second["filter_count"] == 0 and "config" not in second
    assert not client.post(url + "/publish", json={"published": False}).json()["published_at"]
    assert client.get(public).status_code == 404
    assert client.get(BASE + "/unknown").status_code == 404


def test_invalid_payloads(client):
    for payload in [{"name": " "}, {"description": "x"*501}, {"config": dict(CONFIG, schemaVersion=2)},
                    {"config": dict(CONFIG, widgets=[{}])}, {"config": dict(CONFIG, widgets=CONFIG["widgets"]*2)}]:
        assert client.post(BASE, json={**BODY, **payload}).status_code == 422
    assert client.get(BASE).json()["dashboards"] == []


def test_private_data(client):
    for extra in [{"extensions": {"private": {"token": "example"}}}, {"password": "example"},
                  {"title": "Bearer example"}, {"description": "postgresql://reader:example@localhost/db"},
                  {"cachedRows": [{"value": 3}]}]:
        result = client.post(BASE, json=dict(BODY, config={**CONFIG, **extra}))
        assert result.status_code == 422 and "example" not in result.text
    assert client.get(BASE).json()["dashboards"] == []


def test_session_token_in_label_is_rejected(client):
    from uuid import uuid4
    token = uuid4().hex
    source = {"name": "Demo", "kind": "rest", "url": "http://127.0.0.1:8011/districts",
              "headers": {"Authorization": "Bearer " + token}}
    assert client.post("/api/sources", json=source).status_code == 201
    result = client.post(BASE, json=dict(BODY, config=dict(CONFIG, title="Sales " + token)))
    assert result.status_code == 422 and token not in result.text
    assert client.get(BASE).json()["dashboards"] == []


def test_migrate(tmp_path):
    path = tmp_path / "old.sqlite"
    with sqlite3.connect(path) as db:
        db.execute("CREATE TABLE dashboards(id TEXT PRIMARY KEY,name TEXT,schema_version INTEGER,config_json TEXT)")
        db.execute("INSERT INTO dashboards VALUES ('old','Original',1,?)", (json.dumps(CONFIG),))
    db.close()
    with TestClient(create_app(Settings(db=path)), base_url="http://127.0.0.1") as api:
        assert api.get(BASE + "/old").json()["config"] == CONFIG
        assert api.get("/api/published/old").status_code == 404
