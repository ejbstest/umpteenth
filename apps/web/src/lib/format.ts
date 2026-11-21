import { providerLabel } from '@umpteenth/parsers';

const NUMBER = new Intl.NumberFormat('en-US');
export const num = (n: number) => NUMBER.format(n);

const DAY = new Intl.DateTimeFormat('en-US', { month: 'long', day: 'numeric', timeZone: 'UTC' });
const MONTH = new Intl.DateTimeFormat('en-US', { month: 'long', timeZone: 'UTC' });
const MONTH_SHORT = new Intl.DateTimeFormat('en-US', { month: 'short', timeZone: 'UTC' });
const MONTH_YEAR = new Intl.DateTimeFormat('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' });

/** "April 9" */
export const day = (iso: string) => DAY.format(new Date(iso));
/** "Apr" from "2026-04" or an ISO date */
export const monthShort = (key: string) => MONTH_SHORT.format(new Date(`${key.slice(0, 7)}-15T00:00:00Z`));
export const monthLong = (key: string) => MONTH.format(new Date(`${key.slice(0, 7)}-15T00:00:00Z`));

/** "February to November 2026", "March 2026", or "December 2025 to February 2026". */
export function range(from?: string, to?: string): string {
  if (!from || !to) return 'Undated conversations';
  const a = new Date(`${from.slice(0, 7)}-15T00:00:00Z`);
  const b = new Date(`${to.slice(0, 7)}-15T00:00:00Z`);
  if (from.slice(0, 7) === to.slice(0, 7)) return MONTH_YEAR.format(a);
  if (a.getUTCFullYear() === b.getUTCFullYear()) return `${MONTH.format(a)} to ${MONTH_YEAR.format(b)}`;
  return `${MONTH_YEAR.format(a)} to ${MONTH_YEAR.format(b)}`;
}

/** "ChatGPT, Claude and Perplexity" */
export function listWords(items: string[]): string {
  if (items.length <= 1) return items[0] ?? '';
  return `${items.slice(0, -1).join(', ')} and ${items.at(-1)}`;
}

export const providersText = (providers: Record<string, number>) =>
  listWords(
    Object.entries(providers)
      .sort((a, b) => b[1] - a[1])
      .map(([p]) => providerLabel(p)),
  );

const WORDS = ['No', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten'];
/** "Five", or the digits past ten. */
export const countWord = (n: number) => WORDS[n] ?? num(n);

export function bytes(n: number): string {
  if (n >= 1e9) return `${(n / 1e9).toFixed(1)} GB`;
  if (n >= 1e6) return `${Math.round(n / 1e6)} MB`;
  return `${Math.max(1, Math.round(n / 1e3))} KB`;
}

/** "April 9, career materials" */
export function when(at?: string, project?: string): string {
  return [at ? day(at) : undefined, project].filter(Boolean).join(', ');
}
