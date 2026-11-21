import type { Hit } from '@umpteenth/detect';
import type { NormalizedConversation, NormalizedMessage } from '@umpteenth/parsers';
import { describe, expect, it } from 'vitest';
import { checksFor, replayCheck, type FixLine } from '../src';

let seq = 0;
const msg = (role: NormalizedMessage['role'], text: string): NormalizedMessage => ({ id: `m${seq++}`, role, blocks: [{ type: 'text', text }], text, index: 0 });
const conv = (messages: NormalizedMessage[]): NormalizedConversation => {
  messages.forEach((m, i) => (m.index = i));
  return { provider: 'generic', id: `c${seq++}`, title: 't', messages, warnings: [] };
};
const rule = (id: string, text: string, types: string[]): FixLine => ({ id, text, basis: '', confidence: 'high', evidence: { types, requests: 0, followUps: 0, conversations: 0, refs: [] } });
const hit = (c: NormalizedConversation, m: NormalizedMessage, type: string, followUp = true): Hit => ({ type, ruleId: `${type}.x`, conversationId: c.id, messageId: m.id, followUp, position: 0.5, count: 1 });

const long = 'word '.repeat(300).trim();
const short = 'A short answer in a few words.';

describe('replay check', () => {
  it('reads the checkable parts of a rule from its wording', () => {
    expect(checksFor(rule('rule.length', 'Default to 120 words or fewer. “Brief” means three sentences.', ['length'])).map((c) => c.what)).toEqual(['more than 120 words']);
    expect(checksFor(rule('rule.tells', 'Avoid the tells of AI writing: no em dashes, no emoji, no “delve”.', ['tells'])).map((c) => c.what)).toEqual(['em dashes', 'emoji', 'hype words']);
    expect(checksFor(rule('rule.format', 'Reply in plain text without Markdown formatting unless I ask for it.', ['format'])).map((c) => c.what)).toEqual(['Markdown formatting']);
    expect(checksFor(rule('rule.correction', 'When I correct something, use the corrected version.', ['correction']))).toEqual([]);
  });

  it('counts a follow-up as likely prevented only when the reply before it broke the rule', () => {
    const u1 = msg('user', 'Write the update.');
    const a1 = msg('assistant', long);
    const u2 = msg('user', 'Shorter please.');
    const c1 = conv([u1, a1, u2]);
    const u3 = msg('user', 'Write the note.');
    const a3 = msg('assistant', short);
    const u4 = msg('user', 'Too long, cut it.');
    const c2 = conv([u3, a3, u4]);
    const first = msg('user', 'In under 120 words, write the intro.');
    const c3 = conv([first]);
    const [r] = replayCheck([rule('rule.length', 'Default to 120 words or fewer.', ['length'])], [hit(c1, u2, 'length'), hit(c2, u4, 'length'), hit(c3, first, 'length', false)], [c1, c2, c3]);
    expect(r).toMatchObject({ ruleId: 'rule.length', followUps: 2, likely: 1, possible: 0, unlikely: 1, conversations: 2, checked: ['more than 120 words'] });
    expect(r!.text).toBe('Might have prevented 1 of 2 follow-ups.');
  });

  it('gives a range when part of the rule cannot be checked, and says so when nothing can', () => {
    const u = msg('user', 'Write it.');
    const a = msg('assistant', 'Here it is — with a dash.');
    const f = msg('user', 'Doesn’t sound like me.');
    const c = conv([u, a, f]);
    const v = msg('user', 'Write it again.');
    const b = msg('assistant', 'Plain reply.');
    const g = msg('user', 'Not my voice.');
    const d = conv([v, b, g]);
    const conversationLevel: Hit = { type: 'voice', ruleId: 'branch', conversationId: d.id, followUp: true, position: 0.5, count: 3 };
    const [voice] = replayCheck([rule('rule.voice', 'Write as me: plain verbs. No hype words, no em dashes.', ['voice'])], [hit(c, f, 'voice'), conversationLevel], [c, d]);
    expect(voice).toMatchObject({ likely: 1, possible: 3, unlikely: 0 });
    expect(voice!.text).toBe('Might have prevented 1 to 4 of 4 follow-ups.');
    const [corr] = replayCheck([rule('rule.correction', 'Use the corrected version.', ['correction'])], [hit(c, f, 'correction')], [c]);
    expect(corr!.text).toBe('Might have prevented up to 1 of 1 follow-up; the replies can’t be checked against this rule.');
  });

  it('counts a reply that passes the checks as possible, not unlikely, when the rule has more to it', () => {
    const u = msg('user', 'Write it.');
    const a = msg('assistant', 'A plain reply with nothing to flag.');
    const f = msg('user', 'This is not my voice.');
    const c = conv([u, a, f]);
    const [voice] = replayCheck([rule('rule.voice', 'Write as me: plain verbs. No hype words, no em dashes.', ['voice'])], [hit(c, f, 'voice')], [c]);
    expect(voice).toMatchObject({ likely: 0, possible: 1, unlikely: 0 });
    expect(voice!.text).toBe('Might have prevented up to 1 of 1 follow-up; the replies before them had no em dashes or hype words, so the rest of the rule would have to do it.');
  });

  it('says when there was nothing to replay', () => {
    const u = msg('user', 'Keep it under 100 words.');
    const c = conv([u]);
    const [r] = replayCheck([rule('rule.length', 'Default to 100 words or fewer.', ['length'])], [hit(c, u, 'length', false)], [c]);
    expect(r!.followUps).toBe(0);
    expect(r!.text).toMatch(/^No follow-ups to replay/);
  });
});

