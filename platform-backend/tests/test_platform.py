import sqlite3
from contextlib import closing

import pytest
from fastapi.testclient import TestClient
from pydantic import ValidationError

from app.core.config import LOCAL_ORIGINS, Settings
from app.main import VERSION, create_app
from app.storage.metadata import MetadataStore


@pytest.fixture
def settings(tmp_path):
    return Settings(db=tmp_path / "local" / "platform.sqlite3")


def test_startup_and_docs(settings):
    assert not settings.db.exists()
    with TestClient(create_app(settings), base_url="http://127.0.0.1") as client:
        MetadataStore(settings.db).initialize()
        assert client.get("/api/health").json() == {
            "status": "ok", "name": settings.name, "version": VERSION,
        }
        assert "SwaggerUIBundle" in client.get("/docs").text
        assert {"/api/health", "/api/providers", "/api/sources"} <= set(client.get("/openapi.json").json()["paths"])
        with closing(sqlite3.connect(settings.db)) as db:
            assert not db.execute("SELECT * FROM data_sources").fetchall()
            db.execute("DROP TABLE dashboards")
        response = client.get("/api/health")
        assert response.status_code == 503
        assert response.json() == {"status": "unavailable", "name": settings.name, "version": VERSION}


def test_providers(settings):
    with TestClient(create_app(settings), base_url="http://127.0.0.1") as client:
        result = client.get("/api/providers").json()
        assert result["status"] == "ok"
        assert [entry["id"] for entry in result["providers"]] == list(settings.providers)
        assert [p["operational"] for p in result["providers"]] == [True, True, True]
        assert result["providers"][-1]["status"] == "implemented"


def test_environment(monkeypatch, tmp_path):
    monkeypatch.setenv("PLATFORM_PORT", "8100")
    monkeypatch.setenv("PLATFORM_PROVIDERS", "rest, native-sql")
    monkeypatch.setenv("PLATFORM_DB", str(tmp_path / "test.sqlite"))
    settings = Settings.load()
    assert settings.port == 8100
    with TestClient(create_app(settings), base_url="http://127.0.0.1") as client:
        assert [p["id"] for p in client.get("/api/providers").json()["providers"]] == ["rest", "native-sql"]


def test_cors(settings):
    with TestClient(create_app(settings), base_url="http://127.0.0.1") as client:
        for origin in LOCAL_ORIGINS:
            response = client.get("/api/health", headers={"Origin": origin})
            assert response.headers["access-control-allow-origin"] == origin
        denied = client.get("/api/health", headers={"Origin": "https://outside.example"})
        assert "access-control-allow-origin" not in denied.headers
        assert client.post("/api/providers", json={}).status_code == 405


@pytest.mark.parametrize("origin", ["*", "https://*.example", "http://user:pass@example.org", "https://example.org/path"])
def test_invalid_origin(origin):
    with pytest.raises(ValidationError):
        Settings(origins=(origin,))


def test_missing_database(settings):
    assert not MetadataStore(settings.db).ready()
    assert not settings.db.exists()
    with pytest.raises(ValidationError):
        Settings(providers=("unknown",))
