import { EMBEDDING_MODELS, type EmbeddingModelId, type EmbeddingModelSpec } from './models';

export interface Embedder {
  model: EmbeddingModelSpec;
  device: 'webgpu' | 'wasm';
  embed(texts: string[]): Promise<Float32Array[]>;
  dispose(): Promise<void>;
}

export interface ModelProgress {
  phase: 'download' | 'load' | 'ready';
  loaded: number;
  total: number;
  file?: string;
}

export interface EmbedderOptions {
  device?: 'auto' | 'webgpu' | 'wasm';
  /**
   * Where the ONNX runtime's WASM files are served from. Umpteenth serves them itself, so the
   * only network request is the model download. Without this, Transformers.js uses a CDN.
   */
  wasmPaths?: { mjs: string; wasm: string };
  onProgress?: (p: ModelProgress) => void;
  batchSize?: number;
}

export function normalize(v: Float32Array): Float32Array {
  let s = 0;
  for (let i = 0; i < v.length; i++) s += v[i]! * v[i]!;
  const n = Math.sqrt(s) || 1;
  for (let i = 0; i < v.length; i++) v[i]! /= n;
  return v;
}

async function webgpuInfo(): Promise<{ ok: boolean; f16: boolean }> {
  const gpu = (globalThis.navigator as Navigator & { gpu?: { requestAdapter(): Promise<{ features: Set<string> } | null> } })?.gpu;
  if (!gpu) return { ok: false, f16: false };
  try {
    const adapter = await gpu.requestAdapter();
    return adapter ? { ok: true, f16: adapter.features.has('shader-f16') } : { ok: false, f16: false };
  } catch {
    return { ok: false, f16: false };
  }
}

/**
 * Loads an embedding model with Transformers.js (WebGPU when it helps, WASM otherwise).
 * Downloads once from the Hugging Face Hub; the browser caches the files after that.
 */
export async function createEmbedder(id: EmbeddingModelId, opts: EmbedderOptions = {}): Promise<Embedder> {
  const spec = EMBEDDING_MODELS[id];
  const tf = await import('@huggingface/transformers');
  tf.env.allowLocalModels = false;
  tf.env.allowRemoteModels = true;
  tf.env.useBrowserCache = true;
  const onnx = tf.env.backends.onnx as { wasm?: { wasmPaths?: unknown; proxy?: boolean } };
  if (opts.wasmPaths && onnx.wasm) onnx.wasm.wasmPaths = opts.wasmPaths;

  const gpu = await webgpuInfo();
  let device: 'webgpu' | 'wasm' = opts.device === 'wasm' || !spec.devices.includes('webgpu') ? 'wasm' : gpu.ok ? 'webgpu' : 'wasm';
  if (opts.device === 'webgpu' && !gpu.ok) throw new Error('WebGPU is not available in this browser. Choose WASM in Settings.');

  const files = new Map<string, { loaded: number; total: number }>();
  const progress_callback = (p: { status: string; file?: string; loaded?: number; total?: number }) => {
    if (!opts.onProgress) return;
    if (p.status === 'progress' && p.file) files.set(p.file, { loaded: p.loaded ?? 0, total: p.total ?? 0 });
    let loaded = 0;
    let total = 0;
    for (const f of files.values()) {
      loaded += f.loaded;
      total += f.total;
    }
    if (p.status === 'progress') opts.onProgress({ phase: 'download', loaded, total, ...(p.file ? { file: p.file } : {}) });
    else if (p.status === 'ready') opts.onProgress({ phase: 'ready', loaded, total });
    else if (p.status === 'done') opts.onProgress({ phase: 'load', loaded, total });
  };

  const batchSize = opts.batchSize ?? 32;
  const load = async (dev: 'webgpu' | 'wasm') => {
    const dtype = dev === 'webgpu' ? (spec.dtype.webgpu === 'q4f16' && !gpu.f16 ? 'q4' : spec.dtype.webgpu) : spec.dtype.wasm;
    if (spec.loader === 'feature-extraction') {
      const extractor = await tf.pipeline('feature-extraction', spec.repo, { device: dev, dtype: dtype as 'q8', progress_callback });
      return {
        run: async (batch: string[]) => {
          const out = await extractor(batch.map((t) => spec.prefix + t), { pooling: 'mean', normalize: true });
          const data = out.data as Float32Array;
          const dims = out.dims[1]!;
          return batch.map((_, i) => normalize(Float32Array.from(data.subarray(i * dims, i * dims + spec.dims))));
        },
        dispose: () => extractor.dispose(),
      };
    }
    const tokenizer = await tf.AutoTokenizer.from_pretrained(spec.repo, { progress_callback });
    const fileName = spec.modelFileName?.[dev];
    const model = await tf.AutoModel.from_pretrained(spec.repo, { device: dev, dtype: dtype as 'q4', progress_callback, ...(fileName ? { model_file_name: fileName } : {}) });
    return {
      run: async (batch: string[]) => {
        const inputs = await tokenizer(
          batch.map((t) => spec.prefix + t),
          { padding: true, truncation: true, max_length: 256 },
        );
        const { sentence_embedding } = (await model(inputs)) as { sentence_embedding: { data: Float32Array; dims: number[] } };
        const dims = sentence_embedding.dims[1]!;
        // Matryoshka: keep the first `spec.dims` values, then renormalize.
        return batch.map((_, i) => normalize(Float32Array.from(sentence_embedding.data.subarray(i * dims, i * dims + spec.dims))));
      },
      dispose: () => model.dispose(),
    };
  };

  let impl: Awaited<ReturnType<typeof load>>;
  try {
    impl = await load(device);
  } catch (e) {
    if (device !== 'webgpu') throw e;
    device = 'wasm';
    impl = await load('wasm');
  }
  opts.onProgress?.({ phase: 'ready', loaded: 0, total: 0 });

  return {
    model: spec,
    device,
    async embed(texts: string[]) {
      const out: Float32Array[] = [];
      for (let i = 0; i < texts.length; i += batchSize) out.push(...(await impl.run(texts.slice(i, i + batchSize))));
      return out;
    },
    async dispose() {
      await impl.dispose();
    },
  };
}
