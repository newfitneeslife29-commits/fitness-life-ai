"""Integration catalogue, per-organisation encrypted credentials, and live
connection tests (tests only call free endpoints: token, model list, estimate)."""
from __future__ import annotations

import uuid
from datetime import datetime, timezone
from typing import Any

import httpx
from sqlalchemy import select
from sqlalchemy.orm import Session

from .config import Settings, get_settings
from .models import Integration, IntegrationStatus
from .security import secret_box

CATALOGUE: dict[str, dict[str, Any]] = {
    "anthropic": {"title": "Claude (Anthropic API)", "purpose": "Problem extraction, product hypotheses, critic, ad concepts",
                  "fields": {"api_key": "anthropic_api_key"}, "docs": "https://platform.claude.com/docs", "paid": True},
    "higgsfield": {"title": "Higgsfield (AI video)", "purpose": "Image-to-video ad generation",
                   "fields": {"key_id": None, "key_secret": None}, "env": "hf_api_key", "docs": "https://docs.higgsfield.ai/docs/authentication", "paid": True},
    "stackexchange": {"title": "Stack Exchange API key (optional)", "purpose": "Raises quota from 300 to 10,000 requests/day",
                      "fields": {"key": "stackexchange_key"}, "docs": "https://stackapps.com/apps/oauth/register", "paid": False, "works_without": True},
    "reddit": {"title": "Reddit Data API", "purpose": "Consumer conversations", "fields": {"client_id": "reddit_client_id", "client_secret": "reddit_client_secret"},
               "docs": "https://www.reddit.com/prefs/apps", "paid": False},
    "ebay": {"title": "eBay Browse API", "purpose": "Competition and price landscape",
             "fields": {"client_id": "ebay_client_id", "client_secret": "ebay_client_secret"}, "docs": "https://developer.ebay.com/my/keys", "paid": False},
    "aliexpress": {"title": "AliExpress Open Platform", "purpose": "Supplier offers and prices",
                   "fields": {"app_key": "aliexpress_app_key", "app_secret": "aliexpress_app_secret", "tracking_id": "aliexpress_tracking_id"},
                   "docs": "https://openservice.aliexpress.com/", "paid": False},
    "cjdropshipping": {"title": "CJdropshipping API", "purpose": "Supplier offers, shipping", "fields": {"api_key": "cj_api_key"},
                       "docs": "https://developers.cjdropshipping.com/", "paid": False},
    "meta_ad_library": {"title": "Meta Ad Library API", "purpose": "Ad saturation (EU-delivered ads only)",
                        "fields": {"access_token": "meta_ad_library_token"}, "docs": "https://www.facebook.com/ads/library/api/", "paid": False},
    "meta_ads": {"title": "Meta Marketing API (ad results)", "purpose": "Import campaign metrics", "fields": {}, "planned": True,
                 "docs": "https://developers.facebook.com/docs/marketing-api/insights", "paid": False},
    "tiktok_ads": {"title": "TikTok Marketing API", "purpose": "Import campaign metrics", "fields": {}, "planned": True,
                   "docs": "https://business-api.tiktok.com/portal/docs", "paid": False},
    "google_ads": {"title": "Google Ads API", "purpose": "Import campaign metrics", "fields": {}, "planned": True,
                   "docs": "https://developers.google.com/google-ads/api/docs/start", "paid": False},
}


def org_credentials(db: Session, org_id: uuid.UUID) -> dict[str, dict[str, str]]:
    out = {}
    for integ in db.scalars(select(Integration).where(Integration.organization_id == org_id)):
        if integ.encrypted_credentials:
            try:
                out[integ.provider] = secret_box().decrypt(integ.encrypted_credentials)
            except ValueError:
                continue
    return out


def settings_for_org(db: Session, org_id: uuid.UUID) -> Settings:
    """Server settings overlaid with the organisation's own credentials."""
    s = get_settings()
    update: dict[str, Any] = {}
    if not s.allow_server_paid_credentials:
        # BYOK: never spend the server's own paid keys on behalf of an organisation.
        update.update({"anthropic_api_key": None, "hf_api_key": None})
    for provider, creds in org_credentials(db, org_id).items():
        spec = CATALOGUE.get(provider, {})
        for field, attr in spec.get("fields", {}).items():
            if attr and creds.get(field):
                update[attr] = creds[field]
        if provider == "higgsfield" and creds.get("key_id") and creds.get("key_secret"):
            update["hf_api_key"] = f"{creds['key_id']}:{creds['key_secret']}"
    return s.model_copy(update=update) if update else s


