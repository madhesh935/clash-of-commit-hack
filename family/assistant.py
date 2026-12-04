"""The money companion: Gemini words the answer, fixed rules back it up.

Every figure is read from the database when the question is asked. The model
(see llm.py) only sees those figures; without it the rules answer. The trace
says which of the two did.
"""

from datetime import timedelta
from typing import Literal

from fastapi import APIRouter, Depends
from pydantic import BaseModel, Field

from business.rules import CATEGORIES
from core import db, ledger
from core.auth import User, require_owner
from core.events import now, today

from . import llm
from .personal import investments, loans, profile, subscriptions

router = APIRouter()

PERSONAL = "acc_personal_01"


class Question(BaseModel):
    message: str = Field(default="", max_length=500)
    language: Literal["English", "Tamil", "Hindi", "Hinglish"] = "English"


def _rupees(paise: float) -> str:
    """Indian grouping: 12,34,567."""
    whole = str(abs(round(paise / 100)))
    head, tail = whole[:-3], whole[-3:]
    while len(head) > 2:
        head, tail = head[:-2], f"{head[-2:]},{tail}"
    grouped = f"{head},{tail}" if head else tail
    return f"{'-' if paise < 0 else ''}₹{grouped}"


def _sum(direction: str, since_days: int, until_days: int = 0, internal: bool = False) -> dict[str, int]:
    """Posted payments of the personal account, by category."""
    other = "<>" if internal else "="
    with db.tx(write=False) as conn:
        rows = conn.execute(
            "SELECT COALESCE(category, 'uncategorized') AS category, SUM(amount_paise) AS s FROM payments "
            "WHERE account_id = ? AND direction = ? AND status = 'posted' "
            f"AND counterparty_account_id {other} 'ext_world' "
            "AND COALESCE(category, '') <> 'opening_balance' AND occurred_at >= ? AND occurred_at < ? "
            "GROUP BY 1",
            (
                PERSONAL,
                direction,
                db.timestamp(now() - timedelta(days=since_days)),
                db.timestamp(now() - timedelta(days=until_days)),
            ),
        ).fetchall()
    return {r["category"]: r["s"] for r in rows}


def _monthly() -> dict:
    """Averages over 90 days, so one salary date or rent day cannot skew them."""
    income = sum(_sum("credit", 90).values()) // 3
    spent = sum(_sum("debit", 90).values()) // 3
    moved = sum(_sum("debit", 90, internal=True).values()) // 3
    return {"income": income, "spent": spent, "moved": moved, "left": income - spent - moved}


def _goal(category: str | None = None) -> dict | None:
    with db.tx(write=False) as conn:
        sql = "SELECT * FROM fam_goals WHERE account_id = ?"
        args = [PERSONAL]
        if category:
            sql += " AND category = ?"
            args.append(category)
        return conn.execute(sql + " ORDER BY priority = 'high' DESC, name", args).fetchone()


def _chart(pairs) -> list[dict]:
    return [{"name": name, "value": round(paise / 100)} for name, paise in pairs]


def _link(label: str, href: str) -> dict:
    return {"label": label, "href": href}


def _summary(language: str) -> dict:
    month, balance = _monthly(), ledger.balance(PERSONAL)
    income, spent, left = month["income"], month["spent"], month["left"]
    rate = round(100 * (income - spent) / income) if income else 0
    figures = dict(b=_rupees(balance), i=_rupees(income), s=_rupees(spent), l=_rupees(left), r=rate)
    text = {
        "English": "Your personal account holds {b}. Over the last 90 days you averaged {i} in and {s} spent a month, "
        "a {r}% savings rate. After transfers to your own accounts, {l} a month is left.",
        "Tamil": "உங்கள் தனிப்பட்ட கணக்கில் {b} உள்ளது. கடந்த 90 நாட்களில் மாத சராசரி வருமானம் {i}, செலவு {s}; "
        "சேமிப்பு விகிதம் {r}%. உங்கள் பிற கணக்குகளுக்கு அனுப்பிய பிறகு மாதம் {l} மீதம் உள்ளது.",
        "Hindi": "आपके निजी खाते में {b} हैं। पिछले 90 दिनों में औसत मासिक आय {i} और खर्च {s} रहा; "
        "बचत दर {r}% है। अपने दूसरे खातों में भेजने के बाद हर महीने {l} बचते हैं।",
        "Hinglish": "Aapke personal account mein {b} hai. Pichhle 90 din mein monthly average income {i} aur kharch {s} raha, "
        "savings rate {r}%. Apne doosre accounts mein bhejne ke baad har mahine {l} bachta hai.",
    }[language].format(**figures)
    return {
        "rule": "summary",
        "text": text,
        "chart": _chart([("Income", income), ("Spent", spent), ("Left", max(0, left))]),
        "link": _link("View Personal Finance", "/personal"),
    }


