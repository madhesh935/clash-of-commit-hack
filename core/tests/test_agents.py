"""Categorization, spending rules, extra anomaly rules, forecast and snapshot."""

import uuid

from business import CATEGORIES, categorize
from core import db, forecast, payments, resume_txn, submit_txn
from core.events import events_after
from family import check_spend
from family.rules import spent_last_days


def pay(account="acc_personal_01", amount=10_000, merchant="City Cafe", **extra):
    return {
        "idempotency_key": uuid.uuid4().hex,
        "account_id": account,
        "amount_paise": amount,
        "merchant": merchant,
        **extra,
    }


def events_of(request_event_id, event_type):
    return [
        e
        for e in events_after(0, limit=100_000)
        if e["type"] == event_type and e["payload"].get("request_event_id") == request_event_id
    ]


def test_categorize_votes_and_explains():
    found = categorize("Swiggy Instamart", "", 100_000, "debit")
    assert found["category"] == "groceries" and found["confidence"] > 0.5
    assert any(s["rule"] == "merchant:swiggy instamart" for s in found["trace"]["steps"])
    assert categorize("Zzz Unknown", "", 1, "debit")["category"] == "uncategorized"
    assert categorize("Zzz Unknown", "robotics kit for science fair", 1, "debit")["category"] == "education"
    # whole words only: "smart" is not "mart", "business" is not "bus"
    assert categorize("Smart Business Hub", "", 1, "debit")["category"] == "uncategorized"
    assert found["category"] in CATEGORIES


def test_trace_travels_with_the_categorized_event():
    rid = submit_txn(pay())["request_event_id"]
    [event] = events_of(rid, "txn.categorized")
    assert event["payload"]["trace"]["agent"] == "categorization"


def test_teen_rules_in_order():
    assert check_spend("acc_personal_01", 10**9, "games")["decision"] == "allow"
    assert check_spend("acc_teen_01", 10_000, "food")["decision"] == "allow"
    assert check_spend("acc_teen_01", 10_000, "games")["decision"] == "reject"
    assert check_spend("acc_teen_01", 120_001, "food")["decision"] == "needs_approval"
    with db.tx() as conn:
        conn.execute("UPDATE fam_rules SET frozen = 1 WHERE account_id = 'acc_teen_01'")
    assert check_spend("acc_teen_01", 1, "food") == {"decision": "reject", "reason": "account is frozen"}


def test_weekly_limit_counts_posted_spending():
    room = 300_000 - spent_last_days("acc_teen_01")  # Aarav's weekly limit is Rs 3,000
    while room > 120_000:  # each purchase stays under the per-payment limit
        assert submit_txn(pay("acc_teen_01", 100_000, "City Bookshop"))["status"] == "posted"
        room -= 100_000
    assert check_spend("acc_teen_01", room, "education")["decision"] == "allow"
    answer = check_spend("acc_teen_01", room + 1, "education")
    assert answer["decision"] == "needs_approval" and "weekly" in answer["reason"]


def test_blocked_purchase_fails_with_a_reason():
    result = submit_txn(pay("acc_teen_01", 10_000, "Steam"))
    assert result["status"] == "failed" and result["reason"] == "games is a blocked category"


def test_approval_has_a_recommendation_and_settles():
    held = submit_txn(pay("acc_teen_03", 190_000, "Hamleys", description="science fair robotics kit"))
    rid = held["request_event_id"]
    assert held["status"] == "held"
    [asked] = events_of(rid, "approval.requested")
    assert asked["payload"]["recommendation"] in ("approve", "reject", "review")
    assert asked["payload"]["trace"]["agent"] == "governance"
    assert resume_txn(rid, True)["status"] == "posted"


def test_recovered_payment_is_marked_as_recovered():
    payments.arm_failure()
    try:
        submit_txn(pay())
    except payments.PaymentInterrupted as error:
        rid = error.request_event_id
    assert payments.recover() == 1
    [created] = events_of(rid, "txn.created")
    assert created["payload"]["trace"]["agent"] == "resilience"
    normal = submit_txn(pay())["request_event_id"]
    assert "trace" not in events_of(normal, "txn.created")[0]["payload"]


def test_payment_finished_by_retry_is_marked_as_recovered():
    request = pay()
    payments.arm_failure()
    try:
        submit_txn(request)
    except payments.PaymentInterrupted as error:
        rid = error.request_event_id
    assert submit_txn(request)["status"] == "posted"
    assert submit_txn(request)["status"] == "posted"
    [created] = events_of(rid, "txn.created")
    assert created["payload"]["trace"]["steps"][0]["rule"] == "retry_recovery"


def flags(account="acc_business_01"):
    return [
        e["payload"]["kind"]
        for e in events_after(0, limit=100_000)
        if e["type"] == "anomaly.flagged" and e["account_id"] == account
    ]


def test_velocity_and_new_merchant_rules():
    for amount in (10_000, 20_000, 30_000, 40_000, 50_000):  # too different to be duplicates
        submit_txn(pay(merchant="Corner Kiosk", amount=amount))
    assert "velocity_spike" in flags("acc_personal_01")
    submit_txn(pay("acc_business_01", 6_500_000, "Never Seen Traders"))  # Rs 65,000
    assert flags() == ["new_merchant"]


def test_seeded_shop_runs_short_but_recovers_with_more_sales():
    base = forecast.forecast("acc_business_01", 30)
    assert base["shortage_date"] is not None and base["shortage_probability"] > 0.5
    assert base["floor_paise"] == 15_000_000
    better = forecast.forecast("acc_business_01", 30, income_change_pct=40)
    assert better["shortage_date"] is None
    hit = forecast.forecast("acc_business_01", 30, one_off_expense_paise=5_000_000)
    assert hit["p50"][-1] == base["p50"][-1] - 5_000_000
    invested = forecast.forecast("acc_business_01", 30, monthly_investment_paise=3_000_000)
    assert invested["p50"][-1] == base["p50"][-1] - 3_000_000
    assert forecast.forecast("acc_personal_01", 30)["shortage_probability"] < 0.05


def test_snapshot_is_scoped_to_the_user(client, login):
    owner = client.get("/snapshot", headers=login()).json()
    assert len(owner["accounts"]) == 6
    assert owner["last_seq"] == max(e["seq"] for e in owner["events"])
    names = {a["account_id"]: a["name"] for a in owner["accounts"]}
    assert names["acc_teen_01"] == "Aarav Sharma"
    shop = next(a for a in owner["accounts"] if a["account_id"] == "acc_business_01")
    assert shop["money_in_30d_paise"] > 0 and shop["balance_paise"] == 42_000_000

    teen = client.get("/snapshot", headers=login("user_teen_01")).json()
    assert [a["account_id"] for a in teen["accounts"]] == ["acc_teen_01"]
    assert {t["account_id"] for t in teen["transactions"]} == {"acc_teen_01"}
    for event in teen["events"]:
        assert "acc_teen_01" in (event["account_id"], event["counterparty_account_id"])
