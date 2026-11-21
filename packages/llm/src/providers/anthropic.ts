import Anthropic from '@anthropic-ai/sdk';
import { betaZodOutputFormat } from '@anthropic-ai/sdk/helpers/beta/zod';
import { z } from 'zod';
import type { PolishResult, SendPreview } from '../types';

export const PolishSchema = z.object({ rules: z.array(z.object({ id: z.string(), text: z.string() })) });

function client(apiKey: string, baseURL?: string) {
  // The key is the user's own, entered in this browser; requests go straight to Anthropic.
  return new Anthropic({ apiKey, dangerouslyAllowBrowser: true, maxRetries: 1, ...(baseURL ? { baseURL } : {}) });
}

/** Rewords the rules with Claude. Refusals fall back to another model server-side ("default" routing). */
export async function anthropicPolish(preview: SendPreview, apiKey: string, opts: { baseURL?: string } = {}): Promise<PolishResult> {
  const response = await client(apiKey, opts.baseURL).beta.messages.parse({
    model: preview.model,
    max_tokens: 16000,
    betas: ['server-side-fallback-2026-07-01'],
    fallbacks: 'default',
    // Rewording a few lines is a simple task.
    output_config: { effort: 'low', format: betaZodOutputFormat(PolishSchema) },
    system: preview.instructions,
    messages: [{ role: 'user', content: preview.userMessage }],
  });
  if (response.stop_reason === 'refusal') throw new Error('Claude declined to reword these rules. Your original wording is kept.');
  if (!response.parsed_output) throw new Error('Claude’s reply was not in the expected format. Your original wording is kept.');
  return response.parsed_output;
}

/** Models your key can use, newest first. */
export async function anthropicModels(apiKey: string, opts: { baseURL?: string } = {}): Promise<string[]> {
  const ids: string[] = [];
  for await (const m of client(apiKey, opts.baseURL).models.list()) ids.push(m.id);
  return ids;
}

/**
 * One plain reply, for the before-and-after comparison: the same request you would make in a chat,
 * once without and once with your instructions as the system prompt.
 */
export async function anthropicChat(model: string, system: string | undefined, user: string, apiKey: string, opts: { baseURL?: string } = {}): Promise<string> {
  const response = await client(apiKey, opts.baseURL).messages.create({
    model,
    max_tokens: 4096,
    ...(system ? { system } : {}),
    messages: [{ role: 'user', content: user }],
  });
  if (response.stop_reason === 'refusal') return 'Claude declined to answer this prompt.';
  return response.content.flatMap((b) => (b.type === 'text' ? [b.text] : [])).join('');
}
