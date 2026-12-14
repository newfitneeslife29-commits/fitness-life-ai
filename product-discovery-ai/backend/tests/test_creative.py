"""Creative studio + Higgsfield adapter. All HTTP to Higgsfield is MOCKED (respx): no real request, no spend."""
import httpx
import pytest
import respx

from tests.test_jobs import CONFIG, run_once, start

HF = "https://api.higgsfield.ai"
MODEL = "minimax/hailuo-2.3/standard/image-to-video"


@pytest.fixture(autouse=True)
def _no_wait(monkeypatch):
    from app.agents import research

    monkeypatch.setattr(research, "RETRY_WAIT_S", 0)


def candidate(client):
    jid = start(client, CONFIG)
    run_once()
    cands = client.get(f"/api/candidates?job_id={jid}").json()
    return cands[0]["id"]


def project(client):
    cid = candidate(client)
    r = client.post("/api/creative/projects", json={"candidate_id": cid, "name": "ads"})
    assert r.status_code == 201, r.text
    return r.json()["id"]


def test_template_concepts_without_llm(auth_client):
    pid = project(auth_client)
    r = auth_client.post(f"/api/creative/projects/{pid}/concepts", json={"count": 6, "use_llm": True})
    assert r.status_code == 200, r.text
    d = r.json()
    assert d["engine"] == "template"  # no LLM key in tests: clearly labelled
    assert len(d["concepts"]) == 6
    assert all(c["prediction_label"] == "hypothesis" for c in d["concepts"])


def test_cannot_approve_flagged_concept(auth_client):
    pid = project(auth_client)
    c = auth_client.post(f"/api/creative/projects/{pid}/concepts", json={"count": 1}).json()["concepts"][0]
    r = auth_client.patch(f"/api/creative/concepts/{c['id']}", json={"hook": "Clinically proven to cure back pain"})
    assert r.json()["compliance_flags"]
    assert auth_client.patch(f"/api/creative/concepts/{c['id']}", json={"status": "approved"}).status_code == 409


def test_video_requires_credentials(auth_client):
    pid = project(auth_client)
    c = auth_client.post(f"/api/creative/projects/{pid}/concepts", json={"count": 1}).json()["concepts"][0]
    r = auth_client.post(f"/api/creative/projects/{pid}/videos", json={"concept_id": c["id"], "image_url": "https://img.example/p.jpg"})
    assert r.status_code == 424


@respx.mock(assert_all_mocked=False, assert_all_called=False)
def test_video_estimate_approve_poll(auth_client, respx_mock):
    respx_mock.route(host="testserver").pass_through()
    auth_client.put("/api/integrations/higgsfield", json={"credentials": {"key_id": "kid", "key_secret": "ksecret"}})
    pid = project(auth_client)
    c = auth_client.post(f"/api/creative/projects/{pid}/concepts", json={"count": 1}).json()["concepts"][0]

    est = respx_mock.post(f"{HF}/estimate/{MODEL}").mock(return_value=httpx.Response(200, json={"credits": "4.48", "usd": "0.28"}))
    sub = respx_mock.post(f"{HF}/{MODEL}").mock(return_value=httpx.Response(200, json={"request_id": "req-1", "status": "queued"}))
    st = respx_mock.get(f"{HF}/requests/req-1/status").mock(side_effect=[
        httpx.Response(200, json={"status": "in_progress"}),
        httpx.Response(200, json={"status": "completed", "video": {"url": "https://cdn.example/v.mp4"}}),
    ])
    respx_mock.get("https://cdn.example/v.mp4").mock(return_value=httpx.Response(200, content=b"\x00\x00\x00\x18ftypmp42", headers={"content-type": "video/mp4"}))

    r = auth_client.post(f"/api/creative/projects/{pid}/videos", json={"concept_id": c["id"], "image_url": "https://img.example/p.jpg"})
    assert r.status_code == 201, r.text
    a = r.json()
    assert a["status"] == "awaiting_approval" and a["estimated_cost_usd"] == 0.28
    assert est.called and not sub.called  # estimate only: nothing submitted before approval
    assert est.calls[0].request.headers["authorization"] == "Key kid:ksecret"

    r = auth_client.post(f"/api/creative/videos/{a['id']}/approve")
    assert r.status_code == 200, r.text
    assert sub.called and sub.calls[0].request.headers["idempotency-key"]
    assert auth_client.post(f"/api/creative/videos/{a['id']}/approve").status_code == 409  # no double submit

    assert auth_client.post(f"/api/creative/videos/{a['id']}/refresh").json()["status"] == "in_progress"
    done = auth_client.post(f"/api/creative/videos/{a['id']}/refresh").json()
    assert done["status"] == "completed"
    assert st.call_count == 2
    usage = auth_client.get("/api/usage").json()
    assert "0.28" in str(usage)


