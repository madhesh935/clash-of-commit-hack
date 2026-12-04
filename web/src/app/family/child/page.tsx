'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import {
  Award,
  BookOpen,
  CheckCircle2,
  Coins,
  Crown,
  Flame,
  Gamepad2,
  Lock,
  PiggyBank,
  Rocket,
  Send,
  ShoppingBag,
  Sparkles,
  Star,
  Trophy,
  Utensils,
  Zap,
} from 'lucide-react';
import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from 'recharts';
import { useFinNexusStore } from '@/store/useFinNexusStore';
import { AnimatedINR, PanelCard, StatusPill } from '@/components/shared/UIPrimitives';
import { formatDateTime, formatINR } from '@/lib/format';

interface QuizCard {
  id: string;
  tag: string;
  question: string;
  options: { label: string; badge: string }[];
  correctIdx: number;
  rewardXp: number;
  funFact: string;
}

const KID_QUIZZES: QuizCard[] = [
  {
    id: 'birthday_cash',
    tag: 'Needs vs Wants',
    question: 'You got ₹500 birthday cash! What grows your Goal Rocket fastest?',
    options: [
      { label: 'Spend all ₹500 on snacks today', badge: 'Instant gone' },
      { label: 'Save ₹250 in Goal Jar + enjoy ₹250', badge: 'Balanced!' },
      { label: 'Lose it on random mystery boxes', badge: 'Risky' },
    ],
    correctIdx: 1,
    rewardXp: 80,
    funFact: 'Splitting half to your Goal Vault keeps fun today while getting you closer to big rewards!',
  },
  {
    id: 'daily_snack_math',
    tag: 'Money Math',
    question: 'If you skip 1 ₹50 impulse snack every week for 10 weeks, how much do you save?',
    options: [
      { label: '₹250', badge: 'Too low' },
      { label: '₹500 extra coins!', badge: 'Spot on' },
      { label: '₹100', badge: 'Try again' },
    ],
    correctIdx: 1,
    rewardXp: 75,
    funFact: 'Tiny weekly wins add up fast — ₹50 × 10 weeks = ₹500 toward headphones or sports gear!',
  },
  {
    id: 'cool_off_24h',
    tag: 'Super Habit',
    question: 'You see a cool ₹1,200 toy online. What is the FinMaster superpower?',
    options: [
      { label: 'Wait 24 hours before deciding', badge: 'Pro move' },
      { label: 'Tap Buy Now right away', badge: 'Impulse' },
      { label: 'Spend lunch money', badge: 'Uh oh' },
    ],
    correctIdx: 0,
    rewardXp: 90,
    funFact: 'Waiting 24 hours beats impulse tricks — half the time you realize you want your big goal more!',
  },
  {
    id: 'rule_50_30_20',
    tag: 'Magic Split',
    question: 'When splitting pocket money, what is the Golden Savings Rule?',
    options: [
      { label: 'Save first, spend what is left', badge: 'Smart!' },
      { label: 'Spend everything, save zero', badge: 'Empty jar' },
      { label: 'Borrow from next month', badge: 'Debt trap' },
    ],
    correctIdx: 0,
    rewardXp: 85,
    funFact: 'Pay your Future Self first! Locking savings first protects your Goal Rocket every month.',
  },
];

const BUDDIES = [
  { id: 'fox', label: 'FinFox', symbol: '🦊' },
  { id: 'astro', label: 'Astro', symbol: '🚀' },
  { id: 'lion', label: 'Leo', symbol: '🦁' },
  { id: 'panda', label: 'Poko', symbol: '🐼' },
];

const LEVEL_TITLES = ['Coin Rookie', 'Piggy Scout', 'Smart Ninja', 'Rocket Saver', 'Money Legend'];

