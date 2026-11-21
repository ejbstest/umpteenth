/**
 * M3 acceptance: the LLM path is off by default, and the "what will be sent" preview appears
 * before any request. The provider is mocked; any request to it is recorded.
 */
import { expect, test, type Page, type Request } from '@playwright/test';

const POLISHED = {
  id: 'msg_test',
  type: 'message',
  role: 'assistant',
  model: 'claude-opus-5-5',
  content: [
    {
      type: 'text',
      text: JSON.stringify({
        rules: [
          { id: 'rule.length', text: 'Keep answers to 100 words or fewer. “Brief” means three sentences, and never pad.' },
          { id: 'rule.handoff', text: 'When a long session ends, offer a handoff: objective, facts with dates, decisions, what is left, next action.' },
        ],
      }),
    },
  ],
  stop_reason: 'end_turn',
  stop_sequence: null,
  usage: { input_tokens: 120, output_tokens: 60 },
};

/** Records every request that leaves the page's own origin, and mocks Anthropic. */
async function watchNetwork(page: Page): Promise<Request[]> {
  const external: Request[] = [];
  page.on('request', (r) => {
    if (!r.url().startsWith('http://localhost:5179')) external.push(r);
  });
  await page.route('https://api.anthropic.com/**', async (route) => {
    const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': 'POST, OPTIONS' };
    if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
    return route.fulfill({ status: 200, headers: { ...cors, 'content-type': 'application/json' }, body: JSON.stringify(POLISHED) });
  });
  return external;
}

async function saveAnthropicKey(page: Page) {
  await page.getByLabel('Polish wording with an AI provider').check();
  await page.getByLabel('Provider', { exact: true }).selectOption('anthropic');
  await page.getByLabel('API key', { exact: true }).fill('sk-ant-test-key-1234');
  await page.getByLabel('Passphrase to encrypt your key').fill('correct horse battery');
  await page.getByRole('button', { name: 'Save key' }).click();
  await expect(page.getByText('Key saved for Anthropic (your API key), ending 1234.')).toBeVisible();
}

test('wording polish is off by default and sends nothing', async ({ page }) => {
  const external = await watchNetwork(page);
  await page.goto('/');
  await expect(page.getByText('Wording polish: Off')).toBeVisible();
  await expect(page.getByLabel('Polish wording with an AI provider')).not.toBeChecked();
  await page.getByRole('button', { name: 'Polish wording' }).click();
  await expect(page.getByText('Wording polish is off. Turn it on in Settings to use it.')).toBeVisible();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  expect(external).toEqual([]);
});

test('the preview appears before any request, and the request matches it', async ({ page }) => {
  const external = await watchNetwork(page);
  await page.goto('/');
  await saveAnthropicKey(page);

  await page.getByRole('button', { name: 'Polish wording' }).click();
  const dialog = page.getByRole('dialog', { name: 'What will be sent' });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByText('Sends to api.anthropic.com, model claude-opus-5-5.')).toBeVisible();
  await expect(dialog.getByText('Removed before sending: 1 email, 1 name.')).toBeVisible();
  // Redacted before it is shown, and before anything is sent.
  await expect(dialog).not.toContainText('priya@example.com');
  await expect(dialog).not.toContainText('Priya Natarajan');
  await expect(dialog.getByRole('listitem').filter({ hasText: 'Shorter. Ask [NAME_1] first, she is at [EMAIL_1].' })).toBeVisible();
  expect(external, 'no request while the preview is open').toEqual([]);

  const exact = await dialog.getByTestId('exact-message').textContent();
  await dialog.getByLabel('Passphrase to unlock your key').fill('correct horse battery');
  const sent = page.waitForRequest((r) => r.url().startsWith('https://api.anthropic.com/v1/messages') && r.method() === 'POST');
  await dialog.getByRole('button', { name: 'Send to Anthropic' }).click();
  const request = await sent;

  const body = request.postDataJSON() as { model: string; messages: { content: string }[]; system: string };
  expect(body.model).toBe('claude-opus-5-5');
  expect(body.messages[0]!.content).toBe(exact);
  expect(JSON.stringify(body)).not.toContain('priya@example.com');
  expect((await request.allHeaders())['anthropic-dangerous-direct-browser-access']).toBe('true');

  await expect(page.getByText('Wording polished: 2 of 2 rules changed.')).toBeVisible();
  await expect(page.getByText('Keep answers to 100 words or fewer. “Brief” means three sentences, and never pad. (Based on 42 follow-ups in 30 conversations)')).toBeVisible();
  expect(external.filter((r) => r.method() === 'POST')).toHaveLength(1);
  expect(new Set(external.map((r) => new URL(r.url()).host))).toEqual(new Set(['api.anthropic.com']));
});

test('cancelling the preview sends nothing and returns focus', async ({ page }) => {
  const external = await watchNetwork(page);
  await page.goto('/');
  await saveAnthropicKey(page);
  await page.getByRole('button', { name: 'Polish wording' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Cancel' }).click();
  await expect(page.getByText('Nothing was sent.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Polish wording' })).toBeFocused();
  expect(external).toEqual([]);
});

test('a wrong passphrase sends nothing', async ({ page }) => {
  const external = await watchNetwork(page);
  await page.goto('/');
  await saveAnthropicKey(page);
  await page.getByRole('button', { name: 'Polish wording' }).click();
  await page.getByLabel('Passphrase to unlock your key').fill('wrong passphrase');
  await page.getByRole('button', { name: 'Send to Anthropic' }).click();
  await expect(page.getByText('That passphrase did not unlock your key.', { exact: false })).toBeVisible();
  expect(external).toEqual([]);
});
