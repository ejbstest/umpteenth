import { describe, expect, it } from 'vitest';
import { parseExport } from '../src';
import { fixtureBytes, fixtureText } from './helpers';

const beta = { enableBeta: true };

describe('ChatGPT', () => {
  it('matches the snapshot (active branch)', async () => {
    const r = await parseExport(fixtureBytes('chatgpt/conversations.json'));
    expect(r).toMatchSnapshot();
  });

  it('builds the active branch from current_node and counts edits and regenerations', async () => {
    const r = await parseExport(fixtureBytes('chatgpt/conversations.json'));
    const branched = r.conversations.find((c) => c.id === 'chatgpt-branched-0001')!;
    expect(branched.messages.map((m) => m.id)).toEqual(['u1', 'a1b', 'u2b', 'a3']);
    expect(branched.edits).toBe(1);
    expect(branched.regenerations).toBe(1);
    expect(branched.branches).toBe(3);
    expect(branched.messages[3]!.blocks.some((b) => b.type === 'code' && b.language === 'text')).toBe(true);
    expect(branched.messages[1]!.model).toBe('gpt-4o');
    expect(branched.messages[2]!.parentId).toBe('a1b');
  });

  it('keeps every branch when asked, with branch numbers', async () => {
    const r = await parseExport(fixtureBytes('chatgpt/conversations.json'), { allBranches: true });
    const branched = r.conversations.find((c) => c.id === 'chatgpt-branched-0001')!;
    expect(branched.messages.map((m) => [m.id, m.branch])).toMatchSnapshot();
    expect(new Set(branched.messages.map((m) => m.id))).toEqual(new Set(['u1', 'a1', 'a1b', 'u2', 'a2', 'u2b', 'a3']));
    expect(branched.messages.filter((m) => m.branch === 0).map((m) => m.id)).toEqual(['u1', 'a1b', 'u2b', 'a3']);
  });

  it('turns tool use, images, attachments and quotes into typed blocks', async () => {
    const r = await parseExport(fixtureBytes('chatgpt/conversations.json'));
    const tools = r.conversations.find((c) => c.id === 'chatgpt-tools-0002')!;
    const types = tools.messages.flatMap((m) => m.blocks.map((b) => `${m.role}:${b.type}`));
    expect(types).toEqual(['system:text', 'user:image_ref', 'user:text', 'user:file_ref', 'assistant:tool_call', 'tool:tool_result', 'tool:citation', 'assistant:text']);
    // Custom instructions are hidden context, never the user's words.
    expect(tools.messages[0]!.role).toBe('system');
    expect(tools.entities).toEqual({ urls: ['https://example.com/budget-guide'], files: ['q2-budget.csv'], languages: [] });
  });

  it('drops thinking by default and keeps it on request', async () => {
    const off = await parseExport(fixtureBytes('chatgpt/conversations.json'));
    const on = await parseExport(fixtureBytes('chatgpt/conversations.json'), { includeThinking: true });
    const count = (r: typeof off) => r.conversations.flatMap((c) => c.messages.flatMap((m) => m.blocks)).filter((b) => b.type === 'thinking').length;
    expect(count(off)).toBe(0);
    expect(count(on)).toBe(1);
    // Thinking never leaks into message text.
    expect(on.conversations.flatMap((c) => c.messages).some((m) => m.text.includes('Column C holds'))).toBe(false);
  });

  it('counts an unknown content type as skipped, with a warning', async () => {
    const r = await parseExport(fixtureBytes('chatgpt/conversations.json'));
    expect(r.stats.skipped).toBe(1);
    expect(r.warnings).toContain('ChatGPT: skipped messages with content type "mystery_widget"');
  });
});

describe('Claude', () => {
  it('matches the snapshot, including tool and thinking blocks', async () => {
    const r = await parseExport(fixtureBytes('claude/conversations.json'), { includeThinking: true });
    expect(r).toMatchSnapshot();
    const venue = r.conversations.find((c) => c.id === 'claude-conv-0002')!;
    expect(venue.messages[1]!.blocks.map((b) => b.type)).toEqual(['thinking', 'tool_call', 'tool_result', 'text']);
  });

  it('attaches file names from attachments and files', async () => {
    const r = await parseExport(fixtureBytes('claude/conversations.json'));
    expect(r.conversations.flatMap((c) => c.entities!.files)).toEqual(['last-email.txt', 'venue-shortlist.png']);
  });
});

