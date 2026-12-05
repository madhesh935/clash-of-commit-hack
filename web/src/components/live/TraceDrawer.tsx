'use client';

/** A side panel showing which rules ran, on one payment or most recently. */

import React, { useEffect, useMemo, useRef } from 'react';
import { X } from 'lucide-react';
import { formatDateTime, formatINR } from '@/lib/format';
import { agentName } from '@/services/live/adapters';
import { findJourney, Journey, toJourneys } from '@/services/live/journeys';
import type { ServerEvent, Trace } from '@/services/live/types';
import { useLiveStore } from '@/store/useLiveStore';

export const EVENT_NAMES: Record<string, string> = {
  'txn.requested': 'Requested',
  'txn.categorized': 'Categorized',
  'txn.created': 'Posted to the ledger',
  'txn.failed': 'Declined',
  'approval.requested': 'Held for a parent',
  'approval.decided': 'Parent decided',
  'anomaly.flagged': 'Flagged for review',
};

export const openTrace = (id: string) => useLiveStore.setState({ drawer: id });

function Steps({ trace }: { trace: Trace }) {
  return (
    <div className="mt-1.5 space-y-1">
      <div className="text-[11px] text-[#38D9FF] font-medium">
        {agentName(trace.agent)} • confidence {Math.round(trace.confidence * 100)}%
      </div>
      {trace.steps.map((step, i) => (
        <div key={i} className="flex items-start justify-between gap-2 text-[11px]">
          <span className="min-w-0 break-words">
            <span className="text-[var(--text-muted)]">{step.rule.replaceAll('_', ' ')}: </span>
            {step.result}
          </span>
          <span className="font-mono text-[var(--text-muted)] shrink-0">{Math.round(step.score * 100)}%</span>
        </div>
      ))}
    </div>
  );
}

function Entry({ event, onOpen }: { event: ServerEvent; onOpen?: () => void }) {
  const { trace } = event.payload;
  return (
    <li className="rounded-xl surface-elevated p-3">
      <div className="flex items-baseline justify-between gap-2">
        <span className="font-semibold">{EVENT_NAMES[event.type] ?? event.type}</span>
        <span className="font-mono text-[10px] text-[var(--text-muted)] shrink-0">#{event.seq}</span>
      </div>
      <div className="text-[10px] text-[var(--text-muted)]">{formatDateTime(event.occurred_at)}</div>
      {trace && <Steps trace={trace} />}
      {onOpen && (
        <button onClick={onOpen} className="mt-1.5 text-[11px] text-[#38D9FF] hover:underline">
          Whole payment →
        </button>
      )}
    </li>
  );
}

function Payment({ journey }: { journey: Journey }) {
  return (
    <div className="rounded-xl surface-elevated p-3">
      <div className="font-semibold">{journey.merchant}</div>
      <div className="font-mono">{formatINR(journey.amountPaise)}</div>
      <div className="text-[10px] text-[var(--text-muted)] break-all">Idempotency key: {journey.key}</div>
    </div>
  );
}

function Panel({ id }: { id: string }) {
  const events = useLiveStore((s) => s.events);
  const close = useRef<HTMLButtonElement>(null);
  const journeys = useMemo(() => toJourneys(events), [events]);
  const journey = id === 'recent' ? undefined : findJourney(journeys, id);
  const list = id === 'recent' ? events.filter((e) => e.payload.trace).slice(-20).reverse() : (journey?.events ?? []);

  useEffect(() => {
    close.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && useLiveStore.setState({ drawer: null });
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      <div aria-hidden="true" className="absolute inset-0 bg-black/50" onClick={() => useLiveStore.setState({ drawer: null })} />
      <aside role="dialog" aria-modal="true" aria-label="Agent traces" className="relative w-full max-w-sm h-dvh overflow-y-auto bg-[var(--bg-secondary)] border-l border-[var(--border-subtle)] p-4 space-y-3 text-xs">
        <div className="flex items-start justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold">{id === 'recent' ? 'Agent traces' : 'How this payment was handled'}</h2>
            <p className="text-[11px] text-[var(--text-muted)]">
              {id === 'recent' ? 'The latest rules to run, newest first' : 'Every recorded step, in order'}
            </p>
          </div>
          <button ref={close} onClick={() => useLiveStore.setState({ drawer: null })} aria-label="Close traces" className="p-1 rounded-lg hover:bg-[var(--surface-2)]">
            <X className="h-4 w-4" />
          </button>
        </div>
        {journey && <Payment journey={journey} />}
        {list.length ? (
          <ul className="space-y-2">
            {list.map((event) => {
              const payment = id === 'recent' ? findJourney(journeys, event.event_id) : undefined;
              return <Entry key={event.seq} event={event} onOpen={payment && (() => openTrace(payment.id))} />;
            })}
          </ul>
        ) : (
          <p className="text-[var(--text-muted)]">
            {id === 'recent' ? 'No agent has run yet.' : 'This payment is part of the starting history, so it has no recorded steps.'}
          </p>
        )}
      </aside>
    </div>
  );
}

export function TraceDrawer() {
  const id = useLiveStore((s) => s.drawer);
  return id ? <Panel id={id} /> : null;
}
