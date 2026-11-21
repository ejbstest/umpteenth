/**
 * A local model in the browser (WebGPU), through WebLLM. Model IDs, memory needs and libraries
 * come from WebLLM's own prebuilt list; download sizes were measured from each model's file
 * manifest on 2026-11-21.
 */
import type { PolishResult, SendPreview } from '../types';
import { parsePolish, POLISH_JSON_SCHEMA } from './schema';

export interface LocalModel {
  id: string;
  label: string;
  /** One-time download in bytes (weights, tokenizer and model library). */
  downloadBytes: number;
  /** GPU memory WebLLM says it needs. */
  vramMB: number;
}

export const LOCAL_MODELS: LocalModel[] = [
  { id: 'Qwen2.5-3B-Instruct-q4f16_1-MLC', label: 'Qwen 2.5 3B', downloadBytes: 1_742_000_000, vramMB: 2505 },
  { id: 'Llama-3.2-3B-Instruct-q4f16_1-MLC', label: 'Llama 3.2 3B', downloadBytes: 1_814_000_000, vramMB: 2264 },
  { id: 'gemma-4-E2B-it-q4f16_1-MLC', label: 'Gemma 4 E2B', downloadBytes: 2_836_000_000, vramMB: 3387 },
  { id: 'Qwen2.5-1.5B-Instruct-q4f16_1-MLC', label: 'Qwen 2.5 1.5B (for less GPU memory)', downloadBytes: 875_000_000, vramMB: 1630 },
];

export function webgpuAvailable(): boolean {
  return typeof navigator !== 'undefined' && 'gpu' in navigator;
}

type Engine = Awaited<ReturnType<typeof import('@mlc-ai/web-llm').CreateMLCEngine>>;
const engines = new Map<string, Promise<Engine>>();

/** Loads (downloading once) a local model. */
export async function loadLocalModel(id: string, onProgress?: (p: { progress: number; text: string }) => void): Promise<Engine> {
  if (!webgpuAvailable()) throw new Error('This browser has no WebGPU, so a local model cannot run here. Use Chrome or Edge on a recent computer, or your own API key.');
  if (!LOCAL_MODELS.some((m) => m.id === id)) throw new Error(`Unknown local model: ${id}`);
  let e = engines.get(id);
  if (!e) {
    e = import('@mlc-ai/web-llm').then((w) => w.CreateMLCEngine(id, onProgress ? { initProgressCallback: (r) => onProgress({ progress: r.progress, text: r.text }) } : {}));
    engines.set(id, e);
    e.catch(() => engines.delete(id));
  }
  return e;
}

export async function webllmPolish(preview: SendPreview, onProgress?: (p: { progress: number; text: string }) => void): Promise<PolishResult> {
  const engine = await loadLocalModel(preview.model, onProgress);
  const reply = await engine.chat.completions.create({
    messages: [
      { role: 'system', content: preview.instructions },
      { role: 'user', content: preview.userMessage },
    ],
    response_format: { type: 'json_object', schema: JSON.stringify(POLISH_JSON_SCHEMA) },
    temperature: 0.3,
  });
  return parsePolish(reply.choices[0]?.message?.content, 'The local model');
}

/** One plain chat reply on this device, for the before-and-after comparison. */
export async function webllmChat(model: string, system: string | undefined, user: string, onProgress?: (p: { progress: number; text: string }) => void): Promise<string> {
  const engine = await loadLocalModel(model, onProgress);
  const reply = await engine.chat.completions.create({
    messages: [...(system ? [{ role: 'system' as const, content: system }] : []), { role: 'user' as const, content: user }],
    temperature: 0.7,
  });
  return reply.choices[0]?.message?.content ?? '';
}
