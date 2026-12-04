'use client';

/** Sales and cash flow from the ledger, with the server's projection. */

import React, { useEffect, useState } from 'react';
import { PanelCard } from '@/components/shared/UIPrimitives';
import { formatINR } from '@/lib/format';
import { api } from '@/services/api/client';
import type { ServerForecast } from '@/services/live/types';
import { useFinNexusStore } from '@/store/useFinNexusStore';
import { useLiveStore } from '@/store/useLiveStore';
import { AmountBars, CashFlowChart, day } from './charts';

/** The calendar day in India, which is what the server groups by. */
const indianDay = (iso: string) => new Date(iso).toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });

export function LiveBusinessFlow() {
  const sales = useFinNexusStore((s) => s.sales);
  const cashflow = useLiveStore((s) => s.cashflow);
  const lastSeq = useLiveStore((s) => s.lastSeq);
  const [forecast, setForecast] = useState<ServerForecast | null>(null);

  useEffect(() => {
    let cancelled = false;
    const timer = setTimeout(() => {
      api<ServerForecast>('/forecast?account_id=acc_business_01&days=30')
        .then((result) => !cancelled && setForecast(result))
        .catch(() => {}); // the connection banner already says the server is away
    }, 300);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [lastSeq]);

  if (!cashflow) return null;

  const daily = cashflow.series.slice(-14).map(({ date }) => ({
    label: day(date),
    paise: sales.filter((s) => indianDay(s.date) === date).reduce((sum, s) => sum + s.totalAmountPaise, 0),
  }));
  const first = cashflow.series[0];
  const opening = first ? first.balance_paise - first.in_paise + first.out_paise : 0;
  const closing = forecast?.p50.at(-1);

  return (
    <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
      <PanelCard className="xl:col-span-6" title="Daily Sales" subtitle="Customer payments received, last 14 days">
        <div className="h-52">
          <AmountBars data={daily} />
        </div>
        <div className="mt-3 space-y-1.5">
          {sales.slice(0, 6).map((s) => (
            <div key={s.id} className="flex items-center justify-between gap-2 text-xs surface-elevated rounded-lg px-3 py-2">
              <span className="truncate">
                <span className="font-medium">{s.customerName}</span>
                <span className="text-[11px] text-[var(--text-muted)] ml-2">{day(indianDay(s.date))}</span>
              </span>
              <span className="font-mono font-semibold shrink-0">{formatINR(s.totalAmountPaise)}</span>
            </div>
          ))}
        </div>
      </PanelCard>

      <PanelCard
        className="xl:col-span-6"
        title="Business Cash Flow"
        subtitle={
          forecast?.shortage_date
            ? `Projected to fall below the safety floor around ${day(forecast.shortage_date)}`
            : 'Last 30 days and the next 30'
        }
      >
        <div className="h-64">
          <CashFlowChart
            history={cashflow.series}
            projection={forecast ? forecast.dates.map((date, i) => ({ date, paise: forecast.p50[i] })) : []}
            floorPaise={forecast?.floor_paise ?? 0}
          />
        </div>
        <div className="mt-3 grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
          {[
            { label: '30 days ago', value: formatINR(opening) },
            { label: 'Money in', value: formatINR(cashflow.money_in_paise) },
            { label: 'Money out', value: formatINR(cashflow.money_out_paise) },
            { label: 'Projected in 30 days', value: closing === undefined ? '…' : formatINR(closing) },
          ].map((tile) => (
            <div key={tile.label} className="surface-elevated rounded-lg p-2.5">
              <div className="text-[10px] text-[var(--text-muted)]">{tile.label}</div>
              <div className="font-mono font-semibold">{tile.value}</div>
            </div>
          ))}
        </div>
      </PanelCard>
    </div>
  );
}
