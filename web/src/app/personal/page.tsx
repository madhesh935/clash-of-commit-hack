'use client';

import React, { Suspense, useMemo, useRef, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { BellRing, CheckCircle2, Mic, MicOff, Plus, Wallet } from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useFinNexusStore } from '@/store/useFinNexusStore';
import { useShallow } from 'zustand/react/shallow';
import { LIVE } from '@/services/api/client';
import { AnimatedINR, MetricKpiCard, PanelCard, StatusPill } from '@/components/shared/UIPrimitives';
import { formatDateShort, formatINR } from '@/lib/format';
import { SpendingHeatmapD3 } from '@/components/visualization/SpendingHeatmapD3';
import {
  getSpeechRecognitionCtor,
  parseVoiceTransaction,
  type SpeechRecognitionLike,
} from '@/lib/voiceTransaction';
import type { Transaction } from '@/types';

/** Rupees spent per day (last 7) or per week (last 4), oldest first. */
function spendingByPeriod(transactions: Transaction[], period: 'daily' | 'weekly') {
  const days = period === 'daily' ? 1 : 7;
  const count = period === 'daily' ? 7 : 4;
  const midnight = new Date();
  midnight.setHours(24, 0, 0, 0);
  return Array.from({ length: count }, (_, index) => {
    const end = midnight.getTime() - (count - 1 - index) * days * 86_400_000;
    const start = end - days * 86_400_000;
    const paise = transactions
      .filter((t) => t.type === 'debit' && Date.parse(t.date) >= start && Date.parse(t.date) < end)
      .reduce((sum, t) => sum + t.amountPaise, 0);
    const label =
      period === 'daily'
        ? new Date(start).toLocaleDateString('en-IN', { weekday: 'short' })
        : index === count - 1
          ? 'Last 7 days'
          : `${count - 1 - index}w earlier`;
    return { label, spend: Math.round(paise / 100) };
  });
}

function PersonalContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const activeTab = searchParams.get('tab') || 'overview';
  const setActiveTab = (tab: string) =>
    router.replace(tab === 'overview' ? '/personal' : `/personal?tab=${tab}`, { scroll: false });

  const {
    accounts,
    transactions: allTransactions,
    budgets: allBudgets,
    subscriptions,
    addTransaction,
    setAddTxnModalOpen,
    setAddBudgetModalOpen,
    updateBudgetLimit,
    toggleSubscriptionStatus,
    pushToast,
  } = useFinNexusStore(
    useShallow((s) => ({ accounts: s.accounts, transactions: s.transactions, budgets: s.budgets, subscriptions: s.subscriptions, addTransaction: s.addTransaction, setAddTxnModalOpen: s.setAddTxnModalOpen, setAddBudgetModalOpen: s.setAddBudgetModalOpen, updateBudgetLimit: s.updateBudgetLimit, toggleSubscriptionStatus: s.toggleSubscriptionStatus, pushToast: s.pushToast }))
  );

  const [voiceText, setVoiceText] = useState('');
  const [voiceActive, setVoiceActive] = useState(false);
  const voiceRef = useRef<SpeechRecognitionLike | null>(null);

  // Live data covers every account; this page is about the personal one.
  const transactions = useMemo(
    () =>
      LIVE
        ? allTransactions.filter(
            (t) => t.accountId === 'acc_personal_01' && (t.status === 'completed' || t.status === 'flagged')
          )
        : allTransactions,
    [allTransactions]
  );
  const budgets = useMemo(
    () => (LIVE ? allBudgets.filter((b) => b.accountId === 'acc_personal_01') : allBudgets),
    [allBudgets]
  );

  const [analyticsPeriod, setAnalyticsPeriod] = useState<'daily' | 'weekly' | 'monthly'>('monthly');
  const [editingBudgetId, setEditingBudgetId] = useState<string | null>(null);
  const [editingLimitRupees, setEditingLimitRupees] = useState('');

  const personalAcc = accounts.find((a) => a.id === 'acc_personal_01');
  const savingsAcc = accounts.find((a) => a.id === 'acc_savings_01');
  const totalBalancePaise = (personalAcc?.balancePaise ?? 0) + (savingsAcc?.balancePaise ?? 0);
  const monthlyIncomePaise = personalAcc?.monthlyInflowPaise ?? 11_000_000;
  const monthlyExpensePaise = personalAcc?.monthlyOutflowPaise ?? 6_800_000;
  const savingsRatePct = ((monthlyIncomePaise - monthlyExpensePaise) / Math.max(1, monthlyIncomePaise)) * 100;
  const budgetTotalLimit = budgets.reduce((s, b) => s + b.limitPaise, 0);
  const budgetTotalSpent = budgets.reduce((s, b) => s + b.spentPaise, 0);
  const budgetUtilPct = (budgetTotalSpent / Math.max(1, budgetTotalLimit)) * 100;

  const analyticsSeries = useMemo(() => {
    if (analyticsPeriod !== 'monthly') return spendingByPeriod(transactions, analyticsPeriod);
    return budgets.map((b) => ({
      label: b.category.split(' ')[0],
      spend: Math.round(b.spentPaise / 100),
    }));
  }, [analyticsPeriod, budgets, transactions]);

  const merchantSpend = useMemo(() => {
    const map = new Map<string, number>();
    transactions
      .filter((t) => t.type === 'debit')
      .forEach((t) => map.set(t.merchant, (map.get(t.merchant) ?? 0) + t.amountPaise));
    return Array.from(map.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 5);
  }, [transactions]);

  const annualSubscriptionCost = subscriptions.reduce(
    (sum, s) =>
      sum + (s.status === 'cancelled' ? 0 : s.billingCycle === 'annual' ? s.amountPaise : s.amountPaise * 12),
    0
  );

  const parsedVoice = useMemo(
    () => (voiceText.trim() ? parseVoiceTransaction(voiceText) : null),
    [voiceText]
  );

  const voiceTrackedTxns = useMemo(
    () =>
      transactions
        .filter((t) => t.notes === 'Tracked via Voice Input')
        .slice(0, 4),
    [transactions]
  );

  const handleToggleVoiceTrack = () => {
    if (voiceActive && voiceRef.current) {
      voiceRef.current.stop();
      setVoiceActive(false);
      return;
    }
    const SpeechRec = getSpeechRecognitionCtor();
    if (!SpeechRec) {
      pushToast({
        title: 'Speech API unavailable',
        description: 'Voice capture is unsupported in this browser. Type your expense text below.',
        variant: 'warning',
      });
      return;
    }
    const rec = new SpeechRec();
    rec.lang = 'en-IN';
    rec.interimResults = true;
    rec.continuous = false;
    rec.onresult = (event) => {
      let transcript = '';
      for (let i = 0; i < event.results.length; i++) {
        transcript += event.results[i][0].transcript;
      }
      setVoiceText(transcript.trim());
    };
    rec.onerror = () => setVoiceActive(false);
    rec.onend = () => {
      setVoiceActive(false);
      voiceRef.current = null;
    };
    voiceRef.current = rec;
    setVoiceActive(true);
    rec.start();
  };

  const handleSaveVoiceTransaction = (e: React.FormEvent) => {
    e.preventDefault();
    if (!parsedVoice || !parsedVoice.amountRupees) {
      pushToast({
        title: 'Include an amount',
        description: 'Mention an amount like "Spent 450 on Swiggy via UPI".',
        variant: 'warning',
      });
      return;
    }
    addTransaction({
      amountPaise: Math.round(parsedVoice.amountRupees * 100),
      merchant: parsedVoice.merchant,
      description: parsedVoice.description,
      category: parsedVoice.category,
      type: parsedVoice.type,
      paymentMethod: parsedVoice.paymentMethod,
      accountId: 'acc_personal_01',
      notes: 'Tracked via Voice Input',
      isSimulated: true,
    });
    setVoiceText('');
  };

  return (
    <div className="space-y-3.5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight">Personal Finance</h1>
          <p className="text-xs sm:text-sm text-[var(--text-secondary)]">
            Spending breakdown, category budgets & recurring bills
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            onClick={() => setAddTxnModalOpen(true)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#38D9FF] text-[#080B12] text-xs font-semibold"
          >
            <Plus className="h-3.5 w-3.5" /> Add Transaction
          </button>
          <button
            onClick={() => setAddBudgetModalOpen(true)}
            className="px-3 py-1.5 rounded-lg surface-elevated text-xs font-medium"
          >
            + Budget
          </button>
        </div>
      </div>

      {/* 5 Main Metrics */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
        <MetricKpiCard label="Total Balance" value={<AnimatedINR paise={totalBalancePaise} />} subtitle="Personal + Reserve" accent="#38D9FF" icon={<Wallet className="h-4 w-4" />} />
        <MetricKpiCard label="Monthly Income" value={<AnimatedINR paise={monthlyIncomePaise} />} deltaPct={2.4} accent="#24D6A1" />
        <MetricKpiCard label="Monthly Expenditure" value={<AnimatedINR paise={monthlyExpensePaise} />} deltaPct={-4.1} accent="#FFB547" />
        <MetricKpiCard label="Savings Rate" value={`${savingsRatePct.toFixed(1)}%`} deltaPct={7.0} accent="#9B7CFF" />
        <MetricKpiCard label="Budget Utilization" value={`${budgetUtilPct.toFixed(1)}%`} subtitle={`${formatINR(budgetTotalSpent)} / ${formatINR(budgetTotalLimit)}`} accent="#5378FF" />
      </div>

      {/* Voice Input Tracking */}
      <PanelCard
        title="Voice Input Tracking"
        subtitle="Speak naturally to log expenses or income straight to your personal ledger"
        action={
          <StatusPill variant={voiceActive ? 'info' : 'neutral'} pulse={voiceActive}>
            {voiceActive ? 'Listening...' : `${voiceTrackedTxns.length} voice entries`}
          </StatusPill>
        }
        glass
      >
        <form onSubmit={handleSaveVoiceTransaction} className="space-y-3 text-xs">
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={handleToggleVoiceTrack}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl font-semibold ${
                voiceActive
                  ? 'bg-[#FF5B70] text-white'
                  : 'bg-[#38D9FF]/15 text-[#38D9FF] border border-[#38D9FF]/35 hover:bg-[#38D9FF]/25'
              }`}
            >
              {voiceActive ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
              {voiceActive ? 'Stop Mic' : 'Start Voice'}
            </button>
            <input
              aria-label="Describe an expense"
              value={voiceText}
              onChange={(e) => setVoiceText(e.target.value)}
              placeholder='Speak or type e.g. "Paid 450 on Swiggy lunch via UPI"'
              className="flex-1 min-w-[220px] rounded-xl surface-elevated px-3.5 py-2 text-xs text-[var(--text-primary)] border border-[var(--border-subtle)] focus:outline-none focus:border-[#38D9FF]"
            />
            <button
              type="submit"
              disabled={!parsedVoice?.amountRupees}
              className="px-4 py-2 rounded-xl bg-[#24D6A1] text-[#080B12] font-semibold disabled:opacity-40"
            >
              Log Entry
            </button>
          </div>

          {parsedVoice && (
            <div className="flex flex-wrap items-center gap-2 rounded-xl surface-elevated px-3 py-2 border border-[#38D9FF]/25">
              <CheckCircle2 className="h-3.5 w-3.5 text-[#24D6A1] shrink-0" />
              <span className="text-[var(--text-muted)]">Parsed:</span>
              <span className="font-mono font-semibold text-[#38D9FF]">
                {parsedVoice.amountRupees ? formatINR(parsedVoice.amountRupees * 100) : 'Amount missing'}
              </span>
              <span className="px-2 py-0.5 rounded bg-[var(--bg-primary)]/70">{parsedVoice.merchant}</span>
              <span className="px-2 py-0.5 rounded bg-[var(--bg-primary)]/70 text-[#9B7CFF]">{parsedVoice.category}</span>
              <span className="px-2 py-0.5 rounded bg-[var(--bg-primary)]/70">{parsedVoice.paymentMethod}</span>
              <span className="px-2 py-0.5 rounded bg-[var(--bg-primary)]/70 capitalize">{parsedVoice.type}</span>
            </div>
          )}

          {voiceTrackedTxns.length > 0 && (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2 pt-1">
              {voiceTrackedTxns.map((vt) => (
                <div key={vt.id} className="rounded-lg surface-elevated px-3 py-2 flex items-center justify-between gap-2 border border-[var(--border-subtle)]">
                  <div className="min-w-0">
                    <div className="font-medium truncate">{vt.merchant}</div>
                    <div className="text-[10px] text-[var(--text-muted)] truncate">{vt.category} • {vt.paymentMethod}</div>
                  </div>
                  <span className={`font-mono font-semibold shrink-0 ${vt.type === 'credit' ? 'text-[#24D6A1]' : 'text-[#FFB547]'}`}>
                    {vt.type === 'credit' ? '+' : '-'}{formatINR(vt.amountPaise)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </form>
      </PanelCard>

      {/* Sub-navigation Tabs */}
      <div className="flex flex-wrap gap-1.5 border-b border-[var(--border-subtle)] pb-2">
        {[
          { id: 'overview', label: 'All Personal Modules' },
          { id: 'budgets', label: 'Budgets' },
          { id: 'subscriptions', label: 'Subscriptions' },
        ].map((tab) => (
          <button
            key={tab.id}
            onClick={() => setActiveTab(tab.id)}
            className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${
              activeTab === tab.id
                ? 'bg-[#5378FF] text-white'
                : 'surface-elevated text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Expense Analytics & D3 Spending Heatmap */}
      {activeTab === 'overview' && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-3 items-stretch">
          <PanelCard
            className="xl:col-span-6 flex flex-col h-full"
            title="Expense Analytics"
            subtitle="Daily, weekly, and category expenditure breakdown"
            action={
              <div className="flex gap-1">
                {(['daily', 'weekly', 'monthly'] as const).map((p) => (
                  <button
                    key={p}
                    onClick={() => setAnalyticsPeriod(p)}
                    className={`px-2.5 py-1 rounded-md text-[11px] capitalize ${
                      analyticsPeriod === p ? 'bg-[#38D9FF] text-[#080B12] font-semibold' : 'surface-elevated'
                    }`}
                  >
                    {p}
                  </button>
                ))}
              </div>
            }
          >
            <div className="h-52">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={analyticsSeries}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.1)" />
                  <XAxis dataKey="label" stroke="#64748B" fontSize={11} />
                  <YAxis stroke="#64748B" fontSize={11} tickFormatter={(v) => `₹${v}`} />
                  <Tooltip
                    formatter={(v) => `₹${Number(v).toLocaleString('en-IN')}`}
                    contentStyle={{ backgroundColor: '#151B29', borderColor: 'rgba(148,163,184,0.2)', borderRadius: '10px', fontSize: '12px' }}
                  />
                  <Bar dataKey="spend" fill="#5378FF" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </PanelCard>

          <PanelCard
            className="xl:col-span-6 flex flex-col h-full"
            title="Spending Heatmap & Top Merchants"
            subtitle="D3 behavioral spending heatmap + recurring merchant ranking"
          >
            <SpendingHeatmapD3 />
            <div className="mt-3 pt-3 border-t border-[var(--border-subtle)] grid grid-cols-1 sm:grid-cols-2 gap-2">
              {merchantSpend.slice(0, 4).map(([merchant, amt]) => (
                <div key={merchant} className="flex items-center justify-between text-xs surface-elevated rounded-lg px-3 py-1.5">
                  <span className="truncate pr-2">{merchant}</span>
                  <span className="font-mono font-semibold text-[#FFB547]">{formatINR(amt)}</span>
                </div>
              ))}
            </div>
          </PanelCard>
        </div>
      )}

      {/* Budget Management */}
      {(activeTab === 'overview' || activeTab === 'budgets') && (
        <PanelCard
          title="Budget Management"
          subtitle="Animated progress bars, threshold alerts & inline limit editing"
          action={
            <button
              onClick={() => setAddBudgetModalOpen(true)}
              className="px-3 py-1.5 rounded-lg bg-[#5378FF] text-white text-xs font-medium"
            >
              + Create Budget
            </button>
          }
        >
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
            {budgets.map((b) => {
              const pct = Math.min(130, Math.round((b.spentPaise / Math.max(1, b.limitPaise)) * 100));
              const isOver = b.spentPaise > b.limitPaise;
              const isWarn = !isOver && pct >= b.alertThresholdPct;

              return (
                <div key={b.id} className="rounded-xl surface-elevated p-3.5 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold">{b.category}</span>
                    <StatusPill variant={isOver ? 'danger' : isWarn ? 'warning' : 'success'}>
                      {isOver ? 'Exceeded' : isWarn ? 'Near Limit' : `${pct}% used`}
                    </StatusPill>
                  </div>

                  <div className="w-full h-2 rounded-full bg-[var(--bg-primary)] overflow-hidden">
                    <div
                      className="h-full rounded-full transition-all duration-500"
                      style={{
                        width: `${Math.min(100, pct)}%`,
                        backgroundColor: isOver ? '#FF5B70' : isWarn ? '#FFB547' : b.color,
                      }}
                    />
                  </div>

                  <div className="flex items-center justify-between text-[11px] text-[var(--text-secondary)]">
                    <span className="font-mono">
                      Spent: <strong className="text-[var(--text-primary)]">{formatINR(b.spentPaise)}</strong>
                    </span>
                    {editingBudgetId === b.id ? (
                      <div className="flex items-center gap-1">
                        <input
                          type="number"
                          aria-label="Monthly limit in rupees"
                          value={editingLimitRupees}
                          onChange={(e) => setEditingLimitRupees(e.target.value)}
                          className="w-20 px-1.5 py-0.5 rounded bg-[var(--bg-primary)] text-xs"
                        />
                        <button
                          onClick={() => {
                            const val = Number(editingLimitRupees);
                            if (val > 0) updateBudgetLimit(b.id, Math.round(val * 100));
                            setEditingBudgetId(null);
                          }}
                          className="text-[#24D6A1] font-semibold"
                        >
                          Save
                        </button>
                      </div>
                    ) : (
                      <button
                        onClick={() => {
                          setEditingBudgetId(b.id);
                          setEditingLimitRupees(String(Math.round(b.limitPaise / 100)));
                        }}
                        className="font-mono hover:text-[#38D9FF]"
                      >
                        Limit: {formatINR(b.limitPaise)} (Edit)
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </PanelCard>
      )}

      {/* Subscription Manager */}
      {(activeTab === 'overview' || activeTab === 'subscriptions') && (
        <PanelCard
          title="Subscription Manager"
          subtitle={`Estimated active annual recurring commitment: ${formatINR(annualSubscriptionCost)}/yr`}
        >
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
            {subscriptions.length === 0 && (
              <p className="text-xs text-[var(--text-muted)]">No subscriptions are being tracked.</p>
            )}
            {subscriptions.map((sub) => (
              <div key={sub.id} className="rounded-xl surface-elevated p-3.5 flex flex-col justify-between gap-3">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="text-xs font-semibold">{sub.name}</div>
                    <div className="text-[11px] text-[var(--text-muted)]">
                      {sub.category} • Renews {formatDateShort(sub.nextRenewalDate)}
                    </div>
                  </div>
                  <div className="text-right">
                    <div className="font-mono text-xs font-semibold">{formatINR(sub.amountPaise)}</div>
                    <div className="text-[10px] text-[var(--text-muted)]">{sub.billingCycle}</div>
                  </div>
                </div>
                <div className="flex items-center justify-between gap-2 pt-2 border-t border-[var(--border-subtle)]">
                  <StatusPill
                    variant={
                      sub.status === 'active'
                        ? 'success'
                        : sub.status === 'reminder_set'
                        ? 'info'
                        : sub.status === 'cancellation_pending'
                        ? 'warning'
                        : 'neutral'
                    }
                  >
                    {sub.status.replace('_', ' ')}
                  </StatusPill>
                  <div className="flex gap-1.5">
                    <button
                      onClick={() => toggleSubscriptionStatus(sub.id, 'reminder_set')}
                      className="inline-flex items-center gap-1 px-2 py-1 rounded surface-card text-[10px] hover:text-[#38D9FF]"
                    >
                      <BellRing className="h-3 w-3" /> Remind
                    </button>
                    <button
                      onClick={() =>
                        toggleSubscriptionStatus(
                          sub.id,
                          sub.status === 'cancelled' ? 'active' : 'cancellation_pending'
                        )
                      }
                      className="px-2 py-1 rounded surface-card text-[10px] hover:text-[#FF5B70]"
                    >
                      {sub.status === 'cancelled' ? 'Reactivate' : 'Track Cancel'}
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </PanelCard>
      )}
    </div>
  );
}

export default function PersonalPage() {
  return (
    <Suspense fallback={<div className="p-6 text-xs text-[var(--text-secondary)]">Loading Personal Finance...</div>}>
      <PersonalContent />
    </Suspense>
  );
}
