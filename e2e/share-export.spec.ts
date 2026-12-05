/**
 * M5 acceptance: the share card downloads as a PNG of exactly 1080 × 1350 or 1200 × 630, and the
 * PNG matches the card on screen (rendered at 1:1 on /card) within a small pixel-diff tolerance,
 * checked over the whole card and over the text areas on their own.
 */
import { expect, test, type Download, type Page } from '@playwright/test';
import { readFileSync, writeFileSync } from 'node:fs';
import pixelmatch from 'pixelmatch';
import { PNG } from 'pngjs';
import { open } from './helpers';

// An image can't carry subpixel (LCD) text smoothing, so the PNG always has grayscale edges. Linux
// Chromium draws on-screen text with LCD smoothing; turn it off here so the screen capture is
// compared like with like. macOS never uses LCD text, so this changes nothing there.
test.use({ launchOptions: { args: ['--disable-lcd-text'] } });

const SIZES = [
  { id: 'portrait', label: 'Portrait, 1080 × 1350', width: 1080, height: 1350 },
  { id: 'wide', label: 'Wide, 1200 × 630', width: 1200, height: 630 },
] as const;

async function png(download: Download): Promise<PNG> {
  return PNG.sync.read(readFileSync((await download.path())!));
}

function crop(p: PNG, x: number, y: number, w: number, h: number): PNG {
  const c = new PNG({ width: w, height: h });
  PNG.bitblt(p, c, x, y, w, h, 0, 0);
  return c;
}

function diffRatio(a: PNG, b: PNG, out?: string): number {
  const diff = new PNG({ width: a.width, height: a.height });
  const n = pixelmatch(a.data, b.data, diff.data, a.width, a.height, { threshold: 0.1 });
  if (out) writeFileSync(out, PNG.sync.write(diff));
  return n / (a.width * a.height);
}

/** The card as the screen draws it, at 1:1. */
async function onScreen(page: Page, size: string, theme: string): Promise<PNG> {
  await page.setViewportSize({ width: 1300, height: 1450 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto(`/card?demo=reference&size=${size}&theme=${theme}`);
  await page.locator('[data-ready="true"]').waitFor();
  await page.evaluate(() => document.fonts.ready);
  return PNG.sync.read(await page.locator('svg').first().screenshot({ animations: 'disabled' }));
}

for (const size of SIZES) {
  for (const theme of ['ink', 'mist'] as const) {
    test(`the ${size.id} ${theme} card downloads as an exact PNG that matches the screen`, async ({ page }, info) => {
      await open(page, '/share?demo=reference');
      // The /card reference page draws the Signature card, so compare that one.
      await page.getByLabel(/^Signature:/).check();
      await page.getByLabel(size.label).check();
      await page.getByLabel(theme === 'ink' ? 'Ink' : 'Mist', { exact: true }).check();
      const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Download image' }).click()]);
      expect(download.suggestedFilename()).toBe(`umpteenth-card-${size.width}x${size.height}.png`);
      await expect(page.getByRole('status')).toContainText(`Card downloaded, ${size.width} × ${size.height}`);
      const file = await png(download);
      expect([file.width, file.height]).toEqual([size.width, size.height]);

      const screen = await onScreen(page, size.id, theme);
      expect([screen.width, screen.height]).toEqual([size.width, size.height]);
      writeFileSync(info.outputPath('png.png'), PNG.sync.write(file));
      writeFileSync(info.outputPath('screen.png'), PNG.sync.write(screen));
      const whole = diffRatio(file, screen, info.outputPath('diff.png'));
      // Text areas on their own: the header and headline, and the footer.
      const top = Math.round(size.height * 0.4);
      const head = diffRatio(crop(file, 0, 0, size.width, top), crop(screen, 0, 0, size.width, top));
      const footTop = size.height - Math.round(size.height * 0.16);
      const foot = diffRatio(crop(file, 0, footTop, size.width, size.height - footTop), crop(screen, 0, footTop, size.width, size.height - footTop));
      console.log(`${size.id} ${theme}: ${(whole * 100).toFixed(3)}% of pixels differ (headline ${(head * 100).toFixed(3)}%, footer ${(foot * 100).toFixed(3)}%)`);
      expect(whole).toBeLessThan(0.002);
      expect(head).toBeLessThan(0.002);
      expect(foot).toBeLessThan(0.002);
    });
  }
}

test('Copy image puts a PNG of the card on the clipboard', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await open(page, '/share?demo=reference');
  await page.getByRole('button', { name: 'Copy image' }).click();
  await expect(page.getByRole('status')).toContainText('Card copied as an image');
  const b64 = await page.evaluate(async () => {
    const [item] = await navigator.clipboard.read();
    const blob = await item!.getType('image/png');
    const bytes = new Uint8Array(await blob.arrayBuffer());
    let s = '';
    for (const b of bytes) s += String.fromCharCode(b);
    return btoa(s);
  });
  const copied = PNG.sync.read(Buffer.from(b64, 'base64'));
  expect([copied.width, copied.height]).toEqual([1080, 1350]);
});

test('without image clipboard support, Copy image downloads the card instead', async ({ page }) => {
  await page.addInitScript(() => {
    // @ts-expect-error simulate a browser without ClipboardItem
    delete window.ClipboardItem;
  });
  await open(page, '/share?demo=reference');
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Copy image' }).click()]);
  await expect(page.getByRole('status')).toContainText('This browser cannot copy images, so the card was downloaded instead');
  const file = await png(download);
  expect([file.width, file.height]).toEqual([1080, 1350]);
});
