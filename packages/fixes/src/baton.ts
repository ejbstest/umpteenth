/**
 * A Baton handoff template (spec: docs/specs/03-baton.md, `baton/v1`), pre-filled with your
 * recurring projects, people you mention often, your voice rules and your standing constraints.
 */
import { scannable } from '@afterword/detect';
import type { NormalizedConversation } from '@afterword/parsers';
import type { FixLine } from './types';

export interface Baton {
  spec: 'baton/v1';
  id: string;
  project: string;
  updated_at: string;
  parent?: string;
  objective: string;
  next_action: string;
  facts: { text: string; source?: string; as_of: string }[];
  remaining: string[];
  completed?: string[];
  failed_approaches?: { what: string; why_failed: string }[];
  decisions?: { decision: string; by?: string; date: string; rationale?: string }[];
  open_questions?: string[];
  artifacts?: { ref: string; role?: string; status?: string }[];
  people?: { name: string; role?: string; org?: string; facts: { text: string; as_of: string }[]; last_verified?: string }[];
  commitments?: { what: string; to?: string; due?: string; status: 'drafted' | 'sent' | 'done' | 'dropped'; sent_at?: string }[];
  constraints?: string[];
  style?: string[];
  sensitivity?: 'public' | 'internal' | 'confidential';
  tool_hints?: Record<string, string>;
  [k: `x-${string}`]: unknown;
}

const REQUIRED = ['spec', 'id', 'project', 'updated_at', 'objective', 'next_action', 'facts', 'remaining'] as const;

/** Checks the required fields and types of a baton/v1 object. */
export function validateBaton(b: unknown): string[] {
  const errors: string[] = [];
  if (!b || typeof b !== 'object') return ['A baton must be a JSON object'];
  const o = b as Record<string, unknown>;
  for (const k of REQUIRED) if (!(k in o)) errors.push(`${k} is required`);
  if (o.spec !== 'baton/v1') errors.push('spec must be "baton/v1"');
  for (const k of ['id', 'project', 'updated_at', 'objective', 'next_action'] as const) if (k in o && typeof o[k] !== 'string') errors.push(`${k} must be text`);
  if ('facts' in o && !Array.isArray(o.facts)) errors.push('facts must be a list');
  if ('remaining' in o && !Array.isArray(o.remaining)) errors.push('remaining must be a list');
  if (typeof o.updated_at === 'string' && Number.isNaN(Date.parse(o.updated_at))) errors.push('updated_at must be an ISO 8601 date');
  for (const k of Object.keys(o)) {
    const known = ['spec', 'id', 'project', 'updated_at', 'parent', 'objective', 'next_action', 'facts', 'remaining', 'completed', 'failed_approaches', 'decisions', 'open_questions', 'artifacts', 'people', 'commitments', 'constraints', 'style', 'sensitivity', 'tool_hints'];
    if (!known.includes(k) && !k.startsWith('x-')) errors.push(`unknown field ${k}; extensions must start with x-`);
  }
  return errors;
}

// Capitalized words that are not people: weekdays, months, common products and words.
const NOT_NAMES = new Set(
  'I Monday Tuesday Wednesday Thursday Friday Saturday Sunday January February March April May June July August September October November December Claude ChatGPT GPT Gemini Codex Cursor Perplexity Slack Google Microsoft Apple Notion Excel Word Python React SQL CSV API PDF AI LinkedIn Spanish French English EU US UK Q1 Q2 Q3 Q4 OK Thanks Hi Hey Please The This That Here There Also Now Then Yes No'.split(' '),
);

/** Names you mention in several conversations. Suggestions only: you confirm them. */
export function recurringPeople(conversations: NormalizedConversation[], minConversations = 3): { name: string; conversations: number }[] {
  const seen = new Map<string, Set<string>>();
  for (const c of conversations) {
    for (const m of c.messages) {
      if (m.role !== 'user') continue;
      const text = scannable(m).text;
      // A capitalized word that does not start a sentence.
      for (const match of text.matchAll(/(?<![.!?]\s|^|\n)\b([A-Z][a-z]{2,}(?:\s[A-Z][a-z]{2,})?)\b/g)) {
        const name = match[1]!;
        if (name.split(' ').some((w) => NOT_NAMES.has(w))) continue;
        const set = seen.get(name) ?? new Set();
        set.add(c.id);
        seen.set(name, set);
      }
    }
  }
  return [...seen]
    .map(([name, s]) => ({ name, conversations: s.size }))
    .filter((p) => p.conversations >= minConversations)
    .sort((a, b) => b.conversations - a.conversations)
    .slice(0, 8);
}

