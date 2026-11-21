/**
 * ChatGPT data export (`conversations.json`, or `conversations-NNN.json` in newer zips).
 *
 * Fields used (see docs/formats/chatgpt.md):
 *   conversation: title, create_time, update_time, mapping, current_node, conversation_id | id
 *   node:         id, message, parent, children
 *   message:      id, author.role, author.name, create_time, content.content_type, content.parts,
 *                 recipient, metadata.model_slug, metadata.is_visually_hidden_from_conversation,
 *                 metadata.attachments[].name|mime_type
 * TODO(VERIFY): field shapes against a real export. Unknown content types become counted warnings.
 */
import type { Block, NormalizedConversation, NormalizedMessage, Role } from '../types';
import { finishConversation, isObject, makeMessage, normalizeRole, splitFenced, str, toIso, type JsonObject } from '../util';
import type { AdapterContext, Collector } from './types';

interface GptNode {
  id: string;
  message?: JsonObject | null;
  parent?: string | null;
  children?: string[];
}

function partsToBlocks(parts: unknown[], ctx: AdapterContext): Block[] {
  const blocks: Block[] = [];
  for (const p of parts) {
    if (typeof p === 'string') {
      blocks.push(...splitFenced(p));
    } else if (isObject(p)) {
      const ct = str(p.content_type);
      if (ct === 'image_asset_pointer') blocks.push({ type: 'image_ref' });
      else if (ct === 'audio_transcription' && typeof p.text === 'string') blocks.push({ type: 'text', text: p.text });
      else if (ct === 'audio_asset_pointer' || ct === 'real_time_user_audio_video_asset_pointer') blocks.push({ type: 'file_ref', name: 'audio' });
      else ctx.warnings.add(`ChatGPT: skipped a message part of type "${ct ?? 'unknown'}"`);
    }
  }
  return blocks;
}

/** Converts one message's content to blocks. Returns null when the content type is unknown. */
function contentToBlocks(msg: JsonObject, role: Role, ctx: AdapterContext): Block[] | null {
  const content = isObject(msg.content) ? msg.content : undefined;
  if (!content) return [];
  const ct = str(content.content_type);
  const recipient = str(msg.recipient);
  const toTool = role === 'assistant' && recipient !== undefined && recipient !== 'all';
  const parts = Array.isArray(content.parts) ? content.parts : [];

  switch (ct) {
    case 'text':
    case 'multimodal_text': {
      const blocks = partsToBlocks(parts, ctx);
      if (toTool) return [{ type: 'tool_call', name: recipient!, input: blocks.map((b) => (b.type === 'text' ? b.text : b.type === 'code' ? b.code : '')).join('\n') }];
      if (role === 'tool') return [{ type: 'tool_result', output: blocks.map((b) => (b.type === 'text' ? b.text : '')).join('\n') }];
      return blocks;
    }
    case 'code': {
      const code = str(content.text) ?? '';
      const language = str(content.language);
      if (toTool) return [{ type: 'tool_call', name: recipient!, input: code }];
      return [language && language !== 'unknown' ? { type: 'code', language, code } : { type: 'code', code }];
    }
    case 'execution_output':
      return [{ type: 'tool_result', output: str(content.text) ?? '' }];
    case 'tether_browsing_display':
      return [{ type: 'tool_result', output: str(content.result) ?? str(content.summary) ?? '' }];
    case 'tether_quote': {
      const url = str(content.url);
      const title = str(content.title);
      const blocks: Block[] = [];
      if (url) blocks.push(title ? { type: 'citation', url, title } : { type: 'citation', url });
      return blocks;
    }
    case 'thoughts': {
      const thoughts = Array.isArray(content.thoughts) ? content.thoughts : [];
      const text = thoughts
        .map((t) => (isObject(t) ? [str(t.summary), str(t.content)].filter(Boolean).join('\n') : ''))
        .filter(Boolean)
        .join('\n\n');
      return text ? [{ type: 'thinking', text }] : [];
    }
    case 'reasoning_recap': {
      const text = str(content.content);
      return text ? [{ type: 'thinking', text }] : [];
    }
    case 'user_editable_context': {
      // The user's custom instructions at the time, attached as a hidden system message.
      const text = [str(content.user_profile), str(content.user_instructions)].filter(Boolean).join('\n\n');
      return text ? [{ type: 'text', text }] : [];
    }
    case 'system_error':
      return [{ type: 'tool_result', output: str(content.text) ?? str(content.name) ?? 'error' }];
    default:
      ctx.warnings.add(`ChatGPT: skipped messages with content type "${ct ?? 'missing'}"`);
      return null;
  }
}

