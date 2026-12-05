import type { AuditReport, FrictionSummary } from '@umpteenth/analyze';
import { forwardRef, useMemo } from 'react';
import { monthLong, monthShort, num, range } from '../lib/format';
import { GlyphAt } from '../lib/glyphs';
import { barHeight, layoutSignature, type SigTick } from '../lib/signature';
import { ch, lineBoxes, metrics, wrap, type Font } from '../lib/textlayout';
import { typeColor } from '../lib/types';

export type CardSize = 'portrait' | 'wide';
export type CardTheme = 'ink' | 'mist';
export type HeadlineChoice = 'count' | 'conversations' | 'signal';
export type CardStyle = 'wrapped' | 'signature';

export const CARD_SIZES: Record<CardSize, { width: number; height: number; label: string }> = {
  portrait: { width: 1080, height: 1350, label: 'Portrait, 1080 × 1350' },
  wide: { width: 1200, height: 630, label: 'Wide, 1200 × 630' },
};

const FIRST_PERSON: Record<string, string> = {
  voice: 'I re-explained my voice to AI',
  length: 'I asked AI for something shorter',
  handoff: 'I rebuilt my project context for AI',
  tells: 'I removed AI tells from my drafts',
  format: 'I fixed the format AI gave me',
  correction: 'I corrected AI',
  invented: 'I caught AI inventing facts',
  over_asking: 'I told AI to decide for itself',
};

export function cardHeadline(choice: HeadlineChoice, report: Pick<AuditReport, 'types' | 'totals'>): string {
  const top = report.types.filter((t) => t.count > 0)[0];
  if (choice === 'count' && top) return `${FIRST_PERSON[top.id] ?? `${top.label}:`} ${num(top.count)} times this year.`;
  if (choice === 'conversations') return `${num(report.totals.conversations)} conversations with AI, one line each.`;
  return 'My year with AI, as a signal.';
}

interface Theme {
  bg: string;
  text: string;
  secondary: string;
  label: string;
  rule: string;
  tick: string;
  dark: boolean;
}

const THEMES: Record<CardTheme, Theme> = {
  ink: { bg: 'var(--color-ink)', text: 'var(--color-mist)', secondary: 'var(--color-card-secondary)', label: 'var(--color-card-label)', rule: 'var(--color-card-rule)', tick: 'var(--color-tick-dark)', dark: true },
  mist: { bg: 'var(--color-mist)', text: 'var(--color-ink)', secondary: 'var(--color-slate)', label: 'var(--color-ink)', rule: 'var(--color-line)', tick: 'var(--color-tick)', dark: false },
};

interface Props {
  report: Pick<AuditReport, 'types' | 'totals' | 'range' | 'headlineTypes' | 'usage'>;
  /** "wrapped": the year in numbers; "signature": the headline and the Signature. Defaults to "signature". */
  style?: CardStyle;
  ticks: SigTick[];
  size: CardSize;
  theme: CardTheme;
  headline: HeadlineChoice;
  /** Printed in the footer. Defaults to "umpteenth.app". */
  url: string;
  /** Re-layout once fonts have loaded. */
  fontsReady?: boolean;
}

type Txt = { x: number; y: number; text: string; f: Font; fill: string; anchor?: 'start' | 'end' };

function Text({ t }: { t: Txt }) {
  return (
    <text
      x={t.x}
      y={t.y}
      fill={t.fill}
      textAnchor={t.anchor ?? 'start'}
      fontFamily={t.f.family === 'display' ? 'Hedvig Letters Serif, Georgia, serif' : 'Atkinson Hyperlegible Next, system-ui, sans-serif'}
      fontSize={t.f.size}
      fontWeight={t.f.weight ?? 400}
      letterSpacing={t.f.tracking ? `${t.f.tracking * t.f.size}` : undefined}
      style={{ fontVariantNumeric: 'tabular-nums' }}
    >
      {t.text}
    </text>
  );
}

