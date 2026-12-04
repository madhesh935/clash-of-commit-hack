"""Family endpoints: teen controls, approvals, expenses, budgets, goals, reset."""

import json
import uuid
from datetime import date, timedelta
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field, StrictInt

from core import append_event, db, ledger, resume_txn, seed, submit_txn
from core.auth import User, current_user, require_account, require_owner
from core.events import now

from . import assistant, personal
from .rules import rules_for, spent_last_days

router = APIRouter()
router.include_router(personal.router)
router.include_router(assistant.router)

TEENS = {"acc_teen_01": "user_teen_01", "acc_teen_02": "user_teen_02", "acc_teen_03": "user_teen_03"}
PARENT = "acc_parent_01"


class Allowance(BaseModel):
    allowance_paise: StrictInt = Field(ge=0, le=10**10)
    frequency: Literal["weekly", "biweekly", "monthly"] = "monthly"
    paused: bool = False


class PayAllowance(BaseModel):
    idempotency_key: str = Field(min_length=1, max_length=100)


class Limits(BaseModel):
    per_payment_paise: StrictInt | None = Field(default=None, ge=0, le=10**10)
    weekly_paise: StrictInt | None = Field(default=None, ge=0, le=10**10)
    blocked_categories: list[str] | None = Field(default=None, max_length=30)


class Freeze(BaseModel):
    frozen: bool


class Decision(BaseModel):
    decision: Literal["approved", "rejected"]
    note: str = Field(default="", max_length=500)


class Budget(BaseModel):
    account_id: str
    category: str = Field(min_length=1, max_length=50)
    limit_paise: StrictInt = Field(gt=0, le=10**12)


class Goal(BaseModel):
    account_id: str
    name: str = Field(min_length=1, max_length=100)
    category: str = Field(default="Other", max_length=40)
    target_paise: StrictInt = Field(gt=0, le=10**12)
    monthly_paise: StrictInt = Field(default=0, ge=0, le=10**12)
    target_date: date
    priority: Literal["high", "medium", "low"] = "medium"


class Contribution(BaseModel):
    amount_paise: StrictInt = Field(gt=0, le=10**12)
    idempotency_key: str = Field(min_length=1, max_length=100)


# --- reads -----------------------------------------------------------------------


def _require_teen(account_id: str) -> None:
    if account_id not in TEENS:
        raise HTTPException(404, "not a teen account")


def _announce(event_type: str, account_id: str, payload: dict) -> None:
    append_event({"type": event_type, "account_id": account_id, "source": "user", "payload": payload})


def _since(days: int) -> str:
    return db.timestamp(now() - timedelta(days=days))


def spent_by_category(account_id: str, since: str, until: str | None = None) -> dict[str, int]:
    """Money paid to the outside world, by category."""
    with db.tx(write=False) as conn:
        rows = conn.execute(
            "SELECT COALESCE(category, 'uncategorized') AS category, SUM(amount_paise) AS s "
            "FROM payments WHERE account_id = ? AND direction = 'debit' AND status = 'posted' "
            "AND counterparty_account_id = 'ext_world' AND occurred_at >= ? AND occurred_at < ? "
            "GROUP BY 1 ORDER BY 2 DESC",
            (account_id, since, until or "9999"),
        ).fetchall()
    return {r["category"]: r["s"] for r in rows}


def budgets(account_ids: list[str]) -> list[dict]:
    with db.tx(write=False) as conn:
        rows = conn.execute(
            "SELECT * FROM fam_budgets WHERE account_id IN (SELECT value FROM json_each(?)) "
            "ORDER BY account_id, category",
            (json.dumps(account_ids),),
        ).fetchall()
        # Derived from the ledger on every read, so replay and restarts stay correct.
        for row in rows:
            spent = spent_by_category(row["account_id"], _since(30))
            row["spent_paise"] = spent.get(row["category"], 0)
    return rows


def goals(account_ids: list[str]) -> list[dict]:
    with db.tx(write=False) as conn:
        return conn.execute(
            "SELECT * FROM fam_goals WHERE account_id IN (SELECT value FROM json_each(?)) "
            "ORDER BY account_id, name",
            (json.dumps(account_ids),),
        ).fetchall()


