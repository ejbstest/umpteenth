import type { AuditReport } from '@afterword/analyze';
import { buildInstructions, orList, skillZip, type FixLine, type Fixes, type InstructionTarget } from '@afterword/fixes';
import { lazy, Suspense, useMemo, useState } from 'react';

// The dialogs that talk to AI providers (and their SDKs) load only when opened.
const PolishDialog = lazy(() => import('./PolishDialog').then((m) => ({ default: m.PolishDialog })));
const CompareDialog = lazy(() => import('./CompareDialog').then((m) => ({ default: m.CompareDialog })));
import { copyText, download } from '../lib/actions';
import { countWord, num } from '../lib/format';
import { Glyph } from '../lib/glyphs';
import { typeColor } from '../lib/types';
import { btn, cx, sectionTitle, tab } from '../lib/ui';
import { useSettings } from '../store/settings';
import { useToast } from '../store/toast';

type Tab = 'instructions' | 'claude' | 'agents' | 'memory' | 'skills' | 'voice' | 'handoff';
const TABS: { id: Tab; label: string }[] = [
  { id: 'instructions', label: 'Instructions' },
  { id: 'claude', label: 'CLAUDE.md' },
  { id: 'agents', label: 'AGENTS.md' },
  { id: 'memory', label: 'Memory' },
  { id: 'skills', label: 'Skills' },
  { id: 'voice', label: 'Voice guide' },
  { id: 'handoff', label: 'Handoff' },
];

const intro = 'm-0 mb-4 text-ui text-slate';
const rowRule = 'border-t border-line-light';

function aboutChars(n: number): string {
  return n >= 100 ? `About ${num(Math.round(n / 100) * 100)}` : num(n);
}

function conversationsWords(n: number): string {
  if (n >= 10 && n <= 14) return 'about a dozen';
  return num(n);
}

const TARGETS: { id: InstructionTarget; plan?: 'free' | 'paid'; label: string }[] = [
  { id: 'chatgpt', plan: 'free', label: 'ChatGPT' },
  { id: 'chatgpt', plan: 'paid', label: 'ChatGPT paid plans' },
  { id: 'claude-preferences', label: 'Claude preferences' },
  { id: 'claude-project', label: 'Claude project' },
];

function Instructions({ fixes, report, onFixes, showTargets }: { fixes: Fixes; report: AuditReport; onFixes: (f: Fixes) => void; showTargets: boolean }) {
  const toast = useToast((s) => s.show);
  const llm = useSettings((s) => s.llm);
  const [target, setTarget] = useState(0);
  const [polishing, setPolishing] = useState(false);
  const [comparing, setComparing] = useState(false);
  const t = TARGETS[target]!;
  const result = useMemo(() => buildInstructions(fixes.rules, t.id, t.plan ? { chatgptPlan: t.plan } : {}), [fixes.rules, t.id, t.plan]);
  const typeOf = (line: FixLine) => report.types.find((x) => line.evidence.types.includes(x.id));
  const n = result.lines.length;
  if (n === 0) return <p className={intro}>No pattern came up often enough to write a rule. Afterword needs at least three similar requests.</p>;
  return (
    <div>
      {showTargets && (
        <div className="mb-4 flex flex-wrap gap-2" role="group" aria-label="Where you will paste it">
          {TARGETS.map((x, i) => (
            <button key={x.label} type="button" aria-pressed={i === target} className={tab(i === target)} onClick={() => setTarget(i)}>
              {x.label}
            </button>
          ))}
        </div>
      )}
      <p className={intro}>
        {showTargets ? `Paste into ${result.info.where}. ` : 'Paste into ChatGPT custom instructions or a Claude project. '}
        <span aria-live="polite">
          {aboutChars(result.chars)} of {num(result.info.limit)} characters.
        </span>
        {result.dropped.length > 0 && ` ${countWord(result.dropped.length)} weaker ${result.dropped.length === 1 ? 'rule was' : 'rules were'} left out to fit.`}
        {showTargets && !result.info.hard && ` ${result.info.note}`}
      </p>
      <ol className="m-0 flex list-none flex-col p-0">
        {result.lines.map((line) => {
          const ty = typeOf(line);
          return (
            <li key={line.id} className={cx('grid grid-rule gap-3.5 py-4', rowRule)}>
              {ty ? <Glyph name={ty.glyph} color={typeColor(ty)} size={12} className="mt-1.5" /> : <span />}
              <div>
                <p className="m-0 text-body">{line.text}</p>
                <p className="m-0 mt-1.5 text-small text-slate">{line.basis}</p>
              </div>
            </li>
          );
        })}
      </ol>
      <div className={cx('flex flex-wrap gap-2.5 pt-4.5', rowRule)}>
        <button
          type="button"
          className={btn.accent}
          onClick={async () => {
            await copyText(result.text);
            toast(`${countWord(n)} ${n === 1 ? 'rule' : 'rules'} copied`);
          }}
        >
          Copy all {countWord(n).toLowerCase()} {n === 1 ? 'rule' : 'rules'}
        </button>
        <button
          type="button"
          className={btn.secondary}
          onClick={() => {
            download('afterword-instructions.txt', result.text);
            toast('Instructions downloaded');
          }}
        >
          Download as text
        </button>
        {llm.enabled && (
          <>
            <button type="button" className={btn.secondary} onClick={() => setPolishing(true)}>
              Polish wording
            </button>
            <button type="button" className={btn.secondary} onClick={() => setComparing(true)}>
              Try before and after
            </button>
          </>
        )}
      </div>
      <Replay fixes={fixes} report={report} shown={result.lines} />
      <Suspense fallback={null}>
        {comparing && <CompareDialog instructions={result.text} onClose={() => setComparing(false)} />}
      {polishing && (
        <PolishDialog
          lines={fixes.rules}
          examples={report.types.flatMap((x) => x.examples.map((e) => e.text))}
          onClose={() => setPolishing(false)}
          onPolished={(rules) => onFixes({ ...fixes, rules })}
        />
      )}
      </Suspense>
    </div>
  );
}

