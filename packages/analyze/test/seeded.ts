import { buildSeededExport, type SeededExport } from '@umpteenth/fixtures';
import { mergeResults, parseExport, type NormalizedConversation } from '@umpteenth/parsers';

/** The seeded export, parsed through the real ChatGPT and Claude adapters. */
export async function seededConversations(opts: Parameters<typeof buildSeededExport>[0] = {}): Promise<{ seed: SeededExport; conversations: NormalizedConversation[] }> {
  const seed = buildSeededExport(opts);
  const a = await parseExport(JSON.stringify(seed.chatgpt));
  const b = await parseExport(JSON.stringify(seed.claude));
  return { seed, conversations: mergeResults([a, b]).conversations };
}
