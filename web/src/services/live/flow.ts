/**
 * Where the money came from and went, from the ledger's own entries.
 * Moving money between two of your own accounts is neither, so it is counted apart.
 */

import type { Transaction } from '@/types';

export const GROUPS = [
  { id: 'personal', label: 'Personal', types: ['personal'] },
  { id: 'family', label: 'Family vault', types: ['family_parent'] },
  { id: 'teens', label: 'Teen wallets', types: ['family_teen'] },
  { id: 'business', label: 'Business', types: ['business'] },
];

export interface FlowNode {
  id: string;
  label: string;
  paise: number;
}

export interface Flow {
  source: string;
  target: string;
  paise: number;
  direction: 'in' | 'out';
  examples: Transaction[]; // the biggest payments behind this flow
}

export interface MoneyFlow {
  sources: FlowNode[];
  accounts: FlowNode[];
  uses: FlowNode[];
  flows: Flow[];
  totalInPaise: number;
  totalOutPaise: number;
  transfersPaise: number;
}

const NOT_FLOW = 'Opening balance';

/** The biggest names stay; the rest are added together as "Other". */
function top(totals: Map<string, number>, keep: number, other: string) {
  const ordered = [...totals].sort((a, b) => b[1] - a[1]);
  const named = new Set(ordered.slice(0, ordered.length > keep ? keep - 1 : keep).map(([name]) => name));
  return (name: string) => (named.has(name) ? name : other);
}

export function moneyFlow(transactions: Transaction[], accountIds: string[], since: number): MoneyFlow {
  const shown = new Set(accountIds);
  const mine = transactions.filter(
    (t) =>
      shown.has(t.accountId) &&
      (t.status === 'completed' || t.status === 'flagged') &&
      t.category !== NOT_FLOW &&
      Date.parse(t.date) >= since
  );
  const external = mine.filter((t) => !t.counterpartyAccountId || t.counterpartyAccountId === 'ext_world');
  const transfersPaise = mine
    .filter((t) => t.type === 'debit' && t.counterpartyAccountId && t.counterpartyAccountId !== 'ext_world')
    .reduce((sum, t) => sum + t.amountPaise, 0);

  const totals = (type: 'credit' | 'debit') => {
    const sums = new Map<string, number>();
    for (const t of external) if (t.type === type) sums.set(t.category, (sums.get(t.category) ?? 0) + t.amountPaise);
    return sums;
  };
  const sourceName = top(totals('credit'), 4, 'Other income');
  const spendName = top(totals('debit'), 7, 'Other spending');
  const groupOf = (t: Transaction) => GROUPS.find((g) => g.types.includes(t.accountType))!;

  const flows = new Map<string, Flow>();
  const sources = new Map<string, FlowNode>();
  const uses = new Map<string, FlowNode>();
  const accounts = new Map<string, { node: FlowNode; in: number; out: number }>();
  const add = (nodes: Map<string, FlowNode>, id: string, label: string, paise: number) => {
    const node = nodes.get(id) ?? { id, label, paise: 0 };
    node.paise += paise;
    nodes.set(id, node);
  };

  for (const t of external) {
    const group = groupOf(t);
    const income = t.type === 'credit';
    const name = income ? sourceName(t.category) : spendName(t.category);
    const end = `${income ? 'from' : 'to'}:${name}`;
    add(income ? sources : uses, end, name, t.amountPaise);

    const account = accounts.get(group.id) ?? { node: { id: group.id, label: group.label, paise: 0 }, in: 0, out: 0 };
    if (income) account.in += t.amountPaise;
    else account.out += t.amountPaise;
    account.node.paise = Math.max(account.in, account.out);
    accounts.set(group.id, account);

    const [source, target] = income ? [end, group.id] : [group.id, end];
    const key = `${source}>${target}`;
    const flow = flows.get(key) ?? { source, target, paise: 0, direction: income ? 'in' : 'out', examples: [] };
    flow.paise += t.amountPaise;
    flow.examples.push(t);
    flows.set(key, flow);
  }

  const bySize = (a: FlowNode, b: FlowNode) => b.paise - a.paise;
  const sum = (nodes: Map<string, FlowNode>) => [...nodes.values()].reduce((s, n) => s + n.paise, 0);
  return {
    sources: [...sources.values()].sort(bySize),
    accounts: GROUPS.flatMap((g) => (accounts.has(g.id) ? [accounts.get(g.id)!.node] : [])),
    uses: [...uses.values()].sort(bySize),
    flows: [...flows.values()].map((f) => ({
      ...f,
      examples: f.examples.sort((a, b) => b.amountPaise - a.amountPaise).slice(0, 3),
    })),
    totalInPaise: sum(sources),
    totalOutPaise: sum(uses),
    transfersPaise,
  };
}
