import type { NormalizedConversation, ParseStats } from './types';
import { monthKey } from './util';

/** Conversation counts by month of creation (YYYY-MM, UTC). */
export function computeStats(conversations: NormalizedConversation[], skipped: number): ParseStats {
  const byMonth: Record<string, number> = {};
  let messages = 0;
  for (const c of conversations) {
    messages += c.messages.length;
    const m = monthKey(c.createdAt ?? c.messages[0]?.createdAt);
    if (m) byMonth[m] = (byMonth[m] ?? 0) + 1;
  }
  const sorted: Record<string, number> = {};
  for (const k of Object.keys(byMonth).sort()) sorted[k] = byMonth[k]!;
  return { conversations: conversations.length, messages, skipped, byMonth: sorted };
}

/** One JSON object per conversation, one per line. */
export function toJSONL(conversations: NormalizedConversation[]): string {
  return conversations.map((c) => JSON.stringify(c)).join('\n') + (conversations.length ? '\n' : '');
}
