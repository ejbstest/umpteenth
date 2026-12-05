import { useEffect, useMemo } from 'react';
import { Link, useLocation, useNavigate } from 'react-router';
import { DropZone } from '../components/DropZone';
import { NotesSignup } from '../components/NotesSignup';
import { showNotes } from '../components/Shell';
import { Signature } from '../components/Signature';
import { DEMO_MAX_MESSAGES, demoReport } from '../lib/demo';
import { signatureSummary, signatureTicks } from '../lib/signature';
import { btn, cx, sectionTitle } from '../lib/ui';
import { useAudit } from '../store/audit';

const OUTPUTS: [string, string][] = [
  ['Custom instructions', 'For ChatGPT and Claude, sized to fit each product’s limit.'],
  ['CLAUDE.md and AGENTS.md', 'Rules for coding agents, from your coding conversations.'],
  ['Memory', '“Remember that…” lines you review before you keep them.'],
  ['Skills', 'A SKILL.md folder for each workflow you repeat.'],
  ['Voice guide', 'How you write, measured from your own messages.'],
  ['Handoff', 'A template for moving a long session to another tool.'],
];

export function Landing() {
  const navigate = useNavigate();
  const { parse, loadDemo } = useAudit();
  const sample = useMemo(() => demoReport(), []);
  const ticks = useMemo(() => signatureTicks(sample, { maxMessages: DEMO_MAX_MESSAGES }), [sample]);
  const { hash, key } = useLocation();
  useEffect(() => {
    if (hash === '#notes') requestAnimationFrame(showNotes);
  }, [hash, key]);
  return (
    <>
      <section className="pb-10 pt-12 sm:pt-18">
        <h1 className="m-0 max-w-headline font-display text-display-sm font-normal sm:text-display">See where you keep correcting your AI.</h1>
        <p className="m-0 mt-6 max-w-lead text-lead text-slate">
          Drop in your ChatGPT, Claude, Perplexity or Claude Code history. Umpteenth finds the requests you repeat, then writes the instructions, memory and skills that stop them. Your files never leave this browser.
        </p>
      </section>

      <DropZone
        onFiles={(files) => {
          void parse(files);
          navigate('/import');
        }}
      />

      <div id="notes" className="mt-10 max-w-prose scroll-mt-6">
        <NotesSignup source="landing" />
      </div>

      <section aria-labelledby="sample-title" className="pt-16">
        <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-2">
          <h2 id="sample-title" className="m-0 text-ui font-semibold text-slate">
            A sample signature: one line per conversation, colored where friction happened
          </h2>
          <button
            type="button"
            className={cx(btn.link, '-my-3.5')}
            onClick={() => {
              loadDemo();
              navigate('/report');
            }}
          >
            See the sample report
          </button>
        </div>
        <div className="mt-3.5">
          <Signature ticks={ticks} summary={`Sample data. ${signatureSummary(sample, 'February to November 2026')}`} />
        </div>
      </section>

      <div className="flex flex-wrap gap-14 pt-16">
        <section aria-labelledby="outputs-title" className="min-w-0 flex-1 basis-130">
          <h2 id="outputs-title" className={cx(sectionTitle, 'mb-5')}>
            What it writes for you
          </h2>
          <ul className="m-0 list-none border-t border-line p-0">
            {OUTPUTS.map(([title, text]) => (
              <li key={title} className="flex flex-col gap-0.5 border-b border-line py-3.5">
                <span className="text-title font-semibold">{title}</span>
                <span className="text-ui text-slate">{text}</span>
              </li>
            ))}
          </ul>
        </section>
        <section aria-labelledby="private-title" className="min-w-0 flex-1 basis-110">
          <h2 id="private-title" className={cx(sectionTitle, 'mb-5')}>
            It stays on your computer
          </h2>
          <p className="m-0 text-body">Umpteenth reads your export in this browser tab. There is no account and no server: nothing you import is uploaded.</p>
          <p className="m-0 mt-4 text-body">Text leaves only if you choose to have an AI provider polish the wording, with your own key, and you see exactly what will be sent first. The newsletter sign-up sends your email address and nothing else.</p>
          <Link to="/privacy" className={cx(btn.secondary, 'mt-6')}>
            Check it yourself
          </Link>
        </section>
      </div>
    </>
  );
}
