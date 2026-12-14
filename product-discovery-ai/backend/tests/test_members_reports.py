import pytest
from fastapi.testclient import TestClient

from tests.conftest import register
from tests.test_jobs import CONFIG, run_once, start


@pytest.fixture(autouse=True)
def _no_wait(monkeypatch):
    from app.agents import research

    monkeypatch.setattr(research, "RETRY_WAIT_S", 0)


def test_invitation_flow_and_roles(client, monkeypatch):
    owner = register(TestClient(client.app), "own@example.com")
    r = owner.post("/api/invitations", json={"email": "view@example.com", "role": "viewer"})
    assert r.status_code == 201, r.text
    token = r.json()["invite_link"].split("invite=")[1].split("&")[0]
    assert token not in owner.get("/api/invitations").text  # token shown once, never listed
    assert token not in owner.get("/api/audit").text

    # registration closed: only invitations work
    from app.config import get_settings
    monkeypatch.setattr(get_settings(), "allow_registration", False)
    stranger = TestClient(client.app)
    assert stranger.post("/api/auth/register", json={"email": "x@example.com", "password": "password1234"}).status_code == 403
    # wrong email for the token
    assert stranger.post("/api/auth/register", json={"email": "other@example.com", "password": "password1234", "invite_token": token}).status_code == 400

    viewer = TestClient(client.app)
    r = viewer.post("/api/auth/register", json={"email": "view@example.com", "password": "password1234", "invite_token": token})
    assert r.status_code == 201, r.text
    viewer.headers.update({"x-requested-with": "pdai"})
    me = viewer.get("/api/auth/me").json()
    assert me["role"] == "viewer"
    # same organization: sees owner's project, cannot write
    pid = owner.post("/api/projects", json={"name": "shared"}).json()["id"]
    assert viewer.get(f"/api/projects/{pid}").status_code == 200
    assert viewer.post("/api/projects", json={"name": "nope"}).status_code == 403
    assert viewer.post("/api/invitations", json={"email": "z@example.com"}).status_code == 403
    # token is single use
    assert TestClient(client.app).post("/api/auth/register", json={"email": "view@example.com", "password": "password1234", "invite_token": token}).status_code in (400, 409)

    members = owner.get("/api/members").json()
    vid = next(m["user_id"] for m in members if m["email"] == "view@example.com")
    assert owner.patch(f"/api/members/{vid}", json={"role": "member"}).json()["role"] == "member"
    owner_id = next(m["user_id"] for m in members if m["you"])
    assert owner.patch(f"/api/members/{owner_id}", json={"role": "viewer"}).status_code == 409
    assert owner.delete(f"/api/members/{vid}").status_code == 200
    assert viewer.get("/api/auth/me").status_code in (401, 403)


def test_invitation_isolated_per_org(client):
    a = register(TestClient(client.app), "a2@example.com")
    b = register(TestClient(client.app), "b2@example.com")
    inv = a.post("/api/invitations", json={"email": "n@example.com"}).json()["id"]
    assert b.delete(f"/api/invitations/{inv}").status_code == 404
    assert all(m["email"] != "a2@example.com" for m in b.get("/api/members").json())


def test_revoked_invitation_rejected(client):
    a = register(TestClient(client.app), "a3@example.com")
    r = a.post("/api/invitations", json={"email": "r@example.com"}).json()
    token = r["invite_link"].split("invite=")[1].split("&")[0]
    assert a.delete(f"/api/invitations/{r['id']}").status_code == 200
    resp = TestClient(client.app).post("/api/auth/register", json={"email": "r@example.com", "password": "password1234", "invite_token": token})
    assert resp.status_code == 400


def test_pdf_report(auth_client):
    jid = start(auth_client, CONFIG)
    run_once()
    cid = auth_client.get(f"/api/candidates?job_id={jid}").json()[0]["id"]
    r = auth_client.get(f"/api/candidates/{cid}/report.pdf")
    assert r.status_code == 200
    assert r.headers["content-type"] == "application/pdf"
    assert r.content.startswith(b"%PDF")


META_CSV = """Reporting starts,Ad set name,Impressions,Link clicks,Adds to cart,Purchases,Amount spent (USD),Purchases conversion value
2026-12-01,Broad US,12000,180,12,4,"$95.50",139.96
2026-12-02,Broad US,10500,150,9,3,80.00,104.97
Total,,22500,330,21,7,175.50,244.93
"""


def test_csv_import_meta_export(auth_client):
    jid = start(auth_client, CONFIG)
    run_once()
    cid = auth_client.get(f"/api/candidates?job_id={jid}").json()[0]["id"]
    r = auth_client.post("/api/metrics/import", json={"candidate_id": cid, "channel": "meta", "csv": META_CSV})
    assert r.status_code == 201, r.text
    assert r.json()["imported"] == 2
    a = auth_client.get(f"/api/analytics?group_by=day&candidate_id={cid}").json()
    assert a["totals"]["purchases"] == 7 and abs(a["totals"]["spend"] - 175.5) < 1e-6


def test_csv_import_is_all_or_nothing(auth_client):
    jid = start(auth_client, CONFIG)
    run_once()
    cid = auth_client.get(f"/api/candidates?job_id={jid}").json()[0]["id"]
    bad = "day,impressions,clicks,spend\n2026-12-01,100,10,5\n2026-12-02,10,50,5\nnot-a-date,1,1,1\n"
    r = auth_client.post("/api/metrics/import", json={"candidate_id": cid, "channel": "tiktok", "csv": bad})
    assert r.status_code == 422
    assert len(r.json()["detail"]["errors"]) == 2
    assert auth_client.get(f"/api/analytics?group_by=day&candidate_id={cid}").json()["rows"] == []
    r = auth_client.post("/api/metrics/import", json={"candidate_id": cid, "channel": "meta", "csv": "foo,bar\n1,2\n"})
    assert r.status_code == 422 and "missing columns" in r.text
