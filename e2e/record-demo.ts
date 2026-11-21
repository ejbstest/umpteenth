/**
 * Records the README's demo GIF: 1280 × 800 at 2×, about 15 seconds. Drop an export, run the
 * audit, watch the Signature draw in, open the voice pattern, copy the rule.
 *
 *   pnpm exec tsx e2e/record-demo.ts            → docs/demo.gif
 *
 * Uses the production build (it builds and serves it on port 5181 if nothing is there) and a
 * synthetic export, so no real data is ever recorded. Frames are screenshots; each GIF frame holds
 * only the part of the screen that changed, so the file stays small.
 */
import { buildSeededExport } from '@afterword/fixtures';
import { chromium, type Page } from '@playwright/test';
import { spawn, type ChildProcess } from 'node:child_process';
import { strToU8, zipSync } from 'fflate';
import gifenc from 'gifenc';
import { writeFileSync } from 'node:fs';
import { GifWriter } from 'omggif';
import { PNG } from 'pngjs';

const { applyPalette, quantize } = gifenc;
const BASE = process.env.BASE ?? 'http://localhost:5181';
const OUT = process.argv[2] ?? 'docs/demo.gif';
const WIDTH = 1280;
const HEIGHT = 800;
const SCALE = 2;

async function reachable(): Promise<boolean> {
  try {
    return (await fetch(BASE)).ok;
  } catch {
    return false;
  }
}

async function serve(): Promise<ChildProcess | undefined> {
  if (await reachable()) return undefined;
  const p = spawn('sh', ['-c', 'pnpm --filter @afterword/web build && pnpm --filter @afterword/web exec vite preview --port 5181 --strictPort'], { stdio: 'inherit' });
  for (let i = 0; i < 240 && !(await reachable()); i++) await new Promise((r) => setTimeout(r, 500));
  if (!(await reachable())) throw new Error(`The app did not start at ${BASE}`);
  return p;
}

const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function scrollTo(page: Page, selector: string, offset = 120) {
  const target = await page.locator(selector).first().evaluate((el, o) => el.getBoundingClientRect().top + window.scrollY - o, offset);
  const start = await page.evaluate(() => window.scrollY);
  const steps = 18;
  for (let i = 1; i <= steps; i++) {
    const t = i / steps;
    const eased = t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2;
    await page.evaluate((y) => window.scrollTo(0, y), start + (target - start) * eased);
    await pause(30);
  }
}

/** The story, about 15 seconds. */
async function act(page: Page, zip: Buffer) {
  await pause(2200);
  // A real drag can't be scripted, so the file is handed to the drop zone's file input.
  await page.getByTestId('file-input').setInputFiles({ name: 'chatgpt-export.zip', mimeType: 'application/zip', buffer: zip });
  const run = page.getByRole('button', { name: /^Run the audit on/ });
  await run.waitFor({ timeout: 30_000 });
  await pause(1300);
  await run.click();
  await page.waitForURL(/\/report$/);
  await pause(2600); // the Signature draws in
  await scrollTo(page, '#what-title');
  await pause(900);
  await page.getByRole('button', { name: /^See all \d+ with details$/ }).first().click();
  await page.getByRole('dialog').waitFor();
  await pause(2800);
  await page.keyboard.press('Escape');
  await pause(500);
  await page.getByRole('button', { name: /^Copy all \w+ rules?$/ }).click();
  await pause(2600);
}

interface Frame {
  x: number;
  y: number;
  w: number;
  h: number;
  rgba: Uint8Array;
  delay: number;
}

function changedBox(a: Uint8Array, b: Uint8Array, w: number, h: number) {
  let x0 = w;
  let y0 = h;
  let x1 = -1;
  let y1 = -1;
  const A = new Uint32Array(a.buffer, a.byteOffset, a.length / 4);
  const B = new Uint32Array(b.buffer, b.byteOffset, b.length / 4);
  for (let y = 0; y < h; y++) {
    const row = y * w;
    for (let x = 0; x < w; x++) {
      if (A[row + x] !== B[row + x]) {
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        if (y > y1) y1 = y;
      }
    }
  }
  return x1 < 0 ? undefined : { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 };
}

