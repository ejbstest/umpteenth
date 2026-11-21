import type { Glyph, Hit } from '@afterword/detect';
import { monthRange, tokens } from './text';
import { describeTrend } from './trend';
import type { AuditReport, FrictionSummary, TimelineTick, UsageProfile } from './types';

/**
 * Team audit. Each person exports an aggregate of their own audit: counts, months, short phrases
 * that several of their messages shared, and one dated line per conversation for the Signature.
 * No message text, no titles, no project names, no conversation ids. A lead merges several
 * aggregates into a team report in the browser.
 *
 * `validateAggregate` rebuilds every file from the fields it knows and rejects anything that does
 * not look like counts, so a merged report can only ever contain what this format allows.
 */

export const AGGREGATE_FORMAT = 'afterword-team-aggregate';

export interface AggregateType {
  id: string;
  label: string;
  short: string;
  shareLabel?: string;
  headline?: string;
  color: string;
  darkColor?: string;
  glyph: Glyph;
  count: number;
  messages: number;
  conversations: number;
  followUps: number;
  extraTurns: number;
  perMonth: Record<string, number>;
  /** Phrases of one to three words that at least `MIN_NGRAM_COUNT` of your messages shared. */
  ngrams: { phrase: string; count: number }[];
}

export interface TeamAggregate {
  format: typeof AGGREGATE_FORMAT;
  version: 1;
  /** The day it was made. */
  createdAt: string;
  rulePacks: { id: string; version: string }[];
  range: { from?: string; to?: string; months: string[] };
  totals: { conversations: number; messages: number; userMessages: number; providers: Record<string, number> };
  headlineTypes: string[];
  types: AggregateType[];
  /** One entry per dated conversation, in time order: its day, length and friction. */
  timeline: { day: string; messages: number; friction: { type: string; count: number }[] }[];
  usage: { hourOfDay: number[]; dayOfWeek: number[]; medianThreadLength: number; categories: { id: string; label: string; conversations: number }[] };
}

export const MIN_NGRAM_COUNT = 3;
const MAX_NGRAM_WORDS = 3;
const GLYPHS: Glyph[] = ['circle', 'square', 'diamond', 'triangle', 'cross', 'bar', 'ring', 'hexagon', 'pentagon', 'slash', 'star'];

/** Lower case words, digits, apostrophes and hyphens only; at most three words and 40 characters. */
const SAFE_PHRASE = /^[\p{Ll}\p{N}'-]+( [\p{Ll}\p{N}'-]+){0,2}$/u;
export function safePhrase(phrase: string, names: string[] = []): string | undefined {
  // Only plain words: anything beyond letters, digits, apostrophes, hyphens and spaces (markup,
  // punctuation inside the phrase) rejects it rather than being stripped out.
  const plain = phrase.toLowerCase().replace(/[’‘]/g, "'").replace(/[.,!?;:]+$/, '').replace(/\s+/g, ' ').trim();
  const p = tokens(plain).join(' ');
  if (!p || p !== plain || p.length > 40 || !SAFE_PHRASE.test(p)) return undefined;
  // Long digit runs could be phone or account numbers.
  if (/\d{5,}/.test(p.replace(/[ -]/g, ''))) return undefined;
  const lowered = names.map((n) => n.toLowerCase()).filter(Boolean);
  if (lowered.some((n) => p.split(' ').includes(n) || p.includes(n))) return undefined;
  return p;
}

const day = (iso?: string) => (iso && /^\d{4}-\d{2}-\d{2}/.test(iso) ? iso.slice(0, 10) : undefined);

