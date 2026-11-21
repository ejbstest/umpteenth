import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';
import { defineConfig, type Plugin } from 'vite';
import { migrateLocalStorage, RENAMED_LOCAL_KEYS, SHARE_URL_RENAME } from './src/storage/migrate';
import { allowedConnect, boot, HOSTS, KEYS_KEY, metaTemplate, readInput, SECURITY_HEADERS, serviceWorker, SETTINGS_KEY } from './src/security/policy';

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
    name: 'umpteenth-ort-files',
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

/**
 * Production only: /boot.js writes the page's security policy before the app loads, and /sw.js is
 * the service worker with the list of files to keep for offline use. Both are generated from
 * src/security/policy.ts, so the hosts live in one place. Also drops the copy of the ONNX runtime
 * WASM that Transformers.js emits: the app loads it from /ort/.
 */
function security(): Plugin {
  let outDir = 'dist';
  return {
    name: 'umpteenth-security',
    apply: 'build',
    configResolved(c) {
      outDir = c.build.outDir.startsWith('/') ? c.build.outDir : join(c.root, c.build.outDir);
    },
    transformIndexHtml() {
      return [{ tag: 'script', attrs: { src: '/boot.js' }, injectTo: 'head' }];
    },
    generateBundle(_o, bundle) {
      for (const name of Object.keys(bundle)) if (/^assets\/ort-wasm.*\.wasm$/.test(name)) delete bundle[name];
    },
    writeBundle(_o, bundle) {
      const bootCfg = { settingsKey: SETTINGS_KEY, keysKey: KEYS_KEY, hosts: HOSTS, template: metaTemplate(), renames: RENAMED_LOCAL_KEYS, shareUrl: SHARE_URL_RENAME };
      writeFileSync(join(outDir, 'boot.js'), `(${boot.toString()})(${JSON.stringify(bootCfg)}, ${allowedConnect.toString()}, ${readInput.toString()}, ${migrateLocalStorage.toString()});\n`);
      // Everything an audit needs offline. The local-model library and the model runtime are large
      // and only used once you turn them on; they are kept when first used instead.
      const precache = ['/', '/index.html', '/favicon.svg', ...Object.keys(bundle).filter((f) => !f.endsWith('.map') && !f.endsWith('.html') && f.startsWith('assets/') && (bundle[f]!.type === 'asset' ? (bundle[f] as { source: string | Uint8Array }).source.length : (bundle[f] as { code: string }).code.length) < 2_000_000).map((f) => `/${f}`)].sort();
      const version = createHash('sha256').update(precache.join('\n')).digest('hex').slice(0, 12);
      writeFileSync(join(outDir, 'sw.js'), `(${serviceWorker.toString()})(${JSON.stringify({ version, precache, hosts: HOSTS })}, ${allowedConnect.toString()});\n`);
    },
  };
}

export default defineConfig({
  plugins: [react(), tailwindcss(), ortFiles(), security()],
  worker: { format: 'es' },
  optimizeDeps: { exclude: ['@huggingface/transformers', '@mlc-ai/web-llm'] },
  server: { port: 5180, strictPort: true, fs: { allow: [fileURLToPath(new URL('../..', import.meta.url))] } },
  // The same headers as netlify.toml, so production tests see the real policy.
  preview: { port: 5181, strictPort: true, headers: SECURITY_HEADERS },
  build: { target: 'es2023', sourcemap: true },
});
