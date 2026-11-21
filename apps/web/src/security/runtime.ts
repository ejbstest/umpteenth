import { create } from 'zustand';
import { useSettings, type Settings } from '../store/settings';
import { KEYS_KEY, type PolicyInput } from './policy';

function readKeys(): string[] {
  try {
    const v = JSON.parse(localStorage.getItem(KEYS_KEY) ?? '[]') as unknown;
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

/** Providers with a saved key, mirrored from IndexedDB so the boot script can read them at load. */
export const useSavedKeys = create<{ providers: string[]; set(providers: string[]): void }>((set) => ({
  providers: readKeys(),
  set(providers) {
    try {
      localStorage.setItem(KEYS_KEY, JSON.stringify(providers));
    } catch {
      /* private windows */
    }
    set({ providers });
  },
}));

export function policyInput(s: Pick<Settings, 'offline' | 'semantic' | 'llm'>, keys: string[]): PolicyInput {
  return { offline: s.offline, semantic: s.semantic.enabled, localModel: s.llm.enabled && s.llm.provider === 'webllm', keys };
}

/** What the page's policy allowed when it loaded. Undefined in development, where there is no boot script. */
export function loadedPolicy(): PolicyInput | undefined {
  return (window as unknown as { __afterwordPolicy?: PolicyInput }).__afterwordPolicy;
}

function wanted(): PolicyInput {
  return policyInput(useSettings.getState(), useSavedKeys.getState().providers);
}

async function tellServiceWorker(input: PolicyInput) {
  try {
    const reg = await navigator.serviceWorker.ready;
    reg.active?.postMessage({ type: 'policy', input });
    navigator.serviceWorker.controller?.postMessage({ type: 'policy', input });
  } catch {
    /* no service worker */
  }
}

/** Offline mode takes effect at once: a stricter policy can always be added, never removed. */
function tightenForOffline() {
  if (document.querySelector('meta[data-offline-policy]')) return;
  const meta = document.createElement('meta');
  meta.httpEquiv = 'Content-Security-Policy';
  meta.content = "connect-src 'self' data: blob:";
  meta.dataset.offlinePolicy = '';
  document.head.appendChild(meta);
}

/** Registers the service worker and keeps it, and the page's policy, in step with your settings. */
export function startSecurity(): void {
  if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return;
  void navigator.serviceWorker.register('/sw.js').catch(() => undefined);
  let last = '';
  const sync = () => {
    const input = wanted();
    const key = JSON.stringify(input);
    if (key === last) return;
    last = key;
    if (input.offline) tightenForOffline();
    void tellServiceWorker(input);
  };
  sync();
  useSettings.subscribe(sync);
  useSavedKeys.subscribe(sync);
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    last = '';
    sync();
  });
}

/** The policy this page enforces now: what it loaded with, made stricter if offline mode was turned on since. */
export function effectivePolicy(): PolicyInput | undefined {
  const loaded = loadedPolicy();
  if (!loaded) return undefined;
  return document.querySelector('meta[data-offline-policy]') ? { ...loaded, offline: true } : loaded;
}
