'use client';

import React, { useState } from 'react';
import { useRouter } from 'next/navigation';
import { ArrowLeft, ArrowRight, CheckCircle2, Rocket, Sparkles } from 'lucide-react';
import { useFinNexusStore } from '@/store/useFinNexusStore';
import { useShallow } from 'zustand/react/shallow';

const STEPS = [
  'Welcome to FinNexus OS',
  'Primary Financial Profile',
  'Financial Preferences',
  'Initial Savings Goals',
  'Notification Controls',
  'Launch Command Center',
];

export default function OnboardingPage() {
  const router = useRouter();
  const { updateUserProfile, setActiveContext, pushToast } = useFinNexusStore(
    useShallow((s) => ({ updateUserProfile: s.updateUserProfile, setActiveContext: s.setActiveContext, pushToast: s.pushToast }))
  );

  const [step, setStep] = useState(0);
  const [profileType, setProfileType] = useState<'Individual' | 'Parent / Family' | 'Business owner'>('Business owner');
  const [monthlyIncome, setMonthlyIncome] = useState('110000');
  const [savingsTargetPct, setSavingsTargetPct] = useState('30');
  const [language, setLanguage] = useState<'English' | 'Tamil' | 'Hindi' | 'Hinglish'>('English');
  const [goalName, setGoalName] = useState('6-Month Emergency Reserve');
  const [goalAmount, setGoalAmount] = useState('500000');
  const [alerts, setAlerts] = useState({ budgets: true, anomalies: true, familyApprovals: true, cashShortage: true });

  const finish = () => {
    updateUserProfile({ preferredLanguage: language });
    const mappedContext =
      profileType === 'Individual'
        ? 'personal'
        : profileType === 'Parent / Family'
        ? 'family'
        : 'business';
    setActiveContext(mappedContext);
    pushToast({ title: 'FinNexus OS Configured', description: `${profileType} command center ready.`, variant: 'success' });
    router.push('/workspace');
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-[#080B12] text-[#F1F5F9] p-4">
      <div className="w-full max-w-2xl rounded-2xl bg-[#151B29] border border-white/10 p-6 sm:p-8 space-y-6 shadow-2xl">
        {/* Progress */}
        <div className="space-y-2">
          <div className="flex items-center justify-between text-xs text-[#94A3B8]">
            <span>Step {step + 1} of {STEPS.length}</span>
            <span className="text-[#38D9FF] font-semibold">{STEPS[step]}</span>
          </div>
          <div className="w-full h-2 rounded-full bg-[#0D111B] overflow-hidden">
            <div
              className="h-full bg-gradient-to-r from-[#38D9FF] to-[#9B7CFF] transition-all duration-300"
              style={{ width: `${((step + 1) / STEPS.length) * 100}%` }}
            />
          </div>
        </div>

        {/* Step Bodies */}
        {step === 0 && (
          <div className="space-y-3 py-4">
            <div className="h-12 w-12 rounded-2xl bg-[#38D9FF]/15 text-[#38D9FF] flex items-center justify-center">
              <Sparkles className="h-6 w-6" />
            </div>
            <h1 className="text-2xl font-bold">Welcome to FinNexus OS</h1>
            <p className="text-sm text-[#94A3B8] leading-relaxed">
              Your unified operating system for Personal Wealth, Family Governance, and Small-Business Intelligence. Let’s tailor your workspace in under 60 seconds.
            </p>
          </div>
        )}

        {step === 1 && (
          <div className="space-y-3">
            <h2 className="text-lg font-bold">Choose Your Primary Profile</h2>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {(['Individual', 'Parent / Family', 'Business owner'] as const).map((p) => (
                <button
                  key={p}
                  onClick={() => setProfileType(p)}
                  className={`p-4 rounded-xl border text-left transition-all ${
                    profileType === p
                      ? 'bg-[#38D9FF]/15 border-[#38D9FF] text-white'
                      : 'bg-[#1B2333] border-white/10 text-[#94A3B8]'
                  }`}
                >
                  <div className="text-sm font-semibold">{p}</div>
                  <div className="text-[11px] mt-1 opacity-80">
                    {p === 'Individual'
                      ? 'Budgets, SIPs & retirement'
                      : p === 'Parent / Family'
                      ? 'Allowances & teen approvals'
                      : 'Full unified + SME cashflow'}
                  </div>
                </button>
              ))}
            </div>
          </div>
        )}

        {step === 2 && (
          <div className="space-y-3 text-xs">
            <h2 className="text-lg font-bold">Configure Financial Preferences</h2>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label htmlFor="onboarding-monthly-income" className="block text-[#94A3B8] mb-1">Monthly Income (₹)</label>
                <input id="onboarding-monthly-income" type="number" value={monthlyIncome} onChange={(e) => setMonthlyIncome(e.target.value)} className="w-full rounded-xl bg-[#1B2333] border border-white/10 px-3 py-2 text-sm" />
              </div>
              <div>
                <label htmlFor="onboarding-target-savings-rate" className="block text-[#94A3B8] mb-1">Target Savings Rate (%)</label>
                <input id="onboarding-target-savings-rate" type="number" value={savingsTargetPct} onChange={(e) => setSavingsTargetPct(e.target.value)} className="w-full rounded-xl bg-[#1B2333] border border-white/10 px-3 py-2 text-sm" />
              </div>
              <div>
                <label htmlFor="onboarding-companion-language" className="block text-[#94A3B8] mb-1">Companion Language</label>
                <select id="onboarding-companion-language" value={language} onChange={(e) => setLanguage(e.target.value as typeof language)} className="w-full rounded-xl bg-[#1B2333] border border-white/10 px-3 py-2 text-sm">
                  <option value="English">English</option>
                  <option value="Tamil">Tamil</option>
                  <option value="Hindi">Hindi</option>
                  <option value="Hinglish">Hinglish</option>
                </select>
              </div>
            </div>
          </div>
        )}

        {step === 3 && (
          <div className="space-y-3 text-xs">
            <h2 className="text-lg font-bold">Set Initial Financial Goal</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label htmlFor="onboarding-primary-goal-name" className="block text-[#94A3B8] mb-1">Primary Goal Name</label>
                <input id="onboarding-primary-goal-name" value={goalName} onChange={(e) => setGoalName(e.target.value)} className="w-full rounded-xl bg-[#1B2333] border border-white/10 px-3 py-2 text-sm" />
              </div>
              <div>
                <label htmlFor="onboarding-target-amount" className="block text-[#94A3B8] mb-1">Target Amount (₹)</label>
                <input id="onboarding-target-amount" type="number" value={goalAmount} onChange={(e) => setGoalAmount(e.target.value)} className="w-full rounded-xl bg-[#1B2333] border border-white/10 px-3 py-2 text-sm" />
              </div>
            </div>
          </div>
        )}

        {step === 4 && (
          <div className="space-y-3 text-xs">
            <h2 className="text-lg font-bold">Configure Smart Notifications</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {(Object.keys(alerts) as (keyof typeof alerts)[]).map((k) => (
                <label key={k} className="flex items-center justify-between rounded-xl bg-[#1B2333] p-3 cursor-pointer capitalize">
                  <span>{k.replace(/([A-Z])/g, ' $1')}</span>
                  <input type="checkbox" checked={alerts[k]} onChange={(e) => setAlerts((a) => ({ ...a, [k]: e.target.checked }))} className="accent-[#38D9FF] h-4 w-4" />
                </label>
              ))}
            </div>
          </div>
        )}

        {step === 5 && (
          <div className="space-y-3 py-3 text-center">
            <CheckCircle2 className="h-12 w-12 text-[#24D6A1] mx-auto" />
            <h2 className="text-xl font-bold">Ready to Launch Command Center</h2>
            <p className="text-xs text-[#94A3B8] max-w-md mx-auto">
              Profile: <strong>{profileType}</strong> • Goal: <strong>{goalName}</strong> (₹{Number(goalAmount).toLocaleString('en-IN')}) • Language: <strong>{language}</strong>
            </p>
          </div>
        )}

        {/* Footer Controls */}
        <div className="flex items-center justify-between pt-3 border-t border-white/10">
          <button
            disabled={step === 0}
            onClick={() => setStep((s) => Math.max(0, s - 1))}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#1B2333] text-xs font-medium disabled:opacity-40"
          >
            <ArrowLeft className="h-3.5 w-3.5" /> Back
          </button>

          {step < STEPS.length - 1 ? (
            <button
              onClick={() => setStep((s) => s + 1)}
              className="inline-flex items-center gap-1.5 px-5 py-2 rounded-xl bg-[#38D9FF] text-[#080B12] text-xs font-bold"
            >
              Next Step <ArrowRight className="h-3.5 w-3.5" />
            </button>
          ) : (
            <button
              onClick={finish}
              className="inline-flex items-center gap-1.5 px-5 py-2 rounded-xl bg-[#24D6A1] text-[#080B12] text-xs font-bold"
            >
              <Rocket className="h-3.5 w-3.5" /> Launch FinNexus OS
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

