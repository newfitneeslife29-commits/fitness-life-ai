"""Central orchestrator: runs the agents in phases with checkpoints.

Bounded by design: every loop iterates over a finite, capped list
(queries, problems, candidates) - no agent can spawn unbounded work.
"""
from __future__ import annotations

from collections import Counter
from datetime import datetime, timezone
from typing import Any, Callable

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from ..integrations import settings_for_org
from ..llm.client import LLMClient
from ..models import (
    CandidateStatus, Evidence, JobStatus, Problem, ProductCandidate, ResearchJob, ResearchSource, ResearchTask, TaskStatus,
)
from ..sources.registry import NOT_ACCESSIBLE, all_sources
from . import evaluation as ev
from .base import AgentContext, StopJob
from .research import collect, extract_problems, generate_candidates, plan_queries

CANDIDATE_STEPS: list[tuple[str, Callable[[AgentContext, ProductCandidate], dict[str, Any]]]] = [
    ("demand", ev.demand),
    ("competition", ev.competition),
    ("supplier", ev.suppliers),
    ("risk", ev.risk),
    ("financial", ev.financial),
    ("devils_advocate", ev.devils_advocate),
    ("scoring", ev.score),
    ("validation", ev.design_experiment),
]


def build_context(db: Session, job: ResearchJob, worker_id: str, on_heartbeat: Callable[[], None] | None = None,
                  sources: dict[str, Any] | None = None, llm: LLMClient | None = None) -> AgentContext:
    ctx = AgentContext(db, job, {}, None, worker_id, on_heartbeat)
    org_settings = settings_for_org(db, job.organization_id)
    ctx.sources = sources if sources is not None else all_sources(usage_hook=ctx.usage_hook)
    for s in ctx.sources.values():
        s.usage_hook = ctx.usage_hook
        s.request_guard = ctx.request_guard
        if sources is None:
            s.settings = org_settings
    if llm is None:
        llm = LLMClient(db, job.organization_id, job.created_by, job)
        llm.s = org_settings
    llm.recorder = ctx.record_llm
    llm.pending_cost = lambda: sum(u.get("estimated_cost_usd", 0.0) for u in ctx.pending_usage)
    ctx.llm = llm if (llm.available() and ctx.config.use_llm) else None
    return ctx


def run_job(ctx: AgentContext) -> None:
    """Run (or resume) a job to completion. Raises StopJob to leave it paused/waiting."""
    job, db = ctx.job, ctx.db
    if ctx.config.sources:
        usable = [n for n in ctx.config.sources if n in ctx.sources and ctx.sources[n].configured()]
        if not usable:
            raise StopJob(JobStatus.WAITING_FOR_CREDENTIALS,
                          f"None of the selected sources ({', '.join(ctx.config.sources)}) has credentials configured.")
    if not ctx.llm and ctx.config.use_llm:
        ctx.log("orchestrator", "Claude is not connected for this organization (add your own Anthropic key in Integrations): using deterministic rules (lower recall, fully transparent).", "warning")

    ctx.set_phase("discovery", 0.02)
    queries = plan_queries(ctx)
    collect(ctx, queries)
    ctx.set_phase("problem_research", 0.38)
    extract_problems(ctx)
    ctx.set_phase("product_research", 0.45)
    generate_candidates(ctx)

    cands = list(db.scalars(select(ProductCandidate).where(ProductCandidate.job_id == job.id,
                                                           ProductCandidate.status != CandidateStatus.REJECTED)
                            .order_by(ProductCandidate.created_at)))[: ctx.config.num_candidates]
    total = max(1, len(cands))
    for i, cand in enumerate(cands):
        ev.ensure_researching(cand)
        for step, fn in CANDIDATE_STEPS:
            ctx.run_task(step, f"cand:{cand.id}", lambda fn=fn, cand=cand: fn(ctx, cand), {"candidate": cand.name})
        ctx.set_phase("evaluating_candidates", 0.5 + 0.45 * (i + 1) / total)
    ctx.set_phase("report", 0.97)
    ctx.run_task("report", "final", lambda: build_report(db, job), {})
    job.summary = build_report(db, job)


def build_report(db: Session, job: ResearchJob) -> dict[str, Any]:
    cands = list(db.scalars(select(ProductCandidate).where(ProductCandidate.job_id == job.id)))
    by_status = Counter(c.status.value for c in cands)
    ranked = sorted([c for c in cands if c.status in (CandidateStatus.PROMISING, CandidateStatus.INCONCLUSIVE)],
                    key=lambda c: (c.status == CandidateStatus.PROMISING, c.overall_score or 0), reverse=True)
    src_counts = dict(db.execute(select(ResearchSource.source_type, func.count()).where(ResearchSource.job_id == job.id)
                                 .group_by(ResearchSource.source_type)).all())
    problems = Counter(p.level.value for p in db.scalars(select(Problem).where(Problem.job_id == job.id)))
    skipped = [t.output.get("skipped") for t in db.scalars(select(ResearchTask).where(ResearchTask.job_id == job.id,
                                                                                         ResearchTask.status == TaskStatus.skipped))]
    failed = db.scalar(select(func.count()).select_from(ResearchTask).where(ResearchTask.job_id == job.id,
                                                                            ResearchTask.status.in_([TaskStatus.failed, TaskStatus.pending])))
    n_evidence = db.scalar(select(func.count()).select_from(Evidence).where(Evidence.job_id == job.id))
    promising = by_status.get("PROMISING", 0)
    rejected_reasons = Counter((c.status_reason or "").split(":")[0] for c in cands if c.status == CandidateStatus.REJECTED)
    if promising:
        headline = (f"{promising} of {len(cands)} candidates look promising on desk research. None is validated: each needs the "
                    "recommended low-cost experiment before any scale-up.")
    elif cands:
        headline = (f"No candidate reached 'promising' with the evidence available ({len(cands)} investigated). "
                    "This is a valid result: see missing information and connect more sources to raise coverage.")
    else:
        headline = "No product candidates could be formed from the collected evidence. Try other categories, seeds or deeper research."
    return {
        "generated_at": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "executive_summary": headline,
        "counts": {"candidates": len(cands), "by_status": dict(by_status), "documents": sum(src_counts.values()),
                   "evidence": n_evidence, "problems_by_level": dict(problems), "incomplete_tasks": failed},
        "pending": by_status.get("INCONCLUSIVE", 0) + by_status.get("RESEARCHING", 0) + by_status.get("DISCOVERED", 0),
        "rejected_reasons": dict(rejected_reasons.most_common(8)),
        "top": [{"id": str(c.id), "name": c.name, "status": c.status.value, "score": c.overall_score, "coverage": c.evidence_coverage,
                 "confidence": c.confidence, "competition": c.competition_level, "finance_verdict": (c.finance_summary or {}).get("verdict"),
                 "risk": (c.risk_summary or {}).get("level"), "next_experiment": (c.next_experiment or {}).get("type")} for c in ranked[:10]],
        "sources_used": src_counts,
        "sources_skipped": sorted(set(filter(None, skipped)))[:20],
        "sources_not_accessible": [x["name"] for x in NOT_ACCESSIBLE],
        "spend_usd": round(job.spent_usd, 4),
        "requests": job.requests_made,
        "limitations": [
            "Desk research only: no candidate is VALIDATED until a real experiment meets its pre-set criteria.",
            "Attention metrics (pageviews, question views) are not purchase data.",
            "Competition is 'not evaluable' unless marketplace/ad-library credentials are connected.",
            "Financials use stated assumptions until supplier quotes and ad results replace them.",
        ],
    }
