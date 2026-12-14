from __future__ import annotations

import uuid
from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import select
from sqlalchemy.orm import Session

from ..audit import audit
from ..db import get_db
from ..deps import Ctx, get_ctx, get_owned
from ..models import (
    CampaignMetric, CandidateStatus, CreativeConcept, Experiment, ExperimentResult, ExperimentStatus, ProductCandidate, ProductDecision,
)
from ..schemas import ExperimentIn, MetricIn
from ..services.analytics import aggregate, evaluate_experiment, label_creatives

router = APIRouter(prefix="/api", tags=["experiments"])
MARKET_TESTS = {"landing_page", "waitlist", "price_test", "small_ad_test", "creative_test", "purchase_intent"}


def _exp_out(e: Experiment) -> dict:
    return {"id": str(e.id), "candidate_id": str(e.candidate_id), "type": e.type, "name": e.name, "hypothesis": e.hypothesis,
            "success_criteria": e.success_criteria, "failure_criteria": e.failure_criteria, "min_sample": e.min_sample, "budget_usd": e.budget_usd,
            "status": e.status.value, "approved_at": e.approved_at, "result": e.result.value, "result_detail": e.result_detail, "notes": e.notes,
            "created_at": e.created_at}


@router.get("/experiments")
def list_experiments(ctx: Ctx = Depends(get_ctx), db: Session = Depends(get_db), candidate_id: str | None = None):
    q = select(Experiment).where(Experiment.organization_id == ctx.org_id)
    if candidate_id:
        q = q.where(Experiment.candidate_id == get_owned(db, ProductCandidate, candidate_id, ctx).id)
    return [_exp_out(e) for e in db.scalars(q.order_by(Experiment.created_at.desc()))]


@router.post("/experiments", status_code=201)
def create_experiment(body: ExperimentIn, ctx: Ctx = Depends(get_ctx), db: Session = Depends(get_db)):
    ctx.can_write()
    cand = get_owned(db, ProductCandidate, body.candidate_id, ctx)
    if body.type in MARKET_TESTS and not body.success_criteria:
        raise HTTPException(422, "Define success criteria before the experiment starts")
    e = Experiment(organization_id=ctx.org_id, candidate_id=cand.id, created_by=ctx.user_id, type=body.type, name=body.name,
                   hypothesis=body.hypothesis, success_criteria=[c.model_dump() for c in body.success_criteria],
                   failure_criteria=[c.model_dump() for c in body.failure_criteria], min_sample=body.min_sample, budget_usd=body.budget_usd)
    db.add(e)
    db.flush()
    audit(db, "experiment.create", org_id=ctx.org_id, user_id=ctx.user_id, entity_type="experiment", entity_id=e.id, ip=ctx.ip)
    db.commit()
    return _exp_out(e)


@router.post("/experiments/{exp_id}/approve")
def approve_experiment(exp_id: str, ctx: Ctx = Depends(get_ctx), db: Session = Depends(get_db)):
    """Freezes the criteria. The platform does NOT launch ads or spend money: you run the test on your ad account."""
    ctx.can_write()
    e = get_owned(db, Experiment, exp_id, ctx)
    if e.status != ExperimentStatus.draft:
        raise HTTPException(409, "Only drafts can be approved")
    e.status, e.approved_by, e.approved_at = ExperimentStatus.running, ctx.user_id, datetime.now(timezone.utc)
    audit(db, "experiment.approved", org_id=ctx.org_id, user_id=ctx.user_id, entity_type="experiment", entity_id=e.id,
          details={"budget_usd": e.budget_usd, "criteria": e.success_criteria}, ip=ctx.ip)
    db.commit()
    return _exp_out(e)


