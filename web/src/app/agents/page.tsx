'use client';

import React, { useMemo, useRef, useState } from 'react';
import { linkHorizontal, linkVertical } from 'd3';
import {
  Activity,
  ArrowRight,
  CheckCircle2,
  GripHorizontal,
  Layers,
  Sparkles,
} from 'lucide-react';
import { useFinNexusStore } from '@/store/useFinNexusStore';
import { PanelCard, StatusPill } from '@/components/shared/UIPrimitives';
import { formatDateTime, formatINR } from '@/lib/format';
import type { AgentRun } from '@/types';

interface AgentMeta {
  name: string;
  role: string;
  x: number;
  y: number;
  color: string;
  stage: number;
  stageLabel: string;
  description: string;
  methodology: string;
}

const DEFAULT_AGENTS: Record<string, AgentMeta> = {
  categorization: {
    name: 'Categorizer',
    role: 'Ledger Classifier',
    x: 124,
    y: 135,
    color: '#38D9FF',
    stage: 1,
    stageLabel: 'Stage 1 • Ingest',
    description:
      'Automatically assigns standardized accounting and spending categories to every incoming debit, credit, UPI transfer, and card swipe across Personal, Family, and Business vaults.',
    methodology:
      'Combines rule-based majority voting across merchant VPA/name patterns, description keywords, and historical vendor classifications to maintain high accuracy.',
  },
  resilience: {
    name: 'Ledger Sync',
    role: 'Outbox & Replay',
    x: 124,
    y: 300,
    color: '#24D6A1',
    stage: 1,
    stageLabel: 'Stage 1 • Ingest',
    description:
      'Protects financial data integrity by preventing duplicate charges, resolving interrupted payments, and verifying deterministic ledger balance parity across all accounts.',
    methodology:
      'Enforces unique idempotency keys, reconciles pending transactional outbox items, and replays event logs to guarantee zero discrepancy.',
  },
  anomaly: {
    name: 'Risk Check',
    role: 'Duplicate Guard',
    x: 362,
    y: 95,
    color: '#FF5B70',
    stage: 2,
    stageLabel: 'Stage 2 • Checks',
    description:
      'Continuously audits live transactions for near-duplicate swipes, rapid payment bursts, abnormal merchant amounts, and unfamiliar first-time vendors.',
    methodology:
      'Computes rolling 15-minute merchant similarity hashes and compares transaction Z-scores against 90-day account baselines to raise risk alerts.',
  },
  family_governance: {
    name: 'Family Rules',
    role: 'Limits & Approvals',
    x: 362,
    y: 220,
    color: '#FFB547',
    stage: 2,
    stageLabel: 'Stage 2 • Checks',
    description:
      'Evaluates child and teen purchase requests against household guardrails, blocked merchant categories, weekly allowances, and parent approval thresholds.',
    methodology:
      'Checks account freeze controls, merchant category policies, and allowance caps in real time, holding over-limit requests for parent sign-off.',
  },
  business_cashflow: {
    name: 'Cashflow',
    role: 'AR & Inventory',
    x: 362,
    y: 345,
    color: '#5378FF',
    stage: 2,
    stageLabel: 'Stage 2 • Checks',
    description:
      'Tracks operating liquidity, aging customer invoices, upcoming supplier payables, and critical warehouse SKU reorder thresholds for business operations.',
    methodology:
      'Correlates overdue receivables with supplier due dates and real-time inventory velocity to quantify short-term working capital pressure.',
  },
  forecasting: {
    name: 'Forecast',
    role: 'Cash Predictor',
    x: 600,
    y: 135,
    color: '#9B7CFF',
    stage: 3,
    stageLabel: 'Stage 3 • Forecast',
    description:
      'Simulates future daily cash balances over 30 to 180 days to identify potential safety-floor breaches or short-term liquidity shortfalls before they occur.',
    methodology:
      'Runs seeded Monte Carlo path simulations over 90 days of income/expense history while factoring in collection lags and fixed commitments.',
  },
  wealth_intel: {
    name: 'Wealth',
    role: 'Portfolio & SIP',
    x: 600,
    y: 300,
    color: '#38D9FF',
    stage: 3,
    stageLabel: 'Stage 3 • Forecast',
    description:
      'Evaluates mutual fund concentration, SIP overlap, debt-to-income health, and asset allocation drift across long-term investment portfolios.',
    methodology:
      'Cross-references underlying equity holdings across active funds and models reallocation options for steadier compounding.',
  },
  insight_narrator: {
    name: 'Summary',
    role: 'Insight Digest',
    x: 838,
    y: 135,
    color: '#24D6A1',
    stage: 4,
    stageLabel: 'Stage 4 • Summary',
    description:
      'Translates raw telemetry, anomaly flags, forecast warnings, and cashflow signals into clear, prioritized recommendations for users.',
    methodology:
      'Deduplicates upstream agent findings, ranks alerts by financial severity, and composes plain-language action summaries.',
  },
  emotional_life: {
    name: 'Life Coach',
    role: 'Life Companion',
    x: 838,
    y: 300,
    color: '#9B7CFF',
    stage: 4,
    stageLabel: 'Stage 4 • Summary',
    description:
      'Guides goal trade-offs, reinforces disciplined saving habits, and provides supportive coaching tailored to milestones and preferred language.',
    methodology:
      'Connects weekly cash surplus and goal timelines to craft non-judgmental recommendations and track financial habits.',
  },
};

