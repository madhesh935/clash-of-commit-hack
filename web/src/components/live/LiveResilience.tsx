'use client';

/** Break a payment on purpose, finish it, and prove the books still add up. */

import React, { useMemo, useState } from 'react';
import { PanelCard, StatusPill } from '@/components/shared/UIPrimitives';
import { formatDateTime, formatINR } from '@/lib/format';
import { api, ApiError } from '@/services/api/client';
import { newKey } from '@/services/live/actions';
import { Journey, sameRequest, toJourneys } from '@/services/live/journeys';
import { scheduleRefresh } from '@/services/live/sync';
import type { PaymentResult } from '@/services/live/types';
import { useFinNexusStore } from '@/store/useFinNexusStore';
import { useLiveStore } from '@/store/useLiveStore';
import { openTrace } from './TraceDrawer';

interface Replay {
  events_replayed: number;
  balances_match: boolean;
  balances: Record<string, number>;
  mismatches: Record<string, { replayed: number; ledger: number }>;
}

const ACCOUNTS = ['acc_personal_01', 'acc_parent_01', 'acc_business_01'];
const primary = 'px-3 py-1.5 rounded-lg bg-[#38D9FF] text-[#080B12] text-xs font-semibold disabled:opacity-50';
const secondary = 'px-3 py-1.5 rounded-lg surface-elevated text-xs font-medium hover:text-[#38D9FF] disabled:opacity-50';

const message = (error: unknown) => (error instanceof Error ? error.message : String(error));

function Step({ text, tone }: { text: string; tone: 'done' | 'bad' | 'waiting' }) {
  const color = { done: '#24D6A1', bad: '#FF5B70', waiting: '#FFB547' }[tone];
  return (
    <li className="inline-flex items-center gap-1.5 rounded-full surface-card px-2.5 py-1 text-[11px]">
      <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: color }} />
      {text}
    </li>
  );
}

function steps(j: Journey) {
  const has = (type: string) => j.events.some((e) => e.type === type);
  const list: { text: string; tone: 'done' | 'bad' | 'waiting' }[] = [{ text: 'Requested', tone: 'done' }];
  if (has('txn.categorized')) list.push({ text: 'Categorized', tone: 'done' });
  if (has('approval.requested')) list.push({ text: 'Held for a parent', tone: 'waiting' });
  if (j.recovery || j.state === 'unfinished') list.push({ text: 'Interrupted: no money moved', tone: 'bad' });
  if (j.recovery) list.push({ text: j.recovery === 'restart' ? 'Finished after restart' : 'Finished by retry', tone: 'done' });
  if (j.state === 'unfinished') list.push({ text: 'Waiting to finish', tone: 'waiting' });
  if (j.state === 'posted') list.push({ text: 'Posted', tone: 'done' });
  if (j.state === 'failed') list.push({ text: 'Declined', tone: 'bad' });
  if (has('anomaly.flagged')) list.push({ text: 'Flagged for review', tone: 'waiting' });
  return list;
}