/** The replay check, labeled as the heuristic estimate it is. */
function Replay({ fixes, report, shown }: { fixes: Fixes; report: AuditReport; shown: FixLine[] }) {
  const rows = shown.flatMap((line) => {
    const r = fixes.replay.find((x) => x.ruleId === line.id);
    const ty = report.types.find((x) => line.evidence.types.includes(x.id));
    return r && ty ? [{ r, ty }] : [];
  });
  if (!rows.length) return null;
  return (
    <details className="mt-4 text-ui">
      <summary className="flex min-h-11 cursor-pointer items-center font-semibold">Replay check: what these rules might have prevented</summary>
      <p className="m-0 mb-3 text-small text-slate">
        A heuristic estimate, not a measurement. For each follow-up a rule is meant to stop, Afterword looked at the reply just before it. A reply that broke a checkable part of the rule (a word limit, em dashes, Markdown) counts as likely prevented; where the rule can’t be checked against text, the follow-up counts as possibly prevented. Assistants don’t always follow instructions.
      </p>
      <ul className="m-0 flex list-none flex-col p-0">
        {rows.map(({ r, ty }) => (
          <li key={r.ruleId} className={cx('grid grid-rule gap-3.5 py-3', rowRule)}>
            <Glyph name={ty.glyph} color={typeColor(ty)} size={12} className="mt-1.5" />
            <div>
              <p className="m-0 text-ui">
                <span className="font-semibold">{ty.short}.</span> {r.text}
              </p>
              {r.checked.length > 0 && <p className="m-0 mt-1 text-small text-slate">Looked for {orList(r.checked)} in the replies.</p>}
            </div>
          </li>
        ))}
      </ul>
    </details>
  );
}

