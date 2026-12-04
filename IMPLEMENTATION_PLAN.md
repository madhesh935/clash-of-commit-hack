# FinNexus OS: hackathon implementation plan

## 1. What we are building

A sandbox "financial operating system" for personal, family and small-business money. Every action is an immutable event. Rule-based agents react to events and explain their decisions. The UI updates live over a WebSocket.

**The pitch in one line:** one ledger for the whole household and shop, with every AI decision explainable and no money lost when something crashes.

**Demo path (the thing we protect above all else):**
open command center → live transactions arrive categorized → trigger a duplicate → teen request and parent approval → overdue invoice and shortage scenario → kill the backend mid-payment → restart, screen heals, balances match.

### Problem statement coverage

| Requirement | Where it shows | Backend owner |
|---|---|---|
| Auto-categorization, expense tracking | Command center, Personal | P4, P3 |
| Budgets, savings goals | Personal, Family | P3 |
| Personalized insights | Command center cards | P4 |
| Allowances, limits, teen approvals | Parent portal, Teen hub | P3 |
| Sales, inventory, pending payments | Business | P4 |
| Projected cash flow, shortage forecast | Forecasting | P2 |
| Duplicate, suspicious, unusual activity | Anomaly center | P2 |
| Accurate records through failures | Resilience theater | P2 |

## 2. Where we are today

| Part | State |
|---|---|
| `core/` | Built: event store, double-entry ledger, idempotency, recovery, replay, WebSocket, anomaly rules, Monte Carlo. 33 tests pass. On branch `backend-Core`. Family and business functions are stubs. |
| `web/` | Broad Next.js 16 UI with about 20 pages. Type check passes. **Runs only on in-browser mock data.** Not committed to git. |
| `family/`, `business/` | Nothing pushed to GitHub yet. |
| `main` branch | Only the `team/` specs. |

### Gaps in `web/` that a judge could find

- `apiClient` and `eventStream` exist, but no screen or store calls them. Setting the live flag changes nothing.
- The store computes balances, anomalies and recovery itself. The resilience timeline is a set of `setTimeout` messages.
- In live mode, `requestWithFallback` would return mock data when a request fails, so a failed payment could look successful.
- The Sankey amounts, heatmap values and KPI percentage changes are hard-coded.
- There is no 3D code. `three` and `@react-three/fiber` are installed but never imported.
- Login accepts anything and always signs in as owner.
- The parent portal lock screen prints the secret key.
- The AI assistant picks canned replies by keyword.
- The client forecast applies the business shortage threshold to every account when picking the shortage date.

### Mismatches between `web/` and the contract

| Topic | `web/` today | Contract / `core` |
|---|---|---|
| Base URL | `localhost:8000/api/v1` | no `/api/v1` prefix |
| Stream start | `lastSeq` fixed at 1012 | must come from the server |
| Event names | `transaction.created`, ... | `txn.created`, ... |
| Fields | camelCase, `type` | snake_case, `direction` |
| Parent account | `acc_family_01` | `acc_parent_01` |
| Savings account | `acc_savings_01` | does not exist |
| Approval decisions | includes `info_requested` | `approved`, `rejected` |
| Teen limits | daily, monthly, threshold | per-payment, weekly |
| Pending payments | receivables and payables | invoices (receivables) only |
| Categories | "Dining & Food", ... | stub uses `food`, ... |

## 3. Architecture

```text
web (Next.js)
  snapshot on load ── then ── WS /ws?after_seq=N
  one event reducer → zustand store → every screen
  writes go to REST only; the store never invents money
        │
core (FastAPI, one process)
  submit_txn → categorize → check_spend → ledger → anomaly → forecast
        │            │            │
     SQLite       business/     family/
  events (append-only) + ledger (integer paise)
```

### The "agent swarm", sandbox-safe

The contract forbids calls to AI services, so each agent is a deterministic Python function with a name and a visible trace. No LangGraph, no queue, no extra process.

