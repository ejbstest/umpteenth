import type { Block, NormalizedConversation, NormalizedMessage } from './types';
import { joinText } from './util';

export type RedactionType = 'email' | 'phone' | 'api_key' | 'card' | 'name';

export interface RedactOptions {
  /** Names to remove, matched whole-word and case-insensitively. */
  names?: string[];
  /** Which kinds to redact. Defaults to all. */
  types?: RedactionType[];
  /**
   * Return a placeholder → original map so redaction can be reversed locally.
   * Off by default, because the map holds exactly what was removed.
   */
  keepMap?: boolean;
}

export interface RedactionReport {
  total: number;
  byType: Record<RedactionType, number>;
  /** Distinct values removed, by type. */
  distinct: Record<RedactionType, number>;
  conversationsAffected: number;
  messagesAffected: number;
  map?: Record<string, string>;
}

const LABEL: Record<RedactionType, string> = { email: 'EMAIL', phone: 'PHONE', api_key: 'KEY', card: 'CARD', name: 'NAME' };

// Common secret formats. Ordered from most to least specific.
const KEY_PATTERNS: RegExp[] = [
  /\bsk-ant-[A-Za-z0-9_-]{20,}/g, // Anthropic
  /\bsk-(?:proj-|svcacct-|admin-)?[A-Za-z0-9_-]{20,}/g, // OpenAI
  /\b(?:sk|pk|rk)_(?:live|test)_[A-Za-z0-9]{16,}/g, // Stripe
  /\bAKIA[0-9A-Z]{16}\b/g, // AWS access key ID
  /\bgh[pousr]_[A-Za-z0-9]{36,}\b/g, // GitHub tokens
  /\bgithub_pat_[A-Za-z0-9_]{22,}/g, // GitHub fine-grained tokens
  /\bglpat-[A-Za-z0-9_-]{20,}/g, // GitLab
  /\bxox[abposr]-[A-Za-z0-9-]{10,}/g, // Slack
  /\bAIza[0-9A-Za-z_-]{35}\b/g, // Google API key
  /\bhf_[A-Za-z0-9]{30,}\b/g, // Hugging Face
  /\beyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/g, // JWT
  /-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]+?-----END [A-Z ]*PRIVATE KEY-----/g,
  /(?<=\bBearer\s)[A-Za-z0-9._~+/-]{20,}=*/g,
];

const EMAIL = /[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}/g;
// 13–19 digits, optionally grouped by spaces or dashes. Confirmed with the Luhn check.
const CARD = /(?<![\d-])\d(?:[ -]?\d){12,18}(?![\d-])/g;
// North American numbers, and international numbers that start with +.
const PHONE = [/(?<![\w+])(?:\+?1[\s.-]?)?(?:\(\d{3}\)\s?|\d{3}[\s.-])\d{3}[\s.-]\d{4}(?!\w)/g, /(?<![\w+])\+\d{1,3}(?:[\s.-]?\(?\d{1,4}\)?){2,5}(?!\w)/g];

function luhn(digits: string): boolean {
  let sum = 0;
  let double = false;
  for (let i = digits.length - 1; i >= 0; i--) {
    let d = digits.charCodeAt(i) - 48;
    if (double) {
      d *= 2;
      if (d > 9) d -= 9;
    }
    sum += d;
    double = !double;
  }
  return sum % 10 === 0;
}

