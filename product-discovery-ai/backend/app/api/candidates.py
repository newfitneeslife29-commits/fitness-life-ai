from __future__ import annotations

import uuid
from typing import Any

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import ValidationError
from sqlalchemy import or_, select
from sqlalchemy.orm import Session

from ..audit import audit
from ..db import get_db
from ..deps import Ctx, get_ctx, get_owned
from ..models import (
    CandidateStatus, Evidence, Experiment, ExperimentResult, Problem, ProductCandidate, ProductDecision, ProfitCalculation,
    Supplier, SupplierOffer,
)
from ..schemas import CandidateOut, CandidateUpdate, DecisionIn, SupplierOfferIn
from ..services.finance import DEFAULT_SCENARIOS, FinanceInputs, ScenarioAdjust, analyze, suggest_price

router = APIRouter(prefix="/api/candidates", tags=["candidates"])


def _offer_out(o: SupplierOffer, sup: Supplier | None) -> dict[str, Any]:
    return {"id": str(o.id), "supplier": sup.name if sup else None, "platform": sup.platform if sup else None, "title": o.title,
            "product_url": o.product_url, "unit_cost": o.unit_cost, "shipping_cost": o.shipping_cost, "shipping_days_min": o.shipping_days_min,
            "shipping_days_max": o.shipping_days_max, "moq": o.moq, "rating": o.rating, "review_count": o.review_count,
            "orders_count": o.orders_count, "return_policy": o.return_policy, "samples_available": o.samples_available,
            "customization": o.customization, "source": o.source, "verified": o.verified, "risk_notes": o.risk_notes}


@router.get("", response_model=list[CandidateOut])
def list_candidates(ctx: Ctx = Depends(get_ctx), db: Session = Depends(get_db), job_id: str | None = None,
                    status: str | None = None, favorite: bool | None = None, q: str | None = None, limit: int = Query(200, le=1000)):
    stmt = select(ProductCandidate).where(ProductCandidate.organization_id == ctx.org_id)
    if job_id:
        try:
            stmt = stmt.where(ProductCandidate.job_id == uuid.UUID(job_id))
        except ValueError:
            raise HTTPException(422, "invalid job_id") from None
    if status:
        try:
            stmt = stmt.where(ProductCandidate.status == CandidateStatus(status))
        except ValueError:
            raise HTTPException(422, "invalid status") from None
    if favorite is not None:
        stmt = stmt.where(ProductCandidate.favorite.is_(favorite))
    if q:
        stmt = stmt.where(ProductCandidate.name.ilike(f"%{q[:100]}%"))
    return list(db.scalars(stmt.order_by(ProductCandidate.overall_score.desc().nullslast(), ProductCandidate.created_at).limit(limit)))


@router.get("/compare")
def compare(ids: str, ctx: Ctx = Depends(get_ctx), db: Session = Depends(get_db)):
    out = []
    for cid in ids.split(",")[:6]:
        c = get_owned(db, ProductCandidate, cid.strip(), ctx)
        out.append({**CandidateOut.model_validate(c).model_dump(mode="json"),
                    "scores": {e.dimension: {"score": e.score, "confidence": e.confidence} for e in c.evaluations},
                    "finance": c.finance_summary, "risk_level": (c.risk_summary or {}).get("level"),
                    "critique_count": len((c.critique or {}).get("reasons", [])), "missing_info": c.missing_info[:8]})
    return out