/** Your audit as a team aggregate. `names` are left out of phrases, as in redaction. */
export function buildAggregate(report: Omit<AuditReport, 'hits'> & { hits?: Hit[] }, opts: { names?: string[]; now?: Date } = {}): TeamAggregate {
  const names = opts.names ?? [];
  const types: AggregateType[] = report.types.map((t) => {
    const counts = new Map<string, number>();
    for (const p of t.topPhrases) {
      const s = safePhrase(p.phrase, names);
      if (s && p.count >= MIN_NGRAM_COUNT) counts.set(s, Math.max(counts.get(s) ?? 0, p.count));
    }
    // The span each rule matched ("under 100 words", "em dashes"), counted across messages.
    const matched = new Map<string, number>();
    for (const h of report.hits ?? []) {
      if (h.type !== t.id || !h.match) continue;
      const s = safePhrase(h.match, names);
      if (s) matched.set(s, (matched.get(s) ?? 0) + 1);
    }
    for (const [p, n] of matched) if (n >= MIN_NGRAM_COUNT) counts.set(p, Math.max(counts.get(p) ?? 0, n));
    const a: AggregateType = {
      id: t.id,
      label: t.label,
      short: t.short,
      color: t.color,
      glyph: t.glyph,
      count: t.count,
      messages: t.messages,
      conversations: t.conversations,
      followUps: t.followUps,
      extraTurns: t.extraTurns,
      perMonth: { ...t.perMonth },
      ngrams: [...counts]
        .sort((x, y) => y[1] - x[1] || x[0].localeCompare(y[0]))
        .slice(0, 12)
        .map(([phrase, count]) => ({ phrase, count })),
    };
    if (t.shareLabel) a.shareLabel = t.shareLabel;
    if (t.headline) a.headline = t.headline;
    if (t.darkColor) a.darkColor = t.darkColor;
    return a;
  });
  const range: TeamAggregate['range'] = { months: [...report.range.months] };
  const from = day(report.range.from);
  const to = day(report.range.to);
  if (from) range.from = from;
  if (to) range.to = to;
  return {
    format: AGGREGATE_FORMAT,
    version: 1,
    createdAt: (opts.now ?? new Date()).toISOString().slice(0, 10),
    rulePacks: report.rulePacks.map((p) => ({ id: p.id, version: p.version })),
    range,
    totals: { conversations: report.totals.conversations, messages: report.totals.messages, userMessages: report.totals.userMessages, providers: { ...report.totals.providers } },
    headlineTypes: [...report.headlineTypes],
    types,
    timeline: report.timeline.flatMap((t) => {
      const d = day(t.at);
      return d ? [{ day: d, messages: t.messages, friction: t.friction.map((f) => ({ type: f.type, count: f.count })) }] : [];
    }),
    usage: {
      hourOfDay: [...report.usage.hourOfDay],
      dayOfWeek: [...report.usage.dayOfWeek],
      medianThreadLength: report.usage.medianThreadLength,
      categories: report.usage.categories.map((c) => ({ id: c.id, label: c.label, conversations: c.conversations })),
    },
  };
}

// ---------------------------------------------------------------- validation

class Invalid extends Error {}
const fail = (what: string): never => {
  throw new Invalid(what);
};
const obj = (x: unknown, what: string): Record<string, unknown> => (x && typeof x === 'object' && !Array.isArray(x) ? (x as Record<string, unknown>) : fail(what));
const arr = (x: unknown, what: string, max = 100_000): unknown[] => (Array.isArray(x) && x.length <= max ? x : fail(what));
const count = (x: unknown, what: string): number => (typeof x === 'number' && Number.isFinite(x) && x >= 0 && x <= 1e9 ? Math.round(x * 100) / 100 : fail(what));
const str = (x: unknown, re: RegExp, what: string): string => (typeof x === 'string' && re.test(x) ? x : fail(what));
const ID = /^[\w.-]{1,64}$/;
const LABEL = /^[^<>{}\n]{1,80}$/;
const COLOR = /^#[0-9a-fA-F]{6}$/;
const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;
const DAY = /^\d{4}-(0[1-9]|1[0-2])-([0-2]\d|3[01])$/;
const HEADLINE = /^[^<>{}\n]{0,200}(\{count\}[^<>{}\n]{0,120})?$/;

