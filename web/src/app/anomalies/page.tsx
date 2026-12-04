'use client';

import React, { useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { CheckCircle2, Download, ShieldAlert, XCircle } from 'lucide-react';
import { useFinNexusStore } from '@/store/useFinNexusStore';
import { LIVE } from '@/services/api/client';
import { MetricKpiCard, PanelCard, StatusPill } from '@/components/shared/UIPrimitives';
import { downloadCSV, formatDateTime, formatINR } from '@/lib/format';
import { AnomalyAlert } from '@/types';

export default function AnomaliesPage() {
  const router = useRouter();
  const { anomalies, updateAnomalyStatus, triggerSandboxScenario } = useFinNexusStore();
  const [selected, setSelected] = useState<AnomalyAlert | null>(anomalies[0] ?? null);
  const [noteInput, setNoteInput] = useState('');

  const stats = useMemo(() => {
    const total = anomalies.length;
    const highRisk = anomalies.filter((a) => a.riskScore >= 80).length;
    const duplicates = anomalies.filter((a) => a.detectionType === 'near_duplicate').length;
    const unusual = anomalies.filter((a) => a.detectionType === 'unusual_amount').length;
    const resolved = anomalies.filter((a) => a.status === 'reviewed' || a.status === 'dismissed').length;
    const pending = anomalies.filter((a) => a.status === 'pending').length;
    return { total, highRisk, duplicates, unusual, resolved, pending };
  }, [anomalies]);

  const activeAlert = anomalies.find((a) => a.id === selected?.id) ?? anomalies[0] ?? null;

  // Live ids are long UUIDs; the first part is enough to tell them apart.
  const shortId = (id: string) => (LIVE ? `#${id.slice(0, 8)}` : id);
  const moduleFor = (accountId: string) =>
    accountId === 'acc_business_01'
      ? '/business?tab=expenses'
      : /teen|parent/.test(accountId)
        ? '/family/parent'
        : '/personal';

  const handleExportIncident = () => {
    downloadCSV(
      'finnexus-anomaly-incident-report.csv',
      ['Alert ID', 'Transaction ID', 'Merchant', 'Amount (INR)', 'Risk Score', 'Type', 'Status', 'Reason'],
      anomalies.map((a) => [
        a.id,
        a.transactionId,
        a.merchant,
        (a.amountPaise / 100).toFixed(2),
        a.riskScore,
        a.detectionType,
        a.status,
        a.reason,
      ])
    );
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight">Fraud & Anomaly Center</h1>
          <p className="text-xs sm:text-sm text-[var(--text-secondary)]">
            Near-duplicate similarity detection, statistical deviation monitoring & operator investigation workflow
          </p>
        </div>
        <div className="flex gap-2">
          <button
            onClick={() => triggerSandboxScenario('duplicate_payment')}
            className="px-3 py-1.5 rounded-lg bg-[#FFB547]/15 border border-[#FFB547]/35 text-[#FFB547] text-xs font-semibold"
          >
            Inject Anomaly Event
          </button>
          <button
            onClick={handleExportIncident}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg surface-elevated text-xs font-medium"
          >
            <Download className="h-3.5 w-3.5" /> Export Incident Report
          </button>
        </div>
      </div>

      {/* 6 Risk Overview Metrics */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        <MetricKpiCard label="Total Anomalies" value={stats.total} accent="#38D9FF" icon={<ShieldAlert className="h-4 w-4" />} />
        <MetricKpiCard label="High-Risk Alerts" value={stats.highRisk} accent="#FF5B70" />
        <MetricKpiCard label="Near-Duplicates" value={stats.duplicates} accent="#FFB547" />
        <MetricKpiCard label="Unusual Spending" value={stats.unusual} accent="#9B7CFF" />
        <MetricKpiCard label="Resolved Alerts" value={stats.resolved} accent="#24D6A1" />
        <MetricKpiCard label="Pending Review" value={stats.pending} accent="#FFB547" />
      </div>

      {/* Table + Investigation Panel */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
        <PanelCard
          className="xl:col-span-7"
          title="Risk Transaction Table"
          subtitle="Flagged events require verification — anomalies are not automatically labeled as proven fraud"
        >
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[var(--border-subtle)] text-[var(--text-muted)]">
                  <th className="py-2 pr-3">Txn ID</th>
                  <th className="py-2 pr-3">User / Account</th>
                  <th className="py-2 pr-3">Merchant</th>
                  <th className="py-2 pr-3">Amount</th>
                  <th className="py-2 pr-3">Score</th>
                  <th className="py-2 pr-3">Type</th>
                  <th className="py-2">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-subtle)]">
                {anomalies.map((a) => (
                  <tr
                    key={a.id}
                    onClick={() => setSelected(a)}
                    className={`cursor-pointer transition-colors ${
                      activeAlert?.id === a.id ? 'bg-[#38D9FF]/10' : 'hover:bg-[var(--surface-2)]/60'
                    }`}
                  >
                    <td className="py-2.5 pr-3 font-mono text-[11px]" title={a.transactionId}>{shortId(a.transactionId)}</td>
                    <td className="py-2.5 pr-3">{a.userName}</td>
                    <td className="py-2.5 pr-3 font-medium">{a.merchant}</td>
                    <td className="py-2.5 pr-3 font-mono font-semibold">{formatINR(a.amountPaise)}</td>
                    <td className="py-2.5 pr-3">
                      <span
                        className={`font-mono font-bold ${
                          a.riskScore >= 80 ? 'text-[#FF5B70]' : a.riskScore >= 60 ? 'text-[#FFB547]' : 'text-[#38D9FF]'
                        }`}
                      >
                        {a.riskScore}/100
                      </span>
                    </td>
                    <td className="py-2.5 pr-3 capitalize">{a.detectionType.replaceAll('_', ' ')}</td>
                    <td className="py-2.5">
                      <StatusPill
                        variant={
                          a.status === 'reviewed'
                            ? 'success'
                            : a.status === 'dismissed'
                            ? 'neutral'
                            : 'warning'
                        }
                      >
                        {a.status}
                      </StatusPill>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {anomalies.length === 0 && (
              <p className="py-4 text-xs text-[var(--text-muted)]">Nothing has been flagged.</p>
            )}
          </div>
        </PanelCard>

        <PanelCard
          className="xl:col-span-5"
          title="Anomaly Investigation Detail"
          subtitle={activeAlert ? `Inspecting ${shortId(activeAlert.transactionId)}` : 'Select an alert'}
        >
          {activeAlert ? (
            <div className="space-y-3 text-xs">
              <div className="rounded-xl surface-elevated p-3.5 space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-sm">{activeAlert.merchant}</span>
                  <StatusPill variant={activeAlert.severity === 'high' || activeAlert.severity === 'critical' ? 'danger' : 'warning'}>
                    {activeAlert.severity} severity
                  </StatusPill>
                </div>
                <div className="font-mono text-lg font-bold text-[#FF5B70]">{formatINR(activeAlert.amountPaise)}</div>
                <div className="text-[11px] text-[var(--text-muted)]">{formatDateTime(activeAlert.timestamp)}</div>
              </div>

              <div className="space-y-2">
                <div>
                  <div className="text-[10px] uppercase tracking-wider text-[var(--text-muted)]">Reason for Detection</div>
                  <p className="text-[var(--text-secondary)] mt-0.5">{activeAlert.reason}</p>
                </div>
                <div>
                  <div className="text-[10px] uppercase tracking-wider text-[var(--text-muted)]">Historical Baseline</div>
                  <p className="text-[var(--text-secondary)] mt-0.5">{activeAlert.historicalPattern}</p>
                </div>
                <div>
                  <div className="text-[10px] uppercase tracking-wider text-[var(--text-muted)]">Agent Explanation</div>
                  <p className="text-[var(--text-secondary)] mt-0.5">{activeAlert.agentExplanation}</p>
                </div>
                <div className="flex flex-wrap gap-1.5 pt-1">
                  {activeAlert.riskIndicators.map((ind) => (
                    <span key={ind} className="px-2 py-0.5 rounded bg-[#FF5B70]/12 text-[#FF5B70] text-[10px]">
                      {ind}
                    </span>
                  ))}
                </div>
              </div>

              {activeAlert.investigationNotes.length > 0 && (
                <div className="rounded-lg bg-[var(--bg-primary)]/60 p-2.5 space-y-1">
                  <div className="text-[10px] text-[var(--text-muted)]">Investigation Notes</div>
                  {activeAlert.investigationNotes.map((n, i) => (
                    <div key={i} className="text-[11px]">• {n}</div>
                  ))}
                </div>
              )}

              <div className="flex gap-2">
                <input
                  value={noteInput}
                  onChange={(e) => setNoteInput(e.target.value)}
                  placeholder="Add investigation note..."
                  className="flex-1 rounded-lg surface-elevated px-2.5 py-1.5"
                />
                <button
                  onClick={() => {
                    if (!noteInput.trim()) return;
                    updateAnomalyStatus(activeAlert.id, activeAlert.status, noteInput.trim());
                    setNoteInput('');
                  }}
                  className="px-3 py-1.5 rounded-lg surface-elevated text-[#38D9FF] font-medium"
                >
                  Save Note
                </button>
              </div>

              <div className="grid grid-cols-3 gap-2 pt-1">
                <button
                  onClick={() => updateAnomalyStatus(activeAlert.id, 'reviewed')}
                  className="inline-flex items-center justify-center gap-1 py-1.5 rounded-lg bg-[#24D6A1] text-[#080B12] font-semibold"
                >
                  <CheckCircle2 className="h-3.5 w-3.5" /> Reviewed
                </button>
                <button
                  onClick={() => updateAnomalyStatus(activeAlert.id, 'dismissed')}
                  className="inline-flex items-center justify-center gap-1 py-1.5 rounded-lg surface-elevated text-[var(--text-secondary)]"
                >
                  <XCircle className="h-3.5 w-3.5" /> Dismiss
                </button>
                <button
                  onClick={() => router.push(moduleFor(activeAlert.accountId))}
                  className="py-1.5 rounded-lg bg-[#5378FF]/20 text-[#38D9FF] font-medium"
                >
                  Open Module
                </button>
              </div>
            </div>
          ) : (
            <div className="text-xs text-[var(--text-muted)]">No alerts found.</div>
          )}
        </PanelCard>
      </div>

      {/* Interactive Risk Relationship Graph */}
      <PanelCard
        title="Transaction Relationship Risk Graph"
        subtitle="Visualizes connections between accounts, merchants & related transactions"
      >
        <div className="overflow-x-auto">
          <svg viewBox="0 0 760 200" className="w-full min-w-[560px] h-48">
            <line x1="120" y1="100" x2="340" y2="55" stroke="#FF5B70" strokeWidth="2" strokeDasharray="4 4" />
            <line x1="120" y1="100" x2="340" y2="145" stroke="#FF5B70" strokeWidth="2" />
            <line x1="340" y1="55" x2="590" y2="100" stroke="#FFB547" strokeWidth="1.8" />
            <line x1="340" y1="145" x2="590" y2="100" stroke="#FFB547" strokeWidth="1.8" />

            <g>
              <rect x="30" y="75" width="160" height="50" rx="10" fill="#1B2333" stroke="#38D9FF" />
              <text x="45" y="97" fill="#F1F5F9" fontSize="11" fontWeight="600">Business Account</text>
              <text x="45" y="113" fill="#94A3B8" fontSize="9.5">acc_business_01</text>
            </g>

            <g>
              <rect x="270" y="30" width="150" height="46" rx="10" fill="#1B2333" stroke="#FFB547" />
              <text x="285" y="51" fill="#F1F5F9" fontSize="11" fontWeight="600">txn_1009 (11:10)</text>
              <text x="285" y="66" fill="#FFB547" fontSize="9.5">₹28,900 • Score 86</text>
            </g>

            <g>
              <rect x="270" y="122" width="150" height="46" rx="10" fill="#1B2333" stroke="#FF5B70" />
              <text x="285" y="143" fill="#F1F5F9" fontSize="11" fontWeight="600">txn_1010 (11:14)</text>
              <text x="285" y="158" fill="#FF5B70" fontSize="9.5">₹28,900 • Score 91</text>
            </g>

            <g>
              <rect x="520" y="75" width="205" height="50" rx="10" fill="#1B2333" stroke="#9B7CFF" />
              <text x="535" y="97" fill="#F1F5F9" fontSize="11" fontWeight="600">Flipkart Wholesale</text>
              <text x="535" y="113" fill="#94A3B8" fontSize="9.5">4-min gap • Distinct idempotency_key</text>
            </g>
          </svg>
        </div>
      </PanelCard>
    </div>
  );
}

