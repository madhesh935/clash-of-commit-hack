'use client';

import { create } from 'zustand';
import {
  DEMO_USER,
  INITIAL_ACCOUNTS,
  INITIAL_AGENTS,
  INITIAL_ALLOWANCES,
  INITIAL_ANOMALIES,
  INITIAL_APPROVALS,
  INITIAL_BUDGETS,
  INITIAL_BUSINESS,
  INITIAL_FAMILY,
  INITIAL_GOALS,
  INITIAL_INSIGHTS,
  INITIAL_INVENTORY,
  INITIAL_INVESTMENTS,
  INITIAL_JOURNALS,
  INITIAL_LOANS,
  INITIAL_NOTIFICATIONS,
  INITIAL_PAYABLES,
  INITIAL_RECEIVABLES,
  INITIAL_RELIABILITY_EVENTS,
  INITIAL_SALES,
  INITIAL_SAVED_SIMULATIONS,
  INITIAL_SUBSCRIPTIONS,
  INITIAL_TRANSACTIONS,
} from '@/data/mockData';
import {
  Account,
  AccountContext,
  AgentRun,
  AIInsight,
  Allowance,
  AnomalyAlert,
  ApprovalRequest,
  Budget,
  Business,
  FamilyGroup,
  FinancialJournal,
  InventoryItem,
  Investment,
  Loan,
  Notification,
  Payable,
  PaymentMethod,
  Receivable,
  ReliabilityEvent,
  ReliabilityStage,
  Sale,
  SavingsGoal,
  Simulation,
  SubscriptionItem,
  Transaction,
  TransactionDirection,
  User,
} from '@/types';

export interface ToastMessage {
  id: string;
  title: string;
  description?: string;
  variant: 'info' | 'success' | 'warning' | 'danger';
}

interface NewTransactionInput {
  merchant: string;
  description: string;
  category: string;
  type: TransactionDirection;
  paymentMethod: PaymentMethod;
  accountId: string;
  amountPaise: number;
  date?: string;
  notes?: string;
  isSimulated?: boolean;
}

export interface FinNexusState {
  // Session & UI
  user: User;
  theme: 'dark' | 'light';
  /** Accessible mode: higher-contrast colours. Off by default; remembered per browser. */
  highContrast: boolean;
  sandboxMode: boolean;
  sandboxStreaming: boolean;
  activeContext: AccountContext;
  activeAccountId: string;
  sidebarCollapsed: boolean;
  mobileNavOpen: boolean;
  aiDrawerOpen: boolean;
  parentUnlocked: boolean;
  parentSecretKey: string;
  addTxnModalOpen: boolean;
  addBudgetModalOpen: boolean;
  addGoalModalOpen: boolean;
  toasts: ToastMessage[];
  lastSeq: number;

  // Domain Data
  accounts: Account[];
  transactions: Transaction[];
  budgets: Budget[];
  goals: SavingsGoal[];
  subscriptions: SubscriptionItem[];
  family: FamilyGroup;
  allowances: Allowance[];
  approvals: ApprovalRequest[];
  business: Business;
  inventory: InventoryItem[];
  sales: Sale[];
  receivables: Receivable[];
  payables: Payable[];
  investments: Investment[];
  loans: Loan[];
  anomalies: AnomalyAlert[];
  agents: AgentRun[];
  insights: AIInsight[];
  notifications: Notification[];
  journals: FinancialJournal[];
  reliabilityEvents: ReliabilityEvent[];
  savedSimulations: Simulation[];

  // Actions
  setTheme: (theme: 'dark' | 'light') => void;
  toggleTheme: () => void;
  setHighContrast: (on: boolean) => void;
  setActiveContext: (ctx: AccountContext) => void;
  setActiveAccountId: (accountId: string) => void;
  setSidebarCollapsed: (collapsed: boolean) => void;
  setMobileNavOpen: (open: boolean) => void;
  setAiDrawerOpen: (open: boolean) => void;
  setAddTxnModalOpen: (open: boolean) => void;
  setAddBudgetModalOpen: (open: boolean) => void;
  setAddGoalModalOpen: (open: boolean) => void;
  setSandboxStreaming: (streaming: boolean) => void;
  updateUserProfile: (patch: Partial<User>) => void;

  pushToast: (toast: Omit<ToastMessage, 'id'>) => void;
  dismissToast: (id: string) => void;

  // Financial Workflows
  addTransaction: (input: NewTransactionInput) => Transaction;
  createBudget: (budget: Omit<Budget, 'id' | 'spentPaise'>) => void;
  updateBudgetLimit: (id: string, limitPaise: number) => void;
  createGoal: (goal: Omit<SavingsGoal, 'id'>) => void;
  contributeToGoal: (id: string, amountPaise: number) => void;
  toggleSubscriptionStatus: (id: string, status: SubscriptionItem['status']) => void;

