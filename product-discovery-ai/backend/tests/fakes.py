"""TEST-ONLY fakes for research sources. They return fixed fixture documents
and never touch the network. Not used by the application."""
from __future__ import annotations

from datetime import datetime, timezone

from app.sources.base import SourceDoc, SourceError, SourceUnavailable

FIXTURE_POSTS = [
    ("How can I stop my desk cables from tangling? So annoying", "Cables keep falling behind the desk. I tried zip ties but it's a mess. Is there a product that holds them?"),
    ("Desk cables keep falling behind the desk", "Frustrating: every morning the charger cable falls. Would pay for a good cable holder."),
    ("Best way to keep charging cables organized on desk", "Looking for a cable organizer that sticks to the desk edge. I bought one and it broke after a week."),
    ("Cable clutter under desk drives me crazy", "Any recommendations? DIY with duct tape fell apart. I want a cable organizer tray."),
    ("How do I keep my dog's water bowl from spilling", "My dog keeps tipping the bowl. Annoying puddles every day."),
]


class FakeSE:
    name = "stackexchange"
    title = "Fake SE"
    usage_hook = None
    request_guard = None
    settings = None

    def _hit(self, op):
        if self.request_guard:
            self.request_guard()
        if self.usage_hook:
            self.usage_hook(self.name, op, 5, True)

    def __init__(self, fail_times: int = 0):
        self.calls = 0
        self.fail_times = fail_times

    def configured(self):
        return True

    def search(self, query, site, pagesize=20):
        self.calls += 1
        self._hit("search")
        if self.calls <= self.fail_times:
            raise SourceError("simulated outage")
        out = []
        for i, (t, b) in enumerate(FIXTURE_POSTS):
            out.append(SourceDoc(source_type=f"stackexchange:{site}", url=f"https://{site}.example/q/{i}", title=t, text=b,
                                 published_at=datetime(2025, 5, 1, tzinfo=timezone.utc), metrics={"views": 3000 + i * 100, "score": 5}))
        return out

    class client:  # noqa: N801
        @staticmethod
        def close():
            pass


class FakeHN(FakeSE):
    name = "hackernews"

    def search(self, query, hits=20):
        self._hit("search")
        return [SourceDoc(source_type="hackernews", url="https://news.ycombinator.com/item?id=1", title="My cable organizer setup",
                          text="I hate when cables fall. Bought a cable organizer, works great.", metrics={"points": 40, "comments": 10, "total_hits": 120})]


class FakeWiki(FakeSE):
    name = "wikipedia_pageviews"

    def resolve_title(self, topic):
        raise SourceUnavailable("blocked in tests")

    def monthly_views(self, article, months=24):
        self._hit("pageviews")
        series = [(f"2025{m:02d}", 1000) for m in range(1, 13)] + [(f"2026{m:02d}", 1300) for m in range(1, 13)]
        return {"article": article, "url": f"https://en.wikipedia.org/wiki/{article}", "series": series}


class FakeRecalls(FakeSE):
    name = "cpsc_recalls"

    def search(self, product_name):
        return []


class FakeUnconfigured(FakeSE):
    def __init__(self, name):
        super().__init__()
        self.name = name

    def configured(self):
        return False


def fake_sources(fail_times: int = 0):
    return {
        "stackexchange": FakeSE(fail_times), "hackernews": FakeHN(), "wikipedia_pageviews": FakeWiki(), "cpsc_recalls": FakeRecalls(),
        "openfda": FakeRecalls(), "reddit": FakeUnconfigured("reddit"), "ebay": FakeUnconfigured("ebay"),
        "aliexpress": FakeUnconfigured("aliexpress"), "cjdropshipping": FakeUnconfigured("cjdropshipping"),
        "meta_ad_library": FakeUnconfigured("meta_ad_library"),
    }
