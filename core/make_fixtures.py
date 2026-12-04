"""Regenerate the mock feed and sample responses for Person 1.

Uses its own temporary database, so your data is not touched:

    python -m core.make_fixtures
"""

import json
import os
import tempfile
from pathlib import Path

_SCRATCH = tempfile.TemporaryDirectory()
os.environ["FINNEXUS_DB"] = str(Path(_SCRATCH.name) / "fixtures.db")

from fastapi.testclient import TestClient  # noqa: E402

from core import append_event, resume_txn, seed  # noqa: E402
from core.events import events_after  # noqa: E402
from core.main import app  # noqa: E402

OUT = Path(__file__).parent / "fixtures"

# Events that Persons 3 and 4 will produce. The payload keys are placeholders
# based on the contract table until their code defines them.
OTHER_MODULES = [
    ("allowance.updated", "acc_teen_01", {"allowance_paise": 200000}),
    ("limit.updated", "acc_teen_01", {"per_payment_paise": 50000, "weekly_paise": 150000, "blocked_categories": ["games"]}),
    ("account.freeze_changed", "acc_teen_03", {"frozen": True}),
    ("budget.updated", "acc_personal_01", {"category": "food", "limit": 800000, "spent": 520000}),
    ("goal.updated", "acc_teen_01", {"name": "Bicycle", "target": 800000, "saved": 250000}),
    ("invoice.updated", "acc_business_01", {"id": "inv_001", "due_date": "2026-11-22", "status": "overdue"}),
    ("inventory.moved", "acc_business_01", {"sku": "SKU-001", "qty_delta": -5, "unit_cost_paise": 12000}),
    ("insight.created", "acc_business_01", {"title": "Invoice overdue", "message": "inv_001 is overdue", "severity": "warning", "related_event_ids": []}),
]


def main() -> None:
    with TestClient(app) as client:
        seed.reset_database()
        start = events_after(0, limit=100_000)[-1]["seq"]
        samples = {}

        def call(method, url, label="", **kwargs):
            response = client.request(method, url, **kwargs)
            body = response.json()
            if url == "/auth/login":
                client.headers["Authorization"] = f"Bearer {body['token']}"
            samples[f"{method} {url}{label}"] = {"request": kwargs.get("json"), "status": response.status_code, "response": body}
            return body

        def pay(key, account, amount, merchant):
            return {"idempotency_key": key, "account_id": account, "amount_paise": amount, "merchant": merchant}

        call("POST", "/auth/login", json={"user_id": "user_owner"})
        call("POST", "/transactions", json=pay("fixture-1", "acc_personal_01", 45000, "City Cafe"))
        held = client.post("/transactions", json=pay("fixture-2", "acc_teen_01", 120000, "Game Store")).json()
        append_event({"type": "approval.decided", "account_id": "acc_teen_01",
                      "payload": {"request_event_id": held["request_event_id"], "decision": "approved"}})
        resume_txn(held["request_event_id"], True)
        client.post("/transactions", json=pay("fixture-3", "acc_personal_01", 10**9, "Dream Bike"))
        call("POST", "/demo/anomaly")
        for event_type, account, payload in OTHER_MODULES:
            append_event({"type": event_type, "account_id": account, "payload": payload})
        call("POST", "/demo/replay")

        feed = events_after(start, limit=100_000)

        call("GET", "/accounts")
        call("GET", "/transactions?account_id=acc_business_01&limit=5")
        call("GET", f"/events?after_seq={start}&limit=3")
        call("GET", "/anomalies?account_id=acc_business_01")
        call("GET", "/forecast?account_id=acc_business_01&days=30")
        call("POST", "/forecast/scenario", json={"account_id": "acc_business_01", "days": 30,
             "income_change_pct": 20, "expense_change_pct": -10, "invoice_delay_days": 7})
        call("POST", "/demo/payment-failure")
        call("POST", "/transactions", " (after payment-failure)", json=pay("fixture-4", "acc_personal_01", 9900, "City Cafe"))

    OUT.mkdir(exist_ok=True)
    for name, data in (("mock_events.json", feed), ("sample_responses.json", samples)):
        (OUT / name).write_text(json.dumps(data, indent=2) + "\n", encoding="utf-8")
        print("wrote", OUT / name)
    _SCRATCH.cleanup()


if __name__ == "__main__":
    main()