  // Family & Governance
  unlockParentPortal: (key: string) => boolean;
  lockParentPortal: () => void;
  updateParentSecretKey: (newKey: string) => void;
  submitChildPurchaseRequest: (input: {
    teenId: string;
    merchant: string;
    category: string;
    amountPaise: number;
    reason: string;
  }) => void;
  decideApproval: (id: string, decision: 'approved' | 'rejected' | 'info_requested', note?: string) => void;
  saveAllowance: (allowance: Omit<Allowance, 'id' | 'lastDisbursedAt'> & { id?: string }) => void;
  toggleAllowancePause: (id: string) => void;
  simulateAllowanceTransfer: (id: string) => void;
  updateMemberControls: (
    memberId: string,
    patch: {
      dailyLimitPaise?: number;
      monthlyLimitPaise?: number;
      approvalThresholdPaise?: number;
      blockedCategories?: string[];
      isFrozen?: boolean;
    }
  ) => void;

  // Business
  addInventoryItem: (item: Omit<InventoryItem, 'id' | 'status' | 'lastUpdated'>) => void;
  updateInventoryStock: (id: string, delta: number) => void;
  collectReceivable: (id: string) => void;
  payPayable: (id: string) => void;

  // Wealth & Forecasts
  saveSimulation: (sim: Omit<Simulation, 'id' | 'createdAt'>) => void;

  // Anomalies & Agents
  updateAnomalyStatus: (id: string, status: AnomalyAlert['status'], note?: string) => void;
  triggerAgentPulse: (agentId: string, task: string, output: string) => void;

  // Reliability Theater & Sandbox
  runReliabilityScenario: (
    scenario: 'success' | 'failed' | 'timeout' | 'duplicate' | 'interruption' | 'replay'
  ) => void;
  triggerSandboxScenario: (scenarioKey: string) => void;
  resetAllSandboxData: () => void;

  // Notifications & Journal
  markNotificationRead: (id: string) => void;
  markAllNotificationsRead: () => void;
  addJournalEntry: (entry: Omit<FinancialJournal, 'id'>) => void;
}

function computeInventoryStatus(stock: number, reorderLevel: number): InventoryItem['status'] {
  if (stock <= Math.floor(reorderLevel * 0.6)) return 'critical';
  if (stock <= reorderLevel) return 'low_stock';
  return 'healthy';
}

