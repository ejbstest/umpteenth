import { strToU8, zipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import { detectProvider, mergeResults, parseExport, toJSONL } from '../src';
import { JsonArraySplitter, LineSplitter } from '../src/stream/json-array';
import { fixtureBytes, fixtureText } from './helpers';

describe('JsonArraySplitter', () => {
  const doc = '﻿ [ {"a":"x]}\\"y"}, [1,[2]], "str,]", 42 , true,null,{"b":{"c":[{}]}} ]';
  const expected = [{ a: 'x]}"y' }, [1, [2]], 'str,]', 42, true, null, { b: { c: [{}] } }];

  it('splits elements at every possible chunk boundary', () => {
    const bytes = new TextEncoder().encode(doc);
    for (let cut = 1; cut < bytes.length; cut++) {
      const out: unknown[] = [];
      const s = new JsonArraySplitter((b) => out.push(JSON.parse(new TextDecoder().decode(b))));
      s.push(bytes.subarray(0, cut));
      s.push(bytes.subarray(cut));
      s.end();
      expect(out, `cut at ${cut}`).toEqual(expected);
    }
  });

  it('handles multi-byte UTF-8 split across chunks', () => {
    const bytes = new TextEncoder().encode('[{"t":"café ☕ 日本"}]');
    for (let cut = 1; cut < bytes.length; cut++) {
      const out: unknown[] = [];
      const s = new JsonArraySplitter((b) => out.push(JSON.parse(new TextDecoder().decode(b))));
      s.push(bytes.subarray(0, cut));
      s.push(bytes.subarray(cut));
      s.end();
      expect(out).toEqual([{ t: 'café ☕ 日本' }]);
    }
  });

  it('reports a truncated array', () => {
    const s = new JsonArraySplitter(() => {});
    s.push(new TextEncoder().encode('[{"a":1},{"b":'));
    expect(() => s.end()).toThrow(/Unexpected end/);
  });
});

describe('LineSplitter', () => {
  it('splits LF and CRLF lines and skips blanks', () => {
    const lines: string[] = [];
    const s = new LineSplitter((b) => lines.push(new TextDecoder().decode(b)));
    const bytes = new TextEncoder().encode('a\r\n\nb\n  \nc');
    s.push(bytes.subarray(0, 2));
    s.push(bytes.subarray(2));
    s.end();
    expect(lines).toEqual(['a', 'b', 'c']);
  });
});

describe('unknown and damaged input never throws', () => {
  const cases: [string, Parameters<typeof parseExport>[0]][] = [
    ['empty string', ''],
    ['whitespace', '   \n  '],
    ['random JSON object', fixtureBytes('unknown/random.json')],
    ['plain text', fixtureBytes('unknown/notes.txt')],
    ['binary', new Uint8Array([0, 1, 2, 3, 255, 254, 0, 0])],
    ['truncated array', '[{"title":"x","mapping":{"a":'],
    ['array of numbers', '[1,2,3]'],
    ['bad JSONL lines', '{"role":"user","content":"hi"}\nnot json\n{"role":"assistant","content":"hello"}\n'],
    ['damaged zip', new Uint8Array([0x50, 0x4b, 0x03, 0x04, 1, 2, 3, 4, 5, 6, 7, 8])],
    ['lone brace', '{'],
  ];
  for (const [name, input] of cases) {
    it(name, async () => {
      const r = await parseExport(input);
      expect(r.warnings.length).toBeGreaterThan(0);
      expect(Array.isArray(r.conversations)).toBe(true);
    });
  }

  it('returns unknown with a warning for an unrecognized file', async () => {
    const r = await parseExport(fixtureBytes('unknown/random.json'));
    expect(r.provider).toBe('unknown');
    expect(r.warnings.at(-1)).toMatch(/could not recognize this file/);
  });

  it('keeps good JSONL lines around bad ones', async () => {
    const r = await parseExport('{"role":"user","content":"hi"}\nnot json\n{"role":"assistant","content":"hello"}\n');
    expect(r.conversations[0]!.messages).toHaveLength(2);
    expect(r.stats.skipped).toBe(1);
  });
});

describe('detectProvider', () => {
  it('names each provider from content, not file names', () => {
    expect(detectProvider(JSON.parse(fixtureText('chatgpt/conversations.json')))).toBe('chatgpt');
    expect(detectProvider(JSON.parse(fixtureText('claude/conversations.json')))).toBe('claude');
    expect(detectProvider(JSON.parse(fixtureText('gemini/MyActivity.json')))).toBe('gemini');
    expect(detectProvider(JSON.parse(fixtureText('generic/openai-messages.json')))).toBe('generic');
    expect(detectProvider(fixtureText('claude-code/session.jsonl'))).toBe('claude-code');
    expect(detectProvider(fixtureText('codex/rollout-2026-10-15T12-00-00-synthetic.jsonl'))).toBe('codex');
    expect(detectProvider(fixtureText('generic/chat.jsonl'))).toBe('generic');
    expect(detectProvider(fixtureText('perplexity/eu-ai-act-thread.md'))).toBe('perplexity');
  });

  it('returns unknown, never throws', () => {
    for (const v of [null, undefined, 42, 'nonsense', '{', [], {}, [1, 2], { a: { b: 1 } }, Symbol('x')]) {
      expect(detectProvider(v)).toBe('unknown');
    }
  });
});

describe('zip exports', () => {
  it('reads a ChatGPT zip, ignoring images and the HTML copy', async () => {
    const zip = zipSync({
      'conversations.json': fixtureBytes('chatgpt/conversations.json'),
      'chat.html': strToU8('<html>duplicate</html>'),
      'file-abc.png': new Uint8Array([137, 80, 78, 71]),
      'user.json': strToU8('{"email":"someone@example.com"}'),
    });
    const fromZip = await parseExport(zip);
    const raw = await parseExport(fixtureBytes('chatgpt/conversations.json'));
    expect(fromZip.conversations).toEqual(raw.conversations);
    expect(fromZip.provider).toBe('chatgpt');
  });

  it('accepts split conversations-NNN.json files', async () => {
    const all = JSON.parse(fixtureText('chatgpt/conversations.json')) as unknown[];
    const zip = zipSync({ 'conversations-000.json': strToU8(JSON.stringify(all.slice(0, 1))), 'conversations-001.json': strToU8(JSON.stringify(all.slice(1))) });
    const r = await parseExport(zip);
    expect(r.conversations).toHaveLength(3);
  });

  it('reads a Claude zip and never reads users.json', async () => {
    const zip = zipSync({
      'users.json': fixtureBytes('claude/users.json'),
      'conversations.json': fixtureBytes('claude/conversations.json'),
      'projects.json': fixtureBytes('claude/projects.json'),
    });
    const r = await parseExport(zip);
    expect(r.provider).toBe('claude');
    expect(r.conversations).toHaveLength(2);
    const json = JSON.stringify(r);
    expect(json).not.toContain('sam@example.com');
    expect(json).not.toContain('555 010 0199');
    // No conversation names a project in this fixture, so the join warns instead of guessing.
    expect(r.warnings).toContain('Claude: projects.json was found, but no conversation names its project, so project names were not attached');
  });

  it('attaches Claude project names when a conversation carries project_uuid, whichever file comes first', async () => {
    const convs = JSON.parse(fixtureText('claude/conversations.json')) as Record<string, unknown>[];
    convs[0]!.project_uuid = 'proj-0001';
    const zip = zipSync({ 'conversations.json': strToU8(JSON.stringify(convs)), 'projects.json': fixtureBytes('claude/projects.json') });
    const r = await parseExport(zip);
    expect(r.conversations.find((c) => c.id === 'claude-conv-0001')!.project).toBe('SBD project');
  });
});

describe('progress and merging', () => {
  it('reports progress in bytes and finishes with a done event', async () => {
    const bytes = fixtureBytes('chatgpt/conversations.json');
    const events: { bytesRead: number; phase: string }[] = [];
    await parseExport(bytes, { progressEvery: 256, onProgress: (p) => events.push(p) });
    expect(events.length).toBeGreaterThan(1);
    expect(events.at(-1)).toMatchObject({ phase: 'done', bytesRead: bytes.length, totalBytes: bytes.length });
  });

  it('streams a ReadableStream input', async () => {
    const bytes = fixtureBytes('claude/conversations.json');
    const stream = new ReadableStream<Uint8Array>({
      start(c) {
        for (let i = 0; i < bytes.length; i += 7) c.enqueue(bytes.subarray(i, i + 7));
        c.close();
      },
    });
    const r = await parseExport(stream);
    expect(r.conversations).toHaveLength(2);
  });

  it('merges exports into one timeline and deduplicates by provider and ID', async () => {
    const a = await parseExport(fixtureBytes('chatgpt/conversations.json'));
    const b = await parseExport(fixtureBytes('claude/conversations.json'));
    const m = mergeResults([a, b, a]);
    expect(m.provider).toBe('mixed');
    expect(m.conversations).toHaveLength(5);
    const dates = m.conversations.map((c) => c.createdAt!);
    expect([...dates].sort()).toEqual(dates);
  });

  it('writes one conversation per JSONL line', async () => {
    const r = await parseExport(fixtureBytes('claude/conversations.json'));
    const lines = toJSONL(r.conversations).trim().split('\n');
    expect(lines.map((l) => JSON.parse(l).id)).toEqual(['claude-conv-0001', 'claude-conv-0002']);
  });
});

describe('invariants across every fixture', () => {
  const all = [
    'chatgpt/conversations.json',
    'claude/conversations.json',
    'generic/chat.jsonl',
    'generic/openai-messages.json',
    'claude-code/session.jsonl',
    'codex/rollout-2026-10-15T12-00-00-synthetic.jsonl',
    'gemini/MyActivity.json',
    'perplexity/eu-ai-act-thread.md',
  ];
  for (const f of all) {
    for (const opts of [{ enableBeta: true }, { enableBeta: true, allBranches: true, includeThinking: true }]) {
      it(`${f} ${opts.allBranches ? '(all branches, thinking)' : ''}`, async () => {
        const r = await parseExport(fixtureBytes(f), opts);
        expect(r.conversations.length).toBeGreaterThan(0);
        for (const c of r.conversations) {
          const ids = new Set(c.messages.map((m) => m.id));
          expect(ids.size, 'message ids are unique').toBe(c.messages.length);
          c.messages.forEach((m, i) => {
            expect(m.index).toBe(i);
            if (m.parentId) expect(ids.has(m.parentId), `${m.id} → ${m.parentId}`).toBe(true);
            // text is exactly the joined text and code blocks, and never contains thinking
            const joined = m.blocks
              .filter((b) => b.type === 'text' || b.type === 'code')
              .map((b) => (b.type === 'text' ? b.text : b.type === 'code' ? b.code : ''))
              .join('\n\n');
            expect(m.text).toBe(joined);
            if (m.createdAt) expect(m.createdAt).toMatch(/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/);
          });
        }
      });
    }
  }
});
