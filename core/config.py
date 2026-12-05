import os
import secrets
from pathlib import Path

DEFAULT_DATABASE_PATH = Path(__file__).parent / "finnexus.db"


def database_path() -> str:
    return os.environ.get("FINNEXUS_DB") or str(DEFAULT_DATABASE_PATH)


SECRET_FILE = Path(__file__).parent / ".secret"  # git-ignored


def _signing_secret() -> str:
    """FINNEXUS_SECRET, or else a random secret kept in SECRET_FILE.

    Never a fixed value in the code, which anyone could read and use to forge
    tokens. Kept in a file so that tokens stay valid across restarts and the
    frontend can reconnect after the backend comes back.
    """
    if os.environ.get("FINNEXUS_SECRET"):
        return os.environ["FINNEXUS_SECRET"]
    try:
        with SECRET_FILE.open("x", encoding="utf-8") as file:  # "x": never overwrite another process's
            file.write(secrets.token_hex(32))
    except FileExistsError:
        pass
    except OSError:  # read-only disk: tokens then last until the next restart
        return secrets.token_hex(32)
    return SECRET_FILE.read_text(encoding="utf-8").strip()


SECRET = _signing_secret()


def _origins(raw: str) -> list[str]:
    """Comma-separated origins. Forgives spaces, quotes and a trailing slash,
    which browsers never send and which would otherwise silently block CORS."""
    return [o.strip().strip("\"'").rstrip("/") for o in raw.split(",") if o.strip().strip("\"'")]


CORS_ORIGINS = _origins(
    os.environ.get("FINNEXUS_CORS_ORIGINS", "http://localhost:3000,http://127.0.0.1:3000")
)
# Optional regular expression for hosts that give every deployment its own address,
# e.g. Vercel: https://my-app(-[a-z0-9-]+)?\.vercel\.app
CORS_ORIGIN_REGEX = os.environ.get("FINNEXUS_CORS_ORIGIN_REGEX", "").strip() or None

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
