/**
 * Skills for workflows you repeat. Format: the Agent Skills specification (agentskills.io,
 * checked 2026-11-21): a folder named like the skill, holding SKILL.md with YAML front matter.
 *   name: 1–64 chars, a–z, 0–9 and single hyphens, not starting or ending with a hyphen, equal to the folder name
 *   description: 1–1024 chars, what the skill does and when to use it
 */
import { contentWords, jaccard, scannable, STOPWORDS, type Hit } from '@afterword/detect';
import type { NormalizedConversation } from '@afterword/parsers';
import { zipSync, strToU8 } from 'fflate';
import { parse as parseYaml, stringify as stringifyYaml } from 'yaml';
import { confidenceOf, fmt, type Evidence } from './types';

export interface SkillDraft {
  name: string;
  title: string;
  description: string;
  /** Steps, drawn from your own repeated requests. */
  steps: string[];
  /** What you usually had to correct in these conversations. */
  checks: string[];
  /** "You built this by hand 12 times in 12 conversations." */
  detail: string;
  evidence: Evidence;
  confidence: ReturnType<typeof confidenceOf>;
  /** The full SKILL.md. */
  markdown: string;
}

const NAME_RE = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const MONTH = new Intl.DateTimeFormat('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' });
const MONTH_ONLY = new Intl.DateTimeFormat('en-US', { month: 'long', timeZone: 'UTC' });

/** "October to November 2025", "May 2026", or "December 2025 to March 2026". */
export function monthSpan(from: string, to: string): string {
  const a = new Date(from);
  const b = new Date(to);
  if (MONTH.format(a) === MONTH.format(b)) return MONTH.format(a);
  if (a.getUTCFullYear() === b.getUTCFullYear()) return `${MONTH_ONLY.format(a)} to ${MONTH.format(b)}`;
  return `${MONTH.format(a)} to ${MONTH.format(b)}`;
}

/** Checks a SKILL.md against the Agent Skills specification. Returns plain-language problems. */
export function validateSkill(markdown: string, folder?: string): string[] {
  const errors: string[] = [];
  const m = /^---\n([\s\S]*?)\n---\n/.exec(markdown);
  if (!m) return ['SKILL.md must start with YAML front matter between --- lines'];
  let fm: Record<string, unknown>;
  try {
    fm = (parseYaml(m[1]!) ?? {}) as Record<string, unknown>;
  } catch (e) {
    return [`The front matter is not valid YAML: ${(e as Error).message}`];
  }
  const name = fm.name;
  if (typeof name !== 'string' || !name) errors.push('name is required');
  else {
    if (name.length > 64) errors.push('name must be 64 characters or fewer');
    if (!NAME_RE.test(name)) errors.push('name may only use lowercase letters, numbers and single hyphens, and must not start or end with a hyphen');
    if (folder !== undefined && folder !== name) errors.push(`name (${name}) must match the folder name (${folder})`);
  }
  const d = fm.description;
  if (typeof d !== 'string' || !d.trim()) errors.push('description is required');
  else if (d.length > 1024) errors.push('description must be 1,024 characters or fewer');
  const allowed = new Set(['name', 'description', 'license', 'compatibility', 'metadata', 'allowed-tools']);
  for (const k of Object.keys(fm)) if (!allowed.has(k)) errors.push(`unknown front matter field: ${k}`);
  if (fm.metadata !== undefined && (typeof fm.metadata !== 'object' || Object.values(fm.metadata as object).some((v) => typeof v !== 'string'))) errors.push('metadata must map strings to strings');
  if (!markdown.slice(m[0].length).trim()) errors.push('SKILL.md needs instructions after the front matter');
  return errors;
}

export function skillName(words: string[]): string {
  const base = words
    .join('-')
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 64)
    .replace(/-$/, '');
  return base || 'repeated-workflow';
}

function firstUser(c: NormalizedConversation) {
  return c.messages.find((m) => m.role === 'user' && m.text.trim());
}

function clip(s: string, n: number): string {
  const t = s.replace(/\s+/g, ' ').trim();
  return t.length > n ? `${t.slice(0, n - 1).trimEnd()}…` : t;
}

interface Group {
  words: Set<string>;
  convs: NormalizedConversation[];
}

/**
 * Finds requests you start conversations with again and again, and drafts a skill for each:
 * your request, the follow-ups you usually add (in order), and what you usually correct.
 */
