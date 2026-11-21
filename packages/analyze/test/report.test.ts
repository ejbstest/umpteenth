import { HIDDEN_UNITS } from '@afterword/fixtures';
import type { NormalizedConversation } from '@afterword/parsers';
import { beforeAll, describe, expect, it } from 'vitest';
import { analyzeConversations, describeTrend, snippet, topPhrases, type AuditReport } from '../src';
import { seededConversations } from './seeded';

let report: AuditReport;
let conversations: NormalizedConversation[];
let assistantTexts: string[];

beforeAll(async () => {
  const s = await seededConversations({ conversations: 400 });
  conversations = s.conversations;
  assistantTexts = s.seed.assistantTexts;
  report = analyzeConversations(conversations, { timeZone: 'UTC', now: () => new Date('2026-11-21T00:00:00Z') });
});

describe('assistant text is never shown as the user’s words', () => {
  it('every hit is on a user message', () => {
    const role = new Map(conversations.flatMap((c) => c.messages.map((m) => [`${c.id}/${m.id}`, m.role] as const)));
    for (const h of report.hits) if (h.messageId) expect(role.get(`${h.conversationId}/${h.messageId}`), h.ruleId).toBe('user');
  });

  it('every example quote comes from a user message and from no assistant reply', () => {
    const byId = new Map(conversations.flatMap((c) => c.messages.map((m) => [`${c.id}/${m.id}`, m] as const)));
    const assistant = new Set(assistantTexts.map((t) => t.toLowerCase()));
    let quotes = 0;
    for (const t of report.types) {
      for (const e of t.examples) {
        quotes++;
        const m = byId.get(`${e.conversationId}/${e.messageId}`)!;
        expect(m.role).toBe('user');
        expect(m.text.replace(/\s+/g, ' ')).toContain(e.text.replace(/…/g, '').trim().slice(0, 40));
        expect(assistant.has(e.text.toLowerCase())).toBe(false);
      }
    }
    expect(quotes).toBeGreaterThan(30);
  });

  it('assistant-only trigger phrases never appear in quotes or top phrasings', () => {
    // These sentences appear only in assistant replies in the seeded export.
    const assistantOnly = ['here is a shorter version in your voice', 'i removed anything that sounds like ai', 'i made that up, sorry', 'you decide whether to keep it'];
    const visible = JSON.stringify(report.types.map((t) => [t.examples, t.topPhrases])).toLowerCase();
    for (const p of assistantOnly) expect(visible).not.toContain(p);
  });

  it('hidden custom instructions never count as friction', () => {
    const hiddenIds = new Set(conversations.flatMap((c) => c.messages.filter((m) => m.role === 'system').map((m) => m.id)));
    expect(hiddenIds.size).toBeGreaterThan(10);
    expect(report.hits.filter((h) => h.messageId && hiddenIds.has(h.messageId))).toEqual([]);
  });
});

describe('friction summaries', () => {
  it('lists the five headline types first, in order', () => {
    expect(report.types.slice(0, 5).map((t) => t.id)).toEqual(['voice', 'length', 'handoff', 'tells', 'format']);
    expect(report.types).toHaveLength(10);
  });

  it('counts, follow-ups, extra turns and months add up', () => {
    for (const t of report.types) {
      expect(Object.values(t.perMonth).reduce((a, b) => a + b, 0)).toBe(t.count);
      expect(Object.values(t.perConversation).reduce((a, b) => a + b, 0)).toBe(t.count);
      expect(t.followUps).toBeLessThanOrEqual(t.count);
      expect(t.extraTurns).toBeLessThanOrEqual(t.followUps);
      expect(Object.keys(t.perMonth)).toEqual(report.range.months);
    }
    expect(report.range.months[0]).toBe('2026-02');
    expect(report.range.months.at(-1)).toBe('2026-11');
  });

  it('gives 3 to 10 examples for every type with at least 3 hits, with date, title and project when known', () => {
    for (const t of report.types) {
      if (t.messages < 3) continue;
      expect(t.examples.length, t.id).toBeGreaterThanOrEqual(3);
      expect(t.examples.length, t.id).toBeLessThanOrEqual(10);
      for (const e of t.examples) {
        expect(e.at).toBeTruthy();
        expect(e.title).toBeTruthy();
      }
    }
  });

  it('finds the seeded trend shapes', () => {
    const byId = Object.fromEntries(report.types.map((t) => [t.id, t.trend]));
    expect(byId.voice!.direction).toBe('peaked');
    expect(byId.handoff!.direction).toBe('rising');
    expect(byId.tells!.direction).toBe('rising');
  });

  it('top phrasings describe how you asked', () => {
    const voice = report.types.find((t) => t.id === 'voice')!;
    expect(voice.topPhrases.length).toBeGreaterThan(2);
    expect(voice.topPhrases.map((p) => p.phrase).join(' | ')).toMatch(/voice|like me|tone/);
  });

  it('builds one timeline tick per dated conversation, in time order, with friction positions', () => {
    expect(report.timeline).toHaveLength(conversations.filter((c) => c.createdAt).length);
    const dates = report.timeline.map((t) => t.at!);
    expect([...dates].sort()).toEqual(dates);
    for (const tick of report.timeline) for (const f of tick.friction) expect(f.position).toBeGreaterThanOrEqual(0), expect(f.position).toBeLessThanOrEqual(1);
  });
});

