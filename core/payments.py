"""The payment flow. Every payment enters through submit_txn().

States: requested -> posted | failed | held -> approved -> posted | failed
Each step commits on its own and is safe to run again, so a payment interrupted
anywhere is finished by recover() or by a retry with the same idempotency_key.
"""

import json
import logging
import sqlite3
import threading
import time
from contextvars import ContextVar

from . import anomaly, config, db, forecast, integrations, ledger
from .events import append_event, now

log = logging.getLogger("finnexus.payments")

_FINAL_OR_WAITING = ("posted", "failed", "held")


class PaymentError(ValueError):
    """The request itself is wrong."""


class IdempotencyConflict(PaymentError):
    pass


class PaymentInterrupted(RuntimeError):
    """Processing stopped part-way. The request is saved and will be finished."""

    def __init__(self, request_event_id: str):
        super().__init__(f"payment {request_event_id} was interrupted")
        self.request_event_id = request_event_id


# --- demo failure injection ---------------------------------------------------

_failure_armed = threading.Event()
_failure_lock = threading.Lock()
# Payments cut off in this process, so a retry can say it finished one.
_interrupted: set[str] = set()


def arm_failure() -> None:
    _failure_armed.set()


# Set while recover() is finishing payments, so the result can say so.
_recovering: ContextVar = ContextVar("finnexus_recovering", default=False)


def _recovery_trace(request_event_id: str) -> dict:
    if _recovering.get():
        rule = "restart_recovery"
    elif request_event_id in _interrupted:
        rule = "retry_recovery"
    else:
        return {}
    step = {"rule": rule, "result": "finished an interrupted payment", "score": 1}
    return {"trace": {"agent": "resilience", "confidence": 1, "steps": [step]}}


def disarm_failure() -> None:
    _failure_armed.clear()


def _take_failure() -> bool:
    with _failure_lock:
        armed = _failure_armed.is_set()
        _failure_armed.clear()
        return armed


# --- public interface ---------------------------------------------------------


def submit_txn(request: dict) -> dict:
    """Submit a payment. Returns {"status", "request_event_id"}.

    request: idempotency_key, account_id, amount_paise, merchant, and optionally
    direction ("debit"), counterparty_account_id ("ext_world"), description,
    source ("user"), occurred_at.
    """
    _require_no_tx("submit_txn")
    data = _validate(request)
    payment = _retry(_record_request, data)
    return _drive(payment["request_event_id"])


def resume_txn(request_event_id: str, approved: bool) -> dict:
    """Settle a held payment. Calling it again returns the first outcome."""
    _require_no_tx("resume_txn")
    payment = _retry(_record_decision, request_event_id, approved)
    if payment["status"] == "approved":
        return _drive(request_event_id)
    return _result(payment)


def recover() -> int:
    """Finish every requested or approved payment. Runs at startup."""
    with db.tx(write=False) as conn:
        # Decided, but the process stopped before resume_txn() ran.
        decided = conn.execute(
            "SELECT p.request_event_id, json_extract(e.payload, '$.decision') AS decision "
            "FROM payments p JOIN events e ON e.type = 'approval.decided' "
            " AND json_extract(e.payload, '$.request_event_id') = p.request_event_id "
            "WHERE p.status = 'held' ORDER BY e.seq"
        ).fetchall()
        unfinished = conn.execute(
            "SELECT p.request_event_id FROM payments p "
            "JOIN events e ON e.event_id = p.request_event_id "
            "WHERE p.status IN ('requested', 'approved') ORDER BY e.seq"
        ).fetchall()

    jobs = [
        (r["request_event_id"], lambda r=r: resume_txn(r["request_event_id"], r["decision"] == "approved"))
        for r in decided
    ] + [(r["request_event_id"], lambda r=r: _drive(r["request_event_id"])) for r in unfinished]

    finished = 0
    token = _recovering.set(True)
    try:
        for request_event_id, job in jobs:
            try:
                job()
                finished += 1
            except Exception:  # one bad payment must not stop the server from starting
                log.exception("could not recover payment %s", request_event_id)
    finally:
        _recovering.reset(token)
    return finished


# --- steps ---------------------------------------------------------------------


def _require_no_tx(name: str) -> None:
    if db.in_tx():
        raise RuntimeError(
            f"{name}() must not be called inside db.tx(): each step has to commit on its own"
        )


