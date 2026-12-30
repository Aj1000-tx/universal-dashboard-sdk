from contextlib import asynccontextmanager

import uvicorn
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.api.routes import routes
from app.core.config import Settings
from app.storage.metadata import MetadataStore

VERSION = "0.1.0"


def create_app(settings: Settings) -> FastAPI:
    store = MetadataStore(settings.db)

    @asynccontextmanager
    async def lifespan(_: FastAPI):
        store.initialize()
        yield

    api = FastAPI(title=settings.name, version=VERSION, lifespan=lifespan)
    api.add_middleware(
        CORSMiddleware, allow_origins=list(settings.origins), allow_methods=["GET"],
        allow_credentials=False,
    )
    api.include_router(routes(settings, store, VERSION))
    return api


settings = Settings.load()
app = create_app(settings)

if __name__ == "__main__":
    uvicorn.run(app, host=settings.host, port=settings.port, access_log=False)
