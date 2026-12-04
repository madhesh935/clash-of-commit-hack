/** Server shapes -> the types the existing screens already use. */

import type {
  Account,
  AgentRun,
  AIInsight,
  Allowance,
  AnomalyAlert,
  ApprovalRequest,
  Budget,
  Business,
  FamilyGroup,
  FamilyMember,
  InventoryItem,
  Notification,
  Payable,
  Receivable,
  Sale,
  SavingsGoal,
  Transaction,
} from '@/types';
import type {
  Cashflow,
  FamilyOverview,
  InsightCard,
  ServerAccount,
  ServerAnomaly,
  ServerApproval,
  ServerBudget,
  ServerEntry,
  ServerEvent,
  ServerGoal,
  ServerInvoice,
  ServerItem,
  ServerPending,
  TeenCard,
} from './types';

export type Categories = Record<string, string>;

export const label = (categories: Categories, id: string | null | undefined) =>
  (id && categories[id]) || 'Uncategorized';

/** "Dining & Food" -> "food". Returns undefined for a name the backend does not know. */
export function categoryId(categories: Categories, name: string): string | undefined {
  const wanted = name.trim().toLowerCase();
  return Object.keys(categories).find((id) => id === wanted || categories[id].toLowerCase() === wanted);
}

export const initials = (name: string) =>
  name
    .split(/\s+/)
    .slice(0, 2)
    .map((word) => word[0])
    .join('')
    .toUpperCase();

export function toAccounts(accounts: ServerAccount[], categories: Categories, teens: TeenCard[]): Account[] {
  return accounts.map((a) => {
    const teen = teens.find((t) => t.account_id === a.account_id);
    return {
      id: a.account_id,
      name: a.account_type === 'family_teen' ? `${a.name.split(' ')[0]} Teen Wallet` : a.name,
      type: a.account_type,
      ownerName: a.name,
      ownerId: teen?.user_id ?? 'user_owner',
      balancePaise: a.balance_paise,
      monthlyInflowPaise: a.money_in_30d_paise,
      monthlyOutflowPaise: a.money_out_30d_paise,
      institution: 'FinNexus Sandbox',
      maskedNumber: `•••• ${a.account_id.slice(-2).padStart(4, '0')}`,
      isFrozen: teen?.frozen ?? false,
      dailyLimitPaise: teen?.per_payment_paise,
      monthlyLimitPaise: teen?.weekly_paise,
      approvalThresholdPaise: teen?.per_payment_paise,
      blockedCategories: teen?.blocked_categories.map((c) => label(categories, c)),
      isDemoData: true,
    };
  });
}

export function toTransactions(
  entries: ServerEntry[],
  pending: ServerPending[],
  accounts: Account[],
  events: ServerEvent[],
  anomalies: ServerAnomaly[],
  categories: Categories
): Transaction[] {
  const byId = new Map(accounts.map((a) => [a.id, a]));
  const flagged = new Map(anomalies.map((a) => [a.payload.event_ref as string, Number(a.payload.score)]));
  const rules = new Map(
    events
      .filter((e) => e.type === 'txn.categorized')
      .map((e) => [e.payload.request_event_id as string, e.payload.rule as string])
  );
  const base = (accountId: string) => {
    const account = byId.get(accountId);
    return { accountName: account?.name ?? accountId, accountType: account?.type ?? ('personal' as const) };
  };

  const posted: Transaction[] = entries.map((t) => ({
    id: `${t.event_id}:${t.account_id}`,
    seq: t.seq,
    idempotencyKey: t.request_event_id,
    merchant: t.merchant,
    description: t.description || t.merchant,
    date: t.occurred_at,
    category: label(categories, t.category),
    accountId: t.account_id,
    ...base(t.account_id),
    counterpartyAccountId: t.counterparty_account_id,
    amountPaise: t.amount_paise,
    type: t.direction,
    paymentMethod: t.counterparty_account_id === 'ext_world' ? 'UPI' : 'NetBanking',
    status: flagged.has(t.event_id) ? 'flagged' : 'completed',
    source: t.source,
    isSimulated: true,
    anomalyScore: flagged.has(t.event_id) ? Math.round(flagged.get(t.event_id)! * 100) : undefined,
    agentCategorizedRule: rules.get(t.request_event_id),
  }));

  const open: Transaction[] = pending.map((p) => ({
    id: p.request_event_id,
    seq: p.seq,
    idempotencyKey: p.request_event_id,
    merchant: p.merchant,
    description: p.failure_reason ? `Declined: ${p.failure_reason}` : p.description || p.merchant,
    date: p.occurred_at,
    category: label(categories, p.category),
    accountId: p.account_id,
    ...base(p.account_id),
    amountPaise: p.amount_paise,
    type: p.direction,
    paymentMethod: 'UPI',
    status: p.status === 'held' ? 'held' : p.status === 'failed' ? 'failed' : 'pending',
    source: 'user',
    isSimulated: true,
  }));

  return [...posted, ...open].sort((a, b) => b.date.localeCompare(a.date) || b.seq - a.seq);
}

