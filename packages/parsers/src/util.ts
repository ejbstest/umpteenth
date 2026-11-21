import type { Block, NormalizedConversation, NormalizedMessage, Role } from './types';

export type Json = null | boolean | number | string | Json[] | { [k: string]: Json };
export type JsonObject = { [k: string]: Json | undefined };

export function isObject(v: unknown): v is JsonObject {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

export function str(v: unknown): string | undefined {
  return typeof v === 'string' ? v : undefined;
}

/** Epoch seconds, epoch milliseconds or an ISO-like string → ISO 8601 (UTC), or undefined. */
export function toIso(v: unknown): string | undefined {
  if (typeof v === 'number' && Number.isFinite(v) && v > 0) {
    const ms = v < 1e11 ? v * 1000 : v;
    const d = new Date(ms);
    return Number.isNaN(d.getTime()) ? undefined : d.toISOString();
  }
  if (typeof v === 'string' && v.trim()) {
    const d = new Date(v);
    return Number.isNaN(d.getTime()) ? undefined : d.toISOString();
  }
  return undefined;
}

export function monthKey(iso: string | undefined): string | undefined {
  return iso ? iso.slice(0, 7) : undefined;
}

const FENCE = /^(`{3,}|~{3,})[ \t]*([\w+#.-]*)[^\n]*\n([\s\S]*?)\n?\1[ \t]*$/gm;

/**
 * Splits Markdown text into text and fenced-code blocks, so detectors can ignore code and
 * the entities pass can see code languages.
 */
export function splitFenced(text: string): Block[] {
  if (!text.includes('```') && !text.includes('~~~')) return text.trim() ? [{ type: 'text', text }] : [];
  const blocks: Block[] = [];
  let last = 0;
  FENCE.lastIndex = 0;
  for (let m = FENCE.exec(text); m; m = FENCE.exec(text)) {
    const before = text.slice(last, m.index);
    if (before.trim()) blocks.push({ type: 'text', text: before.replace(/\n+$/, '') });
    const language = m[2] ? m[2].toLowerCase() : undefined;
    blocks.push(language ? { type: 'code', language, code: m[3] ?? '' } : { type: 'code', code: m[3] ?? '' });
    last = m.index + m[0].length;
  }
  const after = text.slice(last);
  if (after.trim()) blocks.push({ type: 'text', text: after.replace(/^\n+/, '') });
  return blocks;
}

export function joinText(blocks: Block[]): string {
  const parts: string[] = [];
  for (const b of blocks) {
    if (b.type === 'text') parts.push(b.text);
    else if (b.type === 'code') parts.push(b.code);
  }
  return parts.join('\n\n');
}

export function makeMessage(m: Omit<NormalizedMessage, 'text'>): NormalizedMessage {
  const out: NormalizedMessage = { ...m, text: joinText(m.blocks) };
  // Drop undefined keys so snapshots and JSONL stay compact.
  for (const k of Object.keys(out) as (keyof NormalizedMessage)[]) if (out[k] === undefined) delete out[k];
  return out;
}

export function normalizeRole(v: unknown): Role | undefined {
  if (typeof v !== 'string') return undefined;
  switch (v.toLowerCase()) {
    case 'user':
    case 'human':
      return 'user';
    case 'assistant':
    case 'ai':
    case 'model':
    case 'bot':
      return 'assistant';
    case 'system':
    case 'developer':
      return 'system';
    case 'tool':
    case 'function':
      return 'tool';
    default:
      return undefined;
  }
}

const URL_RE = /\bhttps?:\/\/[^\s<>"'`)\]]+/g;

export function extractEntities(messages: NormalizedMessage[]): NonNullable<NormalizedConversation['entities']> {
  const urls = new Set<string>();
  const files = new Set<string>();
  const languages = new Set<string>();
  for (const m of messages) {
    for (const b of m.blocks) {
      if (b.type === 'citation') urls.add(b.url);
      else if (b.type === 'code' && b.language) languages.add(b.language);
      else if ((b.type === 'file_ref' || b.type === 'image_ref') && b.name) files.add(b.name);
      if (b.type === 'text') for (const u of b.text.match(URL_RE) ?? []) urls.add(u.replace(/[.,;:!?]+$/, ''));
    }
  }
  return { urls: [...urls], files: [...files], languages: [...languages] };
}

export function finishConversation(c: NormalizedConversation): NormalizedConversation {
  c.messages.forEach((m, i) => (m.index = i));
  c.entities = extractEntities(c.messages);
  for (const k of Object.keys(c) as (keyof NormalizedConversation)[]) if (c[k] === undefined) delete c[k];
  return c;
}

export function titleFrom(text: string | undefined, fallback = 'Untitled'): string {
  const t = (text ?? '').replace(/\s+/g, ' ').trim();
  if (!t) return fallback;
  return t.length > 80 ? `${t.slice(0, 77).trimEnd()}…` : t;
}

export function basename(path: string | undefined): string | undefined {
  if (!path) return undefined;
  const parts = path.split(/[\\/]/).filter(Boolean);
  return parts[parts.length - 1];
}

/** Collects repeated warnings as "N × message" instead of one line each. */
export class WarningCounter {
  private counts = new Map<string, number>();
  add(message: string, n = 1): void {
    this.counts.set(message, (this.counts.get(message) ?? 0) + n);
  }
  list(): string[] {
    return [...this.counts].map(([m, n]) => (n > 1 ? `${m} (${n} times)` : m));
  }
  get size(): number {
    return this.counts.size;
  }
}
