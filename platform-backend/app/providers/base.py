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
    """Discovery only. No business-data operations are authorized in this phase."""

    def describe(self) -> ProviderDescriptor: ...