/**
 * The share card: an SVG at its exact pixel size. It shows counts, type names, months and the
 * Signature; it never contains message text or conversation titles.
 */
export const ShareCard = forwardRef<SVGSVGElement, Props>(function ShareCard({ report, ticks, size, theme, headline, url, fontsReady, style = 'signature' }, ref) {
  const th = THEMES[theme];
  const { width: W, height: H } = CARD_SIZES[size];
  const types: FrictionSummary[] = report.types.filter((t) => t.count > 0 && report.headlineTypes.includes(t.id)).slice(0, 5);
  const rangeText = range(report.range.from, report.range.to);
  const title = style === 'wrapped' ? wrappedTitle(report) : cardHeadline(headline, report);
  const stats = useMemo(() => wrappedStats(report), [report]);
  // Long histories have more conversations than the card has pixels: merge neighbours so the
  // timeline fits, keeping any friction in a merged group visible.
  const shown = useMemo(() => fitTicks(ticks, size === 'portrait' ? W - 176 : style === 'wrapped' ? 440 : W - 616 - 64), [ticks, size, style, W]);

  const layout = useMemo(() => {
    if (style === 'wrapped') return wrappedLayout({ size, W, H, th, title, stats, ticks: shown, url, tag: wrappedTag(report) });
    const texts: Txt[] = [];
    const rules: { x1: number; x2: number; y: number }[] = [];
    const glyphs: { t: FrictionSummary; x: number; y: number; s: number }[] = [];
    let sig = { x: 0, top: 0, w: 0, h: 0, min: 0, max: 0 };
    const months: Txt[] = [];

    if (size === 'portrait') {
      // Laid out like the reference's flex column (docs/design/ShareCard.dc.html). When the content
      // is taller than the card, the Signature box shrinks to its tallest bar and the footer follows
      // the list; otherwise the footer sits at the bottom padding (margin-top: auto).
      const side = 88;
      const inner = W - side * 2;
      const footF: Font = { family: 'sans', size: 24 };
      const foot = wrap('Made with Umpteenth. My chats never left my browser.', footF, 30 * ch(footF));
      const footerH = 2 + 40 + foot.length * 24 * 1.4;
      const place = (sigBox: number) => {
        const tx: Txt[] = [];
        const rl: { x1: number; x2: number; y: number }[] = [];
        const gl: { t: FrictionSummary; x: number; y: number; s: number }[] = [];
        const mo: Txt[] = [];
        const logoF: Font = { family: 'display', size: 34 };
        const rangeF: Font = { family: 'sans', size: 26 };
        const lm = metrics(logoF);
        const rm = metrics(rangeF);
        const asc = Math.max(lm.ascent, rm.ascent);
        const headerBase = 88 + asc;
        const headerBottom = 88 + asc + Math.max(lm.descent, rm.descent);
        tx.push({ x: side, y: headerBase, text: 'Umpteenth', f: logoF, fill: th.text }, { x: W - side, y: headerBase, text: rangeText, f: rangeF, fill: th.secondary, anchor: 'end' });
        const h1F: Font = { family: 'display', size: 92, tracking: -0.025 };
        const lines = wrap(title, h1F, 16 * ch(h1F));
        const h1 = lineBoxes(lines.length, headerBottom + 96, h1F, 1.02);
        lines.forEach((l, i) => tx.push({ x: side, y: h1.baselines[i]!, text: l, f: h1F, fill: th.text }));
        const sigTop = headerBottom + 96 + h1.height + 84;
        const s = { x: side, top: sigTop, w: inner, h: sigBox - 2, min: 30, max: 230 };
        rl.push({ x1: side, x2: W - side, y: sigTop + sigBox - 1 });
        const monthF: Font = { family: 'sans', size: 22 };
        const mt = sigTop + sigBox + 14;
        const mb = lineBoxes(1, mt, monthF);
        mo.push(...monthTexts(shown, inner, side, mb.baselines[0]!, monthF, th.secondary));
        const listTop = mt + mb.height + 64;
        const colW = (inner - 48) / 2;
        const labelF: Font = { family: 'sans', size: 26 };
        const countF: Font = { family: 'display', size: 52 };
        let y = listTop;
        const rows = Math.ceil(types.length / 2);
        for (let row = 0; row < rows; row++) {
          const items = types.slice(row * 2, row * 2 + 2).map((t) => ({ t, lines: wrap(t.shareLabel ?? t.label.toLowerCase(), labelF, colW - 26 - 118 - 28) }));
          const rowH = Math.max(52, ...items.map((i) => i.lines.length * 26 * 1.25));
          items.forEach((it, c) => {
            const x = side + c * (colW + 48);
            const mid = y + rowH / 2;
            gl.push({ t: it.t, x, y: mid - 11, s: 22 });
            const cb = lineBoxes(1, mid - 26, countF, 1);
            tx.push({ x: x + 26 + 14, y: cb.baselines[0]!, text: num(it.t.count), f: countF, fill: th.text });
            const lb = lineBoxes(it.lines.length, mid - (it.lines.length * 26 * 1.25) / 2, labelF, 1.25);
            it.lines.forEach((l, i) => tx.push({ x: x + 26 + 14 + 118 + 14, y: lb.baselines[i]!, text: l, f: labelF, fill: th.label }));
          });
          y += rowH + (row < rows - 1 ? 26 : 0);
        }
        return { tx, rl, gl, mo, s, listBottom: y };
      };
      let p = place(238);
      const pinned = H - 72 - footerH;
      if (p.listBottom > pinned) p = place(Math.max(232, 238 - (p.listBottom - pinned)));
      const footTop = Math.max(pinned, p.listBottom);
      p.rl.push({ x1: side, x2: W - side, y: footTop + 1 });
      const fb = lineBoxes(foot.length, footTop + 42, footF, 1.4);
      foot.forEach((l, i) => p.tx.push({ x: side, y: fb.baselines[i]!, text: l, f: footF, fill: th.label }));
      const um = metrics(footF);
      // align-items: flex-end, and the URL has a normal line height: its baseline is one descent above the footer's bottom.
      p.tx.push({ x: W - side, y: footTop + footerH - um.descent, text: url, f: footF, fill: th.secondary, anchor: 'end' });
      texts.push(...p.tx);
      rules.push(...p.rl);
      glyphs.push(...p.gl);
      months.push(...p.mo);
      sig = p.s;
    } else {
      const side = 64;
      const logoF: Font = { family: 'display', size: 28 };
      const rangeF: Font = { family: 'sans', size: 20 };
      const asc = Math.max(metrics(logoF).ascent, metrics(rangeF).ascent);
      const headerBase = 56 + asc;
      texts.push({ x: side, y: headerBase, text: 'Umpteenth', f: logoF, fill: th.text }, { x: W - side, y: headerBase, text: rangeText, f: rangeF, fill: th.secondary, anchor: 'end' });
      const h1F: Font = { family: 'display', size: 54, tracking: -0.02 };
      const lines = wrap(title, h1F, 500).slice(0, 4);
      const h1 = lineBoxes(lines.length, 128, h1F, 1.04);
      lines.forEach((l, i) => texts.push({ x: side, y: h1.baselines[i]!, text: l, f: h1F, fill: th.text }));
      sig = { x: 616, top: 136, w: W - 616 - side, h: 200, min: 24, max: 196 };
      rules.push({ x1: 616, x2: W - side, y: 136 + 200 + 1 });
      const monthF: Font = { family: 'sans', size: 16 };
      const mb = lineBoxes(1, 348, monthF);
      months.push(...monthTexts(shown, sig.w, 616, mb.baselines[0]!, monthF, th.secondary));
      const colW = (W - side * 2) / Math.max(1, types.length);
      const countF: Font = { family: 'display', size: 36 };
      const labelF: Font = { family: 'sans', size: 17 };
      types.forEach((t, i) => {
        const x = side + i * colW;
        glyphs.push({ t, x, y: 412, s: 16 });
        const cb = lineBoxes(1, 402, countF, 1);
        texts.push({ x: x + 26, y: cb.baselines[0]!, text: num(t.count), f: countF, fill: th.text });
        const label = wrap(t.shareLabel ?? t.label.toLowerCase(), labelF, colW - 24).slice(0, 2);
        const lb = lineBoxes(label.length, 448, labelF, 1.3);
        label.forEach((l, j) => texts.push({ x, y: lb.baselines[j]!, text: l, f: labelF, fill: th.label }));
      });
      rules.push({ x1: side, x2: W - side, y: 538 });
      const footF: Font = { family: 'sans', size: 18 };
      const fb = lineBoxes(1, 556, footF, 1.4);
      texts.push({ x: side, y: fb.baselines[0]!, text: 'Made with Umpteenth. My chats never left my browser.', f: footF, fill: th.label }, { x: W - side, y: fb.baselines[0]!, text: url, f: footF, fill: th.secondary, anchor: 'end' });
    }
    return { texts, rules, glyphs, sig, months };
    // fontsReady re-runs the layout after the web fonts load.
  }, [size, theme, title, rangeText, url, shown, types, W, H, th, fontsReady, style, stats, report]);

  const sl = layoutSignature(shown.length, layout.sig.w, 1);
  const desc =
    style === 'wrapped'
      ? `${title} ${stats.map((s) => `${s.value} ${s.label}`).join('; ')}. ${rangeText}.`
      : `${title} ${types.map((t) => `${num(t.count)} ${t.shareLabel ?? t.label}`).join('; ')}. ${rangeText}.`;
  return (
    <svg ref={ref} xmlns="http://www.w3.org/2000/svg" width={W} height={H} viewBox={`0 0 ${W} ${H}`} role="img" aria-labelledby="card-title card-desc" className="block h-auto w-full">
      <title id="card-title">Umpteenth share card</title>
      <desc id="card-desc">{desc}</desc>
      <rect width={W} height={H} fill={th.bg} />
      {layout.texts.map((t, i) => (
        <Text key={i} t={t} />
      ))}
      <g aria-hidden="true">
        {layout.sig.w > 0 && shown.map((t, i) => {
          const h = barHeight(t.weight, layout.sig.min, layout.sig.max);
          const w = sl.barWidth(!!t.type);
          return <rect key={t.id} x={layout.sig.x + sl.x(i)} y={layout.sig.top + layout.sig.h - h} width={w} height={h} rx={1} fill={t.type ? typeColor(t.type, th.dark) : th.tick} />;
        })}
      </g>
      {layout.rules.map((r, i) => (
        <line key={i} x1={r.x1} x2={r.x2} y1={r.y} y2={r.y} stroke={th.rule} strokeWidth={2} />
      ))}
      {layout.months.map((t, i) => (
        <Text key={`m${i}`} t={t} />
      ))}
      {layout.glyphs.map((g) => (
        <GlyphAt key={g.t.id} name={g.t.glyph} color={typeColor(g.t, th.dark)} x={g.x} y={g.y} size={g.s} />
      ))}
    </svg>
  );
});

