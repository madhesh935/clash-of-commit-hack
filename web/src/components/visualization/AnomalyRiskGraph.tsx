'use client';

import React, { useMemo, useState } from 'react';
import * as d3 from 'd3';
import { formatDateTime, formatINR } from '@/lib/format';
import type { Account, AnomalyAlert, Transaction } from '@/types';

interface GraphNode {
  id: string;
  col: 0 | 1 | 2 | 3;
  x: number;
  y: number;
  w: number;
  h: number;
  title: string;
  subtitle: string;
  detail: string;
  stroke: string;
  badge?: string;
  alertRef?: AnomalyAlert;
}

interface GraphEdge {
  id: string;
  source: string;
  target: string;
  color: string;
  dashed?: boolean;
  label?: string;
}

const trim = (s: string, max: number) => (s.length > max ? `${s.slice(0, max - 1)}…` : s);

export function AnomalyRiskGraph({
  activeAlert,
  anomalies,
  transactions,
  accounts,
  onSelectAlert,
}: {
  activeAlert: AnomalyAlert | null;
  anomalies: AnomalyAlert[];
  transactions: Transaction[];
  accounts: Account[];
  onSelectAlert: (alert: AnomalyAlert) => void;
}) {
  const [hoveredId, setHoveredId] = useState<string | null>(null);

  const { nodes, edges, viewHeight, summaryNote } = useMemo(() => {
    if (!activeAlert) {
      return { nodes: [] as GraphNode[], edges: [] as GraphEdge[], viewHeight: 200, summaryNote: '' };
    }

    const account = accounts.find((a) => a.id === activeAlert.accountId);
    const shortId = (id: string) => (id.length > 14 ? `#${id.slice(0, 8)}` : id);

    // Collect flagged & related transactions / sibling anomalies dynamically
    const txEntries: {
      id: string;
      label: string;
      amountPaise: number;
      timestamp: string;
      isPrimary: boolean;
      score?: number;
      alertRef?: AnomalyAlert;
    }[] = [];

    const seenIds = new Set<string>();
    const addEntry = (entry: (typeof txEntries)[number]) => {
      if (seenIds.has(entry.id) || txEntries.length >= 3) return;
      seenIds.add(entry.id);
      txEntries.push(entry);
    };

    // Sibling anomalies on same merchant or same account
    const siblingAnomalies = anomalies.filter(
      (a) =>
        a.id === activeAlert.id ||
        (a.accountId === activeAlert.accountId && a.merchant === activeAlert.merchant)
    );
    for (const a of siblingAnomalies) {
      addEntry({
        id: a.transactionId,
        label: shortId(a.transactionId),
        amountPaise: a.amountPaise,
        timestamp: a.timestamp,
        isPrimary: a.id === activeAlert.id,
        score: a.riskScore,
        alertRef: a,
      });
    }

    // Related transactions explicitly referenced or matching merchant on the same account
    for (const rid of activeAlert.relatedTransactionIds) {
      const tx = transactions.find((t) => t.id === rid || t.id.startsWith(`${rid}:`));
      if (tx) {
        addEntry({
          id: tx.id,
          label: shortId(tx.id),
          amountPaise: tx.amountPaise,
          timestamp: tx.date,
          isPrimary: tx.id === activeAlert.transactionId || tx.id.startsWith(`${activeAlert.transactionId}:`),
          score: tx.anomalyScore,
        });
      }
    }

    if (txEntries.length < 2) {
      const peerTx = transactions.filter(
        (t) =>
          t.accountId === activeAlert.accountId &&
          t.merchant.toLowerCase() === activeAlert.merchant.toLowerCase()
      );
      for (const tx of peerTx) {
        addEntry({
          id: tx.id,
          label: shortId(tx.id),
          amountPaise: tx.amountPaise,
          timestamp: tx.date,
          isPrimary: false,
          score: tx.anomalyScore,
        });
      }
    }

    txEntries.sort((a, b) => Date.parse(a.timestamp) - Date.parse(b.timestamp));

    const signals = activeAlert.riskIndicators.slice(0, 3);
    const maxRows = Math.max(txEntries.length, signals.length, 1);
    const height = Math.max(210, maxRows * 68 + 36);
    const midY = height / 2;

    const placedNodes: GraphNode[] = [];
    const placedEdges: GraphEdge[] = [];

    // Column 0: Source Account
    const accNodeId = `acc:${activeAlert.accountId}`;
    placedNodes.push({
      id: accNodeId,
      col: 0,
      x: 20,
      y: midY - 28,
      w: 175,
      h: 56,
      title: trim(account?.name ?? activeAlert.accountId, 22),
      subtitle: `${activeAlert.userName} • ${account ? formatINR(account.balancePaise, { compact: true }) : activeAlert.accountId}`,
      detail: `Originating account (${activeAlert.accountId}) owned by ${activeAlert.userName}`,
      stroke: '#38D9FF',
      badge: 'SOURCE',
    });

    // Column 1: Flagged & Related Transactions
    const txGap = 68;
    const txStartY = midY - ((txEntries.length - 1) * txGap) / 2 - 26;
    const txNodeIds: string[] = [];

    txEntries.forEach((tx, idx) => {
      const nodeId = `txn:${tx.id}`;
      txNodeIds.push(nodeId);
      const y = txStartY + idx * txGap;
      const color = tx.isPrimary ? '#FF5B70' : '#FFB547';
      const timeLabel = new Date(tx.timestamp).toLocaleTimeString('en-IN', {
        hour: '2-digit',
        minute: '2-digit',
      });
      placedNodes.push({
        id: nodeId,
        col: 1,
        x: 245,
        y,
        w: 195,
        h: 52,
        title: `${tx.label} (${timeLabel})`,
        subtitle: `${formatINR(tx.amountPaise)}${tx.score ? ` • Score ${tx.score}` : ' • Baseline'}`,
        detail: `${tx.isPrimary ? 'Primary flagged transaction' : 'Related comparison transaction'} on ${formatDateTime(tx.timestamp)}${tx.alertRef ? ' — click node to inspect this alert' : ''}`,
        stroke: color,
        badge: tx.isPrimary ? 'FLAGGED' : 'LINKED',
        alertRef: tx.alertRef,
      });

      placedEdges.push({
        id: `${accNodeId}->${nodeId}`,
        source: accNodeId,
        target: nodeId,
        color,
        dashed: !tx.isPrimary,
      });
    });

    // Column 2: Merchant / Counterparty
    const merchNodeId = `merch:${activeAlert.merchant}`;
    const totalLinkedPaise = txEntries.reduce((s, t) => s + t.amountPaise, 0);
    let gapNote = activeAlert.detectionType.replaceAll('_', ' ');
    if (txEntries.length >= 2) {
      const mins = Math.max(
        0,
        Math.round(
          (Date.parse(txEntries[txEntries.length - 1].timestamp) - Date.parse(txEntries[0].timestamp)) /
            60_000
        )
      );
      if (!Number.isNaN(mins)) {
        gapNote = mins < 60 ? `${mins}-min gap • ${txEntries.length} txns` : `${Math.round(mins / 60)}h span • ${txEntries.length} txns`;
      }
    }

    placedNodes.push({
      id: merchNodeId,
      col: 2,
      x: 495,
      y: midY - 28,
      w: 190,
      h: 56,
      title: trim(activeAlert.merchant, 22),
      subtitle: `${gapNote} • ${formatINR(totalLinkedPaise, { compact: true })}`,
      detail: `Counterparty merchant "${activeAlert.merchant}" (${activeAlert.detectionType.replaceAll('_', ' ')})`,
      stroke: '#9B7CFF',
      badge: 'MERCHANT',
    });

    txNodeIds.forEach((tid, idx) => {
      const isPrim = txEntries[idx]?.isPrimary;
      placedEdges.push({
        id: `${tid}->${merchNodeId}`,
        source: tid,
        target: merchNodeId,
        color: isPrim ? '#FF5B70' : '#FFB547',
        dashed: !isPrim,
      });
    });

    // Column 3: Risk Signals
    const sigGap = 58;
    const sigStartY = midY - ((signals.length - 1) * sigGap) / 2 - 21;
    signals.forEach((sig, idx) => {
      const sigId = `sig:${idx}`;
      placedNodes.push({
        id: sigId,
        col: 3,
        x: 735,
        y: sigStartY + idx * sigGap,
        w: 185,
        h: 42,
        title: trim(sig, 24),
        subtitle: `Signal #${idx + 1} • ${activeAlert.severity.toUpperCase()}`,
        detail: `Risk indicator: ${sig}`,
        stroke: '#FF5B70',
      });
      placedEdges.push({
        id: `${merchNodeId}->${sigId}`,
        source: merchNodeId,
        target: sigId,
        color: '#9B7CFF',
        dashed: true,
      });
    });

    return {
      nodes: placedNodes,
      edges: placedEdges,
      viewHeight: height,
      summaryNote: `${activeAlert.merchant}: ${gapNote} • Risk Score ${activeAlert.riskScore}/100 (${activeAlert.status})`,
    };
  }, [activeAlert, anomalies, transactions, accounts]);

