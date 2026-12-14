"""Key-free official APIs. All verified reachable from the development
environment on 2026-12-14 (see TEST_REPORT.md)."""
from __future__ import annotations

from datetime import date, datetime, timedelta, timezone
from typing import Any
from urllib.parse import quote

from ..services.text import clean_html
from .base import HttpSource, SourceDoc

# Stack Exchange consumer-oriented sites mapped to research categories.
SE_SITES: dict[str, list[str]] = {
    "home organization": ["lifehacks", "diy"],
    "kitchen": ["cooking", "lifehacks"],
    "cleaning": ["lifehacks", "diy"],
    "pets": ["pets"],
    "car accessories": ["mechanics"],
    "fitness": ["fitness"],
    "outdoor & camping": ["outdoors"],
    "office & desk": ["lifehacks", "superuser"],
    "travel": ["travel"],
    "garden": ["gardening"],
    "bathroom": ["diy", "lifehacks"],
    "sleep": ["lifehacks", "health"],
    "parenting": ["parenting"],
    "cycling": ["bicycles"],
    "crafts": ["crafts"],
    "woodworking": ["woodworking"],
    "_default": ["lifehacks"],
}


def _ts(v: Any) -> datetime | None:
    try:
        return datetime.fromtimestamp(int(v), tz=timezone.utc)
    except (TypeError, ValueError):
        return None


class StackExchangeSource(HttpSource):
    name = "stackexchange"
    title = "Stack Exchange (Lifehacks, DIY, Cooking, Pets, Outdoors...)"
    official_docs = "https://api.stackexchange.com/docs"
    terms_note = ("Official public API. Content CC BY-SA; attribution via the link is kept. "
                  "Without a key: 300 requests/day per IP; with STACKEXCHANGE_KEY: 10,000/day. Honours 'backoff'.")
    signal_kinds = ("complaint", "question", "interest")
    min_interval_s = 0.6
    BASE = "https://api.stackexchange.com/2.3"

    def is_throttle_response(self, resp) -> bool:
        if resp.status_code != 400:
            return False
        try:
            return resp.json().get("error_name") == "throttle_violation"
        except ValueError:
            return False

    def search(self, query: str, site: str, pagesize: int = 20) -> list[SourceDoc]:
        params = {
            "site": site, "q": query, "pagesize": min(pagesize, 50), "order": "desc", "sort": "relevance", "filter": "withbody",
        }
        if self.settings.stackexchange_key:
            params["key"] = self.settings.stackexchange_key
        data = self.get_json(f"{self.BASE}/search/advanced", params=params, operation=f"search:{site}") or {}
        if data.get("backoff"):
            # API asks clients to wait N seconds before the next call to this method.
            self._host_last_call["api.stackexchange.com"] = self._host_last_call.get("api.stackexchange.com", 0) + float(data["backoff"])
        docs = []
        for it in data.get("items", []):
            docs.append(
                SourceDoc(
                    source_type=f"stackexchange:{site}",
                    url=it.get("link", ""),
                    title=clean_html(it.get("title", ""), 300),
                    text=clean_html(it.get("body", ""), 2500),
                    published_at=_ts(it.get("creation_date")),
                    metrics={
                        "views": it.get("view_count", 0), "score": it.get("score", 0), "answers": it.get("answer_count", 0),
                        "is_answered": it.get("is_answered", False), "tags": it.get("tags", []),
                        "quota_remaining": data.get("quota_remaining"),
                    },
                )
            )
        return docs


class HackerNewsSource(HttpSource):
    name = "hackernews"
    title = "Hacker News (Algolia search API)"
    official_docs = "https://hn.algolia.com/api"
    terms_note = "Official public search API provided by Algolia for HN. No key. Tech-leaning audience: weak consumer signal."
    signal_kinds = ("complaint", "interest")
    min_interval_s = 0.3

    def search(self, query: str, hits: int = 20) -> list[SourceDoc]:
        data = self.get_json(
            "https://hn.algolia.com/api/v1/search",
            params={"query": query, "hitsPerPage": min(hits, 50), "tags": "(story,comment)"},
            operation="search",
        ) or {}
        docs = []
        for h in data.get("hits", []):
            oid = h.get("objectID")
            text = clean_html(h.get("comment_text") or h.get("story_text") or "", 2000)
            title = h.get("title") or h.get("story_title") or ""
            docs.append(
                SourceDoc(
                    source_type="hackernews",
                    url=f"https://news.ycombinator.com/item?id={oid}",
                    title=clean_html(title, 300),
                    text=text,
                    published_at=_ts(h.get("created_at_i")),
                    metrics={"points": h.get("points") or 0, "comments": h.get("num_comments") or 0, "total_hits": data.get("nbHits")},
                )
            )
        return docs


