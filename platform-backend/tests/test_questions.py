from datetime import date, datetime
from decimal import Decimal

import pytest
import sqlalchemy as sa
from fastapi.testclient import TestClient
from pydantic import ValidationError

from app.core.config import Settings
from app.main import create_app
from app.providers.registry import REGISTRY
from app.providers.source import Source, SourceError
from app.queries.engine import api_query, execute, serialize
from app.queries.model import Query

SOURCE = "a" * 32
ROWS = [
    {"name": "A", "sales": 11, "ok": True},
    {"name": "B", "sales": 20, "ok": False},
    {"name": "A", "sales": 31, "ok": True},
    {"name": "C", "sales": None, "ok": False},
]


@pytest.fixture
def sample(monkeypatch):
    monkeypatch.setattr(REGISTRY["rest"], "run", lambda *_: {"json": {"data": ROWS}})
    source = Source(kind="rest", name="Test", url="http://127.0.0.1:8011/districts")

    def query(**params):
        return api_query(source, Query(source_id=SOURCE, path="data", **params))

    return query


def test_grouped_sample_scope_and_sort(sample):
    result = sample(group_by=["name"], aggregates=[
        {"function": f, "column": "sales"} for f in ("sum", "min", "max", "count", "avg")
    ], sort=[{"column": "sum_sales", "direction": "desc"}], limit=1)
    assert result["scope"] == "bounded-api" and result["input_rows"] == 4
    assert result["sql"] is None
    assert result["rows"] == [{"name": "A", "sum_sales": 42, "min_sales": 11,
                                "max_sales": 31, "count_sales": 2, "avg_sales": 21}]


@pytest.mark.parametrize("field,op,value,n", [
    ("sales", "eq", "20", 1), ("sales", "ne", "20", 2),
    ("sales", "gt", "20", 1), ("sales", "gte", "20", 2),
    ("sales", "lt", "20", 1), ("sales", "lte", "20", 2),
    ("name", "contains", "A", 2), ("name", "contains", "%", 0),
    ("sales", "is_null", None, 1), ("sales", "not_null", None, 3),
    ("ok", "eq", "true", 2),
])
def test_filters(sample, field, op, value, n):
    result = sample(columns=["name"], filters=[{"column": field, "op": op, "value": value}])
    assert len(result["rows"]) == n


@pytest.mark.parametrize("change", [
    {"limit": 1001}, {"limit": 0}, {"limit": 1.5}, {"sql": "unsupported"},
    {"aggregates": [{"function": "sum"}]}, {"aggregates": [{"function": "count"}]},
    {"columns": ["name", "name"]}, {"filters": [{"column": "name", "op": "like"}]},
])
def test_invalid_contract(change):
    with pytest.raises(ValidationError):
        Query.model_validate({"source_id": SOURCE, "columns": ["name"], **change})


@pytest.mark.parametrize("params", [
    {"aggregates": [{"column": "name", "function": "avg"}]},
    {"columns": ["name"], "filters": [{"column": "sales", "op": "eq", "value": "abc"}]},
    {"columns": ["name"], "filters": [{"column": "sales", "op": "contains", "value": "1"}]},
    {"columns": ["missing"]}, {"columns": ["name"], "sort": [{"column": "sales"}]},
])
def test_metadata_and_filter_rejections(sample, params):
    with pytest.raises(SourceError):
        sample(**params)


def test_serialization_and_limit():
    assert serialize(date(2026, 1, 3)) == "2026-01-03"
    assert serialize(datetime(2026, 1, 3, 12)) == "2026-01-03T12:00:00"
    assert serialize(Decimal("12.30")) == "12.30"
    assert serialize(None) is None
    engine = sa.create_engine("sqlite://")
    metadata = sa.MetaData()
    target = sa.Table("orders", metadata, sa.Column("amount", sa.Integer))
    with engine.begin() as conn:
        metadata.create_all(conn)
        conn.execute(target.insert(), [{"amount": i} for i in range(1010)])
        q = Query(source_id=SOURCE, columns=["amount"], limit=1000,
                  filters=[{"column": "amount", "op": "gte", "value": "1"}])
        result = execute(conn, target, {"amount": target.c.amount}, q)
        assert len(result["rows"]) == 1000
        assert "?" in result["sql"]
    engine.dispose()


