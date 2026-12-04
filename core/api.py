"""Person 2's REST endpoints."""

import uuid
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, Field, StrictInt

from . import anomaly, auth, config, db, forecast, ledger, payments, replay
from .auth import User, current_user, require_account, require_owner
from .events import events_after, last_seq, recent_events

router = APIRouter()


class Login(BaseModel):
    user_id: str


class Transaction(BaseModel):
    idempotency_key: str = Field(min_length=1, max_length=200)
    account_id: str
    amount_paise: StrictInt = Field(gt=0, le=10**12)
    merchant: str = Field(min_length=1, max_length=200)
    description: str = Field(default="", max_length=500)
    direction: Literal["debit", "credit"] = "debit"
    counterparty_account_id: str | None = None


class Scenario(BaseModel):
    account_id: str
    days: int = Field(default=30, ge=1, le=365)
    income_change_pct: float = Field(default=0, ge=-100, le=500)
    expense_change_pct: float = Field(default=0, ge=-100, le=500)
    invoice_delay_days: int = Field(default=0, ge=0, le=365)
    one_off_expense_paise: StrictInt = Field(default=0, ge=0, le=10**12)
    monthly_investment_paise: StrictInt = Field(default=0, ge=0, le=10**12)


class DemoAnomaly(BaseModel):
    account_id: str = "acc_business_01"


@router.post("/auth/login")
def login(body: Login):
    user = auth.user_for(body.user_id)
    if user is None:
        raise HTTPException(404, "unknown demo user")
    return {
        "token": auth.make_token(user.user_id),
        "user_id": user.user_id,
        "role": user.role,
        "accounts": list(user.account_ids),
    }


@router.get("/snapshot")
def get_snapshot(user: User = Depends(current_user)):
    """Everything a screen needs, read at one moment, with the seq to stream from."""
    ids = list(user.account_ids)
    with db.tx(write=False):
        return {
            "last_seq": last_seq(),
            "user": {"user_id": user.user_id, "role": user.role, "accounts": ids},
            "accounts": ledger.accounts(ids),
            "transactions": ledger.entries(ids, 1000),
            "pending": payments.open_payments(ids),
            "anomalies": anomaly.flagged(ids),
            "events": recent_events(ids, 300),
        }


@router.get("/accounts")
def get_accounts(user: User = Depends(current_user)):
    return ledger.accounts(list(user.account_ids))


@router.get("/transactions")
def get_transactions(
    account_id: str,
    limit: int = Query(200, ge=1, le=1000),
    user: User = Depends(current_user),
):
    require_account(user, account_id)
    return ledger.history(account_id, limit)


@router.post("/transactions")
def post_transaction(body: Transaction, user: User = Depends(current_user)):
    require_account(user, body.account_id)
    if body.direction == "credit":
        if user.role != "owner":
            raise HTTPException(403, "only the owner can record incoming money")
        # Receiving from one of our own accounts takes money out of it.
        if body.counterparty_account_id in config.ACCOUNTS:
            require_account(user, body.counterparty_account_id)
    return payments.submit_txn({**body.model_dump(), "source": "user"})


@router.get("/events")
def get_events(
    after_seq: int = Query(0, ge=0),
    limit: int = Query(500, ge=1, le=5000),
    user: User = Depends(current_user),
):
    return events_after(after_seq, list(user.account_ids), limit)


@router.get("/anomalies")
def get_anomalies(account_id: str | None = None, user: User = Depends(current_user)):
    if account_id is None:
        return anomaly.flagged(list(user.account_ids))
    require_account(user, account_id)
    return anomaly.flagged([account_id])


@router.get("/forecast")
def get_forecast(
    account_id: str,
    days: int = Query(30, ge=1, le=365),
    user: User = Depends(current_user),
):
    require_account(user, account_id)
    return forecast.forecast(account_id, days)


@router.post("/forecast/scenario")
def post_scenario(body: Scenario, user: User = Depends(current_user)):
    require_account(user, body.account_id)
    return forecast.forecast(**body.model_dump())


@router.post("/demo/anomaly")
def demo_anomaly(body: DemoAnomaly | None = None, user: User = Depends(require_owner)):
    account_id = (body or DemoAnomaly()).account_id
    require_account(user, account_id)
    run = uuid.uuid4().hex
    payment = {
        "account_id": account_id,
        "amount_paise": 125_000,
        "merchant": "Metro Wholesale",
        "description": "demo payment",
        "source": "sandbox",
    }
    first = payments.submit_txn({**payment, "idempotency_key": f"demo-anomaly:{run}:1"})
    second = payments.submit_txn({**payment, "idempotency_key": f"demo-anomaly:{run}:2"})
    with db.tx(write=False) as conn:
        flagged = conn.execute(
            "SELECT 1 FROM events WHERE idempotency_key = ?",
            (f"demo-anomaly:{run}:2:anomaly.flagged:near_duplicate",),
        ).fetchone()
    return {"original": first, "duplicate": second, "flagged": flagged is not None}


@router.post("/demo/payment-failure")
def demo_payment_failure(user: User = Depends(require_owner)):
    payments.arm_failure()
    return {"armed": True}


@router.post("/demo/replay")
def demo_replay(user: User = Depends(require_owner)):
    return replay.replay()
