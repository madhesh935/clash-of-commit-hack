'use client';

/** The money-flow panel: a 2D diagram, with an optional 3D "cash river" view. */

import React, { useMemo, useState } from 'react';
import dynamic from 'next/dynamic';
import { PanelCard } from '@/components/shared/UIPrimitives';
import { formatINR } from '@/lib/format';
import { Flow, FlowNode, MoneyFlow, moneyFlow } from '@/services/live/flow';
import { useFinNexusStore } from '@/store/useFinNexusStore';
import { BLUE, ORANGE } from './charts';

// three.js is large and needs a browser, so it is fetched only when asked for.
const CashRiver3D = dynamic(() => import('@/components/visualization/CashRiver3D'), {
  ssr: false,
  loading: () => <p className="h-[340px] grid place-items-center text-xs text-[var(--text-muted)]">Loading the 3D view…</p>,
});

const DAYS = 30;
const WIDTH = 880;
const NODE = 12;
const COLUMNS = [150, 440, 718];

function hasWebGL() {
  try {
    const canvas = document.createElement('canvas');
    return Boolean(canvas.getContext('webgl2') || canvas.getContext('webgl'));
  } catch {
    return false;
  }
}

interface Placed extends FlowNode {
  x: number;
  y: number;
  h: number;
  column: number;
}

function layout(flow: MoneyFlow) {
  const columns = [flow.sources, flow.accounts, flow.uses];
  const largest = Math.max(1, ...columns.map((nodes) => nodes.reduce((s, n) => s + n.paise, 0)));
  const scale = 240 / largest;
  const placed = new Map<string, Placed>();
  let height = 0;
  columns.forEach((nodes, column) => {
    let y = 26;
    nodes.forEach((node) => {
      const h = Math.max(3, node.paise * scale);
      const slot = Math.max(h, 30); // room for two lines of text
      placed.set(node.id, { ...node, column, x: COLUMNS[column], y: y + (slot - h) / 2, h });
      y += slot + 8;
    });
    height = Math.max(height, y);
  });
  // Each ribbon takes its own slice of the node it leaves and of the node it enters.
  const used = new Map<string, number>();
  const slice = (id: string, side: 'in' | 'out', h: number) => {
    const offset = used.get(`${id}:${side}`) ?? 0;
    used.set(`${id}:${side}`, offset + h);
    return offset;
  };
  const ribbons = [...flow.flows]
    .sort((a, b) => placed.get(a.source)!.y - placed.get(b.source)!.y || placed.get(a.target)!.y - placed.get(b.target)!.y)
    .map((f) => {
      const from = placed.get(f.source)!;
      const to = placed.get(f.target)!;
      const thickness = f.paise * scale;
      const y1 = from.y + slice(from.id, 'out', thickness);
      const y2 = to.y + slice(to.id, 'in', thickness);
      const x1 = from.x + NODE;
      const x2 = to.x;
      const mid = (x1 + x2) / 2;
      const h = Math.max(1, thickness);
      return {
        flow: f,
        d: `M${x1},${y1} C${mid},${y1} ${mid},${y2} ${x2},${y2} L${x2},${y2 + h} C${mid},${y2 + h} ${mid},${y1 + h} ${x1},${y1 + h} Z`,
      };
    });
  return { nodes: [...placed.values()], ribbons, height };
}

function Diagram({ flow }: { flow: MoneyFlow }) {
  const [active, setActive] = useState<string | null>(null);
  const { nodes, ribbons, height } = useMemo(() => layout(flow), [flow]);
  const node = nodes.find((n) => n.id === active);
  const touching = (f: Flow) => !active || f.source === active || f.target === active;
  const examples = node
    ? flow.flows
        .filter(touching)
        .flatMap((f) => f.examples)
        .sort((a, b) => b.amountPaise - a.amountPaise)
        .slice(0, 3)
    : [];

  return (
    <div>
      <div className="overflow-x-auto">
        <svg viewBox={`0 0 ${WIDTH} ${height}`} className="w-full min-w-[640px]" role="img" aria-label="Money flow from income through accounts to spending">
          {['Money in', 'Accounts', 'Money out'].map((title, i) => (
            <text key={title} x={i === 0 ? COLUMNS[0] + NODE : COLUMNS[i]} textAnchor={i === 0 ? 'end' : 'start'} y={14} fill="var(--text-muted)" fontSize="10" fontWeight="600">
              {title}
            </text>
          ))}
          {ribbons.map(({ flow: f, d }) => (
            <path key={`${f.source}>${f.target}`} d={d} fill={f.direction === 'in' ? BLUE : ORANGE} fillOpacity={touching(f) ? 0.38 : 0.08} />
          ))}
          {nodes.map((n) => {
            const left = n.column === 0;
            const x = left ? n.x - 8 : n.x + NODE + 8;
            return (
              <g key={n.id} tabIndex={0} onMouseEnter={() => setActive(n.id)} onMouseLeave={() => setActive(null)} onFocus={() => setActive(n.id)} onBlur={() => setActive(null)} className="cursor-pointer outline-none">
                <rect x={n.x} y={n.y} width={NODE} height={n.h} rx={Math.min(4, n.h / 2)} fill={active === n.id ? 'var(--text-primary)' : 'var(--text-muted)'} />
                {/* A wider invisible target than the thin bar. */}
                <rect x={left ? n.x - 130 : n.x} y={n.y + n.h / 2 - 15} width={142} height={30} fill="transparent" />
                <text x={x} y={n.y + n.h / 2 - 2} textAnchor={left ? 'end' : 'start'} fill="var(--text-primary)" fontSize="11" fontWeight="600">
                  {n.label}
                </text>
                <text x={x} y={n.y + n.h / 2 + 11} textAnchor={left ? 'end' : 'start'} fill="var(--text-secondary)" fontSize="10">
                  {formatINR(n.paise, { compact: true })}
                </text>
              </g>
            );
          })}
        </svg>
      </div>
      <div className="mt-2 min-h-[40px] rounded-xl surface-elevated px-3.5 py-2.5 text-xs text-[var(--text-secondary)]">
        {node ? (
          <>
            <span className="font-semibold text-[var(--text-primary)]">{node.label}</span> {formatINR(node.paise)}
            {examples.length > 0 && <> • Largest: {examples.map((t) => `${t.merchant} ${formatINR(t.amountPaise)}`).join(', ')}</>}
          </>
        ) : (
          'Hover or tab to a bar to see the largest payments behind it.'
        )}
      </div>
    </div>
  );
}

