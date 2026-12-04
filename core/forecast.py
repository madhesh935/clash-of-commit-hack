"""Monte Carlo cash-flow forecast.

Each simulated day replays one random day (money in, money out) from the last
90 days of history. Unpaid invoices arrive on their due date, unpaid bills
leave on theirs; overdue ones are assumed to settle in a week. The random seed
is fixed, so the same data gives the same answer, and scenarios differ only
because of the slider values.
"""

import json
import random
from datetime import date, timedelta

from . import config, db, ledger
from .events import SQL_LOCAL, append_event
from .events import today as local_today

SIMULATIONS = 500
SEED = 42
HISTORY_DAYS = 90
OVERDUE_ARRIVAL_DAYS = 7


def daily_history(account_id: str, today: date) -> list[tuple[int, int]]:
    """(money in, money out) for each past day, including quiet days."""
    start = today - timedelta(days=HISTORY_DAYS)
    with db.tx(write=False) as conn:
        rows = conn.execute(
            f"SELECT date(e.occurred_at, '{SQL_LOCAL}') AS day, "
            "  COALESCE(SUM(l.amount_paise) FILTER (WHERE l.amount_paise > 0), 0) AS money_in, "
            "  COALESCE(-SUM(l.amount_paise) FILTER (WHERE l.amount_paise < 0), 0) AS money_out "
            "FROM ledger_entries l JOIN events e ON e.seq = l.event_seq "
            "JOIN payments p ON p.request_event_id = l.request_event_id "
            "WHERE l.account_id = ? AND p.category IS NOT 'opening_balance' "
            f"  AND date(e.occurred_at, '{SQL_LOCAL}') >= ? "
            f"  AND date(e.occurred_at, '{SQL_LOCAL}') < ? "
            "GROUP BY 1",
            (account_id, start.isoformat(), today.isoformat()),
        ).fetchall()
    if not rows:
        return [(0, 0)]
    by_day = {date.fromisoformat(r["day"]): (r["money_in"], r["money_out"]) for r in rows}
    first = min(by_day)
    return [by_day.get(first + timedelta(days=i), (0, 0)) for i in range((today - first).days)]


def pending_invoices(account_id: str) -> list[dict]:
    """Unsettled invoices and bills, updated by the latest invoice.updated event.

    One with a posted ``invoice:<id>:...`` payment is settled, even if the
    process stopped before its invoice.updated event was written.
    """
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
        paid = {
            r["idempotency_key"].split(":")[1]
            for r in conn.execute(
                "SELECT idempotency_key FROM payments "
                "WHERE status = 'posted' AND idempotency_key LIKE 'invoice:%'"
            ).fetchall()
        }
    for row in updates:
        change = json.loads(row["payload"])
        invoice = invoices.get(change.get("id"))
        if invoice:
            invoice["status"] = change.get("status", invoice["status"])
            if change.get("due_date"):
                invoice["due_date"] = date.fromisoformat(change["due_date"][:10])
    return [
        i
        for i in invoices.values()
        if i["status"] not in ("paid", "cancelled") and i["id"] not in paid
    ]


def forecast(
    account_id: str,
    days: int = 30,
    income_change_pct: float = 0,
    expense_change_pct: float = 0,
    invoice_delay_days: int = 0,
    one_off_expense_paise: int = 0,
    monthly_investment_paise: int = 0,
) -> dict:
    today = local_today()
    with db.tx(write=False):
        history = daily_history(account_id, today)
        start = ledger.balance(account_id)
        invoices = pending_invoices(account_id)

    scheduled = [0] * days
    for invoice in invoices:
        until_due = (invoice["due_date"] - today).days
        settles = until_due if until_due > 0 else OVERDUE_ARRIVAL_DAYS
        sign = 1
        if invoice["kind"] == "payable":
            sign = -1
        else:  # only customers can be late with money owed to us
            settles += invoice_delay_days
        if 1 <= settles <= days:
            scheduled[settles - 1] += sign * invoice["amount_paise"]

    income = 1 + income_change_pct / 100
    expense = 1 + expense_change_pct / 100
    invested_per_day = monthly_investment_paise / 30
    floor = config.SHORTAGE_FLOOR.get(config.account_type(account_id), 0)
    rng = random.Random(SEED)
    outcomes: list[list[float]] = [[] for _ in range(days)]
    short_runs = 0
    for _ in range(SIMULATIONS):
        balance = start - one_off_expense_paise
        short = False
        for day in range(days):
            money_in, money_out = history[rng.randrange(len(history))]
            balance += money_in * income - money_out * expense + scheduled[day] - invested_per_day
            outcomes[day].append(balance)
            short = short or balance < floor
        short_runs += short

    bands = {"p10": [], "p50": [], "p90": []}
    for values in outcomes:
        values.sort()
        for name, q in (("p10", 0.1), ("p50", 0.5), ("p90", 0.9)):
            bands[name].append(round(values[int(q * (len(values) - 1))]))

    dates = [(today + timedelta(days=i + 1)).isoformat() for i in range(days)]

    def first_below(band: str):
        return next((d for d, v in zip(dates, bands[band]) if v < floor), None)

    probability = round(short_runs / SIMULATIONS, 3)
    return {
        "account_id": account_id,
        "horizon_days": days,
        "starting_balance_paise": start,
        "dates": dates,
        **bands,
        "floor_paise": floor,
        # First day the median (or the pessimistic) balance is below the floor.
        "shortage_date": first_below("p50"),
        "early_warning_date": first_below("p10"),
        # Share of simulations that dip below the floor at any point.
        "shortage_probability": probability,
        "trace": {
            "agent": "forecasting",
            "confidence": round(max(probability, 1 - probability), 3),
            "steps": [
                {"rule": "history", "result": f"{len(history)} past days sampled", "score": 1},
                {"rule": "invoices", "result": f"{len(invoices)} open invoices and bills", "score": 1},
                {"rule": "monte_carlo", "result": f"{SIMULATIONS} runs, seed {SEED}", "score": 1},
                {"rule": "shortage", "result": f"{short_runs} runs fell below the floor", "score": probability},
            ],
        },
    }


def publish(account_id: str, days: int = 30) -> None:
    result = forecast(account_id, days)
    keys = (
        "horizon_days",
        "p10",
        "p50",
        "p90",
        "shortage_date",
        "shortage_probability",
        "trace",
    )
    append_event(
        {
            "type": "forecast.updated",
            "account_id": account_id,
            "payload": {k: result[k] for k in keys},
        }
    )
