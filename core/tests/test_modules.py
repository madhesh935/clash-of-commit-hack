"""Family and business endpoints, end to end through the API."""

import uuid

from business import simulator
from core import ledger, payments
from core.events import events_after


def key():
    return uuid.uuid4().hex


def types_since(seq):
    return [e["type"] for e in events_after(seq, limit=100_000)]


def last():
    return events_after(0, limit=100_000)[-1]["seq"]


def teen_buys(client, headers, rupees, merchant="Hamleys", account="acc_teen_03", **extra):
    body = {
        "idempotency_key": key(),
        "account_id": account,
        "amount_paise": rupees * 100,
        "merchant": merchant,
        **extra,
    }
    return client.post("/transactions", json=body, headers=headers).json()


def test_teen_request_is_approved_by_the_parent_and_settles_once(client, login):
    owner, teen = login(), login("user_teen_03")
    before = ledger.balance("acc_teen_03")
    held = teen_buys(client, teen, 1900, description="science fair robotics kit")
    assert held["status"] == "held" and ledger.balance("acc_teen_03") == before

    [pending] = client.get("/family/approvals?status=pending", headers=owner).json()
    assert pending["amount_paise"] == 190_000 and pending["category"] == "shopping"
    url = f"/family/approvals/{pending['approval_id']}/decision"
    assert client.post(url, json={"decision": "approved"}, headers=teen).status_code == 403

    done = client.post(url, json={"decision": "approved"}, headers=owner).json()
    assert done["payment"]["status"] == "posted"
    assert client.post(url, json={"decision": "approved"}, headers=owner).status_code == 200
    assert client.post(url, json={"decision": "rejected"}, headers=owner).status_code == 409
    assert ledger.balance("acc_teen_03") == before - 190_000
    assert client.get("/family/approvals?status=pending", headers=owner).json() == []


def test_interrupted_approval_is_finished_by_recovery(client, login):
    owner, teen = login(), login("user_teen_03")
    before = ledger.balance("acc_teen_03")
    teen_buys(client, teen, 1000)
    [pending] = client.get("/family/approvals?status=pending", headers=owner).json()
    payments.arm_failure()
    url = f"/family/approvals/{pending['approval_id']}/decision"
    assert client.post(url, json={"decision": "approved"}, headers=owner).status_code == 503
    assert ledger.balance("acc_teen_03") == before
    assert payments.recover() == 1
    assert ledger.balance("acc_teen_03") == before - 100_000


def test_overview_limits_freeze_and_events(client, login):
    owner, teen = login(), login("user_teen_01")
    overview = client.get("/family/overview", headers=owner).json()
    assert [t["name"] for t in overview["teens"]] == ["Aarav Sharma", "Diya Sharma", "Rohan Sharma"]
    assert overview["household"]["allowance_total_paise"] == 1_250_000
    assert overview["teens"][0]["streak_days"] >= 30 and overview["teens"][0]["badges"]

    mine = client.get("/family/overview", headers=teen).json()
    assert [t["account_id"] for t in mine["teens"]] == ["acc_teen_01"] and "household" not in mine

    start = last()
    url = "/family/teens/acc_teen_01"
    assert client.put(f"{url}/freeze", json={"frozen": True}, headers=teen).status_code == 403
    client.put(f"{url}/freeze", json={"frozen": True}, headers=owner)
    declined = teen_buys(client, teen, 50, "School Canteen", "acc_teen_01")
    assert declined == {
        "status": "failed",
        "reason": "account is frozen",
        "request_event_id": declined["request_event_id"],
    }
    client.put(f"{url}/freeze", json={"frozen": False}, headers=owner)
    changed = client.put(f"{url}/limits", json={"per_payment_paise": 1_000}, headers=owner).json()
    assert changed["per_payment_paise"] == 1_000 and changed["weekly_paise"] == 300_000
    client.put(f"{url}/allowance", json={"allowance_paise": 600_000}, headers=owner)
    seen = types_since(start)
    assert {"account.freeze_changed", "limit.updated", "allowance.updated"} <= set(seen)
    # A declined purchase resets the streak.
    assert client.get("/family/overview", headers=teen).json()["teens"][0]["streak_days"] == 0


def test_allowance_is_a_transfer_paid_once_per_key(client, login):
    owner = login()
    parent, teen = ledger.balance("acc_parent_01"), ledger.balance("acc_teen_02")
    body = {"idempotency_key": "december"}
    for _ in range(2):
        paid = client.post("/family/teens/acc_teen_02/allowance/pay", json=body, headers=owner)
        assert paid.json()["status"] == "posted"
    assert ledger.balance("acc_parent_01") == parent - 450_000
    assert ledger.balance("acc_teen_02") == teen + 450_000