describe('team instructions', () => {
  it('come from a merged team report, without a voice rule', async () => {
    const { analyzeConversations, buildAggregate, mergeAggregates } = await import('@umpteenth/analyze');
    const { buildSeededExport } = await import('@umpteenth/fixtures');
    const { mergeResults, parseExport } = await import('@umpteenth/parsers');
    const { teamFixes } = await import('../src');
    const aggs = await Promise.all(
      [1, 2, 3].map(async (seed) => {
        const s = buildSeededExport({ conversations: 100, seed });
        const conversations = mergeResults([await parseExport(JSON.stringify(s.chatgpt)), await parseExport(JSON.stringify(s.claude))]).conversations;
        return buildAggregate(analyzeConversations(conversations, { timeZone: 'UTC' }));
      }),
    );
    const team = teamFixes(mergeAggregates(aggs).report);
    expect(team.rules.length).toBeGreaterThan(3);
    expect(team.rules.some((r) => r.id === 'rule.voice')).toBe(false);
    expect(team.left.map((l) => l.id)).toEqual(['voice']);
    expect(team.project.text).toContain(team.rules[0]!.text);
    expect(team.chatgpt.chars).toBeLessThanOrEqual(team.chatgpt.info.limit);
  });
});

describe('past prompts to try again', () => {
  it('are your opening messages from conversations with follow-ups, most follow-ups first', async () => {
    const { pastPrompts } = await import('../src');
    const a = conv([msg('user', 'Write the quarterly update for the board.'), msg('assistant', 'Sure.'), msg('user', 'Too long.')]);
    const b = conv([msg('user', 'Draft a reply to the vendor about pricing.'), msg('assistant', 'Here.'), msg('user', 'Shorter.'), msg('assistant', 'Ok.'), msg('user', 'Not my voice.')]);
    const c = conv([msg('user', 'Short one.'), msg('assistant', 'x'), msg('user', 'Too long.')]);
    const h = (cv: NormalizedConversation, i: number, type: string): Hit => hit(cv, cv.messages[i]!, type);
    const out = pastPrompts({ hits: [h(a, 2, 'length'), h(b, 2, 'length'), h(b, 4, 'voice'), h(c, 2, 'length')] }, [a, b, c]);
    expect(out.map((p) => p.text)).toEqual(['Draft a reply to the vendor about pricing.', 'Write the quarterly update for the board.']);
    expect(out[0]).toMatchObject({ followUps: 2, types: expect.arrayContaining(['length', 'voice']) });
  });
});
