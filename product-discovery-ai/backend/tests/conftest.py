"""Test setup: a dedicated PostgreSQL database (TEST_DATABASE_URL), schema
created from the models, truncated between tests. External APIs are never
called: sources are replaced by fixture-backed fakes (clearly test-only)."""
from __future__ import annotations

import os

os.environ.setdefault("ENVIRONMENT", "test")
os.environ["DATABASE_URL"] = os.environ.get("TEST_DATABASE_URL", "postgresql+psycopg://postgres@/pdai_test?host=/tmp")
os.environ["ANTHROPIC_API_KEY"] = ""
os.environ["HF_API_KEY"] = ""
os.environ["STORAGE_LOCAL_DIR"] = "/tmp/pdai-test-storage"

import pytest  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402
from sqlalchemy import text  # noqa: E402

from app import models  # noqa: E402,F401
from app.config import get_settings  # noqa: E402

get_settings.cache_clear()
from app.db import Base, SessionLocal, get_engine, reset_engine  # noqa: E402
from app.ratelimit import limiter  # noqa: E402

reset_engine(os.environ["DATABASE_URL"])


@pytest.fixture(scope="session", autouse=True)
def _schema():
    eng = get_engine()
    Base.metadata.drop_all(eng)
    Base.metadata.create_all(eng)
    yield


@pytest.fixture(autouse=True)
def _clean():
    yield
    limiter.reset()
    with get_engine().begin() as c:
        tables = ", ".join(t.name for t in reversed(Base.metadata.sorted_tables))
        c.execute(text(f"TRUNCATE {tables} RESTART IDENTITY CASCADE"))


@pytest.fixture
def db():
    s = SessionLocal()
    yield s
    s.close()


@pytest.fixture
def client():
    from app.main import app

    return TestClient(app)


def register(client: TestClient, email: str = "a@example.com", password: str = "password1234", org: str = "") -> TestClient:
    r = client.post("/api/auth/register", json={"email": email, "password": password, "organization_name": org})
    assert r.status_code == 201, r.text
    client.headers.update({"x-requested-with": "pdai"})
    return client


@pytest.fixture
def auth_client(client):
    return register(client)
