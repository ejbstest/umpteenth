import type { FixLine } from '@afterword/fixes';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  applyPolish,
  buildComparePreview,
  buildPreview,
  confirmSend,
  DEFAULT_SETTINGS,
  decryptKey,
  encryptKey,
  MemoryKeyStorage,
  saveKey,
  sendCompare,
  sendPreview,
  unlockKey,
  type LlmSettings,
} from '../src';

const evidence = { types: ['length'], requests: 42, followUps: 40, conversations: 30, refs: [{ conversationId: 'c1', messageId: 'm1' }] };
const lines: FixLine[] = [
  { id: 'rule.length', text: 'Default to 100 words or fewer. “Brief” means three sentences. Never pad an answer to sound complete.', basis: 'Based on 42 follow-ups in 30 conversations', evidence, confidence: 'high' },
  { id: 'rule.custom', text: 'Units: follow what I keep asking for, such as “Email jordan@example.com in euros”.', basis: 'Based on 7 requests', evidence, confidence: 'medium' },
];
const examples = ['Shorter. Ask Priya Natarajan, she is at priya@example.com.', 'My key is sk-ant-api03-AAAAAAAAAAAAAAAAAAAAAAAA ok', 'x'.repeat(500), 'Cut it to three sentences.'];

let calls: { url: string; init: RequestInit | undefined }[] = [];
let reply: () => Response;
const realFetch = globalThis.fetch;
beforeEach(() => {
  calls = [];
  reply = () => new Response('{}', { status: 500 });
  globalThis.fetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    calls.push({ url, init: init ?? (input instanceof Request ? { method: input.method, headers: input.headers, body: await input.clone().text() } : undefined) });
    return reply();
  }) as typeof fetch;
});
afterEach(() => {
  globalThis.fetch = realFetch;
});

const on = (provider: LlmSettings['provider']): LlmSettings => ({ enabled: true, provider, snippets: 3 });

describe('the send preview', () => {
  it('shows exactly what will be sent, after redaction', () => {
    const p = buildPreview('anthropic', 'claude-opus-5-5', lines, examples, { redact: { names: ['Priya Natarajan'] } });
    expect(p.destination).toBe('api.anthropic.com');
    expect(p.snippets).toHaveLength(3); // the 500-character paste is left out
    const all = JSON.stringify(p);
    for (const secret of ['priya@example.com', 'Priya Natarajan', 'sk-ant-api03', 'jordan@example.com']) expect(all).not.toContain(secret);
    expect(p.redacted).toMatchObject({ email: 2, name: 1, api_key: 1 });
    expect(JSON.parse(p.userMessage)).toEqual({ rules: p.lines, examples_of_how_i_write: p.snippets });
    expect(p.bytes).toBeGreaterThan(100);
  });

  it('is off by default', () => {
    expect(DEFAULT_SETTINGS.enabled).toBe(false);
  });
});

describe('nothing is sent without your confirmation', () => {
  it('when polish is off', async () => {
    const p = buildPreview('anthropic', 'claude-opus-5-5', lines, []);
    await expect(sendPreview(DEFAULT_SETTINGS, p, confirmSend(p), { apiKey: 'k' })).rejects.toThrow(/Wording polish is off/);
    expect(calls).toEqual([]);
  });

  it('without a confirmation, with one for another preview, or a forged one', async () => {
    const p = buildPreview('anthropic', 'claude-opus-5-5', lines, []);
    const other = buildPreview('anthropic', 'claude-opus-5-5', lines, []);
    await expect(sendPreview(on('anthropic'), p, undefined, { apiKey: 'k' })).rejects.toThrow(/Nothing was sent/);
    await expect(sendPreview(on('anthropic'), p, confirmSend(other), { apiKey: 'k' })).rejects.toThrow(/Nothing was sent/);
    await expect(sendPreview(on('anthropic'), p, { previewId: p.id, at: 'now' }, { apiKey: 'k' })).rejects.toThrow(/Nothing was sent/);
    expect(calls).toEqual([]);
  });

  it('when the provider changed after the preview', async () => {
    const p = buildPreview('anthropic', 'claude-opus-5-5', lines, []);
    await expect(sendPreview(on('openai'), p, confirmSend(p), { apiKey: 'k' })).rejects.toThrow(/provider changed/);
    expect(calls).toEqual([]);
  });
});

