import { analyzeConversations, type AuditReport } from '@umpteenth/analyze';
import { buildSeededExport } from '@umpteenth/fixtures';
import { mergeResults, parseExport, type NormalizedConversation, type NormalizedMessage } from '@umpteenth/parsers';
import { strFromU8, unzipSync } from 'fflate';
import { beforeAll, describe, expect, it } from 'vitest';
import {
  buildInstructions,
  CHATGPT_LIMITS,
  exportMemory,
  fixesZip,
  generateFixes,
  measureVoice,
  memoryCandidates,
  skillZip,
  validateBaton,
  validateSkill,
  voiceGuide,
  type FixLine,
  type Fixes,
} from '../src';

const NOW = new Date('2026-11-21T12:00:00Z');
let conversations: NormalizedConversation[];
let report: AuditReport;
let fixes: Fixes;

beforeAll(async () => {
  const seed = buildSeededExport({ conversations: 400 });
  conversations = mergeResults([await parseExport(JSON.stringify(seed.chatgpt)), await parseExport(JSON.stringify(seed.claude))]).conversations;
  report = analyzeConversations(conversations, { timeZone: 'UTC', now: () => NOW });
  fixes = generateFixes(report, conversations, { now: NOW });
});

let seq = 0;
const msg = (role: NormalizedMessage['role'], text: string, createdAt?: string): NormalizedMessage => ({ id: `m${seq++}`, role, blocks: [{ type: 'text', text }], text, index: 0, ...(createdAt ? { createdAt } : {}) });
function conv(messages: NormalizedMessage[], createdAt = '2026-05-01T10:00:00.000Z', extra: Partial<NormalizedConversation> = {}): NormalizedConversation {
  messages.forEach((m, i) => (m.index = i));
  return { provider: 'generic', id: `c${seq++}`, title: 't', messages, warnings: [], createdAt, ...extra };
}

describe('instructions stay within each product’s limit', () => {
  it('ChatGPT, Claude preferences and Claude project instructions', () => {
    const { chatgpt, claudePreferences, claudeProject } = fixes.instructions;
    for (const r of [chatgpt, claudePreferences, claudeProject]) {
      expect(r.chars).toBe(r.text.length);
      expect(r.chars).toBeLessThanOrEqual(r.info.limit);
      expect(r.lines.length).toBeGreaterThan(3);
    }
    expect(chatgpt.info.limit).toBe(CHATGPT_LIMITS.free);
    expect(buildInstructions(fixes.rules, 'chatgpt', { chatgptPlan: 'paid' }).info.limit).toBe(5000);
  });

  it('drops the weakest lines, and lists them, when the rules do not fit', () => {
    const many: FixLine[] = Array.from({ length: 40 }, (_, i) => ({ ...fixes.rules[0]!, id: `x${i}`, text: `${'Rule text that takes room. '.repeat(3)}${i}` }));
    const r = buildInstructions(many, 'chatgpt');
    expect(r.chars).toBeLessThanOrEqual(1500);
    expect(r.dropped.length).toBeGreaterThan(0);
    expect(r.lines.length + r.dropped.length).toBe(40);
    expect(r.lines.map((l) => l.id)).toEqual(many.slice(0, r.lines.length).map((l) => l.id));
  });

  it('uses the numbers you asked for and the reference wording', () => {
    const byId = Object.fromEntries(fixes.rules.map((r) => [r.id, r]));
    expect(byId['rule.length']!.text).toMatch(/^Default to [\d,]+ words or fewer\. “Brief” means \w+ sentences?\. Never pad an answer to sound complete\.$/);
    expect(byId['rule.handoff']!.text).toBe('At the end of a long session, offer a handoff: objective, facts with dates, decisions, what is left, next action.');
    expect(byId['rule.voice']!.basis).toMatch(/^Based on [\d,]+ requests, [\d,]+ of them follow-ups$/);
    expect(byId['rule.tells']!.text).toMatch(/^Avoid the tells of AI writing: .*no em dashes/);
    expect(byId['rule.abandonment']).toBeUndefined();
  });
});