| Agent | Code behind it | What its trace shows |
|---|---|---|
| Categorization | `business.categorize` | merchant, keyword and history rules voting, with confidence |
| Anomaly and Duplicate | `core/anomaly.py` | similarity of merchant, amount and time |
| Forecasting | `core/forecast.py` | history window, runs, invoices included |
| Family Governance | `family.check_spend` | rules checked in order, recommendation to parent |
| Cashflow and Inventory | `business/` | low stock → expected restock outflow |
| Insight Narrator | `business/` insights | template and the real numbers used |
| Resilience | `payments.recover`, replay | unfinished payments found and finished |

The "debate trace" is the categorization voters disagreeing. The trace travels inside existing event payloads, so no new event types are needed:

```json
{"agent": "categorization", "confidence": 0.9,
 "steps": [{"rule": "keyword:cafe", "result": "food", "score": 0.9}]}
```

The Agent Observatory is built from these events on the client.

### Changes to the pasted solution

| Proposed | Plan | Why |
|---|---|---|
| PostgreSQL | SQLite | already switched; nothing to install |
| LangGraph-style agents | plain functions with traces | sandbox rule, and reliable on stage |
| Prophet-style forecast | existing Monte Carlo | already works and is repeatable |
| D3, React Three Fiber, Framer Motion | keep | D3 and Framer Motion are in use; R3F is installed |

## 4. Contract changes to agree in hour 0

Person 2 owns the contract. Announce these together and update all four `team/` files.

1. Database is SQLite. Use `db.tx()` and `?` placeholders.
2. New `GET /snapshot`: accounts, transactions, anomalies and `last_seq`, read in one transaction.
3. Optional `trace` key in agent event payloads.
4. One category list, owned by P4, as stable ids. The UI maps ids to labels.
5. Invoices gain `kind: receivable | payable`.
6. Teen limits are per-payment, weekly and blocked categories. UI drops daily and monthly.
7. Forecast adds `shortage_probability`. Scenario adds `one_off_expense_paise` and `monthly_investment_paise`.
8. UI uses contract account ids, drops the savings account (use a goal) and `info_requested`.

## 5. Work by person

### Person 1: `web/`

Read `web/AGENTS.md` first: this Next.js version differs from older ones.

| # | Task | Main files | Done when |
|---|---|---|---|
| 1 | Commit and push `web/` | | it is on GitHub, without `node_modules` or `.next` |
| 2 | Live client: root base URL, no fallback on failure in live mode, visible "disconnected" state | `services/api/client.ts` | a stopped backend is obvious |
| 3 | Adapters from server shapes to UI types | new `services/api/adapters.ts` | IDs and fields match the contract |
| 4 | Snapshot, then one event reducer; reconnect with `after_seq`; skip seen `event_id` | new `store/eventReducer.ts` | restart loses and doubles nothing |
| 5 | Login by role through `/auth/login`; teens see only their hub; remove the printed key | `app/login`, `app/family` | teen token cannot approve |
| 6 | Replace local money logic with API calls | `store/useFinNexusStore.ts` | balances change only from events |
| 7 | Sankey and heatmap from real transactions | `components/visualization/` | a new payment moves them |
| 8 | Fan chart from server forecast; sliders call `/forecast/scenario` (debounced) | `app/forecasting` | slider changes the bands |
| 9 | Resilience theater from real events | new `app/resilience` | shows requested → interrupted → posted → replay matched |
| 10 | 3D cash river (particle speed and width from real flow), lazy-loaded with 2D fallback | new `components/visualization/CashRiver3D.tsx` | smooth on the demo laptop |
| 11 | Network graph, anomaly pulses, agent trace drawer, teen streaks | | driven by events |

Keep mock mode working as the stage backup. Leave wealth, life planning, onboarding, register, reports and the AI assistant unwired and off the demo path: the problem statement does not ask for most of them.

### Person 2: `core/`