const EXPENSE_STYLE = [
  { key: 'Books', label: 'Books & School', color: '#38D9FF', emoji: '📚', tip: 'Brain boosts unlock extra Smart XP!' },
  { key: 'Snacks', label: 'Treats & Hangouts', color: '#FF5B70', emoji: '🍕', tip: 'Swapping 1 treat/week boosts savings fast.' },
  { key: 'Fun', label: 'Games & Sports', color: '#FFB547', emoji: '⚽', tip: 'Great balance between fun & fitness!' },
  { key: 'Saved', label: 'Saved Coins', color: '#24D6A1', emoji: '🏦', tip: 'Awesome! Saved coins power up your Goal Rocket.' },
];

export default function ChildFamilyPage() {
  const { family, approvals, transactions, submitChildPurchaseRequest } = useFinNexusStore();

  const teens = family.members.filter((m) => m.role === 'teen');
  const [selectedTeenId, setSelectedTeenId] = useState(teens[0]?.id || 'user_teen_01');
  const selectedTeen = teens.find((t) => t.id === selectedTeenId) ?? teens[0];

  const [buddyId, setBuddyId] = useState('fox');
  const [selectedExpKey, setSelectedExpKey] = useState<string>('Saved');
  const [snackSkipBonus, setSnackSkipBonus] = useState(0);

  // Interactive Missions, Quiz Arcade & Goal Rocket
  const [claimedQuestsByTeen, setClaimedQuestsByTeen] = useState<Record<string, string[]>>({});
  const [quizIndex, setQuizIndex] = useState(0);
  const [quizAnswersByTeen, setQuizAnswersByTeen] = useState<Record<string, Record<string, number>>>({});
  const [jarSavedByTeen, setJarSavedByTeen] = useState<Record<string, number>>({});
  const [goalChoice, setGoalChoice] = useState<'Headphones' | 'Coding Kit' | 'Bicycle'>('Coding Kit');

  // Parent Ask form
  const [reqMerchant, setReqMerchant] = useState('');
  const [reqCategory, setReqCategory] = useState('Education');
  const [reqAmountRupees, setReqAmountRupees] = useState('650');
  const [reqReason, setReqReason] = useState('');

  // Coach chat
  const [coachInput, setCoachInput] = useState('');
  const [coachChat, setCoachChat] = useState<{ from: 'coach' | 'child'; text: string }[]>([
    {
      from: 'coach',
      text: 'Awesome discipline! Keeping small impulse spends low protects your savings streak and literacy score.',
    },
  ]);

  if (!selectedTeen) return null;

  const myApprovals = approvals.filter((a) => a.teenId === selectedTeen.id);
  const myTransactions = transactions.filter((t) => t.accountId === selectedTeen.accountId).slice(0, 5);

  const spentRupees = Math.round(selectedTeen.spentAmountPaise / 100);
  const remainingRupees = Math.round(
    Math.max(0, selectedTeen.monthlyAllowancePaise - selectedTeen.spentAmountPaise) / 100
  );
  const spendingChart = [
    { label: 'Education & Books', amount: Math.round(spentRupees * 0.45) },
    { label: 'Food & Hangouts', amount: Math.round(spentRupees * 0.35) },
    { label: 'Sports & Hobbies', amount: Math.round(spentRupees * 0.2) },
    { label: 'Remaining Budget', amount: remainingRupees },
  ];

  const remainingAllowancePaise = Math.max(
    0,
    selectedTeen.monthlyAllowancePaise - selectedTeen.spentAmountPaise
  );

  const handleRequestSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const rupees = Number(reqAmountRupees);
    if (!reqMerchant.trim() || !reqReason.trim() || !(rupees > 0)) return;
    submitChildPurchaseRequest({
      teenId: selectedTeen.id,
      merchant: reqMerchant.trim(),
      category: reqCategory,
      amountPaise: Math.round(rupees * 100),
      reason: reqReason.trim(),
    });
    setReqMerchant('');
    setReqReason('');
  };

  const handleCoachAsk = (e: React.FormEvent) => {
    e.preventDefault();
    if (!coachInput.trim()) return;
    const q = coachInput.trim();
    const reply = `Hey ${selectedTeen.name.split(' ')[0]}! You have ${formatINR(
      selectedTeen.availableBalancePaise
    )} available and a ${selectedTeen.streakDays ?? 14}-day smart spending streak. Saving 20% of your monthly allowance adds ${formatINR(
      Math.round(selectedTeen.monthlyAllowancePaise * 0.2)
    )} toward your personal goals.`;
    setCoachChat((prev) => [...prev, { from: 'child', text: q }, { from: 'coach', text: reply }]);
    setCoachInput('');
  };

  return (
    <div className="space-y-5">
      {/* Header + Child Profile Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-xl sm:text-2xl font-bold tracking-tight">
              Child & Teen Financial Hub
            </h1>
            <StatusPill variant="info">
              <Sparkles className="h-3 w-3" /> {selectedTeen.name}
            </StatusPill>
          </div>
          <p className="text-xs sm:text-sm text-[var(--text-secondary)]">
            Pocket money, purchase requests, spending streaks, badges & supportive money coach
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 p-1 rounded-xl surface-elevated border border-[var(--border-subtle)]">
            {teens.map((t) => (
              <button
                key={t.id}
                onClick={() => setSelectedTeenId(t.id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                  selectedTeen.id === t.id
                    ? 'bg-[#38D9FF] text-[#080B12]'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                {t.name.split(' ')[0]}{t.age ? ` (${t.age})` : ''}
              </button>
            ))}
          </div>
          <Link
            href="/family/parent"
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg surface-elevated text-xs font-medium text-[#9B7CFF] hover:border-[#9B7CFF]/40"
          >
            <Lock className="h-3.5 w-3.5" /> Parent Portal
          </Link>
        </div>
      </div>

      {/* Frozen Wallet Alert */}
      {selectedTeen.isFrozen && (
        <div className="rounded-xl bg-[#FF5B70]/15 border border-[#FF5B70]/40 p-4 flex items-center gap-3 text-xs">
          <Lock className="h-5 w-5 text-[#FF5B70] shrink-0" />
          <div>
            <div className="font-semibold text-[#FF5B70]">Your Wallet Is Currently Paused by a Parent</div>
            <p className="text-[var(--text-secondary)] mt-0.5">
              New spending and purchase requests are temporarily disabled until your parent unfreezes your card in the Parent Governance Portal.
            </p>
          </div>
        </div>
      )}

      {/* Child KPIs */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
        <MetricKpiCard
          label="Available Pocket Money"
          value={<AnimatedINR paise={selectedTeen.availableBalancePaise} />}
          subtitle={`Daily cap: ${formatINR(selectedTeen.dailyLimitPaise)}`}
          accent="#38D9FF"
          icon={<Wallet className="h-4 w-4" />}
        />
        <MetricKpiCard
          label="Monthly Allowance Left"
          value={<AnimatedINR paise={remainingAllowancePaise} />}
          subtitle={`Out of ${formatINR(selectedTeen.monthlyAllowancePaise)}`}
          accent="#9B7CFF"
        />
        <MetricKpiCard
          label="Smart Spending Streak"
          value={`${selectedTeen.streakDays ?? 14} Days`}
          subtitle="Under daily cap"
          accent="#FFB547"
          icon={<Flame className="h-4 w-4" />}
        />
        <MetricKpiCard
          label="Financial Literacy Score"
          value={`${selectedTeen.literacyScore ?? 82} / 100`}
          subtitle="Steady growth"
          accent="#24D6A1"
          icon={<ShieldCheck className="h-4 w-4" />}
        />
      </div>

      {/* Request Parent Approval + My Requests Tracker */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
        <PanelCard
          className="xl:col-span-5"
          title="Ask Parent for Purchase Approval"
          subtitle={`Purchases above ${formatINR(selectedTeen.approvalThresholdPaise)} are routed to the Parent Portal`}
          glass
        >
          <form onSubmit={handleRequestSubmit} className="space-y-3 text-xs">
            <div>
              <label className="block text-[var(--text-secondary)] mb-1">Store / Merchant</label>
              <input
                value={reqMerchant}
                onChange={(e) => setReqMerchant(e.target.value)}
                placeholder="e.g. Crossword Bookstore, Nike India"
                disabled={selectedTeen.isFrozen}
                className="w-full rounded-lg surface-elevated px-3 py-2 disabled:opacity-50"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-[var(--text-secondary)] mb-1">Amount (₹)</label>
                <input
                  type="number"
                  value={reqAmountRupees}
                  onChange={(e) => setReqAmountRupees(e.target.value)}
                  disabled={selectedTeen.isFrozen}
                  className="w-full rounded-lg surface-elevated px-3 py-2 disabled:opacity-50"
                />
              </div>
              <div>
                <label className="block text-[var(--text-secondary)] mb-1">Category</label>
                <select
                  value={reqCategory}
                  onChange={(e) => setReqCategory(e.target.value)}
                  disabled={selectedTeen.isFrozen}
                  className="w-full rounded-lg surface-elevated px-3 py-2 disabled:opacity-50"
                >
                  <option value="Education">Education</option>
                  <option value="Sports & Fitness">Sports & Fitness</option>
                  <option value="Dining & Food">Dining & Food</option>
                  <option value="Shopping">Shopping</option>
                  <option value="Hobbies">Hobbies</option>
                </select>
              </div>
            </div>
            <div>
              <label className="block text-[var(--text-secondary)] mb-1">Why do you need this?</label>
              <textarea
                rows={2}
                value={reqReason}
                onChange={(e) => setReqReason(e.target.value)}
                placeholder="Explain briefly for your parent..."
                disabled={selectedTeen.isFrozen}
                className="w-full rounded-lg surface-elevated px-3 py-2 disabled:opacity-50"
              />
            </div>
            <button
              type="submit"
              disabled={selectedTeen.isFrozen}
              className="w-full py-2 rounded-lg bg-[#38D9FF] text-[#080B12] font-semibold inline-flex items-center justify-center gap-1.5 disabled:opacity-40"
            >
              <ShoppingBag className="h-3.5 w-3.5" /> Send Request to Parent
            </button>
          </form>
        </PanelCard>

        <PanelCard
          className="xl:col-span-7"
          title="My Purchase Requests"
          subtitle="Live approval status and notes from your parents"
        >
          <div className="space-y-2.5 max-h-72 overflow-y-auto pr-1">
            {myApprovals.map((req) => (
              <div key={req.id} className="rounded-xl surface-elevated p-3.5 text-xs space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="font-semibold">
                    {req.merchant} <span className="text-[var(--text-muted)] font-normal">• {req.category}</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="font-mono font-bold text-[#38D9FF]">
                      {formatINR(req.requestedAmountPaise)}
                    </span>
                    <StatusPill
                      variant={
                        req.status === 'approved'
                          ? 'success'
                          : req.status === 'rejected'
                          ? 'danger'
                          : req.status === 'info_requested'
                          ? 'info'
                          : 'warning'
                      }
                    >
                      {req.status.replace('_', ' ')}
                    </StatusPill>
                  </div>
                </div>
                <p className="text-[11px] text-[var(--text-secondary)]">“{req.reason}”</p>
                {req.parentNote && (
                  <div className="rounded-lg bg-[#FFB547]/10 text-[#FFB547] px-2.5 py-1.5 text-[11px]">
                    Parent reply: {req.parentNote}
                  </div>
                )}
                <div className="text-[10px] text-[var(--text-muted)]">{formatDateTime(req.requestDate)}</div>
              </div>
            ))}
            {myApprovals.length === 0 && (
              <div className="text-xs text-[var(--text-muted)] py-6 text-center">
                No purchase requests submitted yet for {selectedTeen.name}.
              </div>
            )}
          </div>
        </PanelCard>
      </div>

      {/* Spending Breakdown + Badges + AI Coach */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
        <PanelCard className="xl:col-span-4" title="My Spending Breakdown" subtitle="Allowance usage by category">
          <div className="h-48">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={spendingChart}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.1)" />
                <XAxis dataKey="label" stroke="#64748B" fontSize={10} />
                <YAxis stroke="#64748B" fontSize={10} tickFormatter={(v) => `₹${v}`} />
                <Tooltip formatter={(v) => `₹${Number(v).toLocaleString('en-IN')}`} contentStyle={{ backgroundColor: '#151B29', borderRadius: '10px', fontSize: '12px' }} />
                <Bar dataKey="amount" fill="#9B7CFF" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
          <div className="mt-3 pt-3 border-t border-[var(--border-subtle)] space-y-1.5 text-xs">
            <div className="text-[11px] font-semibold text-[var(--text-muted)]">RECENT ACTIVITY</div>
            {myTransactions.map((tx) => (
              <div key={tx.id} className="flex justify-between">
                <span className="truncate pr-2">{tx.merchant}</span>
                <span className="font-mono">{formatINR(tx.amountPaise)}</span>
              </div>
            ))}
            {myTransactions.length === 0 && (
              <div className="text-[11px] text-[var(--text-muted)]">No direct card debits this week.</div>
            )}
          </div>
        </PanelCard>

        <PanelCard className="xl:col-span-4" title="Achievement Badges" subtitle="Earned by staying under budget & building savings streaks" action={<Award className="h-4 w-4 text-[#FFB547]" />}>
          <div className="grid grid-cols-2 gap-2.5">
            {['Savings Champion', 'Budget Master', 'Smart Spender', 'Goal Achiever'].map((badge) => {
              const earned = selectedTeen.badges?.includes(badge);
              return (
                <div
                  key={badge}
                  className={`rounded-xl p-3.5 text-center border ${
                    earned
                      ? 'bg-[#9B7CFF]/15 border-[#9B7CFF]/40 text-[var(--text-primary)]'
                      : 'bg-[var(--bg-primary)]/40 border-[var(--border-subtle)] opacity-45'
                  }`}
                >
                  <Sparkles className="h-4 w-4 mx-auto mb-1.5 text-[#9B7CFF]" />
                  <div className="text-xs font-semibold">{badge}</div>
                  <div className="text-[10px] text-[var(--text-muted)] mt-0.5">{earned ? 'Unlocked' : 'In Progress'}</div>
                </div>
              );
            })}
          </div>
          <div className="mt-3 rounded-xl surface-elevated p-3 text-[11px] text-[var(--text-secondary)]">
            <span className="font-semibold text-[#FF5B70]">Blocked Categories:</span>{' '}
            {selectedTeen.blockedCategories.join(', ') || 'None'}
          </div>
        </PanelCard>

        <PanelCard className="xl:col-span-4 flex flex-col justify-between" title="Teen Money Coach" subtitle="Ask anything about saving or budgeting">
          <div className="space-y-2 max-h-52 overflow-y-auto pr-1 mb-3">
            {coachChat.map((m, i) => (
              <div
                key={i}
                className={`rounded-xl px-3 py-2 text-xs ${
                  m.from === 'child' ? 'ml-6 bg-[#5378FF]/25' : 'mr-4 surface-elevated text-[var(--text-secondary)]'
                }`}
              >
                {m.text}
              </div>
            ))}
          </div>
          <form onSubmit={handleCoachAsk} className="flex gap-2">
            <input
              value={coachInput}
              onChange={(e) => setCoachInput(e.target.value)}
              placeholder="Ask how to save for your next goal..."
              className="flex-1 rounded-lg surface-elevated px-3 py-2 text-xs"
            />
            <button type="submit" className="px-3 py-2 rounded-lg bg-[#38D9FF] text-[#080B12]">
              <Send className="h-3.5 w-3.5" />
            </button>
          </form>
        </PanelCard>
      </div>
    </div>
  );
}
