from __future__ import annotations

from dataclasses import asdict
from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import delete, select, text
from sqlalchemy.orm import Session

from ..agents.base import AGENT_SPECS
from ..audit import audit
from ..db import get_db
from ..deps import Ctx, get_ctx
from ..integrations import CATALOGUE, describe, record_test, test_connection
from ..models import AuditLog, Integration, IntegrationStatus, Organization, ResearchJob, Role, UsageLedger
from ..schemas import IntegrationCredentialsIn, OrgSettingsIn
from ..security import credential_hint, secret_box
from ..sources.registry import catalogue
from ..usage import usage_summary

router = APIRouter(prefix="/api", tags=["platform"])


@router.get("/health")
def health(db: Session = Depends(get_db)) -> dict:
    db.execute(text("select 1"))
    return {"ok": True, "time": datetime.now(timezone.utc).isoformat()}


@router.get("/dashboard")
def dashboard(ctx: Ctx = Depends(get_ctx), db: Session = Depends(get_db)) -> dict:
    from sqlalchemy import func

    from ..models import CandidateStatus, CreativeAsset, Experiment, ProductCandidate

    jobs = db.execute(select(ResearchJob.status, func.count()).where(ResearchJob.organization_id == ctx.org_id).group_by(ResearchJob.status)).all()
    cands = db.execute(select(ProductCandidate.status, func.count()).where(ProductCandidate.organization_id == ctx.org_id)
                       .group_by(ProductCandidate.status)).all()
    top = db.scalars(select(ProductCandidate).where(ProductCandidate.organization_id == ctx.org_id,
                                                    ProductCandidate.status.in_([CandidateStatus.PROMISING, CandidateStatus.VALIDATED, CandidateStatus.SCALABLE]))
                     .order_by(ProductCandidate.overall_score.desc().nullslast()).limit(5))
    recent = db.scalars(select(ResearchJob).where(ResearchJob.organization_id == ctx.org_id).order_by(ResearchJob.created_at.desc()).limit(5))
    return {
        "jobs": {s.value: n for s, n in jobs}, "candidates": {s.value: n for s, n in cands},
        "top": [{"id": str(c.id), "name": c.name, "status": c.status.value, "score": c.overall_score, "coverage": c.evidence_coverage} for c in top],
        "recent_jobs": [{"id": str(j.id), "status": j.status.value, "phase": j.phase, "progress": j.progress, "created_at": j.created_at,
                         "project_id": str(j.project_id)} for j in recent],
        "experiments": db.scalar(select(func.count()).select_from(Experiment).where(Experiment.organization_id == ctx.org_id)),
        "videos": db.scalar(select(func.count()).select_from(CreativeAsset).where(CreativeAsset.organization_id == ctx.org_id)),
        "usage": usage_summary(db, ctx.org_id, 30),
    }


@router.get("/agents")
def agents() -> list[dict]:
    return [asdict(a) for a in AGENT_SPECS]


@router.get("/sources")
def sources(ctx: Ctx = Depends(get_ctx)) -> dict:
    return catalogue()


# ------------------------------------------------------------------- integrations
@router.get("/integrations")
def integrations(ctx: Ctx = Depends(get_ctx), db: Session = Depends(get_db)) -> list[dict]:
    return describe(db, ctx.org_id)


@router.put("/integrations/{provider}")
def set_credentials(provider: str, body: IntegrationCredentialsIn, ctx: Ctx = Depends(get_ctx), db: Session = Depends(get_db)) -> dict:
    ctx.require(Role.owner, Role.admin)
    spec = CATALOGUE.get(provider)
    if not spec or spec.get("planned"):
        raise HTTPException(404, "Unknown or not yet supported integration")
    creds = {k: v.strip() for k, v in body.credentials.items() if k in spec["fields"] and v.strip()}
    if not creds:
        raise HTTPException(422, f"Provide: {', '.join(spec['fields'])}")
    integ = db.scalar(select(Integration).where(Integration.organization_id == ctx.org_id, Integration.provider == provider))
    if integ is None:
        integ = Integration(organization_id=ctx.org_id, provider=provider)
        db.add(integ)
    integ.encrypted_credentials = secret_box().encrypt(creds)
    integ.credential_hint = credential_hint(next(iter(creds.values())))
    integ.status = IntegrationStatus.pending_credentials
    integ.last_checked_at = None
    integ.config = {k: v for k, v in body.config.items() if isinstance(v, (str, int, float, bool))}
    audit(db, "integration.credentials_set", org_id=ctx.org_id, user_id=ctx.user_id, entity_type="integration", entity_id=provider,
          details={"fields": sorted(creds)}, ip=ctx.ip)  # field names only, never values
    db.commit()
    return {"ok": True, "status": "configured_untested"}


