"""Reads that combine the business tables with the ledger."""

from datetime import date, timedelta

from core import db
from core.events import SQL_LOCAL, now, today

SHOP = "acc_business_01"


def cashflow(start: date | None = None, end: date | None = None) -> dict:
    end = end or today()
    start = max(start or end - timedelta(days=29), end - timedelta(days=366))
    with db.tx(write=False) as conn:
        rows = conn.execute(
            f"SELECT date(e.occurred_at, '{SQL_LOCAL}') AS day, l.amount_paise AS signed, p.category "
            "FROM ledger_entries l JOIN events e ON e.seq = l.event_seq "
            "JOIN payments p ON p.request_event_id = l.request_event_id "
            "WHERE l.account_id = ?",
            (SHOP,),
        ).fetchall()
    days = {
        (start + timedelta(days=i)).isoformat(): [0, 0] for i in range((end - start).days + 1)
    }
    opening = sum(r["signed"] for r in rows if r["day"] < start.isoformat())
    for row in rows:
        if row["day"] not in days:
            continue
        if row["category"] == "opening_balance":
            opening += row["signed"]
        else:
            days[row["day"]][0 if row["signed"] > 0 else 1] += abs(row["signed"])
    series, balance = [], opening
    for day, (money_in, money_out) in days.items():
        balance += money_in - money_out
        series.append(
            {"date": day, "in_paise": money_in, "out_paise": money_out, "balance_paise": balance}
        )
    total_in = sum(p["in_paise"] for p in series)
    total_out = sum(p["out_paise"] for p in series)
    return {
        "from": start.isoformat(),
        "to": end.isoformat(),
        "money_in_paise": total_in,
        "money_out_paise": total_out,
        "net_paise": total_in - total_out,
        "series": series,
    }


def supplies_spent(days: int) -> int:
    since = db.timestamp(now() - timedelta(days=days))
    with db.tx(write=False) as conn:
        return conn.execute(
            "SELECT COALESCE(SUM(amount_paise), 0) AS s FROM payments WHERE account_id = ? "
            "AND category = 'supplies' AND direction = 'debit' AND status = 'posted' "
            "AND occurred_at >= ?",
            (SHOP, since),
        ).fetchone()["s"]


def inventory(sku: str | None = None) -> list[dict]:
    with db.tx(write=False) as conn:
        rows = conn.execute(
            "SELECT i.*, i.base_qty + COALESCE((SELECT SUM(m.qty_delta) FROM biz_movements m "
            "  JOIN payments p ON p.idempotency_key = m.payment_key AND p.status = 'posted' "
            "  WHERE m.sku = i.sku), 0) AS qty "
            "FROM biz_inventory i WHERE (? IS NULL OR i.sku = ?) ORDER BY i.sku",
            (sku, sku),
        ).fetchall()
    for row in rows:
        del row["base_qty"]
        row["value_paise"] = row["qty"] * row["unit_cost_paise"]
        if row["qty"] <= row["reorder_level"] * 0.6:
            row["status"] = "critical"
        elif row["qty"] <= row["reorder_level"]:
            row["status"] = "low_stock"
        else:
            row["status"] = "healthy"
    return rows


def item(sku: str) -> dict | None:
    found = inventory(sku)
    return found[0] if found else None


def invoices() -> list[dict]:
    """Status comes from the payments: paid once a payment for it is posted."""
    with db.tx(write=False) as conn:
        rows = conn.execute("SELECT * FROM biz_invoices ORDER BY due_date").fetchall()
        paid = {
            r["idempotency_key"].split(":")[1]
            for r in conn.execute(
                "SELECT idempotency_key FROM payments "
                "WHERE status = 'posted' AND idempotency_key LIKE 'invoice:%'"
            ).fetchall()
        }
    for row in rows:
        late = (today() - date.fromisoformat(row["due_date"])).days
        row["status"] = "paid" if row["id"] in paid else "overdue" if late > 0 else "pending"
        row["days_overdue"] = late if row["status"] == "overdue" else 0
        row["aging_bucket"] = (
            "0-30" if late <= 30 else "31-60" if late <= 60 else "61-90" if late <= 90 else "90+"
        )
    return rows


def invoice(invoice_id: str) -> dict | None:
    return next((i for i in invoices() if i["id"] == invoice_id), None)


def payment_key(invoice_id: str) -> str:
    """The same key until a payment fails, so a retry never pays twice."""
    with db.tx(write=False) as conn:
        [failed] = conn.execute(
            "SELECT COUNT(*) AS n FROM payments WHERE status = 'failed' "
            "AND idempotency_key LIKE ?",
            (f"invoice:{invoice_id}:%",),
        ).fetchall()
    return f"invoice:{invoice_id}:{failed['n']}"