function counts(x: unknown, key: RegExp, what: string): Record<string, number> {
  const o = obj(x, what);
  const out: Record<string, number> = {};
  for (const [k, v] of Object.entries(o)) out[str(k, key, what)] = count(v, what);
  return out;
}

/**
 * Checks a file someone sent you and returns only the fields this format allows. Throws an Error
 * that says what is wrong, without repeating the file's content.
 */
export function validateAggregate(input: unknown): TeamAggregate {
  try {
    const o = obj(input, 'it is not a JSON object');
    if (o.format !== AGGREGATE_FORMAT) fail('it is not an Afterword team summary');
    if (o.version !== 1) fail('it was made by a newer version of Afterword');
    const range = obj(o.range, 'the date range is missing');
    const totals = obj(o.totals, 'the totals are missing');
    const usage = obj(o.usage, 'the usage numbers are missing');
    const types = arr(o.types, 'the patterns are missing', 64).map((x) => {
      const t = obj(x, 'a pattern is malformed');
      const a: AggregateType = {
        id: str(t.id, ID, 'a pattern id is malformed'),
        label: str(t.label, LABEL, 'a pattern name is malformed'),
        short: str(t.short, LABEL, 'a pattern name is malformed'),
        color: str(t.color, COLOR, 'a pattern color is malformed'),
        glyph: GLYPHS.includes(t.glyph as Glyph) ? (t.glyph as Glyph) : fail('a pattern glyph is unknown'),
        count: count(t.count, 'a count is malformed'),
        messages: count(t.messages, 'a count is malformed'),
        conversations: count(t.conversations, 'a count is malformed'),
        followUps: count(t.followUps, 'a count is malformed'),
        extraTurns: count(t.extraTurns, 'a count is malformed'),
        perMonth: counts(t.perMonth, MONTH, 'a monthly count is malformed'),
        ngrams: arr(t.ngrams, 'the phrases are malformed', 50).map((g) => {
          const n = obj(g, 'a phrase is malformed');
          const phrase = typeof n.phrase === 'string' ? safePhrase(n.phrase) : undefined;
          if (!phrase || phrase !== n.phrase) fail('a phrase is longer than three words or has unexpected characters');
          return { phrase: phrase!, count: count(n.count, 'a phrase count is malformed') };
        }),
      };
      if (t.shareLabel !== undefined) a.shareLabel = str(t.shareLabel, LABEL, 'a pattern label is malformed');
      if (t.headline !== undefined) a.headline = str(t.headline, HEADLINE, 'a pattern headline is malformed');
      if (t.darkColor !== undefined) a.darkColor = str(t.darkColor, COLOR, 'a pattern color is malformed');
      return a;
    });
    const r: TeamAggregate['range'] = { months: arr(range.months, 'the months are malformed', 600).map((m) => str(m, MONTH, 'a month is malformed')) };
    if (range.from !== undefined) r.from = str(range.from, DAY, 'the start date is malformed');
    if (range.to !== undefined) r.to = str(range.to, DAY, 'the end date is malformed');
    const hours = arr(usage.hourOfDay, 'the hours are malformed', 24).map((n) => count(n, 'an hour count is malformed'));
    const days = arr(usage.dayOfWeek, 'the weekdays are malformed', 7).map((n) => count(n, 'a weekday count is malformed'));
    if (hours.length !== 24 || days.length !== 7) fail('the hours or weekdays are incomplete');
    return {
      format: AGGREGATE_FORMAT,
      version: 1,
      createdAt: str(o.createdAt, DAY, 'the date it was made is malformed'),
      rulePacks: arr(o.rulePacks, 'the rule packs are malformed', 32).map((p) => {
        const x = obj(p, 'a rule pack is malformed');
        return { id: str(x.id, ID, 'a rule pack is malformed'), version: str(x.version, ID, 'a rule pack is malformed') };
      }),
      range: r,
      totals: {
        conversations: count(totals.conversations, 'a total is malformed'),
        messages: count(totals.messages, 'a total is malformed'),
        userMessages: count(totals.userMessages, 'a total is malformed'),
        providers: counts(totals.providers, ID, 'the providers are malformed'),
      },
      headlineTypes: arr(o.headlineTypes, 'the headline patterns are malformed', 64).map((h) => str(h, ID, 'a headline pattern is malformed')),
      types,
      timeline: arr(o.timeline, 'the timeline is malformed', 200_000).map((x) => {
        const t = obj(x, 'a timeline entry is malformed');
        return {
          day: str(t.day, DAY, 'a timeline date is malformed'),
          messages: count(t.messages, 'a timeline entry is malformed'),
          friction: arr(t.friction, 'a timeline entry is malformed', 200).map((f) => {
            const y = obj(f, 'a timeline entry is malformed');
            return { type: str(y.type, ID, 'a timeline entry is malformed'), count: count(y.count, 'a timeline entry is malformed') };
          }),
        };
      }),
      usage: {
        hourOfDay: hours,
        dayOfWeek: days,
        medianThreadLength: count(usage.medianThreadLength, 'the thread length is malformed'),
        categories: arr(usage.categories, 'the categories are malformed', 64).map((c) => {
          const x = obj(c, 'a category is malformed');
          return { id: str(x.id, ID, 'a category is malformed'), label: str(x.label, LABEL, 'a category is malformed'), conversations: count(x.conversations, 'a category is malformed') };
        }),
      },
    };
  } catch (e) {
    if (e instanceof Invalid) throw new Error(`This file can't be merged: ${e.message}.`);
    throw e;
  }
}

