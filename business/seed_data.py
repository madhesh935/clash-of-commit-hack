"""Synthetic history for the Sharma household and shop.

The random seed is fixed and every date is relative to today, so the demo looks
the same on any day: there is always an overdue invoice, and the shop is always
heading below its safety balance within a month.
"""

import random
from datetime import datetime, timedelta, timezone

from core.events import LOCAL
HISTORY_DAYS = 90

# Balances the accounts end up with after the history (paise).
CLOSING = {
    "acc_personal_01": 48_500_000,
    "acc_parent_01": 12_500_000,
    "acc_business_01": 42_000_000,
    "acc_teen_01": 385_000,
    "acc_teen_02": 420_000,
    "acc_teen_03": 195_000,
}


def build_seed(seed=42):
    rng = random.Random(seed)
    today = datetime.now(LOCAL).date()
    transactions: list[dict] = []

    def add(days_ago, hour, account_id, direction, rupees, merchant, counterparty="ext_world"):
        day = today - timedelta(days=days_ago)
        at = datetime(day.year, day.month, day.day, hour, rng.randrange(60), tzinfo=LOCAL)
        transactions.append(
            {
                "account_id": account_id,
                "counterparty_account_id": counterparty,
                "direction": direction,
                "amount_paise": int(rupees) * 100,
                "merchant": merchant,
                "description": "",
                "occurred_at": at.astimezone(timezone.utc).isoformat(),
            }
        )

    personal, family, shop = "acc_personal_01", "acc_parent_01", "acc_business_01"
    teens = {"acc_teen_01": 5000, "acc_teen_02": 4500, "acc_teen_03": 3000}

    for d in range(HISTORY_DAYS, 0, -1):
        # --- the shop: sells a little less than it spends
        add(d, 11, shop, "credit", rng.randint(12000, 24000), "Kaveri Supermart Hub")
        add(d, 20, shop, "credit", rng.randint(9000, 19000), "Counter sales")
        add(d, 10, shop, "debit", rng.randint(21500, 33500), "Metro Wholesale Supplies")
        if d % 7 == 3:
            add(d, 15, shop, "debit", rng.randint(31000, 39000), "Sri Lakshmi Wholesale Packaging")
        if d % 30 == 28:
            add(d, 12, shop, "debit", 85000, "Brigade Gateway Warehouse Rent")
            add(d, 17, shop, "debit", 130000, "Staff Payroll")
            add(d, 18, shop, "debit", 50000, "Owner Draw", personal)
        if d % 30 == 11:
            add(d, 16, shop, "debit", rng.randint(10000, 14000), "BESCOM Electricity Board")

        # --- the owner
        if d % 30 == 1:
            add(d, 9, personal, "credit", 110000, "Apex Tech Solutions Salary")
        if d % 30 == 29:
            add(d, 11, personal, "debit", 26000, "Brigade Gateway Residences")
            add(d, 12, personal, "debit", 35000, "Family Transfer", family)
        if d % 3 == 0:
            add(d, 19, personal, "debit", rng.randint(900, 2200), "Swiggy Instamart")
        if d % 2 == 0:
            add(d, 21, personal, "debit", rng.randint(250, 700), rng.choice(["Zomato", "Swiggy", "Third Wave Coffee"]))
        if d % 7 == 2:
            add(d, 8, personal, "debit", rng.randint(300, 600), "Namma Metro SmartCard")
        if d % 30 == 20:
            add(d, 13, personal, "debit", rng.randint(2000, 2800), "BESCOM Electricity Board")
        if d % 15 == 6:
            add(d, 22, personal, "debit", rng.randint(2000, 5500), "Amazon India")
        if d % 10 == 4:
            add(d, 20, personal, "debit", rng.randint(500, 1500), rng.choice(["Netflix India", "BookMyShow"]))

        # --- the household
        if d % 7 == 5:
            add(d, 10, family, "debit", rng.randint(2000, 3000), "Family Grocers")
        if d % 30 == 14:
            add(d, 11, family, "debit", 8000, "Greenwood School Fee")

        # --- allowances, and what the teens do with them
        for index, (teen, allowance) in enumerate(teens.items()):
            if d % 30 == 27:
                add(d, 9, family, "debit", allowance, "Monthly Allowance", teen)
            if d % 7 == index + 1:
                add(d, 13, teen, "debit", round(allowance * rng.uniform(0.14, 0.19)), "School Canteen")
            if d % 15 == index + 8:
                merchant = rng.choice(["BookMyShow", "Sapna Book House", "Namma Metro SmartCard"])
                add(d, 17, teen, "debit", round(allowance * rng.uniform(0.07, 0.12)), merchant)

    # Open every account with whatever makes it end at its closing balance.
    net = dict.fromkeys(CLOSING, 0)
    for item in transactions:
        sign = -1 if item["direction"] == "debit" else 1
        net[item["account_id"]] += sign * item["amount_paise"]
        if item["counterparty_account_id"] in net:
            net[item["counterparty_account_id"]] -= sign * item["amount_paise"]
    accounts = [
        {"account_id": a, "opening_balance_paise": max(0, closing - net[a])}
        for a, closing in CLOSING.items()
    ]

    def bill(ident, kind, party, number, rupees, due_in_days):
        return {
            "id": ident,
            "kind": kind,
            "account_id": shop,
            "party": party,
            "number": number,
            "amount_paise": rupees * 100,
            "due_date": (today + timedelta(days=due_in_days)).isoformat(),
            "status": "pending",
        }

    invoices = [
        bill("inv_001", "receivable", "Deccan Logistics Co.", "INV-879", 84000, -12),
        bill("inv_002", "receivable", "SouthSide Pharmacy Network", "INV-902", 60000, 18),
        bill("bill_001", "payable", "Sri Lakshmi Wholesale Packaging", "BILL-7712", 95000, 9),
        bill("bill_002", "payable", "BlueDart Commercial Freight", "BILL-7745", 38000, 21),
        bill("bill_003", "payable", "EcoPolymer India Pvt Ltd", "BILL-7690", 48000, -4),
    ]

    def item(sku, name, category, qty, cost, price, reorder):
        return {
            "sku": sku,
            "name": name,
            "category": category,
            "qty": qty,
            "unit_cost_paise": cost * 100,
            "unit_price_paise": price * 100,
            "reorder_level": reorder,
        }

    inventory = [
        item("PKG-KRF-101", "Corrugated Kraft Shipping Box", "Packaging", 1420, 42, 65, 500),
        item("LBL-THM-204", "Thermal Shipping Labels (1000)", "Consumables", 110, 185, 270, 150),
        item("WRP-BIO-308", "Biodegradable Bubble Wrap 100m", "Protective", 34, 920, 1350, 60),
        item("TAP-SEC-412", "Tamper-Evident Tape (Box of 48)", "Consumables", 290, 145, 210, 100),
        item("EQP-SCN-509", "Barcode Handheld Scanner", "Hardware", 18, 3400, 4950, 20),
    ]
    return {
        "users": [],
        "accounts": accounts,
        "transactions": transactions,
        "invoices": invoices,
        "inventory": inventory,
    }
