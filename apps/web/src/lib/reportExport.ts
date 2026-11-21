import type { AuditReport, Example, FrictionSummary } from '@afterword/analyze';
import { exportMemory, type FixLine, type Fixes } from '@afterword/fixes';
import { monthShort, num, providersText, range, when } from './format';
import { glyphSvg } from './glyphShapes';
import { barHeight, layoutSignature, monthLabels, signatureSummary, type SigTick } from './signature';
import { headline, lead, typeColor } from './types';
import { usageRows } from './usage';

/**
 * The report as a file you keep: Markdown, or one self-contained HTML page. Both are built from the
 * audit in this browser. The HTML page has no scripts and loads nothing: its fonts are inlined, its
 * colors are written into it, and a Content-Security-Policy blocks every request.
 */

export interface ExportInput {
  report: Pick<AuditReport, 'createdAt' | 'rulePacks' | 'range' | 'totals' | 'headlineTypes' | 'types' | 'timeline' | 'usage' | 'warnings'>;
  fixes: Fixes;
  ticks: SigTick[];
  /** The sample report says so in its exports too. */
  sample?: boolean;
  /** Memory lines you kept on the Memory tab. */
  keptMemoryIds?: Iterable<string>;
}

const visibleTypes = (r: ExportInput['report']) => r.types.filter((t) => t.count > 0);
const ruleFor = (fixes: Fixes, t: FrictionSummary): FixLine | undefined => fixes.rules.find((r) => r.id === `rule.${t.id}`);
const quoteMeta = (e: Example) => when(e.at, e.project);
const madeOn = (iso: string) => new Intl.DateTimeFormat('en-US', { month: 'long', day: 'numeric', year: 'numeric', timeZone: 'UTC' }).format(new Date(iso));

function perMonth(r: ExportInput['report']) {
  const types = visibleTypes(r).slice(0, 6);
  const conv = new Map<string, number>();
  for (const t of r.timeline) if (t.at) conv.set(t.at.slice(0, 7), (conv.get(t.at.slice(0, 7)) ?? 0) + 1);
  return { types, rows: r.range.months.map((m) => ({ month: `${monthShort(m)} ${m.slice(0, 4)}`, conversations: conv.get(m) ?? 0, counts: types.map((t) => t.perMonth[m] ?? 0) })) };
}

const ABOUT =
  'Counts come from pattern rules and a few structural checks (repeats, regenerations, abandoned threads), so they miss phrasings the rules do not know and can count a few that only look similar. Treat them as estimates. Every fix shows how many of your requests it rests on.';

// ---------------------------------------------------------------- Markdown

const mdCell = (s: string) => s.replace(/\|/g, '\\|').replace(/\s*\n\s*/g, ' ');
const mdLine = (s: string) => s.replace(/\s*\n\s*/g, ' ');

