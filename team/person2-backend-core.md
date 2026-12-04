# FinNexus OS — Person 2: Backend core (heavy)

**Project:** an intelligent financial platform that unifies personal, family and small-business money, using sandbox data only.

**Your folder:** `/core` · **Stack:** Python (FastAPI) + PostgreSQL · **Your demo moment:** Anomaly, shortage forecast and healed payment failure

Person 2 builds the source of truth and the hard backend logic.

## Tasks (in priority order)

- [ ] PostgreSQL event store and double-entry ledger
- [ ] Payment flow: submit_txn(), resume_txn() and append_event()
- [ ] Account roles, REST API and WebSocket gateway with catch-up from seq
- [ ] Idempotent processing, retries, failure injection, event replay and restart recovery
- [ ] Anomaly and duplicate detection with a similarity score
- [ ] Cash-flow forecast with Monte Carlo bands, shortage date and scenario endpoint
- [ ] Demo triggers for anomaly, payment failure and replay

**Needs:** categorize() and seed data from Person 4, and check_spend() from Person 3.

**Done when:** a repeated payment is recorded once, replay gives identical balances, a backend restart loses nothing, and slider changes update the forecast.

## Your timeline

The first end-to-end flow must work by hour 12.

| Hours | Your work | Team checkpoint |
|---|---|---|
| 0–3 | Schema, repo, mock feed | Contracts frozen |
| 3–12 | Event store, ledger, payment flow, APIs | One transaction goes from sandbox to screen |
| 12–22 | Replay, recovery, anomaly, forecast | Family and anomaly flows work live |
| 22–28 | Scenarios, failure triggers | Feature freeze at hour 28 |
| 28–33 | Integration and restart tests | Two clean full run-throughs |
| 33–36 | Bug fixes only | Submit |

## Your endpoints

| Endpoint | Purpose |
|---|---|
| `POST /auth/login` | Pick a seeded demo user, get a token and role |
| `GET /accounts` | Accounts and balances this user may see |
| `GET /transactions?account_id=` | Ledger history |
| `POST /transactions` | Submit a payment, including teen purchases |
| `GET /events?after_seq=` | Events for catch-up and replay timeline |
| `WS /ws?token=&after_seq=` | Live event stream |
| `GET /anomalies?account_id=` | Flagged transactions |
| `GET /forecast?account_id=&days=` | p10, p50, p90 and shortage date |
| `POST /forecast/scenario` | Body: account_id, days, income_change_pct, expense_change_pct, invoice_delay_days |
| `POST /demo/anomaly` | Inject a near-duplicate payment |
| `POST /demo/payment-failure` | Fail the next payment part-way |
| `POST /demo/replay` | Rebuild balances from events and compare |

## Implementation notes

