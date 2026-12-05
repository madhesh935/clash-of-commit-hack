'use client';

import React, { useMemo, useState } from 'react';
import {
  Briefcase,
  Check,
  ChevronRight,
  Download,
  FileSpreadsheet,
  FileText,
  Layers,
  Printer,
  ShieldCheck,
  Users,
  Wallet,
} from 'lucide-react';
import { useFinNexusStore } from '@/store/useFinNexusStore';
import { useShallow } from 'zustand/react/shallow';
import { PanelCard, StatusPill } from '@/components/shared/UIPrimitives';
import { downloadCSV, formatDateShort, formatINR } from '@/lib/format';
import type { AccountContext } from '@/types';

interface ReportDataset {
  id: string;
  title: string;
  desc: string;
  tag: string;
  headers: string[];
  rows: (string | number)[][];
}

const PORTAL_META: Record<
  AccountContext,
  { label: string; badge: string; accent: string; icon: React.ComponentType<{ className?: string }> }
> = {
  personal: { label: 'Personal', badge: 'Personal Portal', accent: '#38D9FF', icon: Wallet },
  family: { label: 'Family', badge: 'Family Portal', accent: '#9B7CFF', icon: Users },
  business: { label: 'Business', badge: 'Business Portal', accent: '#24D6A1', icon: Briefcase },
  all: { label: 'Unified', badge: 'All Portals', accent: '#5378FF', icon: Layers },
};

