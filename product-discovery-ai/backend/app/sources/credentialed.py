"""Adapters for official APIs that need credentials.

STATUS: implemented from the providers' public documentation but NOT exercised
against the live APIs, because no credentials were available while building
(see PROJECT_STATUS.md). Each adapter refuses to run without credentials and
raises SourceUnavailable on 401/403. Responses are parsed defensively.
"""
from __future__ import annotations

import hashlib
import hmac
import time
from datetime import datetime, timezone
from typing import Any

from ..services.text import clean_html
from .base import HttpSource, SourceDoc, SourceError, SourceUnavailable


class RedditSource(HttpSource):
    name = "reddit"
    title = "Reddit (official Data API, OAuth application-only)"
    official_docs = "https://www.reddit.com/dev/api/ and https://support.reddithelp.com/hc/en-us/articles/16160319875092"
    terms_note = ("Requires a registered app (REDDIT_CLIENT_ID / REDDIT_CLIENT_SECRET) and acceptance of Reddit's Data API "
                  "Terms; free tier ~100 queries/min. Commercial use may need an agreement with Reddit.")
    requires_credentials = True
    signal_kinds = ("complaint", "question", "intention")
    min_interval_s = 1.0
    _token: tuple[str, float] | None = None

    def configured(self) -> bool:
        return bool(self.settings.reddit_client_id and self.settings.reddit_client_secret)

    def _auth(self) -> str:
        if not self.configured():
            raise SourceUnavailable("Reddit credentials not configured")
        if self._token and self._token[1] > time.time() + 60:
            return self._token[0]
        resp = self.request(
            "POST", "https://www.reddit.com/api/v1/access_token", operation="token",
            data={"grant_type": "client_credentials"},
            auth=(self.settings.reddit_client_id or "", self.settings.reddit_client_secret or ""),
        )
        if resp.status_code != 200:
            raise SourceUnavailable(f"Reddit token request failed: HTTP {resp.status_code}")
        body = resp.json()
        self._token = (body["access_token"], time.time() + float(body.get("expires_in", 3600)))
        return self._token[0]

    def search(self, query: str, limit: int = 25, subreddit: str | None = None) -> list[SourceDoc]:
        token = self._auth()
        path = f"/r/{subreddit}/search" if subreddit else "/search"
        params: dict[str, Any] = {"q": query, "limit": min(limit, 100), "sort": "relevance", "t": "year", "type": "link"}
        if subreddit:
            params["restrict_sr"] = "on"
        data = self.get_json(f"https://oauth.reddit.com{path}", params=params, operation="search",
                             headers={"Authorization": f"Bearer {token}"}) or {}
        docs = []
        for child in data.get("data", {}).get("children", []):
            d = child.get("data", {})
            docs.append(SourceDoc(
                source_type=f"reddit:r/{d.get('subreddit', '')}",
                url="https://www.reddit.com" + d.get("permalink", ""),
                title=(d.get("title") or "")[:300],
                text=clean_html(d.get("selftext") or "", 2500),
                published_at=datetime.fromtimestamp(d["created_utc"], tz=timezone.utc) if d.get("created_utc") else None,
                metrics={"score": d.get("score", 0), "comments": d.get("num_comments", 0), "subreddit": d.get("subreddit")},
            ))
        return docs