function CodeBlock({ fixes, kind }: { fixes: Fixes; kind: 'claude' | 'agents' }) {
  const toast = useToast((s) => s.show);
  const text = kind === 'claude' ? fixes.claudeMd : fixes.agentsMd;
  const plain = text.replace(/ <!-- .*? -->/g, '');
  const lines = [...fixes.agents.working, ...fixes.agents.beforeFinish];
  const file = kind === 'claude' ? 'CLAUDE.md' : 'AGENTS.md';
  if (lines.length === 0) return <p className={intro}>Not enough coding conversations to write rules for coding agents yet. Claude Code and Codex logs, or chats about code, add to this.</p>;
  return (
    <div>
      <p className="m-0 mb-3.5 text-ui text-slate">
        For coding agents. Drawn from {conversationsWords(fixes.agents.conversations)} build conversations.
        {kind === 'agents' && ' AGENTS.md is read by Codex, Cursor and other agents.'}
      </p>
      <pre className="m-0 overflow-x-auto whitespace-pre-wrap rounded-code bg-ink p-5 text-small leading-relaxed text-mist">{plain.trim()}</pre>
      <p className="m-0 mt-3 text-small text-slate">{lines[0]!.basis}.</p>
      <details className="mt-2 text-small text-slate">
        <summary className="cursor-pointer">What each line is based on</summary>
        <ul className="m-0 mt-2 pl-5">
          {lines.map((l) => (
            <li key={l.id}>
              {l.text} {l.basis}.
            </li>
          ))}
        </ul>
      </details>
      <div className={cx('mt-4 flex flex-wrap gap-2.5 pt-4.5', rowRule)}>
        <button
          type="button"
          className={btn.accent}
          onClick={async () => {
            await copyText(plain);
            toast(`${file} block copied`);
          }}
        >
          Copy {file} block
        </button>
        <button
          type="button"
          className={btn.secondary}
          onClick={() => {
            download(file, text, 'text/markdown');
            toast(`${file} downloaded`);
          }}
        >
          Download {file}
        </button>
      </div>
    </div>
  );
}

function Memory({ fixes, onFixes }: { fixes: Fixes; onFixes: (f: Fixes) => void }) {
  const toast = useToast((s) => s.show);
  const [kept, setKept] = useState(() => new Set(fixes.memory.filter((m) => m.keep).map((m) => m.id)));
  if (fixes.memory.length === 0) return <p className={intro}>Nothing you said came up often enough to suggest remembering it.</p>;
  return (
    <div className="flex flex-col gap-1">
      <p className="m-0 mb-2.5 text-ui text-slate">Review each one. Only the ones you keep are exported.</p>
      {fixes.memory.map((m) => (
        <label key={m.id} className={cx('grid grid-check cursor-pointer gap-3 py-3', rowRule)}>
          <input
            type="checkbox"
            checked={kept.has(m.id)}
            onChange={(e) => {
              const next = new Set(kept);
              if (e.target.checked) next.add(m.id);
              else next.delete(m.id);
              setKept(next);
              // The report and zip exports read `keep`, so they export only what you kept here.
              onFixes({ ...fixes, memory: fixes.memory.map((c) => ({ ...c, keep: next.has(c.id) })) });
            }}
            className="mt-0.5 h-5 w-5 accent-voice"
          />
          <span>
            <span className="block text-body">{m.text}</span>
            <span className="mt-1 block text-small text-slate">{m.basis}</span>
          </span>
        </label>
      ))}
      <div className={cx('flex flex-wrap gap-2.5 pt-4.5', rowRule)}>
        <button
          type="button"
          className={btn.accent}
          disabled={kept.size === 0}
          onClick={async () => {
            await copyText(fixes.memory.filter((m) => kept.has(m.id)).map((m) => m.text).join('\n'));
            toast(`${countWord(kept.size)} memory ${kept.size === 1 ? 'line' : 'lines'} copied`);
          }}
        >
          Copy the {kept.size === 1 ? 'line' : 'lines'} I kept
        </button>
      </div>
    </div>
  );
}

function Skills({ fixes }: { fixes: Fixes }) {
  const toast = useToast((s) => s.show);
  if (fixes.skills.length === 0) return <p className={intro}>No request came up five or more times in the same shape, so there is no skill to suggest yet.</p>;
  return (
    <div className="flex flex-col">
      <p className="m-0 mb-2.5 text-ui text-slate">Workflows you repeat often enough to save as skills.</p>
      {fixes.skills.map((s) => (
        <div key={s.name} className={cx('flex flex-wrap items-center justify-between gap-3 py-4', rowRule)}>
          <div className="min-w-0">
            <p className="m-0 text-title font-semibold">{s.title}</p>
            <p className="m-0 mt-1 text-ui text-slate">{s.detail}</p>
          </div>
          <button
            type="button"
            className={cx(btn.secondary, 'px-4')}
            aria-label={`Download skill: ${s.title}`}
            onClick={() => {
              download(`${s.name}.zip`, skillZip(s), 'application/zip');
              toast(`Skill downloaded: ${s.title}`);
            }}
          >
            Download skill
          </button>
        </div>
      ))}
    </div>
  );
}

