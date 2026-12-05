'use client';

import React, { useMemo, useState } from 'react';
import { AlertTriangle, Cpu, Minus, Plus, RotateCcw, Save, ShieldCheck } from 'lucide-react';
import {
  Area,
  CartesianGrid,
  ComposedChart,
  Line,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useFinNexusStore } from '@/store/useFinNexusStore';
import { useShallow } from 'zustand/react/shallow';
import { MetricKpiCard, PanelCard, StatusPill } from '@/components/shared/UIPrimitives';
import { formatINR } from '@/lib/format';
import { runDeterministicMonteCarlo } from '@/services/analytics/monteCarlo';

interface SavedSnapshot {
  id: string;
  name: string;
  horizonDays: number;
  revenueChangePct: number;
  expenseIncreasePct: number;
  unexpectedExpenseRupees: number;
  p10Paise: number;
  p50Paise: number;
  p90Paise: number;
  riskPct: number;
}

export default function ForecastingPage() {
  const { accounts, saveSimulation } = useFinNexusStore(
    useShallow((s) => ({ accounts: s.accounts, saveSimulation: s.saveSimulation }))
  );

  const [accountId, setAccountId] = useState('acc_business_01');
  const [horizonDays, setHorizonDays] = useState(60);
  const [revenueChangePct, setRevenueChangePct] = useState(0);
  const [expenseIncreasePct, setExpenseIncreasePct] = useState(0);
  const [unexpectedExpenseRupees, setUnexpectedExpenseRupees] = useState(0);
  const [scenarioName, setScenarioName] = useState('Baseline Plan');
  const [snapshots, setSnapshots] = useState<SavedSnapshot[]>([]);

  const selectedAccount = accounts.find((a) => a.id === accountId) ?? accounts[0];
  const resolvedAccountId = selectedAccount?.id ?? 'acc_business_01';
  const startBalPaise = selectedAccount?.balancePaise ?? 84_000_000;
  const baseInflowPaise = selectedAccount?.monthlyInflowPaise ?? 62_500_000;
  const baseOutflowPaise = selectedAccount?.monthlyOutflowPaise ?? 47_200_000;
  const safetyFloorPaise = resolvedAccountId === 'acc_business_01' ? 15_000_000 : 5_000_000;

  const baselineForecast = useMemo(
    () =>
      runDeterministicMonteCarlo({
        accountId: resolvedAccountId,
        startingBalancePaise: startBalPaise,
        baseMonthlyIncomePaise: baseInflowPaise,
        baseMonthlyExpensePaise: baseOutflowPaise,
        horizonDays,
        revenueChangePct: 0,
        expenseIncreasePct: 0,
        customerDelayDays: 0,
        inventoryCostChangePct: 0,
        monthlyInvestmentPaise: 0,
        unexpectedExpensePaise: 0,
        seed: 42026,
      }),
    [resolvedAccountId, startBalPaise, baseInflowPaise, baseOutflowPaise, horizonDays]
  );

  const forecast = useMemo(
    () =>
      runDeterministicMonteCarlo({
        accountId: resolvedAccountId,
        startingBalancePaise: startBalPaise,
        baseMonthlyIncomePaise: baseInflowPaise,
        baseMonthlyExpensePaise: baseOutflowPaise,
        horizonDays,
        revenueChangePct,
        expenseIncreasePct,
        customerDelayDays: 0,
        inventoryCostChangePct: 0,
        monthlyInvestmentPaise: 0,
        unexpectedExpensePaise: unexpectedExpenseRupees * 100,
        seed: 42026,
      }),
    [
      resolvedAccountId,
      startBalPaise,
      baseInflowPaise,
      baseOutflowPaise,
      horizonDays,
      revenueChangePct,
      expenseIncreasePct,
      unexpectedExpenseRupees,
    ]
  );

  const finalPt = forecast.points[forecast.points.length - 1];
  const baseFinalPt = baselineForecast.points[baselineForecast.points.length - 1];
  const deltaVsBasePaise = (finalPt?.p50Paise ?? 0) - (baseFinalPt?.p50Paise ?? 0);

  const chartData = useMemo(
    () =>
      forecast.points.map((p, idx) => ({
        date: p.date.slice(5),
        p10: Math.round(p.p10Paise / 100),
        p50: Math.round(p.p50Paise / 100),
        p90: Math.round(p.p90Paise / 100),
        baselineP50: Math.round((baselineForecast.points[idx]?.p50Paise ?? p.p50Paise) / 100),
      })),
    [forecast.points, baselineForecast.points]
  );

  const accountBalance = (id: string, fallback: number) =>
    accounts.find((a) => a.id === id)?.balancePaise ?? fallback;

  const handleReset = () => {
    setHorizonDays(60);
    setRevenueChangePct(0);
    setExpenseIncreasePct(0);
    setUnexpectedExpenseRupees(0);
    setScenarioName('Baseline Plan');
  };

  const handleSave = () => {
    const label = scenarioName.trim() || 'Saved Plan';
    saveSimulation({
      name: label,
      revenueChangePct,
      expenseIncreasePct,
      customerDelayDays: 0,
      inventoryCostChangePct: 0,
      monthlyInvestmentPaise: 0,
      unexpectedExpensePaise: unexpectedExpenseRupees * 100,
      medianOutcomePaise: finalPt?.p50Paise ?? 0,
      optimisticOutcomePaise: finalPt?.p90Paise ?? 0,
      pessimisticOutcomePaise: finalPt?.p10Paise ?? 0,
      shortageProbabilityPct: forecast.shortageProbabilityPct,
    });
    setSnapshots((prev) => [
      {
        id: `${Date.now()}`,
        name: label,
        horizonDays,
        revenueChangePct,
        expenseIncreasePct,
        unexpectedExpenseRupees,
        p10Paise: finalPt?.p10Paise ?? 0,
        p50Paise: finalPt?.p50Paise ?? 0,
        p90Paise: finalPt?.p90Paise ?? 0,
        riskPct: forecast.shortageProbabilityPct,
      },
      ...prev,
    ]);
  };

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight">Cash-Flow Forecasting</h1>
          <p className="text-xs sm:text-sm text-[var(--text-secondary)]">
            Projected future balances, shortage risk & what-if scenarios
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Account to forecast"
            value={accountId}
            onChange={(e) => setAccountId(e.target.value)}
            className="rounded-lg surface-elevated px-3 py-1.5 text-xs font-medium"
          >
            <option value="acc_business_01">
              Business Account ({formatINR(accountBalance('acc_business_01', 84_000_000), { compact: true })})
            </option>
            <option value="acc_personal_01">
              Personal Account ({formatINR(accountBalance('acc_personal_01', 48_500_000), { compact: true })})
            </option>
            <option value="acc_parent_01">
              Family Vault ({formatINR(accountBalance('acc_parent_01', 12_500_000), { compact: true })})
            </option>
          </select>
          <StatusPill variant={forecast.shortageProbabilityPct > 25 ? 'danger' : 'success'}>
            Shortage Risk: {forecast.shortageProbabilityPct}%
          </StatusPill>
        </div>
      </div>

      {/* 3 Focused KPIs */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
        <MetricKpiCard
          label="Projected Monthly Inflow"
          value={formatINR(forecast.expectedIncomePaise)}
          accent="#24D6A1"
          icon={<Cpu className="h-4 w-4" />}
        />
        <MetricKpiCard
          label="Projected Monthly Outflow"
          value={formatINR(forecast.predictedMonthlyExpenditurePaise)}
          subtitle={`Net: ${formatINR(forecast.projectedSavingsPaise, { compact: true, showSign: true })}/mo`}
          accent="#FFB547"
        />
        <MetricKpiCard
          label={`Projected Balance (${horizonDays}d)`}
          value={formatINR(forecast.futureAccountBalancePaise)}
          subtitle={
            deltaVsBasePaise === 0
              ? 'At baseline run-rate'
              : `vs Baseline: ${formatINR(deltaVsBasePaise, { compact: true, showSign: true })}`
          }
          accent="#38D9FF"
        />
      </div>

      {/* Simplified 2-Pane Split */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-3 items-stretch">
        {/* Left: Clean Unboxed Controls */}
        <PanelCard
          className="xl:col-span-4 flex flex-col h-full"
          title="Scenario Controls"
          action={
            <button onClick={handleReset} className="inline-flex items-center gap-1 text-xs text-[#38D9FF] hover:underline">
              <RotateCcw className="h-3 w-3" /> Reset
            </button>
          }
        >
          <div className="flex-1 flex flex-col justify-between text-xs">
            <div className="divide-y divide-[var(--border-subtle)]">
              {/* Quick Mode Pills */}
              <div className="pb-3 flex items-center justify-between gap-2">
                <span className="text-[var(--text-secondary)]">Preset</span>
                <div className="flex gap-1.5">
                  {[
                    { label: 'Base', rev: 0, exp: 0, hit: 0 },
                    { label: 'Growth', rev: 16, exp: 4, hit: 0 },
                    { label: 'Stress', rev: -10, exp: 16, hit: 50000 },
                  ].map((p) => {
                    const active =
                      revenueChangePct === p.rev &&
                      expenseIncreasePct === p.exp &&
                      unexpectedExpenseRupees === p.hit;
                    return (
                      <button
                        key={p.label}
                        type="button"
                        onClick={() => {
                          setRevenueChangePct(p.rev);
                          setExpenseIncreasePct(p.exp);
                          setUnexpectedExpenseRupees(p.hit);
                          setScenarioName(`${p.label} Plan`);
                        }}
                        className={`px-2.5 py-1 rounded-md font-medium ${
                          active ? 'bg-[#38D9FF] text-[#080B12] font-semibold' : 'surface-elevated text-[var(--text-secondary)]'
                        }`}
                      >
                        {p.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Horizon */}
              <div className="py-3.5 space-y-2">
                <div className="flex justify-between">
                  <span className="text-[var(--text-secondary)]">Horizon</span>
                  <strong className="font-mono text-[#38D9FF]">{horizonDays} days</strong>
                </div>
                <div className="grid grid-cols-4 gap-1.5">
                  {[30, 60, 90, 180].map((d) => (
                    <button
                      key={d}
                      type="button"
                      onClick={() => setHorizonDays(d)}
                      className={`py-1.5 rounded-lg font-mono text-[11px] font-medium ${
                        horizonDays === d ? 'bg-[#5378FF] text-white' : 'surface-elevated text-[var(--text-secondary)]'
                      }`}
                    >
                      {d}d
                    </button>
                  ))}
                </div>
              </div>

              {/* Revenue Change */}
              <div className="py-3.5 flex items-center justify-between gap-2">
                <span className="text-[var(--text-secondary)]">Inflow Change</span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setRevenueChangePct((v) => Math.max(-40, v - 5))}
                    className="h-7 w-7 rounded-lg surface-elevated flex items-center justify-center"
                    aria-label="Decrease inflow change"
                  >
                    <Minus className="h-3 w-3" />
                  </button>
                  <strong className={`w-12 text-center font-mono ${revenueChangePct >= 0 ? 'text-[#24D6A1]' : 'text-[#FF5B70]'}`}>
                    {revenueChangePct > 0 ? `+${revenueChangePct}%` : `${revenueChangePct}%`}
                  </strong>
                  <button
                    type="button"
                    onClick={() => setRevenueChangePct((v) => Math.min(50, v + 5))}
                    className="h-7 w-7 rounded-lg surface-elevated flex items-center justify-center"
                    aria-label="Increase inflow change"
                  >
                    <Plus className="h-3 w-3" />
                  </button>
                </div>
              </div>

              {/* Expense Change */}
              <div className="py-3.5 flex items-center justify-between gap-2">
                <span className="text-[var(--text-secondary)]">Outflow Change</span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setExpenseIncreasePct((v) => Math.max(-20, v - 5))}
                    className="h-7 w-7 rounded-lg surface-elevated flex items-center justify-center"
                    aria-label="Decrease outflow change"
                  >
                    <Minus className="h-3 w-3" />
                  </button>
                  <strong className={`w-12 text-center font-mono ${expenseIncreasePct > 0 ? 'text-[#FF5B70]' : 'text-[#24D6A1]'}`}>
                    {expenseIncreasePct > 0 ? `+${expenseIncreasePct}%` : `${expenseIncreasePct}%`}
                  </strong>
                  <button
                    type="button"
                    onClick={() => setExpenseIncreasePct((v) => Math.min(50, v + 5))}
                    className="h-7 w-7 rounded-lg surface-elevated flex items-center justify-center"
                    aria-label="Increase outflow change"
                  >
                    <Plus className="h-3 w-3" />
                  </button>
                </div>
              </div>

              {/* One-Time Shock */}
              <div className="py-3.5 space-y-2">
                <div className="flex justify-between">
                  <span className="text-[var(--text-secondary)]">One-Time Expense</span>
                  <strong className="font-mono text-[#FF5B70]">₹{unexpectedExpenseRupees.toLocaleString('en-IN')}</strong>
                </div>
                <div className="grid grid-cols-4 gap-1.5">
                  {[0, 50000, 150000, 300000].map((amt) => (
                    <button
                      key={amt}
                      type="button"
                      onClick={() => setUnexpectedExpenseRupees(amt)}
                      className={`py-1.5 rounded-lg font-mono text-[11px] ${
                        unexpectedExpenseRupees === amt ? 'bg-[#FF5B70] text-white font-semibold' : 'surface-elevated text-[var(--text-secondary)]'
                      }`}
                    >
                      {amt === 0 ? 'None' : `₹${amt >= 100000 ? `${amt / 100000}L` : `${amt / 1000}k`}`}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Pinned Save Bar */}
            <div className="pt-3 mt-2 border-t border-[var(--border-subtle)] flex gap-2">
              <input
                aria-label="Scenario name"
                value={scenarioName}
                onChange={(e) => setScenarioName(e.target.value)}
                placeholder="Scenario name..."
                className="flex-1 rounded-lg surface-elevated px-2.5 py-2 text-xs focus:outline-none focus:border-[#38D9FF]"
              />
              <button
                type="button"
                onClick={handleSave}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#38D9FF] text-[#080B12] text-xs font-semibold hover:opacity-90"
              >
                <Save className="h-3.5 w-3.5" /> Save
              </button>
            </div>
          </div>
        </PanelCard>

        {/* Right: Clean Cash-Flow Trajectory */}
        <PanelCard
          className="xl:col-span-8 flex flex-col h-full"
          title="Balance Projection"
          subtitle={`Safety floor at ${formatINR(safetyFloorPaise, { compact: true })}`}
          action={
            <div className="flex items-center gap-3 text-[11px] font-mono">
              <span className="text-[#FF5B70]">P10 {formatINR(finalPt?.p10Paise ?? 0, { compact: true })}</span>
              <span className="text-[#24D6A1]">P90 {formatINR(finalPt?.p90Paise ?? 0, { compact: true })}</span>
            </div>
          }
          glass
        >
          <div className="flex-1 flex flex-col justify-between space-y-3">
            <div className="h-72 flex-1 min-h-[260px]">
              <ResponsiveContainer width="100%" height="100%">
                <ComposedChart data={chartData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.1)" />
                  <XAxis dataKey="date" stroke="#64748B" fontSize={10} />
                  <YAxis stroke="#64748B" fontSize={11} tickFormatter={(v) => `₹${(v / 100000).toFixed(1)}L`} />
                  <Tooltip
                    formatter={(v) => `₹${Number(v).toLocaleString('en-IN')}`}
                    contentStyle={{ backgroundColor: '#151B29', borderColor: 'rgba(148,163,184,0.2)', borderRadius: '10px', fontSize: '12px' }}
                  />
                  <ReferenceLine
                    y={Math.round(safetyFloorPaise / 100)}
                    stroke="#FFB547"
                    strokeDasharray="4 4"
                    label={{ value: 'Safety Floor', fill: '#FFB547', fontSize: 10, position: 'insideTopRight' }}
                  />
                  <Area type="monotone" dataKey="p90" name="Optimistic P90" stroke="#24D6A1" fill="#24D6A1" fillOpacity={0.14} />
                  <Area type="monotone" dataKey="p10" name="Downside P10" stroke="#FF5B70" fill="#FF5B70" fillOpacity={0.12} />
                  <Line type="monotone" dataKey="baselineP50" name="Baseline" stroke="#94A3B8" strokeWidth={1.6} strokeDasharray="5 5" dot={false} />
                  <Line type="monotone" dataKey="p50" name="Projected P50" stroke="#38D9FF" strokeWidth={2.5} dot={false} />
                </ComposedChart>
              </ResponsiveContainer>
            </div>

            <div className="pt-3 border-t border-[var(--border-subtle)] flex items-center justify-between gap-2 text-xs">
              <span className="inline-flex items-center gap-2 text-[var(--text-secondary)]">
                {forecast.shortageProbabilityPct > 25 ? (
                  <AlertTriangle className="h-3.5 w-3.5 text-[#FF5B70] shrink-0" />
                ) : (
                  <ShieldCheck className="h-3.5 w-3.5 text-[#24D6A1] shrink-0" />
                )}
                {forecast.shortageDate
                  ? `Watch: P10 dips below safety floor around ${forecast.shortageDate}.`
                  : `Balance remains safely above ${formatINR(safetyFloorPaise, { compact: true })} over ${horizonDays} days.`}
              </span>
            </div>
          </div>
        </PanelCard>
      </div>

      {/* User-Saved Snapshots (Only appears when the user saves scenarios) */}
      {snapshots.length > 0 && (
        <PanelCard title="Saved Comparisons" subtitle="Scenarios you saved in this session">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            {snapshots.map((snap) => (
              <div key={snap.id} className="rounded-xl surface-elevated p-3 text-xs space-y-2 border border-[var(--border-subtle)]">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold truncate">{snap.name}</span>
                  <StatusPill variant={snap.riskPct > 25 ? 'danger' : 'success'}>{snap.riskPct}% risk</StatusPill>
                </div>
                <div className="flex items-center justify-between font-mono text-[11px]">
                  <span className="text-[#38D9FF]">P50 {formatINR(snap.p50Paise, { compact: true })}</span>
                  <button
                    type="button"
                    onClick={() => {
                      setHorizonDays(snap.horizonDays);
                      setRevenueChangePct(snap.revenueChangePct);
                      setExpenseIncreasePct(snap.expenseIncreasePct);
                      setUnexpectedExpenseRupees(snap.unexpectedExpenseRupees);
                      setScenarioName(snap.name);
                    }}
                    className="font-sans text-[#38D9FF] hover:underline font-medium"
                  >
                    Load →
                  </button>
                </div>
              </div>
            ))}
          </div>
        </PanelCard>
      )}
    </div>
  );
}