def approvals(account_ids: list[str], status: str | None = None) -> list[dict]:
    with db.tx(write=False) as conn:
        rows = conn.execute(
            "SELECT a.*, p.amount_paise, p.merchant, p.category, p.description, "
            "       p.status AS payment_status, p.failure_reason "
            "FROM fam_approvals a JOIN payments p ON p.request_event_id = a.request_event_id "
            "WHERE a.account_id IN (SELECT value FROM json_each(?)) "
            "ORDER BY a.created_at DESC LIMIT 100",
            (json.dumps(account_ids),),
        ).fetchall()
        balances = ledger.balances()
    for row in rows:
        row["balance_paise"] = balances.get(row["account_id"], 0)
    return [r for r in rows if status in (None, r["status"])]


def _progress(account_id: str, rule: dict, own_goals: list[dict]) -> dict:
    """Streak, level and badges, worked out from what actually happened."""
    with db.tx(write=False) as conn:
        [first] = conn.execute(
            "SELECT MIN(occurred_at) AS at FROM payments "
            "WHERE account_id = ? OR counterparty_account_id = ?",
            (account_id, account_id),
        ).fetchall()
        # The last time a purchase was declined or needed a parent.
        [slip] = conn.execute(
            "SELECT MAX(occurred_at) AS at FROM payments WHERE account_id = ? "
            "AND (status IN ('failed', 'held') OR request_event_id IN "
            "(SELECT request_event_id FROM fam_approvals))",
            (account_id,),
        ).fetchall()
    start = slip["at"] or first["at"]
    streak = max(0, (now().date() - date.fromisoformat(start[:10])).days) if start else 0
    spent = sum(spent_by_category(account_id, _since(30)).values())

    badges = []
    if streak >= 30:
        badges.append("Within Limits")
    if rule["allowance_paise"] and spent <= 0.8 * rule["allowance_paise"]:
        badges.append("Smart Saver")
    if any(g["saved_paise"] * 2 >= g["target_paise"] for g in own_goals):
        badges.append("Goal Getter")
    elif own_goals:
        badges.append("Planner")
    return {"streak_days": streak, "level": 1 + len(badges), "badges": badges}


def _teen_card(account: dict) -> dict:
    account_id = account["account_id"]
    rule = rules_for(account_id)
    with db.tx(write=False) as conn:
        [paid] = conn.execute(
            "SELECT MAX(occurred_at) AS at FROM payments WHERE counterparty_account_id = ? "
            "AND category = 'allowance' AND status = 'posted'",
            (account_id,),
        ).fetchall()
    by_category = spent_by_category(account_id, _since(30))
    keys = (
        "allowance_paise",
        "frequency",
        "allowance_paused",
        "per_payment_paise",
        "weekly_paise",
        "blocked_categories",
        "frozen",
    )
    return {
        "account_id": account_id,
        "user_id": TEENS[account_id],
        "name": account["name"],
        "balance_paise": account["balance_paise"],
        **{k: rule[k] for k in keys},
        "spent_7d_paise": spent_last_days(account_id, 7),
        "spent_30d_paise": sum(by_category.values()),
        "spent_by_category": by_category,
        "last_allowance_at": paid["at"],
        "pending_approvals": len(approvals([account_id], "pending")),
        **_progress(account_id, rule, goals([account_id])),
    }


# --- overview and teen controls --------------------------------------------------


@router.get("/family/overview")
def overview(user: User = Depends(current_user)):
    teen_ids = [a for a in user.account_ids if a in TEENS]
    with db.tx(write=False):
        result = {"teens": [_teen_card(a) for a in ledger.accounts(teen_ids)]}
        if user.role == "owner":
            [parent] = ledger.accounts([PARENT])
            result["household"] = {
                "account_id": PARENT,
                "balance_paise": parent["balance_paise"],
                "spent_30d_paise": sum(spent_by_category(PARENT, _since(30)).values()),
                "budget_paise": sum(b["limit_paise"] for b in budgets([PARENT])),
                "allowance_total_paise": sum(t["allowance_paise"] for t in result["teens"]),
            }
    return result


