import { buildAggregate, mergeAggregates, validateAggregate, type TeamAggregate, type TeamReport } from '@umpteenth/analyze/team';
import { teamFixes, type InstructionTarget } from '@umpteenth/fixes';
import { useMemo, useRef, useState } from 'react';
import { Link } from 'react-router';
import { Signature } from '../components/Signature';
import { copyText, download } from '../lib/actions';
import { countWord, num, range } from '../lib/format';
import { Glyph } from '../lib/glyphs';
import { per100 } from '../lib/compare';
import { signatureSummary, signatureTicks } from '../lib/signature';
import { typeColor } from '../lib/types';
import { btn, cx, sectionTitle, tab } from '../lib/ui';
import { useAudit } from '../store/audit';
import { useSettings } from '../store/settings';
import { useToast } from '../store/toast';

interface Loaded {
  name: string;
  aggregate?: TeamAggregate;
  error?: string;
}

const MAX_FILE_BYTES = 20_000_000;

async function readSummary(file: File): Promise<Loaded> {
  if (file.size > MAX_FILE_BYTES) return { name: file.name, error: 'This file is too large to be a team summary.' };
  try {
    return { name: file.name, aggregate: validateAggregate(JSON.parse(await file.text())) };
  } catch (e) {
    return { name: file.name, error: e instanceof SyntaxError ? 'This file is not JSON. Ask for the file Umpteenth saves as “umpteenth-team-summary.json”.' : (e as Error).message };
  }
}

function ShareMine() {
  const { report, demo } = useAudit();
  const names = useSettings((s) => s.redactNames);
  const toast = useToast((t) => t.show);
  return (
    <section aria-labelledby="mine-title" className="min-w-0 flex-1 basis-110">
      <h2 id="mine-title" className={cx(sectionTitle, 'mb-2 text-subsection')}>
        Share your summary
      </h2>
      <p className="m-0 text-body text-slate">Counts, months, and phrases of up to three words that at least three of your messages shared. No messages, no titles, no project names.</p>
      {report ? (
        <>
          <button
            type="button"
            className={cx(btn.primary, 'mt-5')}
            onClick={() => {
              const a = buildAggregate(report, { names });
              download(demo ? 'umpteenth-team-summary-sample.json' : 'umpteenth-team-summary.json', `${JSON.stringify(a, null, 2)}\n`, 'application/json');
              toast('Team summary downloaded');
            }}
          >
            Download my team summary
          </button>
          <details className="mt-4 text-ui">
            <summary className="flex min-h-11 cursor-pointer items-center font-semibold">What is in the file</summary>
            <ul className="m-0 mt-1 flex flex-col gap-1.5 pl-5 text-slate">
              <li>How many conversations and messages, by provider.</li>
              <li>Each pattern’s counts, by month.</li>
              <li>The day and length of each conversation, and which patterns it had, for the Signature.</li>
              <li>Short shared phrases such as “too long” or “in my voice”. Names on your redaction list are left out.</li>
              <li>Messages by hour and weekday, and what you use AI for, as counts.</li>
            </ul>
            <p className="m-0 mt-2 text-slate">Open it in any text editor before you send it.</p>
          </details>
        </>
      ) : (
        <Link to="/import" className={cx(btn.primary, 'mt-5')}>
          Run your own audit first
        </Link>
      )}
    </section>
  );
}

