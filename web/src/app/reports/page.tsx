'use client';

import React, { useState } from 'react';
import { Download, FileText, Printer, Share2 } from 'lucide-react';
import { useFinNexusStore } from '@/store/useFinNexusStore';
import { LIVE } from '@/services/api/client';
import { PanelCard, StatusPill } from '@/components/shared/UIPrimitives';
import { downloadCSV, formatINR } from '@/lib/format';

const REPORT_TYPES = [
  { id: 'personal_summary', title: 'Personal Financial Summary', desc: 'Net worth, accounts, savings rate & reserve overview' },
  { id: 'monthly_expense', title: 'Monthly Expense Report', desc: 'Categorized spending breakdown & budget variance' },
  { id: 'family_statement', title: 'Family Financial Statement', desc: 'Household vault, allowances & approved requests' },
  { id: 'teen_spending', title: 'Teen Spending Report', desc: 'Pocket money usage, streaks & category caps' },
  { id: 'business_perf', title: 'Business Performance Report', desc: 'Revenue, operating expenses, profit & receivables' },
  { id: 'inventory_report', title: 'Inventory Valuation Report', desc: 'SKU stock levels, reorder alerts & unit valuation' },
  { id: 'cashflow_proj', title: 'Cash-Flow Projection', desc: 'Monte Carlo P10/P50/P90 trajectory & shortage flags' },
  { id: 'investment_port', title: 'Investment Portfolio Report', desc: '8-category holdings, CAGR & overlap notes' },
  { id: 'retirement_fc', title: 'Retirement Forecast', desc: 'Corpus projections & inflation-adjusted readiness' },
  { id: 'anomaly_report', title: 'Anomaly Investigation Report', desc: 'Flagged alerts, similarity scores & audit notes' },
];

