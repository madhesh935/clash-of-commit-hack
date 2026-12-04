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

  // FinBuddy Chat
  const [coachInput, setCoachInput] = useState('');
  const [coachChat, setCoachChat] = useState<{ from: 'coach' | 'child'; text: string }[]>([
    {
      from: 'coach',
      text: 'Hey champ! Answer quizzes & feed your Goal Rocket to unlock Level 5!',
    },
  ]);

  if (!selectedTeen) return null;

  const activeBuddy = BUDDIES.find((b) => b.id === buddyId) ?? BUDDIES[0];
  const myApprovals = approvals.filter((a) => a.teenId === selectedTeen.id);
  const myTxns = transactions.filter((t) => t.accountId === selectedTeen.accountId);

  const remainingAllowancePaise = Math.max(
    0,
    selectedTeen.monthlyAllowancePaise - selectedTeen.spentAmountPaise
  );

  // Build vibrant kid-friendly expense slices derived from teen's live spent/allowance
  const spentRupees = Math.max(100, Math.round(selectedTeen.spentAmountPaise / 100));
  const savedBaseRupees = Math.round(remainingAllowancePaise / 100) + snackSkipBonus;
  const snackRupees = Math.max(0, Math.round(spentRupees * 0.35) - snackSkipBonus);

  const expenseSlices = [
    { ...EXPENSE_STYLE[0], value: Math.round(spentRupees * 0.42) },
    { ...EXPENSE_STYLE[1], value: snackRupees },
    { ...EXPENSE_STYLE[2], value: Math.round(spentRupees * 0.23) },
    { ...EXPENSE_STYLE[3], value: savedBaseRupees },
  ];
  const totalSliceRupees = Math.max(
    1,
    expenseSlices.reduce((s, item) => s + item.value, 0)
  );
  const focusedSlice = expenseSlices.find((s) => s.key === selectedExpKey) ?? expenseSlices[3];
  const savePct = Math.round((savedBaseRupees / totalSliceRupees) * 100);

  // Gamified Quiz + Quest XP math
  const claimedQuests = claimedQuestsByTeen[selectedTeen.id] ?? [];
  const teenQuizMap = quizAnswersByTeen[selectedTeen.id] ?? {};
  const quizXp = KID_QUIZZES.reduce(
    (sum, q) => (teenQuizMap[q.id] === q.correctIdx ? sum + q.rewardXp : sum),
    0
  );
  const quizCorrectCount = KID_QUIZZES.filter((q) => teenQuizMap[q.id] === q.correctIdx).length;

  const quests = [
    {
      id: 'daily_shield',
      title: 'Cap Shield Active',
      xp: 60,
      eligible: selectedTeen.spentAmountPaise <= selectedTeen.monthlyAllowancePaise,
      hint: `${formatINR(remainingAllowancePaise)} pocket coins safe`,
    },
    {
      id: 'save_star',
      title: '25% Piggy Saver',
      xp: 100,
      eligible: remainingAllowancePaise >= selectedTeen.monthlyAllowancePaise * 0.25,
      hint: `Currently saving ${savePct}% of budget`,
    },
    {
      id: 'ask_pro',
      title: 'Smart Asker Badge',
      xp: 80,
      eligible: myApprovals.length > 0,
      hint: 'Send a clear purchase note to parents',
    },
  ];

  const questXp = quests.reduce((sum, q) => (claimedQuests.includes(q.id) ? sum + q.xp : sum), 0);
  const badgeList = ['Savings Champion', 'Budget Master', 'Smart Spender', 'Goal Achiever'];
  const earnedBadges = badgeList.filter((b) => selectedTeen.badges?.includes(b));
  const totalXp =
    (selectedTeen.streakDays ?? 14) * 25 +
    (selectedTeen.literacyScore ?? 80) * 6 +
    earnedBadges.length * 100 +
    questXp +
    quizXp;

  const levelNum = Math.min(LEVEL_TITLES.length, Math.floor(totalXp / 500) + 1);
  const rankName = LEVEL_TITLES[levelNum - 1] ?? 'Money Legend';
  const levelPct = Math.min(100, Math.round(((totalXp % 500) / 500) * 100));

  const goalTarget = goalChoice === 'Headphones' ? 2500 : goalChoice === 'Bicycle' ? 8000 : 4000;
  const jarCoins = (jarSavedByTeen[selectedTeen.id] ?? Math.round((selectedTeen.streakDays ?? 10) * 120)) + snackSkipBonus;
  const rocketPct = Math.min(100, Math.round((jarCoins / goalTarget) * 100));

  const siblingsRanked = [...teens]
    .map((t) => {
      const tQuiz = KID_QUIZZES.reduce(
        (s, q) => ((quizAnswersByTeen[t.id] ?? {})[q.id] === q.correctIdx ? s + q.rewardXp : s),
        0
      );
      const tQuest = (claimedQuestsByTeen[t.id] ?? []).length * 80;
      const xp =
        (t.streakDays ?? 14) * 25 +
        (t.literacyScore ?? 80) * 6 +
        (t.badges?.length ?? 0) * 100 +
        tQuest +
        tQuiz;
      return { ...t, xp };
    })
    .sort((a, b) => b.xp - a.xp);
  const topSiblingXp = Math.max(1, siblingsRanked[0]?.xp ?? 1);

  const currentQuiz = KID_QUIZZES[quizIndex % KID_QUIZZES.length];
  const currentPick = teenQuizMap[currentQuiz.id];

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

  const askBuddy = (promptText: string) => {
    const q = promptText.trim();
    if (!q) return;
    const lower = q.toLowerCase();
    let reply = `${activeBuddy.symbol} Awesome question! You have ${formatINR(
      selectedTeen.availableBalancePaise
    )} pocket coins and ${totalXp} ⭐ Stars at Level ${levelNum}!`;

    if (lower.includes('bicycle') || lower.includes('goal') || lower.includes('fast')) {
      const needed = Math.max(0, goalTarget - jarCoins);
      reply = `${activeBuddy.symbol} Your ${goalChoice} is ${rocketPct}% funded! Saving ₹250/week gets the remaining ₹${needed.toLocaleString('en-IN')} in ~${Math.max(1, Math.ceil(needed / 250))} weeks.`;
    } else if (lower.includes('snack') || lower.includes('spend')) {
      reply = `${activeBuddy.symbol} Snacks took ₹${snackRupees.toLocaleString('en-IN')} while you saved ${savePct}%! Try tapping +Save Snack in the Explorer to watch your Goal Rocket jump.`;
    } else if (lower.includes('star') || lower.includes('level') || lower.includes('xp')) {
      reply = `${activeBuddy.symbol} Beat the Money Arcade Quiz (+75-90 ⭐ each), claim daily missions, and keep your ${selectedTeen.streakDays ?? 14}-day streak alive!`;
    }
    setCoachChat((prev) => [...prev, { from: 'child', text: q }, { from: 'coach', text: reply }]);
  };

  return (
    <div className="space-y-3">
      {/* Playful Arcade Header & Character Selector */}
      <div className="rounded-2xl glass-panel border border-[#38D9FF]/30 bg-gradient-to-r from-[#5378FF]/15 via-transparent to-[#9B7CFF]/15 p-3.5 sm:p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="relative h-12 w-12 rounded-2xl bg-gradient-to-br from-[#38D9FF] via-[#5378FF] to-[#9B7CFF] flex items-center justify-center text-2xl shadow-lg">
              <span>{activeBuddy.symbol}</span>
              <span className="absolute -bottom-1 -right-1 rounded-md bg-[#FFB547] text-[#080B12] text-[10px] font-extrabold px-1.5 py-0.5">
                L{levelNum}
              </span>
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-lg sm:text-xl font-bold tracking-tight">FinQuest Playground</h1>
                <StatusPill variant="violet">{rankName}</StatusPill>
              </div>
              <div className="flex items-center gap-2 mt-1">
                <div className="w-40 sm:w-56 h-2.5 rounded-full bg-[var(--bg-primary)] overflow-hidden border border-[var(--border-subtle)]">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-[#24D6A1] via-[#38D9FF] to-[#9B7CFF] transition-all duration-300"
                    style={{ width: `${levelPct}%` }}
                  />
                </div>
                <span className="font-mono text-[11px] font-bold text-[#FFB547] inline-flex items-center gap-1">
                  <Star className="h-3 w-3 fill-[#FFB547]" /> {totalXp} Stars
                </span>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Avatar Buddy Picker */}
            <div className="flex items-center gap-1 p-1 rounded-xl surface-elevated border border-[var(--border-subtle)]">
              {BUDDIES.map((b) => (
                <button
                  key={b.id}
                  type="button"
                  onClick={() => setBuddyId(b.id)}
                  title={`Play as ${b.label}`}
                  className={`h-7 w-7 rounded-lg text-sm flex items-center justify-center transition-transform ${
                    buddyId === b.id ? 'bg-[#5378FF] scale-105' : 'opacity-65 hover:opacity-100'
                  }`}
                >
                  {b.symbol}
                </button>
              ))}
            </div>

            {/* Child Player Switcher */}
            <div className="flex items-center gap-1 p-1 rounded-xl surface-elevated border border-[var(--border-subtle)]">
              {teens.map((t) => (
                <button
                  key={t.id}
                  onClick={() => setSelectedTeenId(t.id)}
                  className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition-colors ${
                    selectedTeen.id === t.id
                      ? 'bg-[#38D9FF] text-[#080B12]'
                      : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  {t.name.split(' ')[0]}
                </button>
              ))}
            </div>

            <Link
              href="/family/parent"
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg surface-elevated text-xs font-medium text-[#9B7CFF]"
            >
              <Lock className="h-3.5 w-3.5" /> Grown-ups
            </Link>
          </div>
        </div>

        {/* 4 Playful Game Bar Counters */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 text-xs">
          <div className="rounded-xl surface-elevated px-3 py-2 flex items-center justify-between border border-[#38D9FF]/25">
            <div>
              <div className="text-[10px] uppercase tracking-wider text-[var(--text-muted)]">My Piggy Bank</div>
              <div className="text-base font-bold font-mono text-[#38D9FF]">
                <AnimatedINR paise={selectedTeen.availableBalancePaise} />
              </div>
            </div>
            <Coins className="h-5 w-5 text-[#38D9FF]" />
          </div>
          <div className="rounded-xl surface-elevated px-3 py-2 flex items-center justify-between border border-[#FFB547]/25">
            <div>
              <div className="text-[10px] uppercase tracking-wider text-[var(--text-muted)]">Win Streak</div>
              <div className="text-base font-bold font-mono text-[#FFB547]">{selectedTeen.streakDays ?? 14} Days 🔥</div>
            </div>
            <Flame className="h-5 w-5 text-[#FFB547]" />
          </div>
          <div className="rounded-xl surface-elevated px-3 py-2 flex items-center justify-between border border-[#24D6A1]/25">
            <div>
              <div className="text-[10px] uppercase tracking-wider text-[var(--text-muted)]">Quiz Score</div>
              <div className="text-base font-bold font-mono text-[#24D6A1]">{quizCorrectCount} / {KID_QUIZZES.length} Won</div>
            </div>
            <Gamepad2 className="h-5 w-5 text-[#24D6A1]" />
          </div>
          <div className="rounded-xl surface-elevated px-3 py-2 flex items-center justify-between border border-[#9B7CFF]/25">
            <div>
              <div className="text-[10px] uppercase tracking-wider text-[var(--text-muted)]">Saving Power</div>
              <div className="text-base font-bold font-mono text-[#9B7CFF]">{savePct}% Kept</div>
            </div>
            <Trophy className="h-5 w-5 text-[#9B7CFF]" />
          </div>
        </div>
      </div>

      {selectedTeen.isFrozen && (
        <div className="rounded-xl bg-[#FF5B70]/15 border border-[#FF5B70]/40 px-3.5 py-2 flex items-center gap-2 text-xs">
          <Lock className="h-4 w-4 text-[#FF5B70] shrink-0" />
          <span>
            <strong className="text-[#FF5B70]">Shield Paused:</strong> Grown-ups paused card buys for now — you can still play quizzes and feed your Goal Rocket!
          </span>
        </div>
      )}

      {/* Row 1: Fun Interactive Arcade Quiz + Colorful Interactive Expense Explorer */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-3 items-stretch">
        <PanelCard
          className="xl:col-span-5 flex flex-col h-full"
          title="Money Arcade Quiz"
          subtitle="Pick smart moves to earn Stars & level up!"
          action={
            <StatusPill variant="warning">
              <Star className="h-3 w-3" /> +{currentQuiz.rewardXp} Stars
            </StatusPill>
          }
          glass
        >
          <div className="flex-1 flex flex-col justify-between space-y-3 text-xs">
            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="px-2 py-0.5 rounded-full bg-[#9B7CFF]/20 text-[#9B7CFF] text-[10px] font-bold">
                  Challenge {(quizIndex % KID_QUIZZES.length) + 1} • {currentQuiz.tag}
                </span>
                <div className="flex gap-1">
                  {KID_QUIZZES.map((q, i) => (
                    <button
                      key={q.id}
                      type="button"
                      onClick={() => setQuizIndex(i)}
                      className={`h-2.5 w-6 rounded-full transition-colors ${
                        i === quizIndex % KID_QUIZZES.length
                          ? 'bg-[#38D9FF]'
                          : teenQuizMap[q.id] === q.correctIdx
                            ? 'bg-[#24D6A1]'
                            : 'bg-[var(--bg-primary)]'
                      }`}
                      aria-label={`Quiz question ${i + 1}`}
                    />
                  ))}
                </div>
              </div>

              <div className="rounded-xl surface-elevated p-3 border border-[var(--border-subtle)] text-[13px] font-semibold leading-snug">
                {currentQuiz.question}
              </div>

              <div className="space-y-2">
                {currentQuiz.options.map((opt, idx) => {
                  const isPicked = currentPick === idx;
                  const isRight = idx === currentQuiz.correctIdx;
                  const showReveal = currentPick !== undefined;
                  return (
                    <button
                      key={opt.label}
                      type="button"
                      onClick={() =>
                        setQuizAnswersByTeen((prev) => ({
                          ...prev,
                          [selectedTeen.id]: { ...(prev[selectedTeen.id] ?? {}), [currentQuiz.id]: idx },
                        }))
                      }
                      className={`w-full text-left px-3 py-2.5 rounded-xl border flex items-center justify-between gap-2 transition-all ${
                        isPicked
                          ? isRight
                            ? 'bg-[#24D6A1]/20 border-[#24D6A1] text-[#24D6A1] font-semibold'
                            : 'bg-[#FF5B70]/20 border-[#FF5B70] text-[#FF5B70]'
                          : showReveal && isRight
                            ? 'bg-[#24D6A1]/10 border-[#24D6A1]/50 text-[#24D6A1]'
                            : 'surface-elevated border-[var(--border-subtle)] hover:border-[#38D9FF]/60'
                      }`}
                    >
                      <span>{opt.label}</span>
                      <span className="text-[10px] font-mono opacity-80 shrink-0">
                        {showReveal && isRight ? `+${currentQuiz.rewardXp} ⭐` : opt.badge}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="pt-2 border-t border-[var(--border-subtle)] flex items-center justify-between gap-2">
              <p className="text-[11px] text-[var(--text-secondary)] leading-snug flex-1">
                {currentPick !== undefined
                  ? currentQuiz.funFact
                  : 'Tap an option above to unlock Stars and facts!'}
              </p>
              <button
                type="button"
                onClick={() => setQuizIndex((i) => i + 1)}
                className="shrink-0 px-3 py-1.5 rounded-lg bg-[#38D9FF] text-[#080B12] font-bold"
              >
                Next Challenge →
              </button>
            </div>
          </div>
        </PanelCard>

        <PanelCard
          className="xl:col-span-7 flex flex-col h-full"
          title="My Coin Explorer (Interactive Spend Map)"
          subtitle="Click any slice or skip snacks to see how much more you save!"
          action={
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setSnackSkipBonus((b) => Math.min(800, b + 50))}
                className="px-2.5 py-1 rounded-lg bg-[#24D6A1]/15 border border-[#24D6A1]/40 text-[#24D6A1] text-[11px] font-semibold hover:bg-[#24D6A1]/25"
              >
                Skip 1 Snack (+₹50)
              </button>
              {snackSkipBonus > 0 && (
                <button
                  type="button"
                  onClick={() => setSnackSkipBonus(0)}
                  className="px-2 py-1 rounded-lg surface-elevated text-[10px] text-[var(--text-muted)]"
                >
                  Reset
                </button>
              )}
            </div>
          }
          glass
        >
          <div className="flex-1 grid grid-cols-1 md:grid-cols-12 gap-3 items-center text-xs">
            {/* Vibrant Wheel + Center Emoji */}
            <div className="md:col-span-5 relative h-52 flex items-center justify-center">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={expenseSlices}
                    dataKey="value"
                    nameKey="label"
                    innerRadius={52}
                    outerRadius={82}
                    paddingAngle={4}
                    onClick={(_, idx) => {
                      if (expenseSlices[idx]) setSelectedExpKey(expenseSlices[idx].key);
                    }}
                  >
                    {expenseSlices.map((slice) => (
                      <Cell
                        key={slice.key}
                        fill={slice.color}
                        stroke={slice.key === selectedExpKey ? '#FFFFFF' : 'transparent'}
                        strokeWidth={slice.key === selectedExpKey ? 2 : 0}
                        className="cursor-pointer"
                      />
                    ))}
                  </Pie>
                  <Tooltip
                    formatter={(v) => `₹${Number(v).toLocaleString('en-IN')}`}
                    contentStyle={{ backgroundColor: '#151B29', borderRadius: '10px', fontSize: '12px' }}
                  />
                </PieChart>
              </ResponsiveContainer>
              <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
                <span className="text-2xl">{focusedSlice.emoji}</span>
                <span className="font-mono font-bold text-xs text-[var(--text-primary)]">
                  ₹{focusedSlice.value.toLocaleString('en-IN')}
                </span>
              </div>
            </div>

            {/* Interactive Category Meter Cards */}
            <div className="md:col-span-7 space-y-2">
              {expenseSlices.map((slice) => {
                const pct = Math.round((slice.value / totalSliceRupees) * 100);
                const selected = slice.key === selectedExpKey;
                return (
                  <button
                    key={slice.key}
                    type="button"
                    onClick={() => setSelectedExpKey(slice.key)}
                    className={`w-full text-left rounded-xl px-3 py-2 border transition-colors ${
                      selected
                        ? 'bg-[#38D9FF]/10 border-[#38D9FF]/50'
                        : 'surface-elevated border-[var(--border-subtle)] hover:border-[#38D9FF]/30'
                    }`}
                  >
                    <div className="flex items-center justify-between mb-1">
                      <span className="font-semibold flex items-center gap-1.5">
                        <span>{slice.emoji}</span> {slice.label}
                      </span>
                      <span className="font-mono font-bold" style={{ color: slice.color }}>
                        ₹{slice.value.toLocaleString('en-IN')} ({pct}%)
                      </span>
                    </div>
                    <div className="h-1.5 rounded-full bg-[var(--bg-primary)] overflow-hidden">
                      <div
                        className="h-full rounded-full transition-all duration-300"
                        style={{ width: `${pct}%`, backgroundColor: slice.color }}
                      />
                    </div>
                  </button>
                );
              })}

              <div className="rounded-xl bg-[#9B7CFF]/10 border border-[#9B7CFF]/30 px-3 py-2 text-[11px] text-[var(--text-primary)]">
                <strong>{focusedSlice.emoji} {focusedSlice.label}:</strong> {focusedSlice.tip}
                {myTxns[0] && (
                  <span className="block text-[10px] text-[var(--text-muted)] mt-0.5">
                    Recent card swipe: {myTxns[0].merchant} ({formatINR(myTxns[0].amountPaise)})
                  </span>
                )}
              </div>
            </div>
          </div>
        </PanelCard>
      </div>

      {/* Row 2: Goal Rocket + Missions + Sibling Arena */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-3 items-stretch">
        <PanelCard
          className="xl:col-span-4 flex flex-col h-full"
          title="Goal Rocket Vault"
          subtitle="Feed spare coins & launch your dream reward!"
          action={<Rocket className="h-4 w-4 text-[#24D6A1]" />}
        >
          <div className="flex-1 flex flex-col justify-between space-y-2.5 text-xs">
            <div className="flex gap-1.5">
              {(['Headphones', 'Coding Kit', 'Bicycle'] as const).map((g) => (
                <button
                  key={g}
                  type="button"
                  onClick={() => setGoalChoice(g)}
                  className={`flex-1 py-1.5 rounded-lg font-semibold text-[11px] transition-colors ${
                    goalChoice === g ? 'bg-[#5378FF] text-white' : 'surface-elevated text-[var(--text-secondary)]'
                  }`}
                >
                  {g === 'Headphones' ? '🎧 Gear' : g === 'Bicycle' ? '🚲 Bike' : '💻 Coding'}
                </button>
              ))}
            </div>

            <div className="rounded-xl surface-elevated p-3 space-y-2 border border-[#24D6A1]/30">
              <div className="flex justify-between font-semibold">
                <span>{goalChoice} Target</span>
                <span className="font-mono text-[#24D6A1]">{rocketPct}% Ready</span>
              </div>
              <div className="relative h-3 rounded-full bg-[var(--bg-primary)] overflow-hidden">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-[#38D9FF] to-[#24D6A1] transition-all duration-300"
                  style={{ width: `${rocketPct}%` }}
                />
              </div>
              <div className="flex justify-between text-[11px] text-[var(--text-muted)]">
                <span>Saved ₹{jarCoins.toLocaleString('en-IN')}</span>
                <span>Goal ₹{goalTarget.toLocaleString('en-IN')}</span>
              </div>
            </div>

            <div className="grid grid-cols-3 gap-2">
              {[50, 100, 250].map((amt) => (
                <button
                  key={amt}
                  type="button"
                  onClick={() =>
                    setJarSavedByTeen((prev) => ({
                      ...prev,
                      [selectedTeen.id]: (prev[selectedTeen.id] ?? Math.round((selectedTeen.streakDays ?? 10) * 120)) + amt,
                    }))
                  }
                  className="py-2 rounded-xl bg-[#24D6A1]/15 border border-[#24D6A1]/35 text-[#24D6A1] font-bold hover:bg-[#24D6A1]/25"
                >
                  +🪙 ₹{amt}
                </button>
              ))}
            </div>
          </div>
        </PanelCard>

        <PanelCard
          className="xl:col-span-4 flex flex-col h-full"
          title="Daily Star Missions & Badges"
          subtitle="Finish missions to collect trophies"
          action={<Award className="h-4 w-4 text-[#FFB547]" />}
        >
          <div className="flex-1 flex flex-col justify-between space-y-2 text-xs">
            <div className="space-y-1.5">
              {quests.map((q) => {
                const done = claimedQuests.includes(q.id);
                return (
                  <div key={q.id} className="rounded-xl surface-elevated px-2.5 py-2 flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="font-semibold flex items-center gap-1.5">
                        <CheckCircle2 className={`h-3.5 w-3.5 shrink-0 ${done ? 'text-[#24D6A1]' : 'text-[var(--text-muted)]'}`} />
                        <span className="truncate">{q.title}</span>
                      </div>
                      <div className="text-[10px] text-[var(--text-muted)] pl-5 truncate">{q.hint}</div>
                    </div>
                    {done ? (
                      <StatusPill variant="success">+{q.xp} ⭐</StatusPill>
                    ) : (
                      <button
                        type="button"
                        disabled={!q.eligible}
                        onClick={() =>
                          setClaimedQuestsByTeen((prev) => ({
                            ...prev,
                            [selectedTeen.id]: [...(prev[selectedTeen.id] ?? []), q.id],
                          }))
                        }
                        className="shrink-0 px-2.5 py-1 rounded-lg bg-[#38D9FF] text-[#080B12] font-bold text-[11px] disabled:opacity-40"
                      >
                        Claim +{q.xp} ⭐
                      </button>
                    )}
                  </div>
                );
              })}
            </div>

            <div className="grid grid-cols-2 gap-1.5 pt-1">
              {badgeList.map((badge) => {
                const earned = selectedTeen.badges?.includes(badge);
                return (
                  <div
                    key={badge}
                    className={`rounded-lg px-2 py-1.5 text-center border text-[11px] font-semibold ${
                      earned
                        ? 'bg-[#9B7CFF]/15 border-[#9B7CFF]/45 text-[var(--text-primary)]'
                        : 'bg-[var(--bg-primary)]/40 border-[var(--border-subtle)] opacity-45'
                    }`}
                  >
                    <Sparkles className="h-3 w-3 inline mr-1 text-[#FFB547]" />
                    {badge}
                  </div>
                );
              })}
            </div>
          </div>
        </PanelCard>

        <PanelCard
          className="xl:col-span-4 flex flex-col h-full"
          title="Sibling Star Race"
          subtitle="Tap any sibling to switch player"
          action={<Zap className="h-4 w-4 text-[#9B7CFF]" />}
        >
          <div className="flex-1 flex flex-col justify-between space-y-2 text-xs">
            <div className="space-y-2">
              {siblingsRanked.map((m, idx) => {
                const active = m.id === selectedTeen.id;
                const widthPct = Math.max(20, Math.round((m.xp / topSiblingXp) * 100));
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setSelectedTeenId(m.id)}
                    className={`w-full text-left rounded-xl p-2.5 border space-y-1.5 transition-colors ${
                      active
                        ? 'bg-[#38D9FF]/10 border-[#38D9FF]/50'
                        : 'surface-elevated border-[var(--border-subtle)] hover:border-[#38D9FF]/35'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-semibold flex items-center gap-1.5">
                        {idx === 0 ? <Crown className="h-3.5 w-3.5 text-[#FFB547]" /> : <span className="text-[var(--text-muted)]">#{idx + 1}</span>}
                        {m.name}
                      </span>
                      <span className="font-mono font-bold text-[#FFB547]">{m.xp} ⭐</span>
                    </div>
                    <div className="h-2 rounded-full bg-[var(--bg-primary)] overflow-hidden">
                      <div
                        className="h-full rounded-full bg-gradient-to-r from-[#5378FF] to-[#9B7CFF]"
                        style={{ width: `${widthPct}%` }}
                      />
                    </div>
                  </button>
                );
              })}
            </div>

            <div className="rounded-lg surface-elevated px-2.5 py-2 text-[11px] text-[var(--text-muted)] flex items-center justify-between">
              <span>No-go zones: {selectedTeen.blockedCategories.join(', ') || 'None'}</span>
              <PiggyBank className="h-3.5 w-3.5 text-[#24D6A1]" />
            </div>
          </div>
        </PanelCard>
      </div>

      {/* Row 3: Ask Grown-Ups + Requests + FinBuddy Chat */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-3 items-stretch">
        <PanelCard
          className="xl:col-span-4 flex flex-col h-full"
          title="Ask Grown-Ups for Something"
          subtitle={`Purchases above ${formatINR(selectedTeen.approvalThresholdPaise)} get parent approval`}
        >
          <form onSubmit={handleRequestSubmit} className="flex-1 flex flex-col justify-between space-y-2 text-xs">
            <div className="space-y-2">
              <div className="grid grid-cols-3 gap-1.5">
                {[
                  { id: 'Education', icon: BookOpen, label: 'Books' },
                  { id: 'Dining & Food', icon: Utensils, label: 'Food' },
                  { id: 'Hobbies', icon: Gamepad2, label: 'Hobby' },
                ].map((c) => {
                  const Icon = c.icon;
                  return (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => setReqCategory(c.id)}
                      className={`py-1.5 px-2 rounded-lg font-medium inline-flex items-center justify-center gap-1 ${
                        reqCategory === c.id ? 'bg-[#5378FF] text-white' : 'surface-elevated text-[var(--text-secondary)]'
                      }`}
                    >
                      <Icon className="h-3 w-3" /> {c.label}
                    </button>
                  );
                })}
              </div>
              <div className="grid grid-cols-3 gap-2">
                <input
                  value={reqMerchant}
                  onChange={(e) => setReqMerchant(e.target.value)}
                  placeholder="Shop name"
                  disabled={selectedTeen.isFrozen}
                  className="col-span-2 rounded-lg surface-elevated px-3 py-2 disabled:opacity-50"
                />
                <input
                  type="number"
                  value={reqAmountRupees}
                  onChange={(e) => setReqAmountRupees(e.target.value)}
                  disabled={selectedTeen.isFrozen}
                  className="rounded-lg surface-elevated px-2.5 py-2 font-mono disabled:opacity-50"
                />
              </div>
              <input
                value={reqReason}
                onChange={(e) => setReqReason(e.target.value)}
                placeholder="Tell Mom or Dad why you want this..."
                disabled={selectedTeen.isFrozen}
                className="w-full rounded-lg surface-elevated px-3 py-2 disabled:opacity-50"
              />
            </div>
            <button
              type="submit"
              disabled={selectedTeen.isFrozen}
              className="w-full py-2 rounded-lg bg-[#38D9FF] text-[#080B12] font-bold inline-flex items-center justify-center gap-1.5 disabled:opacity-40"
            >
              <ShoppingBag className="h-3.5 w-3.5" /> Send Ask Card
            </button>
          </form>
        </PanelCard>

        <PanelCard
          className="xl:col-span-4 flex flex-col h-full"
          title="My Parent Replies"
          subtitle="See approved treats & notes"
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
