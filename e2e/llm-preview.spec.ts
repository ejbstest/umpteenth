/**
 * M3 acceptance, on the app: wording polish is off by default, and the "what will be sent" preview
 * appears before any request. The provider is mocked; every request leaving the app is recorded.
 */
import { expect, test, type Page, type Request } from '@playwright/test';
import { open } from './helpers';

const POLISHED = {
  id: 'msg_test',
  type: 'message',
  role: 'assistant',
  model: 'claude-opus-5-5',
  content: [{ type: 'text', text: JSON.stringify({ rules: [{ id: 'rule.length', text: 'Keep answers to 120 words or fewer. “Brief” means three sentences, and never pad.' }] }) }],
  stop_reason: 'end_turn',
  stop_sequence: null,
  usage: { input_tokens: 120, output_tokens: 60 },
};

async function watch(page: Page): Promise<Request[]> {
  const external: Request[] = [];
  page.on('request', (r) => {
    if (!r.url().startsWith('http://localhost:5180')) external.push(r);
  });
  await page.route('https://api.anthropic.com/**', async (route) => {
    const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': 'POST, OPTIONS' };
    if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
    return route.fulfill({ status: 200, headers: { ...cors, 'content-type': 'application/json' }, body: JSON.stringify(POLISHED) });
  });
  return external;
}

async function enableWithKey(page: Page) {
  await open(page, '/settings');
  await page.getByLabel('Polish wording with an AI provider').check();
  await page.getByLabel('Anthropic (your API key)').check();
  await page.getByLabel('API key', { exact: true }).fill('sk-ant-test-key-1234');
  await page.getByLabel('Passphrase to encrypt your key').fill('correct horse battery');
  await page.getByRole('button', { name: 'Save key' }).click();
  await expect(page.getByText('A key ending in 1234 is saved.')).toBeVisible();
  // Settings live in this tab's storage; load the sample report in the same tab.
  await page.goto('/report?demo');
}

test('wording polish is off by default', async ({ page }) => {
  const external = await watch(page);
  await open(page, '/report?demo');
  await expect(page.getByRole('button', { name: 'Polish wording' })).toHaveCount(0);
  await open(page, '/settings');
  await expect(page.getByLabel('Polish wording with an AI provider')).not.toBeChecked();
  expect(external).toEqual([]);
});

test('the preview appears before any request, and the request matches it', async ({ page }) => {
  const external = await watch(page);
  await enableWithKey(page);
  await page.getByRole('button', { name: 'Polish wording' }).click();
  const dialog = page.getByRole('dialog', { name: 'What will be sent' });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByText(/^Sends to api\.anthropic\.com, model claude-opus-5-5\./)).toBeVisible();
  expect(external, 'nothing sent while the preview is open').toEqual([]);

  await dialog.getByText('The exact message').click();
  const exact = await dialog.getByTestId('exact-message').textContent();
  await dialog.getByLabel(/Passphrase to unlock your Anthropic key/).fill('correct horse battery');
  const sent = page.waitForRequest((r) => r.url().startsWith('https://api.anthropic.com/v1/messages') && r.method() === 'POST');
  await dialog.getByRole('button', { name: 'Send to Anthropic' }).click();
  const request = await sent;
  const body = request.postDataJSON() as { model: string; messages: { content: string }[] };
  expect(body.model).toBe('claude-opus-5-5');
  expect(body.messages[0]!.content).toBe(exact);
  expect((await request.allHeaders())['anthropic-dangerous-direct-browser-access']).toBe('true');
  await expect(page.getByRole('status').filter({ hasText: /Wording polished: 1 of 5 rules changed/ })).toBeVisible();
  await expect(page.getByText('Keep answers to 120 words or fewer. “Brief” means three sentences, and never pad.')).toBeVisible();
  expect(new Set(external.map((r) => new URL(r.url()).host))).toEqual(new Set(['api.anthropic.com']));
});

test('cancelling or a wrong passphrase sends nothing', async ({ page }) => {
  const external = await watch(page);
  await enableWithKey(page);
  await page.getByRole('button', { name: 'Polish wording' }).click();
  await page.getByRole('button', { name: 'Cancel' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Nothing was sent' })).toBeVisible();
  await page.getByRole('button', { name: 'Polish wording' }).click();
  await page.getByLabel(/Passphrase to unlock/).fill('wrong passphrase');
  await page.getByRole('button', { name: 'Send to Anthropic' }).click();
  await expect(page.getByRole('alert')).toContainText('That passphrase did not unlock your key.');
  expect(external).toEqual([]);
});