| # | Task | Done when |
|---|---|---|
| 1 | Merge `backend-Core` into `main` | others can import `core` |
| 2 | `GET /snapshot` | Person 1 loads from one call |
| 3 | Demo names for accounts (Arjun, Aarav, Diya, Rohan) | UI shows names from the server |
| 4 | Anomaly traces, plus velocity and new-merchant rules | each flag explains itself |
| 5 | Forecast probability and new scenario fields | fan chart and sliders have data |
| 6 | One-command demo smoke test that runs the whole demo path | it passes before every rehearsal |

### Person 3: `family/`

| # | Task | Done when |
|---|---|---|
| 1 | `check_spend` and `create_approval` (replace stubs) | `/health` shows no family stubs |
| 2 | Router: overview, allowance, limits, freeze, approvals and decision | approving twice settles once |
| 3 | Expense summary, budgets, goals, computed from the ledger | values survive a restart |
| 4 | Approval recommendation in the trace; streaks and badges from real history | parent card shows advice |
| 5 | `/demo/reset`, one-script local run, deployment | clean state in under a minute |

Run one server process, with the database file on persistent disk.

### Person 4: `business/`

| # | Task | Done when |
|---|---|---|
| 1 | Category list and `categorize` with voter trace | every transaction has a category |
| 2 | `build_seed`: dates relative to today, overdue invoice, payables, inventory, a visible shortage | forecast shows a shortage on a fresh reset |
| 3 | Simulator through `submit_txn` (start, stop, next) | dashboard moves by itself |
| 4 | Cashflow, sales, inventory, invoices, pay invoice | Business page has no mock data |
| 5 | Insights from templates with real figures | cards quote ledger numbers |

## 6. Timeline (36 hours)

Hours follow the team files. If you are already further in, keep the order and cut from the end.

| Hours | P1 web | P2 core | P3 family | P4 business | Gate |
|---|---|---|---|---|---|
| 0–3 | push, client, adapters | merge, snapshot | rule functions | categories, stub seed | contract frozen, everything on GitHub |
| 3–12 | reducer, login, dashboard live | names, help integrate | approvals | seed, simulator | one transaction from simulator to screen |
| 12–22 | family and business live, forecast | anomaly traces, forecast | budgets, goals, summary | invoices, inventory, cashflow | duplicate and approval flows work live |
| 22–28 | resilience theater, 3D river, graph, traces | smoke test, hardening | reset, deploy | insights | feature freeze at 28 |
| 28–33 | polish, performance | restart drills | pitch, demo script | data checks, backup video | two clean full runs |
| 33–36 | fixes only | fixes only | rehearse | fixes only | submit |

**If hour 12 passes without the end-to-end transaction, stop all visual work until it passes.**

## 7. Cut order

Cut from the top first:

1. Teen streaks and badges
2. Transaction network graph (use the flagged list)
3. 3D river (use an animated area chart)
4. Agent Observatory page (keep the trace drawer)
5. Payables and sales detail

Never cut: approval flow, shortage forecast, kill-restart-replay.

## 8. Risks

| Risk | Response |
|---|---|
| `web/` exists on one machine only | commit and push it first |
| Wiring takes longer than expected | wire by demo path order; leave other pages on mock data and off the demo |
| Judge asks "is this real AI?" | say plainly: explainable rules and Monte Carlo, shown in the trace |
| Live demo breaks | `/demo/reset`, smoke test, mock mode, recorded video |
| WebSocket drops on stage | auto-reconnect with `after_seq`, which is also a demo feature |

## 9. Run it

```powershell
# repo root
python -m pip install -r core/requirements.txt
python -m uvicorn core.main:app --port 8000

# second terminal
cd web
npm.cmd run dev          # http://localhost:3000
```

For live mode (after Person 1 task 6), put this in `web/.env.local`:

```text
NEXT_PUBLIC_API_BASE_URL=http://localhost:8000
NEXT_PUBLIC_USE_LIVE_API=true
```