describe('every generated line links back to its evidence', () => {
  it('friction rules, agent rules and memory point at the user’s own messages', () => {
    const byKey = new Map(conversations.flatMap((c) => c.messages.map((m) => [`${c.id}/${m.id}`, m] as const)));
    const lines: FixLine[] = [...fixes.rules, ...fixes.agents.working, ...fixes.agents.beforeFinish, ...fixes.memory];
    expect(lines.length).toBeGreaterThan(8);
    for (const l of lines) {
      expect(l.basis, l.id).toMatch(/^(Based on|Stated|Asked|Corrected) [\d,]+ /);
      expect(l.evidence.requests, l.id).toBeGreaterThan(0);
      expect(l.evidence.refs.length, l.id).toBeGreaterThan(0);
      for (const ref of l.evidence.refs) expect(byKey.get(`${ref.conversationId}/${ref.messageId}`)?.role, `${l.id} → ${ref.messageId}`).toBe('user');
    }
  });

  it('voice lines say what they were measured on', () => {
    expect(fixes.voice.length).toBeGreaterThan(1);
    for (const l of fixes.voice) expect(l.basis).toMatch(/^(Measured over [\d,]+ of your messages|The assistant used these)/);
  });

  it('the CLAUDE.md and AGENTS.md blocks keep each line’s basis', () => {
    expect(fixes.agents.conversations).toBeGreaterThan(10);
    expect(fixes.claudeMd).toMatch(/^## Working with me\n- .+ <!-- Based on .+ -->/);
    expect(fixes.claudeMd.split('\n').filter((l) => l.startsWith('- ')).every((l) => /<!-- Based on [\d,]+ /.test(l))).toBe(true);
    expect(fixes.agentsMd).toContain('## Working with me');
  });
});

describe('skills', () => {
  it('drafts skills for repeated workflows, as valid SKILL.md folders', () => {
    expect(fixes.skills.length).toBeGreaterThan(0);
    for (const s of fixes.skills) {
      expect(validateSkill(s.markdown, s.name), s.name).toEqual([]);
      expect(s.steps[0]).toMatch(/^Do what I asked: “/);
      const files = unzipSync(skillZip(s));
      expect(Object.keys(files)).toEqual([`${s.name}/SKILL.md`]);
      expect(strFromU8(files[`${s.name}/SKILL.md`]!)).toBe(s.markdown);
      expect(s.evidence.requests).toBeGreaterThanOrEqual(5);
    }
  });

  it('rejects SKILL.md files that break the specification', () => {
    const ok = '---\nname: vendor-call-prep\ndescription: Prep for vendor calls. Use when I ask for call prep.\n---\n\n# Steps\n';
    expect(validateSkill(ok, 'vendor-call-prep')).toEqual([]);
    expect(validateSkill(ok, 'other-folder')).toEqual(['name (vendor-call-prep) must match the folder name (other-folder)']);
    expect(validateSkill(ok.replace('vendor-call-prep', 'Vendor--Prep'))[0]).toMatch(/lowercase letters, numbers and single hyphens/);
    expect(validateSkill(ok.replace('vendor-call-prep', 'a'.repeat(65)))).toContain('name must be 64 characters or fewer');
    expect(validateSkill(ok.replace(/description: .*/, `description: ${'x'.repeat(1025)}`))).toContain('description must be 1,024 characters or fewer');
    expect(validateSkill('# no front matter')).toEqual(['SKILL.md must start with YAML front matter between --- lines']);
    expect(validateSkill(ok.replace('---\n\n# Steps\n', '---\n'))).toContain('SKILL.md needs instructions after the front matter');
  });
});

describe('memory', () => {
  const convs = [
    conv([msg('user', 'I lead AI work at a construction-tech company and a film company. Draft the update.', '2026-03-02T09:00:00Z'), msg('assistant', 'Draft.')]),
    conv([msg('user', 'Context first. I lead AI work at a construction-tech company and a film company.', '2026-11-08T09:00:00Z'), msg('assistant', 'Ok.')]),
    conv([msg('user', 'Never send drafts until I say so.', '2026-06-01T09:00:00Z'), msg('assistant', 'Ok.')]),
    conv([msg('user', 'Draft the reply. Never send drafts until I say so.', '2026-11-09T09:00:00Z'), msg('assistant', 'Ok.')]),
    conv([msg('user', 'I lead a small team.', '2026-05-01T09:00:00Z'), msg('assistant', 'Nice. Anything else?')]),
    conv([msg('user', 'Write to the client.'), msg('assistant', 'Dear Northstar team,'), msg('user', 'Wrong, the client is Northwind, not Northstar.', '2026-10-21T09:00:00Z')]),
    // Assistant text is never a memory source.
    conv([msg('user', 'Hi there friend.'), msg('assistant', 'I lead AI work at a construction-tech company. Never send drafts until I say so.')]),
  ];
  const hits = analyzeConversations(convs, { timeZone: 'UTC' }).hits;

  it('suggests what you repeat about yourself, your standing rules and facts you corrected', () => {
    const c = memoryCandidates(convs, hits);
    expect(c.map((x) => [x.kind, x.text, x.basis])).toEqual([
      ['about-you', 'Remember that I lead AI work at a construction-tech company and a film company.', 'Stated 2 times, latest November 8'],
      ['standing-rule', 'Remember: Never send drafts until I say so.', 'Asked 2 times, latest November 9'],
      ['correction', 'Remember that the client is Northwind (not Northstar).', 'Corrected 1 time, latest October 21'],
    ]);
    expect(c.every((x) => x.keep)).toBe(true);
  });

  it('exports only the lines you keep', () => {
    const c = memoryCandidates(convs, hits);
    expect(exportMemory(c, [c[1]!.id])).toBe('Remember: Never send drafts until I say so.');
    expect(exportMemory(c).split('\n')).toHaveLength(3);
  });
});

describe('voice guide', () => {
  it('measures your own messages and lists AI words you never use', () => {
    const convs = Array.from({ length: 12 }, (_, i) =>
      conv([msg('user', `Ship the fix today. Tell Dana when it's done. Keep it short ${i}.`), msg('assistant', 'Let me delve into this and leverage a robust, seamless approach. I will delve deeper and leverage more.')]),
    );
    const p = measureVoice(convs);
    expect(p.messages).toBe(12);
    expect(p.medianSentenceWords).toBeLessThanOrEqual(5);
    expect(p.neverUsed.map((w) => w.word)).toEqual(['delve', 'leverage', 'robust', 'seamless']);
    const lines = voiceGuide(p).map((l) => l.text);
    expect(lines).toContain('Plain verbs. You never write “delve”, “leverage” or “robust”.');
    expect(lines).toContain('No em dashes, no exclamation marks, no emoji.');
    expect(lines.find((l) => l.startsWith('Short sentences.'))).toBeTruthy();
    expect(voiceGuide(measureVoice(convs.slice(0, 3)))).toEqual([]);
  });
});

describe('handoff and export', () => {
  it('produces a valid baton/v1 template with your style, constraints and suggested people', () => {
    expect(validateBaton(fixes.baton)).toEqual([]);
    expect(fixes.baton.style!.length).toBeGreaterThan(1);
    expect(fixes.baton.people!.map((p) => p.name)).toContain('Dana');
    expect(fixes.handoffPrompt).toContain('"spec": "baton/v1"');
    expect(validateBaton({ ...fixes.baton, spec: 'baton/v2', extra: 1 })).toEqual(['spec must be "baton/v1"', 'unknown field extra; extensions must start with x-']);
  });

  it('is deterministic', () => {
    expect(JSON.stringify(generateFixes(report, conversations, { now: NOW }))).toBe(JSON.stringify(fixes));
  });

  it('zips every fix, with skill folders and only the kept memory lines', () => {
    const files = unzipSync(fixesZip(fixes, []));
    expect(Object.keys(files)).toEqual(expect.arrayContaining(['instructions-chatgpt.md', 'instructions-claude.md', 'CLAUDE.md', 'AGENTS.md', 'memory.md', 'voice-guide.md', 'handoff.json', 'handoff.md', 'handoff-prompt.md']));
    for (const s of fixes.skills) expect(validateSkill(strFromU8(files[`skills/${s.name}/SKILL.md`]!), s.name)).toEqual([]);
    expect(strFromU8(files['memory.md']!)).toBe('# Memory\n\n\n');
  });
});

describe('replay check on the seeded export', () => {
  it('gives each rule an estimate no larger than its follow-ups', () => {
    expect(fixes.replay.map((r) => r.ruleId)).toEqual(fixes.rules.map((r) => r.id));
    for (const r of fixes.replay) {
      expect(r.likely + r.possible + r.unlikely).toBe(r.followUps);
      expect(r.text.length).toBeGreaterThan(10);
    }
    const length = fixes.replay.find((r) => r.ruleId === 'rule.length');
    expect(length?.checked).toEqual([expect.stringMatching(/^more than \d+ words$/)]);
  });
});
