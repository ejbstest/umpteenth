/**
 * M7 acceptance: the air-gapped test. Load the app once, go offline, reload it from the service
 * worker, and run a full audit on a synthetic export: report, pattern drawer, fixes, downloads and
 * the share card image. No request may leave the machine, and the security policy is never violated.
 */
import { expect, test } from '@playwright/test';
import { seededZip, upload } from '../helpers';

test('with the network gone, a full audit runs end to end', async ({ page, context }) => {
  test.setTimeout(120_000);
  const external: string[] = [];
  const violations: string[] = [];
  context.on('request', (r) => {
    if (!r.url().startsWith('http://localhost:5181') && !/^(data|blob):/.test(r.url())) external.push(r.url());
  });
  page.on('console', (m) => {
    if (/Content Security Policy|Refused to/.test(m.text())) violations.push(m.text());
  });

  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  // The first visit is controlled once the worker claims it; a reload makes sure.
  await page.reload();
  await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);

  await context.setOffline(true);
  expect(await page.evaluate(() => navigator.onLine)).toBe(false);
  await page.reload();
  await expect(page.getByRole('link', { name: 'Umpteenth' })).toBeVisible();

  await page.getByRole('link', { name: 'Privacy' }).click();
  await page.goto('/import');
  await page.locator('main').waitFor();
  await upload(page, 'chatgpt-export.zip', seededZip(160, 4242));
  await page.getByRole('button', { name: /Run the audit on 160 conversations/ }).click({ timeout: 30_000 });
  // The audit is shown step by step for about 7 s before the report opens (AnalyzingScreen).
  await expect(page).toHaveURL(/\/report$/, { timeout: 20_000 });
  await expect(page.getByRole('heading', { level: 1 })).toContainText(/times\.$/);
  await expect(page.getByRole('img', { name: /^Signature chart of 160 conversations/ })).toBeVisible();

  await page.getByRole('button', { name: /^See all \d+ with details$/ }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'CLAUDE.md', exact: true }).click();

  const [md] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Download report as Markdown' }).click()]);
  expect(md.suggestedFilename()).toMatch(/\.md$/);
  const [html] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Download report as a web page' }).click()]);
  expect(html.suggestedFilename()).toMatch(/\.html$/);

  await page.getByRole('link', { name: 'Make my AI Wrapped' }).click();
  const [png] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Download image' }).click()]);
  expect(png.suggestedFilename()).toMatch(/^umpteenth-\d{4}-ai-wrapped-1080x1350\.png$/);

  await page.getByRole('link', { name: 'Compare audits' }).click();
  await expect(page.getByRole('heading', { name: 'Compare two audits' })).toBeVisible();

  expect(external).toEqual([]);
  expect(violations).toEqual([]);
});
