/**
 * OpenAI Chat Completions, called directly from the browser with your key.
 * Shape checked against the API reference on 2026-11-21: POST /v1/chat/completions,
 * `Authorization: Bearer`, `developer` role, `response_format: {type: "json_schema", json_schema: {name, schema, strict}}`,
 * text in `choices[0].message.content`.
 * TODO(VERIFY): GET /v1/models response shape (`data[].id`) against the reference.
 */
import type { PolishResult, SendPreview } from '../types';
import { parsePolish, POLISH_JSON_SCHEMA } from './schema';

const BASE = 'https://api.openai.com/v1';

async function failIfBad(res: Response, provider: string, after = ' Your original wording is kept.'): Promise<void> {
  if (res.ok) return;
  const hint = res.status === 401 ? 'The key was not accepted. Check it in Settings.' : res.status === 429 ? 'The provider is rate-limiting this key. Try again in a minute.' : `The provider returned an error (${res.status}).`;
  throw new Error(`${provider}: ${hint}${after}`);
}

export async function openaiPolish(preview: SendPreview, apiKey: string, opts: { base?: string } = {}): Promise<PolishResult> {
  const res = await fetch(`${opts.base ?? BASE}/chat/completions`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model: preview.model,
      messages: [
        { role: 'developer', content: preview.instructions },
        { role: 'user', content: preview.userMessage },
      ],
      response_format: { type: 'json_schema', json_schema: { name: 'polished_rules', schema: POLISH_JSON_SCHEMA, strict: true } },
    }),
  });
  await failIfBad(res, 'OpenAI');
  const body = (await res.json()) as { choices?: { message?: { content?: string | null } }[] };
  return parsePolish(body.choices?.[0]?.message?.content, 'OpenAI');
}

export async function openaiModels(apiKey: string, opts: { base?: string } = {}): Promise<string[]> {
  const res = await fetch(`${opts.base ?? BASE}/models`, { headers: { Authorization: `Bearer ${apiKey}` } });
  await failIfBad(res, 'OpenAI');
  const body = (await res.json()) as { data?: { id: string }[] };
  return (body.data ?? []).map((m) => m.id).sort();
}

export { failIfBad };

/** One plain chat reply, for the before-and-after comparison. */
export async function openaiChat(model: string, system: string | undefined, user: string, apiKey: string, opts: { base?: string } = {}): Promise<string> {
  const res = await fetch(`${opts.base ?? BASE}/chat/completions`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ model, messages: [...(system ? [{ role: 'developer', content: system }] : []), { role: 'user', content: user }] }),
  });
  await failIfBad(res, 'OpenAI', '');
  const body = (await res.json()) as { choices?: { message?: { content?: string | null; refusal?: string | null } }[] };
  const m = body.choices?.[0]?.message;
  return m?.content ?? m?.refusal ?? '';
}
