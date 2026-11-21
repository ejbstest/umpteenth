export type ProviderId = 'webllm' | 'anthropic' | 'openai' | 'gemini';

export interface ProviderInfo {
  id: ProviderId;
  label: string;
  /** Where text goes when you send. "This device" for the local model. */
  destination: string;
  /** Hosts the browser contacts; listed in the preview and allowed by the CSP only once a key is saved. */
  hosts: string[];
  needsKey: boolean;
  defaultModel: string;
}

export const PROVIDERS: Record<ProviderId, ProviderInfo> = {
  webllm: {
    id: 'webllm',
    label: 'Local model in this browser',
    destination: 'This device. The model runs in your browser; nothing is sent.',
    // Model files download once from these hosts; prompts never leave the device.
    hosts: ['huggingface.co', 'raw.githubusercontent.com'],
    needsKey: false,
    defaultModel: 'Qwen2.5-3B-Instruct-q4f16_1-MLC',
  },
  anthropic: {
    id: 'anthropic',
    label: 'Anthropic (your API key)',
    destination: 'api.anthropic.com',
    hosts: ['api.anthropic.com'],
    needsKey: true,
    defaultModel: 'claude-opus-5-5',
  },
  openai: {
    id: 'openai',
    label: 'OpenAI (your API key)',
    destination: 'api.openai.com',
    hosts: ['api.openai.com'],
    needsKey: true,
    // No default: the model list comes from your account, so Afterword never guesses an ID.
    defaultModel: '',
  },
  gemini: {
    id: 'gemini',
    label: 'Google Gemini (your API key)',
    destination: 'generativelanguage.googleapis.com',
    hosts: ['generativelanguage.googleapis.com'],
    needsKey: true,
    defaultModel: '',
  },
};

/** One rule to polish. Only its wording is sent and replaced; its evidence never changes. */
export interface PolishLine {
  id: string;
  text: string;
}

export interface PolishResult {
  rules: PolishLine[];
}

/** Everything a request will contain, shown to you before anything is sent. */
export interface SendPreview {
  /** Unique per preview. A confirmation is bound to it. */
  id: string;
  provider: ProviderId;
  model: string;
  destination: string;
  /** The instruction Afterword sends with your text. */
  instructions: string;
  /** The rules to reword, after redaction. */
  lines: PolishLine[];
  /** Examples of your own words included for context, after redaction. */
  snippets: string[];
  /** The exact user message, as sent. */
  userMessage: string;
  /** What redaction removed from this preview, by type. */
  redacted: Record<string, number>;
  /** Approximate size of what is sent. */
  bytes: number;
}

/** Proof that you pressed Send on a specific preview. Created only by `confirmSend`. */
export interface Confirmation {
  readonly previewId: string;
  readonly at: string;
}

export interface LlmSettings {
  /** Off unless you turn it on. */
  enabled: boolean;
  provider?: ProviderId;
  model?: string;
  /** Example snippets to include for context. 0 sends rules only. */
  snippets?: number;
}

export const DEFAULT_SETTINGS: LlmSettings = { enabled: false, snippets: 3 };
