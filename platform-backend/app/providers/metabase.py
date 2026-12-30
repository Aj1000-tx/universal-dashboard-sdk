"""Explicit one-shot card import. No viewer request can initiate an upstream POST."""
from datetime import date
import json
from math import isfinite
import re
from urllib.parse import urlsplit

import httpx

from app.providers.base import ProviderDescriptor


class MetabaseCard:
    def describe(self):
        return ProviderDescriptor(id="metabase", name="Metabase card snapshot",
                                  status="implemented", operational=True)

    def run(self, origin, card, key, *, transport=None):
        url = urlsplit(origin)
        local = url.scheme == "http" and url.hostname in ("localhost", "127.0.0.1")
        if (not url.hostname or url.username is not None or url.password is not None or
                url.query or url.fragment or url.path not in ("", "/") or
                (not local and url.scheme != "https") or not re.fullmatch("[1-9][0-9]*", card) or not key):
            raise ValueError("Specify a trusted origin, positive card ID and API key.")
        endpoint = origin.rstrip("/") + "/api/card/" + card + "/query/json"
        with httpx.Client(transport=transport, trust_env=False, timeout=10, follow_redirects=False) as client:
            with client.stream("POST", endpoint, headers={"x-api-key": key, "accept-encoding": "identity"},
                               data={"parameters": "[]"}) as response:
                response.raise_for_status()
                if response.headers.get("content-encoding", "identity") != "identity":
                    raise ValueError("Compressed exports unsupported")
                raw = bytearray()
                for part in response.iter_bytes():
                    raw.extend(part)
                    if len(raw) > 262144:
                        raise ValueError("Card exceeds 256 KiB")
        rows = json.loads(raw)
        if not isinstance(rows, list) or not 1 <= len(rows) <= 50:
            raise ValueError("Expected 1 to 50 card records")
        result = []
        for row in rows:
            region, day, value = row["district"], row["sale_date"], float(row["sales"])
            if region not in ("East", "North", "South", "West") or not isfinite(value):
                raise ValueError("Invalid sales data")
            result.append(dict(district=region, sale_date=date.fromisoformat(day).isoformat(), sales=value))
        return result
