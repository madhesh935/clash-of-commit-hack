'use client';

import React, { useEffect, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import { formatINR } from '@/lib/format';

export function AnimatedINR({
  paise,
  compact = false,
  showSign = false,
  className = '',
}: {
  paise: number;
  compact?: boolean;
  showSign?: boolean;
  className?: string;
}) {
  const [display, setDisplay] = useState(paise);
  const prevRef = useRef(paise);

  useEffect(() => {
    const start = prevRef.current;
    const end = paise;
    if (start === end) return;
    const duration = 450;
    const startTime = performance.now();
    let raf = 0;

    const tick = (now: number) => {
      const p = Math.min(1, (now - startTime) / duration);
      const eased = 1 - Math.pow(1 - p, 3);
      setDisplay(Math.round(start + (end - start) * eased));
      if (p < 1) {
        raf = requestAnimationFrame(tick);
      } else {
        prevRef.current = end;
      }
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [paise]);

  return (
    <span className={`tabular-nums ${className}`}>
      {formatINR(display, { compact, showSign })}
    </span>
  );
}

export function PanelCard({
  children,
  className = '',
  title,
  subtitle,
  action,
  glass = false,
}: {
  children: React.ReactNode;
  className?: string;
  title?: string;
  subtitle?: string;
  action?: React.ReactNode;
  glass?: boolean;
}) {
  return (
    <motion.section
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.22 }}
      className={`min-w-0 ${glass ? 'glass-panel' : 'surface-card'} rounded-xl p-3.5 sm:p-4 ${className}`}
    >
      {(title || action) && (
        <div className="flex flex-wrap items-start justify-between gap-2 mb-3">
          <div>
            {title && (
              <h3 className="text-sm font-semibold tracking-tight text-[var(--text-primary)]">
                {title}
              </h3>
            )}
            {subtitle && (
              <p className="text-xs text-[var(--text-secondary)] mt-0.5">{subtitle}</p>
            )}
          </div>
          {action && <div className="flex items-center gap-2">{action}</div>}
        </div>
      )}
      {children}
    </motion.section>
  );
}

export function StatusPill({
  variant = 'info',
  children,
  pulse = false,
}: {
  variant?: 'success' | 'warning' | 'danger' | 'info' | 'violet' | 'neutral';
  children: React.ReactNode;
  pulse?: boolean;
}) {
  const styles: Record<string, string> = {
    success: 'bg-[#24D6A1]/12 text-[#24D6A1] border-[#24D6A1]/30',
    warning: 'bg-[#FFB547]/12 text-[#FFB547] border-[#FFB547]/30',
    danger: 'bg-[#FF5B70]/12 text-[#FF5B70] border-[#FF5B70]/30',
    info: 'bg-[#38D9FF]/12 text-[#38D9FF] border-[#38D9FF]/30',
    violet: 'bg-[#9B7CFF]/12 text-[#9B7CFF] border-[#9B7CFF]/30',
    neutral: 'bg-slate-500/12 text-[var(--text-secondary)] border-slate-500/25',
  };

  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[11px] font-medium border ${styles[variant]}`}
    >
      {pulse && (
        <span className="relative flex h-1.5 w-1.5">
          <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-current opacity-75" />
          <span className="relative inline-flex rounded-full h-1.5 w-1.5 bg-current" />
        </span>
      )}
      {children}
    </span>
  );
}

export function MetricKpiCard({
  label,
  value,
  deltaPct,
  subtitle,
  icon,
  accent = '#38D9FF',
}: {
  label: string;
  value: React.ReactNode;
  deltaPct?: number;
  subtitle?: string;
  icon?: React.ReactNode;
  accent?: string;
}) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.2 }}
      className="surface-card rounded-xl p-3.5 hover:border-[#38D9FF]/30 transition-colors"
    >
      <div className="flex items-center justify-between gap-2">
        <span className="text-[11px] font-medium uppercase tracking-wider text-[var(--text-secondary)]">
          {label}
        </span>
        {icon && (
          <div
            className="h-7 w-7 rounded-lg flex items-center justify-center"
            style={{ backgroundColor: `${accent}18`, color: accent }}
          >
            {icon}
          </div>
        )}
      </div>
      <div className="mt-2 text-xl sm:text-2xl font-semibold tracking-tight text-[var(--text-primary)] tabular-nums">
        {value}
      </div>
      <div className="mt-1.5 flex items-center justify-between gap-2 text-xs">
        {typeof deltaPct === 'number' ? (
          <span
            className={`font-medium tabular-nums ${
              deltaPct >= 0 ? 'text-[#24D6A1]' : 'text-[#FF5B70]'
            }`}
          >
            {deltaPct >= 0 ? '▲' : '▼'} {Math.abs(deltaPct).toFixed(1)}% vs last mo
          </span>
        ) : (
          <span className="text-[var(--text-muted)]">{subtitle}</span>
        )}
        {typeof deltaPct === 'number' && subtitle && (
          <span className="text-[var(--text-muted)] truncate">{subtitle}</span>
        )}
      </div>
    </motion.div>
  );
}

