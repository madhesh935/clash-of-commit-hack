'use client';

import React from 'react';
import { Bot, RotateCcw, SkipForward, Play, Pause, WifiOff } from 'lucide-react';
import { send } from '@/services/live/actions';
import { useFinNexusStore } from '@/store/useFinNexusStore';
import { useShallow } from 'zustand/react/shallow';
import { useLiveStore } from '@/store/useLiveStore';
import { openTrace } from './TraceDrawer';

const button =
  'inline-flex items-center gap-1.5 px-2 py-1.5 rounded-lg surface-elevated text-[11px] font-medium text-[var(--text-secondary)] hover:text-[#38D9FF]';

/** Header controls for running the demo against the live backend. */
export function DemoControls() {
  const connection = useLiveStore((s) => s.connection);
  const owner = useLiveStore((s) => s.session?.role === 'owner');
  const { sandboxStreaming, setSandboxStreaming, resetAllSandboxData } = useFinNexusStore(
    useShallow((s) => ({ sandboxStreaming: s.sandboxStreaming, setSandboxStreaming: s.setSandboxStreaming, resetAllSandboxData: s.resetAllSandboxData }))
  );
  const live = connection === 'live';

  return (
    <div className="flex items-center gap-1.5">
      <span className="inline-flex items-center gap-1.5 text-[11px] font-mono text-[var(--text-muted)]" title="Sandbox data only">
        <span className={`h-2 w-2 rounded-full ${live ? 'bg-[#24D6A1]' : 'bg-[#FFB547] animate-pulse'}`} />
        <span className="hidden md:inline">{live ? 'Live sandbox' : 'Reconnecting'}</span>
      </span>
      {owner && (
        <>
          <button className={button} onClick={() => openTrace('recent')} title="Show what the agents just did">
            <Bot className="h-3.5 w-3.5" />
            <span className="hidden 2xl:inline">Traces</span>
          </button>
          <button className={button} onClick={() => setSandboxStreaming(!sandboxStreaming)} title="Generate a stream of sandbox payments">
            {sandboxStreaming ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
            <span className="hidden xl:inline">{sandboxStreaming ? 'Stop stream' : 'Stream'}</span>
          </button>
          <button className={button} onClick={() => void send('/demo/simulator/next')} title="Generate the next sandbox payment">
            <SkipForward className="h-3.5 w-3.5" />
            <span className="hidden xl:inline">Next</span>
          </button>
          <button
            className={button}
            onClick={() => window.confirm('Reset all sandbox data to the starting state?') && resetAllSandboxData()}
            title="Reset sandbox data"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            <span className="hidden xl:inline">Reset</span>
          </button>
        </>
      )}
    </div>
  );
}

/** Pages whose figures do not come from the backend. */
const ILLUSTRATIVE = ['/wealth', '/life-planning', '/ai-assistant'];

export function LiveBanner({ pathname }: { pathname: string }) {
  const disconnected = useLiveStore((s) => s.connection === 'disconnected');
  const illustrative = ILLUSTRATIVE.includes(pathname);
  if (!disconnected && !illustrative) return null;
  return (
    <div className="space-y-2 mb-4 text-xs">
      {disconnected && (
        <div role="status" className="flex items-center gap-2 rounded-lg border border-[#FFB547]/40 bg-[#FFB547]/10 px-3 py-2 text-[#FFB547]">
          <WifiOff className="h-4 w-4 shrink-0" />
          Backend unreachable. Showing the last data received; reconnecting…
        </div>
      )}
      {illustrative && (
        <div className="rounded-lg border border-[var(--border-subtle)] surface-elevated px-3 py-2 text-[var(--text-secondary)]">
          Illustrative screen: these figures are sample data, not connected to your accounts.
        </div>
      )}
    </div>
  );
}
