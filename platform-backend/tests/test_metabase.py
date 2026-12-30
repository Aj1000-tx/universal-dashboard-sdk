import httpx
import pytest

from app.providers.metabase import MetabaseCard


def test_card_projection():
    def reply(request):
        assert request.method == "POST" and request.url.path == "/api/card/7/query/json"
        assert request.headers["x-api-key"] == "fixture"
        return httpx.Response(200, json=[dict(district="East", sales="42", sale_date="2026-10-02", extra=1)])

    rows = MetabaseCard().run("https://example.invalid", "7", "fixture", transport=httpx.MockTransport(reply))
    assert rows == [dict(district="East", sales=42, sale_date="2026-10-02")]


def test_no_redirect_or_untrusted_path():
    redirect = httpx.MockTransport(lambda req: httpx.Response(302, headers={"location": "/other"}))
    with pytest.raises(httpx.HTTPStatusError):
        MetabaseCard().run("https://example.invalid", "7", "fixture", transport=redirect)
    with pytest.raises(ValueError):
        MetabaseCard().run("http://example.invalid", "7", "fixture", transport=redirect)
