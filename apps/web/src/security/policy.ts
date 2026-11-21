/**
 * What Umpteenth may contact, in one place. Three layers use it:
 *
 * 1. The HTTP Content-Security-Policy (netlify.toml, and the preview server): the outer limit,
 *    every host any part of the app could ever need. It also governs the audit worker.
 * 2. A `<meta>` policy written at page load by the boot script, from your settings and saved keys:
 *    model hosts only with semantic analysis or a local model on, a provider's API only once a key
 *    for it is saved, and nothing but this site in offline mode. Policies intersect, so this
 *    narrows the first. A page can't loosen its own policy, so allowing a new host takes a reload.
 * 3. The service worker applies the same allowlist to every request, workers included, at once.
 *
 * `allowedConnect`, `readInput`, `boot` and `serviceWorker` are written to run on their own: the
 * build turns them into /boot.js and /sw.js with Function.prototype.toString, so they must not use
 * anything from outside their own bodies and parameters.
 */

export interface PolicyInput {
  offline: boolean;
  semantic: boolean;
  /** Wording polish with a model running in this browser. */
  localModel: boolean;
  /** Providers you saved an API key for. */
  keys: string[];
}

export interface HostConfig {
  /** Where model files come from (Hugging Face, and its CDN, which varies by region). Measured 2026-11-21. */
  models: string[];
  /** Extra hosts for local wording-polish models (WebLLM's model libraries). */
  localModels: string[];
  providers: Record<string, string[]>;
}

export const HOSTS: HostConfig = {
  models: ['https://huggingface.co', 'https://*.huggingface.co', 'https://*.hf.co'],
  localModels: ['https://raw.githubusercontent.com'],
  providers: {
    anthropic: ['https://api.anthropic.com'],
    openai: ['https://api.openai.com'],
    gemini: ['https://generativelanguage.googleapis.com'],
  },
};

export const SETTINGS_KEY = 'umpteenth.settings.v1';
/** Providers with a saved key (names only; the keys themselves are encrypted in IndexedDB). */
export const KEYS_KEY = 'umpteenth.keys.v1';

export const NO_INPUT: PolicyInput = { offline: false, semantic: false, localModel: false, keys: [] };

/** Hosts the page and its workers may connect to, beyond this site. */
export function allowedConnect(input: PolicyInput, hosts: HostConfig): string[] {
  if (input.offline) return [];
  const out: string[] = [];
  if (input.semantic || input.localModel) out.push(...hosts.models);
  if (input.localModel) out.push(...hosts.localModels);
  for (const k of input.keys) out.push(...(hosts.providers[k] ?? []));
  return out.filter((h, i) => out.indexOf(h) === i);
}

/** The policy input from what is saved in this browser. Anything unreadable counts as off. */
export function readInput(settingsRaw: string | null, keysRaw: string | null): PolicyInput {
  let s: { offline?: unknown; semantic?: { enabled?: unknown }; llm?: { enabled?: unknown; provider?: unknown } } = {};
  let k: unknown = [];
  try {
    s = JSON.parse(settingsRaw ?? '{}') ?? {};
  } catch {
    s = {};
  }
  try {
    k = JSON.parse(keysRaw ?? '[]');
  } catch {
    k = [];
  }
  return {
    offline: s.offline === true,
    semantic: s.semantic?.enabled === true,
    localModel: s.llm?.enabled === true && s.llm?.provider === 'webllm',
    keys: Array.isArray(k) ? k.filter((x): x is string => typeof x === 'string' && /^[a-z]+$/.test(x)) : [],
  };
}

function directives(connect: string[], forMeta: boolean): string {
  const d: [string, string][] = [
    ['default-src', "'self'"],
    // WebAssembly (the parsers' zip reader stays JS; the model runtimes compile WASM).
    ['script-src', "'self' 'wasm-unsafe-eval'"],
    ['style-src', "'self'"],
    // React's style attributes (bar widths, progress).
    ['style-src-attr', "'unsafe-inline'"],
    // The share card is drawn from a data: URL; downloads are blob: URLs.
    ['img-src', "'self' data: blob:"],
    ['font-src', "'self'"],
    ['connect-src', ["'self'", 'data:', 'blob:', ...connect].join(' ')],
    ['worker-src', "'self' blob:"],
    ['manifest-src', "'self'"],
    ['object-src', "'none'"],
    ['base-uri', "'none'"],
    ['form-action', "'none'"],
  ];
  // frame-ancestors is ignored in a <meta> policy, so it is only sent as a header.
  if (!forMeta) d.push(['frame-ancestors', "'none'"]);
  return d.map(([k, v]) => `${k} ${v}`).join('; ');
}

/** Every host any setting could allow: the outer limit, sent as a header. */
export function allHosts(hosts: HostConfig = HOSTS): string[] {
  return allowedConnect({ offline: false, semantic: true, localModel: true, keys: Object.keys(hosts.providers) }, hosts);
}

export const headerPolicy = (hosts: HostConfig = HOSTS) => directives(allHosts(hosts), false);
export const metaPolicy = (input: PolicyInput, hosts: HostConfig = HOSTS) => directives(allowedConnect(input, hosts), true);
/** The meta policy with a placeholder for connect-src hosts, filled in by the boot script. */
export const metaTemplate = () => directives(['__HOSTS__'], true);

/** Security headers for every response (netlify.toml and the preview server). */
export const SECURITY_HEADERS: Record<string, string> = {
  'Content-Security-Policy': headerPolicy(),
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'X-Frame-Options': 'DENY',
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Cross-Origin-Resource-Policy': 'same-origin',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), payment=(), usb=()',
};

