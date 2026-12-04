'use client';

import React, { useState } from 'react';
import { Activity, Bot, CheckCircle2, Play, Sparkles, X } from 'lucide-react';
import { useFinNexusStore } from '@/store/useFinNexusStore';
import { PanelCard, StatusPill } from '@/components/shared/UIPrimitives';
import { formatDateTime } from '@/lib/format';

const AGENT_POSITIONS: Record<string, { x: number; y: number; color: string }> = {
  categorization: { x: 110, y: 70, color: '#38D9FF' },
  resilience: { x: 110, y: 210, color: '#24D6A1' },
  anomaly: { x: 310, y: 55, color: '#FF5B70' },
  family_governance: { x: 310, y: 155, color: '#FFB547' },
  business_cashflow: { x: 310, y: 255, color: '#5378FF' },
  forecasting: { x: 520, y: 95, color: '#9B7CFF' },
  wealth_intel: { x: 520, y: 215, color: '#38D9FF' },
  insight_narrator: { x: 715, y: 95, color: '#24D6A1' },
  emotional_life: { x: 715, y: 215, color: '#9B7CFF' },
};

export default function AgentsObservatoryPage() {
  const { agents, triggerAgentPulse, addTransaction } = useFinNexusStore();
  const [selectedId, setSelectedId] = useState<string | null>((agents[1] ?? agents[0])?.id ?? null);
  const selectedAgent = agents.find((a) => a.id === selectedId) ?? null;

  const simulatePipelineRun = () => {
    addTransaction({
      merchant: 'BlueDart Express Courier',
      description: 'Agent pipeline test dispatch',
      category: 'Logistics',
      type: 'debit',
      paymentMethod: 'UPI',
      accountId: 'acc_business_01',
      amountPaise: 320_000,
      isSimulated: true,
    });
    triggerAgentPulse(
      'anomaly',
      'Evaluated BlueDart Express Courier against business velocity baseline',
      '{"score": 14, "status": "clear"}'
    );
    triggerAgentPulse(
      'insight_narrator',
      'Updated live business logistics spend summary',
      '{"insights_published": 6}'
    );
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight">AI Agent Observatory</h1>
          <p className="text-xs sm:text-sm text-[var(--text-secondary)]">
            9 specialized financial intelligence agents, live topology graph & execution traces
          </p>
        </div>
        <div className="flex items-center gap-2">
          <StatusPill variant="info">Live Agent Runtime</StatusPill>
          <button
            onClick={simulatePipelineRun}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#38D9FF] text-[#080B12] text-xs font-semibold"
          >
            <Play className="h-3.5 w-3.5" /> Trigger Agent Event Trace
          </button>
        </div>
      </div>

      {/* Interactive Agent Network Graph */}
      <PanelCard
        title="Agent Communication Network"
        subtitle="Click any agent node to inspect its input event, processing steps, confidence & output payload"
        glass
      >
        <div className="overflow-x-auto">
          <svg viewBox="0 0 840 310" className="w-full min-w-[680px] h-72">
            {/* Edges */}
            {agents.map((ag) => {
              const from = AGENT_POSITIONS[ag.agentId];
              if (!from) return null;
              return ag.connectedTo.map((targetId) => {
                const to = AGENT_POSITIONS[targetId];
                if (!to) return null;
                const isSelectedEdge =
                  selectedAgent?.agentId === ag.agentId || selectedAgent?.agentId === targetId;
                return (
                  <line
                    key={`${ag.agentId}-${targetId}`}
                    x1={from.x}
                    y1={from.y}
                    x2={to.x}
                    y2={to.y}
                    stroke={isSelectedEdge ? '#38D9FF' : 'rgba(148,163,184,0.22)'}
                    strokeWidth={isSelectedEdge ? 2.2 : 1.3}
                    strokeDasharray={ag.status === 'processing' ? '5 4' : undefined}
                  />
                );
              });
            })}

            {/* Nodes */}
            {agents.map((ag) => {
              const pos = AGENT_POSITIONS[ag.agentId];
              if (!pos) return null;
              const active = selectedAgent?.agentId === ag.agentId;
              return (
                <g
                  key={ag.agentId}
                  onClick={() => setSelectedId(ag.id)}
                  className="cursor-pointer"
                >
                  <rect
                    x={pos.x - 76}
                    y={pos.y - 26}
                    width={152}
                    height={52}
                    rx={12}
                    fill={active ? 'rgba(56,217,255,0.16)' : '#151B29'}
                    stroke={active ? '#38D9FF' : pos.color}
                    strokeWidth={active ? 2 : 1.1}
                  />
                  <circle cx={pos.x - 58} cy={pos.y - 6} r={4.5} fill={pos.color} />
                  <text x={pos.x - 46} y={pos.y - 2} fill="#F1F5F9" fontSize="10.5" fontWeight="600">
                    {ag.agentName.replace(' Agent', '')}
                  </text>
                  <text x={pos.x - 46} y={pos.y + 13} fill="#94A3B8" fontSize="9.5">
                    {ag.status.toUpperCase()} • {ag.avgExecutionMs}ms
                  </text>
                </g>
              );
            })}
          </svg>
        </div>
      </PanelCard>

      {/* 9 Agent Cards + Side Inspector */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
        <div className={`${selectedAgent ? 'xl:col-span-8' : 'xl:col-span-12'} grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3`}>
          {agents.map((ag) => {
            const isSel = selectedAgent?.id === ag.id;
            return (
              <button
                key={ag.id}
                onClick={() => setSelectedId(ag.id)}
                className={`text-left surface-card rounded-xl p-4 space-y-2.5 transition-all ${
                  isSel ? 'border-[#38D9FF] bg-[#38D9FF]/5' : 'hover:border-[#38D9FF]/35'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <div className="h-7 w-7 rounded-lg bg-[#5378FF]/15 text-[#38D9FF] flex items-center justify-center">
                      <Bot className="h-4 w-4" />
                    </div>
                    <div>
                      <div className="text-xs font-semibold">{ag.agentName}</div>
                      <div className="text-[10px] text-[var(--text-muted)]">{ag.role}</div>
                    </div>
                  </div>
                  <StatusPill
                    pulse={ag.status === 'processing'}
                    variant={
                      ag.status === 'completed'
                        ? 'success'
                        : ag.status === 'processing'
                        ? 'info'
                        : ag.status === 'failed'
                        ? 'danger'
                        : ag.status === 'waiting'
                        ? 'warning'
                        : 'neutral'
                    }
                  >
                    {ag.status}
                  </StatusPill>
                </div>

                <p className="text-[11px] text-[var(--text-secondary)] line-clamp-2">{ag.currentTask}</p>

                <div className="grid grid-cols-3 gap-1.5 text-[10px] pt-1 border-t border-[var(--border-subtle)]">
                  <div>
                    <span className="text-[var(--text-muted)] block">Success</span>
                    <span className="font-mono font-semibold text-[#24D6A1]">{ag.successfulExecutions}</span>
                  </div>
                  <div>
                    <span className="text-[var(--text-muted)] block">Avg Latency</span>
                    <span className="font-mono font-semibold">{ag.avgExecutionMs} ms</span>
                  </div>
                  <div>
                    <span className="text-[var(--text-muted)] block">Confidence</span>
                    <span className="font-mono font-semibold text-[#38D9FF]">{ag.confidencePct}%</span>
                  </div>
                </div>
              </button>
            );
          })}
        </div>

        {/* Selected Agent Side Panel */}
        {selectedAgent && (
          <PanelCard
            className="xl:col-span-4"
            title={selectedAgent.agentName}
            subtitle="Execution Trace & Telemetry"
            action={
              <button onClick={() => setSelectedId(null)} className="p-1 text-[var(--text-muted)]">
                <X className="h-4 w-4" />
              </button>
            }
          >
            <div className="space-y-3 text-xs">
              <div className="rounded-xl surface-elevated p-3 space-y-1">
                <div className="text-[10px] uppercase tracking-wider text-[var(--text-muted)]">Input Event</div>
                <div className="font-mono text-[11px] text-[#38D9FF]">{selectedAgent.lastInputEvent}</div>
              </div>

              <div className="rounded-xl surface-elevated p-3 space-y-1.5">
                <div className="text-[10px] uppercase tracking-wider text-[var(--text-muted)]">Processing Steps</div>
                {selectedAgent.processingSteps.map((step, i) => (
                  <div key={i} className="flex items-center gap-2 text-[11px]">
                    <CheckCircle2 className="h-3.5 w-3.5 text-[#24D6A1] shrink-0" />
                    <span>{step}</span>
                  </div>
                ))}
              </div>

              <div className="rounded-xl surface-elevated p-3 space-y-1">
                <div className="text-[10px] uppercase tracking-wider text-[var(--text-muted)]">Structured Output</div>
                <pre className="font-mono text-[10px] text-[#24D6A1] whitespace-pre-wrap break-all">
                  {selectedAgent.lastOutput}
                </pre>
              </div>

              <div className="rounded-xl surface-elevated p-3 space-y-1">
                <div className="text-[10px] uppercase tracking-wider text-[var(--text-muted)] flex items-center gap-1">
                  <Sparkles className="h-3 w-3 text-[#9B7CFF]" /> Generated Insights
                </div>
                {selectedAgent.generatedInsights.map((ins, i) => (
                  <p key={i} className="text-[11px] text-[var(--text-secondary)]">• {ins}</p>
                ))}
              </div>

              <div className="flex justify-between text-[11px] text-[var(--text-muted)]">
                <span>Last Run: {selectedAgent.lastExecution ? formatDateTime(selectedAgent.lastExecution) : 'Never'}</span>
                <span>Errors: {selectedAgent.failureCount}</span>
              </div>
            </div>
          </PanelCard>
        )}
      </div>

      {/* Activity Timeline */}
      <PanelCard
        title="Agent Activity Timeline"
        subtitle="Chronological execution stream across ingestion, anomaly detection, forecasting & recovery"
        action={<Activity className="h-4 w-4 text-[#38D9FF]" />}
      >
        <div className="space-y-2">
          {agents.slice(0, 6).map((ag) => (
            <div key={ag.id} className="rounded-xl surface-elevated px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-2.5">
                <StatusPill variant="neutral">Simulated</StatusPill>
                <span className="font-semibold text-[#38D9FF]">{ag.agentName}</span>
                <span className="text-[var(--text-secondary)]">{ag.currentTask}</span>
              </div>
              <span className="font-mono text-[11px] text-[var(--text-muted)]">{ag.lastExecution ? formatDateTime(ag.lastExecution) : 'Idle'}</span>
            </div>
          ))}
        </div>
      </PanelCard>
    </div>
  );
}