@router.get("/{candidate_id}")
def get_candidate(candidate_id: str, ctx: Ctx = Depends(get_ctx), db: Session = Depends(get_db)):
    c = get_owned(db, ProductCandidate, candidate_id, ctx)
    problem = db.get(Problem, c.problem_id) if c.problem_id else None
    conds = [Evidence.candidate_id == c.id] + ([Evidence.problem_id == c.problem_id] if c.problem_id else [])
    evidence = db.scalars(select(Evidence).where(or_(*conds)).order_by(Evidence.created_at.desc()).limit(300))
    offers = db.execute(select(SupplierOffer, Supplier).outerjoin(Supplier, Supplier.id == SupplierOffer.supplier_id)
                        .where(SupplierOffer.candidate_id == c.id).order_by(SupplierOffer.unit_cost)).all()
    calcs = db.scalars(select(ProfitCalculation).where(ProfitCalculation.candidate_id == c.id).order_by(ProfitCalculation.created_at.desc()).limit(10))
    decisions = db.scalars(select(ProductDecision).where(ProductDecision.candidate_id == c.id).order_by(ProductDecision.created_at.desc()))
    experiments = db.scalars(select(Experiment).where(Experiment.candidate_id == c.id).order_by(Experiment.created_at.desc()))
    return {
        **CandidateOut.model_validate(c).model_dump(mode="json"),
        "problem": {"id": str(problem.id), "statement": problem.statement, "level": problem.level.value, "mention_count": problem.mention_count,
                    "distinct_sources": problem.distinct_sources, "rationale": problem.rationale, "keywords": problem.keywords} if problem else None,
        "evaluations": [{"dimension": e.dimension, "score": e.score, "confidence": e.confidence, "meaning": e.meaning, "rationale": e.rationale,
                         "evidence_ids": e.evidence_ids, "missing_info": e.missing_info, "change_factors": e.change_factors, "method": e.method}
                        for e in c.evaluations],
        "demand": c.demand_summary, "competition": c.competition_summary, "risk": c.risk_summary, "critique": c.critique,
        "finance": c.finance_summary, "next_experiment": c.next_experiment, "missing_info": c.missing_info,
        "evidence": [{"id": str(e.id), "kind": e.kind, "stage": e.stage.value, "excerpt": e.excerpt, "url": e.url, "metric_name": e.metric_name,
                      "metric_value": e.metric_value, "reliability": e.reliability.value, "extracted_by": e.extracted_by} for e in evidence],
        "offers": [_offer_out(o, s) for o, s in offers],
        "calculations": [{"id": str(x.id), "label": x.label, "inputs": x.inputs, "results": x.results, "created_at": x.created_at} for x in calcs],
        "decisions": [{"decision": d.decision, "from": d.from_status, "to": d.to_status, "rationale": d.rationale, "at": d.created_at} for d in decisions],
        "experiments": [{"id": str(x.id), "name": x.name, "type": x.type, "status": x.status.value, "result": x.result.value} for x in experiments],
    }


@router.patch("/{candidate_id}", response_model=CandidateOut)
def update_candidate(candidate_id: str, body: CandidateUpdate, ctx: Ctx = Depends(get_ctx), db: Session = Depends(get_db)):
    ctx.can_write()
    c = get_owned(db, ProductCandidate, candidate_id, ctx)
    for k, v in body.model_dump(exclude_none=True).items():
        setattr(c, k, v)
    db.commit()
    return c


# Human decisions. VALIDATED and SCALABLE are NOT reachable here: they require experiment results (see experiments API).
DECISION_TARGETS = {"test": CandidateStatus.PROMISING, "hold": CandidateStatus.INCONCLUSIVE, "reject": CandidateStatus.REJECTED,
                    "reconsider": CandidateStatus.RESEARCHING}


@router.post("/{candidate_id}/decision")
def decide(candidate_id: str, body: DecisionIn, ctx: Ctx = Depends(get_ctx), db: Session = Depends(get_db)):
    ctx.can_write()
    c = get_owned(db, ProductCandidate, candidate_id, ctx)
    if c.status in (CandidateStatus.VALIDATED, CandidateStatus.SCALABLE) and body.decision != "reject":
        raise HTTPException(409, "Validated candidates change status through experiment results")
    to = DECISION_TARGETS[body.decision]
    db.add(ProductDecision(organization_id=ctx.org_id, candidate_id=c.id, decided_by=ctx.user_id, decision=body.decision,
                           from_status=c.status.value, to_status=to.value, rationale=body.rationale))
    c.status, c.status_reason = to, f"Manual decision '{body.decision}': {body.rationale}"[:2000]
    audit(db, "candidate.decision", org_id=ctx.org_id, user_id=ctx.user_id, entity_type="candidate", entity_id=c.id,
          details={"decision": body.decision}, ip=ctx.ip)
    db.commit()
    return {"ok": True, "status": c.status.value}


@router.post("/{candidate_id}/offers", status_code=201)
def add_offer(candidate_id: str, body: SupplierOfferIn, ctx: Ctx = Depends(get_ctx), db: Session = Depends(get_db)):
    ctx.can_write()
    c = get_owned(db, ProductCandidate, candidate_id, ctx)
    ext = (body.product_url or body.supplier_name)[:200]
    sup = db.scalar(select(Supplier).where(Supplier.organization_id == ctx.org_id, Supplier.platform == body.platform, Supplier.name == body.supplier_name))
    if sup is None:
        sup = Supplier(organization_id=ctx.org_id, platform=body.platform, external_id=ext, name=body.supplier_name, url=body.product_url)
        db.add(sup)
        db.flush()
    data = body.model_dump(exclude={"supplier_name", "platform"})
    o = SupplierOffer(organization_id=ctx.org_id, candidate_id=c.id, supplier_id=sup.id, source="manual", **data)
    db.add(o)
    audit(db, "offer.create", org_id=ctx.org_id, user_id=ctx.user_id, entity_type="candidate", entity_id=c.id, ip=ctx.ip)
    db.commit()
    return _offer_out(o, sup)


