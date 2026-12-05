'use client';

import React from 'react';
import { useRouter } from 'next/navigation';
import { motion } from 'framer-motion';
import {
  ArrowRight,
  Briefcase,
  CheckCircle2,
  ShieldCheck,
  Sparkles,
  Users,
  Wallet,
} from 'lucide-react';
import { useFinNexusStore } from '@/store/useFinNexusStore';
import { useShallow } from 'zustand/react/shallow';
import { LIVE } from '@/services/api/client';
import { AccountContext } from '@/types';
import { formatINR } from '@/lib/format';

interface WorkspaceOption {
  id: AccountContext;
  title: string;
  subtitle: string;
  accent: string;
  gradient: string;
  icon: React.ComponentType<{ className?: string }>;
  balanceLabel: string;
  balancePaise: number;
  highlights: string[];
  navPreview: string[];
}

export default function WorkspaceSelectorPage() {
  const router = useRouter();
  const { user, accounts, investments: sampleInvestments, setActiveContext, pushToast } = useFinNexusStore(
    useShallow((s) => ({ user: s.user, accounts: s.accounts, investments: s.investments, setActiveContext: s.setActiveContext, pushToast: s.pushToast }))
  );
  const investments = LIVE ? [] : sampleInvestments;

  const personalTotal =
    (accounts.find((a) => a.id === 'acc_personal_01')?.balancePaise ?? 0) +
    (accounts.find((a) => a.id === 'acc_savings_01')?.balancePaise ?? 0) +
    investments.reduce((s, i) => s + i.currentValuePaise, 0);

  const familyTotal = accounts
    .filter((a) => a.type === 'family_parent' || a.type === 'family_teen')
    .reduce((s, a) => s + a.balancePaise, 0);

  const businessTotal = accounts.find((a) => a.id === 'acc_business_01')?.balancePaise ?? 0;

  const options: WorkspaceOption[] = [
    {
      id: 'personal',
      title: 'Personal Finance',
      subtitle: 'Income, budgets, expense analytics, investments & SIPs',
      accent: '#38D9FF',
      gradient: 'from-[#38D9FF]/20 via-[#5378FF]/10 to-transparent',
      icon: Wallet,
      balanceLabel: 'Personal + Wealth',
      balancePaise: personalTotal,
      highlights: [
        'Expense analytics & D3 behavioral spending heatmap',
        'Category budgets & subscription manager',
        'Wealth portfolio, SIP analyzer & debt optimizer',
      ],
      navPreview: ['Personal Command', 'Personal Finance', 'Wealth & SIP', 'Anomalies'],
    },
    {
      id: 'family',
      title: 'Family Planning',
      subtitle: 'Parent Portal, Child & Teen Hub, Retirement & Life Planning',
      accent: '#9B7CFF',
      gradient: 'from-[#9B7CFF]/20 via-[#5378FF]/10 to-transparent',
      icon: Users,
      balanceLabel: 'Family + 3 Teen Wallets',
      balancePaise: familyTotal,
      highlights: [
        'Secret-key protected Parent Governance & approvals',
        'Child & Teen Hub with requests, streaks & coach',
        'Retirement readiness, life events & goal trade-offs',
      ],
      navPreview: ['Family Command', 'Parent Portal', 'Child Hub', 'Retirement & Life'],
    },
    {
      id: 'business',
      title: 'Business Operations',
      subtitle: 'Revenue, SKU inventory, AR/AP aging, cash flow & resilience',
      accent: '#24D6A1',
      gradient: 'from-[#24D6A1]/20 via-[#38D9FF]/10 to-transparent',
      icon: Briefcase,
      balanceLabel: 'Business Operating Cash',
      balancePaise: businessTotal,
      highlights: [
        'Daily sales, operating expenses & SKU inventory control',
        'Receivables aging (0–90+ days) & supplier payables',
        'Monte Carlo shortage simulator, Agents & Reliability Theater',
      ],
      navPreview: ['Business Ops', 'Inventory', 'AR / AP', 'Forecasting', 'Reliability'],
    },
  ];

  const handleSelect = (mode: AccountContext, title: string) => {
    setActiveContext(mode);
    pushToast({
      title: `${title} Workspace Active`,
      description: 'Navigation and dashboard tailored to your selected focus.',
      variant: 'success',
    });
    router.push('/');
  };

  return (
    <div className="min-h-screen bg-[#080B12] text-[#F1F5F9] flex flex-col justify-between p-6 sm:p-10">
      {/* Top Bar */}
      <div className="max-w-6xl w-full mx-auto flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="h-10 w-10 rounded-xl bg-gradient-to-br from-[#38D9FF] via-[#5378FF] to-[#9B7CFF] flex items-center justify-center font-black text-[#080B12]">
            FN
          </div>
          <div>
            <div className="text-base font-bold tracking-tight">
              FinNexus <span className="text-[#38D9FF]">OS</span>
            </div>
            <div className="text-xs text-[#94A3B8]">Signed in as {user.name}</div>
          </div>
        </div>
        <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-[#151B29] border border-white/10 text-xs text-[#94A3B8]">
          <ShieldCheck className="h-4 w-4 text-[#24D6A1]" />
          Encrypted Session
        </div>
      </div>

      {/* Center Hero & 3 Mode Cards */}
      <div className="max-w-6xl w-full mx-auto my-8 space-y-8">
        <div className="text-center space-y-2 max-w-2xl mx-auto">
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#38D9FF]/10 border border-[#38D9FF]/30 text-[#38D9FF] text-xs font-medium">
            <Sparkles className="h-3.5 w-3.5" /> Focused Workspace Selection
          </div>
          <h1 className="text-2xl sm:text-4xl font-bold tracking-tight">
            Where would you like to work today?
          </h1>
          <p className="text-sm text-[#94A3B8]">
            Choose your workspace below. Your sidebar navigation, accounts, and command center will adapt exclusively to the tools you need.
          </p>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
          {options.map((opt, idx) => {
            const Icon = opt.icon;
            return (
              <motion.button
                key={opt.id}
                initial={{ opacity: 0, y: 14 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: idx * 0.08 }}
                onClick={() => handleSelect(opt.id, opt.title)}
                className="group text-left rounded-2xl bg-[#151B29] border border-white/10 hover:border-[#38D9FF]/60 p-6 flex flex-col justify-between gap-5 transition-all hover:-translate-y-1 shadow-xl relative overflow-hidden"
              >
                <div className={`absolute inset-x-0 top-0 h-28 bg-gradient-to-b ${opt.gradient} pointer-events-none`} />

                <div className="relative space-y-4">
                  <div className="flex items-start justify-between gap-3">
                    <div
                      className="h-12 w-12 rounded-xl flex items-center justify-center"
                      style={{ backgroundColor: `${opt.accent}22`, color: opt.accent }}
                    >
                      <Icon className="h-6 w-6" />
                    </div>
                    <div className="text-right">
                      <div className="text-[11px] text-[#94A3B8]">{opt.balanceLabel}</div>
                      <div className="font-mono text-base font-bold" style={{ color: opt.accent }}>
                        {formatINR(opt.balancePaise, { compact: true })}
                      </div>
                    </div>
                  </div>

                  <div>
                    <h2 className="text-lg font-bold text-[#F1F5F9] group-hover:text-[#38D9FF] transition-colors">
                      {opt.title}
                    </h2>
                    <p className="text-xs text-[#94A3B8] mt-1 leading-relaxed">{opt.subtitle}</p>
                  </div>

                  <div className="space-y-2 pt-2 border-t border-white/10">
                    {opt.highlights.map((h) => (
                      <div key={h} className="flex items-start gap-2 text-xs text-[#CBD5E1]">
                        <CheckCircle2 className="h-3.5 w-3.5 shrink-0 mt-0.5" style={{ color: opt.accent }} />
                        <span>{h}</span>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="relative space-y-3 pt-2">
                  <div className="flex flex-wrap gap-1.5">
                    {opt.navPreview.map((item) => (
                      <span
                        key={item}
                        className="px-2 py-0.5 rounded-md bg-[#0D111B] border border-white/10 text-[10px] text-[#94A3B8]"
                      >
                        {item}
                      </span>
                    ))}
                  </div>
                  <div
                    className="w-full py-2.5 px-4 rounded-xl text-xs font-bold flex items-center justify-between transition-colors"
                    style={{ backgroundColor: `${opt.accent}1A`, color: opt.accent }}
                  >
                    <span>Enter {opt.title}</span>
                    <ArrowRight className="h-4 w-4 group-hover:translate-x-1 transition-transform" />
                  </div>
                </div>
              </motion.button>
            );
          })}
        </div>
      </div>

      {/* Footer */}
      <div className="max-w-6xl w-full mx-auto flex flex-wrap items-center justify-between gap-3 text-xs text-[#64748B]">
        <span>You can switch workspaces anytime from the top bar.</span>
        <button
          onClick={() => handleSelect('all', 'Unified All-in-One')}
          className="text-[#94A3B8] hover:text-[#38D9FF] underline-offset-4 hover:underline"
        >
          Or open Unified View (all modules combined) →
        </button>
      </div>
    </div>
  );
}

