import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { strToU8, zipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import { createParserApi, parseExport, redact } from '../src';
import { fixtureBytes } from './helpers';
import { networkAttempts } from './setup/no-network';

const SRC = fileURLToPath(new URL('../src', import.meta.url));

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    return statSync(p).isDirectory() ? files(p) : [p];
  });
}

const FORBIDDEN: [RegExp, string][] = [
  [/\bfetch\s*\(/, 'fetch()'],
  [/\bXMLHttpRequest\b/, 'XMLHttpRequest'],
  [/\bWebSocket\b/, 'WebSocket'],
  [/\bEventSource\b/, 'EventSource'],
  [/\bsendBeacon\b/, 'navigator.sendBeacon'],
  [/\bimportScripts\b/, 'importScripts'],
  [/\bimport\s*\(\s*['"`]https?:/, 'import() of a URL'],
  [/from\s+['"]node:(http|https|net|dns|tls|dgram)['"]/, 'Node network module'],
  [/\bRTCPeerConnection\b/, 'RTCPeerConnection'],
];

describe('no network', () => {
  it('the stubs record and block network calls', () => {
    expect(() => fetch('https://example.com')).toThrow(/not allowed/);
    expect(networkAttempts).toHaveLength(1);
    networkAttempts.length = 0;
  });

  it('parses and redacts every fixture without touching the network', async () => {
    const all = [
      'chatgpt/conversations.json',
      'claude/conversations.json',
      'generic/chat.jsonl',
      'generic/openai-messages.json',
      'claude-code/session.jsonl',
      'codex/rollout-2026-10-15T12-00-00-synthetic.jsonl',
      'gemini/MyActivity.json',
      'perplexity/eu-ai-act-thread.md',
      'redaction/seeded.jsonl',
      'unknown/random.json',
    ];
    for (const f of all) {
      const r = await parseExport(fixtureBytes(f), { enableBeta: true, allBranches: true, includeThinking: true });
      redact(r.conversations, { names: ['Priya'] });
    }
    const api = createParserApi();
    await api.parse([{ name: 'export.zip', data: zipSync({ 'conversations.json': fixtureBytes('chatgpt/conversations.json'), 'x.md': strToU8('# Hi\n\nThere') }) }], { enableBeta: true });
    await api.redact({ names: ['Dana'] });
    expect(networkAttempts).toEqual([]);
  });

  it('parser source never references a network API', () => {
    const hits: string[] = [];
    for (const f of files(SRC)) {
      const code = readFileSync(f, 'utf8')
        .replace(/\/\*[\s\S]*?\*\//g, '')
        .replace(/(^|[^:])\/\/.*$/gm, '$1');
      for (const [re, label] of FORBIDDEN) if (re.test(code)) hits.push(`${f.slice(SRC.length + 1)}: ${label}`);
    }
    expect(hits).toEqual([]);
  });

  it('runtime dependencies are only fflate and comlink', () => {
    const pkg = JSON.parse(readFileSync(fileURLToPath(new URL('../package.json', import.meta.url)), 'utf8')) as { dependencies: Record<string, string> };
    expect(Object.keys(pkg.dependencies).sort()).toEqual(['comlink', 'fflate']);
  });
});
