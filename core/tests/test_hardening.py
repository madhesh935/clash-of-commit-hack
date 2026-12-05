"""Security headers, CORS limits, the signing secret, the model rate limit and push delivery."""

import time
from types import SimpleNamespace

from google import genai

from core import config, ws
from core.events import append_event, last_seq
from family import llm

ORIGIN = config.CORS_ORIGINS[0]


def test_responses_carry_security_headers(client):
    headers = client.get("/health").headers
    assert headers["x-content-type-options"] == "nosniff"
    assert headers["x-frame-options"] == "DENY"
    assert headers["cache-control"] == "no-store"
    assert "max-age" in headers["strict-transport-security"]


def test_large_responses_are_compressed(client, login):
    response = client.get("/snapshot", headers={**login(), "Accept-Encoding": "gzip"})
    assert response.status_code == 200
    assert response.headers["content-encoding"] == "gzip"


def test_cors_allows_only_the_methods_and_headers_the_app_uses(client):
    def preflight(method, headers="authorization,content-type"):
        return client.options(
            "/transactions",
            headers={
                "Origin": ORIGIN,
                "Access-Control-Request-Method": method,
                "Access-Control-Request-Headers": headers,
            },
        )

    assert preflight("POST").status_code == 200
    assert preflight("DELETE").status_code == 400
    assert preflight("POST", "x-anything").status_code == 400


def test_signing_secret_is_random_and_kept_across_restarts(tmp_path, monkeypatch):
    monkeypatch.delenv("FINNEXUS_SECRET", raising=False)
    monkeypatch.setattr(config, "SECRET_FILE", tmp_path / ".secret")
    first = config._signing_secret()
    assert len(first) == 64 and first != "finnexus-sandbox-secret"
    assert config._signing_secret() == first  # a restart reads the same file
    monkeypatch.setenv("FINNEXUS_SECRET", "from-environment")
    assert config._signing_secret() == "from-environment"


def test_model_calls_are_rate_limited(monkeypatch):
    monkeypatch.delenv("FINNEXUS_LLM")
    monkeypatch.setattr(llm, "MAX_CALLS_PER_MINUTE", 2)
    calls = []

    class Interactions:
        def create(self, **request):
            calls.append(request)
            return SimpleNamespace(status="completed", output_text='{"reply": "Fine.", "topic": "summary"}')

    monkeypatch.setattr(genai, "Client", lambda **_: SimpleNamespace(interactions=Interactions()))
    answers = [llm.ask("How am I doing?", "English", {}) for _ in range(3)]
    assert [a is not None for a in answers] == [True, True, False]
    assert len(calls) == 2


def test_live_events_are_pushed_without_waiting_for_the_fallback_check(client, login, monkeypatch):
    monkeypatch.setattr(ws, "FALLBACK_SECONDS", 30)
    token = login()["Authorization"].split()[1]
    with client.websocket_connect(f"/ws?token={token}&after_seq={last_seq()}") as socket:
        time.sleep(0.3)  # let the stream reach its idle wait
        started = time.monotonic()
        append_event({"type": "insight.created", "account_id": "acc_personal_01"})
        assert socket.receive_json()["type"] == "insight.created"
        assert time.monotonic() - started < 5


def test_cors_origins_forgive_spaces_quotes_and_a_trailing_slash():
    raw = ' https://app.vercel.app/ , "http://localhost:3000",, '
    assert config._origins(raw) == ["https://app.vercel.app", "http://localhost:3000"]


def test_an_origin_pattern_admits_every_deployment_address():
    from fastapi import FastAPI
    from fastapi.middleware.cors import CORSMiddleware
    from fastapi.testclient import TestClient

    pattern = r"https://my-app(-[a-z0-9-]+)?\.vercel\.app"
    app = FastAPI()
    app.add_middleware(CORSMiddleware, allow_origins=[], allow_origin_regex=pattern,
                       allow_methods=["POST"], allow_headers=["Content-Type"])

    def preflight(origin):
        return TestClient(app).options("/x", headers={
            "Origin": origin, "Access-Control-Request-Method": "POST",
            "Access-Control-Request-Headers": "content-type"}).status_code

    assert preflight("https://my-app.vercel.app") == 200
    assert preflight("https://my-app-j5gayhmr7-team-projects.vercel.app") == 200
    assert preflight("https://evil.example") == 400
    assert preflight("https://my-app.vercel.app.evil.example") == 400
