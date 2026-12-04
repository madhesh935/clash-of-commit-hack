/** Shapes returned by the backend (snake_case, integer paise). */

export interface TraceStep {
  rule: string;
  result: string;
  score: number;
}

export interface Trace {
  agent: string;
  confidence: number;
  steps: TraceStep[];
}

export interface ServerEvent {
  seq: number;
  event_id: string;
  idempotency_key: string;
  type: string;
  account_id: string | null;
  account_type: string | null;
  counterparty_account_id: string | null;
  direction: 'debit' | 'credit' | null;
  amount_paise: number | null;
  currency: string;
  occurred_at: string;
  source: 'sandbox' | 'user';
  payload: Record<string, unknown> & { trace?: Trace; request_event_id?: string };
}

export interface ServerAccount {
  account_id: string;
  account_type: 'personal' | 'family_parent' | 'family_teen' | 'business';
  name: string;
  balance_paise: number;
  money_in_30d_paise: number;
  money_out_30d_paise: number;
}

export interface ServerEntry {
  seq: number;
  event_id: string;
  request_event_id: string;
  account_id: string;
  counterparty_account_id: string;
  direction: 'debit' | 'credit';
  amount_paise: number;
  occurred_at: string;
  source: 'sandbox' | 'user';
  merchant: string;
  description: string;
  category: string | null;
}

export interface ServerPending {
  seq: number;
  request_event_id: string;
  account_id: string;
  counterparty_account_id: string;
  direction: 'debit' | 'credit';
  amount_paise: number;
  merchant: string;
  description: string;
  category: string | null;
  status: 'requested' | 'held' | 'approved' | 'failed';
  failure_reason: string | null;
  occurred_at: string;
}

export type ServerAnomaly = ServerEvent & { transaction: ServerEvent | null };

export interface Snapshot {
  last_seq: number;
  user: { user_id: string; role: 'owner' | 'teen'; accounts: string[] };
  accounts: ServerAccount[];
  transactions: ServerEntry[];
  pending: ServerPending[];
  anomalies: ServerAnomaly[];
  events: ServerEvent[];
}

export interface TeenCard {
  account_id: string;
  user_id: string;
  name: string;
  balance_paise: number;
  allowance_paise: number;
  frequency: 'weekly' | 'biweekly' | 'monthly';
  allowance_paused: boolean;
  per_payment_paise: number;
  weekly_paise: number;
  blocked_categories: string[];
  frozen: boolean;
  spent_7d_paise: number;
  spent_30d_paise: number;
  spent_by_category: Record<string, number>;
  last_allowance_at: string | null;
  pending_approvals: number;
  streak_days: number;
  level: number;
  badges: string[];
}

export interface FamilyOverview {
  teens: TeenCard[];
  household?: {
    account_id: string;
    balance_paise: number;
    spent_30d_paise: number;
    budget_paise: number;
    allowance_total_paise: number;
  };
}

export interface ServerApproval {
  approval_id: string;
  request_event_id: string;
  account_id: string;
  reason: string;
  recommendation: 'approve' | 'reject' | 'review';
  advice: string;
  status: 'pending' | 'approved' | 'rejected';
  note: string | null;
  created_at: string;
  amount_paise: number;
  merchant: string;
  category: string | null;
  description: string;
  payment_status: string;
  failure_reason: string | null;
  balance_paise: number;
}

export interface ServerBudget {
  id: string;
  account_id: string;
  category: string;
  limit_paise: number;
  alert_pct: number;
  spent_paise: number;
}

export interface ServerGoal {
  id: string;
  account_id: string;
  name: string;
  category: string;
  target_paise: number;
  saved_paise: number;
  monthly_paise: number;
  target_date: string;
  priority: 'high' | 'medium' | 'low';
}

export interface ServerInvoice {
  id: string;
  kind: 'receivable' | 'payable';
  account_id: string;
  party: string;
  number: string;
  amount_paise: number;
  due_date: string;
  status: 'pending' | 'overdue' | 'paid';
  days_overdue: number;
  aging_bucket: '0-30' | '31-60' | '61-90' | '90+';
}

export interface ServerItem {
  sku: string;
  name: string;
  category: string;
  qty: number;
  unit_cost_paise: number;
  unit_price_paise: number;
  reorder_level: number;
  value_paise: number;
  status: 'healthy' | 'low_stock' | 'critical';
}

export interface Cashflow {
  money_in_paise: number;
  money_out_paise: number;
  net_paise: number;
  series: { date: string; in_paise: number; out_paise: number; balance_paise: number }[];
}

export interface InsightCard {
  id: string;
  account_id: string;
  severity: 'info' | 'warning' | 'critical';
  title: string;
  message: string;
  related_event_ids: string[];
  trace: Trace;
}

export interface ServerForecast {
  account_id: string;
  horizon_days: number;
  starting_balance_paise: number;
  dates: string[];
  p10: number[];
  p50: number[];
  p90: number[];
  floor_paise: number;
  shortage_date: string | null;
  early_warning_date: string | null;
  shortage_probability: number;
  trace: Trace;
}

export interface PaymentResult {
  status: 'posted' | 'held' | 'failed';
  request_event_id: string;
  reason?: string;
}
