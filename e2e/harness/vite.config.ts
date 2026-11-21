import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';

const repo = fileURLToPath(new URL('../..', import.meta.url));

export default defineConfig({
  root: fileURLToPath(new URL('.', import.meta.url)),
  define: { 'import.meta.env.VITE_DESIGN_DIR': JSON.stringify(`${repo}docs/design`) },
  server: { fs: { allow: [repo] } },
});
