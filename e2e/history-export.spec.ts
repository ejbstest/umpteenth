/**
 * M5: report exports (Markdown, one self-contained HTML page, a zip of the fixes), saved audits in
 * IndexedDB, comparing two of them, and deleting everything.
 */
import { expect, test, type Page } from '@playwright/test';
import { strFromU8, unzipSync } from 'fflate';
import { readFileSync } from 'node:fs';
import { open, seededZip, upload } from './helpers';

async function runAudit(page: Page, conversations: number, seed: number) {
  await open(page, '/import');
  await upload(page, `export-${seed}.zip`, seededZip(conversations, seed));
  await page.getByRole('button', { name: new RegExp(`Run the audit on ${conversations} conversations`) }).click({ timeout: 30_000 });
  // The audit is shown step by step for about 7 s before the report opens (AnalyzingScreen).
  await expect(page).toHaveURL(/\/report$/, { timeout: 20_000 });
}

async function downloadText(page: Page, name: string): Promise<{ file: string; text: string; bytes: Buffer }> {
  const [d] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name }).click()]);
  const bytes = readFileSync((await d.path())!);
  return { file: d.suggestedFilename(), text: bytes.toString('utf8'), bytes };
}

test('the report downloads as Markdown, as a self-contained web page, and the fixes as a zip', async ({ page, context }, info) => {
  await runAudit(page, 160, 20261121);
  // The URL changes before the report renders; wait for its headline, not the Import screen's.
  await expect(page.getByRole('heading', { level: 1 })).toContainText(/times\.$/);
  const heading = (await page.getByRole('heading', { level: 1 }).textContent())!;

  const md = await downloadText(page, 'Download report as Markdown');
  expect(md.file).toMatch(/^umpteenth-report-\d{4}-\d{2}-\d{2}\.md$/);
  expect(md.text.split('\n')[0]).toBe(`# ${heading}`);
  expect(md.text).toContain('## What keeps happening');

  const html = await downloadText(page, 'Download report as a web page');
  expect(html.file).toMatch(/\.html$/);
  expect(html.text).not.toMatch(/<script/i);
  expect(html.text).toMatch(/@font-face\{font-family:'Hedvig Letters Serif'.*src:url\(data:font\/woff2;base64,/);

  // Opened on its own with every request blocked, the page still renders in its own fonts.
  const requests: string[] = [];
  const offline = await context.newPage();
  await offline.route('**/*', (r) => {
    requests.push(r.request().url());
    return r.abort();
  });
  await offline.setContent(html.text, { waitUntil: 'load' });
  await offline.evaluate(() => document.fonts.ready);
  expect(requests).toEqual([]);
  await expect(offline.getByRole('heading', { level: 1 })).toHaveText(heading);
  await expect(offline.getByRole('img', { name: /^Signature chart of 160 conversations/ })).toBeVisible();
  expect(await offline.evaluate(() => document.fonts.check("56px 'Hedvig Letters Serif'"))).toBe(true);
  await offline.setViewportSize({ width: 1024, height: 1400 });
  await offline.screenshot({ path: info.outputPath('report-export.png') });
  await offline.close();

  const zip = await downloadText(page, 'Download all fixes as a zip');
  expect(zip.file).toBe('umpteenth-fixes.zip');
  const files = unzipSync(new Uint8Array(zip.bytes));
  expect(Object.keys(files)).toEqual(expect.arrayContaining(['instructions-chatgpt.md', 'CLAUDE.md', 'AGENTS.md', 'memory.md']));
  for (const [name, data] of Object.entries(files)) if (name.startsWith('skills/')) expect(name).toMatch(/^skills\/[a-z0-9-]+\/SKILL\.md$/), expect(strFromU8(data)).toMatch(/^---\nname: /);
});

test('two audits are saved, compared, and removed by delete-all', async ({ page }) => {
  await runAudit(page, 160, 11);
  await runAudit(page, 80, 12);

  await page.goto('/settings');
  await expect(page.getByRole('button', { name: /^Delete saved audit:/ })).toHaveCount(2);

  await page.goto('/compare');
  await expect(page.getByRole('heading', { name: 'Compare two audits' })).toBeVisible();
  await expect(page.getByLabel('Earlier audit')).toHaveValue(/audit-/);
  await expect(page.getByLabel('Earlier audit').locator('option')).toHaveCount(2);
  const rows = page.getByRole('region', { name: 'Changes per 100 conversations' }).locator('tbody tr');
  expect(await rows.count()).toBeGreaterThan(0);
  await expect(rows.first().locator('td').last()).toHaveText(/^(Down|Up) \d+%|About the same|New|Gone$/);

  // Choosing the same audit on both sides shows no change.
  const later = await page.getByLabel('Later audit').inputValue();
  await page.getByLabel('Earlier audit').selectOption(later);
  for (const cell of await rows.locator('td:last-child').allTextContents()) expect(cell).toBe('About the same');

  await page.goto('/settings');
  await page.getByRole('button', { name: 'Delete all data' }).click();
  await page.getByRole('button', { name: 'Delete everything' }).click();
  await expect(page).toHaveURL(/\/$/);
  expect(await page.evaluate(async () => (await indexedDB.databases()).map((d) => d.name).filter((n) => n?.startsWith('umpteenth')))).toEqual([]);
  await page.goto('/compare');
  await expect(page.getByRole('link', { name: 'Start an audit' })).toBeVisible();
});
