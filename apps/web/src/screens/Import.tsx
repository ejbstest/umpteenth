import { providerLabel } from '@umpteenth/parsers';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { AnalyzingScreen } from '../components/AnalyzingScreen';
import { DropZone } from '../components/DropZone';
import { NotesSignup, notesInProgress } from '../components/NotesSignup';
import { bytes, num, range } from '../lib/format';
import { btn, cx, sectionTitle } from '../lib/ui';
import { useAudit } from '../store/audit';
import { useSettings } from '../store/settings';

/** A progress bar with a name, as assistive technology expects. */
function Progress({ label, value, max, detail }: { label: string; value: number; max?: number; detail: string }) {
  const pct = max ? Math.min(100, Math.round((value / max) * 100)) : undefined;
  return (
    <div>
      <div className="flex justify-between gap-4 text-ui">
        <span id="progress-label" className="font-semibold">
          {label}
        </span>
        <span className="tabular-nums text-slate">{pct !== undefined ? `${pct}%` : ''}</span>
      </div>
      <div
        role="progressbar"
        aria-labelledby="progress-label"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={pct}
        aria-valuetext={detail}
        className="mt-2 h-2 overflow-hidden rounded-pill bg-line-light"
      >
        <div className="h-full bg-ink" style={{ width: `${pct ?? 5}%` }} />
      </div>
      <p className="m-0 mt-2 text-small text-slate" aria-live="polite">
        {detail}
      </p>
    </div>
  );
}

/** Plain lines appearing as the file is read: the Signature drawing in before its colors are known. */
function ReadingStrip({ fraction }: { fraction: number }) {
  const heights = useMemo(() => {
    let s = 7;
    return Array.from({ length: 240 }, () => {
      s = (Math.imul(s, 1103515245) + 12345) >>> 0;
      return 22 + Math.pow(s / 4294967296, 1.6) * 128;
    });
  }, []);
  const shown = Math.round(heights.length * fraction);
  return (
    <svg aria-hidden="true" viewBox="0 0 960 168" preserveAspectRatio="none" className="block h-42 w-full border-b border-line">
      {heights.slice(0, shown).map((h, i) => (
        <rect key={i} x={i * 4} y={168 - h} width={3} height={h} rx={1} fill="var(--color-tick)" />
      ))}
    </svg>
  );
}

function Parsing() {
  const { progress, fileNames } = useAudit();
  const fraction = progress?.totalBytes ? (progress.fileIndex + progress.bytesRead / progress.totalBytes) / progress.fileCount : 0;
  return (
    <section className="max-w-prose pt-12 sm:pt-18" aria-labelledby="parsing-title">
      <h1 id="parsing-title" className="m-0 font-display font-normal text-section">
        Reading your export
      </h1>
      <p className="m-0 mt-2 text-body text-slate">In this browser. Large exports take a minute; you can keep using the page.</p>
      <div className="mt-8">
        <ReadingStrip fraction={fraction} />
      </div>
      <div className="mt-6">
        <Progress
          label={progress?.file ?? fileNames[0] ?? 'Your export'}
          value={fraction * 100}
          max={100}
          detail={progress ? `${bytes(progress.bytesRead)}${progress.totalBytes ? ` of ${bytes(progress.totalBytes)}` : ''} read, ${num(progress.conversations)} conversations so far` : 'Starting'}
        />
      </div>
      <div className="mt-10">
        <NotesSignup source="loading" variant="loading" />
      </div>
    </section>
  );
}