describe('Generic', () => {
  it('reads JSONL with role and content, grouped by conversation', async () => {
    const r = await parseExport(fixtureBytes('generic/chat.jsonl'));
    expect(r).toMatchSnapshot();
    expect(r.conversations.map((c) => c.messages.length)).toEqual([3, 2]);
  });

  it('reads OpenAI-style messages with tool calls', async () => {
    const r = await parseExport(fixtureBytes('generic/openai-messages.json'));
    expect(r).toMatchSnapshot();
    expect(r.conversations[0]!.messages.map((m) => m.role)).toEqual(['system', 'user', 'assistant', 'tool', 'assistant']);
  });
});

describe('Agent logs and beta adapters', () => {
  it('Claude Code: merges split replies, drops meta and subagent lines, marks tool results', async () => {
    const r = await parseExport(fixtureBytes('claude-code/session.jsonl'), beta);
    expect(r).toMatchSnapshot();
    const c = r.conversations[0]!;
    expect(c.title).toBe('Add CSV export to the report');
    expect(c.project).toBe('umpteenth-demo');
    // The compaction summary and the slash command are not typed prose, so they are system.
    expect(c.messages.map((m) => m.role)).toEqual(['user', 'assistant', 'tool', 'assistant', 'user', 'system', 'system']);
    expect(r.beta).toBeUndefined();
  });

  it('Codex: reads response items, marks injected context as system, ignores UI events', async () => {
    const r = await parseExport(fixtureBytes('codex/rollout-2026-10-15T12-00-00-synthetic.jsonl'), beta);
    expect(r).toMatchSnapshot();
    expect(r.conversations).toHaveLength(1);
    const c = r.conversations[0]!;
    expect(c.messages.map((m) => m.role)).toEqual(['system', 'user', 'assistant', 'tool', 'assistant', 'system', 'user', 'assistant', 'tool']);
    // Injected AGENTS.md text is split from what the person typed in the same message.
    expect(c.messages[6]!.blocks.map((b) => b.type)).toEqual(['image_ref', 'text']);
    expect(c.messages[6]!.text).toBe('Same format as this screenshot, please.');
    expect(c.messages[8]!.blocks[0]).toEqual({ type: 'tool_result', forId: 'call_b', output: 'Patched out.md' });
    expect(r.warnings).toContain('Codex: left out 1 subagent sessions, because Codex wrote their prompts');
    expect(JSON.stringify(r)).not.toContain('Review this transcript');
  });

  it('Gemini: groups prompts by time and leaves out other products', async () => {
    const r = await parseExport(fixtureBytes('gemini/MyActivity.json'), beta);
    expect(r).toMatchSnapshot();
    expect(r.conversations.map((c) => c.messages.length)).toEqual([2, 1]);
    expect(r.conversations[0]!.messages[0]!.text).toBe('Rewrite the intro for my newsletter about cycling routes');
  });

  it('Perplexity Markdown: headings are questions, links become citations', async () => {
    const r = await parseExport(fixtureBytes('perplexity/eu-ai-act-thread.md'), { ...beta, fileName: 'eu-ai-act-thread.md' });
    expect(r).toMatchSnapshot();
    expect(r.provider).toBe('perplexity');
    expect(r.conversations[0]!.messages.map((m) => m.role)).toEqual(['user', 'assistant', 'user', 'assistant']);
  });

  it('does not read beta formats unless enabled, and says how to turn them on', async () => {
    const r = await parseExport(fixtureBytes('gemini/MyActivity.json'));
    expect(r.provider).toBe('gemini');
    expect(r.conversations).toHaveLength(0);
    expect(r.warnings.join(' ')).toMatch(/Gemini is in beta.*Turn on beta formats in Settings/);
  });

  it('reads Perplexity Markdown threads by default, flagged as read by a heuristic', async () => {
    const md = await parseExport(fixtureBytes('perplexity/eu-ai-act-thread.md'));
    expect(md.conversations).toHaveLength(1);
    expect(md.beta).toBe(true);
  });

  it('reads Claude Code and Codex without the beta flag (checked against real files)', async () => {
    expect((await parseExport(fixtureBytes('claude-code/session.jsonl'))).conversations).toHaveLength(1);
    expect((await parseExport(fixtureBytes('codex/rollout-2026-10-15T12-00-00-synthetic.jsonl'))).conversations).toHaveLength(1);
  });

  it('names the provider of a file that only holds subagent sessions, without calling it unrecognized', async () => {
    const lines = fixtureText('codex/rollout-2026-10-15T12-00-00-synthetic.jsonl').trim().split('\n');
    const guardianOnly = lines.slice(lines.findIndex((l) => l.includes('codex-guardian-0002'))).join('\n');
    const r = await parseExport(guardianOnly);
    expect(r.provider).toBe('codex');
    expect(r.conversations).toHaveLength(0);
    expect(r.warnings.join(' ')).not.toMatch(/could not recognize/);
  });
});
