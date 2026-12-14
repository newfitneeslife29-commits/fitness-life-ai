"""Job lifecycle with TEST-ONLY fixture sources (no network)."""
import uuid

import pytest
from sqlalchemy import func, select

from app import worker
from app.agents import research
from app.db import SessionLocal
from app.models import CandidateStatus, Evidence, ProductCandidate, ProductEvaluation, ResearchJob, ResearchSource, ResearchTask, TaskStatus
from tests.fakes import FakeSE, fake_sources

CONFIG = {"seed_topics": ["cable organizer"], "categories": ["office & desk"], "depth": "standard", "use_llm": False,
          "num_candidates": 5}


@pytest.fixture(autouse=True)
def _no_wait(monkeypatch):
    monkeypatch.setattr(research, "RETRY_WAIT_S", 0)


def start(client, config=None):
    pid = client.post("/api/projects", json={"name": "t", "config": config or CONFIG}).json()["id"]
    r = client.post(f"/api/projects/{pid}/jobs")
    assert r.status_code == 201, r.text
    return r.json()["id"]


def run_once(sources=None):
    db = SessionLocal()
    job = worker.claim_job(db)
    db.close()
    assert job is not None
    worker.process(job.id, sources=sources or fake_sources())
    return job.id


def job_row(jid):
    db = SessionLocal()
    j = db.get(ResearchJob, uuid.UUID(jid))
    db.expunge(j)
    db.close()
    return j


def test_full_job_completes_with_evidence(auth_client):
    jid = start(auth_client)
    run_once()
    j = job_row(jid)
    assert j.status.value == "COMPLETED", (j.status, j.status_reason, j.error)
    db = SessionLocal()
    assert db.scalar(select(func.count()).select_from(ResearchSource).where(ResearchSource.job_id == j.id)) > 0
    assert db.scalar(select(func.count()).select_from(Evidence).where(Evidence.job_id == j.id)) > 0
    cands = list(db.scalars(select(ProductCandidate).where(ProductCandidate.job_id == j.id)))
    assert cands, "seed with a product noun must produce a candidate"
    for c in cands:
        # never VALIDATED/SCALABLE without real market experiments
        assert c.status not in (CandidateStatus.VALIDATED, CandidateStatus.SCALABLE)
        assert c.status != CandidateStatus.RESEARCHING or c.status == CandidateStatus.REJECTED
        if c.status != CandidateStatus.REJECTED:
            assert c.next_experiment
            dims = list(db.scalars(select(ProductEvaluation).where(ProductEvaluation.candidate_id == c.id)))
            assert dims
            # unscored dimensions stay NULL, never invented
            assert any(d.score is None for d in dims)
            assert c.evidence_coverage < 1.0
    db.close()
    rep = auth_client.get(f"/api/jobs/{jid}/report").json()
    rep = rep["report"]
    assert rep["limitations"]
    assert "not_accessible" in str(rep) or "sources_not_accessible" in str(rep)


def test_report_and_candidate_endpoints(auth_client):
    jid = start(auth_client)
    run_once()
    cands = auth_client.get(f"/api/candidates?job_id={jid}").json()
    assert cands
    cid = cands[0]["id"]
    d = auth_client.get(f"/api/candidates/{cid}")
    assert d.status_code == 200
    # finance recalculation with user inputs
    r = auth_client.post(f"/api/candidates/{cid}/finance", json={"inputs": {"sale_price": 34.99, "unit_cost": 6, "shipping_cost": 4, "cpa": 14}})
    assert r.status_code == 200, r.text
    assert "scenarios" in r.json()
    # manual decision cannot jump to VALIDATED
    assert auth_client.post(f"/api/candidates/{cid}/decision", json={"decision": "validated"}).status_code == 422


def test_pause_and_idempotent_resume(auth_client):
    jid = start(auth_client)
    src = fake_sources()
    se: FakeSE = src["stackexchange"]
    orig = se.search

    def pausing_search(*a, **k):
        if se.calls == 2:
            db = SessionLocal()
            db.get(ResearchJob, uuid.UUID(jid)).status = "PAUSED"
            db.commit()
            db.close()
        return orig(*a, **k)

    se.search = pausing_search
    run_once(src)
    assert job_row(jid).status.value == "PAUSED"
    db = SessionLocal()
    done_before = db.scalar(select(func.count()).select_from(ResearchTask).where(ResearchTask.job_id == uuid.UUID(jid), ResearchTask.status == TaskStatus.done, ResearchTask.key.like("se:%")))
    db.close()
    assert done_before >= 1
    assert auth_client.post(f"/api/jobs/{jid}/resume").json()["status"] == "QUEUED"
    src2 = fake_sources()
    run_once(src2)
    assert job_row(jid).status.value == "COMPLETED"
    # finished tasks were not re-executed
    db = SessionLocal()
    se_tasks = db.scalar(select(func.count()).select_from(ResearchTask).where(ResearchTask.job_id == uuid.UUID(jid), ResearchTask.key.like("se:%")))
    db.close()
    assert src2["stackexchange"].calls == se_tasks - done_before


def test_cancel_queued_job_is_never_run(auth_client):
    jid = start(auth_client)
    assert auth_client.post(f"/api/jobs/{jid}/cancel").json()["status"] == "CANCELLED"
    db = SessionLocal()
    assert worker.claim_job(db) is None
    db.close()
    assert auth_client.post(f"/api/jobs/{jid}/resume").status_code == 409


def test_request_cap_waits_for_approval(auth_client):
    jid = start(auth_client)
    db = SessionLocal()
    db.get(ResearchJob, uuid.UUID(jid)).max_requests = 3
    db.commit()
    db.close()
    run_once()
    j = job_row(jid)
    assert j.status.value == "WAITING_FOR_APPROVAL", j.status_reason
    assert j.requests_made <= 3
    r = auth_client.post(f"/api/jobs/{jid}/approve-budget", json={"add_requests": 500})
    assert r.status_code == 200 and r.json()["status"] == "QUEUED"
    run_once()
    assert job_row(jid).status.value == "COMPLETED"
    audit = auth_client.get("/api/audit").text
    assert "job.budget_approved" in audit


def test_all_sources_failing_pauses_instead_of_fake_completion(auth_client):
    jid = start(auth_client, {**CONFIG, "seed_topics": [], "depth": "quick"})
    src = fake_sources(fail_times=10_000)
    src.pop("hackernews")
    run_once(src)
    j = job_row(jid)
    assert j.status.value == "PAUSED"
    assert "No documents" in (j.status_reason or "")


def test_budget_check():
    from app.models import Organization
    from app.usage import BudgetExceeded, check_budget

    db = SessionLocal()
    org = Organization(name="o")
    db.add(org)
    db.flush()
    job = ResearchJob(organization_id=org.id, config={}, budget_usd=0.05, spent_usd=0.04)
    with pytest.raises(BudgetExceeded):
        check_budget(db, org_id=org.id, user_id=None, estimated_cost=0.02, job=job)
    check_budget(db, org_id=org.id, user_id=None, estimated_cost=0.005, job=job)
    with pytest.raises(BudgetExceeded):
        check_budget(db, org_id=org.id, user_id=None, estimated_cost=0.005, job=job, pending_cost=0.01)
    db.rollback()
    db.close()


def test_active_job_limit(auth_client):
    for _ in range(3):
        start(auth_client)
    pid = auth_client.post("/api/projects", json={"name": "t4", "config": CONFIG}).json()["id"]
    assert auth_client.post(f"/api/projects/{pid}/jobs").status_code == 429
