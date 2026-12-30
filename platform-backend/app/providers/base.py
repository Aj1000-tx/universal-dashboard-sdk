from typing import Literal, Protocol

from pydantic import BaseModel, ConfigDict

ProviderId = Literal["native-sql", "rest", "metabase"]


class ProviderDescriptor(BaseModel):
    model_config = ConfigDict(frozen=True)
    id: ProviderId
    name: str
    status: Literal["planned", "implemented"] = "planned"
    operational: bool = False


class Provider(Protocol):
    """Bounded operations executed only after destination checks."""

    def run(self, source, action: str, schema: str, table_name: str) -> dict: ...

    def describe(self) -> ProviderDescriptor: ...
