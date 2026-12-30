import json
from uuid import uuid4

from fastapi import APIRouter, HTTPException

from app.core.config import Settings
from app.providers.source import SourceError
from app.queries.engine import api_query, database_query
from app.queries.model import Query, Refresh, Run, Save
from app.storage.sources import Sources


def question_routes(settings: Settings, sources: Sources):
    router = APIRouter(prefix="/api/questions", tags=["Questions"])

    def execute(query: Query, confirm_post: bool):
        with sources.lock:
            source = sources.sessions.get(query.source_id)
        if source is None:
            raise HTTPException(409, "Connection unavailable. Re-enter private values in Data Sources.")
        source.authorize(settings)
        if source.kind == "rest" and source.method == "POST" and not confirm_post:
            raise HTTPException(409, "POST requires explicit confirmation before each run.")
        try:
            result = api_query(source, query) if source.kind == "rest" else database_query(source, query)
        except SourceError:
            raise
        except Exception:
            raise SourceError("Query failed. Check fields, permissions, connection and timeout.") from None
        return {"status": "ok", **result}

    @router.post("/run")
    def run(request: Run):
        return execute(request.query, request.confirm_post)

    @router.post("", status_code=201)
    def save(request: Save):
        key = uuid4().hex
        with sources.lock, sources.transaction() as db:
            sources.one(request.query.source_id)
            db.execute("INSERT INTO saved_questions (id,name,source_id) VALUES (?,?,?)",
                       (key, request.name, request.query.source_id))
            db.execute("INSERT INTO question_definitions (question_id,definition) VALUES (?,?)",
                       (key, request.query.model_dump_json()))
        return {"id": key, "name": request.name, "query": request.query}

    @router.get("")
    def questions():
        with sources.transaction() as db:
            rows = db.execute("""SELECT q.id, q.name, d.definition FROM saved_questions q
                                 JOIN question_definitions d ON q.id=d.question_id ORDER BY q.rowid DESC""")
            return {"questions": [{"id": key, "name": name, "query": json.loads(data)}
                                  for key, name, data in rows]}

    @router.post("/{key}/run")
    def refresh(key: str, request: Refresh):
        with sources.transaction() as db:
            row = db.execute("SELECT definition FROM question_definitions WHERE question_id=?", (key,)).fetchone()
        if row is None:
            raise HTTPException(404, "Saved question unavailable on this platform.")
        return execute(Query.model_validate_json(row[0]), request.confirm_post)

    return router
