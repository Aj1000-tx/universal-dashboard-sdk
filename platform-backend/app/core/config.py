import os
from pathlib import Path

from dotenv import dotenv_values
from pydantic import AnyHttpUrl, BaseModel, ConfigDict, Field, field_validator

from app.providers.base import ProviderId

ROOT = Path(__file__).resolve().parents[2]
LOCAL_ORIGINS = tuple(
    f"http://{host}:{port}"
    for port in (4200, 4201, 4202)
    for host in ("localhost", "127.0.0.1")
)


class Settings(BaseModel):
    model_config = ConfigDict(frozen=True, hide_input_in_errors=True)
    name: str = Field(default="Universal Dashboard Platform", min_length=1)
    database_targets: tuple[str, ...] = ("127.0.0.1:55432",)
    api_targets: tuple[str, ...] = (
        "GET http://127.0.0.1:8011/districts",
        "POST http://127.0.0.1:8011/query",
    )
    env: str = "development"
    host: str = "127.0.0.1"
    port: int = Field(default=8000, ge=1, le=65535)
    origins: tuple[str, ...] = LOCAL_ORIGINS
    db: Path = ROOT / "data/platform.sqlite3"
    providers: tuple[ProviderId, ...] = ("native-sql", "rest", "metabase")

    @field_validator("origins")
    @classmethod
    def exact_origins(cls, values: tuple[str, ...]) -> tuple[str, ...]:
        for value in values:
            url = AnyHttpUrl(value)
            if (
                "*" in value or url.username or url.password or url.path != "/"
                or url.query is not None or url.fragment is not None
                or str(url).rstrip("/") != value
            ):
                raise ValueError("Use exact HTTP origins without credentials, paths or wildcards")
        return values

    @field_validator("db")
    @classmethod
    def resolve_db(cls, path: Path) -> Path:
        return ROOT / path

    @classmethod
    def load(cls) -> "Settings":
        env = {**dotenv_values(ROOT / ".env", interpolate=False), **os.environ}
        values = {}
        for field in cls.model_fields:
            raw = env.get("PLATFORM_" + field.upper())
            if raw is not None:
                if field in ("origins", "providers", "database_targets", "api_targets"):
                    values[field] = tuple(dict.fromkeys(s.strip() for s in raw.split(",") if s.strip()))
                else:
                    values[field] = raw
        return cls.model_validate(values)
