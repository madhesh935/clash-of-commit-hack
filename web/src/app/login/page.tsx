'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { motion } from 'framer-motion';
import { ArrowRight, Lock, Mail, ShieldCheck } from 'lucide-react';
import { useFinNexusStore } from '@/store/useFinNexusStore';
import { useShallow } from 'zustand/react/shallow';
import { LIVE } from '@/services/api/client';
import { signIn } from '@/services/live/sync';

export default function LoginPage() {
  const router = useRouter();
  const { updateUserProfile, pushToast } = useFinNexusStore(
    useShallow((s) => ({ updateUserProfile: s.updateUserProfile, pushToast: s.pushToast }))
  );
  const [email, setEmail] = useState('arjun.sharma@finnexus.in');
  const [password, setPassword] = useState('FinNexus@2026');
  const [remember, setRemember] = useState(true);

  const resolveUserId = (inputEmail: string) => {
    const e = inputEmail.toLowerCase();
    if (e.includes('aarav')) return 'user_teen_01';
    if (e.includes('diya')) return 'user_teen_02';
    if (e.includes('rohan')) return 'user_teen_03';
    return 'user_owner';
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (LIVE) {
      try {
        await signIn(resolveUserId(email));
      } catch {
        pushToast({ title: 'Connection issue', description: 'Using offline workspace session.', variant: 'warning' });
      }
    }
    updateUserProfile({ email, role: 'owner' });
    pushToast({ title: 'Signed in to FinNexus OS', description: 'Select your workspace to continue.', variant: 'success' });
    router.push('/workspace');
  };

  const handleGoogleSignIn = async () => {
    if (LIVE) {
      try {
        await signIn('user_owner');
      } catch {
        // continue gracefully
      }
    }
    pushToast({ title: 'Google Sign-In', description: 'Signed in as Arjun Sharma. Choose your workspace.', variant: 'info' });
    router.push('/workspace');
  };

  return (
    <div className="min-h-screen grid grid-cols-1 lg:grid-cols-2 bg-[#080B12] text-[#F1F5F9]">
      {/* Left Brand & Animated Network */}
      <div className="hidden lg:flex flex-col justify-between p-10 bg-gradient-to-br from-[#0D111B] via-[#111827] to-[#080B12] border-r border-white/10 relative overflow-hidden">
        <div className="flex items-center gap-3 z-10">
          <div className="h-10 w-10 rounded-xl bg-gradient-to-br from-[#38D9FF] via-[#5378FF] to-[#9B7CFF] flex items-center justify-center font-black text-[#080B12]">
            FN
          </div>
          <div>
            <div className="text-lg font-bold">FinNexus <span className="text-[#38D9FF]">OS</span></div>
            <div className="text-xs text-[#94A3B8]">AI-Powered Unified Financial Intelligence</div>
          </div>
        </div>

        {/* Abstract Animated Financial Network */}
        <div className="my-auto py-8 z-10">
          <svg aria-hidden="true" viewBox="0 0 460 260" className="w-full max-w-md mx-auto">
            <motion.line x1="70" y1="70" x2="220" y2="130" stroke="#38D9FF" strokeWidth="1.5" strokeOpacity="0.45" initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ duration: 1.2 }} />
            <motion.line x1="70" y1="190" x2="220" y2="130" stroke="#9B7CFF" strokeWidth="1.5" strokeOpacity="0.45" initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ duration: 1.4 }} />
            <motion.line x1="220" y1="130" x2="380" y2="70" stroke="#24D6A1" strokeWidth="1.5" strokeOpacity="0.55" initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ duration: 1.6 }} />
            <motion.line x1="220" y1="130" x2="380" y2="190" stroke="#5378FF" strokeWidth="1.5" strokeOpacity="0.55" initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ duration: 1.6 }} />
            {[
              { x: 70, y: 70, label: 'Personal', c: '#38D9FF' },
              { x: 70, y: 190, label: 'Family', c: '#9B7CFF' },
              { x: 220, y: 130, label: 'FinNexus Core', c: '#24D6A1' },
              { x: 380, y: 70, label: 'Business', c: '#5378FF' },
              { x: 380, y: 190, label: 'Wealth AI', c: '#FFB547' },
            ].map((n) => (
              <g key={n.label}>
                <circle cx={n.x} cy={n.y} r="22" fill="#151B29" stroke={n.c} strokeWidth="2" />
                <text x={n.x} y={n.y + 38} textAnchor="middle" fill="#94A3B8" fontSize="11">{n.label}</text>
              </g>
            ))}
          </svg>
          <h2 className="text-2xl font-bold text-center mt-4">Your Money. Your Family. Your Business. Your Future.</h2>
          <p className="text-sm text-[#94A3B8] text-center mt-2 max-w-md mx-auto">
            Deterministic double-entry ledger, 9 specialized financial agents, Monte Carlo forecasting & family governance in one unified OS.
          </p>
        </div>

        <div className="text-xs text-[#64748B] z-10 flex items-center gap-2">
          <ShieldCheck className="h-4 w-4 text-[#24D6A1]" /> Bank-Grade Security & Encrypted Double-Entry Ledger
        </div>
      </div>

      {/* Right Login Card */}
      <div className="flex items-center justify-center p-6 sm:p-10">
        <div className="w-full max-w-md rounded-2xl bg-[#151B29] border border-white/10 p-6 sm:p-8 space-y-5 shadow-2xl">
          <div>
            <h1 className="text-xl font-bold">Sign in to Command Center</h1>
            <p className="text-xs text-[#94A3B8] mt-1">Access your unified personal, family & business workspace</p>
          </div>

          <form onSubmit={handleLogin} className="space-y-4 text-xs">
            <div>
              <label htmlFor="login-email" className="block text-[#94A3B8] mb-1">Email Address</label>
              <div className="relative">
                <Mail className="h-4 w-4 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  id="login-email"
                  autoComplete="email"
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full rounded-xl bg-[#1B2333] border border-white/10 pl-9 pr-3 py-2.5 text-sm focus:outline-none focus:border-[#38D9FF]"
                />
              </div>
            </div>

            <div>
              <label htmlFor="login-password" className="block text-[#94A3B8] mb-1">Password</label>
              <div className="relative">
                <Lock className="h-4 w-4 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  id="login-password"
                  autoComplete="current-password"
                  type="password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full rounded-xl bg-[#1B2333] border border-white/10 pl-9 pr-3 py-2.5 text-sm focus:outline-none focus:border-[#38D9FF]"
                />
              </div>
            </div>

            <div className="flex items-center justify-between">
              <label className="inline-flex items-center gap-2 cursor-pointer text-[#94A3B8]">
                <input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} className="accent-[#38D9FF]" />
                Remember me
              </label>
              <button
                type="button"
                onClick={() => pushToast({ title: 'Password Reset', description: 'Password reset link sent to your registered email.', variant: 'info' })}
                className="text-[#38D9FF] hover:underline"
              >
                Forgot password?
              </button>
            </div>

            <button
              type="submit"
              className="w-full py-2.5 rounded-xl bg-[#38D9FF] text-[#080B12] font-bold text-sm inline-flex items-center justify-center gap-2 hover:opacity-90"
            >
              Launch Command Center <ArrowRight className="h-4 w-4" />
            </button>
          </form>

          <button
            type="button"
            onClick={() => void handleGoogleSignIn()}
            className="w-full py-2.5 rounded-xl bg-[#1B2333] border border-white/10 text-xs font-semibold hover:border-[#38D9FF]/40"
          >
            Continue with Google
          </button>

          <div className="flex items-center justify-between text-xs text-[#94A3B8] pt-2 border-t border-white/10">
            <Link href="/register" className="text-[#38D9FF] hover:underline">Create an account →</Link>
            <Link href="/onboarding" className="text-[#9B7CFF] hover:underline">Run Onboarding Wizard →</Link>
          </div>
        </div>
      </div>
    </div>
  );
}

