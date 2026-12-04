'use client';

import React, { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { ArrowRight } from 'lucide-react';
import { API_BASE_URL, ApiError } from '@/services/api/client';
import { signIn, signOut } from '@/services/live/sync';

const DEMO_USERS = [
  { id: 'user_owner', name: 'Arjun Sharma', role: 'Owner: personal, family and business' },
  { id: 'user_teen_01', name: 'Aarav Sharma', role: 'Teen account' },
  { id: 'user_teen_02', name: 'Diya Sharma', role: 'Teen account' },
  { id: 'user_teen_03', name: 'Rohan Sharma', role: 'Teen account' },
];

/** The sandbox has no passwords: pick which demo person to be. */
export function LiveLoginForm() {
  const router = useRouter();
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');

  // Arriving here is "sign out / switch account".
  useEffect(() => {
    signOut();
  }, []);

  const choose = async (userId: string) => {
    setBusy(userId);
    setError('');
    try {
      const session = await signIn(userId);
      router.push(session.role === 'teen' ? '/family/child' : '/');
    } catch (failure) {
      setError(
        failure instanceof ApiError && failure.status === 0
          ? `Cannot reach the backend at ${API_BASE_URL}. Is it running?`
          : failure instanceof Error
            ? failure.message
            : 'Sign in failed'
      );
    } finally {
      setBusy('');
    }
  };

  return (
    <div className="space-y-2">
      {DEMO_USERS.map((user) => (
        <button
          key={user.id}
          type="button"
          disabled={Boolean(busy)}
          onClick={() => void choose(user.id)}
          className="w-full flex items-center justify-between gap-3 rounded-xl bg-[#1B2333] border border-white/10 px-4 py-3 text-left hover:border-[#38D9FF]/50 disabled:opacity-60"
        >
          <span>
            <span className="block text-sm font-semibold">{user.name}</span>
            <span className="block text-[11px] text-[#94A3B8]">{user.role}</span>
          </span>
          {busy === user.id ? (
            <span className="h-4 w-4 rounded-full border-2 border-[#38D9FF] border-t-transparent animate-spin" />
          ) : (
            <ArrowRight className="h-4 w-4 text-[#38D9FF]" />
          )}
        </button>
      ))}
      {error && (
        <p role="alert" className="text-xs text-[#FF5B70]">
          {error}
        </p>
      )}
      <p className="text-[11px] text-[#64748B] pt-1">Sandbox only: no passwords and no real money.</p>
    </div>
  );
}
