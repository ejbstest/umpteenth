import { describe, expect, it } from 'vitest';
import { unzipSync, strFromU8 } from 'fflate';
import { fixesZip } from '@umpteenth/fixes';
import { demoFixes, demoReport, DEMO_MAX_MESSAGES } from '../src/lib/demo';
import { escapeHtml, reportHtml, reportMarkdown, signatureSvg } from '../src/lib/reportExport';
import { signatureTicks } from '../src/lib/signature';

const report = demoReport();
const fixes = demoFixes();
const ticks = signatureTicks(report, { maxMessages: DEMO_MAX_MESSAGES });
const tokens = { '--color-mist': '#eef1f5', '--color-ink': '#16203a', '--color-voice': '#2f5bd3', '--evil': 'red', '--color-x': 'red;}</style><script>' };

/** A copy of the report with a hostile quote in the top pattern. */
function hostile() {
  const r = structuredClone(report);
  const t = r.types.find((x) => x.count > 0)!;
  t.examples[0] = { ...t.examples[0]!, text: '<script>alert(1)</script> | pipe `code` ```fence```' };
  return r;
}

describe('report export, Markdown', () => {
  const md = reportMarkdown({ report, fixes, ticks, sample: true });
  it('carries the headline, every pattern, the fixes and the numbers', () => {
    expect(md.startsWith('# You re-explained your voice 195 times.\n')).toBe(true);
    expect(md).toContain('_This is a sample report made from synthetic data._');
    for (const t of report.types.filter((x) => x.count > 0)) expect(md).toContain(`### ${t.label}: ${t.count} times`);
    expect(md).toContain('## By month');
    expect(md).toContain(fixes.instructions.chatgpt.text.split('\n')[0]);
    expect(md).toContain('### CLAUDE.md');
    expect(md).toContain('## Your year in numbers');
    expect(md).toContain('Treat them as estimates.');
    expect(md).toContain('Replay check, a heuristic estimate: Might have prevented');
  });
  it('keeps table cells and code fences intact around awkward text', () => {
    const out = reportMarkdown({ report: hostile(), fixes, ticks });
    expect(out).toContain('> <script>alert(1)</script> | pipe `code` ```fence```');
    const tableRows = out.split('\n').filter((l) => l.startsWith('| '));
    for (const row of tableRows) expect(row.endsWith('|')).toBe(true);
  });
  it('exports only the memory lines you kept', () => {
    const f = { ...fixes, memory: fixes.memory.map((m, i) => ({ ...m, keep: i === 0 })) };
    const out = reportMarkdown({ report, fixes: f, ticks });
    if (f.memory.length > 1) expect(out).not.toContain(f.memory[1]!.text);
    if (f.memory.length) expect(out).toContain(f.memory[0]!.text);
  });
});

describe('report export, HTML', () => {
  const html = reportHtml({ report: hostile(), fixes, ticks, fontCss: "@font-face{font-family:'X';src:url(data:font/woff2;base64,AAAA) format('woff2')}", tokens });
  it('is one self-contained page: no scripts, no external requests, a CSP that blocks them', () => {
    expect(html.startsWith('<!doctype html>')).toBe(true);
    expect(html).not.toMatch(/<script/i);
    expect(html).not.toMatch(/\b(src|href)=["']?(https?:)?\/\//i);
    expect(html).not.toMatch(/url\((?!data:)/);
    expect(html).toContain(`<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; font-src data:; img-src data:">`);
  });
  it('escapes your words', () => {
    expect(html).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
  });
  it('writes only well-formed color tokens', () => {
    expect(html).toContain('--color-voice:#2f5bd3');
    expect(html).not.toContain('--evil');
    expect(html).not.toContain('--color-x');
  });
  it('draws the Signature with one bar per conversation and an accessible name', () => {
    const svg = signatureSvg(ticks, 'Summary "quoted"');
    expect(svg.match(/<rect /g)).toHaveLength(ticks.length);
    expect(svg).toContain('aria-label="Summary &quot;quoted&quot;"');
    expect(html).toContain('<svg class="sig"');
  });
  it('escapes every special character', () => {
    expect(escapeHtml(`<a href="x" title='y'>&</a>`)).toBe('&lt;a href=&quot;x&quot; title=&#39;y&#39;&gt;&amp;&lt;/a&gt;');
  });
});

describe('fixes zip', () => {
  it('holds the .md files and one folder per skill', () => {
    const files = unzipSync(fixesZip(fixes));
    const names = Object.keys(files);
    expect(names).toEqual(expect.arrayContaining(['instructions-chatgpt.md', 'instructions-claude.md', 'CLAUDE.md', 'AGENTS.md', 'memory.md', 'voice-guide.md', 'handoff.md']));
    for (const s of fixes.skills) expect(strFromU8(files[`skills/${s.name}/SKILL.md`]!)).toMatch(/^---\nname: /);
  });
});
