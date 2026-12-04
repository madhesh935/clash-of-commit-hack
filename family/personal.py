"""The owner's own records: wealth, loans, subscriptions, journal, saved
scenarios, profile, and what has been reviewed or read.

None of these move money, so none of them are ledger events.
"""

import json
import uuid
from datetime import timedelta
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field, StrictInt

from core import db
from core.auth import User, require_account, require_owner
from core.events import now, today

router = APIRouter()

_SCHEMA = (
    """CREATE TABLE IF NOT EXISTS pf_investments (
        id TEXT PRIMARY KEY, name TEXT NOT NULL, category TEXT NOT NULL,
        asset_class TEXT NOT NULL, invested_paise INTEGER NOT NULL,
        current_value_paise INTEGER NOT NULL, monthly_sip_paise INTEGER NOT NULL,
        cagr_pct REAL NOT NULL, overlap_tags TEXT NOT NULL)""",
    """CREATE TABLE IF NOT EXISTS pf_loans (
        id TEXT PRIMARY KEY, name TEXT NOT NULL, lender TEXT NOT NULL, type TEXT NOT NULL,
        principal_total_paise INTEGER NOT NULL, outstanding_principal_paise INTEGER NOT NULL,
        interest_rate_pct REAL NOT NULL, emi_paise INTEGER NOT NULL,
        remaining_months INTEGER NOT NULL)""",
    """CREATE TABLE IF NOT EXISTS pf_subscriptions (
        id TEXT PRIMARY KEY, name TEXT NOT NULL, category TEXT NOT NULL,
        amount_paise INTEGER NOT NULL, billing_cycle TEXT NOT NULL,
        next_renewal_date TEXT NOT NULL, account_id TEXT NOT NULL, status TEXT NOT NULL)""",
    """CREATE TABLE IF NOT EXISTS pf_journal (
        id TEXT PRIMARY KEY, date TEXT NOT NULL, title TEXT NOT NULL, note TEXT NOT NULL,
        mood_label TEXT NOT NULL, milestone_tag TEXT, saved_paise INTEGER,
        created_at TEXT NOT NULL)""",
    """CREATE TABLE IF NOT EXISTS pf_scenarios (
        id TEXT PRIMARY KEY, created_at TEXT NOT NULL, body TEXT NOT NULL)""",
    "CREATE TABLE IF NOT EXISTS pf_profile (user_id TEXT PRIMARY KEY, body TEXT NOT NULL)",
    """CREATE TABLE IF NOT EXISTS pf_reviews (
        event_id TEXT PRIMARY KEY, status TEXT NOT NULL, notes TEXT NOT NULL)""",
    """CREATE TABLE IF NOT EXISTS pf_read (
        user_id TEXT NOT NULL, notification_id TEXT NOT NULL,
        PRIMARY KEY (user_id, notification_id))""",
)
_TABLES = (
    "pf_investments", "pf_loans", "pf_subscriptions", "pf_journal",
    "pf_scenarios", "pf_profile", "pf_reviews", "pf_read",
)

