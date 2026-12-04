import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { detectProvider, parseExport } from '../src';

const file = fileURLToPath(new URL('../../../fixtures/perplexity/conversations.json', import.meta.url));

describe('Perplexity data export (conversations-….json)', () => {
  it('is detected without the beta switch', () => {
    expect(detectProvider(JSON.parse(readFileSync(file, 'utf8')))).toBe('perplexity');
  });

  it('reads each thread as a dated conversation with queries, answers and citations', async () => {
    const res = await parseExport(new Uint8Array(readFileSync(file)));
    expect(res.conversations).toHaveLength(2);
    const [desk, blocked] = res.conversations;
    expect(desk!.provider).toBe('perplexity');
    expect(desk!.title).toBe('Compare two standing desks');
    expect(desk!.createdAt).toBe('2026-10-02T14:00:00.000Z');
    expect(desk!.messages.map((m) => m.role)).toEqual(['user', 'assistant', 'user', 'assistant']);
    expect(desk!.messages[1]!.model).toBe('pro');
    expect(desk!.messages[1]!.blocks.filter((b) => b.type === 'citation')).toHaveLength(2);
    expect(desk!.messages[2]!.text).toBe('Shorter. Just a table.');
    // A blocked entry keeps its question and drops the empty answer.
    expect(blocked!.messages.map((m) => m.role)).toEqual(['user']);
    expect(res.warnings.join(' ')).toMatch(/never finished/);
  });
});
