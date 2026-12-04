'use client';

import React from 'react';
import Link from 'next/link';
import { motion } from 'framer-motion';
import { useLiveStore } from '@/store/useLiveStore';
import type { InsightCard } from '@/services/live/types';

const ACCENT = { critical: '#FF5B70', warning: '#FFB547', info: '#38D9FF' };

function target(card: InsightCard) {
  if (card.id.startsWith('anomaly:')) return '/anomalies';
  if (card.id.startsWith('shortage:')) return '/forecasting';
  if (card.account_id === 'acc_business_01') return '/business';
  if (card.account_id === 'acc_personal_01') return '/personal';
  return '/family/parent';
}

/** The backend's insight cards for the accounts on screen, most severe first. */
export function InsightStrip({ accountIds }: { accountIds: string[] }) {
  const insights = useLiveStore((s) => s.insights);
  const pulse = useLiveStore((s) => s.pulse);
  const cards = insights.filter((c) => accountIds.includes(c.account_id)).slice(0, 4);
  if (!cards.length) return null;

  return (
    <section aria-label="Insights" className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3">
      {cards.map((card) => {
        const anomaly = card.id.startsWith('anomaly:');
        const accent = ACCENT[card.severity];
        return (
          <motion.div
            // A new live anomaly remounts the card, which replays the pulse.
            key={anomaly ? `${card.id}:${pulse}` : card.id}
            initial={anomaly && pulse ? { boxShadow: `0 0 0 0 ${accent}cc` } : false}
            animate={anomaly && pulse ? { boxShadow: `0 0 0 12px ${accent}00` } : {}}
            transition={{ duration: 1.1, repeat: 3 }}
            className="rounded-xl"
          >
            <Link
              href={target(card)}
              className="block h-full rounded-xl surface-card border border-[var(--border-subtle)] p-3 hover:border-[#38D9FF]/40"
              style={{ borderLeft: `3px solid ${accent}` }}
            >
              <div className="text-xs font-semibold" style={{ color: accent }}>
                {card.title}
              </div>
              <p className="text-[11px] text-[var(--text-secondary)] mt-1 leading-relaxed">{card.message}</p>
            </Link>
          </motion.div>
        );
      })}
    </section>
  );
}