export const useFinNexusStore = create<FinNexusState>((set, get) => ({
  user: DEMO_USER,
  theme: 'dark',
  highContrast: false,
  sandboxMode: true,
  sandboxStreaming: false,
  activeContext: 'all',
  activeAccountId: 'all',
  sidebarCollapsed: false,
  mobileNavOpen: false,
  aiDrawerOpen: false,
  parentUnlocked: false,
  parentSecretKey: 'FN-2026',
  addTxnModalOpen: false,
  addBudgetModalOpen: false,
  addGoalModalOpen: false,
  toasts: [],
  lastSeq: 1012,

  accounts: INITIAL_ACCOUNTS,
  transactions: INITIAL_TRANSACTIONS,
  budgets: INITIAL_BUDGETS,
  goals: INITIAL_GOALS,
  subscriptions: INITIAL_SUBSCRIPTIONS,
  family: INITIAL_FAMILY,
  allowances: INITIAL_ALLOWANCES,
  approvals: INITIAL_APPROVALS,
  business: INITIAL_BUSINESS,
  inventory: INITIAL_INVENTORY,
  sales: INITIAL_SALES,
  receivables: INITIAL_RECEIVABLES,
  payables: INITIAL_PAYABLES,
  investments: INITIAL_INVESTMENTS,
  loans: INITIAL_LOANS,
  anomalies: INITIAL_ANOMALIES,
  agents: INITIAL_AGENTS,
  insights: INITIAL_INSIGHTS,
  notifications: INITIAL_NOTIFICATIONS,
  journals: INITIAL_JOURNALS,
  reliabilityEvents: INITIAL_RELIABILITY_EVENTS,
  savedSimulations: INITIAL_SAVED_SIMULATIONS,

  setTheme: (theme) => set({ theme }),
  toggleTheme: () => set((s) => ({ theme: s.theme === 'dark' ? 'light' : 'dark' })),
  setHighContrast: (highContrast) => set({ highContrast }),
  setActiveContext: (activeContext) =>
    set(() => ({ activeContext, activeAccountId: 'all' })),
  setActiveAccountId: (activeAccountId) =>
    set((s) => {
      if (activeAccountId === 'all') return { activeAccountId };
      const acc = s.accounts.find((a) => a.id === activeAccountId);
      let activeContext: AccountContext = s.activeContext;
      if (acc?.type === 'personal' || acc?.type === 'savings') activeContext = 'personal';
      else if (acc?.type === 'family_parent' || acc?.type === 'family_teen') activeContext = 'family';
      else if (acc?.type === 'business') activeContext = 'business';
      return { activeAccountId, activeContext };
    }),
  setSidebarCollapsed: (sidebarCollapsed) => set({ sidebarCollapsed }),
  setMobileNavOpen: (mobileNavOpen) => set({ mobileNavOpen }),
  setAiDrawerOpen: (aiDrawerOpen) => set({ aiDrawerOpen }),
  setAddTxnModalOpen: (addTxnModalOpen) => set({ addTxnModalOpen }),
  setAddBudgetModalOpen: (addBudgetModalOpen) => set({ addBudgetModalOpen }),
  setAddGoalModalOpen: (addGoalModalOpen) => set({ addGoalModalOpen }),
  setSandboxStreaming: (sandboxStreaming) => set({ sandboxStreaming }),
  updateUserProfile: (patch) =>
    set((s) => ({ user: { ...s.user, ...patch } })),

  pushToast: (toast) => {
    const id = `toast_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    set((s) => ({ toasts: [...s.toasts.slice(-3), { ...toast, id }] }));
    setTimeout(() => {
      get().dismissToast(id);
    }, 4500);
  },
  dismissToast: (id) => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })),

  addTransaction: (input) => {
    const state = get();
    const account = state.accounts.find((a) => a.id === input.accountId) ?? state.accounts[0];
    const nextSeq = state.lastSeq + 1;
    const isLarge = input.type === 'debit' && input.amountPaise >= 2_500_000;
    const tx: Transaction = {
      id: `txn_${nextSeq}`,
      seq: nextSeq,
      idempotencyKey: `idem_${nextSeq}_${Date.now()}`,
      merchant: input.merchant,
      description: input.description || `${input.merchant} transaction`,
      date: input.date || new Date().toISOString(),
      category: input.category,
      accountId: account.id,
      accountName: account.name,
      accountType: account.type,
      amountPaise: input.amountPaise,
      type: input.type,
      paymentMethod: input.paymentMethod,
      status: isLarge ? 'flagged' : 'completed',
      notes: input.notes,
      source: input.isSimulated ? 'simulator' : 'user',
      isSimulated: input.isSimulated ?? true,
      anomalyScore: isLarge ? 78 : 12,
      agentCategorizedRule: 'rule:live_stream_classifier',
    };

    const delta = input.type === 'credit' ? input.amountPaise : -input.amountPaise;

    set((s) => {
      const accounts = s.accounts.map((a) =>
        a.id === account.id
          ? {
              ...a,
              balancePaise: a.balancePaise + delta,
              monthlyInflowPaise:
                input.type === 'credit' ? a.monthlyInflowPaise + input.amountPaise : a.monthlyInflowPaise,
              monthlyOutflowPaise:
                input.type === 'debit' ? a.monthlyOutflowPaise + input.amountPaise : a.monthlyOutflowPaise,
            }
          : a
      );

      const budgets = s.budgets.map((b) =>
        input.type === 'debit' && b.category === input.category && b.accountId === account.id
          ? { ...b, spentPaise: b.spentPaise + input.amountPaise }
          : b
      );

      const business =
        account.id === 'acc_business_01'
          ? {
              ...s.business,
              availableCashPaise: s.business.availableCashPaise + delta,
              monthlyRevenuePaise:
                input.type === 'credit'
                  ? s.business.monthlyRevenuePaise + input.amountPaise
                  : s.business.monthlyRevenuePaise,
              operatingExpensesPaise:
                input.type === 'debit'
                  ? s.business.operatingExpensesPaise + input.amountPaise
                  : s.business.operatingExpensesPaise,
            }
          : s.business;

      const agents = s.agents.map((ag) =>
        ag.agentId === 'categorization'
          ? {
              ...ag,
              status: 'completed' as const,
              successfulExecutions: ag.successfulExecutions + 1,
              lastExecution: new Date().toISOString(),
              lastInputEvent: `txn.created (seq #${nextSeq} — ${input.merchant})`,
              lastOutput: JSON.stringify({ category: input.category, confidence: 0.96 }),
            }
          : ag
      );

      const newAnomalies = isLarge
        ? [
            {
              id: `anom_${nextSeq}`,
              transactionId: tx.id,
              userId: s.user.id,
              userName: `${s.user.name} (${account.type})`,
              accountId: account.id,
              merchant: input.merchant,
              amountPaise: input.amountPaise,
              riskScore: 78,
              severity: 'medium' as const,
              detectionType: 'unusual_amount' as const,
              timestamp: tx.date,
              status: 'pending' as const,
              reason: `High-value transaction flagged by Anomaly Detection Agent for review.`,
              historicalPattern: 'Exceeds standard single-transaction baseline.',
              riskIndicators: ['High ticket size', 'Real-time velocity check'],
              relatedTransactionIds: [tx.id],
              agentExplanation: 'Flagged for operator review; not automatically classified as fraud.',
              investigationNotes: [],
            },
            ...s.anomalies,
          ]
        : s.anomalies;

      return {
        lastSeq: nextSeq,
        transactions: [tx, ...s.transactions],
        accounts,
        budgets,
        business,
        agents,
        anomalies: newAnomalies,
      };
    });

    get().pushToast({
      title: 'Transaction recorded',
      description: `${input.merchant} (${input.type === 'credit' ? '+' : '-'}₹${(input.amountPaise / 100).toLocaleString('en-IN')})`,
      variant: isLarge ? 'warning' : 'success',
    });

    return tx;
  },

  createBudget: (budget) => {
    const id = `bud_${Date.now()}`;
    set((s) => ({
      budgets: [...s.budgets, { ...budget, id, spentPaise: 0 }],
    }));
    get().pushToast({ title: 'Budget created', description: `${budget.category} limit saved.`, variant: 'success' });
  },

  updateBudgetLimit: (id, limitPaise) => {
    set((s) => ({
      budgets: s.budgets.map((b) => (b.id === id ? { ...b, limitPaise } : b)),
    }));
    get().pushToast({ title: 'Budget limit updated', variant: 'info' });
  },

  createGoal: (goal) => {
    const id = `goal_${Date.now()}`;
    set((s) => ({ goals: [...s.goals, { ...goal, id }] }));
    get().pushToast({ title: 'Savings goal added', description: goal.name, variant: 'success' });
  },

  contributeToGoal: (id, amountPaise) => {
    set((s) => ({
      goals: s.goals.map((g) =>
        g.id === id ? { ...g, savedAmountPaise: Math.min(g.targetAmountPaise, g.savedAmountPaise + amountPaise) } : g
      ),
      accounts: s.accounts.map((a) =>
        a.id === 'acc_personal_01' ? { ...a, balancePaise: Math.max(0, a.balancePaise - amountPaise) } : a
      ),
    }));
    get().pushToast({
      title: 'Goal contribution simulated',
      description: `Allocated ₹${(amountPaise / 100).toLocaleString('en-IN')}`,
      variant: 'success',
    });
  },

  toggleSubscriptionStatus: (id, status) => {
    set((s) => ({
      subscriptions: s.subscriptions.map((sub) => (sub.id === id ? { ...sub, status } : sub)),
    }));
    get().pushToast({ title: 'Subscription status updated', variant: 'info' });
  },

  unlockParentPortal: (key) => {
    const valid = key.trim() === get().parentSecretKey;
    if (valid) {
      set({ parentUnlocked: true });
      get().pushToast({
        title: 'Parent Guardian Portal Unlocked',
        description: 'Full family controls and approvals enabled.',
        variant: 'success',
      });
    } else {
      get().pushToast({
        title: 'Invalid Parent Secret Key',
        description: 'Please verify your Guardian Secret Key and try again.',
        variant: 'danger',
      });
    }
    return valid;
  },

  lockParentPortal: () => {
    set({ parentUnlocked: false });
    get().pushToast({
      title: 'Parent Portal Locked',
      description: 'Secret key required to access parent governance controls.',
      variant: 'info',
    });
  },

  updateParentSecretKey: (newKey) => {
    const trimmed = newKey.trim();
    if (trimmed.length < 4) {
      get().pushToast({
        title: 'Key too short',
        description: 'Secret key must be at least 4 characters.',
        variant: 'warning',
      });
      return;
    }
    set({ parentSecretKey: trimmed });
    get().pushToast({
      title: 'Parent Secret Key Updated',
      description: 'Your new key is active for future unlocks.',
      variant: 'success',
    });
  },

  submitChildPurchaseRequest: (input) => {
    const state = get();
    const member = state.family.members.find((m) => m.id === input.teenId);
    if (!member) return;
    if (member.isFrozen) {
      get().pushToast({
        title: 'Wallet Frozen',
        description: `${member.name}'s wallet is currently frozen by a parent.`,
        variant: 'danger',
      });
      return;
    }
    const id = `apr_${Date.now()}`;
    const newReq: ApprovalRequest = {
      id,
      requestEventId: `evt_req_${Date.now()}`,
      teenId: member.id,
      teenName: member.name,
      accountId: member.accountId,
      requestedAmountPaise: input.amountPaise,
      merchant: input.merchant,
      category: input.category,
      requestDate: new Date().toISOString(),
      availableAllowancePaise: member.availableBalancePaise,
      reason: input.reason,
      status: 'pending',
    };
    set((s) => ({
      approvals: [newReq, ...s.approvals],
      notifications: [
        {
          id: `not_${Date.now()}`,
          category: 'Family approvals',
          title: `${member.name} requested ₹${(input.amountPaise / 100).toLocaleString('en-IN')}`,
          message: `${input.merchant} — ${input.reason}`,
          timestamp: new Date().toISOString(),
          isRead: false,
          severity: 'warning',
          route: '/family/parent',
        },
        ...s.notifications,
      ],
    }));
    get().pushToast({
      title: 'Purchase Request Sent to Parent',
      description: `${input.merchant} • ₹${(input.amountPaise / 100).toLocaleString('en-IN')}`,
      variant: 'info',
    });
  },

  decideApproval: (id, decision, note) => {
    const req = get().approvals.find((a) => a.id === id);
    if (!req) return;

    set((s) => {
      const approvals = s.approvals.map((a) =>
        a.id === id ? { ...a, status: decision, parentNote: note ?? a.parentNote } : a
      );

      let accounts = s.accounts;
      let family = s.family;
      let transactions = s.transactions;
      let nextSeq = s.lastSeq;

      if (decision === 'approved') {
        nextSeq += 1;
        accounts = s.accounts.map((a) =>
          a.id === req.accountId
            ? {
                ...a,
                balancePaise: Math.max(0, a.balancePaise - req.requestedAmountPaise),
                monthlyOutflowPaise: a.monthlyOutflowPaise + req.requestedAmountPaise,
              }
            : a
        );
        family = {
          ...s.family,
          totalExpensesPaise: s.family.totalExpensesPaise + req.requestedAmountPaise,
          members: s.family.members.map((m) =>
            m.id === req.teenId
              ? {
                  ...m,
                  availableBalancePaise: Math.max(0, m.availableBalancePaise - req.requestedAmountPaise),
                  spentAmountPaise: m.spentAmountPaise + req.requestedAmountPaise,
                }
              : m
          ),
        };
        const approvedTx: Transaction = {
          id: `txn_${nextSeq}`,
          seq: nextSeq,
          idempotencyKey: `idem_apr_${req.id}`,
          merchant: req.merchant,
          description: `Approved teen purchase (${req.teenName}): ${req.reason}`,
          date: new Date().toISOString(),
          category: req.category,
          accountId: req.accountId,
          accountName: `${req.teenName.split(' ')[0]} Teen Wallet`,
          accountType: 'family_teen',
          amountPaise: req.requestedAmountPaise,
          type: 'debit',
          paymentMethod: 'UPI',
          status: 'completed',
          source: 'user',
          isSimulated: true,
          agentCategorizedRule: 'rule:parent_approved_resume',
        };
        transactions = [
          approvedTx,
          ...s.transactions.map((t) =>
            t.id === 'txn_1011' && req.id === 'apr_101' ? { ...t, status: 'completed' as const } : t
          ),
        ];
      } else if (decision === 'rejected') {
        transactions = s.transactions.map((t) =>
          t.id === 'txn_1011' && req.id === 'apr_101' ? { ...t, status: 'failed' as const } : t
        );
      }

      const notifications: Notification[] = [
        {
          id: `not_${Date.now()}`,
          category: 'Family approvals',
          title: `Approval ${decision === 'approved' ? 'Approved' : decision === 'rejected' ? 'Rejected' : 'Info Requested'}`,
          message: `${req.teenName} — ${req.merchant} (₹${(req.requestedAmountPaise / 100).toLocaleString('en-IN')})`,
          timestamp: new Date().toISOString(),
          isRead: false,
          severity: decision === 'approved' ? 'success' : 'warning',
          route: '/family',
        },
        ...s.notifications,
      ];

      return { approvals, accounts, family, transactions, lastSeq: nextSeq, notifications };
    });

    get().pushToast({
      title:
        decision === 'approved'
          ? `Approved ${req.teenName}'s purchase`
          : decision === 'rejected'
          ? `Rejected ${req.teenName}'s request`
          : `Requested more info from ${req.teenName}`,
      description: `${req.merchant} • ₹${(req.requestedAmountPaise / 100).toLocaleString('en-IN')}`,
      variant: decision === 'approved' ? 'success' : 'warning',
    });
  },

  saveAllowance: (allowance) => {
    set((s) => {
      const exists = allowance.id ? s.allowances.find((a) => a.id === allowance.id) : null;
      const allowances = exists
        ? s.allowances.map((a) => (a.id === allowance.id ? { ...a, ...allowance } : a))
        : [
            ...s.allowances,
            {
              ...allowance,
              id: `allw_${Date.now()}`,
              lastDisbursedAt: new Date().toISOString().slice(0, 10),
            },
          ];

      const family = {
        ...s.family,
        members: s.family.members.map((m) =>
          m.id === allowance.memberId
            ? {
                ...m,
                monthlyAllowancePaise: allowance.monthlyAllowancePaise,
                dailyLimitPaise: allowance.spendingLimitPaise,
                blockedCategories: allowance.categoryRestrictions,
              }
            : m
        ),
      };
      return { allowances, family };
    });
    get().pushToast({ title: 'Allowance configuration saved', variant: 'success' });
  },

  toggleAllowancePause: (id) => {
    set((s) => ({
      allowances: s.allowances.map((a) =>
        a.id === id ? { ...a, status: a.status === 'active' ? 'paused' : 'active' } : a
      ),
    }));
    get().pushToast({ title: 'Allowance status toggled', variant: 'info' });
  },

  simulateAllowanceTransfer: (id) => {
    const allw = get().allowances.find((a) => a.id === id);
    if (!allw) return;
    set((s) => ({
      accounts: s.accounts.map((a) => {
        if (a.id === 'acc_parent_01') return { ...a, balancePaise: Math.max(0, a.balancePaise - allw.monthlyAllowancePaise) };
        if (a.id === allw.accountId) return { ...a, balancePaise: a.balancePaise + allw.monthlyAllowancePaise };
        return a;
      }),
      family: {
        ...s.family,
        totalBalancePaise: Math.max(0, s.family.totalBalancePaise - allw.monthlyAllowancePaise),
        members: s.family.members.map((m) =>
          m.id === allw.memberId
            ? { ...m, availableBalancePaise: m.availableBalancePaise + allw.monthlyAllowancePaise }
            : m
        ),
      },
    }));
    get().pushToast({
      title: 'Allowance transfer simulated',
      description: `Disbursed ₹${(allw.monthlyAllowancePaise / 100).toLocaleString('en-IN')} to ${allw.memberName}`,
      variant: 'success',
    });
  },

  updateMemberControls: (memberId, patch) => {
    set((s) => {
      const target = s.family.members.find((m) => m.id === memberId);
      return {
        family: {
          ...s.family,
          members: s.family.members.map((m) => (m.id === memberId ? { ...m, ...patch } : m)),
        },
        accounts: target
          ? s.accounts.map((a) =>
              a.id === target.accountId
                ? {
                    ...a,
                    isFrozen: patch.isFrozen ?? a.isFrozen,
                    dailyLimitPaise: patch.dailyLimitPaise ?? a.dailyLimitPaise,
                    monthlyLimitPaise: patch.monthlyLimitPaise ?? a.monthlyLimitPaise,
                    approvalThresholdPaise: patch.approvalThresholdPaise ?? a.approvalThresholdPaise,
                    blockedCategories: patch.blockedCategories ?? a.blockedCategories,
                  }
                : a
            )
          : s.accounts,
      };
    });
    get().pushToast({ title: 'Family spending controls updated', variant: 'success' });
  },

  addInventoryItem: (item) => {
    const id = `inv_${Date.now()}`;
    const newItem: InventoryItem = {
      ...item,
      id,
      status: computeInventoryStatus(item.currentStock, item.reorderLevel),
      lastUpdated: new Date().toISOString().slice(0, 10),
    };
    set((s) => ({
      inventory: [newItem, ...s.inventory],
      business: {
        ...s.business,
        inventoryValuePaise: s.business.inventoryValuePaise + item.currentStock * item.unitCostPaise,
      },
    }));
    get().pushToast({ title: 'Product added to inventory', description: item.productName, variant: 'success' });
  },

  updateInventoryStock: (id, delta) => {
    set((s) => {
      let valueDelta = 0;
      const inventory = s.inventory.map((item) => {
        if (item.id !== id) return item;
        const nextStock = Math.max(0, item.currentStock + delta);
        valueDelta = (nextStock - item.currentStock) * item.unitCostPaise;
        return {
          ...item,
          currentStock: nextStock,
          status: computeInventoryStatus(nextStock, item.reorderLevel),
          lastUpdated: new Date().toISOString().slice(0, 10),
        };
      });
      return {
        inventory,
        business: {
          ...s.business,
          inventoryValuePaise: Math.max(0, s.business.inventoryValuePaise + valueDelta),
        },
      };
    });
    get().pushToast({ title: 'Inventory stock updated', variant: 'info' });
  },

  collectReceivable: (id) => {
    const rec = get().receivables.find((r) => r.id === id);
    if (!rec || rec.paymentStatus === 'paid') return;
    get().addTransaction({
      merchant: rec.customer,
      description: `Invoice ${rec.invoiceNumber} settled`,
      category: 'Customer Collection',
      type: 'credit',
      paymentMethod: 'NEFT/RTGS',
      accountId: 'acc_business_01',
      amountPaise: rec.amountDuePaise,
      isSimulated: true,
    });
    set((s) => ({
      receivables: s.receivables.map((r) =>
        r.id === id ? { ...r, paymentStatus: 'paid', daysOverdue: 0 } : r
      ),
      business: {
        ...s.business,
        pendingReceivablesPaise: Math.max(0, s.business.pendingReceivablesPaise - rec.amountDuePaise),
      },
    }));
  },

  payPayable: (id) => {
    const pay = get().payables.find((p) => p.id === id);
    if (!pay || pay.status === 'paid') return;
    get().addTransaction({
      merchant: pay.supplier,
      description: `Supplier bill ${pay.billNumber} payment`,
      category: 'Supplier Payment',
      type: 'debit',
      paymentMethod: 'NEFT/RTGS',
      accountId: 'acc_business_01',
      amountPaise: pay.amountPaise,
      isSimulated: true,
    });
    set((s) => ({
      payables: s.payables.map((p) => (p.id === id ? { ...p, status: 'paid' } : p)),
      business: {
        ...s.business,
        outstandingPayablesPaise: Math.max(0, s.business.outstandingPayablesPaise - pay.amountPaise),
      },
    }));
  },

  saveSimulation: (sim) => {
    const item: Simulation = {
      ...sim,
      id: `sim_${Date.now()}`,
      createdAt: new Date().toISOString().slice(0, 10),
    };
    set((s) => ({ savedSimulations: [item, ...s.savedSimulations] }));
    get().pushToast({ title: 'Scenario saved', description: sim.name, variant: 'success' });
  },

  updateAnomalyStatus: (id, status, note) => {
    set((s) => ({
      anomalies: s.anomalies.map((a) =>
        a.id === id
          ? {
              ...a,
              status,
              investigationNotes: note ? [...a.investigationNotes, note] : a.investigationNotes,
            }
          : a
      ),
    }));
    get().pushToast({ title: `Alert marked as ${status}`, variant: 'info' });
  },

  triggerAgentPulse: (agentId, task, output) => {
    set((s) => ({
      agents: s.agents.map((ag) =>
        ag.agentId === agentId
          ? {
              ...ag,
              status: 'completed',
              currentTask: task,
              lastExecution: new Date().toISOString(),
              successfulExecutions: ag.successfulExecutions + 1,
              lastOutput: output,
            }
          : ag
      ),
    }));
  },

  runReliabilityScenario: (scenario) => {
    const now = Date.now();
    const txRef = `PAY-IND-${Math.floor(1000 + (now % 9000))}`;
    const idem = `idem_sim_${now}`;

    const pushStage = (stage: ReliabilityStage, detail: string, isHealed = false, delay = 0) => {
      setTimeout(() => {
        set((s) => {
          const nextSeq = (s.reliabilityEvents[0]?.seq ?? 402) + 1;
          const ev: ReliabilityEvent = {
            id: `rel_${nextSeq}_${Math.random().toString(36).slice(2, 5)}`,
            seq: nextSeq,
            txRef,
            idempotencyKey: idem,
            merchant:
              scenario === 'duplicate'
                ? 'Flipkart Wholesale Electronics'
                : scenario === 'replay'
                ? 'Deterministic Ledger Replay'
                : 'Sri Lakshmi Wholesale Packaging',
            amountPaise: scenario === 'replay' ? 0 : 1_850_000,
            stage,
            detail,
            timestamp: new Date().toISOString(),
            isHealed,
            isSimulated: true,
          };
          return { reliabilityEvents: [ev, ...s.reliabilityEvents].slice(0, 40) };
        });
      }, delay);
    };

    if (scenario === 'success') {
      pushStage('TRANSACTION_CREATED', 'Intent persisted to SQLite event store before dispatch', false, 0);
      pushStage('TRANSACTION_VALIDATED', 'Idempotency key & double-entry invariants passed', false, 350);
      pushStage('PAYMENT_INITIATED', 'Dispatched to settlement rail', false, 700);
      pushStage('TRANSACTION_COMPLETED', 'Ledger debited atomically; WebSocket seq broadcasted', false, 1100);
    } else if (scenario === 'failed') {
      pushStage('TRANSACTION_CREATED', 'Intent logged with txn.requested', false, 0);
      pushStage('PAYMENT_INITIATED', 'Sent to payment gateway', false, 350);
      pushStage('PAYMENT_FAILED', 'Simulated gateway 502 drop mid-flight', false, 750);
      pushStage('RECOVERY_STARTED', 'Resilience Agent inspecting outbox & compensating ledger', false, 1200);
      pushStage('STATUS_VERIFIED', 'Gateway confirmed no debit occurred', false, 1650);
      pushStage('TRANSACTION_RECONCILED', 'Healed cleanly — zero orphan balance drift', true, 2100);
    } else if (scenario === 'timeout') {
      pushStage('TRANSACTION_CREATED', 'Intent logged before network call', false, 0);
      pushStage('PAYMENT_INITIATED', 'Awaiting gateway ACK', false, 350);
      pushStage('GATEWAY_TIMEOUT', 'Gateway ACK timed out after 5000ms (unknown state)', false, 800);
      pushStage('RECOVERY_STARTED', 'Resilience Agent querying status by idempotency_key', false, 1300);
      pushStage('STATUS_VERIFIED', 'Settlement found on rail; avoiding double charge', false, 1800);
      pushStage('TRANSACTION_RECONCILED', 'Unknown state resolved to reconciled', true, 2250);
    } else if (scenario === 'duplicate') {
      pushStage('TRANSACTION_CREATED', 'Duplicate client retry arrived with matching idempotency_key', false, 0);
      pushStage('DUPLICATE_BLOCKED', 'Unique constraint intercepted retry; returning original seq result', true, 550);
    } else if (scenario === 'interruption') {
      pushStage('TRANSACTION_CREATED', 'txn.requested persisted prior to worker crash', false, 0);
      pushStage('SERVER_INTERRUPTED', 'Simulated worker restart mid-transaction', false, 450);
      pushStage('RECOVERY_STARTED', 'Startup boot scan found pending txn.requested', false, 950);
      pushStage('STATUS_VERIFIED', 'Re-executed idempotently after restart', false, 1450);
      pushStage('TRANSACTION_RECONCILED', 'Restart recovery completed with 100% ledger parity', true, 1950);
    } else if (scenario === 'replay') {
      pushStage('RECOVERY_STARTED', 'Replaying all stored events in strict seq order', false, 0);
      pushStage('STATUS_VERIFIED', 'Recomputed 7 account balances from double-entry log', false, 600);
      pushStage('TRANSACTION_RECONCILED', 'Replay complete — all balances match current state (0 drift)', true, 1200);
    }

    get().pushToast({
      title: `Reliability scenario: ${scenario}`,
      description: 'Watch live event lifecycle transitions below.',
      variant: scenario === 'success' || scenario === 'replay' ? 'success' : 'warning',
    });
  },

  triggerSandboxScenario: (scenarioKey) => {
    const s = get();
    switch (scenarioKey) {
      case 'normal_spend':
        s.addTransaction({
          merchant: 'Swiggy Instamart',
          description: 'Grocery order debit',
          category: 'Groceries',
          type: 'debit',
          paymentMethod: 'UPI',
          accountId: 'acc_personal_01',
          amountPaise: 145_000,
          isSimulated: true,
        });
        break;
      case 'high_value':
        s.addTransaction({
          merchant: 'Croma Digital Flagship',
          description: 'Simulated unusual high-value electronics purchase',
          category: 'Shopping',
          type: 'debit',
          paymentMethod: 'Card',
          accountId: 'acc_personal_01',
          amountPaise: 6_850_000,
          isSimulated: true,
        });
        break;
      case 'duplicate_payment':
        s.addTransaction({
          merchant: 'Flipkart Wholesale Electronics',
          description: 'Simulated duplicate vendor debit',
          category: 'Equipment & Ops',
          type: 'debit',
          paymentMethod: 'Card',
          accountId: 'acc_business_01',
          amountPaise: 2_890_000,
          isSimulated: true,
        });
        break;
      case 'failed_payment':
        s.runReliabilityScenario('failed');
        break;
      case 'teen_overspend': {
        const nextId = `apr_${Date.now()}`;
        set((st) => ({
          approvals: [
            {
              id: nextId,
              requestEventId: `evt_${nextId}`,
              teenId: 'user_teen_03',
              teenName: 'Rohan Sharma',
              accountId: 'acc_teen_03',
              requestedAmountPaise: 190_000,
              merchant: 'Hamleys Toy Store',
              category: 'Shopping',
              requestDate: new Date().toISOString(),
              availableAllowancePaise: 195_000,
              reason: 'Robotics kit for science fair',
              status: 'pending',
            },
            ...st.approvals,
          ],
        }));
        s.pushToast({ title: 'Teen approval request generated', description: 'Rohan requested ₹1,900 at Hamleys', variant: 'warning' });
        break;
      }
      case 'parent_approval':
        set((st) => ({
          approvals: [
            {
              id: `apr_${Date.now()}`,
              requestEventId: `evt_apr_${Date.now()}`,
              teenId: 'user_teen_01',
              teenName: 'Aarav Sharma',
              accountId: 'acc_teen_01',
              requestedAmountPaise: 220_000,
              merchant: 'Coursera Annual Prep',
              category: 'Education',
              requestDate: new Date().toISOString(),
              availableAllowancePaise: 385_000,
              reason: 'Python & Applied Statistics Certification',
              status: 'pending',
            },
            ...st.approvals,
          ],
        }));
        s.pushToast({ title: 'Parent approval event created', variant: 'info' });
        break;
      case 'business_shortage':
        s.addTransaction({
          merchant: 'Emergency Tax & GST Settlement',
          description: 'Simulated cash-shortage trigger outflow',
          category: 'Tax & Compliance',
          type: 'debit',
          paymentMethod: 'NEFT/RTGS',
          accountId: 'acc_business_01',
          amountPaise: 34_000_000,
          isSimulated: true,
        });
        break;
      case 'inventory_spike':
        s.updateInventoryStock('inv_3', -20);
        break;
      case 'delayed_collection':
        set((st) => ({
          receivables: [
            {
              id: `rec_${Date.now()}`,
              customer: 'Namma Fresh Mart',
              invoiceNumber: `INV-2026-${Math.floor(900 + Math.random() * 99)}`,
              amountDuePaise: 8_400_000,
              dueDate: '2026-11-01',
              paymentStatus: 'overdue',
              daysOverdue: 33,
              agingBucket: '31-60',
            },
            ...st.receivables,
          ],
          business: {
            ...st.business,
            pendingReceivablesPaise: st.business.pendingReceivablesPaise + 8_400_000,
          },
        }));
        s.pushToast({ title: 'Delayed collection added', description: '₹84,000 overdue invoice created', variant: 'warning' });
        break;
      case 'income_loss':
        set((st) => ({
          accounts: st.accounts.map((a) =>
            a.id === 'acc_personal_01' ? { ...a, monthlyInflowPaise: Math.round(a.monthlyInflowPaise * 0.5) } : a
          ),
        }));
        s.pushToast({ title: 'Income shock simulated', description: 'Personal monthly inflow reduced by 50%', variant: 'danger' });
        break;
      case 'emergency':
        s.addTransaction({
          merchant: 'Manipal Hospital Emergency Care',
          description: 'Simulated unexpected medical expense',
          category: 'Healthcare',
          type: 'debit',
          paymentMethod: 'Card',
          accountId: 'acc_savings_01',
          amountPaise: 9_500_000,
          isSimulated: true,
        });
        break;
    }
  },

  resetAllSandboxData: () => {
    set({
      lastSeq: 1012,
      accounts: INITIAL_ACCOUNTS,
      transactions: INITIAL_TRANSACTIONS,
      budgets: INITIAL_BUDGETS,
      goals: INITIAL_GOALS,
      subscriptions: INITIAL_SUBSCRIPTIONS,
      family: INITIAL_FAMILY,
      allowances: INITIAL_ALLOWANCES,
      approvals: INITIAL_APPROVALS,
      business: INITIAL_BUSINESS,
      inventory: INITIAL_INVENTORY,
      sales: INITIAL_SALES,
      receivables: INITIAL_RECEIVABLES,
      payables: INITIAL_PAYABLES,
      investments: INITIAL_INVESTMENTS,
      loans: INITIAL_LOANS,
      anomalies: INITIAL_ANOMALIES,
      agents: INITIAL_AGENTS,
      insights: INITIAL_INSIGHTS,
      notifications: INITIAL_NOTIFICATIONS,
      journals: INITIAL_JOURNALS,
      reliabilityEvents: INITIAL_RELIABILITY_EVENTS,
      savedSimulations: INITIAL_SAVED_SIMULATIONS,
      sandboxStreaming: false,
    });
    get().pushToast({ title: 'Account reset complete', description: 'All initial balances and events restored.', variant: 'info' });
  },

  markNotificationRead: (id) =>
    set((s) => ({
      notifications: s.notifications.map((n) => (n.id === id ? { ...n, isRead: true } : n)),
    })),

  markAllNotificationsRead: () =>
    set((s) => ({
      notifications: s.notifications.map((n) => ({ ...n, isRead: true })),
    })),

  addJournalEntry: (entry) => {
    set((s) => ({
      journals: [{ ...entry, id: `jrn_${Date.now()}` }, ...s.journals],
    }));
    get().pushToast({ title: 'Financial journal entry saved', variant: 'success' });
  },
}));

