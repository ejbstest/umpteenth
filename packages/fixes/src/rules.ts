import type { AuditReport, FrictionSummary } from '@umpteenth/analyze';
import type { Hit } from '@umpteenth/detect';
import { confidenceOf, fmt, plural, type Evidence, type FixLine } from './types';
import type { VoiceProfile } from './voice';

const WORD_NUMBERS: Record<string, number> = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, 'a couple of': 2, 'a few': 3 };
const NUMBER_WORDS = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'];

export function evidenceFor(hits: Hit[], summary: Pick<FrictionSummary, 'count' | 'followUps' | 'conversations'>, types: string[]): Evidence {
  const dated = hits.filter((h) => h.at).sort((a, b) => a.at!.localeCompare(b.at!));
  const refs = [...hits]
    .filter((h) => h.messageId)
    .sort((a, b) => (b.at ?? '').localeCompare(a.at ?? ''))
    .slice(0, 10)
    .map((h) => ({ conversationId: h.conversationId, messageId: h.messageId! }));
  const e: Evidence = { types, requests: summary.count, followUps: summary.followUps, conversations: summary.conversations, refs };
  if (dated[0]) e.first = dated[0].at!;
  if (dated.length) e.last = dated[dated.length - 1]!.at!;
  return e;
}

function mostCommon<T>(xs: T[]): T | undefined {
  const m = new Map<T, number>();
  for (const x of xs) m.set(x, (m.get(x) ?? 0) + 1);
  return [...m].sort((a, b) => b[1] - a[1])[0]?.[0];
}

function median(xs: number[]): number | undefined {
  if (!xs.length) return undefined;
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.floor(s.length / 2)];
}

/** "Based on 195 requests, 113 of them follow-ups". */
function basisOf(s: FrictionSummary, style: 'followups' | 'conversations' = 'conversations'): string {
  if (style === 'followups') return `Based on ${plural(s.count, 'request')}, ${fmt(s.followUps)} of them follow-ups`;
  if (s.followUps === s.count) return `Based on ${plural(s.count, 'follow-up')} in ${plural(s.conversations, 'conversation')}`;
  return `Based on ${plural(s.count, 'request')} in ${plural(s.conversations, 'conversation')}`;
}

export interface RuleContext {
  report: AuditReport;
  voice?: VoiceProfile;
  /** Leave out types with fewer events than this. Defaults to 3. */
  minCount?: number;
}

type Builder = (s: FrictionSummary, hits: Hit[], ctx: RuleContext) => { text: string; basis?: string } | undefined;

