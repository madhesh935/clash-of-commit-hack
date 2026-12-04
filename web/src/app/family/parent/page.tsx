'use client';

import React, { Suspense, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { motion } from 'framer-motion';
import {
  Check,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  MessageSquare,
  Pause,
  Play,
  ShieldCheck,
  Unlock,
  Users,
  X,
} from 'lucide-react';
import { useFinNexusStore } from '@/store/useFinNexusStore';
import { LIVE } from '@/services/api/client';
import { AnimatedINR, MetricKpiCard, PanelCard, StatusPill } from '@/components/shared/UIPrimitives';
import { formatDateTime, formatINR } from '@/lib/format';

function ParentPortalContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const activeTab = searchParams.get('tab') || 'overview';
  const setActiveTab = (tab: string) =>
    router.replace(tab === 'overview' ? '/family/parent' : `/family/parent?tab=${tab}`, { scroll: false });

  const {
    family,
    allowances,
    approvals,
    goals,
    parentUnlocked,
    parentSecretKey,
    unlockParentPortal,
    lockParentPortal,
    updateParentSecretKey,
    decideApproval,
    saveAllowance,
    toggleAllowancePause,
    simulateAllowanceTransfer,
    updateMemberControls,
    contributeToGoal,
  } = useFinNexusStore();

  // Secret Key Gate state
  const [secretInput, setSecretInput] = useState('');
  const [showKey, setShowKey] = useState(false);
  const [keyError, setKeyError] = useState('');
  const [showRotateKey, setShowRotateKey] = useState(false);
  const [newSecretKey, setNewSecretKey] = useState('');

  // Parent management state
  const [parentNotes, setParentNotes] = useState<Record<string, string>>({});
  const [allwMemberId, setAllwMemberId] = useState('user_teen_01');
  const [allwAmountRupees, setAllwAmountRupees] = useState('5000');
  const [allwFreq, setAllwFreq] = useState<'monthly' | 'weekly' | 'biweekly'>('monthly');
  const [allwStartDate, setAllwStartDate] = useState('2026-12-01');
  const [allwDailyLimitRupees, setAllwDailyLimitRupees] = useState('1500');
  const [allwRestrictions, setAllwRestrictions] = useState('Gaming Lootboxes, Cryptocurrency');

  const teens = family.members.filter((m) => m.role === 'teen');
  const pendingApprovals = approvals.filter((a) => a.status === 'pending');
  const remainingFamilyBudgetPaise = Math.max(0, family.monthlyBudgetPaise - family.totalExpensesPaise);

  const familyGoals = useMemo(
    () => goals.filter((g) => g.accountId === 'acc_parent_01' || g.category === 'Education' || g.category === 'Travel'),
    [goals]
  );

  const handleUnlock = (e: React.FormEvent) => {
    e.preventDefault();
    const ok = unlockParentPortal(secretInput);
    if (!ok) {
      setKeyError('Incorrect Guardian Secret Key. Please check your key and retry.');
    } else {
      setKeyError('');
      setSecretInput('');
    }
  };

  const handleSaveAllowance = (e: React.FormEvent) => {
    e.preventDefault();
    const member = teens.find((t) => t.id === allwMemberId);
    if (!member) return;
    const existing = allowances.find((a) => a.memberId === member.id);
    saveAllowance({
      id: existing?.id,
      memberId: member.id,
      memberName: member.name,
      accountId: member.accountId,
      monthlyAllowancePaise: Math.round(Number(allwAmountRupees) * 100),
      frequency: allwFreq,
      startDate: allwStartDate,
      spendingLimitPaise: Math.round(Number(allwDailyLimitRupees) * 100),
      weeklyLimitPaise: LIVE ? Math.round(Number(allwDailyLimitRupees) * 100) * 3 : undefined,
      categoryRestrictions: allwRestrictions
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean),
      status: existing?.status ?? 'active',
    });
  };

  // ============================================================================
  // SECRET KEY GATE (Shown whenever Parent Session is Locked)
  // ============================================================================
  if (!parentUnlocked) {
    return (
      <div className="min-h-[75vh] flex items-center justify-center p-4">
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          className="w-full max-w-md glass-panel rounded-2xl p-6 sm:p-8 border border-[#9B7CFF]/35 shadow-2xl space-y-5"
        >
          <div className="flex items-center gap-3">
            <div className="h-12 w-12 rounded-2xl bg-[#9B7CFF]/15 border border-[#9B7CFF]/35 text-[#9B7CFF] flex items-center justify-center shrink-0">
              <Lock className="h-6 w-6" />
            </div>
            <div>
              <StatusPill variant="violet">Protected Guardian Area</StatusPill>
              <h1 className="text-lg sm:text-xl font-bold tracking-tight mt-1">
                Parent Governance Portal
              </h1>
            </div>
          </div>

          <p className="text-xs sm:text-sm text-[var(--text-secondary)] leading-relaxed">
            Enter your Guardian Secret Key to manage household vaults, configure teen spending limits, freeze cards, and approve purchase requests.
          </p>

          <form onSubmit={handleUnlock} className="space-y-3 text-xs">
            <div>
              <label className="block text-[var(--text-secondary)] mb-1.5 font-medium">
                Guardian Secret Key
              </label>
              <div className="relative">
                <KeyRound className="h-4 w-4 text-[var(--text-muted)] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type={showKey ? 'text' : 'password'}
                  value={secretInput}
                  onChange={(e) => {
                    setSecretInput(e.target.value);
                    if (keyError) setKeyError('');
                  }}
                  placeholder="Enter secret key..."
                  autoFocus
                  className="w-full rounded-xl surface-elevated pl-9 pr-10 py-2.5 text-sm font-mono focus:outline-none focus:border-[#9B7CFF]"
                />
                <button
                  type="button"
                  onClick={() => setShowKey(!showKey)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                  aria-label="Toggle secret key visibility"
                >
                  {showKey ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
              {keyError && <p className="text-[#FF5B70] mt-1.5">{keyError}</p>}
              <p className="text-[11px] text-[var(--text-muted)] mt-1.5">
                Configured Guardian Key: <span className="font-mono text-[#38D9FF]">{parentSecretKey}</span> (can be rotated after unlocking)
              </p>
            </div>

            <button
              type="submit"
              className="w-full py-2.5 rounded-xl bg-gradient-to-r from-[#5378FF] to-[#9B7CFF] text-white text-xs font-bold inline-flex items-center justify-center gap-2 hover:brightness-110 transition-all"
            >
              <ShieldCheck className="h-4 w-4" /> Unlock Parent Portal
            </button>
          </form>

          <div className="pt-3 border-t border-[var(--border-subtle)] flex items-center justify-between text-xs">
            <span className="text-[var(--text-muted)]">Are you a teen or child?</span>
            <Link href="/family/child" className="text-[#38D9FF] font-semibold hover:underline">
              Open Child Space →
            </Link>
          </div>
        </motion.div>
      </div>
    );
  }

  // ============================================================================
  // UNLOCKED PARENT GOVERNANCE PORTAL
  // ============================================================================
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-xl sm:text-2xl font-bold tracking-tight">Parent Governance Portal</h1>
            <StatusPill variant="success">
              <ShieldCheck className="h-3 w-3" /> Guardian Unlocked
            </StatusPill>
          </div>
          <p className="text-xs sm:text-sm text-[var(--text-secondary)]">
            Household vault, teen allowances, purchase approvals, card freeze & limit controls
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Link
            href="/family/child"
            className="px-3 py-1.5 rounded-lg surface-elevated text-xs font-medium text-[#38D9FF] hover:border-[#38D9FF]/40"
          >
            Preview Child Page →
          </Link>
          <button
            onClick={() => setShowRotateKey(!showRotateKey)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg surface-elevated text-xs font-medium"
          >
            <KeyRound className="h-3.5 w-3.5 text-[#9B7CFF]" /> Change Secret Key
          </button>
          <button
            onClick={lockParentPortal}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#FF5B70]/15 border border-[#FF5B70]/35 text-[#FF5B70] text-xs font-semibold"
          >
            <Lock className="h-3.5 w-3.5" /> Lock Parent View
          </button>
        </div>
      </div>

      {showRotateKey && (
        <PanelCard title="Update Parent Secret Key" subtitle="Set a new Guardian Secret Key (minimum 4 characters)">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              updateParentSecretKey(newSecretKey);
              setNewSecretKey('');
              setShowRotateKey(false);
            }}
            className="flex flex-wrap gap-2 text-xs"
          >
            <input
              type="text"
              value={newSecretKey}
              onChange={(e) => setNewSecretKey(e.target.value)}
              placeholder={`Current key: ${parentSecretKey}`}
              className="flex-1 min-w-[200px] rounded-lg surface-elevated px-3 py-2 font-mono"
            />
            <button type="submit" className="px-4 py-2 rounded-lg bg-[#9B7CFF] text-white font-semibold">
              Save New Key
            </button>
          </form>
        </PanelCard>
      )}

      {/* Family Overview KPIs */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
        <MetricKpiCard label="Total Family Balance" value={<AnimatedINR paise={family.totalBalancePaise} />} accent="#38D9FF" icon={<Users className="h-4 w-4" />} />
        <MetricKpiCard label="Combined Monthly Allowance" value={<AnimatedINR paise={family.combinedAllowancePaise} />} subtitle="3 Teen Wallets" accent="#9B7CFF" />
        <MetricKpiCard label="Total Family Expenses" value={<AnimatedINR paise={family.totalExpensesPaise} />} accent="#FFB547" />
        <MetricKpiCard label="Remaining Family Budget" value={<AnimatedINR paise={remainingFamilyBudgetPaise} />} accent="#24D6A1" />
        <MetricKpiCard label="Pending Approvals" value={pendingApprovals.length} subtitle="Guardian action needed" accent={pendingApprovals.length > 0 ? '#FF5B70' : '#24D6A1'} />
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap gap-1.5 border-b border-[var(--border-subtle)] pb-2">
        {[
          { id: 'overview', label: 'Members & Controls' },
          { id: 'approvals', label: `Spending Approvals (${pendingApprovals.length})` },
          { id: 'allowances', label: 'Allowance Rules' },
          { id: 'goals', label: 'Family Goals' },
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

      {/* Family Member Cards & Freeze/Limit Controls */}
      {(activeTab === 'overview' || activeTab === 'approvals') && (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-3.5">
          {family.members.map((m) => {
            const remaining = Math.max(0, m.monthlyAllowancePaise - m.spentAmountPaise);
            const pct = m.monthlyAllowancePaise > 0 ? Math.min(100, Math.round((m.spentAmountPaise / m.monthlyAllowancePaise) * 100)) : 28;
            return (
              <div key={m.id} className="surface-card rounded-xl p-4 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <div className="h-9 w-9 rounded-full bg-gradient-to-br from-[#5378FF] to-[#9B7CFF] text-white text-xs font-bold flex items-center justify-center">
                      {m.avatarInitials}
                    </div>
                    <div>
                      <div className="text-sm font-semibold">{m.name}</div>
                      <div className="text-[11px] text-[var(--text-muted)] capitalize">
                        {m.role} {m.age ? `• ${m.age} yrs` : '• Primary Guardian'}
                      </div>
                    </div>
                  </div>
                  <StatusPill variant={m.isFrozen ? 'danger' : pct > 85 ? 'warning' : 'success'}>
                    {m.isFrozen ? 'Frozen' : pct > 85 ? 'Near Cap' : 'Active'}
                  </StatusPill>
                </div>

                <div className="grid grid-cols-2 gap-2 text-xs surface-elevated rounded-lg p-2.5">
                  <div>
                    <div className="text-[10px] text-[var(--text-muted)]">Available</div>
                    <div className="font-mono font-semibold text-[#38D9FF]">{formatINR(m.availableBalancePaise)}</div>
                  </div>
                  <div>
                    <div className="text-[10px] text-[var(--text-muted)]">Allowance</div>
                    <div className="font-mono font-semibold">
                      {m.monthlyAllowancePaise > 0 ? formatINR(m.monthlyAllowancePaise) : 'Parent Vault'}
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] text-[var(--text-muted)]">Spent</div>
                    <div className="font-mono">{formatINR(m.spentAmountPaise)}</div>
                  </div>
                  <div>
                    <div className="text-[10px] text-[var(--text-muted)]">Remaining</div>
                    <div className="font-mono text-[#24D6A1]">
                      {m.monthlyAllowancePaise > 0 ? formatINR(remaining) : 'Unlimited'}
                    </div>
                  </div>
                </div>

                {m.role === 'teen' && (
                  <div className="flex items-center justify-between pt-1">
                    <button
                      onClick={() => updateMemberControls(m.id, { isFrozen: !m.isFrozen })}
                      className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-medium ${
                        m.isFrozen ? 'bg-[#24D6A1]/15 text-[#24D6A1]' : 'bg-[#FF5B70]/15 text-[#FF5B70]'
                      }`}
                    >
                      {m.isFrozen ? <Unlock className="h-3 w-3" /> : <Lock className="h-3 w-3" />}
                      {m.isFrozen ? 'Unfreeze Card' : 'Freeze Card'}
                    </button>
                    <span className="text-[11px] text-[var(--text-muted)]">
                      Cap: {formatINR(m.approvalThresholdPaise)}
                    </span>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Spending Approvals */}
      {(activeTab === 'overview' || activeTab === 'approvals') && (
        <PanelCard
          title="Teen Spending Approvals"
          subtitle="Approve, reject, or request more info — decisions update the child's balance immediately"
        >
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-3.5">
            {approvals.map((req) => (
              <div key={req.id} className="rounded-xl surface-elevated p-4 flex flex-col justify-between gap-3 border border-[var(--border-subtle)]">
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-semibold">{req.teenName}</span>
                    <StatusPill
                      variant={
                        req.status === 'approved'
                          ? 'success'
                          : req.status === 'rejected'
                          ? 'danger'
                          : req.status === 'info_requested'
                          ? 'info'
                          : 'warning'
                      }
                    >
                      {req.status.replace('_', ' ')}
                    </StatusPill>
                  </div>

                  <div className="flex items-baseline justify-between">
                    <span className="text-lg font-bold font-mono text-[#38D9FF]">
                      {formatINR(req.requestedAmountPaise)}
                    </span>
                    <span className="text-[11px] text-[var(--text-muted)]">
                      Avail: {formatINR(req.availableAllowancePaise)}
                    </span>
                  </div>

                  <div className="text-xs">
                    <div className="font-medium">{req.merchant} • <span className="text-[var(--text-secondary)]">{req.category}</span></div>
                    <div className="text-[11px] text-[var(--text-muted)] mt-0.5">{formatDateTime(req.requestDate)}</div>
                    <p className="text-[11px] text-[var(--text-secondary)] mt-1.5 bg-[var(--bg-primary)]/60 rounded-lg p-2">
                      “{req.reason}”
                    </p>
                  </div>

                  {req.parentNote && (
                    <div className="text-[11px] text-[#FFB547] bg-[#FFB547]/10 rounded-lg px-2.5 py-1.5">
                      Parent note: {req.parentNote}
                    </div>
                  )}
                </div>

                {req.status === 'pending' || req.status === 'info_requested' ? (
                  <div className="space-y-2 pt-2 border-t border-[var(--border-subtle)]">
                    <input
                      value={parentNotes[req.id] ?? ''}
                      onChange={(e) => setParentNotes((p) => ({ ...p, [req.id]: e.target.value }))}
                      placeholder="Add optional parent note..."
                      className="w-full rounded-lg bg-[var(--bg-primary)] px-2.5 py-1.5 text-xs"
                    />
                    <div className="grid grid-cols-3 gap-1.5">
                      <button
                        onClick={() => decideApproval(req.id, 'approved', parentNotes[req.id])}
                        className="inline-flex items-center justify-center gap-1 py-1.5 rounded-lg bg-[#24D6A1] text-[#080B12] text-xs font-semibold"
                      >
                        <Check className="h-3.5 w-3.5" /> Approve
                      </button>
                      <button
                        onClick={() => decideApproval(req.id, 'rejected', parentNotes[req.id] || 'Declined by parent')}
                        className="inline-flex items-center justify-center gap-1 py-1.5 rounded-lg bg-[#FF5B70]/20 text-[#FF5B70] text-xs font-semibold"
                      >
                        <X className="h-3.5 w-3.5" /> Reject
                      </button>
                      <button
                        onClick={() => decideApproval(req.id, 'info_requested', parentNotes[req.id] || 'Please share item details')}
                        className="inline-flex items-center justify-center gap-1 py-1.5 rounded-lg surface-card text-[11px]"
                      >
                        <MessageSquare className="h-3 w-3" /> Ask Info
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="text-[11px] text-[var(--text-muted)] pt-2 border-t border-[var(--border-subtle)]">
                    Decision logged in audit history
                  </div>
                )}
              </div>
            ))}
          </div>
        </PanelCard>
      )}

      {/* Allowance Management */}
      {(activeTab === 'overview' || activeTab === 'allowances') && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
          <PanelCard className="xl:col-span-5" title="Configure Allowance & Rules" subtitle="Create, edit, pause or disburse allowance">
            <form onSubmit={handleSaveAllowance} className="space-y-3 text-xs">
              <div>
                <label className="block text-[var(--text-secondary)] mb-1">Child / Teen Member</label>
                <select
                  value={allwMemberId}
                  onChange={(e) => setAllwMemberId(e.target.value)}
                  className="w-full rounded-lg surface-elevated px-3 py-2"
                >
                  {teens.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[var(--text-secondary)] mb-1">Monthly Allowance (₹)</label>
                  <input type="number" value={allwAmountRupees} onChange={(e) => setAllwAmountRupees(e.target.value)} className="w-full rounded-lg surface-elevated px-3 py-2" />
                </div>
                <div>
                  <label className="block text-[var(--text-secondary)] mb-1">Frequency</label>
                  <select value={allwFreq} onChange={(e) => setAllwFreq(e.target.value as 'monthly' | 'weekly' | 'biweekly')} className="w-full rounded-lg surface-elevated px-3 py-2">
                    <option value="monthly">Monthly</option>
                    <option value="biweekly">Bi-weekly</option>
                    <option value="weekly">Weekly</option>
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[var(--text-secondary)] mb-1">Start Date</label>
                  <input type="date" value={allwStartDate} onChange={(e) => setAllwStartDate(e.target.value)} className="w-full rounded-lg surface-elevated px-3 py-2" />
                </div>
                <div>
                  <label className="block text-[var(--text-secondary)] mb-1">Daily Spending Limit (₹)</label>
                  <input type="number" value={allwDailyLimitRupees} onChange={(e) => setAllwDailyLimitRupees(e.target.value)} className="w-full rounded-lg surface-elevated px-3 py-2" />
                </div>
              </div>
              <div>
                <label className="block text-[var(--text-secondary)] mb-1">Blocked Categories (comma-separated)</label>
                <input value={allwRestrictions} onChange={(e) => setAllwRestrictions(e.target.value)} className="w-full rounded-lg surface-elevated px-3 py-2" />
              </div>
              <button type="submit" className="w-full py-2 rounded-lg bg-[#38D9FF] text-[#080B12] font-semibold">
                Save Allowance Configuration
              </button>
            </form>
          </PanelCard>

          <PanelCard className="xl:col-span-7" title="Active Allowances & Spending Controls" subtitle="Manage teen caps, approval thresholds & transfers">
            <div className="space-y-3">
              {allowances.map((a) => {
                const member = teens.find((t) => t.id === a.memberId);
                return (
                  <div key={a.id} className="rounded-xl surface-elevated p-3.5 space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <span className="text-sm font-semibold">{a.memberName}</span>
                        <span className="ml-2 text-xs text-[var(--text-muted)] capitalize">({a.frequency})</span>
                      </div>
                      <div className="flex items-center gap-2">
                        <StatusPill variant={a.status === 'active' ? 'success' : 'warning'}>{a.status}</StatusPill>
                        <button
                          onClick={() => toggleAllowancePause(a.id)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg surface-card text-[11px]"
                        >
                          {a.status === 'active' ? <Pause className="h-3 w-3" /> : <Play className="h-3 w-3" />}
                          {a.status === 'active' ? 'Pause' : 'Resume'}
                        </button>
                        <button
                          onClick={() => simulateAllowanceTransfer(a.id)}
                          className="px-2.5 py-1 rounded-lg bg-[#24D6A1]/15 text-[#24D6A1] text-[11px] font-semibold"
                        >
                          Disburse Now
                        </button>
                      </div>
                    </div>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
                      <div>Allowance: <strong className="font-mono">{formatINR(a.monthlyAllowancePaise)}</strong></div>
                      <div>Daily Cap: <strong className="font-mono">{formatINR(a.spendingLimitPaise)}</strong></div>
                      <div>Approval Threshold: <strong className="font-mono">{formatINR(member?.approvalThresholdPaise ?? 100_000)}</strong></div>
                      <div className="truncate">Blocked: <span className="text-[#FF5B70]">{a.categoryRestrictions.join(', ') || 'None'}</span></div>
                    </div>
                  </div>
                );
              })}
            </div>
          </PanelCard>
        </div>
      )}

      {/* Family Goals */}
      {activeTab === 'goals' && (
        <PanelCard title="Shared Family Goals" subtitle="Education & Travel milestones across the Sharma household">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
            {familyGoals.map((g) => {
              const pct = Math.min(100, Math.round((g.savedAmountPaise / Math.max(1, g.targetAmountPaise)) * 100));
              return (
                <div key={g.id} className="rounded-xl surface-elevated p-4 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-semibold">{g.name}</span>
                    <span className="font-mono text-xs text-[#24D6A1]">{pct}%</span>
                  </div>
                  <div className="w-full h-2 rounded-full bg-[var(--bg-primary)] overflow-hidden">
                    <div className="h-full bg-[#38D9FF]" style={{ width: `${pct}%` }} />
                  </div>
                  <div className="flex justify-between text-xs text-[var(--text-secondary)]">
                    <span>Saved: {formatINR(g.savedAmountPaise)}</span>
                    <span>Target: {formatINR(g.targetAmountPaise)}</span>
                  </div>
                  <button
                    onClick={() => contributeToGoal(g.id, 500_000)}
                    className="w-full py-1.5 rounded-lg surface-card text-xs text-[#24D6A1]"
                  >
                    + Contribute ₹5,000
                  </button>
                </div>
              );
            })}
          </div>
        </PanelCard>
      )}
    </div>
  );
}

export default function ParentFamilyPage() {
  return (
    <Suspense fallback={<div className="p-6 text-xs text-[var(--text-secondary)]">Loading Parent Governance Portal...</div>}>
      <ParentPortalContent />
    </Suspense>
  );
}

