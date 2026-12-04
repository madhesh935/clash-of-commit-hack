"""Rule-based categorization. Several simple voters, no external AI calls.

Every vote is kept in the trace, so the screen can show why a category won.
"""

import re

from core import db

# The one list of category ids, with their display names.
CATEGORIES = {
    "salary": "Salary",
    "sales": "Sales",
    "allowance": "Allowance",
    "transfer": "Transfer",
    "groceries": "Groceries",
    "food": "Dining & Food",
    "rent": "Housing & Rent",
    "utilities": "Utilities",
    "transport": "Transport",
    "shopping": "Shopping",
    "entertainment": "Entertainment",
    "games": "Games",
    "education": "Education",
    "health": "Healthcare",
    "supplies": "Inventory & Supplies",
    "payroll": "Payroll",
    "logistics": "Logistics",
    "equipment": "Equipment",
    "tax": "Tax & Compliance",
    "opening_balance": "Opening balance",
    "uncategorized": "Uncategorized",
}

# Known merchants. The longest matching name wins.
_MERCHANTS = {
    "apex tech solutions": "salary",
    "brigade gateway": "rent",
    "bescom": "utilities",
    "swiggy instamart": "groceries",
    "swiggy": "food",
    "zomato": "food",
    "third wave": "food",
    "school canteen": "food",
    "city cafe": "food",
    "blinkit": "groceries",
    "family grocers": "groceries",
    "city mart": "groceries",
    "namma metro": "transport",
    "netflix": "entertainment",
    "bookmyshow": "entertainment",
    "steam": "games",
    "amazon": "shopping",
    "croma": "shopping",
    "hamleys": "shopping",
    "coursera": "education",
    "kaveri supermart": "sales",
    "counter sales": "sales",
    "metro wholesale": "supplies",
    "sri lakshmi": "supplies",
    "ecopolymer": "supplies",
    "bluedart": "logistics",
    "staff payroll": "payroll",
    "owner draw": "transfer",
    "family transfer": "transfer",
    "manipal hospital": "health",
}

_KEYWORDS = {
    "salary": ("salary",),
    "allowance": ("allowance", "pocket money"),
    "transfer": ("transfer",),
    "groceries": ("grocery", "groceries", "grocer", "kirana", "supermarket"),
    "food": ("cafe", "restaurant", "pizza", "canteen", "snack", "coffee"),
    "rent": ("rent",),
    "utilities": ("electricity", "water bill", "broadband", "recharge"),
    "transport": ("cab", "fuel", "bus", "metro card", "auto fare"),
    "shopping": ("shopping", "electronics", "clothing", "toy"),
    "entertainment": ("movie", "cinema", "concert", "streaming"),
    "games": ("game", "gaming", "lootbox"),
    "education": ("book", "bookshop", "course", "tuition", "school fee", "science", "exam"),
    "health": ("hospital", "pharmacy", "clinic", "medical"),
    "supplies": ("wholesale", "supplies", "supplier", "packaging"),
    "payroll": ("payroll",),
    "logistics": ("freight", "courier", "logistics"),
    "equipment": ("scanner", "equipment", "hardware"),
    "tax": ("gst", "tax"),
    "sales": ("sales", "customer", "invoice"),
}


def _history(merchant: str) -> tuple[str, float] | None:
    """The usual category of this merchant, and how consistent it has been."""
    with db.tx(write=False) as conn:
        rows = conn.execute(
            "SELECT category FROM payments WHERE lower(merchant) = lower(?) "
            "AND status = 'posted' AND category NOT IN ('uncategorized', 'opening_balance') "
            "ORDER BY rowid DESC LIMIT 5",
            (merchant,),
        ).fetchall()
    if not rows:
        return None
    seen = [r["category"] for r in rows]
    best = max(set(seen), key=seen.count)
    return best, seen.count(best) / len(seen)


def categorize(merchant, description, amount_paise, direction):
    name = merchant.lower().strip()
    text = f"{name} {description}".lower()
    votes: list[tuple[str, str, float]] = []  # (rule, category, weight)

    known = max((m for m in _MERCHANTS if m in name), key=len, default=None)
    if known:
        votes.append((f"merchant:{known}", _MERCHANTS[known], 0.95))
    for category, words in _KEYWORDS.items():
        word = next((w for w in words if re.search(rf"\b{re.escape(w)}s?\b", text)), None)
        if word:
            votes.append((f"keyword:{word}", category, 0.6))
    past = _history(merchant)
    if past:
        votes.append(("history:same_merchant", past[0], round(0.8 * past[1], 3)))
    if direction == "credit" and not votes:
        votes.append(("direction:money_in", "transfer", 0.3))

    if not votes:
        winner, confidence, rule = "uncategorized", 0.0, "fallback"
    else:
        totals: dict[str, float] = {}
        for _, category, weight in votes:
            totals[category] = totals.get(category, 0) + weight
        winner = max(totals, key=totals.get)
        rule, _, strongest = max(
            (v for v in votes if v[1] == winner), key=lambda v: v[2]
        )
        confidence = round(strongest * totals[winner] / sum(totals.values()), 2)

    return {
        "category": winner,
        "confidence": confidence,
        "rule": rule,
        "trace": {
            "agent": "categorization",
            "confidence": confidence,
            "steps": [{"rule": r, "result": c, "score": w} for r, c, w in votes]
            or [{"rule": "fallback", "result": "uncategorized", "score": 0}],
        },
    }
