"""The owner's records behind the wealth, journal, assistant and review screens."""

import uuid

from core import ledger

GETS = ("/investments", "/loans", "/subscriptions", "/journal", "/scenarios", "/profile", "/reviews")

SCENARIO = {
    "name": "Slow month",
    "revenue_change_pct": -20,
    "expense_increase_pct": 5,
    "customer_delay_days": 10,
    "monthly_investment_paise": 0,
    "unexpected_expense_paise": 500_000,
    "median_outcome_paise": -1_000,
    "optimistic_outcome_paise": 2_000,
    "pessimistic_outcome_paise": -9_000,
    "shortage_probability_pct": 61,
}


def test_records_are_seeded_and_owner_only(client, login):
    owner, teen = login(), login("user_teen_01")
    for path in GETS:
        assert client.get(path, headers=owner).status_code == 200, path
        assert client.get(path, headers=teen).status_code == 403, path
    assert client.post("/assistant", json={}, headers=teen).status_code == 403
    assert len(client.get("/investments", headers=owner).json()) == 9
    assert len(client.get("/loans", headers=owner).json()) == 2
    assert client.get("/scenarios", headers=owner).json() == []


def test_changes_are_saved_and_reset_restores_the_demo(client, login):
    owner = login()
    changed = client.put("/subscriptions/sub_1", json={"status": "reminder_set"}, headers=owner)
    assert changed.json()["status"] == "reminder_set"
    assert client.put("/subscriptions/nope", json={"status": "active"}, headers=owner).status_code == 404
    assert client.put("/subscriptions/sub_1", json={"status": "gone"}, headers=owner).status_code == 422

    client.post("/journal", json={"title": "Note", "note": "Kept to the plan"}, headers=owner)
    client.post("/scenarios", json=SCENARIO, headers=owner)
    client.put("/profile", json={"preferred_language": "Tamil", "role": "teen"}, headers=owner)

    assert client.get("/journal", headers=owner).json()[0]["title"] == "Note"
    assert client.get("/scenarios", headers=owner).json()[0]["median_outcome_paise"] == -1_000
    profile = client.get("/profile", headers=owner).json()
    assert profile["preferred_language"] == "Tamil" and profile["name"] == "Arjun Sharma"
    assert "role" not in profile
    subscriptions = {s["id"]: s["status"] for s in client.get("/subscriptions", headers=owner).json()}
    assert subscriptions["sub_1"] == "reminder_set"

    client.post("/demo/reset", headers=owner)
    assert len(client.get("/journal", headers=owner).json()) == 2
    assert client.get("/scenarios", headers=owner).json() == []
    assert client.get("/profile", headers=owner).json()["preferred_language"] == "English"


def test_alert_reviews_and_read_notifications_persist(client, login):
    owner = login()
    client.post("/demo/anomaly", headers=owner)
    flag = client.get("/anomalies", headers=owner).json()[0]
    url = f"/anomalies/{flag['event_id']}/review"
    client.put(url, json={"status": "reviewed", "note": "called the supplier"}, headers=owner)
    client.put(url, json={"status": "dismissed"}, headers=owner)
    client.put("/notifications/read", json={"ids": [flag["event_id"]]}, headers=owner)
    client.put("/notifications/read", json={"ids": [flag["event_id"]]}, headers=owner)

    saved = client.get("/reviews", headers=owner).json()
    assert saved["anomalies"][flag["event_id"]] == {"status": "dismissed", "notes": ["called the supplier"]}
    assert saved["read_notifications"] == [flag["event_id"]]
    assert client.put("/anomalies/missing/review", json={"status": "reviewed"}, headers=owner).status_code == 404


def test_assistant_answers_from_the_ledger_and_moves_no_money(client, login):
    owner = login()
    before = ledger.balances()

    def ask(message, language="English"):
        return client.post("/assistant", json={"message": message, "language": language}, headers=owner).json()

    greeting = ask("")
    assert greeting["text"].startswith("Hello Arjun")
    assert [bar["name"] for bar in greeting["chart"]] == ["Income", "Spent", "Left"]
    rules = {q: ask(q)["trace"]["steps"][0]["rule"] for q in (
        "Can I afford to buy a car next year?",
        "Why did my expenses increase this month?",
        "How much should I save every month?",
        "Am I ready for retirement?",
        "Explain SIP in simple Tamil.",
    )}
    assert list(rules.values()) == ["car", "expenses", "saving", "retirement", "sip"]
    assert "மியூச்சுவல்" in ask("Explain SIP in simple Tamil.")["text"]
    assert "आपके" in ask("anything", "Hindi")["text"]
    assert ledger.balances() == before

    spent = ask("Why did my expenses increase?")["text"]
    purchase = {"idempotency_key": uuid.uuid4().hex, "account_id": "acc_personal_01", "amount_paise": 1_000_000, "merchant": "City Mart"}
    assert client.post("/transactions", json=purchase, headers=owner).json()["status"] == "posted"
    assert client.post("/assistant", json={"message": "Why did my expenses increase?"}, headers=owner).json()["text"] != spent
