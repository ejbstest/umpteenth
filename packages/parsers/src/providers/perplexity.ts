/**
 * Perplexity's account data export (Settings, Account, "Export data"), file
 * `conversations-<date>_<time>-<id>.json`. Checked against a real export on 2026-12-04 (keys only):
 *
 *   { "conversations": [ { context_uuid, context_title, created_at, updated_at, mode,
 *       collection_uuid, entries: [ { entry_uuid, query, answer, created_at, label,
 *       query_status, engine_mode } ] } ] }
 *
 * One thread is one conversation; each entry is your query and Perplexity's answer.
 * `mode` and `engine_mode` (pro, reasoning, deep_research…) are kept as the model name.
 * Entries that never finished (query_status BLOCKED, FAILED or PENDING) keep the query and
 * drop the empty answer. The export's companion `user-data-….xlsx` holds account settings,
 * not conversations, and is not read.
 */
import type { Block, NormalizedMessage } from '../types';
import { finishConversation, isObject, makeMessage, splitFenced, str, titleFrom, toIso } from '../util';
import type { AdapterContext, Collector } from './types';

const LINK = /\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g;

export function isPerplexityThread(v: unknown): boolean {
  if (!isObject(v) || typeof v.context_uuid !== 'string' || !Array.isArray(v.entries)) return false;
  const first = v.entries[0];
  return v.entries.length === 0 || (isObject(first) && ('query' in first || 'answer' in first));
}

function citations(text: string): Block[] {
  const out: Block[] = [];
  const seen = new Set<string>();
  for (const m of text.matchAll(LINK)) {
    if (seen.has(m[2]!)) continue;
    seen.add(m[2]!);
    out.push({ type: 'citation', url: m[2]!, title: m[1]! });
  }
  return out;
}

export class PerplexityCollector implements Collector {
  provider = 'perplexity' as const;

  accept(record: unknown, ctx: AdapterContext): void {
    if (!isPerplexityThread(record)) {
      ctx.skip();
      return;
    }
    const r = record as Record<string, unknown> & { entries: unknown[] };
    const id = str(r.context_uuid) ?? `perplexity-${ctx.recordIndex}`;
    const messages: NormalizedMessage[] = [];
    let unfinished = 0;
    r.entries.forEach((e, i) => {
      if (!isObject(e)) {
        ctx.skip();
        return;
      }
      const at = toIso(e.created_at);
      const model = str(e.engine_mode) ?? str(r.mode)?.toLowerCase();
      const query = str(e.query)?.trim();
      const answer = str(e.answer)?.trim();
      const entryId = str(e.entry_uuid) ?? `${id}-${i}`;
      if (query) messages.push(makeMessage({ id: `${entryId}-q`, role: 'user', blocks: splitFenced(query), createdAt: at, index: messages.length }));
      if (answer) {
        const blocks = splitFenced(answer);
        blocks.push(...citations(answer));
        messages.push(makeMessage({ id: `${entryId}-a`, role: 'assistant', blocks, createdAt: at, model, index: messages.length }));
      } else if (query) unfinished++;
    });
    if (unfinished) ctx.warnings.add('Perplexity: some answers never finished (blocked, failed or pending), so only the question was read');
    if (!messages.some((m) => m.role === 'user')) {
      ctx.skip();
      return;
    }
    const createdAt = toIso(r.created_at) ?? messages[0]?.createdAt;
    ctx.emit(
      finishConversation({
        provider: 'perplexity',
        id,
        title: titleFrom(str(r.context_title) ?? messages.find((m) => m.role === 'user')?.text),
        createdAt,
        updatedAt: toIso(r.updated_at) ?? messages.at(-1)?.createdAt ?? createdAt,
        messages,
        warnings: [],
      }),
    );
  }
}
