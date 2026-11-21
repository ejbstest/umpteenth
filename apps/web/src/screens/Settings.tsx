import { EMBEDDING_MODELS, formatBytes, type EmbeddingModelId } from '@umpteenth/analyze/semantic';
import { IdbKeyStorage, listModels, LOCAL_MODELS, PROVIDERS, saveKey, unlockKey, webgpuAvailable, type EncryptedKey, type ProviderId } from '@umpteenth/llm';
import { useEffect, useId, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { bytes, num } from '../lib/format';
import { btn, cx, sectionTitle } from '../lib/ui';
import { stopWorker } from '../lib/worker';
import { useAudit } from '../store/audit';
import { useSavedKeys } from '../security/runtime';
import { deleteAllData, deleteAudit, listAudits, type SavedAudit } from '../store/audits';
import { useSettings } from '../store/settings';
import { useToast } from '../store/toast';

const field = 'mt-2 min-h-11 w-full rounded-code border border-line bg-white px-3 text-base';
const row = 'border-t border-line py-8';

function Section({ title, intro, children }: { title: string; intro?: React.ReactNode; children: React.ReactNode }) {
  const id = useId();
  return (
    <section aria-labelledby={id} className={row}>
      <h2 id={id} className={cx(sectionTitle, 'text-subsection')}>
        {title}
      </h2>
      {intro && <p className="m-0 mt-2 max-w-lead text-body text-slate">{intro}</p>}
      <div className="mt-5">{children}</div>
    </section>
  );
}

function Toggle({ label, checked, onChange, hint }: { label: string; checked: boolean; onChange: (v: boolean) => void; hint?: string }) {
  const id = useId();
  return (
    <div>
      <label className="flex min-h-11 cursor-pointer items-center gap-3 text-body">
        <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} aria-describedby={hint ? id : undefined} className="h-5 w-5 accent-voice" />
        {label}
      </label>
      {hint && (
        <p id={id} className="m-0 ml-8 text-small text-slate">
          {hint}
        </p>
      )}
    </div>
  );
}

function SemanticSection() {
  const s = useSettings();
  const { report, semantic, runSemantic } = useAudit();
  const p = semantic.progress;
  const progressText = !p
    ? 'Starting'
    : p.phase === 'model'
      ? p.total > 0
        ? `Downloading the model: ${bytes(p.loaded)} of ${bytes(p.total)}`
        : 'Loading the model'
      : p.phase === 'embed'
        ? `Reading your messages: ${num(p.done)} of ${num(p.total)}`
        : p.phase === 'cluster'
          ? 'Grouping similar messages'
          : 'Matching messages to patterns';
  return (
    <Section title="Semantic analysis" intro="Finds friction the rules miss by grouping messages that mean the same thing. It downloads a model once, then runs in this browser. Off by default.">
      <Toggle label="Use semantic analysis" checked={s.semantic.enabled} onChange={(enabled) => s.update({ semantic: { ...s.semantic, enabled } })} />
      <fieldset className="m-0 mt-4 border-0 p-0" disabled={!s.semantic.enabled}>
        <legend className="mb-2 p-0 text-ui font-semibold">Model</legend>
        {(Object.keys(EMBEDDING_MODELS) as EmbeddingModelId[]).map((id) => {
          const m = EMBEDDING_MODELS[id];
          const size = webgpuAvailable() && m.devices.includes('webgpu') ? m.downloadBytes.webgpu : m.downloadBytes.wasm;
          return (
            <label key={id} className="flex min-h-11 cursor-pointer items-start gap-3 border-b border-line py-2.5 text-body">
              <input type="radio" name="embedding" checked={s.semantic.model === id} onChange={() => s.update({ semantic: { ...s.semantic, model: id } })} className="mt-1 h-5 w-5 accent-voice" />
              <span>
                {m.label}
                <span className="block text-small text-slate">
                  {formatBytes(size)} download, once. License: <a href={m.license.url}>{m.license.name}</a>.
                  {id === 'embeddinggemma-300m' && ' Best with WebGPU; without it, the small model is faster.'}
                </span>
              </span>
            </label>
          );
        })}
        <Toggle label="Also count messages that match a pattern by meaning" checked={s.semantic.matchTypes} onChange={(matchTypes) => s.update({ semantic: { ...s.semantic, matchTypes } })} hint="Catches more, but makes more mistakes than the rules. Off by default." />
      </fieldset>
      {s.semantic.enabled && (
        <div className="mt-5">
          {report ? (
            <button type="button" className={btn.primary} disabled={semantic.status === 'running'} onClick={() => void runSemantic()}>
              {semantic.status === 'running' ? 'Running…' : 'Run semantic analysis on this audit'}
            </button>
          ) : (
            <p className="m-0 text-ui text-slate">Run an audit first; then you can add semantic analysis to it.</p>
          )}
          {semantic.status === 'running' && (
            <div className="mt-4 max-w-prose">
              <div role="progressbar" aria-label="Semantic analysis" aria-valuetext={progressText} aria-valuemin={0} aria-valuemax={100} aria-valuenow={p && 'done' in p && p.total ? Math.round((p.done / p.total) * 100) : p && 'loaded' in p && p.total ? Math.round((p.loaded / p.total) * 100) : undefined} className="h-2 overflow-hidden rounded-pill bg-line-light">
                <div className="h-full bg-ink" style={{ width: `${p && 'done' in p && p.total ? (p.done / p.total) * 100 : p && 'loaded' in p && p.total ? (p.loaded / p.total) * 100 : 5}%` }} />
              </div>
              <p className="m-0 mt-2 text-small text-slate" aria-live="polite">
                {progressText}
              </p>
            </div>
          )}
          {semantic.status === 'done' && (
            <p role="status" className="m-0 mt-3 text-ui">
              Done. {num(semantic.clusters?.filter((c) => c.novel).length ?? 0)} groups the rules missed are on <Link to="/report#groups">your report</Link>.
            </p>
          )}
          {semantic.status === 'error' && (
            <p role="alert" className="m-0 mt-3 text-ui text-correction">
              {semantic.error}
            </p>
          )}
        </div>
      )}
    </Section>
  );
}

