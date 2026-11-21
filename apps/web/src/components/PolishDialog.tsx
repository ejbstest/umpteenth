import type { FixLine } from '@afterword/fixes';
import { applyPolish, buildPreview, confirmSend, IdbKeyStorage, LOCAL_MODELS, PROVIDERS, sendPreview, unlockKey, type SendPreview } from '@afterword/llm';
import { useEffect, useMemo, useRef, useState } from 'react';
import { bytes, num } from '../lib/format';
import { btn, sectionTitle } from '../lib/ui';
import { useSettings } from '../store/settings';
import { useToast } from '../store/toast';

/**
 * The "what will be sent" preview. Nothing leaves the browser until you press Send here.
 * Shows the destination, the model, what redaction removed, and the exact message.
 */
export function PolishDialog({ lines, examples, onClose, onPolished }: { lines: FixLine[]; examples: string[]; onClose: () => void; onPolished: (lines: FixLine[]) => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const settings = useSettings();
  const toast = useToast((s) => s.show);
  const [passphrase, setPassphrase] = useState('');
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);
  const { provider } = settings.llm;
  const model = provider === 'webllm' ? settings.llm.localModel : settings.llm.model;
  const preview: SendPreview = useMemo(() => buildPreview(provider, model, lines, examples, { redact: { names: settings.redactNames }, maxSnippets: 3 }), [provider, model, lines, examples, settings.redactNames]);
  const label = PROVIDERS[provider].label.replace(/ \(your API key\)$/, '');
  const local = provider === 'webllm';
  const localModel = LOCAL_MODELS.find((m) => m.id === settings.llm.localModel);

  useEffect(() => {
    ref.current?.showModal();
  }, []);

  const send = async () => {
    setBusy(true);
    setError(undefined);
    const confirmation = confirmSend(preview);
    try {
      if (settings.offline && !local) throw new Error('Offline mode is on, so nothing can be sent. Turn it off in Settings to use your API key.');
      const apiKey = local ? undefined : await unlockKey(await IdbKeyStorage.open(), provider, passphrase);
      const result = await sendPreview(settings.llm, preview, confirmation, apiKey ? { apiKey } : {});
      const outcome = applyPolish(lines, result);
      onPolished(outcome.lines);
      toast(`Wording polished: ${outcome.changed.length} of ${lines.length} rules changed${outcome.rejected.length ? `, ${outcome.rejected.length} kept as they were` : ''}`);
      onClose();
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  };

  const redacted = Object.entries(preview.redacted).map(([k, n]) => `${num(n)} ${k.replace('_', ' ')}${n === 1 ? '' : 's'}`);
  return (
    <dialog
      ref={ref}
      aria-labelledby="polish-title"
      className="m-auto dialog-sheet max-w-prose overflow-y-auto rounded-panel border-0 bg-white p-6 text-ink backdrop:bg-ink/40 sm:p-8"
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
    >
      <h2 id="polish-title" className={`${sectionTitle} mb-2`}>
        What will be sent
      </h2>
      <p className="m-0 text-body">
        {local ? (
          <>Runs on this device with {localModel?.label ?? model}. Nothing is sent. The first run downloads about {bytes(localModel?.downloadBytes ?? 0)}.</>
        ) : (
          <>
            Sends to {preview.destination}, model {model || 'from your account'}. About {num(preview.bytes)} bytes.
          </>
        )}
      </p>
      <p className="m-0 mt-2 text-ui text-slate">{redacted.length ? `Removed before sending: ${redacted.join(', ')}.` : 'Nothing needed removing.'} Only the wording comes back; what each rule is based on never changes.</p>

      <h3 className="m-0 mb-2 mt-6 text-title font-semibold">Rules, after redaction</h3>
      <ul className="m-0 flex flex-col gap-2 pl-5 text-ui">
        {preview.lines.map((l) => (
          <li key={l.id}>{l.text}</li>
        ))}
      </ul>
      {preview.snippets.length > 0 && (
        <>
          <h3 className="m-0 mb-2 mt-6 text-title font-semibold">Examples of your words, after redaction</h3>
          <ul className="m-0 flex flex-col gap-2 pl-5 text-ui italic">
            {preview.snippets.map((s) => (
              <li key={s}>{s}</li>
            ))}
          </ul>
        </>
      )}
      <details className="mt-6">
        <summary className="cursor-pointer text-ui font-semibold">The exact message</summary>
        <pre data-testid="exact-message" className="m-0 mt-2 overflow-x-auto whitespace-pre-wrap rounded-code bg-ink p-4 text-small text-mist">
          {preview.userMessage}
        </pre>
      </details>

      {!local && (
        <div className="mt-6">
          <label htmlFor="unlock" className="block text-ui font-semibold">
            Passphrase to unlock your {label} key
          </label>
          <input id="unlock" type="password" autoComplete="current-password" value={passphrase} onChange={(e) => setPassphrase(e.target.value)} className="mt-2 min-h-11 w-full rounded-code border border-line px-3 text-base" />
        </div>
      )}
      {error && (
        <p role="alert" className="m-0 mt-4 text-ui text-correction">
          {error}
        </p>
      )}
      <div className="mt-6 flex flex-wrap gap-2.5">
        <button type="button" className={btn.accent} disabled={busy || (!local && !passphrase)} onClick={send}>
          {busy ? 'Sending…' : local ? 'Run on this device' : `Send to ${label}`}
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
    </dialog>
  );
}
