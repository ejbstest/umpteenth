import { wrap, type Remote } from 'comlink';
import type { WorkerApi } from '../worker/audit.worker';

let worker: Worker | undefined;
let remote: Remote<WorkerApi> | undefined;

/** The audit worker, started on first use. */
export function auditWorker(): Remote<WorkerApi> {
  if (!remote) {
    worker = new Worker(new URL('../worker/audit.worker.ts', import.meta.url), { type: 'module', name: 'umpteenth-audit' });
    remote = wrap<WorkerApi>(worker);
  }
  return remote;
}

/** Stops the worker and drops everything it held. */
export function stopWorker(): void {
  worker?.terminate();
  worker = undefined;
  remote = undefined;
}

/** Where the ONNX runtime's WASM files are served (by this app, not a CDN). */
export const ORT_PATHS = { mjs: '/ort/ort-wasm-simd-threaded.asyncify.mjs', wasm: '/ort/ort-wasm-simd-threaded.asyncify.wasm' };
