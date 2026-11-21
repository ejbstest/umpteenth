import { describe, expect, it } from 'vitest';
import { analyzeConversations, buildAggregate, mergeAggregates, safePhrase, validateAggregate, type TeamAggregate } from '../src';
import { seededConversations } from './seeded';

const NOW = new Date('2026-11-21T00:00:00Z');

async function member(seed: number, conversations: number, names: string[] = []) {
  const s = await seededConversations({ conversations, seed });
  const report = analyzeConversations(s.conversations, { timeZone: 'UTC', now: () => NOW });
  return { s, report, aggregate: buildAggregate(report, { names, now: NOW }) };
}

/** Every 4-word run in a text, lowercased and normalized like the aggregate's phrases. */
function fourGrams(text: string): string[] {
  const w = text.toLowerCase().replace(/[’‘]/g, "'").match(/[\p{L}\p{N}][\p{L}\p{N}'-]*/gu) ?? [];
  const out: string[] = [];
  for (let i = 0; i + 4 <= w.length; i++) out.push(w.slice(i, i + 4).join(' '));
  return out;
}

/** Every string anywhere in a JSON value. */
function strings(x: unknown, out: string[] = []): string[] {
  if (typeof x === 'string') out.push(x);
  else if (Array.isArray(x)) for (const v of x) strings(v, out);
  else if (x && typeof x === 'object') for (const [k, v] of Object.entries(x)) out.push(k), strings(v, out);
  return out;
}

describe('team aggregate', () => {
  it('contains no message text, no titles and no conversation ids', async () => {
    const { s, aggregate } = await member(20261121, 300);
    const json = JSON.stringify(aggregate);
    const all = s.conversations.flatMap((c) => c.messages.map((m) => m.text));
    expect(all.length).toBeGreaterThan(1000);
    // No run of four words from any message, user or assistant, appears anywhere in the file.
    const haystack = strings(aggregate).map((x) => x.toLowerCase()).join('\n');
    const grams = new Set(all.flatMap(fourGrams));
    for (const g of grams) expect(haystack.includes(g), g).toBe(false);
    // No whole message of more than two words, no title, no id.
    for (const t of all) if (t.trim().split(/\s+/).length > 2) expect(json.includes(t), t).toBe(false);
    for (const c of s.conversations) {
      if (c.title.length > 3) expect(json.includes(c.title), c.title).toBe(false);
      expect(json.includes(c.id)).toBe(false);
      for (const m of c.messages) expect(json.includes(`"${m.id}"`)).toBe(false);
    }
    // Phrases are one to three plain words shared by at least three messages.
    for (const t of aggregate.types) for (const g of t.ngrams) expect(g.phrase.split(' ').length <= 3 && g.count >= 3, g.phrase).toBe(true);
    expect(aggregate.types.some((t) => t.ngrams.length > 0)).toBe(true);
    // The file survives its own validation unchanged.
    expect(validateAggregate(JSON.parse(json))).toEqual(aggregate);
  });

  it('leaves names you listed out of the phrases', () => {
    expect(safePhrase('ask Priya first', ['Priya'])).toBeUndefined();
    expect(safePhrase('under 100 words')).toBe('under 100 words');
    expect(safePhrase('call 5551234567')).toBeUndefined();
    expect(safePhrase('this is four words')).toBeUndefined();
    expect(safePhrase('<b>bold</b>')).toBeUndefined();
  });

  it('rejects files that carry anything but counts', async () => {
    const { aggregate } = await member(7, 80);
    const tamper = (f: (a: TeamAggregate & Record<string, unknown>) => void) => {
      const a = structuredClone(aggregate) as TeamAggregate & Record<string, unknown>;
      f(a);
      return () => validateAggregate(a);
    };
    expect(tamper((a) => (a.format = 'other' as never))).toThrow(/not an Umpteenth team summary/);
    expect(tamper((a) => (a.types[0]!.ngrams = [{ phrase: 'here is my whole private message', count: 3 }]))).toThrow(/longer than three words/);
    expect(tamper((a) => (a.timeline[0] = { ...a.timeline[0]!, day: 'Quarterly plan for Acme' }))).toThrow(/timeline date/);
    expect(tamper((a) => (a.types[0]!.label = 'x'.repeat(200)))).toThrow(/pattern name/);
    // Unknown fields are dropped, not kept.
    const extra = validateAggregate({ ...structuredClone(aggregate), notes: 'secret text', types: aggregate.types.map((t) => ({ ...t, examples: ['secret text'] })) });
    expect(JSON.stringify(extra)).not.toContain('secret text');
  });
});

describe('merging team aggregates', () => {
  it('merges three people into one report with the same shape', async () => {
    const people = await Promise.all([member(1, 120), member(2, 90), member(3, 60)]);
    const { report, members } = mergeAggregates(people.map((p) => JSON.parse(JSON.stringify(p.aggregate))), { now: NOW });
    expect(members.map((m) => m.conversations)).toEqual([120, 90, 60]);
    expect(report.totals.conversations).toBe(270);
    expect(report.timeline).toHaveLength(people.reduce((n, p) => n + p.aggregate.timeline.length, 0));
    expect([...report.timeline].map((t) => t.at)).toEqual([...report.timeline].map((t) => t.at).sort());
    for (const t of report.types) {
      expect(t.count).toBe(people.reduce((n, p) => n + (p.report.types.find((x) => x.id === t.id)?.count ?? 0), 0));
      expect(t.examples).toEqual([]);
      expect(Object.values(t.perMonth).reduce((a, b) => a + b, 0)).toBe(t.count);
    }
    expect(report.types[0]!.id).toBe(report.headlineTypes[0]);
    expect(report.timeline.every((t) => t.title === '')).toBe(true);
    expect(report.range.months[0]).toBe(report.range.from!.slice(0, 7));
  });

  it('needs at least one file', () => {
    expect(() => mergeAggregates([])).toThrow(/at least one/);
  });
});