# id, name, category, asset class, invested, value (rupees), monthly SIP, CAGR, holdings
_LARGE = "Large Cap Nifty 50"
_INVESTMENTS = [
    ("inv_mf_1", "Nifty 50 Index Direct Growth", "SIPs", "Equity", 320000, 415000, 15000, 14.6, [_LARGE, "HDFC Bank", "Reliance", "ICICI Bank"]),
    ("inv_mf_2", "Parag Parikh Flexi Cap Direct", "Mutual Funds", "Equity", 240000, 318000, 10000, 16.2, [_LARGE, "HDFC Bank", "ICICI Bank", "ITC"]),
    ("inv_mf_3", "Mirae Asset Large Cap Fund", "Mutual Funds", "Equity", 110000, 134000, 5000, 12.9, [_LARGE, "HDFC Bank", "Reliance", "Infosys"]),
    ("inv_eq_1", "Direct NSE Bluechip Basket", "Equities", "Equity", 90000, 112000, 0, 15.1, ["TCS", "Infosys", "HDFC Bank"]),
    ("inv_epf_1", "Employee Provident Fund (EPF)", "EPF", "Debt", 115000, 136000, 0, 8.25, []),
    ("inv_fd_1", "HDFC 7.4% Corporate Ladder FD", "Fixed Deposits", "Debt", 50000, 55000, 0, 7.4, []),
    ("inv_gold_1", "Sovereign Gold Bonds (SGB Tranche)", "Gold", "Gold", 35000, 48000, 0, 11.8, []),
    ("inv_debt_1", "RBI Floating Rate Savings Bond", "Debt Instruments", "Debt", 20000, 22000, 0, 8.05, []),
    ("inv_cash_1", "Liquid Arbitrage Sweep Fund", "Cash", "Cash", 9500, 10000, 0, 6.4, []),
]
# id, name, lender, type, principal, outstanding (rupees), rate, EMI, months left
_LOANS = [
    ("loan_1", "Bengaluru Residence Home Loan", "HDFC Home Finance", "Home Loan", 4500000, 3180000, 8.55, 38400, 132),
    ("loan_2", "Working Capital Equipment Term Loan", "Axis SME Credit", "Business Term Loan", 800000, 420000, 10.75, 19600, 24),
]
# id, name, category, amount (paise), cycle, days until renewal, account, status
_SUBSCRIPTIONS = [
    ("sub_1", "Netflix Ultra HD Family", "Entertainment", 64900, "monthly", 9, "acc_personal_01", "active"),
    ("sub_2", "Spotify Family Duo", "Entertainment", 17900, "monthly", 14, "acc_personal_01", "active"),
    ("sub_3", "Amazon Prime Annual", "Shopping", 149900, "annual", 65, "acc_personal_01", "reminder_set"),
    ("sub_4", "Zoho Books Business", "Software", 299900, "monthly", 5, "acc_business_01", "active"),
    ("sub_5", "Cult.fit Elite Pass", "Health & Fitness", 149000, "monthly", 17, "acc_personal_01", "cancellation_pending"),
]
# id, days ago, title, note, mood, tag, saved (paise)
_JOURNAL = [
    ("jrn_1", 1, "Steady progress on Emergency Reserve", "Set money aside right after the salary credit, before discretionary spends.", "Focused & Steady", "Emergency Reserve", 2_500_000),
    ("jrn_2", 7, "Reviewed family streaming subscriptions", "Paused the fitness pass renewal and set a reminder for the annual Prime renewal.", "Organized", "Subscription Audit", 149_000),
]
_PROFILE = {
    "name": "Arjun Sharma",
    "email": "arjun.sharma@finnexus.in",
    "phone": "+91 98401 23456",
    "preferred_language": "English",
}


def init_schema() -> None:
    with db.tx() as conn:
        for statement in _SCHEMA:
            conn.execute(statement)
        # A database made before these tables existed gets them filled in place.
        if not conn.execute("SELECT 1 FROM pf_investments LIMIT 1").fetchall():
            load_seed()


def load_seed() -> None:
    day = today()
    with db.tx() as conn:
        for table in _TABLES:
            conn.execute(f"DELETE FROM {table}")
        for ident, name, category, asset, invested, value, sip, cagr, tags in _INVESTMENTS:
            conn.execute(
                "INSERT INTO pf_investments VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
                (ident, name, category, asset, invested * 100, value * 100, sip * 100, cagr, json.dumps(tags)),
            )
        for ident, name, lender, kind, principal, owed, rate, emi, months in _LOANS:
            conn.execute(
                "INSERT INTO pf_loans VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
                (ident, name, lender, kind, principal * 100, owed * 100, rate, emi * 100, months),
            )
        for ident, name, category, amount, cycle, days, account, status in _SUBSCRIPTIONS:
            conn.execute(
                "INSERT INTO pf_subscriptions VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
                (ident, name, category, amount, cycle, (day + timedelta(days=days)).isoformat(), account, status),
            )
        for ident, ago, title, note, mood, tag, saved in _JOURNAL:
            written = day - timedelta(days=ago)
            conn.execute(
                "INSERT INTO pf_journal VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
                (ident, written.isoformat(), title, note, mood, tag, saved, written.isoformat()),
            )
        conn.execute("INSERT INTO pf_profile VALUES ('user_owner', ?)", (json.dumps(_PROFILE),))


