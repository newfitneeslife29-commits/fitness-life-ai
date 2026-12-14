"""Agent runtime: idempotent tasks, activity log, limits.

A task is identified by (job_id, agent, key). Finished tasks are never re-run,
so a job resumed after a crash, pause or restart continues where it stopped.
"""
from __future__ import annotations

import logging
import traceback
from dataclasses import dataclass
from datetime import datetime, timezone
from typing import Any, Callable

from sqlalchemy import select
from sqlalchemy.orm import Session

from ..llm.client import LLMClient
from ..models import JobStatus, ResearchJob, ResearchTask, TaskStatus
from ..schemas import ResearchConfig
from ..security import redact
from ..sources.base import SourceUnavailable
from ..usage import BudgetExceeded, RequestLimitExceeded, record_usage

log = logging.getLogger(__name__)

MAX_TASK_ATTEMPTS = 3
MAX_ACTIVITY = 400


class StopJob(Exception):
    """Raised to stop the run loop; carries the status to leave the job in."""

    def __init__(self, status: JobStatus, reason: str):
        self.status, self.reason = status, reason
        super().__init__(reason)


@dataclass
class AgentSpec:
    name: str
    title: str
    objective: str
    inputs: str
    outputs: str
    sources: str
    limits: str
    metrics: str


AGENT_SPECS: list[AgentSpec] = [
    AgentSpec("discovery", "Discovery Agent", "Turn categories and seed topics into problem-oriented search queries.",
              "ResearchConfig (categories, seeds, depth)", "Query plan [{category, query, site}]", "none / Claude (optional)",
              "≤ 12 queries per category (deep), deduplicated", "queries planned"),
    AgentSpec("consumer_intel", "Consumer Intelligence Agent", "Collect real consumer conversations about problems.",
              "Query plan", "ResearchSources + Evidence (complaint, question, workaround, willingness to pay)",
              "Stack Exchange, Hacker News, Reddit (with credentials)", "job request cap, per-host rate limits", "documents fetched, signals found"),
    AgentSpec("problem_research", "Problem Research Agent", "Cluster signals into problems and grade them mentioned → willing to pay.",
              "ResearchSources", "Problems with level, mentions, distinct sources", "stored evidence / Claude (optional)",
              "top documents per category", "problems by level"),
    AgentSpec("product_research", "Product Research Agent", "Form product hypotheses that solve recurring problems; drop excluded categories.",
              "Problems", "ProductCandidates", "stored evidence / Claude (optional)", "num_candidates", "candidates created / excluded"),
    AgentSpec("demand", "Demand Analysis Agent", "Measure interest, attention and intent with several independent signals.",
              "Candidate", "Demand evidence + summary", "Wikipedia pageviews, Stack Exchange, Hacker News", "3-6 calls per candidate",
              "signals by stage"),
    AgentSpec("competition", "Competition Analysis Agent", "Estimate competition and price landscape; say when it cannot be evaluated.",
              "Candidate", "Competition level + summary", "eBay Browse, Meta Ad Library (credentials)", "2 calls per candidate", "level"),
    AgentSpec("supplier", "Supplier Research Agent", "Find real supplier offers and shipping to the target market.",
              "Candidate", "SupplierOffers (unverified until checked)", "AliExpress, CJdropshipping (credentials)", "2 calls per candidate",
              "offers found"),
    AgentSpec("risk", "Risk Analysis Agent", "Regulatory, safety, logistics and return risk.", "Candidate", "Risk summary",
              "CPSC recalls, openFDA, rule base", "2 calls per candidate", "risk level"),
    AgentSpec("financial", "Financial Analysis Agent", "Unit economics in 3 scenarios incl. ads, fees, returns, chargebacks.",
              "Candidate, offers, config", "ProfitCalculation", "none (deterministic)", "-", "verdict"),
    AgentSpec("devils_advocate", "Devil's Advocate Agent", "Argue why the product could fail.", "Everything known",
              "Failure reasons with severity", "rules / Claude (optional)", "1 LLM call per candidate", "kill-reasons"),
    AgentSpec("scoring", "Final Decision Agent", "Transparent scores, confidence, status. Never VALIDATED without real experiment data.",
              "All agent outputs", "ProductEvaluations, status", "none (deterministic)", "-", "status distribution"),
    AgentSpec("validation", "Validation Agent", "Design the cheapest next experiment with success/failure criteria fixed upfront.",
              "Candidate + finance", "Recommended experiment", "none (deterministic)", "-", "experiments proposed"),
]


