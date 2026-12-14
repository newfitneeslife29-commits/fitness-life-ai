from __future__ import annotations

import csv
import io
import uuid

from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import FileResponse, RedirectResponse, StreamingResponse
from sqlalchemy import select
from sqlalchemy.orm import Session

from ..audit import audit
from ..creative.generator import ANGLES, compliance_flags, generate
from ..creative.video_jobs import poll_asset, provider_for, submit_asset
from ..db import get_db
from ..deps import Ctx, get_ctx, get_owned
from ..integrations import settings_for_org
from ..llm.client import LLMClient
from ..models import AssetStatus, CreativeAsset, CreativeConcept, CreativeProject, Evidence, Problem, ProductCandidate
from ..schemas import ConceptUpdate, CreativeProjectIn, GenerateConceptsIn, VideoRequestIn
from ..storage import Storage
from ..usage import BudgetExceeded
from ..video.base import VideoProviderError

router = APIRouter(prefix="/api/creative", tags=["creative"])


def _concept_out(c: CreativeConcept) -> dict:
    return {k: getattr(c, k) for k in ("angle", "title", "hook", "audience", "value_proposition", "script_short", "script_long",
                                       "visual_prompt", "status", "favorite", "compliance_flags", "generated_by", "prediction_label", "version")} | {
        "id": str(c.id), "project_id": str(c.project_id), "created_at": c.created_at}


def _asset_out(a: CreativeAsset) -> dict:
    return {"id": str(a.id), "project_id": str(a.project_id), "concept_id": str(a.concept_id) if a.concept_id else None, "kind": a.kind,
            "provider": a.provider, "model": a.model, "params": a.params, "status": a.status.value, "estimated_cost_usd": a.estimated_cost_usd,
            "output_url": a.output_url, "has_file": bool(a.storage_key), "expires_at": a.expires_at, "error": a.error, "approved": a.approved,
            "favorite": a.favorite, "created_at": a.created_at, "provider_request_id": a.provider_request_id}


@router.get("/angles")
def angles() -> dict:
    return ANGLES


@router.get("/projects")
def list_projects(ctx: Ctx = Depends(get_ctx), db: Session = Depends(get_db)):
    rows = db.scalars(select(CreativeProject).where(CreativeProject.organization_id == ctx.org_id).order_by(CreativeProject.created_at.desc()))
    return [{"id": str(p.id), "name": p.name, "candidate_id": str(p.candidate_id), "product_facts": p.product_facts, "created_at": p.created_at} for p in rows]


@router.post("/projects", status_code=201)
def create_project(body: CreativeProjectIn, ctx: Ctx = Depends(get_ctx), db: Session = Depends(get_db)):
    ctx.can_write()
    cand = get_owned(db, ProductCandidate, body.candidate_id, ctx)
    p = CreativeProject(organization_id=ctx.org_id, candidate_id=cand.id, created_by=ctx.user_id, name=body.name, product_facts=body.product_facts)
    db.add(p)
    db.flush()
    audit(db, "creative.project_create", org_id=ctx.org_id, user_id=ctx.user_id, entity_type="creative_project", entity_id=p.id, ip=ctx.ip)
    db.commit()
    return {"id": str(p.id), "name": p.name}


@router.get("/projects/{project_id}")
def get_project(project_id: str, ctx: Ctx = Depends(get_ctx), db: Session = Depends(get_db)):
    p = get_owned(db, CreativeProject, project_id, ctx)
    cand = db.get(ProductCandidate, p.candidate_id)
    concepts = db.scalars(select(CreativeConcept).where(CreativeConcept.project_id == p.id).order_by(CreativeConcept.created_at))
    assets = db.scalars(select(CreativeAsset).where(CreativeAsset.project_id == p.id).order_by(CreativeAsset.created_at.desc()))
    return {"id": str(p.id), "name": p.name, "product_facts": p.product_facts, "candidate": {"id": str(cand.id), "name": cand.name} if cand else None,
            "concepts": [_concept_out(c) for c in concepts], "assets": [_asset_out(a) for a in assets]}


@router.put("/projects/{project_id}/facts")
def update_facts(project_id: str, facts: dict, ctx: Ctx = Depends(get_ctx), db: Session = Depends(get_db)):
    ctx.can_write()
    p = get_owned(db, CreativeProject, project_id, ctx)
    if len(str(facts)) > 20000:
        raise HTTPException(422, "facts too large")
    p.product_facts = facts
    db.commit()
    return {"ok": True}


