"""Family tables and their demo defaults."""

import json
from datetime import timedelta

from core import db
from core.events import today as local_today

from . import personal

_SCHEMA = (
    """CREATE TABLE IF NOT EXISTS fam_rules (
        account_id TEXT PRIMARY KEY, allowance_paise INTEGER NOT NULL,
        frequency TEXT NOT NULL, allowance_paused INTEGER NOT NULL DEFAULT 0,
        per_payment_paise INTEGER NOT NULL, weekly_paise INTEGER NOT NULL,
        blocked_categories TEXT NOT NULL, frozen INTEGER NOT NULL DEFAULT 0)""",
    """CREATE TABLE IF NOT EXISTS fam_approvals (
        approval_id TEXT PRIMARY KEY, request_event_id TEXT NOT NULL UNIQUE,
        account_id TEXT NOT NULL, reason TEXT, recommendation TEXT NOT NULL,
        advice TEXT NOT NULL, status TEXT NOT NULL, note TEXT,
        created_at TEXT NOT NULL, decided_at TEXT)""",
    """CREATE TABLE IF NOT EXISTS fam_budgets (
        id TEXT PRIMARY KEY, account_id TEXT NOT NULL, category TEXT NOT NULL,
        limit_paise INTEGER NOT NULL, alert_pct INTEGER NOT NULL,
        UNIQUE (account_id, category))""",
    """CREATE TABLE IF NOT EXISTS fam_goals (
        id TEXT PRIMARY KEY, account_id TEXT NOT NULL, name TEXT NOT NULL,
        category TEXT NOT NULL, target_paise INTEGER NOT NULL,
        saved_paise INTEGER NOT NULL, monthly_paise INTEGER NOT NULL,
        target_date TEXT NOT NULL, priority TEXT NOT NULL)""",
    # Remembers goal contributions already applied, so a retry adds nothing.
    "CREATE TABLE IF NOT EXISTS fam_contributions (key TEXT PRIMARY KEY)",
)
_TABLES = ("fam_rules", "fam_approvals", "fam_budgets", "fam_goals", "fam_contributions")

# allowance, per payment, per week (rupees)
_RULES = {
    "acc_teen_01": (5000, 1200, 3000),
    "acc_teen_02": (4500, 1000, 2500),
    "acc_teen_03": (3000, 750, 2000),
}
_BUDGETS = [
    ("acc_personal_01", "rent", 27000),
    ("acc_personal_01", "groceries", 18000),
    ("acc_personal_01", "food", 8000),
    ("acc_personal_01", "utilities", 6000),
    ("acc_personal_01", "shopping", 7500),
    ("acc_personal_01", "entertainment", 2500),
    ("acc_parent_01", "groceries", 12000),
    ("acc_parent_01", "education", 10000),
]
# id, account, name, category, target, saved (rupees), monthly, months away, priority
_GOALS = [
    ("goal_emergency", "acc_personal_01", "6-Month Emergency Reserve", "Emergency", 500000, 260000, 25000, 7, "high"),
    ("goal_vehicle", "acc_personal_01", "EV Compact SUV Upgrade", "Vehicle", 1200000, 160000, 18000, 16, "low"),
    ("goal_vacation", "acc_parent_01", "Japan Family Vacation", "Travel", 450000, 85000, 15000, 11, "medium"),
    ("goal_bicycle", "acc_teen_01", "Road Bicycle", "Other", 8000, 2500, 800, 6, "medium"),
    ("goal_tablet", "acc_teen_02", "Drawing Tablet", "Education", 6000, 3600, 900, 3, "medium"),
]


def init_schema() -> None:
    with db.tx() as conn:
        for statement in _SCHEMA:
            conn.execute(statement)
    personal.init_schema()


def is_empty() -> bool:
    with db.tx(write=False) as conn:
        return not conn.execute("SELECT 1 FROM fam_rules LIMIT 1").fetchall()


def load_seed(data: dict | None = None) -> None:
    today = local_today()
    with db.tx() as conn:
        personal.load_seed()
        for table in _TABLES:
            conn.execute(f"DELETE FROM {table}")
        for account_id, (allowance, per_payment, weekly) in _RULES.items():
            conn.execute(
                "INSERT INTO fam_rules VALUES (?, ?, 'monthly', 0, ?, ?, ?, 0)",
                (account_id, allowance * 100, per_payment * 100, weekly * 100, json.dumps(["games"])),
            )
        for account_id, category, limit in _BUDGETS:
            conn.execute(
                "INSERT INTO fam_budgets VALUES (?, ?, ?, ?, 85)",
                (f"bud_{account_id}_{category}", account_id, category, limit * 100),
            )
        for ident, account_id, name, category, target, saved, monthly, months, priority in _GOALS:
            conn.execute(
                "INSERT INTO fam_goals VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
                (
                    ident, account_id, name, category, target * 100, saved * 100, monthly * 100,
                    (today + timedelta(days=30 * months)).isoformat(), priority,
                ),
            )