@router.put("/family/teens/{account_id}/allowance")
def set_allowance(account_id: str, body: Allowance, user: User = Depends(require_owner)):
    _require_teen(account_id)
    with db.tx() as conn:
        conn.execute(
            "UPDATE fam_rules SET allowance_paise = ?, frequency = ?, allowance_paused = ? "
            "WHERE account_id = ?",
            (body.allowance_paise, body.frequency, body.paused, account_id),
        )
        _announce("allowance.updated", account_id, body.model_dump())
    return rules_for(account_id)


@router.post("/family/teens/{account_id}/allowance/pay")
def pay_allowance(account_id: str, body: PayAllowance, user: User = Depends(require_owner)):
    _require_teen(account_id)
    rule = rules_for(account_id)
    if rule["allowance_paused"] or not rule["allowance_paise"]:
        raise HTTPException(409, "this allowance is paused or zero")
    return submit_txn(
        {
            "idempotency_key": f"allowance:{account_id}:{body.idempotency_key}",
            "account_id": PARENT,
            "counterparty_account_id": account_id,
            "amount_paise": rule["allowance_paise"],
            "merchant": "Monthly Allowance",
            "source": "user",
        }
    )


@router.put("/family/teens/{account_id}/limits")
def set_limits(account_id: str, body: Limits, user: User = Depends(require_owner)):
    _require_teen(account_id)
    changes = body.model_dump(exclude_none=True)
    if "blocked_categories" in changes:
        changes["blocked_categories"] = json.dumps(sorted(set(changes["blocked_categories"])))
    with db.tx() as conn:
        for column, value in changes.items():  # column names come from the model above
            conn.execute(
                f"UPDATE fam_rules SET {column} = ? WHERE account_id = ?", (value, account_id)
            )
        rule = rules_for(account_id)
        _announce(
            "limit.updated",
            account_id,
            {k: rule[k] for k in ("per_payment_paise", "weekly_paise", "blocked_categories")},
        )
    return rule


@router.put("/family/teens/{account_id}/freeze")
def set_freeze(account_id: str, body: Freeze, user: User = Depends(require_owner)):
    _require_teen(account_id)
    with db.tx() as conn:
        conn.execute(
            "UPDATE fam_rules SET frozen = ? WHERE account_id = ?", (body.frozen, account_id)
        )
        _announce("account.freeze_changed", account_id, {"frozen": body.frozen})
    return rules_for(account_id)


# --- approvals -------------------------------------------------------------------


@router.get("/family/approvals")
def get_approvals(status: str | None = None, user: User = Depends(current_user)):
    return approvals([a for a in user.account_ids if a in TEENS], status)


@router.post("/family/approvals/{approval_id}/decision")
def decide(approval_id: str, body: Decision, user: User = Depends(require_owner)):
    with db.tx() as conn:
        row = conn.execute(
            "SELECT * FROM fam_approvals WHERE approval_id = ?", (approval_id,)
        ).fetchone()
        if row is None:
            raise HTTPException(404, "unknown approval")
        if row["status"] == "pending":
            conn.execute(
                "UPDATE fam_approvals SET status = ?, note = ?, decided_at = ? "
                "WHERE approval_id = ?",
                (body.decision, body.note, db.timestamp(now()), approval_id),
            )
            append_event(
                {
                    "type": "approval.decided",
                    "idempotency_key": f"{approval_id}:approval.decided",
                    "account_id": row["account_id"],
                    "source": "user",
                    "payload": {
                        "approval_id": approval_id,
                        "request_event_id": row["request_event_id"],
                        "decision": body.decision,
                        "note": body.note,
                    },
                }
            )
        elif row["status"] != body.decision:
            raise HTTPException(409, f"already {row['status']}")
    # Outside the transaction: if this is interrupted, recovery finishes it.
    result = resume_txn(row["request_event_id"], body.decision == "approved")
    return {"approval_id": approval_id, "decision": body.decision, "payment": result}


# --- expenses, budgets, goals ------------------------------------------------------


