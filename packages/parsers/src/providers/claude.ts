/**
 * Claude data export (`conversations.json`, `projects.json`, `users.json`).
 *
 * Fields used (see docs/formats/claude.md):
 *   conversation: uuid, name, created_at, updated_at, chat_messages[]
 *   message:      uuid, sender (human | assistant), text, content[], created_at,
 *                 attachments[].file_name|file_type, files[].file_name
 *   content[]:    text {text}, tool_use {name, input, id}, tool_result {content, tool_use_id},
 *                 thinking {thinking}
 *   projects.json: uuid, name
 * TODO(VERIFY): the key that joins a conversation to projects.json. It is used only when a
 * conversation carries `project_uuid` or `project.uuid`. Otherwise a warning says projects
 * could not be attached.
 * TODO(VERIFY): `parent_message_uuid` for branches. Used only when present.
 * `users.json` is never read: it holds account details and adds nothing to the analysis.
 */
import type { Block, NormalizedConversation, NormalizedMessage } from '../types';
import { finishConversation, isObject, makeMessage, splitFenced, str, toIso, type JsonObject } from '../util';
import type { AdapterContext, Collector } from './types';

function toolResultText(content: unknown): string {
  if (typeof content === 'string') return content;
  if (Array.isArray(content)) {
    return content
      .map((c) => (typeof c === 'string' ? c : isObject(c) ? (str(c.text) ?? '') : ''))
      .filter(Boolean)
      .join('\n');
  }
  return '';
}

function contentBlocks(items: unknown[], ctx: AdapterContext): Block[] {
  const out: Block[] = [];
  for (const raw of items) {
    if (!isObject(raw)) continue;
    const type = str(raw.type);
    switch (type) {
      case 'text': {
        out.push(...splitFenced(str(raw.text) ?? ''));
        const cites = Array.isArray(raw.citations) ? raw.citations : [];
        for (const c of cites) {
          // TODO(VERIFY): citation shape. Only a top-level url is read.
          if (isObject(c) && typeof c.url === 'string') out.push(typeof c.title === 'string' ? { type: 'citation', url: c.url, title: c.title } : { type: 'citation', url: c.url });
        }
        break;
      }
      case 'tool_use': {
        const id = str(raw.id);
        const b: Block = { type: 'tool_call', name: str(raw.name) ?? 'tool', input: raw.input ?? null };
        if (id) b.id = id;
        out.push(b);
        break;
      }
      case 'tool_result': {
        const forId = str(raw.tool_use_id);
        out.push(forId ? { type: 'tool_result', forId, output: toolResultText(raw.content) } : { type: 'tool_result', output: toolResultText(raw.content) });
        break;
      }
      case 'thinking': {
        const text = str(raw.thinking) ?? str(raw.text);
        if (text) out.push({ type: 'thinking', text });
        break;
      }
      case 'token_budget':
      case 'injected_prompt_block':
      case 'document':
        // Non-display blocks. Named files are collected from message metadata.
        break;
      case 'image':
        out.push({ type: 'image_ref' });
        break;
      default:
        ctx.warnings.add(`Claude: skipped content blocks of type "${type ?? 'missing'}"`);
    }
  }
  return out;
}

function fileBlocks(msg: JsonObject): Block[] {
  const out: Block[] = [];
  const seen = new Set<string>();
  for (const key of ['attachments', 'files'] as const) {
    const list = Array.isArray(msg[key]) ? (msg[key] as unknown[]) : [];
    for (const a of list) {
      if (!isObject(a)) continue;
      const name = str(a.file_name);
      if (!name || seen.has(name)) continue;
      seen.add(name);
      const mime = str(a.file_type);
      out.push(mime ? { type: 'file_ref', name, mime } : { type: 'file_ref', name });
    }
  }
  return out;
}