def env_configured(provider: str) -> bool:
    s = get_settings()
    spec = CATALOGUE[provider]
    if spec.get("paid") and not s.allow_server_paid_credentials:
        return False
    if spec.get("env"):
        return bool(getattr(s, spec["env"]))
    attrs = [a for a in spec["fields"].values() if a and a != "aliexpress_tracking_id"]
    return bool(attrs) and all(getattr(s, a) for a in attrs)


def describe(db: Session, org_id: uuid.UUID) -> list[dict[str, Any]]:
    rows = {i.provider: i for i in db.scalars(select(Integration).where(Integration.organization_id == org_id))}
    out = []
    for name, spec in CATALOGUE.items():
        integ = rows.get(name)
        if spec.get("planned"):
            status = "planned"
        elif integ and integ.status in (IntegrationStatus.connected, IntegrationStatus.error):
            status = integ.status.value
        elif integ and integ.encrypted_credentials:
            status = "configured_untested"
        elif env_configured(name):
            status = "configured_untested" if not (integ and integ.last_checked_at) else (integ.status.value if integ else "configured_untested")
        elif spec.get("works_without"):
            status = "works_without_credentials"
        else:
            status = "pending_credentials"
        out.append({
            "provider": name, "title": spec["title"], "purpose": spec["purpose"], "docs": spec["docs"], "paid": spec.get("paid", False),
            "fields": list(spec["fields"].keys()), "status": status, "credential_source": "organization" if integ and integ.encrypted_credentials
            else ("server_env" if env_configured(name) else None), "credential_hint": integ.credential_hint if integ else None,
            "last_checked_at": integ.last_checked_at.isoformat() if integ and integ.last_checked_at else None,
            "last_error": integ.last_error if integ else None, "planned": spec.get("planned", False),
        })
    return out


def test_connection(db: Session, org_id: uuid.UUID, provider: str) -> tuple[bool, str]:
    """Free, read-only checks. Returns (ok, message). Never logs secrets."""
    s = settings_for_org(db, org_id)
    try:
        if provider == "anthropic":
            if not s.anthropic_api_key:
                return False, "no API key"
            import anthropic

            anthropic.Anthropic(api_key=s.anthropic_api_key, max_retries=0, timeout=15).models.retrieve(s.llm_model)
            return True, f"model {s.llm_model} available"
        if provider == "higgsfield":
            from .video.higgsfield import HiggsfieldProvider

            p = HiggsfieldProvider(credential=s.hf_api_key)
            if not p.configured():
                return False, "no credentials"
            usd = p.estimate(s.higgsfield_default_video_model, {"prompt": "connection test", "image_url": "https://example.com/a.jpg", "duration": 6})
            return True, f"credentials valid (estimate endpoint: 6s video = ${usd:.3f}; nothing charged)"
        if provider == "stackexchange":
            params = {"site": "lifehacks"}
            if s.stackexchange_key:
                params["key"] = s.stackexchange_key
            r = httpx.get("https://api.stackexchange.com/2.3/info", params=params, timeout=15, headers={"User-Agent": s.http_user_agent})
            d = r.json()
            return r.status_code == 200, f"quota {d.get('quota_remaining')}/{d.get('quota_max')}"
        if provider in ("reddit", "ebay", "cjdropshipping"):
            from .sources.credentialed import CJDropshippingSource, EbayBrowseSource, RedditSource

            src = {"reddit": RedditSource, "ebay": EbayBrowseSource, "cjdropshipping": CJDropshippingSource}[provider]()
            src.settings = s
            if not src.configured():
                return False, "no credentials"
            src._auth()
            return True, "token obtained"
        if provider == "aliexpress":
            from .sources.credentialed import AliExpressSource

            src = AliExpressSource()
            src.settings = s
            if not src.configured():
                return False, "no credentials"
            res = src.search("phone holder", page_size=1)
            return True, f"query ok ({len(res)} result)"
        if provider == "meta_ad_library":
            from .sources.credentialed import MetaAdLibrarySource

            src = MetaAdLibrarySource()
            src.settings = s
            if not src.configured():
                return False, "no token"
            src.count_ads("kitchen", limit=1)
            return True, "query ok"
        return False, "no automated test for this integration"
    except Exception as e:  # noqa: BLE001
        from .security import redact

        return False, redact(f"{type(e).__name__}: {e}")[:300]


def record_test(db: Session, org_id: uuid.UUID, provider: str, ok: bool, msg: str) -> Integration:
    integ = db.scalar(select(Integration).where(Integration.organization_id == org_id, Integration.provider == provider))
    if integ is None:
        integ = Integration(organization_id=org_id, provider=provider)
        db.add(integ)
    integ.status = IntegrationStatus.connected if ok else IntegrationStatus.error
    integ.last_checked_at = datetime.now(timezone.utc)
    integ.last_error = None if ok else msg
    integ.config = {**(integ.config or {}), "last_test_message": msg}
    return integ