const BUDGET_COLORS = ['#5378FF', '#24D6A1', '#FFB547', '#FF5B70', '#38D9FF', '#9B7CFF'];

export function toBudgets(budgets: ServerBudget[], categories: Categories): Budget[] {
  return budgets.map((b, index) => ({
    id: b.id,
    category: label(categories, b.category),
    accountId: b.account_id,
    limitPaise: b.limit_paise,
    spentPaise: b.spent_paise,
    period: 'monthly',
    alertThresholdPct: b.alert_pct,
    color: BUDGET_COLORS[index % BUDGET_COLORS.length],
  }));
}

export function toGoals(goals: ServerGoal[], accounts: Account[]): SavingsGoal[] {
  return goals.map((g) => ({
    id: g.id,
    name: g.name,
    category: g.category as SavingsGoal['category'],
    accountId: g.account_id,
    ownerName: accounts.find((a) => a.id === g.account_id)?.ownerName ?? '',
    targetAmountPaise: g.target_paise,
    savedAmountPaise: g.saved_paise,
    monthlyContributionPaise: g.monthly_paise,
    targetDate: g.target_date,
    priority: g.priority,
  }));
}

export function toFamily(overview: FamilyOverview, categories: Categories): FamilyGroup {
  const household = overview.household;
  const parent: FamilyMember[] = household
    ? [
        {
          id: 'user_owner',
          name: 'Arjun Sharma',
          role: 'parent',
          avatarInitials: 'AS',
          accountId: household.account_id,
          availableBalancePaise: household.balance_paise,
          monthlyAllowancePaise: 0,
          spentAmountPaise: household.spent_30d_paise,
          dailyLimitPaise: 0,
          monthlyLimitPaise: 0,
          approvalThresholdPaise: 0,
          blockedCategories: [],
          isFrozen: false,
        },
      ]
    : [];
  return {
    id: 'fam_sharma',
    name: 'Sharma Household',
    totalBalancePaise: household?.balance_paise ?? 0,
    combinedAllowancePaise: household?.allowance_total_paise ?? 0,
    totalExpensesPaise: household?.spent_30d_paise ?? 0,
    monthlyBudgetPaise: household?.budget_paise ?? 0,
    members: [
      ...parent,
      ...overview.teens.map(
        (t): FamilyMember => ({
          id: t.user_id,
          name: t.name,
          role: 'teen',
          avatarInitials: initials(t.name),
          accountId: t.account_id,
          availableBalancePaise: t.balance_paise,
          monthlyAllowancePaise: t.allowance_paise,
          spentAmountPaise: t.spent_30d_paise,
          // In live mode these two are the per-payment and weekly limits.
          dailyLimitPaise: t.per_payment_paise,
          monthlyLimitPaise: t.weekly_paise,
          approvalThresholdPaise: t.per_payment_paise,
          blockedCategories: t.blocked_categories.map((c) => label(categories, c)),
          isFrozen: t.frozen,
          streakDays: t.streak_days,
          level: t.level,
          badges: t.badges,
        })
      ),
    ],
  };
}

