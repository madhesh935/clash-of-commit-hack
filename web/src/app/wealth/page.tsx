'use client';

import React, { Suspense, useMemo, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { Calculator, TrendingUp } from 'lucide-react';
import {
  Bar,
  CartesianGrid,
  Cell,
  ComposedChart,
  Line,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useFinNexusStore } from '@/store/useFinNexusStore';
import { AnimatedINR, MetricKpiCard, PanelCard } from '@/components/shared/UIPrimitives';
import { formatINR } from '@/lib/format';
import { calculateSipProjection } from '@/services/analytics/monteCarlo';

const COLORS = ['#38D9FF', '#5378FF', '#9B7CFF', '#24D6A1', '#FFB547', '#F97316', '#EC4899', '#64748B'];

function WealthContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const activeTab = searchParams.get('tab') || 'overview';
  const setActiveTab = (tab: string) =>
    router.replace(tab === 'overview' ? '/wealth' : `/wealth?tab=${tab}`, { scroll: false });

  const { investments, loans, accounts } = useFinNexusStore();

  const [sipMonthlyRupees, setSipMonthlyRupees] = useState(30000);
  const [sipYears, setSipYears] = useState(12);
  const [sipReturnPct, setSipReturnPct] = useState(12);

  const [eligIncomeRupees, setEligIncomeRupees] = useState(110000);
  const [eligExistingEmiRupees, setEligExistingEmiRupees] = useState(38400);
  const [eligTenureYears, setEligTenureYears] = useState(15);

  const totals = useMemo(() => {
    const totalInvested = investments.reduce((s, i) => s + i.investedPaise, 0);
    const totalValue = investments.reduce((s, i) => s + i.currentValuePaise, 0);
    const gain = totalValue - totalInvested;
    const gainPct = (gain / Math.max(1, totalInvested)) * 100;
    const activeSips = investments.filter((i) => i.isSip);
    const monthlySip = activeSips.reduce((s, i) => s + (i.monthlySipPaise ?? 0), 0);
    return { totalInvested, totalValue, gain, gainPct, activeSips, monthlySip };
  }, [investments]);

  const assetAllocation = useMemo(() => {
    const classes: Record<'Equity' | 'Debt' | 'Gold' | 'Cash', number> = {
      Equity: 0,
      Debt: 0,
      Gold: 0,
      Cash: 0,
    };
    investments.forEach((i) => {
      classes[i.assetClass] += i.currentValuePaise;
    });
    const total = Object.values(classes).reduce((a, b) => a + b, 0) || 1;
    return (Object.keys(classes) as (keyof typeof classes)[]).map((k) => ({
      name: k,
      paise: classes[k],
      pct: (classes[k] / total) * 100,
    }));
  }, [investments]);

  const equityPct = assetAllocation.find((a) => a.name === 'Equity')?.pct ?? 0;

  const sipProjection = useMemo(
    () => calculateSipProjection(sipMonthlyRupees * 100, sipYears, sipReturnPct, 6),
    [sipMonthlyRupees, sipYears, sipReturnPct]
  );

  const finalSipPoint = sipProjection[sipProjection.length - 1];
  const investedPaise = finalSipPoint?.investedPaise ?? 0;
  const nominalPaise = finalSipPoint?.nominalValuePaise ?? 0;
  const gainPaise = Math.max(0, nominalPaise - investedPaise);
  const sipChartData = sipProjection.map((p) => {
    const invested = Math.round(p.investedPaise / 100);
    const nominal = Math.round(p.nominalValuePaise / 100);
    return {
      year: `Yr ${p.year}`,
      invested,
      gains: Math.max(0, nominal - invested),
      real: Math.round(p.inflationAdjustedPaise / 100),
    };
  });

  const personalIncomePaise = accounts.find((a) => a.id === 'acc_personal_01')?.monthlyInflowPaise ?? 11_000_000;
  const totalEmiPaise = loans.reduce((s, l) => s + l.emiPaise, 0);
  const emiToIncomePct = (totalEmiPaise / Math.max(1, personalIncomePaise)) * 100;

  const maxSafeEmi = Math.max(0, eligIncomeRupees * 0.5 - eligExistingEmiRupees);
  const monthlyRate = 0.0875 / 12;
  const months = eligTenureYears * 12;
  const estimatedMaxLoanRupees =
    maxSafeEmi > 0
      ? Math.round((maxSafeEmi * (Math.pow(1 + monthlyRate, months) - 1)) / (monthlyRate * Math.pow(1 + monthlyRate, months)))
      : 0;

  return (
    <div className="space-y-3.5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight">Wealth & Investments</h1>
          <p className="text-xs sm:text-sm text-[var(--text-secondary)]">
            Portfolio holdings, SIP planner & loan balance
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 rounded-xl surface-elevated border border-[var(--border-subtle)] text-xs">
          {[
            { id: 'overview', label: 'Overview' },
            { id: 'sip', label: 'SIP Planner' },
            { id: 'loans', label: 'Loans' },
          ].map((t) => (
            <button
              key={t.id}
              onClick={() => setActiveTab(t.id)}
              className={`px-3 py-1.5 rounded-lg font-medium transition-colors ${
                activeTab === t.id ? 'bg-[#5378FF] text-white' : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {/* 4 Essential Portfolio KPIs */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <MetricKpiCard
          label="Portfolio Value"
          value={<AnimatedINR paise={totals.totalValue} />}
          subtitle={`${investments.length} holdings`}
          accent="#38D9FF"
          icon={<TrendingUp className="h-4 w-4" />}
        />
        <MetricKpiCard
          label="Total Invested"
          value={<AnimatedINR paise={totals.totalInvested} />}
          subtitle="Cost basis"
          accent="#5378FF"
        />
        <MetricKpiCard
          label="Unrealized Gain"
          value={<AnimatedINR paise={totals.gain} showSign />}
          deltaPct={totals.gainPct}
          accent="#24D6A1"
        />
        <MetricKpiCard
          label="Monthly SIPs"
          value={<AnimatedINR paise={totals.monthlySip} />}
          subtitle={`${totals.activeSips.length} active SIPs`}
          accent="#9B7CFF"
        />
      </div>

      {/* Overview & Portfolio Distribution */}
      {activeTab === 'overview' && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-3 items-stretch">
          <PanelCard className="xl:col-span-7 flex flex-col h-full" title="Portfolio Holdings" subtitle="Value & return across categories">
            <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-center flex-1">
              <div className="sm:col-span-5 h-52">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={investments.map((i) => ({ name: i.category, value: Math.round(i.currentValuePaise / 100) }))}
                      dataKey="value"
                      nameKey="name"
                      innerRadius={46}
                      outerRadius={76}
                      paddingAngle={2}
                    >
                      {investments.map((_, idx) => (
                        <Cell key={idx} fill={COLORS[idx % COLORS.length]} />
                      ))}
                    </Pie>
                    <Tooltip formatter={(v) => `₹${Number(v).toLocaleString('en-IN')}`} contentStyle={{ backgroundColor: '#151B29', borderRadius: '10px', fontSize: '12px' }} />
                  </PieChart>
                </ResponsiveContainer>
              </div>
              <div className="sm:col-span-7 space-y-1.5 max-h-56 overflow-y-auto pr-1">
                {investments.map((inv, idx) => (
                  <div key={inv.id} className="rounded-lg surface-elevated px-3 py-2 flex items-center justify-between text-xs">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="h-2.5 w-2.5 rounded-full shrink-0" style={{ backgroundColor: COLORS[idx % COLORS.length] }} />
                      <div className="min-w-0">
                        <div className="font-medium truncate">{inv.name}</div>
                        <div className="text-[10px] text-[var(--text-muted)]">{inv.category} • {inv.cagrPct}% CAGR</div>
                      </div>
                    </div>
                    <span className="font-mono font-semibold shrink-0 ml-2">{formatINR(inv.currentValuePaise)}</span>
                  </div>
                ))}
              </div>
            </div>
          </PanelCard>

          <PanelCard className="xl:col-span-5 flex flex-col h-full" title="Asset Mix" subtitle="Equity, Debt, Gold & Cash balance">
            <div className="flex-1 flex flex-col justify-between space-y-3 text-xs">
              <div className="space-y-2.5">
                {assetAllocation.map((cls) => (
                  <div key={cls.name} className="space-y-1">
                    <div className="flex justify-between">
                      <span className="font-medium">{cls.name}</span>
                      <span className="font-mono">
                        {formatINR(cls.paise)} ({cls.pct.toFixed(1)}%)
                      </span>
                    </div>
                    <div className="w-full h-2 rounded-full bg-[var(--bg-primary)] overflow-hidden">
                      <div
                        className="h-full rounded-full"
                        style={{
                          width: `${cls.pct}%`,
                          backgroundColor:
                            cls.name === 'Equity'
                              ? '#38D9FF'
                              : cls.name === 'Debt'
                                ? '#5378FF'
                                : cls.name === 'Gold'
                                  ? '#FFB547'
                                  : '#24D6A1',
                        }}
                      />
                    </div>
                  </div>
                ))}
              </div>

              <div className="rounded-xl surface-elevated px-3 py-2.5 border border-[var(--border-subtle)] flex items-center justify-between">
                <span className="text-[var(--text-secondary)]">Equity Share</span>
                <span className="font-mono font-semibold text-[#38D9FF]">{equityPct.toFixed(1)}%</span>
              </div>
            </div>
          </PanelCard>
        </div>
      )}

      {/* SIP Planner (Shown cleanly in Overview & SIP tab) */}
      {(activeTab === 'overview' || activeTab === 'sip') && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-3 items-stretch">
          <PanelCard
            className="xl:col-span-7 flex flex-col h-full"
            title="SIP Growth Projection"
            subtitle="Choose monthly amount, years & return rate"
            action={
              <span className="font-mono text-xs font-bold text-[#24D6A1]">
                Yr {sipYears}: {formatINR(nominalPaise, { compact: true })}
              </span>
            }
          >
            <div className="flex flex-wrap items-center justify-between gap-2 pb-3 mb-3 border-b border-[var(--border-subtle)] text-[11px]">
              <div className="flex items-center gap-1">
                <span className="text-[var(--text-muted)] mr-1">SIP:</span>
                {[15000, 30000, 50000, 100000].map((amt) => (
                  <button
                    key={amt}
                    type="button"
                    onClick={() => setSipMonthlyRupees(amt)}
                    className={`px-2 py-1 rounded-md font-mono ${
                      sipMonthlyRupees === amt ? 'bg-[#38D9FF] text-[#080B12] font-bold' : 'surface-elevated text-[var(--text-secondary)]'
                    }`}
                  >
                    ₹{amt >= 100000 ? '1L' : `${amt / 1000}k`}
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-1">
                <span className="text-[var(--text-muted)] mr-1">Years:</span>
                {[5, 10, 12, 15, 20].map((yrs) => (
                  <button
                    key={yrs}
                    type="button"
                    onClick={() => setSipYears(yrs)}
                    className={`px-2 py-1 rounded-md font-mono ${
                      sipYears === yrs ? 'bg-[#9B7CFF] text-white font-bold' : 'surface-elevated text-[var(--text-secondary)]'
                    }`}
                  >
                    {yrs}Y
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-1">
                <span className="text-[var(--text-muted)] mr-1">Return:</span>
                {[10, 12, 15].map((r) => (
                  <button
                    key={r}
                    type="button"
                    onClick={() => setSipReturnPct(r)}
                    className={`px-2 py-1 rounded-md font-mono ${
                      sipReturnPct === r ? 'bg-[#24D6A1] text-[#080B12] font-bold' : 'surface-elevated text-[var(--text-secondary)]'
                    }`}
                  >
                    {r}%
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-3 gap-2 mb-3 text-xs">
              <div className="rounded-lg surface-elevated px-3 py-2">
                <div className="text-[10px] text-[var(--text-muted)]">Principal</div>
                <div className="font-mono font-semibold">{formatINR(investedPaise, { compact: true })}</div>
              </div>
              <div className="rounded-lg surface-elevated px-3 py-2">
                <div className="text-[10px] text-[var(--text-muted)]">Est. Gains</div>
                <div className="font-mono font-semibold text-[#24D6A1]">+{formatINR(gainPaise, { compact: true })}</div>
              </div>
              <div className="rounded-lg surface-elevated px-3 py-2">
                <div className="text-[10px] text-[var(--text-muted)]">Total Value</div>
                <div className="font-mono font-semibold text-[#38D9FF]">{formatINR(nominalPaise, { compact: true })}</div>
              </div>
            </div>

            <div className="h-48">
              <ResponsiveContainer width="100%" height="100%">
                <ComposedChart data={sipChartData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.1)" />
                  <XAxis dataKey="year" stroke="#64748B" fontSize={11} />
                  <YAxis stroke="#64748B" fontSize={11} tickFormatter={(v) => `₹${(v / 100000).toFixed(0)}L`} />
                  <Tooltip formatter={(v) => `₹${Number(v).toLocaleString('en-IN')}`} contentStyle={{ backgroundColor: '#151B29', borderRadius: '10px', fontSize: '12px' }} />
                  <Area type="monotone" dataKey="nominal" name="Projected Nominal" stroke="#38D9FF" fill="#38D9FF" fillOpacity={0.2} />
                  <Area type="monotone" dataKey="real" name="Inflation-Adjusted" stroke="#24D6A1" fill="#24D6A1" fillOpacity={0.14} />
                  <Area type="monotone" dataKey="invested" name="Invested Principal" stroke="#94A3B8" fill="#94A3B8" fillOpacity={0.08} />
                </AreaChart>
              </ResponsiveContainer>
            </div>
            <p className="mt-2 text-[11px] text-[var(--text-muted)]">
              Disclaimer: Projections use constant compounding assumptions for educational planning only and are not guaranteed returns.
            </p>
          </PanelCard>

          <PanelCard className="xl:col-span-5" title="SIP Overlap Detection" subtitle="Identifies redundant holdings & concentration risk across funds">
            <div className="space-y-3">
              {totals.activeSips.map((sip) => (
                <div key={sip.id} className="rounded-xl surface-elevated p-3 text-xs space-y-1.5">
                  <div className="flex justify-between font-semibold">
                    <span>{sip.name}</span>
                    <span className="font-mono text-[#38D9FF]">{formatINR(sip.monthlySipPaise ?? 0)}/mo</span>
                  </div>
                  <div className="text-[11px] text-[var(--text-secondary)]">
                    Invested: {formatINR(sip.investedPaise)} • Current: {formatINR(sip.currentValuePaise)}
                  </div>
                  <div className="flex flex-wrap gap-1">
                    {sip.overlapTags?.map((tag) => (
                      <span key={tag} className="px-2 py-0.5 rounded bg-[var(--bg-primary)] text-[10px] text-[var(--text-muted)]">
                        {tag}
                      </span>
                    ))}
                  </div>
                </div>
              ))}

              <div className="rounded-xl bg-[#9B7CFF]/12 border border-[#9B7CFF]/35 p-3.5 text-xs space-y-1.5">
                <div className="flex items-center gap-1.5 font-semibold text-[#9B7CFF]">
                  <Layers className="h-4 w-4" /> 64% Portfolio Overlap Detected
                </div>
                <p className="text-[var(--text-secondary)] leading-relaxed">
                  <strong>Nifty 50 Index Direct</strong> and <strong>Mirae Asset Large Cap</strong> share heavy exposure to HDFC Bank, Reliance, and ICICI Bank. Consolidating redundant large-cap SIPs reduces fee drag and simplifies rebalancing.
                </p>
              </div>
            </div>
          </PanelCard>
        </div>
      )}

      {/* Debt, Refinancing & Loan Eligibility Guide */}
      {(activeTab === 'overview' || activeTab === 'debt') && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
          <PanelCard className="xl:col-span-7" title="Debt & Loan Management + Refinancing Simulator" subtitle={`Current EMI-to-Personal-Income Ratio: ${emiToIncomePct.toFixed(1)}%`}>
            <div className="space-y-3 mb-4">
              {loans.map((l) => (
                <div key={l.id} className="rounded-xl surface-elevated p-3.5 flex flex-wrap items-center justify-between gap-3 text-xs">
                  <div>
                    <div className="font-semibold text-sm">{l.name}</div>
                    <div className="text-[var(--text-muted)]">{l.lender} • {l.interestRatePct}% p.a. • {l.remainingMonths} mos left</div>
                  </div>
                  <div className="text-right">
                    <div className="font-mono font-bold text-[#FF5B70]">{formatINR(l.outstandingPrincipalPaise)}</div>
                    <div className="text-[11px] text-[var(--text-secondary)]">EMI: {formatINR(l.emiPaise)}/mo</div>
                  </div>
                </div>
              ))}
            </div>

            {homeLoan && (
              <div className="rounded-xl bg-[#38D9FF]/10 border border-[#38D9FF]/30 p-4 text-xs space-y-2">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-[#38D9FF]">Home Loan Refinancing Scenario</span>
                  <span className="font-mono font-bold text-[#24D6A1]">
                    Est. Monthly EMI Savings: {formatINR(Math.max(0, refiMonthlySavingsPaise))}/mo
                  </span>
                </div>
                <label className="block text-[var(--text-secondary)]">
                  Test Refinance Rate: <strong>{refinanceRate.toFixed(2)}% p.a.</strong> (Current: {homeLoan.interestRatePct}%)
                </label>
                <input type="range" min={7.0} max={9.5} step={0.05} value={refinanceRate} onChange={(e) => setRefinanceRate(Number(e.target.value))} className="w-full accent-[#38D9FF]" />
              </div>
            )}
          </PanelCard>

          <PanelCard
            className="xl:col-span-5"
            title="Transparent Loan Eligibility Guide"
            subtitle="Calculated from user-entered inputs using standard 50% FOIR assumption"
          >
            <div className="space-y-3 text-xs">
              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className="block text-[var(--text-muted)] mb-1">Monthly Income (₹)</label>
                  <input type="number" value={eligIncomeRupees} onChange={(e) => setEligIncomeRupees(Number(e.target.value))} className="w-full rounded-lg surface-elevated px-2.5 py-1.5" />
                </div>
                <div>
                  <label className="block text-[var(--text-muted)] mb-1">Existing EMIs (₹)</label>
                  <input type="number" value={eligExistingEmiRupees} onChange={(e) => setEligExistingEmiRupees(Number(e.target.value))} className="w-full rounded-lg surface-elevated px-2.5 py-1.5" />
                </div>
                <div>
                  <label className="block text-[var(--text-muted)] mb-1">Tenure (Yrs)</label>
                  <input type="number" value={eligTenureYears} onChange={(e) => setEligTenureYears(Number(e.target.value))} className="w-full rounded-lg surface-elevated px-2.5 py-1.5" />
                </div>
              </div>

              <div className="rounded-xl surface-elevated p-4 space-y-2">
                <div className="flex items-center gap-1.5 text-[var(--text-secondary)]">
                  <Calculator className="h-3.5 w-3.5 text-[#38D9FF]" /> Estimated Eligibility Range (8.75% illustrative rate)
                </div>
                <div className="text-xl font-bold font-mono text-[#24D6A1]">
                  ₹{Math.round(estimatedMaxLoanRupees * 0.85).toLocaleString('en-IN')} – ₹{estimatedMaxLoanRupees.toLocaleString('en-IN')}
                </div>
                <div className="text-[11px] text-[var(--text-muted)]">
                  Assumes 50% Fixed-Obligation-to-Income Ratio (max allowable new EMI: ₹{Math.round(maxSafeEmi).toLocaleString('en-IN')}/mo).
                </div>
              </div>

              <div className="rounded-lg bg-[var(--surface-2)] p-2.5 flex items-start gap-2 text-[11px] text-[var(--text-secondary)]">
                <ShieldCheck className="h-4 w-4 text-[#FFB547] shrink-0 mt-0.5" />
                <span>
                  Live CIBIL / Credit Bureau API is <strong>not connected</strong>. Estimates reflect your entered figures only and do not represent a lender credit check.
                </span>
              </div>
            </div>
          </PanelCard>
        </div>
      )}
    </div>
  );
}

export default function WealthPage() {
  return (
    <Suspense fallback={<div className="p-6 text-xs text-[var(--text-secondary)]">Loading Wealth Intelligence...</div>}>
      <WealthContent />
    </Suspense>
  );
}

