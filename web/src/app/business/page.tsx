'use client';

import React, { Suspense, useMemo, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import {
  Briefcase,
  CheckCircle2,
  Minus,
  Package,
  Plus,
} from 'lucide-react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useFinNexusStore } from '@/store/useFinNexusStore';
import { AnimatedINR, MetricKpiCard, PanelCard, StatusPill } from '@/components/shared/UIPrimitives';
import { formatDateShort, formatINR } from '@/lib/format';

function BusinessContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const activeTab = searchParams.get('tab') || 'overview';
  const setActiveTab = (tab: string) =>
    router.replace(tab === 'overview' ? '/business' : `/business?tab=${tab}`, { scroll: false });

  const {
    business,
    sales,
    inventory,
    receivables,
    payables,
    addInventoryItem,
    updateInventoryStock,
    collectReceivable,
    payPayable,
  } = useFinNexusStore();

  const [newSkuName, setNewSkuName] = useState('');
  const [newSkuCode, setNewSkuCode] = useState('');
  const [newSkuStock, setNewSkuStock] = useState('100');
  const [newSkuCost, setNewSkuCost] = useState('250');
  const [newSkuReorder] = useState('40');
  const [showAddProduct, setShowAddProduct] = useState(false);

  const agingSummary = useMemo(() => {
    const buckets: Record<'0-30' | '31-60' | '61-90' | '90+', number> = {
      '0-30': 0,
      '31-60': 0,
      '61-90': 0,
      '90+': 0,
    };
    receivables
      .filter((r) => r.paymentStatus !== 'paid')
      .forEach((r) => {
        buckets[r.agingBucket] += r.amountDuePaise;
      });
    return buckets;
  }, [receivables]);

  const openingBalancePaise = useMemo(
    () => Math.max(0, business.availableCashPaise - business.monthlyRevenuePaise + business.operatingExpensesPaise),
    [business.availableCashPaise, business.monthlyRevenuePaise, business.operatingExpensesPaise]
  );

  const projectedClosingPaise = useMemo(
    () => Math.max(0, business.availableCashPaise + business.pendingReceivablesPaise - business.outstandingPayablesPaise),
    [business.availableCashPaise, business.pendingReceivablesPaise, business.outstandingPayablesPaise]
  );

  const cashFlowSeries = useMemo(() => {
    const startRupees = Math.round(openingBalancePaise / 100);
    const curRupees = Math.round(business.availableCashPaise / 100);
    const endRupees = Math.round(projectedClosingPaise / 100);
    const stepPast = (curRupees - startRupees) / 3;
    const stepProj = (endRupees - curRupees) / 3;
    return [
      { period: 'Wk 1 (Actual)', actual: Math.round(startRupees), projected: null },
      { period: 'Wk 2 (Actual)', actual: Math.round(startRupees + stepPast), projected: null },
      { period: 'Wk 3 (Actual)', actual: Math.round(startRupees + stepPast * 2), projected: null },
      { period: 'Wk 4 (Actual)', actual: curRupees, projected: curRupees },
      { period: 'Wk 5 (Proj)', actual: null, projected: Math.round(curRupees + stepProj) },
      { period: 'Wk 6 (Proj)', actual: null, projected: Math.round(curRupees + stepProj * 2) },
      { period: 'Wk 7 (Proj)', actual: null, projected: endRupees },
    ];
  }, [openingBalancePaise, business.availableCashPaise, projectedClosingPaise]);

  const revenueSeries = useMemo(() => {
    const days = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
    const totals = new Map<string, number>(days.map((d) => [d, 0]));
    sales.forEach((s) => {
      const dt = new Date(s.date);
      const label = Number.isNaN(dt.getTime())
        ? 'Mon'
        : dt.toLocaleDateString('en-IN', { weekday: 'short' });
      const key = days.includes(label) ? label : 'Mon';
      totals.set(key, (totals.get(key) ?? 0) + Math.round(s.totalAmountPaise / 100));
    });
    return days.map((day) => ({ day, revenue: totals.get(day) ?? 0 }));
  }, [sales]);

  const handleAddProduct = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newSkuName.trim() || !newSkuCode.trim()) return;
    addInventoryItem({
      productId: `prod_${Date.now()}`,
      productName: newSkuName.trim(),
      sku: newSkuCode.trim().toUpperCase(),
      category: 'Packaging',
      currentStock: Number(newSkuStock) || 50,
      unitCostPaise: Math.round((Number(newSkuCost) || 100) * 100),
      unitPricePaise: Math.round((Number(newSkuCost) || 100) * 145),
      reorderLevel: Number(newSkuReorder) || 25,
    });
    setNewSkuName('');
    setNewSkuCode('');
    setShowAddProduct(false);
  };

  return (
    <div className="space-y-3.5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight">
            Business Operations — {business.name}
          </h1>
          <p className="text-xs sm:text-sm text-[var(--text-secondary)]">
            GSTIN {business.gstin || '29AABCS1429B1ZS'} • Sales, expenses, inventory & invoices
          </p>
        </div>
        <button
          onClick={() => {
            setActiveTab('inventory');
            setShowAddProduct(true);
          }}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#38D9FF] text-[#080B12] text-xs font-semibold"
        >
          <Plus className="h-3.5 w-3.5" /> Add Inventory Product
        </button>
      </div>

      {/* 7 Business Overview KPIs */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-7 gap-3">
        <MetricKpiCard label="Total Revenue" value={<AnimatedINR paise={business.monthlyRevenuePaise} compact />} deltaPct={8.2} accent="#24D6A1" icon={<Briefcase className="h-4 w-4" />} />
        <MetricKpiCard label="Operating Expenses" value={<AnimatedINR paise={business.operatingExpensesPaise} compact />} deltaPct={2.1} accent="#FFB547" />
        <MetricKpiCard label="Available Cash" value={<AnimatedINR paise={business.availableCashPaise} compact />} accent="#38D9FF" />
        <MetricKpiCard label="Net Profit" value={<AnimatedINR paise={business.netProfitPaise} compact />} deltaPct={11.4} accent="#24D6A1" />
        <MetricKpiCard label="Pending Receivables" value={<AnimatedINR paise={business.pendingReceivablesPaise} compact />} accent="#FF5B70" />
        <MetricKpiCard label="Outstanding Payables" value={<AnimatedINR paise={business.outstandingPayablesPaise} compact />} accent="#9B7CFF" />
        <MetricKpiCard label="Inventory Value" value={<AnimatedINR paise={business.inventoryValuePaise} compact />} accent="#5378FF" icon={<Package className="h-4 w-4" />} />
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap gap-1.5 border-b border-[var(--border-subtle)] pb-2">
        {[
          { id: 'overview', label: 'Business Overview' },
          { id: 'sales', label: 'Sales & Revenue' },
          { id: 'inventory', label: 'Inventory' },
          { id: 'ar-ap', label: 'Receivables & Payables' },
          { id: 'cashflow', label: 'Cash Flow' },
        ].map((t) => (
          <button
            key={t.id}
            onClick={() => setActiveTab(t.id)}
            className={`px-3 py-1.5 rounded-lg text-xs font-medium ${
              activeTab === t.id ? 'bg-[#5378FF] text-white' : 'surface-elevated text-[var(--text-secondary)]'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* Revenue Analytics & Cash Flow */}
      {(activeTab === 'overview' || activeTab === 'sales' || activeTab === 'cashflow') && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
          <PanelCard
            className="xl:col-span-6"
            title="Daily Sales & Revenue Trend"
            subtitle="B2B order velocity & top product sales"
          >
            <div className="h-52">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={revenueSeries}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.1)" />
                  <XAxis dataKey="day" stroke="#64748B" fontSize={11} />
                  <YAxis stroke="#64748B" fontSize={11} tickFormatter={(v) => `₹${v / 1000}k`} />
                  <Tooltip
                    formatter={(v) => `₹${Number(v).toLocaleString('en-IN')}`}
                    contentStyle={{ backgroundColor: '#151B29', borderColor: 'rgba(148,163,184,0.2)', borderRadius: '10px', fontSize: '12px' }}
                  />
                  <Bar dataKey="revenue" fill="#24D6A1" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
            <div className="mt-3 space-y-1.5">
              {sales.map((s) => (
                <div key={s.id} className="flex items-center justify-between text-xs surface-elevated rounded-lg px-3 py-2">
                  <div>
                    <span className="font-medium">{s.productName}</span>
                    <span className="text-[11px] text-[var(--text-muted)] ml-2">({s.customerName} • {s.quantity} units)</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <StatusPill variant={s.paymentStatus === 'paid' ? 'success' : 'warning'}>{s.paymentStatus}</StatusPill>
                    <span className="font-mono font-semibold">{formatINR(s.totalAmountPaise)}</span>
                  </div>
                </div>
              ))}
            </div>
          </PanelCard>

          <PanelCard
            className="xl:col-span-6"
            title="Business Cash Flow (Actual vs Projected)"
            subtitle="Distinguishable historical balances & projected closing trajectory"
          >
            <div className="h-56">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={cashFlowSeries}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.1)" />
                  <XAxis dataKey="period" stroke="#64748B" fontSize={10} />
                  <YAxis stroke="#64748B" fontSize={11} tickFormatter={(v) => `₹${(v / 100000).toFixed(1)}L`} />
                  <Tooltip
                    formatter={(v) => `₹${Number(v).toLocaleString('en-IN')}`}
                    contentStyle={{ backgroundColor: '#151B29', borderColor: 'rgba(148,163,184,0.2)', borderRadius: '10px', fontSize: '12px' }}
                  />
                  <Area type="monotone" dataKey="actual" name="Actual Cash" stroke="#38D9FF" fill="#38D9FF" fillOpacity={0.22} strokeWidth={2.5} />
                  <Area type="monotone" dataKey="projected" name="Projected Closing" stroke="#9B7CFF" strokeDasharray="5 5" fill="#9B7CFF" fillOpacity={0.14} strokeWidth={2.5} />
                </AreaChart>
              </ResponsiveContainer>
            </div>
            <div className="mt-3 grid grid-cols-3 gap-2 text-xs">
              <div className="surface-elevated rounded-lg p-2.5">
                <div className="text-[10px] text-[var(--text-muted)]">Opening Balance</div>
                <div className="font-mono font-semibold">₹7,80,000</div>
              </div>
              <div className="surface-elevated rounded-lg p-2.5">
                <div className="text-[10px] text-[var(--text-muted)]">Incoming Collections</div>
                <div className="font-mono font-semibold text-[#24D6A1]">{formatINR(business.monthlyRevenuePaise)}</div>
              </div>
              <div className="surface-elevated rounded-lg p-2.5">
                <div className="text-[10px] text-[var(--text-muted)]">Projected Closing</div>
                <div className="font-mono font-semibold text-[#9B7CFF]">₹8,10,000</div>
              </div>
            </div>
          </PanelCard>
        </div>
      )}

      {/* Inventory Management */}
      {(activeTab === 'overview' || activeTab === 'inventory') && (
        <PanelCard
          title="Inventory Management"
          subtitle="SKU stock tracking, reorder thresholds, low-stock alerts & quick stock adjustments"
          action={
            <button
              onClick={() => setShowAddProduct(!showAddProduct)}
              className="px-3 py-1.5 rounded-lg bg-[#5378FF] text-white text-xs font-medium"
            >
              {showAddProduct ? 'Close Form' : '+ Add Product'}
            </button>
          }
        >
          {showAddProduct && (
            <form onSubmit={handleAddProduct} className="mb-4 p-3.5 rounded-xl surface-elevated grid grid-cols-1 sm:grid-cols-6 gap-2.5 text-xs">
              <input placeholder="Product name" value={newSkuName} onChange={(e) => setNewSkuName(e.target.value)} className="sm:col-span-2 rounded-lg bg-[var(--bg-primary)] px-3 py-2" />
              <input placeholder="SKU code" value={newSkuCode} onChange={(e) => setNewSkuCode(e.target.value)} className="rounded-lg bg-[var(--bg-primary)] px-3 py-2" />
              <input type="number" placeholder="Stock" value={newSkuStock} onChange={(e) => setNewSkuStock(e.target.value)} className="rounded-lg bg-[var(--bg-primary)] px-3 py-2" />
              <input type="number" placeholder="Unit cost ₹" value={newSkuCost} onChange={(e) => setNewSkuCost(e.target.value)} className="rounded-lg bg-[var(--bg-primary)] px-3 py-2" />
              <button type="submit" className="rounded-lg bg-[#24D6A1] text-[#080B12] font-semibold px-3 py-2">
                Save SKU
              </button>
            </form>
          )}

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[var(--border-subtle)] text-[var(--text-muted)]">
                  <th className="py-2 pr-3">Product</th>
                  <th className="py-2 pr-3">SKU</th>
                  <th className="py-2 pr-3">Current Stock</th>
                  <th className="py-2 pr-3">Unit Cost</th>
                  <th className="py-2 pr-3">Stock Value</th>
                  <th className="py-2 pr-3">Reorder Level</th>
                  <th className="py-2 pr-3">Status</th>
                  <th className="py-2 text-right">Adjust</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-subtle)]">
                {inventory.map((item) => (
                  <tr key={item.id} className="hover:bg-[var(--surface-2)]/60">
                    <td className="py-2.5 pr-3 font-medium">{item.productName}</td>
                    <td className="py-2.5 pr-3 font-mono text-[11px] text-[var(--text-muted)]">{item.sku}</td>
                    <td className="py-2.5 pr-3 font-mono font-semibold">{item.currentStock}</td>
                    <td className="py-2.5 pr-3 font-mono">{formatINR(item.unitCostPaise)}</td>
                    <td className="py-2.5 pr-3 font-mono">{formatINR(item.currentStock * item.unitCostPaise)}</td>
                    <td className="py-2.5 pr-3 font-mono">{item.reorderLevel}</td>
                    <td className="py-2.5 pr-3">
                      <StatusPill variant={item.status === 'healthy' ? 'success' : item.status === 'low_stock' ? 'warning' : 'danger'}>
                        {item.status.replace('_', ' ')}
                      </StatusPill>
                    </td>
                    <td className="py-2.5 text-right">
                      <div className="inline-flex items-center gap-1">
                        <button
                          onClick={() => updateInventoryStock(item.id, -10)}
                          className="p-1 rounded surface-elevated hover:text-[#FF5B70]"
                          title="Sell / deduct 10 units"
                        >
                          <Minus className="h-3 w-3" />
                        </button>
                        <button
                          onClick={() => updateInventoryStock(item.id, 25)}
                          className="p-1 rounded surface-elevated hover:text-[#24D6A1]"
                          title="Restock +25 units"
                        >
                          <Plus className="h-3 w-3" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </PanelCard>
      )}

      {/* Receivables & Payables */}
      {(activeTab === 'overview' || activeTab === 'ar-ap') && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
          <PanelCard
            className="xl:col-span-7"
            title="Receivables & Aging Buckets"
            subtitle="Track overdue customer invoices and simulate collection settlement"
          >
            <div className="grid grid-cols-4 gap-2 mb-4">
              {(['0-30', '31-60', '61-90', '90+'] as const).map((bucket) => (
                <div key={bucket} className="rounded-xl surface-elevated p-2.5 text-center">
                  <div className="text-[10px] text-[var(--text-muted)]">{bucket} Days</div>
                  <div className="font-mono text-xs font-bold text-[#FFB547] mt-0.5">
                    {formatINR(agingSummary[bucket], { compact: true })}
                  </div>
                </div>
              ))}
            </div>
            <div className="space-y-2">
              {receivables.map((r) => (
                <div key={r.id} className="rounded-xl surface-elevated p-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div>
                    <div className="font-semibold">{r.customer}</div>
                    <div className="text-[11px] text-[var(--text-muted)]">
                      {r.invoiceNumber} • Due {formatDateShort(r.dueDate)} • {r.paymentStatus === 'paid' ? 'Settled' : r.daysOverdue > 0 ? `${r.daysOverdue}d overdue (${r.agingBucket})` : 'Not yet due'}
                    </div>
                  </div>
                  <div className="flex items-center gap-2.5">
                    <span className="font-mono font-semibold">{formatINR(r.amountDuePaise)}</span>
                    {r.paymentStatus === 'paid' ? (
                      <StatusPill variant="success">
                        <CheckCircle2 className="h-3 w-3" /> Paid
                      </StatusPill>
                    ) : (
                      <button
                        onClick={() => collectReceivable(r.id)}
                        className="px-2.5 py-1 rounded-lg bg-[#24D6A1] text-[#080B12] font-semibold text-[11px]"
                      >
                        Mark Collected
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </PanelCard>

          <PanelCard
            className="xl:col-span-5"
            title="Payables & Supplier Schedule"
            subtitle="Track upcoming and overdue supplier bills"
          >
            <div className="space-y-2.5">
              {payables.map((p) => (
                <div key={p.id} className="rounded-xl surface-elevated p-3 flex items-center justify-between gap-2 text-xs">
                  <div>
                    <div className="font-semibold">{p.supplier}</div>
                    <div className="text-[11px] text-[var(--text-muted)]">
                      {p.billNumber} • {p.category} • Due {formatDateShort(p.dueDate)}
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <div className="text-right">
                      <div className="font-mono font-semibold">{formatINR(p.amountPaise)}</div>
                      <StatusPill variant={p.status === 'paid' ? 'success' : p.status === 'overdue' ? 'danger' : 'warning'}>
                        {p.status.replace('_', ' ')}
                      </StatusPill>
                    </div>
                    {p.status !== 'paid' && (
                      <button
                        onClick={() => payPayable(p.id)}
                        className="px-2.5 py-1 rounded-lg bg-[#5378FF] text-white text-[11px] font-medium"
                      >
                        Pay
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </PanelCard>
        </div>
      )}

      {/* Business Expense Management */}
      {(activeTab === 'overview' || activeTab === 'expenses') && (
        <PanelCard title="Business Expense Ledger" subtitle="Supplier, equipment & operating outflows">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[var(--border-subtle)] text-[var(--text-muted)]">
                  <th className="py-2 pr-3">Supplier / Merchant</th>
                  <th className="py-2 pr-3">Category</th>
                  <th className="py-2 pr-3">Date</th>
                  <th className="py-2 pr-3">Status</th>
                  <th className="py-2 text-right">Amount</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-subtle)]">
                {(LIVE ? businessExpenses.slice(0, 30) : businessExpenses).map((e) => (
                  <tr key={e.id}>
                    <td className="py-2.5 pr-3 font-medium">{e.merchant}</td>
                    <td className="py-2.5 pr-3">{e.category}</td>
                    <td className="py-2.5 pr-3 text-[var(--text-secondary)]">{formatDateShort(e.date)}</td>
                    <td className="py-2.5 pr-3">
                      <StatusPill variant={e.status === 'flagged' ? 'danger' : 'success'}>
                        {e.status === 'flagged' ? <><AlertTriangle className="h-3 w-3" /> flagged</> : e.status}
                      </StatusPill>
                    </td>
                    <td className="py-2.5 text-right font-mono font-semibold">{formatINR(e.amountPaise)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </PanelCard>
      )}
    </div>
  );
}

export default function BusinessPage() {
  return (
    <Suspense fallback={<div className="p-6 text-xs text-[var(--text-secondary)]">Loading Business Finance...</div>}>
      <BusinessContent />
    </Suspense>
  );
}