def _rows(sql: str, args: tuple = ()) -> list[dict]:
    with db.tx(write=False) as conn:
        return conn.execute(sql, args).fetchall()


def investments() -> list[dict]:
    rows = _rows("SELECT * FROM pf_investments ORDER BY current_value_paise DESC")
    for row in rows:
        row["overlap_tags"] = json.loads(row["overlap_tags"])
    return rows


@router.get("/investments")
def get_investments(user: User = Depends(require_owner)):
    return investments()


def loans() -> list[dict]:
    return _rows("SELECT * FROM pf_loans ORDER BY outstanding_principal_paise DESC")


@router.get("/loans")
def get_loans(user: User = Depends(require_owner)):
    return loans()


# --- subscriptions -----------------------------------------------------------------


class SubscriptionChange(BaseModel):
    status: Literal["active", "reminder_set", "cancellation_pending", "cancelled"]


def subscriptions() -> list[dict]:
    return _rows("SELECT * FROM pf_subscriptions ORDER BY next_renewal_date")


@router.get("/subscriptions")
def get_subscriptions(user: User = Depends(require_owner)):
    return subscriptions()


@router.put("/subscriptions/{subscription_id}")
def set_subscription(subscription_id: str, body: SubscriptionChange, user: User = Depends(require_owner)):
    """Tracks what the owner intends to do. Nothing is cancelled with a provider."""
    with db.tx() as conn:
        row = conn.execute("SELECT * FROM pf_subscriptions WHERE id = ?", (subscription_id,)).fetchone()
        if row is None:
            raise HTTPException(404, "unknown subscription")
        conn.execute("UPDATE pf_subscriptions SET status = ? WHERE id = ?", (body.status, subscription_id))
    return {**row, "status": body.status}


# --- journal -----------------------------------------------------------------------


class JournalEntry(BaseModel):
    title: str = Field(min_length=1, max_length=120)
    note: str = Field(min_length=1, max_length=2000)
    mood_label: str = Field(default="Steady", max_length=60)
    milestone_tag: str | None = Field(default=None, max_length=60)
    saved_paise: StrictInt | None = Field(default=None, ge=0, le=10**12)


@router.get("/journal")
def get_journal(user: User = Depends(require_owner)):
    return _rows("SELECT * FROM pf_journal ORDER BY created_at DESC LIMIT 100")


@router.post("/journal")
def add_journal(body: JournalEntry, user: User = Depends(require_owner)):
    entry = {
        "id": f"jrn_{uuid.uuid4().hex[:12]}",
        "date": today().isoformat(),
        **body.model_dump(),
        "created_at": db.timestamp(now()),
    }
    with db.tx() as conn:
        columns = ", ".join(entry)
        conn.execute(
            f"INSERT INTO pf_journal ({columns}) VALUES ({', '.join('?' * len(entry))})",
            tuple(entry.values()),
        )
    return entry


# --- saved forecast scenarios ------------------------------------------------------


class SavedScenario(BaseModel):
    name: str = Field(min_length=1, max_length=100)
    revenue_change_pct: float = Field(ge=-100, le=500)
    expense_increase_pct: float = Field(ge=-100, le=500)
    customer_delay_days: int = Field(ge=0, le=365)
    inventory_cost_change_pct: float = Field(default=0, ge=-100, le=500)
    monthly_investment_paise: StrictInt = Field(ge=0, le=10**12)
    unexpected_expense_paise: StrictInt = Field(ge=0, le=10**12)
    median_outcome_paise: StrictInt
    optimistic_outcome_paise: StrictInt
    pessimistic_outcome_paise: StrictInt
    shortage_probability_pct: float = Field(ge=0, le=100)


