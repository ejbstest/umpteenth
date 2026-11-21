/**
 * M2 acceptance: on seeded exports with at least 5 examples per type, every friction type is
 * detected with recall ≥ 90% and precision ≥ 85%. Three seeds. Prints the table, adds it to the
 * CI job summary, and reports held-out phrasings (never used to tune the rules) without gating.
 */
import { DEV_SET, FRICTION_TYPES, HELD_OUT } from '@umpteenth/fixtures';
import { compileRules, corePack, detectConversation } from '@umpteenth/detect';
import type { NormalizedConversation } from '@umpteenth/parsers';
import { appendFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { analyzeConversations } from '../src';
import { seededConversations } from './seeded';

type Row = { type: string; seeded: number; tp: number; fp: number; fn: number };
const pct = (x: number) => `${(x * 100).toFixed(1)}%`;

async function score(seedValue: number, misses: string[]): Promise<{ rows: Row[]; conversations: number; labeled: number }> {
  const { seed, conversations } = await seededConversations({ conversations: 400, seed: seedValue });
  const report = analyzeConversations(conversations, { timeZone: 'UTC' });
  const text = new Map(conversations.flatMap((c) => c.messages.map((m) => [m.id, m.text] as const)));
  const rows: Row[] = [];
  for (const type of FRICTION_TYPES) {
    const expected = new Set(Object.entries(seed.labels).filter(([, l]) => l.includes(type)).map(([id]) => id));
    const predicted = new Set(report.hits.filter((h) => h.type === type && h.messageId).map((h) => h.messageId!));
    const row: Row = { type, seeded: expected.size, tp: 0, fp: 0, fn: 0 };
    for (const id of predicted) {
      if (!(id in seed.labels)) continue;
      if (expected.has(id)) row.tp++;
      else {
        row.fp++;
        misses.push(`seed ${seedValue} FP ${type}: ${JSON.stringify(text.get(id))}`);
      }
    }
    for (const id of expected) {
      if (!predicted.has(id)) {
        row.fn++;
        misses.push(`seed ${seedValue} FN ${type}: ${JSON.stringify(text.get(id))}`);
      }
    }
    if (type === 'regeneration') {
      const got: Record<string, number> = {};
      for (const h of report.hits) if (h.type === type && !h.messageId) got[h.conversationId] = h.count;
      for (const id of new Set([...Object.keys(got), ...Object.keys(seed.branchEvents)])) {
        const e = seed.branchEvents[id] ?? 0;
        const g = got[id] ?? 0;
        row.tp += Math.min(e, g);
        row.fp += Math.max(0, g - e);
        row.fn += Math.max(0, e - g);
        row.seeded += e;
      }
    }
    rows.push(row);
  }
  return { rows, conversations: conversations.length, labeled: Object.keys(seed.labels).length };
}

function heldOut(set: Record<string, string[]> = HELD_OUT): { type: string; hit: number; total: number; missed: string[] }[] {
  const rules = compileRules([corePack]);
  return Object.entries(set).map(([type, phrases]) => {
    const missed: string[] = [];
    let hit = 0;
    for (const p of phrases) {
      const assistant = type === 'over_asking' ? 'Here are two options. Which one do you want?' : 'Here is the draft.';
      const c: NormalizedConversation = {
        provider: 'generic',
        id: 'h',
        title: 'h',
        warnings: [],
        messages: [
          { id: 'u0', role: 'user', blocks: [{ type: 'text', text: 'Draft the update.' }], text: 'Draft the update.', index: 0 },
          { id: 'a0', role: 'assistant', blocks: [{ type: 'text', text: assistant }], text: assistant, index: 1 },
          { id: 'u1', role: 'user', blocks: [{ type: 'text', text: p }], text: p, index: 2 },
        ],
      };
      if (detectConversation(c, rules).some((h) => h.type === type && h.messageId === 'u1')) hit++;
      else missed.push(p);
    }
    return { type, hit, total: phrases.length, missed };
  });
}

it('detects every friction type with ≥90% recall and ≥85% precision', async () => {
  const misses: string[] = [];
  const runs = await Promise.all([20261121, 7, 424242].map((s) => score(s, misses)));
  const total = new Map<string, Row>();
  for (const run of runs) {
    for (const r of run.rows) {
      const t = total.get(r.type) ?? { type: r.type, seeded: 0, tp: 0, fp: 0, fn: 0 };
      t.seeded += r.seeded;
      t.tp += r.tp;
      t.fp += r.fp;
      t.fn += r.fn;
      total.set(r.type, t);
    }
  }
  const held = heldOut();
  const heldByType = new Map(held.map((h) => [h.type, h]));
  const devByType = new Map(heldOut(DEV_SET).map((h) => [h.type, h]));
  const conversations = runs.reduce((a, r) => a + r.conversations, 0);
  const labeled = runs.reduce((a, r) => a + r.labeled, 0);
  const table = [
    `### Detector accuracy`,
    '',
    `Seeded exports: 3 seeds, ${conversations} conversations, ${labeled} labeled user messages. Development set: the first held-out phrasings, since used to broaden the rules. Held-out: a second set written before that change and never used for tuning (reported, not gated).`,
    '',
    '| Type | Seeded | True pos. | False pos. | Missed | Recall | Precision | Dev set | Held-out |',
    '|---|---:|---:|---:|---:|---:|---:|---:|---:|',
    ...[...total.values()].map((r) => {
      const h = heldByType.get(r.type);
      const dv = devByType.get(r.type);
      return `| ${r.type} | ${r.seeded} | ${r.tp} | ${r.fp} | ${r.fn} | ${pct(r.tp / Math.max(1, r.tp + r.fn))} | ${pct(r.tp / Math.max(1, r.tp + r.fp))} | ${dv ? `${dv.hit}/${dv.total}` : 'n/a'} | ${h ? `${h.hit}/${h.total}` : 'n/a'} |`;
    }),
  ].join('\n');
  const heldMisses = held.flatMap((h) => h.missed.map((m) => `held-out miss ${h.type}: ${JSON.stringify(m)}`));
  console.log(`${table}\n\n${[...misses.slice(0, 30), ...heldMisses].join('\n')}`);
  mkdirSync('test-results', { recursive: true });
  writeFileSync('test-results/accuracy.md', `${table}\n`);
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${table}\n\n`);

  for (const r of total.values()) {
    expect(r.seeded, `${r.type}: at least 5 seeded examples`).toBeGreaterThanOrEqual(15);
    expect(r.tp / Math.max(1, r.tp + r.fn), `${r.type} recall`).toBeGreaterThanOrEqual(0.9);
    expect(r.tp / Math.max(1, r.tp + r.fp), `${r.type} precision`).toBeGreaterThanOrEqual(0.85);
  }
});
