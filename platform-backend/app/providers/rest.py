import json
import re
from http.client import HTTPConnection, HTTPSConnection
from time import monotonic
from urllib.parse import urlencode, urlsplit

from app.providers.base import ProviderDescriptor
from app.providers.source import Source, SourceError, address, redact

LIMIT = 256 * 1024
BLOCKED = {"host", "content-length", "transfer-encoding", "connection", "expect",
           "upgrade", "te", "trailer", "accept-encoding", "forwarded", "via"}


def extract(data, path):
    for part in path.split(".") if path else ():
        if isinstance(data, dict) and part in data:
            data = data[part]
        elif isinstance(data, list) and part.isdecimal() and int(part) < len(data):
            data = data[int(part)]
        else:
            raise SourceError("Response path was not found. Clear it to inspect the root.")
    return data


def bounded(value):
    if isinstance(value, list):
        return [bounded(item) for item in value[:50]]
    if isinstance(value, dict):
        return {k: bounded(v) for k, v in value.items()}
    return value


def collect(value, secrets):
    if isinstance(value, dict):
        for item in value.values():
            collect(item, secrets)
    elif isinstance(value, list):
        for item in value:
            collect(item, secrets)
    elif isinstance(value, str) and value:
        secrets.add(value)
        secrets.update(value.split())


class RestProvider:
    def describe(self):
        return ProviderDescriptor(id="rest", name="REST API", status="implemented", operational=True)

    def run(self, source: Source, action: str, schema: str, table_name: str, *, public_params=None):
        if action not in ("test", "preview"):
            raise SourceError("Database discovery requires a database connection.")
        endpoint = urlsplit(source.url)
        params = {k: v.get_secret_value() for k, v in source.params.items()}
        outgoing = {**params, **(public_params or {})}
        headers = {k.lower(): v.get_secret_value() for k, v in source.headers.items()}
        for key, value in headers.items():
            if (not re.fullmatch("[a-z0-9_-]+", key) or key in BLOCKED
                    or key.startswith(("proxy-", "x-forwarded-", "x-http-", "x-original-", "x-rewrite-"))
                    or not value.isprintable()):
                raise SourceError("Unsupported request header.")
        raw = source.body.get_secret_value()
        if raw and source.method != "POST":
            raise SourceError("Only POST can have a body.")
        if len(raw.encode()) > 32768 or len(urlencode(outgoing)) > 8192 or sum(map(len, headers.values())) > 16384:
            raise SourceError("Request exceeds the local size limit.")
        secrets = set()
        collect(headers, secrets)
        collect(params, secrets)
        if raw:
            try:
                collect(json.loads(raw), secrets)
            except ValueError:
                raise SourceError("Enter a valid JSON body.") from None
            headers["content-type"] = "application/json"
        headers["accept-encoding"] = "identity"
        path = (endpoint.path or "/") + ("?" + urlencode(outgoing) if outgoing else "")
        transport = HTTPSConnection if endpoint.scheme == "https" else HTTPConnection
        conn = transport(address(endpoint.hostname or ""), endpoint.port, timeout=source.timeout)
        deadline = monotonic() + source.timeout
        try:
            conn.request(source.method, path, raw.encode() if raw else None, headers)
            with conn.getresponse() as response:
                if not 200 <= response.status < 300:
                    raise SourceError(f"API returned HTTP {response.status}. Redirects are disabled.")
                if response.getheader("Content-Encoding", "identity") != "identity":
                    raise SourceError("Compressed responses are disabled.")
                buf = bytearray()
                while chunk := response.read1(16384):
                    buf.extend(chunk)
                    if len(buf) > LIMIT or monotonic() > deadline:
                        raise SourceError("Response exceeded 256 KiB or the time limit.")
        finally:
            conn.close()
        try:
            payload = json.loads(buf)
            json.dumps(payload, allow_nan=False)
        except ValueError:
            raise SourceError("Expected a JSON response.") from None
        data = bounded(redact(payload, secrets))
        selected = extract(data, source.path)
        records = selected if isinstance(selected, list) else [selected]
        fields = sorted({k for row in records if isinstance(row, dict) for k in row})
        return {"json": data, "fields": fields}