export default function ReportsPage() {
  const {
    activeContext,
    accounts,
    transactions,
    budgets,
    investments,
    family,
    allowances,
    approvals,
    goals,
    business,
    inventory,
    receivables,
    payables,
    anomalies,
    pushToast,
  } = useFinNexusStore(
    useShallow((s) => ({ activeContext: s.activeContext, accounts: s.accounts, transactions: s.transactions, budgets: s.budgets, investments: s.investments, family: s.family, allowances: s.allowances, approvals: s.approvals, goals: s.goals, business: s.business, inventory: s.inventory, receivables: s.receivables, payables: s.payables, anomalies: s.anomalies, pushToast: s.pushToast }))
  );

  const [portalOverride, setPortalOverride] = useState<{ base: AccountContext; value: AccountContext } | null>(null);
  const [bilingualLang, setBilingualLang] = useState<'English' | 'Tamil' | 'Hindi'>('English');
  const [selectedReportId, setSelectedReportId] = useState<string>('');

  const portalFilter = portalOverride?.base === activeContext ? portalOverride.value : activeContext;

  const portalAccounts = useMemo(() => {
    if (portalFilter === 'personal') {
      return accounts.filter((a) => a.type === 'personal' || a.type === 'savings');
    }
    if (portalFilter === 'family') {
      return accounts.filter((a) => a.type === 'family_parent' || a.type === 'family_teen');
    }
    if (portalFilter === 'business') {
      return accounts.filter((a) => a.type === 'business');
    }
    return accounts;
  }, [accounts, portalFilter]);

  const portalAccountIds = useMemo(() => new Set(portalAccounts.map((a) => a.id)), [portalAccounts]);

  const portalTransactions = useMemo(
    () =>
      portalFilter === 'all'
        ? transactions
        : transactions.filter((t) => portalAccountIds.has(t.accountId)),
    [transactions, portalFilter, portalAccountIds]
  );

  const portalAnomalies = useMemo(
    () =>
      portalFilter === 'all'
        ? anomalies
        : anomalies.filter((a) => portalAccountIds.has(a.accountId)),
    [anomalies, portalFilter, portalAccountIds]
  );

  const reports: ReportDataset[] = useMemo(() => {
    const txnRows = (list: typeof transactions) =>
      list.map((t) => [
        formatDateShort(t.date),
        t.merchant,
        t.category,
        t.accountName,
        t.type.toUpperCase(),
        (t.amountPaise / 100).toFixed(2),
        t.status,
      ]);

    const anomalyRows = (list: typeof anomalies) =>
      list.map((a) => [
        a.id.slice(0, 12),
        a.merchant,
        (a.amountPaise / 100).toFixed(2),
        `${a.riskScore}/100`,
        a.status,
        a.reason,
      ]);

    if (portalFilter === 'personal') {
      const personalBudgets = budgets.filter(
        (b) => b.accountId === 'acc_personal_01' || portalAccountIds.has(b.accountId)
      );
      return [
        {
          id: 'personal_statement',
          title: 'Personal Account Statement',
          desc: 'Checking & reserve vault transactions with categories',
          tag: 'Ledger',
          headers: ['Date', 'Merchant', 'Category', 'Account', 'Type', 'Amount (INR)', 'Status'],
          rows: txnRows(portalTransactions),
        },
        {
          id: 'personal_budgets',
          title: 'Category Budgets & Variance',
          desc: 'Monthly spending limits vs actual utilization',
          tag: 'Budgets',
          headers: ['Category', 'Limit (INR)', 'Spent (INR)', 'Remaining (INR)', 'Utilization'],
          rows: personalBudgets.map((b) => [
            b.category,
            (b.limitPaise / 100).toFixed(2),
            (b.spentPaise / 100).toFixed(2),
            (Math.max(0, b.limitPaise - b.spentPaise) / 100).toFixed(2),
            `${Math.round((b.spentPaise / Math.max(1, b.limitPaise)) * 100)}%`,
          ]),
        },
        {
          id: 'personal_investments',
          title: 'Investment Portfolio & SIPs',
          desc: 'Mutual funds, equity, gold & EPF performance',
          tag: 'Wealth',
          headers: ['Holding', 'Category', 'Invested (INR)', 'Current Value (INR)', 'CAGR'],
          rows: investments.map((inv) => [
            inv.name,
            inv.category,
            (inv.investedPaise / 100).toFixed(2),
            (inv.currentValuePaise / 100).toFixed(2),
            `${inv.cagrPct}%`,
          ]),
        },
        {
          id: 'personal_anomalies',
          title: 'Personal Security Alerts',
          desc: 'Flagged personal card & UPI transactions',
          tag: 'Audit',
          headers: ['Alert ID', 'Merchant', 'Amount (INR)', 'Risk Score', 'Status', 'Reason'],
          rows: anomalyRows(portalAnomalies),
        },
      ];
    }

    if (portalFilter === 'family') {
      const familyGoals = goals.filter(
        (g) =>
          g.accountId === 'acc_parent_01' ||
          g.accountId === 'acc_family_01' ||
          g.category === 'Education' ||
          g.category === 'Travel'
      );
      return [
        {
          id: 'family_ledger',
          title: 'Household & Teen Ledger',
          desc: 'Parent vault and teen wallet spending statement',
          tag: 'Ledger',
          headers: ['Date', 'Merchant', 'Category', 'Wallet', 'Type', 'Amount (INR)', 'Status'],
          rows: txnRows(portalTransactions),
        },
        {
          id: 'family_allowances',
          title: 'Teen Allowances & Caps',
          desc: 'Monthly pocket money, spending limits & blocked categories',
          tag: 'Governance',
          headers: ['Member', 'Allowance (INR)', 'Frequency', 'Cap (INR)', 'Status', 'Restrictions'],
          rows: allowances.map((a) => [
            a.memberName,
            (a.monthlyAllowancePaise / 100).toFixed(2),
            a.frequency,
            (a.spendingLimitPaise / 100).toFixed(2),
            a.status,
            a.categoryRestrictions.join('; ') || 'None',
          ]),
        },
        {
          id: 'family_approvals',
          title: 'Purchase Approval Decisions',
          desc: 'Teen purchase requests, guardian verdicts & notes',
          tag: 'Approvals',
          headers: ['Date', 'Teen', 'Merchant', 'Category', 'Amount (INR)', 'Decision'],
          rows: approvals.map((req) => [
            formatDateShort(req.requestDate),
            req.teenName,
            req.merchant,
            req.category,
            (req.requestedAmountPaise / 100).toFixed(2),
            req.status,
          ]),
        },
        {
          id: 'family_goals',
          title: 'Shared Family Goals',
          desc: 'Education & household milestone funding progress',
          tag: 'Planning',
          headers: ['Goal', 'Category', 'Saved (INR)', 'Target (INR)', 'Target Date', 'Priority'],
          rows: familyGoals.map((g) => [
            g.name,
            g.category,
            (g.savedAmountPaise / 100).toFixed(2),
            (g.targetAmountPaise / 100).toFixed(2),
            formatDateShort(g.targetDate),
            g.priority,
          ]),
        },
      ];
    }

    if (portalFilter === 'business') {
      return [
        {
          id: 'business_ledger',
          title: 'Business Cash-Flow Statement',
          desc: 'Operating collections, supplier payments & inflows',
          tag: 'Ledger',
          headers: ['Date', 'Counterparty', 'Category', 'Account', 'Type', 'Amount (INR)', 'Status'],
          rows: txnRows(portalTransactions),
        },
        {
          id: 'business_ar_ap',
          title: 'Receivables & Payables (AR/AP)',
          desc: 'Customer invoices due & scheduled supplier bills',
          tag: 'AR / AP',
          headers: ['Type', 'Party', 'Reference', 'Due Date', 'Amount (INR)', 'Status'],
          rows: [
            ...receivables.map((r) => [
              'Receivable',
              r.customer,
              r.invoiceNumber,
              formatDateShort(r.dueDate),
              (r.amountDuePaise / 100).toFixed(2),
              r.paymentStatus,
            ]),
            ...payables.map((p) => [
              'Payable',
              p.supplier,
              p.billNumber,
              formatDateShort(p.dueDate),
              (p.amountPaise / 100).toFixed(2),
              p.status,
            ]),
          ],
        },
        {
          id: 'business_inventory',
          title: 'Inventory Valuation Sheet',
          desc: 'SKU stock counts, unit cost & reorder warnings',
          tag: 'Inventory',
          headers: ['SKU', 'Product', 'Stock', 'Reorder Level', 'Unit Cost (INR)', 'Status'],
          rows: inventory.map((i) => [
            i.sku,
            i.productName,
            i.currentStock,
            i.reorderLevel,
            (i.unitCostPaise / 100).toFixed(2),
            i.status,
          ]),
        },
        {
          id: 'business_anomalies',
          title: 'Business Risk Audit',
          desc: 'Duplicate payment checks & vendor risk flags',
          tag: 'Audit',
          headers: ['Alert ID', 'Vendor', 'Amount (INR)', 'Risk Score', 'Status', 'Reason'],
          rows: anomalyRows(portalAnomalies),
        },
      ];
    }

    return [
      {
        id: 'unified_ledger',
        title: 'Consolidated Account Statement',
        desc: 'All personal, family & business transactions',
        tag: 'All Ledger',
        headers: ['Date', 'Merchant', 'Category', 'Account', 'Type', 'Amount (INR)', 'Status'],
        rows: txnRows(transactions),
      },
      {
        id: 'unified_accounts',
        title: 'Account Balance Summary',
        desc: 'Consolidated balances across every linked vault',
        tag: 'Accounts',
        headers: ['Account', 'Portal', 'Balance (INR)', 'Inflow (INR)', 'Outflow (INR)'],
        rows: accounts.map((a) => [
          a.name,
          a.type.replace('_', ' '),
          (a.balancePaise / 100).toFixed(2),
          (a.monthlyInflowPaise / 100).toFixed(2),
          (a.monthlyOutflowPaise / 100).toFixed(2),
        ]),
      },
      {
        id: 'unified_investments',
        title: 'Investment Portfolio Report',
        desc: 'Complete holdings, cost basis & annualized CAGR',
        tag: 'Wealth',
        headers: ['Holding', 'Category', 'Invested (INR)', 'Current Value (INR)', 'CAGR'],
        rows: investments.map((inv) => [
          inv.name,
          inv.category,
          (inv.investedPaise / 100).toFixed(2),
          (inv.currentValuePaise / 100).toFixed(2),
          `${inv.cagrPct}%`,
        ]),
      },
      {
        id: 'unified_anomalies',
        title: 'Anomaly Audit Report',
        desc: 'All security alerts, risk scores & investigation verdicts',
        tag: 'Audit',
        headers: ['Alert ID', 'Merchant', 'Amount (INR)', 'Risk Score', 'Status', 'Reason'],
        rows: anomalyRows(anomalies),
      },
    ];
  }, [
    portalFilter,
    portalTransactions,
    portalAnomalies,
    portalAccountIds,
    budgets,
    investments,
    goals,
    allowances,
    approvals,
    receivables,
    payables,
    inventory,
    transactions,
    accounts,
    anomalies,
  ]);

  const activeReport = reports.find((r) => r.id === selectedReportId) ?? reports[0];

  const portalSummary = useMemo(() => {
    const portalBalancePaise = portalAccounts.reduce((s, a) => s + a.balancePaise, 0);
    const portalVolumePaise = portalTransactions.reduce((s, t) => s + t.amountPaise, 0);
    const meta = PORTAL_META[portalFilter];

    if (portalFilter === 'personal') {
      const inflow = portalAccounts.reduce((s, a) => s + a.monthlyInflowPaise, 0);
      const outflow = portalAccounts.reduce((s, a) => s + a.monthlyOutflowPaise, 0);
      const net = formatINR(inflow - outflow);
      return {
        kpis: [
          { label: 'Personal Cash', value: formatINR(portalBalancePaise) },
          { label: 'Net Monthly Flow', value: net },
          { label: 'Tracked Spend', value: formatINR(outflow) },
        ],
        summaryText: {
          English: `Personal balance stands at ${formatINR(portalBalancePaise)} with ${net} monthly net savings across ${portalTransactions.length} transactions.`,
          Tamil: `தனிப்பட்ட இருப்பு ${formatINR(portalBalancePaise)} • மாதாந்திர நிகர சேமிப்பு ${net} (${portalTransactions.length} பரிவர்த்தனைகள்).`,
          Hindi: `व्यक्तिगत शेष ${formatINR(portalBalancePaise)} • मासिक शुद्ध बचत ${net} (${portalTransactions.length} लेन-देन).`,
        },
        meta,
      };
    }

    if (portalFilter === 'family') {
      const pending = approvals.filter((a) => a.status === 'pending').length;
      return {
        kpis: [
          { label: 'Family Vault Total', value: formatINR(family.totalBalancePaise || portalBalancePaise) },
          { label: 'Monthly Allowances', value: formatINR(family.combinedAllowancePaise) },
          { label: 'Pending Approvals', value: String(pending) },
        ],
        summaryText: {
          English: `Family vault holds ${formatINR(family.totalBalancePaise || portalBalancePaise)} with ${formatINR(family.combinedAllowancePaise)} allocated to teen allowances and ${pending} pending approval${pending === 1 ? '' : 's'}.`,
          Tamil: `குடும்ப நிதி இருப்பு ${formatINR(family.totalBalancePaise || portalBalancePaise)} • இளைஞர் உதவித்தொகை ${formatINR(family.combinedAllowancePaise)} • நிலுவை ஒப்புதல்கள்: ${pending}.`,
          Hindi: `पारिवारिक कुल शेष ${formatINR(family.totalBalancePaise || portalBalancePaise)} • किशोर भत्ता ${formatINR(family.combinedAllowancePaise)} • लंबित स्वीकृतियाँ: ${pending}.`,
        },
        meta,
      };
    }

    if (portalFilter === 'business') {
      return {
        kpis: [
          { label: 'Operating Cash', value: formatINR(business.availableCashPaise || portalBalancePaise) },
          { label: 'Pending Receivables', value: formatINR(business.pendingReceivablesPaise) },
          { label: 'Inventory Value', value: formatINR(business.inventoryValuePaise) },
        ],
        summaryText: {
          English: `${business.name} holds ${formatINR(business.availableCashPaise || portalBalancePaise)} operating cash, ${formatINR(business.pendingReceivablesPaise)} pending receivables, and ${formatINR(business.inventoryValuePaise)} in SKU stock.`,
          Tamil: `${business.name} வணிக இருப்பு ${formatINR(business.availableCashPaise || portalBalancePaise)} • வரவேண்டிய தொகை ${formatINR(business.pendingReceivablesPaise)} • சரக்கு மதிப்பு ${formatINR(business.inventoryValuePaise)}.`,
          Hindi: `${business.name} कार्यशील नकदी ${formatINR(business.availableCashPaise || portalBalancePaise)} • बकाया प्राप्य ${formatINR(business.pendingReceivablesPaise)} • इन्वेंटरी मूल्य ${formatINR(business.inventoryValuePaise)}.`,
        },
        meta,
      };
    }

    return {
      kpis: [
        { label: 'Consolidated Cash', value: formatINR(portalBalancePaise) },
        { label: 'Ledger Volume', value: formatINR(portalVolumePaise) },
        { label: 'Open Anomalies', value: String(anomalies.filter((a) => a.status === 'pending').length) },
      ],
      summaryText: {
        English: `Consolidated cash across ${accounts.length} accounts is ${formatINR(portalBalancePaise)} with ${formatINR(portalVolumePaise)} in tracked volume.`,
        Tamil: `அனைத்து கணக்குகளிலும் மொத்த இருப்பு ${formatINR(portalBalancePaise)} • மொத்த பரிவர்த்தனை மதிப்பு ${formatINR(portalVolumePaise)}.`,
        Hindi: `सभी खातों में कुल नकदी ${formatINR(portalBalancePaise)} • कुल लेन-देन राशि ${formatINR(portalVolumePaise)}.`,
      },
      meta,
    };
  }, [
    portalFilter,
    portalAccounts,
    portalTransactions,
    approvals,
    family,
    business,
    accounts.length,
    anomalies,
  ]);

  const handleDownloadCsv = (report: ReportDataset) => {
    downloadCSV(`finnexus-${report.id}.csv`, report.headers, report.rows);
    pushToast({
      title: 'Report exported',
      description: `${report.title} (${report.rows.length} rows) saved as CSV.`,
      variant: 'success',
    });
  };

  const handlePrintPdf = () => {
    if (typeof window !== 'undefined') window.print();
  };

  const PortalIcon = portalSummary.meta.icon;
  const accent = portalSummary.meta.accent;

  return (
    <div className="space-y-5">
      {/* Clean Header + Context Portal Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-xl sm:text-2xl font-bold tracking-tight">Reports & Exports</h1>
            <StatusPill variant="info">
              <PortalIcon className="h-3 w-3" /> {portalSummary.meta.badge}
            </StatusPill>
          </div>
          <p className="text-xs sm:text-sm text-[var(--text-secondary)]">
            Portal-scoped CSV and printable PDF statements
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 rounded-xl surface-elevated border border-[var(--border-subtle)] text-xs">
          {(['all', 'personal', 'family', 'business'] as AccountContext[]).map((ctx) => {
            const active = portalFilter === ctx;
            return (
              <button
                key={ctx}
                type="button"
                onClick={() => setPortalOverride({ base: activeContext, value: ctx })}
                className={`px-3 py-1.5 rounded-lg font-medium transition-colors ${
                  active
                    ? 'bg-[#38D9FF] text-[#080B12] font-semibold'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                {PORTAL_META[ctx].label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Top Portal Metrics Strip (Keeps Document Workspace Below Balanced) */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        {portalSummary.kpis.map((kpi) => (
          <div
            key={kpi.label}
            className="surface-card rounded-xl px-4 py-3 border border-[var(--border-subtle)] flex items-center justify-between gap-3"
          >
            <div>
              <div className="text-[10px] uppercase tracking-wider text-[var(--text-muted)]">{kpi.label}</div>
              <div className="font-mono font-bold text-base sm:text-lg mt-0.5 text-[var(--text-primary)]">
                {kpi.value}
              </div>
            </div>
            <div
              className="h-8 w-8 rounded-lg flex items-center justify-center shrink-0"
              style={{ backgroundColor: `${accent}18`, color: accent }}
            >
              <PortalIcon className="h-4 w-4" />
            </div>
          </div>
        ))}
      </div>

      {/* Matched-Height 2-Pane Document Studio */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-stretch">
        {/* Left: Report Templates Sidebar */}
        <PanelCard
          className="xl:col-span-4 flex flex-col h-full"
          title={`${portalSummary.meta.label} Statements`}
          subtitle="Select a template to preview & export"
        >
          <div className="flex-1 flex flex-col">
            <div className="space-y-2 flex-1">
              {reports.map((rep) => {
                const selected = activeReport.id === rep.id;
                return (
                  <button
                    key={rep.id}
                    type="button"
                    onClick={() => setSelectedReportId(rep.id)}
                    className={`w-full text-left rounded-xl p-3 border transition-all flex items-center justify-between gap-2.5 ${
                      selected
                        ? 'bg-[var(--surface-2)] border-[var(--border-strong)] shadow-sm'
                        : 'bg-[var(--bg-primary)]/40 border-[var(--border-subtle)] hover:bg-[var(--surface-2)]/60'
                    }`}
                    style={selected ? { borderLeftWidth: '3px', borderLeftColor: accent } : undefined}
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex items-center gap-2">
                        <FileSpreadsheet
                          className="h-3.5 w-3.5 shrink-0"
                          style={{ color: selected ? accent : 'var(--text-muted)' }}
                        />
                        <span className="text-xs font-semibold truncate text-[var(--text-primary)]">{rep.title}</span>
                      </div>
                      <p className="text-[11px] text-[var(--text-secondary)] line-clamp-1">{rep.desc}</p>
                      <div className="flex items-center gap-2 text-[10px] text-[var(--text-muted)]">
                        <span className="px-1.5 py-0.5 rounded bg-[var(--surface-1)]">{rep.tag}</span>
                        <span className="font-mono">{rep.rows.length} rows</span>
                      </div>
                    </div>
                    <ChevronRight
                      className={`h-4 w-4 shrink-0 transition-transform ${
                        selected ? 'translate-x-0.5 text-[#38D9FF]' : 'text-[var(--text-muted)]'
                      }`}
                    />
                  </button>
                );
              })}
            </div>

            {/* Pinned Left Footer matching Right Document Footer */}
            <div className="mt-4 pt-3 border-t border-[var(--border-subtle)] flex items-center justify-between gap-2 text-xs">
              <div className="text-[11px] text-[var(--text-muted)]">
                Format: <strong className="text-[var(--text-primary)]">CSV / PDF</strong>
              </div>
              <button
                type="button"
                onClick={() => handleDownloadCsv(activeReport)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg surface-elevated text-[11px] font-semibold text-[#38D9FF] hover:border-[#38D9FF]/40 border border-[var(--border-subtle)]"
              >
                <Download className="h-3 w-3" /> Quick Export
              </button>
            </div>
          </div>
        </PanelCard>

        {/* Right: Statement Letterhead Preview Sheet */}
        <PanelCard className="xl:col-span-8 flex flex-col h-full" glass>
          <div className="flex-1 flex flex-col">
            {/* Document Letterhead */}
            <div className="flex flex-wrap items-start justify-between gap-3 pb-4 border-b border-[var(--border-subtle)]">
              <div>
                <div className="flex items-center gap-2 text-[10px] font-mono uppercase tracking-widest text-[var(--text-muted)]">
                  <span>FINNEXUS STATEMENT</span>
                  <span>•</span>
                  <span style={{ color: accent }}>{portalSummary.meta.label}</span>
                  <span>•</span>
                  <span>04 DEC 2026</span>
                </div>
                <h2 className="text-base sm:text-lg font-bold tracking-tight mt-1 text-[var(--text-primary)]">
                  {activeReport.title}
                </h2>
                <p className="text-xs text-[var(--text-secondary)] mt-0.5">{activeReport.desc}</p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div className="flex items-center rounded-lg surface-elevated p-0.5 text-[11px] border border-[var(--border-subtle)]">
                  {(['English', 'Tamil', 'Hindi'] as const).map((lang) => (
                    <button
                      key={lang}
                      type="button"
                      onClick={() => setBilingualLang(lang)}
                      className={`px-2 py-1 rounded-md font-medium ${
                        bilingualLang === lang ? 'bg-[#5378FF] text-white' : 'text-[var(--text-secondary)]'
                      }`}
                    >
                      {lang === 'Tamil' ? 'தமிழ்' : lang === 'Hindi' ? 'हिन्दी' : 'EN'}
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={handlePrintPdf}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg surface-elevated text-xs font-medium hover:border-[#38D9FF]/40"
                >
                  <Printer className="h-3.5 w-3.5" /> Print / PDF
                </button>
                <button
                  type="button"
                  onClick={() => handleDownloadCsv(activeReport)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#38D9FF] text-[#080B12] text-xs font-semibold hover:opacity-90"
                >
                  <Download className="h-3.5 w-3.5" /> Download CSV
                </button>
              </div>
            </div>

            {/* Narrative Callout */}
            <div
              className="my-4 rounded-xl bg-[var(--bg-primary)]/55 px-3.5 py-3 text-xs space-y-1 border border-[var(--border-subtle)]"
              style={{ borderLeftWidth: '3px', borderLeftColor: accent }}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold flex items-center gap-1.5 text-[var(--text-primary)]">
                  <FileText className="h-3.5 w-3.5" style={{ color: accent }} /> Summary Note ({bilingualLang})
                </span>
                <span className="inline-flex items-center gap-1 text-[10px] text-[#24D6A1]">
                  <Check className="h-3 w-3" /> {portalSummary.meta.label} Scope
                </span>
              </div>
              <p className="text-[var(--text-secondary)] leading-relaxed">
                {portalSummary.summaryText[bilingualLang]}
              </p>
            </div>

            {/* Statement Rows Preview */}
            <div className="flex-1 flex flex-col">
              <div tabIndex={0} aria-label="Statements table" className="overflow-x-auto rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)]/35 flex-1">
                <table className="w-full text-left text-xs">
                  <thead className="bg-[var(--surface-2)] text-[10px] uppercase tracking-wider text-[var(--text-muted)]">
                    <tr>
                      {activeReport.headers.map((h) => (
                        <th key={h} className="py-2.5 px-3 font-semibold whitespace-nowrap">
                          {h}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--border-subtle)]">
                    {activeReport.rows.slice(0, 6).map((row, idx) => (
                      <tr key={idx} className="hover:bg-[var(--surface-2)]/50">
                        {row.map((cell, cIdx) => (
                          <td key={cIdx} className="py-2.5 px-3 whitespace-nowrap tabular-nums text-[var(--text-secondary)]">
                            {cell}
                          </td>
                        ))}
                      </tr>
                    ))}
                    {activeReport.rows.length === 0 && (
                      <tr>
                        <td
                          colSpan={activeReport.headers.length}
                          className="py-8 px-3 text-center text-[var(--text-muted)]"
                        >
                          No records found for this report in the {portalSummary.meta.label} portal.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Pinned Document Footer matching Left Sidebar Bottom */}
            <div className="mt-4 pt-3 border-t border-[var(--border-subtle)] flex flex-wrap items-center justify-between gap-2 text-[11px] text-[var(--text-muted)]">
              <span>
                Showing <strong className="font-mono text-[var(--text-primary)]">{Math.min(6, activeReport.rows.length)}</strong> of{' '}
                <strong className="font-mono text-[var(--text-primary)]">{activeReport.rows.length}</strong> records
              </span>
              <span className="inline-flex items-center gap-1.5 text-[#24D6A1]">
                <ShieldCheck className="h-3.5 w-3.5" /> Ready for CSV download or PDF print
              </span>
            </div>
          </div>
        </PanelCard>
      </div>
    </div>
  );
}