- Put a unique constraint on `idempotency_key`. Events derived from a request use `<request key>:<event type>` so a retry cannot write them twice.
- Write the ledger entries and the `txn.created` event in one database transaction.
- Replay rebuilds balances from stored events. It must not create new payment events or repeat approvals.
- Same `idempotency_key` means a retry: record it once. A different key with the same merchant and amount minutes apart is a suspected duplicate: record it and flag it.
- Start with simple anomaly rules (similarity score, amount far above the account's usual) before anything fancier.
- Fix the random seed for Monte Carlo so the demo gives the same shortage date each run.
- Give Person 1 the mock feed and sample responses, and give everyone stubs of your three functions, within the first 3 hours.

---

## Shared contract (identical in all four files)

Person 2 owns this contract. Any change needs a message to the whole team and an update to all four files.

### Sandbox rule

All data is synthetic and generated inside the project. There are no calls to real bank, UPI, payment gateway or AI services. The only network traffic is between our own frontend and backend.

### Repo layout

One repo: `/web` (Person 1), `/core` (Person 2), `/family` (Person 3), `/business` (Person 4). The backend is one FastAPI app with one PostgreSQL database; `/core` mounts the other modules' routers.

### Event shape

```json
{
  "seq": 1042,
  "event_id": "uuid",
  "idempotency_key": "string",
  "type": "txn.created",
  "account_id": "acc_teen_01",
  "account_type": "personal | family_parent | family_teen | business",
  "counterparty_account_id": "acc_parent_01 | ext_world | null",
  "direction": "debit | credit | null",
  "amount_paise": 45000,
  "currency": "INR",
  "occurred_at": "ISO-8601 timestamp",
  "source": "sandbox | user",
  "payload": {}
}
```

- Money is stored as integer paise, never as floats.
- Events are append-only. A correction is a new event.
- seq is assigned by the server and only increases. The frontend uses it to catch up after a reconnect.
- direction is from the point of view of account_id. Amounts are always positive.
- ext_world stands for anyone outside our system, such as a shop or a customer.
- direction, amount_paise and counterparty_account_id are null on events that move no money.

### Event types

| Event type | Produced by | Consumed by | Payload |
|---|---|---|---|
| txn.requested | Person 2 | Person 2 | merchant, description |
| txn.created, txn.failed | Person 2 | Persons 1, 3, 4 | request_event_id, merchant, category; reason when failed |
| txn.categorized | Person 4 | Persons 1, 2, 3 | request_event_id, category, confidence, rule |
| anomaly.flagged | Person 2 | Persons 1, 4 | event_ref, kind, score (0 to 1), matched_event_id |
| forecast.updated | Person 2 | Persons 1, 4 | horizon_days, p10, p50, p90, shortage_date |
| insight.created | Person 4 | Person 1 | title, message, severity, related_event_ids |
| approval.requested, approval.decided | Person 3 | Persons 1, 2 | approval_id, request_event_id, reason or decision (approved, rejected) |
| allowance.updated, limit.updated, account.freeze_changed | Person 3 | Person 1 | the new allowance, limits or frozen flag |
| budget.updated, goal.updated | Person 3 | Persons 1, 4 | budget: category, limit, spent. goal: name, target, saved |
| invoice.updated, inventory.moved | Person 4 | Persons 1, 2 | invoice: id, due_date, status. inventory: sku, qty_delta, unit_cost_paise |
| replay.completed | Person 2 | Person 1 | events_replayed, balances_match |

### Payment flow

1. Every payment enters through submit_txn() (Person 2). A repeated idempotency_key returns the first result and records nothing new.
2. Person 2 saves txn.requested before doing anything else, so an interrupted payment can be resumed.
3. Person 2 calls categorize() (Person 4) and saves txn.categorized.
4. Person 2 calls check_spend() (Person 3) before posting. It answers allow, needs_approval or reject.
5. allow posts to the ledger and saves txn.created. needs_approval holds the payment and saves approval.requested. reject saves txn.failed.
6. When a parent approves, Person 3 calls resume_txn() and Person 2 posts it. A rejection saves txn.failed.
7. On restart, the backend finishes any requested or approved payment that has no final result.

### Python function interfaces

```text
# core (Person 2)
submit_txn(request) -> {status: "posted" | "held" | "failed", request_event_id}
resume_txn(request_event_id, approved: bool) -> same shape as submit_txn
append_event(event) -> stored event with seq

# business (Person 4)
categorize(merchant, description, amount_paise, direction) -> {category, confidence, rule}
build_seed(seed=42) -> {users, accounts, transactions, invoices, inventory}

# family (Person 3)
check_spend(account_id, amount_paise, category) -> {decision: "allow" | "needs_approval" | "reject", reason}
create_approval(request_event_id, account_id, reason) -> approval_id
```

### API endpoints

**Person 2**

| Endpoint | Purpose |
|---|---|
| `POST /auth/login` | Pick a seeded demo user, get a token and role |
| `GET /accounts` | Accounts and balances this user may see |
| `GET /transactions?account_id=` | Ledger history |
| `POST /transactions` | Submit a payment, including teen purchases |
| `GET /events?after_seq=` | Events for catch-up and replay timeline |
| `WS /ws?token=&after_seq=` | Live event stream |
| `GET /anomalies?account_id=` | Flagged transactions |
| `GET /forecast?account_id=&days=` | p10, p50, p90 and shortage date |
| `POST /forecast/scenario` | Body: account_id, days, income_change_pct, expense_change_pct, invoice_delay_days |
| `POST /demo/anomaly` | Inject a near-duplicate payment |
| `POST /demo/payment-failure` | Fail the next payment part-way |
| `POST /demo/replay` | Rebuild balances from events and compare |

**Person 3**

| Endpoint | Purpose |
|---|---|
| `GET /family/overview` | Parent view: teens, allowances, limits |
| `PUT /family/teens/{account_id}/allowance` | Set allowance |
| `PUT /family/teens/{account_id}/limits` | Set limits and blocked categories |
| `PUT /family/teens/{account_id}/freeze` | Freeze or unfreeze |
| `GET /family/approvals?status=` | Pending and past requests |
| `POST /family/approvals/{id}/decision` | approved or rejected |
| `GET /expenses/summary?account_id=&month=` | Spending by category |
| `GET, POST /budgets` | List and create budgets |
| `GET, POST /goals` | List and create savings goals |
| `POST /goals/{id}/contribute` | Add money to a goal |
| `POST /demo/reset` | Clear the database and load the seed |

**Person 4**

| Endpoint | Purpose |
|---|---|
| `GET /business/cashflow?from=&to=` | Money in, money out, net |
| `GET /business/sales` | Sales list and totals |
| `GET /business/inventory` | Stock and inventory expenses |
| `GET /business/invoices?status=` | Pending and overdue, with aging |
| `POST /business/invoices/{id}/pay` | Mark paid through submit_txn() |
| `GET /insights?account_id=` | Insight cards |
| `POST /demo/simulator/start` | Begin sending sandbox transactions |
| `POST /demo/simulator/stop` | Stop the simulator |
| `POST /demo/simulator/next` | Send one transaction |

### Demo accounts

| User | Role | Accounts |
|---|---|---|
| `user_owner` | owner (parent and business owner) | `acc_personal_01`, `acc_parent_01`, `acc_business_01`, plus view of all teens |
| `user_teen_01` to `user_teen_03` | teen | own account only (`acc_teen_01` to `acc_teen_03`) |

### Demo path

1. Person 1 opens the command center.
2. Person 4 starts the sandbox simulator and new transactions arrive already categorized.
3. Person 2 triggers an anomaly.
4. Person 3 walks through a teen request and parent approval, then shows a budget and a savings goal.
5. Person 4 shows an overdue invoice and a personalized insight, then Person 2 runs the shortage scenario.
6. Person 2 fails a payment, restarts the backend, and shows the screen reconnecting with matching balances.
