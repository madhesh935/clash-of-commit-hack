import type { PaymentMethod } from '@/types';

export interface ParsedVoiceTransaction {
  amountRupees: number | null;
  merchant: string;
  description: string;
  category: string;
  type: 'debit' | 'credit';
  paymentMethod: PaymentMethod;
}

const CATEGORY_RULES: { keywords: string[]; category: string }[] = [
  {
    keywords: ['swiggy', 'zomato', 'food', 'lunch', 'dinner', 'breakfast', 'coffee', 'cafe', 'restaurant', 'snack', 'pizza', 'tea'],
    category: 'Dining & Food',
  },
  {
    keywords: ['grocery', 'groceries', 'supermarket', 'milk', 'vegetables', 'zepto', 'blinkit', 'bigbasket', 'dmart', 'nilgiris'],
    category: 'Groceries',
  },
  {
    keywords: ['pharmacy', 'medical', 'doctor', 'hospital', 'medicine', 'clinic', 'health', 'apollo', 'medplus'],
    category: 'Healthcare',
  },
  {
    keywords: ['rent', 'maintenance', 'apartment', 'house', 'electricity', 'eb bill', 'wifi', 'broadband', 'water', 'gas', 'fuel', 'petrol', 'uber', 'ola', 'metro', 'cab', 'auto'],
    category: 'Utilities',
  },
  {
    keywords: ['movie', 'netflix', 'spotify', 'cinema', 'game', 'concert', 'bookmyshow', 'prime'],
    category: 'Entertainment',
  },
  {
    keywords: ['book', 'bookstore', 'crossword', 'tuition', 'course', 'school', 'college', 'exam', 'stationery'],
    category: 'Education',
  },
  {
    keywords: ['salary', 'freelance', 'bonus', 'dividend', 'refund', 'cashback', 'income', 'client', 'collection'],
    category: 'Salary & Income',
  },
  {
    keywords: ['amazon', 'flipkart', 'myntra', 'shopping', 'clothes', 'shoes', 'decathlon', 'store'],
    category: 'Shopping',
  },
];

export interface SpeechRecognitionAlternativeLike {
  transcript: string;
}

export interface SpeechRecognitionResultLike {
  isFinal: boolean;
  0: SpeechRecognitionAlternativeLike;
}

export interface SpeechRecognitionEventLike {
  results: ArrayLike<SpeechRecognitionResultLike>;
}

export interface SpeechRecognitionErrorEventLike {
  error: string;
}

export interface SpeechRecognitionLike {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: SpeechRecognitionErrorEventLike) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

export type SpeechRecognitionCtor = new () => SpeechRecognitionLike;

export function getSpeechRecognitionCtor(): SpeechRecognitionCtor | null {
  if (typeof window === 'undefined') return null;
  const win = window as unknown as {
    SpeechRecognition?: SpeechRecognitionCtor;
    webkitSpeechRecognition?: SpeechRecognitionCtor;
  };
  return win.SpeechRecognition ?? win.webkitSpeechRecognition ?? null;
}

/** Parses natural spoken English/INR transaction text into structured fields. */
export function parseVoiceTransaction(rawTranscript: string): ParsedVoiceTransaction {
  const cleaned = rawTranscript.trim();
  const lower = cleaned.toLowerCase();

  // Extract amount (handles ₹, rs, rupees, commas)
  const amountMatch = cleaned.replace(/,/g, '').match(/(?:₹|rs\.?|inr|rupees?)?\s*(\d+(?:\.\d{1,2})?)/i);
  const amountRupees = amountMatch ? Number(amountMatch[1]) : null;

  const isCredit = /\b(received|credited|earned|salary|refund|cashback|income|collected)\b/i.test(lower);
  const type: 'debit' | 'credit' = isCredit ? 'credit' : 'debit';

  let paymentMethod: PaymentMethod = 'UPI';
  if (/\b(credit card|debit card|card)\b/i.test(lower)) paymentMethod = 'Card';
  else if (/\bcash\b/i.test(lower)) paymentMethod = 'Cash';
  else if (/\b(neft|rtgs)\b/i.test(lower)) paymentMethod = 'NEFT/RTGS';
  else if (/\b(netbanking|net banking|bank transfer|imps)\b/i.test(lower)) paymentMethod = 'NetBanking';
  else if (/\b(auto[- ]?debit|mandate|ecs)\b/i.test(lower)) paymentMethod = 'Auto-Debit';

  let category = type === 'credit' ? 'Salary & Income' : 'Dining & Food';
  for (const rule of CATEGORY_RULES) {
    if (rule.keywords.some((kw) => lower.includes(kw))) {
      category = rule.category;
      break;
    }
  }

  // Extract merchant phrase after "at / on / to / from / for"
  const afterPrepMatch = cleaned.match(/\b(?:at|on|to|from|for)\s+([a-z0-9&'.\-\s]{2,32})/i);
  let merchantRaw = afterPrepMatch ? afterPrepMatch[1] : '';
  merchantRaw = merchantRaw
    .replace(/\b(?:via|using|through|with|by)\s+.*$/i, '')
    .replace(/\b(?:rupees?|inr|rs)\b/gi, '')
    .trim();

  const merchant = merchantRaw
    ? merchantRaw.replace(/\b\w/g, (c) => c.toUpperCase()).slice(0, 36)
    : 'Voice Entry';

  return {
    amountRupees: amountRupees && amountRupees > 0 ? amountRupees : null,
    merchant,
    description: cleaned || 'Voice tracked transaction',
    category,
    type,
    paymentMethod,
  };
}

