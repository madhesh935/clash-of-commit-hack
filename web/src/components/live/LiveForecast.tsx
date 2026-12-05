'use client';

/** Forecast screen driven entirely by the server's Monte Carlo. */

import React, { useEffect, useState } from 'react';
import { RotateCcw, Save } from 'lucide-react';
import { MetricKpiCard, PanelCard, StatusPill } from '@/components/shared/UIPrimitives';
import { formatINR } from '@/lib/format';
import { api } from '@/services/api/client';
import type { ServerForecast } from '@/services/live/types';
import { useFinNexusStore } from '@/store/useFinNexusStore';
import { useShallow } from 'zustand/react/shallow';
import { useLiveStore } from '@/store/useLiveStore';
import { day, ForecastFan } from './charts';

const SHOP = 'acc_business_01';
const ACCOUNTS = [SHOP, 'acc_personal_01', 'acc_parent_01'];
const NO_CHANGE = { income: 0, expense: 0, delay: 0, investment: 0, oneOff: 0 };

type Scenario = typeof NO_CHANGE;

function Slider({
  id,
  label,
  value,
  shown,
  min,
  max,
  step,
  onChange,
}: {
  id: string;
  label: string;
  value: number;
  shown: string;
  min: number;
  max: number;
  step: number;
  onChange: (value: number) => void;
}) {
  return (
    <div>
      <label htmlFor={id} className="flex justify-between mb-1">
        <span>{label}</span>
        <strong className="font-mono">{shown}</strong>
      </label>
      <input id={id} type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} className="w-full accent-[#38D9FF]" />
    </div>
  );
}

