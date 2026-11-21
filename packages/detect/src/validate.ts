import type { RulePack } from './types';

const GLYPHS = new Set(['circle', 'square', 'diamond', 'triangle', 'cross', 'bar', 'ring', 'hexagon', 'pentagon', 'slash', 'star']);
const HEX = /^#[0-9A-Fa-f]{6}$/;

function tryRegex(src: string, where: string, errors: string[]): void {
  try {
    new RegExp(src, 'i');
  } catch (e) {
    errors.push(`${where}: invalid regex (${(e as Error).message})`);
  }
}

/** Checks a rule pack before it is used. Returns plain-language errors; an empty list means valid. */
export function validateRulePack(value: unknown): string[] {
  const errors: string[] = [];
  if (!value || typeof value !== 'object') return ['A rule pack must be a JSON object'];
  const p = value as Partial<RulePack>;
  if (typeof p.id !== 'string' || !/^[a-z0-9][a-z0-9-]*$/.test(p.id)) errors.push('id: use lowercase letters, numbers and dashes');
  if (typeof p.version !== 'string' || !/^\d+\.\d+\.\d+$/.test(p.version)) errors.push('version: use semantic versioning, such as 1.0.0');
  if (!Array.isArray(p.types)) return [...errors, 'types: must be a list'];
  const ids = new Set<string>();
  p.types.forEach((t, i) => {
    const where = `types[${i}]${t?.id ? ` (${t.id})` : ''}`;
    if (!t || typeof t !== 'object') return void errors.push(`${where}: must be an object`);
    if (typeof t.id !== 'string' || !/^[a-z][a-z0-9_]*$/.test(t.id)) errors.push(`${where}: id must be lowercase, starting with a letter`);
    else if (ids.has(t.id)) errors.push(`${where}: duplicate id`);
    else ids.add(t.id);
    for (const k of ['label', 'short'] as const) if (typeof t[k] !== 'string' || !t[k]) errors.push(`${where}: ${k} is required`);
    if (!HEX.test(t.color ?? '')) errors.push(`${where}: color must be a hex color such as #2F5BD3`);
    if (t.darkColor !== undefined && !HEX.test(t.darkColor)) errors.push(`${where}: darkColor must be a hex color`);
    if (!GLYPHS.has(t.glyph)) errors.push(`${where}: glyph must be one of ${[...GLYPHS].join(', ')}`);
    if (!Array.isArray(t.rules)) return void errors.push(`${where}: rules must be a list`);
    const ruleIds = new Set<string>();
    t.rules.forEach((r, j) => {
      const rw = `${where}.rules[${j}]`;
      if (typeof r.id !== 'string') errors.push(`${rw}: id is required`);
      else if (ruleIds.has(r.id)) errors.push(`${rw}: duplicate rule id ${r.id}`);
      else ruleIds.add(r.id);
      if (r.regex !== undefined) tryRegex(r.regex, rw, errors);
      if (r.exclude !== undefined) tryRegex(r.exclude, `${rw}.exclude`, errors);
      if (r.phrases !== undefined && (!Array.isArray(r.phrases) || r.phrases.some((x) => typeof x !== 'string'))) errors.push(`${rw}: phrases must be a list of strings`);
      if (!r.regex && !r.phrases) errors.push(`${rw}: needs phrases or a regex`);
    });
    if (t.examples !== undefined && (!Array.isArray(t.examples) || t.examples.some((x) => typeof x !== 'string'))) errors.push(`${where}: examples must be a list of strings`);
    for (const d of t.detectors ?? []) {
      if (!['repeat', 'branches', 'abandonment'].includes(d.kind)) errors.push(`${where}: unknown detector ${String(d.kind)}`);
      if (d.kind === 'abandonment' && d.ack) tryRegex(d.ack, `${where}.abandonment.ack`, errors);
    }
  });
  for (const h of p.headlineTypes ?? []) if (!ids.has(h)) errors.push(`headlineTypes: ${h} is not a type in this pack`);
  return errors;
}
