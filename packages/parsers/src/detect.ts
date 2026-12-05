import { isGeminiActivity } from './providers/gemini';
import { looksLikePerplexity } from './providers/markdown';
import { isPerplexityThread } from './providers/perplexity';
import type { Provider } from './types';
import { isObject, normalizeRole } from './util';

/** What a record looks like, which can be narrower than its provider. */
export type RecordKind =
  | 'chatgpt-conversation'
  | 'claude-conversation'
  | 'claude-project'
  | 'claude-code-line'
  | 'codex-line'
  | 'gemini-activity'
  | 'perplexity-thread'
  | 'takeout-other'
  | 'generic-conversation'
  | 'generic-message'
  | 'unknown';

const CODEX_TYPES = new Set(['session_meta', 'response_item', 'event_msg', 'turn_context', 'compacted', 'token_usage_record', 'world_state']);
// Claude Code writes many housekeeping line types next to user and assistant turns.
const CLAUDE_CODE_TYPE = /^[a-z]+(-[a-z]+)*$/;
const CLAUDE_CODE_STANDALONE = new Set(['summary', 'file-history-snapshot', 'file-history-delta', 'queue-operation']);

export function recordKind(v: unknown): RecordKind {
  if (!isObject(v)) return 'unknown';
  if (isObject(v.mapping) && ('current_node' in v || 'create_time' in v || 'title' in v)) return 'chatgpt-conversation';
  if (Array.isArray(v.chat_messages)) return 'claude-conversation';
  if (typeof v.type === 'string' && isObject(v.payload) && (CODEX_TYPES.has(v.type) || typeof v.timestamp === 'string')) return 'codex-line';
  if (
    typeof v.type === 'string' &&
    CLAUDE_CODE_TYPE.test(v.type) &&
    (typeof v.sessionId === 'string' || typeof v.leafUuid === 'string' || CLAUDE_CODE_STANDALONE.has(v.type) || ('parentUuid' in v && isObject(v.message)))
  ) {
    return 'claude-code-line';
  }
  if (isPerplexityThread(v)) return 'perplexity-thread';
  if (isGeminiActivity(v)) return 'gemini-activity';
  // Other Google products in the same My Activity file. Recognized, then left out.
  if (typeof v.header === 'string' && typeof v.title === 'string' && typeof v.time === 'string' && Array.isArray(v.products)) return 'takeout-other';
  if (Array.isArray(v.messages)) return 'generic-conversation';
  if (normalizeRole(v.role ?? v.sender ?? v.author) && ('content' in v || 'text' in v)) return 'generic-message';
  // projects.json entries. Checked last, because the shape ({uuid, name}) is loose.
  if (typeof v.uuid === 'string' && typeof v.name === 'string' && ('docs' in v || 'prompt_template' in v || 'is_private' in v || 'description' in v)) return 'claude-project';
  return 'unknown';
}

export function providerOfKind(k: RecordKind): Provider | 'unknown' {
  switch (k) {
    case 'chatgpt-conversation':
      return 'chatgpt';
    case 'claude-conversation':
    case 'claude-project':
      return 'claude';
    case 'claude-code-line':
      return 'claude-code';
    case 'codex-line':
      return 'codex';
    case 'gemini-activity':
      return 'gemini';
    case 'perplexity-thread':
      return 'perplexity';
    case 'generic-conversation':
    case 'generic-message':
      return 'generic';
    default:
      return 'unknown';
  }
}

/**
 * Names the provider of a sample, judged by content, never by file name.
 * The sample can be a parsed JSON value (an array or an object), a list of JSONL records,
 * or Markdown text. Unknown shapes return 'unknown' and never throw.
 */
export function detectProvider(sample: unknown): Provider | 'unknown' {
  try {
    if (typeof sample === 'string') {
      const t = sample.trim();
      if (!t) return 'unknown';
      if (t.startsWith('{') || t.startsWith('[')) {
        try {
          return detectProvider(JSON.parse(t));
        } catch {
          // Could be JSONL.
          const lines = t.split('\n').slice(0, 20);
          const records: unknown[] = [];
          for (const l of lines) {
            try {
              records.push(JSON.parse(l));
            } catch {
              /* not JSONL */
            }
          }
          if (records.length > 0) return detectProvider(records);
          return 'unknown';
        }
      }
      if (looksLikePerplexity(t)) return 'perplexity';
      return /^\s{0,3}(?:#{1,6}\s*)?(?:\*\*)?(user|you|human)(?:\*\*)?\s*:/im.test(t) ? 'generic' : 'unknown';
    }
    if (Array.isArray(sample)) {
      for (const item of sample.slice(0, 20)) {
        const p = providerOfKind(recordKind(item));
        if (p !== 'unknown') return p;
      }
      return 'unknown';
    }
    const direct = providerOfKind(recordKind(sample));
    // A wrapper object such as {"conversations": [...]} (Perplexity's export): judge its first array of records.
    if (direct === 'unknown' && isObject(sample)) {
      for (const v of Object.values(sample)) if (Array.isArray(v) && v.length > 0) return detectProvider(v);
    }
    return direct;
  } catch {
    return 'unknown';
  }
}
