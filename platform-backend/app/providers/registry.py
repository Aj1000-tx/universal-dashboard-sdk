from app.providers.metabase import MetabaseCard
from app.providers.database import DatabaseProvider
from app.providers.rest import RestProvider
from app.providers.base import Provider, ProviderDescriptor, ProviderId


REGISTRY: dict[ProviderId, Provider | MetabaseCard] = {
    "native-sql": DatabaseProvider(),
    "rest": RestProvider(),
    "metabase": MetabaseCard(),
}


def descriptors(ids: tuple[ProviderId, ...]) -> list[ProviderDescriptor]:
    return [REGISTRY[key].describe() for key in ids]
