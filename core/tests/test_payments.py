import sqlite3
import uuid
from concurrent.futures import ThreadPoolExecutor

import pytest

from core import PaymentInterrupted, append_event, db, ledger, payments, replay, resume_txn, seed, submit_txn
from core.events import events_after


def payment(account="acc_personal_01", amount=10_000, merchant="City Cafe", **extra):
    return {
        "idempotency_key": uuid.uuid4().hex,
        "account_id": account,
        "amount_paise": amount,
        "merchant": merchant,
        **extra,
    }


def events_for(request_event_id):
    return [
        e
        for e in events_after(0, limit=100_000)
        if e["event_id"] == request_event_id
        or e["payload"].get("request_event_id") == request_event_id
    ]


def types_for(request_event_id):
    return [e["type"] for e in events_for(request_event_id)]


def ledger_total():
    with db.tx(write=False) as conn:
        return conn.execute("SELECT SUM(amount_paise) AS s FROM ledger_entries").fetchone()["s"]


def test_posting_writes_balanced_entries():
    before = ledger.balance("acc_personal_01")
    result = submit_txn(payment())
    assert result["status"] == "posted"
    assert types_for(result["request_event_id"]) == ["txn.requested", "txn.categorized", "txn.created"]
    assert ledger.balance("acc_personal_01") == before - 10_000
    assert ledger_total() == 0


def test_repeated_payment_is_recorded_once():
    request = payment()
    first = submit_txn(request)
    balance = ledger.balance("acc_personal_01")
    count = len(events_after(0, limit=100_000))
    assert submit_txn(request) == first
    assert ledger.balance("acc_personal_01") == balance
    assert len(events_after(0, limit=100_000)) == count


def test_concurrent_retries_post_once():
    request = payment()
    before = ledger.balance("acc_personal_01")
    with ThreadPoolExecutor(8) as pool:
        results = list(pool.map(submit_txn, [request] * 8))
    assert len({r["request_event_id"] for r in results}) == 1
    assert ledger.balance("acc_personal_01") == before - 10_000


def test_concurrent_spending_cannot_overdraw():
    amount = ledger.balance("acc_personal_01") // 2 + 1
    with ThreadPoolExecutor(4) as pool:
        results = list(pool.map(submit_txn, [payment(amount=amount) for _ in range(4)]))
    assert sorted(r["status"] for r in results) == ["failed", "failed", "failed", "posted"]
    assert ledger.balance("acc_personal_01") >= 0


@pytest.mark.parametrize("finish", ["recover", "retry"])
def test_interrupted_payment_leaves_nothing_half_written(finish):
    request = payment()
    before = ledger.balance("acc_personal_01")
    payments.arm_failure()
    with pytest.raises(PaymentInterrupted) as error:
        submit_txn(request)
    rid = error.value.request_event_id
    assert types_for(rid) == ["txn.requested", "txn.categorized"]
    assert ledger.balance("acc_personal_01") == before

    if finish == "recover":
        assert payments.recover() == 1
        assert payments.recover() == 0
    else:
        assert submit_txn(request)["status"] == "posted"
    assert types_for(rid) == ["txn.requested", "txn.categorized", "txn.created"]
    assert ledger.balance("acc_personal_01") == before - 10_000


def test_over_limit_teen_purchase_waits_and_settles_once():
    before = ledger.balance("acc_teen_01")
    held = submit_txn(payment("acc_teen_01", 150_000, "City Bookshop"))
    rid = held["request_event_id"]
    assert held["status"] == "held"
    assert ledger.balance("acc_teen_01") == before
    assert "approval.requested" in types_for(rid)

    assert resume_txn(rid, True)["status"] == "posted"
    assert resume_txn(rid, True)["status"] == "posted"
    assert resume_txn(rid, False)["status"] == "posted"
    assert types_for(rid).count("txn.created") == 1
    assert ledger.balance("acc_teen_01") == before - 150_000


def test_rejected_approval_saves_txn_failed():
    before = ledger.balance("acc_teen_01")
    rid = submit_txn(payment("acc_teen_01", 150_000))["request_event_id"]
    assert resume_txn(rid, False)["status"] == "failed"
    assert events_for(rid)[-1]["payload"]["reason"] == "rejected_by_parent"
    assert ledger.balance("acc_teen_01") == before


