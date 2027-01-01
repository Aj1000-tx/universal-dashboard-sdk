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

            # Upgrade the original four-column table without replacing user records.
            db.execute("BEGIN IMMEDIATE")
            if not db.execute("SELECT 1 FROM sqlite_master WHERE type='table' AND name='metrics'").fetchone():
                db.execute("""CREATE TABLE IF NOT EXISTS metrics (
                    id TEXT PRIMARY KEY, label TEXT NOT NULL, dataset TEXT NOT NULL,
                    field TEXT NOT NULL, aggregation TEXT NOT NULL,
                    schema_name TEXT NOT NULL, source_id TEXT
                );""")
                db.executemany("INSERT INTO metrics VALUES (?,?,'district_sales',?,?,'public',NULL)", [
                    ('sales', 'Total sales', 'sales', 'sum'),
                    ('orders', 'Transactions', '*', 'count'),
                    ('average', 'Average sale', 'sales', 'avg'),
                ])
            columns = {row[1] for row in db.execute("PRAGMA table_info(dashboards)")}
            for name, definition in {
                "description": "TEXT", "is_published": "INTEGER NOT NULL DEFAULT 0",
                "published_at": "TEXT", "created_at": "TEXT", "updated_at": "TEXT",
            }.items():
                if name not in columns:
                    db.execute(f"ALTER TABLE dashboards ADD COLUMN {name} {definition}")
            db.execute("""UPDATE dashboards SET created_at=strftime('%Y-%m-%dT%H:%M:%fZ','now'),
                          updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE created_at IS NULL""")
            db.commit()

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
