"""Rebuild balances from the event store and compare them with the ledger."""

import uuid
from collections import defaultdict

from . import db, ledger
from .events import append_event


def replay() -> dict:
    """Read-only apart from the replay.completed event: no payments, no approvals."""
    with db.tx() as conn:  # holds the write lock, so nothing posts while comparing
        rows = conn.execute(
            "SELECT type, account_id, counterparty_account_id, direction, amount_paise "
            "FROM events ORDER BY seq"
        ).fetchall()
        rebuilt: dict[str, int] = defaultdict(int)
        for row in rows:
            if row["type"] != "txn.created":  # the only event type that moves money
                continue
            for account_id, signed in ledger.entries_for(
                row["account_id"],
                row["counterparty_account_id"],
                row["direction"],
                row["amount_paise"],
            ):
                rebuilt[account_id] += signed
        actual = ledger.balances()
        mismatches = {
            a: {"replayed": rebuilt.get(a, 0), "ledger": actual.get(a, 0)}
            for a in sorted(set(rebuilt) | set(actual))
            if rebuilt.get(a, 0) != actual.get(a, 0)
        }
        result = {"events_replayed": len(rows), "balances_match": not mismatches}
        append_event(
            {
                "type": "replay.completed",
                "idempotency_key": f"replay:{uuid.uuid4()}",
                # A system event; filed under an owner-only account.
                "account_id": "acc_business_01",
                "payload": result,
            }
        )
    return {**result, "balances": dict(rebuilt), "mismatches": mismatches}
