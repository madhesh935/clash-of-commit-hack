"""Business endpoints: cash flow, sales, inventory, invoices, insights, simulator."""

from datetime import date, timedelta

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, Field, StrictInt

from core import append_event, db, ledger, submit_txn
from core.auth import User, current_user, require_account, require_owner

from . import insights, records, simulator
from .rules import CATEGORIES

router = APIRouter()


class NewItem(BaseModel):
    sku: str = Field(min_length=1, max_length=40, pattern=r"^[A-Za-z0-9_-]+$")
    name: str = Field(min_length=1, max_length=100)
    category: str = Field(default="General", max_length=40)
    qty: StrictInt = Field(ge=0, le=10**6)
    unit_cost_paise: StrictInt = Field(gt=0, le=10**9)
    unit_price_paise: StrictInt = Field(gt=0, le=10**9)
    reorder_level: StrictInt = Field(ge=0, le=10**6)


class Movement(BaseModel):
    qty_delta: StrictInt = Field(ge=-100_000, le=100_000)
    idempotency_key: str = Field(min_length=1, max_length=100)


class SimulatorStart(BaseModel):
    interval_seconds: float = Field(default=4, ge=1, le=60)


@router.get("/categories")
def categories():
    return CATEGORIES


@router.get("/business/cashflow")
def cashflow(
    from_: date | None = Query(None, alias="from"),
    to: date | None = None,
    user: User = Depends(require_owner),
):
    return records.cashflow(from_, to)


@router.get("/business/sales")
def sales(days: int = Query(30, ge=1, le=365), user: User = Depends(require_owner)):
    since = (records.today() - timedelta(days=days)).isoformat()
    items = [
        e
        for e in ledger.entries([records.SHOP], 1000)
        if e["direction"] == "credit" and e["category"] == "sales" and e["occurred_at"][:10] >= since
    ]
    return {"total_paise": sum(i["amount_paise"] for i in items), "count": len(items), "items": items}


@router.get("/business/inventory")
def inventory(user: User = Depends(require_owner)):
    items = records.inventory()
    return {
        "items": items,
        "inventory_value_paise": sum(i["value_paise"] for i in items),
        "expenses_30d_paise": records.supplies_spent(30),
    }


@router.post("/business/inventory")
def add_item(body: NewItem, user: User = Depends(require_owner)):
    with db.tx() as conn:
        if conn.execute("SELECT 1 FROM biz_inventory WHERE sku = ?", (body.sku,)).fetchone():
            raise HTTPException(409, "that SKU already exists")
        conn.execute(
            "INSERT INTO biz_inventory VALUES (?, ?, ?, ?, ?, ?, ?)",
            (
                body.sku, body.name, body.category, body.qty,
                body.unit_cost_paise, body.unit_price_paise, body.reorder_level,
            ),
        )
        append_event(
            {
                "type": "inventory.moved",
                "account_id": records.SHOP,
                "source": "user",
                "payload": {
                    "sku": body.sku,
                    "qty_delta": body.qty,
                    "unit_cost_paise": body.unit_cost_paise,
                },
            }
        )
    return records.item(body.sku)


@router.post("/business/inventory/{sku}/move")
def move(sku: str, body: Movement, user: User = Depends(require_owner)):
    """Restock (positive) pays the supplier; sell (negative) records the sale."""
    if body.qty_delta == 0:
        raise HTTPException(422, "qty_delta must not be zero")
    item = records.item(sku)
    if item is None:
        raise HTTPException(404, "unknown SKU")
    key = f"stock:{sku}:{body.idempotency_key}"
    buying = body.qty_delta > 0
    with db.tx() as conn:
        seen = conn.execute("SELECT 1 FROM biz_movements WHERE payment_key = ?", (key,)).fetchone()
        if not seen:
            if item["qty"] + body.qty_delta < 0:
                raise HTTPException(409, "not enough stock")
            # Counted only once the payment with this key is posted.
            conn.execute("INSERT INTO biz_movements VALUES (?, ?, ?)", (key, sku, body.qty_delta))
    unit = item["unit_cost_paise"] if buying else item["unit_price_paise"]
    result = submit_txn(
        {
            "idempotency_key": key,
            "account_id": records.SHOP,
            "direction": "debit" if buying else "credit",
            "amount_paise": abs(body.qty_delta) * unit,
            "merchant": "Metro Wholesale Supplies" if buying else "Counter sales",
            "description": f"{abs(body.qty_delta)} x {item['name']}",
            "source": "user",
        }
    )
    if result["status"] == "posted":
        append_event(
            {
                "type": "inventory.moved",
                "idempotency_key": f"{key}:inventory.moved",
                "account_id": records.SHOP,
                "source": "user",
                "payload": {
                    "sku": sku,
                    "qty_delta": body.qty_delta,
                    "unit_cost_paise": item["unit_cost_paise"],
                },
            }
        )
    return {**result, "item": records.item(sku)}


@router.get("/business/invoices")
def invoices(
    status: str | None = None, kind: str | None = None, user: User = Depends(require_owner)
):
    return [
        i
        for i in records.invoices()
        if status in (None, i["status"]) and kind in (None, i["kind"])
    ]


@router.post("/business/invoices/{invoice_id}/pay")
def pay_invoice(invoice_id: str, user: User = Depends(require_owner)):
    """Collect a receivable or settle a bill, once."""
    invoice = records.invoice(invoice_id)
    if invoice is None:
        raise HTTPException(404, "unknown invoice")
    receivable = invoice["kind"] == "receivable"
    result = submit_txn(
        {
            "idempotency_key": records.payment_key(invoice_id),
            "account_id": invoice["account_id"],
            "direction": "credit" if receivable else "debit",
            "amount_paise": invoice["amount_paise"],
            "merchant": invoice["party"],
            "description": f"{'Invoice' if receivable else 'Bill'} {invoice['number']}",
            "source": "user",
        }
    )
    if result["status"] == "posted":
        append_event(
            {
                "type": "invoice.updated",
                "idempotency_key": f"invoice.updated:{result['request_event_id']}",
                "account_id": invoice["account_id"],
                "source": "user",
                "payload": {"id": invoice_id, "due_date": invoice["due_date"], "status": "paid"},
            }
        )
        insights.publish()
    return {**result, "invoice": records.invoice(invoice_id)}


@router.get("/insights")
def get_insights(account_id: str | None = None, user: User = Depends(current_user)):
    if account_id:
        require_account(user, account_id)
    return insights.compute([account_id] if account_id else list(user.account_ids))


@router.get("/demo/simulator")
def simulator_status(user: User = Depends(require_owner)):
    return simulator.status()


@router.post("/demo/simulator/start")
def simulator_start(body: SimulatorStart | None = None, user: User = Depends(require_owner)):
    simulator.start((body or SimulatorStart()).interval_seconds)
    return simulator.status()


@router.post("/demo/simulator/stop")
def simulator_stop(user: User = Depends(require_owner)):
    simulator.stop()
    return simulator.status()


@router.post("/demo/simulator/next")
def simulator_next(user: User = Depends(require_owner)):
    return simulator.step()
