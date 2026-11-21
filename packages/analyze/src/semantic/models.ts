/**
 * Embedding models for the opt-in semantic pass. Repo IDs, file sizes and prompts were checked
 * against the Hugging Face Hub on 2026-11-21 (see docs/DECISIONS.md). Neither repo is gated.
 */
export type EmbeddingModelId = 'embeddinggemma-300m' | 'minilm-l6-v2';

export interface EmbeddingModelSpec {
  id: EmbeddingModelId;
  label: string;
  repo: string;
  /** Dimensions Afterword keeps. EmbeddingGemma is truncated (Matryoshka) and renormalized. */
  dims: number;
  /** Weights per device. */
  dtype: { webgpu: string; wasm: string };
  /** A different ONNX file per device, when the default one will not run there. */
  modelFileName?: { webgpu?: string; wasm?: string };
  /** Approximate one-time download in bytes, per device. */
  downloadBytes: { webgpu: number; wasm: number };
  /** Text put before each input, from the model card. */
  prefix: string;
  loader: 'sentence-embedding' | 'feature-extraction';
  /** WebGPU only helps the larger model; the small one runs on WASM everywhere. */
  devices: ('webgpu' | 'wasm')[];
  license: { name: string; url: string };
  /** Cosine similarity a message needs to an example phrase to count as that friction type. */
  typeThreshold: number;
}

export const EMBEDDING_MODELS: Record<EmbeddingModelId, EmbeddingModelSpec> = {
  'embeddinggemma-300m': {
    id: 'embeddinggemma-300m',
    label: 'EmbeddingGemma 300M',
    repo: 'onnx-community/embeddinggemma-300m-ONNX',
    dims: 256,
    dtype: { webgpu: 'q4f16', wasm: 'q4' },
    // The standard q4 file uses GatherBlockQuantized, which the WASM backend does not implement
    // ("Could not find an implementation for GatherBlockQuantized"). The repo's no_gather variant runs.
    modelFileName: { wasm: 'model_no_gather' },
    // model_q4f16.onnx(_data) 176.1 MB or model_no_gather_q4.onnx(_data) 195.1 MB, plus tokenizer files 26.2 MB.
    downloadBytes: { webgpu: 202_300_000, wasm: 221_300_000 },
    // The model card's clustering prompt ("task: clustering | query: ") collapses short messages:
    // unrelated one-line follow-ups scored 0.84–0.89 cosine with it and 0.23–0.56 without (measured
    // 2026-11-21, q4 on WASM). Afterword embeds short follow-ups, so it uses no prompt.
    prefix: '',
    loader: 'sentence-embedding',
    devices: ['webgpu', 'wasm'],
    license: { name: 'Gemma Terms of Use', url: 'https://ai.google.dev/gemma/terms' },
    typeThreshold: 0.75,
  },
  'minilm-l6-v2': {
    id: 'minilm-l6-v2',
    label: 'all-MiniLM-L6-v2 (smaller, for low-end devices)',
    repo: 'Xenova/all-MiniLM-L6-v2',
    dims: 384,
    dtype: { webgpu: 'q8', wasm: 'q8' },
    // model_quantized.onnx 23.0 MB plus tokenizer files 0.9 MB.
    downloadBytes: { webgpu: 23_900_000, wasm: 23_900_000 },
    prefix: '',
    loader: 'feature-extraction',
    devices: ['wasm'],
    license: { name: 'Apache-2.0', url: 'https://www.apache.org/licenses/LICENSE-2.0' },
    typeThreshold: 0.72,
  },
};

export const DEFAULT_MODEL: EmbeddingModelId = 'embeddinggemma-300m';
export const FALLBACK_MODEL: EmbeddingModelId = 'minilm-l6-v2';

export function formatBytes(n: number): string {
  return n >= 1e9 ? `${(n / 1e9).toFixed(1)} GB` : `${Math.round(n / 1e6)} MB`;
}

/**
 * Seconds per message, measured on WASM in Chromium on 2026-11-21 (Apple Silicon, no WebGPU).
 * WebGPU has not been measured yet, so no estimate is given for it.
 */
const SECONDS_PER_MESSAGE: Partial<Record<EmbeddingModelId, { wasm: number }>> = {
  'embeddinggemma-300m': { wasm: 333 / 649 },
  'minilm-l6-v2': { wasm: 8.2 / 649 },
};

/** EmbeddingGemma when WebGPU works; the small model otherwise, because Gemma on WASM takes about a second per message. */
export function recommendedModel(webgpu: boolean): EmbeddingModelId {
  return webgpu ? DEFAULT_MODEL : FALLBACK_MODEL;
}

/** Rough time to embed `messages` follow-ups, or undefined when it has not been measured for this device. */
export function estimateSeconds(id: EmbeddingModelId, device: 'webgpu' | 'wasm', messages: number): number | undefined {
  const rate = device === 'wasm' ? SECONDS_PER_MESSAGE[id]?.wasm : undefined;
  return rate === undefined ? undefined : Math.ceil(rate * messages);
}
