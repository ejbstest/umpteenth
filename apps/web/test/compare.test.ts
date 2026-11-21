import type { AuditReport, FrictionSummary } from '@umpteenth/analyze';
import { describe, expect, it } from 'vitest';
import { changeWords, compareAudits, per100 } from '../src/lib/compare';

const t = (id: string, count: number): FrictionSummary => ({ id, label: id, short: id, color: '#000000', glyph: 'circle', count, messages: count, conversations: count, followUps: 0, extraTurns: 0, perMonth: {}, perConversation: {}, topPhrases: [], examples: [], trend: { direction: 'none', text: '' } });
const audit = (conversations: number, types: FrictionSummary[]): Pick<AuditReport, 'types' | 'totals'> => ({ types, totals: { conversations, messages: 0, userMessages: 0, providers: {} } });

describe('comparison math', () => {
  it('normalizes to events per 100 conversations', () => {
    expect(per100(195, 2418)).toBe(8.1);
    expect(per100(0, 100)).toBe(0);
    expect(per100(5, 0)).toBe(0);
  });

  it('describes the change in words', () => {
    expect(changeWords(10, 3.6)).toEqual({ change: -0.64, words: 'Down 64%' });
    expect(changeWords(4, 5)).toEqual({ change: 0.25, words: 'Up 25%' });
    expect(changeWords(10, 10.3).words).toBe('About the same');
    expect(changeWords(0, 2)).toEqual({ words: 'New' });
    expect(changeWords(2, 0)).toEqual({ change: -1, words: 'Gone' });
    expect(changeWords(0, 0)).toEqual({ words: 'Not seen in either' });
  });

  it('compares audits of different sizes fairly', () => {
    // 200 voice events in 1,000 conversations, then 36 in 500: 20 → 7.2 per 100, down 64%.
    const rows = compareAudits(audit(1000, [t('voice', 200), t('length', 50), t('format', 0)]), audit(500, [t('voice', 36), t('length', 26), t('format', 0), t('tells', 5)]));
    expect(rows.map((r) => [r.id, r.before, r.after, r.words])).toEqual([
      ['voice', 20, 7.2, 'Down 64%'],
      ['length', 5, 5.2, 'About the same'],
      ['tells', 0, 1, 'New'],
    ]);
  });
});
