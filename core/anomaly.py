"""Simple, explainable anomaly rules over outgoing payments to the outside world."""

import json
import statistics
from datetime import datetime, timedelta
from difflib import SequenceMatcher

from . import config, db
from .events import append_event, to_event

DUPLICATE_WINDOW = timedelta(minutes=10)
MIN_MERCHANT_SIMILARITY = 0.8
MAX_AMOUNT_DIFFERENCE = 0.02
MIN_HISTORY = 10
VELOCITY_COUNT = 5  # payments to one merchant inside VELOCITY_WINDOW
VELOCITY_WINDOW = timedelta(minutes=2)


def _rupees(paise: float) -> str:
    """Rule results are read by people, so no raw paise."""
    paise = int(paise)
    return f"₹{paise // 100:,}" if paise % 100 == 0 else f"₹{paise / 100:,.2f}"


def _trace(score: float, *steps: tuple[str, str]) -> dict:
    return {
        "agent": "anomaly",
        "confidence": score,
        "steps": [{"rule": rule, "result": result, "score": score} for rule, result in steps],
    }


def similarity(first: dict, second: dict) -> float | None:
    """Score from 0 to 1 that two payments are the same one, or None if not."""
    gap = abs(
        datetime.fromisoformat(first["occurred_at"])
        - datetime.fromisoformat(second["occurred_at"])
    )
    if gap > DUPLICATE_WINDOW:
        return None
    merchant = SequenceMatcher(
        None, first["merchant"].casefold().strip(), second["merchant"].casefold().strip()
    ).ratio()
    a, b = first["amount_paise"], second["amount_paise"]
    difference = abs(a - b) / max(a, b)
    if merchant < MIN_MERCHANT_SIMILARITY or difference > MAX_AMOUNT_DIFFERENCE:
        return None
    closeness = 1 - gap / DUPLICATE_WINDOW
    return round(0.5 * merchant + 0.3 * (1 - difference) + 0.2 * closeness, 3)


def inspect(payment: dict, event: dict) -> None:
    """Run the rules on a payment that was just posted (same transaction)."""
    if payment["direction"] != "debit" or payment["counterparty_account_id"] != config.EXT_WORLD:
        return
    with db.tx() as conn:
        _near_duplicate(conn, payment, event)
        _velocity(conn, payment, event)
        if not _unusual_amount(conn, payment, event):
            _new_merchant(conn, payment, event)


_PRIOR = (
    "SELECT * FROM payments WHERE account_id = ? AND request_event_id <> ? "
    "AND status = 'posted' AND direction = 'debit' AND counterparty_account_id = 'ext_world' "
)


def _near_duplicate(conn, payment: dict, event: dict) -> None:
    at = datetime.fromisoformat(payment["occurred_at"])
    rows = conn.execute(
        _PRIOR + "AND occurred_at BETWEEN ? AND ? ORDER BY occurred_at DESC LIMIT 50",
        (
            payment["account_id"],
            payment["request_event_id"],
            db.timestamp(at - DUPLICATE_WINDOW),
            db.timestamp(at + DUPLICATE_WINDOW),
        ),
    ).fetchall()
    scored = [(score, r) for r in rows if (score := similarity(payment, r)) is not None]
    if not scored:
        return
    score, match = max(scored, key=lambda pair: pair[0])
    original = conn.execute(
        "SELECT event_id FROM events WHERE type = 'txn.created' "
        "AND json_extract(payload, '$.request_event_id') = ?",
        (match["request_event_id"],),
    ).fetchone()
    gap = abs(at - datetime.fromisoformat(match["occurred_at"]))
    _flag(
        payment,
        event,
        "near_duplicate",
        score,
        original["event_id"] if original else None,
        _trace(
            score,
            ("merchant_similarity", f"'{payment['merchant']}' vs '{match['merchant']}'"),
            ("amount", f"{_rupees(payment['amount_paise'])} vs {_rupees(match['amount_paise'])}"),
            ("time_gap", f"{int(gap.total_seconds())} seconds apart"),
        ),
    )


