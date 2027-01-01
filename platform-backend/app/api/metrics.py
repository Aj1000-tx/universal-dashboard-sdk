import sqlite3
from uuid import uuid4

from fastapi import APIRouter, HTTPException
from pydantic import Field, model_validator

from app.api.dashboards import check_private
from app.queries.model import Function, StrictModel


class Metric(StrictModel):
    label: str = Field(min_length=1, max_length=100)
    dataset: str = Field(min_length=1, max_length=128)
    field: str = Field(min_length=1, max_length=128)
    aggregation: Function
    schema_name: str = Field(default="public", max_length=128)
    source_id: str | None = Field(None, pattern="^[a-f0-9]{32}$")

    @model_validator(mode="after")
    def validate_metric(self):
        if not all(v.strip() for v in (self.label, self.dataset, self.field)):
            raise ValueError("Blank metric field")
        if self.field == "*" and self.aggregation != "count":
            raise ValueError("Only COUNT supports all records")
        return self


def metric_routes(storage):
    router = APIRouter(prefix="/api/metrics")

    def values(body):
        check_private(storage, body.model_dump())
        if body.source_id:
            storage.one(body.source_id)
        return (body.label.strip(), body.dataset, body.field, body.aggregation, body.schema_name, body.source_id)

    def require(cursor):
        if not cursor.rowcount:
            raise HTTPException(404, "Metric not found")

    @router.get("")
    def listing():
        with storage.transaction() as db:
            db.row_factory = sqlite3.Row
            return {"metrics": [dict(row) for row in db.execute("SELECT * FROM metrics ORDER BY label,id")]}

    @router.get("/{key}")
    def get(key: str):
        with storage.transaction() as db:
            db.row_factory = sqlite3.Row
            row = db.execute("SELECT * FROM metrics WHERE id=?", (key,)).fetchone()
            if not row:
                raise HTTPException(404, "Metric not found")
            return dict(row)

    @router.post("", status_code=201)
    def create(body: Metric):
        key = uuid4().hex
        with storage.transaction() as db:
            db.execute("INSERT INTO metrics VALUES (?,?,?,?,?,?,?)", (key, *values(body)))
        return get(key)

    @router.put("/{key}")
    def update(key: str, body: Metric):
        with storage.transaction() as db:
            require(db.execute("""UPDATE metrics SET label=?, dataset=?, field=?, aggregation=?,
                                schema_name=?, source_id=? WHERE id=?""", (*values(body), key)))
        return get(key)

    @router.delete("/{key}", status_code=204)
    def delete(key: str):
        with storage.transaction() as db:
            require(db.execute("DELETE FROM metrics WHERE id=?", (key,)))

    return router