@router.post("/projects/{project_id}/concepts")
def generate_concepts(project_id: str, body: GenerateConceptsIn, ctx: Ctx = Depends(get_ctx), db: Session = Depends(get_db)):
    ctx.can_write()
    p = get_owned(db, CreativeProject, project_id, ctx)
    cand = db.get(ProductCandidate, p.candidate_id)
    assert cand
    problem = db.get(Problem, cand.problem_id) if cand.problem_id else None
    ev = [e.excerpt for e in db.scalars(select(Evidence).where(Evidence.problem_id == cand.problem_id).limit(8))] if cand.problem_id else []
    llm = LLMClient(db, ctx.org_id, ctx.user_id)
    llm.s = settings_for_org(db, ctx.org_id)
    try:
        items, engine = generate(llm, cand.name, problem.statement if problem else cand.solution_hypothesis, ev, p.product_facts or {},
                                 body.count, body.angles, body.audiences, body.use_llm)
    except BudgetExceeded as e:
        db.commit()
        raise HTTPException(402, f"{e}. Raise the budget in Settings to continue.") from None
    created = []
    for it in items:
        text = " ".join(str(it.get(k, "")) for k in ("hook", "script_short", "script_long", "value_proposition"))
        c = CreativeConcept(organization_id=ctx.org_id, project_id=p.id, generated_by=engine, prediction_label="ai_prediction" if engine == "llm" else "hypothesis",
                            compliance_flags=compliance_flags(text, p.product_facts or {}),
                            **{k: str(it.get(k, ""))[:20000] for k in ("angle", "title", "hook", "audience", "value_proposition", "script_short", "script_long", "visual_prompt")})
        db.add(c)
        created.append(c)
    db.flush()
    audit(db, "creative.concepts_generated", org_id=ctx.org_id, user_id=ctx.user_id, entity_type="creative_project", entity_id=p.id,
          details={"count": len(created), "engine": engine}, ip=ctx.ip)
    db.commit()
    return {"engine": engine, "concepts": [_concept_out(c) for c in created]}


@router.patch("/concepts/{concept_id}")
def update_concept(concept_id: str, body: ConceptUpdate, ctx: Ctx = Depends(get_ctx), db: Session = Depends(get_db)):
    ctx.can_write()
    c = get_owned(db, CreativeConcept, concept_id, ctx)
    data = body.model_dump(exclude_none=True)
    text_changed = any(k in data for k in ("hook", "script_short", "script_long", "title", "visual_prompt"))
    for k, v in data.items():
        setattr(c, k, v)
    if text_changed:
        c.version += 1
        p = db.get(CreativeProject, c.project_id)
        c.compliance_flags = compliance_flags(f"{c.hook} {c.script_short} {c.script_long}", (p.product_facts if p else {}) or {})
    if data.get("status") == "approved" and c.compliance_flags:
        raise HTTPException(409, "Resolve the compliance flags before approving this concept")
    db.commit()
    return _concept_out(c)


@router.delete("/concepts/{concept_id}")
def delete_concept(concept_id: str, ctx: Ctx = Depends(get_ctx), db: Session = Depends(get_db)):
    ctx.can_write()
    db.delete(get_owned(db, CreativeConcept, concept_id, ctx))
    db.commit()
    return {"ok": True}


# ------------------------------------------------------------------- video
@router.get("/video/models")
def video_models(ctx: Ctx = Depends(get_ctx), db: Session = Depends(get_db)):
    prov = provider_for(db, ctx.org_id)
    return {"provider": prov.name, "configured": prov.configured(), "models": prov.models(), "docs": prov.docs_url}


@router.post("/projects/{project_id}/videos", status_code=201)
def request_video(project_id: str, body: VideoRequestIn, ctx: Ctx = Depends(get_ctx), db: Session = Depends(get_db)):
    """Step 1: create the asset and get a cost estimate. Nothing is generated or charged until /approve."""
    ctx.can_write()
    p = get_owned(db, CreativeProject, project_id, ctx)
    concept = get_owned(db, CreativeConcept, body.concept_id, ctx)
    if concept.project_id != p.id:
        raise HTTPException(404, "Concept not in this project")
    prov = provider_for(db, ctx.org_id)
    if not prov.configured():
        raise HTTPException(424, "Higgsfield is not connected: add credentials in Integrations")
    model = body.model or settings_for_org(db, ctx.org_id).higgsfield_default_video_model
    params = {"prompt": body.prompt or concept.visual_prompt or concept.hook, "image_url": body.image_url, "duration": body.duration}
    try:
        est = prov.estimate(model, params)
    except VideoProviderError as e:
        raise HTTPException(e.status_code if e.status_code and 400 <= e.status_code < 500 else 502, str(e)) from None
    a = CreativeAsset(organization_id=ctx.org_id, project_id=p.id, concept_id=concept.id, created_by=ctx.user_id, provider=prov.name,
                      model=model, params=params, status=AssetStatus.awaiting_approval, estimated_cost_usd=est)
    db.add(a)
    db.flush()
    audit(db, "video.estimate", org_id=ctx.org_id, user_id=ctx.user_id, entity_type="asset", entity_id=a.id, details={"usd": est, "model": model}, ip=ctx.ip)
    db.commit()
    return _asset_out(a)


