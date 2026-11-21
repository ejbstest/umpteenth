import { readFileSync } from 'node:fs';
import { migrateLocalStorage, RENAMED_LOCAL_KEYS, SHARE_URL_RENAME } from '../src/storage/migrate';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { allowedConnect, boot, HOSTS, KEYS_KEY, metaPolicy, metaTemplate, needsReload, NO_INPUT, readInput, SECURITY_HEADERS, serviceWorker, SETTINGS_KEY, type PolicyInput } from '../src/security/policy';

const settings = (s: object) => JSON.stringify(s);

describe('what the policy allows', () => {
  it('allows nothing beyond this site by default', () => {
    expect(allowedConnect(NO_INPUT, HOSTS)).toEqual([]);
    expect(metaPolicy(NO_INPUT)).toContain("connect-src 'self' data: blob:;");
  });

  it('allows model hosts only with semantic analysis or a local model on', () => {
    expect(allowedConnect({ ...NO_INPUT, semantic: true }, HOSTS)).toEqual(HOSTS.models);
    expect(allowedConnect({ ...NO_INPUT, localModel: true }, HOSTS)).toEqual([...HOSTS.models, ...HOSTS.localModels]);
  });

  it('allows a provider only once a key is saved, and nothing at all offline', () => {
    expect(allowedConnect({ ...NO_INPUT, keys: ['anthropic'] }, HOSTS)).toEqual(['https://api.anthropic.com']);
    expect(allowedConnect({ ...NO_INPUT, keys: ['nope'] }, HOSTS)).toEqual([]);
    expect(allowedConnect({ offline: true, semantic: true, localModel: true, keys: ['anthropic', 'openai'] }, HOSTS)).toEqual([]);
  });

  it('reads settings defensively', () => {
    expect(readInput(null, null)).toEqual(NO_INPUT);
    expect(readInput('{bad', 'not json')).toEqual(NO_INPUT);
    expect(readInput(settings({ offline: true, semantic: { enabled: true }, llm: { enabled: true, provider: 'webllm' } }), '["anthropic", 3, "<x>"]')).toEqual({ offline: true, semantic: true, localModel: true, keys: ['anthropic'] });
    expect(readInput(settings({ llm: { enabled: false, provider: 'webllm' } }), null).localModel).toBe(false);
  });

  it('knows when a setting needs a reload to take effect', () => {
    const base: PolicyInput = { ...NO_INPUT };
    expect(needsReload(base, { ...base, keys: ['openai'] })).toEqual(['https://api.openai.com']);
    expect(needsReload({ ...base, keys: ['openai'] }, base)).toEqual([]);
    expect(needsReload({ ...base, offline: true, keys: ['openai'] }, { ...base, keys: ['openai'] })).toEqual(['https://api.openai.com']);
  });
});

describe('the boot script', () => {
  afterEach(() => vi.unstubAllGlobals());
  it('writes the meta policy from saved settings before the app loads, moving keys saved under the old name first', () => {
    // Saved by the previous version, under the product's old name.
    const store = new Map([
      [RENAMED_LOCAL_KEYS[0]![0], settings({ semantic: { enabled: false }, llm: { enabled: true, provider: 'anthropic' } })],
      [RENAMED_LOCAL_KEYS[1]![0], '["anthropic"]'],
    ]);
    const appended: { httpEquiv: string; content: string }[] = [];
    vi.stubGlobal('localStorage', { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) });
    vi.stubGlobal('document', { createElement: () => ({ httpEquiv: '', content: '' }), head: { appendChild: (m: { httpEquiv: string; content: string }) => appended.push(m) } });
    vi.stubGlobal('window', {});
    // Run it the way the build does: from its source text.
    const run = new Function('cfg', 'allowed', 'read', 'migrate', `(${boot.toString()})(cfg, allowed, read, migrate)`);
    run({ settingsKey: SETTINGS_KEY, keysKey: KEYS_KEY, hosts: HOSTS, template: metaTemplate(), renames: RENAMED_LOCAL_KEYS, shareUrl: SHARE_URL_RENAME }, allowedConnect, readInput, new Function(`return (${migrateLocalStorage.toString()})`)());
    expect(appended).toHaveLength(1);
    expect(appended[0]!.httpEquiv).toBe('Content-Security-Policy');
    expect(appended[0]!.content).toBe(metaPolicy({ ...NO_INPUT, keys: ['anthropic'] }));
    expect(appended[0]!.content).toContain("connect-src 'self' data: blob: https://api.anthropic.com;");
    expect(appended[0]!.content).not.toContain('frame-ancestors');
    expect([...store.keys()].sort()).toEqual([KEYS_KEY, SETTINGS_KEY].sort());
  });
});

describe('the service worker', () => {
  afterEach(() => vi.unstubAllGlobals());

  function start() {
    const handlers = new Map<string, (e: unknown) => void>();
    const store = new Map<string, Response>();
    const cache = { addAll: vi.fn(async () => undefined), put: async (k: string | Request, r: Response) => void store.set(typeof k === 'string' ? k : k.url, r), match: async (k: string) => store.get(k)?.clone() };
    vi.stubGlobal('self', { addEventListener: (t: string, f: (e: unknown) => void) => handlers.set(t, f), skipWaiting: async () => undefined, clients: { claim: async () => undefined }, location: { origin: 'https://umpteenth.test' } });
    vi.stubGlobal('caches', { open: async () => cache, keys: async () => [], match: async () => undefined, delete: async () => true });
    const network = vi.fn(async () => new Response('net'));
    vi.stubGlobal('fetch', network);
    new Function('cfg', 'allowed', `(${serviceWorker.toString()})(cfg, allowed)`)({ version: 't', precache: ['/'], hosts: HOSTS }, allowedConnect);
    const fetchEvent = async (url: string) => {
      let res: Promise<Response> | Response | undefined;
      handlers.get('fetch')!({ request: new Request(url), respondWith: (r: Promise<Response>) => (res = r) });
      return res ? await res : undefined;
    };
    const message = async (input: PolicyInput) => {
      let done: Promise<unknown> = Promise.resolve();
      handlers.get('message')!({ data: { type: 'policy', input }, waitUntil: (p: Promise<unknown>) => (done = p) });
      await done;
    };
    return { fetchEvent, message, network };
  }

  it('blocks other sites unless your settings allow them, and blocks all of them offline', async () => {
    const sw = start();
    expect((await sw.fetchEvent('https://huggingface.co/model.onnx'))!.type).toBe('error');
    await sw.message({ ...NO_INPUT, semantic: true });
    expect(await (await sw.fetchEvent('https://huggingface.co/model.onnx'))!.text()).toBe('net');
    expect(await (await sw.fetchEvent('https://us.aws.cdn.hf.co/x'))!.text()).toBe('net');
    expect((await sw.fetchEvent('https://hf.co.evil.example/x'))!.type).toBe('error');
    expect((await sw.fetchEvent('https://api.anthropic.com/v1/messages'))!.type).toBe('error');
    await sw.message({ ...NO_INPUT, semantic: true, offline: true });
    expect((await sw.fetchEvent('https://huggingface.co/model.onnx'))!.type).toBe('error');
    expect(sw.network).toHaveBeenCalledTimes(2);
  });
});

describe('netlify.toml', () => {
  it('sends the same security headers as the app expects', () => {
    const toml = readFileSync(new URL('../../../netlify.toml', import.meta.url), 'utf8');
    for (const [k, v] of Object.entries(SECURITY_HEADERS)) expect(toml, k).toContain(`    ${k} = "${v}"`);
    expect(toml).toContain('publish = "apps/web/dist"');
  });
});
