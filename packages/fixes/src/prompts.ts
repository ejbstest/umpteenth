import type { AuditReport } from '@afterword/analyze';
import type { NormalizedConversation } from '@afterword/parsers';

export interface PastPrompt {
  conversationId: string;
  /** Your first message in the conversation. */
  text: string;
  title: string;
  at?: string;
  /** Friction types that followed it, most frequent first. */
  types: string[];
  followUps: number;
}

/**
 * Requests worth trying again with your new instructions: the opening message of conversations
 * where you had to follow up, the most follow-ups first. Only your own messages.
 */
export function pastPrompts(report: Pick<AuditReport, 'hits'>, conversations: NormalizedConversation[], limit = 6): PastPrompt[] {
  const byConv = new Map<string, Map<string, number>>();
  for (const h of report.hits) {
    if (!h.followUp || h.type === 'abandonment') continue;
    const m = byConv.get(h.conversationId) ?? new Map<string, number>();
    m.set(h.type, (m.get(h.type) ?? 0) + h.count);
    byConv.set(h.conversationId, m);
  }
  const seen = new Set<string>();
  const out: PastPrompt[] = [];
  const ranked = conversations
    .filter((c) => byConv.has(c.id))
    .map((c) => ({ c, types: byConv.get(c.id)!, n: [...byConv.get(c.id)!.values()].reduce((a, b) => a + b, 0) }))
    .sort((a, b) => b.n - a.n || (b.c.createdAt ?? '').localeCompare(a.c.createdAt ?? ''));
  for (const { c, types, n } of ranked) {
    const first = c.messages.find((m) => m.role === 'user' && m.text.trim());
    const text = first?.text.trim() ?? '';
    const key = text.toLowerCase().replace(/\s+/g, ' ');
    if (text.length < 20 || text.length > 1500 || seen.has(key)) continue;
    seen.add(key);
    const p: PastPrompt = { conversationId: c.id, text, title: c.title, types: [...types].sort((a, b) => b[1] - a[1]).map(([t]) => t), followUps: n };
    if (c.createdAt) p.at = c.createdAt;
    out.push(p);
    if (out.length >= limit) break;
  }
  return out;
}