@router.post("/videos/{asset_id}/approve")
def approve_video(asset_id: str, ctx: Ctx = Depends(get_ctx), db: Session = Depends(get_db)):
    """Step 2: explicit approval -> submit to the provider (this spends money)."""
    ctx.can_write()
    a = get_owned(db, CreativeAsset, asset_id, ctx)
    try:
        submit_asset(db, a, ctx.user_id)
    except BudgetExceeded as e:
        raise HTTPException(402, str(e)) from None
    except ValueError as e:
        raise HTTPException(409, str(e)) from None
    except VideoProviderError as e:
        a.status, a.error = AssetStatus.failed, str(e)[:1000]
        db.commit()
        raise HTTPException(502, str(e)) from None
    audit(db, "video.approved_and_submitted", org_id=ctx.org_id, user_id=ctx.user_id, entity_type="asset", entity_id=a.id,
          details={"usd_estimate": a.estimated_cost_usd}, ip=ctx.ip)
    db.commit()
    return _asset_out(a)


@router.post("/videos/{asset_id}/refresh")
def refresh_video(asset_id: str, ctx: Ctx = Depends(get_ctx), db: Session = Depends(get_db)):
    a = get_owned(db, CreativeAsset, asset_id, ctx)
    poll_asset(db, a)
    db.commit()
    return _asset_out(a)


@router.post("/videos/{asset_id}/cancel")
def cancel_video(asset_id: str, ctx: Ctx = Depends(get_ctx), db: Session = Depends(get_db)):
    ctx.can_write()
    a = get_owned(db, CreativeAsset, asset_id, ctx)
    if a.status == AssetStatus.awaiting_approval:
        a.status = AssetStatus.canceled
    elif a.status == AssetStatus.queued and a.provider_request_id:
        if not provider_for(db, ctx.org_id, a.provider).cancel(a.provider_request_id):
            raise HTTPException(409, "Provider refused cancellation (already processing)")
        a.status = AssetStatus.canceled
    else:
        raise HTTPException(409, f"Cannot cancel a {a.status.value} video")
    db.commit()
    return _asset_out(a)


@router.post("/videos/{asset_id}/regenerate", status_code=201)
def regenerate(asset_id: str, ctx: Ctx = Depends(get_ctx), db: Session = Depends(get_db)):
    """New variant with the same parameters: a NEW idempotency key and a fresh approval step."""
    ctx.can_write()
    a = get_owned(db, CreativeAsset, asset_id, ctx)
    b = CreativeAsset(organization_id=ctx.org_id, project_id=a.project_id, concept_id=a.concept_id, created_by=ctx.user_id, provider=a.provider,
                      model=a.model, params=a.params, status=AssetStatus.awaiting_approval, estimated_cost_usd=a.estimated_cost_usd,
                      idempotency_key=str(uuid.uuid4()))
    db.add(b)
    db.commit()
    return _asset_out(b)


@router.patch("/videos/{asset_id}")
def update_video(asset_id: str, body: dict, ctx: Ctx = Depends(get_ctx), db: Session = Depends(get_db)):
    ctx.can_write()
    a = get_owned(db, CreativeAsset, asset_id, ctx)
    if "favorite" in body:
        a.favorite = bool(body["favorite"])
    db.commit()
    return _asset_out(a)


@router.get("/videos/{asset_id}/download")
def download(asset_id: str, ctx: Ctx = Depends(get_ctx), db: Session = Depends(get_db)):
    a = get_owned(db, CreativeAsset, asset_id, ctx)
    st = Storage()
    if a.storage_key:
        path = st.local_path(a.storage_key)
        if path:
            return FileResponse(path, media_type="video/mp4", filename=f"ad-{a.id}.mp4")
        url = st.signed_url(a.storage_key)
        if url:
            return RedirectResponse(url)
    if a.output_url:
        return RedirectResponse(a.output_url)
    raise HTTPException(404, "No file yet")


@router.get("/projects/{project_id}/export")
def export(project_id: str, ctx: Ctx = Depends(get_ctx), db: Session = Depends(get_db), only_approved: bool = True):
    """CSV export of concepts for upload to ad platforms (copy, hooks, scripts)."""
    p = get_owned(db, CreativeProject, project_id, ctx)
    q = select(CreativeConcept).where(CreativeConcept.project_id == p.id)
    if only_approved:
        q = q.where(CreativeConcept.status == "approved")
    buf = io.StringIO()
    w = csv.writer(buf)
    w.writerow(["concept_id", "angle", "title", "hook", "audience", "value_proposition", "primary_text", "script_long", "label"])
    for c in db.scalars(q):
        w.writerow([c.id, c.angle, c.title, c.hook, c.audience, c.value_proposition, c.script_short, c.script_long, c.prediction_label])
    buf.seek(0)
    return StreamingResponse(iter([buf.getvalue()]), media_type="text/csv",
                             headers={"Content-Disposition": f'attachment; filename="creatives-{p.id}.csv"'})
