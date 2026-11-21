/**
 * BETA. Codex CLI session rollouts (`~/.codex/sessions/YYYY/MM/DD/rollout-*.jsonl`).
 *
 * No official schema. Fields used come from community documentation (see docs/formats/codex.md):
 *   line: timestamp, type (session_meta | response_item | event_msg | turn_context | …), payload
 *   session_meta.payload: id, timestamp, cwd
 *   response_item.payload: type message {role, content[{type: input_text | output_text, text}]},
 *     function_call {name, arguments, call_id}, function_call_output {call_id, output},
 *     reasoning {summary[{text}]}
 * event_msg lines repeat the same turns for the UI, so they are ignored.
 * TODO(VERIFY): against a real rollout file before leaving beta. The older flat `.json` layout is not read.
 */
import type { Block, NormalizedMessage } from '../types';
import { basename, finishConversation, isObject, makeMessage, normalizeRole, splitFenced, str, titleFrom, toIso } from '../util';
import type { AdapterContext, Collector } from './types';

// Context Codex injects as user-role text that the person did not type.
const INJECTED = /^\s*<(environment_context|user_instructions|user_shell_command|turn_aborted)>/;

interface Session {
  id: string;
  cwd?: string;
  started?: string;
  messages: NormalizedMessage[];
}

export class CodexCollector implements Collector {
  provider = 'codex';
  private sessions: Session[] = [];

  private current(ctx: AdapterContext): Session {
    let s = this.sessions[this.sessions.length - 1];
    if (!s) {
      s = { id: `codex-${ctx.recordIndex}`, messages: [] };
      this.sessions.push(s);
    }
    return s;
  }

  accept(record: unknown, ctx: AdapterContext): void {
    if (!isObject(record)) return;
    const type = str(record.type);
    const payload = isObject(record.payload) ? record.payload : undefined;
    if (!payload) return;
    if (type === 'session_meta') {
      this.sessions.push({ id: str(payload.id) ?? `codex-${ctx.recordIndex}`, cwd: str(payload.cwd), started: toIso(payload.timestamp) ?? toIso(record.timestamp), messages: [] });
      return;
    }
    if (type !== 'response_item') return;
    const s = this.current(ctx);
    const at = toIso(record.timestamp);
    const ptype = str(payload.type);
    let role: NormalizedMessage['role'] | undefined;
    let blocks: Block[] = [];
    if (ptype === 'message') {
      role = normalizeRole(payload.role);
      const content = Array.isArray(payload.content) ? payload.content : [];
      for (const c of content) if (isObject(c) && typeof c.text === 'string') blocks.push(...splitFenced(c.text));
      if (role === 'user' && blocks.length > 0 && blocks.every((b) => b.type === 'text' && INJECTED.test(b.text))) role = 'system';
    } else if (ptype === 'function_call' || ptype === 'custom_tool_call' || ptype === 'local_shell_call') {
      role = 'assistant';
      const b: Block = { type: 'tool_call', name: str(payload.name) ?? ptype, input: payload.arguments ?? payload.input ?? payload.action ?? null };
      const id = str(payload.call_id);
      if (id) b.id = id;
      blocks = [b];
    } else if (ptype === 'function_call_output' || ptype === 'custom_tool_call_output') {
      role = 'tool';
      const out = payload.output;
      const output = typeof out === 'string' ? out : isObject(out) && typeof out.content === 'string' ? out.content : JSON.stringify(out ?? '');
      const forId = str(payload.call_id);
      blocks = [forId ? { type: 'tool_result', forId, output } : { type: 'tool_result', output }];
    } else if (ptype === 'reasoning') {
      if (ctx.opts.includeThinking !== true) return;
      role = 'assistant';
      const summary = Array.isArray(payload.summary) ? payload.summary : [];
      const text = summary.map((x) => (isObject(x) ? (str(x.text) ?? '') : '')).join('\n');
      if (text) blocks = [{ type: 'thinking', text }];
    } else {
      ctx.warnings.add(`Codex: skipped items of type "${ptype ?? 'missing'}"`);
      return;
    }
    if (!role || blocks.length === 0) return;
    s.messages.push(makeMessage({ id: `${s.id}-${s.messages.length}`, role, blocks, createdAt: at, index: s.messages.length }));
  }

  finish(ctx: AdapterContext): void {
    for (const s of this.sessions) {
      if (s.messages.length === 0) continue;
      const firstUser = s.messages.find((m) => m.role === 'user');
      const times = s.messages.map((m) => m.createdAt).filter((t): t is string => !!t);
      ctx.emit(
        finishConversation({
          provider: 'codex',
          id: s.id,
          title: titleFrom(firstUser?.text),
          project: basename(s.cwd),
          createdAt: s.started ?? times[0],
          updatedAt: times[times.length - 1],
          messages: s.messages,
          warnings: [],
        }),
      );
    }
    this.sessions = [];
  }
}
