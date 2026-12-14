from fastapi.testclient import TestClient

from tests.conftest import register


def test_health(client):
    assert client.get("/api/health").status_code == 200


def test_register_login_cookie_only(client):
    r = client.post("/api/auth/register", json={"email": "x@example.com", "password": "password1234"})
    assert r.status_code == 201
    assert "token" not in r.json()  # browser flow: cookie only
    assert "pdai_session" in r.cookies
    assert client.get("/api/auth/me").json()["email"] == "x@example.com"


def test_api_client_gets_token(client):
    r = client.post("/api/auth/register", json={"email": "y@example.com", "password": "password1234"}, headers={"x-client": "api"})
    tok = r.json()["token"]
    c2 = TestClient(client.app)
    assert c2.get("/api/auth/me", headers={"authorization": f"Bearer {tok}"}).status_code == 200


def test_weak_password_and_bad_login(client):
    assert client.post("/api/auth/register", json={"email": "z@example.com", "password": "aaaaaaaaaaaa"}).status_code == 422
    register(client, "z@example.com")
    c2 = TestClient(client.app)
    assert c2.post("/api/auth/login", json={"email": "z@example.com", "password": "wrongpass123"}).status_code == 401
    assert c2.post("/api/auth/login", json={"email": "z@example.com", "password": "password1234"}).status_code == 200


def test_lockout(client):
    register(client, "l@example.com")
    c2 = TestClient(client.app)
    codes = [c2.post("/api/auth/login", json={"email": "l@example.com", "password": "wrongpass123"}).status_code for _ in range(10)]
    assert 429 in codes or 423 in codes
    assert c2.post("/api/auth/login", json={"email": "l@example.com", "password": "password1234"}).status_code != 200


def test_unauthenticated(client):
    assert client.get("/api/projects").status_code == 401


def test_csrf_header_required_for_cookie_writes(client):
    client.post("/api/auth/register", json={"email": "c@example.com", "password": "password1234"})
    r = client.post("/api/projects", json={"name": "p"})
    assert r.status_code == 403
    r = client.post("/api/projects", json={"name": "p"}, headers={"x-requested-with": "pdai"})
    assert r.status_code == 201


def test_logout_revokes(auth_client):
    assert auth_client.post("/api/auth/logout").status_code == 200
    assert auth_client.get("/api/auth/me").status_code == 401


def test_multi_tenant_isolation(client):
    a = register(TestClient(client.app), "a1@example.com")
    b = register(TestClient(client.app), "b1@example.com")
    pid = a.post("/api/projects", json={"name": "secret project"}).json()["id"]
    assert b.get(f"/api/projects/{pid}").status_code == 404
    assert b.post(f"/api/projects/{pid}/jobs").status_code == 404
    assert all(p["id"] != pid for p in b.get("/api/projects").json())
    jid = a.post(f"/api/projects/{pid}/jobs").json()["id"]
    assert b.get(f"/api/jobs/{jid}").status_code == 404
    assert b.post(f"/api/jobs/{jid}/cancel").status_code == 404
    assert a.get(f"/api/jobs/{jid}").status_code == 200


def test_invalid_ids_are_404_not_500(auth_client):
    assert auth_client.get("/api/jobs/not-a-uuid").status_code in (404, 422)


def test_config_validation(auth_client):
    r = auth_client.post("/api/projects", json={"name": "p", "config": {"target_price_min": 90, "target_price_max": 20}})
    assert r.status_code == 422
    r = auth_client.post("/api/projects", json={"name": "p", "config": {"budget_usd": 100000}})
    assert r.status_code == 422


def test_integrations_never_return_secrets(auth_client):
    r = auth_client.put("/api/integrations/stackexchange", json={"credentials": {"key": "SUPERSECRETKEY123"}})
    assert r.status_code == 200, r.text
    listing = auth_client.get("/api/integrations").text
    assert "SUPERSECRETKEY123" not in listing
    assert "SUPERSECRETKEY123" not in auth_client.get("/api/audit").text


def test_unknown_integration_rejected(auth_client):
    assert auth_client.put("/api/integrations/not_real", json={"credentials": {"key": "x"}}).status_code in (404, 422)


def test_sources_catalogue_lists_unavailable(auth_client):
    data = auth_client.get("/api/sources").json()
    text = str(data).lower()
    assert "amazon" in text and "google trends" in text
