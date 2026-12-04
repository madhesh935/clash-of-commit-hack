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

