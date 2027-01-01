import pytest
from fastapi.testclient import TestClient

from app.core.config import Settings
from app.main import create_app
from app.queries.preview_sql import SqlPreview, parse_sql

SQL = "/api/questions/sql-preview"
SOURCE = "a" * 32


@pytest.fixture
def api(tmp_path):
    with TestClient(create_app(Settings(db=tmp_path / "demo.sqlite")), base_url="http://127.0.0.1") as client:
        yield client


def test_update_collection_preserves_published_id_and_delete_revokes_it(api):
    url = "/api/dashboards"
    config = dict(schemaVersion=1, title="Services", widgets=[dict(
        type="statistic-card", id="total", title="Total",
        binding=dict(value="total.value", sqlQuery="SELECT SUM(sales) FROM district_sales"))])
    response = api.post(url, json=dict(name="Services", config=config))
    assert response.status_code == 201
    key = response.json()["id"]
    single = f"{url}/{key}"
    assert api.get(url).json()["dashboards"][0]["collection"] == "General"
    api.post(single + "/publish", json={"published": True}).raise_for_status()
    config["collection"] = "Finance"
    assert api.put(single, json={"config": config}).json()["id"] == key
    assert api.get("/api/published/" + key).json()["config"] == config
    assert api.get(url).json()["dashboards"][0]["collection"] == "Finance"
    config["widgets"][0]["binding"]["sqlQuery"] = "DROP TABLE sales"
    assert api.put(single, json={"config": config}).status_code == 422
    assert api.delete(single).status_code == 204
    assert api.delete(single).status_code == 404
    assert api.get("/api/published/" + key).status_code == 404


def test_metrics_crud(api):
    url = "/api/metrics"
    assert {m["aggregation"] for m in api.get(url).json()["metrics"]} >= {"count", "sum", "avg"}
    metric = dict(label="Peak", dataset="district_sales", field="sales", aggregation="max")
    result = api.post(url, json=metric)
    assert result.status_code == 201
    path = url + "/" + result.json()["id"]
    assert api.get(path).json()["label"] == "Peak"
    assert api.put(path, json={**metric, "aggregation": "min"}).json()["aggregation"] == "min"
    assert api.post(url, json={**metric, "field": "*"}).status_code == 422
    assert api.delete(path).status_code == 204
    assert api.get(path).status_code == 404


@pytest.mark.parametrize("text", [
    "INSERT INTO t VALUES (1)", "UPDATE t SET a=1", "DELETE FROM t", "DROP TABLE t",
    "ALTER TABLE t ADD b int", "TRUNCATE t", "CREATE TABLE x(a int)", "SELECT * FROM t;",
    "SELECT * FROM t; DELETE FROM t", "WITH t AS (DELETE FROM t RETURNING *) SELECT * FROM t",
    "SELECT * INTO backup FROM t", "SELECT pg_sleep(5) FROM t", "SELECT * FROM t FOR UPDATE",
    "SELECT * FROM t -- comment", "SELECT * FROM t UNION SELECT * FROM u",
])
def test_denied_sql_never_reaches_connection(api, text):
    assert api.post(SQL, json=dict(source_id=SOURCE, sqlQuery=text)).status_code == 400


def test_compile_read_only_sql():
    parsed = parse_sql(SqlPreview(source_id=SOURCE, sqlQuery=(
        "WITH local AS (SELECT * FROM public.district_sales WHERE district = 'North') "
        "SELECT district, SUM(sales) FROM local GROUP BY district LIMIT 999")))
    assert parsed.filters[0].value == "North"
    assert parsed.aggregates[0].function == "sum"
    assert parsed.limit == 200
    assert parsed.sql_mode
    assert parse_sql(SqlPreview(source_id=SOURCE, sqlQuery="SELECT sales FROM t LIMIT 3")).limit == 3


def test_sql_cap_at_execution_even_with_larger_refresh_limit():
    import sqlalchemy as sa
    from app.queries.engine import execute

    engine = sa.create_engine("sqlite://")
    table = sa.Table("sales", sa.MetaData(), sa.Column("amount", sa.Integer))
    with engine.begin() as connection:
        table.create(connection)
        connection.execute(table.insert(), [{"amount": n} for n in range(300)])
        query = parse_sql(SqlPreview(source_id=SOURCE, sqlQuery="SELECT amount FROM sales"))
        refreshed = query.model_copy(update={"limit": 1000})
        result = execute(connection, table, {"amount": table.c.amount}, refreshed)
        assert len(result["rows"]) == 200
    engine.dispose()