function crop(src: Uint8Array, w: number, box: { x: number; y: number; w: number; h: number }): Uint8Array {
  const out = new Uint8Array(box.w * box.h * 4);
  for (let y = 0; y < box.h; y++) out.set(src.subarray(((box.y + y) * w + box.x) * 4, ((box.y + y) * w + box.x + box.w) * 4), y * box.w * 4);
  return out;
}

function encode(shots: { at: number; png: Buffer }[]): Uint8Array {
  const first = PNG.sync.read(shots[0]!.png);
  const w = first.width;
  const h = first.height;
  const frames: Frame[] = [];
  let prev: Uint8Array | undefined;
  shots.forEach((s, i) => {
    const rgba = new Uint8Array(PNG.sync.read(s.png).data);
    const delay = Math.max(2, Math.round(((shots[i + 1]?.at ?? s.at + 1500) - s.at) / 10));
    const box = prev ? changedBox(prev, rgba, w, h) : { x: 0, y: 0, w, h };
    if (!box) frames[frames.length - 1]!.delay += delay;
    else frames.push({ ...box, rgba: crop(rgba, w, box), delay });
    prev = rgba;
  });
  const buf = new Uint8Array(w * h * 4 * 4);
  const gif = new GifWriter(buf, w, h, { loop: 0 });
  for (const f of frames) {
    const palette = quantize(f.rgba, 256);
    const index = applyPalette(f.rgba, palette);
    // GIF palettes have a power-of-two length.
    let size = 2;
    while (size < palette.length) size *= 2;
    const flat = Array.from({ length: size }, (_, i) => {
      const c = palette[i] ?? [0, 0, 0];
      return (c[0]! << 16) | (c[1]! << 8) | c[2]!;
    });
    gif.addFrame(f.x, f.y, f.w, f.h, index, { palette: flat, delay: f.delay, disposal: 1 });
  }
  console.log(`${shots.length} screenshots, ${frames.length} frames`);
  return buf.subarray(0, gif.end());
}

async function main() {
  const server = await serve();
  const browser = await chromium.launch();
  try {
    const context = await browser.newContext({ viewport: { width: WIDTH, height: HEIGHT }, deviceScaleFactor: SCALE, reducedMotion: 'no-preference' });
    await context.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: BASE });
    const page = await context.newPage();
    page.on('pageerror', (e) => console.error(`Page error: ${e.message}`));
    page.on('console', (m) => m.type() === 'error' && console.error(`Console: ${m.text()}`));
    const s = buildSeededExport({ conversations: 300, seed: 20261121, claudeShare: 0 });
    const zip = Buffer.from(zipSync({ 'conversations.json': strToU8(JSON.stringify(s.chatgpt)) }));
    await page.goto(`${BASE}/import`);
    await page.locator('main').waitFor();
    await page.evaluate(() => document.fonts.ready);

    const shots: { at: number; png: Buffer }[] = [];
    let recording = true;
    const capture = (async () => {
      while (recording) {
        try {
          shots.push({ at: Date.now(), png: await page.screenshot({ type: 'png', animations: 'allow', caret: 'hide' }) });
        } catch {
          break;
        }
      }
    })();
    try {
      await act(page, zip);
    } catch (e) {
      console.error(`Stopped at ${page.url()}`);
      throw e;
    } finally {
      recording = false;
      await capture;
    }
    const t = (shots.at(-1)!.at - shots[0]!.at) / 1000;
    const gif = encode(shots);
    writeFileSync(OUT, gif);
    console.log(`${OUT}: ${WIDTH * SCALE}×${HEIGHT * SCALE}, ${t.toFixed(1)} s, ${(gif.length / 1024 / 1024).toFixed(1)} MB`);
  } finally {
    await browser.close();
    server?.kill();
  }
}

void main().catch((e) => {
  console.error(e);
  process.exit(1);
});
