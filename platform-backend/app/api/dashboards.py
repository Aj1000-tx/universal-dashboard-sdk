import json
import re
import sqlite3
import subprocess
from datetime import datetime, timezone
from pathlib import Path
from uuid import uuid4

from app.queries.preview_sql import SqlPreview, parse_sql
from app.providers.source import SourceError

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, ConfigDict, Field


class Changes(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True, str_strip_whitespace=True)
    name: str | None = Field(None, min_length=1, max_length=120)
    description: str | None = Field(None, max_length=500)
    config: dict | None = None


class Create(Changes):
    name: str = Field(min_length=1, max_length=120)
    config: dict


class Publication(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)
    published: bool


def now():
    return datetime.now(timezone.utc).isoformat()


# Live widgets reference saved question IDs. Opaque extensions and inline data
# sources can carry arbitrary payloads, so this local publisher excludes them.
PRIVATE_KEY = re.compile(r"password|passwd|credential|secret|token|apikey|authorization|cookie|header|privatekey|connectionstring|cached|resultrows")
PRIVATE_VALUE = re.compile(r"(?i)://[^/\s]+@|\b(?:bearer|basic)\s+\S+|-----BEGIN .*PRIVATE KEY|(?:password|secret|token|api[_-]?key|authorization)\s*[:=]")


def unsafe(value):
    if isinstance(value, dict):
        return any(PRIVATE_KEY.search(re.sub('[^a-z0-9]', '', key.lower()))
                   or (key in ('extensions', 'dataSources') and child)
                   or unsafe(child) for key, child in value.items())
    if isinstance(value, list):
        return any(unsafe(item) for item in value)
    return isinstance(value, str) and PRIVATE_VALUE.search(value)


def check_private(storage, value):
    with storage.lock:
        secrets = set()
        for session in storage.sessions.values():
            password = session.password.get_secret_value()
            if password:
                secrets.add(password)
            for header in session.headers.values():
                raw = header.get_secret_value()
                if raw:
                    secrets.add(raw)
                    if raw.lower().startswith(("bearer ", "basic ")):
                        secrets.add(raw.split(" ", 1)[1])
    serialized = json.dumps(value)
    if unsafe(value) or any((json.dumps(secret)[1:-1] if len(secret) >= 6 else json.dumps(secret))
                            in serialized for secret in secrets if secret):
        raise HTTPException(422, "Remove private data, inline sources or extensions before saving.")


def encode(storage, config):
    data = json.dumps(config, allow_nan=False)
    if len(data) > 2_000_000:
        raise HTTPException(422, "Dashboard exceeds the size limit.")
    check_private(storage, config)
    try:
        result = subprocess.run(["node", str(Path(__file__).with_name("validate-dashboard.cjs"))],
                                input=data.encode(), stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
                                timeout=8, check=False)
    except (OSError, subprocess.TimeoutExpired):
        raise HTTPException(503, "Dashboard validation unavailable.") from None
    if result.returncode:
        raise HTTPException(422, "Invalid DashboardConfig v1.")
    for widget in config["widgets"]:
        sql = widget["binding"].get("sqlQuery")
        if sql is not None:
            try:
                # Only the saved visual query executes. Reject unsupported SQL in exports as well.
                parse_sql(SqlPreview(source_id="0" * 32, sqlQuery=sql))
            except (SourceError, ValueError):
                raise HTTPException(422, "Unsupported read-only SQL in dashboard.") from None
    return data


def dashboard_routes(storage):
    router = APIRouter(prefix="/api")

    def read(db, key, published=False):
        db.row_factory = sqlite3.Row
        row = db.execute("SELECT * FROM dashboards WHERE id=? AND (?=0 OR is_published=1)",
                         (key, published)).fetchone()
        if not row:
            raise HTTPException(404, "Published dashboard not found or unpublished" if published
                                else "Dashboard not found")
        item = dict(row)
        item["config"] = json.loads(item.pop("config_json"))
        item["is_published"] = bool(item["is_published"])
        return item

    def insert(db, name, description, config):
        check_private(storage, [name, description])
        key, stamp = uuid4().hex, now()
        db.execute("""INSERT INTO dashboards
            (id,name,description,schema_version,config_json,created_at,updated_at)
            VALUES (?,?,?,1,?,?,?)""", (key, name, description, config, stamp, stamp))
        return read(db, key)

    @router.post("/dashboards", status_code=201)
    def create(body: Create):
        with storage.transaction() as db:
            return insert(db, body.name, body.description, encode(storage, body.config))

    @router.get("/dashboards")
    def listing():
        with storage.transaction() as db:
            db.row_factory = sqlite3.Row
            rows = db.execute("""SELECT id,name,description,is_published,published_at,created_at,updated_at,
                coalesce(nullif(trim(json_extract(config_json,'$.collection')),''),'General') collection,
                json_array_length(config_json,'$.widgets') widget_count,
                coalesce(json_array_length(config_json,'$.filters'),0) filter_count
                FROM dashboards ORDER BY updated_at DESC""")
            return {"dashboards": [dict(row, is_published=bool(row["is_published"])) for row in rows]}

    @router.get("/dashboards/{key}")
    def get(key: str):
        with storage.transaction() as db:
            return read(db, key)

    @router.delete("/dashboards/{key}", status_code=204)
    def delete(key: str):
        with storage.transaction() as db:
            if not db.execute("DELETE FROM dashboards WHERE id=?", (key,)).rowcount:
                raise HTTPException(404, "Dashboard not found")

    @router.put("/dashboards/{key}")
    def update(key: str, body: Changes):
        check_private(storage, [body.name, body.description])
        fields = body.model_fields_set
        if not fields or any(getattr(body, k) is None for k in fields - {"description"}):
            raise HTTPException(422, "Provide dashboard changes.")
        data = encode(storage, body.config) if body.config is not None else None
        with storage.transaction() as db:
            db.execute("""UPDATE dashboards SET name=coalesce(?,name),
                description=CASE WHEN ? THEN ? ELSE description END,
                config_json=coalesce(?,config_json),updated_at=? WHERE id=?""",
                       (body.name, "description" in fields, body.description, data, now(), key))
            return read(db, key)

    @router.post("/dashboards/{key}/duplicate", status_code=201)
    def duplicate(key: str):
        with storage.transaction() as db:
            original = read(db, key)
            return insert(db, original["name"][:113].rstrip() + " (Copy)",
                          original["description"], encode(storage, original["config"]))

    @router.post("/dashboards/{key}/publish")
    def publish(key: str, body: Publication):
        stamp = now()
        with storage.transaction() as db:
            db.execute("UPDATE dashboards SET is_published=?,published_at=?,updated_at=? WHERE id=?",
                       (body.published, stamp if body.published else None, stamp, key))
            return read(db, key)

    @router.get("/published/{key}")
    def published(key: str):
        with storage.transaction() as db:
            return read(db, key, True)

    return router