export function toAllowances(teens: TeenCard[], categories: Categories): Allowance[] {
  return teens.map((t) => ({
    id: `allw_${t.account_id}`,
    memberId: t.user_id,
    memberName: t.name,
    accountId: t.account_id,
    monthlyAllowancePaise: t.allowance_paise,
    frequency: t.frequency,
    startDate: '',
    spendingLimitPaise: t.per_payment_paise,
    weeklyLimitPaise: t.weekly_paise,
    categoryRestrictions: t.blocked_categories.map((c) => label(categories, c)),
    status: t.allowance_paused ? 'paused' : 'active',
    lastDisbursedAt: t.last_allowance_at?.slice(0, 10) ?? 'never',
  }));
}

export function toApprovals(
  approvals: ServerApproval[],
  teens: TeenCard[],
  categories: Categories
): ApprovalRequest[] {
  // Waiting requests first: they are what a parent needs to act on.
  const waiting = (a: ServerApproval) => (a.status === 'pending' ? 0 : 1);
  return [...approvals].sort((a, b) => waiting(a) - waiting(b)).map((a) => {
    const teen = teens.find((t) => t.account_id === a.account_id);
    return {
      id: a.approval_id,
      requestEventId: a.request_event_id,
      teenId: teen?.user_id ?? a.account_id,
      teenName: teen?.name ?? a.account_id,
      accountId: a.account_id,
      requestedAmountPaise: a.amount_paise,
      merchant: a.merchant,
      category: label(categories, a.category),
      requestDate: a.created_at,
      availableAllowancePaise: a.balance_paise,
      reason: a.description || a.reason,
      status: a.status,
      parentNote: a.note ?? undefined,
      ruleReason: a.reason,
      recommendation: a.recommendation,
      advice: a.advice,
      paymentStatus: a.payment_status,
      failureReason: a.failure_reason ?? undefined,
    };
  });
}

export function toBusiness(
  account: ServerAccount | undefined,
  flow: Cashflow,
  salesPaise: number,
  invoices: ServerInvoice[],
  items: ServerItem[]
): Business {
  const unpaid = (kind: ServerInvoice['kind']) =>
    invoices.filter((i) => i.kind === kind && i.status !== 'paid').reduce((sum, i) => sum + i.amount_paise, 0);
  return {
    id: 'biz_sharma',
    name: account?.name ?? 'Sharma Retail & Supply Co.',
    gstin: '29SANDBOX0000Z1',
    sector: 'B2B Packaging & Retail Supply (sandbox)',
    accountId: 'acc_business_01',
    monthlyRevenuePaise: salesPaise,
    operatingExpensesPaise: flow.money_out_paise,
    availableCashPaise: account?.balance_paise ?? 0,
    netProfitPaise: flow.net_paise,
    pendingReceivablesPaise: unpaid('receivable'),
    outstandingPayablesPaise: unpaid('payable'),
    inventoryValuePaise: items.reduce((sum, i) => sum + i.value_paise, 0),
  };
}

export function toInventory(items: ServerItem[]): InventoryItem[] {
  return items.map((i) => ({
    id: i.sku,
    productId: i.sku,
    productName: i.name,
    sku: i.sku,
    category: i.category,
    currentStock: i.qty,
    unitCostPaise: i.unit_cost_paise,
    unitPricePaise: i.unit_price_paise,
    reorderLevel: i.reorder_level,
    status: i.status,
    lastUpdated: '',
  }));
}

export function toSales(entries: ServerEntry[]): Sale[] {
  return entries.map((s) => ({
    id: s.event_id,
    date: s.occurred_at,
    productName: s.description || s.merchant,
    sku: '',
    quantity: 1,
    totalAmountPaise: s.amount_paise,
    customerName: s.merchant,
    paymentStatus: 'paid',
  }));
}

export function toReceivables(invoices: ServerInvoice[]): Receivable[] {
  return invoices
    .filter((i) => i.kind === 'receivable')
    .map((i) => ({
      id: i.id,
      customer: i.party,
      invoiceNumber: i.number,
      amountDuePaise: i.amount_paise,
      dueDate: i.due_date,
      paymentStatus: i.status,
      daysOverdue: i.days_overdue,
      agingBucket: i.aging_bucket,
    }));
}