type FlowViewId = 'all' | 'ingestion_risk' | 'family_life' | 'business_wealth';

const FLOW_VIEWS: Record<FlowViewId, { label: string; agentIds: string[] }> = {
  all: {
    label: 'Full Flow',
    agentIds: [
      'categorization',
      'resilience',
      'anomaly',
      'family_governance',
      'business_cashflow',
      'forecasting',
      'wealth_intel',
      'insight_narrator',
      'emotional_life',
    ],
  },
  ingestion_risk: {
    label: 'Ledger & Risk',
    agentIds: ['resilience', 'categorization', 'anomaly', 'insight_narrator'],
  },
  family_life: {
    label: 'Family & Coach',
    agentIds: ['family_governance', 'resilience', 'emotional_life', 'insight_narrator'],
  },
  business_wealth: {
    label: 'Cash & Wealth',
    agentIds: ['business_cashflow', 'forecasting', 'wealth_intel', 'insight_narrator'],
  },
};

const LABEL_MAP: Record<string, string> = {
  category: 'Assigned Category',
  confidence: 'Model Confidence',
  rule: 'Matched Rule',
  applied_rule: 'Applied Rule',
  score: 'Risk Score',
  risk_score: 'Risk Score',
  kind: 'Detection Type',
  matched: 'Matched Record',
  merchant: 'Merchant',
  p50_30d: '30-Day Median Cash',
  shortage_probability: 'Shortage Risk',
  decision: 'Decision',
  critical_skus: 'Critical Stock Items',
  overdue_ar_paise: 'Overdue Receivables',
  insights_published: 'Insights Published',
  critical_count: 'Critical Alerts',
  balances_match: 'Ledger Parity',
  duplicates_prevented: 'Duplicates Blocked',
  equity_pct: 'Equity Allocation',
  overlap_alert: 'Fund Overlap',
  tone: 'Response Tone',
  language: 'Supported Languages',
};

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function humanizeToken(raw: string): string {
  return raw
    .replace(/^rule:/, '')
    .replace(/[_:]/g, ' ')
    .replace(/\b\w/g, (ch) => ch.toUpperCase())
    .trim();
}

function parseOutputMap(rawOutput: string): Record<string, unknown> {
  try {
    const parsed = JSON.parse(rawOutput);
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return parsed as Record<string, unknown>;
    }
    return {};
  } catch {
    return {};
  }
}

function formatOutcomeDetails(rawOutput: string): { label: string; value: string }[] {
  const parsed = parseOutputMap(rawOutput);
  return Object.entries(parsed)
    .filter(([key, val]) => {
      if (val === null || val === undefined || val === '') return false;
      if (typeof val === 'string' && UUID_RE.test(val)) return false;
      if (key.endsWith('_id') && typeof val === 'string' && val.length > 16) return false;
      return true;
    })
    .map(([key, val]) => {
      const label = LABEL_MAP[key] ?? humanizeToken(key);
      let formatted = String(val);

      if (key === 'confidence' && typeof val === 'number') {
        formatted = val <= 1 ? `${Math.round(val * 100)}%` : `${val}%`;
      } else if ((key === 'p50_30d' || key === 'overdue_ar_paise' || key === 'amount_paise') && typeof val === 'number') {
        formatted = formatINR(val, { compact: true });
      } else if ((key === 'shortage_probability' || key === 'equity_pct') && typeof val === 'number') {
        formatted = `${val}%`;
      } else if ((key === 'score' || key === 'risk_score') && typeof val === 'number') {
        formatted = `${val} / 100`;
      } else if (typeof val === 'boolean') {
        formatted = val ? 'Verified' : 'Attention Needed';
      } else if (typeof val === 'string') {
        formatted = val.includes(':') || val.includes('_') ? humanizeToken(val) : val;
      }

      return { label, value: formatted };
    });
}

