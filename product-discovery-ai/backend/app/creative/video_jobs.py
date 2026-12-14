"""Video generation lifecycle: estimate -> user approval -> submit -> poll -> download.
Nothing is submitted (and nothing is charged) before an explicit approval."""
from __future__ import annotations

import logging
import uuid
from datetime import datetime, timedelta, timezone

from sqlalchemy import select
from sqlalchemy.orm import Session

from ..db import SessionLocal
from ..models import AssetStatus, CreativeAsset, Integration
from ..security import secret_box
from ..storage import Storage
from ..usage import check_budget, record_usage
from ..video.base import VideoProviderError
from ..video.higgsfield import TERMINAL, get_provider

log = logging.getLogger(__name__)
MAX_POLLS = 400


def provider_for(db: Session, org_id: uuid.UUID, name: str = "higgsfield"):
    """Org-level credentials (encrypted in DB). The server env key is used only when
    ALLOW_SERVER_PAID_CREDENTIALS is enabled (bring-your-own-key by default)."""
    integ = db.scalar(select(Integration).where(Integration.organization_id == org_id, Integration.provider == name))
    cred = None
    if integ and integ.encrypted_credentials:
        c = secret_box().decrypt(integ.encrypted_credentials)
        if c.get("key_id") and c.get("key_secret"):
            cred = f"{c['key_id']}:{c['key_secret']}"
        elif c.get("api_key"):
            cred = c["api_key"]
    return get_provider(name, cred)


def submit_asset(db: Session, asset: CreativeAsset, user_id: uuid.UUID | None) -> CreativeAsset:
    if asset.status != AssetStatus.awaiting_approval:
        raise ValueError("asset was already submitted")
    provider = provider_for(db, asset.organization_id, asset.provider)
    est = asset.estimated_cost_usd if asset.estimated_cost_usd is not None else provider.estimate(asset.model, asset.params)
    check_budget(db, org_id=asset.organization_id, user_id=user_id, estimated_cost=est)
    sub = provider.submit(asset.model, asset.params, asset.idempotency_key)
    asset.provider_request_id, asset.status_url = sub.request_id, sub.status_url
    asset.status = AssetStatus(sub.status) if sub.status in AssetStatus._value2member_map_ else AssetStatus.queued
    asset.approved = True
    record_usage(db, org_id=asset.organization_id, user_id=user_id, provider=asset.provider, model=asset.model,
                 operation="video.submit", category="video", asset_id=asset.id, estimated_cost_usd=est)
    return asset


def poll_asset(db: Session, asset: CreativeAsset) -> CreativeAsset:
    if asset.status not in (AssetStatus.queued, AssetStatus.in_progress) or not asset.provider_request_id:
        return asset
    provider = provider_for(db, asset.organization_id, asset.provider)
    asset.poll_attempts += 1
    try:
        st = provider.status(asset.provider_request_id, asset.status_url)
    except VideoProviderError as e:
        if not e.retryable or asset.poll_attempts > MAX_POLLS:
            asset.status, asset.error = AssetStatus.failed, str(e)[:1000]
        return asset
    if st.status not in TERMINAL:
        asset.status = AssetStatus(st.status) if st.status in AssetStatus._value2member_map_ else asset.status
        return asset
    asset.status = AssetStatus(st.status)
    asset.error = st.error
    if st.status in ("failed", "nsfw", "canceled"):
        # Documented: failed / nsfw / canceled requests are not charged - record a refund entry.
        record_usage(db, org_id=asset.organization_id, provider=asset.provider, model=asset.model, operation=f"video.{st.status}",
                     category="video", asset_id=asset.id, requests=0, estimated_cost_usd=-(asset.estimated_cost_usd or 0))
    if st.status == "completed" and st.output_url:
        asset.output_url = st.output_url
        asset.expires_at = datetime.fromisoformat(st.expires_at.replace("Z", "+00:00")) if st.expires_at else datetime.now(timezone.utc) + timedelta(days=7)
        if st.output_url.startswith("https://"):
            key = f"org/{asset.organization_id}/assets/{asset.id}.mp4"
            try:
                Storage().put_from_url(key, st.output_url)
                asset.storage_key = key
            except Exception as e:  # noqa: BLE001 - keep the provider URL; retry download later
                log.warning("download of asset %s failed: %s", asset.id, e)
    return asset


def poll_pending_assets(limit: int = 20) -> int:
    db = SessionLocal()
    try:
        assets = list(db.scalars(select(CreativeAsset).where(CreativeAsset.status.in_([AssetStatus.queued, AssetStatus.in_progress]))
                                 .order_by(CreativeAsset.updated_at).limit(limit)))
        for a in assets:
            poll_asset(db, a)
            db.commit()
        return len(assets)
    finally:
        db.close()