function Voice({ fixes }: { fixes: Fixes }) {
  const toast = useToast((s) => s.show);
  if (fixes.voice.length === 0) return <p className={intro}>Afterword needs at least ten messages you wrote yourself to describe your style.</p>;
  return (
    <div>
      <p className="m-0 mb-3 text-ui text-slate">A style guide drawn from the messages you wrote yourself.</p>
      <ul className="m-0 flex flex-col gap-2.5 pl-5 text-body">
        {fixes.voice.map((v) => (
          <li key={v.id}>{v.text}</li>
        ))}
      </ul>
      <p className="m-0 mt-3 text-small text-slate">{fixes.voice[0]!.basis}.</p>
      <div className={cx('mt-4 flex flex-wrap gap-2.5 pt-4.5', rowRule)}>
        <button
          type="button"
          className={btn.accent}
          onClick={async () => {
            await copyText(fixes.voice.map((v) => `- ${v.text}`).join('\n'));
            toast('Voice guide copied');
          }}
        >
          Copy voice guide
        </button>
      </div>
    </div>
  );
}

function Handoff({ fixes }: { fixes: Fixes }) {
  const toast = useToast((s) => s.show);
  return (
    <div>
      <p className="m-0 mb-3.5 text-ui text-slate">A handoff template with your projects, people and rules. Paste the prompt at the end of a long session, and the assistant fills it in.</p>
      <pre className="m-0 max-h-80 overflow-auto whitespace-pre-wrap rounded-code bg-ink p-5 text-small leading-relaxed text-mist" tabIndex={0} aria-label="Handoff template">
        {JSON.stringify(fixes.baton, null, 2)}
      </pre>
      <div className={cx('mt-4 flex flex-wrap gap-2.5 pt-4.5', rowRule)}>
        <button
          type="button"
          className={btn.accent}
          onClick={async () => {
            await copyText(fixes.handoffPrompt);
            toast('Handoff prompt copied');
          }}
        >
          Copy handoff prompt
        </button>
        <button
          type="button"
          className={btn.secondary}
          onClick={() => {
            download('handoff.json', `${JSON.stringify(fixes.baton, null, 2)}\n`, 'application/json');
            toast('Handoff template downloaded');
          }}
        >
          Download handoff.json
        </button>
      </div>
    </div>
  );
}

/** "What to change": the one white panel on the report. */
export function FixesPanel({ fixes, report, onFixes, wide = false }: { fixes: Fixes; report: AuditReport; onFixes: (f: Fixes) => void; wide?: boolean }) {
  const [current, setCurrent] = useState<Tab>('instructions');
  return (
    <section aria-labelledby="fix-title" className={cx('min-w-0 rounded-panel bg-white px-5 pb-7 pt-8 sm:px-8', !wide && 'flex-1 basis-110')}>
      <h2 id="fix-title" className={cx(sectionTitle, 'mb-1.5')}>
        What to change
      </h2>
      <p className="m-0 mb-5 text-base text-slate">Written from your patterns. Every line shows what it is based on.</p>
      <div className="no-scrollbar fade-right -mx-1 mb-6 flex gap-2 overflow-x-auto px-1 sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0 sm:no-fade">
        {TABS.map((x) => (
          <button key={x.id} type="button" aria-pressed={current === x.id} className={tab(current === x.id)} onClick={() => setCurrent(x.id)}>
            {x.label}
          </button>
        ))}
      </div>
      {current === 'instructions' && <Instructions fixes={fixes} report={report} onFixes={onFixes} showTargets={wide} />}
      {current === 'claude' && <CodeBlock fixes={fixes} kind="claude" />}
      {current === 'agents' && <CodeBlock fixes={fixes} kind="agents" />}
      {current === 'memory' && <Memory fixes={fixes} onFixes={onFixes} />}
      {current === 'skills' && <Skills fixes={fixes} />}
      {current === 'voice' && <Voice fixes={fixes} />}
      {current === 'handoff' && <Handoff fixes={fixes} />}
    </section>
  );
}
