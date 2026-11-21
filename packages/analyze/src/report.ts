import { compileRules, corePack, detectConversation, scannable, type CompileOptions, type CompiledRules, type Hit, type RulePack } from '@umpteenth/detect';
import type { NormalizedConversation, NormalizedMessage } from '@umpteenth/parsers';
import { monthRange, snippet, tokens, topPhrases } from './text';
import { describeTrend } from './trend';
import type { AuditReport, Example, FrictionSummary, TimelineTick } from './types';
import { usageProfile } from './usage';

export interface AnalyzeOptions {
  packs?: RulePack[];
  compile?: CompileOptions;
  /** IANA time zone for time-of-day patterns. Defaults to the runtime's zone. */
  timeZone?: string;
  /** Only conversations created in this range (inclusive ISO dates). */
  from?: string;
  to?: string;
  /** Only these providers. */
  providers?: string[];
  /** Only these projects. */
  projects?: string[];
  maxExamples?: number;
  /** Hits found outside the rules, such as semantic matches. Merged in; duplicates of rule hits are dropped. */
  extraHits?: Hit[];
  onProgress?: (done: number, total: number) => void;
  /** Clock for createdAt, for tests. */
  now?: () => Date;
}

function filterConversations(all: NormalizedConversation[], o: AnalyzeOptions): NormalizedConversation[] {
  return all.filter((c) => {
    if (o.providers?.length && !o.providers.includes(c.provider)) return false;
    if (o.projects?.length && !o.projects.includes(c.project ?? '')) return false;
    const t = c.createdAt;
    if (o.from && (!t || t < o.from)) return false;
    if (o.to && (!t || t.slice(0, 10) > o.to.slice(0, 10))) return false;
    return true;
  });
}

/** Up to `max` quotes of the user's own words, spread over time, shortest first within each slot. */
function pickExamples(hits: Hit[], convById: Map<string, NormalizedConversation>, msgById: Map<string, NormalizedMessage>, max: number): Example[] {
  const candidates: Example[] = [];
  const seen = new Set<string>();
  for (const h of hits) {
    if (!h.messageId) continue;
    const m = msgById.get(`${h.conversationId}\u0000${h.messageId}`);
    const c = convById.get(h.conversationId);
    // Quotes come only from the user's own messages.
    if (!m || !c || m.role !== 'user') continue;
    // The user's own characters, not the normalized copy the rules read.
    const own = m.blocks
      .filter((b) => b.type === 'text')
      .map((b) => (b.type === 'text' ? b.text : ''))
      .join('\n')
      .split('\n')
      .filter((l) => !/^\s*>/.test(l))
      .join('\n');
    const text = snippet(own, h.match);
    const key = text.toLowerCase();
    if (!text || seen.has(key)) continue;
    seen.add(key);
    const e: Example = { text, messageId: m.id, conversationId: c.id, title: c.title, provider: c.provider };
    if (c.project) e.project = c.project;
    if (h.at) e.at = h.at;
    if (h.match) e.match = h.match;
    candidates.push(e);
  }
  if (candidates.length <= max) return candidates.sort((a, b) => (a.at ?? '').localeCompare(b.at ?? ''));
  candidates.sort((a, b) => (a.at ?? '').localeCompare(b.at ?? ''));
  const out: Example[] = [];
  for (let i = 0; i < max; i++) {
    const lo = Math.floor((i * candidates.length) / max);
    const hi = Math.floor(((i + 1) * candidates.length) / max);
    const slot = candidates.slice(lo, Math.max(hi, lo + 1));
    out.push(slot.reduce((a, b) => (b.text.length < a.text.length ? b : a)));
  }
  return out;
}

/** The words around a match, so top phrasings describe how you asked rather than the topic. */
function around(text: string, match: string | undefined, radius = 6): string {
  const words = tokens(text);
  if (!match) return words.slice(0, radius * 2).join(' ');
  const m = tokens(match);
  for (let i = 0; i + m.length <= words.length; i++) {
    if (m.every((w, j) => words[i + j] === w)) return words.slice(Math.max(0, i - radius), i + m.length + radius).join(' ');
  }
  return words.slice(0, radius * 2).join(' ');
}

