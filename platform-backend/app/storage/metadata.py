import sqlite3
from contextlib import closing
from pathlib import Path


class MetadataStore:
    """Local platform metadata only. No business database sessions or credentials."""

    def __init__(self, path: Path):
        self.path = path

    def initialize(self) -> None:
        self.path.parent.mkdir(parents=True, exist_ok=True)
        with closing(sqlite3.connect(self.path, timeout=2)) as db:
            db.executescript("""
                BEGIN;
                CREATE TABLE IF NOT EXISTS data_sources (
                    id TEXT PRIMARY KEY NOT NULL,
                    name TEXT NOT NULL,
                    provider_id TEXT NOT NULL
                );
                CREATE TABLE IF NOT EXISTS saved_questions (
                    id TEXT PRIMARY KEY NOT NULL,
                    name TEXT NOT NULL,
                    source_id TEXT NOT NULL REFERENCES data_sources(id)
                );
                CREATE TABLE IF NOT EXISTS question_definitions (
                    question_id TEXT PRIMARY KEY NOT NULL REFERENCES saved_questions(id) ON DELETE CASCADE,
                    definition TEXT NOT NULL
                );
                CREATE TABLE IF NOT EXISTS dashboards (
                    id TEXT PRIMARY KEY NOT NULL,
                    name TEXT NOT NULL,
                    schema_version INTEGER NOT NULL,
                    config_json TEXT NOT NULL
                );
                CREATE TABLE IF NOT EXISTS source_settings (
                    source_id TEXT PRIMARY KEY NOT NULL REFERENCES data_sources(id) ON DELETE CASCADE,
                    settings TEXT NOT NULL
                );
                COMMIT;
            """)

    def ready(self) -> bool:
        try:
            with closing(sqlite3.connect(self.path.as_uri() + "?mode=ro", uri=True, timeout=1)) as db:
                count = db.execute(
                    "SELECT count(*) FROM sqlite_schema WHERE type='table' AND name IN (?, ?, ?, ?, ?)",
                    ("data_sources", "saved_questions", "dashboards", "source_settings", "question_definitions"),
                ).fetchone()[0]
                return count == 5
        except sqlite3.Error:
            return False
