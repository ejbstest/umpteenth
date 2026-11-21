/** Writes the small synthetic fixtures to disk. Run: pnpm --filter @afterword/fixtures build */
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chatgptExport, claudeCodeJsonl, claudeExport, codexJsonl, geminiActivity, genericJsonl, openaiMessages, perplexityMarkdown, redactionSeed } from './small.ts';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const write = (rel: string, data: unknown) => {
  const path = join(root, rel);
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, typeof data === 'string' ? data : JSON.stringify(data, null, 2) + '\n');
  console.log('wrote', rel);
};

write('chatgpt/conversations.json', chatgptExport());
const claude = claudeExport();
write('claude/conversations.json', claude.conversations);
write('claude/projects.json', claude.projects);
write('claude/users.json', claude.users);
write('generic/chat.jsonl', genericJsonl());
write('generic/openai-messages.json', openaiMessages());
write('claude-code/session.jsonl', claudeCodeJsonl());
write('codex/rollout-2026-10-15T12-00-00-synthetic.jsonl', codexJsonl());
write('gemini/MyActivity.json', geminiActivity());
write('perplexity/eu-ai-act-thread.md', perplexityMarkdown());
const seed = redactionSeed();
write('redaction/seeded.jsonl', seed.messages.map((m) => JSON.stringify(m)).join('\n') + '\n');
write('unknown/random.json', { hello: 'world', items: [1, 2, 3] });
write('unknown/notes.txt', 'Just a plain note with no conversation in it.\n');
