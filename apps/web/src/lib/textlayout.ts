/**
 * Text measurement for SVG layouts (the share card). SVG does not wrap text, so lines are broken
 * here with the same fonts the page loaded, and baselines follow CSS line boxes: half-leading on
 * each side, then the font's ascent.
 */
let ctx: CanvasRenderingContext2D | null | undefined;
function context(): CanvasRenderingContext2D | null {
  if (ctx === undefined) ctx = typeof document !== 'undefined' ? document.createElement('canvas').getContext('2d') : null;
  return ctx;
}

export interface Font {
  family: 'display' | 'sans';
  size: number;
  weight?: number;
  /** In em, like CSS letter-spacing. */
  tracking?: number;
}

const FAMILY = { display: "'Hedvig Letters Serif'", sans: "'Atkinson Hyperlegible Next'" };
export const cssFont = (f: Font) => `${f.weight ?? 400} ${f.size}px ${FAMILY[f.family]}`;

/** Ascent and descent of a font in px (from the font's own metrics, as CSS uses for "normal"). */
export function metrics(f: Font): { ascent: number; descent: number } {
  const c = context();
  if (!c) return { ascent: f.size * 0.92, descent: f.size * 0.24 };
  c.font = cssFont(f);
  const m = c.measureText('Hg');
  return { ascent: m.fontBoundingBoxAscent, descent: m.fontBoundingBoxDescent };
}

export function textWidth(text: string, f: Font): number {
  const c = context();
  if (!c) return text.length * f.size * 0.5;
  c.font = cssFont(f);
  (c as CanvasRenderingContext2D & { letterSpacing: string }).letterSpacing = `${(f.tracking ?? 0) * f.size}px`;
  const w = c.measureText(text).width;
  (c as CanvasRenderingContext2D & { letterSpacing: string }).letterSpacing = '0px';
  return w;
}

/** CSS `ch`: the width of "0" in this font. */
export const ch = (f: Font) => textWidth('0', { ...f, tracking: 0 });

/** Greedy word wrap, like the browser's. */
export function wrap(text: string, f: Font, maxWidth: number): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let line = '';
  for (const w of words) {
    const next = line ? `${line} ${w}` : w;
    if (line && textWidth(next, f) > maxWidth) {
      lines.push(line);
      line = w;
    } else line = next;
  }
  if (line) lines.push(line);
  return lines;
}

/**
 * Baselines for lines set in a block starting at `top` with a unitless line height (or "normal"
 * when undefined). Returns each baseline and the block's height.
 */
export function lineBoxes(count: number, top: number, f: Font, lineHeight?: number): { baselines: number[]; height: number } {
  const { ascent, descent } = metrics(f);
  const box = lineHeight ? lineHeight * f.size : ascent + descent;
  const half = (box - (ascent + descent)) / 2;
  return { baselines: Array.from({ length: count }, (_, i) => top + i * box + half + ascent), height: count * box };
}
