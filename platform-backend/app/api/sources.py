from typing import Literal

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, ConfigDict, Field

from app.core.config import Settings
from app.providers.registry import REGISTRY
from app.providers.source import Source, SourceError
from app.storage.sources import Sources


class Operation(BaseModel):
    model_config = ConfigDict(extra="forbid")
    confirm_post: bool = False
    schema_name: str = Field(default="", max_length=128)
    table: str = Field(default="", max_length=128)


class Probe(Operation):
    source: Source


def source_routes(settings: Settings):
    router = APIRouter(prefix="/api/sources", tags=["Data sources"])
    storage = Sources(settings.db)

    def execute(source, action, operation):
        source.authorize(settings)
        if source.kind == "rest" and source.method == "POST" and not operation.confirm_post:
            raise SourceError("Explicit approval is required for each read-only POST.")
        implementation = REGISTRY[source.provider]
        try:
            result = implementation.run(source, action, operation.schema_name, operation.table)
        except SourceError:
            raise
        except Exception:
            raise SourceError("Connection failed. Check destination, credentials, permissions and timeout.") from None
        return {"status": "ok", **result}

    @router.get("")
    def listing():
        return {"status": "ok", "sources": storage.list()}

    @router.post("/test")
    def test(probe: Probe):
        return execute(probe.source, "test", probe)

    @router.post("", status_code=201)
    def create(source: Source):
        source.authorize(settings)
        return {"status": "ok", "source": storage.save(source)}

    @router.get("/{key}")
    def detail(key: str):
        return {"status": "ok", "source": storage.one(key)}

    @router.put("/{key}")
    def update(key: str, source: Source):
        source.authorize(settings)
        return {"status": "ok", "source": storage.save(source, key)}

    @router.delete("/{key}")
    def delete(key: str):
        storage.delete(key)
        return {"status": "ok"}

    @router.post("/{key}/{action}")
    def run(key: str, action: Literal["test", "schemas", "tables", "columns", "preview"], operation: Operation):
        with storage.lock:
            storage.one(key)
            source = storage.sessions.get(key)
        if not source:
            raise HTTPException(409, "Session expired. Re-enter credentials and request values and save.")
        return execute(source, action, operation)

    return router
