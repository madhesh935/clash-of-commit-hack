"""Insight cards: fixed templates filled with the user's real numbers."""

import hashlib
from datetime import timedelta

from core import append_event, config, db, forecast
from core.events import now

from . import records
from .rules import CATEGORIES


def _rupees(paise: int) -> str:
    return f"₹{round(paise / 100):,}"


def _card(ident, account_id, severity, title, message, *steps, related=()):
    return {
        "id": ident,
        "account_id": account_id,
        "severity": severity,  # info | warning | critical
        "title": title,
        "message": message,
        "related_event_ids": list(related),
        "trace": {
            "agent": "narrator",
            "confidence": 1,
            "steps": [{"rule": rule, "result": result, "score": 1} for rule, result in steps],
        },
    }


def _spend(account_id: str, start_days: int, end_days: int) -> dict[str, int]:
    """Spending by category between ``start_days`` and ``end_days`` ago."""
    with db.tx(write=False) as conn:
        rows = conn.execute(
            "SELECT category, SUM(amount_paise) AS s FROM payments WHERE account_id = ? "
            "AND direction = 'debit' AND status = 'posted' AND counterparty_account_id = 'ext_world' "
            "AND occurred_at >= ? AND occurred_at < ? GROUP BY category",
            (
                account_id,
                db.timestamp(now() - timedelta(days=start_days)),
                db.timestamp(now() - timedelta(days=end_days)),
            ),
        ).fetchall()
    return {r["category"]: r["s"] for r in rows}


def _shortage(account_id: str, name: str) -> list[dict]:
    result = forecast.forecast(account_id, 30)
    if not result["shortage_date"]:
        return []
    return [
        _card(
            f"shortage:{account_id}",
            account_id,
            "critical",
            f"{name} cash may run short",
            f"The balance is likely to fall below {_rupees(result['floor_paise'])} around "
            f"{result['shortage_date']}. Chance within 30 days: {result['shortage_probability']:.0%}.",
            ("forecast", "30-day Monte Carlo"),
        )
    ]


def _business(account_id: str) -> list[dict]:
    cards = _shortage(account_id, "Shop")
    overdue = [i for i in records.invoices() if i["status"] == "overdue"]
    for kind, title, verb in (
        ("receivable", "Customers are late paying", "is overdue to you"),
        ("payable", "Supplier bill overdue", "is overdue to suppliers"),
    ):
        late = [i for i in overdue if i["kind"] == kind]
        if late:
            total = sum(i["amount_paise"] for i in late)
            oldest = max(late, key=lambda i: i["days_overdue"])
            cards.append(
                _card(
                    f"overdue:{kind}",
                    account_id,
                    "warning",
                    title,
                    f"{_rupees(total)} {verb}. Oldest: {oldest['party']}, "
                    f"{oldest['days_overdue']} days ({oldest['number']}).",
                    ("invoices", f"{len(late)} overdue"),
                )
            )
    low = [i for i in records.inventory() if i["status"] != "healthy"]
    if low:
        cost = sum((i["reorder_level"] * 2 - i["qty"]) * i["unit_cost_paise"] for i in low)
        cards.append(
            _card(
                "stock:low",
                account_id,
                "warning",
                f"{len(low)} items need restocking",
                f"{', '.join(i['name'] for i in low[:2])} are low. Restocking to twice the "
                f"reorder level would cost about {_rupees(cost)}.",
                ("inventory", f"{len(low)} at or below reorder level"),
            )
        )
    return cards


def _spending(account_id: str, name: str) -> list[dict]:
    current, previous = _spend(account_id, 30, -1), _spend(account_id, 60, 30)
    rises = [
        (current[c] / previous[c] - 1, c)
        for c in current
        if previous.get(c, 0) >= 50_000 and current[c] > previous[c] * 1.15
    ]
    if not rises:
        return []
    change, category = max(rises)
    label = CATEGORIES.get(category, category)
    return [
        _card(
            f"trend:{account_id}:{category}",
            account_id,
            "info",
            f"{label} spending is up",
            f"{name}: {label} is {change:.0%} higher than the previous 30 days "
            f"({_rupees(current[category])} vs {_rupees(previous[category])}).",
            ("window", "last 30 days against the 30 before"),
        )
    ]


def _budgets(account_id: str) -> list[dict]:
    spent = _spend(account_id, 30, -1)
    with db.tx(write=False) as conn:
        # The family module owns budgets and may not be installed.
        exists = conn.execute("SELECT 1 FROM sqlite_master WHERE name = 'fam_budgets'").fetchone()
        rows = (
            conn.execute("SELECT * FROM fam_budgets WHERE account_id = ?", (account_id,)).fetchall()
            if exists
            else []
        )
    return [
        _card(
            f"budget:{account_id}:{b['category']}",
            account_id,
            "warning",
            f"{CATEGORIES.get(b['category'], b['category'])} budget exceeded",
            f"Spent {_rupees(spent[b['category']])} against a limit of {_rupees(b['limit_paise'])}.",
            ("budget", "last 30 days"),
        )
        for b in rows
        if spent.get(b["category"], 0) > b["limit_paise"]
    ]


def _anomalies(account_id: str) -> list[dict]:
    since = db.timestamp(now() - timedelta(days=1))
    with db.tx(write=False) as conn:
        rows = conn.execute(
            "SELECT event_id FROM events WHERE type = 'anomaly.flagged' AND account_id = ? "
            "AND occurred_at >= ? ORDER BY seq DESC",
            (account_id, since),
        ).fetchall()
    if not rows:
        return []
    return [
        _card(
            f"anomaly:{account_id}",
            account_id,
            "warning",
            "Payments to check",
            f"{len(rows)} payment warning(s) in the last 24 hours. Review them before they repeat.",
            ("anomaly_rules", "flags in the last day"),
            related=[r["event_id"] for r in rows[:5]],
        )
    ]


def compute(account_ids: list[str]) -> list[dict]:
    cards: list[dict] = []
    for account_id in account_ids:
        if account_id == records.SHOP:
            cards += _business(account_id)
        elif account_id == "acc_personal_01":
            cards += _shortage(account_id, "Personal") + _spending(account_id, "Personal")
        elif account_id == "acc_parent_01":
            cards += _spending(account_id, "Household")
        cards += _budgets(account_id) + _anomalies(account_id)
    order = {"critical": 0, "warning": 1, "info": 2}
    return sorted(cards, key=lambda c: order[c["severity"]])


def publish() -> None:
    """Announce insights that are new or have changed."""
    for card in compute(list(config.ACCOUNTS)):
        digest = hashlib.sha1(card["message"].encode()).hexdigest()[:12]
        append_event(
            {
                "type": "insight.created",
                "idempotency_key": f"insight:{card['id']}:{digest}",
                "account_id": card["account_id"],
                "payload": {
                    k: card[k]
                    for k in ("title", "message", "severity", "related_event_ids", "trace")
                },
            }
        )