function attachmentBlocks(msg: JsonObject): Block[] {
  const md = isObject(msg.metadata) ? msg.metadata : undefined;
  const att = md && Array.isArray(md.attachments) ? md.attachments : [];
  const out: Block[] = [];
  for (const a of att) {
    if (!isObject(a)) continue;
    const name = str(a.name);
    const mime = str(a.mime_type);
    if (!name) continue;
    out.push(mime ? { type: 'file_ref', name, mime } : { type: 'file_ref', name });
  }
  return out;
}

function toMessage(node: GptNode, ctx: AdapterContext, includeThinking: boolean): NormalizedMessage | null | 'skip' {
  const msg = node.message;
  if (!isObject(msg)) return null;
  const author = isObject(msg.author) ? msg.author : undefined;
  const role = normalizeRole(author?.role);
  if (!role) {
    ctx.warnings.add('ChatGPT: skipped messages with an unknown author role');
    return 'skip';
  }
  const md = isObject(msg.metadata) ? msg.metadata : undefined;
  // Hidden messages (such as the custom instructions ChatGPT attaches) are never the user's own words.
  const hidden = md?.is_visually_hidden_from_conversation === true;
  let blocks = contentToBlocks(msg, role, ctx);
  if (blocks === null) return hidden ? null : 'skip';
  blocks = [...blocks, ...attachmentBlocks(msg)];
  if (!includeThinking) blocks = blocks.filter((b) => b.type !== 'thinking');
  if (blocks.length === 0) return null;
  return makeMessage({
    id: str(msg.id) ?? node.id,
    role: hidden ? 'system' : role,
    blocks,
    createdAt: toIso(msg.create_time),
    model: str(md?.model_slug),
    index: 0,
  });
}

function asNodes(mapping: unknown): Map<string, GptNode> {
  const nodes = new Map<string, GptNode>();
  if (!isObject(mapping)) return nodes;
  for (const [key, raw] of Object.entries(mapping)) {
    if (!isObject(raw)) continue;
    nodes.set(key, {
      id: str(raw.id) ?? key,
      message: isObject(raw.message) ? raw.message : null,
      parent: str(raw.parent) ?? null,
      children: Array.isArray(raw.children) ? raw.children.filter((c): c is string => typeof c === 'string') : [],
    });
  }
  return nodes;
}

function roleOf(node: GptNode | undefined): string | undefined {
  const author = node?.message && isObject(node.message.author) ? node.message.author : undefined;
  return str(author?.role);
}