@router.get("/expenses/summary")
def expense_summary(account_id: str, month: str | None = None, user: User = Depends(current_user)):
    require_account(user, account_id)
    if month:
        try:
            first = date.fromisoformat(f"{month}-01")
        except ValueError:
            raise HTTPException(422, "month must be YYYY-MM") from None
        following = (first + timedelta(days=32)).replace(day=1)
        by_category = spent_by_category(account_id, first.isoformat(), following.isoformat())
    else:
        by_category = spent_by_category(account_id, _since(30))
    return {
        "account_id": account_id,
        "period": month or "last_30_days",
        "total_paise": sum(by_category.values()),
        "by_category": [{"category": c, "amount_paise": v} for c, v in by_category.items()],
    }


@router.get("/budgets")
def get_budgets(account_id: str | None = None, user: User = Depends(current_user)):
    if account_id:
        require_account(user, account_id)
    return budgets([account_id] if account_id else list(user.account_ids))


@router.post("/budgets")
def set_budget(body: Budget, user: User = Depends(require_owner)):
    require_account(user, body.account_id)
    with db.tx() as conn:
        conn.execute(
            "INSERT INTO fam_budgets VALUES (?, ?, ?, ?, 85) "
            "ON CONFLICT (account_id, category) DO UPDATE SET limit_paise = excluded.limit_paise",
            (f"bud_{body.account_id}_{body.category}", body.account_id, body.category, body.limit_paise),
        )
        budget = next(b for b in budgets([body.account_id]) if b["category"] == body.category)
        _announce(
            "budget.updated",
            body.account_id,
            {"category": body.category, "limit": body.limit_paise, "spent": budget["spent_paise"]},
        )
    return budget


@router.get("/goals")
def get_goals(account_id: str | None = None, user: User = Depends(current_user)):
    if account_id:
        require_account(user, account_id)
    return goals([account_id] if account_id else list(user.account_ids))


@router.post("/goals")
def create_goal(body: Goal, user: User = Depends(current_user)):
    require_account(user, body.account_id)
    goal_id = f"goal_{uuid.uuid4().hex[:12]}"
    with db.tx() as conn:
        conn.execute(
            "INSERT INTO fam_goals VALUES (?, ?, ?, ?, ?, 0, ?, ?, ?)",
            (
                goal_id, body.account_id, body.name, body.category, body.target_paise,
                body.monthly_paise, body.target_date.isoformat(), body.priority,
            ),
        )
        _announce(
            "goal.updated",
            body.account_id,
            {"name": body.name, "target": body.target_paise, "saved": 0},
        )
    return next(g for g in goals([body.account_id]) if g["id"] == goal_id)


@router.post("/goals/{goal_id}/contribute")
def contribute(goal_id: str, body: Contribution, user: User = Depends(current_user)):
    """Earmarks money already in the account. Nothing moves in the ledger."""
    with db.tx() as conn:
        goal = conn.execute("SELECT * FROM fam_goals WHERE id = ?", (goal_id,)).fetchone()
        if goal is None:
            raise HTTPException(404, "unknown goal")
        require_account(user, goal["account_id"])
        key = f"{goal_id}:{body.idempotency_key}"
        if conn.execute("SELECT 1 FROM fam_contributions WHERE key = ?", (key,)).fetchone():
            return goal
        [reserved] = conn.execute(
            "SELECT SUM(saved_paise) AS s FROM fam_goals WHERE account_id = ?",
            (goal["account_id"],),
        ).fetchall()
        added = min(body.amount_paise, goal["target_paise"] - goal["saved_paise"])
        if reserved["s"] + added > ledger.balance(goal["account_id"]):
            raise HTTPException(409, "not enough unreserved money in this account")
        saved = goal["saved_paise"] + added
        conn.execute("INSERT INTO fam_contributions VALUES (?)", (key,))
        conn.execute("UPDATE fam_goals SET saved_paise = ? WHERE id = ?", (saved, goal_id))
        _announce(
            "goal.updated",
            goal["account_id"],
            {"name": goal["name"], "target": goal["target_paise"], "saved": saved},
        )
    return {**goal, "saved_paise": saved}


@router.post("/demo/reset")
def reset(user: User = Depends(require_owner)):
    from business import simulator

    simulator.stop()
    seed.reset_database()
    return {"reset": True}
