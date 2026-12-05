'use client';

import React, { useMemo, useState } from 'react';
import { group, linkHorizontal, sum } from 'd3';
import { formatINR } from '@/lib/format';
import { Transaction } from '@/types';

interface SankeyNodeDef {
  id: string;
  label: string;
  col: number;
  amountPaise: number;
  color: string;
  detail: string;
  categoryKey?: string;
}

interface SankeyLinkDef {
  source: string;
  target: string;
  value: number;
  color: string;
}

export function MoneyFlowSankey({ transactions }: { transactions: Transaction[] }) {
  const [hoveredNodeId, setHoveredNodeId] = useState<string | null>(null);

  const { nodes, links, nodeMap } = useMemo(() => {
    const rawNodes: SankeyNodeDef[] = [
      { id: 'inc_sal', label: 'Salary & Income', col: 0, amountPaise: 11_000_000, color: '#24D6A1', detail: 'Monthly payroll NEFT credit' },
      { id: 'inc_biz', label: 'Business Revenue', col: 0, amountPaise: 62_500_000, color: '#38D9FF', detail: 'B2B customer collections' },

      { id: 'acc_per', label: 'Personal Account', col: 1, amountPaise: 11_000_000, color: '#5378FF', detail: 'Personal Command Account' },
      { id: 'acc_fam', label: 'Family Vault', col: 1, amountPaise: 3_500_000, color: '#9B7CFF', detail: 'Household & teen allowances' },
      { id: 'acc_biz', label: 'Business Ops', col: 1, amountPaise: 59_000_000, color: '#38D9FF', detail: 'Sharma Retail & Supply Co.' },

      { id: 'exp_house', label: 'Housing & Bills', col: 2, amountPaise: 3_012_000, color: '#FFB547', detail: 'Rent, BESCOM electricity & utilities', categoryKey: 'Housing' },
      { id: 'exp_life', label: 'Food & Lifestyle', col: 2, amountPaise: 2_310_000, color: '#FF5B70', detail: 'Groceries, Swiggy, Zomato, Shopping', categoryKey: 'Groceries' },
      { id: 'exp_biz', label: 'Inventory & Ops', col: 2, amountPaise: 47_200_000, color: '#F97316', detail: 'Packaging stock, supplier bills & equipment', categoryKey: 'Inventory' },

      { id: 'sav_res', label: 'Savings Reserve', col: 3, amountPaise: 9_178_000, color: '#24D6A1', detail: 'Emergency reserve & retained profit' },
      { id: 'inv_sip', label: 'SIPs & Wealth', col: 4, amountPaise: 11_800_000, color: '#9B7CFF', detail: 'Index Funds, Flexi Cap, Gold & EPF' },
    ];

    const rawLinks: SankeyLinkDef[] = [
      { source: 'inc_sal', target: 'acc_per', value: 11_000_000, color: '#24D6A1' },
      { source: 'inc_biz', target: 'acc_biz', value: 59_000_000, color: '#38D9FF' },
      { source: 'inc_biz', target: 'acc_fam', value: 3_500_000, color: '#9B7CFF' },

      { source: 'acc_per', target: 'exp_house', value: 3_012_000, color: '#FFB547' },
      { source: 'acc_per', target: 'exp_life', value: 1_510_000, color: '#FF5B70' },
      { source: 'acc_per', target: 'sav_res', value: 3_478_000, color: '#24D6A1' },
      { source: 'acc_per', target: 'inv_sip', value: 3_000_000, color: '#9B7CFF' },

      { source: 'acc_fam', target: 'exp_life', value: 1_800_000, color: '#FF5B70' },
      { source: 'acc_fam', target: 'sav_res', value: 1_700_000, color: '#24D6A1' },

      { source: 'acc_biz', target: 'exp_biz', value: 47_200_000, color: '#F97316' },
      { source: 'acc_biz', target: 'sav_res', value: 11_800_000, color: '#24D6A1' },

      { source: 'sav_res', target: 'inv_sip', value: 8_800_000, color: '#9B7CFF' },
    ];

    const height = 310;
    const colX = [24, 200, 390, 585, 745];

    // Group by column and lay out vertically using d3 scale
    const byCol = group(rawNodes, (d: SankeyNodeDef) => d.col);
    const positioned = new Map<string, SankeyNodeDef & { x: number; y: number; h: number }>();

    byCol.forEach((colNodes: SankeyNodeDef[], col: number) => {
      const total = sum(colNodes, (n: SankeyNodeDef) => n.amountPaise) || 1;
      const usableH = height - 48 - (colNodes.length - 1) * 18;
      let cursorY = 24;
      colNodes.forEach((n) => {
        const h = Math.max(28, Math.round((n.amountPaise / total) * usableH));
        positioned.set(n.id, { ...n, x: colX[col], y: cursorY, h });
        cursorY += h + 18;
      });
    });

    return {
      nodes: Array.from(positioned.values()),
      links: rawLinks,
      nodeMap: positioned,
    };
  }, []);

  const totalFlow = 73_500_000;
  const hoveredNode = hoveredNodeId ? nodeMap.get(hoveredNodeId) : null;
  const relatedTxns = useMemo(() => {
    if (!hoveredNode) return [];
    const key = hoveredNode.categoryKey?.toLowerCase();
    return transactions
      .filter((t) => {
        if (hoveredNode.id === 'acc_per') return t.accountId === 'acc_personal_01';
        if (hoveredNode.id === 'acc_fam') return t.accountId.includes('family') || t.accountId.includes('parent') || t.accountId.includes('teen');
        if (hoveredNode.id === 'acc_biz') return t.accountId === 'acc_business_01';
        if (key) return t.category.toLowerCase().includes(key) || t.merchant.toLowerCase().includes(key);
        return t.type === 'credit';
      })
      .slice(0, 3);
  }, [hoveredNode, transactions]);

  const linkGenerator = linkHorizontal();

  return (
    <div className="relative">
      <div className="w-full overflow-x-auto">
        <svg role="img" aria-label="Money flow from income through accounts to expenses, savings and investments" viewBox="0 0 880 320" className="w-full min-w-[640px] h-[270px] sm:h-[310px]">
          {/* Column Headers */}
          {['1. Income', '2. Accounts', '3. Expenses', '4. Savings', '5. Investments'].map((lbl, i) => (
            <text
              key={lbl}
              x={[24, 200, 390, 585, 745][i]}
              y={14}
              fill="#64748B"
              fontSize="10"
              fontWeight="600"
            >
              {lbl}
            </text>
          ))}

          {/* Flow Ribbons */}
          {links.map((lnk, idx) => {
            const s = nodeMap.get(lnk.source);
            const t = nodeMap.get(lnk.target);
            if (!s || !t) return null;
            const pathD = linkGenerator({
              source: [s.x + 18, s.y + s.h / 2],
              target: [t.x, t.y + t.h / 2],
            });
            const isHighlighted =
              !hoveredNodeId || hoveredNodeId === lnk.source || hoveredNodeId === lnk.target;
            const strokeW = Math.max(4, Math.min(24, (lnk.value / totalFlow) * 48));

            return (
              <path
                key={idx}
                d={pathD || ''}
                fill="none"
                stroke={lnk.color}
                strokeWidth={strokeW}
                strokeOpacity={isHighlighted ? 0.34 : 0.08}
                className="transition-all duration-200"
              />
            );
          })}

          {/* Nodes */}
          {nodes.map((node) => {
            const isSelected = hoveredNodeId === node.id;
            return (
              <g
                key={node.id}
                onMouseEnter={() => setHoveredNodeId(node.id)}
                onMouseLeave={() => setHoveredNodeId(null)}
                className="cursor-pointer"
              >
                <rect
                  x={node.x}
                  y={node.y}
                  width={18}
                  height={node.h}
                  rx={5}
                  fill={node.color}
                  opacity={hoveredNodeId && !isSelected ? 0.45 : 0.95}
                />
                <text
                  x={node.x + 24}
                  y={node.y + node.h / 2 - 4}
                  fill="var(--text-primary)"
                  fontSize="11"
                  fontWeight="600"
                >
                  {node.label}
                </text>
                <text
                  x={node.x + 24}
                  y={node.y + node.h / 2 + 10}
                  fill="var(--text-secondary)"
                  fontSize="10"
                >
                  {formatINR(node.amountPaise, { compact: true })} (
                  {((node.amountPaise / totalFlow) * 100).toFixed(0)}%)
                </text>
              </g>
            );
          })}
        </svg>
      </div>

      {/* Hover Tooltip Card */}
      <div className="mt-2 min-h-[54px] rounded-xl surface-elevated px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-3 text-xs">
        {hoveredNode ? (
          <>
            <div>
              <span className="font-semibold text-[var(--text-primary)]">{hoveredNode.label}</span>
              <span className="mx-2 text-[var(--text-muted)]">•</span>
              <span className="font-mono text-[#38D9FF]">{formatINR(hoveredNode.amountPaise)}</span>
              <span className="mx-2 text-[var(--text-muted)]">•</span>
              <span className="text-[var(--text-secondary)]">
                {((hoveredNode.amountPaise / totalFlow) * 100).toFixed(1)}% of total monthly flow —{' '}
                {hoveredNode.detail}
              </span>
            </div>
            {relatedTxns.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {relatedTxns.map((t) => (
                  <span
                    key={t.id}
                    className="px-2 py-0.5 rounded-md bg-[var(--surface-1)] border border-[var(--border-subtle)] text-[11px]"
                  >
                    {t.merchant}: {formatINR(t.amountPaise)}
                  </span>
                ))}
              </div>
            )}
          </>
        ) : (
          <span className="text-[var(--text-muted)]">
            Hover over any node in the D3 Sankey diagram to inspect flow amounts, share %, and linked transactions.
          </span>
        )}
      </div>
    </div>
  );
}

