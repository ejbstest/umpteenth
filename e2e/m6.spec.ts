/**
 * M6 acceptance: three team summaries, made by the app from three synthetic exports, contain no
 * message text and merge into a team report. Also the replay check (labeled as a heuristic) and
 * before and after, which sends nothing until you press Send on its preview.
 */
import { buildSeededExport } from '@umpteenth/fixtures';
import { expect, test, type Page, type Request } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { expectNoAxeViolations, open, seededZip, upload } from './helpers';

const SEEDS = [101, 202, 303];
const SIZES = [120, 90, 70];

async function summaryFor(page: Page, seed: number, conversations: number): Promise<{ name: string; buffer: Buffer }> {
  await open(page, '/import');
  await upload(page, `export-${seed}.zip`, seededZip(conversations, seed));
  await page.getByRole('button', { name: new RegExp(`Run the audit on ${conversations} conversations`) }).click({ timeout: 30_000 });
  // The audit is shown step by step for about 7 s before the report opens (AnalyzingScreen).
  await expect(page).toHaveURL(/\/report$/, { timeout: 20_000 });
  await page.getByRole('link', { name: 'Team audit' }).click();
  const [d] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Download my team summary' }).click()]);
  expect(d.suggestedFilename()).toBe('umpteenth-team-summary.json');
  return { name: `person-${seed}.json`, buffer: readFileSync((await d.path())!) };
}

