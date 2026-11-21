import { useEffect, useMemo, useState } from 'react';
import { Signature } from '../components/Signature';
import { demoReport, DEMO_MAX_MESSAGES } from '../lib/demo';
import { Glyph } from '../lib/glyphs';
import { signatureSummary, signatureTicks } from '../lib/signature';
import { typeColor } from '../lib/types';

/**
 * The repository's social preview, 1280 × 640, drawn from the sample report (synthetic data).
 * Captured by e2e/record-social.ts; not linked from the app.
 */
export function Social() {
  const report = useMemo(() => demoReport(), []);
  const ticks = useMemo(() => signatureTicks(report, { maxMessages: DEMO_MAX_MESSAGES }), [report]);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    void document.fonts.ready.then(() => setReady(true));
  }, []);
  const legend = report.types.filter((t) => report.headlineTypes.includes(t.id));
  return (
    <div data-ready={ready ? 'true' : 'false'} className="social-frame flex flex-col bg-mist px-18 py-14 text-ink">
      <p className="m-0 font-display text-logo">Afterword</p>
      <h1 className="m-0 mt-8 max-w-social-headline font-display text-display font-normal">See where you keep correcting AI. Then stop.</h1>
      <div className="mt-auto">
        <Signature ticks={ticks} summary={signatureSummary(report, 'February to November 2026')} height={150} maxBar={140} minSlot={1} interactive={false} />
        <div className="mt-5 flex items-center justify-between gap-6">
          <ul className="m-0 flex list-none gap-6 p-0 text-ui">
            {legend.map((t) => (
              <li key={t.id} className="flex items-center gap-2">
                <Glyph name={t.glyph} color={typeColor(t)} size={12} />
                {t.short}
              </li>
            ))}
          </ul>
          <p className="m-0 text-ui text-slate">Open source. Runs in your browser; nothing is uploaded.</p>
        </div>
      </div>
    </div>
  );
}