export function analyzeConversations(all: NormalizedConversation[], opts: AnalyzeOptions = {}): AuditReport {
  const packs = opts.packs ?? [corePack];
  const rules: CompiledRules = compileRules(packs, opts.compile);
  const conversations = filterConversations(all, opts).slice().sort((a, b) => (a.createdAt ?? '￿').localeCompare(b.createdAt ?? '￿'));
  const timeZone = opts.timeZone ?? Intl.DateTimeFormat().resolvedOptions().timeZone ?? 'UTC';

  const hits: Hit[] = [];
  const step = Math.max(1, Math.floor(conversations.length / 100));
  conversations.forEach((c, i) => {
    for (const h of detectConversation(c, rules)) hits.push(h);
    if (opts.onProgress && (i % step === 0 || i === conversations.length - 1)) opts.onProgress(i + 1, conversations.length);
  });
  if (opts.extraHits?.length) {
    const inScope = new Set(conversations.map((c) => c.id));
    const seenHit = new Set(hits.map((h) => `${h.type}\u0000${h.conversationId}\u0000${h.messageId ?? ''}`));
    for (const h of opts.extraHits) {
      const key = `${h.type}\u0000${h.conversationId}\u0000${h.messageId ?? ''}`;
      if (!inScope.has(h.conversationId) || seenHit.has(key) || !rules.byId.has(h.type)) continue;
      seenHit.add(key);
      hits.push(h);
    }
  }

  const dated = conversations.filter((c) => c.createdAt);
  const from = dated[0]?.createdAt;
  const to = dated[dated.length - 1]?.createdAt;
  const months = from && to ? monthRange(from.slice(0, 7), to.slice(0, 7)) : [];

  const convById = new Map(conversations.map((c) => [c.id, c]));
  const msgById = new Map<string, NormalizedMessage>();
  for (const c of conversations) for (const m of c.messages) msgById.set(`${c.id}\u0000${m.id}`, m);

  const byType = new Map<string, Hit[]>();
  for (const h of hits) {
    const list = byType.get(h.type) ?? [];
    list.push(h);
    byType.set(h.type, list);
  }

  const headlineTypes = packs.flatMap((p) => p.headlineTypes ?? []).filter((id) => rules.byId.has(id));
  const summaries: FrictionSummary[] = rules.types.map(({ def }) => {
    const list = byType.get(def.id) ?? [];
    const perMonth: Record<string, number> = Object.fromEntries(months.map((m) => [m, 0]));
    const perConversation: Record<string, number> = {};
    let count = 0;
    let followUps = 0;
    let extraTurns = 0;
    const messages = new Set<string>();
    for (const h of list) {
      count += h.count;
      if (h.followUp) followUps += h.count;
      // Each follow-up costs one more request and reply. Abandonment is a consequence, not a turn.
      if (h.followUp && def.id !== 'abandonment') extraTurns += h.count;
      if (h.messageId) messages.add(`${h.conversationId}\u0000${h.messageId}`);
      perConversation[h.conversationId] = (perConversation[h.conversationId] ?? 0) + h.count;
      const month = h.at?.slice(0, 7);
      if (month && month in perMonth) perMonth[month]! += h.count;
    }
    const nearMatch = list
      .filter((h) => h.messageId)
      .map((h) => {
        const m = msgById.get(`${h.conversationId}\u0000${h.messageId}`);
        return m && m.role === 'user' ? around(scannable(m).text, h.match) : '';
      })
      .filter(Boolean);
    const s: FrictionSummary = {
      id: def.id,
      label: def.label,
      short: def.short,
      color: def.color,
      glyph: def.glyph,
      count,
      messages: messages.size,
      conversations: Object.keys(perConversation).length,
      followUps,
      extraTurns,
      perMonth,
      perConversation,
      topPhrases: topPhrases(nearMatch, 8, list.map((h) => h.match ?? '')),
      examples: pickExamples(list, convById, msgById, opts.maxExamples ?? 10),
      trend: describeTrend(months.map((m) => perMonth[m] ?? 0), months),
    };
    if (def.shareLabel) s.shareLabel = def.shareLabel;
    if (def.headline) s.headline = def.headline;
    if (def.darkColor) s.darkColor = def.darkColor;
    return s;
  });
  const order = new Map(headlineTypes.map((id, i) => [id, i]));
  summaries.sort((a, b) => (order.get(a.id) ?? 99) - (order.get(b.id) ?? 99) || b.count - a.count);

  const hitsByConv = new Map<string, Hit[]>();
  for (const h of hits) {
    const list = hitsByConv.get(h.conversationId) ?? [];
    list.push(h);
    hitsByConv.set(h.conversationId, list);
  }
  const timeline: TimelineTick[] = dated.map((c) => {
    const t: TimelineTick = {
      id: c.id,
      provider: c.provider,
      messages: c.messages.length,
      userMessages: c.messages.filter((m) => m.role === 'user').length,
      title: c.title,
      friction: (hitsByConv.get(c.id) ?? []).map((h) => ({ type: h.type, position: h.position, count: h.count })),
    };
    if (c.createdAt) t.at = c.createdAt;
    if (c.project) t.project = c.project;
    return t;
  });

  const providers: Record<string, number> = {};
  for (const c of conversations) providers[c.provider] = (providers[c.provider] ?? 0) + 1;
  const usage = usageProfile(conversations, months, timeZone);
  const warnings: string[] = [];
  if (conversations.length < 50) warnings.push(`Only ${conversations.length} conversations. Patterns get reliable from about 50, so treat these counts as a first look`);
  const undated = conversations.length - dated.length;
  if (undated > 0) warnings.push(`${undated} conversations have no dates, so they are counted but left out of the timeline`);

  const report: AuditReport = {
    version: 1,
    createdAt: (opts.now?.() ?? new Date()).toISOString(),
    rulePacks: rules.packs,
    range: { months },
    totals: { conversations: conversations.length, messages: usage.messages, userMessages: usage.userMessages, providers },
    headlineTypes,
    types: summaries,
    timeline,
    usage,
    hits,
    warnings,
  };
  if (from) report.range.from = from;
  if (to) report.range.to = to;
  return report;
}
