import { contentWords, jaccard } from '@umpteenth/detect';
import type { NormalizedConversation } from '@umpteenth/parsers';
import type { UsageProfile } from './types';

const CATEGORIES: { id: string; label: string; words: RegExp }[] = [
  { id: 'coding', label: 'Coding', words: /\b(code|function|bug|error|exception|stack trace|react|python|typescript|javascript|api|script|deploy|git|repo|unit test|refactor|component|endpoint|compile|npm|pnpm|css|html|next\.js)\b/gi },
  { id: 'data', label: 'Data', words: /\b(spreadsheet|csv|sql|query|dataset|data|chart|excel|metrics|dashboard|pivot|column|rows?)\b/gi },
  { id: 'meeting', label: 'Meeting prep', words: /\b(meeting|agenda|call|talking points|prep me|1:1|one-on-one|briefing|standup|offsite)\b/gi },
  { id: 'career', label: 'Career', words: /\b(resume|cv|cover letter|job|interview|salary|recruiter|career|role at|application)\b/gi },
  { id: 'writing', label: 'Writing', words: /\b(draft|write|rewrite|email|post|letter|bio|blog|copy|edit|proofread|newsletter|reply|note to|announcement|linkedin)\b/gi },
  { id: 'research', label: 'Research', words: /\b(what|why|how does|compare|comparison|explain|research|find|difference|differences|best|recommend|plan a|trip)\b/gi },
];

export function categorize(text: string): string {
  let best = 'other';
  let bestScore = 0;
  for (const c of CATEGORIES) {
    const score = (text.match(c.words) ?? []).length;
    if (score > bestScore) {
      best = c.id;
      bestScore = score;
    }
  }
  return best;
}

/** Local hour and weekday for an ISO time, cached per UTC hour (time zones never shift mid-hour by more than whole minutes). */
function makeClock(timeZone: string) {
  const fmt = new Intl.DateTimeFormat('en-US', { timeZone, hour: 'numeric', hourCycle: 'h23', weekday: 'short' });
  const cache = new Map<number, { hour: number; day: number }>();
  const DAYS: Record<string, number> = { Mon: 0, Tue: 1, Wed: 2, Thu: 3, Fri: 4, Sat: 5, Sun: 6 };
  return (iso: string) => {
    const ms = Date.parse(iso);
    if (Number.isNaN(ms)) return undefined;
    const key = Math.floor(ms / 3_600_000);
    let v = cache.get(key);
    if (!v) {
      const parts = fmt.formatToParts(new Date(key * 3_600_000 + 1_800_000));
      v = { hour: Number(parts.find((p) => p.type === 'hour')?.value ?? 0) % 24, day: DAYS[parts.find((p) => p.type === 'weekday')?.value ?? 'Mon'] ?? 0 };
      cache.set(key, v);
    }
    return v;
  };
}

function firstUserText(c: NormalizedConversation): string | undefined {
  return c.messages.find((m) => m.role === 'user' && m.text.trim())?.text;
}