@router.get("/scenarios")
def get_scenarios(user: User = Depends(require_owner)):
    rows = _rows("SELECT * FROM pf_scenarios ORDER BY created_at DESC LIMIT 30")
    return [{"id": r["id"], "created_at": r["created_at"], **json.loads(r["body"])} for r in rows]


@router.post("/scenarios")
def save_scenario(body: SavedScenario, user: User = Depends(require_owner)):
    ident, created = f"sim_{uuid.uuid4().hex[:12]}", db.timestamp(now())
    with db.tx() as conn:
        conn.execute("INSERT INTO pf_scenarios VALUES (?, ?, ?)", (ident, created, body.model_dump_json()))
    return {"id": ident, "created_at": created, **body.model_dump()}


# --- profile -----------------------------------------------------------------------


class ProfileChange(BaseModel):
    """Display details only. Roles and account access come from the sign-in."""

    name: str | None = Field(default=None, min_length=1, max_length=100)
    email: str | None = Field(default=None, max_length=200)
    phone: str | None = Field(default=None, max_length=40)
    preferred_language: Literal["English", "Tamil", "Hindi", "Hinglish"] | None = None


def profile(user_id: str) -> dict:
    row = _rows("SELECT body FROM pf_profile WHERE user_id = ?", (user_id,))
    return json.loads(row[0]["body"]) if row else dict(_PROFILE)


@router.get("/profile")
def get_profile(user: User = Depends(require_owner)):
    return profile(user.user_id)


@router.put("/profile")
def set_profile(body: ProfileChange, user: User = Depends(require_owner)):
    with db.tx() as conn:
        saved = {**profile(user.user_id), **body.model_dump(exclude_none=True)}
        conn.execute(
            "INSERT INTO pf_profile VALUES (?, ?) ON CONFLICT (user_id) DO UPDATE SET body = excluded.body",
            (user.user_id, json.dumps(saved)),
        )
    return saved


# --- alert reviews and read notifications ------------------------------------------


class Review(BaseModel):
    status: Literal["pending", "reviewed", "dismissed", "escalated"]
    note: str | None = Field(default=None, max_length=500)


class Read(BaseModel):
    ids: list[str] = Field(max_length=500)


@router.get("/reviews")
def get_reviews(user: User = Depends(require_owner)):
    anomalies = {
        r["event_id"]: {"status": r["status"], "notes": json.loads(r["notes"])}
        for r in _rows("SELECT * FROM pf_reviews")
    }
    read = _rows("SELECT notification_id FROM pf_read WHERE user_id = ?", (user.user_id,))
    return {"anomalies": anomalies, "read_notifications": [r["notification_id"] for r in read]}


@router.put("/anomalies/{event_id}/review")
def review_anomaly(event_id: str, body: Review, user: User = Depends(require_owner)):
    """The flag stays in the event log; this is the reviewer's verdict on it."""
    with db.tx() as conn:
        flag = conn.execute(
            "SELECT account_id FROM events WHERE event_id = ? AND type = 'anomaly.flagged'", (event_id,)
        ).fetchone()
        if flag is None:
            raise HTTPException(404, "unknown alert")
        require_account(user, flag["account_id"])
        row = conn.execute("SELECT notes FROM pf_reviews WHERE event_id = ?", (event_id,)).fetchone()
        notes = json.loads(row["notes"]) if row else []
        if body.note:
            notes.append(body.note)
        conn.execute(
            "INSERT INTO pf_reviews VALUES (?, ?, ?) "
            "ON CONFLICT (event_id) DO UPDATE SET status = excluded.status, notes = excluded.notes",
            (event_id, body.status, json.dumps(notes)),
        )
    return {"status": body.status, "notes": notes}


@router.put("/notifications/read")
def mark_read(body: Read, user: User = Depends(require_owner)):
    with db.tx() as conn:
        for ident in body.ids:
            conn.execute("INSERT OR IGNORE INTO pf_read VALUES (?, ?)", (user.user_id, ident[:100]))
    return {"read": len(body.ids)}
