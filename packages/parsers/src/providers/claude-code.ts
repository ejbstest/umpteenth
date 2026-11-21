/**
 * Claude Code session logs (`~/.claude/projects/<encoded-path>/<session>.jsonl`).
 *
 * Not officially documented. Checked on 2026-11-21 against real session files (field names
 * and types only; see docs/formats/claude-code.md):
 *   line: type (user | assistant | custom-title | summary | many housekeeping types), uuid,
 *         parentUuid, sessionId, timestamp, cwd, isSidechain, isMeta, isCompactSummary,
 *         message {role, content (string | blocks[]), model, id}
 *   custom-title line: customTitle. summary line (older versions): summary
 */
import type { Block, NormalizedMessage } from '../types';
import { basename, finishConversation, isObject, makeMessage, splitFenced, str, titleFrom, toIso, type JsonObject } from '../util';
import type { AdapterContext, Collector } from './types';

function blocksFrom(content: unknown, ctx: AdapterContext): Block[] {
  if (typeof content === 'string') return splitFenced(content);
  if (!Array.isArray(content)) return [];
  const out: Block[] = [];
  for (const c of content) {
    if (!isObject(c)) continue;
    switch (str(c.type)) {
      case 'text':
        out.push(...splitFenced(str(c.text) ?? ''));
        break;
      case 'tool_use': {
        const b: Block = { type: 'tool_call', name: str(c.name) ?? 'tool', input: c.input ?? null };
        const id = str(c.id);
        if (id) b.id = id;
        out.push(b);
        break;
      }
      case 'tool_result': {
        const raw = c.content;
        const output = typeof raw === 'string' ? raw : Array.isArray(raw) ? raw.map((r) => (isObject(r) ? (str(r.text) ?? '') : '')).join('\n') : '';
        const forId = str(c.tool_use_id);
        out.push(forId ? { type: 'tool_result', forId, output } : { type: 'tool_result', output });
        break;
      }
      case 'thinking': {
        const t = str(c.thinking);
        if (t) out.push({ type: 'thinking', text: t });
        break;
      }
      case 'image':
        out.push({ type: 'image_ref' });
        break;
      default:
        ctx.warnings.add(`Claude Code: skipped content blocks of type "${str(c.type) ?? 'missing'}"`);
    }
  }
  return out;
}

interface Session {
  id: string;
  cwd?: string;
  summary?: string;
  messages: NormalizedMessage[];
  /** message.id of the last assistant line, to merge lines that split one reply. */
  lastAssistantKey?: string;
  /** An assistant reply whose first lines had nothing to show (such as thinking only). */
  pendingAssistant?: { key: string; parent: string | undefined };
}

// Text Claude Code injects into the user turn that the person did not type.
const INJECTED = /^\s*<(local-command-stdout|local-command-stderr|local-command-caveat|command-name|command-message|command-args|system-reminder|bash-input|bash-stdout|bash-stderr)>/;

export class ClaudeCodeCollector implements Collector {
  provider = 'claude-code';
  private sessions = new Map<string, Session>();
  private summaries: string[] = [];
  private sidechain = 0;
  private titles = new Map<string, string>();
  /** uuid of a line that produced no message of its own → the message id it folds into. */
  private alias = new Map<string, string>();

  private resolve(uuid: string | undefined): string | undefined {
    for (let u = uuid, guard = 0; u && guard < 10_000; guard++) {
      const next = this.alias.get(u);
      if (next === undefined) return u;
      if (next === '') return undefined;
      u = next;
    }
    return undefined;
  }

  /** Remembers that a line was dropped or merged, so later parent links skip over it. */
  private fold(record: JsonObject, into: string | undefined): void {
    const uuid = str(record.uuid);
    if (uuid) this.alias.set(uuid, into ?? '');
  }

  accept(record: unknown, ctx: AdapterContext): void {
    if (!isObject(record)) return;
    const type = str(record.type);
    if (type === 'summary') {
      const s = str(record.summary);
      if (s) this.summaries.push(s);
      return;
    }
    if (type === 'custom-title') {
      const id = str(record.sessionId);
      const t = str(record.customTitle);
      if (id && t) this.titles.set(id, t);
      return;
    }
    if (type !== 'user' && type !== 'assistant') return; // other line types carry no conversation turns
    if (record.isSidechain === true) {
      this.sidechain++;
      return;
    }
    if (record.isMeta === true) {
      this.fold(record, this.resolve(str(record.parentUuid)));
      return;
    }
    const sessionId = str(record.sessionId) ?? 'session';
    let s = this.sessions.get(sessionId);
    if (!s) {
      s = { id: sessionId, messages: [] };
      this.sessions.set(sessionId, s);
    }
    if (!s.cwd) s.cwd = str(record.cwd);
    const msg = isObject(record.message) ? (record.message as JsonObject) : undefined;
    let blocks = blocksFrom(msg?.content, ctx);
    if (ctx.opts.includeThinking !== true) blocks = blocks.filter((b) => b.type !== 'thinking');
    const key = str(msg?.id);
    const last = s.messages[s.messages.length - 1];
    const continues = type === 'assistant' && key !== undefined && last?.role === 'assistant' && s.lastAssistantKey === key;
    if (blocks.length === 0) {
      // Nothing to show (for example, thinking only). Later lines that continue it still merge.
      if (type === 'assistant' && key && !continues) s.pendingAssistant = { key, parent: this.resolve(str(record.parentUuid)) };
      this.fold(record, continues ? last!.id : this.resolve(str(record.parentUuid)));
      return;
    }

    let role: NormalizedMessage['role'] = type;
    if (type === 'user') {
      if (blocks.every((b) => b.type === 'tool_result')) role = 'tool';
      // Compaction summaries are written by Claude Code, not typed.
      else if (record.isCompactSummary === true || blocks.every((b) => b.type === 'text' && INJECTED.test(b.text))) role = 'system';
    }
    if (continues) {
      // One assistant reply is logged as several lines that share message.id.
      s.messages[s.messages.length - 1] = makeMessage({ ...last!, blocks: [...last!.blocks, ...blocks] });
      this.fold(record, last!.id);
      return;
    }
    s.lastAssistantKey = role === 'assistant' ? key : undefined;
    const pending = role === 'assistant' && key && s.pendingAssistant?.key === key ? s.pendingAssistant : undefined;
    s.pendingAssistant = undefined;
    const parent = pending ? pending.parent : this.resolve(str(record.parentUuid));
    s.messages.push(
      makeMessage({
        id: str(record.uuid) ?? `${s.messages.length}`,
        role,
        blocks,
        createdAt: toIso(record.timestamp),
        model: str(msg?.model),
        index: s.messages.length,
        ...(parent ? { parentId: parent } : {}),
      }),
    );
  }

  finish(ctx: AdapterContext): void {
    if (this.sidechain > 0) ctx.warnings.add(`Claude Code: left out ${this.sidechain} subagent lines`);
    const single = this.sessions.size === 1;
    for (const s of this.sessions.values()) {
      const firstUser = s.messages.find((m) => m.role === 'user');
      const times = s.messages.map((m) => m.createdAt).filter((t): t is string => !!t);
      ctx.emit(
        finishConversation({
          provider: 'claude-code',
          id: s.id,
          title: this.titles.get(s.id) ?? (single ? this.summaries[this.summaries.length - 1] : undefined) ?? titleFrom(firstUser?.text),
          project: basename(s.cwd),
          createdAt: times[0],
          updatedAt: times[times.length - 1],
          messages: s.messages,
          warnings: [],
        }),
      );
    }
    this.sessions.clear();
  }
}
