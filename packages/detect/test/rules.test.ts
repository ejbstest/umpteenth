import type { NormalizedConversation, NormalizedMessage } from '@umpteenth/parsers';
import { describe, expect, it } from 'vitest';
import { compileRules, corePack, detectConversation, validateRulePack } from '../src';

const rules = compileRules([corePack]);

let seq = 0;
function msg(role: NormalizedMessage['role'], text: string): NormalizedMessage {
  return { id: `m${seq++}`, role, blocks: [{ type: 'text', text }], text, index: 0 };
}
function conv(...messages: NormalizedMessage[]): NormalizedConversation {
  messages.forEach((m, i) => (m.index = i));
  return { provider: 'generic', id: `c${seq++}`, title: 't', messages, warnings: [], createdAt: '2026-05-01T10:00:00.000Z' };
}
/** Types hit on the user's follow-up `text`, after a neutral first turn and reply. */
function followUpTypes(text: string, assistant = 'Here is a draft of the update for the team.'): string[] {
  const last = msg('user', text);
  const c = conv(msg('user', 'Draft an update for the team about the launch.'), msg('assistant', assistant), last);
  return [...new Set(detectConversation(c, rules).filter((h) => h.messageId === last.id).map((h) => h.type))].filter((t) => t !== 'abandonment').sort();
}

describe('core rule pack', () => {
  it('is valid', () => {
    expect(validateRulePack(corePack)).toEqual([]);
  });

  it('has the five headline types with the prompt colors and glyphs', () => {
    const want = { voice: ['#2F5BD3', 'circle'], length: ['#0B6F69', 'square'], handoff: ['#9A5208', 'diamond'], tells: ['#8A4FC7', 'triangle'], format: ['#5C6B2E', 'cross'] };
    for (const [id, [color, glyph]] of Object.entries(want)) {
      const t = corePack.types.find((x) => x.id === id)!;
      expect([t.color, t.glyph]).toEqual([color, glyph]);
    }
    expect(corePack.headlineTypes).toEqual(['voice', 'length', 'handoff', 'tells', 'format']);
    const dark = Object.fromEntries(corePack.types.filter((t) => corePack.headlineTypes!.includes(t.id)).map((t) => [t.id, t.darkColor]));
    expect(dark).toEqual({ voice: '#8FA8F5', length: '#4FC2B8', handoff: '#E0A35A', tells: '#C39BEF', format: '#B5C27A' });
  });

  it('reports invalid packs in plain language', () => {
    expect(validateRulePack({ id: 'X', version: '1', types: [{ id: 'a', label: '', short: 's', color: 'blue', glyph: 'blob', rules: [{ id: 'r', regex: '(' }] }] })).toEqual([
      'id: use lowercase letters, numbers and dashes',
      'version: use semantic versioning, such as 1.0.0',
      'types[0] (a): label is required',
      'types[0] (a): color must be a hex color such as #2F5BD3',
      'types[0] (a): glyph must be one of circle, square, diamond, triangle, cross, bar, ring, hexagon, pentagon, slash, star',
      expect.stringMatching(/^types\[0\] \(a\)\.rules\[0\]: invalid regex/),
    ]);
  });
});

describe('phrases', () => {
  const cases: [string, string[]][] = [
    // voice
    ['Rewrite this in my voice. Less formal.', ['voice']],
    ['This does not sound like me at all.', ['voice']],
    ["Doesn’t sound like me.", ['voice']],
    ['Try again in the tone of my last email.', ['voice']],
    ['Write it the way I talk.', ['voice']],
    // length
    ['Shorter. Half this.', ['length']],
    ['Too long, I will not read this.', ['length']],
    ['Cut it to three sentences.', ['length']],
    ['tl;dr please', ['length']],
    ['Make it more concise', ['length']],
    // handoff
    ['Write a prompt I can paste into a new chat with all the context.', ['handoff']],
    ['Summarize where we are so I can continue in Claude Code.', ['handoff']],
    ['Here is the background again, from the top.', ['handoff']],
    ['Let me catch you up on the project.', ['handoff']],
    // tells
    ['Remove the em dashes and anything that sounds like AI.', ['tells']],
    ['Less robotic. Like a person wrote it.', ['tells']],
    ['Take out the summary at the end.', ['tells']],
    ['Cut the fluff.', ['tells']],
    ["Stop saying delve.", ['tells']],
    // format
    ['Keep the same format as the last version.', ['format']],
    ['Edit the file I gave you. Do not start a new one.', ['format']],
    ['That should have been a table.', ['format']],
    ['Put it in a table please', ['format']],
    ['Not a doc, just paste it here.', ['format']],
    // correction
    ['No, that is the old date.', ['correction']],
    ["That's wrong, the launch is May 12.", ['correction']],
    ['You forgot the budget line.', ['correction']],
    ['I said Tuesday, not Thursday.', ['correction']],
    ['Not what I asked for.', ['correction']],
    // invented
    ["That's not true, there's no such law.", ['invented']],
    ['Where did you get that number?', ['invented']],
    ['You made that up.', ['invented']],
    ['Source?', ['invented']],
    ['That function does not exist in pandas.', ['invented']],
    // regeneration asked in words
    ['Try again.', ['regeneration']],
    ['Give me another version', ['regeneration']],
    // near misses: none of these are friction
    ['No problem, thanks!', []],
    ['No rush on this one.', []],
    ['Great. Now do the same for the second section.', []],
    ['Make it longer and add two examples.', []],
    ['Can you add a table of contents?', []],
    ['Where did the idea for the opening come from? I like it.', []],
    ['Yes, continue.', []],
    ['Prep me for my next conversation with the vendor.', []],
    ['I said yes to the speaking slot, so draft a bio.', ['correction']], // a known false positive of "I said", kept visible
  ];
  for (const [text, want] of cases) {
    it(`${JSON.stringify(text)} → ${want.join(', ') || 'nothing'}`, () => {
      expect(followUpTypes(text)).toEqual(want);
    });
  }
});