function TeamResult({ team, people }: { team: TeamReport; people: string[] }) {
  const toast = useToast((t) => t.show);
  const [target, setTarget] = useState<InstructionTarget>('claude-project');
  const r = team.report;
  const fixes = useMemo(() => teamFixes(r), [r]);
  const ticks = useMemo(() => signatureTicks(r), [r]);
  const rangeText = range(r.range.from, r.range.to);
  const visible = r.types.filter((t) => t.count > 0);
  const legend = r.types.filter((t) => ticks.some((k) => k.type?.id === t.id));
  const instructions = target === 'claude-project' ? fixes.project : fixes.chatgpt;
  const n = instructions.lines.length;
  const phrases = visible.slice(0, 3).flatMap((t) => t.topPhrases.slice(0, 2).map((p) => `“${p.phrase}”`));
  return (
    <section aria-labelledby="team-title" className="mt-16 border-t border-line pt-7">
      <p className="m-0 mb-3 text-base text-slate">
        {rangeText}, {countWord(people.length).toLowerCase()} people
      </p>
      <h2 id="team-title" className="m-0 max-w-headline font-display text-display-sm font-normal">
        {num(r.totals.conversations)} conversations, {num(visible.reduce((a, t) => a + t.followUps, 0))} follow-ups
      </h2>
      <h3 className="m-0 mb-3.5 mt-10 text-ui font-semibold text-slate">The team’s signature: one line per conversation, colored where friction happened</h3>
      <Signature ticks={ticks} summary={signatureSummary(r, rangeText)} />
      <ul className="m-0 mt-5 flex list-none flex-wrap gap-x-6 gap-y-2.5 p-0 text-ui">
        {legend.map((t) => (
          <li key={t.id} className="flex items-center gap-2">
            <Glyph name={t.glyph} color={typeColor(t)} size={12} />
            {t.short}
          </li>
        ))}
      </ul>

      <div className="mt-14 flex flex-wrap items-start gap-14">
        <section aria-labelledby="team-patterns" className="min-w-0 flex-1 basis-130">
          <h3 id="team-patterns" className={cx(sectionTitle, 'mb-5')}>
            What keeps happening
          </h3>
          <div className="overflow-x-auto" tabIndex={0} role="region" aria-label="Team patterns">
            <table className="w-full border-collapse text-left text-body tabular-nums">
              <caption className="sr-only">Friction across the team</caption>
              <thead>
                <tr className="border-b border-line text-ui">
                  <th scope="col" className="py-3 pr-4 font-semibold">
                    Pattern
                  </th>
                  <th scope="col" className="py-3 pr-4 text-right font-semibold">
                    Times
                  </th>
                  <th scope="col" className="py-3 pr-4 text-right font-semibold">
                    Per 100 conversations
                  </th>
                  <th scope="col" className="py-3 text-right font-semibold">
                    People
                  </th>
                </tr>
              </thead>
              <tbody>
                {visible.map((t) => (
                  <tr key={t.id} className="border-b border-line-light">
                    <th scope="row" className="py-3 pr-4 font-normal">
                      <span className="flex items-center gap-2.5">
                        <Glyph name={t.glyph} color={typeColor(t)} size={12} />
                        <span className="sm:hidden">{t.short}</span>
                        <span className="hidden sm:inline">{t.label}</span>
                      </span>
                    </th>
                    <td className="py-3 pr-4 text-right">{num(t.count)}</td>
                    <td className="py-3 pr-4 text-right">{per100(t.count, r.totals.conversations)}</td>
                    <td className="py-3 text-right">
                      {team.members.filter((m) => (m.perType[t.id] ?? 0) > 0).length} of {team.members.length}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="m-0 mt-3 text-small text-slate">
            {phrases.length ? `Most common phrasings across the team: ${phrases.join(', ')}.` : 'No phrasing came up often enough across the team to show.'}
          </p>
        </section>

        <section aria-labelledby="team-fix" className="min-w-0 flex-1 basis-110 rounded-panel bg-white p-5 sm:p-8">
          <h3 id="team-fix" className={cx(sectionTitle, 'mb-2')}>
            Team instructions
          </h3>
          <div className="mb-4 flex flex-wrap gap-2" role="group" aria-label="Where you will paste it">
            {(
              [
                ['claude-project', 'Claude project'],
                ['chatgpt', 'ChatGPT'],
              ] as const
            ).map(([id, label]) => (
              <button key={id} type="button" aria-pressed={target === id} className={tab(target === id)} onClick={() => setTarget(id)}>
                {label}
              </button>
            ))}
          </div>
          <p className="m-0 mb-4 text-ui text-slate">
            Paste into {instructions.info.where}, shared by the team. {fixes.left.map((l) => l.reason).join(' ')}
          </p>
          {n === 0 ? (
            <p className="m-0 text-body">No pattern came up often enough across the team to write a rule.</p>
          ) : (
            <ol className="m-0 flex list-none flex-col p-0">
              {instructions.lines.map((line) => {
                const ty = r.types.find((x) => line.evidence.types.includes(x.id));
                return (
                  <li key={line.id} className="grid grid-rule gap-3.5 border-t border-line-light py-4">
                    {ty ? <Glyph name={ty.glyph} color={typeColor(ty)} size={12} className="mt-1.5" /> : <span />}
                    <div>
                      <p className="m-0 text-body">{line.text}</p>
                      <p className="m-0 mt-1.5 text-small text-slate">{line.basis}, across the team</p>
                    </div>
                  </li>
                );
              })}
            </ol>
          )}
          <div className="flex flex-wrap gap-2.5 border-t border-line-light pt-4.5">
            <button
              type="button"
              className={btn.accent}
              disabled={n === 0}
              onClick={async () => {
                await copyText(instructions.text);
                toast('Team instructions copied');
              }}
            >
              Copy team instructions
            </button>
            <button
              type="button"
              className={btn.secondary}
              disabled={n === 0}
              onClick={() => {
                download('umpteenth-team-instructions.txt', instructions.text);
                toast('Team instructions downloaded');
              }}
            >
              Download as text
            </button>
          </div>
        </section>
      </div>
    </section>
  );
}

export function Team() {
  const input = useRef<HTMLInputElement>(null);
  const [files, setFiles] = useState<Loaded[]>([]);
  const [team, setTeam] = useState<{ report: TeamReport; people: string[] }>();
  const [error, setError] = useState<string>();
  const good = files.filter((f): f is Loaded & { aggregate: TeamAggregate } => !!f.aggregate);
  const add = async (list: File[]) => {
    const loaded = await Promise.all(list.map(readSummary));
    setFiles((prev) => [...prev, ...loaded]);
    setTeam(undefined);
  };
  return (
    <div className="pt-12 sm:pt-18">
      <h1 className="m-0 font-display font-normal text-section">Team audit</h1>
      <p className="m-0 mt-2 max-w-lead text-lead text-slate">Each person audits their own export and shares a summary with counts only. Merge them here to see where the whole team keeps correcting AI. The merge runs in this browser.</p>

      <div className="mt-12 flex flex-wrap items-start gap-14">
        <ShareMine />
        <section aria-labelledby="merge-title" className="min-w-0 flex-1 basis-110 rounded-panel bg-white p-6 sm:p-8">
          <h2 id="merge-title" className={cx(sectionTitle, 'mb-2 text-subsection')}>
            Merge team summaries
          </h2>
          <p id="merge-hint" className="m-0 text-body text-slate">
            Add the summary files your team sent you, including your own. You need at least two.
          </p>
          <div className="mt-5 flex flex-wrap gap-2.5">
            <button type="button" className={btn.secondary} aria-describedby="merge-hint" onClick={() => input.current?.click()}>
              Add summary files
            </button>
            <input
              ref={input}
              type="file"
              multiple
              accept=".json,application/json"
              className="sr-only"
              tabIndex={-1}
              aria-hidden="true"
              data-testid="team-input"
              onChange={(e) => {
                const list = [...(e.target.files ?? [])];
                e.target.value = '';
                if (list.length) void add(list);
              }}
            />
          </div>
          {files.length > 0 && (
            <ul className="m-0 mt-5 list-none border-t border-line-light p-0" aria-label="Summary files">
              {files.map((f, i) => (
                <li key={`${f.name}-${i}`} className="flex flex-wrap items-center justify-between gap-3 border-b border-line-light py-2">
                  <span className="min-w-0 text-ui">
                    <span className="font-semibold">{f.name}</span>
                    {f.aggregate ? (
                      <span className="text-slate">, {num(f.aggregate.totals.conversations)} conversations</span>
                    ) : (
                      <span className="block text-correction" role="alert">
                        {f.error}
                      </span>
                    )}
                  </span>
                  <button
                    type="button"
                    className={btn.quiet}
                    aria-label={`Remove ${f.name}`}
                    onClick={() => {
                      setFiles(files.filter((_, j) => j !== i));
                      setTeam(undefined);
                    }}
                  >
                    Remove
                  </button>
                </li>
              ))}
            </ul>
          )}
          {error && (
            <p role="alert" className="m-0 mt-4 text-ui text-correction">
              {error}
            </p>
          )}
          <button
            type="button"
            className={cx(btn.primary, 'mt-5')}
            disabled={good.length < 2}
            onClick={() => {
              try {
                setError(undefined);
                setTeam({ report: mergeAggregates(good.map((f) => f.aggregate)), people: good.map((f) => f.name) });
              } catch (e) {
                setError((e as Error).message);
              }
            }}
          >
            {good.length >= 2 ? `Merge ${countWord(good.length).toLowerCase()} summaries` : 'Merge summaries'}
          </button>
        </section>
      </div>
      {team && <TeamResult team={team.report} people={team.people} />}
    </div>
  );
}