/** Month names at each month's first conversation; the last one is right-aligned at the edge. */
function monthTexts(ticks: SigTick[], width: number, left: number, baseline: number, f: Font, fill: string): Txt[] {
  const sl = layoutSignature(ticks.length, width, 1);
  const seen = new Set<string>();
  const out: Txt[] = [];
  const years = new Set(ticks.map((t) => t.month?.slice(0, 4)).filter(Boolean));
  const multiYear = years.size > 1;
  ticks.forEach((t, i) => {
    if (!t.month || seen.has(t.month)) return;
    seen.add(t.month);
    // Over several years, label only the years (at each one's first conversation).
    if (multiYear && seen.has(t.month.slice(0, 4))) return;
    if (multiYear) seen.add(t.month.slice(0, 4));
    const x = left + sl.x(i);
    const prev = out[out.length - 1];
    if (prev && x - prev.x < f.size * 2.4) return;
    out.push({ x, y: baseline, text: multiYear ? t.month.slice(0, 4) : monthShort(t.month), f, fill });
  });
  const last = out[out.length - 1];
  if (last && left + width - last.x < f.size * 2) {
    last.x = left + width;
    last.anchor = 'end';
  }
  return out;
}

/** The year a Wrapped card is about: the year of the last conversation, else this year. */
export function wrappedYear(report: Pick<AuditReport, 'range'>): number {
  return report.range.to ? new Date(report.range.to).getUTCFullYear() : new Date().getUTCFullYear();
}