export function LiveForecast() {
  const { accounts, savedSimulations, saveSimulation } = useFinNexusStore(
    useShallow((s) => ({ accounts: s.accounts, savedSimulations: s.savedSimulations, saveSimulation: s.saveSimulation }))
  );
  const lastSeq = useLiveStore((s) => s.lastSeq);

  const [accountId, setAccountId] = useState(SHOP);
  const [days, setDays] = useState(60);
  const [scenario, setScenario] = useState<Scenario>(NO_CHANGE);
  const [name, setName] = useState('My scenario');
  const [result, setResult] = useState<{ key: string; forecast: ServerForecast; baseline: ServerForecast } | null>(null);
  const [error, setError] = useState('');

  const isShop = accountId === SHOP;
  const key = JSON.stringify({
    account_id: accountId,
    days,
    income_change_pct: scenario.income,
    expense_change_pct: scenario.expense,
    invoice_delay_days: isShop ? scenario.delay : 0,
    monthly_investment_paise: scenario.investment * 100,
    one_off_expense_paise: scenario.oneOff * 100,
  });

  // Ask again shortly after the sliders stop, and whenever the ledger changes.
  useEffect(() => {
    let cancelled = false;
    const timer = setTimeout(async () => {
      const body = JSON.parse(key) as { account_id: string; days: number };
      try {
        const [forecast, baseline] = await Promise.all([
          api<ServerForecast>('/forecast/scenario', { body }),
          api<ServerForecast>(`/forecast?account_id=${body.account_id}&days=${body.days}`),
        ]);
        if (!cancelled) {
          setResult({ key, forecast, baseline });
          setError('');
        }
      } catch (failure) {
        if (!cancelled) setError(failure instanceof Error ? failure.message : 'Forecast failed');
      }
    }, 300);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [key, lastSeq]);

  const set = (part: Partial<Scenario>) => setScenario((s) => ({ ...s, ...part }));
  const forecast = result?.forecast;
  const stale = result?.key !== key;
  const end = (band: number[] | undefined) => band?.[band.length - 1] ?? 0;
  const risk = Math.round((forecast?.shortage_probability ?? 0) * 100);
  const difference = end(forecast?.p50) - end(result?.baseline.p50);

  // Weekly rows: the same numbers as the chart, readable without it.
  const rows = forecast
    ? forecast.dates.map((date, i) => ({ date, i })).filter(({ i }) => i % 7 === 6 || i === forecast.dates.length - 1)
    : [];

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight">Cash-Flow Forecast & Scenarios</h1>
          <p className="text-xs sm:text-sm text-[var(--text-secondary)]">
            500 simulated futures built from the last 90 days of the ledger, open invoices and bills
          </p>
        </div>
        <div className="flex items-center gap-2">
          <select
            aria-label="Account to forecast"
            value={accountId}
            onChange={(e) => setAccountId(e.target.value)}
            className="rounded-lg surface-elevated px-3 py-1.5 text-xs font-medium"
          >
            {ACCOUNTS.map((id) => {
              const account = accounts.find((a) => a.id === id);
              return account ? (
                <option key={id} value={id}>
                  {account.name} ({formatINR(account.balancePaise, { compact: true })})
                </option>
              ) : null;
            })}
          </select>
          {forecast && <StatusPill variant={risk > 25 ? 'danger' : 'success'}>Shortage risk: {risk}%</StatusPill>}
        </div>
      </div>

      {error && (
        <div role="alert" className="rounded-lg border border-[#FF5B70]/40 bg-[#FF5B70]/10 px-3 py-2 text-xs text-[#FF5B70]">
          Forecast unavailable: {error}
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <MetricKpiCard label="Balance Today" value={formatINR(forecast?.starting_balance_paise ?? 0)} accent="#38D9FF" />
        <MetricKpiCard label={`Middle Outcome (${days} days)`} value={formatINR(end(forecast?.p50))} subtitle={difference ? `${formatINR(difference, { showSign: true })} vs no changes` : 'Same as with no changes'} accent="#5378FF" />
        <MetricKpiCard label="Chance of Shortage" value={`${risk}%`} subtitle={forecast?.floor_paise ? `Below ${formatINR(forecast.floor_paise)} at any point` : 'Below zero at any point'} accent={risk > 25 ? '#FF5B70' : '#24D6A1'} />
        <MetricKpiCard
          label="Likely Shortage Date"
          value={forecast?.shortage_date ? day(forecast.shortage_date) : 'None'}
          subtitle={forecast?.early_warning_date ? `Early warning from ${day(forecast.early_warning_date)}` : 'No early warning'}
          accent={forecast?.shortage_date ? '#FF5B70' : '#24D6A1'}
        />
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
        <PanelCard
          className="xl:col-span-4"
          title="Scenario Controls"
          subtitle="What if…? Recalculated by the server"
          action={
            <button onClick={() => setScenario(NO_CHANGE)} className="inline-flex items-center gap-1 text-xs text-[#38D9FF] hover:underline">
              <RotateCcw className="h-3 w-3" /> Clear changes
            </button>
          }
        >
          <div className="space-y-3 text-xs">
            <Slider id="horizon" label="Horizon" value={days} shown={`${days} days`} min={30} max={180} step={15} onChange={setDays} />
            <Slider id="income" label="Money in" value={scenario.income} shown={`${scenario.income > 0 ? '+' : ''}${scenario.income}%`} min={-40} max={50} step={2} onChange={(income) => set({ income })} />
            <Slider id="expense" label="Money out" value={scenario.expense} shown={`${scenario.expense > 0 ? '+' : ''}${scenario.expense}%`} min={-20} max={50} step={2} onChange={(expense) => set({ expense })} />
            {isShop && <Slider id="delay" label="Customers pay late by" value={scenario.delay} shown={`${scenario.delay} days`} min={0} max={60} step={3} onChange={(delay) => set({ delay })} />}
            <Slider id="investment" label="Set aside every month" value={scenario.investment} shown={formatINR(scenario.investment * 100)} min={0} max={100000} step={5000} onChange={(investment) => set({ investment })} />
            <Slider id="oneOff" label="One-time surprise expense" value={scenario.oneOff} shown={formatINR(scenario.oneOff * 100)} min={0} max={300000} step={10000} onChange={(oneOff) => set({ oneOff })} />

            <div className="pt-2 border-t border-[var(--border-subtle)] flex gap-2">
              <input aria-label="Scenario name" value={name} onChange={(e) => setName(e.target.value)} className="flex-1 min-w-0 rounded-lg surface-elevated px-2.5 py-1.5" />
              <button
                disabled={!forecast || stale}
                onClick={() =>
                  saveSimulation({
                    name: name || 'Saved scenario',
                    revenueChangePct: scenario.income,
                    expenseIncreasePct: scenario.expense,
                    customerDelayDays: isShop ? scenario.delay : 0,
                    inventoryCostChangePct: 0,
                    monthlyInvestmentPaise: scenario.investment * 100,
                    unexpectedExpensePaise: scenario.oneOff * 100,
                    medianOutcomePaise: end(forecast?.p50),
                    optimisticOutcomePaise: end(forecast?.p90),
                    pessimisticOutcomePaise: end(forecast?.p10),
                    shortageProbabilityPct: risk,
                  })
                }
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#38D9FF] text-[#080B12] font-semibold disabled:opacity-50"
              >
                <Save className="h-3.5 w-3.5" /> Save
              </button>
            </div>
          </div>
        </PanelCard>

        <PanelCard className="xl:col-span-8" title="Projected Balance" subtitle={stale ? 'Recalculating…' : `Next ${days} days`}>
          <div className={`h-72 transition-opacity ${stale ? 'opacity-50' : ''}`}>
            {forecast ? (
              <ForecastFan dates={forecast.dates} p10={forecast.p10} p50={forecast.p50} p90={forecast.p90} floorPaise={forecast.floor_paise} />
            ) : (
              <div className="h-full flex items-center justify-center text-xs text-[var(--text-muted)]">Calculating…</div>
            )}
          </div>
          {forecast && (
            <div className="mt-3 space-y-2 text-xs">
              <details className="rounded-lg surface-elevated px-3 py-2">
                <summary className="cursor-pointer font-medium">Show as a table (weekly)</summary>
                <table className="w-full mt-2 text-right font-mono text-[11px]">
                  <thead>
                    <tr className="text-[var(--text-muted)]">
                      <th className="text-left">Date</th>
                      <th>Low (1 in 10)</th>
                      <th>Middle</th>
                      <th>High (9 in 10)</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map(({ date, i }) => (
                      <tr key={date}>
                        <td className="text-left">{day(date)}</td>
                        <td>{formatINR(forecast.p10[i])}</td>
                        <td>{formatINR(forecast.p50[i])}</td>
                        <td>{formatINR(forecast.p90[i])}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </details>
              <details className="rounded-lg surface-elevated px-3 py-2">
                <summary className="cursor-pointer font-medium">How this was calculated</summary>
                <ul className="mt-2 space-y-1 text-[var(--text-secondary)]">
                  {forecast.trace.steps.map((step) => (
                    <li key={step.rule}>
                      <span className="capitalize">{step.rule.replaceAll('_', ' ')}</span>: {step.result}
                    </li>
                  ))}
                </ul>
              </details>
            </div>
          )}
        </PanelCard>
      </div>

      <PanelCard title="Saved Scenarios" subtitle="Saved with your account">
        {savedSimulations.length === 0 && <p className="text-xs text-[var(--text-muted)]">Nothing saved yet.</p>}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
          {savedSimulations.map((sim) => (
            <div key={sim.id} className="rounded-xl surface-elevated p-3.5 text-xs space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold truncate">{sim.name}</span>
                <StatusPill variant={sim.shortageProbabilityPct > 25 ? 'danger' : 'success'}>{sim.shortageProbabilityPct}% risk</StatusPill>
              </div>
              <div className="grid grid-cols-3 gap-1.5 text-[11px]">
                <div>Low <strong className="font-mono block">{formatINR(sim.pessimisticOutcomePaise, { compact: true })}</strong></div>
                <div>Middle <strong className="font-mono block">{formatINR(sim.medianOutcomePaise, { compact: true })}</strong></div>
                <div>High <strong className="font-mono block">{formatINR(sim.optimisticOutcomePaise, { compact: true })}</strong></div>
              </div>
              <div className="text-[10px] text-[var(--text-muted)]">
                In {sim.revenueChangePct}% • Out {sim.expenseIncreasePct}% • Delay {sim.customerDelayDays}d
              </div>
            </div>
          ))}
        </div>
      </PanelCard>
    </div>
  );
}
