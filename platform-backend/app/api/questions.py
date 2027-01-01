import json
from uuid import uuid4

from fastapi import APIRouter, HTTPException

from app.core.config import Settings
from app.providers.source import SourceError
from app.queries.engine import api_query, database_query
from app.queries.model import Filter, Options, Query, Refresh, Run, Save, Sort
from app.storage.sources import Sources
from app.queries.preview_sql import SqlPreview, parse_sql
from app.api.dashboards import check_private


def question_routes(settings: Settings, sources: Sources):
    router = APIRouter(prefix="/api/questions", tags=["Questions"])

    def definition(key: str) -> Query:
        with sources.transaction() as db:
            row = db.execute("SELECT definition FROM question_definitions WHERE question_id=?", (key,)).fetchone()
        if row is None:
            raise HTTPException(404, "Saved question unavailable on this platform.")
        return Query.model_validate_json(row[0])

    def public_parameters(source):
        # Endpoint-specific public parameters, never headers or saved private inputs.
        allowed = {("GET", "http://127.0.0.1:8011/districts"): {"district": "text"}}
        reserved = {key.lower() for key in source.params}
        return {key: dtype for key, dtype in allowed.get((source.method, source.url), {}).items()
                if key.lower() not in reserved}

    def execute(query: Query, confirm_post: bool, *, parameters=None, describe=False, expected=None):
        with sources.lock:
            source = sources.sessions.get(query.source_id)
        if source is None:
            raise HTTPException(409, "Connection unavailable. Re-enter private values in Data Sources.")
        source.authorize(settings)
        if query.sql_mode:
            if source.kind == 'rest':
                raise SourceError("SQL requires a database connection.")
            query = query.model_copy(update={"limit": min(query.limit, 200)})
        if expected and (source.kind == "rest") != (expected == "rest"):
            raise SourceError("Choose a compatible source.")
        permitted = public_parameters(source) if source.kind == "rest" else {}
        if parameters and any(key not in permitted or not value.isprintable() for key, value in parameters.items()):
            raise SourceError("Unsupported or reserved query parameter.")
        if source.kind == "rest" and source.method == "POST" and not confirm_post:
            raise HTTPException(409, "POST requires explicit confirmation before each run.")
        try:
            result = (api_query(source, query, describe=describe, parameters=parameters)
                      if source.kind == "rest" else database_query(source, query, describe=describe))
            if describe:
                return {"fields": result, "parameters": permitted, "rest": source.kind == "rest"}
        except SourceError:
            raise
        except Exception:
            raise SourceError("Query failed. Check fields, permissions, connection and timeout.") from None
        kind = {"postgresql": "PostgreSQL", "mysql": "MySQL", "mariadb": "MariaDB", "rest": "REST API"}
        return {"status": "ok", **result, "connection": f"{kind[source.kind]} / {source.name}",
                "dataset": query.table or query.path or "REST response"}

    @router.post("/sql-preview")
    def preview(request: SqlPreview):
        check_private(sources, request.sqlQuery)
        query = parse_sql(request)
        if query.columns == ["*"]:
            fields = execute(query, False, describe=True)["fields"]
            if not fields or len(fields) > 50:
                raise SourceError("Select between 1 and 50 supported fields.")
            query = query.model_copy(update={"columns": list(fields)})
        return {**execute(query, False), "query": query}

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
        query = definition(key)
        # Never mutate the stored model. SQLAlchemy adds one WHERE predicate per filter (AND).
        sort = query.sort
        if request.sortDirection:
            outputs = list(query.group_by or query.columns)
            outputs.extend(f"{a.function}_{a.column}" if a.column else "count" for a in query.aggregates)
            column = sort[0].column if sort else outputs[-1]
            if query.aggregates and column in query.group_by:
                column = outputs[-1]
            sort = [Sort(column=column, direction=request.sortDirection), *sort[1:]]
        limit = request.limit or query.limit
        if query.sql_mode:
            limit = min(limit, query.limit, 200)
        combined = query.model_copy(update={"filters": [*query.filters, *request.filters],
                                            "limit": limit, "sort": sort})
        result = execute(combined, request.confirm_post, parameters=request.parameters)
        with sources.transaction() as db:
            name = db.execute("SELECT name FROM saved_questions WHERE id=?", (key,)).fetchone()[0]
        return {**result, "question": name}

    @router.post("/{key}/details")
    def details(key: str, request: Refresh):
        query = definition(key)
        # Restrict underlying records to the original projection and measure inputs.
        fields = [*query.group_by, *query.columns, *(a.column for a in query.aggregates if a.column)]
        if (query.source_id == getattr(sources, "government_demo_id", None)
                and query.schema_name == "public" and query.table == "government_cases"):
            fields = ["id", "filed", "district", "department", *fields]
        if not fields:
            raise SourceError("Select a dimension or measure column to inspect records.")
        detail = query.model_copy(update={
            "filters": [*query.filters, *request.filters],
            "columns": list(dict.fromkeys(fields)), "group_by": [], "aggregates": [],
            "sort": [], "limit": min(query.limit, 200),
        })
        return execute(detail, False, parameters=request.parameters)

    @router.get("/{key}/targets")
    def targets(key: str):
        return execute(definition(key), False, describe=True)

    @router.post("/options")
    def options(request: Options):
        field = request.field
        if request.kind == "question":
            result = execute(definition(request.id), False)
            if field not in [column["name"] for column in result["columns"]]:
                raise SourceError("Choose a question result column.")
        else:
            query = Query(source_id=request.id, schema_name=request.schema_name, table=request.table,
                          path=request.path, group_by=[field], sort=[Sort(column=field)],
                          filters=[Filter(column=field, op="not_null")], limit=200)
            result = execute(query, False, expected=request.kind)
        values = {str(row[field]).lower() if isinstance(row[field], bool) else str(row[field])
                  for row in result["rows"] if row.get(field) is not None and str(row[field]).strip()}
        return {"options": sorted((v for v in values if len(v) <= 500), key=lambda v: (v.casefold(), v))[:200]}

    return router