@pytest.mark.parametrize("decision,expected", [("approved", "txn.created"), ("rejected", "txn.failed")])
def test_recovery_applies_a_decision_that_was_never_resumed(decision, expected):
    rid = submit_txn(payment("acc_teen_01", 150_000))["request_event_id"]
    assert payments.recover() == 0  # still waiting for the parent
    append_event(
        {
            "type": "approval.decided",
            "account_id": "acc_teen_01",
            "payload": {"request_event_id": rid, "decision": decision},
        }
    )
    assert payments.recover() == 1
    assert types_for(rid)[-1] == expected


def test_insufficient_funds_fails():
    result = submit_txn(payment(amount=10**11))
    assert result["status"] == "failed"
    assert events_for(result["request_event_id"])[-1]["payload"]["reason"] == "insufficient_funds"


def test_must_not_be_called_inside_a_transaction():
    with db.tx():
        with pytest.raises(RuntimeError):
            submit_txn(payment())


@pytest.mark.parametrize("statement", ["DELETE FROM events", "UPDATE events SET type = 'x'"])
def test_events_are_append_only(statement):
    with pytest.raises(sqlite3.IntegrityError, match="append-only"):
        with db.tx() as conn:
            conn.execute(statement)


def test_reset_keeps_seq_increasing_and_restores_the_guard():
    last = events_after(0, limit=100_000)[-1]["seq"]
    seed.reset_database()
    assert events_after(0, limit=1)[0]["seq"] > last
    test_events_are_append_only("DELETE FROM events")


def test_money_cannot_be_stored_as_a_float():
    with pytest.raises(sqlite3.IntegrityError):
        with db.tx() as conn:
            conn.execute("UPDATE payments SET amount_paise = 10.5")


def test_failed_transaction_rolls_back_nested_work():
    count = len(events_after(0, limit=100_000))
    with pytest.raises(ZeroDivisionError):
        with db.tx():
            append_event({"type": "goal.updated"})
            1 / 0
    assert len(events_after(0, limit=100_000)) == count


def test_times_in_other_zones_are_stored_as_utc():
    result = submit_txn(payment(occurred_at="2026-01-02T01:00:00+05:30"))
    assert events_for(result["request_event_id"])[-1]["occurred_at"] == "2026-01-01T19:30:00.000000+00:00"


def test_append_event_is_idempotent():
    event = {"type": "goal.updated", "account_id": "acc_teen_01", "idempotency_key": "same"}
    assert append_event(event) == append_event(event)


def test_replay_matches_and_creates_no_payments():
    submit_txn(payment())
    submit_txn(payment("acc_parent_01", 5_000, "Allowance", counterparty_account_id="acc_teen_02"))
    submit_txn(payment("acc_teen_01", 150_000))  # held
    balances = ledger.balances()
    count = len(events_after(0, limit=100_000))

    first, second = replay.replay(), replay.replay()
    assert first["balances_match"] and second["balances_match"]
    assert first["balances"] == second["balances"] == balances
    new = events_after(0, limit=100_000)[count:]
    assert [e["type"] for e in new] == ["replay.completed", "replay.completed"]


def anomalies_for(request_event_id):
    created = events_for(request_event_id)[-1]["event_id"]
    return [
        e["payload"]
        for e in events_after(0, limit=100_000)
        if e["type"] == "anomaly.flagged" and e["payload"]["event_ref"] == created
    ]


def test_near_duplicate_is_recorded_and_flagged():
    first = submit_txn(payment(merchant="Metro Wholesale", amount=125_000))
    second = submit_txn(payment(merchant="Metro Wholesale", amount=125_000))
    assert second["status"] == "posted"
    assert anomalies_for(first["request_event_id"]) == []
    [flag] = anomalies_for(second["request_event_id"])
    assert flag["kind"] == "near_duplicate" and 0.9 <= flag["score"] <= 1
    assert flag["matched_event_id"] == events_for(first["request_event_id"])[-1]["event_id"]


def test_different_merchant_is_not_a_duplicate():
    submit_txn(payment(merchant="Metro Wholesale"))
    other = submit_txn(payment(merchant="City Pharmacy"))
    assert anomalies_for(other["request_event_id"]) == []


def test_unusually_large_amount_is_flagged():
    result = submit_txn(payment(amount=2_000_000, merchant="Jeweller"))
    assert [f["kind"] for f in anomalies_for(result["request_event_id"])] == ["unusual_amount"]
