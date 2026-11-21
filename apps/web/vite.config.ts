import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';
import { defineConfig, type Plugin } from 'vite';

/**
 * Serves the ONNX runtime's WASM files from this app at /ort/, so the semantic pass never loads
 * code from a CDN. The files come from the installed onnxruntime-web (the version Transformers.js uses).
 */
function ortFiles(): Plugin {
  const pnpm = fileURLToPath(new URL('../../node_modules/.pnpm', import.meta.url));
  const pkg = readdirSync(pnpm).find((d) => d.startsWith('onnxruntime-web@'));
  const dist = pkg ? join(pnpm, pkg, 'node_modules/onnxruntime-web/dist') : '';
  const files = ['ort-wasm-simd-threaded.asyncify.mjs', 'ort-wasm-simd-threaded.asyncify.wasm'];
  const type = (f: string) => (f.endsWith('.wasm') ? 'application/wasm' : 'text/javascript');
  return {
    name: 'afterword-ort-files',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const f = files.find((x) => req.url === `/ort/${x}`);
        if (!f || !dist) return next();
        res.setHeader('Content-Type', type(f));
        res.end(readFileSync(join(dist, f)));
      });
    },
    generateBundle() {
      if (!dist) return;
      for (const f of files) this.emitFile({ type: 'asset', fileName: `ort/${f}`, source: readFileSync(join(dist, f)) });
    },
  };
}

export default defineConfig({
  plugins: [react(), tailwindcss(), ortFiles()],
  worker: { format: 'es' },
  optimizeDeps: { exclude: ['@huggingface/transformers', '@mlc-ai/web-llm'] },
  server: { port: 5180, strictPort: true, fs: { allow: [fileURLToPath(new URL('../..', import.meta.url))] } },
  preview: { port: 5180, strictPort: true },
  build: { target: 'es2023', sourcemap: true },
});
