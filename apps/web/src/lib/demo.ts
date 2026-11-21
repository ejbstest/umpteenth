/**
 * The sample report: the reference design's data (docs/design/Main.dc.html), as an audit and its
 * fixes. Used for "See a sample report" and for the side-by-side comparison with the reference.
 * Everything here is synthetic.
 */
import type { AuditReport, FrictionSummary, TimelineTick } from '@afterword/analyze';
import { corePack, type Glyph } from '@afterword/detect';
import { batonTemplate, buildInstructions, describeReplay, handoffPrompt, renderAgentsMd, renderClaudeMd, type FixLine, type Fixes, type MemoryCandidate, type PastPrompt, type SkillDraft } from '@afterword/fixes';

const MONTHS = ['2026-02', '2026-03', '2026-04', '2026-05', '2026-06', '2026-07', '2026-08', '2026-09', '2026-10', '2026-11'];
const ev = (types: string[], requests: number, followUps: number, conversations: number) => ({ types, requests, followUps, conversations, refs: [] });

interface Base {
  id: string;
  count: number;
  months: number[];
  trend: string;
  rule: string;
  basis: string;
  followUps: number;
  conversations: number;
  examples: { text: string; at: string; project?: string }[];
}

const BASE: Base[] = [
  {
    id: 'voice',
    count: 195,
    months: [8, 20, 34, 38, 30, 22, 14, 12, 9, 8],
    trend: 'Peaked in April, falling since',
    rule: 'Write as me: short declarative sentences, plain verbs, first person. No hype words, no rhetorical questions, no em dashes.',
    basis: 'Based on 195 requests, 113 of them follow-ups',
    followUps: 113,
    conversations: 138,
    examples: [
      { text: 'Rewrite this in my voice. Less formal.', at: '2026-04-09T10:00:00Z', project: 'career materials' },
      { text: 'Try again in the tone of my last email.', at: '2026-05-02T10:00:00Z', project: 'SBD project' },
      { text: 'This does not sound like me at all.', at: '2026-09-17T10:00:00Z', project: 'Artemis' },
    ],
  },
  {
    id: 'length',
    count: 101,
    months: [6, 8, 9, 10, 11, 11, 12, 11, 12, 11],
    trend: 'Steady all year',
    rule: 'Default to 120 words or fewer. “Brief” means three sentences. Never pad an answer to sound complete.',
    basis: 'Based on 101 follow-ups in 73 conversations',
    followUps: 101,
    conversations: 73,
    examples: [
      { text: 'Shorter. Half this.', at: '2026-03-14T10:00:00Z' },
      { text: 'Cut it to three sentences.', at: '2026-07-30T10:00:00Z' },
      { text: 'Too long, I will not read this.', at: '2026-10-04T10:00:00Z' },
    ],
  },
  {
    id: 'handoff',
    count: 95,
    months: [3, 4, 5, 6, 8, 9, 11, 14, 17, 18],
    trend: 'Rising since June',
    rule: 'At the end of a long session, offer a handoff: objective, facts with dates, decisions, what is left, next action.',
    basis: 'Based on 95 requests in 66 conversations',
    followUps: 71,
    conversations: 66,
    examples: [
      { text: 'Write a prompt I can paste into a new chat with all the context.', at: '2026-10-21T10:00:00Z', project: 'SBD project' },
      { text: 'Here is the background again, from the top.', at: '2026-11-09T10:00:00Z' },
      { text: 'Summarize where we are so I can continue in Claude Code.', at: '2026-11-12T10:00:00Z' },
    ],
  },
  {
    id: 'tells',
    count: 62,
    months: [2, 3, 3, 4, 5, 6, 7, 9, 11, 12],
    trend: 'Rising since July',
    rule: 'Avoid the tells of AI writing: no “delve”, no “it is not X, it is Y”, no closing summaries, no emoji.',
    basis: 'Based on 62 requests in 43 conversations',
    followUps: 58,
    conversations: 43,
    examples: [
      { text: 'Remove the em dashes and anything that sounds like AI.', at: '2026-08-22T10:00:00Z' },
      { text: 'Less robotic. Like a person wrote it.', at: '2026-10-01T10:00:00Z' },
      { text: 'Take out the summary at the end.', at: '2026-11-03T10:00:00Z' },
    ],
  },
  {
    id: 'format',
    count: 36,
    months: [2, 3, 3, 4, 4, 4, 4, 4, 4, 4],
    trend: 'Steady since April',
    rule: 'When I share an existing file, edit it in place and keep its format. Ask before changing the structure.',
    basis: 'Based on 36 requests in 32 conversations',
    followUps: 30,
    conversations: 32,
    examples: [
      { text: 'Keep the same format as the last version.', at: '2026-05-19T10:00:00Z' },
      { text: 'Edit the file I gave you. Do not start a new one.', at: '2026-08-06T10:00:00Z' },
      { text: 'That should have been a table.', at: '2026-10-15T10:00:00Z' },
    ],
  },
];

