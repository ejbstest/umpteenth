import { strToU8, zipSync } from 'fflate';
import { buildSeededExport } from '@afterword/fixtures';
import { expect, it } from 'vitest';
import { createAuditApi } from '../src';

it('parses, redacts and analyzes inside one API, returning only summaries and reports', async () => {
  const seed = buildSeededExport({ conversations: 120 });
  const zip = zipSync({ 'conversations.json': strToU8(JSON.stringify(seed.chatgpt)) });
  const api = createAuditApi();
  const progress: number[] = [];
  const summary = await api.parse([{ name: 'chatgpt.zip', data: zip }], {}, (p) => progress.push(p.bytesRead));
  expect(summary.provider).toBe('chatgpt');
  expect(summary.conversations[0]).not.toHaveProperty('messages.0');
  expect(progress.length).toBeGreaterThan(0);
  const redaction = await api.redact({ names: ['Dana', 'Priya'] });
  expect(redaction.byType.name).toBeGreaterThan(0);
  const steps: number[] = [];
  const report = await api.analyze({ timeZone: 'UTC' }, (done) => steps.push(done));
  expect(report.totals.conversations).toBe(summary.stats.conversations);
  expect(report.types.find((t) => t.id === 'voice')!.count).toBeGreaterThan(0);
  expect(steps.at(-1)).toBe(summary.stats.conversations);
  // Redacted names never come back in quotes.
  expect(JSON.stringify(report.types.map((t) => t.examples))).not.toMatch(/\bDana\b|\bPriya\b/);
  await expect(api.promote(0, 'Anything')).rejects.toThrow(/Run the semantic pass first/);
  await api.clear();
  expect(await api.report()).toBeUndefined();
});
