"""Sends sandbox transactions through submit_txn(), one at a time."""

import logging
import threading
import uuid

from core import PaymentInterrupted, submit_txn

from . import insights

log = logging.getLogger("finnexus.simulator")

# account, direction, merchant, base amount in rupees
_STREAM = [
    ("acc_business_01", "credit", "Kaveri Supermart Hub", 6000),
    ("acc_personal_01", "debit", "Swiggy Instamart", 420),
    ("acc_business_01", "credit", "Counter sales", 2400),
    ("acc_parent_01", "debit", "Family Grocers", 700),
    ("acc_business_01", "debit", "Metro Wholesale Supplies", 5200),
    ("acc_personal_01", "debit", "Third Wave Coffee", 180),
    ("acc_teen_02", "debit", "School Canteen", 60),
    ("acc_business_01", "credit", "Counter sales", 3600),
    ("acc_personal_01", "debit", "Namma Metro SmartCard", 120),
    ("acc_personal_01", "debit", "Amazon India", 650),
]

_lock = threading.Lock()
_thread: threading.Thread | None = None
_stop = threading.Event()
_count = 0


def step() -> dict:
    """Send the next transaction."""
    global _count
    with _lock:
        n = _count
        _count += 1
    account_id, direction, merchant, base = _STREAM[n % len(_STREAM)]
    # Amounts step by 5% so that normal traffic does not look like duplicates.
    rupees = round(base * (1 + 0.05 * ((n // len(_STREAM)) % 17)))
    result = submit_txn(
        {
            "idempotency_key": f"sim:{uuid.uuid4().hex}",
            "account_id": account_id,
            "direction": direction,
            "amount_paise": rupees * 100,
            "merchant": merchant,
            "source": "sandbox",
        }
    )
    if n % len(_STREAM) == len(_STREAM) - 1:
        insights.publish()
    return {**result, "account_id": account_id, "merchant": merchant, "amount_paise": rupees * 100}


def _run(interval: float, stop_event: threading.Event) -> None:
    while not stop_event.wait(interval):
        try:
            step()
        except PaymentInterrupted:
            log.warning("a simulated payment was interrupted; recovery will finish it")
        except Exception:
            log.exception("simulator step failed")


def start(interval: float = 4) -> None:
    global _thread, _stop
    stop()
    with _lock:
        _stop = threading.Event()
        _thread = threading.Thread(target=_run, args=(interval, _stop), daemon=True)
        _thread.start()


def stop() -> None:
    global _thread
    with _lock:
        thread, _thread = _thread, None
        _stop.set()
    if thread and thread is not threading.current_thread():
        thread.join(timeout=10)


def status() -> dict:
    return {"running": _thread is not None and _thread.is_alive(), "sent": _count}