// ---------------------------------------------------------------- merge

export interface TeamReport {
  /** A report in the same shape as one person's, so the same visuals draw it. It has no quotes. */
  report: AuditReport;
  members: { conversations: number; perType: Record<string, number> }[];
}

const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);
function addInto(target: Record<string, number>, src: Record<string, number>) {
  for (const [k, v] of Object.entries(src)) target[k] = (target[k] ?? 0) + v;
}

/** Merges team aggregates into one team report. */
export function mergeAggregates(input: TeamAggregate[], opts: { now?: Date } = {}): TeamReport {
  if (input.length === 0) throw new Error('Add at least one team summary to merge.');
  const aggs = input.map(validateAggregate);
  const days = aggs.flatMap((a) => [a.range.from, a.range.to]).filter((d): d is string => !!d).sort();
  const from = days[0];
  const to = days[days.length - 1];
  const months = from && to ? monthRange(from, to) : [...new Set(aggs.flatMap((a) => a.range.months))].sort();

  const byId = new Map<string, FrictionSummary>();
  const phrases = new Map<string, Map<string, number>>();
  for (const a of aggs) {
    for (const t of a.types) {
      let s = byId.get(t.id);
      if (!s) {
        s = { id: t.id, label: t.label, short: t.short, color: t.color, glyph: t.glyph, count: 0, messages: 0, conversations: 0, followUps: 0, extraTurns: 0, perMonth: {}, perConversation: {}, topPhrases: [], examples: [], trend: { direction: 'none', text: '' } };
        if (t.shareLabel) s.shareLabel = t.shareLabel;
        if (t.headline) s.headline = t.headline;
        if (t.darkColor) s.darkColor = t.darkColor;
        byId.set(t.id, s);
      }
      s.count += t.count;
      s.messages += t.messages;
      s.conversations += t.conversations;
      s.followUps += t.followUps;
      s.extraTurns += t.extraTurns;
      addInto(s.perMonth, t.perMonth);
      const p = phrases.get(t.id) ?? new Map<string, number>();
      for (const g of t.ngrams) p.set(g.phrase, (p.get(g.phrase) ?? 0) + g.count);
      phrases.set(t.id, p);
    }
  }
  const headlineTypes = [...new Set(aggs.flatMap((a) => a.headlineTypes))].filter((id) => byId.has(id));
  const order = new Map(headlineTypes.map((id, i) => [id, i]));
  const types = [...byId.values()].sort((a, b) => (order.get(a.id) ?? 99) - (order.get(b.id) ?? 99) || b.count - a.count);
  for (const t of types) {
    for (const m of months) t.perMonth[m] ??= 0;
    t.topPhrases = [...(phrases.get(t.id) ?? [])].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, 8).map(([phrase, count]) => ({ phrase, count }));
    t.trend = describeTrend(months.map((m) => t.perMonth[m] ?? 0), months);
  }

  const timeline: TimelineTick[] = aggs
    .flatMap((a, member) =>
      a.timeline.map((t, i) => ({
        id: `member${member + 1}-${i}`,
        at: `${t.day}T12:00:00.000Z`,
        provider: 'generic',
        messages: t.messages,
        userMessages: 0,
        title: '',
        friction: t.friction.map((f) => ({ type: f.type, count: f.count, position: 0.5 })),
      })),
    )
    .sort((a, b) => a.at.localeCompare(b.at));

  // Phrases stand in for hits, so the rules can read targets such as "100 words" from them.
  const hits: Hit[] = types.flatMap((t) => t.topPhrases.flatMap((p) => Array.from({ length: Math.min(p.count, 20) }, () => ({ type: t.id, ruleId: 'team', conversationId: 'team', followUp: true, position: 0.5, count: 1, match: p.phrase }))));

  const providers: Record<string, number> = {};
  for (const a of aggs) addInto(providers, a.totals.providers);
  const perMonthConv = new Map<string, number>();
  for (const t of timeline) perMonthConv.set(t.at!.slice(0, 7), (perMonthConv.get(t.at!.slice(0, 7)) ?? 0) + 1);
  const busiest = [...perMonthConv].sort((a, b) => b[1] - a[1])[0];
  const categories = new Map<string, { id: string; label: string; conversations: number }>();
  for (const a of aggs) for (const c of a.usage.categories) categories.set(c.id, { ...c, conversations: (categories.get(c.id)?.conversations ?? 0) + c.conversations });
  const medians = aggs.map((a) => a.usage.medianThreadLength).sort((a, b) => a - b);
  const totals = {
    conversations: sum(aggs.map((a) => a.totals.conversations)),
    messages: sum(aggs.map((a) => a.totals.messages)),
    userMessages: sum(aggs.map((a) => a.totals.userMessages)),
    providers,
  };
  const usage: UsageProfile = {
    conversations: totals.conversations,
    messages: totals.messages,
    userMessages: totals.userMessages,
    timeZone: 'UTC',
    medianThreadLength: medians[Math.floor(medians.length / 2)] ?? 0,
    providerMix: [],
    hourOfDay: Array.from({ length: 24 }, (_, h) => sum(aggs.map((a) => a.usage.hourOfDay[h] ?? 0))),
    dayOfWeek: Array.from({ length: 7 }, (_, d) => sum(aggs.map((a) => a.usage.dayOfWeek[d] ?? 0))),
    categories: [...categories.values()].sort((a, b) => b.conversations - a.conversations),
  };
  if (busiest) usage.busiestMonth = { month: busiest[0], conversations: busiest[1] };

  const rulePacks = [...new Map(aggs.flatMap((a) => a.rulePacks).map((p) => [`${p.id}@${p.version}`, p])).values()];
  const report: AuditReport = {
    version: 1,
    createdAt: (opts.now ?? new Date()).toISOString(),
    rulePacks,
    range: { months },
    totals,
    headlineTypes,
    types,
    timeline,
    usage,
    hits,
    warnings: [],
  };
  if (from) report.range.from = from;
  if (to) report.range.to = to;
  return {
    report,
    members: aggs.map((a) => ({ conversations: a.totals.conversations, perType: Object.fromEntries(a.types.map((t) => [t.id, t.count])) })),
  };
}
