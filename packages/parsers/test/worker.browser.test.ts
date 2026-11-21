/**
 * M1 acceptance: a 300 MB synthetic export parses in a Web Worker, reports progress,
 * and never blocks the main thread for more than 200 ms.
 * Runs in real Chromium (Vitest browser mode). The export is generated in memory.
 */
import { LargeChatGptExport } from '@afterword/fixtures';
import { proxy, wrap } from 'comlink';
import { expect, it } from 'vitest';
import type { FileProgress, ParserApi } from '../src';

const TARGET = 300 * 1024 * 1024;

it('parses a 300 MB export in a worker without freezing the page', async () => {
  // Build the file first. This part runs on the main thread on purpose and is not measured.
  const gen = new LargeChatGptExport({ targetBytes: TARGET, chunkBytes: 4 << 20 });
  const parts: BlobPart[] = [];
  for (const c of gen.chunks()) parts.push(c as BlobPart);
  const file = new File(parts, 'conversations.json', { type: 'application/json' });
  parts.length = 0;
  expect(file.size).toBeGreaterThanOrEqual(TARGET);

  const worker = new Worker(new URL('../src/worker.ts', import.meta.url), { type: 'module' });
  const api = wrap<ParserApi>(worker);

  // Let the generation task finish, so it is not counted below.
  await new Promise((r) => setTimeout(r, 100));

  // Watch the main thread while the worker parses.
  const watchFrom = performance.now();
  const longTasks: number[] = [];
  const observer = new PerformanceObserver((list) => {
    for (const e of list.getEntries()) if (e.startTime >= watchFrom) longTasks.push(e.duration);
  });
  observer.observe({ type: 'longtask', buffered: false });
  let maxGap = 0;
  let last = performance.now();
  const heartbeat = setInterval(() => {
    const now = performance.now();
    maxGap = Math.max(maxGap, now - last);
    last = now;
  }, 20);

  const progress: FileProgress[] = [];
  const started = performance.now();
  const summary = await api.parse([{ name: file.name, data: file }], {}, proxy((p: FileProgress) => void progress.push(p)));
  const elapsed = performance.now() - started;

  clearInterval(heartbeat);
  observer.disconnect();
  worker.terminate();

  console.log(
    `300 MB parse: ${(file.size / 1048576).toFixed(0)} MiB, ${summary.stats.conversations} conversations, ${summary.stats.messages} messages in ${(elapsed / 1000).toFixed(1)} s; ` +
      `${progress.length} progress events; longest main-thread task ${Math.max(0, ...longTasks).toFixed(0)} ms; longest heartbeat gap ${maxGap.toFixed(0)} ms`,
  );

  expect(summary.provider).toBe('chatgpt');
  expect(summary.stats.conversations).toBe(gen.conversations);
  expect(summary.stats.messages).toBe(gen.messages);
  expect(summary.stats.skipped).toBe(0);

  // Progress: many events, bytes only go up, and the last one says done at the full size.
  expect(progress.length).toBeGreaterThan(100);
  for (let i = 1; i < progress.length; i++) expect(progress[i]!.bytesRead).toBeGreaterThanOrEqual(progress[i - 1]!.bytesRead);
  expect(progress.at(-1)).toMatchObject({ phase: 'done', bytesRead: file.size, totalBytes: file.size });

  // The UI stays responsive.
  expect(Math.max(0, ...longTasks)).toBeLessThanOrEqual(200);
  expect(maxGap).toBeLessThan(250);
});

it('control: the long-task observer does see a blocked main thread', async () => {
  const seen: number[] = [];
  const observer = new PerformanceObserver((list) => {
    for (const e of list.getEntries()) seen.push(e.duration);
  });
  observer.observe({ type: 'longtask', buffered: false });
  await new Promise((r) => setTimeout(r, 0));
  const end = performance.now() + 300;
  while (performance.now() < end) {
    /* block on purpose */
  }
  await new Promise((r) => setTimeout(r, 100));
  observer.disconnect();
  expect(Math.max(0, ...seen)).toBeGreaterThan(250);
});
