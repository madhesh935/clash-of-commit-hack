'use client';

/** State that only exists in live mode: session, connection and raw server data. */

import { create } from 'zustand';
import type { AnomalyAlert } from '@/types';
import type { Categories } from '@/services/live/adapters';
import type { Cashflow, InsightCard, ServerEvent, ServerInvoice, TeenCard } from '@/services/live/types';

export interface Session {
  token: string;
  userId: string;
  role: 'owner' | 'teen';
}

export type Connection = 'connecting' | 'live' | 'disconnected';

export interface LiveState {
  restored: boolean; // has the saved session been read yet?
  session: Session | null;
  ready: boolean; // first load finished
  connection: Connection;
  events: ServerEvent[]; // oldest first, capped
  lastSeq: number;
  categories: Categories;
  teens: TeenCard[];
  insights: InsightCard[];
  invoices: ServerInvoice[];
  cashflow: Cashflow | null;
  simulatorRunning: boolean;
  pulse: number; // seq of the newest anomaly seen live; 0 for none
  drawer: string | null; // trace panel: 'recent', a payment or event id, or closed
  triage: Record<string, { status: AnomalyAlert['status']; notes: string[] }>;
  readNotifications: Set<string>;
}

export const EMPTY_LIVE: Omit<LiveState, 'restored' | 'session'> = {
  ready: false,
  connection: 'connecting',
  events: [],
  lastSeq: 0,
  categories: {},
  teens: [],
  insights: [],
  invoices: [],
  cashflow: null,
  simulatorRunning: false,
  pulse: 0,
  drawer: null,
  triage: {},
  readNotifications: new Set(),
};

export const useLiveStore = create<LiveState>(() => ({
  restored: false,
  session: null,
  ...EMPTY_LIVE,
}));

const MAX_EVENTS = 800;

/** Add events once each, keeping seq order. */
export function mergeEvents(incoming: ServerEvent[]) {
  useLiveStore.setState((state) => {
    const known = new Set(state.events.map((e) => e.seq));
    const fresh = incoming.filter((e) => !known.has(e.seq));
    if (!fresh.length) return {};
    const events = [...state.events, ...fresh].sort((a, b) => a.seq - b.seq).slice(-MAX_EVENTS);
    return { events };
  });
}