function Summary({ auditing, onAudit }: { auditing: boolean; onAudit: () => void }) {
  const navigate = useNavigate();
  const { summary, filters, setFilters, analyze, phase, analyzeStep, reset } = useAudit();
  const enableBeta = useSettings((s) => s.enableBeta);
  const heading = useRef<HTMLHeadingElement>(null);
  // Set when the audit finished while someone was typing their email: the report waits for them.
  const [reportWaiting, setReportWaiting] = useState(false);
  useEffect(() => heading.current?.focus(), []);
  if (!summary) return null;
  const providers = [...new Set(summary.conversations.map((c) => c.provider))];
  const projects = [...new Set(summary.conversations.map((c) => c.project).filter((p): p is string => !!p))].sort();
  const dates = summary.conversations.map((c) => c.createdAt).filter((d): d is string => !!d).sort();
  const included = summary.conversations.filter((c) => {
    if (filters.providers.length && !filters.providers.includes(c.provider)) return false;
    if (filters.projects.length && !filters.projects.includes(c.project ?? '')) return false;
    if (filters.from && (!c.createdAt || c.createdAt < filters.from)) return false;
    if (filters.to && (!c.createdAt || c.createdAt.slice(0, 10) > filters.to)) return false;
    return true;
  }).length;
  const analyzing = phase === 'analyzing';
  const toggle = (list: string[], v: string) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);
  if (auditing)
    return (
      <AnalyzingScreen
        total={included}
        waiting={reportWaiting}
        onDone={() => {
          if (useAudit.getState().phase !== 'ready') return;
          if (notesInProgress()) setReportWaiting(true);
          else navigate('/report');
        }}
      />
    );

  return (
    <div className="pt-12 sm:pt-18">
      <h1 ref={heading} tabIndex={-1} className="m-0 font-display font-normal text-section outline-none">
        {num(summary.stats.conversations)} conversations found
      </h1>
      <p className="m-0 mt-2 text-lead text-slate">
        {range(dates[0], dates.at(-1))}, {num(summary.stats.messages)} messages. Choose what to include, then run the audit.
      </p>

      <div className="mt-10 flex flex-wrap items-start gap-14">
        <section aria-labelledby="files-title" className="min-w-0 flex-1 basis-130">
          <h2 id="files-title" className={cx(sectionTitle, 'mb-4 text-subsection')}>
            What was in your files
          </h2>
          <ul className="m-0 list-none border-t border-line p-0">
            {summary.files.map((f) => (
              <li key={f.name} className="flex flex-wrap justify-between gap-x-6 gap-y-1 border-b border-line py-3">
                <span className="min-w-0 break-all text-body">{f.name}</span>
                <span className="text-ui text-slate">
                  {f.provider === 'unknown' ? 'Not recognized' : providerLabel(f.provider)}, {num(f.conversations)} conversations
                </span>
              </li>
            ))}
          </ul>
          {summary.stats.conversations < 50 && (
            <p role="note" className="m-0 mt-5 border-l-3 border-handoff py-1 pl-4 text-ui">
              Only {num(summary.stats.conversations)} conversations. Patterns get reliable from about 50, so treat the report as a first look. Adding another export helps.
            </p>
          )}
          {summary.warnings.length > 0 && (
            <section aria-labelledby="warn-title" className="mt-6">
              <h3 id="warn-title" className="m-0 text-title font-semibold">
                Notes from reading your files
              </h3>
              <p className="m-0 mt-1 text-ui text-slate">
                {summary.stats.skipped > 0 ? `${num(summary.stats.skipped)} messages could not be read and were left out. ` : ''}Everything else was read.
              </p>
              <ul className="m-0 mt-3 flex flex-col gap-2 pl-5 text-ui">
                {summary.warnings.slice(0, 8).map((w) => (
                  <li key={w}>{w}.</li>
                ))}
              </ul>
              {!enableBeta && summary.warnings.some((w) => /beta/.test(w)) && (
                <Link to="/settings" className={cx(btn.link, 'mt-2')}>
                  Turn on beta formats in Settings
                </Link>
              )}
            </section>
          )}
        </section>

        <form
          aria-labelledby="filters-title"
          className="flex min-w-0 flex-1 basis-110 flex-col gap-6 rounded-panel bg-white p-6 sm:p-8"
          onSubmit={(e) => {
            e.preventDefault();
            onAudit();
            void analyze();
          }}
        >
          <h2 id="filters-title" className={cx(sectionTitle, 'text-subsection')}>
            What to include
          </h2>
          <fieldset className="m-0 flex flex-wrap gap-4 border-0 p-0">
            <legend className="mb-2 p-0 text-ui font-semibold">Dates</legend>
            <label className="flex flex-col gap-1 text-ui">
              From
              <input type="date" value={filters.from ?? ''} min={dates[0]?.slice(0, 10)} max={dates.at(-1)?.slice(0, 10)} onChange={(e) => setFilters({ from: e.target.value || undefined })} className="min-h-11 rounded-code border border-line px-3 text-base" />
            </label>
            <label className="flex flex-col gap-1 text-ui">
              To
              <input type="date" value={filters.to ?? ''} min={dates[0]?.slice(0, 10)} max={dates.at(-1)?.slice(0, 10)} onChange={(e) => setFilters({ to: e.target.value || undefined })} className="min-h-11 rounded-code border border-line px-3 text-base" />
            </label>
          </fieldset>
          {providers.length > 1 && (
            <fieldset className="m-0 border-0 p-0">
              <legend className="mb-2 p-0 text-ui font-semibold">Assistants</legend>
              {providers.map((p) => (
                <label key={p} className="flex min-h-11 items-center gap-3 text-body">
                  <input type="checkbox" checked={!filters.providers.length || filters.providers.includes(p)} onChange={() => setFilters({ providers: toggle(filters.providers.length ? filters.providers : providers, p) })} className="h-5 w-5 accent-voice" />
                  {providerLabel(p)}
                </label>
              ))}
            </fieldset>
          )}
          {projects.length > 0 && (
            <fieldset className="m-0 border-0 p-0">
              <legend className="mb-2 p-0 text-ui font-semibold">Projects</legend>
              {projects.slice(0, 12).map((p) => (
                <label key={p} className="flex min-h-11 items-center gap-3 text-body">
                  <input type="checkbox" checked={!filters.projects.length || filters.projects.includes(p)} onChange={() => setFilters({ projects: toggle(filters.projects.length ? filters.projects : projects, p) })} className="h-5 w-5 accent-voice" />
                  {p}
                </label>
              ))}
            </fieldset>
          )}
          {reportWaiting ? (
            <div className="flex flex-wrap items-center gap-3">
              <Link to="/report" className={btn.primary}>
                See your report
              </Link>
              <span role="status" className="text-ui text-slate">
                Your audit is ready.
              </span>
            </div>
          ) : analyzing ? (
            <Progress label="Finding patterns" value={analyzeStep?.done ?? 0} max={analyzeStep?.total ?? included} detail={`${num(analyzeStep?.done ?? 0)} of ${num(analyzeStep?.total ?? included)} conversations checked`} />
          ) : (
            <div className="flex flex-wrap gap-3">
              <button type="submit" className={btn.primary} disabled={included === 0}>
                Run the audit on {num(included)} conversations
              </button>
              <button
                type="button"
                className={btn.secondary}
                onClick={() => {
                  reset();
                }}
              >
                Choose different files
              </button>
            </div>
          )}
        </form>
      </div>
      <div className="mt-12 max-w-prose">
        <NotesSignup source="loading" variant="loading" />
      </div>
    </div>
  );
}