/** Every 4-word run in a text, normalized the way phrases are. */
const fourGrams = (text: string) => {
  const w = text.toLowerCase().replace(/[’‘]/g, "'").match(/[\p{L}\p{N}][\p{L}\p{N}'-]*/gu) ?? [];
  return w.slice(3).map((_, i) => w.slice(i, i + 4).join(' '));
};

test('three team summaries carry no message text and merge into a team report', async ({ page }) => {
  test.setTimeout(120_000);
  const files = [];
  for (const [i, seed] of SEEDS.entries()) files.push(await summaryFor(page, seed, SIZES[i]!));

  // No message (user or assistant), no title, and no run of four words from any message.
  for (const [i, f] of files.entries()) {
    const text = f.buffer.toString('utf8').toLowerCase();
    const s = buildSeededExport({ conversations: SIZES[i]!, seed: SEEDS[i]!, claudeShare: 0 });
    const convs = s.chatgpt as { title: string; mapping: Record<string, { message: { content: { parts?: unknown[] } } | null }> }[];
    for (const c of convs) {
      if (c.title.length > 3) expect(text).not.toContain(c.title.toLowerCase());
      for (const n of Object.values(c.mapping)) for (const p of n.message?.content.parts ?? []) if (typeof p === 'string') for (const g of fourGrams(p)) expect(text.includes(g), g).toBe(false);
    }
  }

  await page.goto('/team');
  await page.getByTestId('team-input').setInputFiles(files.map((f) => ({ name: f.name, mimeType: 'application/json', buffer: f.buffer })));
  await expect(page.getByRole('list', { name: 'Summary files' }).getByRole('listitem')).toHaveCount(3);
  await page.getByRole('button', { name: 'Merge three summaries' }).click();

  const total = SIZES.reduce((a, b) => a + b, 0);
  await expect(page.getByRole('heading', { level: 2, name: new RegExp(`^${total} conversations, \\d+ follow-ups$`) })).toBeVisible();
  await expect(page.getByText(/, three people$/)).toBeVisible();
  await expect(page.getByRole('img', { name: new RegExp(`^Signature chart of ${total} conversations`) })).toBeVisible();
  const rows = page.getByRole('region', { name: 'Team patterns' }).locator('tbody tr');
  expect(await rows.count()).toBeGreaterThan(3);
  await expect(rows.first().locator('td').last()).toHaveText(/^\d of 3$/);
  await expect(page.getByRole('heading', { name: 'Team instructions' })).toBeVisible();
  await expect(page.getByText(/Voice is personal, so it is left out of team instructions/)).toBeVisible();
  await page.getByRole('button', { name: 'Copy team instructions' }).click();
  await expect(page.getByRole('status')).toContainText('Team instructions copied');
  await expectNoAxeViolations(page);
});

test('a file that is not a team summary is refused with a reason', async ({ page }) => {
  await open(page, '/team');
  const bad = { format: 'umpteenth-team-aggregate', version: 1, types: [{ ngrams: [{ phrase: 'here is a whole private message', count: 3 }] }] };
  await page.getByTestId('team-input').setInputFiles([
    { name: 'notes.json', mimeType: 'application/json', buffer: Buffer.from('not json') },
    { name: 'tampered.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(bad)) },
  ]);
  await expect(page.getByRole('alert').filter({ hasText: 'This file is not JSON' })).toBeVisible();
  await expect(page.getByRole('alert').filter({ hasText: /^This file can't be merged:/ })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Merge summaries' })).toBeDisabled();
});

test('the replay check is labeled as a heuristic estimate', async ({ page }, info) => {
  await open(page, '/report?demo');
  await page.getByText('Replay check: what these rules might have prevented').click();
  await expect(page.getByText(/^A heuristic estimate, not a measurement\./)).toBeVisible();
  await expect(page.getByText(/Might have prevented \d+ to \d+ of 113 follow-ups\./)).toBeVisible();
  await page.setViewportSize({ width: 1440, height: 1100 });
  await page.getByText('Replay check: what these rules might have prevented').scrollIntoViewIfNeeded();
  await page.screenshot({ path: info.outputPath('replay.png') });
  await page.getByRole('button', { name: /^See all \d+ with details$/ }).click();
  await expect(page.getByRole('dialog').getByText('Replay check, a heuristic estimate:')).toBeVisible();
});

// ---------------------------------------------------------------- before and after

const reply = (text: string) => ({ id: 'msg', type: 'message', role: 'assistant', model: 'claude-opus-5-5', content: [{ type: 'text', text }], stop_reason: 'end_turn', stop_sequence: null, usage: { input_tokens: 1, output_tokens: 1 } });

async function mockAnthropic(page: Page): Promise<Request[]> {
  const external: Request[] = [];
  page.on('request', (r) => {
    if (!r.url().startsWith('http://localhost:5180')) external.push(r);
  });
  await page.route('https://api.anthropic.com/**', async (route) => {
    const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': 'POST, OPTIONS' };
    if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
    const body = route.request().postDataJSON() as { system?: string };
    const text = body.system ? 'The pricing page launch moves to next Thursday. Nothing else changes.' : 'Hi team! 🎉 I hope this message finds you well — exciting news on the pricing page front: after careful consideration, we have decided to move the launch to next Thursday.';
    return route.fulfill({ status: 200, headers: { ...cors, 'content-type': 'application/json' }, body: JSON.stringify(reply(text)) });
  });
  return external;
}

test('before and after shows both requests first, then the two replies side by side', async ({ page }, info) => {
  const external = await mockAnthropic(page);
  await open(page, '/settings');
  await page.getByLabel('Polish wording with an AI provider').check();
  await page.getByLabel('Anthropic (your API key)').check();
  await page.getByLabel('API key', { exact: true }).fill('sk-ant-test-key-1234');
  await page.getByLabel('Passphrase to encrypt your key').fill('correct horse battery');
  await page.getByRole('button', { name: 'Save key' }).click();
  await expect(page.getByText('A key ending in 1234 is saved.')).toBeVisible();
  await page.goto('/report?demo');

  await page.getByRole('button', { name: 'Try before and after' }).click();
  const dialog = page.getByRole('dialog', { name: 'Before and after' });
  await expect(dialog.getByText(/^Two requests to api\.anthropic\.com, model claude-opus-5-5\./)).toBeVisible();
  await dialog.getByLabel(/Draft a reply to the vendor/).check();
  await dialog.getByText('The exact requests').click();
  await expect(dialog.getByTestId('request-without')).toContainText('System: none');
  await expect(dialog.getByTestId('request-with')).toContainText('Default to 120 words or fewer');
  expect(external, 'nothing sent while the preview is open').toEqual([]);
  await page.screenshot({ path: info.outputPath('before-after-preview.png') });

  await dialog.getByLabel(/Passphrase to unlock your Anthropic key/).fill('correct horse battery');
  await dialog.getByRole('button', { name: 'Send both to Anthropic' }).click();
  await expect(dialog.getByTestId('reply-with')).toHaveText('The pricing page launch moves to next Thursday. Nothing else changes.');
  await expect(dialog.getByTestId('reply-without')).toContainText('Hi team!');
  await expect(dialog.getByText(/read this as an example, not proof/)).toBeVisible();
  await page.screenshot({ path: info.outputPath('before-after.png') });

  const posts = external.filter((r) => r.method() === 'POST');
  expect(posts).toHaveLength(2);
  const bodies = posts.map((r) => r.postDataJSON() as { system?: string; messages: { content: string }[] });
  expect(bodies.every((b) => b.messages[0]!.content === 'Draft a reply to the vendor asking for the revised quote by Friday.')).toBe(true);
  expect(bodies.filter((b) => b.system).length).toBe(1);
  expect(new Set(external.map((r) => new URL(r.url()).host))).toEqual(new Set(['api.anthropic.com']));
  await expectNoAxeViolations(page);
});
