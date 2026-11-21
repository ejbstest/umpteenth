import type { Hit } from '@umpteenth/detect';
import type { NormalizedConversation, NormalizedMessage } from '@umpteenth/parsers';
import { fmt, type FixLine } from './types';

/**
 * The replay check: for each proposed rule, look again at every follow-up it is meant to stop and
 * at the reply that came just before it. Where the rule says something checkable (a word limit,
 * no em dashes, no Markdown), the reply is tested against it: a reply that breaks the rule is a
 * follow-up the rule would **likely** have prevented. Where the rule can't be checked against text
 * (voice, corrections, invented facts), the follow-up **possibly** would have been prevented.
 *
 * It is a heuristic estimate, not a measurement: an assistant may ignore a rule, and some follow-ups
 * have other causes. The UI says so.
 */
export interface ReplayEstimate {
  ruleId: string;
  /** Follow-ups of this rule's types: friction after the assistant had already replied. */
  followUps: number;
  /** Follow-ups whose preceding reply broke a checkable part of the rule. */
  likely: number;
  /** Follow-ups the rule may have prevented, but that can't be checked against the reply. */
  possible: number;
  /** Follow-ups whose preceding reply already followed the rule: the rule would not have helped. */
  unlikely: number;
  conversations: number;
  /** What the check looked for in the replies: "more than 120 words", "em dashes". Empty when nothing is checkable. */
  checked: string[];
  /** "Might have prevented 40 to 85 of 113 follow-ups." */
  text: string;
}

type Check = { what: string; breaks: (reply: string) => boolean };