export default function ReportsPage() {
  const { accounts, transactions, inventory, anomalies, pushToast } = useFinNexusStore();

  const personal = accounts.find((a) => a.id === 'acc_personal_01');
  const totalCash = formatINR(accounts.reduce((sum, a) => sum + a.balancePaise, 0));
  const personalNet = formatINR((personal?.monthlyInflowPaise ?? 0) - (personal?.monthlyOutflowPaise ?? 0));
  const businessCash = formatINR(accounts.find((a) => a.id === 'acc_business_01')?.balancePaise ?? 0);
  const liveSummary = {
    English: `Total cash: ${totalCash} • Personal net flow, last 30 days: ${personalNet} • Business cash: ${businessCash}.`,
    Tamil: `மொத்த இருப்பு: ${totalCash} • மாதாந்திர சேமிப்பு: ${personalNet} • வணிக இருப்பு: ${businessCash}.`,
    Hindi: `कुल बैलेंस: ${totalCash} • मासिक बचत: ${personalNet} • व्यवसाय नकदी: ${businessCash}.`,
  };

  const [bilingualLang, setBilingualLang] = useState<'English' | 'Tamil' | 'Hindi'>('English');
  const [previewReport, setPreviewReport] = useState(REPORT_TYPES[0]);

  const handleDownloadReportCsv = (reportId: string) => {
    if (reportId === 'inventory_report') {
      downloadCSV(
        'finnexus-inventory-report.csv',
        ['SKU', 'Product', 'Stock', 'Reorder Level', 'Unit Cost (INR)', 'Status'],
        inventory.map((i) => [i.sku, i.productName, i.currentStock, i.reorderLevel, (i.unitCostPaise / 100).toFixed(2), i.status])
      );
    } else if (reportId === 'anomaly_report') {
      downloadCSV(
        'finnexus-anomaly-report.csv',
        ['Alert ID', 'Merchant', 'Amount (INR)', 'Score', 'Status', 'Reason'],
        anomalies.map((a) => [a.id, a.merchant, (a.amountPaise / 100).toFixed(2), a.riskScore, a.status, a.reason])
      );
    } else {
      downloadCSV(
        `finnexus-${reportId}.csv`,
        ['ID', 'Merchant', 'Category', 'Account', 'Type', 'Amount (INR)', 'Status', 'Date'],
        transactions.map((t) => [t.id, t.merchant, t.category, t.accountName, t.type, (t.amountPaise / 100).toFixed(2), t.status, t.date])
      );
    }
    pushToast({ title: 'CSV report downloaded', description: `Exported ${reportId}.csv`, variant: 'success' });
  };

  const handlePrintPdf = () => {
    if (typeof window !== 'undefined') {
      window.print();
    }
  };

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl sm:text-2xl font-bold tracking-tight">Reports & Exports</h1>
        <p className="text-xs sm:text-sm text-[var(--text-secondary)]">
          Downloadable CSV/PDF statements, bilingual financial summaries & advisor export packets
        </p>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
        <PanelCard className="xl:col-span-7" title="10 Exportable Report Templates" subtitle="Generate real CSV downloads or print-ready PDF summaries">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {REPORT_TYPES.map((rep) => (
              <div key={rep.id} className="rounded-xl surface-elevated p-3.5 flex flex-col justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2 text-xs font-semibold">
                    <FileText className="h-3.5 w-3.5 text-[#38D9FF]" /> {rep.title}
                  </div>
                  <p className="text-[11px] text-[var(--text-secondary)] mt-1">{rep.desc}</p>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  <button
                    onClick={() => handleDownloadReportCsv(rep.id)}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#38D9FF] text-[#080B12] text-[11px] font-semibold"
                  >
                    <Download className="h-3 w-3" /> CSV
                  </button>
                  <button
                    onClick={handlePrintPdf}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg surface-card text-[11px]"
                  >
                    <Printer className="h-3 w-3" /> PDF
                  </button>
                  <button
                    onClick={() => setPreviewReport(rep)}
                    className="px-2.5 py-1 rounded-lg surface-card text-[11px] text-[#38D9FF]"
                  >
                    Preview
                  </button>
                </div>
              </div>
            ))}
          </div>
        </PanelCard>

        <div className="xl:col-span-5 space-y-4">
          <PanelCard
            title="Bilingual Report Preview"
            subtitle={previewReport.title}
            action={
              <select
                value={bilingualLang}
                onChange={(e) => setBilingualLang(e.target.value as typeof bilingualLang)}
                className="rounded-lg surface-elevated px-2.5 py-1 text-xs"
              >
                <option value="English">English</option>
                <option value="Tamil">English + தமிழ்</option>
                <option value="Hindi">English + हिन्दी</option>
              </select>
            }
          >
            <div className="rounded-xl surface-elevated p-4 text-xs space-y-2">
              <div className="font-semibold text-sm">{previewReport.title} — Executive Summary</div>
              <p className="text-[var(--text-secondary)]">
                {LIVE
                  ? liveSummary[bilingualLang]
                  : bilingualLang === 'Tamil'
                  ? 'மொத்த நிகர மதிப்பு: ₹23.40L • மாதாந்திர சேமிப்பு: ₹42,000 (31%). வணிக இருப்பு: ₹8,40,000.'
                  : bilingualLang === 'Hindi'
                  ? 'कुल नेट वर्थ: ₹23.40L • मासिक बचत: ₹42,000 (31%). व्यवसाय नकदी: ₹8,40,000.'
                  : 'Total Net Worth: ₹23,40,000 • Personal Monthly Savings: ₹42,000 (31% rate) • Business Cash: ₹8,40,000.'}
              </p>
              <div className="pt-2 border-t border-[var(--border-subtle)] flex justify-between font-mono text-[11px]">
                <span>Tracked Ledger Volume</span>
                <span>{formatINR(transactions.reduce((s, t) => s + t.amountPaise, 0))}</span>
              </div>
            </div>
          </PanelCard>

          <PanelCard title="External Sharing & Sync Status" subtitle="Connection states for export destinations">
            <div className="space-y-2.5 text-xs">
              <div className="rounded-xl surface-elevated p-3 flex items-center justify-between">
                <div>
                  <div className="font-semibold">Google Sheets Export Sync</div>
                  <div className="text-[11px] text-[var(--text-muted)]">OAuth sheet scope required before live sync</div>
                </div>
                <StatusPill variant="neutral">Disconnected</StatusPill>
              </div>
              <div className="rounded-xl surface-elevated p-3 flex items-center justify-between">
                <div>
                  <div className="font-semibold">WhatsApp Summary Sharing</div>
                  <div className="text-[11px] text-[var(--text-muted)]">Requires explicit opt-in consent & Business API key</div>
                </div>
                <StatusPill variant="warning">Permission Required</StatusPill>
              </div>
              <div className="rounded-xl surface-elevated p-3 flex items-center justify-between">
                <div>
                  <div className="font-semibold flex items-center gap-1.5">
                    <Share2 className="h-3.5 w-3.5 text-[#38D9FF]" /> Advisor Read-Only Snapshot
                  </div>
                  <div className="text-[11px] text-[var(--text-muted)]">Generates local read-only CSV packet</div>
                </div>
                <button
                  onClick={() => handleDownloadReportCsv('advisor_snapshot')}
                  className="px-2.5 py-1 rounded-lg bg-[#38D9FF] text-[#080B12] font-semibold text-[11px]"
                >
                  Export Packet
                </button>
              </div>
            </div>
          </PanelCard>
        </div>
      </div>
    </div>
  );
}
