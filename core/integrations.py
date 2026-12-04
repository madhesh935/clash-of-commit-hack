"""Finds the other modules' functions and routers, falling back to stubs.

Expected from the other team members:
    from business import categorize, build_seed
    from family import check_spend, create_approval
    business.router.router / family.router.router   (FastAPI APIRouter)

A module that does not exist yet is skipped. A module that exists but fails to
import raises, so real bugs are never hidden behind a stub.
"""

import importlib

from . import stubs


def _optional(name: str):
    try:
        return importlib.import_module(name)
    except ModuleNotFoundError as error:
        if error.name and (name == error.name or name.startswith(error.name + ".")):
            return None
        raise


def _function(package: str, name: str):
    return getattr(_optional(package), name, None) or getattr(stubs, name)


def categorize(merchant, description, amount_paise, direction):
    return _function("business", "categorize")(merchant, description, amount_paise, direction)


def build_seed(seed=42):
    return _function("business", "build_seed")(seed=seed)


def check_spend(account_id, amount_paise, category):
    return _function("family", "check_spend")(account_id, amount_paise, category)


def create_approval(request_event_id, account_id, reason):
    return _function("family", "create_approval")(request_event_id, account_id, reason)


def status() -> dict[str, str]:
    """Which implementation each function currently resolves to."""
    result = {}
    for package, name in (
        ("business", "categorize"),
        ("business", "build_seed"),
        ("family", "check_spend"),
        ("family", "create_approval"),
    ):
        result[name] = "stub" if _function(package, name) is getattr(stubs, name) else package
    return result


def routers() -> list:
    found = []
    for package in ("family", "business"):
        router = getattr(_optional(f"{package}.router"), "router", None)
        if router is not None:
            found.append(router)
    return found
