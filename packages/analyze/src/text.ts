import { STOPWORDS } from '@umpteenth/detect';

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

export function monthName(key: string, short = false): string {
  const m = MONTHS[Number(key.slice(5, 7)) - 1] ?? key;
  return short ? m.slice(0, 3) : m;
}

/** Every YYYY-MM from `from` to `to`, inclusive. */
export function monthRange(from: string, to: string): string[] {
  const out: string[] = [];
  let y = Number(from.slice(0, 4));
  let m = Number(from.slice(5, 7));
  const ey = Number(to.slice(0, 4));
  const em = Number(to.slice(5, 7));
  while (y < ey || (y === ey && m <= em)) {
    out.push(`${y}-${String(m).padStart(2, '0')}`);
    if (++m > 12) {
      m = 1;
      y++;
    }
    if (out.length > 600) break;
  }
  return out;
}

export function tokens(s: string): string[] {
  return s.toLowerCase().replace(/[’‘]/g, "'").match(/[\p{L}\p{N}][\p{L}\p{N}'-]*/gu) ?? [];
}

const CONNECTORS = new Set(['a', 'an', 'the', 'and', 'or', 'but', 'of', 'to', 'for', 'with', 'in', 'on', 'at', 'by', 'from', 'as', 'so', 'than', 'that', 'is', 'it']);

/** n-grams (2–4 words) with at least one content word, not starting with an article or ending on a connector. */
export function ngrams(words: string[], min = 2, max = 4): string[] {
  const out: string[] = [];
  for (let n = min; n <= max; n++) {
    for (let i = 0; i + n <= words.length; i++) {
      const g = words.slice(i, i + n);
      if (CONNECTORS.has(g[n - 1]!) || ['a', 'an', 'the', 'and', 'or', 'but'].includes(g[0]!)) continue;
      if (g.every((w) => STOPWORDS.has(w))) continue;
      out.push(g.join(' '));
    }
  }
  return out;
}

/**
 * The most common phrasings. Each text counts a phrase once. A shorter phrase is dropped when
 * a longer one containing it is nearly as common. Single words count when they matched a rule.
 */
export function topPhrases(texts: string[], limit = 8, singles: string[] = []): { phrase: string; count: number }[] {
  const counts = new Map<string, number>();
  for (const t of texts) for (const g of new Set(ngrams(tokens(t)))) counts.set(g, (counts.get(g) ?? 0) + 1);
  for (const s of singles) {
    const k = tokens(s).join(' ');
    if (k && !k.includes(' ') && !STOPWORDS.has(k)) counts.set(k, (counts.get(k) ?? 0) + 1);
  }
  const ranked = [...counts].filter(([, n]) => n >= 2).sort((a, b) => b[1] - a[1] || b[0].split(' ').length - a[0].split(' ').length || a[0].localeCompare(b[0]));
  const kept: { phrase: string; count: number }[] = [];
  for (const [phrase, count] of ranked) {
    if (kept.some((k) => (k.phrase.includes(phrase) && k.count >= count * 0.8) || (phrase.includes(k.phrase) && count >= k.count * 0.8))) continue;
    kept.push({ phrase, count });
    if (kept.length >= limit) break;
  }
  return kept;
}

/** A readable excerpt of `text` around `match`, at most about `max` characters. */
export function snippet(text: string, match: string | undefined, max = 200): string {
  const t = text.replace(/\s+/g, ' ').trim();
  if (t.length <= max) return t;
  // Search with apostrophes normalized (a 1:1 character swap, so positions line up), but return the original characters.
  const norm = (x: string) => x.toLowerCase().replace(/[\u2018\u2019\u02BC]/g, "'").replace(/[\u201C\u201D]/g, '"');
  const at = match ? norm(t).indexOf(norm(match).replace(/\s+/g, ' ')) : -1;
  if (at < 0) return `${t.slice(0, max - 1).trimEnd()}…`;
  const start = Math.max(0, Math.min(at - Math.floor((max - match!.length) / 2), t.length - max));
  const end = Math.min(t.length, start + max);
  return `${start > 0 ? '…' : ''}${t.slice(start, end).trim()}${end < t.length ? '…' : ''}`;
}