describe('providers send the previewed text and nothing else', () => {
  it('Anthropic: SDK request with browser access, refusal fallbacks and structured output', async () => {
    const p = buildPreview('anthropic', 'claude-opus-5-5', lines, examples);
    reply = () =>
      new Response(JSON.stringify({ id: 'msg_1', type: 'message', role: 'assistant', model: 'claude-opus-5-5', content: [{ type: 'text', text: JSON.stringify({ rules: [{ id: 'rule.length', text: 'Keep answers to 100 words. “Brief” means three sentences.' }] }) }], stop_reason: 'end_turn', stop_sequence: null, usage: { input_tokens: 10, output_tokens: 10 } }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    const res = await sendPreview(on('anthropic'), p, confirmSend(p), { apiKey: 'sk-test' });
    expect(res.rules[0]!.text).toMatch(/^Keep answers/);
    expect(calls).toHaveLength(1);
    const { url, init } = calls[0]!;
    expect(url).toMatch(/^https:\/\/api\.anthropic\.com\/v1\/messages/);
    const headers = new Headers(init!.headers);
    expect(headers.get('anthropic-dangerous-direct-browser-access')).toBe('true');
    expect(headers.get('anthropic-beta')).toContain('server-side-fallback-2026-07-01');
    // SDK 1.x (API version 2026-10-21) sends the API key as a bearer token.
    expect(headers.get('authorization')).toBe('Bearer sk-test');
    const body = JSON.parse(String(init!.body));
    expect(body).toMatchObject({ model: 'claude-opus-5-5', fallbacks: 'default', system: p.instructions, messages: [{ role: 'user', content: p.userMessage }] });
    expect(body.output_config.effort).toBe('low');
    expect(body.output_config.format.type).toBe('json_schema');
  });

  it('a confirmation can be used once', async () => {
    const p = buildPreview('anthropic', 'claude-opus-5-5', lines, []);
    reply = () => new Response(JSON.stringify({ error: { type: 'authentication_error', message: 'bad key' } }), { status: 401, headers: { 'content-type': 'application/json' } });
    const c = confirmSend(p);
    await expect(sendPreview(on('anthropic'), p, c, { apiKey: 'bad' })).rejects.toThrow();
    await expect(sendPreview(on('anthropic'), p, c, { apiKey: 'bad' })).rejects.toThrow(/already sent/);
  });

  it('OpenAI: chat completions with a JSON schema', async () => {
    const p = buildPreview('openai', 'some-model', lines, []);
    reply = () => new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify({ rules: [{ id: 'rule.length', text: 'x 100 “Brief” three' }] }) } }] }), { status: 200 });
    const res = await sendPreview(on('openai'), p, confirmSend(p), { apiKey: 'sk-o' });
    expect(res.rules).toHaveLength(1);
    const body = JSON.parse(String(calls[0]!.init!.body));
    expect(calls[0]!.url).toBe('https://api.openai.com/v1/chat/completions');
    expect(new Headers(calls[0]!.init!.headers).get('authorization')).toBe('Bearer sk-o');
    expect(body.messages).toEqual([
      { role: 'developer', content: p.instructions },
      { role: 'user', content: p.userMessage },
    ]);
    expect(body.response_format.type).toBe('json_schema');
  });

  it('Gemini: generateContent with a JSON schema', async () => {
    const p = buildPreview('gemini', 'models/some-model', lines, []);
    reply = () => new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify({ rules: [] }) }] } }] }), { status: 200 });
    await sendPreview(on('gemini'), p, confirmSend(p), { apiKey: 'g-key' });
    expect(calls[0]!.url).toBe('https://generativelanguage.googleapis.com/v1beta/models/some-model:generateContent');
    expect(new Headers(calls[0]!.init!.headers).get('x-goog-api-key')).toBe('g-key');
    const body = JSON.parse(String(calls[0]!.init!.body));
    expect(body.systemInstruction.parts[0].text).toBe(p.instructions);
    expect(body.generationConfig.responseMimeType).toBe('application/json');
  });

  it('explains provider errors and keeps your wording', async () => {
    const p = buildPreview('openai', 'm', lines, []);
    reply = () => new Response('{}', { status: 429 });
    await expect(sendPreview(on('openai'), p, confirmSend(p), { apiKey: 'k' })).rejects.toThrow('OpenAI: The provider is rate-limiting this key. Try again in a minute. Your original wording is kept.');
    const q = buildPreview('openai', 'm', lines, []);
    reply = () => new Response(JSON.stringify({ choices: [{ message: { content: 'not json' } }] }), { status: 200 });
    await expect(sendPreview(on('openai'), q, confirmSend(q), { apiKey: 'k' })).rejects.toThrow(/not in the expected format/);
  });
});

describe('applying new wording', () => {
  it('changes only the text, never the evidence', () => {
    const out = applyPolish(lines, { rules: [{ id: 'rule.length', text: 'Keep answers to 100 words or fewer; “Brief” means three sentences.' }, { id: 'rule.custom', text: lines[1]!.text }] });
    expect(out.changed).toEqual(['rule.length']);
    expect(out.lines[0]).toEqual({ ...lines[0], text: 'Keep answers to 100 words or fewer; “Brief” means three sentences.' });
    expect(out.lines[0]!.evidence).toBe(lines[0]!.evidence);
  });

  it('rejects rewrites that drop numbers or quotes, are too long, or add rules', () => {
    const out = applyPolish(lines, {
      rules: [
        { id: 'rule.length', text: 'Keep it short.' },
        { id: 'rule.custom', text: 'y'.repeat(400) },
        { id: 'rule.new', text: 'Be nice.' },
      ],
    });
    expect(out.lines).toEqual(lines);
    expect(out.rejected.map((r) => r.reason)).toEqual(['The new wording dropped the number 100.', 'The new wording was longer than 300 characters.', 'The reply added a rule that was not asked for; it was ignored.']);
  });
});