function fence(text: string, info = ''): string {
  const longest = Math.max(2, ...(text.match(/`+/g) ?? []).map((m) => m.length));
  const f = '`'.repeat(longest + 1);
  return `${f}${info}\n${text.replace(/\n+$/, '')}\n${f}`;
}

export function reportMarkdown({ report: r, fixes, sample, keptMemoryIds }: ExportInput): string {
  const types = visibleTypes(r);
  const head = types.filter((t) => r.headlineTypes.includes(t.id));
  const rangeText = range(r.range.from, r.range.to);
  const out: string[] = [];
  out.push(`# ${headline(types[0])}`, '');
  if (sample) out.push('_This is a sample report made from synthetic data._', '');
  out.push(`${rangeText}, from your ${providersText(r.totals.providers)} exports: ${num(r.totals.conversations)} conversations and ${num(r.totals.userMessages)} messages you sent.`, '');
  const l = lead(types, head.length);
  if (l) out.push(l, '');

  out.push('## What keeps happening', '');
  if (!types.length) out.push('No repeated friction stood out.', '');
  else {
    out.push('| Pattern | Times | Conversations | After the first message | Trend |', '|---|---:|---:|---:|---|');
    for (const t of types) out.push(`| ${mdCell(t.label)} | ${num(t.count)} | ${num(t.conversations)} | ${num(t.followUps)} | ${mdCell(t.trend.text)} |`);
    out.push('');
  }
  for (const t of types) {
    out.push(`### ${t.label}: ${num(t.count)} times`, '');
    out.push(`${t.trend.text ? `${mdLine(t.trend.text)}. ` : ''}In ${num(t.conversations)} conversations; ${num(t.followUps)} came after your first message, about ${num(t.extraTurns)} extra turns.`, '');
    if (t.topPhrases.length) out.push(`How you put it most often: ${t.topPhrases.slice(0, 5).map((p) => `“${mdLine(p.phrase)}” (${num(p.count)})`).join(', ')}.`, '');
    if (t.examples.length) {
      out.push('In your words:', '');
      for (const e of t.examples.slice(0, 5)) {
        const meta = quoteMeta(e);
        out.push(`> ${mdLine(e.text)}${meta ? `  \n> ${meta}` : ''}`, '');
      }
    }
    const rule = ruleFor(fixes, t);
    if (rule) out.push(`**The fix:** ${mdLine(rule.text)}  `, `_${rule.basis}_`, '');
    const replay = fixes.replay.find((x) => x.ruleId === `rule.${t.id}`);
    if (rule && replay) out.push(`Replay check, a heuristic estimate: ${replay.text}`, '');
  }

  const pm = perMonth(r);
  if (pm.rows.length) {
    out.push('## By month', '', `| Month | Conversations | ${pm.types.map((t) => mdCell(t.short)).join(' | ')} |`, `|---|---:|${pm.types.map(() => '---:|').join('')}`);
    for (const row of pm.rows) out.push(`| ${row.month} | ${num(row.conversations)} | ${row.counts.map(num).join(' | ')} |`);
    out.push('');
  }

  out.push('## Fixes', '');
  const ci = fixes.instructions.chatgpt;
  out.push(`### ChatGPT custom instructions`, '', `${num(ci.chars)} of ${num(ci.info.limit)} characters.`, '', fence(ci.text, 'text'), '');
  out.push('### Claude profile preferences', '', fence(fixes.instructions.claudePreferences.text, 'text'), '');
  out.push('### CLAUDE.md', '', fence(fixes.claudeMd, 'markdown'), '');
  out.push('### AGENTS.md', '', fence(fixes.agentsMd, 'markdown'), '');
  const memory = exportMemory(fixes.memory, keptMemoryIds);
  if (memory) out.push('### Memory', '', fence(memory, 'text'), '');
  if (fixes.voice.length) out.push('### Voice guide', '', ...fixes.voice.map((v) => `- ${mdLine(v.text)} _(${v.basis})_`), '');
  if (fixes.skills.length) out.push('### Skills', '', ...fixes.skills.map((s) => `- **${mdLine(s.title)}** (\`${s.name}\`): ${mdLine(s.description)} ${mdLine(s.detail)}`), '');
  out.push('What each line is based on:', '', ...fixes.rules.map((x) => `- ${mdLine(x.text)} _(${x.basis})_`), '');

  out.push('## Your year in numbers', '', ...usageRows(r).map(([k, v]) => `- **${k}:** ${mdLine(v)}`), '');

  out.push('## About this report', '', `Made with Afterword on ${madeOn(r.createdAt)}, in your browser. Rule packs: ${r.rulePacks.map((p) => `${p.id} ${p.version}`).join(', ')}.`, '', ABOUT, '');
  if (r.warnings.length) out.push(...r.warnings.map((w) => `- ${mdLine(w)}.`), '');
  return `${out.join('\n').replace(/\n{3,}/g, '\n\n').trim()}\n`;
}

// ---------------------------------------------------------------- HTML

export const escapeHtml = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
const h = escapeHtml;

/** The Signature as static SVG markup: one bar per conversation, with month labels under it. */
export function signatureSvg(ticks: SigTick[], summary: string, width = 1200, height = 168): string {
  const sl = layoutSignature(ticks.length, width, Math.min(1, width / Math.max(1, ticks.length)));
  const bars = ticks
    .map((t, i) => {
      const bh = barHeight(t.weight, 18, height - 8);
      return `<rect x="${+sl.x(i).toFixed(2)}" y="${height - bh}" width="${+sl.barWidth(!!t.type).toFixed(2)}" height="${bh}" rx="1" fill="${t.type ? h(typeColor(t.type)) : 'var(--color-tick)'}"/>`;
    })
    .join('');
  const labels = monthLabels(ticks, sl, 40)
    .map((m) => `<text x="${+m.x.toFixed(2)}" y="${height + 30}">${h(m.label)}</text>`)
    .join('');
  return `<svg class="sig" viewBox="0 0 ${width} ${height + 40}" role="img" aria-label="${h(summary)}"><g>${bars}</g><line x1="0" x2="${width}" y1="${height + 0.5}" y2="${height + 0.5}" stroke="var(--color-line)"/><g class="months">${labels}</g></svg>`;
}

const STYLE = `
*{box-sizing:border-box}
body{margin:0;background:var(--color-mist);color:var(--color-ink);font:400 17px/1.55 'Atkinson Hyperlegible Next',system-ui,sans-serif;font-variant-numeric:tabular-nums}
main{max-width:880px;margin:0 auto;padding:56px 24px 72px}
h1,h2,.serif{font-family:'Hedvig Letters Serif',Georgia,serif;font-weight:400}
h1{font-size:56px;line-height:1.02;letter-spacing:-.025em;margin:0 0 20px;max-width:15ch}
h2{font-size:32px;line-height:1.15;margin:56px 0 16px}
h3{font-size:18px;font-weight:600;margin:0}
p{margin:0 0 12px}
.meta,.muted{color:var(--color-slate)}
.lead{font-size:20px;color:var(--color-slate);max-width:58ch}
.note{border:1px solid var(--color-line);border-radius:6px;padding:12px 16px;color:var(--color-slate);font-size:15px}
.sig{display:block;width:100%;height:auto;margin-top:32px}
.sig text{font-size:20px;fill:var(--color-slate)}
.legend{display:flex;flex-wrap:wrap;gap:8px 24px;list-style:none;padding:0;margin:16px 0 0;font-size:15px}
.legend li{display:flex;align-items:center;gap:8px}
.tick{display:inline-block;width:3px;height:14px;background:var(--color-tick)}
.pattern{border-top:1px solid var(--color-line);padding:20px 0}
.pattern:last-of-type{border-bottom:1px solid var(--color-line)}
.row{display:flex;align-items:baseline;gap:12px;flex-wrap:wrap}
.count{font-family:'Hedvig Letters Serif',Georgia,serif;font-size:30px;line-height:1}
blockquote{margin:12px 0 0;padding:0 0 0 12px;border-left:3px solid var(--rule);font-style:italic}
blockquote small{display:block;font-style:normal;color:var(--color-slate);font-size:14px}
.fix{margin-top:14px}
.panel{background:var(--color-white);border-radius:6px;padding:28px;margin-top:16px}
.panel h3{margin-top:24px}.panel h3:first-child{margin-top:0}
pre{background:var(--color-ink);color:var(--color-mist);border-radius:4px;padding:16px;white-space:pre-wrap;overflow-wrap:anywhere;font:400 14px/1.5 ui-monospace,SFMono-Regular,Menlo,monospace;margin:8px 0 0}
table{border-collapse:collapse;width:100%;font-size:15px}
th,td{text-align:left;padding:8px 12px 8px 0;border-bottom:1px solid var(--color-line-light)}
thead th{border-bottom:1px solid var(--color-line);font-weight:600}
td.n,th.n{text-align:right}
.scroll{overflow-x:auto}
dl{display:grid;grid-template-columns:repeat(auto-fit,minmax(280px,1fr));gap:0 48px;margin:0}
dl div{border-bottom:1px solid var(--color-line);padding:12px 0}
dt{color:var(--color-slate);font-size:15px}dd{margin:0}
ul.plain{padding-left:20px;margin:8px 0 0}
footer{margin-top:56px;border-top:1px solid var(--color-line);padding-top:20px;font-size:15px;color:var(--color-slate)}
@media (max-width:640px){h1{font-size:40px}h2{font-size:28px}main{padding-top:32px}.panel{padding:20px}}
`;

export function reportHtml(input: ExportInput & { fontCss: string; tokens: Record<string, string> }): string {
  const { report: r, fixes, ticks, sample, keptMemoryIds, fontCss, tokens } = input;
  const types = visibleTypes(r);
  const head = types.filter((t) => r.headlineTypes.includes(t.id));
  const rangeText = range(r.range.from, r.range.to);
  const title = headline(types[0]);
  const legend = r.types.filter((t) => ticks.some((k) => k.type?.id === t.id));
  const pm = perMonth(r);
  const ci = fixes.instructions.chatgpt;
  const memory = exportMemory(fixes.memory, keptMemoryIds);
  const pre = (text: string) => `<pre>${h(text.replace(/\n+$/, ''))}</pre>`;
  const root = Object.entries(tokens)
    .filter(([k, v]) => /^--color-[\w-]+$/.test(k) && /^[#\w(),.\s%-]+$/.test(v))
    .map(([k, v]) => `${k}:${v.trim()}`)
    .join(';');

  const replayOf = (id: string) => fixes.replay.find((x) => x.ruleId === `rule.${id}`);
  const patterns = types
    .map((t) => {
      const rule = ruleFor(fixes, t);
      return `<section class="pattern" style="--rule:${h(typeColor(t))}" aria-labelledby="p-${h(t.id)}">
<div class="row">${glyphSvg(t.glyph, h(typeColor(t)), 14)}<h3 id="p-${h(t.id)}">${h(t.label)}</h3><span class="count">${num(t.count)}</span><span class="muted">times</span></div>
<p class="muted">${t.trend.text ? `${h(t.trend.text)}. ` : ''}In ${num(t.conversations)} conversations; ${num(t.followUps)} came after your first message, about ${num(t.extraTurns)} extra turns.</p>
${t.topPhrases.length ? `<p>How you put it most often: ${t.topPhrases.slice(0, 5).map((p) => `“${h(p.phrase)}” (${num(p.count)})`).join(', ')}.</p>` : ''}
${t.examples
  .slice(0, 5)
  .map((e) => `<blockquote>“${h(e.text)}”${quoteMeta(e) ? `<small>${h(quoteMeta(e))}</small>` : ''}</blockquote>`)
  .join('\n')}
${rule ? `<p class="fix"><strong>The fix:</strong> ${h(rule.text)}<br><span class="muted">${h(rule.basis)}</span></p>` : ''}
${rule && replayOf(t.id) ? `<p class="muted">Replay check, a heuristic estimate: ${h(replayOf(t.id)!.text)}</p>` : ''}
</section>`;
    })
    .join('\n');

  const monthTable = pm.rows.length
    ? `<div class="scroll"><table><caption class="muted" style="text-align:left;padding-bottom:8px">Conversations and friction by month</caption><thead><tr><th scope="col">Month</th><th scope="col" class="n">Conversations</th>${pm.types.map((t) => `<th scope="col" class="n">${h(t.short)}</th>`).join('')}</tr></thead><tbody>${pm.rows
        .map((row) => `<tr><th scope="row" style="font-weight:400">${h(row.month)}</th><td class="n">${num(row.conversations)}</td>${row.counts.map((c) => `<td class="n">${num(c)}</td>`).join('')}</tr>`)
        .join('')}</tbody></table></div>`
    : '';

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; font-src data:; img-src data:">
<meta name="referrer" content="no-referrer">
<title>Afterword report, ${h(rangeText)}</title>
<style>
${fontCss}
:root{${root}}
${STYLE}
</style>
</head>
<body>
<main>
<p class="meta">Afterword report: ${h(rangeText)}, from your ${h(providersText(r.totals.providers))} exports</p>
<h1>${h(title)}</h1>
${sample ? '<p class="note">This is a sample report made from synthetic data.</p>' : ''}
<p class="lead">${h(lead(types, head.length))}</p>
${ticks.length ? signatureSvg(ticks, signatureSummary({ types: r.types, range: r.range, timeline: r.timeline }, rangeText)) : ''}
${legend.length ? `<ul class="legend">${legend.map((t) => `<li>${glyphSvg(t.glyph, h(typeColor(t)))}${h(t.short)}</li>`).join('')}<li class="muted"><span class="tick" aria-hidden="true"></span>No friction</li></ul>` : ''}

<h2>What keeps happening</h2>
${patterns || '<p>No repeated friction stood out.</p>'}

${monthTable ? `<h2>By month</h2>\n${monthTable}` : ''}

<h2>Fixes</h2>
<div class="panel">
<h3>ChatGPT custom instructions</h3><p class="muted">${num(ci.chars)} of ${num(ci.info.limit)} characters.</p>${pre(ci.text)}
<h3>Claude profile preferences</h3>${pre(fixes.instructions.claudePreferences.text)}
<h3>CLAUDE.md</h3>${pre(fixes.claudeMd)}
<h3>AGENTS.md</h3>${pre(fixes.agentsMd)}
${memory ? `<h3>Memory</h3>${pre(memory)}` : ''}
${fixes.voice.length ? `<h3>Voice guide</h3><ul class="plain">${fixes.voice.map((v) => `<li>${h(v.text)} <span class="muted">(${h(v.basis)})</span></li>`).join('')}</ul>` : ''}
${fixes.skills.length ? `<h3>Skills</h3><ul class="plain">${fixes.skills.map((s) => `<li><strong>${h(s.title)}</strong> (${h(s.name)}): ${h(s.description)} ${h(s.detail)}</li>`).join('')}</ul>` : ''}
<h3>What each line is based on</h3><ul class="plain">${fixes.rules.map((x) => `<li>${h(x.text)} <span class="muted">(${h(x.basis)})</span></li>`).join('')}</ul>
</div>

<h2>Your year in numbers</h2>
<dl>${usageRows(r)
    .map(([k, v]) => `<div><dt>${h(k)}</dt><dd>${h(v)}</dd></div>`)
    .join('')}</dl>

<footer>
<p>Made with Afterword on ${h(madeOn(r.createdAt))}, in your browser. Rule packs: ${h(r.rulePacks.map((p) => `${p.id} ${p.version}`).join(', '))}.</p>
<p>${h(ABOUT)}</p>
${r.warnings.map((w) => `<p>${h(w)}.</p>`).join('')}
</footer>
</main>
</body>
</html>
`;
}

/** Report file names: "afterword-report-2026-11.md". */
export const reportFileName = (r: Pick<AuditReport, 'createdAt'>, ext: 'md' | 'html') => `afterword-report-${r.createdAt.slice(0, 10)}.${ext}`;
