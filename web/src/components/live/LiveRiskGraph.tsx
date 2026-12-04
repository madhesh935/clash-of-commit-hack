'use client';

/** How the selected alert's payments connect, drawn from the real records. */

import React from 'react';
import { formatINR } from '@/lib/format';
import { useFinNexusStore } from '@/store/useFinNexusStore';
import type { AnomalyAlert, Transaction } from '@/types';

const time = (iso: string) =>
  new Date(iso).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Kolkata' });

const short = (text: string, length: number) => (text.length > length ? `${text.slice(0, length - 1)}…` : text);

const MAX_PAYMENTS = 5;
const ROW = 62;

function relatedPayments(alert: AnomalyAlert, transactions: Transaction[]) {
  const mine = transactions.filter((t) => t.accountId === alert.accountId);
  const found = alert.relatedTransactionIds
    .map((id) => mine.find((t) => t.id === `${id}:${alert.accountId}`))
    .filter((t): t is Transaction => Boolean(t));
  // A burst is about the payments around the flagged one, so show those too.
  if (alert.detectionType === 'velocity_spike' && found[0]) {
    const at = Date.parse(found[0].date);
    found.push(
      ...mine.filter(
        (t) => t.merchant === found[0].merchant && !found.includes(t) && Math.abs(Date.parse(t.date) - at) <= 120_000
      )
    );
  }
  return found.slice(0, MAX_PAYMENTS).sort((a, b) => a.date.localeCompare(b.date));
}

export function LiveRiskGraph({ alert }: { alert: AnomalyAlert | null }) {
  const accounts = useFinNexusStore((s) => s.accounts);
  const transactions = useFinNexusStore((s) => s.transactions);
  if (!alert) return <p className="text-xs text-[var(--text-muted)]">No alert selected.</p>;

  const payments = relatedPayments(alert, transactions);
  if (!payments.length) {
    return <p className="text-xs text-[var(--text-muted)]">The payments for this alert are older than the loaded history.</p>;
  }

  const account = accounts.find((a) => a.id === alert.accountId);
  const flaggedId = `${alert.relatedTransactionIds[0]}:${alert.accountId}`;
  const height = Math.max(140, payments.length * ROW + 20);
  const middle = height / 2;
  const top = middle - (payments.length * ROW) / 2 + 8;
  const gapMinutes = Math.round(
    (Date.parse(payments[payments.length - 1].date) - Date.parse(payments[0].date)) / 60_000
  );

  const box = (x: number, y: number, width: number, stroke: string, title: string, detail: string) => (
    <g>
      <rect x={x} y={y} width={width} height={46} rx={10} fill="var(--surface-2)" stroke={stroke} strokeWidth={1.5} />
      <text x={x + 14} y={y + 20} fill="var(--text-primary)" fontSize="11" fontWeight="600">
        {title}
      </text>
      <text x={x + 14} y={y + 36} fill="var(--text-secondary)" fontSize="10">
        {detail}
      </text>
    </g>
  );

  return (
    <div className="overflow-x-auto">
      <svg viewBox={`0 0 760 ${height}`} className="w-full min-w-[560px]" role="img" aria-label={`Payments to ${alert.merchant} linked to this alert`}>
        {payments.map((p, i) => {
          const y = top + i * ROW + 23;
          const flagged = p.id === flaggedId;
          return (
            <g key={p.id} stroke={flagged ? '#FF5B70' : '#FFB547'} strokeWidth="1.6" strokeDasharray={flagged ? undefined : '4 4'}>
              <line x1="200" y1={middle} x2="270" y2={y} />
              <line x1="500" y1={y} x2="560" y2={middle} />
            </g>
          );
        })}
        {box(20, middle - 23, 180, '#38D9FF', short(account?.name ?? alert.accountId, 24), 'Account')}
        {payments.map((p, i) => {
          const flagged = p.id === flaggedId;
          return (
            <g key={p.id}>
              {box(270, top + i * ROW, 230, flagged ? '#FF5B70' : '#FFB547', `${formatINR(p.amountPaise)} at ${time(p.date)}`, flagged ? `Flagged • score ${alert.riskScore}/100` : 'Compared against')}
            </g>
          );
        })}
        {box(560, middle - 23, 190, '#9B7CFF', short(alert.merchant, 26), payments.length > 1 ? `${payments.length} payments, ${gapMinutes} min apart` : 'Merchant')}
      </svg>
    </div>
  );
}
