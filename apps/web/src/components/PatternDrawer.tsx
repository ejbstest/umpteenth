import type { AuditReport, FrictionSummary } from '@afterword/analyze';
import type { FixLine, ReplayEstimate } from '@afterword/fixes';
import { useEffect, useRef } from 'react';
import { copyText } from '../lib/actions';
import { monthShort, num } from '../lib/format';
import { Glyph } from '../lib/glyphs';
import { typeColor } from '../lib/types';
import { btn, sectionTitle } from '../lib/ui';
import { useToast } from '../store/toast';
import { MonthBars, Quote } from './PatternList';

/**
 * Everything behind one pattern. A modal dialog: a drawer on the right on wide screens, a full
 * sheet on narrow ones. Escape closes it; focus returns to the button that opened it.
 */
export function PatternDrawer({ t, report, rule, replay, onClose }: { t: FrictionSummary; report: AuditReport; rule?: FixLine; replay?: ReplayEstimate; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const toast = useToast((s) => s.show);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    d.showModal();
    const cancel = (e: Event) => {
      e.preventDefault();
      onClose();
    };
    d.addEventListener('cancel', cancel);
    return () => d.removeEventListener('cancel', cancel);
  }, [onClose]);
  const months = report.range.months;
  const titleId = `drawer-${t.id}`;
  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      className="m-0 ml-auto h-dvh max-h-none w-full max-w-none overflow-y-auto border-0 bg-mist p-0 text-ink backdrop:bg-ink/40 md:max-w-drawer"
      onClick={(e) => e.target === ref.current && onClose()}
    >
      <div className="flex min-h-full flex-col gap-8 px-4 pb-12 pt-6 sm:px-8">
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-center gap-3">
            <Glyph name={t.glyph} color={typeColor(t)} size={18} />
            <h2 id={titleId} className={sectionTitle}>
              {t.label}
            </h2>
          </div>
          <button type="button" className={btn.secondary} onClick={onClose}>
            Close
          </button>
        </div>

        <dl className="m-0 grid grid-cols-2 gap-x-6 gap-y-4 border-y border-line py-5">
          {[
            ['Times', t.count],
            ['Conversations', t.conversations],
            ['After the first message', t.followUps],
            ['Extra turns, estimated', t.extraTurns],
          ].map(([k, v]) => (
            <div key={k}>
              <dt className="text-small text-slate">{k}</dt>
              <dd className="m-0 font-display text-count tabular-nums">{num(v as number)}</dd>
            </div>
          ))}
        </dl>

        <section aria-labelledby={`${titleId}-months`}>
          <h3 id={`${titleId}-months`} className="m-0 mb-1 text-title font-semibold">
            By month
          </h3>
          <p className="m-0 mb-4 text-ui text-slate">{t.trend.text}</p>
          <MonthBars t={t} months={months} height={72} gap="gap-1" />
          <div aria-hidden="true" className="mt-2 flex justify-between text-small text-slate">
            <span>{months[0] ? monthShort(months[0]) : ''}</span>
            <span>{months.at(-1) ? monthShort(months.at(-1)!) : ''}</span>
          </div>
          <table className="sr-only">
            <caption>{t.label} by month</caption>
            <tbody>
              {months.map((m) => (
                <tr key={m}>
                  <th scope="row">{monthShort(m)}</th>
                  <td>{t.perMonth[m] ?? 0}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>

        {t.topPhrases.length > 0 && (
          <section aria-labelledby={`${titleId}-phrases`}>
            <h3 id={`${titleId}-phrases`} className="m-0 mb-3 text-title font-semibold">
              Words you used most
            </h3>
            <ul className="m-0 list-none border-t border-line p-0">
              {t.topPhrases.map((p) => (
                <li key={p.phrase} className="flex justify-between gap-4 border-b border-line py-2.5 text-body">
                  <span className="italic">{p.phrase}</span>
                  <span className="tabular-nums text-slate">{num(p.count)}</span>
                </li>
              ))}
            </ul>
          </section>
        )}

        {t.examples.length > 0 && (
          <section aria-labelledby={`${titleId}-quotes`}>
            <h3 id={`${titleId}-quotes`} className="m-0 mb-3 text-title font-semibold">
              In your own words
            </h3>
            <ul className="m-0 flex list-none flex-col gap-3 p-0">
              {t.examples.map((e) => (
                <Quote key={e.messageId} t={t} text={e.text} at={e.at} project={e.project ?? e.title} />
              ))}
            </ul>
          </section>
        )}

        {rule && (
          <section aria-labelledby={`${titleId}-fix`} className="rounded-panel bg-white p-6">
            <h3 id={`${titleId}-fix`} className="m-0 mb-3 text-title font-semibold">
              The fix
            </h3>
            <p className="m-0 text-body">{rule.text}</p>
            <p className="m-0 mt-1.5 text-small text-slate">{rule.basis}</p>
            {replay && (
              <p className="m-0 mt-3 border-t border-line-light pt-3 text-small">
                <span className="font-semibold">Replay check, a heuristic estimate:</span> {replay.text}
              </p>
            )}
            <button
              type="button"
              className={`${btn.accent} mt-4`}
              onClick={async () => {
                await copyText(rule.text);
                toast('Rule copied');
              }}
            >
              Copy rule
            </button>
          </section>
        )}
        <p className="m-0 text-small text-slate">Extra turns are an estimate: each follow-up is counted as one more request and reply.</p>
      </div>
    </dialog>
  );
}