describe('usage profile', () => {
  it('has totals, busiest month, longest thread, provider mix and time patterns', () => {
    const u = report.usage;
    expect(u.conversations).toBe(conversations.length);
    expect(u.busiestMonth?.month).toMatch(/^2026-/);
    expect(u.longestThread!.messages).toBe(Math.max(...conversations.map((c) => c.messages.length)));
    expect(u.providerMix).toHaveLength(report.range.months.length);
    expect(Object.keys(u.providerMix.reduce((a, r) => ({ ...a, ...r.counts }), {})).sort()).toEqual(['chatgpt', 'claude']);
    expect(u.hourOfDay.reduce((a, b) => a + b, 0)).toBe(u.userMessages);
    expect(u.dayOfWeek.reduce((a, b) => a + b, 0)).toBe(u.userMessages);
    expect(u.categories.map((c) => c.id)).toEqual(expect.arrayContaining(['writing', 'coding', 'research']));
  });

  it('finds the most re-asked request', () => {
    const r = report.usage.mostReasked!;
    expect(r.count).toBeGreaterThan(5);
    expect(r.first! <= r.last!).toBe(true);
  });

  it('uses the given time zone', () => {
    const c: NormalizedConversation = {
      provider: 'generic',
      id: 'tz',
      title: 'tz',
      warnings: [],
      createdAt: '2026-06-01T23:30:00.000Z',
      messages: [{ id: 'u', role: 'user', blocks: [{ type: 'text', text: 'hi there friend' }], text: 'hi there friend', index: 0, createdAt: '2026-06-01T23:30:00.000Z' }],
    };
    const utc = analyzeConversations([c], { timeZone: 'UTC' }).usage;
    const ny = analyzeConversations([c], { timeZone: 'America/New_York' }).usage;
    expect(utc.hourOfDay[23]).toBe(1);
    expect(ny.hourOfDay[19]).toBe(1);
    expect(utc.dayOfWeek[0]).toBe(1); // Monday 1 June 2026, UTC
  });
});

describe('filters and small data', () => {
  it('filters by date, provider and project', () => {
    const r = analyzeConversations(conversations, { timeZone: 'UTC', from: '2026-06-01', to: '2026-06-30', providers: ['claude'] });
    expect(r.totals.providers).toEqual({ claude: r.totals.conversations });
    expect(r.range.months).toEqual(['2026-06']);
  });

  it('warns when there is not enough data', () => {
    const r = analyzeConversations(conversations.slice(0, 20), { timeZone: 'UTC' });
    expect(r.warnings[0]).toMatch(/^Only 20 conversations/);
  });

  it('the rules alone do not catch the hidden units-and-locale pattern', () => {
    const hiddenTexts = new Set(HIDDEN_UNITS);
    const hidden = conversations.flatMap((c) => c.messages.filter((m) => hiddenTexts.has(m.text)).map((m) => m.id));
    expect(hidden.length).toBeGreaterThanOrEqual(15);
    const hit = new Set(report.hits.map((h) => h.messageId));
    expect(hidden.filter((id) => hit.has(id))).toEqual([]);
  });
});

describe('helpers', () => {
  it('describes trends in plain words', () => {
    const months = ['2026-02', '2026-03', '2026-04', '2026-05', '2026-06', '2026-07', '2026-08', '2026-09', '2026-10', '2026-11'];
    expect(describeTrend([8, 20, 34, 38, 30, 22, 14, 12, 9, 8], months).text).toBe('Peaked in May, falling since');
    expect(describeTrend([6, 8, 9, 10, 11, 11, 12, 11, 12, 11], months).text).toBe('Steady all year');
    expect(describeTrend([3, 4, 5, 6, 8, 9, 11, 14, 17, 18], months).direction).toBe('rising');
    expect(describeTrend([0, 0, 0, 0, 0, 0, 0, 0, 1, 0], months).text).toBe('Too few to show a trend');
  });

  it('keeps snippets around the match', () => {
    const long = `${'Background text. '.repeat(30)}Please make it shorter.${' More text.'.repeat(30)}`;
    const s = snippet(long, 'shorter', 80);
    expect(s).toContain('shorter');
    expect(s.length).toBeLessThanOrEqual(82);
  });

  it('prefers longer phrases that are nearly as common', () => {
    expect(topPhrases(['in my voice please', 'rewrite in my voice', 'my voice again', 'in my voice'], 3)).toEqual([
      { phrase: 'my voice', count: 4 },
      { phrase: 'in my voice', count: 3 },
    ]);
  });
});
