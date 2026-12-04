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
        _unusual_amount(conn, payment, event)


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
    _flag(payment, event, "near_duplicate", score, original["event_id"] if original else None)


def _unusual_amount(conn, payment: dict, event: dict) -> None:
    rows = conn.execute(
        _PRIOR + "AND category IS NOT 'opening_balance' "
        "ORDER BY occurred_at DESC LIMIT 200",
        (payment["account_id"], payment["request_event_id"]),
    ).fetchall()
    amounts = [r["amount_paise"] for r in rows]
    if len(amounts) < MIN_HISTORY:
        return
    median = statistics.median(amounts)
    ceiling = max(statistics.fmean(amounts) + 3 * statistics.pstdev(amounts), 3 * median)
    amount = payment["amount_paise"]
    if amount > ceiling:
        _flag(payment, event, "unusual_amount", round(1 - median / amount, 3), None)


def _flag(payment, event, kind: str, score: float, matched_event_id: str | None) -> None:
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
            },
        }
    )


def flagged(account_ids: list[str], limit: int = 100) -> list[dict]:
    """anomaly.flagged events for these accounts, newest first."""
    with db.tx(write=False) as conn:
        rows = conn.execute(
            "SELECT * FROM events WHERE type = 'anomaly.flagged' "
            "AND account_id IN (SELECT value FROM json_each(?)) "
            "ORDER BY seq DESC LIMIT ?",
            (json.dumps(account_ids), limit),
        ).fetchall()
    return [to_event(r) for r in rows]
