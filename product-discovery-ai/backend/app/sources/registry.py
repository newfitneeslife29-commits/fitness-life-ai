"""Catalogue of research sources: what is implemented, what is available,
and which commonly requested sources have NO legitimate API access."""
from __future__ import annotations

from typing import Any

from .base import UsageHook
from .credentialed import AliExpressSource, CJDropshippingSource, EbayBrowseSource, MetaAdLibrarySource, RedditSource
from .public import CPSCRecallsSource, HackerNewsSource, OpenFDASource, StackExchangeSource, WikipediaPageviewsSource

SOURCE_CLASSES = [
    StackExchangeSource, HackerNewsSource, WikipediaPageviewsSource, CPSCRecallsSource, OpenFDASource,
    RedditSource, EbayBrowseSource, AliExpressSource, CJDropshippingSource, MetaAdLibrarySource,
]

# Sources the brief asked for that we deliberately do NOT access, and why.
NOT_ACCESSIBLE: list[dict[str, str]] = [
    {"name": "Amazon reviews", "reason": "No official API exposes reviews. Scraping violates Amazon's Conditions of Use. "
     "Alternative: Keepa (paid, licensed) or manual review import.", "status": "no_legitimate_api"},
    {"name": "Google Trends", "reason": "The official Google Trends API is in limited alpha (application required). "
     "Unofficial libraries scrape the website and are not used. Alternative used: Wikipedia pageviews for attention.", "status": "needs_access_approval"},
    {"name": "Google Shopping", "reason": "No public search API; Content API is for merchants' own products only.", "status": "no_legitimate_api"},
    {"name": "TikTok / TikTok Shop", "reason": "The Research API is limited to approved academic researchers; Shop APIs are for sellers' own shops. "
     "Creative Center has no public API.", "status": "needs_access_approval"},
    {"name": "Alibaba.com", "reason": "Open API requires an approved ISV/buyer account. Add an adapter once approved.", "status": "needs_access_approval"},
    {"name": "Public Shopify stores", "reason": "/products.json is public but not an official API for third parties; only stores the user names, "
     "respecting robots.txt, could be read. Not implemented to avoid ToS ambiguity.", "status": "not_implemented"},
]


def all_sources(usage_hook: UsageHook | None = None) -> dict[str, Any]:
    return {cls.name: cls(usage_hook=usage_hook) for cls in SOURCE_CLASSES}


def catalogue() -> dict[str, Any]:
    items = []
    for cls in SOURCE_CLASSES:
        s = cls()
        items.append(s.status())
        s.client.close()
    return {"sources": items, "not_accessible": NOT_ACCESSIBLE}
