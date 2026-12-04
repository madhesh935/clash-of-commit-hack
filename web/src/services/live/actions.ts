/**
 * Live replacements for the store's actions: each one asks the backend, and the
 * screen changes only when the backend's data changes.
 */

import { api, ApiError } from '@/services/api/client';
import { FinNexusState, useFinNexusStore } from '@/store/useFinNexusStore';
import { useLiveStore } from '@/store/useLiveStore';
import type { Transaction } from '@/types';
import { categoryId } from './adapters';
import { scenarioBody } from './records';
import { scheduleRefresh } from './sync';
import type { PaymentResult } from './types';

export const newKey = () => crypto.randomUUID();

const toast = (title: string, variant: 'info' | 'success' | 'warning' | 'danger', description?: string) =>
  useFinNexusStore.getState().pushToast({ title, variant, description });

const rupees = (paise: number) => `₹${(paise / 100).toLocaleString('en-IN')}`;

/** Run one write. Failures are reported, never hidden. */
export async function send<T>(
  path: string,
  options: { method?: string; body?: unknown } = {},
  done?: string
): Promise<T | undefined> {
  try {
    const result = await api<T>(path, { method: options.method ?? 'POST', body: options.body });
    if (done) toast(done, 'success');
    return result;
  } catch (error) {
    const failure = error instanceof ApiError ? error : new ApiError(0, String(error));
    if (failure.status === 503) {
      toast('Payment interrupted', 'warning', 'It is saved, and will finish on retry or restart. No money has moved.');
    } else {
      toast(failure.status === 403 ? 'Not allowed' : 'Request failed', 'danger', failure.message);
    }
    return undefined;
  } finally {
    scheduleRefresh();
  }
}

export interface PaymentInput {
  accountId: string;
  amountPaise: number;
  merchant: string;
  description?: string;
  direction?: 'debit' | 'credit';
  counterpartyAccountId?: string;
  key?: string;
}

export async function submitPayment(input: PaymentInput): Promise<PaymentResult | undefined> {
  const result = await send<PaymentResult>('/transactions', {
    body: {
      idempotency_key: input.key ?? newKey(),
      account_id: input.accountId,
      amount_paise: input.amountPaise,
      merchant: input.merchant,
      description: input.description ?? '',
      direction: input.direction ?? 'debit',
      counterparty_account_id: input.counterpartyAccountId,
    },
  });
  if (result) reportPayment(result, input.merchant, input.amountPaise);
  return result;
}

function reportPayment(result: PaymentResult, merchant: string, amountPaise: number) {
  const what = `${merchant} • ${rupees(amountPaise)}`;
  if (result.status === 'posted') toast('Payment posted', 'success', what);
  else if (result.status === 'held') toast('Waiting for a parent', 'warning', what);
  else toast('Payment declined', 'danger', `${what}: ${result.reason?.replaceAll('_', ' ')}`);
}

const store = () => useFinNexusStore.getState();
const member = (memberId: string) => store().family.members.find((m) => m.id === memberId);
const allowance = (id: string) => store().allowances.find((a) => a.id === id);

function categoryIds(names: string[]): string[] {
  const { categories } = useLiveStore.getState();
  const unknown = names.filter((n) => !categoryId(categories, n));
  if (unknown.length) toast('Unknown category ignored', 'warning', unknown.join(', '));
  return names.map((n) => categoryId(categories, n)).filter((id): id is string => Boolean(id));
}

const teenUrl = (accountId: string, part: string) => `/family/teens/${accountId}/${part}`;

async function payInvoice(id: string) {
  const result = await send<PaymentResult>(`/business/invoices/${id}/pay`);
  if (result?.status === 'posted') toast('Invoice settled', 'success');
  else if (result) toast('Payment declined', 'danger', result.reason?.replaceAll('_', ' '));
}

function triage(id: string, status: FinNexusState['anomalies'][number]['status'], note?: string) {
  // The flag stays in the event log; the verdict and notes are saved beside it.
  const current = useLiveStore.getState().triage;
  const notes = [...(current[id]?.notes ?? []), ...(note ? [note] : [])];
  useLiveStore.setState({ triage: { ...current, [id]: { status, notes } } });
  void send(`/anomalies/${id}/review`, { method: 'PUT', body: { status, note } });
  useFinNexusStore.setState((s) => ({
    anomalies: s.anomalies.map((a) => (a.id === id ? { ...a, status, investigationNotes: notes } : a)),
  }));
  toast(`Alert marked as ${status}`, 'info');
}