export function LiveResilience() {
  const accounts = useFinNexusStore((s) => s.accounts);
  const transactions = useFinNexusStore((s) => s.transactions);
  const events = useLiveStore((s) => s.events);
  const [accountId, setAccountId] = useState('acc_personal_01');
  const [rupees, setRupees] = useState('777');
  const [busy, setBusy] = useState(false);
  const [log, setLog] = useState<{ id: number; text: string }[]>([]);
  const [replay, setReplay] = useState<Replay | null>(null);

  const journeys = useMemo(() => toJourneys(events), [events]);
  // Payments that were broken or recovered stay on top; they are the point here.
  const shown = useMemo(() => {
    const notable = journeys.filter((j) => j.recovery || j.state === 'unfinished');
    return [...notable, ...journeys.filter((j) => !notable.includes(j))].slice(0, 8);
  }, [journeys]);

  const account = accounts.find((a) => a.id === accountId);
  const amountPaise = Math.round(Number(rupees) * 100);
  const valid = Number.isSafeInteger(amountPaise) && amountPaise > 0;

  // Each time this payment is on the ledger for its own account.
  const charges = (j: Journey) =>
    transactions.filter(
      (t) => t.idempotencyKey === j.id && t.accountId === j.accountId && (t.status === 'completed' || t.status === 'flagged')
    ).length;

  const note = (text: string) => setLog((l) => [{ id: (l[0]?.id ?? 0) + 1, text }, ...l].slice(0, 6));

  const run = async (work: () => Promise<void>) => {
    setBusy(true);
    try {
      await work();
    } catch (error) {
      note(`Request failed: ${message(error)}`);
    } finally {
      scheduleRefresh();
      setBusy(false);
    }
  };

  const body = () => ({
    idempotency_key: newKey(),
    account_id: accountId,
    amount_paise: amountPaise,
    merchant: 'City Cafe',
    description: 'resilience drill',
  });
  const post = (request: object) => api<PaymentResult>('/transactions', { body: request });

  const failPartWay = () =>
    run(async () => {
      await api('/demo/payment-failure', { method: 'POST' });
      try {
        const result = await post(body());
        note(`The payment finished normally (${result.status}); another payment took the armed failure.`);
      } catch (error) {
        if (!(error instanceof ApiError && error.status === 503)) throw error;
        note(`Server stopped part-way through ${formatINR(amountPaise)}. The request is saved and no money moved. Retry it below.`);
      }
    });

  const sendTwice = () =>
    run(async () => {
      const request = body();
      const [a, b] = await Promise.all([post(request), post(request)]);
      note(
        a.request_event_id === b.request_event_id
          ? `Sent ${formatINR(amountPaise)} twice with one key: one payment, ${a.status}.`
          : 'Sent twice with one key and got two payments. This should never happen.'
      );
    });

  const again = (j: Journey) =>
    run(async () => {
      const finished = j.state !== 'unfinished';
      const result = await post(sameRequest(j));
      note(
        result.request_event_id !== j.id
          ? `${j.merchant}: the server created a second payment. This should never happen.`
          : finished
            ? `${j.merchant}: sent again, got the first result back (${result.status}). Not charged again.`
            : `${j.merchant}: retried with the same key, now ${result.status}.`
      );
    });

  const check = () =>
    run(async () => {
      setReplay(await api<Replay>('/demo/replay', { method: 'POST' }));
    });

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl sm:text-2xl font-bold tracking-tight">Resilience: Fail, Recover, Replay</h1>
        <p className="text-xs sm:text-sm text-[var(--text-secondary)]">
          Interrupt a real sandbox payment, finish it without paying twice, then rebuild every balance from the event log
        </p>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
        <PanelCard className="xl:col-span-7" title="Break a Payment" subtitle="These move sandbox money">
          <div className="flex flex-wrap items-end gap-3 text-xs">
            <label className="block">
              <span className="block text-[var(--text-secondary)] mb-1">Pay from</span>
              <select value={accountId} onChange={(e) => setAccountId(e.target.value)} name="from" className="rounded-lg surface-elevated px-3 py-1.5">
                {ACCOUNTS.map((id) => (
                  <option key={id} value={id}>
                    {accounts.find((a) => a.id === id)?.name ?? id}
                  </option>
                ))}
              </select>
            </label>
            <label className="block">
              <span className="block text-[var(--text-secondary)] mb-1">Amount (₹)</span>
              <input value={rupees} onChange={(e) => setRupees(e.target.value)} name="rupees" type="number" min="1" className="w-28 rounded-lg surface-elevated px-3 py-1.5" />
            </label>
            <div>
              <span className="block text-[var(--text-secondary)] mb-1">Balance now</span>
              <span data-testid="balance" className="block py-1.5 font-mono font-semibold">
                {formatINR(account?.balancePaise ?? 0)}
              </span>
            </div>
          </div>
          <div className="mt-3 flex flex-wrap gap-2">
            <button onClick={failPartWay} disabled={busy || !valid} className={primary}>
              Pay, but fail part-way
            </button>
            <button onClick={sendTwice} disabled={busy || !valid} className={secondary}>
              Send twice at once
            </button>
          </div>
          <ul aria-live="polite" className="mt-3 space-y-1.5">
            {log.map((entry) => (
              <li key={entry.id} className="rounded-lg surface-elevated px-3 py-2 text-xs">
                {entry.text}
              </li>
            ))}
          </ul>
          <p className="mt-3 text-[11px] text-[var(--text-muted)]">
            A restart works too: fail a payment, stop the backend, start it again, and it finishes the payment while starting up.
          </p>
        </PanelCard>

        <PanelCard className="xl:col-span-5" title="Replay the Ledger" subtitle="Adds up every event again and compares the result with the stored balances">
          <button onClick={check} disabled={busy} className={primary}>
            Replay and compare
          </button>
          {replay && (
            <div className="mt-3 space-y-2 text-xs">
              <StatusPill variant={replay.balances_match ? 'success' : 'danger'}>
                {replay.balances_match ? 'Balances match' : 'Mismatch found'}
              </StatusPill>
              <p className="text-[var(--text-secondary)]">{replay.events_replayed} events replayed.</p>
              <table className="w-full">
                <thead className="text-left text-[var(--text-muted)]">
                  <tr>
                    <th className="py-1 font-medium">Account</th>
                    <th className="font-medium text-right">From replay</th>
                    <th className="font-medium text-right">Stored</th>
                  </tr>
                </thead>
                <tbody>
                  {accounts.map((a) => (
                    <tr key={a.id} className="border-t border-[var(--border-subtle)]">
                      <td className="py-1">{a.name}</td>
                      <td className="text-right font-mono">{formatINR(replay.balances[a.id] ?? 0)}</td>
                      {/* The ledger at the moment of the replay, not this screen's copy, which may be a step behind. */}
                      <td className="text-right font-mono">{formatINR(replay.mismatches[a.id]?.ledger ?? replay.balances[a.id] ?? 0)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </PanelCard>
      </div>

      <PanelCard title="Payment Journeys" subtitle="Rebuilt from the event log; interrupted and recovered payments first">
        {!shown.length && <p className="text-xs text-[var(--text-muted)]">No payments since the data was loaded. Send one above.</p>}
        <div className="space-y-2.5">
          {shown.map((j) => (
            <article key={j.id} data-testid="journey" className="rounded-xl surface-elevated p-3 space-y-2 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <span className="font-semibold">{j.merchant}</span>
                  <span className="mx-1.5 font-mono">{formatINR(j.amountPaise)}</span>
                  <span className="text-[11px] text-[var(--text-muted)]">
                    {accounts.find((a) => a.id === j.accountId)?.name} • {formatDateTime(j.requestedAt)}
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-[11px] text-[var(--text-muted)]">On the ledger: {charges(j)}×</span>
                  <button onClick={() => openTrace(j.id)} className={secondary}>
                    View trace
                  </button>
                  <button onClick={() => again(j)} disabled={busy} className={j.state === 'unfinished' ? primary : secondary}>
                    {j.state === 'unfinished' ? 'Retry same request' : 'Send same request again'}
                  </button>
                </div>
              </div>
              <ol className="flex flex-wrap gap-1.5">
                {steps(j).map((step) => (
                  <Step key={step.text} {...step} />
                ))}
              </ol>
            </article>
          ))}
        </div>
      </PanelCard>
    </div>
  );
}
