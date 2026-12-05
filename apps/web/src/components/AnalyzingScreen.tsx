import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router';
import { num } from '../lib/format';
import { signatureTicks } from '../lib/signature';
import { typeColor } from '../lib/types';
import { btn, cx } from '../lib/ui';
import { useAudit } from '../store/audit';
import { fitTicks } from './ShareCard';
import { NotesSignup } from './NotesSignup';

/**
 * The audit, shown step by step. Every step names work the app really does; each is held on screen
 * for a moment so people can follow it (and see the newsletter sign-up), even when the worker
 * finishes sooner. The Signature at the top is drawn from the real report once it exists.
 */

const STEP_MS = 1400;
const BARS = 240;

export function AnalyzingScreen({ total, waiting, onDone }: { total: number; waiting: boolean; onDone: () => void }) {
  const { phase, report, analyzeStep } = useAudit();
  const ready = phase === 'ready' && !!report;
  const [elapsed, setElapsed] = useState(0);
  const done = useRef(false);
  const reduce = useMemo(() => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false, []);

  useEffect(() => {
    const start = performance.now();
    const id = window.setInterval(() => setElapsed(performance.now() - start), 80);
    return () => window.clearInterval(id);
  }, []);

  const steps = [
    `Reading your ${num(total)} conversations`,
    'Checking every message you sent against 10 friction patterns',
    'Measuring trends, repeated phrasings and your voice',
    'Writing your custom instructions, rules and skills',
    'Drawing your Signature',
  ];
  // A step is done when its time has passed; the pattern check also waits for the real analysis.
  const doneAt = (i: number) => elapsed >= (i + 1) * STEP_MS && (i < 1 || ready);
  const current = steps.findIndex((_, i) => !doneAt(i));
  const finished = current === -1;

  const onDoneRef = useRef(onDone);
  onDoneRef.current = onDone;
  useEffect(() => {
    if (!finished || done.current) return;
    done.current = true;
    window.setTimeout(() => onDoneRef.current(), reduce ? 0 : 450);
  }, [finished, reduce]);

  // Counts up to the real number of conversations checked, never past it.
  const checkWindow = Math.min(1, Math.max(0, (elapsed - STEP_MS) / STEP_MS));
  const real = ready ? total : (analyzeStep?.done ?? 0);
  const checked = Math.min(real, Math.round(total * checkWindow));

  // The strip: grey lines while reading, then the real Signature, left to right.
  const ticks = useMemo(() => (report ? fitTicks(signatureTicks(report), BARS * 4) : []), [report]);
  const greys = useMemo(() => {
    let s = 11;
    return Array.from({ length: BARS }, () => {
      s = (Math.imul(s, 1103515245) + 12345) >>> 0;
      return 22 + Math.pow(s / 4294967296, 1.6) * 128;
    });
  }, []);
  const greyShown = Math.round(BARS * Math.min(1, elapsed / (2 * STEP_MS)));
  const colorFrom = 3 * STEP_MS;
  const colorShare = ready ? Math.min(1, Math.max(0, (elapsed - colorFrom) / (2 * STEP_MS))) : 0;

  return (
    <section className="pt-12 sm:pt-18" aria-labelledby="analyzing-title">
      <h1 id="analyzing-title" className="m-0 font-display font-normal text-section">
        {finished ? 'Your audit is ready' : `Auditing ${num(total)} conversations`}
      </h1>
      <p className="m-0 mt-2 text-body text-slate">All of it in this browser. Nothing is uploaded.</p>

      <svg aria-hidden="true" viewBox="0 0 960 168" preserveAspectRatio="none" className="mt-8 block h-42 w-full border-b border-line">
        {ticks.length > 0 && colorShare > 0
          ? ticks.slice(0, Math.max(1, Math.round(ticks.length * colorShare))).map((t, i) => {
              const h = 22 + t.weight * 140;
              return (
                <rect key={t.id} x={(i * 960) / ticks.length} y={168 - h} width={Math.max(1.5, 960 / ticks.length - 1)} height={h} rx={1} fill={t.type ? typeColor(t.type) : 'var(--color-tick)'} />
              );
            })
          : greys.slice(0, greyShown).map((h, i) => <rect key={i} x={i * 4} y={168 - h} width={3} height={h} rx={1} fill="var(--color-tick)" className={reduce ? undefined : 'animate-pulse'} />)}
      </svg>

      <div className="mt-8 flex flex-wrap items-start gap-x-14 gap-y-10">
        <div className="min-w-0 flex-1 basis-96">
          <ol className="m-0 flex list-none flex-col gap-3 p-0" aria-label="Audit steps">
            {steps.map((label, i) => {
              const isDone = doneAt(i);
              const isNow = i === current;
              return (
                <li key={label} className={cx('flex items-start gap-3 text-body', !isDone && !isNow && 'text-slate opacity-60')}>
                  <span aria-hidden="true" className="mt-0.5 inline-flex h-6 w-6 shrink-0 items-center justify-center">
                    {isDone ? (
                      <svg width="20" height="20" viewBox="0 0 20 20">
                        <circle cx="10" cy="10" r="9" fill="var(--color-length)" />
                        <path d="M6 10.5l2.5 2.5L14 7.5" fill="none" stroke="white" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
                      </svg>
                    ) : isNow ? (
                      <svg width="20" height="20" viewBox="0 0 20 20" className={reduce ? undefined : 'animate-spin'}>
                        <circle cx="10" cy="10" r="8" fill="none" stroke="var(--color-line-light)" strokeWidth="3" />
                        <path d="M10 2a8 8 0 0 1 8 8" fill="none" stroke="var(--color-voice)" strokeWidth="3" strokeLinecap="round" />
                      </svg>
                    ) : (
                      <svg width="20" height="20" viewBox="0 0 20 20">
                        <circle cx="10" cy="10" r="8" fill="none" stroke="var(--color-line)" strokeWidth="2" />
                      </svg>
                    )}
                  </span>
                  <span>
                    <span className={cx(isNow && 'font-semibold')}>{label}</span>
                    {i === 1 && (isNow || isDone) && (
                      <span className="block text-small tabular-nums text-slate">
                        {num(isDone ? total : checked)} of {num(total)} checked
                      </span>
                    )}
                  </span>
                </li>
              );
            })}
          </ol>
          <p className="sr-only" role="status" aria-live="polite">
            {finished ? 'Your audit is ready.' : steps[current]}
          </p>

          {waiting && (
            <div className="mt-6 flex flex-wrap items-center gap-3">
              <Link to="/report" className={btn.primary}>
                See your report
              </Link>
              <span className="text-ui text-slate">Finish signing up first if you like; your report will wait.</span>
            </div>
          )}
        </div>
        <div className="min-w-0 flex-1 basis-96">
          <NotesSignup source="loading" variant="loading" />
        </div>
      </div>
    </section>
  );
}
