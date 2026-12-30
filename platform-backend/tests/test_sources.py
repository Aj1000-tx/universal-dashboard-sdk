import json
import secrets
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

import pytest
from fastapi.testclient import TestClient

from app.core.config import Settings
from app.main import create_app
from app.providers.database import connection
from app.providers.source import Source

API = "/api/sources"


@pytest.fixture
def settings(tmp_path):
    return Settings(db=tmp_path / "metadata.sqlite3")


@pytest.fixture
def client(settings):
    with TestClient(create_app(settings), base_url="http://127.0.0.1") as client:
        yield client


@pytest.fixture
def local_api():
    calls = []

    class Handler(BaseHTTPRequestHandler):
        def do_GET(self):
            calls.append(self.command)
            if self.path == "/redirect":
                self.send_response(302)
                self.send_header("Location", "/records")
                self.end_headers()
                return
            self.send_response(200)
            self.end_headers()
            if self.path == "/large":
                self.wfile.write(b" " * 262145)
                return
            raw = self.rfile.read(int(self.headers.get("Content-Length", "0")))
            result = {"data": {"records": [{"district": i} for i in range(60)]},
                      "auth": self.headers.get("Authorization"), "params": self.path,
                      "body": json.loads(raw or b"{}")}
            self.wfile.write(json.dumps(result).encode())

        do_POST = do_GET

        def log_message(self, *args):
            pass

    with ThreadingHTTPServer(("127.0.0.1", 0), Handler) as server:
        thread = threading.Thread(target=server.serve_forever, daemon=True)
        thread.start()
        try:
            yield f"http://127.0.0.1:{server.server_port}", calls
        finally:
            server.shutdown()
            thread.join()


def test_session_crud_and_restart(settings):
    secret = secrets.token_hex(16)
    source = dict(name="Sales", kind="postgresql", host="localhost", database="demo",
                  username="reader", password=secret)
    with TestClient(create_app(settings), base_url="http://127.0.0.1") as client:
        created = client.post(API, json=source)
        assert created.status_code == 201 and secret not in created.text
        url = API + "/" + created.json()["source"]["id"]
        assert secret not in client.get(API).text
        assert client.get(url).json()["source"]["session"]
        source["name"] = "Updated"
        assert client.put(url, json=source).json()["source"]["name"] == "Updated"
    assert secret.encode() not in settings.db.read_bytes()
    with TestClient(create_app(settings), base_url="http://127.0.0.1") as client:
        assert not client.get(url).json()["source"]["session"]
        assert client.post(url + "/test", json={}).status_code == 409
        assert client.delete(url).status_code == 200
        assert client.get(url).status_code == 404
        assert client.get(API).json()["sources"] == []


@pytest.mark.parametrize("url", [
    "file:///local", "http://169.254.169.254/latest", "http://192.168.1.1/",
    "http://127.0.0.1:8011/districts?token=hidden", "http://localhost:8000/docs",
    "http://user:password@127.0.0.1:8011/districts", "https://outside.example/data",
])
def test_destination_policy(client, url):
    data = {"kind": "rest", "name": "External", "url": url}
    assert client.post(API, json=data).status_code == 400
    assert client.post(API + "/test", json={"source": data}).status_code == 400


def test_bad_input_and_origin(client):
    source = dict(kind="mysql", name="Database", database="sample", host="localhost",
                  username="reader", password=secrets.token_hex(10), port=3306)
    assert client.post(API, json=source).status_code == 400
    bad = client.post(API, json={**source, "timeout": 1000})
    assert bad.status_code == 422 and source["password"] not in bad.text
    assert client.post(API, json=source, headers={"Origin": "https://outside.example"}).status_code == 403
    assert client.post(API, content="not-json").status_code == 415


def test_http_round_trip_and_explicit_post(settings, local_api):
    base, calls = local_api
    endpoint = base + "/records"
    secret = secrets.token_hex(16)
    source = dict(name="Query", kind="rest", method="POST", url=endpoint, path="data.records",
                  headers={"Authorization": "Bearer " + secret}, params={"token": secret},
                  body=json.dumps({"private": secret}))
    cfg = settings.model_copy(update={"api_targets": ("POST " + endpoint, "GET " + endpoint)})
    with TestClient(create_app(cfg), base_url="http://127.0.0.1") as client:
        created = client.post(API, json=source)
        assert secret not in created.text
        url = API + "/" + created.json()["source"]["id"]
        assert secret not in client.get(url).text
        assert client.post(url + "/preview", json={}).status_code == 400
        assert calls == []
        result = client.post(url + "/preview", json={"confirm_post": True})
        assert result.status_code == 200 and secret not in result.text
        assert result.json()["fields"] == ["district"]
        assert len(result.json()["json"]["data"]["records"]) == 50
        source.update(method="GET", body="")
        assert client.post(API + "/test", json={"source": source}).status_code == 200
        assert calls == ["POST", "GET"]
        assert secret.encode() not in settings.db.read_bytes()
        source["headers"] = {"Host": "override"}
        assert client.post(API + "/test", json={"source": source}).status_code == 400
        assert len(calls) == 2


def test_redirect_and_size(settings, local_api):
    base, calls = local_api
    paths = [base + "/redirect", base + "/large"]
    cfg = settings.model_copy(update={"api_targets": tuple("GET " + url for url in paths)})
    with TestClient(create_app(cfg), base_url="http://127.0.0.1") as client:
        for url in paths:
            source = {"kind": "rest", "name": "test", "url": url}
            assert client.post(API + "/test", json={"source": source}).status_code == 400
    assert len(calls) == 2


@pytest.mark.parametrize("kind", ["mysql", "mariadb"])
def test_mysql_driver_configuration(kind, monkeypatch):
    from unittest.mock import MagicMock
    engine = MagicMock()
    factory = MagicMock(return_value=engine)
    monkeypatch.setattr("app.providers.database.create_engine", factory)
    source = Source(name="Demo", kind=kind, host="localhost", port=3306, database="demo", username="reader")
    with connection(source) as conn:
        conn.exec_driver_sql.assert_called_with("START TRANSACTION READ ONLY")
        assert "SET SESSION max_" in conn.exec_driver_sql.call_args_list[0].args[0]
    assert factory.call_args.args[0].drivername == "mysql+pymysql"
    assert factory.call_args.kwargs["connect_args"]["local_infile"] is False
    engine.dispose.assert_called_once()