function formatTriggerEvent(rawEvent: string): string {
  if (!rawEvent || rawEvent === 'No events yet') {
    return 'Standby — waiting for incoming event telemetry';
  }
  const seqMatch = rawEvent.match(/\(seq #(\d+)\)/i);
  const base = rawEvent.replace(/\s*\([^)]*\)\s*/g, '').trim();
  const readableBase = humanizeToken(base.replace(/\./g, ' '));
  return seqMatch ? `${readableBase} (Event #${seqMatch[1]})` : readableBase;
}

function formatWorkflowStep(rawStep: string): string {
  if (rawStep.includes(':')) {
    const parts = rawStep.split(':').map((p) => p.trim()).filter(Boolean);
    if (parts.length === 3 && parts[0] === 'merchant') {
      return `Matched merchant "${humanizeToken(parts[1])}" -> ${humanizeToken(parts[2])}`;
    }
    if (parts.length === 3 && parts[0] === 'keyword') {
      return `Matched keyword "${humanizeToken(parts[1])}" -> ${humanizeToken(parts[2])}`;
    }
    if (parts.length === 3 && parts[0] === 'history') {
      return `Confirmed from vendor history -> ${humanizeToken(parts[2])}`;
    }
    if (parts.length === 2) {
      return `${humanizeToken(parts[0])}: ${humanizeToken(parts[1])}`;
    }
  }
  return rawStep;
}

function buildDetailedNarrative(ag: AgentRun, meta: AgentMeta): string {
  const out = parseOutputMap(ag.lastOutput);
  const runsText = ag.successfulExecutions > 0
    ? `Executed ${ag.successfulExecutions} time${ag.successfulExecutions === 1 ? '' : 's'} with ${ag.confidencePct}% confidence.`
    : 'Ready in pipeline waiting for upstream events.';

  if (ag.agentId === 'categorization') {
    const cat = typeof out.category === 'string' ? humanizeToken(out.category) : null;
    const rule = typeof (out.rule ?? out.applied_rule) === 'string'
      ? humanizeToken(String(out.rule ?? out.applied_rule))
      : null;
    if (cat) {
      return `${runsText} Most recently classified a transaction under ${cat}${rule ? ` using the ${rule} rule` : ''}, passing structured category tags downstream to Risk Check, Forecast, and Summary.`;
    }
  }

  if (ag.agentId === 'anomaly') {
    const score = out.score ?? out.risk_score;
    const kind = typeof out.kind === 'string' ? humanizeToken(out.kind) : null;
    if (score !== undefined) {
      return `${runsText} Latest screening scored risk at ${score}/100${kind ? ` (${kind})` : ''} and forwarded findings to Summary and Ledger Sync for safeguard coordination.`;
    }
  }

  if (ag.agentId === 'forecasting') {
    const p50 = typeof out.p50_30d === 'number' ? formatINR(out.p50_30d, { compact: true }) : null;
    const risk = typeof out.shortage_probability === 'number' ? `${out.shortage_probability}%` : null;
    if (p50 || risk) {
      return `${runsText} Modeled cash trajectories estimating ${p50 ?? 'steady'} 30-day median liquidity${risk ? ` with a ${risk} shortage risk` : ''}.`;
    }
  }

  if (ag.agentId === 'business_cashflow') {
    const overdue = typeof out.overdue_ar_paise === 'number' ? formatINR(out.overdue_ar_paise, { compact: true }) : null;
    const skus = out.critical_skus;
    if (overdue || skus !== undefined) {
      return `${runsText} Audited receivables (${overdue ?? 'tracked'})${skus !== undefined ? ` and flagged ${skus} critical inventory item(s)` : ''} feeding Cash Forecast.`;
    }
  }

  if (ag.agentId === 'resilience') {
    return `${runsText} Continuously checks ledger balance parity and idempotency keys across accounts before triggering categorization and anomaly checks.`;
  }

  if (ag.agentId === 'family_governance') {
    const decision = typeof out.decision === 'string' ? humanizeToken(out.decision) : null;
    return `${runsText} Enforces family spending limits and category rules${decision ? ` — latest status: ${decision}` : ''}.`;
  }

  return `${meta.description} ${runsText}`;
}

export default function AgentsObservatoryPage() {
  const agents = useFinNexusStore((s) => s.agents);
  const [selectedView, setSelectedView] = useState<FlowViewId>('all');
  const [selectedAgentId, setSelectedAgentId] = useState<string | null>(null);

  const [positions, setPositions] = useState<Record<string, { x: number; y: number }>>(() => {
    const init: Record<string, { x: number; y: number }> = {};
    Object.entries(DEFAULT_AGENTS).forEach(([id, meta]) => {
      init[id] = { x: meta.x, y: meta.y };
    });
    return init;
  });
  const [draggingId, setDraggingId] = useState<string | null>(null);

  const svgRef = useRef<SVGSVGElement | null>(null);
  const dragStateRef = useRef<{
    agentId: string;
    startClientX: number;
    startClientY: number;
    offsetX: number;
    offsetY: number;
    moved: boolean;
  } | null>(null);

  const svgW = 960;
  const svgH = 440;
  const nodeW = 184;
  const nodeH = 78;

  const hLink = linkHorizontal();
  const vLink = linkVertical();

  const activeSet = useMemo(() => new Set(FLOW_VIEWS[selectedView].agentIds), [selectedView]);

  const toSvgPoint = (clientX: number, clientY: number) => {
    const svg = svgRef.current;
    if (!svg) return { x: 0, y: 0 };
    const pt = svg.createSVGPoint();
    pt.x = clientX;
    pt.y = clientY;
    const ctm = svg.getScreenCTM();
    if (ctm) {
      const transformed = pt.matrixTransform(ctm.inverse());
      return { x: transformed.x, y: transformed.y };
    }
    const rect = svg.getBoundingClientRect();
    return {
      x: ((clientX - rect.left) / rect.width) * svgW,
      y: ((clientY - rect.top) / rect.height) * svgH,
    };
  };

  const handleNodePointerDown = (e: React.PointerEvent<SVGGElement>, agentId: string) => {
    e.stopPropagation();
    const pos = positions[agentId] ?? DEFAULT_AGENTS[agentId];
    if (!pos) return;
    const svgPt = toSvgPoint(e.clientX, e.clientY);
    e.currentTarget.setPointerCapture(e.pointerId);
    setDraggingId(agentId);
    dragStateRef.current = {
      agentId,
      startClientX: e.clientX,
      startClientY: e.clientY,
      offsetX: svgPt.x - pos.x,
      offsetY: svgPt.y - pos.y,
      moved: false,
    };
  };

  const handleNodePointerMove = (e: React.PointerEvent<SVGGElement>) => {
    const drag = dragStateRef.current;
    if (!drag) return;
    const dist = Math.hypot(e.clientX - drag.startClientX, e.clientY - drag.startClientY);
    if (dist > 4) drag.moved = true;
    const svgPt = toSvgPoint(e.clientX, e.clientY);
    const minX = nodeW / 2 + 8;
    const maxX = svgW - nodeW / 2 - 8;
    const minY = nodeH / 2 + 34;
    const maxY = svgH - nodeH / 2 - 10;
    const nextX = Math.max(minX, Math.min(maxX, svgPt.x - drag.offsetX));
    const nextY = Math.max(minY, Math.min(maxY, svgPt.y - drag.offsetY));

    setPositions((prev) => ({
      ...prev,
      [drag.agentId]: { x: nextX, y: nextY },
    }));
  };

  const handleNodePointerUp = (e: React.PointerEvent<SVGGElement>, agentId: string) => {
    const drag = dragStateRef.current;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    setDraggingId(null);
    dragStateRef.current = null;
    if (drag && !drag.moved) {
      setSelectedAgentId((cur) => (cur === agentId ? null : agentId));
    }
  };

  const hasCustomLayout = useMemo(
    () =>
      Object.entries(DEFAULT_AGENTS).some(([id, def]) => {
        const cur = positions[id];
        return cur && (Math.abs(cur.x - def.x) > 1 || Math.abs(cur.y - def.y) > 1);
      }),
    [positions]
  );

  const orderedAgents = useMemo(() => {
    return [...agents]
      .filter((ag) => activeSet.has(ag.agentId))
      .sort((a, b) => (DEFAULT_AGENTS[a.agentId]?.stage ?? 9) - (DEFAULT_AGENTS[b.agentId]?.stage ?? 9));
  }, [agents, activeSet]);

  const selectedAgent = selectedAgentId
    ? agents.find((a) => a.agentId === selectedAgentId) ?? null
    : null;
  const selectedMeta = selectedAgentId ? DEFAULT_AGENTS[selectedAgentId] ?? null : null;

  const upstreamAgents = useMemo(() => {
    if (!selectedAgentId) return [];
    return agents.filter((a) => a.connectedTo.includes(selectedAgentId));
  }, [agents, selectedAgentId]);

  const totalRuns = agents.reduce((sum, a) => sum + a.successfulExecutions, 0);

  return (
    <div className="flex flex-col min-h-[calc(100vh-7.5rem)] space-y-4">
      {/* Header + Flow View Selector */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-xl sm:text-2xl font-bold tracking-tight">AI Agents</h1>

        <div className="flex items-center gap-1 p-1 rounded-xl surface-elevated border border-[var(--border-subtle)] text-xs">
          {(Object.keys(FLOW_VIEWS) as FlowViewId[]).map((id) => (
            <button
              key={id}
              type="button"
              onClick={() => setSelectedView(id)}
              className={`px-2.5 py-1.5 rounded-lg font-medium transition-colors ${
                selectedView === id
                  ? 'bg-[#5378FF] text-white'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              {FLOW_VIEWS[id].label}
            </button>
          ))}
        </div>
      </div>

      {/* Stretched Split View: Movable Static Flow Canvas + Rich Detailed Sidebar */}
      <div className="flex-1 grid grid-cols-1 xl:grid-cols-12 gap-4 items-stretch">
        <PanelCard
          className="xl:col-span-8 flex flex-col h-full"
          title="Agent Flow"
          subtitle="Drag boxes to arrange • Click any box to view full explanation & summary"
          action={
            <div className="flex flex-wrap items-center gap-3 text-[11px] font-mono text-[var(--text-muted)]">
              <span className="inline-flex items-center gap-1 text-[#38D9FF]">
                <GripHorizontal className="h-3.5 w-3.5" /> Movable
              </span>
              <span>Runs: {totalRuns}</span>
            </div>
          }
          glass
        >
          <div className="flex-1 flex flex-col justify-between space-y-3">
            <div className="relative flex-1 flex items-center overflow-x-auto">
              <svg
                role="group"
                aria-label="Agent pipeline flow diagram"
                ref={svgRef}
                viewBox={`0 0 ${svgW} ${svgH}`}
                className="w-full min-w-[740px] h-full min-h-[430px] select-none"
              >
                <defs>
                  <marker
                    id="agent-arrow"
                    viewBox="0 0 10 10"
                    refX="8"
                    refY="5"
                    markerWidth="5.5"
                    markerHeight="5.5"
                    orient="auto-start-reverse"
                  >
                    <path d="M 0 1.5 L 8.5 5 L 0 8.5 z" fill="#64748B" />
                  </marker>
                </defs>

                {!hasCustomLayout &&
                  [
                    { label: '1. INGEST', x: 124 },
                    { label: '2. CHECKS', x: 362 },
                    { label: '3. FORECAST', x: 600 },
                    { label: '4. SUMMARY', x: 838 },
                  ].map((col) => (
                    <text
                      key={col.label}
                      x={col.x}
                      y={22}
                      textAnchor="middle"
                      fill="#38D9FF"
                      fontSize="10.5"
                      fontWeight="700"
                    >
                      {col.label}
                    </text>
                  ))}

                {/* Dynamic Orientation Connections */}
                {agents.map((ag) => {
                  const fromPos = positions[ag.agentId] ?? DEFAULT_AGENTS[ag.agentId];
                  const fromMeta = DEFAULT_AGENTS[ag.agentId];
                  if (!fromPos || !fromMeta) return null;

                  return ag.connectedTo.map((targetId) => {
                    const toPos = positions[targetId] ?? DEFAULT_AGENTS[targetId];
                    if (!toPos) return null;

                    const dx = toPos.x - fromPos.x;
                    const dy = toPos.y - fromPos.y;
                    let pathD = '';

                    if (Math.abs(dx) >= Math.abs(dy)) {
                      const sx = dx >= 0 ? fromPos.x + nodeW / 2 : fromPos.x - nodeW / 2;
                      const tx = dx >= 0 ? toPos.x - nodeW / 2 : toPos.x + nodeW / 2;
                      pathD = hLink({ source: [sx, fromPos.y], target: [tx, toPos.y] }) || '';
                    } else {
                      const sy = dy >= 0 ? fromPos.y + nodeH / 2 : fromPos.y - nodeH / 2;
                      const ty = dy >= 0 ? toPos.y - nodeH / 2 : toPos.y + nodeH / 2;
                      pathD = vLink({ source: [fromPos.x, sy], target: [toPos.x, ty] }) || '';
                    }

                    const inView = activeSet.has(ag.agentId) && activeSet.has(targetId);
                    const touchesSelected =
                      selectedAgentId === ag.agentId || selectedAgentId === targetId;

                    return (
                      <path
                        key={`${ag.agentId}-${targetId}`}
                        d={pathD}
                        fill="none"
                        stroke={touchesSelected ? '#38D9FF' : inView ? fromMeta.color : 'rgba(148,163,184,0.22)'}
                        strokeWidth={touchesSelected ? 2.4 : inView ? 1.7 : 1.1}
                        strokeOpacity={touchesSelected ? 0.95 : inView ? 0.52 : 0.16}
                        markerEnd={inView ? 'url(#agent-arrow)' : undefined}
                      />
                    );
                  });
                })}

                {/* Movable Agent Boxes */}
                {agents.map((ag) => {
                  const meta = DEFAULT_AGENTS[ag.agentId];
                  const pos = positions[ag.agentId] ?? meta;
                  if (!meta || !pos) return null;

                  const inView = activeSet.has(ag.agentId);
                  const isSel = selectedAgentId === ag.agentId;
                  const isDrag = draggingId === ag.agentId;

                  const borderColor = isDrag || isSel ? '#38D9FF' : ag.status === 'failed' ? '#FF5B70' : meta.color;

                  const badgeText = ag.status.toUpperCase();
                  const badgeBg =
                    ag.status === 'failed'
                      ? 'rgba(255,91,112,0.22)'
                      : ag.status === 'completed'
                        ? 'rgba(36,214,161,0.18)'
                        : ag.status === 'processing'
                          ? 'rgba(56,217,255,0.2)'
                          : ag.status === 'waiting'
                            ? 'rgba(255,181,71,0.2)'
                            : 'rgba(148,163,184,0.16)';
                  const badgeColor =
                    ag.status === 'failed'
                      ? '#FF5B70'
                      : ag.status === 'completed'
                        ? '#24D6A1'
                        : ag.status === 'processing'
                          ? '#38D9FF'
                          : ag.status === 'waiting'
                            ? '#FFB547'
                            : '#94A3B8';

                  const left = pos.x - nodeW / 2;
                  const top = pos.y - nodeH / 2;

                  const metricLine = ag.avgExecutionMs > 0
                    ? `${ag.successfulExecutions} runs • ${ag.avgExecutionMs}ms • ${ag.confidencePct}%`
                    : `${ag.successfulExecutions} runs • ${ag.confidencePct}% confidence`;

                  return (
                    <g
                      key={ag.agentId}
                      onPointerDown={(e) => handleNodePointerDown(e, ag.agentId)}
                      onPointerMove={handleNodePointerMove}
                      onPointerUp={(e) => handleNodePointerUp(e, ag.agentId)}
                      className="touch-none cursor-grab active:cursor-grabbing"
                      style={{ opacity: inView || isSel ? 1 : 0.38 }}
                    >
                      <rect
                        x={left}
                        y={top}
                        width={nodeW}
                        height={nodeH}
                        rx={12}
                        fill={isDrag ? '#1E293B' : isSel ? '#192338' : '#151B29'}
                        stroke={borderColor}
                        strokeWidth={isDrag || isSel ? 2.2 : 1.3}
                      />

                      <circle cx={left + 14} cy={top + 21} r={4.2} fill={badgeColor} />
                      <text x={left + 24} y={top + 25} fill="#F1F5F9" fontSize="11.5" fontWeight="700">
                        {meta.name}
                      </text>

                      <rect x={left + nodeW - 72} y={top + 11} width={64} height={16} rx={8} fill={badgeBg} />
                      <text
                        x={left + nodeW - 40}
                        y={top + 21.5}
                        textAnchor="middle"
                        fill={badgeColor}
                        fontSize="7.2"
                        fontWeight="700"
                      >
                        {badgeText}
                      </text>

                      <text x={left + 14} y={top + 44} fill="#94A3B8" fontSize="9.6">
                        {meta.role}
                      </text>

                      <text x={left + 14} y={top + nodeH - 13} fill="#CBD5E1" fontSize="9" fontFamily="monospace">
                        {metricLine}
                      </text>
                    </g>
                  );
                })}
              </svg>
            </div>

            {/* Stage Counts Bar */}
            <div className="pt-3 border-t border-[var(--border-subtle)] grid grid-cols-4 gap-3 text-[11px]">
              {[
                { stage: 1, label: '1. Ingest' },
                { stage: 2, label: '2. Checks' },
                { stage: 3, label: '3. Forecast' },
                { stage: 4, label: '4. Summary' },
              ].map((s) => {
                const count = orderedAgents.filter((ag) => (DEFAULT_AGENTS[ag.agentId]?.stage ?? 0) === s.stage).length;
                return (
                  <div key={s.stage} className="space-y-1">
                    <div className="flex items-center justify-between">
                      <span className="text-[var(--text-primary)] font-medium">{s.label}</span>
                      <span className="font-mono text-[10px] text-[var(--text-muted)]">{count}</span>
                    </div>
                    <div className="h-1.5 rounded-full bg-[var(--bg-primary)] overflow-hidden">
                      <div className={`h-full rounded-full ${count > 0 ? 'bg-[#38D9FF] w-full' : 'w-0'}`} />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </PanelCard>

        {/* Right Sidebar: Rich Detailed Summary & Narrative Explanation */}
        <PanelCard
          className="xl:col-span-4 flex flex-col h-full"
          title={selectedAgent && selectedMeta ? selectedMeta.name : 'Pipeline Summary'}
          subtitle={
            selectedAgent && selectedMeta
              ? `${selectedMeta.stageLabel} • ${selectedAgent.agentName}`
              : 'Detailed roles, execution summaries & data flow'
          }
          action={
            selectedAgent ? (
              <button
                type="button"
                onClick={() => setSelectedAgentId(null)}
                className="text-[11px] font-medium text-[#38D9FF] hover:underline"
              >
                All Agents
              </button>
            ) : (
              <Activity className="h-4 w-4 text-[#38D9FF]" />
            )
          }
        >
          {selectedAgent && selectedMeta ? (
            <div className="flex-1 flex flex-col justify-between space-y-3 text-xs">
              <div className="space-y-3 overflow-y-auto pr-1 max-h-[540px]">
                {/* Quick Telemetry Bar */}
                <div className="grid grid-cols-3 gap-2">
                  <div className="rounded-xl surface-elevated px-3 py-2 border border-[var(--border-subtle)]">
                    <div className="text-[10px] text-[var(--text-muted)]">Status</div>
                    <div className="font-semibold capitalize text-[#24D6A1] mt-0.5">{selectedAgent.status}</div>
                  </div>
                  <div className="rounded-xl surface-elevated px-3 py-2 border border-[var(--border-subtle)]">
                    <div className="text-[10px] text-[var(--text-muted)]">Runs</div>
                    <div className="font-mono font-semibold text-[var(--text-primary)] mt-0.5">{selectedAgent.successfulExecutions}</div>
                  </div>
                  <div className="rounded-xl surface-elevated px-3 py-2 border border-[var(--border-subtle)]">
                    <div className="text-[10px] text-[var(--text-muted)]">Confidence</div>
                    <div className="font-mono font-semibold text-[#38D9FF] mt-0.5">{selectedAgent.confidencePct}%</div>
                  </div>
                </div>

                {/* Detailed Live Summary */}
                <div
                  className="rounded-xl surface-elevated p-3.5 space-y-1.5 border border-[var(--border-subtle)] border-l-4"
                  style={{ borderLeftColor: selectedMeta.color }}
                >
                  <div className="text-[10px] uppercase tracking-wider text-[var(--text-muted)] font-semibold">
                    Detailed Summary
                  </div>
                  <p className="text-[12px] text-[var(--text-primary)] leading-relaxed">
                    {buildDetailedNarrative(selectedAgent, selectedMeta)}
                  </p>
                </div>

                {/* How It Works */}
                <div className="rounded-xl surface-elevated p-3.5 space-y-1.5 border border-[var(--border-subtle)]">
                  <div className="text-[10px] uppercase tracking-wider text-[var(--text-muted)] font-semibold">
                    How It Works
                  </div>
                  <p className="text-[11.5px] text-[var(--text-secondary)] leading-relaxed">
                    {selectedMeta.description} {selectedMeta.methodology}
                  </p>
                </div>

                {/* Pipeline Flow Relationships */}
                <div className="rounded-xl surface-elevated p-3.5 space-y-2 border border-[var(--border-subtle)]">
                  <div className="text-[10px] uppercase tracking-wider text-[var(--text-muted)] font-semibold flex items-center gap-1.5">
                    <Layers className="h-3.5 w-3.5 text-[#38D9FF]" /> Data Handoffs
                  </div>
                  <div className="space-y-1.5 text-[11px]">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-[var(--text-muted)]">Receives from:</span>
                      {upstreamAgents.length > 0 ? (
                        upstreamAgents.map((up) => (
                          <button
                            key={up.agentId}
                            type="button"
                            onClick={() => setSelectedAgentId(up.agentId)}
                            className="px-2 py-0.5 rounded-md bg-[var(--bg-primary)]/80 text-[#38D9FF] hover:underline"
                          >
                            {DEFAULT_AGENTS[up.agentId]?.name ?? up.agentName}
                          </button>
                        ))
                      ) : (
                        <span className="text-[var(--text-secondary)]">Incoming ledger stream</span>
                      )}
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-[var(--text-muted)]">Sends to:</span>
                      {selectedAgent.connectedTo.length > 0 ? (
                        selectedAgent.connectedTo.map((downId) => (
                          <button
                            key={downId}
                            type="button"
                            onClick={() => setSelectedAgentId(downId)}
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[var(--bg-primary)]/80 text-[#24D6A1] hover:underline"
                          >
                            <ArrowRight className="h-2.5 w-2.5" />
                            {DEFAULT_AGENTS[downId]?.name ?? downId}
                          </button>
                        ))
                      ) : (
                        <span className="text-[var(--text-secondary)]">User dashboard insights</span>
                      )}
                    </div>
                  </div>
                </div>

                {/* Trigger Event & Latest Findings */}
                <div className="rounded-xl surface-elevated p-3.5 space-y-2.5 border border-[var(--border-subtle)]">
                  <div>
                    <div className="text-[10px] uppercase tracking-wider text-[var(--text-muted)] font-semibold">
                      Latest Trigger
                    </div>
                    <p className="text-[11.5px] text-[#38D9FF] mt-0.5">
                      {formatTriggerEvent(selectedAgent.lastInputEvent)}
                    </p>
                  </div>

                  {formatOutcomeDetails(selectedAgent.lastOutput).length > 0 && (
                    <div className="space-y-1.5 pt-2 border-t border-[var(--border-subtle)]">
                      <div className="text-[10px] uppercase tracking-wider text-[var(--text-muted)] font-semibold">
                        Evaluated Result
                      </div>
                      <div className="grid grid-cols-1 gap-1.5">
                        {formatOutcomeDetails(selectedAgent.lastOutput).map((item) => (
                          <div
                            key={item.label}
                            className="flex items-center justify-between gap-2 rounded-lg bg-[var(--bg-primary)]/60 px-2.5 py-1.5"
                          >
                            <span className="text-[11px] text-[var(--text-muted)]">{item.label}</span>
                            <span className="text-[11px] font-semibold text-[#24D6A1] text-right">{item.value}</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>

                {/* Human-Readable Rule Checks */}
                {selectedAgent.processingSteps.length > 0 && (
                  <div className="rounded-xl surface-elevated p-3.5 space-y-2 border border-[var(--border-subtle)]">
                    <div className="text-[10px] uppercase tracking-wider text-[var(--text-muted)] font-semibold">
                      Decision Checks Performed
                    </div>
                    {selectedAgent.processingSteps.map((step, i) => (
                      <div key={i} className="flex items-start gap-2 text-[11px] text-[var(--text-secondary)]">
                        <CheckCircle2 className="h-3.5 w-3.5 text-[#24D6A1] shrink-0 mt-0.5" />
                        <span>{formatWorkflowStep(step)}</span>
                      </div>
                    ))}
                  </div>
                )}

                {selectedAgent.generatedInsights.length > 0 && (
                  <div className="rounded-xl surface-elevated p-3.5 space-y-1.5 border border-[var(--border-subtle)]">
                    <div className="text-[10px] uppercase tracking-wider text-[var(--text-muted)] font-semibold flex items-center gap-1">
                      <Sparkles className="h-3 w-3 text-[#9B7CFF]" /> Key Insights
                    </div>
                    {selectedAgent.generatedInsights.map((ins, i) => (
                      <p key={i} className="text-[11.5px] text-[var(--text-primary)] leading-relaxed">{ins}</p>
                    ))}
                  </div>
                )}
              </div>

              <div className="pt-2 border-t border-[var(--border-subtle)] flex justify-between text-[11px] text-[var(--text-muted)]">
                <span>Last Run: {selectedAgent.lastExecution ? formatDateTime(selectedAgent.lastExecution) : 'Standby'}</span>
                <span>Errors: {selectedAgent.failureCount}</span>
              </div>
            </div>
          ) : (
            <div className="flex-1 flex flex-col justify-between space-y-3 text-xs">
              <div className="flex-1 space-y-2.5 overflow-y-auto pr-1 max-h-[540px]">
                {orderedAgents.map((ag) => {
                  const meta = DEFAULT_AGENTS[ag.agentId];
                  if (!meta) return null;
                  const highlights = formatOutcomeDetails(ag.lastOutput);
                  return (
                    <button
                      key={ag.id}
                      type="button"
                      onClick={() => setSelectedAgentId(ag.agentId)}
                      className="w-full text-left rounded-xl p-3.5 space-y-2 border surface-elevated border-[var(--border-subtle)] hover:border-[#38D9FF]/45 transition-colors border-l-4"
                      style={{ borderLeftColor: meta.color }}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="font-semibold text-[12.5px] text-[var(--text-primary)]">
                            {meta.name}
                          </div>
                          <div className="text-[10.5px] text-[var(--text-muted)]">{meta.stageLabel} • {meta.role}</div>
                        </div>
                        <StatusPill
                          variant={
                            ag.status === 'failed'
                              ? 'danger'
                              : ag.status === 'completed'
                                ? 'success'
                                : ag.status === 'waiting'
                                  ? 'warning'
                                  : 'info'
                          }
                        >
                          {ag.status}
                        </StatusPill>
                      </div>

                      <p className="text-[11.5px] text-[var(--text-secondary)] leading-relaxed">
                        {buildDetailedNarrative(ag, meta)}
                      </p>

                      {highlights.length > 0 && (
                        <div className="flex flex-wrap gap-1.5 pt-0.5">
                          {highlights.slice(0, 3).map((h) => (
                            <span
                              key={h.label}
                              className="inline-flex items-center gap-1 rounded-md bg-[var(--bg-primary)]/75 px-2 py-0.5 text-[10px]"
                            >
                              <span className="text-[var(--text-muted)]">{h.label}:</span>
                              <span className="font-medium text-[#24D6A1]">{h.value}</span>
                            </span>
                          ))}
                        </div>
                      )}

                      <div className="flex items-center justify-between text-[10px] text-[var(--text-muted)] pt-1 border-t border-[var(--border-subtle)]/60">
                        <span>{ag.successfulExecutions} runs • {ag.confidencePct}% confidence</span>
                        <span className="text-[#38D9FF]">Open full breakdown →</span>
                      </div>
                    </button>
                  );
                })}
              </div>

              <div className="pt-2 border-t border-[var(--border-subtle)] flex items-center justify-between text-[11px] text-[var(--text-muted)]">
                <span>{orderedAgents.length} agents shown</span>
                <span>Click any box to inspect</span>
              </div>
            </div>
          )}
        </PanelCard>
      </div>
    </div>
  );
}
