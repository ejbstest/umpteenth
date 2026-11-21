import type { AuditReport, FrictionSummary } from '@afterword/analyze';
import { num } from './format';

export interface TypeChange {
  id: string;
  type: FrictionSummary;
  /** Events per 100 conversations, rounded to one decimal. */
  before: number;
  after: number;
  /** Relative change, (after − before) / before. Undefined when there was nothing before. */
  change?: number;
  /** "Down 64%", "Up 12%", "About the same", "New", "Gone". */
  words: string;
}

/** Events per 100 conversations, so audits of different sizes compare fairly. */
export function per100(count: number, conversations: number): number {
  if (conversations <= 0) return 0;
  return Math.round((count / conversations) * 1000) / 10;
}

export function changeWords(before: number, after: number): { change?: number; words: string } {
  if (before === 0 && after === 0) return { words: 'Not seen in either' };
  if (before === 0) return { words: 'New' };
  if (after === 0) return { change: -1, words: 'Gone' };
  const change = (after - before) / before;
  const pct = Math.round(Math.abs(change) * 100);
  if (pct < 5) return { change, words: 'About the same' };
  return { change, words: `${change < 0 ? 'Down' : 'Up'} ${num(pct)}%` };
}

/** Compares two audits type by type, per 100 conversations. Types seen in neither are left out. */
export function compareAudits(before: Pick<AuditReport, 'types' | 'totals'>, after: Pick<AuditReport, 'types' | 'totals'>): TypeChange[] {
  const ids = [...new Set([...after.types.map((t) => t.id), ...before.types.map((t) => t.id)])];
  const rows: TypeChange[] = [];
  for (const id of ids) {
    const a = before.types.find((t) => t.id === id);
    const b = after.types.find((t) => t.id === id);
    const type = (b ?? a)!;
    const x = per100(a?.count ?? 0, before.totals.conversations);
    const y = per100(b?.count ?? 0, after.totals.conversations);
    if (x === 0 && y === 0) continue;
    rows.push({ id, type, before: x, after: y, ...changeWords(x, y) });
  }
  return rows.sort((p, q) => Math.max(q.before, q.after) - Math.max(p.before, p.after));
}
