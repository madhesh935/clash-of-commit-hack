-- Money is integer paise; the typeof() checks stop SQLite from storing a float.

-- Append-only event store. AUTOINCREMENT: a seq is never reused.
CREATE TABLE IF NOT EXISTS events (
    seq                     INTEGER PRIMARY KEY AUTOINCREMENT,
    event_id                TEXT NOT NULL UNIQUE,
    idempotency_key         TEXT NOT NULL UNIQUE,
    type                    TEXT NOT NULL,
    account_id              TEXT,
    account_type            TEXT,
    counterparty_account_id TEXT,
    direction               TEXT CHECK (direction IN ('debit', 'credit')),
    amount_paise            INTEGER CHECK (
        amount_paise IS NULL OR (typeof(amount_paise) = 'integer' AND amount_paise > 0)
    ),
    currency                TEXT NOT NULL DEFAULT 'INR',
    occurred_at             TEXT NOT NULL,
    source                  TEXT NOT NULL CHECK (source IN ('sandbox', 'user')),
    payload                 TEXT NOT NULL DEFAULT '{}' CHECK (json_valid(payload))
);
CREATE INDEX IF NOT EXISTS events_type_idx ON events (type, account_id);
-- 30-day flows and date-range reads filter on time
CREATE INDEX IF NOT EXISTS events_occurred_idx ON events (occurred_at);
CREATE INDEX IF NOT EXISTS events_request_idx
    ON events (json_extract(payload, '$.request_event_id'));

CREATE TRIGGER IF NOT EXISTS events_no_update BEFORE UPDATE ON events
BEGIN
    SELECT RAISE(ABORT, 'events are append-only');
END;

-- Only seed.reset_database() lifts this one, to clear the demo.
CREATE TRIGGER IF NOT EXISTS events_no_delete BEFORE DELETE ON events
BEGIN
    SELECT RAISE(ABORT, 'events are append-only');
END;

-- Processing state of each payment, used for idempotency and restart recovery.
CREATE TABLE IF NOT EXISTS payments (
    request_event_id        TEXT PRIMARY KEY,
    idempotency_key         TEXT NOT NULL UNIQUE,
    account_id              TEXT NOT NULL,
    counterparty_account_id TEXT NOT NULL,
    direction               TEXT NOT NULL CHECK (direction IN ('debit', 'credit')),
    amount_paise            INTEGER NOT NULL
        CHECK (typeof(amount_paise) = 'integer' AND amount_paise > 0),
    merchant                TEXT NOT NULL,
    description             TEXT NOT NULL DEFAULT '',
    source                  TEXT NOT NULL,
    occurred_at             TEXT NOT NULL,
    category                TEXT,
    status                  TEXT NOT NULL
        CHECK (status IN ('requested', 'held', 'approved', 'posted', 'failed')),
    failure_reason          TEXT
);
CREATE INDEX IF NOT EXISTS payments_status_idx ON payments (status);
CREATE INDEX IF NOT EXISTS payments_account_idx ON payments (account_id, occurred_at);

-- Copy of the seeded invoices, so the forecast can expect their money.
-- Person 4 owns invoice records; later changes arrive as invoice.updated events.
CREATE TABLE IF NOT EXISTS forecast_invoices (
    id           TEXT PRIMARY KEY,
    account_id   TEXT NOT NULL,
    amount_paise INTEGER NOT NULL,
    due_date     TEXT NOT NULL,
    status       TEXT NOT NULL,
    -- receivable: money coming in.  payable: a bill we still have to pay.
    kind         TEXT NOT NULL DEFAULT 'receivable'
);

-- Double-entry ledger: every posted payment writes two entries that sum to zero.
CREATE TABLE IF NOT EXISTS ledger_entries (
    id               INTEGER PRIMARY KEY AUTOINCREMENT,
    event_seq        INTEGER NOT NULL REFERENCES events (seq),
    request_event_id TEXT NOT NULL,
    account_id       TEXT NOT NULL,
    -- signed: positive adds money to the account
    amount_paise     INTEGER NOT NULL CHECK (typeof(amount_paise) = 'integer'),
    UNIQUE (request_event_id, account_id)
);
-- Covering index: balances are summed from the index alone, without reading rows.
DROP INDEX IF EXISTS ledger_account_idx;
CREATE INDEX IF NOT EXISTS ledger_account_amount_idx ON ledger_entries (account_id, amount_paise);
CREATE INDEX IF NOT EXISTS ledger_event_idx ON ledger_entries (event_seq);
