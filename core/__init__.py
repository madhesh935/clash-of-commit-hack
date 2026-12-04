"""FinNexus OS backend core (Person 2).

Persons 3 and 4 import from here:

    from core import submit_txn, resume_txn, append_event
    from core import db                      # db.tx() joins core's transaction
    from core.auth import current_user       # FastAPI dependency
"""

from .events import append_event
from .payments import PaymentError, PaymentInterrupted, resume_txn, submit_txn

__all__ = [
    "append_event",
    "submit_txn",
    "resume_txn",
    "PaymentError",
    "PaymentInterrupted",
]
