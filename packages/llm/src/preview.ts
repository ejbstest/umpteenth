import type { FixLine } from '@umpteenth/fixes';
import { redactText, type RedactOptions } from '@umpteenth/parsers';
import { PROVIDERS, type Confirmation, type PolishLine, type ProviderId, type SendPreview } from './types';

export const MAX_RULE_CHARS = 300;

export const POLISH_INSTRUCTIONS = [
  'You edit instructions that a person will paste into an AI assistant.',
  'Rewrite each rule so it reads clearly and naturally, in the first person, as an instruction to the assistant.',
  'Keep the meaning. Keep every number and every quoted word exactly. Do not add or remove rules.',
  `Keep each rule under ${MAX_RULE_CHARS} characters. Use plain words, no hype, no em dashes.`,
  'The examples show how the person writes; match their tone. Do not copy the examples into the rules.',
  'Return JSON: {"rules": [{"id": "...", "text": "..."}]} with the same ids, in the same order.',
].join('\n');

/** Redacts text and counts what was removed, by type, for the preview. */
export function redactCounting(redact?: RedactOptions): { clean: (s: string) => string; redacted: Record<string, number> } {
  const redacted: Record<string, number> = {};
  const clean = (s: string) => {
    let out = s;
    // Count what each redaction removes, per type, by redacting one type at a time.
    for (const type of ['api_key', 'email', 'card', 'phone', 'name'] as const) {
      const once = redactText(out, { ...redact, types: [type] });
      const n = (once.match(/\[[A-Z]+_\d+\]/g)?.length ?? 0) - (out.match(/\[[A-Z]+_\d+\]/g)?.length ?? 0);
      if (n > 0) redacted[type] = (redacted[type] ?? 0) + n;
      out = once;
    }
    return out;
  };
  return { clean, redacted };
}

let counter = 0;
export function newId(): string {
  const rand = typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : `${Date.now()}-${Math.random()}`;
  return `preview-${++counter}-${rand}`;
}

/**
 * Builds exactly what would be sent, after redaction. Nothing is sent until you confirm this
 * preview. Only rule wording and up to `maxSnippets` short examples of your own words are included.
 */
export function buildPreview(
  provider: ProviderId,
  model: string,
  lines: FixLine[],
  examples: string[],
  opts: { redact?: RedactOptions; maxSnippets?: number } = {},
): SendPreview {
  const { clean, redacted } = redactCounting(opts.redact);
  const polishLines: PolishLine[] = lines.map((l) => ({ id: l.id, text: clean(l.text) }));
  const snippets = examples
    .filter((e) => e.length <= 240)
    .slice(0, opts.maxSnippets ?? 3)
    .map(clean);
  const userMessage = JSON.stringify({ rules: polishLines, examples_of_how_i_write: snippets }, null, 2);
  const info = PROVIDERS[provider];
  return {
    id: newId(),
    provider,
    model,
    destination: info.destination,
    instructions: POLISH_INSTRUCTIONS,
    lines: polishLines,
    snippets,
    userMessage,
    redacted,
    bytes: new TextEncoder().encode(POLISH_INSTRUCTIONS + userMessage).length,
  };
}

const confirmed = new WeakSet<Confirmation>();
const used = new Set<string>();

/** Call only from the Send button on the preview. Returns the proof `send` requires. */
export function confirmSend(preview: { id: string }): Confirmation {
  const c: Confirmation = Object.freeze({ previewId: preview.id, at: new Date().toISOString() });
  confirmed.add(c);
  return c;
}

/** Throws unless `confirmation` came from `confirmSend` for this exact preview and has not been used. */
export function assertConfirmed(preview: { id: string }, confirmation: Confirmation | undefined): void {
  if (!confirmation || !confirmed.has(confirmation) || confirmation.previewId !== preview.id) {
    throw new Error('Nothing was sent. Review what will be sent, then press Send.');
  }
  if (used.has(preview.id)) throw new Error('This preview was already sent. Make a new preview to send again.');
  used.add(preview.id);
}