export function toPayables(invoices: ServerInvoice[], today: Date): Payable[] {
  return invoices
    .filter((i) => i.kind === 'payable')
    .map((i) => {
      const days = (new Date(i.due_date).getTime() - today.getTime()) / 86_400_000;
      return {
        id: i.id,
        supplier: i.party,
        billNumber: i.number,
        category: 'Supplier bill',
        amountPaise: i.amount_paise,
        dueDate: i.due_date,
        status: i.status === 'paid' ? 'paid' : i.status === 'overdue' ? 'overdue' : days <= 7 ? 'due_soon' : 'scheduled',
      };
    });
}

const KIND_TEXT: Record<string, string> = {
  near_duplicate: 'Looks like a payment you just made',
  unusual_amount: 'Much larger than usual for this account',
  velocity_spike: 'Many payments to one merchant in a short time',
  new_merchant: 'A large first payment to a new merchant',
};

export function toAnomalies(
  anomalies: ServerAnomaly[],
  accounts: Account[],
  triage: Record<string, { status: AnomalyAlert['status']; notes: string[] }>
): AnomalyAlert[] {
  return anomalies.map((a) => {
    const kind = a.payload.kind as AnomalyAlert['detectionType'];
    const score = Number(a.payload.score);
    const steps = a.payload.trace?.steps ?? [];
    const txn = a.transaction;
    const matched = a.payload.matched_event_id as string | null;
    return {
      id: a.event_id,
      transactionId: `${a.payload.event_ref as string}:${a.account_id}`,
      userId: 'user_owner',
      userName: accounts.find((x) => x.id === a.account_id)?.name ?? a.account_id ?? '',
      accountId: a.account_id ?? '',
      merchant: (txn?.payload.merchant as string) ?? 'Unknown merchant',
      amountPaise: txn?.amount_paise ?? 0,
      riskScore: Math.round(score * 100),
      severity: kind === 'near_duplicate' || score >= 0.85 ? 'high' : score >= 0.6 ? 'medium' : 'low',
      detectionType: kind,
      timestamp: txn?.occurred_at ?? a.occurred_at,
      status: triage[a.event_id]?.status ?? 'pending',
      reason: KIND_TEXT[kind] ?? kind,
      historicalPattern: steps[0]?.result ?? '',
      riskIndicators: steps.map((s) => `${s.rule.replaceAll('_', ' ')}: ${s.result}`),
      relatedTransactionIds: [a.payload.event_ref as string, ...(matched ? [matched] : [])],
      agentExplanation: `${KIND_TEXT[kind] ?? kind}. ${steps.map((s) => s.result).join('; ')}. A flag is a prompt to check, not proof of fraud.`,
      investigationNotes: triage[a.event_id]?.notes ?? [],
    };
  });
}

export function toInsights(cards: InsightCard[], createdAt: string): AIInsight[] {
  const moduleOf = (c: InsightCard): AIInsight['module'] =>
    c.id.startsWith('anomaly')
      ? 'anomalies'
      : c.account_id === 'acc_business_01'
        ? 'business'
        : c.account_id === 'acc_personal_01'
          ? 'personal'
          : 'family';
  const route = { business: '/business', personal: '/personal', family: '/family/parent', anomalies: '/anomalies', wealth: '/' };
  return cards.map((c) => ({
    id: c.id,
    title: c.title,
    message: c.message,
    severity: c.severity,
    module: moduleOf(c),
    createdAt,
    relatedEventIds: c.related_event_ids,
    actionLabel: 'Open',
    actionRoute: route[moduleOf(c)],
  }));
}

