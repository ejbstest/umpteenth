import type { AuditReport, FrictionSummary } from '@afterword/analyze';
import { forwardRef, useMemo } from 'react';
import { monthShort, num, range } from '../lib/format';
import { GlyphAt } from '../lib/glyphs';
import { barHeight, layoutSignature, type SigTick } from '../lib/signature';
import { ch, lineBoxes, metrics, wrap, type Font } from '../lib/textlayout';
import { typeColor } from '../lib/types';

export type CardSize = 'portrait' | 'wide';
export type CardTheme = 'ink' | 'mist';
export type HeadlineChoice = 'count' | 'conversations' | 'signal';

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
  report: Pick<AuditReport, 'types' | 'totals' | 'range' | 'headlineTypes'>;
  ticks: SigTick[];
  size: CardSize;
  theme: CardTheme;
  headline: HeadlineChoice;
  /** Printed in the footer. Defaults to the placeholder "[afterword URL]". */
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
export const ShareCard = forwardRef<SVGSVGElement, Props>(function ShareCard({ report, ticks, size, theme, headline, url, fontsReady }, ref) {
  const th = THEMES[theme];
  const { width: W, height: H } = CARD_SIZES[size];
  const types: FrictionSummary[] = report.types.filter((t) => t.count > 0 && report.headlineTypes.includes(t.id)).slice(0, 5);
  const rangeText = range(report.range.from, report.range.to);
  const title = cardHeadline(headline, report);

  const layout = useMemo(() => {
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
      const foot = wrap('Made with Afterword. My chats never left my browser.', footF, 30 * ch(footF));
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
        tx.push({ x: side, y: headerBase, text: 'Afterword', f: logoF, fill: th.text }, { x: W - side, y: headerBase, text: rangeText, f: rangeF, fill: th.secondary, anchor: 'end' });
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
        mo.push(...monthTexts(ticks, inner, side, mb.baselines[0]!, monthF, th.secondary));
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
      texts.push({ x: side, y: headerBase, text: 'Afterword', f: logoF, fill: th.text }, { x: W - side, y: headerBase, text: rangeText, f: rangeF, fill: th.secondary, anchor: 'end' });
      const h1F: Font = { family: 'display', size: 54, tracking: -0.02 };
      const lines = wrap(title, h1F, 500).slice(0, 4);
      const h1 = lineBoxes(lines.length, 128, h1F, 1.04);
      lines.forEach((l, i) => texts.push({ x: side, y: h1.baselines[i]!, text: l, f: h1F, fill: th.text }));
      sig = { x: 616, top: 136, w: W - 616 - side, h: 200, min: 24, max: 196 };
      rules.push({ x1: 616, x2: W - side, y: 136 + 200 + 1 });
      const monthF: Font = { family: 'sans', size: 16 };
      const mb = lineBoxes(1, 348, monthF);
      months.push(...monthTexts(ticks, sig.w, 616, mb.baselines[0]!, monthF, th.secondary));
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
      texts.push({ x: side, y: fb.baselines[0]!, text: 'Made with Afterword. My chats never left my browser.', f: footF, fill: th.label }, { x: W - side, y: fb.baselines[0]!, text: url, f: footF, fill: th.secondary, anchor: 'end' });
    }
    return { texts, rules, glyphs, sig, months };
    // fontsReady re-runs the layout after the web fonts load.
  }, [size, theme, title, rangeText, url, ticks, types, W, H, th, fontsReady]);

  const sl = layoutSignature(ticks.length, layout.sig.w, 1);
  const desc = `${title} ${types.map((t) => `${num(t.count)} ${t.shareLabel ?? t.label}`).join('; ')}. ${rangeText}.`;
  return (
    <svg ref={ref} xmlns="http://www.w3.org/2000/svg" width={W} height={H} viewBox={`0 0 ${W} ${H}`} role="img" aria-labelledby="card-title card-desc" className="block h-auto w-full">
      <title id="card-title">Afterword share card</title>
      <desc id="card-desc">{desc}</desc>
      <rect width={W} height={H} fill={th.bg} />
      {layout.texts.map((t, i) => (
        <Text key={i} t={t} />
      ))}
      <g aria-hidden="true">
        {ticks.map((t, i) => {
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
  ticks.forEach((t, i) => {
    if (!t.month || seen.has(t.month)) return;
    seen.add(t.month);
    const x = left + sl.x(i);
    const prev = out[out.length - 1];
    if (prev && x - prev.x < f.size * 2.4) return;
    out.push({ x, y: baseline, text: monthShort(t.month), f, fill });
  });
  const last = out[out.length - 1];
  if (last && left + width - last.x < f.size * 2) {
    last.x = left + width;
    last.anchor = 'end';
  }
  return out;
}
