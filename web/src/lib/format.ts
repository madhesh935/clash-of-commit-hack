/**
 * Centralized Indian currency (INR) and formatting utilities.
 * All money values in state are stored as integer paise; formatting happens only at display time.
 */

export function formatINR(paise: number, options?: { compact?: boolean; showSign?: boolean }): string {
  const rupees = paise / 100;
  const absRupees = Math.abs(rupees);
  const sign = paise < 0 ? '-' : options?.showSign && paise > 0 ? '+' : '';

  if (options?.compact) {
    if (absRupees >= 1_00_00_000) {
      return `${sign}₹${(absRupees / 1_00_00_000).toFixed(2)} Cr`;
    }
    if (absRupees >= 1_00_000) {
      return `${sign}₹${(absRupees / 1_00_000).toFixed(2)} L`;
    }
    if (absRupees >= 1_000) {
      return `${sign}₹${(absRupees / 1_000).toFixed(1)}K`;
    }
  }

  const formatted = new Intl.NumberFormat('en-IN', {
    maximumFractionDigits: absRupees % 1 === 0 ? 0 : 2,
    minimumFractionDigits: 0,
  }).format(absRupees);

  return `${sign}₹${formatted}`;
}

export function formatRupees(rupees: number, compact = false): string {
  return formatINR(Math.round(rupees * 100), { compact });
}

export function formatDateShort(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

export function formatDateTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function formatPercent(value: number, showSign = false): string {
  const sign = showSign && value > 0 ? '+' : '';
  return `${sign}${value.toFixed(1)}%`;
}

export function downloadCSV(filename: string, headers: string[], rows: (string | number)[][]): void {
  const escape = (cell: string | number) => {
    const str = String(cell ?? '');
    if (str.includes(',') || str.includes('"') || str.includes('\n')) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };
  const csv = [headers.map(escape).join(','), ...rows.map((r) => r.map(escape).join(','))].join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.setAttribute('download', filename);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

