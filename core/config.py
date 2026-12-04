import os
from pathlib import Path

DEFAULT_DATABASE_PATH = Path(__file__).parent / "finnexus.db"


def database_path() -> str:
    return os.environ.get("FINNEXUS_DB") or str(DEFAULT_DATABASE_PATH)


# Sandbox-only secret. It is stable across restarts so that tokens stay valid
# and the frontend can reconnect after the backend comes back.
SECRET = os.environ.get("FINNEXUS_SECRET", "finnexus-sandbox-secret")

CORS_ORIGINS = os.environ.get("FINNEXUS_CORS_ORIGINS", "http://localhost:3000").split(",")

EXT_WORLD = "ext_world"

ACCOUNTS = {
    "acc_personal_01": ("personal", "Personal"),
    "acc_parent_01": ("family_parent", "Family (parent)"),
    "acc_business_01": ("business", "Business"),
    "acc_teen_01": ("family_teen", "Teen 1"),
    "acc_teen_02": ("family_teen", "Teen 2"),
    "acc_teen_03": ("family_teen", "Teen 3"),
}

USERS = {
    "user_owner": ("owner", list(ACCOUNTS)),
    "user_teen_01": ("teen", ["acc_teen_01"]),
    "user_teen_02": ("teen", ["acc_teen_02"]),
    "user_teen_03": ("teen", ["acc_teen_03"]),
}


def account_type(account_id: str | None) -> str | None:
    return ACCOUNTS[account_id][0] if account_id in ACCOUNTS else None
