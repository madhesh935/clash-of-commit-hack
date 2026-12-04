'use client';

import React from 'react';
import { LiveResilience } from '@/components/live/LiveResilience';
import { PanelCard, StatusPill } from '@/components/shared/UIPrimitives';
import { formatDateTime, formatINR } from '@/lib/format';
import { LIVE } from '@/services/api/client';
import { useFinNexusStore } from '@/store/useFinNexusStore';

const SCENARIOS = [
  { id: 'success', label: 'Normal payment' },
  { id: 'failed', label: 'Gateway failure' },
  { id: 'duplicate', label: 'Duplicate retry' },
  { id: 'interruption', label: 'Server restart' },
  { id: 'replay', label: 'Ledger replay' },
] as const;

/** The stage backup: scripted timelines with no backend, labelled as such. */
function SampleResilience() {
  const events = useFinNexusStore((s) => s.reliabilityEvents);
  const runScenario = useFinNexusStore((s) => s.runReliabilityScenario);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight">Resilience: Fail, Recover, Replay</h1>
          <p className="text-xs sm:text-sm text-[var(--text-secondary)]">How a payment is kept accurate through failures</p>
        </div>
        <StatusPill variant="warning">Simulated: not connected to the backend</StatusPill>
      </div>
      <PanelCard title="Scenarios">
        <div className="flex flex-wrap gap-2">
          {SCENARIOS.map((s) => (
            <button key={s.id} onClick={() => runScenario(s.id)} className="px-3 py-1.5 rounded-lg surface-elevated text-xs font-medium hover:text-[#38D9FF]">
              {s.label}
            </button>
          ))}
        </div>
      </PanelCard>
      <PanelCard title="Timeline" subtitle="Newest first">
        <div className="space-y-2">
          {events.map((e) => (
            <div key={e.id} className="rounded-xl surface-elevated px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex flex-wrap items-center gap-2.5 min-w-0">
                <StatusPill variant={e.isHealed ? 'success' : 'neutral'}>{e.stage.replaceAll('_', ' ').toLowerCase()}</StatusPill>
                <span className="font-semibold">{e.merchant}</span>
                {e.amountPaise > 0 && <span className="font-mono">{formatINR(e.amountPaise)}</span>}
                <span className="text-[var(--text-secondary)]">{e.detail}</span>
              </div>
              <span className="font-mono text-[11px] text-[var(--text-muted)]">{formatDateTime(e.timestamp)}</span>
            </div>
          ))}
        </div>
      </PanelCard>
    </div>
  );
}

export default function ResiliencePage() {
  return LIVE ? <LiveResilience /> : <SampleResilience />;
}