function PolishSection() {
  const s = useSettings();
  const toast = useToast((t) => t.show);
  const [keys, setKeys] = useState<EncryptedKey[]>([]);
  const [key, setKey] = useState('');
  const [pass, setPass] = useState('');
  const [message, setMessage] = useState<string>();
  const [models, setModels] = useState<string[]>();
  const [unlockPass, setUnlockPass] = useState('');
  const provider = s.llm.provider;
  const setSavedKeys = useSavedKeys((k) => k.set);
  const refresh = async () => {
    const list = await (await IdbKeyStorage.open()).list();
    setKeys(list);
    // Provider names only, for the page's security policy at the next load.
    setSavedKeys(list.map((k) => k.provider));
  };
  useEffect(() => {
    void refresh().catch(() => undefined);
  }, []);
  const saved = keys.find((k) => k.provider === provider);
  const local = provider === 'webllm';
  return (
    <Section title="Wording polish" intro="Optionally, have an AI rewrite the wording of your rules. Only the wording and a few short examples are sent, after redaction, and you see exactly what first. Your evidence never changes. Off by default.">
      <Toggle label="Polish wording with an AI provider" checked={s.llm.enabled} onChange={(enabled) => s.update({ llm: { ...s.llm, enabled } })} />
      <fieldset className="m-0 mt-4 border-0 p-0" disabled={!s.llm.enabled}>
        <legend className="mb-2 p-0 text-ui font-semibold">Provider</legend>
        {(Object.keys(PROVIDERS) as ProviderId[]).map((id) => (
          <label key={id} className="flex min-h-11 cursor-pointer items-center gap-3 border-b border-line text-body">
            <input
              type="radio"
              name="provider"
              checked={provider === id}
              onChange={() => {
                setModels(undefined);
                s.update({ llm: { ...s.llm, provider: id, model: PROVIDERS[id].defaultModel } });
              }}
              className="h-5 w-5 accent-voice"
            />
            {PROVIDERS[id].label}
          </label>
        ))}
      </fieldset>

      {s.llm.enabled && local && (
        <fieldset className="m-0 mt-6 border-0 p-0">
          <legend className="mb-2 p-0 text-ui font-semibold">Local model</legend>
          {!webgpuAvailable() && <p className="m-0 mb-3 text-ui text-correction">This browser has no WebGPU, so a local model cannot run here. Use Chrome or Edge on a recent computer, or your own API key.</p>}
          {LOCAL_MODELS.map((m) => (
            <label key={m.id} className="flex min-h-11 cursor-pointer items-start gap-3 border-b border-line py-2.5 text-body">
              <input type="radio" name="local-model" checked={s.llm.localModel === m.id} onChange={() => s.update({ llm: { ...s.llm, localModel: m.id } })} className="mt-1 h-5 w-5 accent-voice" />
              <span>
                {m.label}
                <span className="block text-small text-slate">
                  {bytes(m.downloadBytes)} download, once. Needs about {bytes(m.vramMB * 1e6)} of graphics memory.
                </span>
              </span>
            </label>
          ))}
        </fieldset>
      )}

      {s.llm.enabled && !local && (
        <div className="mt-6 max-w-prose">
          <h3 className="m-0 text-title font-semibold">Your {PROVIDERS[provider].label.replace(/ \(your API key\)$/, '')} key</h3>
          <p className="m-0 mt-1 text-ui text-slate">Stored only in this browser, encrypted with a passphrase you choose. Umpteenth never sees it, and your requests go straight to {PROVIDERS[provider].destination}.</p>
          {saved ? (
            <p className="m-0 mt-3 text-ui">
              A key ending in {saved.hint} is saved.{' '}
              <button
                type="button"
                className={btn.link}
                onClick={async () => {
                  await (await IdbKeyStorage.open()).delete(provider);
                  await refresh();
                  toast('Key deleted');
                }}
              >
                Delete key
              </button>
            </p>
          ) : (
            <form
              className="mt-3"
              onSubmit={async (e) => {
                e.preventDefault();
                try {
                  const rec = await saveKey(await IdbKeyStorage.open(), provider, key, pass);
                  setKey('');
                  setPass('');
                  setMessage(undefined);
                  await refresh();
                  toast(`Key saved, ending ${rec.hint}`);
                } catch (err) {
                  setMessage((err as Error).message);
                }
              }}
            >
              <label htmlFor="api-key" className="block text-ui font-semibold">
                API key
              </label>
              <input id="api-key" type="password" autoComplete="off" value={key} onChange={(e) => setKey(e.target.value)} className={field} />
              <label htmlFor="passphrase" className="mt-4 block text-ui font-semibold">
                Passphrase to encrypt your key
              </label>
              <input id="passphrase" type="password" autoComplete="new-password" value={pass} onChange={(e) => setPass(e.target.value)} aria-describedby="pass-hint" className={field} />
              <p id="pass-hint" className="m-0 mt-1 text-small text-slate">
                At least 8 characters. You type it each time you send; it is never stored.
              </p>
              {message && (
                <p role="alert" className="m-0 mt-2 text-ui text-correction">
                  {message}
                </p>
              )}
              <button type="submit" className={cx(btn.primary, 'mt-4')}>
                Save key
              </button>
            </form>
          )}
          <label htmlFor="model" className="mt-6 block text-ui font-semibold">
            Model
          </label>
          {models ? (
            <select id="model" value={s.llm.model} onChange={(e) => s.update({ llm: { ...s.llm, model: e.target.value } })} className={field}>
              {models.map((m) => (
                <option key={m}>{m}</option>
              ))}
            </select>
          ) : (
            <input id="model" value={s.llm.model} placeholder="Load the list from your account" onChange={(e) => s.update({ llm: { ...s.llm, model: e.target.value } })} className={field} />
          )}
          {saved && !models && (
            <form
              className="mt-3 flex flex-wrap items-end gap-3"
              onSubmit={async (e) => {
                e.preventDefault();
                try {
                  setModels(await listModels(provider, await unlockKey(await IdbKeyStorage.open(), provider, unlockPass)));
                  setUnlockPass('');
                  toast('Model list loaded');
                } catch (err) {
                  setMessage((err as Error).message);
                }
              }}
            >
              <label className="flex min-w-0 flex-1 basis-60 flex-col text-ui font-semibold">
                Passphrase to unlock your key
                <input type="password" autoComplete="current-password" value={unlockPass} onChange={(e) => setUnlockPass(e.target.value)} className={field} />
              </label>
              <button type="submit" className={btn.secondary} disabled={!unlockPass || s.offline}>
                Load models from my account
              </button>
            </form>
          )}
          {saved && message && (
            <p role="alert" className="m-0 mt-2 text-ui text-correction">
              {message}
            </p>
          )}
        </div>
      )}
    </Section>
  );
}

