import type { Glyph as GlyphName } from '@umpteenth/detect';
import { createElement } from 'react';
import { paint, shapeOf } from './glyphShapes';

function Shape({ name, color }: { name: GlyphName; color: string }) {
  const s = shapeOf(name);
  return createElement(s.tag, { ...s.attrs, ...paint(s, color) });
}

/** The glyph beside a friction type's name: color is never the only cue. */
export function Glyph({ name, color, size = 12, className }: { name: GlyphName; color: string; size?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 100 100" aria-hidden="true" focusable="false" className={className} style={{ flex: 'none' }}>
      <Shape name={name} color={color} />
    </svg>
  );
}

/** A small glyph as an SVG fragment at a position, for use inside the share card's SVG. */
export function GlyphAt({ name, color, x, y, size }: { name: GlyphName; color: string; x: number; y: number; size: number }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${size / 100})`} aria-hidden="true">
      <Shape name={name} color={color} />
    </g>
  );
}
