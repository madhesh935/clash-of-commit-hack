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
  const { accounts, saveSimulation } = useFinNexusStore();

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
            Deterministic 500-path cash-flow fan charts (P10 / P50 / P90), shortage probability & scenario comparisons
          </p>
        </div>
        <div className="flex items-center gap-2">
          <select
            value={accountId}
            onChange={(e) => setAccountId(e.target.value)}
            className="rounded-lg surface-elevated px-3 py-1.5 text-xs font-medium"
          >
            <option value="acc_business_01">Business Account (₹8.40L)</option>
            <option value="acc_personal_01">Personal Account (₹4.85L)</option>
            <option value="acc_parent_01">Family Vault (₹1.25L)</option>
          </select>
          <StatusPill variant={forecast.shortageProbabilityPct > 25 ? 'danger' : 'success'}>
            Shortage Risk: {forecast.shortageProbabilityPct}%
          </StatusPill>
        </div>
      </div>

      {/* 5 Forecast KPIs */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
        <MetricKpiCard label="Expected Monthly Income" value={formatINR(forecast.expectedIncomePaise)} accent="#24D6A1" icon={<Cpu className="h-4 w-4" />} />
        <MetricKpiCard label="Predicted Expenditure" value={formatINR(forecast.predictedMonthlyExpenditurePaise)} accent="#FFB547" />
        <MetricKpiCard label="Projected Monthly Net" value={formatINR(forecast.projectedSavingsPaise, { showSign: true })} accent="#38D9FF" />
        <MetricKpiCard label={`P50 Balance (${horizonDays}d)`} value={formatINR(forecast.futureAccountBalancePaise)} accent="#9B7CFF" />
        <MetricKpiCard
          label="Shortage Probability"
          value={`${forecast.shortageProbabilityPct}%`}
          subtitle={forecast.shortageDate ? `Watch date: ${forecast.shortageDate}` : 'No shortage projected'}
          accent={forecast.shortageProbabilityPct > 25 ? '#FF5B70' : '#24D6A1'}
        />
      </div>

      {/* Sliders + Monte Carlo Fan Chart */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
        <PanelCard
          className="xl:col-span-4"
          title="Scenario Controls"
          subtitle="Adjust assumptions — recalculates deterministically"
          action={
            <button onClick={handleReset} className="inline-flex items-center gap-1 text-xs text-[#38D9FF] hover:underline">
              <RotateCcw className="h-3 w-3" /> Reset
            </button>
          }
        >
          <div className="space-y-3 text-xs">
            <div>
              <div className="flex justify-between mb-1"><span>Horizon</span><strong className="font-mono">{horizonDays} days</strong></div>
              <input type="range" min={30} max={180} step={15} value={horizonDays} onChange={(e) => setHorizonDays(Number(e.target.value))} className="w-full accent-[#38D9FF]" />
            </div>
            <div>
              <div className="flex justify-between mb-1"><span>Revenue Change</span><strong className="font-mono">{revenueChangePct}%</strong></div>
              <input type="range" min={-40} max={50} step={2} value={revenueChangePct} onChange={(e) => setRevenueChangePct(Number(e.target.value))} className="w-full accent-[#24D6A1]" />
            </div>
            <div>
              <div className="flex justify-between mb-1"><span>Expense Increase</span><strong className="font-mono">{expenseIncreasePct}%</strong></div>
              <input type="range" min={-20} max={50} step={2} value={expenseIncreasePct} onChange={(e) => setExpenseIncreasePct(Number(e.target.value))} className="w-full accent-[#FF5B70]" />
            </div>
            <div>
              <div className="flex justify-between mb-1"><span>Customer Payment Delay</span><strong className="font-mono">{customerDelayDays} days</strong></div>
              <input type="range" min={0} max={60} step={3} value={customerDelayDays} onChange={(e) => setCustomerDelayDays(Number(e.target.value))} className="w-full accent-[#FFB547]" />
            </div>
            <div>
              <div className="flex justify-between mb-1"><span>Inventory Cost Change</span><strong className="font-mono">{inventoryCostChangePct}%</strong></div>
              <input type="range" min={-10} max={40} step={2} value={inventoryCostChangePct} onChange={(e) => setInventoryCostChangePct(Number(e.target.value))} className="w-full accent-[#9B7CFF]" />
            </div>
            <div>
              <div className="flex justify-between mb-1"><span>Monthly Investment</span><strong className="font-mono">₹{monthlyInvestmentRupees.toLocaleString('en-IN')}</strong></div>
              <input type="range" min={0} max={100000} step={5000} value={monthlyInvestmentRupees} onChange={(e) => setMonthlyInvestmentRupees(Number(e.target.value))} className="w-full accent-[#5378FF]" />
            </div>
            <div>
              <div className="flex justify-between mb-1"><span>Unexpected One-Time Expense</span><strong className="font-mono">₹{unexpectedExpenseRupees.toLocaleString('en-IN')}</strong></div>
              <input type="range" min={0} max={300000} step={10000} value={unexpectedExpenseRupees} onChange={(e) => setUnexpectedExpenseRupees(Number(e.target.value))} className="w-full accent-[#FF5B70]" />
            </div>

            <div className="pt-2 border-t border-[var(--border-subtle)] flex gap-2">
              <input
                value={scenarioName}
                onChange={(e) => setScenarioName(e.target.value)}
                className="flex-1 rounded-lg surface-elevated px-2.5 py-1.5"
              />
              <button
                onClick={() =>
                  saveSimulation({
                    name: scenarioName || 'Saved Scenario',
                    revenueChangePct,
                    expenseIncreasePct,
                    customerDelayDays,
                    inventoryCostChangePct,
                    monthlyInvestmentPaise: monthlyInvestmentRupees * 100,
                    unexpectedExpensePaise: unexpectedExpenseRupees * 100,
                    medianOutcomePaise: finalPt?.p50Paise ?? 0,
                    optimisticOutcomePaise: finalPt?.p90Paise ?? 0,
                    pessimisticOutcomePaise: finalPt?.p10Paise ?? 0,
                    shortageProbabilityPct: forecast.shortageProbabilityPct,
                  })
                }
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#38D9FF] text-[#080B12] font-semibold"
              >
                <Save className="h-3.5 w-3.5" /> Save
              </button>
            </div>
          </div>
        </PanelCard>

        <PanelCard
          className="xl:col-span-8"
          title="Monte Carlo Confidence Bands (P10 / P50 / P90)"
          subtitle={`${forecast.scenarioCount} deterministic Monte Carlo paths • Seed 42026`}
        >
          <div className="grid grid-cols-3 gap-2.5 mb-4 text-xs">
            <div className="surface-elevated rounded-xl p-3">
              <div className="text-[10px] text-[var(--text-muted)]">Optimistic (P90)</div>
              <div className="font-mono font-bold text-[#24D6A1]">{formatINR(finalPt?.p90Paise ?? 0)}</div>
            </div>
            <div className="surface-elevated rounded-xl p-3">
              <div className="text-[10px] text-[var(--text-muted)]">Median Outcome (P50)</div>
              <div className="font-mono font-bold text-[#38D9FF]">{formatINR(finalPt?.p50Paise ?? 0)}</div>
            </div>
            <div className="surface-elevated rounded-xl p-3">
              <div className="text-[10px] text-[var(--text-muted)]">Pessimistic (P10)</div>
              <div className="font-mono font-bold text-[#FF5B70]">{formatINR(finalPt?.p10Paise ?? 0)}</div>
            </div>
          </div>

          <div className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart
                data={forecast.points.map((p) => ({
                  date: p.date.slice(5),
                  p10: Math.round(p.p10Paise / 100),
                  p50: Math.round(p.p50Paise / 100),
                  p90: Math.round(p.p90Paise / 100),
                }))}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.1)" />
                <XAxis dataKey="date" stroke="#64748B" fontSize={10} />
                <YAxis stroke="#64748B" fontSize={11} tickFormatter={(v) => `₹${(v / 100000).toFixed(1)}L`} />
                <Tooltip formatter={(v) => `₹${Number(v).toLocaleString('en-IN')}`} contentStyle={{ backgroundColor: '#151B29', borderRadius: '10px', fontSize: '12px' }} />
                <Area type="monotone" dataKey="p90" name="Optimistic P90" stroke="#24D6A1" fill="#24D6A1" fillOpacity={0.14} />
                <Area type="monotone" dataKey="p10" name="Pessimistic P10" stroke="#FF5B70" fill="#FF5B70" fillOpacity={0.12} />
                <Line type="monotone" dataKey="p50" name="Median P50" stroke="#38D9FF" strokeWidth={2.5} dot={false} />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </PanelCard>
      </div>

      {/* Saved Scenarios Comparison */}
      <PanelCard title="Saved Scenario Comparisons" subtitle="Compare deterministic simulation snapshots side-by-side">
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
          {savedSimulations.map((sim) => (
            <div key={sim.id} className="rounded-xl surface-elevated p-3.5 text-xs space-y-2">
              <div className="flex items-center justify-between">
                <span className="font-semibold">{sim.name}</span>
                <StatusPill variant={sim.shortageProbabilityPct > 25 ? 'danger' : 'success'}>
                  {sim.shortageProbabilityPct}% risk
                </StatusPill>
              </div>
              <div className="grid grid-cols-3 gap-1.5 text-[11px]">
                <div>P10: <strong className="font-mono text-[#FF5B70]">{formatINR(sim.pessimisticOutcomePaise, { compact: true })}</strong></div>
                <div>P50: <strong className="font-mono text-[#38D9FF]">{formatINR(sim.medianOutcomePaise, { compact: true })}</strong></div>
                <div>P90: <strong className="font-mono text-[#24D6A1]">{formatINR(sim.optimisticOutcomePaise, { compact: true })}</strong></div>
              </div>
              <div className="text-[10px] text-[var(--text-muted)]">
                Rev {sim.revenueChangePct}% • Exp +{sim.expenseIncreasePct}% • Delay {sim.customerDelayDays}d
              </div>
            </div>
          ))}
        </div>
      </PanelCard>
    </div>
  );
}