def _car() -> dict:
    goal, month = _goal("Vehicle"), _monthly()
    if goal is None:
        return {"rule": "car", "text": "There is no vehicle goal yet. Add one and I can tell you when it will be funded.", "link": _link("Open Goals", "/personal?tab=goals")}
    in_a_year = min(goal["target_paise"], goal["saved_paise"] + 12 * goal["monthly_paise"])
    affordable = "fits within" if goal["monthly_paise"] <= month["left"] else "is more than"
    return {
        "rule": "car",
        "text": f"Your goal '{goal['name']}' has {_rupees(goal['saved_paise'])} of {_rupees(goal['target_paise'])}. "
        f"At {_rupees(goal['monthly_paise'])} a month it reaches {_rupees(in_a_year)} in 12 months. "
        f"That monthly amount {affordable} the {_rupees(month['left'])} you have left over on average.",
        "chart": _chart([("Saved now", goal["saved_paise"]), ("In 12 months", in_a_year), ("Target", goal["target_paise"])]),
        "link": _link("Test in What-If Simulator", "/life-planning?tab=whatif"),
    }


def _expenses() -> dict:
    current, previous = _sum("debit", 30), _sum("debit", 60, 30)
    total, before = sum(current.values()), sum(previous.values())
    changes = sorted(
        ((c, current.get(c, 0) - previous.get(c, 0)) for c in current | previous),
        key=lambda pair: -pair[1],
    )
    rose = [f"{CATEGORIES.get(c, c)} (+{_rupees(d)})" for c, d in changes[:2] if d > 0]
    direction = "up" if total >= before else "down"
    text = f"You spent {_rupees(total)} in the last 30 days, {direction} from {_rupees(before)} in the 30 days before."
    text += f" The biggest rises were {' and '.join(rose)}." if rose else " No category went up."
    top = sorted(current.items(), key=lambda pair: -pair[1])[:5]
    return {
        "rule": "expenses",
        "text": text,
        "chart": _chart((CATEGORIES.get(c, c).split(" ")[0], v) for c, v in top),
        "link": _link("Inspect Budgets", "/personal?tab=budgets"),
    }


def _saving() -> dict:
    month, goal = _monthly(), _goal()
    suggested = max(0, round(month["left"] * 0.8 / 100_000) * 100_000)
    text = (
        f"On average {_rupees(month['left'])} is left each month after spending and transfers. "
        f"Setting aside about {_rupees(suggested)} keeps a fifth of it as a buffer."
    )
    if goal:
        text += f" Your first goal, '{goal['name']}', asks for {_rupees(goal['monthly_paise'])} a month."
    return {"rule": "saving", "text": text, "link": _link("View Goals", "/personal?tab=goals")}


def _retirement() -> dict:
    held = investments()
    sip = sum(i["monthly_sip_paise"] for i in held)
    value = sum(i["current_value_paise"] for i in held)
    return {
        "rule": "retirement",
        "text": f"Your investments are worth {_rupees(value)} and you add {_rupees(sip)} a month through SIPs. "
        "Whether that is enough depends on your retirement age and spending, which you can set in the planner. "
        "Returns are not guaranteed.",
        "chart": _chart([("Portfolio", value), ("SIPs per year", sip * 12)]),
        "link": _link("Open Retirement Planner", "/life-planning"),
    }


def _sip(language: str) -> dict:
    sip = sum(i["monthly_sip_paise"] for i in investments())
    if language == "Tamil":
        text = (
            "SIP (Systematic Investment Plan) என்பது ஒவ்வொரு மாதமும் ஒரு குறிப்பிட்ட தொகையை மியூச்சுவல் ஃபண்டில் "
            f"தவறாமல் முதலீடு செய்யும் முறை. நீங்கள் தற்போது மாதம் {_rupees(sip)} SIP செய்கிறீர்கள். வருமானத்திற்கு உத்தரவாதம் இல்லை."
        )
    else:
        text = (
            "A SIP (Systematic Investment Plan) puts a fixed amount into a mutual fund every month, so you buy "
            f"more units when prices are low. You currently invest {_rupees(sip)} a month this way. Returns are not guaranteed."
        )
    return {"rule": "sip", "text": text, "link": _link("Open SIP Simulator", "/wealth?tab=sip")}


