import os
from pathlib import Path

DEFAULT_DATABASE_PATH = Path(__file__).parent / "finnexus.db"


def database_path() -> str:
    return os.environ.get("FINNEXUS_DB") or str(DEFAULT_DATABASE_PATH)


# Sandbox-only secret. It is stable across restarts so that tokens stay valid
# and the frontend can reconnect after the backend comes back.
SECRET = os.environ.get("FINNEXUS_SECRET", "finnexus-sandbox-secret")

CORS_ORIGINS = os.environ.get("FINNEXUS_CORS_ORIGINS", "http://localhost:3000,http://127.0.0.1:3000").split(",")

EXT_WORLD = "ext_world"

ACCOUNTS = {
    "acc_personal_01": ("personal", "Arjun Personal"),
    "acc_parent_01": ("family_parent", "Sharma Family Vault"),
    "acc_business_01": ("business", "Sharma Retail & Supply Co."),
    "acc_teen_01": ("family_teen", "Aarav Sharma"),
    "acc_teen_02": ("family_teen", "Diya Sharma"),
    "acc_teen_03": ("family_teen", "Rohan Sharma"),
}

# A forecast reports a shortage when the balance falls below this (paise).
SHORTAGE_FLOOR = {
    "personal": 5_000_000,
    "family_parent": 1_000_000,
    "business": 15_000_000,
    "family_teen": 0,
}

USERS = {
    "user_owner": ("owner", list(ACCOUNTS)),
    "user_teen_01": ("teen", ["acc_teen_01"]),
    "user_teen_02": ("teen", ["acc_teen_02"]),
    "user_teen_03": ("teen", ["acc_teen_03"]),
}


def account_type(account_id: str | None) -> str | None:
    return ACCOUNTS[account_id][0] if account_id in ACCOUNTS else None
