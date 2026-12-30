from dataclasses import dataclass

from app.providers.database import DatabaseProvider
from app.providers.rest import RestProvider
from app.providers.base import Provider, ProviderDescriptor, ProviderId


@dataclass(frozen=True)
class PlannedProvider:
    id: ProviderId
    name: str

    def run(self, *args):
        raise NotImplementedError

    def describe(self) -> ProviderDescriptor:
        return ProviderDescriptor(id=self.id, name=self.name)


REGISTRY: dict[ProviderId, Provider] = {
    "native-sql": DatabaseProvider(),
    "rest": RestProvider(),
    "metabase": PlannedProvider("metabase", "Metabase"),
}


def descriptors(ids: tuple[ProviderId, ...]) -> list[ProviderDescriptor]:
    return [REGISTRY[key].describe() for key in ids]
