'use client';

import React, { useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { CheckCircle2, Download, ShieldAlert, XCircle } from 'lucide-react';
import { useFinNexusStore } from '@/store/useFinNexusStore';
import { useShallow } from 'zustand/react/shallow';
import { LIVE } from '@/services/api/client';
import { MetricKpiCard, PanelCard, StatusPill } from '@/components/shared/UIPrimitives';
import { downloadCSV, formatDateTime, formatINR } from '@/lib/format';
import { AnomalyRiskGraph } from '@/components/visualization/AnomalyRiskGraph';
import { AnomalyAlert } from '@/types';

export default function AnomaliesPage() {
  const router = useRouter();
  const { accounts, transactions, anomalies, updateAnomalyStatus, triggerSandboxScenario } = useFinNexusStore(
    useShallow((s) => ({ accounts: s.accounts, transactions: s.transactions, anomalies: s.anomalies, updateAnomalyStatus: s.updateAnomalyStatus, triggerSandboxScenario: s.triggerSandboxScenario }))
  );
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
    <div className="space-y-3.5">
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

      {/* Main Content: Interactive Risk Relationship Graph + Side Explanation */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-stretch">
        <PanelCard
          className="xl:col-span-8 flex flex-col h-full"
          title="Transaction Relationship Risk Graph"
          subtitle="Dynamic flow connecting source account, flagged/related transactions, merchant & risk signals"
          action={
            anomalies.length > 1 && (
              <div className="flex flex-wrap gap-1">
                {anomalies.slice(0, 4).map((a) => {
                  const isCurrent = activeAlert?.id === a.id;
                  return (
                    <button
                      key={a.id}
                      type="button"
                      onClick={() => setSelected(a)}
                      className={`px-2 py-1 rounded-md text-[11px] font-medium transition-colors ${
                        isCurrent
                          ? 'bg-[#38D9FF] text-[#080B12] font-semibold'
                          : 'surface-elevated text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                      }`}
                    >
                      {shortId(a.transactionId)}
                    </button>
                  );
                })}
              </div>
            )
          }
          glass
        >
          <div className="flex-1 flex flex-col justify-center">
            <AnomalyRiskGraph
              activeAlert={activeAlert}
              anomalies={anomalies}
              transactions={transactions}
              accounts={accounts}
              onSelectAlert={setSelected}
            />
          </div>
        </PanelCard>

        <PanelCard
          className="xl:col-span-4 flex flex-col h-full"
          title="Anomaly Investigation Detail"
          subtitle={activeAlert ? `Inspecting ${shortId(activeAlert.transactionId)}` : 'Select an alert'}
        >
          {activeAlert ? (
            <div className="flex-1 flex flex-col justify-between space-y-3 text-xs">
              <div className="space-y-3">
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
              </div>

              <div className="space-y-2 pt-2 border-t border-[var(--border-subtle)]">
                <div className="flex gap-2">
                  <input
                    aria-label="Investigation note"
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
            </div>
          ) : (
            <div className="text-xs text-[var(--text-muted)]">No alerts found.</div>
          )}
        </PanelCard>
      </div>

      {/* Full-Width Risk Transaction Table */}
      <PanelCard
        title="Risk Transaction Table"
        subtitle="Flagged events require verification — click any row to inspect its relationship flow above"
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
                  tabIndex={0}
                  aria-selected={activeAlert?.id === a.id}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      setSelected(a);
                    }
                  }}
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
    </div>
  );
}