/** The first and last year of the audit, or one year twice. */
export function wrappedYears(report: Pick<AuditReport, 'range'>): [number, number] {
  const last = wrappedYear(report);
  const first = report.range.from ? new Date(report.range.from).getUTCFullYear() : last;
  return [Math.min(first, last), last];
}

/** "My 2026 with AI." for one year; "My AI years, 2023 to 2026." when the audit spans more. */
export function wrappedTitle(report: Pick<AuditReport, 'range'>): string {
  const [a, b] = wrappedYears(report);
  return a === b ? `My ${b} with AI.` : `My AI years, ${a} to ${b}.`;
}

/** "2026 AI Wrapped", or "AI Wrapped 2023–2026". */
export function wrappedTag(report: Pick<AuditReport, 'range'>): string {
  const [a, b] = wrappedYears(report);
  return a === b ? `${b} AI Wrapped` : `AI Wrapped ${a}–${b}`;
}

/** Merges neighbouring ticks so at most one bar per 1.5 px remains. A merged bar keeps a friction type if any member had one, and the tallest weight. */
export function fitTicks(ticks: SigTick[], width: number): SigTick[] {
  const max = Math.max(1, Math.floor(width / 1.5));
  if (ticks.length <= max) return ticks;
  const per = ticks.length / max;
  const out: SigTick[] = [];
  for (let i = 0; i < max; i++) {
    const group = ticks.slice(Math.floor(i * per), Math.floor((i + 1) * per));
    if (group.length === 0) continue;
    const pick = group.find((t) => t.type) ?? group[0]!;
    out.push({ ...pick, weight: Math.max(...group.map((t) => t.weight)), month: group.find((t) => t.month)?.month ?? pick.month });
  }
  return out;
}