const BUILDERS: Record<string, Builder> = {
  voice: (s, _hits, { voice }) => {
    const parts: string[] = [];
    if (voice && voice.messages >= 10) {
      parts.push(voice.medianSentenceWords <= 12 ? 'short declarative sentences' : 'plain sentences of about ' + voice.medianSentenceWords + ' words');
      parts.push('plain verbs', 'first person');
    } else parts.push('plain sentences', 'first person');
    const nos: string[] = ['No hype words'];
    if (voice && voice.rates.question < 0.1) nos.push('no rhetorical questions');
    if (voice && voice.rates.emDash < 0.01) nos.push('no em dashes');
    return { text: `Write as me: ${parts.join(', ')}. ${nos.join(', ')}.`, basis: basisOf(s, 'followups') };
  },
  length: (s, hits) => {
    const words: number[] = [];
    const sentences: number[] = [];
    for (const h of hits) {
      const m = (h.match ?? '').toLowerCase();
      const w = /(\d+)\s*words/.exec(m);
      if (w) words.push(Number(w[1]));
      const sm = /(\d+|one|two|three|four|five|six|seven|eight|nine|ten|a couple of|a few)\s+sentences?/.exec(m);
      if (sm) sentences.push(/^\d+$/.test(sm[1]!) ? Number(sm[1]) : WORD_NUMBERS[sm[1]!]!);
    }
    const target = median(words) ?? 120;
    const brief = mostCommon(sentences) ?? 3;
    return { text: `Default to ${fmt(target)} words or fewer. “Brief” means ${NUMBER_WORDS[brief] ?? brief} sentence${brief === 1 ? '' : 's'}. Never pad an answer to sound complete.` };
  },
  handoff: () => ({ text: 'At the end of a long session, offer a handoff: objective, facts with dates, decisions, what is left, next action.' }),
  tells: (_s, hits) => {
    const items = new Set<string>();
    for (const h of hits) {
      const m = (h.match ?? '').toLowerCase();
      if (/dash/.test(m)) items.add('no em dashes');
      if (/emoji/.test(m)) items.add('no emoji');
      if (/summary|conclusion|recap|wrap/.test(m)) items.add('no closing summaries');
      if (/exclamation/.test(m)) items.add('no exclamation marks');
      if (/fluff|filler|hype|buzzword|marketing|jargon|preamble/.test(m)) items.add('no filler or hype');
      const word = /(delve|leverage|utili[sz]e|tapestry|elevate|unlock|seamless(?:ly)?|robust|game[- ]changer)/.exec(m);
      if (word) items.add(`no “${word[1]}”`);
    }
    const list = [...items].slice(0, 5);
    return { text: list.length ? `Avoid the tells of AI writing: ${list.join(', ')}.` : 'Avoid the tells of AI writing. Write the way a person would, without filler.' };
  },
  format: (_s, hits) => {
    const kinds = hits.map((h) => {
      const r = h.ruleId;
      const m = (h.match ?? '').toLowerCase();
      if (/in-place|not-new|same-format|keep-structure/.test(r)) return 'in-place';
      if (/table|spreadsheet|columns/.test(m)) return 'table';
      if (/bullet|list|checklist/.test(m)) return 'bullets';
      if (/markdown|plain text|headings|bold/.test(m)) return 'plain';
      return 'in-place';
    });
    const counts = new Map<string, number>();
    for (const k of kinds) counts.set(k, (counts.get(k) ?? 0) + 1);
    const ranked = [...counts].sort((a, b) => b[1] - a[1]).map(([k]) => k);
    // With no matched wording to go on (a team report, or only structural hits), editing in place is the safest default.
    if (!ranked.length) ranked.push('in-place');
    const sentences: Record<string, string> = {
      'in-place': 'When I share an existing file, edit it in place and keep its format. Ask before changing the structure.',
      table: 'Use a table when comparing options or listing items with details.',
      bullets: 'Use a short list when there are three or more items.',
      plain: 'Reply in plain text without Markdown formatting unless I ask for it.',
    };
    return { text: ranked.slice(0, 2).map((k) => sentences[k]).join(' ') };
  },
  correction: () => ({ text: 'When I correct something, use the corrected version for the rest of the conversation, and fix anything earlier that depended on it.' }),
  invented: () => ({ text: 'If you are not sure a fact, quote, number or source is real, say so. Never invent sources, links or function names.' }),
  over_asking: (s) => ({
    text: 'Make routine choices yourself (format, wording, which option) and say what you chose. Ask only before changing numbers or commitments that go to other people.',
    basis: `Based on ${plural(s.count, 'time')} you told the assistant to decide, in ${plural(s.conversations, 'conversation')}`,
  }),
  regeneration: (s) => ({
    text: 'When my request could go more than one way, give two short options and name your pick instead of one long answer.',
    basis: `Based on ${plural(s.count, 'regeneration or edit', 'regenerations and edits')} in ${plural(s.conversations, 'conversation')}`,
  }),
};

/** One instruction per friction type you hit often enough, strongest first. Abandonment has no rule of its own. */
export function frictionRules(ctx: RuleContext): FixLine[] {
  const { report } = ctx;
  const min = ctx.minCount ?? 3;
  const hitsByType = new Map<string, Hit[]>();
  for (const h of report.hits) {
    const list = hitsByType.get(h.type) ?? [];
    list.push(h);
    hitsByType.set(h.type, list);
  }
  const lines: FixLine[] = [];
  for (const s of [...report.types].sort((a, b) => b.count - a.count)) {
    if (s.count < min || s.id === 'abandonment') continue;
    const hits = hitsByType.get(s.id) ?? [];
    let built: { text: string; basis?: string } | undefined;
    const builder = BUILDERS[s.id];
    if (builder) built = builder(s, hits, ctx);
    else if (s.examples.length) {
      // A type you named yourself: repeat what you keep asking for, in your words.
      const quotes = s.examples.slice(0, 2).map((e) => `“${e.text.replace(/[.!]+$/, '')}”`);
      built = { text: `${s.label}: follow what I keep asking for, such as ${quotes.join(' and ')}.` };
    }
    if (!built || !built.text.trim()) continue;
    lines.push({
      id: `rule.${s.id}`,
      text: built.text,
      basis: built.basis ?? basisOf(s),
      evidence: evidenceFor(hits, s, [s.id]),
      confidence: confidenceOf(s.count, s.conversations),
    });
  }
  return lines;
}
