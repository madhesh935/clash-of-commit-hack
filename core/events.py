"""The append-only event store."""

import json
import uuid
from datetime import date, datetime, timedelta, timezone

from . import config, db

FIELDS = (
    "event_id",
    "idempotency_key",
    "type",
    "account_id",
    "account_type",
    "counterparty_account_id",
    "direction",
    "amount_paise",
    "currency",
    "occurred_at",
    "source",
    "payload",
)


# The household and the shop keep their books in India time.
LOCAL = timezone(timedelta(hours=5, minutes=30))
SQL_LOCAL = "+330 minutes"


def now() -> datetime:
    return datetime.now(timezone.utc)


def today() -> date:
    return now().astimezone(LOCAL).date()


def to_event(row: dict) -> dict:
    """Database row -> the shared event shape."""
    event = {"seq": row["seq"]}
    for field in FIELDS:
        event[field] = row[field]
    event["payload"] = json.loads(row["payload"])
    return event


def append_event(event: dict) -> dict:
    """Store an event and return it with its seq.

    Only ``type`` is required, plus ``account_id`` for anything about an account.
    Appending an ``idempotency_key`` that already exists stores nothing and
    returns the original event.
    """
    if not event.get("type"):
        raise ValueError("event needs a type")
    amount = event.get("amount_paise")
    if amount is not None and (type(amount) is not int or amount <= 0):
        raise ValueError("amount_paise must be a positive integer (paise)")

    event_id = event.get("event_id") or str(uuid.uuid4())
    account_id = event.get("account_id")
    values = {
        "event_id": event_id,
        "idempotency_key": event.get("idempotency_key") or f"{event_id}:{event['type']}",
        "type": event["type"],
        "account_id": account_id,
        "account_type": event.get("account_type") or config.account_type(account_id),
        "counterparty_account_id": event.get("counterparty_account_id"),
        "direction": event.get("direction"),
        "amount_paise": amount,
        "currency": event.get("currency") or "INR",
        "occurred_at": db.timestamp(event.get("occurred_at") or now()),
        "source": event.get("source") or "sandbox",
        "payload": json.dumps(event.get("payload") or {}),
    }
    columns = ", ".join(FIELDS)
    marks = ", ".join(f":{f}" for f in FIELDS)
    with db.tx() as conn:
        # fetchall() finishes the statement, which SQLite needs before COMMIT.
        rows = conn.execute(
            f"INSERT INTO events ({columns}) VALUES ({marks}) "
            "ON CONFLICT (idempotency_key) DO NOTHING RETURNING *",
            values,
        ).fetchall()
        if not rows:
            rows = conn.execute(
                "SELECT * FROM events WHERE idempotency_key = ?",
                (values["idempotency_key"],),
            ).fetchall()
    return to_event(rows[0])


def events_after(
    after_seq: int = 0, account_ids: list[str] | None = None, limit: int = 500
) -> list[dict]:
    """Events with seq > after_seq, oldest first. account_ids=None means all."""
    sql = "SELECT * FROM events WHERE seq > ?"
    params: list = [after_seq]
    if account_ids is not None:
        sql += (
            " AND (account_id IS NULL"
            " OR account_id IN (SELECT value FROM json_each(?))"
            " OR counterparty_account_id IN (SELECT value FROM json_each(?)))"
        )
        params += [json.dumps(account_ids)] * 2
    sql += " ORDER BY seq LIMIT ?"
    params.append(limit)
    with db.tx(write=False) as conn:
        return [to_event(r) for r in conn.execute(sql, params).fetchall()]


def last_seq() -> int:
    with db.tx(write=False) as conn:
        return conn.execute("SELECT COALESCE(MAX(seq), 0) AS s FROM events").fetchone()["s"]


def recent_events(account_ids: list[str], limit: int = 300) -> list[dict]:
    """The newest events these accounts may see, oldest first."""
    ids = json.dumps(account_ids)
    with db.tx(write=False) as conn:
        rows = conn.execute(
            "SELECT * FROM events WHERE (account_id IS NULL "
            " OR account_id IN (SELECT value FROM json_each(?)) "
            " OR counterparty_account_id IN (SELECT value FROM json_each(?))) "
            "ORDER BY seq DESC LIMIT ?",
            (ids, ids, limit),
        ).fetchall()
    return [to_event(r) for r in reversed(rows)]
