'use client';

/**
 * Charts for live data. Blue and orange are a pair checked for colour-blind
 * separation on both themes; projections are also dashed, so colour is never
 * the only difference.
 */

import React from 'react';
import {
  Area,
  Bar,
  BarChart,
  CartesianGrid,
  ComposedChart,
  Legend,
  Line,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { formatINR } from '@/lib/format';

export const BLUE = '#3987e5';
export const ORANGE = '#d95926';
const CRITICAL = '#FF5B70';

const GRID = 'rgba(148,163,184,0.14)';
const AXIS = { stroke: '#64748B', fontSize: 11, tickLine: false };
const TOOLTIP = {
  contentStyle: {
    backgroundColor: 'var(--surface-2)',
    border: '1px solid var(--border-subtle)',
    borderRadius: 10,
    fontSize: 12,
    color: 'var(--text-primary)',
  },
};
// The non-breaking space keeps an axis label such as "-₹4.00 L" on one line.
const money = (paise: number) => formatINR(paise, { compact: true }).replace(/\s/g, '\u00a0');
/** "2026-12-30" -> "30 Dec", without going through the browser's time zone. */
export const day = (iso: string) =>
  `${Number(iso.slice(8, 10))} ${['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][Number(iso.slice(5, 7)) - 1]}`;

const legendText = (value: string) => <span style={{ color: 'var(--text-secondary)', fontSize: 11 }}>{value}</span>;

function Floor({ paise }: { paise: number }) {
  if (!paise) return null;
  return (
    <ReferenceLine
      y={paise}
      stroke={CRITICAL}
      strokeDasharray="2 4"
      ifOverflow="extendDomain"
      label={{ value: `Safety floor ${money(paise)}`, position: 'insideBottomLeft', fill: 'var(--text-secondary)', fontSize: 10 }}
    />
  );
}

export function ForecastFan({
  dates,
  p10,
  p50,
  p90,
  floorPaise,
}: {
  dates: string[];
  p10: number[];
  p50: number[];
  p90: number[];
  floorPaise: number;
}) {
  const data = dates.map((date, i) => ({ date, range: [p10[i], p90[i]], median: p50[i] }));
  return (
    <ResponsiveContainer width="100%" height="100%">
      <ComposedChart data={data} margin={{ left: 8, right: 8, top: 4 }}>
        <CartesianGrid stroke={GRID} vertical={false} />
        <XAxis dataKey="date" tickFormatter={day} minTickGap={28} {...AXIS} />
        <YAxis tickFormatter={money} width={72} {...AXIS} />
        <Tooltip
          {...TOOLTIP}
          labelFormatter={(label) => day(String(label))}
          formatter={(value) =>
            Array.isArray(value) ? `${money(Number(value[0]))} to ${money(Number(value[1]))}` : money(Number(value))
          }
        />
        <Legend formatter={legendText} />
        <Area dataKey="range" name="8 in 10 outcomes" stroke="none" fill={BLUE} fillOpacity={0.2} isAnimationActive={false} />
        <Line dataKey="median" name="Middle outcome" stroke={BLUE} strokeWidth={2} dot={false} isAnimationActive={false} />
        <Floor paise={floorPaise} />
      </ComposedChart>
    </ResponsiveContainer>
  );
}

export function CashFlowChart({
  history,
  projection,
  floorPaise,
}: {
  history: { date: string; balance_paise: number }[];
  projection: { date: string; paise: number }[];
  floorPaise: number;
}) {
  const data = [
    ...history.map((p, i) => ({
      date: p.date,
      actual: p.balance_paise,
      // The last real day also starts the projection, so the two lines join.
      projected: i === history.length - 1 && projection.length ? p.balance_paise : undefined,
    })),
    ...projection.map((p) => ({ date: p.date, actual: undefined, projected: p.paise })),
  ];
  return (
    <ResponsiveContainer width="100%" height="100%">
      <ComposedChart data={data} margin={{ left: 8, right: 8, top: 4 }}>
        <CartesianGrid stroke={GRID} vertical={false} />
        <XAxis dataKey="date" tickFormatter={day} minTickGap={28} {...AXIS} />
        <YAxis tickFormatter={money} width={64} {...AXIS} />
        <Tooltip {...TOOLTIP} labelFormatter={(label) => day(String(label))} formatter={(v) => money(Number(v))} />
        <Legend formatter={legendText} />
        <Line dataKey="actual" name="Actual cash" stroke={BLUE} strokeWidth={2} dot={false} isAnimationActive={false} />
        <Line dataKey="projected" name="Projected (middle outcome)" stroke={ORANGE} strokeWidth={2} strokeDasharray="6 4" dot={false} isAnimationActive={false} />
        <Floor paise={floorPaise} />
      </ComposedChart>
    </ResponsiveContainer>
  );
}

/** One series of amounts, so no legend: the panel title names it. */
export function AmountBars({ data }: { data: { label: string; paise: number }[] }) {
  return (
    <ResponsiveContainer width="100%" height="100%">
      <BarChart data={data} margin={{ left: 8, right: 8, top: 4 }}>
        <CartesianGrid stroke={GRID} vertical={false} />
        <XAxis dataKey="label" minTickGap={4} {...AXIS} />
        <YAxis tickFormatter={money} width={56} {...AXIS} />
        <Tooltip {...TOOLTIP} cursor={{ fill: GRID }} formatter={(v) => [formatINR(Number(v)), 'Amount']} />
        <Bar dataKey="paise" fill={BLUE} radius={[4, 4, 0, 0]} maxBarSize={36} isAnimationActive={false} />
      </BarChart>
    </ResponsiveContainer>
  );
}