def _validate(request: dict) -> dict:
    data = {
        "idempotency_key": request.get("idempotency_key"),
        "account_id": request.get("account_id"),
        "amount_paise": request.get("amount_paise"),
        "direction": request.get("direction") or "debit",
        "counterparty_account_id": request.get("counterparty_account_id") or config.EXT_WORLD,
        "merchant": request.get("merchant"),
        "description": request.get("description") or "",
        "source": request.get("source") or "user",
        "occurred_at": db.timestamp(request.get("occurred_at") or now()),
    }
    if not data["idempotency_key"]:
        raise PaymentError("idempotency_key is required")
    if data["account_id"] not in config.ACCOUNTS:
        raise PaymentError("unknown account_id")
    other = data["counterparty_account_id"]
    if other != config.EXT_WORLD and other not in config.ACCOUNTS:
        raise PaymentError("unknown counterparty_account_id")
    if other == data["account_id"]:
        raise PaymentError("account and counterparty must differ")
    if type(data["amount_paise"]) is not int or data["amount_paise"] <= 0:
        raise PaymentError("amount_paise must be a positive integer")
    if data["direction"] not in ("debit", "credit"):
        raise PaymentError("direction must be debit or credit")
    if data["source"] not in ("sandbox", "user"):
        raise PaymentError("source must be sandbox or user")
    if not data["merchant"]:
        raise PaymentError("merchant is required")
    return data


def _retry(step, *args, attempts: int = 3):
    """Retry transient database errors. Safe because every step is idempotent."""
    for attempt in range(1, attempts + 1):
        try:
            return step(*args)
        except sqlite3.OperationalError:  # for example "database is locked"
            if attempt == attempts:
                raise
            log.warning("retrying %s after a database error", step.__name__, exc_info=True)
            time.sleep(0.2 * 2**attempt)


def _get(conn, request_event_id: str) -> dict:
    row = conn.execute(
        "SELECT * FROM payments WHERE request_event_id = ?", (request_event_id,)
    ).fetchone()
    if row is None:
        raise PaymentError("unknown request_event_id")
    return row


def _result(payment: dict) -> dict:
    result = {"status": payment["status"], "request_event_id": payment["request_event_id"]}
    if payment["status"] == "failed":
        result["reason"] = payment["failure_reason"]
    return result


def open_payments(account_ids: list[str], limit: int = 100) -> list[dict]:
    """Payments that have not moved money: waiting, unfinished or failed."""
    with db.tx(write=False) as conn:
        return conn.execute(
            "SELECT p.request_event_id, p.account_id, p.counterparty_account_id, "
            "  p.direction, p.amount_paise, p.merchant, p.description, p.category, "
            "  p.status, p.failure_reason, p.occurred_at, e.seq "
            "FROM payments p JOIN events e ON e.event_id = p.request_event_id "
            "WHERE p.status <> 'posted' "
            "  AND p.account_id IN (SELECT value FROM json_each(?)) "
            "ORDER BY e.seq DESC LIMIT ?",
            (json.dumps(account_ids), limit),
        ).fetchall()


def _event(payment: dict, event_type: str, payload: dict, money: bool = True) -> dict:
    """Append one event derived from a payment request."""
    return append_event(
        {
            "type": event_type,
            "idempotency_key": f"{payment['idempotency_key']}:{event_type}",
            "account_id": payment["account_id"],
            "counterparty_account_id": payment["counterparty_account_id"] if money else None,
            "direction": payment["direction"] if money else None,
            "amount_paise": payment["amount_paise"] if money else None,
            "occurred_at": payment["occurred_at"],
            "source": payment["source"],
            "payload": payload,
        }
    )


def _record_request(data: dict) -> dict:
    """Step 1: save txn.requested before doing anything else."""
    with db.tx() as conn:
        existing = conn.execute(
            "SELECT * FROM payments WHERE idempotency_key = ?", (data["idempotency_key"],)
        ).fetchone()
        if existing:
            if existing["account_id"] != data["account_id"]:
                raise IdempotencyConflict("idempotency_key was already used for another account")
            return existing
        event = _event(
            data,
            "txn.requested",
            {"merchant": data["merchant"], "description": data["description"]},
        )
        columns = [*data.keys(), "request_event_id", "status"]
        values = [*data.values(), event["event_id"], "requested"]
        conn.execute(
            f"INSERT INTO payments ({', '.join(columns)}) "
            f"VALUES ({', '.join(['?'] * len(columns))})",
            values,
        )
        return _get(conn, event["event_id"])


