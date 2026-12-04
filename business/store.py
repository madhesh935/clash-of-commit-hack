"""Business tables. Quantities and invoice status are derived from payments, so a
payment interrupted half-way cannot leave the records disagreeing with money."""

from core import db

_SCHEMA = (
    """CREATE TABLE IF NOT EXISTS biz_inventory (
        sku TEXT PRIMARY KEY, name TEXT NOT NULL, category TEXT NOT NULL,
        base_qty INTEGER NOT NULL, unit_cost_paise INTEGER NOT NULL,
        unit_price_paise INTEGER NOT NULL, reorder_level INTEGER NOT NULL)""",
    # A movement counts once the payment with the same key is posted.
    """CREATE TABLE IF NOT EXISTS biz_movements (
        payment_key TEXT PRIMARY KEY, sku TEXT NOT NULL, qty_delta INTEGER NOT NULL)""",
    """CREATE TABLE IF NOT EXISTS biz_invoices (
        id TEXT PRIMARY KEY, kind TEXT NOT NULL, account_id TEXT NOT NULL,
        party TEXT NOT NULL, number TEXT NOT NULL, amount_paise INTEGER NOT NULL,
        due_date TEXT NOT NULL)""",
)


def init_schema() -> None:
    with db.tx() as conn:
        for statement in _SCHEMA:
            conn.execute(statement)


def is_empty() -> bool:
    with db.tx(write=False) as conn:
        return not conn.execute("SELECT 1 FROM biz_inventory LIMIT 1").fetchall()


def load_seed(data: dict) -> None:
    with db.tx() as conn:
        for table in ("biz_inventory", "biz_movements", "biz_invoices"):
            conn.execute(f"DELETE FROM {table}")
        for item in data.get("inventory", []):
            conn.execute(
                "INSERT INTO biz_inventory VALUES (?, ?, ?, ?, ?, ?, ?)",
                (
                    item["sku"], item["name"], item["category"], item["qty"],
                    item["unit_cost_paise"], item["unit_price_paise"], item["reorder_level"],
                ),
            )
        for invoice in data.get("invoices", []):
            conn.execute(
                "INSERT INTO biz_invoices VALUES (?, ?, ?, ?, ?, ?, ?)",
                (
                    invoice["id"], invoice["kind"], invoice["account_id"], invoice["party"],
                    invoice["number"], invoice["amount_paise"], invoice["due_date"],
                ),
            )