const TITLES = ['Launch note for the team', 'Pricing page copy', 'Vendor call prep', 'Board update draft', 'Cover letter, product lead', 'Lisbon offsite venues', 'CSV export button', 'Grant application tone', 'Newsletter intro', 'Q3 budget summary'];

function typeSummary(def: (typeof corePack.types)[number], base: Base | undefined): FrictionSummary {
  const perMonth = Object.fromEntries(MONTHS.map((m, i) => [m, base?.months[i] ?? 0]));
  const s: FrictionSummary = {
    id: def.id,
    label: def.label,
    short: def.short,
    color: def.color,
    glyph: def.glyph as Glyph,
    count: base?.count ?? 0,
    messages: base?.count ?? 0,
    conversations: base?.conversations ?? 0,
    followUps: base?.followUps ?? 0,
    extraTurns: base?.followUps ?? 0,
    perMonth,
    perConversation: {},
    topPhrases: [],
    examples: (base?.examples ?? []).map((e, i) => ({ text: e.text, at: e.at, title: TITLES[i] ?? 'Conversation', messageId: `${def.id}-${i}`, conversationId: `demo-${def.id}-${i}`, provider: 'chatgpt', ...(e.project ? { project: e.project } : {}) })),
    trend: base ? { direction: 'steady', text: base.trend } : { direction: 'none', text: 'Not seen' },
  };
  if (def.darkColor) s.darkColor = def.darkColor;
  if (def.shareLabel) s.shareLabel = def.shareLabel;
  if (def.headline) s.headline = def.headline;
  return s;
}

/** The reference's tick generator, reproduced exactly (same seed, same arithmetic). */
function referenceTicks(): TimelineTick[] {
  let s = 20261119;
  const rnd = () => {
    s = (s * 1103515245 + 12345) % 2147483648;
    return s / 2147483648;
  };
  const weights: Record<string, number[]> = {
    voice: [0.06, 0.14, 0.22, 0.24, 0.18, 0.12, 0.07, 0.06, 0.05, 0.04],
    length: [0.08, 0.08, 0.08, 0.08, 0.08, 0.08, 0.08, 0.08, 0.08, 0.08],
    handoff: [0.02, 0.03, 0.04, 0.05, 0.07, 0.09, 0.12, 0.16, 0.2, 0.22],
    tells: [0.01, 0.02, 0.02, 0.03, 0.04, 0.05, 0.07, 0.09, 0.11, 0.12],
    format: [0.03, 0.04, 0.04, 0.04, 0.04, 0.04, 0.04, 0.04, 0.04, 0.04],
  };
  const order = ['voice', 'length', 'handoff', 'tells', 'format'];
  const ticks: TimelineTick[] = [];
  const N = 300;
  for (let i = 0; i < N; i++) {
    const m = Math.min(9, Math.floor((i / N) * 10));
    const x = Math.pow(rnd(), 1.6);
    const r = rnd();
    let acc = 0;
    let type: string | undefined;
    for (const k of order) {
      acc += weights[k]![m]!;
      if (r < acc) {
        type = k;
        break;
      }
    }
    const inMonth = i - Math.floor((m * N) / 10);
    const dayOfMonth = 1 + Math.floor((inMonth / (N / 10)) * 27);
    ticks.push({
      id: `demo-${i}`,
      at: `${MONTHS[m]}-${String(dayOfMonth).padStart(2, '0')}T12:00:00.000Z`,
      provider: i % 7 === 0 ? 'claude' : i % 11 === 0 ? 'perplexity' : 'chatgpt',
      // Messages chosen so the log scale reproduces the reference's heights (max 200).
      messages: Math.pow(DEMO_MAX_MESSAGES, x),
      userMessages: Math.max(1, Math.round(Math.pow(DEMO_MAX_MESSAGES, x) / 2)),
      title: TITLES[i % TITLES.length]!,
      friction: type ? [{ type, position: 0.6, count: 1 }] : [],
    });
  }
  return ticks;
}

