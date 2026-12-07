import { strToU8, zipSync } from 'fflate';
import { expect, it } from 'vitest';
import { createParserApi, parseExport } from '../src';
import { garden, paddedClaudeZip } from './claude.fixture';

it('traces the last branch through suppressed and empty nodes without exposing fallback text', async () => {
  const parsed = await parseExport(JSON.stringify(garden));
  const c = parsed.conversations[0]!;
  expect(c.messages.map((m) => [m.id, m.parentId, m.text])).toEqual([
    ['ask', undefined, 'Where can we grow pears?'],
    ['answer', 'ask', 'Try the roof.'],
    ['detail', 'answer', 'How much light?'],
    ['tools', 'detail', ''],
    ['reply', 'tools', 'Give them six hours.'],
  ]);
  expect(c.messages.map((m) => m.index)).toEqual([0, 1, 2, 3, 4]);
  expect(c.messages[3]!.blocks.map((b) => b.type)).toEqual(['tool_call', 'tool_result']);
  expect(JSON.stringify(parsed)).not.toMatch(/Hidden|Private|Earlier branch/);
  expect(c).toMatchObject({ branches: 2, regenerations: 1 });
});

it('retains explicit thinking and alternate branches with valid parent IDs', async () => {
  const result = await parseExport(zipSync({ 'conversations.json': strToU8(JSON.stringify(garden)) }),
    { includeThinking: true, allBranches: true });
  const messages = result.conversations[0]!.messages;
  expect(messages.map((m) => m.id)).toEqual(['ask', 'think', 'answer', 'detail', 'tools', 'reply', 'old']);
  expect(messages[1]).toMatchObject({ text: '', blocks: [{ type: 'thinking', text: 'Private reasoning' }] });
  expect(messages[2]).toMatchObject({ branch: 0, parentId: 'think' });
  expect(messages.at(-1)).toMatchObject({ branch: 1, parentId: 'ask' });
  expect(messages.every((m) => !m.parentId || messages.some((p) => p.id === m.parentId))).toBe(true);
});

it('keeps the visible prefix when the final turn is an invisible child of a different branch', async () => {
  const chat = garden[0]!;
  const result = await parseExport(JSON.stringify([{ ...chat, chat_messages: [
    ...chat.chat_messages.slice(0, 2),
    { uuid: 'last', parent_message_uuid: 'ask', sender: 'assistant', content: [{ type: 'thinking', thinking: 'Hidden' }] },
  ] }]));
  expect(result.conversations[0]!.messages.map((m) => m.id)).toEqual(['ask']);
});

it('ignores an unlinked empty trailer without discarding the linked conversation', async () => {
  const chat = garden[0]!;
  const result = await parseExport(JSON.stringify([{ ...chat, chat_messages: [
    ...chat.chat_messages, { uuid: 'blank', sender: 'assistant', content: [] },
  ] }]));
  expect(result.conversations[0]!.messages.map((m) => m.id)).toEqual(['ask', 'answer', 'detail', 'tools', 'reply']);
});

it('allows exactly 192 MiB of actual ZIP output across entries and files, then rejects the entire over-budget selection', async () => {
  const api = createParserApi();
  const data = paddedClaudeZip();
  const files = Array.from({ length: 6 }, (_, i) => ({ name: 'part-' + i + '.zip', data }));
  const atLimit = await api.parse(files);
  expect(atLimit.conversations.map((c) => c.id)).toEqual(['garden', 'terrace']);
  expect(atLimit.warnings).toEqual([]);
  const extra = { name: 'extra.zip', data: zipSync({ 'extra.json': strToU8(' ') }) };
  const oversized = await api.parse([...files, extra]);
  expect(oversized.warnings.join(' ')).toMatch(/192 MiB/);
  expect(oversized.stats.conversations).toBe(0);
  expect(await api.getConversations()).toEqual([]);
  expect((await api.parse(files.slice(0, 1))).stats.conversations).toBe(2);
}, 30000);
