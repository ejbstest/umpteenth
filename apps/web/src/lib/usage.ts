import type { AuditReport } from '@umpteenth/analyze';
import { monthShort, num } from './format';

const DAYS = ['Mondays', 'Tuesdays', 'Wednesdays', 'Thursdays', 'Fridays', 'Saturdays', 'Sundays'];
const hour = (h: number) => new Intl.DateTimeFormat('en-US', { hour: 'numeric', timeZone: 'UTC' }).format(new Date(Date.UTC(2026, 0, 1, h)));

/** "Your year in numbers", as label and value pairs. Shared by the report and its exports. */
export function usageRows(report: Pick<AuditReport, 'usage'>): [string, string][] {
  const u = report.usage;
  const peakHour = u.hourOfDay.indexOf(Math.max(...u.hourOfDay));
  const peakDay = DAYS[u.dayOfWeek.indexOf(Math.max(...u.dayOfWeek))];
  const rows: [string, string][] = [
    ['Conversations', num(u.conversations)],
    ['Messages you sent', num(u.userMessages)],
  ];
  if (u.busiestMonth) rows.push(['Busiest month', `${monthShort(u.busiestMonth.month)}, ${num(u.busiestMonth.conversations)} conversations`]);
  if (u.longestThread) rows.push(['Longest thread', `${u.longestThread.title}, ${num(u.longestThread.messages)} messages`]);
  if (u.userMessages > 0) rows.push(['When you work', `Most often around ${hour(peakHour)}, and most on ${peakDay}`]);
  if (u.categories.length) rows.push(['What you use it for', u.categories.slice(0, 3).map((c) => c.label.toLowerCase()).join(', ')]);
  if (u.mostReasked) rows.push(['Your most re-asked request', `“${u.mostReasked.text}” ${num(u.mostReasked.count)} times`]);
  return rows;
}