describe('context conditions', () => {
  it('counts "you decide" only after the assistant asked a question', () => {
    expect(followUpTypes('You decide.', 'Should I use the short title or the long one?')).toEqual(['over_asking']);
    expect(followUpTypes('You decide.', 'Here is the draft.')).toEqual([]);
    expect(followUpTypes('Whatever you think is best, honestly.', 'Want bullets or prose?')).toEqual(['over_asking']);
  });

  it('counts "as a table" only as a follow-up, but "keep the same format" anywhere', () => {
    const first = msg('user', 'List the vendors as a table.');
    expect(detectConversation(conv(first, msg('assistant', 'Done.')), rules)).toEqual([]);
    const first2 = msg('user', 'Keep the same format as last time: three venues in Lisbon.');
    expect(detectConversation(conv(first2, msg('assistant', 'Done.')), rules).map((h) => h.type)).toEqual(['format']);
  });

  it('never reads assistant or system messages', () => {
    const c = conv(
      msg('system', 'Write in my voice. Keep it shorter. No em dashes. That is wrong.'),
      msg('user', 'Draft the launch note.'),
      msg('assistant', 'Here is a shorter version in your voice, without em dashes. That sounds like AI? You decide.'),
      msg('user', 'Thanks, that works.'),
    );
    expect(detectConversation(c, rules)).toEqual([]);
  });

  it('ignores code blocks and quoted lines in user messages', () => {
    const user: NormalizedMessage = {
      id: 'code',
      role: 'user',
      blocks: [
        { type: 'text', text: '> Here is a shorter version in your voice.\nThanks, looks good.' },
        { type: 'code', code: '// make it shorter, no em dashes' },
      ],
      text: '',
      index: 0,
    };
    expect(detectConversation(conv(msg('user', 'Draft it.'), msg('assistant', 'Draft.'), user), rules)).toEqual([]);
  });

  it('reads only the start and end of very long pasted messages', () => {
    const pasted = `Please proofread this.\n\n${'The report covers our quarterly results in detail. '.repeat(40)}Too long and wordy, the board said.${' More detail follows here.'.repeat(40)}\n\nThanks!`;
    expect(followUpTypes(pasted)).toEqual([]);
    expect(followUpTypes(`${pasted}\n\nAlso, this is too long. Shorter please.`)).toEqual(['length']);
  });

  it('adds persona names from settings', () => {
    const withPersona = compileRules([corePack], { personaNames: ['Sam Rivera'] });
    const last = msg('user', "Make it sound like Sam Rivera's voice.");
    const c = conv(msg('user', 'Draft it.'), msg('assistant', 'Draft.'), last);
    expect(detectConversation(c, withPersona).map((h) => h.type)).toContain('voice');
    expect(followUpTypes('Make it like Sam Rivera wrote it.')).toEqual([]);
  });
});

describe('structural detectors', () => {
  it('counts a repeated instruction as a correction', () => {
    const c = conv(
      msg('user', 'List the five vendors with prices and delivery dates.'),
      msg('assistant', 'Here are three vendors.'),
      msg('user', 'List the five vendors with their prices and delivery dates.'),
    );
    const hits = detectConversation(c, rules);
    // The thread also ends right after it, so it counts as abandoned too.
    expect(hits.map((h) => [h.type, h.ruleId])).toEqual([
      ['correction', 'correction.repeat'],
      ['abandonment', 'abandonment.after-correction'],
    ]);
  });

  it('counts regenerations and edits from branches, once per conversation', () => {
    const c = { ...conv(msg('user', 'Draft it.'), msg('assistant', 'Draft.')), regenerations: 2, edits: 1 };
    const hits = detectConversation(c, rules);
    expect(hits).toEqual([expect.objectContaining({ type: 'regeneration', ruleId: 'regeneration.branches', count: 3, position: 1 })]);
  });

  it('marks a thread abandoned when it ends right after a correction, without thanks', () => {
    const ended = conv(msg('user', 'Draft the bio.'), msg('assistant', 'Bio.'), msg('user', 'Shorter. Half this.'), msg('assistant', 'Shorter bio.'));
    expect(detectConversation(ended, rules).map((h) => h.type).sort()).toEqual(['abandonment', 'length']);
    const thanked = conv(msg('user', 'Draft the bio.'), msg('assistant', 'Bio.'), msg('user', 'Shorter. Half this.'), msg('assistant', 'Shorter bio.'), msg('user', 'Perfect, thanks.'));
    expect(detectConversation(thanked, rules).map((h) => h.type)).toEqual(['length']);
    const shorterAndThanks = conv(msg('user', 'Draft the bio.'), msg('assistant', 'Bio.'), msg('user', 'Thanks! Maybe a bit shorter though.'));
    expect(detectConversation(shorterAndThanks, rules).map((h) => h.type)).toEqual(['length']);
    const firstTurnOnly = conv(msg('user', 'Rewrite this in my voice: hello all.'), msg('assistant', 'Hi all.'));
    expect(detectConversation(firstTurnOnly, rules).map((h) => h.type)).toEqual(['voice']);
  });

  it('records where in the thread each hit happened', () => {
    const c = conv(msg('user', 'Draft it.'), msg('assistant', 'Draft.'), msg('user', 'Shorter.'), msg('assistant', 'Short.'), msg('user', 'Thanks.'));
    const [h] = detectConversation(c, rules);
    expect(h).toMatchObject({ type: 'length', userTurn: 1, followUp: true, position: 0.5, match: 'Shorter' });
  });
});
