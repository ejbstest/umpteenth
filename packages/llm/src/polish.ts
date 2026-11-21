import type { FixLine } from '@afterword/fixes';
import { assertConfirmed, MAX_RULE_CHARS } from './preview';
import { anthropicModels, anthropicPolish } from './providers/anthropic';
import { geminiModels, geminiPolish } from './providers/gemini';
import { openaiModels, openaiPolish } from './providers/openai';
import { LOCAL_MODELS, webllmPolish } from './providers/webllm';
import type { Confirmation, LlmSettings, PolishResult, ProviderId, SendPreview } from './types';

export interface SendOptions {
  apiKey?: string;
  /** For tests: a different API origin. */
  baseURL?: string;
  onLocalProgress?: (p: { progress: number; text: string }) => void;
}

/**
 * Sends a confirmed preview. Throws before any network activity when polishing is off, or when the
 * confirmation is missing, belongs to another preview, or was already used.
 */
export async function sendPreview(settings: LlmSettings, preview: SendPreview, confirmation: Confirmation | undefined, opts: SendOptions = {}): Promise<PolishResult> {
  if (!settings.enabled) throw new Error('Wording polish is off. Turn it on in Settings to use it.');
  if (settings.provider !== preview.provider) throw new Error('The provider changed after this preview was made. Make a new preview.');
  assertConfirmed(preview, confirmation);
  switch (preview.provider) {
    case 'webllm':
      return webllmPolish(preview, opts.onLocalProgress);
    case 'anthropic':
      if (!opts.apiKey) throw new Error('Unlock your Anthropic key first.');
      return anthropicPolish(preview, opts.apiKey, opts.baseURL ? { baseURL: opts.baseURL } : {});
    case 'openai':
      if (!opts.apiKey) throw new Error('Unlock your OpenAI key first.');
      return openaiPolish(preview, opts.apiKey, opts.baseURL ? { base: opts.baseURL } : {});
    case 'gemini':
      if (!opts.apiKey) throw new Error('Unlock your Gemini key first.');
      return geminiPolish(preview, opts.apiKey, opts.baseURL ? { base: opts.baseURL } : {});
  }
}

/** Models a provider offers for your key. A model ID is never guessed: you pick from this list. */
export async function listModels(provider: ProviderId, apiKey?: string): Promise<string[]> {
  switch (provider) {
    case 'webllm':
      return LOCAL_MODELS.map((m) => m.id);
    case 'anthropic':
      return anthropicModels(apiKey ?? '');
    case 'openai':
      return openaiModels(apiKey ?? '');
    case 'gemini':
      return geminiModels(apiKey ?? '');
  }
}

const numbersIn = (s: string) => (s.match(/\d[\d,.]*/g) ?? []).map((n) => n.replace(/[,.]$/, ''));
const quotesIn = (s: string) => s.match(/“[^”]+”|"[^"]+"/g) ?? [];

export interface PolishOutcome {
  lines: FixLine[];
  /** Ids whose wording changed. */
  changed: string[];
  /** Ids whose new wording was rejected, with why. The original wording is kept for these. */
  rejected: { id: string; reason: string }[];
}

/**
 * Applies new wording to the rules. Only `text` changes; basis, evidence and confidence are copied
 * from the original. A rewrite is rejected if it is empty, too long, or drops a number or a quote.
 */
export function applyPolish(lines: FixLine[], result: PolishResult): PolishOutcome {
  const proposed = new Map(result.rules.map((r) => [r.id, r.text.trim()]));
  const changed: string[] = [];
  const rejected: { id: string; reason: string }[] = [];
  const out = lines.map((line) => {
    const text = proposed.get(line.id);
    if (text === undefined) {
      rejected.push({ id: line.id, reason: 'The reply left this rule out.' });
      return line;
    }
    if (!text) {
      rejected.push({ id: line.id, reason: 'The new wording was empty.' });
      return line;
    }
    if (text.length > MAX_RULE_CHARS) {
      rejected.push({ id: line.id, reason: `The new wording was longer than ${MAX_RULE_CHARS} characters.` });
      return line;
    }
    const missingNumber = numbersIn(line.text).find((n) => !text.includes(n));
    if (missingNumber) {
      rejected.push({ id: line.id, reason: `The new wording dropped the number ${missingNumber}.` });
      return line;
    }
    const missingQuote = quotesIn(line.text).find((q) => !text.includes(q.slice(1, -1)));
    if (missingQuote) {
      rejected.push({ id: line.id, reason: `The new wording dropped ${missingQuote}.` });
      return line;
    }
    if (text !== line.text) changed.push(line.id);
    return { ...line, text };
  });
  for (const id of proposed.keys()) if (!lines.some((l) => l.id === id)) rejected.push({ id, reason: 'The reply added a rule that was not asked for; it was ignored.' });
  return { lines: out, changed, rejected };
}
