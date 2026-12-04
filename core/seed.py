"""Load build_seed() data into the database.

Person 3's POST /demo/reset should call reset_database() and then clear the
family tables.

Shape read from build_seed():
    accounts:     account_id, opening_balance_paise
    transactions: account_id, direction, amount_paise, merchant, occurred_at,
                  optional counterparty_account_id, description, category
    invoices:     id, amount_paise, due_date, status, optional account_id
"""

import uuid
from datetime import datetime, timedelta

from . import config, db, integrations, ledger, payments
from .events import append_event, now


def prepare() -> None:
    """Create core's tables and those of the other modules."""
    db.init_schema()
    integrations.init_modules()


def reset_database(seed: int = 42) -> None:
    """Clear all tables and load the seed. seq keeps increasing."""
    with db.tx() as conn:
        # Lift the append-only guard for this transaction only, then restore it.
        [guard] = conn.execute(
            "SELECT sql FROM sqlite_master WHERE name = 'events_no_delete'"
        ).fetchall()
        conn.execute("DROP TRIGGER events_no_delete")
        for table in ("ledger_entries", "events", "payments", "forecast_invoices"):
            conn.execute(f"DELETE FROM {table}")
        conn.execute(guard["sql"])
        # Written first, so a connected client reloads before seeing the seed.
        append_event({"type": "demo.reset"})
        load_seed(seed)
    payments.disarm_failure()


def seed_if_empty() -> bool:
    with db.tx() as conn:
        if conn.execute("SELECT 1 FROM events LIMIT 1").fetchall():
            integrations.fill_empty_modules(integrations.build_seed())
            return False
        load_seed()
    return True


def load_seed(seed: int = 42) -> None:
    data = integrations.build_seed(seed)
    history = sorted(data["transactions"], key=lambda t: str(t["occurred_at"]))
    first = datetime.fromisoformat(str(history[0]["occurred_at"])) if history else now()
    openings = [
        {
            "account_id": a.get("account_id") or a["id"],
            "direction": "credit",
            "amount_paise": a["opening_balance_paise"],
            "merchant": "Opening balance",
            "category": "opening_balance",
            "occurred_at": (first - timedelta(days=1)).isoformat(),
        }
        for a in data["accounts"]
        if a.get("opening_balance_paise")
    ]

    with db.tx() as conn:
        for index, item in enumerate(openings + history):
            _post_history(conn, index, item)
        for invoice in data.get("invoices", []):
            conn.execute(
                "INSERT INTO forecast_invoices "
                "(id, account_id, amount_paise, due_date, status, kind) "
                "VALUES (?, ?, ?, ?, ?, ?)",
                (
                    invoice["id"],
                    invoice.get("account_id") or "acc_business_01",
                    invoice["amount_paise"],
                    str(invoice["due_date"])[:10],
                    invoice["status"],
                    invoice.get("kind") or "receivable",
                ),
            )
        integrations.load_modules(data)


def _post_history(conn, index: int, item: dict) -> None:
    """Past transactions are facts: no limits, approvals or anomaly checks."""
    account_id = item["account_id"]
    if account_id not in config.ACCOUNTS:
        raise ValueError(f"seed uses unknown account {account_id!r}")
    counterparty = item.get("counterparty_account_id") or config.EXT_WORLD
    category = item.get("category") or integrations.categorize(
        item["merchant"], item.get("description", ""), item["amount_paise"], item["direction"]
    )["category"]
    key = f"seed:{index}"
    request_event_id = str(uuid.uuid4())
    event = append_event(
        {
            "type": "txn.created",
            "idempotency_key": f"{key}:txn.created",
            "account_id": account_id,
            "counterparty_account_id": counterparty,
            "direction": item["direction"],
            "amount_paise": item["amount_paise"],
            "occurred_at": item["occurred_at"],
            "source": "sandbox",
            "payload": {
                "request_event_id": request_event_id,
                "merchant": item["merchant"],
                "category": category,
            },
        }
    )
    conn.execute(
        "INSERT INTO payments (request_event_id, idempotency_key, account_id, "
        "counterparty_account_id, direction, amount_paise, merchant, description, source, "
        "occurred_at, category, status) "
        "VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'sandbox', ?, ?, 'posted')",
        (
            request_event_id,
            key,
            account_id,
            counterparty,
            item["direction"],
            item["amount_paise"],
            item["merchant"],
            item.get("description", ""),
            event["occurred_at"],
            category,
        ),
    )
    ledger.post(event, request_event_id)