export function draftSkills(conversations: NormalizedConversation[], hits: Hit[], opts: { minRepeats?: number; max?: number } = {}): SkillDraft[] {
  const min = opts.minRepeats ?? 5;
  const groups: Group[] = [];
  for (const c of conversations) {
    const m = firstUser(c);
    if (!m) continue;
    // Questions are not workflows.
    const opening = scannable(m).text.trim();
    if (/\?\s*$/.test(opening.split('\n')[0]!) || /^(what|why|how|when|where|who|which|is|are|does|do|can|could|should|would)\b/i.test(opening)) continue;
    const words = new Set(contentWords(scannable(m).text.slice(0, 300)).slice(0, 12));
    if (words.size < 3) continue;
    const g = groups.find((x) => jaccard(x.words, words) >= 0.6);
    if (g) g.convs.push(c);
    else groups.push({ words, convs: [c] });
  }
  const hitsByConv = new Map<string, Hit[]>();
  for (const h of hits) {
    const list = hitsByConv.get(h.conversationId) ?? [];
    list.push(h);
    hitsByConv.set(h.conversationId, list);
  }

  const drafts: SkillDraft[] = [];
  const usedNames = new Set<string>();
  for (const g of groups.filter((x) => x.convs.length >= min).sort((a, b) => b.convs.length - a.convs.length).slice(0, opts.max ?? 6)) {
    const requests = g.convs.map((c) => scannable(firstUser(c)!).text);
    const counts = new Map<string, number>();
    for (const r of requests) counts.set(r, (counts.get(r) ?? 0) + 1);
    const typical = [...counts].sort((a, b) => b[1] - a[1] || a[0].length - b[0].length)[0]![0];

    // Name from the first four words that carry meaning, in the order you wrote them.
    const ordered = [...new Set(contentWords(typical).filter((w) => !STOPWORDS.has(w) && !/^\d/.test(w)))].slice(0, 4);
    let name = skillName(ordered);
    for (let i = 2; usedNames.has(name); i++) name = `${name.slice(0, 60)}-${i}`;
    usedNames.add(name);
    const title = name.replace(/-/g, ' ').replace(/^./, (c) => c.toUpperCase());

    // Follow-ups you add in at least a third of these conversations, in their usual order.
    const follow: { text: string; words: Set<string>; convs: Set<string>; positions: number[] }[] = [];
    for (const c of g.convs) {
      let turn = 0;
      for (const m of c.messages) {
        if (m.role !== 'user') continue;
        if (turn++ === 0) continue;
        const { text, words } = scannable(m);
        if (words < 3 || words > 40 || /^(thanks|thank you|perfect|great|looks good|got it|no problem)/i.test(text)) continue;
        const ws = new Set(contentWords(text));
        if (ws.size < 2) continue;
        const f = follow.find((x) => jaccard(x.words, ws) >= 0.6);
        if (f) {
          f.convs.add(c.id);
          f.positions.push(turn);
        } else follow.push({ text, words: ws, convs: new Set([c.id]), positions: [turn] });
      }
    }
    const usual = follow
      .filter((f) => f.convs.size >= Math.max(2, g.convs.length / 3))
      .sort((a, b) => a.positions.reduce((x, y) => x + y, 0) / a.positions.length - b.positions.reduce((x, y) => x + y, 0) / b.positions.length)
      .slice(0, 5);

    const typeCounts = new Map<string, number>();
    for (const c of g.convs) for (const h of hitsByConv.get(c.id) ?? []) if (h.type !== 'abandonment' && h.type !== 'regeneration') typeCounts.set(h.type, (typeCounts.get(h.type) ?? 0) + 1);
    const CHECKS: Record<string, string> = {
      voice: 'It sounds like me: plain words, first person.',
      length: 'It is as short as it can be.',
      tells: 'No filler, hype, em dashes or closing summary.',
      format: 'It keeps the format I asked for.',
      correction: 'It covers every part of my request, with the right names, dates and numbers.',
      invented: 'Every fact and source is real; anything unsure is marked.',
      handoff: 'It ends with what is left and the next action.',
      over_asking: 'Routine choices are made, not asked.',
    };
    const checks = [...typeCounts].filter(([, n]) => n >= 2).sort((a, b) => b[1] - a[1]).map(([t]) => CHECKS[t]).filter((x): x is string => !!x).slice(0, 4);

    const unquote = (t: string, n: number) => clip(t, n).replace(/[.!?]+$/, '');
    const steps = [`Do what I asked: “${unquote(typical, 160)}”.`, ...usual.map((f) => `Then, without being asked: “${unquote(f.text, 120)}”.`)];
    if (checks.length) steps.push('Check the result against the list below before you reply.');

    const dates = g.convs.map((c) => c.createdAt).filter((d): d is string => !!d).sort();
    const span = dates.length ? monthSpan(dates[0]!, dates.at(-1)!) : undefined;
    const description = clip(
      `${title}, the way I do it. Use when I ask to ${clip(typical.replace(/[.!]+$/, '').replace(/^(please |can you |could you )/i, ''), 200).replace(/^./, (c) => c.toLowerCase())}. Drawn from ${fmt(g.convs.length)} similar requests${span ? `, ${span}` : ''}.`.replace(/[<>]/g, ''),
      1024,
    );
    const detail = `Same opening request in ${fmt(g.convs.length)} conversations${span ? `, ${span}` : ''}.`;
    const evidence: Evidence = {
      types: [...typeCounts.keys()],
      requests: g.convs.length,
      followUps: usual.reduce((a, f) => a + f.convs.size, 0),
      conversations: g.convs.length,
      refs: g.convs.slice(-10).map((c) => ({ conversationId: c.id, messageId: firstUser(c)!.id })),
    };
    if (dates[0]) evidence.first = dates[0];
    if (dates.length) evidence.last = dates.at(-1)!;

    const frontMatter = stringifyYaml({ name, description, metadata: { 'generated-by': 'afterword', based_on: `${g.convs.length} conversations` } }, { lineWidth: 0 }).trim();
    const markdown = [
      '---',
      frontMatter,
      '---',
      '',
      `# ${title}`,
      '',
      `Use this when I ask for this kind of work. It follows what I asked for in ${fmt(g.convs.length)} earlier conversations, so I do not have to repeat it.`,
      '',
      '## Steps',
      '',
      ...steps.map((s, i) => `${i + 1}. ${s}`),
      ...(checks.length ? ['', '## Before you reply, check', '', ...checks.map((c) => `- ${c}`)] : []),
      '',
    ].join('\n');
    drafts.push({ name, title, description, steps, checks, detail, evidence, confidence: confidenceOf(g.convs.length, g.convs.length), markdown });
  }
  return drafts;
}

/** A zip holding the skill folder (`<name>/SKILL.md`), ready to drop into a skills directory. */
export function skillZip(skill: SkillDraft): Uint8Array {
  return zipSync({ [`${skill.name}/SKILL.md`]: strToU8(skill.markdown) });
}