def test_post_guard_refresh_and_expired_session(tmp_path, monkeypatch):
    settings = Settings(db=tmp_path / "metadata.sqlite")
    calls = []

    def response(*args):
        calls.append(True)
        return {"json": {"data": ROWS[:len(calls)]}}

    monkeypatch.setattr(REGISTRY["rest"], "run", response)
    with TestClient(create_app(settings), base_url="http://127.0.0.1") as client:
        source = client.post("/api/sources", json={"name": "POST", "kind": "rest", "method": "POST",
                                                  "url": "http://127.0.0.1:8011/query"}).json()["source"]
        query = {"source_id": source["id"], "path": "data", "aggregates": [{"function": "count"}]}
        saved = client.post("/api/questions", json={"query": query, "name": "Count"}).json()
        url = "/api/questions/" + saved["id"] + "/run"
        assert client.get("/api/questions").json()["questions"][0]["id"] == saved["id"]
        assert client.post(url, json={}).status_code == 409
        assert client.post("/api/questions/run", json={"query": query}).status_code == 409
        assert client.get(url[:-4] + "/targets").status_code == 409
        for kind, key in [("rest", source["id"]), ("question", saved["id"])]:
            assert client.post("/api/questions/options", json={
                "kind": kind, "id": key, "field": "name", "path": "data"}).status_code == 409
        assert not calls
        for expected in (1, 2):
            assert client.post(url, json={"confirm_post": True}).json()["rows"] == [{"count": expected}]
    with TestClient(create_app(settings), base_url="http://127.0.0.1") as client:
        assert client.post(url, json={"confirm_post": True}).status_code == 409
        assert len(calls) == 2


def test_public_get_parameters(tmp_path, monkeypatch):
    calls = []

    def response(*args, **kwargs):
        calls.append(kwargs)
        return {"json": {"data": ROWS}}

    monkeypatch.setattr(REGISTRY["rest"], "run", response)
    with TestClient(create_app(Settings(db=tmp_path / "metadata.sqlite")), base_url="http://127.0.0.1") as client:
        source = client.post("/api/sources", json={"name": "GET", "kind": "rest", "method": "GET",
                                                  "url": "http://127.0.0.1:8011/districts"}).json()["source"]
        query = {"source_id": source["id"], "path": "data", "columns": ["name"]}
        saved = client.post("/api/questions", json={"query": query, "name": "Names"}).json()
        url = "/api/questions/" + saved["id"] + "/run"
        for key in ["url", "Authorization", "api_key", "headers"]:
            assert client.post(url, json={"parameters": {key: "x"}}).status_code == 400
        assert not calls
        assert client.post(url, json={"parameters": {"district": "A"}}).status_code == 200
        assert calls == [{"public_params": {"district": "A"}}]
        ranked = client.post(url, json={"limit": 1, "sortDirection": "desc"}).json()
        assert ranked["rows"] == [{"name": "C"}]
        details = client.post(url[:-4] + "/details", json={
            "filters": [{"column": "name", "op": "eq", "value": "B"}]})
        assert details.status_code == 200
        assert details.json()["rows"] and all(row == {"name": "B"} for row in details.json()["rows"])
        options = client.post("/api/questions/options", json={
            "kind": "rest", "id": source["id"], "field": "name", "path": "data"})
        assert options.json()["options"] == ["A", "B", "C"]


def test_rest_date_range(monkeypatch):
    rows = [{"day": "2026-10-01"}, {"day": "2026-11-01"}]
    monkeypatch.setattr(REGISTRY["rest"], "run", lambda *_: {"json": {"data": rows}})
    source = Source(kind="rest", name="Test", url="http://127.0.0.1:8011/districts")
    query = Query(source_id=SOURCE, columns=["day"], path="data", filters=[
        {"column": "day", "op": "gte", "value": "2026-10-01"},
        {"column": "day", "op": "lte", "value": "2026-10-31"},
    ])
    assert api_query(source, query, describe=True) == {"day": "date"}
    assert api_query(source, query)["rows"] == rows[:1]
    query.filters[0].value = "2026-02-30"
    with pytest.raises(SourceError):
        api_query(source, query)
