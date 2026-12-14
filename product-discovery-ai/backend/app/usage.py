"""Usage ledger and budget enforcement. Every external call goes through here.

Budgets are checked *before* a paid call (with the call's estimated cost) and
recorded *after* it. A job that would exceed its budget raises BudgetExceeded;
the orchestrator then moves it to WAITING_FOR_APPROVAL - money is never spent
past a limit without a person raising it.
"""
from __future__ import annotations

import uuid
from datetime import datetime, timedelta, timezone

from sqlalchemy import func, select, literal_column
from sqlalchemy.orm import Session

from .config import get_settings
from .models import Organization, ResearchJob, UsageLedger, User


class BudgetExceeded(Exception):
    def __init__(self, scope: str, limit: float, would_be: float):
        self.scope, self.limit, self.would_be = scope, limit, would_be
        super().__init__(f"{scope} budget of ${limit:.2f} would be exceeded (${would_be:.2f})")


class RequestLimitExceeded(Exception):
    pass


def _day_start() -> datetime:
    now = datetime.now(timezone.utc)
    return now.replace(hour=0, minute=0, second=0, microsecond=0)


def spent_today(db: Session, org_id: uuid.UUID, user_id: uuid.UUID | None = None) -> float:
    q = select(func.coalesce(func.sum(func.coalesce(UsageLedger.actual_cost_usd, UsageLedger.estimated_cost_usd)), 0.0)).where(
        UsageLedger.organization_id == org_id, UsageLedger.created_at >= _day_start()
    )
    if user_id:
        q = q.where(UsageLedger.user_id == user_id)
    return float(db.scalar(q) or 0.0)


def check_budget(
    db: Session,
    *,
    org_id: uuid.UUID,
    user_id: uuid.UUID | None,
    estimated_cost: float,
    job: ResearchJob | None = None,
    pending_cost: float = 0.0,
) -> None:
    """Raise BudgetExceeded if spending `estimated_cost` breaks any limit.
    `pending_cost` = spend already made in the current task but not yet written."""
    if estimated_cost <= 0:
        return
    settings = get_settings()
    estimated_cost += pending_cost
    if job is not None and job.spent_usd + estimated_cost > job.budget_usd:
        raise BudgetExceeded("job", job.budget_usd, job.spent_usd + estimated_cost)
    org = db.get(Organization, org_id)
    org_limit = org.daily_budget_usd if org else settings.org_daily_budget_usd
    today = spent_today(db, org_id)
    if today + estimated_cost > org_limit:
        raise BudgetExceeded("organization daily", org_limit, today + estimated_cost)
    if user_id:
        user = db.get(User, user_id)
        u_limit = (user.daily_budget_usd if user and user.daily_budget_usd is not None else settings.user_daily_budget_usd)
        u_today = spent_today(db, org_id, user_id)
        if u_today + estimated_cost > u_limit:
            raise BudgetExceeded("user daily", u_limit, u_today + estimated_cost)


def record_usage(
    db: Session,
    *,
    org_id: uuid.UUID,
    provider: str,
    operation: str,
    category: str = "research",
    user_id: uuid.UUID | None = None,
    job: ResearchJob | None = None,
    asset_id: uuid.UUID | None = None,
    model: str | None = None,
    requests: int = 1,
    input_tokens: int = 0,
    output_tokens: int = 0,
    estimated_cost_usd: float = 0.0,
    actual_cost_usd: float | None = None,
    duration_ms: int = 0,
    success: bool = True,
) -> UsageLedger:
    entry = UsageLedger(
        organization_id=org_id,
        user_id=user_id,
        job_id=job.id if job else None,
        asset_id=asset_id,
        provider=provider,
        model=model,
        operation=operation,
        category=category,
        requests=requests,
        input_tokens=input_tokens,
        output_tokens=output_tokens,
        estimated_cost_usd=estimated_cost_usd,
        actual_cost_usd=actual_cost_usd,
        duration_ms=duration_ms,
        success=success,
    )
    db.add(entry)
    if job is not None:
        job.spent_usd = round(job.spent_usd + (actual_cost_usd if actual_cost_usd is not None else estimated_cost_usd), 6)
        job.requests_made += requests
    db.flush()
    return entry


def usage_summary(db: Session, org_id: uuid.UUID, days: int = 30) -> dict:
    since = datetime.now(timezone.utc) - timedelta(days=days)
    cost = func.coalesce(UsageLedger.actual_cost_usd, UsageLedger.estimated_cost_usd)
    rows = db.execute(
        select(
            UsageLedger.provider,
            UsageLedger.category,
            func.count(),
            func.sum(UsageLedger.requests),
            func.sum(UsageLedger.input_tokens),
            func.sum(UsageLedger.output_tokens),
            func.sum(cost),
        )
        .where(UsageLedger.organization_id == org_id, UsageLedger.created_at >= since)
        .group_by(UsageLedger.provider, UsageLedger.category)
    ).all()
    day = func.date_trunc(literal_column("'day'"), UsageLedger.created_at).label("day")
    by_day = db.execute(
        select(day, func.sum(cost), func.sum(UsageLedger.requests))
        .where(UsageLedger.organization_id == org_id, UsageLedger.created_at >= since)
        .group_by(literal_column("1"))
        .order_by(literal_column("1"))
    ).all()
    org = db.get(Organization, org_id)
    return {
        "days": days,
        "by_provider": [
            {"provider": r[0], "category": r[1], "entries": r[2], "requests": int(r[3] or 0), "input_tokens": int(r[4] or 0),
             "output_tokens": int(r[5] or 0), "cost_usd": round(float(r[6] or 0), 4)}
            for r in rows
        ],
        "by_day": [{"day": r[0].date().isoformat(), "cost_usd": round(float(r[1] or 0), 4), "requests": int(r[2] or 0)} for r in by_day],
        "total_cost_usd": round(sum(float(r[6] or 0) for r in rows), 4),
        "today_cost_usd": round(spent_today(db, org_id), 4),
        "daily_limit_usd": org.daily_budget_usd if org else None,
    }
