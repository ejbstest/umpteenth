/**
 * Generic formats, the escape hatch for anything else (see docs/formats/generic.md):
 *   - JSONL, one message per line: {role, content, ts?, conversation?, title?}
 *   - JSONL, one conversation per line: {messages: [...], title?, id?} (OpenAI fine-tuning style)
 *   - JSON: {messages: [...]}, an array of those, or a bare array of {role, content}
 * `content` may be a string or OpenAI-style parts ([{type: "text", text}, {type: "image_url"}]).
 */
import type { Block, NormalizedConversation, NormalizedMessage } from '../types';
import { finishConversation, isObject, makeMessage, normalizeRole, splitFenced, str, titleFrom, toIso, type JsonObject } from '../util';
import type { AdapterContext, Collector } from './types';

const TIME_KEYS = ['ts', 'timestamp', 'created_at', 'createdAt', 'create_time', 'time'] as const;
const CONVERSATION_KEYS = ['conversation', 'conversation_id', 'conversationId', 'thread', 'thread_id', 'session', 'session_id'] as const;

function timeOf(o: JsonObject): string | undefined {
  for (const k of TIME_KEYS) {
    const v = toIso(o[k]);
    if (v) return v;
  }
  return undefined;
}

function contentToBlocks(content: unknown, ctx: AdapterContext): Block[] {
  if (typeof content === 'string') return splitFenced(content);
  if (!Array.isArray(content)) return [];
  const out: Block[] = [];
  for (const p of content) {
    if (typeof p === 'string') out.push(...splitFenced(p));
    else if (isObject(p)) {
      const t = str(p.type);
      if ((t === 'text' || t === 'input_text' || t === 'output_text') && typeof p.text === 'string') out.push(...splitFenced(p.text));
      else if (t === 'image_url' || t === 'input_image' || t === 'image') out.push({ type: 'image_ref' });
      else if (t === 'file' || t === 'input_file') out.push({ type: 'file_ref', name: str(p.filename) ?? 'file' });
      else ctx.warnings.add(`Generic: skipped content parts of type "${t ?? 'missing'}"`);
    }
  }
  return out;
}

export function genericMessage(o: unknown, i: number, ctx: AdapterContext): NormalizedMessage | null {
  if (!isObject(o)) return null;
  const role = normalizeRole(o.role ?? o.sender ?? o.author);
  if (!role) {
    ctx.skip();
    ctx.warnings.add('Generic: skipped messages without a recognizable role');
    return null;
  }
  let blocks = contentToBlocks(o.content ?? o.text, ctx);
  if (Array.isArray(o.tool_calls)) {
    for (const tc of o.tool_calls) {
      if (!isObject(tc)) continue;
      const fn = isObject(tc.function) ? tc.function : undefined;
      const b: Block = { type: 'tool_call', name: str(fn?.name) ?? str(tc.name) ?? 'tool', input: fn?.arguments ?? tc.input ?? null };
      const id = str(tc.id);
      if (id) b.id = id;
      blocks.push(b);
    }
  }
  if (role === 'tool') {
    const forId = str(o.tool_call_id);
    const output = blocks.map((b) => (b.type === 'text' ? b.text : b.type === 'code' ? b.code : '')).join('\n');
    blocks = [forId ? { type: 'tool_result', forId, output } : { type: 'tool_result', output }];
  }
  if (blocks.length === 0) return null;
  return makeMessage({ id: str(o.id) ?? `${i}`, role, blocks, createdAt: timeOf(o), model: str(o.model), index: i });
}

function conversationFrom(messagesRaw: unknown[], meta: JsonObject, ctx: AdapterContext, fallbackId: string): NormalizedConversation {
  const messages = messagesRaw.map((m, i) => genericMessage(m, i, ctx)).filter((m): m is NormalizedMessage => !!m);
  const firstUser = messages.find((m) => m.role === 'user');
  const created = timeOf(meta) ?? messages.find((m) => m.createdAt)?.createdAt;
  const updated = toIso(meta.updated_at) ?? [...messages].reverse().find((m) => m.createdAt)?.createdAt;
  return finishConversation({
    provider: 'generic',
    id: str(meta.id) ?? fallbackId,
    title: str(meta.title)?.trim() || titleFrom(firstUser?.text),
    project: str(meta.project),
    createdAt: created,
    updatedAt: updated,
    messages,
    warnings: [],
  });
}

/** Records are either whole conversations ({messages}) or single messages ({role, content}). */
export class GenericCollector implements Collector {
  provider = 'generic';
  private groups = new Map<string, { meta: JsonObject; messages: unknown[] }>();

  constructor(private readonly fileKey: string) {}

  accept(record: unknown, ctx: AdapterContext): void {
    if (!isObject(record)) return;
    if (Array.isArray(record.messages)) {
      ctx.emit(conversationFrom(record.messages, record, ctx, `${this.fileKey}-${ctx.recordIndex}`));
      return;
    }
    let key = this.fileKey;
    for (const k of CONVERSATION_KEYS) {
      const v = record[k];
      if (typeof v === 'string' || typeof v === 'number') {
        key = String(v);
        break;
      }
    }
    let g = this.groups.get(key);
    if (!g) {
      g = { meta: { id: key }, messages: [] };
      this.groups.set(key, g);
    }
    if (typeof record.title === 'string' && !g.meta.title) g.meta.title = record.title;
    g.messages.push(record);
  }

  finish(ctx: AdapterContext): void {
    for (const [key, g] of this.groups) ctx.emit(conversationFrom(g.messages, g.meta, ctx, key));
    this.groups.clear();
  }
}

export function genericCollector(fileKey: string): Collector {
  return new GenericCollector(fileKey);
}
