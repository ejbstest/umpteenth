import type { Glyph as GlyphName } from '@umpteenth/detect';

/**
 * Each friction type has a glyph as well as a color, so color is never the only cue. Shapes follow
 * the reference's clip-paths (docs/design/Main.dc.html), in a 100×100 box. One source for the app
 * (glyphs.tsx) and for files made from the report (reportExport.ts).
 */
export type Shape = { tag: 'circle' | 'rect' | 'polygon'; attrs: Record<string, string | number>; stroke?: boolean };

export const SHAPES: Record<GlyphName, Shape> = {
  circle: { tag: 'circle', attrs: { cx: 50, cy: 50, r: 50 } },
  square: { tag: 'rect', attrs: { width: 100, height: 100 } },
  triangle: { tag: 'polygon', attrs: { points: '50,0 100,100 0,100' } },
  diamond: { tag: 'polygon', attrs: { points: '50,0 100,50 50,100 0,50' } },
  cross: { tag: 'polygon', attrs: { points: '35,0 65,0 65,35 100,35 100,65 65,65 65,100 35,100 35,65 0,65 0,35 35,35' } },
  bar: { tag: 'rect', attrs: { x: 30, width: 40, height: 100 } },
  ring: { tag: 'circle', attrs: { cx: 50, cy: 50, r: 38 }, stroke: true },
  hexagon: { tag: 'polygon', attrs: { points: '25,4 75,4 100,50 75,96 25,96 0,50' } },
  pentagon: { tag: 'polygon', attrs: { points: '50,0 100,38 81,100 19,100 0,38' } },
  slash: { tag: 'polygon', attrs: { points: '70,0 100,0 30,100 0,100' } },
  star: { tag: 'polygon', attrs: { points: '50,0 61,35 98,35 68,57 79,91 50,70 21,91 32,57 2,35 39,35' } },
};

export const shapeOf = (name: GlyphName): Shape => SHAPES[name] ?? SHAPES.circle;

/** Paint attributes for a shape: filled, or a thick ring. */
export const paint = (s: Shape, color: string): Record<string, string | number> => (s.stroke ? { fill: 'none', stroke: color, strokeWidth: 24 } : { fill: color });

/** A glyph as an SVG string, for static files. `color` must already be safe for an attribute. */
export function glyphSvg(name: GlyphName, color: string, size = 12): string {
  const s = shapeOf(name);
  const attrs = { ...s.attrs, ...paint(s, color) };
  const a = Object.entries(attrs)
    .map(([k, v]) => `${k.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)}="${v}"`)
    .join(' ');
  return `<svg width="${size}" height="${size}" viewBox="0 0 100 100" aria-hidden="true" style="flex:none"><${s.tag} ${a}/></svg>`;
}
