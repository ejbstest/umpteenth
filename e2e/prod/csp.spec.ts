/**
 * M7: the Content-Security-Policy. The header is the outer limit; the page's own policy, written at
 * load from your settings, allows a provider's API only once a key for it is saved, and nothing in
 * offline mode. Every external request is mocked and recorded, so nothing leaves the machine.
 */
import { expect, test, type Page } from '@playwright/test';
import { headerPolicy } from '../../apps/web/src/security/policy';

async function record(page: Page): Promise<string[]> {
  const reached: string[] = [];
  await page.context().route(/^https:\/\//, async (route) => {
    reached.push(route.request().url());
    const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': 'GET, POST, OPTIONS' };
    return route.fulfill({ status: 200, headers: { ...cors, 'content-type': 'application/json' }, body: '{}' });
  });
  return reached;
}

/** Tries a fetch from the page; returns "ok", or "blocked" when the policy or the service worker refused it. */
const tryFetch = (page: Page, url: string) =>
  page.evaluate(async (u) => {
    try {
      await fetch(u, { method: 'POST', body: '{}' });
      return 'ok';
    } catch {
      return 'blocked';
    }
  }, url);

test('every response carries the security headers', async ({ request }) => {
  const res = await request.get('/');
  const h = res.headers();
  expect(h['content-security-policy']).toBe(headerPolicy());
  expect(h['content-security-policy']).toContain("default-src 'self'");
  expect(h['x-content-type-options']).toBe('nosniff');
  expect(h['referrer-policy']).toBe('no-referrer');
  expect(h['x-frame-options']).toBe('DENY');
});

test('by default the page may contact only this site', async ({ page }) => {
  const reached = await record(page);
  const violations: string[] = [];
  page.on('console', (m) => {
    if (/Content Security Policy/.test(m.text())) violations.push(m.text());
  });
  await page.goto('/');
  const meta = await page.locator('meta[http-equiv="Content-Security-Policy"]').first().getAttribute('content');
  expect(meta).toContain("connect-src 'self' data: blob:;");
  for (const url of ['https://api.anthropic.com/v1/messages', 'https://huggingface.co/x', 'https://example.com/']) expect(await tryFetch(page, url), url).toBe('blocked');
  expect(reached).toEqual([]);
  expect(violations.length).toBeGreaterThan(0);
});

test('a provider is allowed only once its key is saved, and offline mode blocks it again', async ({ page }) => {
  const reached = await record(page);
  await page.goto('/settings');
  await page.getByLabel('Polish wording with an AI provider').check();
  await page.getByLabel('Anthropic (your API key)').check();
  expect(await tryFetch(page, 'https://api.anthropic.com/v1/messages')).toBe('blocked');

  await page.getByLabel('API key', { exact: true }).fill('sk-ant-test-key-1234');
  await page.getByLabel('Passphrase to encrypt your key').fill('correct horse battery');
  await page.getByRole('button', { name: 'Save key' }).click();
  await expect(page.getByText('A key ending in 1234 is saved.')).toBeVisible();
  // Saving the key can't loosen the policy this page loaded with, so the app offers a reload.
  await expect(page.getByText(/To allow api\.anthropic\.com, Afterword reloads this page/)).toBeVisible();
  expect(await tryFetch(page, 'https://api.anthropic.com/v1/messages')).toBe('blocked');
  await page.getByRole('button', { name: 'Reload now' }).click();
  await page.locator('main').waitFor();
  await expect(page.getByText(/To allow/)).toHaveCount(0);
  expect(await tryFetch(page, 'https://api.anthropic.com/v1/messages')).toBe('ok');
  // Other providers and model hosts stay blocked.
  expect(await tryFetch(page, 'https://api.openai.com/v1/chat/completions')).toBe('blocked');
  expect(await tryFetch(page, 'https://huggingface.co/x')).toBe('blocked');
  expect(reached.map((u) => new URL(u).host)).toEqual(['api.anthropic.com']);

  // Offline mode takes effect at once, without a reload.
  await page.goto('/privacy');
  await page.getByLabel('Block all requests to other sites').check();
  expect(await tryFetch(page, 'https://api.anthropic.com/v1/messages')).toBe('blocked');
  await page.reload();
  await page.locator('main').waitFor();
  expect(await tryFetch(page, 'https://api.anthropic.com/v1/messages')).toBe('blocked');
  expect(reached).toHaveLength(1);
});
