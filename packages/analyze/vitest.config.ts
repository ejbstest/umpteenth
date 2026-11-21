import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { playwright } from '@vitest/browser-playwright';
import { defineConfig } from 'vitest/config';

// The ONNX runtime WASM files, served by the test server so only the model comes from the network.
const pnpmDir = join(import.meta.dirname, '../../node_modules/.pnpm');
const ortPkg = readdirSync(pnpmDir).find((d) => d.startsWith('onnxruntime-web@'));
const ortDist = ortPkg ? join(pnpmDir, ortPkg, 'node_modules/onnxruntime-web/dist/') : '';

export default defineConfig({
  optimizeDeps: { include: ['idb', 'comlink', 'fflate'], exclude: ['@huggingface/transformers'] },
  define: {
    __ORT_DIST__: JSON.stringify(`/@fs${ortDist}`),
    // Set UMPTEENTH_GEMMA=1 to also test EmbeddingGemma (a 200 MB download).
    __RUN_GEMMA__: JSON.stringify(process.env.UMPTEENTH_GEMMA === '1'),
  },
  test: {
    projects: [
      { extends: true, test: { name: 'node', environment: 'node', include: ['test/**/*.test.ts'], exclude: ['test/**/*.browser.test.ts'] } },
      {
        extends: true,
        test: {
          name: 'browser',
          include: ['test/**/*.browser.test.ts'],
          testTimeout: 600_000,
          hookTimeout: 1_200_000,
          browser: { enabled: true, headless: true, provider: playwright(), instances: [{ browser: 'chromium' }] },
        },
      },
    ],
  },
});
