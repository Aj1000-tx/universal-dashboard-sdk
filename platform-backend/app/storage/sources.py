import json
import sqlite3
from contextlib import closing, contextmanager
from threading import RLock
from uuid import uuid4

from fastapi import HTTPException

from app.providers.source import Source


class Sources:
    """Persist public fields only. Request values live in this process until restart."""

    def __init__(self, path):
        self.path = path
        self.sessions: dict[str, Source] = {}
        self.lock = RLock()

    @contextmanager
    def transaction(self):
        with closing(sqlite3.connect(self.path, timeout=2)) as db, db:
            db.execute("PRAGMA foreign_keys=ON")
            yield db

    def list(self):
        with self.lock, self.transaction() as db:
            return [{"id": key, **json.loads(data), "session": key in self.sessions}
                    for key, data in db.execute("SELECT source_id, settings FROM source_settings ORDER BY rowid")]

    def one(self, key):
        for item in self.list():
            if item["id"] == key:
                return item
        raise HTTPException(404, "Connection not found.")

    def save(self, source: Source, key=None):
        with self.lock:
            if key:
                self.one(key)
            key = key or uuid4().hex
            with self.transaction() as db:
                db.execute("""INSERT INTO data_sources VALUES (?, ?, ?)
                    ON CONFLICT(id) DO UPDATE SET name=excluded.name, provider_id=excluded.provider_id""",
                           (key, source.name, source.provider))
                db.execute("INSERT OR REPLACE INTO source_settings VALUES (?, ?)",
                           (key, json.dumps(source.public())))
            self.sessions[key] = source
            return self.one(key)

    def delete(self, key):
        with self.lock:
            self.one(key)
            with self.transaction() as db:
                if db.execute("SELECT 1 FROM saved_questions WHERE source_id=? LIMIT 1", (key,)).fetchone():
                    raise HTTPException(409, "This connection is used by saved questions.")
                db.execute("DELETE FROM data_sources WHERE id=?", (key,))
            self.sessions.pop(key, None)
