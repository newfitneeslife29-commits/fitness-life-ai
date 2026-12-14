"""Source adapters against MOCKED HTTP (respx). No real request is made."""
import httpx
import pytest
import respx

from app.sources.base import HttpSource, SourceError, SourceUnavailable
from app.sources.public import HackerNewsSource, StackExchangeSource

SE = "https://api.stackexchange.com/2.3/search/advanced"


@pytest.fixture(autouse=True)
def _reset():
    HttpSource._host_cooldown.clear()
    HttpSource._cooldown_reason.clear()
    HttpSource._host_last_call.clear()
    yield
    HttpSource._host_cooldown.clear()
    HttpSource._cooldown_reason.clear()


def se():
    s = StackExchangeSource()
    s.min_interval_s = 0
    return s


@respx.mock
def test_stackexchange_parses_and_reports_usage():
    respx.get(SE).mock(return_value=httpx.Response(200, json={"items": [
        {"link": "https://lifehacks.stackexchange.com/q/1", "title": "Cables &amp; mess", "body": "<p>So <b>annoying</b></p>",
         "creation_date": 1700000000, "view_count": 1200, "score": 4}], "quota_remaining": 250}))
    calls = []
    s = se()
    s.usage_hook = lambda *a: calls.append(a)
    docs = s.search("cable", "lifehacks")
    assert docs[0].title == "Cables & mess" and docs[0].text == "So annoying"
    assert docs[0].metrics["views"] == 1200
    assert calls and calls[0][0] == "stackexchange"


@respx.mock
def test_throttle_opens_circuit_without_more_requests():
    route = respx.get(SE).mock(return_value=httpx.Response(429, text="<html>Too many requests</html>", headers={"content-type": "text/html"}))
    s = se()
    with pytest.raises(SourceError):
        s.search("a", "diy")
    n = route.call_count
    with pytest.raises(SourceError, match="rate limited.*no request sent"):
        s.search("b", "diy")
    assert route.call_count == n  # breaker open: nothing sent


@respx.mock
def test_unreachable_host_fails_fast_with_honest_message():
    route = respx.get("https://hn.algolia.com/api/v1/search").mock(side_effect=httpx.ConnectError("refused"))
    s = HackerNewsSource()
    with pytest.raises(SourceUnavailable, match="cannot reach"):
        s.search("x")
    with pytest.raises(SourceError, match="unreachable"):
        s.search("y")
    assert route.call_count == 1


@respx.mock
def test_auth_refusal_is_unavailable_not_retried():
    route = respx.get(SE).mock(return_value=httpx.Response(403, json={"error": "forbidden"}))
    with pytest.raises(SourceUnavailable):
        se().search("x", "diy")
    assert route.call_count == 1


def test_request_guard_blocks_before_sending():
    from app.usage import RequestLimitExceeded

    with respx.mock(assert_all_called=False) as m:
        route = m.get(SE).mock(return_value=httpx.Response(200, json={"items": []}))
        s = se()

        def guard():
            raise RequestLimitExceeded("cap")

        s.request_guard = guard
        with pytest.raises(RequestLimitExceeded):
            s.search("x", "diy")
        assert route.call_count == 0
