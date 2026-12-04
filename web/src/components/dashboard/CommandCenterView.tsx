'use client';

import React, { useMemo } from 'react';
import Link from 'next/link';
import {
  AlertTriangle,
  Bot,
  Briefcase,
  Building2,
  Check,
  Cpu,
  HeartPulse,
  Lock,
  Package,
  PiggyBank,
  Plus,
  ShieldAlert,
  ShieldCheck,
  TrendingUp,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useFinNexusStore } from '@/store/useFinNexusStore';
import { AnimatedINR, MetricKpiCard, PanelCard, StatusPill } from '@/components/shared/UIPrimitives';
import { formatDateShort, formatINR } from '@/lib/format';
import { MoneyFlowSankey } from '@/components/visualization/MoneyFlowSankey';

const DONUT_COLORS = ['#38D9FF', '#9B7CFF', '#5378FF', '#24D6A1', '#FFB547'];

export function CommandCenterView() {
  const {
    accounts,
    investments,
    loans,
    transactions,
    budgets,
    family,
    allowances,
    approvals,
    business,
    inventory,
    receivables,
    payables,
    anomalies,
    agents,
    activeContext,
    activeAccountId,
    parentUnlocked,
    setAddTxnModalOpen,
    setAddBudgetModalOpen,
    decideApproval,
    collectReceivable,
    payPayable,
    updateInventoryStock,
  } = useFinNexusStore();

  const filteredAccounts = useMemo(() => {
    if (activeAccountId !== 'all') {
      return accounts.filter((a) => a.id === activeAccountId);
    }
    if (activeContext === 'personal') {
      return accounts.filter((a) => a.type === 'personal' || a.type === 'savings');
    }
    if (activeContext === 'family') {
      return accounts.filter((a) => a.type === 'family_parent' || a.type === 'family_teen');
    }
    if (activeContext === 'business') {
      return accounts.filter((a) => a.type === 'business');
    }
    return accounts;
  }, [accounts, activeContext, activeAccountId]);

  const metrics = useMemo(() => {
    const availableBalancePaise = filteredAccounts.reduce((sum, a) => sum + a.balancePaise, 0);
    const portfolioPaise =
      activeContext === 'all' || activeContext === 'personal'
        ? investments.reduce((sum, i) => sum + i.currentValuePaise, 0)
        : 0;
    const totalAssetsPaise = availableBalancePaise + portfolioPaise;
    const totalLiabilitiesPaise =
      activeContext === 'family'
        ? 0
        : loans.reduce((sum, l) => sum + l.outstandingPrincipalPaise, 0);
    const netWorthPaise = totalAssetsPaise - totalLiabilitiesPaise;
    const monthlyIncomePaise = filteredAccounts.reduce((sum, a) => sum + a.monthlyInflowPaise, 0);
    const monthlyExpensesPaise = filteredAccounts.reduce((sum, a) => sum + a.monthlyOutflowPaise, 0);
    const totalSavingsPaise = Math.max(0, monthlyIncomePaise - monthlyExpensesPaise);
    const healthScore = Math.min(
      96,
      Math.max(64, Math.round(74 + (totalSavingsPaise / Math.max(1, monthlyIncomePaise)) * 30))
    );

    return {
      netWorthPaise,
      totalAssetsPaise,
      availableBalancePaise,
      monthlyIncomePaise,
      monthlyExpensesPaise,
      totalSavingsPaise,
      healthScore,
      portfolioPaise,
    };
  }, [filteredAccounts, investments, loans, activeContext]);

  const distributionData = useMemo(() => {
    if (activeContext === 'personal') {
      const personal = accounts.find((a) => a.id === 'acc_personal_01')?.balancePaise ?? 0;
      const savings = accounts.find((a) => a.id === 'acc_savings_01')?.balancePaise ?? 0;
      const invest = investments.reduce((s, i) => s + i.currentValuePaise, 0);
      return [
        { name: 'Personal Checking', value: Math.round(personal / 100), paise: personal },
        { name: 'Reserve Vault', value: Math.round(savings / 100), paise: savings },
        { name: 'Investments & SIPs', value: Math.round(invest / 100), paise: invest },
      ];
    }
    if (activeContext === 'family') {
      return accounts
        .filter((a) => a.type === 'family_parent' || a.type === 'family_teen')
        .map((a) => ({
          name: a.name.replace(' Wallet', ''),
          value: Math.round(a.balancePaise / 100),
          paise: a.balancePaise,
        }));
    }
    if (activeContext === 'business') {
      return [
        { name: 'Operating Cash', value: Math.round(business.availableCashPaise / 100), paise: business.availableCashPaise },
        { name: 'Receivables (AR)', value: Math.round(business.pendingReceivablesPaise / 100), paise: business.pendingReceivablesPaise },
        { name: 'Inventory Value', value: Math.round(business.inventoryValuePaise / 100), paise: business.inventoryValuePaise },
        { name: 'Payables (AP)', value: Math.round(business.outstandingPayablesPaise / 100), paise: business.outstandingPayablesPaise },
      ];
    }
    const personal = accounts.find((a) => a.id === 'acc_personal_01')?.balancePaise ?? 0;
    const fam = accounts
      .filter((a) => a.type === 'family_parent' || a.type === 'family_teen')
      .reduce((s, a) => s + a.balancePaise, 0);
    const biz = accounts.find((a) => a.id === 'acc_business_01')?.balancePaise ?? 0;
    const savings = accounts.find((a) => a.id === 'acc_savings_01')?.balancePaise ?? 0;
    const invest = investments.reduce((s, i) => s + i.currentValuePaise, 0);
    return [
      { name: 'Personal', value: Math.round(personal / 100), paise: personal },
      { name: 'Family', value: Math.round(fam / 100), paise: fam },
      { name: 'Business', value: Math.round(biz / 100), paise: biz },
      { name: 'Investments', value: Math.round(invest / 100), paise: invest },
      { name: 'Savings Vault', value: Math.round(savings / 100), paise: savings },
    ];
  }, [accounts, investments, business, activeContext]);

  const pendingApprovals = approvals.filter((a) => a.status === 'pending');
  const pendingAnomalies = anomalies.filter((a) => a.status === 'pending');
  const activeSips = investments.filter((i) => i.isSip);

  const agingBuckets = useMemo(() => {
    const map: Record<'0-30' | '31-60' | '61-90' | '90+', number> = {
      '0-30': 0,
      '31-60': 0,
      '61-90': 0,
      '90+': 0,
    };
    receivables
      .filter((r) => r.paymentStatus !== 'paid')
      .forEach((r) => {
        map[r.agingBucket] += r.amountDuePaise;
      });
    return map;
  }, [receivables]);

  const workingCapitalChart = useMemo(
    () => [
      { label: 'Cash', amount: Math.round(business.availableCashPaise / 100) },
      { label: 'Receivables', amount: Math.round(business.pendingReceivablesPaise / 100) },
      { label: 'Inventory', amount: Math.round(business.inventoryValuePaise / 100) },
      { label: 'Payables', amount: Math.round(business.outstandingPayablesPaise / 100) },
      { label: 'Net Profit', amount: Math.round(business.netProfitPaise / 100) },
    ],
    [business]
  );

  // ============================================================================
  // 1. FAMILY WORKSPACE DASHBOARD LAYOUT
  // ============================================================================
  if (activeContext === 'family') {
    return (
      <div className="space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-xl sm:text-2xl font-bold tracking-tight">
                Family Finance & Governance Command
              </h1>
              <StatusPill variant={pendingApprovals.length > 0 ? 'warning' : 'success'} pulse={pendingApprovals.length > 0}>
                {pendingApprovals.length} Pending Approvals
              </StatusPill>
            </div>
            <p className="text-xs sm:text-sm text-[var(--text-secondary)] mt-0.5">
              Sharma Household Vault, teen wallet governance, allowances & approval queue
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Link href="/family/parent" className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#9B7CFF] text-white text-xs font-semibold">
              <Lock className="h-3.5 w-3.5" /> Parent Portal
            </Link>
            <Link href="/family/child" className="px-3 py-1.5 rounded-lg surface-elevated text-xs font-medium text-[#38D9FF]">
              Child & Teen Hub
            </Link>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
          <MetricKpiCard label="Family Vault Balance" value={<AnimatedINR paise={family.totalBalancePaise} />} accent="#9B7CFF" icon={<Users className="h-4 w-4" />} />
          <MetricKpiCard label="Monthly Allowances" value={<AnimatedINR paise={family.combinedAllowancePaise} />} subtitle="3 Teen Wallets" accent="#38D9FF" icon={<Wallet className="h-4 w-4" />} />
          <MetricKpiCard label="Monthly Household Spend" value={<AnimatedINR paise={family.totalExpensesPaise} />} subtitle={`Budget ${formatINR(family.monthlyBudgetPaise)}`} accent="#FFB547" />
          <MetricKpiCard label="Pending Teen Requests" value={pendingApprovals.length} subtitle="Awaiting guardian review" accent={pendingApprovals.length > 0 ? '#FF5B70' : '#24D6A1'} icon={<ShieldCheck className="h-4 w-4" />} />
        </div>

        {/* 2-Column Family Governance Layout */}
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
          <PanelCard
            className="xl:col-span-6"
            title="Teen Purchase Approval Queue"
            subtitle={
              parentUnlocked
                ? 'Guardian unlocked — approve or decline requests directly'
                : 'Guardian secret key required to approve or reject requests'
            }
            action={
              <Link href="/family/parent" className="text-xs text-[#38D9FF] hover:underline">
                {parentUnlocked ? 'Open Parent Portal →' : 'Unlock Parent Portal →'}
              </Link>
            }
            glass
          >
            <div className="space-y-3">
              {approvals.slice(0, 3).map((req) => (
                <div key={req.id} className="rounded-xl surface-elevated p-3.5 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <span className="text-xs font-semibold">{req.teenName}</span>
                      <span className="mx-1.5 text-[var(--text-muted)]">•</span>
                      <span className="text-xs text-[#38D9FF] font-mono font-bold">
                        {formatINR(req.requestedAmountPaise)}
                      </span>
                    </div>
                    <StatusPill variant={req.status === 'approved' ? 'success' : req.status === 'rejected' ? 'danger' : 'warning'}>
                      {req.status}
                    </StatusPill>
                  </div>
                  <div className="text-xs text-[var(--text-secondary)]">
                    <strong>{req.merchant}</strong> ({req.category}) — “{req.reason}”
                  </div>
                  {req.status === 'pending' &&
                    (parentUnlocked ? (
                      <div className="flex gap-2 pt-1">
                        <button
                          onClick={() => decideApproval(req.id, 'approved')}
                          className="inline-flex items-center gap-1 px-3 py-1 rounded-lg bg-[#24D6A1] text-[#080B12] text-xs font-semibold"
                        >
                          <Check className="h-3.5 w-3.5" /> Approve
                        </button>
                        <button
                          onClick={() => decideApproval(req.id, 'rejected', 'Declined from dashboard')}
                          className="inline-flex items-center gap-1 px-3 py-1 rounded-lg bg-[#FF5B70]/20 text-[#FF5B70] text-xs font-semibold"
                        >
                          <X className="h-3.5 w-3.5" /> Reject
                        </button>
                      </div>
                    ) : (
                      <Link
                        href="/family/parent"
                        className="inline-flex items-center gap-1.5 text-[11px] text-[#9B7CFF] font-medium hover:underline pt-1"
                      >
                        <Lock className="h-3 w-3" /> Unlock with Parent Secret Key to decide →
                      </Link>
                    ))}
                </div>
              ))}
            </div>
          </PanelCard>

          <PanelCard
            className="xl:col-span-6"
            title="Household Member Wallets"
            subtitle="Live pocket money balances, spend progress & literacy streaks"
            glass
          >
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {family.members.map((m) => (
                <div key={m.id} className="rounded-xl surface-elevated p-3.5 space-y-2">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <div className="h-7 w-7 rounded-full bg-gradient-to-br from-[#5378FF] to-[#9B7CFF] text-white text-[11px] font-bold flex items-center justify-center">
                        {m.avatarInitials}
                      </div>
                      <div>
                        <div className="text-xs font-semibold">{m.name}</div>
                        <div className="text-[10px] text-[var(--text-muted)] capitalize">{m.role}</div>
                      </div>
                    </div>
                    <StatusPill variant={m.isFrozen ? 'danger' : 'success'}>
                      {m.isFrozen ? 'Frozen' : 'Active'}
                    </StatusPill>
                  </div>
                  <div className="flex justify-between text-xs pt-1">
                    <span className="text-[var(--text-secondary)]">Available</span>
                    <span className="font-mono font-semibold text-[#38D9FF]">{formatINR(m.availableBalancePaise)}</span>
                  </div>
                  <div className="flex justify-between text-[11px] text-[var(--text-muted)]">
                    <span>Spent: {formatINR(m.spentAmountPaise)}</span>
                    {m.streakDays && <span>{m.streakDays}d streak</span>}
                  </div>
                </div>
              ))}
            </div>
          </PanelCard>
        </div>

        {/* Bottom Family Split: Allocation Donut + Active Allowances */}
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
          <PanelCard className="xl:col-span-6" title="Family Vault & Teen Wallets Split" subtitle="Balance allocation across household accounts">
            <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-center">
              <div className="sm:col-span-5 h-48">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie data={distributionData} dataKey="value" nameKey="name" innerRadius={45} outerRadius={72} paddingAngle={3}>
                      {distributionData.map((_, idx) => (
                        <Cell key={idx} fill={DONUT_COLORS[idx % DONUT_COLORS.length]} />
                      ))}
                    </Pie>
                    <Tooltip formatter={(v) => `₹${Number(v).toLocaleString('en-IN')}`} contentStyle={{ backgroundColor: '#151B29', borderRadius: '10px', fontSize: '12px' }} />
                  </PieChart>
                </ResponsiveContainer>
              </div>
              <div className="sm:col-span-7 space-y-2">
                {distributionData.map((item, idx) => (
                  <div key={item.name} className="rounded-lg surface-elevated px-3 py-2 flex items-center justify-between text-xs">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="h-2.5 w-2.5 rounded-full shrink-0" style={{ backgroundColor: DONUT_COLORS[idx % DONUT_COLORS.length] }} />
                      <span className="truncate">{item.name}</span>
                    </div>
                    <span className="font-mono font-semibold shrink-0 ml-2">{formatINR(item.paise)}</span>
                  </div>
                ))}
              </div>
            </div>
          </PanelCard>

          <PanelCard className="xl:col-span-6" title="Scheduled Allowances" subtitle="Quick allowance payout & limit summary">
            <div className="space-y-2.5">
              {allowances.map((a) => (
                <div key={a.id} className="rounded-xl surface-elevated p-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div>
                    <div className="font-semibold">{a.memberName}</div>
                    <div className="text-[11px] text-[var(--text-muted)] capitalize">
                      {formatINR(a.monthlyAllowancePaise)} / {a.frequency} • Daily Cap {formatINR(a.spendingLimitPaise)}
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <StatusPill variant={a.status === 'active' ? 'success' : 'warning'}>{a.status}</StatusPill>
                    <Link
                      href="/family/parent?tab=allowances"
                      className="px-2.5 py-1 rounded-lg surface-card text-[11px] text-[#38D9FF]"
                    >
                      Manage
                    </Link>
                  </div>
                </div>
              ))}
            </div>
          </PanelCard>
        </div>
      </div>
    );
  }

  // ============================================================================
  // 2. BUSINESS WORKSPACE DASHBOARD LAYOUT
  // ============================================================================
  if (activeContext === 'business') {
    return (
      <div className="space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-xl sm:text-2xl font-bold tracking-tight">
                Business Operations Command Center
              </h1>
              <StatusPill variant="info" pulse>
                GSTIN {business.gstin || '29AABCS1429B1ZS'}
              </StatusPill>
            </div>
            <p className="text-xs sm:text-sm text-[var(--text-secondary)] mt-0.5">
              {business.name} — Working capital, AR/AP collections, critical SKU stock & operational resilience
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              onClick={() => setAddTxnModalOpen(true)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#38D9FF] text-[#080B12] text-xs font-semibold"
            >
              <Plus className="h-3.5 w-3.5" /> Record Entry
            </button>
            <Link href="/forecasting" className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg surface-elevated text-xs font-medium">
              <Cpu className="h-3.5 w-3.5 text-[#9B7CFF]" /> Run Forecast
            </Link>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
          <MetricKpiCard label="Operating Cash" value={<AnimatedINR paise={business.availableCashPaise} compact />} subtitle={formatINR(business.availableCashPaise)} accent="#24D6A1" icon={<Briefcase className="h-4 w-4" />} />
          <MetricKpiCard label="Monthly Revenue" value={<AnimatedINR paise={business.monthlyRevenuePaise} compact />} deltaPct={8.2} accent="#38D9FF" icon={<TrendingUp className="h-4 w-4" />} />
          <MetricKpiCard label="Pending Receivables" value={<AnimatedINR paise={business.pendingReceivablesPaise} compact />} subtitle={`${receivables.filter((r) => r.paymentStatus !== 'paid').length} open invoices`} accent="#FFB547" icon={<AlertTriangle className="h-4 w-4" />} />
          <MetricKpiCard label="Inventory Value" value={<AnimatedINR paise={business.inventoryValuePaise} compact />} subtitle={`${inventory.filter((i) => i.status !== 'healthy').length} low/critical SKUs`} accent="#5378FF" icon={<Package className="h-4 w-4" />} />
        </div>

        {/* 3-Column Bento Operational Layout */}
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
          <PanelCard
            className="xl:col-span-5"
            title="Receivables Aging & Payables Watch"
            subtitle="Collect overdue invoices or settle upcoming supplier bills"
            action={<Link href="/business?tab=ar-ap" className="text-xs text-[#38D9FF] hover:underline">Manage AR/AP →</Link>}
            glass
          >
            <div className="grid grid-cols-4 gap-2 mb-3">
              {(['0-30', '31-60', '61-90', '90+'] as const).map((b) => (
                <div key={b} className="rounded-lg surface-elevated p-2 text-center">
                  <div className="text-[10px] text-[var(--text-muted)]">{b}d</div>
                  <div className="font-mono text-xs font-bold text-[#FFB547]">{formatINR(agingBuckets[b], { compact: true })}</div>
                </div>
              ))}
            </div>
            <div className="space-y-2">
              {receivables.slice(0, 2).map((r) => (
                <div key={r.id} className="rounded-xl surface-elevated p-2.5 flex items-center justify-between gap-2 text-xs">
                  <div className="min-w-0">
                    <div className="font-semibold truncate">{r.customer}</div>
                    <div className="text-[10px] text-[var(--text-muted)]">{r.invoiceNumber} • {r.daysOverdue}d overdue</div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span className="font-mono font-semibold">{formatINR(r.amountDuePaise, { compact: true })}</span>
                    {r.paymentStatus !== 'paid' && (
                      <button onClick={() => collectReceivable(r.id)} className="px-2 py-1 rounded bg-[#24D6A1] text-[#080B12] text-[10px] font-bold">
                        Collect
                      </button>
                    )}
                  </div>
                </div>
              ))}
              {payables.slice(0, 1).map((p) => (
                <div key={p.id} className="rounded-xl surface-elevated p-2.5 flex items-center justify-between gap-2 text-xs">
                  <div className="min-w-0">
                    <div className="font-semibold truncate">{p.supplier}</div>
                    <div className="text-[10px] text-[var(--text-muted)]">Payable due {formatDateShort(p.dueDate)}</div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span className="font-mono font-semibold text-[#FF5B70]">{formatINR(p.amountPaise, { compact: true })}</span>
                    {p.status !== 'paid' && (
                      <button onClick={() => payPayable(p.id)} className="px-2 py-1 rounded bg-[#5378FF] text-white text-[10px] font-semibold">
                        Pay
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </PanelCard>

          <PanelCard
            className="xl:col-span-4"
            title="Inventory Reorder Watch"
            subtitle="Quick restock for low-stock SKUs"
            action={<Link href="/business?tab=inventory" className="text-xs text-[#38D9FF] hover:underline">All SKUs →</Link>}
            glass
          >
            <div className="space-y-2.5">
              {inventory.slice(0, 4).map((item) => (
                <div key={item.id} className="rounded-xl surface-elevated p-2.5 flex items-center justify-between gap-2 text-xs">
                  <div className="min-w-0">
                    <div className="font-medium truncate">{item.productName}</div>
                    <div className="text-[10px] text-[var(--text-muted)]">
                      Stock: <strong className="font-mono text-[var(--text-primary)]">{item.currentStock}</strong> / Reorder {item.reorderLevel}
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <StatusPill variant={item.status === 'healthy' ? 'success' : item.status === 'low_stock' ? 'warning' : 'danger'}>
                      {item.status === 'critical' ? 'Critical' : item.status === 'low_stock' ? 'Low' : 'OK'}
                    </StatusPill>
                    <button
                      onClick={() => updateInventoryStock(item.id, 25)}
                      className="px-2 py-1 rounded surface-card text-[10px] text-[#24D6A1] hover:border-[#24D6A1]/40"
                    >
                      +25
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </PanelCard>

          <PanelCard className="xl:col-span-3" title="Risk & Intelligence Pulse" subtitle="Agents, Anomalies & Forecasting" glass>
            <div className="space-y-2.5 text-xs">
              <Link href="/anomalies" className="block rounded-xl surface-elevated p-3 hover:border-[#FF5B70]/40 border border-transparent">
                <div className="flex items-center justify-between">
                  <span className="font-semibold flex items-center gap-1.5">
                    <ShieldAlert className="h-3.5 w-3.5 text-[#FF5B70]" /> Anomaly Alerts
                  </span>
                  <span className="font-mono font-bold text-[#FF5B70]">{pendingAnomalies.length} pending</span>
                </div>
                <p className="text-[11px] text-[var(--text-muted)] mt-1">Near-duplicate Flipkart order flagged</p>
              </Link>
              <Link href="/agents" className="block rounded-xl surface-elevated p-3 hover:border-[#38D9FF]/40 border border-transparent">
                <div className="flex items-center justify-between">
                  <span className="font-semibold flex items-center gap-1.5">
                    <Bot className="h-3.5 w-3.5 text-[#38D9FF]" /> AI Agents
                  </span>
                  <span className="font-mono text-[#24D6A1]">{agents.length} online</span>
                </div>
                <p className="text-[11px] text-[var(--text-muted)] mt-1">Cashflow & Anomaly agents active</p>
              </Link>
              <Link href="/forecasting" className="block rounded-xl surface-elevated p-3 hover:border-[#9B7CFF]/40 border border-transparent">
                <div className="flex items-center justify-between">
                  <span className="font-semibold flex items-center gap-1.5">
                    <Cpu className="h-3.5 w-3.5 text-[#9B7CFF]" /> Cash-Flow Forecast
                  </span>
                  <span className="font-mono text-[#38D9FF]">60d Horizon</span>
                </div>
                <p className="text-[11px] text-[var(--text-muted)] mt-1">Run Monte Carlo stress scenarios</p>
              </Link>
            </div>
          </PanelCard>
        </div>

        {/* Bottom Full-Width Business Working Capital Chart */}
        <PanelCard
          title="Working Capital & Liquidity Position"
          subtitle="Cash, receivables, inventory, payables & monthly net profit comparison"
          action={<Link href="/forecasting" className="text-xs text-[#38D9FF] hover:underline">Open Monte Carlo Simulator →</Link>}
        >
          <div className="h-56">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={workingCapitalChart}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.1)" />
                <XAxis dataKey="label" stroke="#64748B" fontSize={11} />
                <YAxis stroke="#64748B" fontSize={11} tickFormatter={(v) => `₹${(v / 100000).toFixed(1)}L`} />
                <Tooltip formatter={(v) => `₹${Number(v).toLocaleString('en-IN')}`} contentStyle={{ backgroundColor: '#151B29', borderRadius: '10px', fontSize: '12px' }} />
                <Bar dataKey="amount" fill="#38D9FF" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </PanelCard>
      </div>
    );
  }

  // ============================================================================
  // 3. PERSONAL (AND UNIFIED) WORKSPACE DASHBOARD LAYOUT
  // ============================================================================
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-xl sm:text-2xl font-bold tracking-tight">
              {activeContext === 'personal' ? 'Personal Financial Command Center' : 'Unified Financial Command Center'}
            </h1>
            <StatusPill variant="info" pulse>
              Live Telemetry
            </StatusPill>
          </div>
          <p className="text-xs sm:text-sm text-[var(--text-secondary)] mt-0.5">
            {activeContext === 'personal'
              ? 'Personal checking, budgets, spending analytics & wealth intelligence (Arjun Sharma)'
              : 'Your Money. Your Family. Your Business. Your Future. — Unified Financial Intelligence'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={() => setAddTxnModalOpen(true)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#38D9FF] text-[#080B12] text-xs font-semibold hover:opacity-90"
          >
            <Plus className="h-3.5 w-3.5" /> Add Transaction
          </button>
          <button
            onClick={() => setAddBudgetModalOpen(true)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg surface-elevated text-xs font-medium hover:border-[#38D9FF]/40"
          >
            Create Budget
          </button>
        </div>
      </div>

      {/* 4 Core Personal / Wealth KPIs */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
        <MetricKpiCard label="Total Net Worth" value={<AnimatedINR paise={metrics.netWorthPaise} compact />} deltaPct={4.8} subtitle={formatINR(metrics.netWorthPaise)} accent="#38D9FF" icon={<TrendingUp className="h-4 w-4" />} />
        <MetricKpiCard label="Available Liquid Balance" value={<AnimatedINR paise={metrics.availableBalancePaise} compact />} deltaPct={6.2} subtitle={`${filteredAccounts.length} active accounts`} accent="#5378FF" icon={<Building2 className="h-4 w-4" />} />
        <MetricKpiCard label="Monthly Income" value={<AnimatedINR paise={metrics.monthlyIncomePaise} compact />} deltaPct={2.4} subtitle={`Net Saved ${formatINR(metrics.totalSavingsPaise)}`} accent="#24D6A1" icon={<PiggyBank className="h-4 w-4" />} />
        <MetricKpiCard label="Financial Health Score" value={<span className="text-[#24D6A1]">{metrics.healthScore} / 100</span>} deltaPct={3.0} subtitle="Resilient Tier" accent="#24D6A1" icon={<HeartPulse className="h-4 w-4" />} />
      </div>

      {/* 2-Column Asymmetric Layout: Distribution + Budgets & Active SIPs */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
        <PanelCard
          className="xl:col-span-7"
          title={activeContext === 'personal' ? 'Personal & Wealth Distribution' : 'Account & Wealth Distribution'}
          subtitle={activeContext === 'personal' ? 'Checking, Reserve Vault & Investment Portfolio' : 'Consolidated balances across active accounts'}
          glass
        >
          <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-center">
            <div className="md:col-span-5 h-56">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie data={distributionData} dataKey="value" nameKey="name" innerRadius={52} outerRadius={82} paddingAngle={3}>
                    {distributionData.map((_, index) => (
                      <Cell key={index} fill={DONUT_COLORS[index % DONUT_COLORS.length]} />
                    ))}
                  </Pie>
                  <Tooltip
                    formatter={(val) => `₹${Number(val).toLocaleString('en-IN')}`}
                    contentStyle={{ backgroundColor: '#151B29', borderColor: 'rgba(148,163,184,0.2)', borderRadius: '10px', fontSize: '12px' }}
                  />
                </PieChart>
              </ResponsiveContainer>
            </div>
            <div className="md:col-span-7 space-y-2.5">
              {distributionData.map((item, idx) => (
                <div key={item.name} className="rounded-xl surface-elevated p-3 flex items-center justify-between">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span className="h-2.5 w-2.5 rounded-full shrink-0" style={{ backgroundColor: DONUT_COLORS[idx % DONUT_COLORS.length] }} />
                    <div className="min-w-0">
                      <div className="text-xs font-medium text-[var(--text-primary)] truncate">{item.name}</div>
                      <div className="text-[10px] text-[var(--text-muted)]">Connected Vault</div>
                    </div>
                  </div>
                  <div className="text-xs font-semibold font-mono text-[var(--text-primary)] shrink-0 whitespace-nowrap ml-2">
                    {formatINR(item.paise, { compact: true })}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </PanelCard>

        <PanelCard
          className="xl:col-span-5"
          title="Budget Pulse & Active SIPs"
          subtitle="Top category limits & recurring mutual fund investments"
          action={<Link href="/personal?tab=budgets" className="text-xs text-[#38D9FF] hover:underline">Manage →</Link>}
          glass
        >
          <div className="space-y-3">
            <div className="space-y-2">
              {budgets.slice(0, 3).map((b) => {
                const pct = Math.min(100, Math.round((b.spentPaise / Math.max(1, b.limitPaise)) * 100));
                const over = b.spentPaise > b.limitPaise;
                return (
                  <div key={b.id} className="space-y-1">
                    <div className="flex justify-between text-xs">
                      <span className="font-medium">{b.category}</span>
                      <span className={`font-mono ${over ? 'text-[#FF5B70]' : 'text-[var(--text-secondary)]'}`}>
                        {formatINR(b.spentPaise)} / {formatINR(b.limitPaise)}
                      </span>
                    </div>
                    <div className="w-full h-1.5 rounded-full bg-[var(--bg-primary)] overflow-hidden">
                      <div className="h-full rounded-full" style={{ width: `${pct}%`, backgroundColor: over ? '#FF5B70' : b.color }} />
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="pt-2 border-t border-[var(--border-subtle)] space-y-1.5">
              <div className="flex items-center justify-between text-[11px] text-[var(--text-muted)]">
                <span>ACTIVE MONTHLY SIPS</span>
                <Link href="/wealth?tab=sip" className="text-[#38D9FF] hover:underline">SIP Simulator →</Link>
              </div>
              {activeSips.slice(0, 2).map((sip) => (
                <div key={sip.id} className="rounded-lg surface-elevated px-3 py-2 flex items-center justify-between text-xs">
                  <span className="truncate pr-2 font-medium">{sip.name}</span>
                  <span className="font-mono text-[#24D6A1] shrink-0">{formatINR(sip.monthlySipPaise ?? 0)}/mo</span>
                </div>
              ))}
            </div>
          </div>
        </PanelCard>
      </div>

      {/* Interactive D3 Sankey Money Flow */}
      <PanelCard
        title="Interactive Money Flow Topology (D3.js Sankey)"
        subtitle="Income → Accounts → Expense Categories → Savings → Investments"
        action={<StatusPill variant="violet">Hover nodes to inspect</StatusPill>}
      >
        <MoneyFlowSankey transactions={transactions} />
      </PanelCard>
    </div>
  );
}