/** True when the page's policy would block a host your settings now allow, so a reload is needed. */
export function needsReload(current: PolicyInput, wanted: PolicyInput, hosts: HostConfig = HOSTS): string[] {
  const now = new Set(allowedConnect(current, hosts));
  return allowedConnect(wanted, hosts).filter((h) => !now.has(h));
}

// ---------------------------------------------------------------- runs as /boot.js

export interface BootConfig {
  settingsKey: string;
  keysKey: string;
  hosts: HostConfig;
  template: string;
  /** Local keys renamed with the product, moved before the settings are read. */
  renames: [string, string][];
  shareUrl: [string, string];
}

type Migrate = (store: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>, renames: [string, string][], shareUrl: [string, string]) => number;

/** Writes the meta policy before the app loads, and records what it allowed. */
export function boot(cfg: BootConfig, allowed: typeof allowedConnect, read: typeof readInput, migrate?: Migrate): void {
  let input: PolicyInput;
  try {
    migrate?.(localStorage, cfg.renames, cfg.shareUrl);
  } catch {
    /* storage blocked */
  }
  try {
    input = read(localStorage.getItem(cfg.settingsKey), localStorage.getItem(cfg.keysKey));
  } catch {
    input = read(null, null);
  }
  const meta = document.createElement('meta');
  meta.httpEquiv = 'Content-Security-Policy';
  meta.content = cfg.template.replace('__HOSTS__', allowed(input, cfg.hosts).join(' ')).replace(/ +;/g, ';');
  document.head.appendChild(meta);
  (window as unknown as { __umpteenthPolicy: PolicyInput }).__umpteenthPolicy = input;
}

// ---------------------------------------------------------------- runs as /sw.js

export interface ServiceWorkerConfig {
  version: string;
  precache: string[];
  hosts: HostConfig;
}

/**
 * Offline use and request blocking. Same-origin files are served from the cache when the network
 * is gone. A request to another site goes through only if the allowlist from your settings has its
 * host; in offline mode, none does.
 */
type SwEvent = Event & { waitUntil(p: Promise<unknown>): void; respondWith(r: Promise<Response> | Response): void; request: Request; data?: unknown };
interface SwScope {
  addEventListener(type: string, fn: (e: SwEvent) => void): void;
  skipWaiting(): Promise<void>;
  clients: { claim(): Promise<void> };
  location: Location;
}

export function serviceWorker(cfg: ServiceWorkerConfig, allowed: typeof allowedConnect): void {
  const sw = self as unknown as SwScope;
  const CACHE = `umpteenth-app-${cfg.version}`;
  const POLICY = 'umpteenth-policy';
  let input: PolicyInput | undefined;
  const off: PolicyInput = { offline: false, semantic: false, localModel: false, keys: [] };

  const load = async (): Promise<PolicyInput> => {
    if (input) return input;
    try {
      const r = await (await caches.open(POLICY)).match('/__policy');
      input = r ? ((await r.json()) as PolicyInput) : off;
    } catch {
      input = off;
    }
    return input;
  };
  const matches = (url: URL, pattern: string): boolean => {
    const wild = pattern.includes('://*.');
    const p = new URL(pattern.replace('://*.', '://'));
    if (url.protocol !== p.protocol) return false;
    return wild ? url.hostname.endsWith(`.${p.hostname}`) : url.host === p.host;
  };

  sw.addEventListener('install', (e) => {
    e.waitUntil(
      caches
        .open(CACHE)
        .then((c) => c.addAll(cfg.precache))
        .then(() => sw.skipWaiting()),
    );
  });
  sw.addEventListener('activate', (e) => {
    e.waitUntil(
      (async () => {
        for (const k of await caches.keys()) if (k.startsWith('umpteenth-app-') && k !== CACHE) await caches.delete(k);
        await sw.clients.claim();
      })(),
    );
  });
  sw.addEventListener('message', (e) => {
    const d = e.data as { type?: string; input?: PolicyInput } | undefined;
    if (d?.type !== 'policy' || !d.input) return;
    input = d.input;
    e.waitUntil(caches.open(POLICY).then((c) => c.put('/__policy', new Response(JSON.stringify(d.input), { headers: { 'content-type': 'application/json' } }))));
  });
  sw.addEventListener('fetch', (e) => {
    const url = new URL(e.request.url);
    if (url.protocol === 'data:' || url.protocol === 'blob:') return;
    if (url.origin !== sw.location.origin) {
      e.respondWith(
        (async () => {
          const i = await load();
          if (!allowed(i, cfg.hosts).some((p) => matches(url, p))) return Response.error();
          return fetch(e.request);
        })(),
      );
      return;
    }
    if (e.request.method !== 'GET') return;
    if (e.request.mode === 'navigate') {
      // The network first, so a new version is picked up; the cached page when offline.
      e.respondWith(fetch(e.request).catch(async () => (await caches.match('/index.html', { ignoreVary: true })) ?? Response.error()));
      return;
    }
    e.respondWith(
      (async () => {
        // Hashed files never vary; a server's "Vary: Origin" must not hide them from fetch().
        const hit = await caches.match(e.request, { ignoreVary: true });
        if (hit) return hit;
        const res = await fetch(e.request);
        // Hashed files never change, so anything else the app loads (a lazy screen, the model
        // runtime) is kept for offline use too.
        if (res.ok && (url.pathname.startsWith('/assets/') || url.pathname.startsWith('/ort/'))) await (await caches.open(CACHE)).put(e.request, res.clone());
        return res;
      })(),
    );
  });
}