export function recurringProjects(conversations: NormalizedConversation[]): { name: string; conversations: number; last?: string }[] {
  const m = new Map<string, { n: number; last?: string }>();
  for (const c of conversations) {
    if (!c.project) continue;
    const e = m.get(c.project) ?? { n: 0 };
    e.n++;
    if (c.createdAt && (!e.last || c.createdAt > e.last)) e.last = c.createdAt;
    m.set(c.project, e);
  }
  return [...m]
    .map(([name, e]) => ({ name, conversations: e.n, ...(e.last ? { last: e.last } : {}) }))
    .sort((a, b) => b.conversations - a.conversations);
}

/**
 * A handoff template to fill in at the end of a session. The objective and next action are left
 * for you (or the assistant) to write; everything Afterword could measure is filled in.
 */
export function batonTemplate(conversations: NormalizedConversation[], rules: FixLine[], voice: FixLine[], now: Date = new Date()): Baton {
  const projects = recurringProjects(conversations);
  const people = recurringPeople(conversations);
  const project = projects[0]?.name ?? 'my-project';
  const constraintIds = new Set(['rule.format', 'rule.correction', 'rule.invented', 'rule.over_asking']);
  const baton: Baton = {
    spec: 'baton/v1',
    id: `${project.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'project'}-${now.toISOString().slice(0, 10)}`,
    project,
    updated_at: now.toISOString(),
    objective: '',
    next_action: '',
    facts: [],
    remaining: [],
    decisions: [],
    open_questions: [],
    people: people.map((p) => ({ name: p.name, role: '', facts: [], last_verified: '' })),
    commitments: [],
    constraints: rules.filter((r) => constraintIds.has(r.id)).map((r) => r.text),
    style: [...rules.filter((r) => r.id === 'rule.voice' || r.id === 'rule.length' || r.id === 'rule.tells').map((r) => r.text), ...voice.map((v) => v.text)],
    sensitivity: 'internal',
    'x-afterword': {
      note: 'Fill in objective, next_action, facts and remaining at the end of a session. People are suggestions from names you mention often; check them.',
      projects,
      people_suggested_from: people.map((p) => `${p.name}: mentioned in ${p.conversations} conversations`),
    },
  };
  return baton;
}

/** The prompt to paste at the end of a session so the assistant fills in the template. */
export function handoffPrompt(baton: Baton): string {
  return [
    'Before we stop, write a handoff I can paste into another chat or tool.',
    'Fill in this baton/v1 JSON: objective, next_action, facts (each with as_of date), decisions, what is remaining, and any commitments with their status.',
    'Keep my constraints and style lines as they are. Return only the JSON.',
    '',
    '```json',
    JSON.stringify(baton, null, 2),
    '```',
  ].join('\n');
}

/** A Markdown view of a baton, for reading. */
export function renderBaton(b: Baton): string {
  const list = (title: string, items: string[] | undefined) => (items?.length ? [`## ${title}`, ...items.map((i) => `- ${i}`), ''] : []);
  return [
    `# Handoff: ${b.project}`,
    '',
    `Updated ${b.updated_at.slice(0, 10)}`,
    '',
    `**Objective:** ${b.objective || '(fill in)'}`,
    '',
    `**Next action:** ${b.next_action || '(fill in)'}`,
    '',
    ...list('Facts', b.facts.map((f) => `${f.text} (as of ${f.as_of})`)),
    ...list('Remaining', b.remaining),
    ...list('People', b.people?.map((p) => p.name)),
    ...list('Constraints', b.constraints),
    ...list('Style', b.style),
  ].join('\n');
}
