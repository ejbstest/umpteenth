import { targetInfo, type InstructionTarget, type TargetInfo } from './limits';
import type { FixLine } from './types';

export interface InstructionsResult {
  target: InstructionTarget;
  info: TargetInfo;
  /** Lines that fit, strongest first. */
  lines: FixLine[];
  /** Lines left out to stay within the limit. */
  dropped: FixLine[];
  /** What to paste. */
  text: string;
  chars: number;
}

/** Character count as the product fields count it: UTF-16 code units, like a textarea's maxlength. */
export const countChars = (s: string) => s.length;

function render(target: InstructionTarget, lines: FixLine[]): string {
  if (target === 'claude-project') return lines.map((l) => `- ${l.text}`).join('\n');
  return lines.map((l) => l.text).join('\n');
}

/**
 * Fits rules into a product's instruction field. Lines are kept in order of strength; the weakest
 * are dropped (and listed) until the text fits.
 */
export function buildInstructions(rules: FixLine[], target: InstructionTarget, opts: { chatgptPlan?: 'free' | 'paid' } = {}): InstructionsResult {
  const info = targetInfo(target, opts);
  const lines: FixLine[] = [];
  const dropped: FixLine[] = [];
  for (const line of rules) {
    const next = render(target, [...lines, line]);
    if (countChars(next) <= info.limit) lines.push(line);
    else dropped.push(line);
  }
  const text = render(target, lines);
  return { target, info, lines, dropped, text, chars: countChars(text) };
}
