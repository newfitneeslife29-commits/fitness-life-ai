from __future__ import annotations

import uuid
from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from ..audit import audit
from ..config import get_settings
from ..db import get_db
from ..deps import Ctx, get_ctx, get_owned
from ..models import (
    TERMINAL_JOB_STATUSES, Evidence, JobStatus, Problem, ProductCandidate, ResearchJob, ResearchProject, ResearchSource, ResearchTask,
)
from ..schemas import BudgetExtendIn, JobOut, ProjectIn, ProjectOut, ResearchConfig

router = APIRouter(prefix="/api", tags=["research"])


# ------------------------------------------------------------------- projects
@router.get("/projects", response_model=list[ProjectOut])
def list_projects(ctx: Ctx = Depends(get_ctx), db: Session = Depends(get_db)):
    return list(db.scalars(select(ResearchProject).where(ResearchProject.organization_id == ctx.org_id, ResearchProject.archived.is_(False))
                           .order_by(ResearchProject.created_at.desc())))


@router.post("/projects", response_model=ProjectOut, status_code=201)
def create_project(body: ProjectIn, ctx: Ctx = Depends(get_ctx), db: Session = Depends(get_db)):
    ctx.can_write()
    p = ResearchProject(organization_id=ctx.org_id, created_by=ctx.user_id, name=body.name, description=body.description,
                        config=body.config.model_dump())
    db.add(p)
    db.flush()
    audit(db, "project.create", org_id=ctx.org_id, user_id=ctx.user_id, entity_type="project", entity_id=p.id, ip=ctx.ip)
    db.commit()
    return p


@router.get("/projects/{project_id}", response_model=ProjectOut)
def get_project(project_id: str, ctx: Ctx = Depends(get_ctx), db: Session = Depends(get_db)):
    return get_owned(db, ResearchProject, project_id, ctx)


@router.put("/projects/{project_id}", response_model=ProjectOut)
def update_project(project_id: str, body: ProjectIn, ctx: Ctx = Depends(get_ctx), db: Session = Depends(get_db)):
    ctx.can_write()
    p = get_owned(db, ResearchProject, project_id, ctx)
    p.name, p.description, p.config = body.name, body.description, body.config.model_dump()
    audit(db, "project.update", org_id=ctx.org_id, user_id=ctx.user_id, entity_type="project", entity_id=p.id, ip=ctx.ip)
    db.commit()
    return p


@router.delete("/projects/{project_id}")
def archive_project(project_id: str, ctx: Ctx = Depends(get_ctx), db: Session = Depends(get_db)):
    ctx.can_write()
    p = get_owned(db, ResearchProject, project_id, ctx)
    p.archived = True
    audit(db, "project.archive", org_id=ctx.org_id, user_id=ctx.user_id, entity_type="project", entity_id=p.id, ip=ctx.ip)
    db.commit()
    return {"ok": True}


# ------------------------------------------------------------------- jobs
@router.post("/projects/{project_id}/jobs", response_model=JobOut, status_code=201)
def start_job(project_id: str, ctx: Ctx = Depends(get_ctx), db: Session = Depends(get_db)):
    ctx.can_write()
    s = get_settings()
    p = get_owned(db, ResearchProject, project_id, ctx)
    cfg = ResearchConfig(**p.config)
    active = db.scalar(select(func.count()).select_from(ResearchJob).where(
        ResearchJob.organization_id == ctx.org_id, ResearchJob.status.in_([JobStatus.QUEUED, JobStatus.RUNNING])))
    if active >= 3:
        raise HTTPException(429, "Too many active jobs in this organization (max 3). Wait or cancel one.")
    job = ResearchJob(organization_id=ctx.org_id, project_id=p.id, created_by=ctx.user_id, config=cfg.model_dump(),
                      budget_usd=min(cfg.budget_usd, s.hard_max_job_budget_usd),
                      max_requests=s.default_max_requests_per_job * {"quick": 1, "standard": 2, "deep": 4}[cfg.depth])
    db.add(job)
    db.flush()
    audit(db, "job.start", org_id=ctx.org_id, user_id=ctx.user_id, entity_type="job", entity_id=job.id,
          details={"budget_usd": job.budget_usd, "depth": cfg.depth}, ip=ctx.ip)
    db.commit()
    return job


