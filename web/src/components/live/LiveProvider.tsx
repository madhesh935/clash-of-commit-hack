'use client';

/** In live mode, shows a screen only once there is real data to put on it. */

import React, { Suspense, useEffect } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { API_BASE_URL, LIVE } from '@/services/api/client';
import { restoreSession, signOut } from '@/services/live/sync';
import { useLiveStore } from '@/store/useLiveStore';

const OPEN_ROUTES = ['/login', '/register', '/onboarding'];
const TEEN_HOME = '/family/child';

function Gate({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const { restored, session, ready, connection } = useLiveStore();
  const open = OPEN_ROUTES.includes(pathname);
  const teenElsewhere = session?.role === 'teen' && !open && pathname !== TEEN_HOME;

  useEffect(() => {
    if (!useLiveStore.getState().restored) restoreSession();
  }, []);

  useEffect(() => {
    if (!restored || open) return;
    if (!session) router.replace('/login');
    else if (teenElsewhere) router.replace(TEEN_HOME);
  }, [restored, session, open, teenElsewhere, router]);

  if (open || (session && ready && !teenElsewhere)) return children;

  return (
    <div className="min-h-screen flex flex-col items-center justify-center gap-3 bg-[#080B12] text-[#94A3B8] text-sm p-6 text-center">
      <div className="h-8 w-8 rounded-full border-2 border-[#38D9FF] border-t-transparent animate-spin" />
      {session && connection === 'disconnected' ? (
        <>
          <p>
            Cannot reach the backend at <span className="font-mono">{API_BASE_URL}</span>. Retrying…
          </p>
          <Link href="/login" onClick={signOut} className="text-[#38D9FF] hover:underline">
            Back to sign in
          </Link>
        </>
      ) : (
        <p>Loading your accounts…</p>
      )}
    </div>
  );
}

export function LiveProvider({ children }: { children: React.ReactNode }) {
  if (!LIVE) return children;
  return (
    <Suspense fallback={<div className="min-h-screen bg-[#080B12]" />}>
      <Gate>{children}</Gate>
    </Suspense>
  );
}
