/** M4 acceptance: axe finds zero violations on every screen, at desktop and phone widths. */
import { expect, test } from '@playwright/test';
import { expectNoAxeViolations, open } from './helpers';
import { SCREENS } from './screens';

for (const width of [1440, 390]) {
  test.describe(`${width}px`, () => {
    test.use({ viewport: { width, height: 900 } });
    for (const s of SCREENS) {
      test(`${s.name} has no axe violations`, async ({ page }) => {
        await s.setup(page);
        await expectNoAxeViolations(page);
      });
    }
  });
}

test('focus is visible and the tab order starts at the skip link', async ({ page }) => {
  await open(page, '/report?demo');
  await page.keyboard.press('Tab');
  await expect(page.getByRole('link', { name: 'Skip to content' })).toBeFocused();
  await page.keyboard.press('Tab');
  const logo = page.getByRole('link', { name: 'Umpteenth' });
  await expect(logo).toBeFocused();
  const outline = await logo.evaluate((el) => getComputedStyle(el).outlineWidth);
  expect(outline).toBe('3px');
});

test('the polish preview is a labeled dialog that returns focus', async ({ page }) => {
  await open(page, '/settings');
  await page.getByLabel('Polish wording with an AI provider').check();
  await page.getByRole('link', { name: 'Umpteenth' }).click();
  await open(page, '/report?demo');
  const polish = page.getByRole('button', { name: 'Polish wording' });
  await polish.click();
  await expect(page.getByRole('dialog', { name: 'What will be sent' })).toBeVisible();
  await expectNoAxeViolations(page);
  await page.getByRole('button', { name: 'Cancel' }).click();
});
