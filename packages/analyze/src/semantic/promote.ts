import { validateRulePack, type FrictionTypeDef, type RulePack } from '@afterword/detect';
import { encodeCentroid, type SemanticCluster } from './cluster';

/** Colors for types you name yourself. Measured: 5.6–6.3:1 on Mist, 7.3–9.0:1 for the dark variants on Ink. */
export const CUSTOM_COLORS: { color: string; darkColor: string }[] = [
  { color: '#8A3B6E', darkColor: '#E79BC9' },
  { color: '#2B6A3F', darkColor: '#7FD39A' },
  { color: '#6B4FA8', darkColor: '#B9A3F0' },
  { color: '#8C4A1C', darkColor: '#E7A271' },
];

function slug(name: string): string {
  return (
    name
      .toLowerCase()
      .normalize('NFKD')
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, 40) || 'custom'
  );
}

/**
 * Turns a cluster into a friction type you named. It matches by meaning when the semantic pass is
 * on (the cluster's centroid), and by its most common phrasings when it is off.
 */
export function promoteCluster(cluster: SemanticCluster, name: string, modelId: string, existing: FrictionTypeDef[] = []): FrictionTypeDef {
  const base = `custom_${slug(name)}`;
  let id = base;
  for (let i = 2; existing.some((t) => t.id === id); i++) id = `${base}_${i}`;
  const palette = CUSTOM_COLORS[existing.filter((t) => t.id.startsWith('custom_')).length % CUSTOM_COLORS.length]!;
  const phrases = [...new Set([...cluster.phrases.filter((p) => p.count >= 2).map((p) => p.phrase), ...cluster.terms.slice(0, 3)])];
  const label = name.trim() || cluster.label;
  return {
    id,
    label,
    short: label.length > 18 ? `${label.slice(0, 17).trimEnd()}…` : label,
    shareLabel: `times I asked about ${label.toLowerCase()}`,
    color: palette.color,
    darkColor: palette.darkColor,
    glyph: 'star',
    family: 'correction',
    rules: phrases.length ? [{ id: `${id}.phrases`, phrases, when: { followUp: true } }] : [],
    examples: cluster.examples.map((e) => e.text),
    // 90% of the cluster's members reach this similarity to its centre.
    semantic: { modelId, centroid: encodeCentroid(cluster.centroid), threshold: Math.max(0.45, Math.round(cluster.cohesion * 100) / 100) },
  };
}

/** Your own rule pack, saved alongside the built-in one. */
export function customPack(types: FrictionTypeDef[], version = '1.0.0'): RulePack {
  const pack: RulePack = { id: 'my-rules', version, description: 'Friction types you named from your own clusters.', types };
  const errors = validateRulePack(pack);
  if (errors.length) throw new Error(`Your rule pack is not valid: ${errors.join('; ')}`);
  return pack;
}