const EM_DASH = /—|\s--\s/;
const EMOJI = /\p{Extended_Pictographic}/u;
const HYPE = /\b(delve|leverage|utili[sz]e|tapestry|elevate|unlock|seamless(?:ly)?|robust|game[- ]changer|cutting[- ]edge|revolutioni[sz]e|supercharge|empower)\b/i;
const CLOSING = /(^|\n)\s*(in summary|in conclusion|to summarize|to sum up|overall|in short)\b/i;
const MARKDOWN = /(^|\n)\s{0,3}(#{1,6}\s|[-*+]\s|\d+\.\s)|\*\*[^*]+\*\*/;
const LIST = /(^|\n)\s{0,3}([-*+]\s|\d+\.\s)/;
const TABLE = /(^|\n)\s*\|.+\|\s*(\n|$)/;
const words = (s: string) => s.split(/\s+/).filter(Boolean).length;

/** The checkable parts of a rule, read from its own wording. */
export function checksFor(rule: Pick<FixLine, 'text' | 'evidence'>): Check[] {
  const t = rule.text.toLowerCase();
  const types = rule.evidence.types;
  const out: Check[] = [];
  const limit = /(\d[\d,]*)\s+words or fewer/.exec(t);
  if (limit) {
    const n = Number(limit[1]!.replace(/,/g, ''));
    out.push({ what: `more than ${fmt(n)} words`, breaks: (r) => words(r) > n });
  }
  if (/no em dashes/.test(t)) out.push({ what: 'em dashes', breaks: (r) => EM_DASH.test(r) });
  if (/no emoji/.test(t)) out.push({ what: 'emoji', breaks: (r) => EMOJI.test(r) });
  if (/no exclamation/.test(t)) out.push({ what: 'exclamation marks', breaks: (r) => /!/.test(r) });
  if (/no closing summaries/.test(t)) out.push({ what: 'closing summaries', breaks: (r) => CLOSING.test(r.slice(-600)) });
  if (/no hype|no filler or hype|no “(delve|leverage|utili[sz]e|tapestry|elevate|unlock|seamless(?:ly)?|robust|game[- ]changer)”/.test(t)) out.push({ what: 'hype words', breaks: (r) => HYPE.test(r) });
  if (/without markdown/.test(t)) out.push({ what: 'Markdown formatting', breaks: (r) => MARKDOWN.test(r) });
  if (/use a short list when/.test(t) && !/without markdown/.test(t)) out.push({ what: 'long answers without a list', breaks: (r) => words(r) > 120 && !LIST.test(r) });
  if (/use a table when/.test(t)) out.push({ what: 'comparisons without a table', breaks: (r) => words(r) > 120 && !TABLE.test(r) && /\b(vs\.?|versus|compared|option)\b/i.test(r) });
  // A rule about tells with nothing specific listed still checks the common ones.
  if (types.includes('tells') && !out.length) out.push({ what: 'em dashes or hype words', breaks: (r) => EM_DASH.test(r) || HYPE.test(r) });
  return out;
}

/**
 * True when the checks cover the whole rule, so a reply that passes them already followed it.
 * Voice, filler, editing in place and when to use a list can't be fully read from a reply, so a
 * reply that passes the checks may still have been the reason you followed up.
 */
export function fullyCheckable(rule: Pick<FixLine, 'text' | 'evidence'>, checks: Check[]): boolean {
  if (!checks.length) return false;
  if (rule.evidence.types.some((t) => !['length', 'tells', 'format'].includes(t))) return false;
  return !/filler|write the way a person|in place|keep its format|use a short list|use a table/i.test(rule.text);
}

function previousReply(messages: NormalizedMessage[], userIndex: number): string | undefined {
  for (let i = userIndex - 1; i >= 0; i--) {
    const m = messages[i]!;
    if (m.role === 'assistant' && m.text.trim()) return m.text;
    if (m.role === 'user') return undefined;
  }
  return undefined;
}

export const orList = (xs: string[]) => (xs.length <= 1 ? (xs[0] ?? '') : `${xs.slice(0, -1).join(', ')} or ${xs.at(-1)}`);
const plural = (n: number, one: string, many = `${one}s`) => `${fmt(n)} ${n === 1 ? one : many}`;

/** The estimate in words. */
export function describeReplay(likely: number, possible: number, unlikely: number, checked: string[]): string {
  const total = likely + possible + unlikely;
  if (total === 0) return 'No follow-ups to replay: these came up in your first message, so the rule would save you typing them, not a turn.';
  if (likely + possible === 0) return `The replies before these ${plural(total, 'follow-up')} already followed the rule, so it probably would not have changed them.`;
  if (possible === 0) return `Might have prevented ${fmt(likely)} of ${plural(total, 'follow-up')}.`;
  if (likely === 0 && !checked.length) return `Might have prevented up to ${fmt(possible)} of ${plural(total, 'follow-up')}; the replies can’t be checked against this rule.`;
  if (likely === 0) return `Might have prevented up to ${fmt(possible)} of ${plural(total, 'follow-up')}; the replies before them had no ${orList(checked)}, so the rest of the rule would have to do it.`;
  return `Might have prevented ${fmt(likely)} to ${fmt(likely + possible)} of ${plural(total, 'follow-up')}.`;
}

export function replayCheck(rules: FixLine[], hits: Hit[], conversations: NormalizedConversation[]): ReplayEstimate[] {
  const convs = new Map(conversations.map((c) => [c.id, c]));
  return rules.map((rule) => {
    const checks = checksFor(rule);
    const complete = fullyCheckable(rule, checks);
    const types = new Set(rule.evidence.types);
    const followUps = hits.filter((h) => types.has(h.type) && h.followUp);
    let likely = 0;
    let possible = 0;
    let unlikely = 0;
    const touched = new Set<string>();
    for (const h of followUps) {
      touched.add(h.conversationId);
      const c = convs.get(h.conversationId);
      const at = h.messageId && c ? c.messages.findIndex((m) => m.id === h.messageId) : -1;
      const reply = c && at > 0 ? previousReply(c.messages, at) : undefined;
      if (!checks.length || reply === undefined) possible += h.count;
      else if (checks.some((k) => k.breaks(reply))) likely += h.count;
      else if (complete) unlikely += h.count;
      else possible += h.count;
    }
    const total = likely + possible + unlikely;
    const checked = checks.map((k) => k.what);
    const text = describeReplay(likely, possible, unlikely, checked);
    return { ruleId: rule.id, followUps: total, likely, possible, unlikely, conversations: touched.size, checked, text };
  });
}
