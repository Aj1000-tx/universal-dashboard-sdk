from dataclasses import dataclass

from app.providers.base import Provider, ProviderDescriptor, ProviderId


@dataclass(frozen=True)
class PlannedProvider:
    id: ProviderId
    name: str

    def describe(self) -> ProviderDescriptor:
        return ProviderDescriptor(id=self.id, name=self.name)


REGISTRY: dict[ProviderId, Provider] = {
    "native-sql": PlannedProvider("native-sql", "Native SQL"),
    "rest": PlannedProvider("rest", "REST API"),
    "metabase": PlannedProvider("metabase", "Metabase"),
}


def descriptors(ids: tuple[ProviderId, ...]) -> list[ProviderDescriptor]:
    return [REGISTRY[key].describe() for key in ids]