export function convertChatGptConversation(raw: unknown, ctx: AdapterContext): NormalizedConversation | null {
  if (!isObject(raw)) return null;
  const nodes = asNodes(raw.mapping);
  const id = str(raw.conversation_id) ?? str(raw.id) ?? `chatgpt-${ctx.recordIndex}`;
  const warnings: string[] = [];
  const includeThinking = ctx.opts.includeThinking === true;

  // Edits and regenerations: nodes whose children are siblings of the same role.
  let edits = 0;
  let regenerations = 0;
  for (const n of nodes.values()) {
    const kids = (n.children ?? []).map((c) => nodes.get(c)).filter((c): c is GptNode => !!c?.message);
    if (kids.length < 2) continue;
    const users = kids.filter((k) => roleOf(k) === 'user').length;
    const assistants = kids.filter((k) => roleOf(k) === 'assistant').length;
    if (users > 1) edits += users - 1;
    if (assistants > 1) regenerations += assistants - 1;
  }

  const leaves = [...nodes.values()].filter((n) => (n.children ?? []).length === 0);

  // The active branch: walk parent links from current_node.
  let current = str(raw.current_node);
  if (!current || !nodes.has(current)) {
    // Fall back to the most recent leaf.
    const best = leaves
      .map((l) => ({ l, t: typeof l.message?.create_time === 'number' ? (l.message.create_time as number) : -1 }))
      .sort((a, b) => b.t - a.t)[0];
    current = best?.l.id;
    if (nodes.size > 0) warnings.push('No current_node, so the most recent branch was used');
  }
  const activePath: GptNode[] = [];
  const seen = new Set<string>();
  for (let n = current ? nodes.get(current) : undefined; n && !seen.has(n.id); n = n.parent ? nodes.get(n.parent) : undefined) {
    seen.add(n.id);
    activePath.push(n);
  }
  activePath.reverse();

  const messages: NormalizedMessage[] = [];
  const emitted = new Map<string, string>(); // node id → nearest emitted message id (for parentId)
  const push = (node: GptNode, branch: number) => {
    const parentEmitted = node.parent ? emitted.get(node.parent) : undefined;
    const m = toMessage(node, ctx, includeThinking);
    if (m === 'skip') {
      ctx.skip();
      if (parentEmitted) emitted.set(node.id, parentEmitted);
      return;
    }
    if (m === null) {
      if (parentEmitted) emitted.set(node.id, parentEmitted);
      return;
    }
    if (parentEmitted) m.parentId = parentEmitted;
    if (ctx.opts.allBranches) m.branch = branch;
    messages.push(m);
    emitted.set(node.id, m.id);
  };

  for (const n of activePath) push(n, 0);

  if (ctx.opts.allBranches) {
    // Leaves in depth-first order: the active leaf is branch 0, the others are 1, 2, 3…
    // Each off-path node takes the lowest branch number among the leaves below it.
    const roots = [...nodes.values()].filter((n) => !n.parent || !nodes.has(n.parent));
    const branchOf = new Map<string, number>();
    let next = 1;
    const number = (n: GptNode, guard: Set<string>): number => {
      if (guard.has(n.id)) return Number.MAX_SAFE_INTEGER;
      guard.add(n.id);
      const kids = (n.children ?? []).map((c) => nodes.get(c)).filter((c): c is GptNode => !!c);
      let b: number;
      if (kids.length === 0) b = n.id === current ? 0 : next++;
      else b = Math.min(...kids.map((k) => number(k, guard)));
      branchOf.set(n.id, b);
      return b;
    };
    const guard = new Set<string>();
    for (const r of roots) number(r, guard);
    const visit = (n: GptNode, done: Set<string>): void => {
      if (done.has(n.id)) return;
      done.add(n.id);
      if (!seen.has(n.id)) push(n, branchOf.get(n.id) ?? 0);
      for (const c of n.children ?? []) {
        const child = nodes.get(c);
        if (child) visit(child, done);
      }
    };
    const done = new Set<string>();
    for (const r of roots) visit(r, done);
  }

  const conv: NormalizedConversation = {
    provider: 'chatgpt',
    id,
    title: str(raw.title)?.trim() || 'Untitled',
    createdAt: toIso(raw.create_time),
    updatedAt: toIso(raw.update_time),
    messages,
    branches: Math.max(1, leaves.length),
    edits,
    regenerations,
    warnings,
  };
  return finishConversation(conv);
}

export const chatgptCollector = (): Collector => ({
  provider: 'chatgpt',
  accept(record, ctx) {
    const c = convertChatGptConversation(record, ctx);
    if (c) ctx.emit(c);
    else ctx.warnings.add('ChatGPT: skipped a record that is not a conversation');
  },
});
