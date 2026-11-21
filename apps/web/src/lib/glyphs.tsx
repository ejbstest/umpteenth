import type { Glyph as GlyphName } from '@afterword/detect';

/**
 * Each friction type has a glyph as well as a color, so color is never the only cue.
 * Shapes follow the reference's clip-paths (docs/design/Main.dc.html), drawn as SVG in a 100×100 box.
 */
const SHAPES: Record<GlyphName, (fill: string) => React.ReactNode> = {
  circle: (f) => <circle cx="50" cy="50" r="50" fill={f} />,
  square: (f) => <rect width="100" height="100" fill={f} />,
  triangle: (f) => <polygon points="50,0 100,100 0,100" fill={f} />,
  diamond: (f) => <polygon points="50,0 100,50 50,100 0,50" fill={f} />,
  cross: (f) => <polygon points="35,0 65,0 65,35 100,35 100,65 65,65 65,100 35,100 35,65 0,65 0,35 35,35" fill={f} />,
  bar: (f) => <rect x="30" width="40" height="100" fill={f} />,
  ring: (f) => <circle cx="50" cy="50" r="38" fill="none" stroke={f} strokeWidth="24" />,
  hexagon: (f) => <polygon points="25,4 75,4 100,50 75,96 25,96 0,50" fill={f} />,
  pentagon: (f) => <polygon points="50,0 100,38 81,100 19,100 0,38" fill={f} />,
  slash: (f) => <polygon points="70,0 100,0 30,100 0,100" fill={f} />,
  star: (f) => <polygon points="50,0 61,35 98,35 68,57 79,91 50,70 21,91 32,57 2,35 39,35" fill={f} />,
};

export function Glyph({ name, color, size = 12, className }: { name: GlyphName; color: string; size?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 100 100" aria-hidden="true" focusable="false" className={className} style={{ flex: 'none' }}>
      {SHAPES[name]?.(color) ?? SHAPES.circle(color)}
    </svg>
  );
}

/** A small glyph as an SVG fragment at a position, for use inside the share card's SVG. */
export function GlyphAt({ name, color, x, y, size }: { name: GlyphName; color: string; x: number; y: number; size: number }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${size / 100})`} aria-hidden="true">
      {SHAPES[name]?.(color) ?? SHAPES.circle(color)}
    </g>
  );
}
