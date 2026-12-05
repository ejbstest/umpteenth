import { useEffect, useMemo, useRef, useState } from 'react';
import { NotesSignup } from '../components/NotesSignup';
import { CARD_SIZES, cardHeadline, ShareCard, wrappedTag, wrappedYear, wrappedYears, type CardSize, type CardStyle, type CardTheme, type HeadlineChoice } from '../components/ShareCard';
import { download } from '../lib/actions';
import { cardPng, copyPng } from '../lib/cardImage';
import { DEMO_MAX_MESSAGES } from '../lib/demo';
import { signatureTicks } from '../lib/signature';
import { btn, cx, sectionTitle } from '../lib/ui';
import { useAudit } from '../store/audit';
import { DEFAULTS, useSettings } from '../store/settings';
import { useToast } from '../store/toast';
import { NoAudit } from './NoAudit';

function Choice<T extends string>({ legend, name, value, options, onChange }: { legend: string; name: string; value: T; options: { id: T; label: string }[]; onChange: (v: T) => void }) {
  return (
    <fieldset className="m-0 min-w-0 border-0 p-0">
      <legend className="mb-2 p-0 text-ui font-semibold">{legend}</legend>
      <div className="flex flex-col">
        {options.map((o) => (
          <label key={o.id} className="flex min-h-11 cursor-pointer items-center gap-3 border-b border-line text-body">
            <input type="radio" name={name} value={o.id} checked={value === o.id} onChange={() => onChange(o.id)} className="h-5 w-5 accent-voice" />
            {o.label}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

export function Share() {
  const { report, demo, summary, phase, setFilters, analyze } = useAudit();
  const { shareUrl, update } = useSettings();
  const [style, setStyle] = useState<CardStyle>('wrapped');
  const [size, setSize] = useState<CardSize>('portrait');
  const [theme, setTheme] = useState<CardTheme>('ink');
  const [headline, setHeadline] = useState<HeadlineChoice>('count');
  const [fontsReady, setFontsReady] = useState(false);
  const [busy, setBusy] = useState<'download' | 'copy'>();
  const toast = useToast((t) => t.show);
  const svg = useRef<SVGSVGElement>(null);
  useEffect(() => {
    void document.fonts.ready.then(() => setFontsReady(true));
  }, []);
  const ticks = useMemo(() => (report ? signatureTicks(report, demo ? { maxMessages: DEMO_MAX_MESSAGES } : {}) : []), [report, demo]);
  if (!report) return <NoAudit />;
  const url = shareUrl.trim() || DEFAULTS.shareUrl;
  const { width, height } = CARD_SIZES[size];
  const fileName = style === 'wrapped' ? `umpteenth-${[...new Set(wrappedYears(report))].join('-')}-ai-wrapped-${width}x${height}.png` : `umpteenth-card-${width}x${height}.png`;
  const render = () => {
    if (!svg.current) throw new Error('The card is not on the page yet.');
    return cardPng(svg.current, width, height);
  };
  const save = async () => {
    setBusy('download');
    try {
      download(fileName, await render());
      toast(`Card downloaded, ${width} × ${height}`);
    } catch (e) {
      toast((e as Error).message);
    } finally {
      setBusy(undefined);
    }
  };
  const copy = async () => {
    setBusy('copy');
    try {
      const outcome = await copyPng(render);
      if (outcome === 'copied') toast('Card copied as an image');
      else {
        download(fileName, await render());
        toast(outcome === 'unsupported' ? 'This browser cannot copy images, so the card was downloaded instead' : 'The card could not be copied, so it was downloaded instead');
      }
    } catch (e) {
      toast((e as Error).message);
    } finally {
      setBusy(undefined);
    }
  };
  return (
    <div className="pt-12 sm:pt-16">
      <h1 className="m-0 font-display font-normal text-section">Make a share card</h1>
      <p className="m-0 mt-2 max-w-lead text-lead text-slate">The card shows counts, pattern names, a month, an hour and your Signature. None of your messages or conversation titles are on it.</p>
      <div className="mt-10 flex flex-wrap items-start gap-14">
        <form className="flex min-w-0 flex-1 basis-80 flex-col gap-8" onSubmit={(e) => e.preventDefault()}>
          <Choice
            legend="Card"
            name="style"
            value={style}
            onChange={setStyle}
            options={[
              { id: 'wrapped', label: `${wrappedTag(report)}: your year in numbers` },
              { id: 'signature', label: 'Signature: one pattern and your timeline' },
            ]}
          />
          {style === 'wrapped' && !demo && summary && wrappedYears(report)[0] !== wrappedYears(report)[1] && (
            <div className="rounded-panel border border-line bg-white p-4">
              <p className="m-0 text-ui">
                Your audit covers {wrappedYears(report)[0]} to {wrappedYears(report)[1]}, so the card counts all of it.
              </p>
              <button
                type="button"
                className={cx(btn.secondary, 'mt-3')}
                disabled={phase === 'analyzing'}
                onClick={async () => {
                  setFilters({ from: `${wrappedYear(report)}-01-01`, to: undefined });
                  await analyze();
                }}
              >
                {phase === 'analyzing' ? 'Counting…' : `Make it ${wrappedYear(report)} only`}
              </button>
            </div>
          )}
          <Choice legend="Size" name="size" value={size} onChange={setSize} options={(Object.keys(CARD_SIZES) as CardSize[]).map((id) => ({ id, label: CARD_SIZES[id].label }))} />
          <Choice
            legend="Theme"
            name="theme"
            value={theme}
            onChange={setTheme}
            options={[
              { id: 'ink', label: 'Ink' },
              { id: 'mist', label: 'Mist' },
            ]}
          />
          {style === 'signature' && <Choice legend="Headline" name="headline" value={headline} onChange={setHeadline} options={(['count', 'conversations', 'signal'] as HeadlineChoice[]).map((id) => ({ id, label: cardHeadline(id, report) }))} />}
          <div>
            <label htmlFor="share-url" className="block text-ui font-semibold">
              Web address printed on the card
            </label>
            <p id="share-url-hint" className="m-0 mt-1 text-small text-slate">
              Leave it blank to print umpteenth.app.
            </p>
            <input
              id="share-url"
              aria-describedby="share-url-hint"
              value={shareUrl === DEFAULTS.shareUrl ? '' : shareUrl}
              onChange={(e) => update({ shareUrl: e.target.value })}
              className="mt-2 min-h-11 w-full rounded-code border border-line bg-white px-3 text-base"
            />
          </div>
          <div>
            <div className="flex flex-wrap gap-2.5">
                <button type="button" className={btn.primary} disabled={!!busy || !fontsReady} onClick={save}>
                {busy === 'download' ? 'Saving…' : 'Download image'}
              </button>
              <button type="button" className={btn.secondary} disabled={!!busy || !fontsReady} onClick={copy}>
                {busy === 'copy' ? 'Copying…' : 'Copy image'}
              </button>
            </div>
            <p className="m-0 mt-3 text-small text-slate">A PNG of {width} × {height} pixels, made in this browser.</p>
          </div>
        </form>
        <section aria-labelledby="preview-title" className="min-w-0 flex-2 basis-130">
          <h2 id="preview-title" className={`${sectionTitle} sr-only`}>
            Preview
          </h2>
          <div className="rounded-panel bg-white p-4 sm:p-6" data-testid="card-preview">
            <ShareCard ref={svg} report={report} ticks={ticks} size={size} theme={theme} headline={headline} style={style} url={url} fontsReady={fontsReady} />
          </div>
        </section>
      </div>
      <div className="mt-14 max-w-prose">
        <NotesSignup source="share" />
      </div>
    </div>
  );
}