function Failed() {
  const { error, summary, reset } = useAudit();
  return (
    <section className="max-w-prose pt-12 sm:pt-18" aria-labelledby="error-title">
      <h1 id="error-title" className="m-0 font-display font-normal text-section">
        That file could not be used
      </h1>
      <p role="alert" className="m-0 mt-4 text-lead">
        {error}
      </p>
      {summary?.warnings.length ? (
        <ul className="m-0 mt-4 flex flex-col gap-2 pl-5 text-ui text-slate">
          {summary.warnings.slice(0, 6).map((w) => (
            <li key={w}>{w}.</li>
          ))}
        </ul>
      ) : null}
      <div className="mt-8">
        <DropZone compact title="Try another file" onFiles={(files) => void useAudit.getState().parse(files)} />
      </div>
      <button type="button" className={cx(btn.link, 'mt-4')} onClick={reset}>
        Start over
      </button>
    </section>
  );
}

export function Import() {
  const { phase, parse } = useAudit();
  // Set once an audit starts here: the step-by-step screen stays up until it hands over to the report.
  const [auditing, setAuditing] = useState(false);
  if (phase === 'parsing') return <Parsing />;
  if (phase === 'summary' || phase === 'analyzing' || (auditing && phase === 'ready')) return <Summary auditing={auditing} onAudit={() => setAuditing(true)} />;
  if (phase === 'error') return <Failed />;
  return (
    <div className="pt-12 sm:pt-18">
      <h1 className="m-0 font-display font-normal text-section">Start an audit</h1>
      <p className="m-0 mb-8 mt-2 max-w-lead text-lead text-slate">Export your history from ChatGPT (Settings, Data controls, Export), Claude (Settings, Privacy, Export data) or Perplexity (its account data export), then drop the file here.</p>
      <DropZone onFiles={(files) => void parse(files)} />
    </div>
  );
}
