'use client';

import React from 'react';
import Link from 'next/link';
import { ArrowRight, Lock, ShieldCheck, Sparkles, Unlock, Users } from 'lucide-react';
import { useFinNexusStore } from '@/store/useFinNexusStore';
import { useShallow } from 'zustand/react/shallow';
import { PanelCard, StatusPill } from '@/components/shared/UIPrimitives';
import { formatINR } from '@/lib/format';

export default function FamilyGatewayPage() {
  const { family, approvals, parentUnlocked } = useFinNexusStore(
    useShallow((s) => ({ family: s.family, approvals: s.approvals, parentUnlocked: s.parentUnlocked }))
  );
  const pendingCount = approvals.filter((a) => a.status === 'pending').length;

  return (
    <div className="space-y-3.5">
      <div>
        <h1 className="text-xl sm:text-2xl font-bold tracking-tight">Family Finance</h1>
        <p className="text-xs sm:text-sm text-[var(--text-secondary)] mt-0.5">
          Choose Parent controls or the Child & Teen hub below.
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-3 items-stretch">
        <PanelCard
          className="flex flex-col h-full"
          title="Parent Governance Portal"
          subtitle="Protected by Guardian Secret Key"
          action={
            <StatusPill variant={parentUnlocked ? 'success' : 'violet'}>
              {parentUnlocked ? (
                <>
                  <Unlock className="h-3 w-3" /> Unlocked
                </>
              ) : (
                <>
                  <Lock className="h-3 w-3" /> Key Required
                </>
              )}
            </StatusPill>
          }
          glass
        >
          <div className="space-y-4 text-xs">
            <p className="text-[var(--text-secondary)] leading-relaxed">
              Manage the {formatINR(family.totalBalancePaise)} household vault, review {pendingCount} pending teen purchase request{pendingCount === 1 ? '' : 's'}, configure allowances, freeze cards, and rotate your Guardian Secret Key.
            </p>
            <div className="flex flex-wrap gap-2">
              <StatusPill variant="info">Approvals ({pendingCount})</StatusPill>
              <StatusPill variant="neutral">Allowance Rules</StatusPill>
              <StatusPill variant="neutral">Card Freeze</StatusPill>
            </div>
            <Link
              href="/family/parent"
              className="w-full py-2.5 px-4 rounded-xl bg-gradient-to-r from-[#5378FF] to-[#9B7CFF] text-white font-semibold inline-flex items-center justify-between hover:brightness-110"
            >
              <span className="inline-flex items-center gap-2">
                <ShieldCheck className="h-4 w-4" />
                {parentUnlocked ? 'Open Parent Portal' : 'Unlock Parent Portal'}
              </span>
              <ArrowRight className="h-4 w-4" />
            </Link>
          </div>
        </PanelCard>

        <PanelCard
          className="flex flex-col h-full"
          title="Child & Teen Hub"
          subtitle="Pocket money, purchase requests & money coach"
          action={<StatusPill variant="info">Open Access</StatusPill>}
          glass
        >
          <div className="space-y-4 text-xs">
            <p className="text-[var(--text-secondary)] leading-relaxed">
              Switch between Aarav, Diya, and Rohan to inspect available pocket money, submit new purchase approval requests to parents, view achievement badges, and chat with the Teen Money Coach.
            </p>
            <div className="flex flex-wrap gap-2">
              <StatusPill variant="success">3 Teen Wallets</StatusPill>
              <StatusPill variant="neutral">Request Approval</StatusPill>
              <StatusPill variant="neutral">Badges & Streaks</StatusPill>
            </div>
            <Link
              href="/family/child"
              className="w-full py-2.5 px-4 rounded-xl bg-[#38D9FF]/15 border border-[#38D9FF]/35 text-[#38D9FF] font-semibold inline-flex items-center justify-between hover:bg-[#38D9FF]/25"
            >
              <span className="inline-flex items-center gap-2">
                <Sparkles className="h-4 w-4" />
                Enter Child & Teen Hub
              </span>
              <ArrowRight className="h-4 w-4" />
            </Link>
          </div>
        </PanelCard>
      </div>

      <div className="rounded-xl surface-card p-4 flex flex-wrap items-center justify-between gap-3 text-xs text-[var(--text-secondary)]">
        <div className="flex items-center gap-2">
          <Users className="h-4 w-4 text-[#9B7CFF]" />
          <span>{family.name} • {family.members.length} members connected</span>
        </div>
        <span>Child purchase requests submitted on Child Hub appear immediately in the Parent Portal queue.</span>
      </div>
    </div>
  );
}
