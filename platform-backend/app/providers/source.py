from ipaddress import IPv4Address
from typing import Literal
from urllib.parse import urlsplit

from pydantic import BaseModel, ConfigDict, Field, SecretStr, model_validator

from app.core.config import Settings


class SourceError(Exception):
    """Only fixed, user-facing messages may cross this boundary."""


def address(host: str) -> str:
    if host == "localhost":
        return "127.0.0.1"
    try:
        ip = IPv4Address(host)
    except ValueError:
        raise SourceError("Use localhost or an approved numeric IPv4 address.") from None
    if ip.is_link_local or ip.is_unspecified or ip.is_multicast or ip.is_reserved:
        raise SourceError("This network address is blocked.")
    return str(ip)


class Source(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True, hide_input_in_errors=True)
    name: str = Field(min_length=1, max_length=100)
    kind: Literal["postgresql", "mariadb", "mysql", "rest"]
    timeout: int = Field(default=5, ge=1, le=15)
    host: str = Field(default="", max_length=64)
    port: int = Field(default=55432, ge=1, le=65535)
    database: str = Field(default="", max_length=100)
    username: str = Field(default="", max_length=100)
    password: SecretStr = Field(default=SecretStr(""), repr=False)
    url: str = Field(default="", max_length=1024)
    method: Literal["GET", "POST"] = "GET"
    path: str = Field(default="", max_length=256)
    headers: dict[str, SecretStr] = Field(default_factory=dict, max_length=24, repr=False)
    params: dict[str, SecretStr] = Field(default_factory=dict, max_length=24, repr=False)
    body: SecretStr = Field(default=SecretStr(""), repr=False)

    @model_validator(mode="after")
    def required(self):
        if self.kind != "rest" and not (self.host and self.database and self.username):
            raise ValueError("Missing database settings")
        if self.kind == "rest" and not self.url:
            raise ValueError("Missing URL")
        return self

    @property
    def provider(self) -> Literal["native-sql", "rest"]:
        return "rest" if self.kind == "rest" else "native-sql"

    def public(self) -> dict:
        fields = {"name", "kind", "timeout"}
        fields.update({"url", "method", "path"} if self.kind == "rest"
                      else {"host", "port", "database", "username"})
        return self.model_dump(include=fields)

    def authorize(self, settings: Settings) -> None:
        if self.provider not in settings.providers:
            raise SourceError("This provider is disabled.")
        if self.kind != "rest":
            if not self.password.get_secret_value():
                raise SourceError("Enter a password for the read-only database account.")
            if any(char in self.database for char in ("=", "/", ":", "\\")):
                raise SourceError("Enter a database name without connection options.")
            if f"{address(self.host)}:{self.port}" not in settings.database_targets:
                raise SourceError("Database destination is not on the platform allowlist.")
            return
        if f"{self.method} {self.url}" not in settings.api_targets:
            raise SourceError("API method or URL is not on the platform allowlist.")
        parsed = urlsplit(self.url)
        ip = address(parsed.hostname or "")
        if (parsed.scheme not in ("http", "https") or parsed.username is not None
                or parsed.password is not None or parsed.query or parsed.fragment
                or (parsed.scheme == "http" and not IPv4Address(ip).is_loopback)):
            raise SourceError("Use a credential-free HTTPS endpoint or a local HTTP demo URL.")


def redact(value, secrets: set[str]):
    if isinstance(value, dict):
        return {redact(str(k), secrets): redact(v, secrets) for k, v in value.items()}
    if isinstance(value, list):
        return [redact(v, secrets) for v in value]
    if str(value) in secrets:
        return "[redacted]"
    if isinstance(value, str):
        for token in secrets:
            if len(token) >= 3:
                value = value.replace(token, "[redacted]")
    return value
