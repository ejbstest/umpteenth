import type { AuditReport, FrictionSummary, TimelineTick } from '@afterword/analyze';
import { monthShort } from './format';

export interface SigTick {
  id: string;
  at?: string;
  month?: string;
  /** Thread length, 0–1 on a log scale. */
  weight: number;
  /** The strongest friction type in the thread, if any. */
  type?: FrictionSummary;
  title: string;
  messages: number;
  events: { label: string; count: number; position: number }[];
}

/**
 * One tick per dated conversation. A thread with friction takes the color of its strongest type:
 * headline types first, in the report's order.
 */
export function signatureTicks(report: Pick<AuditReport, 'timeline' | 'types'>, opts: { maxMessages?: number } = {}): SigTick[] {
  const order = new Map(report.types.map((t, i) => [t.id, i]));
  const byId = new Map(report.types.map((t) => [t.id, t]));
  const max = Math.max(2, opts.maxMessages ?? Math.max(...report.timeline.map((t) => t.messages), 2));
  return report.timeline.map((t: TimelineTick) => {
    const ranked = [...t.friction].filter((f) => byId.has(f.type)).sort((a, b) => order.get(a.type)! - order.get(b.type)!);
    const events = new Map<string, { label: string; count: number; position: number }>();
    for (const f of ranked) {
      const e = events.get(f.type) ?? { label: byId.get(f.type)!.label, count: 0, position: f.position };
      e.count += f.count;
      events.set(f.type, e);
    }
    const tick: SigTick = {
      id: t.id,
      weight: Math.min(1, Math.log(Math.max(1, t.messages)) / Math.log(max)),
      title: t.title,
      messages: t.messages,
      events: [...events.values()],
    };
    if (t.at) {
      tick.at = t.at;
      tick.month = t.at.slice(0, 7);
    }
    const first = ranked[0];
    if (first) tick.type = byId.get(first.type)!;
    return tick;
  });
}

export interface SigLayout {
  /** Horizontal space per conversation. */
  slot: number;
  /** Total drawing width (wider than the container when it scrolls). */
  width: number;
  scrolls: boolean;
  barWidth(friction: boolean): number;
  x(i: number): number;
}

/**
 * Equal slots with a 1 px gap. When slots are narrower than 3 px, plain lines are 1 px and friction
 * lines 2 px. When even 2 px per conversation does not fit, the strip is drawn wider and scrolls.
 */
export function layoutSignature(n: number, containerWidth: number, minSlot = 2): SigLayout {
  const count = Math.max(1, n);
  let slot = containerWidth / count;
  let scrolls = false;
  if (slot < minSlot) {
    slot = minSlot;
    scrolls = true;
  }
  const width = scrolls ? slot * count : containerWidth;
  const gap = Math.min(1, slot / 3);
  return {
    slot,
    width,
    scrolls,
    barWidth: (friction) => (slot >= 3 ? slot - gap : friction ? 2 : 1),
    x: (i) => i * slot,
  };
}

/** Bar height in px for a weight, between `min` and `max`. */
export const barHeight = (weight: number, min: number, max: number) => Math.round(min + weight * (max - min));

/** A label for each month, at its first conversation. Labels too close to the previous one are skipped. */
export function monthLabels(ticks: SigTick[], layout: SigLayout, minGap = 30): { key: string; label: string; x: number }[] {
  const out: { key: string; label: string; x: number }[] = [];
  ticks.forEach((t, i) => {
    if (!t.month || out.some((o) => o.key === t.month)) return;
    const x = layout.x(i);
    const prev = out[out.length - 1];
    if (prev && x - prev.x < minGap) return;
    out.push({ key: t.month, label: monthShort(t.month), x });
  });
  return out;
}

/** The chart's accessible name: what the picture says, in words. */
export function signatureSummary(report: Pick<AuditReport, 'types' | 'range' | 'timeline'>, rangeText: string): string {
  const n = report.timeline.length;
  const withFriction = report.timeline.filter((t) => t.friction.length > 0).length;
  const top = report.types.filter((t) => t.count > 0).slice(0, 3);
  const trends = top.map((t) => `${t.label.toLowerCase()}: ${t.trend.text.charAt(0).toLowerCase()}${t.trend.text.slice(1)}`);
  return `Signature chart of ${n.toLocaleString('en-US')} conversations, ${rangeText}. ${withFriction.toLocaleString('en-US')} had friction. ${trends.join('; ')}.`;
}
