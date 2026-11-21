/**
 * BETA. One conversation per Markdown file: Perplexity per-thread exports, or any Markdown
 * transcript with role labels.
 *
 * Perplexity has no confirmed official bulk export. Two layouts are read:
 *   1. Role-labeled: lines such as "**User:**", "## Assistant", "You:" start a new message.
 *   2. Query headings (the layout of Perplexity's per-thread Markdown): each level-1 heading
 *      is your question, and the text under it is the answer.
 * Links in answers become citation blocks.
 * TODO(VERIFY): against real Perplexity exports before leaving beta.
 */
import type { Block, NormalizedConversation, NormalizedMessage, Role } from '../types';
import { finishConversation, makeMessage, splitFenced, titleFrom } from '../util';

const USER_LABELS = 'user|you|me|human|question|query|prompt';
const ASSISTANT_LABELS = 'assistant|ai|answer|response|perplexity|chatgpt|claude|gemini|copilot|model';
const LABEL_LINE = new RegExp(String.raw`^\s{0,3}(?:#{1,6}\s*)?(?:\*\*|__)?(${USER_LABELS}|${ASSISTANT_LABELS})(?:\*\*|__)?\s*:?\s*(?:\*\*|__)?\s*:?\s*(.*)$`, 'i');
const LINK = /\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g;
const BARE_FOOTNOTE = /^\s*\[(\d+)\]:?\s*(https?:\/\/\S+)/gm;

export function looksLikePerplexity(text: string): boolean {
  return /perplexity(\.ai)?/i.test(text.slice(0, 200_000));
}

function roleOfLabel(label: string): Role {
  return new RegExp(`^(${USER_LABELS})$`, 'i').test(label) ? 'user' : 'assistant';
}

function citations(text: string): Block[] {
  const out: Block[] = [];
  const seen = new Set<string>();
  for (const m of text.matchAll(LINK)) {
    if (!seen.has(m[2]!)) {
      seen.add(m[2]!);
      out.push({ type: 'citation', url: m[2]!, title: m[1]! });
    }
  }
  for (const m of text.matchAll(BARE_FOOTNOTE)) {
    if (!seen.has(m[2]!)) {
      seen.add(m[2]!);
      out.push({ type: 'citation', url: m[2]! });
    }
  }
  return out;
}

function labeled(lines: string[]): { role: Role; text: string }[] | null {
  const turns: { role: Role; lines: string[] }[] = [];
  let labelsSeen = 0;
  for (const line of lines) {
    const m = LABEL_LINE.exec(line);
    // A label line is short. Long lines starting with "You…" are prose.
    if (m && line.length < 200 && (/[:*_#]/.test(line) || m[2] === '')) {
      labelsSeen++;
      turns.push({ role: roleOfLabel(m[1]!), lines: m[2] ? [m[2]] : [] });
    } else if (turns.length > 0) turns[turns.length - 1]!.lines.push(line);
  }
  if (labelsSeen < 2 || !turns.some((t) => t.role === 'user')) return null;
  return turns.map((t) => ({ role: t.role, text: t.lines.join('\n').trim() })).filter((t) => t.text);
}

function headings(lines: string[]): { title?: string; turns: { role: Role; text: string }[] } | null {
  const turns: { role: Role; text: string }[] = [];
  let answer: string[] = [];
  let sawHeading = false;
  const flush = () => {
    const t = answer.join('\n').trim();
    if (t && sawHeading) turns.push({ role: 'assistant', text: t });
    answer = [];
  };
  for (const line of lines) {
    const h = /^#\s+(.+)$/.exec(line);
    if (h) {
      flush();
      sawHeading = true;
      turns.push({ role: 'user', text: h[1]!.trim() });
    } else answer.push(line);
  }
  flush();
  if (!turns.some((t) => t.role === 'user')) return null;
  return { title: turns[0]?.text, turns };
}

export function parseMarkdownThread(text: string, id: string, provider: 'perplexity' | 'generic'): NormalizedConversation | null {
  const lines = text.replace(/\r\n/g, '\n').split('\n');
  const h1 = lines.find((l) => /^#\s+/.test(l))?.replace(/^#\s+/, '').trim();
  const turns = labeled(lines) ?? headings(lines)?.turns;
  if (!turns || turns.length === 0) return null;
  const messages: NormalizedMessage[] = turns.map((t, i) => {
    const blocks = splitFenced(t.text);
    if (t.role === 'assistant') blocks.push(...citations(t.text));
    return makeMessage({ id: `${id}-${i}`, role: t.role, blocks, index: i });
  });
  return finishConversation({
    provider,
    id,
    title: titleFrom(h1 ?? messages.find((m) => m.role === 'user')?.text),
    messages,
    warnings: ['Markdown threads carry no dates, so this conversation is left out of the timeline'],
  });
}
