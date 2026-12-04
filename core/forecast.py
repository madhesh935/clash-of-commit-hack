"""Monte Carlo cash-flow forecast.

Each simulated day replays one random day (money in, money out) from the last
90 days of history. Unpaid invoices arrive on their due date; overdue ones are
assumed to arrive in a week. The random seed is fixed, so the same data gives
the same answer, and scenarios differ only because of the slider values.
"""

import json
import random
from datetime import date, timedelta, timezone

from . import db, ledger
from .events import append_event, now

SIMULATIONS = 500
SEED = 42
HISTORY_DAYS = 90
OVERDUE_ARRIVAL_DAYS = 7


def daily_history(account_id: str, today: date) -> list[tuple[int, int]]:
    """(money in, money out) for each past day, including quiet days."""
    start = today - timedelta(days=HISTORY_DAYS)
    with db.tx(write=False) as conn:
        rows = conn.execute(
            # occurred_at is UTC text, so its first 10 characters are the UTC date.
            "SELECT substr(e.occurred_at, 1, 10) AS day, "
            "  COALESCE(SUM(l.amount_paise) FILTER (WHERE l.amount_paise > 0), 0) AS money_in, "
            "  COALESCE(-SUM(l.amount_paise) FILTER (WHERE l.amount_paise < 0), 0) AS money_out "
            "FROM ledger_entries l JOIN events e ON e.seq = l.event_seq "
            "JOIN payments p ON p.request_event_id = l.request_event_id "
            "WHERE l.account_id = ? AND p.category IS NOT 'opening_balance' "
            "  AND substr(e.occurred_at, 1, 10) >= ? "
            "  AND substr(e.occurred_at, 1, 10) < ? "
            "GROUP BY 1",
            (account_id, start.isoformat(), today.isoformat()),
        ).fetchall()
    if not rows:
        return [(0, 0)]
    by_day = {date.fromisoformat(r["day"]): (r["money_in"], r["money_out"]) for r in rows}
    first = min(by_day)
    return [by_day.get(first + timedelta(days=i), (0, 0)) for i in range((today - first).days)]


def pending_invoices(account_id: str) -> list[dict]:
    """Seeded invoices, updated by the latest invoice.updated event of each."""
    with db.tx(write=False) as conn:
        invoices = {
            r["id"]: {**r, "due_date": date.fromisoformat(r["due_date"])}
            for r in conn.execute(
                "SELECT * FROM forecast_invoices WHERE account_id = ? ORDER BY id", (account_id,)
            ).fetchall()
        }
        updates = conn.execute(
            "SELECT payload FROM events WHERE type = 'invoice.updated' ORDER BY seq"
        ).fetchall()
    for row in updates:
        change = json.loads(row["payload"])
        invoice = invoices.get(change.get("id"))
        if invoice:
            invoice["status"] = change.get("status", invoice["status"])
            if change.get("due_date"):
                invoice["due_date"] = date.fromisoformat(change["due_date"][:10])
    return [i for i in invoices.values() if i["status"] not in ("paid", "cancelled")]


def forecast(
    account_id: str,
    days: int = 30,
    income_change_pct: float = 0,
    expense_change_pct: float = 0,
    invoice_delay_days: int = 0,
) -> dict:
    today = now().astimezone(timezone.utc).date()
    history = daily_history(account_id, today)
    start = ledger.balance(account_id)

    expected = [0] * days
    for invoice in pending_invoices(account_id):
        until_due = (invoice["due_date"] - today).days
        arrives = (until_due if until_due > 0 else OVERDUE_ARRIVAL_DAYS) + invoice_delay_days
        if 1 <= arrives <= days:
            expected[arrives - 1] += invoice["amount_paise"]

    income = 1 + income_change_pct / 100
    expense = 1 + expense_change_pct / 100
    rng = random.Random(SEED)
    outcomes: list[list[float]] = [[] for _ in range(days)]
    for _ in range(SIMULATIONS):
        balance = start
        for day in range(days):
            money_in, money_out = history[rng.randrange(len(history))]
            balance += money_in * income - money_out * expense + expected[day]
            outcomes[day].append(balance)

    bands = {"p10": [], "p50": [], "p90": []}
    for values in outcomes:
        values.sort()
        for name, q in (("p10", 0.1), ("p50", 0.5), ("p90", 0.9)):
            bands[name].append(round(values[int(q * (len(values) - 1))]))

    dates = [(today + timedelta(days=i + 1)).isoformat() for i in range(days)]
    return {
        "account_id": account_id,
        "horizon_days": days,
        "starting_balance_paise": start,
        "dates": dates,
        **bands,
        # First day on which the median balance goes below zero.
        "shortage_date": next((d for d, v in zip(dates, bands["p50"]) if v < 0), None),
    }


def publish(account_id: str, days: int = 30) -> None:
    result = forecast(account_id, days)
    append_event(
        {
            "type": "forecast.updated",
            "account_id": account_id,
            "payload": {k: result[k] for k in ("horizon_days", "p10", "p50", "p90", "shortage_date")},
        }
    )
