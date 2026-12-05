import { describe, expect, it } from 'vitest';
import { fitTicks, hourLabel, wrappedTag, wrappedTitle } from '../src/components/ShareCard';
import type { SigTick } from '../src/lib/signature';

describe('the Wrapped card', () => {
  it('names one year, or the span when the audit covers several', () => {
    const one = { range: { from: '2026-01-04T00:00:00Z', to: '2026-11-20T00:00:00Z', months: [] } };
    const many = { range: { from: '2023-05-21T00:00:00Z', to: '2026-11-16T00:00:00Z', months: [] } };
    expect(wrappedTitle(one)).toBe('My 2026 with AI.');
    expect(wrappedTag(one)).toBe('2026 AI Wrapped');
    expect(wrappedTitle(many)).toBe('My AI years, 2023 to 2026.');
    expect(wrappedTag(many)).toBe('AI Wrapped 2023–2026');
  });

  it('fits a long history into the card, keeping friction visible', () => {
    const ticks: SigTick[] = Array.from({ length: 3000 }, (_, i) => ({ id: String(i), title: '', messages: 2, events: [], weight: (i % 10) / 10, month: '2026-01', ...(i % 7 === 3 ? { type: { id: 'voice' } as SigTick['type'] } : {}) }));
    const fit = fitTicks(ticks, 900);
    expect(fit.length).toBeLessThanOrEqual(600);
    expect(fit.filter((t) => t.type).length).toBeGreaterThan(fit.length / 2);
    expect(fitTicks(ticks.slice(0, 100), 900)).toHaveLength(100);
  });

  it('writes hours the way people say them', () => {
    expect([0, 8, 12, 23].map(hourLabel)).toEqual(['midnight', '8 a.m.', 'noon', '11 p.m.']);
  });
});
