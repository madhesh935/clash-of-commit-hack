'use client';

import React, { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import Link from 'next/link';
import {
  AlertTriangle,
  CheckCircle2,
  Info,
  Mic,
  MicOff,
  Send,
  Sparkles,
  X,
  XCircle,
} from 'lucide-react';
import { useFinNexusStore } from '@/store/useFinNexusStore';
import { useShallow } from 'zustand/react/shallow';
import { PaymentMethod } from '@/types';
import { formatINR } from '@/lib/format';
import { LIVE } from '@/services/api/client';
import { askCompanion } from '@/services/live/records';
import {
  getSpeechRecognitionCtor,
  parseVoiceTransaction,
  type SpeechRecognitionLike,
} from '@/lib/voiceTransaction';

const txnSchema = z.object({
  amountRupees: z.coerce.number().positive('Amount must be greater than ₹0'),
  merchant: z.string().min(2, 'Merchant or payee name is required'),
  description: z.string().min(2, 'Description is required'),
  category: z.string().min(1),
  type: z.enum(['debit', 'credit']),
  paymentMethod: z.enum(['UPI', 'Card', 'NetBanking', 'NEFT/RTGS', 'Cash', 'Auto-Debit']),
  accountId: z.string().min(1),
  date: z.string().min(1),
  notes: z.string().optional(),
});

type TxnForm = z.infer<typeof txnSchema>;

const budgetSchema = z.object({
  category: z.string().min(2, 'Category is required'),
  limitRupees: z.coerce.number().positive('Limit must be positive'),
  accountId: z.string().min(1),
  alertThresholdPct: z.coerce.number().min(50).max(100),
});

type BudgetForm = z.infer<typeof budgetSchema>;

export function GlobalModals() {
  const {
    accounts,
    budgets,
    investments,
    approvals,
    anomalies,
    addTxnModalOpen,
    setAddTxnModalOpen,
    addBudgetModalOpen,
    setAddBudgetModalOpen,
    aiDrawerOpen,
    setAiDrawerOpen,
    activeContext,
    addTransaction,
    createBudget,
    toasts,
    dismissToast,
    pushToast,
  } = useFinNexusStore(
    useShallow((s) => ({ accounts: s.accounts, budgets: s.budgets, investments: s.investments, approvals: s.approvals, anomalies: s.anomalies, addTxnModalOpen: s.addTxnModalOpen, setAddTxnModalOpen: s.setAddTxnModalOpen, addBudgetModalOpen: s.addBudgetModalOpen, setAddBudgetModalOpen: s.setAddBudgetModalOpen, aiDrawerOpen: s.aiDrawerOpen, setAiDrawerOpen: s.setAiDrawerOpen, activeContext: s.activeContext, addTransaction: s.addTransaction, createBudget: s.createBudget, toasts: s.toasts, dismissToast: s.dismissToast, pushToast: s.pushToast }))
  );

  useEffect(() => {
    if (!addTxnModalOpen && !addBudgetModalOpen && !aiDrawerOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (addTxnModalOpen) setAddTxnModalOpen(false);
      else if (addBudgetModalOpen) setAddBudgetModalOpen(false);
      else setAiDrawerOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [addTxnModalOpen, addBudgetModalOpen, aiDrawerOpen, setAddTxnModalOpen, setAddBudgetModalOpen, setAiDrawerOpen]);

  const [voiceListening, setVoiceListening] = useState(false);
  const [voiceHeard, setVoiceHeard] = useState('');
  const modalSpeechRef = useRef<SpeechRecognitionLike | null>(null);

  const txnForm = useForm<TxnForm>({
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    resolver: zodResolver(txnSchema) as any,
    defaultValues: {
      amountRupees: 1250,
      merchant: '',
      description: '',
      category: 'Groceries',
      type: 'debit',
      paymentMethod: 'UPI',
      accountId: 'acc_personal_01',
      date: '2026-12-04',
      notes: '',
    },
  });

  const budgetForm = useForm<BudgetForm>({
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    resolver: zodResolver(budgetSchema) as any,
    defaultValues: {
      category: 'Healthcare',
      limitRupees: 6000,
      accountId: 'acc_personal_01',
      alertThresholdPct: 85,
    },
  });

  const [quickPrompt, setQuickPrompt] = useState('');
  const [quickReplies, setQuickReplies] = useState<{ q: string; a: string }[]>([]);
  const [copilotLoading, setCopilotLoading] = useState(false);

  const handleQuickAsk = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!quickPrompt.trim() || copilotLoading) return;
    const q = quickPrompt.trim();
    setQuickPrompt('');

    if (LIVE) {
      setCopilotLoading(true);
      try {
        const res = await askCompanion(q, 'English');
        if (res.text) {
          setQuickReplies((prev) => [...prev, { q, a: res.text }]);
          return;
        }
      } catch {
        // Fall through to live store summary below
      } finally {
        setCopilotLoading(false);
      }
    }

    const lower = q.toLowerCase();
    const totalBalancePaise = accounts.reduce((acc, item) => acc + item.balancePaise, 0);
    const totalSipPaise = investments.reduce((acc, inv) => acc + (inv.monthlySipPaise ?? 0), 0);
    const pendingReqs = approvals.filter((req) => req.status === 'pending');
    const flaggedAnomalies = anomalies.filter((an) => an.status === 'pending' || an.status === 'escalated');
    const overBudgets = budgets.filter((b) => b.spentPaise > b.limitPaise);

    let a = `Live balance across ${accounts.length} accounts is ${formatINR(totalBalancePaise)}. ${flaggedAnomalies.length} anomaly alert(s) and ${overBudgets.length} over-limit budget(s) currently active.`;
    if (lower.includes('save') || lower.includes('sip') || lower.includes('invest')) {
      const portfolioTotal = investments.reduce((acc, inv) => acc + inv.currentValuePaise, 0);
      a = `Active portfolio totals ${formatINR(portfolioTotal)} across ${investments.length} holdings with ${formatINR(totalSipPaise)}/mo in monthly SIPs.`;
    } else if (lower.includes('teen') || lower.includes('family')) {
      a =
        pendingReqs.length > 0
          ? `${pendingReqs.length} pending teen purchase request(s) (${pendingReqs.map((r) => `${r.teenName}: ${formatINR(r.requestedAmountPaise)}`).join(', ')}).`
          : 'No pending teen purchase requests right now.';
    }
    setQuickReplies((prev) => [...prev, { q, a }]);
  };

  return (
    <>
      {/* Add Transaction Modal */}
      <AnimatePresence>
        {addTxnModalOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 backdrop-blur-sm p-4">
            <motion.div
              initial={{ opacity: 0, scale: 0.96 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.96 }}
              role="dialog"
              aria-modal="true"
              aria-labelledby="add-transaction-title"
              className="w-full max-w-lg rounded-2xl surface-card p-6 shadow-2xl border border-[#38D9FF]/25"
            >
              <div className="flex items-center justify-between mb-4">
                <div>
                  <h2 id="add-transaction-title" className="text-base font-semibold text-[var(--text-primary)]">
                    Record Transaction
                  </h2>
                  <p className="text-xs text-[var(--text-secondary)]">
                    Supports UPI, Card, NEFT, and manual Cash entries
                  </p>
                </div>
                <button
                  onClick={() => setAddTxnModalOpen(false)}
                  className="p-1.5 rounded-lg hover:bg-[var(--surface-2)] text-[var(--text-secondary)]"
                  aria-label="Close transaction modal"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <form
                onSubmit={txnForm.handleSubmit((values) => {
                  addTransaction({
                    amountPaise: Math.round(values.amountRupees * 100),
                    merchant: values.merchant,
                    description: values.description,
                    category: values.category,
                    type: values.type,
                    paymentMethod: values.paymentMethod as PaymentMethod,
                    accountId: values.accountId,
                    date: new Date(values.date).toISOString(),
                    notes: values.notes,
                    isSimulated: true,
                  });
                  txnForm.reset();
                  setVoiceHeard('');
                  setAddTxnModalOpen(false);
                })}
                className="space-y-3"
              >
                <div className="rounded-xl surface-elevated p-2.5 border border-[#38D9FF]/25 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div className="min-w-0 flex-1">
                    <div className="font-medium text-[var(--text-primary)]">
                      {voiceListening ? 'Listening... speak merchant & amount' : 'Voice Auto-Fill'}
                    </div>
                    <div className="text-[11px] text-[var(--text-muted)] truncate">
                      {voiceHeard || 'Try: "Paid 450 on Swiggy lunch via UPI"'}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      if (voiceListening && modalSpeechRef.current) {
                        modalSpeechRef.current.stop();
                        setVoiceListening(false);
                        return;
                      }
                      const SpeechRec = getSpeechRecognitionCtor();
                      if (!SpeechRec) {
                        pushToast({
                          title: 'Voice unavailable',
                          description: 'Web Speech API is unsupported in this browser. Type your entry below.',
                          variant: 'warning',
                        });
                        return;
                      }
                      const rec = new SpeechRec();
                      rec.lang = 'en-IN';
                      rec.interimResults = true;
                      rec.continuous = false;
                      rec.onresult = (event) => {
                        let spoken = '';
                        for (let i = 0; i < event.results.length; i++) {
                          spoken += event.results[i][0].transcript;
                        }
                        const cleaned = spoken.trim();
                        setVoiceHeard(cleaned);
                        if (cleaned) {
                          const parsed = parseVoiceTransaction(cleaned);
                          if (parsed.amountRupees) txnForm.setValue('amountRupees', parsed.amountRupees);
                          txnForm.setValue('merchant', parsed.merchant);
                          txnForm.setValue('description', parsed.description);
                          txnForm.setValue('category', parsed.category);
                          txnForm.setValue('type', parsed.type);
                          txnForm.setValue('paymentMethod', parsed.paymentMethod);
                          txnForm.setValue('notes', 'Tracked via Voice Input');
                        }
                      };
                      rec.onerror = () => setVoiceListening(false);
                      rec.onend = () => {
                        setVoiceListening(false);
                        modalSpeechRef.current = null;
                      };
                      modalSpeechRef.current = rec;
                      setVoiceListening(true);
                      rec.start();
                    }}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg font-semibold ${
                      voiceListening
                        ? 'bg-[#FF5B70] text-white animate-pulse'
                        : 'bg-[#38D9FF]/15 text-[#38D9FF] border border-[#38D9FF]/35 hover:bg-[#38D9FF]/25'
                    }`}
                  >
                    {voiceListening ? <MicOff className="h-3.5 w-3.5" /> : <Mic className="h-3.5 w-3.5" />}
                    {voiceListening ? 'Stop' : 'Speak'}
                  </button>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label htmlFor="modals-globalmodals-amount" className="block text-xs text-[var(--text-secondary)] mb-1">
                      Amount (₹)
                    </label>
                    <input id="modals-globalmodals-amount"
                      type="number"
                      step="1"
                      {...txnForm.register('amountRupees')}
                      className="w-full rounded-lg surface-elevated px-3 py-2 text-sm text-[var(--text-primary)] focus:outline-none focus:border-[#38D9FF]"
                    />
                  </div>
                  <div>
                    <label htmlFor="modals-globalmodals-type" className="block text-xs text-[var(--text-secondary)] mb-1">
                      Type
                    </label>
                    <select id="modals-globalmodals-type"
                      {...txnForm.register('type')}
                      className="w-full rounded-lg surface-elevated px-3 py-2 text-sm text-[var(--text-primary)]"
                    >
                      <option value="debit">Debit (Expense)</option>
                      <option value="credit">Credit (Income)</option>
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label htmlFor="modals-globalmodals-merchant-payee" className="block text-xs text-[var(--text-secondary)] mb-1">
                      Merchant / Payee
                    </label>
                    <input id="modals-globalmodals-merchant-payee"
                      placeholder="e.g. Swiggy, Cash Vendor"
                      {...txnForm.register('merchant')}
                      className="w-full rounded-lg surface-elevated px-3 py-2 text-sm text-[var(--text-primary)]"
                    />
                  </div>
                  <div>
                    <label htmlFor="modals-globalmodals-payment-method" className="block text-xs text-[var(--text-secondary)] mb-1">
                      Payment Method
                    </label>
                    <select id="modals-globalmodals-payment-method"
                      {...txnForm.register('paymentMethod')}
                      className="w-full rounded-lg surface-elevated px-3 py-2 text-sm text-[var(--text-primary)]"
                    >
                      <option value="UPI">UPI</option>
                      <option value="Card">Card</option>
                      <option value="Cash">Cash (Manual)</option>
                      <option value="NetBanking">NetBanking</option>
                      <option value="NEFT/RTGS">NEFT/RTGS</option>
                      <option value="Auto-Debit">Auto-Debit</option>
                    </select>
                  </div>
                </div>

                <div>
                  <label htmlFor="modals-globalmodals-description" className="block text-xs text-[var(--text-secondary)] mb-1">
                    Description
                  </label>
                  <input id="modals-globalmodals-description"
                    placeholder="What was this transaction for?"
                    {...txnForm.register('description')}
                    className="w-full rounded-lg surface-elevated px-3 py-2 text-sm text-[var(--text-primary)]"
                  />
                </div>

                <div className="grid grid-cols-3 gap-3">
                  <div>
                    <label htmlFor="modals-globalmodals-category" className="block text-xs text-[var(--text-secondary)] mb-1">
                      Category
                    </label>
                    <select id="modals-globalmodals-category"
                      {...txnForm.register('category')}
                      className="w-full rounded-lg surface-elevated px-3 py-2 text-sm text-[var(--text-primary)]"
                    >
                      <option value="Groceries">Groceries</option>
                      <option value="Dining & Food">Dining & Food</option>
                      <option value="Housing & Rent">Housing & Rent</option>
                      <option value="Utilities">Utilities</option>
                      <option value="Shopping">Shopping</option>
                      <option value="Entertainment">Entertainment</option>
                      <option value="Healthcare">Healthcare</option>
                      <option value="Education">Education</option>
                      <option value="Salary & Income">Salary & Income</option>
                      <option value="Inventory Purchase">Inventory Purchase</option>
                      <option value="Customer Collection">Customer Collection</option>
                    </select>
                  </div>
                  <div>
                    <label htmlFor="modals-globalmodals-account" className="block text-xs text-[var(--text-secondary)] mb-1">
                      Account
                    </label>
                    <select id="modals-globalmodals-account"
                      {...txnForm.register('accountId')}
                      className="w-full rounded-lg surface-elevated px-3 py-2 text-sm text-[var(--text-primary)]"
                    >
                      {accounts.map((acc) => (
                        <option key={acc.id} value={acc.id}>
                          {acc.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label htmlFor="modals-globalmodals-date" className="block text-xs text-[var(--text-secondary)] mb-1">
                      Date
                    </label>
                    <input id="modals-globalmodals-date"
                      type="date"
                      {...txnForm.register('date')}
                      className="w-full rounded-lg surface-elevated px-3 py-2 text-sm text-[var(--text-primary)]"
                    />
                  </div>
                </div>

                <div>
                  <label htmlFor="modals-globalmodals-notes-optional" className="block text-xs text-[var(--text-secondary)] mb-1">
                    Notes (Optional)
                  </label>
                  <input id="modals-globalmodals-notes-optional"
                    placeholder="Add receipt note or tag"
                    {...txnForm.register('notes')}
                    className="w-full rounded-lg surface-elevated px-3 py-2 text-sm text-[var(--text-primary)]"
                  />
                </div>

                {Object.values(txnForm.formState.errors)[0] && (
                  <p className="text-xs text-[#FF5B70]">
                    {Object.values(txnForm.formState.errors)[0]?.message}
                  </p>
                )}

                <div className="flex justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setAddTxnModalOpen(false)}
                    className="px-4 py-2 rounded-lg text-xs font-medium surface-elevated text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="px-4 py-2 rounded-lg text-xs font-semibold bg-[#38D9FF] text-[#080B12] hover:opacity-90"
                  >
                    Post to Ledger
                  </button>
                </div>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Add Budget Modal */}
      <AnimatePresence>
        {addBudgetModalOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 backdrop-blur-sm p-4">
            <motion.div
              initial={{ opacity: 0, scale: 0.96 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.96 }}
              role="dialog"
              aria-modal="true"
              aria-labelledby="add-budget-title"
              className="w-full max-w-md rounded-2xl surface-card p-6 shadow-2xl border border-[#5378FF]/30"
            >
              <div className="flex items-center justify-between mb-4">
                <h2 id="add-budget-title" className="text-base font-semibold">Create Monthly Budget</h2>
                <button onClick={() => setAddBudgetModalOpen(false)} aria-label="Close budget modal" className="p-1 text-[var(--text-secondary)]">
                  <X className="h-4 w-4" />
                </button>
              </div>
              <form
                onSubmit={budgetForm.handleSubmit((v) => {
                  createBudget({
                    category: v.category,
                    limitPaise: Math.round(v.limitRupees * 100),
                    accountId: v.accountId,
                    period: 'monthly',
                    alertThresholdPct: v.alertThresholdPct,
                    color: '#38D9FF',
                  });
                  setAddBudgetModalOpen(false);
                })}
                className="space-y-3"
              >
                <div>
                  <label htmlFor="modals-globalmodals-category-2" className="block text-xs text-[var(--text-secondary)] mb-1">Category</label>
                  <input id="modals-globalmodals-category-2"
                    {...budgetForm.register('category')}
                    className="w-full rounded-lg surface-elevated px-3 py-2 text-sm"
                  />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label htmlFor="modals-globalmodals-monthly-limit" className="block text-xs text-[var(--text-secondary)] mb-1">Monthly Limit (₹)</label>
                    <input id="modals-globalmodals-monthly-limit"
                      type="number"
                      {...budgetForm.register('limitRupees')}
                      className="w-full rounded-lg surface-elevated px-3 py-2 text-sm"
                    />
                  </div>
                  <div>
                    <label htmlFor="modals-globalmodals-alert-threshold" className="block text-xs text-[var(--text-secondary)] mb-1">Alert Threshold (%)</label>
                    <input id="modals-globalmodals-alert-threshold"
                      type="number"
                      {...budgetForm.register('alertThresholdPct')}
                      className="w-full rounded-lg surface-elevated px-3 py-2 text-sm"
                    />
                  </div>
                </div>
                <div>
                  <label htmlFor="modals-globalmodals-account-2" className="block text-xs text-[var(--text-secondary)] mb-1">Account</label>
                  <select id="modals-globalmodals-account-2"
                    {...budgetForm.register('accountId')}
                    className="w-full rounded-lg surface-elevated px-3 py-2 text-sm"
                  >
                    {accounts.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="flex justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setAddBudgetModalOpen(false)}
                    className="px-4 py-2 rounded-lg text-xs surface-elevated"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="px-4 py-2 rounded-lg text-xs font-semibold bg-[#5378FF] text-white"
                  >
                    Save Budget
                  </button>
                </div>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Floating AI Insights & Co-Pilot Widget */}
      <AnimatePresence>
        {aiDrawerOpen && (
          <motion.aside
            initial={{ opacity: 0, y: 18, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 18, scale: 0.96 }}
            transition={{ duration: 0.18 }}
            role="dialog"
            aria-labelledby="ai-copilot-title"
            className="fixed bottom-32 lg:bottom-20 right-4 z-40 w-[calc(100vw-2rem)] sm:w-[410px] max-h-[72vh] rounded-2xl glass-panel border border-[#9B7CFF]/35 shadow-2xl flex flex-col p-4"
          >
            <div className="flex items-center justify-between pb-3 border-b border-[var(--border-subtle)] shrink-0">
              <div className="flex items-center gap-2">
                <div className="h-8 w-8 rounded-lg bg-[#9B7CFF]/20 text-[#9B7CFF] flex items-center justify-center">
                  <Sparkles className="h-4 w-4" />
                </div>
                <div>
                  <h3 id="ai-copilot-title" className="text-sm font-semibold">AI Insights & Co-Pilot</h3>
                  <p className="text-[11px] text-[var(--text-secondary)]">
                    {activeContext === 'all' ? 'Unified' : activeContext} intelligence & quick ask
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-1.5">
                {quickReplies.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setQuickReplies([])}
                    className="px-2 py-1 rounded-md text-[11px] text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                  >
                    Clear
                  </button>
                )}
                <button
                  onClick={() => setAiDrawerOpen(false)}
                  className="p-1.5 rounded-lg hover:bg-[var(--surface-2)] text-[var(--text-secondary)]"
                  aria-label="Minimize AI Co-Pilot"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto py-3 space-y-2.5 pr-1">
              {quickReplies.length === 0 ? (
                <div className="py-8 px-3 text-center space-y-2">
                  <div className="text-xs font-medium text-[var(--text-primary)]">
                    Ask your live financial co-pilot
                  </div>
                  <p className="text-[11px] text-[var(--text-muted)] leading-relaxed">
                    Answers reflect your current {accounts.length} account(s), budgets, SIPs, and approvals — nothing pre-populated.
                  </p>
                </div>
              ) : (
                quickReplies.map((item, i) => (
                  <div key={i} className="space-y-1.5">
                    <div className="ml-6 rounded-xl bg-[#5378FF]/20 border border-[#5378FF]/30 px-3 py-2 text-xs">
                      {item.q}
                    </div>
                    <div className="mr-4 rounded-xl surface-elevated px-3 py-2 text-xs text-[var(--text-secondary)] leading-relaxed">
                      {item.a}
                    </div>
                  </div>
                ))
              )}
              {copilotLoading && (
                <div className="mr-4 rounded-xl surface-elevated px-3 py-2 text-xs text-[#38D9FF]">
                  Checking live ledger...
                </div>
              )}
            </div>

            <div className="pt-3 border-t border-[var(--border-subtle)] space-y-2 shrink-0">
              <form onSubmit={handleQuickAsk} className="flex gap-2">
                <input
                  aria-label="Ask the AI co-pilot"
                  value={quickPrompt}
                  onChange={(e) => setQuickPrompt(e.target.value)}
                  placeholder="Ask about cashflow, SIPs, family..."
                  className="flex-1 rounded-lg surface-elevated px-3 py-2 text-xs focus:outline-none focus:border-[#38D9FF]"
                />
                <button
                  type="submit"
                  className="px-3 py-2 rounded-lg bg-[#38D9FF] text-[#080B12] hover:opacity-90"
                  aria-label="Send quick AI prompt"
                >
                  <Send className="h-3.5 w-3.5" />
                </button>
              </form>
              <Link
                href="/ai-assistant"
                onClick={() => setAiDrawerOpen(false)}
                className="block text-center text-xs text-[#38D9FF] hover:underline py-0.5"
              >
                Open Full Multilingual AI Companion →
              </Link>
            </div>
          </motion.aside>
        )}
      </AnimatePresence>

      {/* Compact Floating Co-Pilot Launcher */}
      <button
        onClick={() => setAiDrawerOpen(!aiDrawerOpen)}
        className="fixed bottom-16 lg:bottom-5 right-5 z-40 h-11 w-11 rounded-full bg-gradient-to-br from-[#38D9FF] via-[#5378FF] to-[#9B7CFF] text-white shadow-xl hover:scale-105 hover:brightness-110 transition-all border border-white/20 flex items-center justify-center"
        aria-expanded={aiDrawerOpen}
        aria-label="Toggle Floating AI Co-Pilot"
        title="AI Insights & Co-Pilot"
      >
        <Sparkles className="h-5 w-5" />
      </button>

      {/* Toast Stack */}
      <div role="status" aria-live="polite" className="fixed top-16 right-4 z-50 flex flex-col gap-2 max-w-sm w-full pointer-events-none">
        <AnimatePresence>
          {toasts.map((t) => (
            <motion.div
              key={t.id}
              initial={{ opacity: 0, y: 16, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 8, scale: 0.96 }}
              className="pointer-events-auto glass-panel rounded-xl px-4 py-3 shadow-xl flex items-start gap-3 border border-[var(--border-subtle)]"
            >
              {t.variant === 'success' && <CheckCircle2 className="h-4 w-4 text-[#24D6A1] shrink-0 mt-0.5" />}
              {t.variant === 'warning' && <AlertTriangle className="h-4 w-4 text-[#FFB547] shrink-0 mt-0.5" />}
              {t.variant === 'danger' && <XCircle className="h-4 w-4 text-[#FF5B70] shrink-0 mt-0.5" />}
              {t.variant === 'info' && <Info className="h-4 w-4 text-[#38D9FF] shrink-0 mt-0.5" />}
              <div className="flex-1 min-w-0">
                <p className="text-xs font-semibold text-[var(--text-primary)]">{t.title}</p>
                {t.description && (
                  <p className="text-[11px] text-[var(--text-secondary)] mt-0.5 truncate">{t.description}</p>
                )}
              </div>
              <button
                aria-label="Dismiss notification"
                onClick={() => dismissToast(t.id)}
                className="text-[var(--text-muted)] hover:text-[var(--text-primary)]"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </motion.div>
          ))}
        </AnimatePresence>
      </div>
    </>
  );
}

