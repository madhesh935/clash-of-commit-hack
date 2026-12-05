# FinNexus OS

A unified **personal, family, and small-business financial operating system** backed by an immutable SQLite event log, double-entry ledger, real-time WebSocket updates, and a Next.js 16 dashboard.

## Architecture

| Directory | Purpose |
|---|---|
| `core/` | FastAPI server, immutable event store, double-entry ledger, idempotent payments, WebSocket stream, anomaly rules, and Monte Carlo cash-flow engine |
| `family/` | Personal budgets, family governance rules, allowances, purchase approvals, and multilingual AI companion (`google-genai` + rule fallbacks) |
| `business/` | Business insights, B2B sales, inventory management, receivables/payables records, and cashflow simulator |
| `web/` | Next.js 16 (App Router) + React 19 + Tailwind CSS + Zustand + Recharts + D3.js frontend |
| `scripts/` | End-to-end smoke scripts (`demo_smoke.py`) |

## Key Features

- **Unified & Scoped Workspaces**: Switch cleanly across Unified (`/`), Personal (`/personal`), Family (`/family`, `/family/parent`, `/family/child`), and Business (`/business`) views.
- **Voice Input Expense Tracking**: Speak natural-language expenses or income (`"Paid 450 on Swiggy lunch via UPI"`) inside **Personal Finance** or the global **Record Transaction** modal using the browser Web Speech API parser.
- **Gamified Child & Teen Hub (`/family/child`)**: Interactive *FinQuest Playground* with avatar buddy selection, Money Arcade Quizzes, interactive Coin Explorer spend chart, Goal Rocket Vault, Daily Star Missions, sibling XP race, and parent purchase request cards.
- **Parent Governance Portal (`/family/parent`)**: Guardian secret-key gated controls for teen wallets, card freezing, allowance schedules, spending caps, and shared household goals.
- **Business Operations (`/business`)**: Daily sales velocity, actual vs. projected business cash flow, SKU stock tracking with low-stock restock controls, and receivables/payables settlement.
- **Wealth, Forecasting & Life Planning (`/wealth`, `/forecasting`, `/life-planning`)**: Asset allocation breakdown, SIP compounding calculator, 50%-FOIR loan estimator, Monte Carlo confidence cones with baseline comparisons, and retirement readiness scenarios.
- **Anomaly Risk Graph & Resilience (`/anomalies`, `/resilience`)**: Interactive force-directed transaction risk graph linking merchants, accounts, and anomaly types alongside payment interruption recovery and event replay.
- **Multi-Agent Flow & AI Companion (`/agents`, `/ai-assistant`)**: Movable 4-stage multi-agent flow topology with human-readable pipeline summaries, plus a multilingual voice-enabled AI Financial Companion and floating Co-Pilot.

## Getting Started

### Prerequisites

- **Python 3.12+**
- **Node.js 20+** and **npm**

### 1. Start the FastAPI Backend (`core/`)

Run from the repository root (`clash-of-commit-hack`):

```sh
pip install -r core/requirements.txt
python -m uvicorn core.main:app --port 8000
```

- Interactive Swagger docs: `http://localhost:8000/docs`
- Health check: `http://localhost:8000/health`

#### Backend Environment Variables

| Variable | Default | Description |
|---|---|---|
| `FINNEXUS_DB` | `core/finnexus.db` | Local SQLite database path (seeded automatically on first start) |
| `FINNEXUS_CORS_ORIGINS` | `http://localhost:3000` | Comma-separated allowed frontend origins |
| `FINNEXUS_SECRET` | Sandbox secret | Signing key for JWT auth tokens |
| `GEMINI_API_KEY` | *(optional)* | Enables Gemini responses in `family/llm.py` (falls back to deterministic rules when unset) |

### 2. Start the Next.js Frontend (`web/`)

Configure `web/.env.local` to point at the running backend:

```env
NEXT_PUBLIC_API_BASE_URL=http://localhost:8000
NEXT_PUBLIC_USE_LIVE_API=true
```

Install dependencies and launch the dev server:

```sh
cd web
npm install
npm run dev
```

Open `http://localhost:3000`.

## Verification & Tests

Run backend unit & API tests from the repository root:

```sh
python -m pytest core/tests
```

Run frontend linting and TypeScript verification inside `web/`:

```sh
cd web
npm run lint
npx tsc --noEmit
```
