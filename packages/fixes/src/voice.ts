import { scannable } from '@umpteenth/detect';
import type { NormalizedConversation } from '@umpteenth/parsers';
import { fmt, type FixLine } from './types';

/** Words that mark AI-written text. The guide lists the ones the assistant used and you never did. */
export const AI_WORDS = [
  'delve',
  'leverage',
  'utilize',
  'tapestry',
  'seamless',
  'seamlessly',
  'robust',
  'elevate',
  'unlock',
  'furthermore',
  'moreover',
  'crucial',
  'pivotal',
  'embark',
  'foster',
  'realm',
  'testament',
  'vibrant',
  'comprehensive',
  'intricate',
  'showcase',
  'underscore',
  'streamline',
  'empower',
  'synergy',
  'thrilled',
  'excited',
  'game-changer',
];

export interface VoiceProfile {
  messages: number;
  sentences: number;
  medianSentenceWords: number;
  p90SentenceWords: number;
  /** Share of messages (0–1) using each habit. */
  rates: { emDash: number; exclamation: number; emoji: number; semicolon: number; question: number; bullets: number; lowercaseStart: number; contractions: number };
  /** AI-ish words the assistant used and you never did, most used first. */
  neverUsed: { word: string; assistantUses: number }[];
}

const EMOJI = /\p{Extended_Pictographic}/u;
const CONTRACTION = /\b\w+'(s|t|re|ve|ll|d|m)\b/i;

function percentile(sorted: number[], p: number): number {
  if (!sorted.length) return 0;
  return sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * p))]!;
}

/** Measures how you write, from messages you typed yourself (short enough not to be pasted material). */
export function measureVoice(conversations: NormalizedConversation[]): VoiceProfile {
  const sentenceLengths: number[] = [];
  let messages = 0;
  const counts = { emDash: 0, exclamation: 0, emoji: 0, semicolon: 0, question: 0, bullets: 0, lowercaseStart: 0, contractions: 0 };
  const userWords = new Map<string, number>();
  const assistantWords = new Map<string, number>();
  const aiSet = new Set(AI_WORDS);
  const countWords = (text: string, into: Map<string, number>) => {
    for (const w of text.toLowerCase().match(/[a-z][a-z-]*/g) ?? []) if (aiSet.has(w)) into.set(w, (into.get(w) ?? 0) + 1);
  };

  for (const c of conversations) {
    for (const m of c.messages) {
      if (m.role === 'assistant') {
        countWords(m.text, assistantWords);
        continue;
      }
      if (m.role !== 'user') continue;
      const { text, words } = scannable(m);
      if (words < 3 || words > 200) continue;
      messages++;
      countWords(text, userWords);
      if (/—|\s--\s/.test(text)) counts.emDash++;
      if (/!/.test(text)) counts.exclamation++;
      if (EMOJI.test(text)) counts.emoji++;
      if (/;/.test(text)) counts.semicolon++;
      if (/\?/.test(text)) counts.question++;
      if (/^\s*([-*•]|\d+[.)])\s/m.test(text)) counts.bullets++;
      if (/^[a-z]/.test(text)) counts.lowercaseStart++;
      if (CONTRACTION.test(text)) counts.contractions++;
      for (const s of text.split(/(?<=[.!?])\s+|\n+/)) {
        const n = s.match(/[\p{L}\p{N}][\p{L}\p{N}'’-]*/gu)?.length ?? 0;
        if (n > 0) sentenceLengths.push(n);
      }
    }
  }
  sentenceLengths.sort((a, b) => a - b);
  const rate = (n: number) => (messages ? n / messages : 0);
  return {
    messages,
    sentences: sentenceLengths.length,
    medianSentenceWords: percentile(sentenceLengths, 0.5),
    p90SentenceWords: percentile(sentenceLengths, 0.9),
    rates: Object.fromEntries(Object.entries(counts).map(([k, v]) => [k, rate(v)])) as VoiceProfile['rates'],
    neverUsed: [...assistantWords]
      .filter(([w, n]) => n >= 2 && !userWords.has(w))
      .sort((a, b) => b[1] - a[1])
      .map(([word, assistantUses]) => ({ word, assistantUses })),
  };
}

const quoteList = (words: string[]) => {
  const q = words.map((w) => `“${w}”`);
  return q.length <= 1 ? (q[0] ?? '') : `${q.slice(0, -1).join(', ')} or ${q.at(-1)}`;
};

/** A short style guide drawn from your own messages. Each line says what it was measured on. */
export function voiceGuide(profile: VoiceProfile): FixLine[] {
  if (profile.messages < 10) return [];
  const basis = `Measured over ${fmt(profile.messages)} of your messages`;
  const evidence = { types: [], requests: profile.messages, followUps: 0, conversations: 0, refs: [] };
  const line = (id: string, text: string, b = basis): FixLine => ({ id: `voice.${id}`, text, basis: b, evidence, confidence: profile.messages >= 100 ? 'high' : profile.messages >= 30 ? 'medium' : 'low' });
  const out: FixLine[] = [];
  const { medianSentenceWords: med, p90SentenceWords: p90, rates } = profile;

  if (med <= 12) out.push(line('sentences', `Short sentences. Rarely more than ${Math.max(p90, med + 2)} words.`, `${basis}: half your sentences are ${med} words or fewer`));
  else if (med <= 20) out.push(line('sentences', `Medium-length sentences, about ${med} words. Rarely more than ${p90}.`));
  else out.push(line('sentences', `Long, connected sentences are fine, about ${med} words, but split anything over ${p90}.`));

  if (profile.neverUsed.length) {
    const words = profile.neverUsed.slice(0, 3).map((w) => w.word);
    const uses = profile.neverUsed.slice(0, 3).reduce((a, w) => a + w.assistantUses, 0);
    out.push(line('plain-words', `Plain verbs. You never write ${quoteList(words)}.`, `The assistant used these ${fmt(uses)} times; you used them 0 times in ${fmt(profile.messages)} messages`));
  }

  const nevers: string[] = [];
  if (rates.emDash < 0.01) nevers.push('no em dashes');
  if (rates.exclamation < 0.02) nevers.push('no exclamation marks');
  if (rates.emoji < 0.01) nevers.push('no emoji');
  if (nevers.length) out.push(line('punctuation', `${nevers.join(', ').replace(/^./, (c) => c.toUpperCase())}.`));
  if (rates.exclamation >= 0.15) out.push(line('exclamation', 'An exclamation mark now and then is fine; you use them.'));

  if (rates.contractions >= 0.3) out.push(line('contractions', 'Use contractions (“don’t”, “it’s”), the way you do.'));
  else if (rates.contractions < 0.05) out.push(line('contractions', 'Avoid contractions; write “do not” and “it is”.'));
  if (rates.bullets < 0.05) out.push(line('bullets', 'Prefer sentences to bullet points; you rarely use lists yourself.'));
  if (rates.lowercaseStart >= 0.4) out.push(line('casual', 'Quick replies can be casual; you often start with a lowercase letter.'));
  return out;
}
