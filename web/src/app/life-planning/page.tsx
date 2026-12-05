'use client';

import React, { Suspense, useMemo, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { Compass, GitCompare, Sparkles } from 'lucide-react';
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { MetricKpiCard, PanelCard, StatusPill } from '@/components/shared/UIPrimitives';
import { formatINR } from '@/lib/format';
import { useFinNexusStore } from '@/store/useFinNexusStore';
import { useShallow } from 'zustand/react/shallow';

type LifeEventId = 'marriage' | 'job_change' | 'childbirth' | 'freelancing' | 'home' | 'education' | 'startup';

const LIFE_EVENTS: { id: LifeEventId; label: string; sipDelta: number; expenseDelta: number; note: string }[] = [
  { id: 'home', label: 'Home Purchase (2028)', sipDelta: -5000, expenseDelta: 22000, note: 'Adds down-payment allocation & projected EMI cushion' },
  { id: 'education', label: 'Child Higher Education', sipDelta: 4000, expenseDelta: 8000, note: 'Prioritizes 2029 tuition corpus before discretionary upgrades' },
  { id: 'job_change', label: 'Job Change (+18% Income)', sipDelta: 8000, expenseDelta: 4000, note: 'Step-up SIP captures incremental take-home pay' },
  { id: 'childbirth', label: 'Childbirth & Family Care', sipDelta: -3000, expenseDelta: 15000, note: 'Expands emergency reserve buffer to 9 months' },
  { id: 'marriage', label: 'Marriage Milestone', sipDelta: -4000, expenseDelta: 12000, note: 'Rebalances short-term liquid debt allocation' },
  { id: 'freelancing', label: 'Independent Freelancing', sipDelta: -2000, expenseDelta: 6000, note: 'Recommends 12-month cash runway for variable income' },
  { id: 'startup', label: 'Business Expansion / Startup', sipDelta: -8000, expenseDelta: 20000, note: 'Shifts capital toward SME working buffer' },
];

function LifePlanningContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const activeTab = searchParams.get('tab') || 'retirement';
  const setActiveTab = (tab: string) =>
    router.replace(tab === 'retirement' ? '/life-planning' : `/life-planning?tab=${tab}`, { scroll: false });

  const { goals } = useFinNexusStore(
    useShallow((s) => ({ goals: s.goals }))
  );

  // Retirement controls
  const [currentAge, setCurrentAge] = useState(34);
  const [retireAge, setRetireAge] = useState(58);
  const [monthlySipRupees, setMonthlySipRupees] = useState(30000);
  const [returnPct, setReturnPct] = useState(11.5);
  const [inflationPct, setInflationPct] = useState(6.0);
  const [monthlyRetireExpenseRupees, setMonthlyRetireExpenseRupees] = useState(85000);

  // What-If Scenario
  const [selectedPrompt, setSelectedPrompt] = useState<'sip_2k' | 'house_2028' | 'job_switch' | 'income_15'>('sip_2k');
  const [selectedEvents, setSelectedEvents] = useState<LifeEventId[]>(['home']);

  const yearsToRetire = Math.max(2, retireAge - currentAge);
  const currentSavingsPaise = 125_000_000; // ₹12.5L portfolio

  const eventAdjustments = useMemo(() => {
    return selectedEvents.reduce(
      (acc, id) => {
        const ev = LIFE_EVENTS.find((e) => e.id === id);
        if (!ev) return acc;
        return { sip: acc.sip + ev.sipDelta, exp: acc.exp + ev.expenseDelta };
      },
      { sip: 0, exp: 0 }
    );
  }, [selectedEvents]);

  const projection = useMemo(() => {
    const baseCorpusRate = returnPct / 100 / 12;
    const altMonthlySip =
      selectedPrompt === 'sip_2k'
        ? monthlySipRupees + 2000
        : selectedPrompt === 'income_15'
        ? monthlySipRupees + 11000
        : selectedPrompt === 'job_switch'
        ? monthlySipRupees + 6000
        : Math.max(5000, monthlySipRupees - 4000);

    const rows = [];
    let baseBal = currentSavingsPaise / 100;
    let altBal = currentSavingsPaise / 100;
    const effSip = Math.max(2000, monthlySipRupees + eventAdjustments.sip);

    for (let y = 0; y <= yearsToRetire; y++) {
      const age = currentAge + y;
      rows.push({
        age: `Age ${age}`,
        base: Math.round(baseBal),
        alternative: Math.round(altBal),
      });
      for (let m = 0; m < 12; m++) {
        baseBal = (baseBal + effSip) * (1 + baseCorpusRate);
        altBal = (altBal + altMonthlySip) * (1 + baseCorpusRate);
      }
    }

    const finalBase = rows[rows.length - 1]?.base ?? 0;
    const finalAlt = rows[rows.length - 1]?.alternative ?? 0;
    const realCorpus = Math.round(finalBase / Math.pow(1 + inflationPct / 100, yearsToRetire));
    const targetNeeded = (monthlyRetireExpenseRupees + eventAdjustments.exp) * 12 * 25;
    const readinessPct = Math.min(100, Math.round((realCorpus / Math.max(1, targetNeeded)) * 100));

    return { rows, finalBase, finalAlt, realCorpus, readinessPct };
  }, [
    currentAge,
    yearsToRetire,
    monthlySipRupees,
    returnPct,
    inflationPct,
    monthlyRetireExpenseRupees,
    selectedPrompt,
    eventAdjustments,
  ]);

  const toggleEvent = (id: LifeEventId) => {
    setSelectedEvents((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  return (
    <div className="space-y-3.5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight">Retirement & Life Planning</h1>
          <p className="text-xs sm:text-sm text-[var(--text-secondary)]">
            Retirement readiness, what-if plans & major life goals
          </p>
        </div>
        <StatusPill variant={projection.readinessPct >= 75 ? 'success' : 'warning'}>
          Readiness Index: {projection.readinessPct}%
        </StatusPill>
      </div>

      {/* KPIs */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
        <MetricKpiCard label="Current / Target Age" value={`${currentAge} → ${retireAge} yrs`} subtitle={`${yearsToRetire} years horizon`} accent="#38D9FF" icon={<Compass className="h-4 w-4" />} />
        <MetricKpiCard label="Current Corpus" value={formatINR(currentSavingsPaise)} accent="#5378FF" />
        <MetricKpiCard label="Expected Corpus (Nominal)" value={formatINR(projection.finalBase * 100, { compact: true })} accent="#24D6A1" />
        <MetricKpiCard label="Inflation-Adjusted Value" value={formatINR(projection.realCorpus * 100, { compact: true })} subtitle={`At ${inflationPct}% inflation`} accent="#9B7CFF" />
        <MetricKpiCard label="Readiness Indicator" value={`${projection.readinessPct}%`} subtitle={projection.readinessPct >= 80 ? 'On Track' : 'Needs Step-Up'} accent={projection.readinessPct >= 80 ? '#24D6A1' : '#FFB547'} />
      </div>

      <div className="flex flex-wrap gap-1.5 border-b border-[var(--border-subtle)] pb-2">
        {[
          { id: 'retirement', label: 'Retirement Readiness' },
          { id: 'whatif', label: 'What-If Simulator' },
          { id: 'events', label: 'Life Context & Goal Conflicts' },
        ].map((t) => (
          <button
            key={t.id}
            onClick={() => setActiveTab(t.id)}
            className={`px-3 py-1.5 rounded-lg text-xs font-medium ${
              activeTab === t.id ? 'bg-[#5378FF] text-white' : 'surface-elevated text-[var(--text-secondary)]'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* Retirement Controls & Chart */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-3 items-stretch">
        <PanelCard className="xl:col-span-4 flex flex-col h-full" title="Interactive Retirement Controls" subtitle="Changes recalculate charts instantaneously">
          <div className="space-y-3 text-xs">
            <div>
              <div className="flex justify-between mb-1"><span>Monthly SIP</span><strong className="font-mono">₹{monthlySipRupees.toLocaleString('en-IN')}</strong></div>
              <input type="range" min={5000} max={150000} step={1000} aria-label="Monthly SIP" value={monthlySipRupees} onChange={(e) => setMonthlySipRupees(Number(e.target.value))} className="w-full accent-[#38D9FF]" />
            </div>
            <div>
              <div className="flex justify-between mb-1"><span>Target Retirement Age</span><strong className="font-mono">{retireAge} yrs</strong></div>
              <input type="range" min={45} max={70} aria-label="Target Retirement Age" value={retireAge} onChange={(e) => setRetireAge(Number(e.target.value))} className="w-full accent-[#38D9FF]" />
            </div>
            <div>
              <div className="flex justify-between mb-1"><span>Current Age</span><strong className="font-mono">{currentAge} yrs</strong></div>
              <input type="range" min={22} max={55} aria-label="Current Age" value={currentAge} onChange={(e) => setCurrentAge(Math.min(retireAge - 2, Number(e.target.value)))} className="w-full accent-[#5378FF]" />
            </div>
            <div>
              <div className="flex justify-between mb-1"><span>Return Assumption</span><strong className="font-mono">{returnPct}%</strong></div>
              <input type="range" min={6} max={16} step={0.5} aria-label="Return Assumption" value={returnPct} onChange={(e) => setReturnPct(Number(e.target.value))} className="w-full accent-[#24D6A1]" />
            </div>
            <div>
              <div className="flex justify-between mb-1"><span>Inflation Assumption</span><strong className="font-mono">{inflationPct}%</strong></div>
              <input type="range" min={3} max={9} step={0.5} aria-label="Inflation Assumption" value={inflationPct} onChange={(e) => setInflationPct(Number(e.target.value))} className="w-full accent-[#FFB547]" />
            </div>
            <div>
              <div className="flex justify-between mb-1"><span>Monthly Retirement Expense</span><strong className="font-mono">₹{monthlyRetireExpenseRupees.toLocaleString('en-IN')}</strong></div>
              <input type="range" min={30000} max={250000} step={5000} aria-label="Monthly Retirement Expense" value={monthlyRetireExpenseRupees} onChange={(e) => setMonthlyRetireExpenseRupees(Number(e.target.value))} className="w-full accent-[#9B7CFF]" />
            </div>
          </div>
        </PanelCard>

        <PanelCard
          className="xl:col-span-8"
          title="Current vs Alternative Scenario Trajectory"
          subtitle="Illustrative corpus comparison (nominal INR)"
          action={
            <div className="flex flex-wrap gap-1">
              {[
                { id: 'sip_2k', label: '+₹2,000 SIP' },
                { id: 'house_2028', label: 'House in 2028' },
                { id: 'job_switch', label: 'Job Change' },
                { id: 'income_15', label: '+15% Income' },
              ].map((p) => (
                <button
                  key={p.id}
                  onClick={() => setSelectedPrompt(p.id as typeof selectedPrompt)}
                  className={`px-2.5 py-1 rounded-md text-[11px] font-medium ${
                    selectedPrompt === p.id ? 'bg-[#9B7CFF] text-white' : 'surface-elevated'
                  }`}
                >
                  {p.label}
                </button>
              ))}
            </div>
          }
        >
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={projection.rows}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.1)" />
                <XAxis dataKey="age" stroke="#64748B" fontSize={10} />
                <YAxis stroke="#64748B" fontSize={11} tickFormatter={(v) => `₹${(v / 10000000).toFixed(1)}Cr`} />
                <Tooltip formatter={(v) => `₹${Number(v).toLocaleString('en-IN')}`} contentStyle={{ backgroundColor: '#151B29', borderRadius: '10px', fontSize: '12px' }} />
                <Line type="monotone" dataKey="base" name="Current Scenario" stroke="#38D9FF" strokeWidth={2.5} dot={false} />
                <Line type="monotone" dataKey="alternative" name="Alternative What-If" stroke="#24D6A1" strokeWidth={2.5} strokeDasharray="5 5" dot={false} />
              </LineChart>
            </ResponsiveContainer>
          </div>

          <div className="mt-3 grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
            <div className="surface-elevated rounded-xl p-3">
              <div className="text-[10px] text-[var(--text-muted)]">Current Scenario Final</div>
              <div className="font-mono font-bold text-[#38D9FF]">{formatINR(projection.finalBase * 100, { compact: true })}</div>
            </div>
            <div className="surface-elevated rounded-xl p-3">
              <div className="text-[10px] text-[var(--text-muted)]">Alternative Scenario Final</div>
              <div className="font-mono font-bold text-[#24D6A1]">{formatINR(projection.finalAlt * 100, { compact: true })}</div>
            </div>
            <div className="surface-elevated rounded-xl p-3">
              <div className="text-[10px] text-[var(--text-muted)]">Delta Financial Impact</div>
              <div className="font-mono font-bold">
                {formatINR((projection.finalAlt - projection.finalBase) * 100, { compact: true, showSign: true })}
              </div>
            </div>
          </div>
        </PanelCard>
      </div>

      {/* Life Context Manager & Goal Conflict Resolution */}
      {(activeTab === 'events' || activeTab === 'retirement' || activeTab === 'whatif') && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-3 items-stretch">
          <PanelCard className="xl:col-span-6 flex flex-col h-full" title="Life Context Manager" subtitle="Select major life events to dynamically adjust scenario inputs">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {LIFE_EVENTS.map((ev) => {
                const active = selectedEvents.includes(ev.id);
                return (
                  <button
                    key={ev.id}
                    onClick={() => toggleEvent(ev.id)}
                    className={`text-left rounded-xl p-3 border transition-colors ${
                      active
                        ? 'bg-[#5378FF]/15 border-[#5378FF]/45'
                        : 'surface-elevated border-transparent hover:border-[var(--border-subtle)]'
                    }`}
                  >
                    <div className="flex items-center justify-between text-xs font-semibold">
                      <span>{ev.label}</span>
                      <StatusPill variant={active ? 'info' : 'neutral'}>{active ? 'Active' : 'Add'}</StatusPill>
                    </div>
                    <p className="text-[11px] text-[var(--text-secondary)] mt-1">{ev.note}</p>
                  </button>
                );
              })}
            </div>
          </PanelCard>

          <PanelCard className="xl:col-span-6 flex flex-col h-full" title="Goal Conflict Resolution" subtitle="Compare competing goals & AI-assisted trade-off guidance">
            <div className="space-y-2.5 mb-3">
              {goals
                .filter((g) => ['House', 'Education', 'Emergency'].includes(g.category))
                .map((g) => (
                  <div key={g.id} className="rounded-xl surface-elevated p-3 flex items-center justify-between text-xs">
                    <div>
                      <div className="font-semibold">{g.name}</div>
                      <div className="text-[11px] text-[var(--text-muted)]">
                        Target {g.targetDate} • Priority: <span className="uppercase">{g.priority}</span>
                      </div>
                    </div>
                    <div className="text-right font-mono">
                      <div>{formatINR(g.monthlyContributionPaise)}/mo</div>
                      <div className="text-[11px] text-[#38D9FF]">{formatINR(g.targetAmountPaise)}</div>
                    </div>
                  </div>
                ))}
            </div>
            <div className="rounded-xl bg-[#9B7CFF]/12 border border-[#9B7CFF]/35 p-3.5 text-xs space-y-1.5">
              <div className="flex items-center gap-1.5 font-semibold text-[#9B7CFF]">
                <GitCompare className="h-4 w-4" /> AI Trade-off Recommendation <Sparkles className="h-3.5 w-3.5" />
              </div>
              <p className="text-[var(--text-secondary)] leading-relaxed">
                Your 2028 Villa Down Payment (₹35,000/mo) and 2029 Higher Education Fund (₹20,000/mo) overlap in 2027–2028. Shifting ₹5,000/mo from Vehicle Upgrade into Education until mid-2029 avoids pulling from your Retirement SIP while keeping both primary goals on schedule.
              </p>
            </div>
          </PanelCard>
        </div>
      )}
    </div>
  );
}

export default function LifePlanningPage() {
  return (
    <Suspense fallback={<div className="p-6 text-xs text-[var(--text-secondary)]">Loading Retirement & Life Planning...</div>}>
      <LifePlanningContent />
    </Suspense>
  );
}