/** "10 a.m.", "noon", "11 p.m." */
export function hourLabel(h: number): string {
  if (h === 0) return 'midnight';
  if (h === 12) return 'noon';
  return h < 12 ? `${h} a.m.` : `${h - 12} p.m.`;
}

const WRAPPED_FRICTION: Record<string, string> = {
  voice: 'times I re-explained my voice',
  length: 'times I asked for shorter',
  handoff: 'times I rebuilt my context',
  tells: 'times I removed AI tells',
  format: 'times I fixed the format',
  correction: 'times I corrected AI',
  invented: 'times I caught an invented fact',
  over_asking: 'times I told AI to decide',
};

export interface WrappedStat {
  value: string;
  label: string;
  /** Words, not digits: drawn a little smaller so a month name fits. */
  word?: boolean;
}

/** Up to six year-in-review numbers. Counts, a month and an hour only: never message text or titles. */
export function wrappedStats(report: Pick<AuditReport, 'types' | 'totals' | 'usage'>): WrappedStat[] {
  const u = report.usage;
  const out: WrappedStat[] = [{ value: num(report.totals.conversations), label: 'conversations with AI' }];
  if (report.totals.userMessages > 0) out.push({ value: num(report.totals.userMessages), label: 'messages I sent' });
  const top = report.types.filter((t) => t.count > 0)[0];
  if (top) out.push({ value: num(top.count), label: WRAPPED_FRICTION[top.id] ?? `${top.label.toLowerCase()} moments` });
  if (u?.busiestMonth) out.push({ value: monthLong(u.busiestMonth.month), label: 'my busiest month', word: true });
  const hours = u?.hourOfDay ?? [];
  const peak = hours.reduce((best, n, h) => (n > (hours[best] ?? 0) ? h : best), 0);
  if (hours.some((n) => n > 0)) out.push({ value: hourLabel(peak), label: 'my peak hour', word: true });
  if (u?.longestThread && u.longestThread.messages > 1) out.push({ value: num(u.longestThread.messages), label: 'messages in my longest thread' });
  return out.slice(0, 6);
}

