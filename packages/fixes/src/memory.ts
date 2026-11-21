import { contentWords, jaccard, scannable, type Hit } from '@umpteenth/detect';
import type { NormalizedConversation } from '@umpteenth/parsers';
import { confidenceOf, fmt, type Evidence, type FixLine } from './types';

export interface MemoryCandidate extends FixLine {
  kind: 'about-you' | 'standing-rule' | 'correction';
  /** Kept candidates are exported. All start kept; you review them. */
  keep: boolean;
}

const ABOUT = /^(i am|i'm|i work|i lead|i run|i manage|i own|i teach|i live|i'm based|i am based|i use|i prefer|my (role|company|team|job|title|business|clients?|audience|readers?|manager|boss) (is|are|uses|wants|likes)|we use|our (team|company|stack|product|clients?) (is|are|uses))\b/i;
const RULE = /^(always|never|please always|please never|don'?t ever|do not ever|from now on|going forward|in future|for future reference|remember that|remember to)\b/i;
const RELATIVE = /\b(than|like) (this|that|these|those|it)\b|\b(this|that) (one|version|draft|reply)\b/i;
// Only these first words are lower-cased after "Remember that"; anything else may be a name.
const FUNCTION_WORDS = /^(The|A|An|My|Our|This|That|These|Those|We|Your|It|Its|There)\b/;
const lowerFirst = (t: string) => (FUNCTION_WORDS.test(t) ? `${t.charAt(0).toLowerCase()}${t.slice(1)}` : t);
const MONTH = new Intl.DateTimeFormat('en-US', { month: 'long', day: 'numeric', timeZone: 'UTC' });

interface Sighting {
  text: string;
  words: Set<string>;
  conversationId: string;
  messageId: string;
  at?: string;
}

function sentencesOf(text: string): string[] {
  return text
    .split(/(?<=[.!?])\s+|\n+/)
    .map((s) => s.trim())
    .filter((s) => s.length >= 8 && s.length <= 220 && !s.endsWith('?'));
}

function group(sightings: Sighting[], min: number): Sighting[][] {
  const groups: Sighting[][] = [];
  for (const s of sightings) {
    const g = groups.find((x) => jaccard(x[0]!.words, s.words) >= 0.6);
    if (g) g.push(s);
    else groups.push([s]);
  }
  return groups.filter((g) => new Set(g.map((s) => s.conversationId)).size >= min).sort((a, b) => b.length - a.length);
}

function evidenceOf(g: Sighting[]): Evidence {
  const dates = g.map((s) => s.at).filter((d): d is string => !!d).sort();
  const e: Evidence = {
    types: [],
    requests: g.length,
    followUps: 0,
    conversations: new Set(g.map((s) => s.conversationId)).size,
    refs: g.slice(-10).map((s) => ({ conversationId: s.conversationId, messageId: s.messageId })),
  };
  if (dates[0]) e.first = dates[0];
  if (dates.length) e.last = dates[dates.length - 1]!;
  return e;
}

/** The most recent wording, which is usually the most accurate. */
function latest(g: Sighting[]): Sighting {
  return [...g].sort((a, b) => (b.at ?? '').localeCompare(a.at ?? ''))[0]!;
}

const when = (iso?: string) => (iso ? MONTH.format(new Date(iso)) : undefined);

function sentenceCase(s: string): string {
  return s.replace(/[.!]+$/, '');
}

/**
 * "Remember that…" lines from what you keep telling assistants about yourself, the rules you keep
 * restating, and the facts you had to correct. Your own words, with the dates they came from.
 */
export function memoryCandidates(conversations: NormalizedConversation[], hits: Hit[], opts: { minConversations?: number } = {}): MemoryCandidate[] {
  const min = opts.minConversations ?? 2;
  const about: Sighting[] = [];
  const rules: Sighting[] = [];
  for (const c of conversations) {
    for (const m of c.messages) {
      if (m.role !== 'user') continue;
      const { text, words } = scannable(m);
      if (words > 300) continue;
      for (const sentence of sentencesOf(text)) {
        const s: Sighting = { text: sentence, words: new Set(contentWords(sentence)), conversationId: c.id, messageId: m.id };
        const at = m.createdAt ?? c.createdAt;
        if (at) s.at = at;
        if (s.words.size < 2) continue;
        // "I am more direct than this" is a reaction to a reply, not a fact about you.
        if (ABOUT.test(sentence) && !RELATIVE.test(sentence)) about.push(s);
        else if (RULE.test(sentence)) rules.push(s);
      }
    }
  }

  const out: MemoryCandidate[] = [];
  group(about, min).forEach((g, i) => {
    const s = latest(g);
    const ev = evidenceOf(g);
    const t = sentenceCase(s.text);
    // Keep "I" capitalized; lower-case the first letter of anything else ("My company…" → "my company…").
    const body = lowerFirst(t);
    out.push({
      id: `memory.about.${i}`,
      kind: 'about-you',
      text: `Remember that ${body}.`,
      basis: `Stated ${fmt(g.length)} times${ev.last ? `, latest ${when(ev.last)}` : ''}`,
      evidence: ev,
      confidence: confidenceOf(g.length, ev.conversations),
      keep: true,
    });
  });
  group(rules, min).forEach((g, i) => {
    const s = latest(g);
    const ev = evidenceOf(g);
    const body = sentenceCase(s.text).replace(/^(please |from now on,? |going forward,? |in future,? |for future reference,? |remember (that|to) )/i, '');
    const text = /^(always|never|don'?t|do not)\b/i.test(body) ? `Remember: ${body.charAt(0).toUpperCase()}${body.slice(1)}.` : `Remember to ${body.charAt(0).toLowerCase()}${body.slice(1)}.`;
    out.push({ id: `memory.rule.${i}`, kind: 'standing-rule', text, basis: `Asked ${fmt(g.length)} times${ev.last ? `, latest ${when(ev.last)}` : ''}`, evidence: ev, confidence: confidenceOf(g.length, ev.conversations), keep: true });
  });

  // Corrections of a fact: "the client is Northwind, not Northstar".
  const byId = new Map(conversations.flatMap((c) => c.messages.map((m) => [`${c.id}\u0000${m.id}`, { c, m }] as const)));
  const facts: Sighting[] = [];
  for (const h of hits) {
    if (h.type !== 'correction' || !h.messageId) continue;
    const hit = byId.get(`${h.conversationId}\u0000${h.messageId}`);
    if (!hit || hit.m.role !== 'user') continue;
    for (const sentence of sentencesOf(scannable(hit.m).text)) {
      const fact = /(\b[\w' ]{3,60}?\b(?:is|are|was|moved to|should be)\s+[^,.;]{1,60}),\s*not\s+([^,.;]{1,40})/i.exec(sentence);
      if (!fact) continue;
      const s: Sighting = { text: `${fact[1]!.trim()} (not ${fact[2]!.trim()})`, words: new Set(contentWords(fact[1]!)), conversationId: h.conversationId, messageId: h.messageId };
      if (h.at) s.at = h.at;
      facts.push(s);
    }
  }
  group(facts, 1).forEach((g, i) => {
    const s = latest(g);
    const ev = evidenceOf(g);
    const t = s.text.replace(/^(no|nope|still wrong|that'?s wrong|wrong)[,.]?\s*/i, '');
    out.push({
      id: `memory.fact.${i}`,
      kind: 'correction',
      text: `Remember that ${lowerFirst(t.charAt(0).toUpperCase() + t.slice(1))}.`,
      basis: `Corrected ${fmt(g.length)} ${g.length === 1 ? 'time' : 'times'}${ev.last ? `, latest ${when(ev.last)}` : ''}`,
      evidence: ev,
      confidence: confidenceOf(g.length, ev.conversations),
      keep: true,
    });
  });
  return out.sort((a, b) => b.evidence.requests - a.evidence.requests).slice(0, 30);
}

/** The kept lines, ready to paste into a memory or instructions field. */
export function exportMemory(candidates: MemoryCandidate[], keptIds?: Iterable<string>): string {
  const kept = keptIds ? new Set(keptIds) : undefined;
  return candidates
    .filter((c) => (kept ? kept.has(c.id) : c.keep))
    .map((c) => c.text)
    .join('\n');
}
