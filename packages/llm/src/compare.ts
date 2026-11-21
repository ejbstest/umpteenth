import type { RedactOptions } from '@umpteenth/parsers';
import type { SendOptions } from './polish';
import { assertConfirmed, newId, redactCounting } from './preview';
import { anthropicChat } from './providers/anthropic';
import { geminiChat } from './providers/gemini';
import { openaiChat } from './providers/openai';
import { webllmChat } from './providers/webllm';
import { PROVIDERS, type Confirmation, type LlmSettings, type ProviderId } from './types';

/**
 * Before and after: one of your past prompts, sent twice with your own key, once as it was and once
 * with your new instructions as the system prompt. Like wording polish, it goes through a preview:
 * nothing is sent until you press Send on it, and a confirmation works once.
 */

export const MAX_PROMPT_CHARS = 4000;

export interface CompareRequest {
  key: 'without' | 'with';
  label: string;
  /** The system prompt: your instructions, or nothing. */
  system?: string;
  user: string;
}

export interface ComparePreview {
  id: string;
  provider: ProviderId;
  model: string;
  destination: string;
  /** Your prompt, after redaction. */
  prompt: string;
  /** Your instructions, after redaction. */
  instructions: string;
  /** Exactly the two requests that will be sent. */
  requests: [CompareRequest, CompareRequest];
  redacted: Record<string, number>;
  bytes: number;
}

export interface CompareResult {
  without: string;
  with: string;
}

export function buildComparePreview(provider: ProviderId, model: string, prompt: string, instructions: string, opts: { redact?: RedactOptions } = {}): ComparePreview {
  if (!prompt.trim()) throw new Error('Choose a prompt to try.');
  if (prompt.length > MAX_PROMPT_CHARS) throw new Error(`That prompt is longer than ${MAX_PROMPT_CHARS.toLocaleString('en-US')} characters. Choose a shorter one.`);
  const { clean, redacted } = redactCounting(opts.redact);
  const p = clean(prompt.trim());
  const i = clean(instructions.trim());
  const requests: [CompareRequest, CompareRequest] = [
    { key: 'without', label: 'Without your instructions', user: p },
    { key: 'with', label: 'With your instructions', system: i, user: p },
  ];
  return {
    id: newId(),
    provider,
    model,
    destination: PROVIDERS[provider].destination,
    prompt: p,
    instructions: i,
    requests,
    redacted,
    bytes: new TextEncoder().encode(p + p + i).length,
  };
}

async function one(preview: ComparePreview, r: CompareRequest, opts: SendOptions): Promise<string> {
  switch (preview.provider) {
    case 'webllm':
      return webllmChat(preview.model, r.system, r.user, opts.onLocalProgress);
    case 'anthropic':
      return anthropicChat(preview.model, r.system, r.user, opts.apiKey!, opts.baseURL ? { baseURL: opts.baseURL } : {});
    case 'openai':
      return openaiChat(preview.model, r.system, r.user, opts.apiKey!, opts.baseURL ? { base: opts.baseURL } : {});
    case 'gemini':
      return geminiChat(preview.model, r.system, r.user, opts.apiKey!, opts.baseURL ? { base: opts.baseURL } : {});
  }
}

/** Sends both requests of a confirmed preview. Throws before any network activity otherwise. */
export async function sendCompare(settings: LlmSettings, preview: ComparePreview, confirmation: Confirmation | undefined, opts: SendOptions = {}): Promise<CompareResult> {
  if (!settings.enabled) throw new Error('Sending to an AI provider is off. Turn it on in Settings to use it.');
  if (settings.provider !== preview.provider) throw new Error('The provider changed after this preview was made. Make a new preview.');
  if (PROVIDERS[preview.provider].needsKey && !opts.apiKey) throw new Error('Unlock your key first.');
  assertConfirmed(preview, confirmation);
  const [without, withRules] = preview.provider === 'webllm' ? [await one(preview, preview.requests[0], opts), await one(preview, preview.requests[1], opts)] : await Promise.all(preview.requests.map((r) => one(preview, r, opts)));
  return { without: without ?? '', with: withRules ?? '' };
}