function wrappedLayout(o: { size: CardSize; W: number; H: number; th: Theme; title: string; stats: WrappedStat[]; ticks: SigTick[]; url: string; tag: string }) {
  const { size, W, H, th, title, stats, ticks, url, tag } = o;
  const texts: Txt[] = [];
  const rules: { x1: number; x2: number; y: number }[] = [];
  const months: Txt[] = [];
  const glyphs: { t: FrictionSummary; x: number; y: number; s: number }[] = [];
  const tagline = 'Made with Umpteenth. My chats never left my browser.';
  if (size === 'portrait') {
    const side = 88;
    const inner = W - side * 2;
    const logoF: Font = { family: 'display', size: 34 };
    const tagF: Font = { family: 'sans', size: 26, weight: 600 };
    const asc = Math.max(metrics(logoF).ascent, metrics(tagF).ascent);
    const headerBottom = 88 + asc + Math.max(metrics(logoF).descent, metrics(tagF).descent);
    texts.push({ x: side, y: 88 + asc, text: 'Umpteenth', f: logoF, fill: th.text }, { x: W - side, y: 88 + asc, text: tag, f: tagF, fill: th.secondary, anchor: 'end' });
    const h1F: Font = { family: 'display', size: 112, tracking: -0.025 };
    const lines = wrap(title, h1F, inner);
    const h1 = lineBoxes(lines.length, headerBottom + 72, h1F, 1.0);
    lines.forEach((l, i) => texts.push({ x: side, y: h1.baselines[i]!, text: l, f: h1F, fill: th.text }));
    const gridTop = headerBottom + 72 + h1.height + 56;
    const colW = (inner - 56) / 2;
    const numF: Font = { family: 'display', size: 76 };
    const wordF: Font = { family: 'display', size: 64 };
    const labelF: Font = { family: 'sans', size: 26 };
    let y = gridTop;
    for (let row = 0; row < Math.ceil(stats.length / 2); row++) {
      const items = stats.slice(row * 2, row * 2 + 2).map((s) => ({ s, lines: wrap(s.label, labelF, colW).slice(0, 2) }));
      const rowH = 80 + Math.max(...items.map((i) => i.lines.length)) * 26 * 1.3;
      items.forEach((it, c) => {
        const x = side + c * (colW + 56);
        rules.push({ x1: x, x2: x + colW, y });
        const nb = lineBoxes(1, y + 14, it.s.word ? wordF : numF, 1);
        texts.push({ x, y: nb.baselines[0]! + (it.s.word ? 6 : 0), text: it.s.value, f: it.s.word ? wordF : numF, fill: th.text });
        const lb = lineBoxes(it.lines.length, y + 14 + 80, labelF, 1.3);
        it.lines.forEach((l, i) => texts.push({ x, y: lb.baselines[i]!, text: l, f: labelF, fill: th.label }));
      });
      y += rowH + 30;
    }
    const footF: Font = { family: 'sans', size: 24 };
    const foot = wrap(tagline, footF, 30 * ch(footF));
    const footerH = 2 + 40 + foot.length * 24 * 1.4;
    const footTop = H - 72 - footerH;
    const monthF: Font = { family: 'sans', size: 22 };
    const sigTop = y + 12;
    const sigBox = Math.max(0, Math.min(260, footTop - 64 - sigTop));
    let sig = { x: 0, top: 0, w: 0, h: 0, min: 0, max: 0 };
    if (sigBox >= 60 && ticks.length > 0) {
      sig = { x: side, top: sigTop, w: inner, h: sigBox - 2, min: 16, max: sigBox - 4 };
      rules.push({ x1: side, x2: W - side, y: sigTop + sigBox - 1 });
      months.push(...monthTexts(ticks, inner, side, lineBoxes(1, sigTop + sigBox + 12, monthF).baselines[0]!, monthF, th.secondary));
    }
    rules.push({ x1: side, x2: W - side, y: footTop + 1 });
    const fb = lineBoxes(foot.length, footTop + 42, footF, 1.4);
    foot.forEach((l, i) => texts.push({ x: side, y: fb.baselines[i]!, text: l, f: footF, fill: th.label }));
    texts.push({ x: W - side, y: footTop + footerH - metrics(footF).descent, text: url, f: footF, fill: th.secondary, anchor: 'end' });
    return { texts, rules, glyphs, sig, months };
  }
  const side = 64;
  const logoF: Font = { family: 'display', size: 28 };
  const tagF: Font = { family: 'sans', size: 20, weight: 600 };
  const asc = Math.max(metrics(logoF).ascent, metrics(tagF).ascent);
  texts.push({ x: side, y: 56 + asc, text: 'Umpteenth', f: logoF, fill: th.text }, { x: W - side, y: 56 + asc, text: tag, f: tagF, fill: th.secondary, anchor: 'end' });
  const h1F: Font = { family: 'display', size: 56, tracking: -0.02 };
  const lines = wrap(title, h1F, 440).slice(0, 3);
  const h1 = lineBoxes(lines.length, 132, h1F, 1.02);
  lines.forEach((l, i) => texts.push({ x: side, y: h1.baselines[i]!, text: l, f: h1F, fill: th.text }));
  const sigTop = 132 + h1.height + 40;
  const sigBox = Math.min(250, 500 - sigTop);
  let sig = { x: 0, top: 0, w: 0, h: 0, min: 0, max: 0 };
  if (sigBox >= 60 && ticks.length > 0) {
    sig = { x: side, top: sigTop, w: 420, h: sigBox - 2, min: 12, max: sigBox - 4 };
    rules.push({ x1: side, x2: side + 420, y: sigTop + sigBox - 1 });
  }
  const gx = 540;
  const colW = (W - side - gx - 40) / 2;
  const numF: Font = { family: 'display', size: 44 };
  const wordF: Font = { family: 'display', size: 38 };
  const labelF: Font = { family: 'sans', size: 17 };
  stats.forEach((s, i) => {
    const x = gx + (i % 2) * (colW + 40);
    const y = 120 + Math.floor(i / 2) * 134;
    rules.push({ x1: x, x2: x + colW, y });
    const nb = lineBoxes(1, y + 12, s.word ? wordF : numF, 1);
    texts.push({ x, y: nb.baselines[0]! + (s.word ? 4 : 0), text: s.value, f: s.word ? wordF : numF, fill: th.text });
    const label = wrap(s.label, labelF, colW).slice(0, 2);
    const lb = lineBoxes(label.length, y + 12 + 52, labelF, 1.3);
    label.forEach((l, j) => texts.push({ x, y: lb.baselines[j]!, text: l, f: labelF, fill: th.label }));
  });
  rules.push({ x1: side, x2: W - side, y: 538 });
  const footF: Font = { family: 'sans', size: 18 };
  const fb = lineBoxes(1, 556, footF, 1.4);
  texts.push({ x: side, y: fb.baselines[0]!, text: tagline, f: footF, fill: th.label }, { x: W - side, y: fb.baselines[0]!, text: url, f: footF, fill: th.secondary, anchor: 'end' });
  return { texts, rules, glyphs, sig, months };
}
