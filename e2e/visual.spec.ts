/**
 * M4 acceptance: visual-regression baselines for every screen at 390, 768, 1024 and 1440 px.
 * Baselines are per platform (e2e/__baselines__); update them with `pnpm test:e2e --update-snapshots`.
 */
import { expect, test } from '@playwright/test';
import { SCREENS } from './screens';

for (const width of [390, 768, 1024, 1440]) {
  test.describe(`${width}px`, () => {
    test.use({ viewport: { width, height: 900 } });
    for (const s of SCREENS) {
      test(`${s.name}`, async ({ page }) => {
        await s.setup(page);
        // No horizontal page scroll at any width.
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
        // A modal dialog sits in the top layer at the viewport, so dialogs are captured at viewport size.
        await expect(page).toHaveScreenshot(`${s.name}-${width}.png`, { fullPage: !s.name.includes('drawer') });
      });
    }
  });
}
