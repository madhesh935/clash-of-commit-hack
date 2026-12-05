'use client';

import React, { useMemo, useState } from 'react';
import { scaleLinear } from 'd3';
import { formatINR } from '@/lib/format';

export function SpendingHeatmapD3() {
  const [hovered, setHovered] = useState<{ day: string; slot: string; amountPaise: number } | null>(null);

  const cells = useMemo(() => {
    const days = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
    const slots = ['Morning', 'Afternoon', 'Evening', 'Night'];
    const seedValues = [
      [42000, 118000, 185000, 65000],
      [35000, 94000, 142000, 48000],
      [62000, 155000, 128000, 52000],
      [48000, 88000, 198000, 79000],
      [74000, 132000, 289000, 145000],
      [112000, 265000, 342000, 120000],
      [96000, 210000, 248000, 64000],
    ];
    const items: { day: string; slot: string; row: number; col: number; amountPaise: number }[] = [];
    days.forEach((day, r) => {
      slots.forEach((slot, c) => {
        items.push({ day, slot, row: r, col: c, amountPaise: seedValues[r][c] });
      });
    });
    return items;
  }, []);

  const colorScale = useMemo(
    () =>
      scaleLinear<string>()
        .domain([30000, 180000, 350000])
        .range(['#1B2333', '#5378FF', '#38D9FF']),
    []
  );

  return (
    <div>
      <div className="overflow-x-auto">
        <svg role="img" aria-label="Spending heatmap by day of week and time of day" viewBox="0 0 420 185" className="w-full max-w-md h-44">
          {['Morning', 'Afternoon', 'Evening', 'Night'].map((slot, c) => (
            <text key={slot} x={72 + c * 82} y={14} fill="#64748B" fontSize="10" fontWeight="600">
              {slot}
            </text>
          ))}
          {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((d, r) => (
            <text key={d} x={10} y={38 + r * 21} fill="#94A3B8" fontSize="10">
              {d}
            </text>
          ))}
          {cells.map((cell) => (
            <rect
              key={`${cell.day}-${cell.slot}`}
              x={64 + cell.col * 82}
              y={24 + cell.row * 21}
              width={72}
              height={16}
              rx={4}
              fill={colorScale(cell.amountPaise)}
              className="cursor-pointer transition-opacity hover:opacity-80"
              onMouseEnter={() => setHovered(cell)}
              onMouseLeave={() => setHovered(null)}
            />
          ))}
        </svg>
      </div>
      <div className="mt-1 text-[11px] text-[var(--text-secondary)] h-4">
        {hovered
          ? `${hovered.day} • ${hovered.slot}: ${formatINR(hovered.amountPaise)} spend intensity`
          : 'Hover cells to inspect day-of-week & time-window spending intensity (D3 scale).'}
      </div>
    </div>
  );
}
