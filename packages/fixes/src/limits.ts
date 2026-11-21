/**
 * Length limits for where instructions get pasted. Checked 2026-11-21 (see docs/DECISIONS.md).
 */
export type InstructionTarget = 'chatgpt' | 'claude-preferences' | 'claude-project';

export interface TargetInfo {
  label: string;
  where: string;
  /** Characters the field accepts, or a guideline when no limit is published. */
  limit: number;
  /** True when `limit` is a published hard limit; false when it is Umpteenth's guideline. */
  hard: boolean;
  note: string;
}

export const CHATGPT_LIMITS = {
  /** Free and Go. */
  free: 1500,
  /** Plus, Pro, Business, Enterprise and Education, since 15 July 2026 (OpenAI release notes). */
  paid: 5000,
};

export function targetInfo(target: InstructionTarget, opts: { chatgptPlan?: 'free' | 'paid' } = {}): TargetInfo {
  switch (target) {
    case 'chatgpt': {
      const paid = opts.chatgptPlan === 'paid';
      return {
        label: 'ChatGPT custom instructions',
        where: 'Settings, Personalization, Custom instructions',
        limit: paid ? CHATGPT_LIMITS.paid : CHATGPT_LIMITS.free,
        hard: true,
        note: paid ? 'Paid plans allow 5,000 characters (since July 15, 2026).' : 'Free and Go allow 1,500 characters. Paid plans allow 5,000.',
      };
    }
    case 'claude-preferences':
      return {
        label: 'Claude profile preferences',
        where: 'Settings, Profile, personal preferences',
        limit: 1500,
        hard: false,
        // TODO(VERIFY): Anthropic's help center publishes no limit for this field (checked 2026-11-21).
        note: 'Anthropic publishes no limit for this field. Umpteenth keeps it under 1,500 characters so it stays short and works anywhere.',
      };
    case 'claude-project':
      return {
        label: 'Claude project instructions',
        where: 'the project’s instructions (open the project, then Set project instructions)',
        limit: 8000,
        hard: false,
        note: 'Anthropic publishes no limit for project instructions. Umpteenth keeps them under 8,000 characters.',
      };
  }
}
