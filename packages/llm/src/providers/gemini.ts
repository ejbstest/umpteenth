/**
 * Gemini API, called directly from the browser with your key.
 * Checked against the API reference on 2026-11-21: POST /v1beta/models/{model}:generateContent with
 * `contents`, `systemInstruction`, `generationConfig.responseMimeType` and `responseJsonSchema`;
 * text in `candidates[].content.parts[].text`; GET /v1beta/models lists models (`name`,
 * `supportedGenerationMethods`).
 * TODO(VERIFY): the `x-goog-api-key` header (used in Google's examples; the reference pages read did not state it).
 */
import type { PolishResult, SendPreview } from '../types';
import { failIfBad } from './openai';
import { parsePolish, POLISH_JSON_SCHEMA } from './schema';

const BASE = 'https://generativelanguage.googleapis.com/v1beta';

export async function geminiPolish(preview: SendPreview, apiKey: string, opts: { base?: string } = {}): Promise<PolishResult> {
  const model = preview.model.replace(/^models\//, '');
  const res = await fetch(`${opts.base ?? BASE}/models/${encodeURIComponent(model)}:generateContent`, {
    method: 'POST',
    headers: { 'x-goog-api-key': apiKey, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: preview.instructions }] },
      contents: [{ role: 'user', parts: [{ text: preview.userMessage }] }],
      generationConfig: { responseMimeType: 'application/json', responseJsonSchema: POLISH_JSON_SCHEMA },
    }),
  });
  await failIfBad(res, 'Gemini');
  const body = (await res.json()) as { candidates?: { content?: { parts?: { text?: string }[] } }[] };
  const text = body.candidates?.[0]?.content?.parts?.map((p) => p.text ?? '').join('');
  return parsePolish(text, 'Gemini');
}

export async function geminiModels(apiKey: string, opts: { base?: string } = {}): Promise<string[]> {
  const res = await fetch(`${opts.base ?? BASE}/models`, { headers: { 'x-goog-api-key': apiKey } });
  await failIfBad(res, 'Gemini');
  const body = (await res.json()) as { models?: { name: string; supportedGenerationMethods?: string[] }[] };
  return (body.models ?? []).filter((m) => m.supportedGenerationMethods?.includes('generateContent')).map((m) => m.name.replace(/^models\//, ''));
}

/** One plain chat reply, for the before-and-after comparison. */
export async function geminiChat(model: string, system: string | undefined, user: string, apiKey: string, opts: { base?: string } = {}): Promise<string> {
  const id = model.replace(/^models\//, '');
  const res = await fetch(`${opts.base ?? BASE}/models/${encodeURIComponent(id)}:generateContent`, {
    method: 'POST',
    headers: { 'x-goog-api-key': apiKey, 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...(system ? { systemInstruction: { parts: [{ text: system }] } } : {}), contents: [{ role: 'user', parts: [{ text: user }] }] }),
  });
  await failIfBad(res, 'Gemini', '');
  const body = (await res.json()) as { candidates?: { content?: { parts?: { text?: string }[] } }[] };
  return body.candidates?.[0]?.content?.parts?.map((p) => p.text ?? '').join('') ?? '';
}
