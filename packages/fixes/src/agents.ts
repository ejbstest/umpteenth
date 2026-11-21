import { categorize, type AuditReport } from '@umpteenth/analyze';
import type { Hit } from '@umpteenth/detect';
import type { NormalizedConversation } from '@umpteenth/parsers';
import { evidenceFor } from './rules';
import { confidenceOf, fmt, plural, type FixLine } from './types';

export interface AgentRules {
  /** Coding conversations the rules were drawn from. */
  conversations: number;
  working: FixLine[];
  beforeFinish: FixLine[];
}

/** Claude Code and Codex sessions, and chats whose first request is a coding task. */
export function isCoding(c: NormalizedConversation): boolean {
  if (c.provider === 'claude-code' || c.provider === 'codex') return true;
  const first = c.messages.find((m) => m.role === 'user' && m.text.trim());
  return !!first && categorize(first.text) === 'coding';
}

function lastAssistantAsked(c: NormalizedConversation, before: number): boolean {
  for (let i = before - 1; i >= 0; i--) {
    const m = c.messages[i]!;
    if (m.role === 'user') return false;
    if (m.role === 'assistant' && m.text.trim()) return m.text.slice(-400).includes('?');
  }
  return false;
}

/** Rules for coding agents, from the friction in your coding conversations only. */
export function agentRules(report: AuditReport, conversations: NormalizedConversation[], minCount = 2): AgentRules {
  const coding = conversations.filter(isCoding);
  const ids = new Set(coding.map((c) => c.id));
  const hits = report.hits.filter((h) => ids.has(h.conversationId));
  const by = (type: string) => hits.filter((h) => h.type === type);
  const stats = (list: Hit[]) => ({ count: list.reduce((a, h) => a + h.count, 0), followUps: list.filter((h) => h.followUp).reduce((a, h) => a + h.count, 0), conversations: new Set(list.map((h) => h.conversationId)).size });
  const make = (id: string, type: string, text: string, basis?: string): FixLine | undefined => {
    const list = by(type);
    const s = stats(list);
    if (s.count < minCount) return undefined;
    return {
      id: `agents.${id}`,
      text,
      basis: basis ?? `Based on ${plural(s.count, 'request')} in ${plural(s.conversations, 'coding conversation')}`,
      evidence: evidenceFor(list, s, [type]),
      confidence: confidenceOf(s.count, s.conversations),
    };
  };

  // Every answer to an agent question in coding work, for the over-asking basis.
  let answered = 0;
  for (const c of coding) c.messages.forEach((m, i) => m.role === 'user' && lastAssistantAsked(c, i) && answered++);
  const decide = by('over_asking');

  const working = [
    make('decide', 'over_asking', 'Decide routine choices yourself: formatting, naming, which option or file to use. Say what you chose.', `Based on ${plural(answered, 'agent question')} you answered, ${fmt(decide.length)} of them “you decide”`),
    make('in-place', 'format', 'Edit existing files in place. Keep their structure.'),
    make('reread', 'correction', 'Before you finish, re-read my request and check each part of it.'),
    make('exists', 'invented', 'Check that an API, flag or package exists before you use it. Say so when you are not sure.'),
    make('short', 'length', 'Keep explanations short. Lead with what changed.'),
    make('plain', 'tells', 'Write comments and docs plainly: no filler, no hype.'),
  ].filter((x): x is FixLine => !!x);
  const beforeFinish = [make('handoff', 'handoff', 'Write a handoff: objective, facts with dates, decisions, what is left, next action.')].filter((x): x is FixLine => !!x);
  return { conversations: coding.length, working, beforeFinish };
}

export interface RenderOptions {
  /** Add each line's basis as an HTML comment, so the file keeps its evidence. Defaults to true. */
  evidence?: boolean;
}

function section(title: string, lines: FixLine[], evidence: boolean): string {
  if (!lines.length) return '';
  return [`## ${title}`, ...lines.map((l) => (evidence ? `- ${l.text} <!-- ${l.basis} -->` : `- ${l.text}`))].join('\n');
}

/** A block to add to CLAUDE.md. */
export function renderClaudeMd(rules: AgentRules, opts: RenderOptions = {}): string {
  const ev = opts.evidence !== false;
  return [section('Working with me', rules.working, ev), section('Before you finish', rules.beforeFinish, ev)].filter(Boolean).join('\n\n') + '\n';
}

/** A block to add to AGENTS.md (the same rules; AGENTS.md is plain Markdown read by Codex, Cursor and others). */
export function renderAgentsMd(rules: AgentRules, opts: RenderOptions = {}): string {
  const ev = opts.evidence !== false;
  return [section('Working with me', rules.working, ev), section('Before you finish', rules.beforeFinish, ev)].filter(Boolean).join('\n\n') + '\n';
}
