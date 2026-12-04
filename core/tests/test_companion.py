"""The companion's language model, with the API replaced by a stand-in."""

import json
from types import SimpleNamespace

import pytest
from google import genai

from core import ledger
from family import llm


class Model:
    """Takes the place of google.genai.Client and records what was sent."""

    def __init__(self, reply="Your balance is fine.", topic="summary", status="completed", error=None):
        self.reply, self.topic, self.status, self.error = reply, topic, status, error
        self.sent = []

    def __call__(self, **_options):
        return SimpleNamespace(interactions=self)

    def create(self, **request):
        self.sent.append(request)
        if self.error:
            raise self.error
        text = json.dumps({"reply": self.reply, "topic": self.topic})
        return SimpleNamespace(status=self.status, output_text=text)


@pytest.fixture
def ask(client, login, monkeypatch):
    monkeypatch.delenv("FINNEXUS_LLM")
    owner = login()

    def _ask(model, message, language="English"):
        monkeypatch.setattr(genai, "Client", model)
        response = client.post("/assistant", json={"message": message, "language": language}, headers=owner)
        assert response.status_code == 200
        return response.json()

    return _ask


def test_key_is_read_from_the_environment_then_the_env_file(tmp_path, monkeypatch):
    monkeypatch.setattr(llm, "ENV_FILE", tmp_path / ".env")
    monkeypatch.delenv("GEMINI_API_KEY", raising=False)
    assert llm._setting("GEMINI_API_KEY") is None
    llm.ENV_FILE.write_text("\n".join(["# note", 'GEMINI_API_KEY = "from-file"', ""]), encoding="utf-8-sig")
    assert llm._setting("GEMINI_API_KEY") == "from-file"
    monkeypatch.setenv("GEMINI_API_KEY", "from-environment")
    assert llm._setting("GEMINI_API_KEY") == "from-environment"


def figures(model) -> str:
    return model.sent[0]["input"]


def test_model_words_the_answer_and_the_ledger_supplies_the_chart(ask):
    before = ledger.balances()
    model = Model(reply="Spending is steady.", topic="expenses")
    answer = ask(model, "How am I doing with money?", "Tamil")

    assert answer["text"] == "Spending is steady."
    assert answer["chart"] and answer["link"]["href"] == "/personal?tab=budgets"
    assert answer["trace"]["steps"][0]["rule"] == "llm"
    assert llm.MODEL in answer["trace"]["steps"][0]["result"]
    assert "Reply language: Tamil" in figures(model) and "How am I doing" in figures(model)
    assert "tools" not in model.sent[0] and model.sent[0]["store"] is False
    assert ledger.balances() == before


def test_model_never_sees_contact_details_or_the_journal(ask, client, login):
    owner = login()
    client.put("/profile", json={"email": "private@example.com", "phone": "99999 11111"}, headers=owner)
    client.post("/journal", json={"title": "Secret title", "note": "Secret note"}, headers=owner)
    model = Model()
    ask(model, "Summarise my money")
    for private in ("private@example.com", "99999 11111", "Secret title", "Secret note", "Arjun Sharma"):
        assert private not in figures(model), private


def test_a_backup_model_is_tried_when_the_first_is_overloaded(ask):
    class Overloaded(Model):
        def create(self, **request):
            if request["model"] == llm.MODEL:
                self.sent.append(request)
                raise RuntimeError("503 high demand")
            return super().create(**request)

    model = Overloaded(reply="Spending is steady.")
    answer = ask(model, "How am I doing?")
    assert [r["model"] for r in model.sent] == [llm.MODEL, llm.BACKUP_MODEL]
    assert llm.BACKUP_MODEL in answer["trace"]["steps"][0]["result"]


def test_an_off_topic_answer_has_no_chart(ask):
    answer = ask(Model(reply="I can only help with your finances.", topic="other"), "What is the weather?")
    assert "chart" not in answer and "link" not in answer


def test_amounts_must_come_from_the_figures_or_the_question(ask, client, login):
    first = Model()
    ask(first, "hello there")
    balance = json.loads(figures(first).split("<figures>\n")[1].split("\n</figures>")[0])["personal_account_balance"]

    good = ask(Model(reply=f"You hold {balance}."), "What do I hold?")
    assert good["trace"]["steps"][0]["rule"] == "llm"
    echoed = ask(Model(reply="A ₹8,00,000 car needs a goal."), "Can I buy a ₹8,00,000 car?")
    assert echoed["trace"]["steps"][0]["rule"] == "llm"

    invented = ask(Model(reply="You hold ₹98,76,543."), "What do I hold?")
    assert invented["trace"]["steps"][0]["rule"] == "summary"
    assert "98,76,543" not in invented["text"]


@pytest.mark.parametrize(
    "model",
    [
        Model(error=ValueError("Missing key inputs argument")),
        Model(error=TimeoutError()),
        Model(status="failed"),
        Model(status="incomplete"),
        Model(topic="nonsense"),
        Model(reply="  "),
    ],
)
def test_rules_answer_when_the_model_cannot(ask, model):
    answer = ask(model, "Can I afford a car?")
    assert answer["trace"]["steps"][0]["rule"] == "car"
    assert answer["text"].startswith("Your goal")


def test_greeting_and_switched_off_never_call_the_model(ask, monkeypatch):
    model = Model()
    assert ask(model, "")["text"].startswith("Hello Arjun")
    monkeypatch.setenv("FINNEXUS_LLM", "off")
    ask(model, "Can I afford a car?")
    assert model.sent == []
