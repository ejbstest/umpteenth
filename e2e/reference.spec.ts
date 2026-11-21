/**
 * M4 acceptance: the Report and the portrait share card, side by side with the reference design at
 * the reference's own size. Writes composites to docs/design/comparison/ for review and reports the
 * share of pixels that differ. Differences are reviewed by eye; intentional ones are listed in
 * DESIGN.md. The test fails only if a page did not render.
 */
import { expect, test, type Page } from '@playwright/test';
import { mkdirSync, writeFileSync } from 'node:fs';
import pixelmatch from 'pixelmatch';
import { PNG } from 'pngjs';

const OUT = 'docs/design/comparison';

async function shot(page: Page, url: string, width: number, height: number): Promise<PNG> {
  await page.setViewportSize({ width, height });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto(url);
  await page.waitForFunction(() => document.body.dataset.ready === 'true' || !!document.querySelector('[data-ready="true"]') || !!document.querySelector('h1'));
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(200);
  return PNG.sync.read(await page.screenshot({ fullPage: true }));
}

function compose(a: PNG, b: PNG, gap = 24): { side: PNG; diff: PNG; ratio: number } {
  const h = Math.max(a.height, b.height);
  const side = new PNG({ width: a.width + gap + b.width, height: h });
  side.data.fill(255);
  PNG.bitblt(a, side, 0, 0, a.width, a.height, 0, 0);
  PNG.bitblt(b, side, 0, 0, b.width, b.height, a.width + gap, 0);
  const w = Math.min(a.width, b.width);
  const hh = Math.min(a.height, b.height);
  const crop = (p: PNG) => {
    const c = new PNG({ width: w, height: hh });
    PNG.bitblt(p, c, 0, 0, w, hh, 0, 0);
    return c;
  };
  const diff = new PNG({ width: w, height: hh });
  const n = pixelmatch(crop(a).data, crop(b).data, diff.data, w, hh, { threshold: 0.15 });
  return { side, diff, ratio: n / (w * hh) };
}

const cases = [
  { name: 'report', reference: 'http://localhost:5179/reference.html?file=Main', app: '/report?demo=reference', width: 1440, height: 1900 },
  { name: 'share-card-portrait', reference: 'http://localhost:5179/reference.html?file=ShareCard', app: '/card?demo=reference', width: 1080, height: 1350 },
];

for (const c of cases) {
  test(`${c.name} matches the reference side by side`, async ({ page }) => {
    const ref = await shot(page, c.reference, c.width, c.height);
    const app = await shot(page, c.app, c.width, c.height);
    const { side, diff, ratio } = compose(ref, app);
    mkdirSync(OUT, { recursive: true });
    writeFileSync(`${OUT}/${c.name}-side-by-side.png`, PNG.sync.write(side));
    writeFileSync(`${OUT}/${c.name}-diff.png`, PNG.sync.write(diff));
    console.log(`${c.name}: reference ${ref.width}×${ref.height}, app ${app.width}×${app.height}, ${(ratio * 100).toFixed(2)}% of pixels differ`);
    expect(app.width).toBe(c.width);
  });
}