def _figures() -> dict:
    """What the model may see: sandbox figures only, no name, contact details or journal."""
    month, current, previous = _monthly(), _sum("debit", 30), _sum("debit", 60, 30)
    with db.tx(write=False) as conn:
        goals = conn.execute("SELECT * FROM fam_goals WHERE account_id = ?", (PERSONAL,)).fetchall()
    held = investments()
    sip = sum(i["monthly_sip_paise"] for i in held)
    subs = subscriptions()
    billed = {cycle: sum(s["amount_paise"] for s in subs if s["billing_cycle"] == cycle) for cycle in ("monthly", "annual")}

    def spending(totals: dict) -> dict:
        by_category = {CATEGORIES.get(c, c): _rupees(v) for c, v in sorted(totals.items(), key=lambda p: -p[1])}
        return {"total": _rupees(sum(totals.values())), "by_category": by_category}

    return {
        "today": today().isoformat(),
        "personal_account_balance": _rupees(ledger.balance(PERSONAL)),
        "monthly_average_over_last_90_days": {
            "income": _rupees(month["income"]),
            "spent": _rupees(month["spent"]),
            "sent_to_own_other_accounts": _rupees(month["moved"]),
            "left_over": _rupees(month["left"]),
        },
        "spending_last_30_days": spending(current),
        "spending_30_days_before_that": spending(previous),
        "categories_that_increased_by": {
            CATEGORIES.get(c, c): _rupees(current.get(c, 0) - previous.get(c, 0))
            for c in current | previous
            if current.get(c, 0) > previous.get(c, 0)
        },
        "categories_that_decreased_by": {
            CATEGORIES.get(c, c): _rupees(previous.get(c, 0) - current.get(c, 0))
            for c in current | previous
            if current.get(c, 0) < previous.get(c, 0)
        },
        "total_spending_change": {
            "direction": "up" if sum(current.values()) > sum(previous.values()) else "down",
            "by": _rupees(abs(sum(current.values()) - sum(previous.values()))),
        },
        "all_goal_contributions_per_month": _rupees(sum(g["monthly_paise"] for g in goals)),
        "savings_goals": [
            {
                "name": g["name"],
                "target": _rupees(g["target_paise"]),
                "saved": _rupees(g["saved_paise"]),
                "still_needed": _rupees(max(0, g["target_paise"] - g["saved_paise"])),
                "monthly_contribution": _rupees(g["monthly_paise"]),
                "saved_after_12_more_months": _rupees(min(g["target_paise"], g["saved_paise"] + 12 * g["monthly_paise"])),
            }
            for g in goals
        ],
        "investments": {
            "current_value": _rupees(sum(i["current_value_paise"] for i in held)),
            "amount_invested": _rupees(sum(i["invested_paise"] for i in held)),
            "monthly_sip": _rupees(sip),
            "sip_per_year": _rupees(12 * sip),
        },
        "loans": [
            {
                "name": row["name"],
                "outstanding": _rupees(row["outstanding_principal_paise"]),
                "monthly_emi": _rupees(row["emi_paise"]),
                "interest_rate_pct": row["interest_rate_pct"],
                "approx_interest_per_year_at_this_balance": _rupees(
                    row["outstanding_principal_paise"] * row["interest_rate_pct"] / 100
                ),
                "months_left": row["remaining_months"],
            }
            for row in loans()
        ],
        "subscriptions": [
            {
                "name": row["name"],
                "amount": _rupees(row["amount_paise"]),
                "billed": row["billing_cycle"],
                "next_renewal": row["next_renewal_date"],
                "status": row["status"],
            }
            for row in subs
        ],
        "subscription_totals": {
            "billed_monthly": _rupees(billed["monthly"]),
            "billed_annually": _rupees(billed["annual"]),
            "all_per_year": _rupees(12 * billed["monthly"] + billed["annual"]),
        },
    }


def _from_model(message: str, language: str) -> dict | None:
    result = llm.ask(message, language, _figures())
    if result is None:
        return None
    # The model picks the subject; the chart and link still come from the ledger.
    extras = {
        "car": _car,
        "expenses": _expenses,
        "saving": _saving,
        "retirement": _retirement,
        "sip": lambda: _sip(language),
        "summary": lambda: _summary(language),
    }
    beside = extras[result["topic"]]() if result["topic"] in extras else {}
    reply = {key: value for key, value in beside.items() if key in ("chart", "link")}
    return {**reply, "rule": "llm", "text": result["text"], "by": result["model"]}


def answer(message: str, language: str) -> dict:
    words = message.lower()
    if "sip" in words.split() or "sip " in words:
        return _sip("Tamil" if "tamil" in words else language)
    # Other languages get the figures summary, which is translated in full.
    if language == "English":
        for keys, rule in (
            (("car", "vehicle"), _car),
            (("retire",), _retirement),
            (("expense", "spend", "increase"), _expenses),
            (("save", "saving"), _saving),
        ):
            if any(key in words for key in keys):
                return rule()
    return _summary(language)


@router.post("/assistant")
def ask(body: Question, user: User = Depends(require_owner)):
    # The opening greeting stays on the rules, so loading the page costs nothing.
    modelled = _from_model(body.message, body.language) if body.message.strip() else None
    reply = modelled or answer(body.message, body.language)
    rule = reply.pop("rule")
    result = f"worded by {reply.pop('by')} from ledger figures" if modelled else "answered from ledger figures"
    if not body.message:
        name = profile(user.user_id)["name"].split(" ")[0]
        reply["text"] = f"Hello {name}. {reply['text']} What would you like to look at?"
    trace = {"agent": "companion", "confidence": 1, "steps": [{"rule": rule, "result": result, "score": 1}]}
    return {**reply, "language": body.language, "trace": trace}
