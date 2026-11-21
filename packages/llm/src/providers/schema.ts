import type { PolishResult } from '../types';

/** JSON Schema for the polish reply, for providers that take one directly. */
export const POLISH_JSON_SCHEMA = {
  type: 'object',
  properties: {
    rules: {
      type: 'array',
      items: {
        type: 'object',
        properties: { id: { type: 'string' }, text: { type: 'string' } },
        required: ['id', 'text'],
        additionalProperties: false,
      },
    },
  },
  required: ['rules'],
  additionalProperties: false,
} as const;

/** Parses and checks a JSON reply. Throws a plain-language error when it is not usable. */
export function parsePolish(text: string | null | undefined, provider: string): PolishResult {
  const bad = new Error(`${provider}’s reply was not in the expected format. Your original wording is kept.`);
  if (!text) throw bad;
  let value: unknown;
  try {
    value = JSON.parse(text.replace(/^```(?:json)?\s*|\s*```$/g, ''));
  } catch {
    throw bad;
  }
  const rules = (value as { rules?: unknown }).rules;
  if (!Array.isArray(rules) || rules.some((r) => !r || typeof r.id !== 'string' || typeof r.text !== 'string')) throw bad;
  return { rules: rules.map((r: { id: string; text: string }) => ({ id: r.id, text: r.text })) };
}
