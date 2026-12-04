/**
 * The owner's own records (wealth, journal, scenarios, profile, reviews) and the
 * money companion. They move no money, so they are not part of the event stream.
 */

import { api } from '@/services/api/client';
import { useFinNexusStore } from '@/store/useFinNexusStore';
import { useLiveStore } from '@/store/useLiveStore';
import type { AnomalyAlert, FinancialJournal, Investment, Loan, Simulation, SubscriptionItem, User } from '@/types';
import { initials } from './adapters';

interface ServerRecords {
  investments: {
    id: string;
    name: string;
    category: Investment['category'];
    asset_class: Investment['assetClass'];
    invested_paise: number;
    current_value_paise: number;
    monthly_sip_paise: number;
    cagr_pct: number;
    overlap_tags: string[];
  }[];
  loans: {
    id: string;
    name: string;
    lender: string;
    type: Loan['type'];
    principal_total_paise: number;
    outstanding_principal_paise: number;
    interest_rate_pct: number;
    emi_paise: number;
    remaining_months: number;
  }[];
  subscriptions: {
    id: string;
    name: string;
    category: string;
    amount_paise: number;
    billing_cycle: SubscriptionItem['billingCycle'];
    next_renewal_date: string;
    account_id: string;
    status: SubscriptionItem['status'];
  }[];
  journal: {
    id: string;
    date: string;
    title: string;
    note: string;
    mood_label: string;
    milestone_tag: string | null;
    saved_paise: number | null;
  }[];
  scenarios: {
    id: string;
    created_at: string;
    name: string;
    revenue_change_pct: number;
    expense_increase_pct: number;
    customer_delay_days: number;
    inventory_cost_change_pct: number;
    monthly_investment_paise: number;
    unexpected_expense_paise: number;
    median_outcome_paise: number;
    optimistic_outcome_paise: number;
    pessimistic_outcome_paise: number;
    shortage_probability_pct: number;
  }[];
  profile: { name: string; email: string; phone: string; preferred_language: User['preferredLanguage'] };
  reviews: {
    anomalies: Record<string, { status: AnomalyAlert['status']; notes: string[] }>;
    read_notifications: string[];
  };
}

/** An older server without one of these answers 404; the rest of the app must still load. */
const read = <K extends keyof ServerRecords>(name: K) => api<ServerRecords[K]>(`/${name}`).catch(() => undefined);

export function fetchRecords() {
  return Promise.all([
    read('investments'),
    read('loans'),
    read('subscriptions'),
    read('journal'),
    read('scenarios'),
    read('profile'),
    read('reviews'),
  ]);
}

/** Call before the alerts and notifications are rebuilt, so they pick up the saved verdicts. */
export function applyRecords([investments, loans, subscriptions, journal, scenarios, profile, reviews]: Awaited<
  ReturnType<typeof fetchRecords>
>) {
  if (reviews) {
    const { triage, readNotifications } = useLiveStore.getState();
    useLiveStore.setState({
      triage: { ...triage, ...reviews.anomalies },
      readNotifications: new Set([...readNotifications, ...reviews.read_notifications]),
    });
  }
  if (investments) {
    useFinNexusStore.setState({
      investments: investments.map((i) => ({
        id: i.id,
        name: i.name,
        category: i.category,
        assetClass: i.asset_class,
        investedPaise: i.invested_paise,
        currentValuePaise: i.current_value_paise,
        isSip: i.monthly_sip_paise > 0,
        monthlySipPaise: i.monthly_sip_paise || undefined,
        frequency: i.monthly_sip_paise > 0 ? 'Monthly' : undefined,
        cagrPct: i.cagr_pct,
        overlapTags: i.overlap_tags.length ? i.overlap_tags : undefined,
      })),
    });
  }
  if (loans) {
    useFinNexusStore.setState({
      loans: loans.map((l) => ({
        id: l.id,
        name: l.name,
        lender: l.lender,
        type: l.type,
        principalTotalPaise: l.principal_total_paise,
        outstandingPrincipalPaise: l.outstanding_principal_paise,
        interestRatePct: l.interest_rate_pct,
        emiPaise: l.emi_paise,
        remainingMonths: l.remaining_months,
      })),
    });
  }
  if (subscriptions) {
    useFinNexusStore.setState({
      subscriptions: subscriptions.map((s) => ({
        id: s.id,
        name: s.name,
        category: s.category,
        amountPaise: s.amount_paise,
        billingCycle: s.billing_cycle,
        nextRenewalDate: s.next_renewal_date,
        accountId: s.account_id,
        status: s.status,
      })),
    });
  }
  if (journal) {
    useFinNexusStore.setState({
      journals: journal.map(
        (j): FinancialJournal => ({
          id: j.id,
          date: j.date,
          title: j.title,
          note: j.note,
          moodLabel: j.mood_label,
          milestoneTag: j.milestone_tag ?? undefined,
          savedAmountPaise: j.saved_paise ?? undefined,
        })
      ),
    });
  }
  if (scenarios) {
    useFinNexusStore.setState({
      savedSimulations: scenarios.map((s) => ({
        id: s.id,
        createdAt: s.created_at.slice(0, 10),
        name: s.name,
        revenueChangePct: s.revenue_change_pct,
        expenseIncreasePct: s.expense_increase_pct,
        customerDelayDays: s.customer_delay_days,
        inventoryCostChangePct: s.inventory_cost_change_pct,
        monthlyInvestmentPaise: s.monthly_investment_paise,
        unexpectedExpensePaise: s.unexpected_expense_paise,
        medianOutcomePaise: s.median_outcome_paise,
        optimisticOutcomePaise: s.optimistic_outcome_paise,
        pessimisticOutcomePaise: s.pessimistic_outcome_paise,
        shortageProbabilityPct: s.shortage_probability_pct,
      })),
    });
  }
  if (profile) {
    useFinNexusStore.setState((state) => ({
      user: {
        ...state.user,
        name: profile.name,
        email: profile.email,
        phone: profile.phone,
        preferredLanguage: profile.preferred_language,
        avatarInitials: initials(profile.name),
      },
    }));
  }
}

export const scenarioBody = (s: Omit<Simulation, 'id' | 'createdAt'>) => ({
  name: s.name,
  revenue_change_pct: s.revenueChangePct,
  expense_increase_pct: s.expenseIncreasePct,
  customer_delay_days: s.customerDelayDays,
  inventory_cost_change_pct: s.inventoryCostChangePct,
  monthly_investment_paise: Math.round(s.monthlyInvestmentPaise),
  unexpected_expense_paise: Math.round(s.unexpectedExpensePaise),
  median_outcome_paise: Math.round(s.medianOutcomePaise),
  optimistic_outcome_paise: Math.round(s.optimisticOutcomePaise),
  pessimistic_outcome_paise: Math.round(s.pessimisticOutcomePaise),
  shortage_probability_pct: s.shortageProbabilityPct,
});

export async function askCompanion(message: string, language: User['preferredLanguage']) {
  const reply = await api<{
    text: string;
    chart?: { name: string; value: number }[];
    link?: { label: string; href: string };
  }>('/assistant', { body: { message, language } });
  return { text: reply.text, chartData: reply.chart, actionLink: reply.link };
}
