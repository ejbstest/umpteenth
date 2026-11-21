import type { NormalizedMessage } from '@afterword/parsers';

/** Characters scanned at the start and end of long messages. Instructions sit there; the middle is usually pasted material. */
const HEAD = 700;
const TAIL = 500;

/** The part of a user message that rules read: text blocks only (no code), quoted lines removed, quotes normalized. */
export function scannable(m: NormalizedMessage): { text: string; words: number } {
  const raw = m.blocks
    .filter((b) => b.type === 'text')
    .map((b) => (b.type === 'text' ? b.text : ''))
    .join('\n');
  const cleaned = raw
    .split('\n')
    .filter((l) => !/^\s*>/.test(l))
    .join('\n')
    .replace(/[‘’ʼ]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/ /g, ' ')
    .trim();
  const words = countWords(cleaned);
  const text = cleaned.length > HEAD + TAIL + 200 ? `${cleaned.slice(0, HEAD)}\n…\n${cleaned.slice(-TAIL)}` : cleaned;
  return { text, words };
}

export function countWords(s: string): number {
  const m = s.match(/[\p{L}\p{N}][\p{L}\p{N}'’-]*/gu);
  return m ? m.length : 0;
}

const STOP = new Set(
  'a an and are as at be but by can could do for from had has have how i if in into is it its just me my of on or our please so than that the their them then there these they this to up us was we were what when which will with would you your'.split(' '),
);

export function contentWords(s: string): string[] {
  return (s.toLowerCase().match(/[\p{L}\p{N}][\p{L}\p{N}'-]*/gu) ?? []).filter((w) => !STOP.has(w) && w.length > 1);
}

export function jaccard(a: Set<string>, b: Set<string>): number {
  if (a.size === 0 || b.size === 0) return 0;
  let inter = 0;
  for (const x of a) if (b.has(x)) inter++;
  return inter / (a.size + b.size - inter);
}

export { STOP as STOPWORDS };
