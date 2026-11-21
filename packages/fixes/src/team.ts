import type { AuditReport } from '@afterword/analyze';
import { buildInstructions, type InstructionsResult } from './instructions';
import { frictionRules } from './rules';
import type { FixLine } from './types';

export interface TeamFixes {
  rules: FixLine[];
  /** For a shared Claude project or a team's custom GPT. */
  project: InstructionsResult;
  /** For ChatGPT custom instructions on a paid plan. */
  chatgpt: InstructionsResult;
  /** Types left out, with why. */
  left: { id: string; reason: string }[];
}

/**
 * Team instructions from a merged team report. Voice is left out: each person's voice is their own,
 * and one rule can't describe several. The other rules read the same as for one person ("when I
 * correct something"), which works from any team member's side of a shared project.
 */
export function teamFixes(report: AuditReport): TeamFixes {
  const all = frictionRules({ report });
  const rules = all.filter((r) => r.id !== 'rule.voice');
  const left = all.length !== rules.length ? [{ id: 'voice', reason: 'Voice is personal, so it is left out of team instructions. Each person can add their own.' }] : [];
  return {
    rules,
    project: buildInstructions(rules, 'claude-project'),
    chatgpt: buildInstructions(rules, 'chatgpt', { chatgptPlan: 'paid' }),
    left,
  };
}
