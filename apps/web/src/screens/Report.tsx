import type { AuditReport } from '@umpteenth/analyze';
import { fixesZip, type Fixes } from '@umpteenth/fixes';
import { useMemo, useState } from 'react';
import { Link } from 'react-router';
import { FixesPanel } from '../components/FixesPanel';
import { NotesSignup } from '../components/NotesSignup';
import { wrappedTag } from '../components/ShareCard';
import { PatternList } from '../components/PatternList';
import { Signature } from '../components/Signature';
import { DEMO_MAX_MESSAGES } from '../lib/demo';
import { monthShort, num, providersText, range } from '../lib/format';
import { Glyph } from '../lib/glyphs';
import { signatureSummary, signatureTicks } from '../lib/signature';
import { headline, lead, typeColor } from '../lib/types';
import { btn, cx, sectionTitle } from '../lib/ui';
import { useAudit } from '../store/audit';
import { useToast } from '../store/toast';
import { usageRows } from '../lib/usage';
import { download } from '../lib/actions';
import { embeddedFontCss } from '../lib/embedFonts';
import { reportFileName, reportHtml, reportMarkdown } from '../lib/reportExport';
import type { SigTick } from '../lib/signature';
import { themeTokens } from '../lib/themeTokens';
import { NoAudit } from './NoAudit';

