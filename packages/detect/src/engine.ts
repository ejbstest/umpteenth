import type { NormalizedConversation, NormalizedMessage } from '@umpteenth/parsers';
import { contentWords, jaccard, scannable } from './text';
import type { DetectorDef, FrictionTypeDef, Hit, RuleCondition, RulePack } from './types';

interface CompiledRule {
  id: string;
  re: RegExp;
  exclude?: RegExp;
  when?: RuleCondition;
}

export interface CompiledType {
  def: FrictionTypeDef;
  rules: CompiledRule[];
  detectors: DetectorDef[];
}

export interface CompiledRules {
  packs: { id: string; version: string }[];
  types: CompiledType[];
  byId: Map<string, CompiledType>;
}

export interface CompileOptions {
  /** Names you use for your own voice or persona, such as "Elijah" or "the Umpteenth voice". */
  personaNames?: string[];
}

function escapeRe(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function phraseRegex(phrases: string[]): RegExp | undefined {
  const parts = phrases
    .map((p) => p.trim().toLowerCase().replace(/[‘’]/g, "'"))
    .filter(Boolean)
    .sort((a, b) => b.length - a.length)
    .map((p) => escapeRe(p).replace(/\s+/g, '\\s+'));
  if (parts.length === 0) return undefined;
  return new RegExp(`(?<![\\p{L}\\p{N}])(?:${parts.join('|')})(?![\\p{L}\\p{N}])`, 'iu');
}

function personaPhrases(names: string[]): string[] {
  return names.flatMap((n) => [`as ${n}`, `like ${n}`, `${n}'s voice`, `${n}'s tone`, `${n}'s style`, `in ${n}'s words`]);
}

/** Compiles one or more rule packs. Later packs can add types; a type ID that repeats replaces the earlier one. */
export function compileRules(packs: RulePack[], opts: CompileOptions = {}): CompiledRules {
  const byId = new Map<string, CompiledType>();
  for (const pack of packs) {
    for (const def of pack.types) {
      const rules: CompiledRule[] = [];
      for (const r of def.rules) {
        let phrases = r.phrases ?? [];
        if (r.id.endsWith('.persona')) phrases = [...phrases, ...personaPhrases(opts.personaNames ?? [])];
        const sources: RegExp[] = [];
        const pr = phraseRegex(phrases);
        if (pr) sources.push(pr);
        if (r.regex) sources.push(new RegExp(r.regex, 'i'));
        for (const re of sources) {
          const c: CompiledRule = { id: r.id, re };
          if (r.exclude) c.exclude = new RegExp(r.exclude, 'i');
          if (r.when) c.when = r.when;
          rules.push(c);
        }
      }
      byId.set(def.id, { def, rules, detectors: def.detectors ?? [] });
    }
  }
  return { packs: packs.map((p) => ({ id: p.id, version: p.version })), types: [...byId.values()], byId };
}

interface UserTurn {
  m: NormalizedMessage;
  turn: number;
  text: string;
  words: number;
  afterQuestion: boolean;
}

function lastAssistantText(messages: NormalizedMessage[], before: number): string | undefined {
  for (let i = before - 1; i >= 0; i--) {
    const m = messages[i]!;
    if (m.role === 'user') return undefined;
    if (m.role === 'assistant' && m.text.trim()) return m.text;
  }
  return undefined;
}

function conditionHolds(when: RuleCondition | undefined, u: UserTurn): boolean {
  if (!when) return true;
  if (when.followUp === true && u.turn === 0) return false;
  if (when.followUp === false && u.turn > 0) return false;
  if (when.minWords !== undefined && u.words < when.minWords) return false;
  if (when.maxWords !== undefined && u.words > when.maxWords) return false;
  if (when.afterAssistantQuestion && !u.afterQuestion) return false;
  return true;
}

/**
 * Finds friction in one conversation. Only user messages are read for matches; assistant
 * replies are used only to know whether a question was asked.
 */
export function detectConversation(conv: NormalizedConversation, rules: CompiledRules): Hit[] {
  const hits: Hit[] = [];
  const n = Math.max(1, conv.messages.length - 1);
  const users: UserTurn[] = [];
  conv.messages.forEach((m, i) => {
    if (m.role !== 'user') return;
    const { text, words } = scannable(m);
    const prev = lastAssistantText(conv.messages, i);
    users.push({ m, turn: users.length, text, words, afterQuestion: !!prev && prev.slice(-400).includes('?') });
  });

  const hitAt = (type: string, ruleId: string, u: UserTurn, match?: string): Hit => {
    const h: Hit = { type, ruleId, conversationId: conv.id, messageId: u.m.id, messageIndex: u.m.index, userTurn: u.turn, followUp: u.turn > 0, position: u.m.index / n, count: 1 };
    if (u.m.createdAt ?? conv.createdAt) h.at = u.m.createdAt ?? conv.createdAt;
    if (match) h.match = match;
    return h;
  };

  const seen = new Set<string>(); // `${type}:${messageId}`

  // 1. Phrase and pattern rules.
  for (const u of users) {
    if (!u.text) continue;
    for (const t of rules.types) {
      for (const r of t.rules) {
        if (!conditionHolds(r.when, u)) continue;
        const m = r.re.exec(u.text);
        if (!m) continue;
        if (r.exclude?.test(u.text)) continue;
        const key = `${t.def.id}:${u.m.id}`;
        if (seen.has(key)) break;
        seen.add(key);
        hits.push(hitAt(t.def.id, r.id, u, m[0].trim()));
        break;
      }
    }
  }

  // 2. Structural detectors.
  for (const t of rules.types) {
    for (const d of t.detectors) {
      if (d.kind === 'repeat') {
        const minSim = d.minSimilarity ?? 0.7;
        const minWords = d.minWords ?? 5;
        const sets = users.map((u) => new Set(contentWords(u.text)));
        for (let i = 1; i < users.length; i++) {
          const u = users[i]!;
          if (u.words < minWords || sets[i]!.size < 3) continue;
          for (let j = 0; j < i; j++) {
            if (jaccard(sets[i]!, sets[j]!) >= minSim) {
              const key = `${t.def.id}:${u.m.id}`;
              if (!seen.has(key)) {
                seen.add(key);
                hits.push(hitAt(t.def.id, `${t.def.id}.repeat`, u));
              }
              break;
            }
          }
        }
      } else if (d.kind === 'branches') {
        const events = (conv.regenerations ?? 0) + (conv.edits ?? 0);
        if (events > 0) {
          const h: Hit = { type: t.def.id, ruleId: `${t.def.id}.branches`, conversationId: conv.id, followUp: true, position: 1, count: events };
          const at = conv.updatedAt ?? conv.createdAt;
          if (at) h.at = at;
          hits.push(h);
        }
      }
    }
  }

  // 3. Abandonment, which depends on the hits above.
  for (const t of rules.types) {
    for (const d of t.detectors) {
      if (d.kind !== 'abandonment') continue;
      const last = users[users.length - 1];
      if (!last || last.turn === 0) continue;
      const after = conv.messages.slice(last.m.index + 1).filter((m) => m.role === 'assistant' && m.text.trim()).length;
      if (after > (d.maxRepliesAfter ?? 1)) continue;
      if (d.ack && new RegExp(d.ack, 'i').test(last.text)) continue;
      const families = new Set(d.families ?? ['correction']);
      const trigger = hits.find((h) => h.messageId === last.m.id && families.has(rules.byId.get(h.type)?.def.family ?? ''));
      if (!trigger) continue;
      hits.push(hitAt(t.def.id, `${t.def.id}.after-${trigger.type}`, last));
    }
  }
  return hits;
}

export function detectAll(conversations: NormalizedConversation[], rules: CompiledRules, onProgress?: (done: number, total: number) => void): Hit[] {
  const out: Hit[] = [];
  const step = Math.max(1, Math.floor(conversations.length / 100));
  conversations.forEach((c, i) => {
    for (const h of detectConversation(c, rules)) out.push(h);
    if (onProgress && (i % step === 0 || i === conversations.length - 1)) onProgress(i + 1, conversations.length);
  });
  return out;
}
