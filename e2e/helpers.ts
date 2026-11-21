import AxeBuilder from '@axe-core/playwright';
import { buildSeededExport } from '@umpteenth/fixtures';
import { expect, type Page } from '@playwright/test';
import { strToU8, zipSync } from 'fflate';

/** A synthetic ChatGPT export zip (seeded friction), built in memory. */
export function seededZip(conversations = 160, seed = 20261121): Buffer {
  const s = buildSeededExport({ conversations, seed, claudeShare: 0 });
  return Buffer.from(zipSync({ 'conversations.json': strToU8(JSON.stringify(s.chatgpt)), 'user.json': strToU8('{"email":"someone@example.com"}') }));
}

export function seededExport(conversations = 160) {
  return buildSeededExport({ conversations, claudeShare: 0 });
}

/** Opens a page with reduced motion (the one animation appears instantly) and waits for fonts. */
export async function open(page: Page, path: string): Promise<void> {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto(path);
  await page.locator('main').waitFor();
  await page.evaluate(() => document.fonts.ready);
}

export async function upload(page: Page, name: string, data: Buffer, mimeType = 'application/zip'): Promise<void> {
  await page.getByTestId('file-input').setInputFiles({ name, mimeType, buffer: data });
}

/** Runs axe for WCAG 2.2 A and AA and fails with a readable list. */
export async function expectNoAxeViolations(page: Page): Promise<void> {
  const results = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze();
  const summary = results.violations.map((v) => `${v.id} (${v.impact}): ${v.nodes.length} × ${v.nodes[0]?.target.join(' ')}: ${v.help}`);
  expect(summary).toEqual([]);
}