def _velocity(conn, payment: dict, event: dict) -> None:
    at = datetime.fromisoformat(payment["occurred_at"])
    # A shop you have paid on three earlier days is routine, however often today.
    [known] = conn.execute(
        "SELECT COUNT(DISTINCT substr(occurred_at, 1, 10)) AS n FROM payments "
        "WHERE account_id = ? AND status = 'posted' AND lower(merchant) = lower(?) "
        "AND occurred_at < ?",
        (payment["account_id"], payment["merchant"], db.timestamp(at - timedelta(days=1))),
    ).fetchall()
    if known["n"] >= 3:
        return
    [row] = conn.execute(
        "SELECT COUNT(*) AS n FROM payments WHERE account_id = ? AND request_event_id <> ? "
        "AND status = 'posted' AND direction = 'debit' AND lower(merchant) = lower(?) "
        "AND occurred_at BETWEEN ? AND ?",
        (
            payment["account_id"],
            payment["request_event_id"],
            payment["merchant"],
            db.timestamp(at - VELOCITY_WINDOW),
            db.timestamp(at),
        ),
    ).fetchall()
    count = row["n"] + 1
    if count < VELOCITY_COUNT:
        return
    score = round(min(1.0, count / (2 * VELOCITY_COUNT)), 3)
    _flag(
        payment,
        event,
        "velocity_spike",
        score,
        None,
        _trace(score, ("velocity", f"{count} payments to {payment['merchant']} in 2 minutes")),
    )


def _past_amounts(conn, payment: dict) -> list[int]:
    rows = conn.execute(
        _PRIOR + "AND category IS NOT 'opening_balance' "
        "ORDER BY occurred_at DESC LIMIT 200",
        (payment["account_id"], payment["request_event_id"]),
    ).fetchall()
    return [r["amount_paise"] for r in rows]


def _unusual_amount(conn, payment: dict, event: dict) -> bool:
    amounts = _past_amounts(conn, payment)
    if len(amounts) < MIN_HISTORY:
        return False
    median = statistics.median(amounts)
    ceiling = max(statistics.fmean(amounts) + 3 * statistics.pstdev(amounts), 3 * median)
    amount = payment["amount_paise"]
    if amount <= ceiling:
        return False
    score = round(1 - median / amount, 3)
    _flag(
        payment,
        event,
        "unusual_amount",
        score,
        None,
        _trace(
            score,
            ("typical_payment", f"median {_rupees(median)} over {len(amounts)} payments"),
            ("ceiling", f"{_rupees(amount)} is above the limit of {_rupees(ceiling)}"),
        ),
    )
    return True


def _new_merchant(conn, payment: dict, event: dict) -> None:
    amounts = _past_amounts(conn, payment)
    if len(amounts) < MIN_HISTORY:
        return
    seen = conn.execute(
        _PRIOR + "AND lower(merchant) = lower(?) LIMIT 1",
        (payment["account_id"], payment["request_event_id"], payment["merchant"]),
    ).fetchall()
    median = statistics.median(amounts)
    amount = payment["amount_paise"]
    # Both far from typical and bigger than almost everything paid before.
    high = sorted(amounts)[int(0.95 * (len(amounts) - 1))]
    if seen or amount <= max(2 * median, high):
        return
    score = round(1 - median / amount, 3)
    _flag(
        payment,
        event,
        "new_merchant",
        score,
        None,
        _trace(
            score,
            ("first_payment", f"{payment['merchant']} was never paid from this account"),
            ("size", f"{_rupees(amount)} is above 95% of past payments (median {_rupees(median)})"),
        ),
    )


def _flag(payment, event, kind, score, matched_event_id, trace) -> None:
    append_event(
        {
            "type": "anomaly.flagged",
            "idempotency_key": f"{payment['idempotency_key']}:anomaly.flagged:{kind}",
            "account_id": payment["account_id"],
            "source": payment["source"],
            "payload": {
                "event_ref": event["event_id"],
                "kind": kind,
                "score": score,
                "matched_event_id": matched_event_id,
                "trace": trace,
            },
        }
    )


def flagged(account_ids: list[str], limit: int = 100) -> list[dict]:
    """anomaly.flagged events for these accounts, newest first.

    Each one carries ``transaction``, the txn.created event it is about.
    """
    with db.tx(write=False) as conn:
        rows = conn.execute(
            "SELECT * FROM events WHERE type = 'anomaly.flagged' "
            "AND account_id IN (SELECT value FROM json_each(?)) "
            "ORDER BY seq DESC LIMIT ?",
            (json.dumps(account_ids), limit),
        ).fetchall()
        result = []
        for row in rows:
            flag = to_event(row)
            found = conn.execute(
                "SELECT * FROM events WHERE event_id = ?", (flag["payload"]["event_ref"],)
            ).fetchone()
            flag["transaction"] = to_event(found) if found else None
            result.append(flag)
    return result