const liveActions: Partial<FinNexusState> = {
  addTransaction: (input) => {
    void submitPayment({
      accountId: input.accountId,
      amountPaise: input.amountPaise,
      merchant: input.merchant,
      description: input.notes || input.description,
      direction: input.type,
    });
    return {} as Transaction; // no screen uses the return value in live mode
  },

  createBudget: (budget) => {
    const category = categoryIds([budget.category])[0] ?? budget.category.toLowerCase();
    void send('/budgets', { body: { account_id: budget.accountId, category, limit_paise: budget.limitPaise } }, 'Budget saved');
  },
  updateBudgetLimit: (id, limitPaise) => {
    const budget = store().budgets.find((b) => b.id === id);
    if (budget) liveActions.createBudget!({ ...budget, limitPaise });
  },
  createGoal: (goal) => {
    const owned = store().accounts.some((a) => a.id === goal.accountId);
    void send(
      '/goals',
      {
        body: {
          account_id: owned ? goal.accountId : store().accounts[0]?.id,
          name: goal.name,
          category: goal.category,
          target_paise: goal.targetAmountPaise,
          monthly_paise: goal.monthlyContributionPaise,
          target_date: goal.targetDate,
          priority: goal.priority,
        },
      },
      'Savings goal added'
    );
  },
  contributeToGoal: (id, amountPaise) => {
    void send(`/goals/${id}/contribute`, { body: { amount_paise: amountPaise, idempotency_key: newKey() } }, 'Money set aside for the goal');
  },

  decideApproval: (id, decision, note) => {
    if (decision === 'info_requested') return toast('Ask your teen directly', 'info', 'Decisions are approve or reject.');
    void send<{ payment: PaymentResult }>(`/family/approvals/${id}/decision`, {
      body: { decision, note: note ?? '' },
    }).then((result) => {
      if (result?.payment.status === 'failed' && decision === 'approved') {
        toast('Approved, but the payment failed', 'danger', result.payment.reason?.replaceAll('_', ' '));
      }
    });
  },
  submitChildPurchaseRequest: (input) => {
    const teen = member(input.teenId);
    if (!teen) return;
    void submitPayment({ accountId: teen.accountId, amountPaise: input.amountPaise, merchant: input.merchant, description: input.reason });
  },
  saveAllowance: (value) => {
    void (async () => {
      const saved = await send(teenUrl(value.accountId, 'allowance'), {
        method: 'PUT',
        body: { allowance_paise: value.monthlyAllowancePaise, frequency: value.frequency, paused: value.status === 'paused' },
      });
      if (!saved) return;
      await send(
        teenUrl(value.accountId, 'limits'),
        {
          method: 'PUT',
          body: {
            per_payment_paise: value.spendingLimitPaise,
            weekly_paise: value.weeklyLimitPaise,
            blocked_categories: categoryIds(value.categoryRestrictions),
          },
        },
        'Allowance rules saved'
      );
    })();
  },
  toggleAllowancePause: (id) => {
    const value = allowance(id);
    if (!value) return;
    void send(
      teenUrl(value.accountId, 'allowance'),
      { method: 'PUT', body: { allowance_paise: value.monthlyAllowancePaise, frequency: value.frequency, paused: value.status === 'active' } },
      value.status === 'active' ? 'Allowance paused' : 'Allowance resumed'
    );
  },
  simulateAllowanceTransfer: (id) => {
    const value = allowance(id);
    if (!value) return;
    void send<PaymentResult>(teenUrl(value.accountId, 'allowance/pay'), { body: { idempotency_key: newKey() } }).then((result) => {
      if (result) reportPayment(result, `Allowance to ${value.memberName}`, value.monthlyAllowancePaise);
    });
  },
  updateMemberControls: (memberId, patch) => {
    const teen = member(memberId);
    if (!teen) return;
    if (patch.isFrozen !== undefined) {
      void send(teenUrl(teen.accountId, 'freeze'), { method: 'PUT', body: { frozen: patch.isFrozen } }, patch.isFrozen ? 'Card frozen' : 'Card unfrozen');
    }
    const limits = {
      per_payment_paise: patch.approvalThresholdPaise ?? patch.dailyLimitPaise,
      weekly_paise: patch.monthlyLimitPaise,
      blocked_categories: patch.blockedCategories && categoryIds(patch.blockedCategories),
    };
    if (Object.values(limits).some((v) => v !== undefined)) {
      void send(teenUrl(teen.accountId, 'limits'), { method: 'PUT', body: limits }, 'Spending limits updated');
    }
  },

  addInventoryItem: (item) => {
    void send(
      '/business/inventory',
      {
        body: {
          sku: item.sku.replace(/[^A-Za-z0-9_-]/g, '-'),
          name: item.productName,
          category: item.category,
          qty: item.currentStock,
          unit_cost_paise: item.unitCostPaise,
          unit_price_paise: item.unitPricePaise,
          reorder_level: item.reorderLevel,
        },
      },
      'Product added'
    );
  },
  updateInventoryStock: (id, delta) => {
    void send<PaymentResult>(`/business/inventory/${id}/move`, { body: { qty_delta: delta, idempotency_key: newKey() } }).then((result) => {
      if (result?.status === 'posted') toast(delta > 0 ? 'Restocked and supplier paid' : 'Sale recorded', 'success');
      else if (result) toast('Payment declined', 'danger', result.reason?.replaceAll('_', ' '));
    });
  },
  collectReceivable: (id) => void payInvoice(id),
  payPayable: (id) => void payInvoice(id),

  updateAnomalyStatus: triage,
  toggleSubscriptionStatus: (id, status) => {
    void send(`/subscriptions/${id}`, { method: 'PUT', body: { status } }, 'Subscription updated');
  },
  addJournalEntry: (entry) => {
    void send(
      '/journal',
      {
        body: {
          title: entry.title,
          note: entry.note,
          mood_label: entry.moodLabel,
          milestone_tag: entry.milestoneTag,
          saved_paise: entry.savedAmountPaise,
        },
      },
      'Financial journal entry saved'
    );
  },
  saveSimulation: (sim) => {
    void send('/scenarios', { body: scenarioBody(sim) }, 'Scenario saved');
  },
  updateUserProfile: (patch) => {
    useFinNexusStore.setState((s) => ({ user: { ...s.user, ...patch } }));
    if (useLiveStore.getState().session?.role !== 'owner') return;
    const { name, email, phone, preferredLanguage } = patch;
    void send('/profile', { method: 'PUT', body: { name, email, phone, preferred_language: preferredLanguage } });
  },
  triggerAgentPulse: () => {},
  markNotificationRead: (id) => markRead([id]),
  markAllNotificationsRead: () => markRead(store().notifications.map((n) => n.id)),

  setSandboxStreaming: (on) => {
    void send(on ? '/demo/simulator/start' : '/demo/simulator/stop', {}, on ? 'Sandbox stream started' : 'Sandbox stream stopped');
  },
  resetAllSandboxData: () => void send('/demo/reset'),
  triggerSandboxScenario: (key) => {
    const pay = (accountId: string, amountPaise: number, merchant: string, description?: string) =>
      void submitPayment({ accountId, amountPaise, merchant, description });
    if (key === 'duplicate_payment') void send('/demo/anomaly');
    else if (key === 'failed_payment') void send('/demo/payment-failure', {}, 'The next payment will fail part-way');
    else if (key === 'teen_overspend') pay('acc_teen_03', 190_000, 'Hamleys', 'science fair robotics kit');
    else if (key === 'parent_approval') pay('acc_teen_01', 220_000, 'Coursera', 'statistics course');
    else if (key === 'high_value') pay('acc_personal_01', 6_850_000, 'Croma Digital Flagship');
    else if (key === 'normal_spend') pay('acc_personal_01', 145_000, 'Swiggy Instamart');
    else if (key === 'business_shortage') pay('acc_business_01', 15_000_000, 'GST Settlement', 'tax payment');
    else toast('Not available with the live backend', 'info', key.replaceAll('_', ' '));
  },
};

function markRead(ids: string[]) {
  const readNotifications = new Set([...useLiveStore.getState().readNotifications, ...ids]);
  useLiveStore.setState({ readNotifications });
  // Not worth a warning if it fails: the alert just shows as unread again.
  if (ids.length) void api('/notifications/read', { method: 'PUT', body: { ids } }).catch(() => {});
  useFinNexusStore.setState((s) => ({
    notifications: s.notifications.map((n) => ({ ...n, isRead: readNotifications.has(n.id) })),
  }));
}

let installed = false;

export function installLiveActions() {
  if (installed) return;
  installed = true;
  useFinNexusStore.setState(liveActions);
}