export const DEMO_MAX_MESSAGES = 200;

export function demoReport(): AuditReport {
  const types = corePack.types.map((def) => typeSummary(def, BASE.find((b) => b.id === def.id)));
  const order = ['voice', 'length', 'handoff', 'tells', 'format'];
  types.sort((a, b) => (order.indexOf(a.id) + 1 || 99) - (order.indexOf(b.id) + 1 || 99));
  const timeline = referenceTicks();
  return {
    version: 1,
    createdAt: '2026-11-21T00:00:00.000Z',
    rulePacks: [{ id: corePack.id, version: corePack.version }],
    range: { from: '2026-02-02T00:00:00.000Z', to: '2026-11-19T00:00:00.000Z', months: MONTHS },
    totals: { conversations: 2418, messages: 31_460, userMessages: 14_210, providers: { chatgpt: 1610, claude: 690, perplexity: 118 } },
    headlineTypes: order,
    types,
    timeline,
    usage: {
      conversations: 2418,
      messages: 31_460,
      userMessages: 14_210,
      timeZone: 'UTC',
      busiestMonth: { month: '2026-05', conversations: 312 },
      longestThread: { id: 'demo-long', title: 'Pricing page copy', messages: 212, at: '2026-05-14T12:00:00.000Z' },
      medianThreadLength: 8,
      providerMix: MONTHS.map((month, i) => ({ month, counts: { chatgpt: 140 + i * 4, claude: 40 + i * 7, perplexity: 8 + (i % 3) } })),
      hourOfDay: [3, 1, 0, 0, 0, 2, 18, 64, 140, 190, 205, 188, 120, 160, 196, 182, 150, 112, 70, 54, 48, 40, 22, 9],
      dayOfWeek: [420, 455, 440, 410, 360, 120, 96],
      categories: [
        { id: 'writing', label: 'Writing', conversations: 980 },
        { id: 'meeting', label: 'Meeting prep', conversations: 420 },
        { id: 'research', label: 'Research', conversations: 380 },
        { id: 'coding', label: 'Coding', conversations: 310 },
        { id: 'career', label: 'Career', conversations: 180 },
        { id: 'data', label: 'Data', conversations: 148 },
      ],
      mostReasked: { text: 'Prep me for my call with the vendor.', count: 98, first: '2026-02-11T00:00:00.000Z', last: '2026-11-18T00:00:00.000Z', conversationIds: [] },
    },
    hits: [],
    warnings: [],
  };
}

