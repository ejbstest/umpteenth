/** The main flow on a synthetic export: drop, read, choose, run, report, fixes, drawer, share. */
import { expect, test } from '@playwright/test';
import { strToU8, zipSync } from 'fflate';
import { open, seededExport, seededZip, upload } from './helpers';

test('drop an export, run the audit and use the report', async ({ page }) => {
  await open(page, '/import');
  await upload(page, 'chatgpt-export.zip', seededZip());
  await expect(page.getByRole('heading', { name: /160 conversations found/ })).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText('chatgpt-export.zip')).toBeVisible();
  await page.getByRole('button', { name: /Run the audit on 160 conversations/ }).click();
  await expect(page.getByRole('heading', { name: 'Auditing 160 conversations' })).toBeVisible();
  await expect(page.getByRole('list', { name: 'Audit steps' }).getByRole('listitem')).toHaveCount(5);
  await expect(page.locator('[data-notes]')).toBeVisible();

  // The audit is shown step by step for about 7 s before the report opens (AnalyzingScreen).
  await expect(page).toHaveURL(/\/report$/, { timeout: 20_000 });
  await expect(page.getByRole('heading', { level: 1 })).toContainText(/times\.$/);
  await expect(page.getByRole('img', { name: /^Signature chart of 160 conversations/ })).toBeVisible();

  // A pattern row expands in place, with the user's own words.
  const first = page.getByRole('button', { expanded: true }).first();
  await expect(first).toBeVisible();
  await expect(page.getByText('How you asked, in your own words:')).toBeVisible();

  // The drawer opens, closes with Escape, and focus returns to the button that opened it.
  const details = page.getByRole('button', { name: /^See all \d+ with details$/ });
  await details.click();
  const drawer = page.getByRole('dialog');
  await expect(drawer).toBeVisible();
  await expect(drawer.getByRole('heading', { level: 2 })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(drawer).toHaveCount(0);
  await expect(details).toBeFocused();

  // Tabs are pressed buttons; CLAUDE.md shows the block.
  await page.getByRole('button', { name: 'CLAUDE.md', exact: true }).click();
  await expect(page.getByRole('button', { name: 'CLAUDE.md', exact: true })).toHaveAttribute('aria-pressed', 'true');

  // A skill downloads as a zip.
  await page.getByRole('button', { name: 'Skills', exact: true }).click();
  const skill = page.getByRole('button', { name: /^Download skill:/ }).first();
  if (await skill.count()) {
    const download = page.waitForEvent('download');
    await skill.click();
    expect((await download).suggestedFilename()).toMatch(/^[a-z0-9-]+\.zip$/);
    await expect(page.getByRole('status').filter({ hasText: 'Skill downloaded' })).toBeVisible();
  }
});

test('the Signature can be explored with the keyboard', async ({ page }) => {
  await open(page, '/report?demo');
  const slider = page.getByRole('slider', { name: 'Explore conversations one at a time' });
  await slider.focus();
  await page.keyboard.press('ArrowRight');
  await expect(page.getByRole('tooltip')).toContainText(/messages/);
  await expect(slider).toHaveAttribute('aria-valuetext', /^Conversation 2 of 300: /);
  await page.getByRole('button', { name: 'View as table' }).click();
  await expect(page.getByRole('table', { name: 'Conversations and friction by month' })).toBeVisible();
});

test('an unsupported file says what happened and how to fix it', async ({ page }) => {
  await open(page, '/import');
  await upload(page, 'notes.pdf', Buffer.from('%PDF-1.7'), 'application/pdf');
  await expect(page.getByRole('heading', { name: 'That file could not be used' })).toBeVisible();
  await expect(page.getByRole('alert')).toContainText('Choose your ChatGPT or Claude export zip');
});

test('a small export says it is a first look', async ({ page }) => {
  await open(page, '/import');
  await upload(page, 'small.zip', seededZip(20, 3));
  await expect(page.getByRole('note').filter({ hasText: 'Patterns get reliable from about 50' })).toBeVisible({ timeout: 30_000 });
});

test('a partly damaged export lists what was skipped', async ({ page }) => {
  const s = seededExport(80);
  const zip = Buffer.from(zipSync({ 'conversations.json': strToU8(JSON.stringify(s.chatgpt)), 'conversations-001.json': strToU8('[{"title":"broken","mapping":{"a":') }));
  await open(page, '/import');
  await upload(page, 'export.zip', zip);
  await expect(page.getByRole('heading', { name: 'Notes from reading your files' })).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText(/ended early or is damaged/)).toBeVisible();
});
