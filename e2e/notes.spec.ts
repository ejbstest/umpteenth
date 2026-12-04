import { expect, test } from '@playwright/test';

test('the newsletter sign-up sends only the email and where it was shown, to this site', async ({ page }) => {
  const posts: { url: string; body: string }[] = [];
  await page.route('**/*', async (route) => {
    const req = route.request();
    if (req.method() === 'POST') {
      posts.push({ url: req.url(), body: req.postData() ?? '' });
      return route.fulfill({ status: 200, body: 'ok' });
    }
    return route.continue();
  });
  await page.goto('/report?demo');
  const signup = page.locator('[data-notes]');
  await signup.getByLabel('Email address').fill('not-an-email');
  await signup.getByRole('button', { name: 'Send me the notes' }).click();
  await expect(signup.getByRole('alert')).toContainText('try again');
  expect(posts).toHaveLength(0);
  await signup.getByLabel('Email address').fill('reader@example.com');
  await signup.getByRole('button', { name: 'Send me the notes' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'on the list' })).toBeVisible();
  expect(posts).toHaveLength(1);
  expect(new URL(posts[0]!.url).pathname).toBe('/');
  expect(Object.fromEntries(new URLSearchParams(posts[0]!.body))).toEqual({ 'form-name': 'notes', email: 'reader@example.com', source: 'report', 'bot-field': '' });
  // Once signed up, the form stays away.
  await page.reload();
  await expect(page.locator('[data-notes]')).toHaveCount(0);
});

test('the Wrapped card is the default and carries no message text or titles', async ({ page }) => {
  await page.goto('/share?demo');
  const svg = page.locator('[data-testid=card-preview] svg');
  await expect(svg).toContainText('AI Wrapped');
  await expect(svg).toContainText('My 2026 with AI.');
  const text = (await svg.textContent()) ?? '';
  expect(text).not.toContain('Pricing page copy');
  expect(text).not.toContain('Prep me for my call');
});
