/**
 * Codex CLI and Codex desktop session rollouts (`~/.codex/sessions/YYYY/MM/DD/rollout-*.jsonl`).
 *
 * Not officially documented. Checked on 2026-11-21 against real rollouts (field names and types
 * only; see docs/formats/codex.md):
 *   line: timestamp, type (session_meta | response_item | event_msg | turn_context |
 *         token_usage_record | world_state | compacted), payload
 *   session_meta.payload: id, timestamp, cwd, source ("vscode", "cli"… or {subagent: …})
 *   response_item.payload: type message {role, content[{type: input_text | output_text | input_image, text}]},
 *     function_call | custom_tool_call {name, arguments | input, call_id},
 *     function_call_output | custom_tool_call_output {call_id, output: string | [{type, text}]},
 *     reasoning {summary[{text}]}
 * Sessions whose source is a subagent (such as the "guardian" reviewer) are written by Codex,
 * so they are left out. event_msg lines repeat turns for the UI and are ignored.
 * The older flat `.json` layout (before v0.8) is not read.
 */
import type { Block, NormalizedMessage } from '../types';
import { basename, finishConversation, isObject, makeMessage, normalizeRole, splitFenced, str, titleFrom, toIso } from '../util';
import type { AdapterContext, Collector } from './types';

// Context Codex injects as user-role text that the person did not type: a known tag, any
// snake_case tag, or the AGENTS.md preamble.
const INJECTED = /^\s*(<(environment_context|user_instructions|user_shell_command|turn_aborted|permissions instructions|no retained transcript delta entries)>|<[a-z]+(_[a-z]+)+>|# AGENTS\.md instructions)/;

// response_item types that carry no conversation turn.
const NON_TURN = new Set(['compaction', 'additional_tools', 'configuration_update', 'ghost_snapshot', 'web_search_call']);

interface Session {
  id: string;
  cwd?: string;
  started?: string;
  subagent: boolean;
  messages: NormalizedMessage[];
}

function outputText(out: unknown): string {
  if (typeof out === 'string') return out;
  if (Array.isArray(out)) return out.map((o) => (isObject(o) && typeof o.text === 'string' ? o.text : '')).filter(Boolean).join('\n');
  if (isObject(out) && typeof out.content === 'string') return out.content;
  return out === undefined || out === null ? '' : JSON.stringify(out);
}

export class CodexCollector implements Collector {
  provider = 'codex';
  private sessions: Session[] = [];
  private skippedSubagents = 0;

  private current(ctx: AdapterContext): Session {
    let s = this.sessions[this.sessions.length - 1];
    if (!s) {
      s = { id: `codex-${ctx.recordIndex}`, subagent: false, messages: [] };
      this.sessions.push(s);
    }
    return s;
  }

  private push(s: Session, role: NormalizedMessage['role'], blocks: Block[], at: string | undefined): void {
    if (blocks.length === 0) return;
    s.messages.push(makeMessage({ id: `${s.id}-${s.messages.length}`, role, blocks, createdAt: at, index: s.messages.length }));
  }

  accept(record: unknown, ctx: AdapterContext): void {
    if (!isObject(record)) return;
    const type = str(record.type);
    const payload = isObject(record.payload) ? record.payload : undefined;
    if (!payload) return;
    if (type === 'session_meta') {
      const subagent = isObject(payload.source) && 'subagent' in payload.source;
      this.sessions.push({ id: str(payload.id) ?? `codex-${ctx.recordIndex}`, cwd: str(payload.cwd), started: toIso(payload.timestamp) ?? toIso(record.timestamp), subagent, messages: [] });
      return;
    }
    if (type !== 'response_item') return;
    const s = this.current(ctx);
    if (s.subagent) return;
    const at = toIso(record.timestamp);
    const ptype = str(payload.type);
    if (ptype === 'message') {
      const role = normalizeRole(payload.role);
      if (!role) return;
      const content = Array.isArray(payload.content) ? payload.content : [];
      const typed: Block[] = [];
      const injected: Block[] = [];
      for (const c of content) {
        if (!isObject(c)) continue;
        if (str(c.type) === 'input_image') {
          typed.push({ type: 'image_ref' });
          continue;
        }
        if (typeof c.text !== 'string') continue;
        if (role === 'user' && INJECTED.test(c.text)) injected.push({ type: 'text', text: c.text });
        else typed.push(...splitFenced(c.text));
      }
      this.push(s, 'system', injected, at);
      this.push(s, role, typed, at);
      return;
    }
    if (ptype === 'function_call' || ptype === 'custom_tool_call' || ptype === 'local_shell_call') {
      const b: Block = { type: 'tool_call', name: str(payload.name) ?? ptype, input: payload.arguments ?? payload.input ?? payload.action ?? null };
      const id = str(payload.call_id);
      if (id) b.id = id;
      this.push(s, 'assistant', [b], at);
      return;
    }
    if (ptype === 'function_call_output' || ptype === 'custom_tool_call_output') {
      const output = outputText(payload.output);
      const forId = str(payload.call_id);
      this.push(s, 'tool', [forId ? { type: 'tool_result', forId, output } : { type: 'tool_result', output }], at);
      return;
    }
    if (ptype === 'reasoning') {
      if (ctx.opts.includeThinking !== true) return;
      const summary = Array.isArray(payload.summary) ? payload.summary : [];
      const text = summary.map((x) => (isObject(x) ? (str(x.text) ?? '') : '')).join('\n');
      if (text) this.push(s, 'assistant', [{ type: 'thinking', text }], at);
      return;
    }
    if (ptype && NON_TURN.has(ptype)) return;
    ctx.warnings.add(`Codex: skipped items of type "${ptype ?? 'missing'}"`);
  }

  finish(ctx: AdapterContext): void {
    for (const s of this.sessions) {
      if (s.subagent) {
        this.skippedSubagents++;
        continue;
      }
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
    if (this.skippedSubagents > 0) ctx.warnings.add(`Codex: left out ${this.skippedSubagents} subagent sessions, because Codex wrote their prompts`);
    this.sessions = [];
  }
}
