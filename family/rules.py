"""check_spend() and create_approval(), called by core inside its payment step."""

import json
import uuid
from datetime import timedelta

from core import append_event, db, ledger
from core.events import now


def rupees(paise: int) -> str:
    return f"₹{paise / 100:,.0f}" if paise % 100 == 0 else f"₹{paise / 100:,.2f}"


def rules_for(account_id: str) -> dict | None:
    with db.tx(write=False) as conn:
        row = conn.execute(
            "SELECT * FROM fam_rules WHERE account_id = ?", (account_id,)
        ).fetchone()
    if row:
        row["blocked_categories"] = json.loads(row["blocked_categories"])
        row["frozen"] = bool(row["frozen"])
        row["allowance_paused"] = bool(row["allowance_paused"])
    return row


def spent_last_days(account_id: str, days: int = 7) -> int:
    since = db.timestamp(now() - timedelta(days=days))
    with db.tx(write=False) as conn:
        return conn.execute(
            "SELECT COALESCE(SUM(amount_paise), 0) AS s FROM payments "
            "WHERE account_id = ? AND direction = 'debit' AND status = 'posted' "
            "AND occurred_at >= ?",
            (account_id, since),
        ).fetchone()["s"]


def check_spend(account_id, amount_paise, category):
    """Frozen, then blocked category, then per-payment and weekly limits.

    Reads only. Accounts that are not teen accounts are always allowed.
    """
    if not account_id.startswith("acc_teen_"):
        return {"decision": "allow", "reason": "not a teen account"}
    with db.tx(write=False):
        rule = rules_for(account_id)
        if rule is None:
            return {"decision": "needs_approval", "reason": "no spending rules set"}
        if rule["frozen"]:
            return {"decision": "reject", "reason": "account is frozen"}
        if category in rule["blocked_categories"]:
            return {"decision": "reject", "reason": f"{category} is a blocked category"}
        if amount_paise > rule["per_payment_paise"]:
            limit = rupees(rule["per_payment_paise"])
            return {"decision": "needs_approval", "reason": f"over the per-payment limit of {limit}"}
        if spent_last_days(account_id) + amount_paise > rule["weekly_paise"]:
            limit = rupees(rule["weekly_paise"])
            return {"decision": "needs_approval", "reason": f"over the weekly limit of {limit}"}
    return {"decision": "allow", "reason": "within limits"}


def _recommend(payment: dict, rule: dict | None, balance: int) -> tuple[str, str]:
    amount = payment["amount_paise"]
    if amount > balance:
        return "reject", f"The balance is {rupees(balance)}, so this payment would fail."
    if payment["category"] == "education":
        return "approve", "An education purchase that the balance covers."
    if rule and amount > 2 * rule["per_payment_paise"]:
        return "review", "More than twice the per-payment limit. Talk it through first."
    return "approve", "Only a little over the limit and covered by the balance."


def create_approval(request_event_id, account_id, reason):
    with db.tx() as conn:
        existing = conn.execute(
            "SELECT approval_id FROM fam_approvals WHERE request_event_id = ?",
            (request_event_id,),
        ).fetchone()
        if existing:
            return existing["approval_id"]
        payment = conn.execute(
            "SELECT * FROM payments WHERE request_event_id = ?", (request_event_id,)
        ).fetchone()
        rule = rules_for(account_id)
        balance = ledger.balance(account_id)
        recommendation, advice = _recommend(payment, rule, balance)
        approval_id = str(uuid.uuid4())
        conn.execute(
            "INSERT INTO fam_approvals VALUES (?, ?, ?, ?, ?, ?, 'pending', NULL, ?, NULL)",
            (approval_id, request_event_id, account_id, reason, recommendation, advice, db.timestamp(now())),
        )
        append_event(
            {
                "type": "approval.requested",
                "idempotency_key": f"{request_event_id}:approval.requested",
                "account_id": account_id,
                "payload": {
                    "approval_id": approval_id,
                    "request_event_id": request_event_id,
                    "reason": reason,
                    "recommendation": recommendation,
                    "trace": {
                        "agent": "governance",
                        "confidence": 0.9 if recommendation == "reject" else 0.7,
                        "steps": [
                            {"rule": "limit", "result": reason, "score": 1},
                            {"rule": "balance", "result": f"{rupees(balance)} available", "score": 1},
                            {"rule": "recommendation", "result": f"{recommendation}: {advice}", "score": 0.7},
                        ],
                    },
                },
            }
        )
    return approval_id