export function toNotifications(events: ServerEvent[], accounts: Account[], read: Set<string>): Notification[] {
  const name = (id: string | null) => accounts.find((a) => a.id === id)?.ownerName ?? id ?? '';
  const result: Notification[] = [];
  for (let i = events.length - 1; i >= 0 && result.length < 20; i--) {
    const e = events[i];
    if (e.idempotency_key.startsWith('seed:')) continue;
    const make = (
      category: Notification['category'],
      title: string,
      message: string,
      severity: Notification['severity'],
      route: string
    ) =>
      result.push({ id: e.event_id, category, title, message, severity, route, timestamp: e.occurred_at, isRead: read.has(e.event_id) });

    if (e.type === 'approval.requested')
      make('Family approvals', `${name(e.account_id)} needs approval`, String(e.payload.reason), 'warning', '/family/parent?tab=approvals');
    else if (e.type === 'anomaly.flagged')
      make('Anomaly warnings', 'Payment flagged for review', String(e.payload.kind).replaceAll('_', ' '), 'critical', '/anomalies');
    else if (e.type === 'insight.created')
      make('AI insights', String(e.payload.title), String(e.payload.message), 'info', '/');
    else if (e.type === 'txn.failed')
      make('Payment recovery', 'Payment declined', `${String(e.payload.merchant)}: ${String(e.payload.reason)}`, 'warning', '/resilience');
    else if (e.type === 'txn.created' && e.payload.trace?.agent === 'resilience')
      make('Payment recovery', 'Interrupted payment recovered', String(e.payload.merchant), 'success', '/resilience');
  }
  return result;
}

const AGENTS = [
  { id: 'categorization', trace: 'categorization', name: 'Categorization Agent', role: 'Rule voters label every payment', to: ['anomaly', 'forecasting', 'insight_narrator'] },
  { id: 'anomaly', trace: 'anomaly', name: 'Anomaly & Duplicate Agent', role: 'Duplicate, burst, size and new-merchant rules', to: ['insight_narrator', 'resilience'] },
  { id: 'forecasting', trace: 'forecasting', name: 'Forecasting Agent', role: 'Seeded Monte Carlo on 90 days of history', to: ['business_cashflow', 'insight_narrator'] },
  { id: 'family_governance', trace: 'governance', name: 'Family Governance Agent', role: 'Teen limits and parent recommendations', to: ['resilience'] },
  { id: 'business_cashflow', trace: 'cashflow', name: 'Business Cashflow Agent', role: 'Invoices, bills and stock movements', to: ['forecasting', 'insight_narrator'] },
  { id: 'insight_narrator', trace: 'narrator', name: 'Insight Narrator Agent', role: 'Templates filled with real figures', to: [] },
  { id: 'resilience', trace: 'resilience', name: 'Resilience Agent', role: 'Finishes interrupted payments and replays the log', to: ['categorization', 'anomaly'] },
];

export const agentName = (trace: string) => AGENTS.find((a) => a.trace === trace)?.name ?? trace;

/** The agent panel is built only from events that actually happened. */
export function toAgents(events: ServerEvent[]): AgentRun[] {
  return AGENTS.map((agent) => {
    const mine = events.filter(
      (e) =>
        e.payload.trace?.agent === agent.trace ||
        (agent.id === 'business_cashflow' && (e.type === 'invoice.updated' || e.type === 'inventory.moved')) ||
        (agent.id === 'resilience' && e.type === 'replay.completed')
    );
    const last = mine.at(-1);
    const { trace, ...output } = last?.payload ?? {};
    return {
      id: `agent_${agent.id}`,
      agentId: agent.id,
      agentName: agent.name,
      role: agent.role,
      status: last ? 'completed' : 'idle',
      currentTask: agent.role,
      lastExecution: last?.occurred_at ?? '',
      successfulExecutions: mine.length,
      failureCount: 0,
      avgExecutionMs: 0,
      confidencePct: trace ? Math.round(trace.confidence * 100) : 100,
      isSimulated: false,
      lastInputEvent: last ? `${last.type} (seq #${last.seq})` : 'No events yet',
      processingSteps: trace?.steps.map((s) => `${s.rule}: ${s.result}`) ?? [],
      lastOutput: last ? JSON.stringify(output, null, 1).slice(0, 600) : '{}',
      errors: [],
      generatedInsights: [],
      connectedTo: agent.to,
    };
  });
}
