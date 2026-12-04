"""Demo login: pick a seeded user, get a signed token. No passwords, sandbox only."""

import hashlib
import hmac
from dataclasses import dataclass

from fastapi import Depends, HTTPException
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer

from . import config


@dataclass(frozen=True)
class User:
    user_id: str
    role: str  # "owner" or "teen"
    account_ids: tuple[str, ...]


def _sign(user_id: str) -> str:
    return hmac.new(config.SECRET.encode(), user_id.encode(), hashlib.sha256).hexdigest()


def user_for(user_id: str) -> User | None:
    if user_id not in config.USERS:
        return None
    role, accounts = config.USERS[user_id]
    return User(user_id, role, tuple(accounts))


def make_token(user_id: str) -> str:
    return f"{user_id}.{_sign(user_id)}"


def verify(token: str) -> User | None:
    user_id, _, signature = token.partition(".")
    if not hmac.compare_digest(signature.encode(), _sign(user_id).encode()):
        return None
    return user_for(user_id)


_bearer = HTTPBearer(auto_error=False)


def current_user(credentials: HTTPAuthorizationCredentials | None = Depends(_bearer)) -> User:
    user = verify(credentials.credentials) if credentials else None
    if user is None:
        raise HTTPException(401, "missing or invalid token")
    return user


def require_owner(user: User = Depends(current_user)) -> User:
    if user.role != "owner":
        raise HTTPException(403, "owner only")
    return user


def require_account(user: User, account_id: str) -> None:
    if account_id not in user.account_ids:
        raise HTTPException(403, "you cannot access this account")