export function demoFixes(): Fixes {
  const rules: FixLine[] = BASE.map((b) => ({ id: `rule.${b.id}`, text: b.rule, basis: b.basis, evidence: ev([b.id], b.count, b.followUps, b.conversations), confidence: 'high' }));
  const voice: FixLine[] = [
    'Short sentences. Rarely more than 25 words.',
    'Plain verbs. You never write “leverage”, “utilize” or “delve”.',
    'You lead with the decision, then the reason.',
    'No em dashes, no exclamation marks, no emoji.',
  ].map((text, i) => ({ id: `voice.${i}`, text, basis: 'Measured over 6,240 of your messages', evidence: ev([], 6240, 0, 0), confidence: 'high' }));
  const agentLine = (id: string, text: string, basis: string): FixLine => ({ id, text, basis, evidence: ev(['over_asking'], 25, 25, 19), confidence: 'high' });
  const agents = {
    conversations: 12,
    working: [
      agentLine('agents.decide', 'Decide production settings yourself: format, model, which asset.', 'Based on 448 agent questions you answered, 25 of them “you decide”'),
      agentLine('agents.ask', 'Ask before anything that changes numbers or commitments going to other people.', 'Based on 448 agent questions you answered, 25 of them “you decide”'),
      agentLine('agents.in-place', 'Edit existing files in place. Keep their structure.', 'Based on 36 requests in 32 conversations'),
      agentLine('agents.options', 'When you give options, give two or three and name your pick.', 'Based on 286 requests for options'),
    ],
    beforeFinish: [agentLine('agents.handoff', 'Write a handoff: objective, facts with dates, decisions, what is left, next action.', 'Based on 95 requests in 66 conversations')],
  };
  const memory: MemoryCandidate[] = [
    ['about-you', 'Remember that I lead AI work at a construction-tech company and a film company.', 'From your career materials, latest November 8'],
    ['standing-rule', 'Remember that drafts are not sent until I say so.', 'Corrected 3 times, latest November 9'],
    ['about-you', 'Remember that v0 is the only approved prototyping tool for internal data.', 'Stated September 2'],
    ['standing-rule', 'Remember to give two or three options and name your pick.', 'Asked for options 286 times'],
  ].map(([kind, text, basis], i) => ({ id: `memory.${i}`, kind: kind as MemoryCandidate['kind'], text: text!, basis: basis!, evidence: ev([], 3, 0, 3), confidence: 'medium', keep: true }));
  const skill = (name: string, title: string, detail: string, description: string, steps: string[]): SkillDraft => ({
    name,
    title,
    description,
    detail,
    steps,
    checks: [],
    evidence: ev([], 98, 0, 98),
    confidence: 'high',
    markdown: `---\nname: ${name}\ndescription: ${description}\n---\n\n# ${title}\n\n## Steps\n\n${steps.map((s, i) => `${i + 1}. ${s}`).join('\n')}\n`,
  });
  const skills = [
    skill('meeting-prep-pack', 'Meeting prep pack', 'You built this by hand 192 times in 98 conversations.', 'Prepares a meeting pack the way I do it. Use when I ask to prep me for a call or meeting.', ['Do what I asked: “Prep me for my call with the vendor”.', 'Then, without being asked: “Add the attendees and what each one wants”.', 'Then, without being asked: “Put the three decisions we need at the top”.']),
    skill('application-pack', 'Application pack', 'Same opening request in 12 conversations, October to November 2025.', 'Drafts a job application pack. Use when I ask for a cover letter and tailored resume summary for a role.', ['Do what I asked: “Draft a cover letter for this role”.', 'Then, without being asked: “Tailor the resume summary to the posting”.']),
  ];
  const baton = batonTemplate([], rules, voice, new Date('2026-11-21T00:00:00Z'));
  baton.project = 'SBD project';
  baton.people = [
    { name: 'Dana', role: '', facts: [], last_verified: '' },
    { name: 'Priya', role: '', facts: [], last_verified: '' },
  ];
  return {
    rules,
    instructions: {
      chatgpt: buildInstructions(rules, 'chatgpt'),
      claudePreferences: buildInstructions(rules, 'claude-preferences'),
      claudeProject: buildInstructions(rules, 'claude-project'),
    },
    agents,
    claudeMd: renderClaudeMd(agents, { evidence: false }),
    agentsMd: renderAgentsMd(agents, { evidence: false }),
    memory,
    skills,
    voiceProfile: { messages: 6240, sentences: 21000, medianSentenceWords: 9, p90SentenceWords: 22, rates: { emDash: 0, exclamation: 0.01, emoji: 0, semicolon: 0.02, question: 0.2, bullets: 0.03, lowercaseStart: 0.1, contractions: 0.2 }, neverUsed: [] },
    voice,
    baton,
    handoffPrompt: handoffPrompt(baton),
    replay: BASE.map((b) => {
      // Sample shares: checkable rules (length, tells, format) split into likely and already
      // followed; the rest are possible only, as the real check would report them.
      const split: Record<string, [number, number, number]> = { voice: [0.32, 0.68, 0], length: [0.58, 0, 0.42], handoff: [0, 1, 0], tells: [0.71, 0, 0.29], format: [0.25, 0.75, 0] };
      const [l, , u] = split[b.id] ?? [0, 1, 0];
      const likely = Math.round(b.followUps * l);
      const unlikely = Math.round(b.followUps * u);
      const possible = b.followUps - likely - unlikely;
      const checked = { voice: ['em dashes', 'hype words'], length: ['more than 120 words'], tells: ['em dashes', 'closing summaries'], format: ['long answers without a list'] }[b.id as 'voice'] ?? [];
      return { ruleId: `rule.${b.id}`, followUps: b.followUps, likely, possible, unlikely, conversations: b.conversations, checked, text: describeReplay(likely, possible, unlikely, checked) };
    }),
  };
}

