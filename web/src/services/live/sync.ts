/**
 * Loads server data into the existing store and keeps it current.
 *
 * The server is the only place balances are calculated. An event from the
 * stream marks the data stale and it is fetched again; the browser never adds
 * up money itself, so a dropped connection cannot make it drift.
 */

import { api, ApiError, setToken, webSocketUrl } from '@/services/api/client';
import { DEMO_USER } from '@/data/mockData';
import { useFinNexusStore } from '@/store/useFinNexusStore';
import { EMPTY_LIVE, mergeEvents, Session, useLiveStore } from '@/store/useLiveStore';
import { installLiveActions } from './actions';
import * as adapt from './adapters';
import { applyRecords, fetchRecords } from './records';
import type {
  Cashflow,
  FamilyOverview,
  InsightCard,
  ServerApproval,
  ServerBudget,
  ServerEntry,
  ServerEvent,
  ServerGoal,
  ServerInvoice,
  ServerItem,
  Snapshot,
} from './types';

const SESSION_KEY = 'finnexus.session';

let socket: WebSocket | null = null;
let generation = 0; // changes on sign-in, sign-out and reset; stale work stops
let attempts = 0;
let reconnectTimer: ReturnType<typeof setTimeout> | undefined;
let refreshTimer: ReturnType<typeof setTimeout> | undefined;
let refreshing = false;
let refreshAgain = false;

export function restoreSession() {
  const saved = sessionStorage.getItem(SESSION_KEY);
  if (saved) void start(JSON.parse(saved) as Session);
  else useLiveStore.setState({ restored: true });
}

export async function signIn(userId: string): Promise<Session> {
  const result = await api<{ token: string; user_id: string; role: 'owner' | 'teen' }>('/auth/login', {
    body: { user_id: userId },
  });
  const session = { token: result.token, userId: result.user_id, role: result.role };
  sessionStorage.setItem(SESSION_KEY, JSON.stringify(session));
  void start(session);
  return session;
}

export function signOut() {
  generation++;
  closeStream();
  setToken(null);
  sessionStorage.removeItem(SESSION_KEY);
  useLiveStore.setState({ ...EMPTY_LIVE, restored: true, session: null });
}

function emptyStore(session: Session) {
  const teen = session.role === 'teen';
  useFinNexusStore.setState({
    user: teen ? { ...DEMO_USER, id: session.userId, name: 'Teen', role: 'teen', avatarInitials: 'T' } : DEMO_USER,
    accounts: [],
    transactions: [],
    budgets: [],
    goals: [],
    subscriptions: [],
    family: { id: 'fam_sharma', name: 'Sharma Household', totalBalancePaise: 0, combinedAllowancePaise: 0, totalExpensesPaise: 0, monthlyBudgetPaise: 0, members: [] },
    allowances: [],
    approvals: [],
    business: { id: 'biz_sharma', name: 'Sharma Retail & Supply Co.', gstin: '', sector: '', accountId: 'acc_business_01', monthlyRevenuePaise: 0, operatingExpensesPaise: 0, availableCashPaise: 0, netProfitPaise: 0, pendingReceivablesPaise: 0, outstandingPayablesPaise: 0, inventoryValuePaise: 0 },
    inventory: [],
    sales: [],
    receivables: [],
    payables: [],
    anomalies: [],
    agents: [],
    insights: [],
    notifications: [],
    reliabilityEvents: [],
    savedSimulations: [],
    activeContext: teen ? 'family' : 'all',
    toasts: [],
    activeAccountId: 'all',
    parentUnlocked: false, // requires Guardian Secret Key on Parent Portal
    sandboxStreaming: false,
  });
}

async function start(session: Session) {
  const mine = ++generation;
  closeStream();
  setToken(session.token);
  useLiveStore.setState({ ...EMPTY_LIVE, events: [], restored: true, session });
  installLiveActions();
  emptyStore(session);
  await load(mine);
}

/** First load, or a reload after the demo was reset. Retries until it works. */
async function load(mine: number) {
  while (mine === generation) {
    try {
      useLiveStore.setState({ categories: await api<adapt.Categories>('/categories') });
      const lastSeq = await refresh(mine);
      if (lastSeq === undefined) return;
      useLiveStore.setState({ ready: true, lastSeq });
      openStream(mine);
      return;
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) return signOut();
      useLiveStore.setState({ connection: 'disconnected' });
      await new Promise((resolve) => setTimeout(resolve, 2000));
    }
  }
}

