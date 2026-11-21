import type { PastPrompt } from '@afterword/fixes';
import { buildComparePreview, confirmSend, IdbKeyStorage, LOCAL_MODELS, PROVIDERS, sendCompare, unlockKey, type CompareResult } from '@afterword/llm';
import { useEffect, useMemo, useRef, useState } from 'react';
import { bytes, num, when } from '../lib/format';
import { btn, cx, sectionTitle } from '../lib/ui';
import { useAudit } from '../store/audit';
import { useSettings } from '../store/settings';
import { useToast } from '../store/toast';

const clip = (s: string, n = 220) => (s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s);

/**
 * Before and after: one of your past requests, sent twice with your own key or run on this device,
 * once as it was and once with your new instructions. Nothing is sent until you press Send on the
 * preview, which shows both requests exactly.
 */
export function CompareDialog({ instructions, onClose }: { instructions: string; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const settings = useSettings();
  const toast = useToast((s) => s.show);
  const loadPrompts = useAudit((s) => s.prompts);
  const [prompts, setPrompts] = useState<PastPrompt[]>();
  const [chosen, setChosen] = useState(0);
  const [passphrase, setPassphrase] = useState('');
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<CompareResult>();
  const { provider } = settings.llm;
  const local = provider === 'webllm';
  const model = local ? settings.llm.localModel : settings.llm.model;
  const label = PROVIDERS[provider].label.replace(/ \(your API key\)$/, '');
  const localModel = LOCAL_MODELS.find((m) => m.id === settings.llm.localModel);

  useEffect(() => {
    ref.current?.showModal();
    void loadPrompts().then(setPrompts, () => setPrompts([]));
  }, [loadPrompts]);

  const prompt = prompts?.[chosen];
  const preview = useMemo(() => {
    if (!prompt) return undefined;
    try {
      return buildComparePreview(provider, model, prompt.text, instructions, { redact: { names: settings.redactNames } });
    } catch {
      return undefined;
    }
  }, [prompt, provider, model, instructions, settings.redactNames]);

  const send = async () => {
    if (!preview) return;
    setBusy(true);
    setError(undefined);
    const confirmation = confirmSend(preview);
    try {
      if (settings.offline && !local) throw new Error('Offline mode is on, so nothing can be sent. Turn it off on the Privacy page to use your API key.');
      const apiKey = local ? undefined : await unlockKey(await IdbKeyStorage.open(), provider, passphrase);
      setResult(await sendCompare(settings.llm, preview, confirmation, apiKey ? { apiKey } : {}));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const redacted = preview ? Object.entries(preview.redacted).map(([k, n]) => `${num(n)} ${k.replace('_', ' ')}${n === 1 ? '' : 's'}`) : [];
  return (
    <dialog
      ref={ref}
      aria-labelledby="compare-title"
      className={cx('m-auto dialog-sheet overflow-y-auto rounded-panel border-0 bg-white p-6 text-ink backdrop:bg-ink/40 sm:p-8', result ? 'max-w-dialog-wide' : 'max-w-prose')}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
    >
      <h2 id="compare-title" className={`${sectionTitle} mb-2`}>
        Before and after
      </h2>
      {result && preview ? (
        <>
          <p className="m-0 text-body">Your request, sent once as it was and once with your instructions{local ? ', on this device' : ` to ${label}`}.</p>
          <p className="m-0 mt-2 text-ui text-slate">One run each. Replies vary from run to run, so read this as an example, not proof.</p>
          <blockquote className="m-0 mt-5 border-l-3 border-line pl-3 text-body italic">“{clip(preview.prompt, 400)}”</blockquote>
          <div className="mt-6 grid gap-6 md:grid-cols-2">
            {preview.requests.map((r) => (
              <section key={r.key} aria-labelledby={`reply-${r.key}`} className="min-w-0 border-t border-line pt-4">
                <h3 id={`reply-${r.key}`} className="m-0 text-title font-semibold">
                  {r.label}
                </h3>
                <p className="m-0 mt-1 text-small text-slate">{num(result[r.key].split(/\s+/).filter(Boolean).length)} words</p>
                <div data-testid={`reply-${r.key}`} className="mt-3 whitespace-pre-wrap text-body">
                  {result[r.key] || 'No reply came back.'}
                </div>
              </section>
            ))}
          </div>
          <div className="mt-8 flex flex-wrap gap-2.5">
            <button type="button" className={btn.primary} onClick={onClose}>
              Close
            </button>
          </div>
        </>
      ) : (
        <>
          <p className="m-0 text-body">
            Pick one of your past requests. It is sent twice: once as it was, and once with your instructions as the system prompt, so you can see the difference side by side.
          </p>
          {prompts === undefined ? (
            <p className="m-0 mt-5 text-ui text-slate">Finding your requests…</p>
          ) : prompts.length === 0 ? (
            <p className="m-0 mt-5 text-ui">No request had follow-ups to compare against.</p>
          ) : (
            <fieldset className="m-0 mt-5 min-w-0 border-0 p-0">
              <legend className="mb-2 p-0 text-ui font-semibold">Your request</legend>
              {prompts.map((p, i) => (
                <label key={p.conversationId} className="flex cursor-pointer gap-3 border-b border-line-light py-3">
                  <input type="radio" name="prompt" checked={i === chosen} onChange={() => setChosen(i)} className="mt-1 h-5 w-5 shrink-0 accent-voice" />
                  <span className="min-w-0">
                    <span className="block text-body">“{clip(p.text)}”</span>
                    <span className="mt-1 block text-small text-slate">
                      {[when(p.at), `${num(p.followUps)} ${p.followUps === 1 ? 'follow-up' : 'follow-ups'} after it`].filter(Boolean).join(', ')}
                    </span>
                  </span>
                </label>
              ))}
            </fieldset>
          )}

          {preview && (
            <>
              <h3 className="m-0 mb-2 mt-6 text-title font-semibold">What will be sent</h3>
              <p className="m-0 text-body">
                {local ? (
                  <>Runs twice on this device with {localModel?.label ?? model}. Nothing is sent. The first run downloads about {bytes(localModel?.downloadBytes ?? 0)}.</>
                ) : (
                  <>
                    Two requests to {preview.destination}, model {model || 'from your account'}. About {num(preview.bytes)} bytes in all.
                  </>
                )}
              </p>
              <p className="m-0 mt-2 text-ui text-slate">{redacted.length ? `Removed before sending: ${redacted.join(', ')}.` : 'Nothing needed removing.'}</p>
              <details className="mt-4">
                <summary className="cursor-pointer text-ui font-semibold">The exact requests</summary>
                {preview.requests.map((r) => (
                  <div key={r.key} className="mt-3">
                    <p className="m-0 text-ui font-semibold">{r.label}</p>
                    <pre data-testid={`request-${r.key}`} className="m-0 mt-1 overflow-x-auto whitespace-pre-wrap rounded-code bg-ink p-4 text-small text-mist">
                      {r.system ? `System:\n${r.system}\n\n` : 'System: none\n\n'}
                      {`User:\n${r.user}`}
                    </pre>
                  </div>
                ))}
              </details>
            </>
          )}

          {!local && preview && (
            <div className="mt-6">
              <label htmlFor="compare-unlock" className="block text-ui font-semibold">
                Passphrase to unlock your {label} key
              </label>
              <input id="compare-unlock" type="password" autoComplete="current-password" value={passphrase} onChange={(e) => setPassphrase(e.target.value)} className="mt-2 min-h-11 w-full rounded-code border border-line px-3 text-base" />
            </div>
          )}
          {error && (
            <p role="alert" className="m-0 mt-4 text-ui text-correction">
              {error}
            </p>
          )}
          <div className="mt-6 flex flex-wrap gap-2.5">
            <button type="button" className={btn.accent} disabled={busy || !preview || (!local && !passphrase)} onClick={send}>
              {busy ? 'Sending…' : local ? 'Run both on this device' : `Send both to ${label}`}
            </button>
            <button
              type="button"
              className={btn.secondary}
              onClick={() => {
                toast('Nothing was sent');
                onClose();
              }}
            >
              Cancel
            </button>
          </div>
        </>
      )}
    </dialog>
  );
}
