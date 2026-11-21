/**
 * BETA. Google Takeout, My Activity → Gemini Apps, exported as JSON.
 *
 * Google documents only these activity fields: header, title, time, products
 * (developers.google.com/data-portability/schema-reference/my_activity).
 * Takeout does not group activity into conversations, so prompts less than 30 minutes apart
 * are grouped into one conversation.
 * TODO(VERIFY): that `title` holds the prompt (read here after stripping a leading "Prompted "),
 * and where responses live. Responses are left out until checked against a real export.
 */
import type { NormalizedMessage } from '../types';
import { finishConversation, isObject, makeMessage, splitFenced, str, titleFrom, toIso } from '../util';
import type { AdapterContext, Collector } from './types';

const GAP_MS = 30 * 60 * 1000;

export function isGeminiActivity(v: unknown): boolean {
  if (!isObject(v)) return false;
  const products = Array.isArray(v.products) ? v.products : [];
  return (
    typeof v.title === 'string' &&
    typeof v.time === 'string' &&
    (products.some((p) => typeof p === 'string' && /gemini/i.test(p)) || (typeof v.header === 'string' && /gemini/i.test(v.header)))
  );
}

export class GeminiCollector implements Collector {
  provider = 'gemini';
  private items: { at: string; text: string }[] = [];

  accept(record: unknown, ctx: AdapterContext): void {
    if (!isGeminiActivity(record)) {
      ctx.warnings.add('Gemini: skipped activity records that are not Gemini prompts');
      return;
    }
    const r = record as { title: string; time: string };
    const at = toIso(r.time);
    const text = r.title.replace(/^Prompted\s+/, '').trim();
    if (!at || !text) {
      ctx.skip();
      return;
    }
    this.items.push({ at, text });
  }

  finish(ctx: AdapterContext): void {
    if (this.items.length === 0) return;
    ctx.warnings.add('Gemini: Takeout responses are not read yet, so Gemini conversations show your prompts only');
    const sorted = [...this.items].sort((a, b) => a.at.localeCompare(b.at));
    let group: typeof sorted = [];
    const flush = () => {
      if (group.length === 0) return;
      const messages: NormalizedMessage[] = group.map((g, i) => makeMessage({ id: `gemini-${g.at}-${i}`, role: 'user', blocks: splitFenced(g.text), createdAt: g.at, index: i }));
      ctx.emit(
        finishConversation({
          provider: 'gemini',
          id: `gemini-${group[0]!.at}`,
          title: titleFrom(group[0]!.text),
          createdAt: group[0]!.at,
          updatedAt: group[group.length - 1]!.at,
          messages,
          warnings: [],
        }),
      );
      group = [];
    };
    for (const item of sorted) {
      const prev = group[group.length - 1];
      if (prev && Date.parse(item.at) - Date.parse(prev.at) > GAP_MS) flush();
      group.push(item);
    }
    flush();
    this.items = [];
  }
}
