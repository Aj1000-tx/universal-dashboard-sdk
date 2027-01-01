import sqlite3
from contextlib import asynccontextmanager

import uvicorn
from fastapi import FastAPI
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from starlette.middleware.trustedhost import TrustedHostMiddleware

from app.api.dashboards import dashboard_routes
from app.api.metrics import metric_routes
from app.api.questions import question_routes
from app.api.routes import routes
from app.api.sources import source_routes
from app.providers.source import SourceError
from app.core.config import Settings
from app.storage.metadata import MetadataStore
from app.storage.sources import Sources

VERSION = "0.1.0"


def create_app(settings: Settings) -> FastAPI:
    store = MetadataStore(settings.db)

    @asynccontextmanager
    async def lifespan(_: FastAPI):
        store.initialize()
        yield

    api = FastAPI(title=settings.name, version=VERSION, lifespan=lifespan)
    api.add_middleware(
        CORSMiddleware,
        allow_origins=list(settings.origins),
        allow_methods=["GET", "POST", "PUT", "DELETE"],
        allow_headers=["Content-Type"],
        allow_credentials=False,
    )
    api.add_middleware(TrustedHostMiddleware, allowed_hosts=["localhost", "127.0.0.1"])

    @api.middleware("http")
    async def local_only(request, call_next):
        origin = request.headers.get("origin")
        if origin and origin not in settings.origins and origin != str(request.base_url).rstrip("/"):
            return JSONResponse({"detail": "Origin denied."}, status_code=403)
        content_type = request.headers.get("content-type", "").split(";")[0]
        if request.method in ("POST", "PUT") and content_type != "application/json":
            return JSONResponse({"detail": "JSON required."}, status_code=415)
        response = await call_next(request)
        response.headers["Cache-Control"] = "no-store"
        return response

    @api.exception_handler(SourceError)
    async def rejected(_, error):
        return JSONResponse({"detail": str(error)}, status_code=400)

    @api.exception_handler(RequestValidationError)
    async def invalid(request, error):
        if request.url.path.startswith("/api/dashboards"):
            return JSONResponse({"detail": "Check dashboard name, description and configuration."}, status_code=422)
        if request.url.path.startswith("/api/questions"):
            return JSONResponse({"detail": "Check the selected fields, grouping, filters and row limit (1 to 1,000)."},
                                status_code=422)
        return JSONResponse({"detail": "Check required settings, port and timeout."}, status_code=422)

    @api.exception_handler(sqlite3.Error)
    async def storage_error(_, error):
        return JSONResponse({"detail": "Local metadata storage unavailable."}, status_code=503)

    sources = Sources(settings.db)
    api.state.sources = sources
    api.include_router(dashboard_routes(sources))
    api.include_router(metric_routes(sources))
    api.include_router(source_routes(settings, sources))
    api.include_router(question_routes(settings, sources))
    api.include_router(routes(settings, store, VERSION))
    return api


settings = Settings.load()
app = create_app(settings)

if __name__ == "__main__":
    uvicorn.run(app, host=settings.host, port=settings.port, access_log=False)