class EbayBrowseSource(HttpSource):
    name = "ebay"
    title = "eBay Browse API (active listings, prices)"
    official_docs = "https://developer.ebay.com/api-docs/buy/browse/resources/item_summary/methods/search"
    terms_note = ("Official API, application token (client credentials). Shows ACTIVE listings and prices: a competition/"
                  "price signal. It does not expose units sold.")
    requires_credentials = True
    signal_kinds = ("competition", "price")
    _token: tuple[str, float] | None = None

    def configured(self) -> bool:
        return bool(self.settings.ebay_client_id and self.settings.ebay_client_secret)

    def _auth(self) -> str:
        if not self.configured():
            raise SourceUnavailable("eBay credentials not configured")
        if self._token and self._token[1] > time.time() + 60:
            return self._token[0]
        resp = self.request(
            "POST", "https://api.ebay.com/identity/v1/oauth2/token", operation="token",
            data={"grant_type": "client_credentials", "scope": "https://api.ebay.com/oauth/api_scope"},
            auth=(self.settings.ebay_client_id or "", self.settings.ebay_client_secret or ""),
        )
        if resp.status_code != 200:
            raise SourceUnavailable(f"eBay token request failed: HTTP {resp.status_code}")
        body = resp.json()
        self._token = (body["access_token"], time.time() + float(body.get("expires_in", 7200)))
        return self._token[0]

    def search(self, query: str, marketplace: str = "EBAY_US", limit: int = 50) -> dict[str, Any]:
        token = self._auth()
        data = self.get_json(
            "https://api.ebay.com/buy/browse/v1/item_summary/search",
            params={"q": query, "limit": min(limit, 200)}, operation="search",
            headers={"Authorization": f"Bearer {token}", "X-EBAY-C-MARKETPLACE-ID": marketplace},
        ) or {}
        prices = []
        items = []
        for it in data.get("itemSummaries", []) or []:
            try:
                prices.append(float(it["price"]["value"]))
            except (KeyError, TypeError, ValueError):
                pass
            items.append({"title": it.get("title"), "url": it.get("itemWebUrl"), "price": it.get("price", {}).get("value")})
        prices.sort()
        return {
            "total_listings": data.get("total"),
            "sample_size": len(prices),
            "price_min": prices[0] if prices else None,
            "price_median": prices[len(prices) // 2] if prices else None,
            "price_max": prices[-1] if prices else None,
            "items": items[:20],
        }


class AliExpressSource(HttpSource):
    name = "aliexpress"
    title = "AliExpress Open Platform (affiliate product query)"
    official_docs = "https://openservice.aliexpress.com/doc/api.htm (method aliexpress.affiliate.product.query)"
    terms_note = ("Requires an AliExpress Open Platform app (app key/secret) with Affiliate API access and a tracking ID. "
                  "Returns product title, price, rating and 'lastest_volume' as reported by AliExpress (unverified).")
    requires_credentials = True
    signal_kinds = ("supplier", "price")
    GATEWAY = "https://api-sg.aliexpress.com/sync"

    def configured(self) -> bool:
        return bool(self.settings.aliexpress_app_key and self.settings.aliexpress_app_secret)

    @staticmethod
    def sign(params: dict[str, str], secret: str) -> str:
        """HMAC-SHA256 over the sorted key+value concatenation (Open Platform 'sha256' sign method)."""
        base = "".join(f"{k}{params[k]}" for k in sorted(params))
        return hmac.new(secret.encode(), base.encode(), hashlib.sha256).hexdigest().upper()

    def search(self, keywords: str, ship_to: str = "US", page_size: int = 20) -> list[dict[str, Any]]:
        if not self.configured():
            raise SourceUnavailable("AliExpress credentials not configured")
        params = {
            "method": "aliexpress.affiliate.product.query",
            "app_key": self.settings.aliexpress_app_key or "",
            "sign_method": "sha256",
            "timestamp": str(int(time.time() * 1000)),
            "keywords": keywords,
            "target_currency": "USD",
            "target_language": "EN",
            "ship_to_country": ship_to,
            "page_size": str(page_size),
            "sort": "LAST_VOLUME_DESC",
        }
        if self.settings.aliexpress_tracking_id:
            params["tracking_id"] = self.settings.aliexpress_tracking_id
        params["sign"] = self.sign(params, self.settings.aliexpress_app_secret or "")
        data = self.get_json(self.GATEWAY, params=params, operation="product.query") or {}
        if "error_response" in data:
            raise SourceError(f"AliExpress error: {data['error_response'].get('msg', 'unknown')}")
        result = (data.get("aliexpress_affiliate_product_query_response", {}).get("resp_result", {}).get("result", {}))
        products = (result.get("products") or {}).get("product", []) or []
        out = []
        for p in products:
            def f(key: str) -> float | None:
                try:
                    return float(str(p.get(key)).replace("%", ""))
                except (TypeError, ValueError):
                    return None
            out.append({
                "external_id": str(p.get("product_id")),
                "title": p.get("product_title", ""),
                "url": p.get("product_detail_url"),
                "image": p.get("product_main_image_url"),
                "unit_cost": f("target_sale_price") or f("sale_price"),
                "positive_feedback_pct": f("evaluate_rate"),
                "orders_reported": p.get("lastest_volume"),
                "shop_id": str(p.get("shop_id", "")),
                "shop_url": p.get("shop_url"),
            })
        return out


class CJDropshippingSource(HttpSource):
    name = "cjdropshipping"
    title = "CJdropshipping API 2.0"
    official_docs = "https://developers.cjdropshipping.com/"
    terms_note = "Requires a CJ account API key (CJ_API_KEY). Access token valid ~15 days; endpoints are rate limited."
    requires_credentials = True
    signal_kinds = ("supplier", "price", "shipping")
    BASE = "https://developers.cjdropshipping.com/api2.0/v1"
    _token: tuple[str, float] | None = None

    def configured(self) -> bool:
        return bool(self.settings.cj_api_key)

    def _auth(self) -> str:
        if not self.configured():
            raise SourceUnavailable("CJdropshipping API key not configured")
        if self._token and self._token[1] > time.time() + 3600:
            return self._token[0]
        resp = self.request("POST", f"{self.BASE}/authentication/getAccessToken", operation="token",
                            json={"apiKey": self.settings.cj_api_key})
        body = resp.json() if resp.status_code == 200 else {}
        token = (body.get("data") or {}).get("accessToken")
        if not token:
            raise SourceUnavailable(f"CJ token request failed: {body.get('message', resp.status_code)}")
        self._token = (token, time.time() + 14 * 86400)
        return token

    def search(self, keywords: str, page_size: int = 20) -> list[dict[str, Any]]:
        token = self._auth()
        data = self.get_json(f"{self.BASE}/product/list", params={"productNameEn": keywords, "pageSize": page_size},
                             headers={"CJ-Access-Token": token}, operation="product.list") or {}
        out = []
        for p in ((data.get("data") or {}).get("list") or []):
            try:
                price = float(str(p.get("sellPrice", "")).split("-")[0])
            except ValueError:
                price = None
            out.append({
                "external_id": str(p.get("pid")), "title": p.get("productNameEn", ""), "unit_cost": price,
                "image": p.get("productImage"), "url": f"https://cjdropshipping.com/product/-p-{p.get('pid')}.html",
                "category": p.get("categoryName"),
            })
        return out


class MetaAdLibrarySource(HttpSource):
    name = "meta_ad_library"
    title = "Meta Ad Library API"
    official_docs = "https://www.facebook.com/ads/library/api/"
    terms_note = ("Requires identity verification and an access token. IMPORTANT LIMITATION: for ads delivered in the US the "
                  "API only returns political/social-issue ads. Commercial ads are only returned for EU-delivered ads (DSA). "
                  "This adapter therefore measures ad saturation in EU markets (e.g. DE), a proxy for US saturation.")
    requires_credentials = True
    signal_kinds = ("competition", "ad_saturation")

    def configured(self) -> bool:
        return bool(self.settings.meta_ad_library_token)

    def count_ads(self, terms: str, country: str = "DE", limit: int = 100) -> dict[str, Any]:
        if not self.configured():
            raise SourceUnavailable("Meta Ad Library token not configured")
        data = self.get_json(
            "https://graph.facebook.com/v21.0/ads_archive", operation="ads_archive",
            params={
                "search_terms": terms, "ad_reached_countries": f'["{country}"]', "ad_type": "ALL",
                "ad_active_status": "ACTIVE", "fields": "id,page_name,ad_delivery_start_time",
                "limit": limit, "access_token": self.settings.meta_ad_library_token,
            },
        ) or {}
        ads = data.get("data", [])
        pages = {a.get("page_name") for a in ads if a.get("page_name")}
        return {"active_ads_sampled": len(ads), "distinct_advertisers": len(pages), "country": country, "truncated": bool(data.get("paging", {}).get("next"))}
