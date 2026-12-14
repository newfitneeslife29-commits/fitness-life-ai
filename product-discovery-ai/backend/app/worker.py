"""Persistent job worker (PostgreSQL-backed queue).

    python -m app.worker            # run forever
    python -m app.worker --once     # process available jobs, then exit

Claims jobs with SELECT ... FOR UPDATE SKIP LOCKED and a lease. A worker that
dies leaves an expired lease; any worker then re-claims the job and the
orchestrator resumes from the finished tasks (idempotent). Video generation
status polling also runs here.
"""
from __future__ import annotations

import argparse
import logging
import os
import signal
import socket
import time
import uuid
from datetime import datetime, timedelta, timezone

from sqlalchemy import or_, select, update

from .agents.base import StopJob
from .agents.orchestrator import build_context, run_job
from .config import get_settings
from .db import SessionLocal
from .models import JobStatus, ResearchJob
from .security import RedactingFilter, redact

log = logging.getLogger("worker")
WORKER_ID = f"{socket.gethostname()}:{os.getpid()}:{uuid.uuid4().hex[:6]}"
MAX_JOB_ATTEMPTS = 5
_stop = False


def _handle_sig(*_):
    global _stop
    _stop = True


def claim_job(db) -> ResearchJob | None:
    now = datetime.now(timezone.utc)
    lease = get_settings().worker_lease_seconds
    job = db.scalar(
        select(ResearchJob)
        .where(or_(ResearchJob.status == JobStatus.QUEUED,
                   (ResearchJob.status == JobStatus.RUNNING) & (ResearchJob.lease_expires_at < now)))
        .order_by(ResearchJob.created_at)
        .with_for_update(skip_locked=True)
        .limit(1)
    )
    if job is None:
        return None
    resumed = job.status == JobStatus.RUNNING
    job.status = JobStatus.RUNNING
    job.lease_owner = WORKER_ID
    job.lease_expires_at = now + timedelta(seconds=lease)
    job.heartbeat_at = now
    job.attempts += 1
    job.started_at = job.started_at or now
    if job.deadline_at is None:
        job.deadline_at = now + timedelta(minutes=int(job.config.get("max_minutes", 30)))
    job.status_reason = "resumed after worker interruption" if resumed else None
    db.commit()
    return job


def process(job_id: uuid.UUID, sources: dict | None = None) -> None:
    db = SessionLocal()
    try:
        job = db.get(ResearchJob, job_id)
        assert job is not None

        def heartbeat() -> None:
            now = datetime.now(timezone.utc)
            db.execute(update(ResearchJob).where(ResearchJob.id == job.id, ResearchJob.lease_owner == WORKER_ID)
                       .values(heartbeat_at=now, lease_expires_at=now + timedelta(seconds=get_settings().worker_lease_seconds)))
            db.commit()
            if _stop:
                raise StopJob(JobStatus.QUEUED, "worker shutting down; job re-queued")

        if job.attempts > MAX_JOB_ATTEMPTS:
            job.status, job.error = JobStatus.FAILED, f"gave up after {MAX_JOB_ATTEMPTS} attempts"
            db.commit()
            return
        ctx = build_context(db, job, WORKER_ID, heartbeat, sources=sources)
        try:
            run_job(ctx)
            db.refresh(job)
            if job.status == JobStatus.RUNNING:
                job.status, job.progress, job.phase = JobStatus.COMPLETED, 1.0, "completed"
                job.finished_at = datetime.now(timezone.utc)
                ctx.log("orchestrator", "job completed")
        except StopJob as s:
            db.rollback()
            db.refresh(job)
            if job.status == JobStatus.RUNNING:  # user-initiated stops already set the status
                job.status = s.status
            job.status_reason = s.reason
            if job.status == JobStatus.CANCELLED:
                job.finished_at = datetime.now(timezone.utc)
            ctx.log("orchestrator", f"stopped: {job.status.value} - {s.reason}", "warning")
        except Exception as e:  # noqa: BLE001
            log.exception("job %s crashed", job.id)
            db.rollback()
            db.refresh(job)
            job.status = JobStatus.FAILED
            job.error = redact(f"{type(e).__name__}: {e}")[:2000]
            job.finished_at = datetime.now(timezone.utc)
        finally:
            for s in ctx.sources.values():
                s.client.close()
        job.lease_owner = None
        job.lease_expires_at = None
        db.commit()
    finally:
        db.close()


def poll_assets() -> int:
    """Advance video generations that are in flight (best effort)."""
    try:
        from .creative.video_jobs import poll_pending_assets
    except ImportError:
        return 0
    return poll_pending_assets()


def run(once: bool = False) -> None:
    settings = get_settings()
    signal.signal(signal.SIGTERM, _handle_sig)
    signal.signal(signal.SIGINT, _handle_sig)
    log.info("worker %s started", WORKER_ID)
    while not _stop:
        db = SessionLocal()
        try:
            job = claim_job(db)
            job_id = job.id if job else None
        finally:
            db.close()
        if job_id:
            log.info("processing job %s", job_id)
            process(job_id)
            continue
        try:
            poll_assets()
        except Exception:  # noqa: BLE001
            log.exception("asset polling failed")
        if once:
            break
        time.sleep(settings.worker_poll_seconds)


def main() -> None:
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s %(message)s")
    for h in logging.getLogger().handlers:
        h.addFilter(RedactingFilter())
    p = argparse.ArgumentParser()
    p.add_argument("--once", action="store_true")
    run(once=p.parse_args().once)


if __name__ == "__main__":
    main()
