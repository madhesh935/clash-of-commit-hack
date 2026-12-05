"""SQLite connections and transactions.

Use ``with db.tx() as conn:`` for every database access. Nested calls reuse the
caller's connection, so work done by check_spend() or create_approval() commits
or rolls back together with the payment that triggered it.

Writing transactions start with BEGIN IMMEDIATE, which allows one writer at a
time. That keeps ``seq`` in commit order (a WebSocket reader can never skip a
late-committing event) and prevents two payments from spending the same balance.
WAL mode lets readers carry on while a payment is being written.

Rows are dicts. Timestamps are UTC ISO-8601 text (see timestamp()) and JSON
columns are text.
"""

import logging
import sqlite3
from collections.abc import Callable
from contextlib import contextmanager
from contextvars import ContextVar
from datetime import datetime, timezone
from pathlib import Path

from . import config

BUSY_TIMEOUT_SECONDS = 30
_current: ContextVar = ContextVar("finnexus_tx", default=None)  # (connection, writable)
_commit_hooks: list[Callable[[], None]] = []
log = logging.getLogger("finnexus.db")


def on_commit(hook: Callable[[], None]) -> None:
    """Call hook after every committed write transaction (used to wake WebSocket streams)."""
    _commit_hooks.append(hook)


def _committed() -> None:
    for hook in _commit_hooks:
        try:
            hook()
        except Exception:  # a listener must never turn a committed write into an error
            log.exception("commit hook failed")


def _dict_row(cursor, row) -> dict:
    return {column[0]: value for column, value in zip(cursor.description, row)}


def _connect() -> sqlite3.Connection:
    # isolation_level=None: transactions are started and ended explicitly below.
    conn = sqlite3.connect(
        config.database_path(), timeout=BUSY_TIMEOUT_SECONDS, isolation_level=None
    )
    conn.row_factory = _dict_row
    conn.execute("PRAGMA foreign_keys = ON")
    return conn


def in_tx() -> bool:
    return _current.get() is not None


@contextmanager
def tx(write: bool = True):
    current = _current.get()
    if current is not None:
        conn, writable = current
        if write and not writable:
            raise RuntimeError("cannot write inside a read-only db.tx(write=False)")
        conn.execute("SAVEPOINT nested")
        try:
            yield conn
        except BaseException:
            conn.execute("ROLLBACK TO nested")
            conn.execute("RELEASE nested")
            raise
        conn.execute("RELEASE nested")
        return

    conn = _connect()
    try:
        conn.execute("BEGIN IMMEDIATE" if write else "BEGIN")
        token = _current.set((conn, write))
        try:
            yield conn
            conn.execute("COMMIT")
        finally:
            _current.reset(token)
    finally:
        conn.close()  # rolls back anything not committed
    if write:
        _committed()


def timestamp(value: datetime | str) -> str:
    """UTC text with a fixed width, so that text order is time order."""
    if isinstance(value, str):
        value = datetime.fromisoformat(value)
    if value.tzinfo is None:
        value = value.replace(tzinfo=timezone.utc)
    return value.astimezone(timezone.utc).isoformat(timespec="microseconds")


def init_schema() -> None:
    Path(config.database_path()).parent.mkdir(parents=True, exist_ok=True)
    sql = (Path(__file__).parent / "schema.sql").read_text(encoding="utf-8")
    conn = _connect()
    try:
        conn.execute("PRAGMA journal_mode = WAL")
        conn.executescript(sql)
        _migrate(conn)
    finally:
        conn.close()


def _migrate(conn: sqlite3.Connection) -> None:
    """Columns added after a database may already have been created."""
    columns = {r["name"] for r in conn.execute("PRAGMA table_info(forecast_invoices)")}
    if "kind" not in columns:
        conn.execute(
            "ALTER TABLE forecast_invoices ADD COLUMN kind TEXT NOT NULL DEFAULT 'receivable'"
        )
