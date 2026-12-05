/**
 * Records a short launch video (1280 × 800, about 50 seconds) with captions, from a synthetic
 * export, so no real data is ever recorded: landing, import, the step-by-step audit, the report,
 * the fixes, and the Wrapped card.
 *
 *   pnpm exec tsx e2e/record-video.ts [out.mp4]
 *
 * Needs the production build served on port 5181 and ffmpeg on the PATH.
 */
import { buildSeededExport } from '@umpteenth/fixtures';
import { chromium, type Page } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { strToU8, zipSync } from 'fflate';

const BASE = process.env.BASE ?? 'http://localhost:5181';
const OUT = process.argv[2] ?? 'umpteenth-demo.mp4';
const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** A caption bar along the bottom of the page, set with the CSSOM (the page's CSP allows it). */
async function caption(page: Page, text: string) {
  await page.evaluate((t) => {
    let el = document.getElementById('video-caption');
    if (!el) {
      el = document.createElement('div');
      el.id = 'video-caption';
      Object.assign(el.style, {
        position: 'fixed', left: '50%', bottom: '32px', transform: 'translateX(-50%)', zIndex: '9999',
        background: 'rgba(22, 32, 58, 0.94)', color: '#eef1f5', padding: '14px 26px', borderRadius: '999px',
        font: '600 22px "Atkinson Hyperlegible Next", system-ui, sans-serif', boxShadow: '0 8px 30px rgba(0,0,0,0.18)',
        transition: 'opacity 250ms', whiteSpace: 'nowrap',
      });
      document.body.appendChild(el);
    }
    el.style.opacity = '0';
    setTimeout(() => {
      el!.textContent = t;
      el!.style.opacity = '1';
    }, 150);
  }, text);
}

async function smoothScroll(page: Page, to: number, ms = 1600) {
  const from = await page.evaluate(() => window.scrollY);
  const steps = Math.round(ms / 40);
  for (let i = 1; i <= steps; i++) {
    const t = i / steps;
    const e = t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
    await page.evaluate((y) => window.scrollTo(0, y), from + (to - from) * e);
    await pause(40);
  }
}

async function main() {
  const dir = mkdtempSync(join(tmpdir(), 'umpteenth-video-'));
  const browser = await chromium.launch();
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 }, recordVideo: { dir, size: { width: 1280, height: 800 } } });
  const page = await context.newPage();
  const s = buildSeededExport({ conversations: 420, seed: 20261204, claudeShare: 0.35 });
  const zip = Buffer.from(zipSync({ 'conversations.json': strToU8(JSON.stringify(s.chatgpt)), 'user.json': strToU8('{"email":"someone@example.com"}') }));

  await page.goto(`${BASE}/`);
  await page.evaluate(() => document.fonts.ready);
  await caption(page, 'You keep re-explaining yourself to AI.');
  await pause(3200);
  await caption(page, 'Umpteenth finds where, and writes the fix.');
  await pause(2800);

  await page.goto(`${BASE}/import`);
  await caption(page, 'Drop in your ChatGPT, Claude or Perplexity history.');
  await pause(1800);
  await page.getByTestId('file-input').setInputFiles({ name: 'chatgpt-export.zip', mimeType: 'application/zip', buffer: zip });
  const run = page.getByRole('button', { name: /^Run the audit on/ });
  await run.waitFor({ timeout: 60_000 });
  await pause(1600);
  await run.click();
  await caption(page, 'It audits everything in your browser. Nothing is uploaded.');
  await page.waitForURL(/\/report$/, { timeout: 60_000 });

  await caption(page, 'See what you keep correcting, and how often.');
  await pause(3600);
  const patterns = await page.locator('#what-title').evaluate((el) => el.getBoundingClientRect().top + window.scrollY - 140);
  await smoothScroll(page, patterns);
  await caption(page, 'Every pattern, with your own words as evidence.');
  await pause(3200);

  // The fixes panel sits beside the patterns on the report; stay in the app (a reload clears the audit).
  await caption(page, 'Get the fixes, ready to paste.');
  await pause(2200);
  await page.getByRole('button', { name: 'CLAUDE.md', exact: true }).first().click();
  await caption(page, 'Custom instructions, CLAUDE.md rules, memory and skills.');
  await pause(3200);

  await page.getByRole('link', { name: 'Make my AI Wrapped' }).click();
  await page.evaluate(() => document.fonts.ready);
  await caption(page, 'Share your 2026 AI Wrapped.');
  await pause(1200);
  const card = await page.getByTestId('card-preview').evaluate((el) => el.getBoundingClientRect().top + window.scrollY - 40);
  await smoothScroll(page, card, 1400);
  await pause(2800);
  await caption(page, 'umpteenth.app · free and open source');
  await pause(3200);

  await context.close();
  await browser.close();
  const webm = readdirSync(dir).find((f) => f.endsWith('.webm'));
  if (!webm) throw new Error('No video was recorded');
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', join(dir, webm), '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '20', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', OUT]);
  console.log(`Wrote ${OUT}`);
}

void main();
