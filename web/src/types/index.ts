export type AccountType = 'personal' | 'family_parent' | 'family_teen' | 'business' | 'investment' | 'savings';
export type AccountContext = 'all' | 'personal' | 'family' | 'business';
export type UserRole = 'owner' | 'parent' | 'teen' | 'business_owner' | 'advisor';
export type TransactionDirection = 'debit' | 'credit';
export type TransactionStatus =
  | 'completed'
  | 'pending'
  | 'held'
  | 'failed'
  | 'reconciled'
  | 'flagged';

export type PaymentMethod = 'UPI' | 'Card' | 'NetBanking' | 'NEFT/RTGS' | 'Cash' | 'Auto-Debit';

export interface User {
  id: string;
  name: string;
  email: string;
  phone: string;
  role: UserRole;
  avatarInitials: string;
  preferredLanguage: 'English' | 'Tamil' | 'Hindi' | 'Hinglish';
  currency: 'INR';
  dateFormat: 'DD/MM/YYYY' | 'YYYY-MM-DD';
  timezone: string;
  financialYear: string;
  isDemoData: boolean;
}

export interface Account {
  id: string;
  name: string;
  type: AccountType;
  ownerName: string;
  ownerId: string;
  balancePaise: number;
  monthlyInflowPaise: number;
  monthlyOutflowPaise: number;
  institution: string;
  maskedNumber: string;
  isFrozen: boolean;
  dailyLimitPaise?: number;
  monthlyLimitPaise?: number;
  blockedCategories?: string[];
  approvalThresholdPaise?: number;
  isDemoData: boolean;
}

export interface FamilyMember {
  id: string;
  name: string;
  role: 'parent' | 'teen';
  age?: number;
  avatarInitials: string;
  accountId: string;
  availableBalancePaise: number;
  monthlyAllowancePaise: number;
  spentAmountPaise: number;
  dailyLimitPaise: number;
  monthlyLimitPaise: number;
  approvalThresholdPaise: number;
  blockedCategories: string[];
  isFrozen: boolean;
  literacyScore?: number;
  level?: number;
  streakDays?: number;
  badges?: string[];
}

export interface FamilyGroup {
  id: string;
  name: string;
  totalBalancePaise: number;
  combinedAllowancePaise: number;
  totalExpensesPaise: number;
  monthlyBudgetPaise: number;
  members: FamilyMember[];
}

export interface Transaction {
  id: string;
  seq: number;
  idempotencyKey: string;
  merchant: string;
  description: string;
  date: string; // ISO
  category: string;
  accountId: string;
  accountName: string;
  accountType: AccountType;
  counterpartyAccountId?: string;
  amountPaise: number;
  type: TransactionDirection;
  paymentMethod: PaymentMethod;
  status: TransactionStatus;
  notes?: string;
  source: 'sandbox' | 'user' | 'simulator';
  isSimulated: boolean;
  anomalyScore?: number;
  agentCategorizedRule?: string;
}

export interface LedgerEntry {
  id: string;
  transactionId: string;
  seq: number;
  accountId: string;
  direction: TransactionDirection;
  amountPaise: number;
  balanceAfterPaise: number;
  occurredAt: string;
  memo: string;
}

export interface Budget {
  id: string;
  category: string;
  accountId: string;
  limitPaise: number;
  spentPaise: number;
  period: 'monthly';
  alertThresholdPct: number;
  color: string;
}

export interface SavingsGoal {
  id: string;
  name: string;
  category: 'Emergency' | 'Travel' | 'House' | 'Education' | 'Vehicle' | 'Family' | 'Other';
  accountId: string;
  ownerName: string;
  targetAmountPaise: number;
  savedAmountPaise: number;
  monthlyContributionPaise: number;
  targetDate: string;
  priority: 'high' | 'medium' | 'low';
}

export interface SubscriptionItem {
  id: string;
  name: string;
  category: string;
  amountPaise: number;
  billingCycle: 'monthly' | 'annual';
  nextRenewalDate: string;
  accountId: string;
  status: 'active' | 'reminder_set' | 'cancellation_pending' | 'cancelled';
}

