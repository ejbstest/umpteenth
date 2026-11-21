import type { AuditReport, FrictionSummary } from '@umpteenth/analyze';
import { useId, useRef, useState } from 'react';
import { num, when } from '../lib/format';
import { Glyph } from '../lib/glyphs';
import { typeColor } from '../lib/types';
import { btn, cx } from '../lib/ui';
import { PatternDrawer } from './PatternDrawer';
import type { FixLine, ReplayEstimate } from '@umpteenth/fixes';

export function MonthBars({ t, months, height = 32, gap = 'gap-0.75' }: { t: FrictionSummary; months: string[]; height?: number; gap?: string }) {
  const values = months.map((m) => t.perMonth[m] ?? 0);
  const max = Math.max(1, ...values);
  return (
    <span aria-hidden="true" className={cx('flex items-end', gap)} style={{ height }}>
      {values.map((v, i) => (
        <span key={months[i]} className="min-w-0 flex-1 rounded-tick" style={{ height: Math.max(3, Math.round((v / max) * height)), background: typeColor(t) }} />
      ))}
    </span>
  );
}

export function Quote({ t, text, at, project }: { t: FrictionSummary; text: string; at?: string; project?: string }) {
  return (
    <li className="border-l-3 py-0.5 pl-4" style={{ borderColor: typeColor(t) }}>
      <span className="text-body italic">“{text}”</span>
      {(at || project) && <span className="mt-1 block text-small text-slate">{when(at, project)}</span>}
    </li>
  );
}

function Row({ t, report, open, onToggle, rule, replay }: { t: FrictionSummary; report: AuditReport; open: boolean; onToggle: () => void; rule?: FixLine; replay?: ReplayEstimate }) {
  const panelId = useId();
  const [drawer, setDrawer] = useState(false);
  const opener = useRef<HTMLButtonElement>(null);
  const months = report.range.months.slice(-10);
  return (
    <li className="border-b border-line">
      <button
        type="button"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={onToggle}
        className="grid w-full min-h-18 grid-pattern-row-sm items-center gap-4 border-0 bg-transparent px-1 py-3.5 text-left text-ink sm:grid-pattern-row"
      >
        <Glyph name={t.glyph} color={typeColor(t)} size={16} />
        <span className="flex min-w-0 flex-col gap-0.5">
          <span className="text-title font-semibold">{t.label}</span>
          <span className="text-ui text-slate">{t.trend.text}</span>
        </span>
        <span className="text-right font-display text-count tabular-nums">{num(t.count)}</span>
        <span className="hidden sm:block">
          <MonthBars t={t} months={months} />
        </span>
      </button>
      {open && (
        <div id={panelId} className="pb-5.5 pl-10.5 pr-1">
          {t.examples.length > 0 ? (
            <>
              <p className="m-0 mb-3 text-ui text-slate">How you asked, in your own words:</p>
              <ul className="m-0 flex list-none flex-col gap-2.5 p-0">
                {t.examples.slice(0, 3).map((e) => (
                  <Quote key={e.messageId} t={t} text={e.text} at={e.at} project={e.project} />
                ))}
              </ul>
            </>
          ) : (
            <p className="m-0 text-ui text-slate">These are counted from regenerated replies and edited messages, so there are no quotes to show.</p>
          )}
          <button ref={opener} type="button" className={cx(btn.link, 'mt-2')} onClick={() => setDrawer(true)}>
            See all {num(t.count)} with details
          </button>
          {drawer && (
            <PatternDrawer
              t={t}
              report={report}
              rule={rule}
              {...(replay ? { replay } : {})}
              onClose={() => {
                setDrawer(false);
                requestAnimationFrame(() => opener.current?.focus());
              }}
            />
          )}
        </div>
      )}
    </li>
  );
}

/** "What keeps happening": one row per friction type that came up, strongest first. */
export function PatternList({ report, rules, replay = [] }: { report: AuditReport; rules: FixLine[]; replay?: ReplayEstimate[] }) {
  const types = report.types.filter((t) => t.count > 0);
  const [open, setOpen] = useState<string | undefined>(types[0]?.id);
  if (types.length === 0) {
    return <p className="border-t border-line pt-5 text-body text-slate">No friction pattern came up three or more times. Your conversations ran smoothly, or there are too few to see a pattern yet.</p>;
  }
  return (
    <ul className="m-0 list-none border-t border-line p-0">
      {types.map((t) => (
        <Row key={t.id} t={t} report={report} open={open === t.id} onToggle={() => setOpen(open === t.id ? undefined : t.id)} rule={rules.find((r) => r.id === `rule.${t.id}`)} replay={replay.find((r) => r.ruleId === `rule.${t.id}`)} />
      ))}
    </ul>
  );
}