@router.post("/integrations/{provider}/test")
def test_integration(provider: str, ctx: Ctx = Depends(get_ctx), db: Session = Depends(get_db)) -> dict:
    ctx.require(Role.owner, Role.admin, Role.member)
    if provider not in CATALOGUE:
        raise HTTPException(404, "Unknown integration")
    ok, msg = test_connection(db, ctx.org_id, provider)
    record_test(db, ctx.org_id, provider, ok, msg)
    audit(db, "integration.tested", org_id=ctx.org_id, user_id=ctx.user_id, entity_type="integration", entity_id=provider,
          details={"ok": ok}, ip=ctx.ip)
    db.commit()
    return {"ok": ok, "message": msg}


@router.delete("/integrations/{provider}")
def remove_credentials(provider: str, ctx: Ctx = Depends(get_ctx), db: Session = Depends(get_db)) -> dict:
    ctx.require(Role.owner, Role.admin)
    db.execute(delete(Integration).where(Integration.organization_id == ctx.org_id, Integration.provider == provider))
    audit(db, "integration.removed", org_id=ctx.org_id, user_id=ctx.user_id, entity_type="integration", entity_id=provider, ip=ctx.ip)
    db.commit()
    return {"ok": True}


# ------------------------------------------------------------------- usage, audit, settings
@router.get("/usage")
def usage(ctx: Ctx = Depends(get_ctx), db: Session = Depends(get_db), days: int = Query(30, ge=1, le=365)) -> dict:
    out = usage_summary(db, ctx.org_id, days)
    recent = db.scalars(select(UsageLedger).where(UsageLedger.organization_id == ctx.org_id).order_by(UsageLedger.created_at.desc()).limit(100))
    out["recent"] = [{"at": u.created_at, "provider": u.provider, "model": u.model, "operation": u.operation, "category": u.category,
                      "requests": u.requests, "input_tokens": u.input_tokens, "output_tokens": u.output_tokens,
                      "cost_usd": u.actual_cost_usd if u.actual_cost_usd is not None else u.estimated_cost_usd,
                      "cost_is_estimate": u.actual_cost_usd is None, "job_id": str(u.job_id) if u.job_id else None} for u in recent]
    return out


@router.get("/audit")
def audit_log(ctx: Ctx = Depends(get_ctx), db: Session = Depends(get_db), limit: int = Query(200, le=1000)) -> list[dict]:
    ctx.require(Role.owner, Role.admin)
    rows = db.scalars(select(AuditLog).where(AuditLog.organization_id == ctx.org_id).order_by(AuditLog.created_at.desc()).limit(limit))
    return [{"at": a.created_at, "action": a.action, "user_id": str(a.user_id) if a.user_id else None, "entity_type": a.entity_type,
             "entity_id": a.entity_id, "details": a.details, "ip": a.ip} for a in rows]


@router.get("/settings")
def get_org_settings(ctx: Ctx = Depends(get_ctx), db: Session = Depends(get_db)) -> dict:
    org = db.get(Organization, ctx.org_id)
    assert org
    return {"name": org.name, "daily_budget_usd": org.daily_budget_usd, "data_retention_days": org.data_retention_days, "role": ctx.role.value}


@router.put("/settings")
def update_org_settings(body: OrgSettingsIn, ctx: Ctx = Depends(get_ctx), db: Session = Depends(get_db)) -> dict:
    ctx.require(Role.owner, Role.admin)
    org = db.get(Organization, ctx.org_id)
    assert org
    changes = body.model_dump(exclude_none=True)
    for k, v in changes.items():
        setattr(org, k, v)
    audit(db, "org.settings_updated", org_id=ctx.org_id, user_id=ctx.user_id, details=changes, ip=ctx.ip)
    db.commit()
    return get_org_settings(ctx, db)


@router.post("/maintenance/retention")
def apply_retention(ctx: Ctx = Depends(get_ctx), db: Session = Depends(get_db)) -> dict:
    """Delete research jobs (and their sources/evidence) older than the org's retention period."""
    ctx.require(Role.owner)
    org = db.get(Organization, ctx.org_id)
    assert org
    cutoff = datetime.now(timezone.utc) - timedelta(days=org.data_retention_days)
    res = db.execute(delete(ResearchJob).where(ResearchJob.organization_id == ctx.org_id, ResearchJob.created_at < cutoff))
    audit(db, "org.retention_applied", org_id=ctx.org_id, user_id=ctx.user_id, details={"deleted_jobs": res.rowcount}, ip=ctx.ip)
    db.commit()
    return {"deleted_jobs": res.rowcount}