export function LiveMoneyFlow({ accountIds }: { accountIds: string[] }) {
  const transactions = useFinNexusStore((s) => s.transactions);
  const [now] = useState(() => Date.now());
  const [view, setView] = useState<'2d' | '3d' | 'no-webgl'>('2d');
  const flow = useMemo(() => moneyFlow(transactions, accountIds, now - DAYS * 86_400_000), [transactions, accountIds, now]);
  const label = (id: string) =>
    [...flow.sources, ...flow.accounts, ...flow.uses].find((n) => n.id === id)?.label ?? id;

  const toggle = (
    <div className="flex rounded-lg surface-elevated p-0.5 text-[11px] font-medium" role="group" aria-label="View">
      {(['2d', '3d'] as const).map((v) => (
        <button
          key={v}
          onClick={() => setView(v === '3d' && !hasWebGL() ? 'no-webgl' : v)}
          aria-pressed={view === v}
          className={`px-2.5 py-1 rounded-md ${view === v ? 'bg-[#5378FF] text-white' : 'text-[var(--text-secondary)]'}`}
        >
          {v === '2d' ? 'Diagram' : '3D river'}
        </button>
      ))}
    </div>
  );

  return (
    <PanelCard
      title="Money Flow"
      subtitle={`Last ${DAYS} days from the ledger: ${formatINR(flow.totalInPaise)} in, ${formatINR(flow.totalOutPaise)} out${flow.transfersPaise ? `. ${formatINR(flow.transfersPaise)} moved between your own accounts is not drawn` : ''}`}
      action={toggle}
    >
      <div className="flex gap-4 mb-2 text-[11px] text-[var(--text-secondary)]">
        {[
          { color: BLUE, text: 'Money in' },
          { color: ORANGE, text: 'Money out' },
        ].map((item) => (
          <span key={item.text} className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-sm" style={{ backgroundColor: item.color }} /> {item.text}
          </span>
        ))}
      </div>

      {!flow.flows.length ? (
        <p className="py-8 text-center text-xs text-[var(--text-muted)]">No money has moved in these accounts in the last {DAYS} days.</p>
      ) : view === '3d' ? (
        <CashRiver3D flow={flow} onUnavailable={() => setView('no-webgl')} />
      ) : (
        <>
          {view === 'no-webgl' && <p role="status" className="mb-2 text-[11px] text-[#FFB547]">3D is not available in this browser, so the diagram is shown.</p>}
          <Diagram flow={flow} />
        </>
      )}

      <details className="mt-2 rounded-lg surface-elevated px-3 py-2 text-xs">
        <summary className="cursor-pointer font-medium">Show as a table</summary>
        <table className="w-full mt-2">
          <thead className="text-left text-[var(--text-muted)]">
            <tr>
              <th className="py-1 font-medium">From</th>
              <th className="font-medium">To</th>
              <th className="font-medium text-right">Amount</th>
            </tr>
          </thead>
          <tbody>
            {[...flow.flows]
              .sort((a, b) => b.paise - a.paise)
              .map((f) => (
                <tr key={`${f.source}>${f.target}`} className="border-t border-[var(--border-subtle)]">
                  <td className="py-1">{label(f.source)}</td>
                  <td>{label(f.target)}</td>
                  <td className="text-right font-mono">{formatINR(f.paise)}</td>
                </tr>
              ))}
          </tbody>
        </table>
      </details>
    </PanelCard>
  );
}