class AgentContext:
    def __init__(self, db: Session, job: ResearchJob, sources: dict[str, Any], llm: LLMClient | None,
                 worker_id: str, on_heartbeat: Callable[[], None] | None = None):
        self.db = db
        self.job = job
        self.config = ResearchConfig(**job.config)
        self.sources = sources
        self.worker_id = worker_id
        self.on_heartbeat = on_heartbeat
        self.pending_usage: list[dict[str, Any]] = []
        if llm is not None:
            llm.recorder = self.record_llm
            llm.pending_cost = lambda: sum(u.get("estimated_cost_usd", 0.0) for u in self.pending_usage)
        self.llm = llm if (llm and llm.available() and self.config.use_llm) else None

    # -- logging ---------------------------------------------------------------
    def log(self, agent: str, message: str, level: str = "info", **data: Any) -> None:
        entry = {"t": datetime.now(timezone.utc).isoformat(timespec="seconds"), "agent": agent, "level": level,
                 "msg": redact(message)[:500], **({"data": data} if data else {})}
        act = list(self.job.activity or [])
        act.append(entry)
        self.job.activity = act[-MAX_ACTIVITY:]
        getattr(log, level if level in ("info", "warning", "error") else "info")("[job %s] %s: %s", self.job.id, agent, message)

    # -- limits ------------------------------------------------------------------
    def usage_hook(self, provider: str, operation: str, duration_ms: int, success: bool) -> None:
        # Buffered, not written: a failing task rolls back its savepoint, and spend must survive that.
        self.pending_usage.append(dict(provider=provider, operation=operation, category="research",
                                       duration_ms=duration_ms, success=success))
        if self.job.requests_made + len(self.pending_usage) > self.job.max_requests:
            raise RequestLimitExceeded(f"request cap of {self.job.max_requests} reached")

    def request_guard(self) -> None:
        if self.job.requests_made + len(self.pending_usage) >= self.job.max_requests:
            raise RequestLimitExceeded(f"request cap of {self.job.max_requests} reached")

    def record_llm(self, **usage: Any) -> None:
        self.pending_usage.append(usage)

    def flush_usage(self) -> None:
        for u in self.pending_usage:
            record_usage(self.db, org_id=self.job.organization_id, user_id=self.job.created_by, job=self.job, **u)
        self.pending_usage.clear()

    def check_control(self) -> None:
        """Called between tasks: honours pause/cancel from the API, time limits and heartbeats."""
        self.db.commit()
        current = self.db.scalar(select(ResearchJob.status).where(ResearchJob.id == self.job.id))
        if current != JobStatus.RUNNING:
            raise StopJob(current, "stopped by user")
        if self.job.deadline_at and datetime.now(timezone.utc) > self.job.deadline_at:
            raise StopJob(JobStatus.PAUSED, "time limit reached - extend the time limit to continue")
        if self.on_heartbeat:
            self.on_heartbeat()

    # -- idempotent tasks -----------------------------------------------------------
    def run_task(self, agent: str, key: str, fn: Callable[[], dict[str, Any]], inputs: dict[str, Any] | None = None) -> dict[str, Any] | None:
        self.check_control()
        key = key[:300]
        task = self.db.scalar(select(ResearchTask).where(ResearchTask.job_id == self.job.id, ResearchTask.agent == agent, ResearchTask.key == key))
        if task is None:
            task = ResearchTask(organization_id=self.job.organization_id, job_id=self.job.id, agent=agent, key=key, input=inputs or {})
            self.db.add(task)
            self.db.flush()
        if task.status in (TaskStatus.done, TaskStatus.skipped):
            return task.output
        if task.status == TaskStatus.failed and task.attempts >= MAX_TASK_ATTEMPTS:
            return None
        task.status = TaskStatus.running
        task.attempts += 1
        task.started_at = datetime.now(timezone.utc)
        spent_before = self.job.spent_usd
        self.db.commit()
        try:
            with self.db.begin_nested():
                output = fn() or {}
            task.output = output
            task.status = TaskStatus.done
            task.error = None
        except (BudgetExceeded, RequestLimitExceeded) as e:
            task.status = TaskStatus.pending
            task.attempts -= 1
            self.flush_usage()
            self.db.commit()
            raise StopJob(JobStatus.WAITING_FOR_APPROVAL, f"{e}. Approve a higher limit to continue.") from e
        except StopJob:
            task.status = TaskStatus.pending
            task.attempts -= 1
            self.flush_usage()
            self.db.commit()
            raise
        except SourceUnavailable as e:
            task.status = TaskStatus.skipped
            task.output = {"skipped": str(e)}
            self.log(agent, f"source unavailable: {e}", "warning")
        except Exception as e:  # noqa: BLE001 - task-level isolation: one bad item must not kill the job
            task.status = TaskStatus.failed if task.attempts >= MAX_TASK_ATTEMPTS else TaskStatus.pending
            task.error = redact(f"{type(e).__name__}: {e}")[:2000]
            self.log(agent, f"task {key} failed (attempt {task.attempts}): {task.error}", "error",
                     trace=redact(traceback.format_exc(limit=3))[-800:])
        self.flush_usage()
        task.cost_usd = round(self.job.spent_usd - spent_before, 6)
        task.finished_at = datetime.now(timezone.utc)
        self.db.commit()
        return task.output if task.status == TaskStatus.done else None

    def set_phase(self, phase: str, progress: float) -> None:
        self.job.phase = phase
        self.job.progress = max(self.job.progress, min(1.0, progress))
        self.job.checkpoint = {**(self.job.checkpoint or {}), "phase": phase, "at": datetime.now(timezone.utc).isoformat()}
        self.db.commit()