function SignatureTable({ report }: { report: AuditReport }) {
  const types = report.types.filter((t) => t.count > 0).slice(0, 6);
  const byMonth = new Map<string, number>();
  for (const t of report.timeline) if (t.at) byMonth.set(t.at.slice(0, 7), (byMonth.get(t.at.slice(0, 7)) ?? 0) + 1);
  return (
    <div className="mt-2 overflow-x-auto" tabIndex={0} role="region" aria-label="Signature as a table">
      <table className="w-full border-collapse text-left text-ui tabular-nums">
        <caption className="sr-only">Conversations and friction by month</caption>
        <thead>
          <tr className="border-b border-line">
            <th scope="col" className="py-2 pr-4 font-semibold">
              Month
            </th>
            <th scope="col" className="py-2 pr-4 font-semibold">
              Conversations
            </th>
            {types.map((t) => (
              <th key={t.id} scope="col" className="py-2 pr-4 font-semibold">
                {t.short}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {report.range.months.map((m) => (
            <tr key={m} className="border-b border-line-light">
              <th scope="row" className="py-2 pr-4 font-normal">
                {monthShort(m)}
              </th>
              <td className="py-2 pr-4">{num(byMonth.get(m) ?? 0)}</td>
              {types.map((t) => (
                <td key={t.id} className="py-2 pr-4">
                  {num(t.perMonth[m] ?? 0)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function UsageSection({ report }: { report: AuditReport }) {
  const rows = usageRows(report);
  return (
    <section aria-labelledby="usage-title" className="mt-16 border-t border-line pt-7">
      <h2 id="usage-title" className="m-0 font-display font-normal text-subsection">
        Your year in numbers
      </h2>
      <dl className="m-0 mt-5 grid gap-x-14 sm:grid-cols-2">
        {rows.map(([k, v]) => (
          <div key={k} className="flex flex-col gap-0.5 border-b border-line py-3">
            <dt className="text-ui text-slate">{k}</dt>
            <dd className="m-0 text-body">{v}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

/** Groups the semantic pass found that the rules miss, each with a way to name it as your own pattern. */
function MissedGroups() {
  const { semantic, promote } = useAudit();
  const toast = useToast((t) => t.show);
  const [names, setNames] = useState<Record<number, string>>({});
  const groups = semantic.clusters?.filter((c) => c.novel) ?? [];
  if (semantic.status !== 'done') return null;
  return (
    <section id="groups" aria-labelledby="groups-title" className="mt-16 border-t border-line pt-7">
      <h2 id="groups-title" className="m-0 font-display font-normal text-subsection">
        Groups the rules missed
      </h2>
      <p className="m-0 mt-1.5 max-w-lead text-base text-slate">Messages that mean the same thing, found by the semantic pass. Name one to count it as its own pattern from now on.</p>
      {groups.length === 0 ? (
        <p className="m-0 mt-4 text-body">None this time: the rules already cover the groups it found.</p>
      ) : (
        <ul className="m-0 mt-5 list-none border-t border-line p-0">
          {groups.slice(0, 8).map((g) => (
            <li key={g.id} className="border-b border-line py-4">
              <p className="m-0 text-title font-semibold">
                {g.label}<span className="font-normal text-slate">, {num(g.size)} messages</span>
              </p>
              <ul className="m-0 mt-2 flex list-none flex-col gap-1.5 p-0">
                {g.examples.slice(0, 3).map((e) => (
                  <li key={e.messageId} className="border-l-3 border-line pl-3 text-body italic">
                    “{e.text}”
                  </li>
                ))}
              </ul>
              <form
                className="mt-3 flex flex-wrap items-end gap-3"
                onSubmit={async (e) => {
                  e.preventDefault();
                  const name = (names[g.id] ?? '').trim();
                  if (!name) return;
                  await promote(g.id, name);
                  toast(`Pattern added: ${name}`);
                }}
              >
                <label className="flex min-w-0 flex-1 basis-60 flex-col text-ui font-semibold">
                  Name this pattern
                  <input value={names[g.id] ?? ''} onChange={(e) => setNames({ ...names, [g.id]: e.target.value })} className="mt-2 min-h-11 rounded-code border border-line bg-white px-3 text-base font-normal" />
                </label>
                <button type="submit" className={btn.secondary} disabled={!(names[g.id] ?? '').trim()}>
                  Add as a pattern
                </button>
              </form>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/** The report and fixes as files: Markdown, one self-contained web page, and a zip of the fixes. */
function KeepACopy({ report, fixes, ticks, sample }: { report: AuditReport; fixes: Fixes; ticks: SigTick[]; sample: boolean }) {
  const toast = useToast((t) => t.show);
  const [busy, setBusy] = useState(false);
  const input = { report, fixes, ticks, sample };
  return (
    <section aria-labelledby="keep-title" className="mt-16 border-t border-line pt-7">
      <h2 id="keep-title" className="m-0 font-display font-normal text-subsection">
        Keep a copy
      </h2>
      <p className="m-0 mt-1.5 max-w-lead text-base text-slate">The files are made in this browser. The report includes the quotes of your own words shown above.</p>
      <div className="mt-5 flex flex-wrap gap-2.5">
        <button
          type="button"
          className={btn.secondary}
          onClick={() => {
            download(reportFileName(report, 'md'), reportMarkdown(input), 'text/markdown');
            toast('Report downloaded as Markdown');
          }}
        >
          Download report as Markdown
        </button>
        <button
          type="button"
          className={btn.secondary}
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            try {
              const r = reportMarkdown(input);
              const fontCss = await embeddedFontCss(
                [
                  { family: 'Hedvig Letters Serif', weight: 400 },
                  { family: 'Atkinson Hyperlegible Next', weight: 400 },
                  { family: 'Atkinson Hyperlegible Next', weight: 400, style: 'italic' },
                  { family: 'Atkinson Hyperlegible Next', weight: 600 },
                ],
                r,
              );
              download(reportFileName(report, 'html'), reportHtml({ ...input, fontCss, tokens: themeTokens() }), 'text/html');
              toast('Report downloaded as a web page');
            } catch (e) {
              toast((e as Error).message);
            } finally {
              setBusy(false);
            }
          }}
        >
          Download report as a web page
        </button>
        <button
          type="button"
          className={btn.secondary}
          onClick={() => {
            download('umpteenth-fixes.zip', fixesZip(fixes), 'application/zip');
            toast('Fixes downloaded as a zip');
          }}
        >
          Download all fixes as a zip
        </button>
      </div>
      <p className="m-0 mt-4 text-ui text-slate">
        Auditing with a team? <Link to="/team">Share a summary with counts only</Link>.
      </p>
    </section>
  );
}

export function Report() {
  const { report, fixes, drawSignature, signatureDrawn, demo, quietDemo } = useAudit();
  const [table, setTable] = useState(false);
  const ticks = useMemo(() => (report ? signatureTicks(report, demo ? { maxMessages: DEMO_MAX_MESSAGES } : {}) : []), [report, demo]);
  if (!report || !fixes) return <NoAudit />;
  const rangeText = range(report.range.from, report.range.to);
  const visible = report.types.filter((t) => t.count > 0);
  const headlineTypes = visible.filter((t) => report.headlineTypes.includes(t.id));
  const legendTypes = report.types.filter((t) => ticks.some((k) => k.type?.id === t.id));
  return (
    <>
      {demo && !quietDemo && (
        <p className="m-0 mt-6 rounded-panel border border-line px-4 py-3 text-ui text-slate">
          This is a sample report made from synthetic data. <Link to="/import">Audit your own export</Link> to see yours.
        </p>
      )}
      {report.warnings.length > 0 && !demo && (
        <div role="note" className="mt-6 border-l-3 border-handoff py-1 pl-4 text-ui">
          {report.warnings.map((w) => (
            <p key={w} className="m-0">
              {w}.
            </p>
          ))}
        </div>
      )}

      <section className="pb-7 pt-12 sm:pt-18">
        <p className="m-0 mb-5 text-base text-slate">
          {rangeText}, from your {providersText(report.totals.providers)} exports
        </p>
        <h1 className="m-0 max-w-headline font-display text-display-sm font-normal sm:text-display">{headline(visible[0])}</h1>
        <p className="m-0 mt-6 max-w-lead text-lead text-slate">{lead(visible, headlineTypes.length)}</p>
      </section>

      <section aria-labelledby="sig-title" className="pb-2 pt-4">
        <div className="mb-3.5 flex flex-wrap items-baseline justify-between gap-x-6">
          <h2 id="sig-title" className="m-0 text-ui font-semibold text-slate">
            Your signature: one line per conversation, colored where friction happened
          </h2>
          {/* A 44 px target that does not make the heading row taller than the reference's. */}
          <button type="button" aria-pressed={table} className={cx(btn.link, '-my-3.5')} onClick={() => setTable(!table)}>
            {table ? 'View as chart' : 'View as table'}
          </button>
        </div>
        {table ? (
          <SignatureTable report={report} />
        ) : (
          <Signature ticks={ticks} summary={signatureSummary(report, rangeText)} draw={drawSignature} onDrawn={signatureDrawn} />
        )}
        <ul className="m-0 mt-5.5 flex list-none flex-wrap gap-x-6 gap-y-2.5 p-0 text-ui">
          {legendTypes.map((t) => (
            <li key={t.id} className="flex items-center gap-2">
              <Glyph name={t.glyph} color={typeColor(t)} size={12} />
              {t.short}
            </li>
          ))}
          <li className="flex items-center gap-2 text-slate">
            <span aria-hidden="true" className="inline-block h-3.5 w-0.75 bg-tick" />
            No friction
          </li>
        </ul>
      </section>

      <div className="mt-12 max-w-prose">
        <NotesSignup source="report" pattern={report.types.find((t) => t.count > 0)} />
      </div>

      <div className="flex flex-wrap items-start gap-14 pt-16">
        <section aria-labelledby="what-title" className="min-w-0 flex-1 basis-130">
          <h2 id="what-title" className={cx(sectionTitle, 'mb-1.5')}>
            What keeps happening
          </h2>
          <p className="m-0 mb-5 text-base text-slate">Open a pattern to see the requests behind it.</p>
          <PatternList report={report} rules={fixes.rules} replay={fixes.replay} />
        </section>
        <FixesPanel fixes={fixes} report={report} onFixes={(f) => useAudit.setState({ fixes: f })} />
      </div>

      <MissedGroups />

      <UsageSection report={report} />

      <KeepACopy report={report} fixes={fixes} ticks={ticks} sample={demo} />

      <section className="mt-16 flex flex-wrap items-center justify-between gap-5 border-t border-line pt-7">
        <div className="min-w-0">
          <h2 className="m-0 font-display font-normal text-subsection">Your {wrappedTag(report)}</h2>
          <p className="m-0 mt-1.5 text-base text-slate">Your year with AI in numbers, as an image to share. Counts only, none of your messages.</p>
        </div>
        <Link to="/share" className={cx(btn.primary, 'px-5')}>
          Make my AI Wrapped
        </Link>
      </section>
    </>
  );
}
