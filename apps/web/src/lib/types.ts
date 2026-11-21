import type { FrictionSummary } from '@afterword/analyze';
import { countWord, listWords, num } from './format';

/** The color of a friction type, from tokens for built-in types and from the data for types you named. */
export function typeColor(t: Pick<FrictionSummary, 'id' | 'color' | 'darkColor'>, dark = false): string {
  const token = `--color-${t.id.replace(/_/g, '-')}${dark ? '-dark' : ''}`;
  return `var(${token}, ${dark ? (t.darkColor ?? t.color) : t.color})`;
}

/** How each type reads in the report's lead sentence: "asked for something shorter 101 times". */
const LEAD_PHRASE: Record<string, string> = {
  voice: 're-explained your voice',
  length: 'asked for something shorter',
  handoff: 'rebuilt project context',
  tells: 'removed what sounds like AI',
  format: 'fixed the format',
  correction: 'corrected the assistant',
  regeneration: 'regenerated or edited a turn',
  invented: 'caught an invented fact',
  over_asking: 'told the assistant to decide',
  abandonment: 'left a thread right after correcting it',
};

export function leadPhrase(t: FrictionSummary): string {
  return LEAD_PHRASE[t.id] ?? t.label.toLowerCase();
}

/** The report headline: "You re-explained your voice 195 times." */
export function headline(t: FrictionSummary | undefined): string {
  if (!t || t.count === 0) return 'No repeated friction stood out.';
  if (t.headline) return t.headline.replace('{count}', num(t.count));
  return `You ${leadPhrase(t)} ${num(t.count)} times.`;
}

/** The sentence under the headline. */
export function lead(types: FrictionSummary[], headlineCount: number): string {
  const [, second, third] = types;
  const parts: string[] = [];
  const also = [second, third].filter((t): t is FrictionSummary => !!t && t.count > 0).map((t) => `${leadPhrase(t)} ${num(t.count)} times`);
  if (also.length) parts.push(`You also ${listWords(also)}.`);
  if (headlineCount > 1) parts.push(`${countWord(headlineCount)} patterns account for most of the back-and-forth. Each one has a fix you can paste in today.`);
  else if (headlineCount === 1) parts.push('It has a fix you can paste in today.');
  return parts.join(' ');
}