async function refresh(mine: number): Promise<number | undefined> {
  const session = useLiveStore.getState().session;
  if (!session) return;
  const owner = session.role === 'owner';
  const ownRecords = owner ? fetchRecords() : null; // never rejects
  const [snapshot, overview, approvals, budgets, goals, insights] = await Promise.all([
    api<Snapshot>('/snapshot'),
    api<FamilyOverview>('/family/overview'),
    api<ServerApproval[]>('/family/approvals'),
    api<ServerBudget[]>('/budgets'),
    api<ServerGoal[]>('/goals'),
    api<InsightCard[]>('/insights'),
  ]);
  const business = owner
    ? await Promise.all([
        api<ServerInvoice[]>('/business/invoices'),
        api<{ items: ServerItem[] }>('/business/inventory'),
        api<Cashflow>('/business/cashflow'),
        api<{ total_paise: number; items: ServerEntry[] }>('/business/sales'),
        api<{ running: boolean }>('/demo/simulator'),
      ])
    : null;
  const records = await ownRecords;
  if (mine !== generation) return;
  if (records) applyRecords(records);

  mergeEvents(snapshot.events);
  const { categories, events, triage, readNotifications } = useLiveStore.getState();
  const accounts = adapt.toAccounts(snapshot.accounts, categories, overview.teens);
  const now = new Date();

  useFinNexusStore.setState({
    accounts,
    transactions: adapt.toTransactions(snapshot.transactions, snapshot.pending, accounts, events, snapshot.anomalies, categories),
    budgets: adapt.toBudgets(budgets, categories),
    goals: adapt.toGoals(goals, accounts),
    family: adapt.toFamily(overview, categories),
    allowances: adapt.toAllowances(overview.teens, categories),
    approvals: adapt.toApprovals(approvals, overview.teens, categories),
    anomalies: adapt.toAnomalies(snapshot.anomalies, accounts, triage),
    agents: adapt.toAgents(events),
    insights: adapt.toInsights(insights, now.toISOString()),
    notifications: adapt.toNotifications(events, accounts, readNotifications),
    lastSeq: snapshot.last_seq,
    ...(session.role === 'teen' && overview.teens[0]
      ? { user: { ...useFinNexusStore.getState().user, name: overview.teens[0].name, avatarInitials: adapt.initials(overview.teens[0].name) } }
      : {}),
  });

  if (business) {
    const [invoices, inventory, cashflow, sales, simulator] = business;
    const shop = snapshot.accounts.find((a) => a.account_id === 'acc_business_01');
    useFinNexusStore.setState({
      business: adapt.toBusiness(shop, cashflow, sales.total_paise, invoices, inventory.items),
      inventory: adapt.toInventory(inventory.items),
      sales: adapt.toSales(sales.items),
      receivables: adapt.toReceivables(invoices),
      payables: adapt.toPayables(invoices, now),
      sandboxStreaming: simulator.running,
    });
    useLiveStore.setState({ invoices, cashflow, simulatorRunning: simulator.running });
  }
  useLiveStore.setState({ teens: overview.teens, insights });
  return snapshot.last_seq;
}

/** Fetch again soon. Many events in a burst cause one request round. */
export function scheduleRefresh() {
  if (refreshTimer) return;
  refreshTimer = setTimeout(async () => {
    refreshTimer = undefined;
    if (refreshing) {
      refreshAgain = true;
      return;
    }
    refreshing = true;
    try {
      await refresh(generation);
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) signOut();
      else useLiveStore.setState({ connection: 'disconnected' });
    } finally {
      refreshing = false;
      if (refreshAgain) {
        refreshAgain = false;
        scheduleRefresh();
      }
    }
  }, 250);
}

function closeStream() {
  clearTimeout(reconnectTimer);
  const old = socket;
  socket = null;
  old?.close();
}

function openStream(mine: number) {
  const { session, lastSeq } = useLiveStore.getState();
  if (!session || mine !== generation) return;
  const ws = new WebSocket(webSocketUrl(session.token, lastSeq));
  socket = ws;
  ws.onopen = () => {
    attempts = 0;
    useLiveStore.setState({ connection: 'live' });
    scheduleRefresh();
  };
  ws.onmessage = (message) => {
    const event = JSON.parse(message.data as string) as ServerEvent;
    // seq only increases, so anything at or below the cursor was already applied.
    if (socket !== ws || event.seq <= useLiveStore.getState().lastSeq) return;
    useLiveStore.setState({ lastSeq: event.seq });
    handle(event);
  };
  ws.onclose = (close) => {
    if (socket !== ws || mine !== generation) return;
    if (close.code === 4401) return signOut();
    useLiveStore.setState({ connection: 'disconnected' });
    reconnectTimer = setTimeout(() => openStream(mine), Math.min(4000, 500 * 2 ** attempts++));
  };
}

function handle(event: ServerEvent) {
  if (event.type === 'demo.reset') {
    const mine = ++generation;
    closeStream();
    useLiveStore.setState({ events: [], pulse: 0, triage: {}, readNotifications: new Set() });
    useFinNexusStore.getState().pushToast({ title: 'Demo reset', description: 'Reloading fresh data.', variant: 'info' });
    void load(mine);
    return;
  }
  mergeEvents([event]);
  announce(event);
  scheduleRefresh();
}

function announce(event: ServerEvent) {
  if (event.idempotency_key.startsWith('seed:')) return;
  const { pushToast } = useFinNexusStore.getState();
  const merchant = String(event.payload.merchant ?? '');
  const owner = useLiveStore.getState().session?.role === 'owner';
  switch (event.type) {
    case 'anomaly.flagged':
      useLiveStore.setState({ pulse: event.seq });
      pushToast({ title: 'Anomaly detected', description: String(event.payload.kind).replaceAll('_', ' '), variant: 'danger' });
      break;
    case 'approval.requested':
      pushToast({ title: owner ? 'Approval needed' : 'Sent to your parent', description: String(event.payload.reason), variant: 'warning' });
      break;
    case 'approval.decided':
      pushToast({ title: `Request ${String(event.payload.decision)}`, variant: event.payload.decision === 'approved' ? 'success' : 'warning' });
      break;
    case 'txn.failed':
      pushToast({ title: 'Payment declined', description: `${merchant}: ${String(event.payload.reason).replaceAll('_', ' ')}`, variant: 'danger' });
      break;
    case 'txn.created':
      if (event.payload.trace?.agent === 'resilience') {
        pushToast({ title: 'Interrupted payment recovered', description: merchant, variant: 'success' });
      }
      break;
    case 'replay.completed':
      pushToast({
        title: event.payload.balances_match ? 'Replay matched' : 'Replay found a mismatch',
        description: `${String(event.payload.events_replayed)} events replayed`,
        variant: event.payload.balances_match ? 'success' : 'danger',
      });
      break;
  }
}
