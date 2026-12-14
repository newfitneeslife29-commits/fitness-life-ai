"""Bring-your-own-key: paid providers (Claude, Higgsfield) never use the server's own keys for an
organisation unless the operator explicitly sets ALLOW_SERVER_PAID_CREDENTIALS=true.
No real request is made: only configuration is inspected."""
import uuid

import pytest
from sqlalchemy import select

from app.config import get_settings
from app.models import Membership

SERVER_HF = "server-id:server-secret"
SERVER_ANTHROPIC = "sk-ant-server-key-not-real"


@pytest.fixture
def server_keys(monkeypatch):
    monkeypatch.setenv("HF_API_KEY", SERVER_HF)
    monkeypatch.setenv("ANTHROPIC_API_KEY", SERVER_ANTHROPIC)
    get_settings.cache_clear()
    yield monkeypatch
    get_settings.cache_clear()


def _org_id(db):
    return db.scalar(select(Membership.organization_id))


def _by_provider(client):
    return {i["provider"]: i for i in client.get("/api/integrations").json()}


def test_server_keys_are_ignored_by_default(server_keys, auth_client, db):
    from app.creative.video_jobs import provider_for
    from app.integrations import settings_for_org
    from app.llm.client import LLMClient

    rows = _by_provider(auth_client)
    for p in ("anthropic", "higgsfield"):
        assert rows[p]["status"] == "pending_credentials"
        assert rows[p]["credential_source"] is None
    assert auth_client.get("/api/creative/video/models").json()["configured"] is False

    org = _org_id(db)
    s = settings_for_org(db, org)
    assert s.anthropic_api_key is None and s.hf_api_key is None
    assert not provider_for(db, org).configured()
    assert not LLMClient(db, org).available()
    # Even the provider's own default must not reach for the server key.
    from app.video.higgsfield import HiggsfieldProvider

    assert not HiggsfieldProvider().configured()


def test_org_keys_are_used(server_keys, auth_client, db):
    from app.creative.video_jobs import provider_for
    from app.integrations import settings_for_org

    r = auth_client.put("/api/integrations/higgsfield", json={"credentials": {"key_id": "org-id", "key_secret": "org-secret"}})
    assert r.status_code == 200, r.text
    r = auth_client.put("/api/integrations/anthropic", json={"credentials": {"api_key": "sk-ant-org-key-not-real"}})
    assert r.status_code == 200, r.text
    org = _org_id(db)
    s = settings_for_org(db, org)
    assert s.hf_api_key == "org-id:org-secret"
    assert s.anthropic_api_key == "sk-ant-org-key-not-real"
    assert provider_for(db, org)._credential == "org-id:org-secret"
    rows = _by_provider(auth_client)
    assert rows["higgsfield"]["credential_source"] == "organization"
    # Another organisation does not see or use them.
    other = settings_for_org(db, uuid.uuid4())
    assert other.hf_api_key is None and other.anthropic_api_key is None


def test_operator_can_opt_in_to_server_keys(server_keys, auth_client, db):
    from app.integrations import settings_for_org

    server_keys.setenv("ALLOW_SERVER_PAID_CREDENTIALS", "true")
    get_settings.cache_clear()
    s = settings_for_org(db, _org_id(db))
    assert s.hf_api_key == SERVER_HF and s.anthropic_api_key == SERVER_ANTHROPIC
    assert _by_provider(auth_client)["higgsfield"]["credential_source"] == "server_env"
