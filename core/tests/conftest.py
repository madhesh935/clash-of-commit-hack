"""Each test gets its own temporary SQLite database.

    python -m pytest core/tests
"""

import pytest
from fastapi.testclient import TestClient

from core import payments, seed
from core.main import app
from family import llm


@pytest.fixture(autouse=True)
def fresh_database(tmp_path, monkeypatch):
    monkeypatch.setenv("FINNEXUS_DB", str(tmp_path / "test.db"))
    monkeypatch.setenv("FINNEXUS_LLM", "off")  # tests never call a paid service
    monkeypatch.setattr(llm, "ENV_FILE", tmp_path / ".env")  # nor read the real key
    monkeypatch.delenv("FINNEXUS_LLM_MODEL", raising=False)
    llm._recent_calls.clear()  # the model rate limit is per process; start each test empty
    payments.disarm_failure()
    seed.prepare()
    seed.seed_if_empty()


@pytest.fixture
def client():
    # Not used as a context manager: startup (and its recovery) is tested directly.
    return TestClient(app)


@pytest.fixture
def login(client):
    def _login(user_id="user_owner"):
        token = client.post("/auth/login", json={"user_id": user_id}).json()["token"]
        return {"Authorization": f"Bearer {token}"}

    return _login
