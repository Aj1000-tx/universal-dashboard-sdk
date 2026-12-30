from typing import Literal

from fastapi import APIRouter, Response
from pydantic import BaseModel

from app.core.config import Settings
from app.providers.base import ProviderDescriptor
from app.providers.registry import descriptors
from app.storage.metadata import MetadataStore


class Health(BaseModel):
    status: Literal["ok", "unavailable"]
    name: str
    version: str


class Providers(BaseModel):
    status: Literal["ok"] = "ok"
    providers: list[ProviderDescriptor]


def routes(settings: Settings, store: MetadataStore, version: str) -> APIRouter:
    router = APIRouter(prefix="/api")

    @router.get("/health", responses={503: {"model": Health}})
    def health(response: Response) -> Health:
        ready = store.ready()
        response.headers["Cache-Control"] = "no-store"
        if not ready:
            response.status_code = 503
        return Health(status="ok" if ready else "unavailable", name=settings.name, version=version)

    @router.get("/providers")
    def providers() -> Providers:
        return Providers(providers=descriptors(settings.providers))

    return router
