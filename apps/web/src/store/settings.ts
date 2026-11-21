import type { EmbeddingModelId } from '@afterword/analyze/semantic';
import type { ProviderId } from '@afterword/llm';
import { create } from 'zustand';

export interface Settings {
  /** Read formats not yet checked against a real file (Gemini, Perplexity). */
  enableBeta: boolean;
  /** Names to remove before anything is shown in a preview or sent. */
  redactNames: string[];
  semantic: { enabled: boolean; model: EmbeddingModelId; matchTypes: boolean };
  llm: { enabled: boolean; provider: ProviderId; model: string; localModel: string };
  /** Block every request to another site. */
  offline: boolean;
  chatgptPlan: 'free' | 'paid';
  /** The URL printed on share cards. Empty until you set your own. */
  shareUrl: string;
}

export const DEFAULTS: Settings = {
  enableBeta: false,
  redactNames: [],
  semantic: { enabled: false, model: 'minilm-l6-v2', matchTypes: false },
  llm: { enabled: false, provider: 'anthropic', model: 'claude-opus-5-5', localModel: 'Qwen2.5-3B-Instruct-q4f16_1-MLC' },
  offline: false,
  chatgptPlan: 'free',
  shareUrl: '[afterword URL]',
};

const KEY = 'afterword.settings.v1';

function load(): Settings {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return DEFAULTS;
    const v = JSON.parse(raw) as Partial<Settings>;
    return { ...DEFAULTS, ...v, semantic: { ...DEFAULTS.semantic, ...v.semantic }, llm: { ...DEFAULTS.llm, ...v.llm } };
  } catch {
    return DEFAULTS;
  }
}

function save(s: Settings): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(s));
  } catch {
    /* storage can be unavailable (private windows); settings then last for this visit */
  }
}

interface SettingsStore extends Settings {
  update(patch: Partial<Settings>): void;
  reset(): void;
}

export const useSettings = create<SettingsStore>((set, get) => ({
  ...load(),
  update(patch) {
    set(patch);
    const { update: _u, reset: _r, ...rest } = get();
    save(rest);
  },
  reset() {
    try {
      localStorage.removeItem(KEY);
    } catch {
      /* ignore */
    }
    set(DEFAULTS);
  },
}));