def _categorize(request_event_id: str) -> dict:
    """Step 2: categorize and save txn.categorized."""
    with db.tx() as conn:
        payment = _get(conn, request_event_id)
        if payment["status"] in _FINAL_OR_WAITING or payment["category"] is not None:
            return payment
        found = integrations.categorize(
            payment["merchant"],
            payment["description"],
            payment["amount_paise"],
            payment["direction"],
        )
        payload = {
            "request_event_id": request_event_id,
            "category": found["category"],
            "confidence": found["confidence"],
            "rule": found["rule"],
        }
        if found.get("trace"):
            payload["trace"] = found["trace"]
        _event(payment, "txn.categorized", payload, money=False)
        conn.execute(
            "UPDATE payments SET category = ? WHERE request_event_id = ?",
            (found["category"], request_event_id),
        )
        return _get(conn, request_event_id)


def _drive(request_event_id: str) -> dict:
    payment = _retry(_categorize, request_event_id)
    if payment["status"] in _FINAL_OR_WAITING:
        return _result(payment)
    payment, newly_posted = _retry(_settle, request_event_id)
    if newly_posted:
        _publish_forecasts(payment)
    return _result(payment)


def _settle(request_event_id: str) -> tuple[dict, bool]:
    """Step 3: check family rules, then post, hold or fail, all atomically."""
    with db.tx() as conn:
        payment = _get(conn, request_event_id)
        if payment["status"] in _FINAL_OR_WAITING:
            return payment, False

        decision, reason = "allow", None
        # An approved payment is not checked again; money coming in needs no check.
        if payment["status"] == "requested" and payment["direction"] == "debit":
            answer = integrations.check_spend(
                payment["account_id"], payment["amount_paise"], payment["category"]
            )
            decision, reason = answer["decision"], answer.get("reason")

        if decision == "allow":
            _post(conn, payment)
        elif decision == "needs_approval":
            _set_status(conn, request_event_id, "held")
            integrations.create_approval(request_event_id, payment["account_id"], reason)
        elif decision == "reject":
            _fail(conn, payment, reason or "rejected")
        else:
            raise ValueError(f"check_spend returned unknown decision {decision!r}")

        if _take_failure():
            # Raising here rolls back everything written in this step.
            _interrupted.add(request_event_id)
            raise PaymentInterrupted(request_event_id)

        payment = _get(conn, request_event_id)
        return payment, payment["status"] == "posted"


def _post(conn, payment: dict) -> None:
    payer = (
        payment["account_id"]
        if payment["direction"] == "debit"
        else payment["counterparty_account_id"]
    )
    if payer != config.EXT_WORLD and ledger.balance(payer) < payment["amount_paise"]:
        _fail(conn, payment, "insufficient_funds")
        return
    # Ledger entries and txn.created are written in this one database transaction.
    event = _event(
        payment,
        "txn.created",
        {
            "request_event_id": payment["request_event_id"],
            "merchant": payment["merchant"],
            "category": payment["category"],
            **_recovery_trace(payment["request_event_id"]),
        },
    )
    ledger.post(event, payment["request_event_id"])
    _set_status(conn, payment["request_event_id"], "posted")
    anomaly.inspect(payment, event)


def _fail(conn, payment: dict, reason: str) -> None:
    _event(
        payment,
        "txn.failed",
        {
            "request_event_id": payment["request_event_id"],
            "merchant": payment["merchant"],
            "category": payment["category"],
            "reason": reason,
            **_recovery_trace(payment["request_event_id"]),
        },
    )
    _set_status(conn, payment["request_event_id"], "failed", reason)


def _set_status(conn, request_event_id: str, status: str, reason: str | None = None) -> None:
    conn.execute(
        "UPDATE payments SET status = ?, failure_reason = ? WHERE request_event_id = ?",
        (status, reason, request_event_id),
    )


def _record_decision(request_event_id: str, approved: bool) -> dict:
    with db.tx() as conn:
        payment = _get(conn, request_event_id)
        if payment["status"] == "requested":
            raise PaymentError("payment is not awaiting approval")
        if payment["status"] == "held":
            if approved:
                _set_status(conn, request_event_id, "approved")
            else:
                _fail(conn, payment, "rejected_by_parent")
        return _get(conn, request_event_id)


def _publish_forecasts(payment: dict) -> None:
    for account_id in (payment["account_id"], payment["counterparty_account_id"]):
        if config.account_type(account_id) not in (None, "family_teen"):
            try:
                forecast.publish(account_id)
            except Exception:  # the payment is already posted; never report it as failed
                log.exception("could not publish forecast for %s", account_id)