@router.get("/jobs", response_model=list[JobOut])
def list_jobs(project_id: str | None = None, ctx: Ctx = Depends(get_ctx), db: Session = Depends(get_db), limit: int = Query(50, le=200)):
    q = select(ResearchJob).where(ResearchJob.organization_id == ctx.org_id)
    if project_id:
        q = q.where(ResearchJob.project_id == get_owned(db, ResearchProject, project_id, ctx).id)
    return list(db.scalars(q.order_by(ResearchJob.created_at.desc()).limit(limit)))


@router.get("/jobs/{job_id}", response_model=JobOut)
def get_job(job_id: str, ctx: Ctx = Depends(get_ctx), db: Session = Depends(get_db)):
    return get_owned(db, ResearchJob, job_id, ctx)


@router.get("/jobs/{job_id}/activity")
def job_activity(job_id: str, ctx: Ctx = Depends(get_ctx), db: Session = Depends(get_db)):
    job = get_owned(db, ResearchJob, job_id, ctx)
    tasks = db.execute(select(ResearchTask.agent, ResearchTask.status, func.count(), func.sum(ResearchTask.cost_usd))
                       .where(ResearchTask.job_id == job.id).group_by(ResearchTask.agent, ResearchTask.status)).all()
    return {"activity": list(reversed(job.activity or []))[:200], "checkpoint": job.checkpoint,
            "tasks": [{"agent": a, "status": s.value, "count": n, "cost_usd": round(float(c or 0), 4)} for a, s, n, c in tasks]}


def _transition(db: Session, ctx: Ctx, job: ResearchJob, allowed: set[JobStatus], to: JobStatus, action: str, reason: str) -> ResearchJob:
    ctx.can_write()
    db.refresh(job, with_for_update=True)
    if job.status not in allowed:
        raise HTTPException(409, f"Cannot {action} a job that is {job.status.value}")
    job.status = to
    job.status_reason = reason
    if to == JobStatus.CANCELLED:
        job.finished_at = datetime.now(timezone.utc)
    audit(db, f"job.{action}", org_id=ctx.org_id, user_id=ctx.user_id, entity_type="job", entity_id=job.id, ip=ctx.ip)
    db.commit()
    return job


@router.post("/jobs/{job_id}/pause", response_model=JobOut)
def pause_job(job_id: str, ctx: Ctx = Depends(get_ctx), db: Session = Depends(get_db)):
    job = get_owned(db, ResearchJob, job_id, ctx)
    return _transition(db, ctx, job, {JobStatus.QUEUED, JobStatus.RUNNING}, JobStatus.PAUSED, "pause", "paused by user")


@router.post("/jobs/{job_id}/resume", response_model=JobOut)
def resume_job(job_id: str, ctx: Ctx = Depends(get_ctx), db: Session = Depends(get_db)):
    job = get_owned(db, ResearchJob, job_id, ctx)
    allowed = {JobStatus.PAUSED, JobStatus.WAITING_FOR_CREDENTIALS, JobStatus.FAILED}
    if job.deadline_at and job.deadline_at < datetime.now(timezone.utc):
        job.deadline_at = datetime.now(timezone.utc) + timedelta(minutes=int(job.config.get("max_minutes", 30)))
    if job.status == JobStatus.FAILED:
        job.attempts = 0
        job.error = None
    return _transition(db, ctx, job, allowed, JobStatus.QUEUED, "resume", "resumed by user")


@router.post("/jobs/{job_id}/cancel", response_model=JobOut)
def cancel_job(job_id: str, ctx: Ctx = Depends(get_ctx), db: Session = Depends(get_db)):
    job = get_owned(db, ResearchJob, job_id, ctx)
    return _transition(db, ctx, job, set(JobStatus) - TERMINAL_JOB_STATUSES, JobStatus.CANCELLED, "cancel", "cancelled by user")