export function convertClaudeConversation(raw: unknown, ctx: AdapterContext): NormalizedConversation | null {
  if (!isObject(raw) || !Array.isArray(raw.chat_messages)) return null;
  const includeThinking = ctx.opts.includeThinking === true;
  const all: (NormalizedMessage & { _parent?: string })[] = [];
  for (const [i, m] of raw.chat_messages.entries()) {
    if (!isObject(m)) continue;
    const sender = str(m.sender);
    const role = sender === 'human' ? 'user' : sender === 'assistant' ? 'assistant' : undefined;
    if (!role) {
      ctx.skip();
      ctx.warnings.add(`Claude: skipped messages from sender "${sender ?? 'missing'}"`);
      continue;
    }
    const content = Array.isArray(m.content) ? m.content : [];
    // Structured turns can repeat hidden/tool content in the legacy text field.
    let blocks = content.length ? contentBlocks(content, ctx) : splitFenced(str(m.text) ?? '');
    blocks = [...blocks, ...fileBlocks(m)];
    if (!includeThinking) blocks = blocks.filter((b) => b.type !== 'thinking');
    // Keep even empty nodes until the active branch has been traced.
    const msg = makeMessage({ id: str(m.uuid) ?? `${i}`, role, blocks, createdAt: toIso(m.created_at), index: 0 }) as NormalizedMessage & { _parent?: string };
    const parent = str(m.parent_message_uuid);
    if (parent) msg._parent = parent;
    all.push(msg);
  }

  // Branches, when the export records parent links.
  let messages = all;
  let edits = 0;
  let regenerations = 0;
  let branches = 1;
  const byId = new Map(all.map((m) => [m.id, m]));
  const linked = all.filter((m) => m._parent && byId.has(m._parent));
  if (linked.length > 0) {
    const children = new Map<string, NormalizedMessage[]>();
    for (const m of all) {
      const p = m._parent && byId.has(m._parent) ? m._parent : '';
      const list = children.get(p) ?? [];
      list.push(m);
      children.set(p, list);
    }
    for (const kids of children.values()) {
      const u = kids.filter((k) => k.role === 'user').length;
      const a = kids.filter((k) => k.role === 'assistant').length;
      if (u > 1) edits += u - 1;
      if (a > 1) regenerations += a - 1;
    }
    branches = Math.max(1, all.filter((m) => !(children.get(m.id)?.length)).length);
    // Ignore an unrelated blank trailer, but follow a linked empty leaf:
    // its parent can be on a different branch from the last visible message.
    const tip = all.findLast((m) => m.blocks.length > 0 || (m._parent && byId.has(m._parent)));
    const path: (NormalizedMessage & { _parent?: string })[] = [];
    const seen = new Set<string>();
    for (let m = tip; m && !seen.has(m.id); m = m._parent ? byId.get(m._parent) : undefined) {
      seen.add(m.id);
      path.push(m);
    }
    path.reverse();
    if (ctx.opts.allBranches) {
      const rest = all.filter((m) => !seen.has(m.id));
      messages = [...path.map((m) => ({ ...m, branch: 0 })), ...rest.map((m) => ({ ...m, branch: 1 }))];
    } else messages = path;
  }
  // Omit suppressed nodes from output and link each child to its nearest
  // retained ancestor. Guard against malformed parent cycles as on the active path.
  messages = messages.filter((m) => m.blocks.length > 0);
  for (const m of messages) {
    let parent = m._parent ? byId.get(m._parent) : undefined;
    const visited = new Set([m.id]);
    while (parent && !parent.blocks.length && !visited.has(parent.id)) {
      visited.add(parent.id);
      parent = parent._parent ? byId.get(parent._parent) : undefined;
    }
    if (parent && !visited.has(parent.id)) m.parentId = parent.id;
    delete m._parent;
  }

  return finishConversation({
    provider: 'claude',
    id: str(raw.uuid) ?? `claude-${ctx.recordIndex}`,
    title: str(raw.name)?.trim() || 'Untitled',
    createdAt: toIso(raw.created_at),
    updatedAt: toIso(raw.updated_at),
    messages,
    branches,
    edits,
    regenerations,
    warnings: [],
  });
}

/** Collects Claude conversations. Projects can arrive before or after conversations in a zip, so names are attached at the end. */
export class ClaudeCollector implements Collector {
  provider = 'claude';
  private pending: NormalizedConversation[] = [];
  private projectKeys = new Map<string, string>(); // conversation id → project key
  sawProjectsFile = false;

  constructor(private readonly projects: Map<string, string>) {}

  accept(record: unknown, ctx: AdapterContext): void {
    if (!isObject(record)) return;
    const key = str(record.project_uuid) ?? (isObject(record.project) ? str(record.project.uuid) : undefined);
    const c = convertClaudeConversation(record, ctx);
    if (!c) {
      ctx.warnings.add('Claude: skipped a record that is not a conversation');
      return;
    }
    if (key) this.projectKeys.set(c.id, key);
    this.pending.push(c);
  }

  finish(ctx: AdapterContext): void {
    let attached = 0;
    for (const c of this.pending) {
      const key = this.projectKeys.get(c.id);
      const name = key ? this.projects.get(key) : undefined;
      if (name) {
        c.project = name;
        attached++;
      }
      ctx.emit(c);
    }
    if (this.projects.size > 0 && attached === 0 && this.pending.length > 0) {
      ctx.warnings.add('Claude: projects.json was found, but no conversation names its project, so project names were not attached');
    }
    this.pending = [];
  }
}

/** projects.json: an array of {uuid, name}. */
export function readClaudeProject(record: unknown, into: Map<string, string>): void {
  if (!isObject(record)) return;
  const id = str(record.uuid);
  const name = str(record.name);
  if (id && name) into.set(id, name);
}