@respx.mock(assert_all_mocked=False, assert_all_called=False)
def test_failed_generation_records_refund(auth_client, respx_mock):
    respx_mock.route(host="testserver").pass_through()
    auth_client.put("/api/integrations/higgsfield", json={"credentials": {"key_id": "kid", "key_secret": "ksecret"}})
    pid = project(auth_client)
    c = auth_client.post(f"/api/creative/projects/{pid}/concepts", json={"count": 1}).json()["concepts"][0]
    respx_mock.post(f"{HF}/estimate/{MODEL}").mock(return_value=httpx.Response(200, json={"usd": "0.28"}))
    respx_mock.post(f"{HF}/{MODEL}").mock(return_value=httpx.Response(200, json={"request_id": "req-2", "status": "queued"}))
    respx_mock.get(f"{HF}/requests/req-2/status").mock(return_value=httpx.Response(200, json={"status": "nsfw"}))
    a = auth_client.post(f"/api/creative/projects/{pid}/videos", json={"concept_id": c["id"], "image_url": "https://img.example/p.jpg"}).json()
    auth_client.post(f"/api/creative/videos/{a['id']}/approve")
    assert auth_client.post(f"/api/creative/videos/{a['id']}/refresh").json()["status"] == "nsfw"
    from app.db import SessionLocal
    from sqlalchemy import func, select
    from app.models import UsageLedger

    db = SessionLocal()
    total = db.scalar(select(func.sum(UsageLedger.estimated_cost_usd)).where(UsageLedger.category == "video"))
    db.close()
    assert abs(total) < 1e-9


def test_higgsfield_validation_and_errors():
    from app.video.base import VideoProviderError
    from app.video.higgsfield import HiggsfieldProvider

    p = HiggsfieldProvider("kid:ks", client=httpx.Client(transport=httpx.MockTransport(lambda req: httpx.Response(403, json={"detail": "Not enough credits"}))))
    with pytest.raises(VideoProviderError, match="required"):
        p.validate(MODEL, {"prompt": "x"})
    with pytest.raises(VideoProviderError, match="catalogue"):
        p.validate("made/up/model", {"prompt": "x"})
    with pytest.raises(VideoProviderError, match="balance"):
        p.estimate(MODEL, {"prompt": "x", "image_url": "https://a/b.jpg"})
    assert not HiggsfieldProvider("").configured()


def test_experiment_rules(auth_client):
    cid = candidate(auth_client)
    exp = {"candidate_id": cid, "type": "small_ad_test", "name": "ad test",
           "success_criteria": [{"metric": "purchases", "op": ">=", "value": 3}],
           "failure_criteria": [{"metric": "ctr", "op": "<", "value": 0.005}], "min_sample": {"spend": 100}, "budget_usd": 150}
    e = auth_client.post("/api/experiments", json=exp).json()
    assert auth_client.post(f"/api/experiments/{e['id']}/evaluate").status_code == 409  # must approve first
    assert auth_client.post(f"/api/experiments/{e['id']}/approve").status_code == 200
    m = {"candidate_id": cid, "experiment_id": e["id"], "channel": "meta", "day": "2026-12-01", "impressions": 10000, "clicks": 150, "purchases": 4, "spend": 60, "revenue": 140}
    assert auth_client.post("/api/metrics", json=m).status_code == 201
    r = auth_client.post(f"/api/experiments/{e['id']}/evaluate?close=true").json()
    assert r["evaluation"]["result"] == "inconclusive"  # spend 60 < min sample 100
    assert auth_client.get(f"/api/candidates/{cid}").json()["status"] != "VALIDATED"

    e2 = auth_client.post("/api/experiments", json=exp).json()
    auth_client.post(f"/api/experiments/{e2['id']}/approve")
    auth_client.post("/api/metrics", json={**m, "experiment_id": e2["id"], "spend": 120})
    r = auth_client.post(f"/api/experiments/{e2['id']}/evaluate?close=true").json()
    assert r["evaluation"]["result"] == "success"
    assert auth_client.get(f"/api/candidates/{cid}").json()["status"] == "VALIDATED"


def test_metrics_reject_impossible_values(auth_client):
    cid = candidate(auth_client)
    m = {"candidate_id": cid, "channel": "meta", "day": "2026-12-01", "impressions": 10, "clicks": 50, "spend": 5}
    assert auth_client.post("/api/metrics", json=m).status_code == 422