class WikipediaPageviewsSource(HttpSource):
    name = "wikipedia_pageviews"
    title = "Wikipedia pageviews (Wikimedia REST API)"
    official_docs = "https://doc.wikimedia.org/generated-data-platform/aqs/analytics-api/"
    terms_note = ("Official Wikimedia Analytics API. Requires a descriptive User-Agent. Pageviews measure ATTENTION to a "
                  "topic, not purchase intent. Monthly granularity, 24 months.")
    signal_kinds = ("attention", "seasonality")
    min_interval_s = 0.2

    def resolve_title(self, topic: str) -> str | None:
        data = self.get_json(
            "https://en.wikipedia.org/w/rest.php/v1/search/title",
            params={"q": topic, "limit": 1}, operation="resolve",
        )
        pages = (data or {}).get("pages") or []
        return pages[0]["key"] if pages else None

    def monthly_views(self, article: str, months: int = 24, project: str = "en.wikipedia") -> dict[str, Any] | None:
        end = date.today().replace(day=1) - timedelta(days=1)
        start = (end.replace(day=1) - timedelta(days=31 * (months - 1))).replace(day=1)
        url = (
            "https://wikimedia.org/api/rest_v1/metrics/pageviews/per-article/"
            f"{project}/all-access/user/{quote(article, safe='')}/monthly/{start:%Y%m%d}/{end:%Y%m%d}"
        )
        data = self.get_json(url, operation="pageviews")
        if not data or "items" not in data:
            return None
        series = [(it["timestamp"][:6], int(it["views"])) for it in data["items"]]
        return {"article": article, "url": f"https://{project}.org/wiki/{quote(article)}", "series": series}


class CPSCRecallsSource(HttpSource):
    name = "cpsc_recalls"
    title = "US CPSC recalls (SaferProducts.gov REST)"
    official_docs = "https://www.cpsc.gov/Recalls/CPSC-Recalls-Application-Program-Interface-API-Information"
    terms_note = "Official US government API, public domain. Used for regulatory / safety risk, not demand."
    signal_kinds = ("risk",)
    min_interval_s = 0.5

    def search(self, product_name: str) -> list[SourceDoc]:
        data = self.get_json(
            "https://www.saferproducts.gov/RestWebServices/Recall",
            params={"format": "json", "ProductName": product_name}, operation="recalls",
        ) or []
        docs = []
        for r in data[:25]:
            hazards = "; ".join(h.get("Name", "") for h in r.get("Hazards", []) if h.get("Name"))
            docs.append(
                SourceDoc(
                    source_type="cpsc_recalls",
                    url=r.get("URL", ""),
                    title=r.get("Title", "")[:300],
                    text=(r.get("Description", "") + " Hazard: " + hazards)[:2000],
                    published_at=datetime.fromisoformat(r["RecallDate"]).replace(tzinfo=timezone.utc) if r.get("RecallDate") else None,
                    metrics={"recall_number": r.get("RecallNumber"), "hazards": hazards[:500]},
                )
            )
        return docs


class OpenFDASource(HttpSource):
    name = "openfda"
    title = "openFDA device enforcement reports"
    official_docs = "https://open.fda.gov/apis/device/enforcement/"
    terms_note = "Official FDA API, no key needed below 1,000 requests/day. Flags products that may be regulated as medical devices."
    signal_kinds = ("risk",)
    min_interval_s = 0.3

    def search(self, term: str) -> list[SourceDoc]:
        q = f'product_description:"{term}"'
        data = self.get_json("https://api.fda.gov/device/enforcement.json", params={"search": q, "limit": 10}, operation="enforcement")
        if not data or "results" not in data:
            return []
        total = data.get("meta", {}).get("results", {}).get("total", len(data["results"]))
        out = []
        for r in data["results"]:
            out.append(
                SourceDoc(
                    source_type="openfda",
                    url=f"https://api.fda.gov/device/enforcement.json?search=recall_number:\"{r.get('recall_number', '')}\"",
                    title=(r.get("product_description") or "")[:300],
                    text=(r.get("reason_for_recall") or "")[:1500],
                    metrics={"classification": r.get("classification"), "total_matches": total},
                )
            )
        return out
