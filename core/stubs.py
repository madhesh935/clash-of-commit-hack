"""Stand-ins for the functions owned by Persons 3 and 4.

core uses each one only until the real function exists in ``family`` or
``business`` (see integrations.py). Do not build features on top of these.
"""

import random
import uuid
from datetime import datetime, time, timedelta, timezone

from .events import append_event

# --- business (Person 4) -----------------------------------------------------

_KEYWORDS = {
    "food": ("cafe", "restaurant", "pizza", "swiggy", "zomato", "canteen"),
    "groceries": ("mart", "grocer", "kirana"),
    "games": ("game", "steam"),
    "transport": ("metro card", "cab", "fuel", "bus"),
    "sales": ("sales", "customer"),
    "supplies": ("supplies", "wholesale", "supplier"),
    "salary": ("salary", "payroll"),
    "allowance": ("allowance",),
}


def categorize(merchant, description, amount_paise, direction):
    text = f"{merchant} {description}".lower()
    for category, words in _KEYWORDS.items():
        for word in words:
            if word in text:
                return {"category": category, "confidence": 0.9, "rule": f"keyword:{word}"}
    return {"category": "uncategorized", "confidence": 0.0, "rule": "fallback"}


def build_seed(seed=42):
    """90 days of history; the business account is heading for a shortage."""
    rng = random.Random(seed)
    today = datetime.now(timezone.utc).date()
    transactions = []

    def add(days_ago, account_id, direction, rupees, merchant, counterparty="ext_world"):
        at = datetime.combine(today - timedelta(days=days_ago), time(6, 30), timezone.utc)
        transactions.append(
            {
                "account_id": account_id,
                "counterparty_account_id": counterparty,
                "direction": direction,
                "amount_paise": int(rupees) * 100,
                "merchant": merchant,
                "description": "",
                "occurred_at": (at + timedelta(minutes=len(transactions) % 600)).isoformat(),
            }
        )

    for d in range(90, 0, -1):
        add(d, "acc_business_01", "credit", rng.randint(4000, 8000), "Counter sales")
        add(d, "acc_business_01", "debit", rng.randint(6000, 10000), "Wholesale supplies")
        add(d, "acc_personal_01", "debit", rng.randint(500, 1500), "City Mart")
        if d % 30 == 0:
            add(d, "acc_personal_01", "credit", 60000, "Salary")
            add(d, "acc_parent_01", "credit", 20000, "Salary transfer")
        if d % 7 == 0:
            add(d, "acc_parent_01", "debit", rng.randint(1500, 2500), "Family Grocers")
            for n in (1, 2, 3):
                add(d, "acc_parent_01", "debit", 500, "Allowance", f"acc_teen_0{n}")
                add(d - 1, f"acc_teen_0{n}", "debit", rng.randint(100, 350), "School canteen")

    openings = {
        "acc_personal_01": 40000,
        "acc_parent_01": 30000,
        "acc_business_01": 205000,
        "acc_teen_01": 1500,
        "acc_teen_02": 1200,
        "acc_teen_03": 1000,
    }
    return {
        "users": [],
        "accounts": [
            {"account_id": a, "opening_balance_paise": r * 100} for a, r in openings.items()
        ],
        "transactions": transactions,
        "invoices": [
            {
                "id": "inv_001",
                "account_id": "acc_business_01",
                "amount_paise": 800000,
                "due_date": (today - timedelta(days=12)).isoformat(),
                "status": "pending",
            },
            {
                "id": "inv_002",
                "account_id": "acc_business_01",
                "amount_paise": 1000000,
                "due_date": (today + timedelta(days=20)).isoformat(),
                "status": "pending",
            },
        ],
        "inventory": [],
    }


# --- family (Person 3) -------------------------------------------------------


def check_spend(account_id, amount_paise, category):
    if account_id.startswith("acc_teen_") and amount_paise > 50_000:
        return {"decision": "needs_approval", "reason": "over the per-payment limit"}
    return {"decision": "allow", "reason": "within limits"}


def create_approval(request_event_id, account_id, reason):
    approval_id = str(uuid.uuid4())
    append_event(
        {
            "type": "approval.requested",
            "idempotency_key": f"{request_event_id}:approval.requested",
            "account_id": account_id,
            "payload": {
                "approval_id": approval_id,
                "request_event_id": request_event_id,
                "reason": reason,
            },
        }
    )
    return approval_id