@router.post("/jobs/{job_id}/approve-budget", response_model=JobOut)
def approve_budget(job_id: str, body: BudgetExtendIn, ctx: Ctx = Depends(get_ctx), db: Session = Depends(get_db)):
    """Explicit, audited approval to spend more on a job (required to leave WAITING_FOR_APPROVAL)."""
    from ..models import Role

    ctx.require(Role.owner, Role.admin, Role.member)
    s = get_settings()
    job = get_owned(db, ResearchJob, job_id, ctx)
    if job.budget_usd + body.add_usd > s.hard_max_job_budget_usd:
        raise HTTPException(422, f"Job budget cannot exceed ${s.hard_max_job_budget_usd:.0f}")
    db.refresh(job, with_for_update=True)
    if job.status in TERMINAL_JOB_STATUSES:
        raise HTTPException(409, "Job already finished")
    job.budget_usd = round(job.budget_usd + body.add_usd, 2)
    job.max_requests += body.add_requests
    if body.add_minutes:
        base = max(job.deadline_at or datetime.now(timezone.utc), datetime.now(timezone.utc))
        job.deadline_at = base + timedelta(minutes=body.add_minutes)
    if job.status in (JobStatus.WAITING_FOR_APPROVAL, JobStatus.PAUSED):
        job.status = JobStatus.QUEUED
        job.status_reason = "budget extended by user"
    audit(db, "job.budget_approved", org_id=ctx.org_id, user_id=ctx.user_id, entity_type="job", entity_id=job.id,
          details=body.model_dump(), ip=ctx.ip)
    db.commit()
    return job


@router.get("/jobs/{job_id}/report")
def job_report(job_id: str, ctx: Ctx = Depends(get_ctx), db: Session = Depends(get_db)):
    from ..agents.orchestrator import build_report

    job = get_owned(db, ResearchJob, job_id, ctx)
    report = job.summary if job.status == JobStatus.COMPLETED and job.summary else build_report(db, job)
    return {"job": JobOut.model_validate(job).model_dump(mode="json"), "report": report}


@router.get("/jobs/{job_id}/sources")
def job_sources(job_id: str, ctx: Ctx = Depends(get_ctx), db: Session = Depends(get_db), offset: int = 0, limit: int = Query(100, le=500),
                source_type: str | None = None):
    job = get_owned(db, ResearchJob, job_id, ctx)
    q = select(ResearchSource).where(ResearchSource.job_id == job.id)
    if source_type:
        q = q.where(ResearchSource.source_type == source_type)
    total = db.scalar(select(func.count()).select_from(q.subquery()))
    rows = db.scalars(q.order_by(ResearchSource.fetched_at.desc()).offset(offset).limit(limit))
    return {"total": total, "items": [{"id": str(s.id), "source_type": s.source_type, "url": s.url, "title": s.title, "excerpt": s.excerpt[:600],
                                        "published_at": s.published_at, "fetched_at": s.fetched_at, "meta": s.meta} for s in rows]}


@router.get("/jobs/{job_id}/problems")
def job_problems(job_id: str, ctx: Ctx = Depends(get_ctx), db: Session = Depends(get_db)):
    job = get_owned(db, ResearchJob, job_id, ctx)
    rows = db.scalars(select(Problem).where(Problem.job_id == job.id).order_by(Problem.mention_count.desc()))
    return [{"id": str(p.id), "statement": p.statement, "category": p.category, "level": p.level.value, "mention_count": p.mention_count,
             "distinct_sources": p.distinct_sources, "keywords": p.keywords, "rationale": p.rationale, "extracted_by": p.extracted_by} for p in rows]


@router.get("/evidence")
def list_evidence(ctx: Ctx = Depends(get_ctx), db: Session = Depends(get_db), job_id: str | None = None, candidate_id: str | None = None,
                  problem_id: str | None = None, kind: str | None = None, limit: int = Query(200, le=1000)):
    q = select(Evidence).where(Evidence.organization_id == ctx.org_id)
    try:
        if job_id:
            q = q.where(Evidence.job_id == uuid.UUID(job_id))
        if candidate_id:
            cand = get_owned(db, ProductCandidate, candidate_id, ctx)
            q = q.where((Evidence.candidate_id == cand.id) | ((Evidence.problem_id == cand.problem_id) if cand.problem_id else False))
        if problem_id:
            q = q.where(Evidence.problem_id == uuid.UUID(problem_id))
    except ValueError:
        raise HTTPException(422, "invalid id") from None
    if kind:
        q = q.where(Evidence.kind == kind)
    rows = db.scalars(q.order_by(Evidence.created_at.desc()).limit(limit))
    return [{"id": str(e.id), "kind": e.kind, "stage": e.stage.value, "excerpt": e.excerpt, "url": e.url, "metric_name": e.metric_name,
             "metric_value": e.metric_value, "reliability": e.reliability.value, "extracted_by": e.extracted_by,
             "observed_at": e.observed_at, "source_id": str(e.source_id) if e.source_id else None} for e in rows]