function mostReasked(conversations: NormalizedConversation[]): UsageProfile['mostReasked'] {
  const groups = new Map<string, { sets: Set<string>; ids: string[]; texts: string[]; dates: string[] }>();
  for (const c of conversations) {
    const text = firstUserText(c);
    if (!text) continue;
    const words = [...new Set(contentWords(text.slice(0, 300)))].slice(0, 12);
    if (words.length < 3) continue;
    const key = [...words].sort().join(' ');
    let g = groups.get(key);
    if (!g) groups.set(key, (g = { sets: new Set(words), ids: [], texts: [], dates: [] }));
    g.ids.push(c.id);
    g.texts.push(text.replace(/\s+/g, ' ').trim());
    if (c.createdAt) g.dates.push(c.createdAt);
  }
  // Merge near-duplicates among the largest groups.
  const top = [...groups.values()].sort((a, b) => b.ids.length - a.ids.length).slice(0, 400);
  const merged: typeof top = [];
  for (const g of top) {
    const into = merged.find((m) => jaccard(m.sets, g.sets) >= 0.6);
    if (into) {
      into.ids.push(...g.ids);
      into.texts.push(...g.texts);
      into.dates.push(...g.dates);
    } else merged.push({ sets: g.sets, ids: [...g.ids], texts: [...g.texts], dates: [...g.dates] });
  }
  const best = merged.sort((a, b) => b.ids.length - a.ids.length)[0];
  if (!best || best.ids.length < 2) return undefined;
  const counts = new Map<string, number>();
  for (const t of best.texts) counts.set(t, (counts.get(t) ?? 0) + 1);
  const text = [...counts].sort((a, b) => b[1] - a[1] || a[0].length - b[0].length)[0]![0];
  const dates = best.dates.sort();
  const out: NonNullable<UsageProfile['mostReasked']> = { text: text.length > 140 ? `${text.slice(0, 139).trimEnd()}…` : text, count: best.ids.length, conversationIds: best.ids };
  if (dates[0]) out.first = dates[0];
  if (dates.length) out.last = dates[dates.length - 1]!;
  return out;
}

export function usageProfile(conversations: NormalizedConversation[], months: string[], timeZone: string): UsageProfile {
  const clock = makeClock(timeZone);
  const hourOfDay = new Array<number>(24).fill(0);
  const dayOfWeek = new Array<number>(7).fill(0);
  const byMonth = new Map<string, Record<string, number>>(months.map((m) => [m, {}]));
  const monthTotals = new Map<string, number>();
  const categoryCounts = new Map<string, number>();
  let messages = 0;
  let userMessages = 0;
  let longest: UsageProfile['longestThread'];
  const lengths: number[] = [];

  for (const c of conversations) {
    messages += c.messages.length;
    lengths.push(c.messages.length);
    if (!longest || c.messages.length > longest.messages) {
      longest = { id: c.id, title: c.title, messages: c.messages.length };
      if (c.createdAt) longest.at = c.createdAt;
    }
    const month = c.createdAt?.slice(0, 7);
    if (month) {
      const row = byMonth.get(month) ?? {};
      row[c.provider] = (row[c.provider] ?? 0) + 1;
      byMonth.set(month, row);
      monthTotals.set(month, (monthTotals.get(month) ?? 0) + 1);
    }
    const first = firstUserText(c);
    const cat = first ? categorize(first) : 'other';
    categoryCounts.set(cat, (categoryCounts.get(cat) ?? 0) + 1);
    for (const m of c.messages) {
      if (m.role !== 'user') continue;
      userMessages++;
      const t = m.createdAt ?? c.createdAt;
      const local = t ? clock(t) : undefined;
      if (local) {
        hourOfDay[local.hour]!++;
        dayOfWeek[local.day]!++;
      }
    }
  }
  lengths.sort((a, b) => a - b);
  const busiest = [...monthTotals].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0];
  const labels = new Map(CATEGORIES.map((c) => [c.id, c.label]));
  const profile: UsageProfile = {
    conversations: conversations.length,
    messages,
    userMessages,
    timeZone,
    medianThreadLength: lengths.length ? lengths[Math.floor(lengths.length / 2)]! : 0,
    providerMix: [...byMonth].sort((a, b) => a[0].localeCompare(b[0])).map(([month, counts]) => ({ month, counts })),
    hourOfDay,
    dayOfWeek,
    categories: [...categoryCounts]
      .map(([id, n]) => ({ id, label: labels.get(id) ?? 'Other', conversations: n }))
      .sort((a, b) => b.conversations - a.conversations),
  };
  if (busiest) profile.busiestMonth = { month: busiest[0], conversations: busiest[1] };
  if (longest) profile.longestThread = longest;
  const reasked = mostReasked(conversations);
  if (reasked) profile.mostReasked = reasked;
  return profile;
}
