"""Double-entry ledger."""

import json
from datetime import datetime, timedelta, timezone

from . import config, db


def entries_for(account_id: str, counterparty: str, direction: str, amount: int):
    """The two signed entries of one payment."""
    sign = -1 if direction == "debit" else 1
    return ((account_id, sign * amount), (counterparty, -sign * amount))


def post(event: dict, request_event_id: str) -> None:
    """Write the ledger entries of a stored txn.created event.

    Call inside the same db.tx() that appended the event.
    """
    with db.tx() as conn:
        for account_id, signed in entries_for(
            event["account_id"],
            event["counterparty_account_id"],
            event["direction"],
            event["amount_paise"],
        ):
            conn.execute(
                "INSERT INTO ledger_entries (event_seq, request_event_id, account_id, amount_paise) "
                "VALUES (?, ?, ?, ?)",
                (event["seq"], request_event_id, account_id, signed),
            )


def balance(account_id: str) -> int:
    with db.tx(write=False) as conn:
        return conn.execute(
            "SELECT COALESCE(SUM(amount_paise), 0) AS b FROM ledger_entries "
            "WHERE account_id = ?",
            (account_id,),
        ).fetchone()["b"]


def balances() -> dict[str, int]:
    with db.tx(write=False) as conn:
        rows = conn.execute(
            "SELECT account_id, SUM(amount_paise) AS b FROM ledger_entries GROUP BY account_id"
        ).fetchall()
    return {r["account_id"]: r["b"] for r in rows}


def flows(days: int = 30) -> dict[str, tuple[int, int]]:
    """(money in, money out) per account over the last ``days`` days."""
    since = db.timestamp(datetime.now(timezone.utc) - timedelta(days=days))
    with db.tx(write=False) as conn:
        rows = conn.execute(
            "SELECT l.account_id, "
            "  COALESCE(SUM(l.amount_paise) FILTER (WHERE l.amount_paise > 0), 0) AS i, "
            "  COALESCE(-SUM(l.amount_paise) FILTER (WHERE l.amount_paise < 0), 0) AS o "
            "FROM ledger_entries l JOIN events e ON e.seq = l.event_seq "
            "JOIN payments p ON p.request_event_id = l.request_event_id "
            "WHERE e.occurred_at >= ? AND p.category IS NOT 'opening_balance' "
            "GROUP BY l.account_id",
            (since,),
        ).fetchall()
    return {r["account_id"]: (r["i"], r["o"]) for r in rows}


def accounts(account_ids: list[str]) -> list[dict]:
    current = balances()
    recent = flows()
    return [
        {
            "account_id": a,
            "account_type": config.ACCOUNTS[a][0],
            "name": config.ACCOUNTS[a][1],
            "balance_paise": current.get(a, 0),
            "money_in_30d_paise": recent.get(a, (0, 0))[0],
            "money_out_30d_paise": recent.get(a, (0, 0))[1],
            "currency": "INR",
        }
        for a in account_ids
    ]


def history(account_id: str, limit: int = 200) -> list[dict]:
    """Posted payments touching an account, newest first.

    direction and counterparty are from the point of view of ``account_id``.
    """
    return entries([account_id], limit)


def entries(account_ids: list[str], limit: int = 200) -> list[dict]:
    """One row per ledger entry of these accounts, newest first.

    A transfer between two of them appears twice, once from each side.
    """
    with db.tx(write=False) as conn:
        rows = conn.execute(
            "SELECT l.amount_paise AS signed, l.account_id AS mine, e.*, p.merchant, "
            "       p.description, p.category "
            "FROM ledger_entries l "
            "JOIN events e ON e.seq = l.event_seq "
            "JOIN payments p ON p.request_event_id = l.request_event_id "
            "WHERE l.account_id IN (SELECT value FROM json_each(?)) "
            "ORDER BY e.occurred_at DESC, e.seq DESC, l.id LIMIT ?",
            (json.dumps(account_ids), limit),
        ).fetchall()
    result = []
    for r in rows:
        other = (
            r["counterparty_account_id"] if r["mine"] == r["account_id"] else r["account_id"]
        )
        result.append(
            {
                "seq": r["seq"],
                "event_id": r["event_id"],
                "request_event_id": json.loads(r["payload"])["request_event_id"],
                "account_id": r["mine"],
                "counterparty_account_id": other or config.EXT_WORLD,
                "direction": "credit" if r["signed"] > 0 else "debit",
                "amount_paise": abs(r["signed"]),
                "currency": r["currency"],
                "occurred_at": r["occurred_at"],
                "source": r["source"],
                "merchant": r["merchant"],
                "description": r["description"],
                "category": r["category"],
            }
        )
    return result
