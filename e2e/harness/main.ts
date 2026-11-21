import type { FixLine } from '@afterword/fixes';
import { applyPolish, buildPreview, confirmSend, DEFAULT_SETTINGS, IdbKeyStorage, PROVIDERS, saveKey, sendPreview, unlockKey, type LlmSettings, type ProviderId, type SendPreview } from '@afterword/llm';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const evidence = { types: ['length'], requests: 42, followUps: 40, conversations: 30, refs: [{ conversationId: 'c1', messageId: 'm1' }] };
let lines: FixLine[] = [
  { id: 'rule.length', text: 'Default to 100 words or fewer. “Brief” means three sentences. Never pad an answer to sound complete.', basis: 'Based on 42 follow-ups in 30 conversations', evidence, confidence: 'high' },
  { id: 'rule.handoff', text: 'At the end of a long session, offer a handoff: objective, facts with dates, decisions, what is left, next action.', basis: 'Based on 95 requests in 66 conversations', evidence, confidence: 'high' },
];
const examples = ['Shorter. Ask Priya Natarajan first, she is at priya@example.com.', 'Cut it to three sentences.'];
const settings: LlmSettings = { ...DEFAULT_SETTINGS };
let preview: SendPreview | undefined;
const storageP = IdbKeyStorage.open('afterword-harness-keys');

function renderRules() {
  $('rules').replaceChildren(...lines.map((l) => Object.assign(document.createElement('li'), { textContent: `${l.text} (${l.basis})` })));
  $('status').textContent = `Wording polish: ${settings.enabled ? `On, ${PROVIDERS[settings.provider!].label}` : 'Off'}`;
}

$('enabled').addEventListener('change', (e) => {
  settings.enabled = (e.target as HTMLInputElement).checked;
  settings.provider = ($('provider') as HTMLSelectElement).value as ProviderId;
  renderRules();
});
$('provider').addEventListener('change', (e) => {
  settings.provider = (e.target as HTMLSelectElement).value as ProviderId;
  renderRules();
});

$('save-key').addEventListener('click', async () => {
  const provider = ($('provider') as HTMLSelectElement).value as ProviderId;
  try {
    const rec = await saveKey(await storageP, provider, ($('key') as HTMLInputElement).value, ($('passphrase') as HTMLInputElement).value);
    ($('key') as HTMLInputElement).value = '';
    $('key-status').textContent = `Key saved for ${PROVIDERS[provider].label}, ending ${rec.hint}. It is encrypted in this browser.`;
  } catch (e) {
    $('key-status').textContent = (e as Error).message;
  }
});

$('polish').addEventListener('click', () => {
  if (!settings.enabled || !settings.provider) {
    $('message').textContent = 'Wording polish is off. Turn it on in Settings to use it.';
    return;
  }
  preview = buildPreview(settings.provider, PROVIDERS[settings.provider].defaultModel || 'model-from-your-account', lines, examples, { redact: { names: ['Priya Natarajan'] }, maxSnippets: settings.snippets ?? 3 });
  $('preview-destination').textContent = `Sends to ${preview.destination}, model ${preview.model}. About ${preview.bytes.toLocaleString('en-US')} bytes.`;
  const r = Object.entries(preview.redacted).map(([k, n]) => `${n} ${k.replace('_', ' ')}`);
  $('preview-redacted').textContent = r.length ? `Removed before sending: ${r.join(', ')}.` : 'Nothing needed removing.';
  $('preview-lines').replaceChildren(...preview.lines.map((l) => Object.assign(document.createElement('li'), { textContent: l.text })));
  $('preview-snippets').replaceChildren(...preview.snippets.map((s) => Object.assign(document.createElement('li'), { textContent: s })));
  $('preview-message').textContent = preview.userMessage;
  $('send').textContent = `Send to ${PROVIDERS[preview.provider].label.replace(/ \(your API key\)$/, '')}`;
  ($('preview') as HTMLDialogElement).showModal();
});

$('cancel').addEventListener('click', () => {
  ($('preview') as HTMLDialogElement).close();
  preview = undefined;
  $('message').textContent = 'Nothing was sent.';
  $('polish').focus();
});

$('send').addEventListener('click', async () => {
  if (!preview) return;
  const p = preview;
  const confirmation = confirmSend(p);
  try {
    const apiKey = await unlockKey(await storageP, p.provider, ($('unlock') as HTMLInputElement).value);
    const result = await sendPreview(settings, p, confirmation, { apiKey });
    const outcome = applyPolish(lines, result);
    lines = outcome.lines;
    renderRules();
    $('message').textContent = `Wording polished: ${outcome.changed.length} of ${lines.length} rules changed.${outcome.rejected.length ? ` ${outcome.rejected.length} kept as they were.` : ''}`;
  } catch (e) {
    $('message').textContent = (e as Error).message;
  } finally {
    ($('preview') as HTMLDialogElement).close();
    preview = undefined;
    $('polish').focus();
  }
});

renderRules();