@router.post("/experiments/{exp_id}/evaluate")
def evaluate(exp_id: str, extra: dict[str, float] | None = None, ctx: Ctx = Depends(get_ctx), db: Session = Depends(get_db), close: bool = False):
    """Evaluate against the frozen criteria using recorded metrics. `extra` adds non-ad metrics (signups, survey_intent_pct)."""
    e = get_owned(db, Experiment, exp_id, ctx)
    if e.status not in (ExperimentStatus.running, ExperimentStatus.completed):
        raise HTTPException(409, "Approve the experiment first")
    rows = list(db.scalars(select(CampaignMetric).where(CampaignMetric.experiment_id == e.id)))
    totals = aggregate(rows).get("all", {"impressions": 0, "clicks": 0, "purchases": 0, "spend": 0})
    res = evaluate_experiment(e.success_criteria, e.failure_criteria, e.min_sample, totals, extra)
    e.result_detail = res
    if close:
        ctx.can_write()
        e.status = ExperimentStatus.completed
        e.result = ExperimentResult(res["result"])
        cand = db.get(ProductCandidate, e.candidate_id)
        assert cand
        before = cand.status
        if e.result == ExperimentResult.success and e.type in MARKET_TESTS and res["sample_ok"]:
            wins = db.scalars(select(Experiment).where(Experiment.candidate_id == cand.id, Experiment.result == ExperimentResult.success,
                                                       Experiment.type.in_(MARKET_TESTS))).all()
            profit = totals.get("profit") or 0
            if cand.status == CandidateStatus.VALIDATED and len(wins) >= 2 and profit > 0 and totals.get("purchases", 0) >= 30:
                cand.status = CandidateStatus.SCALABLE
                cand.status_reason = f"{len(wins)} successful market tests; {int(totals['purchases'])} purchases with positive profit (${profit:.2f})."
            elif cand.status != CandidateStatus.SCALABLE:
                cand.status = CandidateStatus.VALIDATED
                cand.status_reason = f"Experiment '{e.name}' met its pre-set success criteria with the minimum sample."
        elif e.result == ExperimentResult.failure:
            cand.status_reason = f"Experiment '{e.name}' failed its criteria. Consider rejecting or changing the offer."
            if cand.status in (CandidateStatus.VALIDATED, CandidateStatus.SCALABLE, CandidateStatus.PROMISING):
                cand.status = CandidateStatus.INCONCLUSIVE
        if cand.status != before:
            db.add(ProductDecision(organization_id=ctx.org_id, candidate_id=cand.id, decided_by=ctx.user_id, decision=f"experiment:{e.result.value}",
                                   from_status=before.value, to_status=cand.status.value, rationale=res["why"]))
        audit(db, "experiment.closed", org_id=ctx.org_id, user_id=ctx.user_id, entity_type="experiment", entity_id=e.id,
              details={"result": res["result"]}, ip=ctx.ip)
    db.commit()
    return {**_exp_out(e), "evaluation": res}


@router.post("/metrics", status_code=201)
def add_metrics(body: MetricIn, ctx: Ctx = Depends(get_ctx), db: Session = Depends(get_db)):
    ctx.can_write()
    cand = get_owned(db, ProductCandidate, body.candidate_id, ctx)
    if body.experiment_id:
        exp = get_owned(db, Experiment, body.experiment_id, ctx)
        if exp.candidate_id != cand.id:
            raise HTTPException(422, "experiment belongs to another candidate")
    if body.concept_id:
        get_owned(db, CreativeConcept, body.concept_id, ctx)
    m = CampaignMetric(organization_id=ctx.org_id, source="manual", **body.model_dump())
    db.add(m)
    db.commit()
    return {"id": str(m.id)}


@router.get("/analytics")
def analytics(ctx: Ctx = Depends(get_ctx), db: Session = Depends(get_db), candidate_id: str | None = None,
              group_by: str = Query("concept", pattern="^(concept|channel|audience|candidate|day)$")):
    q = select(CampaignMetric).where(CampaignMetric.organization_id == ctx.org_id)
    if candidate_id:
        q = q.where(CampaignMetric.candidate_id == get_owned(db, ProductCandidate, candidate_id, ctx).id)
    rows = list(db.scalars(q))
    keyf = {"concept": lambda r: str(r.concept_id) if r.concept_id else "none", "channel": lambda r: r.channel,
            "audience": lambda r: r.audience or "unspecified", "candidate": lambda r: str(r.candidate_id), "day": lambda r: r.day.isoformat()}[group_by]
    groups = aggregate(rows, keyf)
    labels = label_creatives({k: v for k, v in groups.items() if k != "none"}) if group_by == "concept" else {}
    names = {}
    if group_by == "concept":
        ids = [uuid.UUID(k) for k in groups if k != "none"]
        names = {str(c.id): c.title for c in db.scalars(select(CreativeConcept).where(CreativeConcept.id.in_(ids)))} if ids else {}
    elif group_by == "candidate":
        ids = [uuid.UUID(k) for k in groups]
        names = {str(c.id): c.name for c in db.scalars(select(ProductCandidate).where(ProductCandidate.id.in_(ids)))} if ids else {}
    return {"group_by": group_by, "totals": aggregate(rows).get("all"), "rows": [
        {"key": k, "name": names.get(k, k), **v, **({"evidence_label": labels[k]} if k in labels else {})} for k, v in sorted(groups.items())],
        "note": "Labels need data: under 100 clicks a creative is 'inconclusive'; 'data_backed_winner' requires p<0.05 and a large sample."}