function SavedAudits() {
  const [audits, setAudits] = useState<SavedAudit[]>();
  const toast = useToast((t) => t.show);
  useEffect(() => {
    void listAudits().then(setAudits);
  }, []);
  return (
    <Section title="Saved audits" intro="Each audit you run is saved in this browser, so you can compare it with a later one. Saved audits hold counts and your quoted words, never the full conversations.">
      {!audits?.length ? (
        <p className="m-0 text-ui text-slate">No saved audits yet.</p>
      ) : (
        <ul className="m-0 list-none border-t border-line p-0">
          {audits.map((a) => (
            <li key={a.id} className="flex flex-wrap items-center justify-between gap-3 border-b border-line py-2">
              <span className="text-body">
                {a.label}, saved {new Date(a.savedAt).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' })}
              </span>
              <button
                type="button"
                className={btn.secondary}
                aria-label={`Delete saved audit: ${a.label}`}
                onClick={async () => {
                  await deleteAudit(a.id);
                  setAudits(await listAudits());
                  toast('Saved audit deleted');
                }}
              >
                Delete
              </button>
            </li>
          ))}
        </ul>
      )}
      <Link to="/compare" className={cx(btn.link, 'mt-3')}>
        Compare two audits
      </Link>
    </Section>
  );
}

function DeleteAll() {
  const [confirming, setConfirming] = useState(false);
  const toast = useToast((t) => t.show);
  const navigate = useNavigate();
  return (
    <Section title="Delete all data" intro="Removes everything Umpteenth stored in this browser: saved audits, encrypted keys, cached embeddings, downloaded models and settings. The page you have open forgets your audit too.">
      {!confirming ? (
        <button type="button" className={btn.secondary} onClick={() => setConfirming(true)} aria-expanded={confirming}>
          Delete all data
        </button>
      ) : (
        <div role="group" aria-label="Confirm deleting all data" className="flex flex-wrap items-center gap-3">
          <span className="text-body font-semibold">This cannot be undone.</span>
          <button
            type="button"
            className={cx(btn.primary, 'bg-correction')}
            onClick={async () => {
              stopWorker();
              useAudit.getState().reset();
              await deleteAllData();
              useSettings.getState().reset();
              useSavedKeys.getState().set([]);
              toast('All data deleted');
              navigate('/');
            }}
          >
            Delete everything
          </button>
          <button type="button" className={btn.secondary} onClick={() => setConfirming(false)}>
            Keep my data
          </button>
        </div>
      )}
    </Section>
  );
}

export function Settings() {
  const s = useSettings();
  const toast = useToast((t) => t.show);
  const [names, setNames] = useState(s.redactNames.join('\n'));
  return (
    <div className="pt-12 sm:pt-18">
      <h1 className="m-0 font-display font-normal text-section">Settings</h1>
      <p className="m-0 mb-10 mt-2 max-w-lead text-lead text-slate">Everything here is stored in this browser only.</p>
      <SemanticSection />
      <PolishSection />
      <Section title="Names to remove" intro="These names are replaced with placeholders before anything is shown in a send preview or sent, and in your next audit. One per line.">
        <label htmlFor="names" className="block text-ui font-semibold">
          Names
        </label>
        <textarea id="names" rows={4} value={names} onChange={(e) => setNames(e.target.value)} className={cx(field, 'block max-w-prose py-2')} />
        <button
          type="button"
          className={cx(btn.primary, 'mt-3')}
          onClick={() => {
            const list = names
              .split('\n')
              .map((n) => n.trim())
              .filter(Boolean);
            s.update({ redactNames: list });
            toast(`${list.length} ${list.length === 1 ? 'name' : 'names'} saved`);
          }}
        >
          Save names
        </button>
      </Section>
      <Section title="Formats" intro="Gemini Takeout and Perplexity exports have not been checked against real files yet, so they are off until you turn them on.">
        <Toggle label="Read beta formats (Gemini, Perplexity)" checked={s.enableBeta} onChange={(enableBeta) => s.update({ enableBeta })} />
      </Section>
      <Section title="Instruction length" intro="ChatGPT allows 1,500 characters of custom instructions on Free and Go, and 5,000 on paid plans.">
        <fieldset className="m-0 border-0 p-0">
          <legend className="sr-only">Your ChatGPT plan</legend>
          {(
            [
              ['free', 'Free or Go: 1,500 characters'],
              ['paid', 'Plus, Pro, Business, Enterprise or Education: 5,000 characters'],
            ] as const
          ).map(([id, label]) => (
            <label key={id} className="flex min-h-11 cursor-pointer items-center gap-3 text-body">
              <input
                type="radio"
                name="plan"
                checked={s.chatgptPlan === id}
                onChange={() => {
                  s.update({ chatgptPlan: id });
                  void useAudit.getState().refreshFixes();
                }}
                className="h-5 w-5 accent-voice"
              />
              {label}
            </label>
          ))}
        </fieldset>
      </Section>
      <SavedAudits />
      <DeleteAll />
    </div>
  );
}