function escapeRe(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

class Redactor {
  readonly byType: Record<RedactionType, number> = { email: 0, phone: 0, api_key: 0, card: 0, name: 0 };
  private placeholders = new Map<string, string>(); // type:value → placeholder
  private counters: Record<RedactionType, number> = { email: 0, phone: 0, api_key: 0, card: 0, name: 0 };
  readonly map = new Map<string, string>();
  private readonly enabled: Set<RedactionType>;
  private readonly nameRe?: RegExp;

  constructor(opts: RedactOptions) {
    this.enabled = new Set(opts.types ?? ['email', 'phone', 'api_key', 'card', 'name']);
    const names = (opts.names ?? []).map((n) => n.trim()).filter((n) => n.length > 1);
    if (names.length > 0 && this.enabled.has('name')) {
      names.sort((a, b) => b.length - a.length);
      this.nameRe = new RegExp(`(?<![\\p{L}\\p{N}_])(?:${names.map(escapeRe).join('|')})(?![\\p{L}\\p{N}_])`, 'giu');
    }
  }

  private placeholder(type: RedactionType, value: string): string {
    const key = `${type}:${type === 'name' || type === 'email' ? value.toLowerCase() : value}`;
    let p = this.placeholders.get(key);
    if (!p) {
      p = `[${LABEL[type]}_${++this.counters[type]}]`;
      this.placeholders.set(key, p);
      this.map.set(p, value);
    }
    this.byType[type]++;
    return p;
  }

  text(s: string): string {
    if (!s) return s;
    let out = s;
    if (this.enabled.has('api_key')) for (const re of KEY_PATTERNS) out = out.replace(re, (m) => this.placeholder('api_key', m));
    if (this.enabled.has('email')) out = out.replace(EMAIL, (m) => this.placeholder('email', m));
    if (this.enabled.has('card')) {
      out = out.replace(CARD, (m) => {
        const digits = m.replace(/\D/g, '');
        return digits.length >= 13 && digits.length <= 19 && luhn(digits) ? this.placeholder('card', m) : m;
      });
    }
    if (this.enabled.has('phone')) {
      for (const re of PHONE) {
        out = out.replace(re, (m) => {
          const n = m.replace(/\D/g, '').length;
          return n >= 10 && n <= 15 ? this.placeholder('phone', m) : m;
        });
      }
    }
    if (this.nameRe) out = out.replace(this.nameRe, (m) => this.placeholder('name', m));
    return out;
  }

  value(v: unknown): unknown {
    if (typeof v === 'string') return this.text(v);
    if (Array.isArray(v)) return v.map((x) => this.value(x));
    if (v && typeof v === 'object') {
      const out: Record<string, unknown> = {};
      for (const [k, x] of Object.entries(v)) out[k] = this.value(x);
      return out;
    }
    return v;
  }

  block(b: Block): Block {
    switch (b.type) {
      case 'text':
        return { ...b, text: this.text(b.text) };
      case 'code':
        return { ...b, code: this.text(b.code) };
      case 'thinking':
        return { ...b, text: this.text(b.text) };
      case 'tool_call':
        return { ...b, input: this.value(b.input) };
      case 'tool_result':
        return { ...b, output: this.text(b.output) };
      case 'citation':
        return b.title === undefined ? { ...b, url: this.text(b.url) } : { ...b, url: this.text(b.url), title: this.text(b.title) };
      case 'file_ref':
        return { ...b, name: this.text(b.name) };
      case 'image_ref':
        return b.name === undefined ? b : { ...b, name: this.text(b.name) };
    }
  }
}

/**
 * Removes emails, phone numbers, API keys and tokens, card numbers, and listed names from
 * every text field. The same value always gets the same placeholder, such as [EMAIL_1].
 * Returns new objects; the input is not changed.
 */
export function redact(conversations: NormalizedConversation[], opts: RedactOptions = {}): { conversations: NormalizedConversation[]; report: RedactionReport } {
  const r = new Redactor(opts);
  let conversationsAffected = 0;
  let messagesAffected = 0;
  const out = conversations.map((c) => {
    const before = total(r.byType);
    const title = r.text(c.title);
    const messages: NormalizedMessage[] = c.messages.map((m) => {
      const mBefore = total(r.byType);
      const blocks = m.blocks.map((b) => r.block(b));
      if (total(r.byType) > mBefore) messagesAffected++;
      return { ...m, blocks, text: joinText(blocks) };
    });
    if (total(r.byType) > before) conversationsAffected++;
    const next: NormalizedConversation = { ...c, title, messages };
    if (c.project) next.project = r.text(c.project);
    if (c.entities) {
      next.entities = { urls: c.entities.urls.map((u) => r.text(u)), files: c.entities.files.map((f) => r.text(f)), languages: c.entities.languages };
    }
    return next;
  });
  const distinct: Record<RedactionType, number> = { email: 0, phone: 0, api_key: 0, card: 0, name: 0 };
  for (const p of r.map.keys()) {
    const t = (Object.keys(LABEL) as RedactionType[]).find((k) => p.startsWith(`[${LABEL[k]}_`));
    if (t) distinct[t]++;
  }
  const report: RedactionReport = { total: total(r.byType), byType: { ...r.byType }, distinct, conversationsAffected, messagesAffected };
  if (opts.keepMap) report.map = Object.fromEntries(r.map);
  return { conversations: out, report };
}

/** Redacts a single string, for previews of text about to be sent to a provider. */
export function redactText(text: string, opts: RedactOptions = {}): string {
  return new Redactor(opts).text(text);
}

function total(byType: Record<RedactionType, number>): number {
  return byType.email + byType.phone + byType.api_key + byType.card + byType.name;
}