export interface Allowance {
  id: string;
  memberId: string;
  memberName: string;
  accountId: string;
  monthlyAllowancePaise: number;
  frequency: 'monthly' | 'weekly' | 'biweekly';
  startDate: string;
  spendingLimitPaise: number;
  weeklyLimitPaise?: number; // live backend only
  categoryRestrictions: string[];
  status: 'active' | 'paused';
  lastDisbursedAt: string;
}

export interface ApprovalRequest {
  id: string;
  requestEventId: string;
  teenId: string;
  teenName: string;
  accountId: string;
  requestedAmountPaise: number;
  merchant: string;
  category: string;
  requestDate: string;
  availableAllowancePaise: number;
  reason: string;
  status: 'pending' | 'approved' | 'rejected' | 'info_requested';
  parentNote?: string;
  // Set by the live backend
  ruleReason?: string;
  recommendation?: 'approve' | 'reject' | 'review';
  advice?: string;
  paymentStatus?: string;
  failureReason?: string;
}

export interface Business {
  id: string;
  name: string;
  gstin: string;
  sector: string;
  accountId: string;
  monthlyRevenuePaise: number;
  operatingExpensesPaise: number;
  availableCashPaise: number;
  netProfitPaise: number;
  pendingReceivablesPaise: number;
  outstandingPayablesPaise: number;
  inventoryValuePaise: number;
}

export interface Product {
  id: string;
  name: string;
  sku: string;
  category: string;
  unitPricePaise: number;
  unitCostPaise: number;
}

export interface InventoryItem {
  id: string;
  productId: string;
  productName: string;
  sku: string;
  category: string;
  currentStock: number;
  unitCostPaise: number;
  unitPricePaise: number;
  reorderLevel: number;
  status: 'healthy' | 'low_stock' | 'critical';
  lastUpdated: string;
}

export interface Sale {
  id: string;
  date: string;
  productName: string;
  sku: string;
  quantity: number;
  totalAmountPaise: number;
  customerName: string;
  paymentStatus: 'paid' | 'pending';
}

export interface Receivable {
  id: string;
  customer: string;
  invoiceNumber: string;
  amountDuePaise: number;
  dueDate: string;
  paymentStatus: 'pending' | 'overdue' | 'paid';
  daysOverdue: number;
  agingBucket: '0-30' | '31-60' | '61-90' | '90+';
}

export interface Payable {
  id: string;
  supplier: string;
  billNumber: string;
  category: string;
  amountPaise: number;
  dueDate: string;
  status: 'scheduled' | 'due_soon' | 'overdue' | 'paid';
}

export type InvestmentCategory =
  | 'Mutual Funds'
  | 'SIPs'
  | 'EPF'
  | 'Fixed Deposits'
  | 'Equities'
  | 'Gold'
  | 'Debt Instruments'
  | 'Cash';

export interface Investment {
  id: string;
  name: string;
  category: InvestmentCategory;
  assetClass: 'Equity' | 'Debt' | 'Gold' | 'Cash';
  investedPaise: number;
  currentValuePaise: number;
  isSip: boolean;
  monthlySipPaise?: number;
  frequency?: 'Monthly' | 'Quarterly';
  cagrPct: number;
  overlapTags?: string[];
}

export interface Loan {
  id: string;
  name: string;
  lender: string;
  type: 'Home Loan' | 'Auto Loan' | 'Business Term Loan' | 'Personal Loan';
  principalTotalPaise: number;
  outstandingPrincipalPaise: number;
  interestRatePct: number;
  emiPaise: number;
  remainingMonths: number;
}

export interface ForecastPoint {
  day: number;
  date: string;
  actualPaise?: number;
  p10Paise: number;
  p50Paise: number;
  p90Paise: number;
}

export interface Forecast {
  id: string;
  name: string;
  accountId: string;
  horizonDays: number;
  predictedMonthlyExpenditurePaise: number;
  expectedIncomePaise: number;
  projectedSavingsPaise: number;
  futureAccountBalancePaise: number;
  shortageProbabilityPct: number;
  shortageDate: string | null;
  scenarioCount: number;
  points: ForecastPoint[];
}