def test_budgets_goals_and_expense_summary(client, login):
    owner, teen = login(), login("user_teen_01")
    summary = client.get("/expenses/summary?account_id=acc_personal_01", headers=owner).json()
    assert summary["total_paise"] == sum(c["amount_paise"] for c in summary["by_category"]) > 0
    assert client.get("/expenses/summary?account_id=acc_personal_01", headers=teen).status_code == 403

    body = {"account_id": "acc_personal_01", "category": "food", "limit_paise": 100}
    budget = client.post("/budgets", json=body, headers=owner).json()
    food = next(c for c in summary["by_category"] if c["category"] == "food")
    assert budget["spent_paise"] == food["amount_paise"] and budget["limit_paise"] == 100
    cards = client.get("/insights?account_id=acc_personal_01", headers=owner).json()
    assert any(c["id"] == "budget:acc_personal_01:food" for c in cards)

    contribute = {"amount_paise": 50_000, "idempotency_key": "once"}
    first = client.post("/goals/goal_bicycle/contribute", json=contribute, headers=teen).json()
    again = client.post("/goals/goal_bicycle/contribute", json=contribute, headers=teen).json()
    assert first["saved_paise"] == again["saved_paise"] == 300_000
    too_much = {"amount_paise": 500_000, "idempotency_key": "twice"}
    assert client.post("/goals/goal_bicycle/contribute", json=too_much, headers=teen).status_code == 409
    assert client.post("/goals/goal_vacation/contribute", json=contribute, headers=teen).status_code == 403


def test_invoices_are_collected_once(client, login):
    owner = login()
    assert client.get("/business/invoices", headers=login("user_teen_01")).status_code == 403
    [late] = client.get("/business/invoices?status=overdue&kind=receivable", headers=owner).json()
    assert late["id"] == "inv_001" and late["days_overdue"] == 12
    cash = ledger.balance("acc_business_01")
    url = "/business/invoices/inv_001/pay"
    first = client.post(url, headers=owner).json()
    second = client.post(url, headers=owner).json()
    assert first["request_event_id"] == second["request_event_id"]
    assert second["invoice"]["status"] == "paid"
    assert ledger.balance("acc_business_01") == cash + 8_400_000


def test_interrupted_invoice_payment_shows_paid_after_recovery(client, login):
    owner = login()
    payments.arm_failure()
    assert client.post("/business/invoices/bill_001/pay", headers=owner).status_code == 503
    payments.recover()
    bills = client.get("/business/invoices?kind=payable", headers=owner).json()
    assert next(b for b in bills if b["id"] == "bill_001")["status"] == "paid"


def test_inventory_moves_money_and_stock_together(client, login):
    owner = login()
    def stock():
        items = client.get("/business/inventory", headers=owner).json()["items"]
        return next(i for i in items if i["sku"] == "LBL-THM-204")["qty"]

    cash, qty = ledger.balance("acc_business_01"), stock()
    url = "/business/inventory/LBL-THM-204/move"
    body = {"qty_delta": 25, "idempotency_key": "restock-1"}
    for _ in range(2):
        assert client.post(url, json=body, headers=owner).json()["status"] == "posted"
    assert stock() == qty + 25 and ledger.balance("acc_business_01") == cash - 25 * 18_500
    client.post(url, json={"qty_delta": -10, "idempotency_key": "sale-1"}, headers=owner)
    assert stock() == qty + 15
    oversell = {"qty_delta": -100_000, "idempotency_key": "sale-2"}
    assert client.post(url, json=oversell, headers=owner).status_code == 409


def test_cashflow_ends_at_the_current_balance(client, login):
    owner = login()
    flow = client.get("/business/cashflow", headers=owner).json()
    assert len(flow["series"]) == 30
    assert flow["series"][-1]["balance_paise"] == ledger.balance("acc_business_01")
    assert flow["net_paise"] == flow["money_in_paise"] - flow["money_out_paise"]
    assert client.get("/business/sales", headers=owner).json()["count"] > 0


def test_insights_quote_real_figures(client, login):
    owner = login()
    cards = client.get("/insights", headers=owner).json()
    ids = {c["id"] for c in cards}
    assert {"shortage:acc_business_01", "overdue:receivable", "stock:low"} <= ids
    overdue = next(c for c in cards if c["id"] == "overdue:receivable")
    assert "₹84,000" in overdue["message"] and "12 days" in overdue["message"]
    assert all(c["trace"]["agent"] == "narrator" for c in cards)


def test_simulator_traffic_is_categorized_and_raises_no_false_alarms(client, login):
    owner = login()
    start = last()
    for _ in range(60):
        assert client.post("/demo/simulator/next", headers=owner).json()["status"] == "posted"
    new = events_after(start, limit=100_000)
    categories = [e["payload"]["category"] for e in new if e["type"] == "txn.created"]
    assert len(categories) == 60 and "uncategorized" not in categories
    assert [e["payload"]["kind"] for e in new if e["type"] == "anomaly.flagged"] == []
    assert any(e["type"] == "insight.created" for e in new)


def test_simulator_starts_and_stops(client, login):
    owner = login()
    started = client.post("/demo/simulator/start", json={"interval_seconds": 1}, headers=owner)
    assert started.json()["running"] is True
    assert client.post("/demo/simulator/stop", headers=owner).json()["running"] is False
    assert not simulator.status()["running"]


def test_reset_restores_the_demo(client, login):
    owner = login()
    start = last()
    teen_buys(client, login("user_teen_03"), 1900)
    client.post("/business/invoices/inv_001/pay", headers=owner)
    assert client.post("/demo/reset", headers=owner).json() == {"reset": True}
    assert types_since(start)[0] == "demo.reset"
    assert client.get("/family/approvals", headers=owner).json() == []
    [late] = client.get("/business/invoices?status=overdue&kind=receivable", headers=owner).json()
    assert late["id"] == "inv_001"
    assert ledger.balance("acc_teen_03") == 195_000
    assert client.post("/demo/replay", headers=owner).json()["balances_match"] is True