@router.delete("/{candidate_id}/offers/{offer_id}")
def delete_offer(candidate_id: str, offer_id: str, ctx: Ctx = Depends(get_ctx), db: Session = Depends(get_db)):
    ctx.can_write()
    c = get_owned(db, ProductCandidate, candidate_id, ctx)
    o = get_owned(db, SupplierOffer, offer_id, ctx)
    if o.candidate_id != c.id:
        raise HTTPException(404, "Not found")
    db.delete(o)
    db.commit()
    return {"ok": True}


@router.post("/{candidate_id}/finance")
def calculate(candidate_id: str, body: dict[str, Any], ctx: Ctx = Depends(get_ctx), db: Session = Depends(get_db), save: bool = False):
    """Recalculate unit economics with user-adjusted assumptions. body = {inputs: {...}, scenarios?: {...}, verified?: {...}, label?}."""
    c = get_owned(db, ProductCandidate, candidate_id, ctx)
    try:
        inputs = FinanceInputs(**(body.get("inputs") or {}))
        scen = {k: ScenarioAdjust(**v) for k, v in (body.get("scenarios") or {}).items()} or DEFAULT_SCENARIOS
    except ValidationError as e:
        raise HTTPException(422, e.errors(include_url=False, include_context=False)) from None
    verified = {k: bool(v) for k, v in (body.get("verified") or {}).items()}
    result = analyze(inputs, scen, verified)
    landed = inputs.unit_cost + inputs.shipping_cost + inputs.fulfillment_cost + inputs.packaging_cost
    result["price_suggestion"] = suggest_price(landed * (1 + inputs.duties_pct_of_cost))
    if save:
        ctx.can_write()
        db.add(ProfitCalculation(organization_id=ctx.org_id, candidate_id=c.id, created_by=ctx.user_id, inputs=inputs.model_dump(),
                                 results=result, label=str(body.get("label") or "manual")[:120]))
        db.commit()
    return result


@router.get("/{candidate_id}/report")
def candidate_report(candidate_id: str, ctx: Ctx = Depends(get_ctx), db: Session = Depends(get_db)):
    """Opportunity report for one candidate (all 20 sections), with negative findings included."""
    d = get_candidate(candidate_id, ctx, db)
    sources = sorted({e["url"] for e in d["evidence"] if e.get("url")})
    successes = [x for x in d["experiments"] if x["result"] == ExperimentResult.success.value]
    return {
        "name": d["name"], "status": d["status"], "status_reason": d["status_reason"],
        "executive_summary": d["status_reason"],
        "problem_evidence": d["problem"], "demand_evidence": d["demand"], "competition": d["competition"],
        "differentiation": d["differentiation"], "suppliers": d["offers"], "costs_and_profit": d["finance"],
        "recommended_price": (d["calculations"][0]["results"].get("price_suggestion") if d["calculations"] else None),
        "risks": d["risk"], "devils_advocate": d["critique"], "scores": d["evaluations"], "confidence": d["confidence"],
        "evidence_coverage": d["evidence_coverage"], "pending_information": d["missing_info"], "next_experiment": d["next_experiment"],
        "experiments_passed": len(successes), "sources": sources[:200],
        "disclaimer": "Desk research and estimates. Not a guarantee of sales." if d["status"] not in ("VALIDATED", "SCALABLE")
        else "Validated by real experiment data; keep monitoring.",
    }


@router.get("/{candidate_id}/report.pdf")
def candidate_report_pdf(candidate_id: str, ctx: Ctx = Depends(get_ctx), db: Session = Depends(get_db)):
    from fastapi.responses import Response

    from ..services.pdf import render_report

    data = render_report(candidate_report(candidate_id, ctx, db))
    return Response(data, media_type="application/pdf",
                    headers={"Content-Disposition": f'attachment; filename="opportunity-{candidate_id[:8]}.pdf"'})
