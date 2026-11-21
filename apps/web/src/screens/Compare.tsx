import type { AuditReport } from '@umpteenth/analyze';
import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router';
import { Signature } from '../components/Signature';
import { compareAudits } from '../lib/compare';
import { DEMO_MAX_MESSAGES, demoEarlierReport, demoReport } from '../lib/demo';
import { num, range } from '../lib/format';
import { Glyph } from '../lib/glyphs';
import { signatureSummary, signatureTicks } from '../lib/signature';
import { typeColor } from '../lib/types';
import { btn, cx, sectionTitle } from '../lib/ui';
import { useAudit } from '../store/audit';
import { listAudits, type SavedAudit } from '../store/audits';

type Audit = { id: string; label: string; report: Omit<AuditReport, 'hits'> };

function Strip({ audit, title }: { audit: Audit; title: string }) {
  const r = audit.report;
  const ticks = useMemo(() => signatureTicks(r, audit.id.startsWith('demo') ? { maxMessages: DEMO_MAX_MESSAGES } : {}), [r, audit.id]);
  const rangeText = range(r.range.from, r.range.to);
  return (
    <section aria-label={title} className="min-w-0 flex-1 basis-110">
      <h2 className="m-0 text-ui font-semibold">{title}</h2>
      <p className="m-0 mb-3 text-ui text-slate">
        {rangeText}, {num(r.totals.conversations)} conversations
      </p>
      <Signature ticks={ticks} summary={signatureSummary(r, rangeText)} height={96} minBar={14} maxBar={84} minSlot={1} />
    </section>
  );
}

export function Compare() {
  const demo = useAudit((s) => s.demo);
  const [saved, setSaved] = useState<SavedAudit[] | undefined>();
  useEffect(() => {
    void listAudits().then(setSaved);
  }, []);
  const audits: Audit[] = useMemo(
    () =>
      demo
        ? [
            { id: 'demo-later', label: 'Sample, February to November 2026', report: demoReport() },
            { id: 'demo-earlier', label: 'Sample, August 2025 to January 2026', report: demoEarlierReport() },
          ]
        : (saved ?? []).map((s) => ({ id: s.id, label: `${s.label}, saved ${new Date(s.savedAt).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' })}`, report: s.report })),
    [demo, saved],
  );
  const [beforeId, setBefore] = useState<string>();
  const [afterId, setAfter] = useState<string>();
  const before = audits.find((a) => a.id === beforeId) ?? audits[audits.length - 1];
  const after = audits.find((a) => a.id === afterId) ?? audits[0];

  if (!demo && saved === undefined) return <p className="pt-18 text-body text-slate">Loading your saved audits…</p>;
  if (audits.length < 2 || !before || !after) {
    return (
      <section className="max-w-lead pt-12 sm:pt-18">
        <h1 className="m-0 font-display font-normal text-section">Compare two audits</h1>
        <p className="m-0 mt-4 text-lead text-slate">
          Each audit you run is saved in this browser. Run one now, add the rules, then run another with a newer export in a month to see what changed.
          {audits.length === 1 && ' You have one saved audit so far.'}
        </p>
        <Link to="/import" className={cx(btn.primary, 'mt-6')}>
          Start an audit
        </Link>
      </section>
    );
  }
  const rows = compareAudits(before.report, after.report);
  const select = (id: string, label: string, value: string, onChange: (v: string) => void) => (
    <label className="flex min-w-0 flex-1 basis-80 flex-col gap-1 text-ui font-semibold">
      {label}
      <select id={id} value={value} onChange={(e) => onChange(e.target.value)} className="min-h-11 rounded-code border border-line bg-white px-3 text-base font-normal">
        {audits.map((a) => (
          <option key={a.id} value={a.id}>
            {a.label}
          </option>
        ))}
      </select>
    </label>
  );
  return (
    <div className="pt-12 sm:pt-18">
      <h1 className="m-0 font-display font-normal text-section">Compare two audits</h1>
      <p className="m-0 mt-2 max-w-lead text-lead text-slate">Counts are per 100 conversations, so a bigger export does not look worse.</p>
      <div className="mt-8 flex flex-wrap gap-6">
        {select('before', 'Earlier audit', before.id, setBefore)}
        {select('after', 'Later audit', after.id, setAfter)}
      </div>
      <div className="mt-10 flex flex-wrap gap-14">
        <Strip audit={before} title="Earlier" />
        <Strip audit={after} title="Later" />
      </div>
      <section aria-labelledby="changes-title" className="mt-14 rounded-panel bg-white p-5 sm:p-8">
        <h2 id="changes-title" className={cx(sectionTitle, 'mb-5')}>
          What changed
        </h2>
        <div className="overflow-x-auto" tabIndex={0} role="region" aria-label="Changes per 100 conversations">
          <table className="w-full border-collapse text-left text-body tabular-nums">
            <caption className="sr-only">Friction per 100 conversations, earlier and later</caption>
            <thead>
              <tr className="border-b border-line text-ui">
                <th scope="col" className="py-3 pr-4 font-semibold">
                  Pattern
                </th>
                <th scope="col" className="py-3 pr-4 text-right font-semibold">
                  Earlier
                </th>
                <th scope="col" className="py-3 pr-4 text-right font-semibold">
                  Later
                </th>
                <th scope="col" className="py-3 font-semibold">
                  Change
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id} className="border-b border-line-light">
                  <th scope="row" className="py-3 pr-4 font-normal">
                    <span className="flex items-center gap-2.5">
                      <Glyph name={r.type.glyph} color={typeColor(r.type)} size={12} />
                      {r.type.label}
                    </span>
                  </th>
                  <td className="py-3 pr-4 text-right">{r.before}</td>
                  <td className="py-3 pr-4 text-right">{r.after}</td>
                  <td className="py-3 font-semibold">{r.words}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
