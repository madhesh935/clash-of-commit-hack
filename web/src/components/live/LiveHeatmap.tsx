'use client';

/** When money gets spent, by weekday and time of day in India. */

import React, { useMemo, useState } from 'react';
import { formatINR } from '@/lib/format';
import type { Transaction } from '@/types';
import { BLUE } from './charts';

const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const SLOTS = [
  { name: 'Morning', range: '5 am to 12 pm', from: 5 },
  { name: 'Afternoon', range: '12 to 5 pm', from: 12 },
  { name: 'Evening', range: '5 to 9 pm', from: 17 },
  { name: 'Night', range: '9 pm to 5 am', from: 21 },
];
const WINDOW = 90;
const IST = 330 * 60_000;

/** Spending is money that left for the outside world, not a move between your accounts. */
function grid(transactions: Transaction[], since: number) {
  const cells = DAYS.map(() => SLOTS.map(() => ({ paise: 0, count: 0 })));
  for (const t of transactions) {
    if (t.type !== 'debit' || Date.parse(t.date) < since) continue;
    if (t.counterpartyAccountId && t.counterpartyAccountId !== 'ext_world') continue;
    const at = new Date(Date.parse(t.date) + IST); // its UTC fields now read as India time
    const hour = at.getUTCHours();
    const slot = hour >= 21 || hour < 5 ? 3 : hour >= 17 ? 2 : hour >= 12 ? 1 : 0;
    const cell = cells[(at.getUTCDay() + 6) % 7][slot];
    cell.paise += t.amountPaise;
    cell.count += 1;
  }
  return cells;
}

export function LiveHeatmap({ transactions }: { transactions: Transaction[] }) {
  const [now] = useState(() => Date.now());
  const cells = useMemo(() => grid(transactions, now - WINDOW * 86_400_000), [transactions, now]);
  const [active, setActive] = useState<[number, number] | null>(null);
  const largest = Math.max(1, ...cells.flat().map((c) => c.paise));
  const shown = active && cells[active[0]][active[1]];

  return (
    <div>
      <svg viewBox="0 0 420 190" className="w-full max-w-md" role="img" aria-label={`Spending by weekday and time of day, last ${WINDOW} days`}>
        {SLOTS.map((slot, c) => (
          <text key={slot.name} x={72 + c * 82} y={14} fill="var(--text-muted)" fontSize="10" fontWeight="600">
            {slot.name}
          </text>
        ))}
        {DAYS.map((name, r) => (
          <text key={name} x={10} y={36 + r * 22} fill="var(--text-secondary)" fontSize="10">
            {name}
          </text>
        ))}
        {cells.map((row, r) =>
          row.map((cell, c) => (
            <rect
              key={`${r}-${c}`}
              x={64 + c * 82}
              y={23 + r * 22}
              width={80}
              height={20}
              rx={4}
              tabIndex={0}
              aria-label={`${DAYS[r]} ${SLOTS[c].name}: ${formatINR(cell.paise)}`}
              fill={cell.paise ? BLUE : 'var(--surface-3)'}
              // The square root keeps small amounts visible next to one large bill.
              fillOpacity={cell.paise ? 0.18 + 0.82 * Math.sqrt(cell.paise / largest) : 0.5}
              stroke={active?.[0] === r && active[1] === c ? 'var(--text-primary)' : 'none'}
              onMouseEnter={() => setActive([r, c])}
              onMouseLeave={() => setActive(null)}
              onFocus={() => setActive([r, c])}
              onBlur={() => setActive(null)}
            />
          ))
        )}
      </svg>
      <div className="mt-1 text-[11px] text-[var(--text-secondary)] min-h-4">
        {active && shown
          ? `${DAYS[active[0]]}, ${SLOTS[active[1]].range}: ${formatINR(shown.paise)} in ${shown.count} ${shown.count === 1 ? 'payment' : 'payments'}`
          : `Last ${WINDOW} days. Stronger colour means more spent; hover a cell for the amount.`}
      </div>
      <details className="mt-1 text-[11px]">
        <summary className="cursor-pointer text-[var(--text-muted)]">Show as a table</summary>
        <table className="w-full mt-1 text-right font-mono">
          <thead className="text-[var(--text-muted)]">
            <tr>
              <th className="text-left font-medium">Day</th>
              {SLOTS.map((s) => (
                <th key={s.name} className="font-medium">
                  {s.name}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {cells.map((row, r) => (
              <tr key={DAYS[r]}>
                <td className="text-left">{DAYS[r]}</td>
                {row.map((cell, c) => (
                  <td key={c}>{formatINR(cell.paise, { compact: true })}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </div>
  );
}
