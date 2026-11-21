import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { day, num } from '../lib/format';
import { barHeight, layoutSignature, monthLabels, type SigTick } from '../lib/signature';
import { typeColor } from '../lib/types';
import { cx } from '../lib/ui';

interface Props {
  ticks: SigTick[];
  /** The chart's accessible name: what it shows, in words. */
  summary: string;
  height?: number;
  minBar?: number;
  maxBar?: number;
  /** Draw left to right once (after an audit runs). */
  draw?: boolean;
  onDrawn?: () => void;
  interactive?: boolean;
  /** Narrowest slot per conversation before the strip scrolls. */
  minSlot?: number;
}

function useWidth(ref: React.RefObject<HTMLElement | null>): number {
  const [w, setW] = useState(0);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    setW(el.clientWidth);
    const ro = new ResizeObserver(() => setW(el.clientWidth));
    ro.observe(el);
    return () => ro.disconnect();
  }, [ref]);
  return w;
}

function tickText(t: SigTick, i: number, n: number): string {
  const parts = [`${t.title}`, t.at ? day(t.at) : 'undated', `${num(Math.round(t.messages))} messages`];
  const friction = t.events.length ? t.events.map((e) => (e.count > 1 ? `${e.label}, ${e.count} times` : e.label)).join('; ') : 'no friction';
  return `Conversation ${num(i + 1)} of ${num(n)}: ${parts.join(', ')}. ${friction}.`;
}

export function Signature({ ticks, summary, height = 168, minBar = 22, maxBar = 150, draw = false, onDrawn, interactive = true, minSlot }: Props) {
  const outer = useRef<HTMLDivElement>(null);
  const width = useWidth(outer);
  const [narrow, setNarrow] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia('(max-width: 639px)');
    const set = () => setNarrow(mq.matches);
    set();
    mq.addEventListener('change', set);
    return () => mq.removeEventListener('change', set);
  }, []);
  const layout = layoutSignature(ticks.length, width || 1, minSlot ?? (narrow ? 3 : 2));
  const labels = monthLabels(ticks, layout);
  const [active, setActive] = useState<number | undefined>();
  const [focused, setFocused] = useState(false);
  const tipId = useId();
  const showTip = interactive && active !== undefined && (focused || active !== undefined);
  const activeTick = active !== undefined ? ticks[active] : undefined;

  const pick = (clientX: number, el: HTMLElement) => {
    const rect = el.getBoundingClientRect();
    const i = Math.floor((clientX - rect.left) / layout.slot);
    setActive(Math.max(0, Math.min(ticks.length - 1, i)));
  };

  const chart = (
    <div className="relative" style={{ width: layout.scrolls ? layout.width : '100%' }}>
      <div role="img" aria-label={summary} className="border-b border-line pt-3">
        {width > 0 && (
          <svg
            width={layout.width}
            height={height}
            viewBox={`0 0 ${layout.width} ${height}`}
            aria-hidden="true"
            focusable="false"
            className={cx('block', draw && 'animate-signature')}
            onAnimationEnd={onDrawn}
          >
            {ticks.map((t, i) => {
              const h = barHeight(t.weight, minBar, maxBar);
              const w = layout.barWidth(!!t.type);
              return <rect key={t.id} x={layout.x(i)} y={height - h} width={w} height={h} rx={w >= 2 ? 1 : 0} fill={t.type ? typeColor(t.type) : 'var(--color-tick)'} />;
            })}
            {activeTick && (
              <rect
                x={layout.x(active!) - 1}
                y={height - barHeight(activeTick.weight, minBar, maxBar) - 1}
                width={layout.barWidth(!!activeTick.type) + 2}
                height={barHeight(activeTick.weight, minBar, maxBar) + 1}
                fill="none"
                stroke="var(--color-ink)"
                strokeWidth="1"
              />
            )}
          </svg>
        )}
      </div>
      {interactive && ticks.length > 0 && (
        <input
          type="range"
          min={0}
          max={ticks.length - 1}
          step={1}
          value={active ?? 0}
          aria-label="Explore conversations one at a time"
          aria-valuetext={activeTick ? tickText(activeTick, active!, ticks.length) : tickText(ticks[0]!, 0, ticks.length)}
          aria-describedby={showTip ? tipId : undefined}
          onChange={(e) => setActive(Number(e.target.value))}
          onFocus={() => {
            setFocused(true);
            setActive((a) => a ?? 0);
          }}
          onBlur={() => {
            setFocused(false);
            setActive(undefined);
          }}
          onPointerMove={(e) => pick(e.clientX, e.currentTarget)}
          onPointerLeave={() => !focused && setActive(undefined)}
          className="peer absolute inset-x-0 top-0 m-0 w-full cursor-crosshair appearance-none opacity-0"
          style={{ height: height + 12 }}
        />
      )}
      {interactive && <div className="pointer-events-none absolute inset-x-0 top-0 rounded-code peer-focus-visible:outline-3 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-voice" style={{ height: height + 12 }} />}
      {showTip && activeTick && (
        <div
          id={tipId}
          role="tooltip"
          className="pointer-events-none absolute z-10 w-64 tooltip-width rounded-code bg-ink px-3 py-2 text-small text-mist"
          style={{ left: Math.min(Math.max(0, layout.x(active!) - 128), Math.max(0, layout.width - 256)), top: -8, transform: 'translateY(-100%)' }}
        >
          <span className="block font-semibold">{activeTick.title}</span>
          <span className="block">
            {activeTick.at ? day(activeTick.at) : 'Undated'}, {num(Math.round(activeTick.messages))} messages
          </span>
          {activeTick.events.length ? (
            activeTick.events.map((e) => (
              <span key={e.label} className="block">
                {e.label}
                {e.count > 1 ? `, ${e.count} times` : ''}
              </span>
            ))
          ) : (
            <span className="block">No friction</span>
          )}
        </div>
      )}
      <div aria-hidden="true" className="relative h-8 text-small text-slate">
        {labels.map((l, i) => (
          <span key={l.key} className="absolute top-2.5" style={i === labels.length - 1 && layout.width - l.x < 40 ? { right: 0 } : { left: l.x }}>
            {l.label}
          </span>
        ))}
      </div>
    </div>
  );

  return (
    <div ref={outer} className="relative">
      {layout.scrolls ? (
        <>
          <div tabIndex={0} role="region" aria-label="Signature, scrolls sideways" className="no-scrollbar fade-right overflow-x-auto overflow-y-visible pt-24 -mt-24">
            {chart}
          </div>
          <p className="mt-1 text-small text-slate">Scroll to see all months</p>
        </>
      ) : (
        chart
      )}
    </div>
  );
}
