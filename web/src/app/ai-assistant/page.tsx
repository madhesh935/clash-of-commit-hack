'use client';

import React, { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import {
  BookHeart,
  Globe2,
  HeartHandshake,
  Mic,
  MicOff,
  Send,
  Sparkles,
} from 'lucide-react';
import { Bar, BarChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { useFinNexusStore } from '@/store/useFinNexusStore';
import { PanelCard, StatusPill } from '@/components/shared/UIPrimitives';
import { formatINR } from '@/lib/format';
import { LIVE } from '@/services/api/client';
import { askCompanion } from '@/services/live/records';

interface ChatMessage {
  id: string;
  sender: 'user' | 'ai';
  text: string;
  language: string;
  chartData?: { name: string; value: number }[];
  actionLink?: { label: string; href: string };
}

interface SpeechRecognitionAlternativeLike {
  transcript: string;
}

interface SpeechRecognitionResultLike {
  isFinal: boolean;
  0: SpeechRecognitionAlternativeLike;
}

interface SpeechRecognitionEventLike {
  results: ArrayLike<SpeechRecognitionResultLike>;
}

interface SpeechRecognitionErrorEventLike {
  error: string;
}

interface SpeechRecognitionLike {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: SpeechRecognitionErrorEventLike) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

type SpeechRecognitionCtor = new () => SpeechRecognitionLike;

const SPEECH_LANG_MAP: Record<LanguageOption, string> = {
  English: 'en-IN',
  Tamil: 'ta-IN',
  Hindi: 'hi-IN',
  Hinglish: 'en-IN',
};

type LanguageOption = 'English' | 'Tamil' | 'Hindi' | 'Hinglish';

export default function AIAssistantPage() {
  const {
    accounts,
    budgets,
    approvals,
    anomalies,
    journals,
    addJournalEntry,
    pushToast,
  } = useFinNexusStore();

  const [language, setLanguage] = useState<LanguageOption>('English');
  const [input, setInput] = useState('');
  const [isStreaming, setIsStreaming] = useState(false);
  const [micActive, setMicActive] = useState(false);
  const [voiceTranscript, setVoiceTranscript] = useState('');
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const messagesListRef = useRef<HTMLDivElement | null>(null);

  // Journal form
  const [journalTitle, setJournalTitle] = useState('');
  const [journalNote, setJournalNote] = useState('');
  const [journalMood, setJournalMood] = useState('Steady & Clear');
  const msgSeqRef = useRef(2);

  const personal = accounts.find((a) => a.id === 'acc_personal_01');
  const personalBalance = personal?.balancePaise ?? 0;
  const personalInflow = personal?.monthlyInflowPaise ?? 0;
  const personalOutflow = personal?.monthlyOutflowPaise ?? 0;
  const netMonthlyPaise = personalInflow - personalOutflow;
  const savingsRatePct = personalInflow > 0 ? Math.max(0, Math.round((netMonthlyPaise / personalInflow) * 100)) : 0;
  const personalBudgets = budgets.filter((b) => b.accountId === 'acc_personal_01');
  const activeBudgets = personalBudgets.length ? personalBudgets : budgets;
  const underBudgetCount = activeBudgets.filter((b) => b.spentPaise <= b.limitPaise).length;
  const pendingApprovalCount = approvals.filter((a) => a.status === 'pending').length;
  const pendingAnomalyCount = anomalies.filter((a) => a.status === 'pending').length;

  const [messages, setMessages] = useState<ChatMessage[]>([]);

  useEffect(() => {
    return () => {
      recognitionRef.current?.stop();
    };
  }, []);

  useEffect(() => {
    const el = messagesListRef.current;
    if (el) {
      el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' });
    }
  }, [messages.length, isStreaming]);

  const generateResponse = (prompt: string, lang: LanguageOption, id: string): ChatMessage => {
    const p = prompt.toLowerCase();
    if (p.includes('tamil') || lang === 'Tamil') {
      return {
        id,
        sender: 'ai',
        language: 'Tamil',
        text: 'SIP (Systematic Investment Plan) என்பது ஒவ்வொரு மாதமும் ஒரு சிறிய தொகையை (உதாரணமாக ₹5,000 அல்லது ₹30,000) தவறாமல் மியூச்சுவல் ஃபண்டில் முதலீடு செய்யும் எளிய முறை. சந்தை ஏற்ற இறக்கங்களை இது சரிசெய்து, நீண்ட காலத்தில் கூட்டு வட்டி (Compounding) மூலம் உங்கள் செல்வத்தை வளர்க்க உதவுகிறது.',
        actionLink: { label: 'Open SIP Simulator', href: '/wealth?tab=sip' },
      };
    }
    if (lang === 'Hindi') {
      return {
        id,
        sender: 'ai',
        language: 'Hindi',
        text: 'आपने इस महीने बचत में लगातार अच्छी प्रगति की है। आपकी मासिक आय ₹1,10,000 और खर्च ₹68,000 है, जिससे ₹42,000 की बचत हो रही है। कार या घर जैसे बड़े लक्ष्यों के लिए अलग लक्ष्य फंड बनाए रखना सबसे सुरक्षित तरीका है।',
        actionLink: { label: 'Open Life Planner', href: '/life-planning' },
      };
    }
    if (lang === 'Hinglish') {
      return {
        id,
        sender: 'ai',
        language: 'Hinglish',
        text: 'Arjun, aapki savings rate 24% se 31% par pahunch gayi hai — steady progress! Agar aap next year car lena chahte hain, toh ₹4.10L already EV/Vehicle goal me saved hai; ₹18,000/month continue karne se bina emergency fund touch kiye comfortable down payment ready ho jayegi.',
        actionLink: { label: 'Check Vehicle Goal', href: '/personal?tab=goals' },
      };
    }
    if (p.includes('car')) {
      return {
        id,
        sender: 'ai',
        language: 'English',
        text: "You already have ₹4,10,000 saved in your EV Compact SUV goal. Continuing ₹18,000/month plus redirecting ₹10,000 from surplus cash flow gives you ~₹7.5L by mid-2027 — enough for a comfortable 40% down payment while keeping EMI under 18% of monthly income.",
        chartData: [
          { name: 'Saved Now', value: 410000 },
          { name: '12m Target', value: 746000 },
          { name: 'Car Price', value: 1200000 },
        ],
        actionLink: { label: 'Test in What-If Simulator', href: '/life-planning?tab=whatif' },
      };
    }
    if (p.includes('expense') || p.includes('increase')) {
      return {
        id,
        sender: 'ai',
        language: 'English',
        text: 'Your expenses rose gently in Entertainment (+18%, ₹5,450 vs ₹5,000 cap) and Home Office hardware (₹4,650). Everything else — groceries, rent, and utilities — stayed comfortably within budget.',
        chartData: budgets.slice(0, 5).map((b) => ({
          name: b.category.split(' ')[0],
          value: Math.round(b.spentPaise / 100),
        })),
        actionLink: { label: 'Inspect Budgets', href: '/personal?tab=budgets' },
      };
    }
    if (p.includes('retire')) {
      return {
        id,
        sender: 'ai',
        language: 'English',
        text: "At ₹30,000/month SIP and an 11.5% illustrative return until age 58, you're tracking strongly. Adding just ₹2,000/month to your SIP builds meaningful extra cushion against 6% inflation.",
        actionLink: { label: 'Open Retirement Planner', href: '/life-planning' },
      };
    }
    return {
      id,
      sender: 'ai',
      language: 'English',
      text: `You've made steady progress towards your savings goal. With ${formatINR(
        personalBalance
      )} in your Personal Command Account and ₹42,000 monthly surplus, allocating ₹30,000 to SIPs and ₹12,000 to your Emergency Reserve keeps you balanced without straining day-to-day life.`,
      actionLink: { label: 'View Command Center', href: '/' },
    };
  };

  const sendMessage = (textToSend?: string) => {
    const content = (textToSend ?? input).trim();
    if (!content) return;
    const userId = `u_${msgSeqRef.current++}`;
    const aiId = `ai_${msgSeqRef.current++}`;
    const userMsg: ChatMessage = {
      id: userId,
      sender: 'user',
      text: content,
      language,
    };
    setMessages((prev) => [...prev, userMsg]);
    if (!textToSend) setInput('');
    setIsStreaming(true);

    if (LIVE) {
      askCompanion(content, language)
        .catch(() => ({ text: 'I cannot reach your accounts right now. Please try again.' }))
        .then((reply) => {
          setMessages((prev) => [...prev, { id: aiId, sender: 'ai', language, ...reply }]);
          setIsStreaming(false);
        });
      return;
    }

    setTimeout(() => {
      const reply = generateResponse(content, language, aiId);
      setMessages((prev) => [...prev, reply]);
      setIsStreaming(false);
    }, 550);
  };

  const handleVoiceInput = () => {
    if (micActive) {
      recognitionRef.current?.stop();
      setMicActive(false);
      return;
    }

    const win = window as unknown as {
      SpeechRecognition?: SpeechRecognitionCtor;
      webkitSpeechRecognition?: SpeechRecognitionCtor;
    };
    const SpeechRec = win.SpeechRecognition || win.webkitSpeechRecognition;

    if (!SpeechRec) {
      pushToast({
        title: 'Voice input unsupported in this browser',
        description: 'Please use Chrome or Edge with microphone access enabled.',
        variant: 'warning',
      });
      return;
    }

    const recognition = new SpeechRec();
    recognition.lang = SPEECH_LANG_MAP[language];
    recognition.interimResults = true;
    recognition.continuous = false;

    recognition.onresult = (event) => {
      let transcript = '';
      let isFinal = false;
      for (let i = 0; i < event.results.length; i++) {
        transcript += event.results[i][0].transcript;
        if (event.results[i].isFinal) isFinal = true;
      }
      const cleaned = transcript.trim();
      setInput(cleaned);
      setVoiceTranscript(isFinal ? '' : `Listening (${language}): "${cleaned}"`);
    };

    recognition.onerror = (event) => {
      setMicActive(false);
      setVoiceTranscript('');
      if (event.error !== 'aborted') {
        pushToast({
          title: 'Microphone error',
          description:
            event.error === 'not-allowed'
              ? 'Microphone permission was denied. Allow mic access in your browser.'
              : `Speech recognition error: ${event.error}`,
          variant: 'danger',
        });
      }
    };

    recognition.onend = () => {
      setMicActive(false);
      setVoiceTranscript('');
      recognitionRef.current = null;
    };

    recognitionRef.current = recognition;
    setVoiceTranscript(`Listening in ${language}... speak your question`);
    setMicActive(true);
    recognition.start();
  };

  const handleSaveJournal = (e: React.FormEvent) => {
    e.preventDefault();
    if (!journalTitle.trim() || !journalNote.trim()) return;
    addJournalEntry({
      date: new Date().toISOString().slice(0, 10),
      title: journalTitle.trim(),
      note: journalNote.trim(),
      moodLabel: journalMood,
      milestoneTag: 'Personal Reflection',
    });
    setJournalTitle('');
    setJournalNote('');
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight">
            AI Financial Companion
          </h1>
          <p className="text-xs sm:text-sm text-[var(--text-secondary)]">
            Multilingual money assistant, live voice input & daily notes
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Globe2 className="h-4 w-4 text-[#38D9FF]" />
          <select
            value={language}
            onChange={(e) => {
              const lang = e.target.value as LanguageOption;
              setLanguage(lang);
              pushToast({ title: `Companion language: ${lang}`, variant: 'info' });
            }}
            className="rounded-lg surface-elevated px-3 py-1.5 text-xs font-medium"
          >
            <option value="English">English</option>
            <option value="Tamil">தமிழ் (Tamil)</option>
            <option value="Hindi">हिन्दी (Hindi)</option>
            <option value="Hinglish">Hinglish</option>
          </select>
        </div>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-stretch xl:h-[calc(100vh-11.5rem)] xl:min-h-[560px]">
        {/* Main Conversational Panel */}
        <PanelCard
          className="xl:col-span-8 flex flex-col h-[72vh] xl:h-full min-h-0 overflow-hidden"
          title="Financial Assistant"
          subtitle="Ask questions by text or voice"
          glass
        >
          <div className="flex-1 flex flex-col min-h-0 overflow-hidden">
            {voiceTranscript && (
              <div className="mb-3 rounded-lg bg-[#38D9FF]/12 border border-[#38D9FF]/30 px-3 py-2 text-xs text-[#38D9FF] flex items-center gap-2 shrink-0">
                <span className="h-2 w-2 rounded-full bg-[#FF5B70] animate-ping shrink-0" />
                <span>{voiceTranscript}</span>
              </div>
            )}

            {/* Live Context Strip */}
            <div className="grid grid-cols-3 gap-2 mb-3 text-xs shrink-0">
              <div className="surface-elevated rounded-lg p-2.5">
                <div className="text-[10px] text-[var(--text-muted)]">Personal Balance</div>
                <div className="font-mono font-semibold text-[#38D9FF]">{formatINR(personalBalance)}</div>
              </div>
              <div className="surface-elevated rounded-lg p-2.5">
                <div className="text-[10px] text-[var(--text-muted)]">Monthly Outflow</div>
                <div className="font-mono font-semibold text-[#FFB547]">{formatINR(personalOutflow)}</div>
              </div>
              <div className="surface-elevated rounded-lg p-2.5">
                <div className="text-[10px] text-[var(--text-muted)]">Savings Rate</div>
                <div className="font-mono font-semibold text-[#24D6A1]">{savingsRatePct}%</div>
              </div>
            </div>

            {/* Messages (scrollable container inside fixed viewport panel) */}
            <div ref={messagesListRef} className="flex-1 overflow-y-auto space-y-3 pr-1.5 mb-3 min-h-0 flex flex-col">
              {messages.length === 0 && !isStreaming && (
                <div className="my-auto flex flex-col items-center justify-center text-center py-8 px-4 gap-2 text-[var(--text-muted)]">
                  <div className="h-10 w-10 rounded-xl bg-[#9B7CFF]/15 text-[#9B7CFF] flex items-center justify-center">
                    <Sparkles className="h-5 w-5" />
                  </div>
                  <p className="text-xs text-[var(--text-secondary)] font-medium">
                    Ready to assist in {language}
                  </p>
                  <p className="text-[11px] max-w-sm">
                    Type a question or use the Voice button to ask about your accounts, budgets, or plans.
                  </p>
                </div>
              )}
              {messages.map((m) => (
                <div
                  key={m.id}
                  className={`flex gap-2.5 ${m.sender === 'user' ? 'justify-end' : 'justify-start'}`}
                >
                  {m.sender === 'ai' && (
                    <div className="h-7 w-7 rounded-lg bg-[#9B7CFF]/20 text-[#9B7CFF] flex items-center justify-center shrink-0 mt-0.5">
                      <Sparkles className="h-3.5 w-3.5" />
                    </div>
                  )}
                  <div
                    className={`max-w-[85%] rounded-2xl px-4 py-3 text-xs space-y-2.5 ${
                      m.sender === 'user'
                        ? 'bg-[#5378FF] text-white'
                        : 'surface-elevated text-[var(--text-primary)]'
                    }`}
                  >
                    <p className="leading-relaxed">{m.text}</p>
                    {m.chartData && (
                      <div className="h-32 w-full min-w-[240px] bg-[var(--bg-primary)]/50 rounded-xl p-2">
                        <ResponsiveContainer width="100%" height="100%">
                          <BarChart data={m.chartData}>
                            <XAxis dataKey="name" stroke="#64748B" fontSize={10} />
                            <YAxis stroke="#64748B" fontSize={10} tickFormatter={(v) => `₹${v / 1000}k`} />
                            <Tooltip formatter={(v) => `₹${Number(v).toLocaleString('en-IN')}`} contentStyle={{ backgroundColor: '#151B29', fontSize: '11px', borderRadius: '8px' }} />
                            <Bar dataKey="value" fill="#38D9FF" radius={[4, 4, 0, 0]} />
                          </BarChart>
                        </ResponsiveContainer>
                      </div>
                    )}
                    {m.actionLink && (
                      <Link
                        href={m.actionLink.href}
                        className="inline-block px-2.5 py-1 rounded-lg bg-[#38D9FF]/15 text-[#38D9FF] text-[11px] font-medium hover:underline"
                      >
                        {m.actionLink.label} →
                      </Link>
                    )}
                  </div>
                </div>
              ))}
              {isStreaming && (
                <div className="text-xs text-[#9B7CFF] flex items-center gap-2 pl-9">
                  <span className="h-2 w-2 rounded-full bg-[#9B7CFF] animate-ping" />
                  Composing supportive response in {language}...
                </div>
              )}
            </div>
            <div className="surface-elevated rounded-lg p-2.5">
              <div className="text-[10px] text-[var(--text-muted)]">Savings Rate</div>
              <div className="font-mono font-semibold text-[#24D6A1]">31.0% (+7%)</div>
            </div>
            <div className="surface-elevated rounded-lg p-2.5">
              <div className="text-[10px] text-[var(--text-muted)]">Emergency Fund</div>
              <div className="font-mono font-semibold">72% Funded</div>
            </div>
          </div>

          {/* Messages */}
          <div className="space-y-3 max-h-[380px] overflow-y-auto pr-1 mb-4">
            {messages.map((m) => (
              <div
                key={m.id}
                className={`flex gap-2.5 ${m.sender === 'user' ? 'justify-end' : 'justify-start'}`}
              >
                {m.sender === 'ai' && (
                  <div className="h-7 w-7 rounded-lg bg-[#9B7CFF]/20 text-[#9B7CFF] flex items-center justify-center shrink-0 mt-0.5">
                    <Sparkles className="h-3.5 w-3.5" />
                  </div>
                )}
                <div
                  className={`max-w-[85%] rounded-2xl px-4 py-3 text-xs space-y-2.5 ${
                    m.sender === 'user'
                      ? 'bg-[#5378FF] text-white'
                      : 'surface-elevated text-[var(--text-primary)]'
                  }`}
                >
                  <p className="leading-relaxed">{m.text}</p>
                  {m.chartData && (
                    <div className="h-32 w-full min-w-[240px] bg-[var(--bg-primary)]/50 rounded-xl p-2">
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart data={m.chartData}>
                          <XAxis dataKey="name" stroke="#64748B" fontSize={10} />
                          <YAxis stroke="#64748B" fontSize={10} tickFormatter={(v) => `₹${v / 1000}k`} />
                          <Tooltip formatter={(v) => `₹${Number(v).toLocaleString('en-IN')}`} contentStyle={{ backgroundColor: '#151B29', fontSize: '11px', borderRadius: '8px' }} />
                          <Bar dataKey="value" fill="#38D9FF" radius={[4, 4, 0, 0]} />
                        </BarChart>
                      </ResponsiveContainer>
                    </div>
                  )}
                  {m.actionLink && (
                    <Link
                      href={m.actionLink.href}
                      className="inline-block px-2.5 py-1 rounded-lg bg-[#38D9FF]/15 text-[#38D9FF] text-[11px] font-medium hover:underline"
                    >
                      {m.actionLink.label} →
                    </Link>
                  )}
                </div>
              </div>
            ))}
            {isStreaming && (
              <div className="text-xs text-[#9B7CFF] flex items-center gap-2 pl-9">
                <span className="h-2 w-2 rounded-full bg-[#9B7CFF] animate-ping" />
                Composing supportive response in {language}...
              </div>
            )}
          </div>

          {/* Suggested Prompts */}
          <div className="flex flex-wrap gap-1.5 mb-3">
            {SUGGESTED_PROMPTS.map((prompt) => (
              <button
                key={prompt}
                onClick={() => sendMessage(prompt)}
                className="px-2.5 py-1 rounded-full surface-elevated text-[11px] text-[var(--text-secondary)] hover:text-[#38D9FF] border border-[var(--border-subtle)]"
              >
                {prompt}
              </button>
            ))}
          </div>

          {/* Input */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              sendMessage();
            }}
            className="flex gap-2"
          >
            <input
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder={`Ask anything in ${language}...`}
              className="flex-1 rounded-xl surface-elevated px-3.5 py-2.5 text-xs focus:outline-none focus:border-[#38D9FF]"
            />
            <button
              type="submit"
              className="px-4 py-2.5 rounded-xl bg-[#38D9FF] text-[#080B12] text-xs font-semibold inline-flex items-center gap-1.5"
            >
              <Send className="h-3.5 w-3.5" /> Ask
            </button>
          </form>
        </PanelCard>

        {/* Right Column: Weekly AI Summary & Daily Financial Journal */}
        <div className="xl:col-span-4 space-y-4">
          <PanelCard
            title="Weekly AI Summary"
            subtitle="Supportive reflection on this week's financial habits"
            action={<HeartHandshake className="h-4 w-4 text-[#24D6A1]" />}
          >
            <div className="grid grid-cols-2 gap-2.5 text-xs mb-3">
              <div className="surface-elevated rounded-xl p-3">
                <div className="text-[10px] text-[var(--text-muted)]">Amount Saved</div>
                <div className="font-mono font-bold text-[#24D6A1] text-sm">₹14,200</div>
              </div>
              <div className="surface-elevated rounded-xl p-3">
                <div className="text-[10px] text-[var(--text-muted)]">Discretionary Reduced</div>
                <div className="font-mono font-bold text-[#38D9FF] text-sm">-₹2,400</div>
              </div>
              <div className="surface-elevated rounded-xl p-3">
                <div className="text-[10px] text-[var(--text-muted)]">Budget Adherence</div>
                <div className="font-mono font-bold text-sm">5 / 6 Categories</div>
              </div>
              <div className="surface-elevated rounded-xl p-3">
                <div className="text-[10px] text-[var(--text-muted)]">Milestones Hit</div>
                <div className="font-mono font-bold text-[#9B7CFF] text-sm">Emergency 72%</div>
              </div>
            </div>
            <div className="rounded-xl bg-[#24D6A1]/10 border border-[#24D6A1]/25 p-3 text-xs text-[var(--text-secondary)]">
              <strong className="text-[#24D6A1]">Suggested Next Action:</strong> Review the pending Cult.fit cancellation and approve Aarav’s Olympiad books request when ready.
            </div>
          </PanelCard>

          <PanelCard
            title="Daily Financial Journal"
            subtitle="Track financial reflections, milestones & weekly notes"
            action={<BookHeart className="h-4 w-4 text-[#9B7CFF]" />}
          >
            <form onSubmit={handleSaveJournal} className="space-y-2 mb-3 text-xs">
              <input
                value={journalTitle}
                onChange={(e) => setJournalTitle(e.target.value)}
                placeholder="Milestone or note title..."
                className="w-full rounded-lg surface-elevated px-3 py-1.5"
              />
              <textarea
                rows={2}
                value={journalNote}
                onChange={(e) => setJournalNote(e.target.value)}
                placeholder="Write a brief financial reflection..."
                className="w-full rounded-lg surface-elevated px-3 py-1.5"
              />
              <div className="flex gap-2">
                <select
                  value={journalMood}
                  onChange={(e) => setJournalMood(e.target.value)}
                  className="flex-1 rounded-lg surface-elevated px-2.5 py-1.5"
                >
                  <option value="Steady & Clear">Steady & Clear</option>
                  <option value="Encouraged">Encouraged</option>
                  <option value="Cautious">Cautious</option>
                  <option value="Reorganizing">Reorganizing</option>
                </select>
                <button
                  type="submit"
                  className="px-3 py-1.5 rounded-lg bg-[#9B7CFF] text-white font-semibold"
                >
                  Save Entry
                </button>
              </div>
            </form>

            <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
              {journals.map((j) => (
                <div key={j.id} className="rounded-xl surface-elevated p-3 text-xs space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold">{j.title}</span>
                    <StatusPill variant="violet">{j.moodLabel}</StatusPill>
                  </div>
                  <p className="text-[11px] text-[var(--text-secondary)]">{j.note}</p>
                  <div className="text-[10px] text-[var(--text-muted)]">{j.date}</div>
                </div>
              ))}
            </div>
          </PanelCard>
        </div>
      </div>
    </div>
  );
}