export interface Simulation {
  id: string;
  name: string;
  revenueChangePct: number;
  expenseIncreasePct: number;
  customerDelayDays: number;
  inventoryCostChangePct: number;
  monthlyInvestmentPaise: number;
  unexpectedExpensePaise: number;
  medianOutcomePaise: number;
  optimisticOutcomePaise: number;
  pessimisticOutcomePaise: number;
  shortageProbabilityPct: number;
  createdAt: string;
}

export interface AnomalyAlert {
  id: string;
  transactionId: string;
  userId: string;
  userName: string;
  accountId: string;
  merchant: string;
  amountPaise: number;
  riskScore: number; // 0 to 100
  severity: 'low' | 'medium' | 'high' | 'critical';
  detectionType: 'near_duplicate' | 'velocity_spike' | 'unusual_amount' | 'off_hours_merchant' | 'category_outlier' | 'new_merchant';
  timestamp: string;
  status: 'pending' | 'reviewed' | 'dismissed' | 'escalated';
  reason: string;
  historicalPattern: string;
  riskIndicators: string[];
  relatedTransactionIds: string[];
  agentExplanation: string;
  investigationNotes: string[];
}

export type AgentStatus = 'idle' | 'processing' | 'completed' | 'failed' | 'waiting';

export interface AgentRun {
  id: string;
  agentId: string;
  agentName: string;
  role: string;
  status: AgentStatus;
  currentTask: string;
  lastExecution: string;
  successfulExecutions: number;
  failureCount: number;
  avgExecutionMs: number;
  confidencePct: number;
  isSimulated: boolean;
  lastInputEvent: string;
  processingSteps: string[];
  lastOutput: string;
  errors: string[];
  generatedInsights: string[];
  connectedTo: string[];
}

export interface AIInsight {
  id: string;
  title: string;
  message: string;
  severity: 'info' | 'warning' | 'critical';
  module: 'personal' | 'family' | 'business' | 'wealth' | 'anomalies';
  createdAt: string;
  relatedEventIds: string[];
  actionLabel?: string;
  actionRoute?: string;
}

export interface Notification {
  id: string;
  category:
    | 'Transactions'
    | 'Budget alerts'
    | 'Family approvals'
    | 'Business alerts'
    | 'Investment alerts'
    | 'Anomaly warnings'
    | 'AI insights'
    | 'Payment recovery';
  title: string;
  message: string;
  timestamp: string;
  isRead: boolean;
  severity: 'info' | 'warning' | 'critical' | 'success';
  route: string;
}

export interface FinancialJournal {
  id: string;
  date: string;
  title: string;
  note: string;
  milestoneTag?: string;
  moodLabel: string; // neutral supportive reflection, never diagnostic
  savedAmountPaise?: number;
}

export type ReliabilityStage =
  | 'TRANSACTION_CREATED'
  | 'TRANSACTION_VALIDATED'
  | 'PAYMENT_INITIATED'
  | 'PAYMENT_FAILED'
  | 'GATEWAY_TIMEOUT'
  | 'DUPLICATE_BLOCKED'
  | 'SERVER_INTERRUPTED'
  | 'RECOVERY_STARTED'
  | 'STATUS_VERIFIED'
  | 'TRANSACTION_RECONCILED'
  | 'TRANSACTION_COMPLETED';

export interface ReliabilityEvent {
  id: string;
  seq: number;
  txRef: string;
  idempotencyKey: string;
  merchant: string;
  amountPaise: number;
  stage: ReliabilityStage;
  detail: string;
  timestamp: string;
  isHealed: boolean;
  isSimulated: boolean;
}

export type FinNexusEventType =
  | 'transaction.created'
  | 'transaction.updated'
  | 'transaction.failed'
  | 'transaction.reconciled'
  | 'anomaly.detected'
  | 'approval.requested'
  | 'approval.decided'
  | 'budget.threshold_reached'
  | 'forecast.updated'
  | 'agent.started'
  | 'agent.completed'
  | 'notification.created';

export interface FinNexusEvent {
  seq: number;
  event_id: string;
  idempotency_key: string;
  type: FinNexusEventType;
  account_id: string;
  account_type: AccountType;
  amount_paise: number | null;
  currency: 'INR';
  occurred_at: string;
  source: 'sandbox' | 'user';
  payload: Record<string, unknown>;
}

