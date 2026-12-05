# core: FinNexus OS backend (Person 2)

Event store, double-entry ledger, payment flow, REST + WebSocket, replay,
anomaly detection and cash-flow forecast. Sandbox data only.

## Run

Needs Python 3.12+. The database is SQLite, which ships with Python, so there is
no database server to install. All commands run from the repo root.

```sh
pip install -r core/requirements.txt
python -m uvicorn core.main:app --port 8000
```

On startup the app creates its tables, loads the seed if the database is empty,
and finishes any interrupted payment. API docs: <http://localhost:8000/docs>.

| Variable | Default |
|---|---|
| `FINNEXUS_DB` | `core/finnexus.db` (created on first start) |
| `FINNEXUS_CORS_ORIGINS` | `http://localhost:3000` (comma separated) |
| `FINNEXUS_CORS_ORIGIN_REGEX` | none. A pattern such as `https://my-app(-[a-z0-9-]+-my-team)?\.vercel\.app` also admits each Vercel deployment address |
| `FINNEXUS_SECRET` | a random value saved in the git-ignored `core/.secret`, so tokens survive restarts. Set it on any shared deployment |

Run **one** server process: the failure-injection switch lives in memory.
Keep the database file on a local disk that survives restarts, not a network or
cloud-synced folder.

Tests use temporary databases and leave yours alone:

```sh
python -m pytest core/tests
```

## Person 1 (frontend)

- `fixtures/mock_events.json` and `fixtures/sample_responses.json` are the mock
  feed and sample responses. Payloads of events owned by Persons 3 and 4 are
  placeholders.
- Send `Authorization: Bearer <token>` from `POST /auth/login`
  (body `{"user_id": "user_owner"}`). The WebSocket takes `?token=&after_seq=`
  and sends one event per message. Close code 4401 means a bad token.
- `seq` only increases but can skip numbers. Dedupe on `event_id`.
- **Only `txn.created` moves money.** `txn.requested` and `txn.failed` also carry
  `amount_paise`, to describe the attempt. Never sum them.
- `GET /events` returns at most 500 events (`limit` up to 5000); page with `after_seq`.
- `forecast.updated` has no dates: index 0 is tomorrow (UTC).
- `replay.completed` is a system event filed under `acc_business_01`.

### Failure demo

`POST /demo/payment-failure` makes the next payment return **503** with a
`request_event_id`. You see `txn.requested` and `txn.categorized` but **no
result** until the backend restarts (or the same `idempotency_key` is retried);
then `txn.created` arrives. No `txn.failed` is sent, because a failed payment is
final and could not be healed.

## Persons 3 and 4

core uses stand-ins (`stubs.py`) until these exist. `GET /health` shows which
are still stubs. **Check it before the demo.**

```python
# business/__init__.py
def categorize(merchant, description, amount_paise, direction): ...
def build_seed(seed=42): ...
# family/__init__.py
def check_spend(account_id, amount_paise, category): ...
def create_approval(request_event_id, account_id, reason): ...   # must append approval.requested
# business/router.py and family/router.py
router = APIRouter()   # mounted automatically
```

Using core:

```python
from core import db, submit_txn, resume_txn, append_event
from core.auth import current_user, require_owner, require_account
from core.seed import reset_database        # for POST /demo/reset
```

- Write endpoints with `def`, not `async def`: core is synchronous.
- The database is SQLite. Inside `check_spend()` and `create_approval()` use
  `with db.tx() as conn:` for your queries, so they commit together with the
  payment. Use `db.tx(write=False)` for read-only endpoints.
- Query placeholders are `?`. Rows are dicts. `payload` is JSON text
  (`json_extract(payload, '$.key')`), and timestamps are UTC ISO-8601 text.
- Do not open your own `sqlite3` connection for writes: it would wait on core's
  lock and time out.
- Do **not** call `submit_txn()` or `resume_txn()` inside `db.tx()` (it raises).
- Parent decision: `append_event` an `approval.decided` with
  `{approval_id, request_event_id, decision}`, then call `resume_txn()`.
  If the server stops in between, startup applies the decision.
- `submit_txn()` needs `idempotency_key`, `account_id`, `amount_paise`,
  `merchant`; the simulator should pass `source="sandbox"`. It can raise
  `PaymentInterrupted` or `PaymentError`.
- A payment that would overdraw one of our accounts fails with `insufficient_funds`.
- The shape core reads from `build_seed()` is documented at the top of `seed.py`.
  The forecast takes expected invoice money from the seeded invoices plus later
  `invoice.updated` events (`id`, `status`, `due_date`).

## How the forecast and anomaly rules work

- **Forecast:** 500 runs, fixed random seed, each day replaying a random day of
  the last 90 (today excluded). Unpaid invoices arrive on the due date, overdue
  ones in 7 days. `shortage_date` is the first day the median (p50) is below zero.
- **Near duplicate:** same account, similar merchant, amount within 2%, within
  10 minutes, different `idempotency_key`.
- **Unusual amount:** above both mean + 3 standard deviations and 3 times the
  median, once the account has 10 earlier payments.
