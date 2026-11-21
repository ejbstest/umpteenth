import { monthName } from './text';
import type { Trend } from './types';

const avg = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);

/**
 * Describes a monthly series in a few words, the way the report does: "Peaked in April,
 * falling since", "Rising since June", "Steady all year".
 */
export function describeTrend(series: number[], months: string[]): Trend {
  const total = series.reduce((a, b) => a + b, 0);
  if (total < 3 || series.length < 3) return { direction: 'none', text: total === 0 ? 'Not seen' : 'Too few to show a trend' };
  const n = series.length;
  const max = Math.max(...series);
  const peak = series.indexOf(max);
  const mean = avg(series);
  const sd = Math.sqrt(avg(series.map((x) => (x - mean) ** 2)));
  const k = Math.max(2, Math.round(n / 4));
  const head = avg(series.slice(0, k));
  const tail = avg(series.slice(-k));
  const peakMonth = months[peak];

  if (peak > 0 && peak < n - 2 && tail <= 0.6 * max && head <= 0.75 * max) {
    return { direction: 'peaked', text: `Peaked in ${monthName(peakMonth!)}, falling since`, peakMonth: peakMonth! };
  }
  if (tail >= 1.5 * Math.max(head, 0.5) && tail > mean) {
    // Start of the final climb: walk back from the end while the series keeps (mostly) rising.
    let start = n - 1;
    while (start > 0 && series[start - 1]! <= series[start]! * 1.15 + 0.5) start--;
    if (start === 0) return { direction: 'rising', text: 'Rising all year', peakMonth: peakMonth! };
    return { direction: 'rising', text: `Rising since ${monthName(months[start]!)}`, sinceMonth: months[start]!, peakMonth: peakMonth! };
  }
  if (head >= 1.5 * Math.max(tail, 0.5)) {
    return { direction: 'falling', text: `Falling since ${monthName(peakMonth!)}`, sinceMonth: peakMonth!, peakMonth: peakMonth! };
  }
  if (sd / mean < 0.35) {
    // Steady, possibly after a quieter start.
    const firstSteady = series.findIndex((x) => x >= 0.75 * mean);
    if (firstSteady > 1) return { direction: 'steady', text: `Steady since ${monthName(months[firstSteady]!)}`, sinceMonth: months[firstSteady]! };
    return { direction: 'steady', text: 'Steady all year' };
  }
  return { direction: 'steady', text: `Up and down, most in ${monthName(peakMonth!)}`, peakMonth: peakMonth! };
}