/** An earlier sample audit, before the rules were added, for the comparison screen. */
export function demoEarlierReport(): AuditReport {
  const r = demoReport();
  const scale: Record<string, number> = { voice: 2.4, length: 1.1, handoff: 0.6, tells: 0.9, format: 1.5 };
  const months = ['2025-08', '2025-09', '2025-10', '2025-11', '2025-12', '2026-01'];
  return {
    ...r,
    createdAt: '2026-01-31T00:00:00.000Z',
    range: { from: '2025-08-01T00:00:00.000Z', to: '2026-01-30T00:00:00.000Z', months },
    totals: { ...r.totals, conversations: 1210 },
    types: r.types.map((t) => {
      const count = Math.round(t.count * (scale[t.id] ?? 1) * 0.5);
      return { ...t, count, conversations: Math.round(count * 0.7), perMonth: Object.fromEntries(months.map((m, i) => [m, Math.round((count / 6) * (0.8 + (i % 3) * 0.2))])) };
    }),
    timeline: r.timeline.map((t, i) => ({ ...t, id: `earlier-${i}`, at: `${months[Math.min(5, Math.floor(i / 50))]}-${String(1 + (i % 28)).padStart(2, '0')}T12:00:00.000Z` })),
  };
}

/** Sample opening requests for the before-and-after check on the sample report. */
export function demoPrompts(): PastPrompt[] {
  return [
    { conversationId: 'demo-p1', text: 'Write a short update for the team about the pricing page launch moving to next Thursday.', title: 'Pricing page launch', at: '2026-10-14T09:12:00Z', types: ['length', 'voice'], followUps: 4 },
    { conversationId: 'demo-p2', text: 'Draft a reply to the vendor asking for the revised quote by Friday.', title: 'Vendor quote', at: '2026-09-30T15:40:00Z', types: ['voice', 'tells'], followUps: 3 },
    { conversationId: 'demo-p3', text: 'Summarize these meeting notes into the three decisions we need to make.', title: 'Meeting notes', at: '2026-08-21T11:05:00Z', types: ['format'], followUps: 2 },
  ];
}