describe('encrypted key storage', () => {
  it('round-trips with the right passphrase and refuses the wrong one', async () => {
    const storage = new MemoryKeyStorage();
    const record = await saveKey(storage, 'anthropic', 'sk-ant-secret-1234', 'correct horse');
    expect(JSON.stringify(record)).not.toContain('secret');
    expect(record.hint).toBe('1234');
    expect(await unlockKey(storage, 'anthropic', 'correct horse')).toBe('sk-ant-secret-1234');
    await expect(unlockKey(storage, 'anthropic', 'wrong horse')).rejects.toThrow('That passphrase did not unlock your key.');
    await expect(unlockKey(storage, 'openai', 'correct horse')).rejects.toThrow(/No key is saved/);
  });

  it('uses a fresh salt and IV each time, and needs a real passphrase', async () => {
    const a = await encryptKey('openai', 'k', 'passphrase1');
    const b = await encryptKey('openai', 'k', 'passphrase1');
    expect(a.salt).not.toBe(b.salt);
    expect(a.iv).not.toBe(b.iv);
    expect(await decryptKey(b, 'passphrase1')).toBe('k');
    await expect(encryptKey('openai', 'k', 'short')).rejects.toThrow('Use a passphrase of at least 8 characters.');
  });
});

describe('before and after', () => {
  const instructions = 'Default to 100 words or fewer. Ask Priya Natarajan before changing numbers.';
  const prompt = 'Draft the launch note for the team. Send questions to priya@example.com.';
  const okAnthropic = (text: string) =>
    new Response(JSON.stringify({ id: 'msg', type: 'message', role: 'assistant', model: 'claude-opus-5-5', content: [{ type: 'text', text }], stop_reason: 'end_turn', stop_sequence: null, usage: { input_tokens: 1, output_tokens: 1 } }), { status: 200, headers: { 'content-type': 'application/json' } });

  it('previews exactly two requests, after redaction', () => {
    const p = buildComparePreview('anthropic', 'claude-opus-5-5', prompt, instructions, { redact: { names: ['Priya Natarajan'] } });
    expect(p.requests.map((r) => r.label)).toEqual(['Without your instructions', 'With your instructions']);
    expect(p.requests[0].system).toBeUndefined();
    expect(p.requests[1].system).toBe(p.instructions);
    expect(p.prompt).not.toContain('priya@example.com');
    expect(p.instructions).not.toContain('Priya Natarajan');
    expect(p.redacted).toMatchObject({ email: 1, name: 1 });
    expect(() => buildComparePreview('anthropic', 'm', 'x'.repeat(4001), instructions)).toThrow(/longer than 4,000/);
  });

  it('sends nothing without a confirmation, and only what was previewed with one', async () => {
    const p = buildComparePreview('anthropic', 'claude-opus-5-5', prompt, instructions);
    await expect(sendCompare(on('anthropic'), p, undefined, { apiKey: 'sk' })).rejects.toThrow(/Nothing was sent/);
    await expect(sendCompare({ ...on('anthropic'), enabled: false }, p, confirmSend(p), { apiKey: 'sk' })).rejects.toThrow(/off/);
    expect(calls).toHaveLength(0);
    let n = 0;
    reply = () => okAnthropic(n++ === 0 ? 'A' : 'B');
    const res = await sendCompare(on('anthropic'), p, confirmSend(p), { apiKey: 'sk' });
    expect(calls).toHaveLength(2);
    const bodies = calls.map((c) => JSON.parse(String(c.init!.body)));
    const without = bodies.find((b) => !b.system)!;
    const withRules = bodies.find((b) => b.system)!;
    expect(without.messages).toEqual([{ role: 'user', content: p.prompt }]);
    expect(withRules).toMatchObject({ model: 'claude-opus-5-5', system: p.instructions, messages: [{ role: 'user', content: p.prompt }] });
    expect([res.without, res.with].sort()).toEqual(['A', 'B']);
  });

  it('OpenAI and Gemini send the instructions as the system prompt only on the second request', async () => {
    const o = buildComparePreview('openai', 'm', prompt, instructions);
    reply = () => new Response(JSON.stringify({ choices: [{ message: { content: 'ok' } }] }), { status: 200 });
    await sendCompare(on('openai'), o, confirmSend(o), { apiKey: 'k' });
    const msgs = calls.map((c) => JSON.parse(String(c.init!.body)).messages);
    expect(msgs).toContainEqual([{ role: 'user', content: o.prompt }]);
    expect(msgs).toContainEqual([{ role: 'developer', content: o.instructions }, { role: 'user', content: o.prompt }]);
    calls = [];
    const g = buildComparePreview('gemini', 'models/m', prompt, instructions);
    reply = () => new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: 'ok' }] } }] }), { status: 200 });
    const r = await sendCompare(on('gemini'), g, confirmSend(g), { apiKey: 'k' });
    expect(r).toEqual({ without: 'ok', with: 'ok' });
    expect(calls.map((c) => JSON.parse(String(c.init!.body)).systemInstruction?.parts[0].text)).toEqual(expect.arrayContaining([undefined, g.instructions]));
  });
});
