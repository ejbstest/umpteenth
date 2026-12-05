/**
 * The storage migration, end to end in a real browser: save settings, an API key and an audit, put
 * them back under the product's former names exactly as the previous version stored them, reload,
 * and check that everything loads under the new names, the old ones are gone, and the key still
 * decrypts. The old names come from the migration module, never spelled out here.
 */
import { expect, type Page, type Request } from '@playwright/test';
import { MIGRATED_KEY, RENAMED_DATABASES, RENAMED_LOCAL_KEYS, SHARE_URL_RENAME } from '../apps/web/src/storage/migrate';
import { seededZip, upload } from './helpers';

const PASSPHRASE = 'correct horse battery';

async function mockAnthropic(page: Page, origin: string): Promise<Request[]> {
  const external: Request[] = [];
  page.context().on('request', (r) => {
    if (!r.url().startsWith(origin) && !/^(data|blob):/.test(r.url())) external.push(r);
  });
  // On the context, not the page: in the production build the service worker makes the request,
  // and only context routes see service-worker requests. Nothing may reach the real API.
  await page.context().route('https://api.anthropic.com/**', async (route) => {
    const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': 'POST, OPTIONS' };
    if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
    const reply = { id: 'msg', type: 'message', role: 'assistant', model: 'claude-opus-5-5', content: [{ type: 'text', text: JSON.stringify({ rules: [] }) }], stop_reason: 'end_turn', stop_sequence: null, usage: { input_tokens: 1, output_tokens: 1 } };
    return route.fulfill({ status: 200, headers: { ...cors, 'content-type': 'application/json' }, body: JSON.stringify(reply) });
  });
  return external;
}

/** Moves every database and key from its new name back to its old one, as the previous version left them. */
async function putBackUnderOldNames(page: Page) {
  // A same-origin page that runs none of the app's code, so nothing holds the databases open.
  await page.goto('/favicon.svg');
  await page.evaluate(
    async ({ dbs, keys, marker, share }) => {
      const req = <T>(r: IDBRequest<T>) => new Promise<T>((res, rej) => ((r.onsuccess = () => res(r.result)), (r.onerror = () => rej(r.error))));
      for (const [oldName, newName] of dbs) {
        const names = (await indexedDB.databases()).map((d) => d.name);
        if (!names.includes(newName)) continue;
        const src = await req(indexedDB.open(newName));
        const stores = Array.from(src.objectStoreNames).map((n) => {
          const s = src.transaction(n).objectStore(n);
          return { n, keyPath: s.keyPath, autoIncrement: s.autoIncrement, store: s };
        });
        const data = await Promise.all(stores.map(async (s) => ({ ...s, keys: await req(s.store.getAllKeys()), values: await req(s.store.getAll()) })));
        const version = src.version;
        src.close();
        const open = indexedDB.open(oldName, version);
        open.onupgradeneeded = () => {
          for (const s of data) open.result.createObjectStore(s.n, { keyPath: s.keyPath, autoIncrement: s.autoIncrement });
        };
        const dst = await req(open);
        if (data.length) {
          const tx = dst.transaction(
            data.map((s) => s.n),
            'readwrite',
          );
          for (const s of data) s.values.forEach((v, i) => (s.keyPath === null ? tx.objectStore(s.n).put(v, s.keys[i]) : tx.objectStore(s.n).put(v)));
          await new Promise((res) => (tx.oncomplete = res));
        }
        dst.close();
        await req(indexedDB.deleteDatabase(newName));
      }
      for (const [oldKey, newKey] of keys) {
        let v = localStorage.getItem(newKey);
        if (v === null) continue;
        if (newKey === keys[0]![1]) v = JSON.stringify({ ...JSON.parse(v), shareUrl: share[0] });
        localStorage.setItem(oldKey, v);
        localStorage.removeItem(newKey);
      }
      localStorage.removeItem(marker);
    },
    { dbs: RENAMED_DATABASES, keys: RENAMED_LOCAL_KEYS, marker: MIGRATED_KEY, share: SHARE_URL_RENAME },
  );
  const left = await page.evaluate(async () => ({ dbs: (await indexedDB.databases()).map((d) => d.name).sort(), keys: Object.keys(localStorage).sort() }));
  expect(left.dbs).toEqual(RENAMED_DATABASES.map(([o]) => o).filter((o) => left.dbs.includes(o)));
  expect(left.dbs.length).toBeGreaterThanOrEqual(2);
  expect(left.keys).toEqual(RENAMED_LOCAL_KEYS.map(([o]) => o).sort());
}

export async function migrationScenario(page: Page, origin: string) {
  const external = await mockAnthropic(page, origin);
  await page.emulateMedia({ reducedMotion: 'reduce' });

  // 1. Use the app: a name to redact, an encrypted key, and a saved audit.
  await page.goto('/settings');
  await page.locator('main').waitFor();
  await page.getByLabel('Names', { exact: true }).fill('Priya Natarajan');
  await page.getByRole('button', { name: 'Save names' }).click();
  await page.getByLabel('Polish wording with an AI provider').check();
  await page.getByLabel('Anthropic (your API key)').check();
  await page.getByLabel('API key', { exact: true }).fill('sk-ant-test-key-1234');
  await page.getByLabel('Passphrase to encrypt your key').fill(PASSPHRASE);
  await page.getByRole('button', { name: 'Save key' }).click();
  await expect(page.getByText('A key ending in 1234 is saved.')).toBeVisible();
  await page.goto('/import');
  await upload(page, 'chatgpt-export.zip', seededZip(80, 31));
  await page.getByRole('button', { name: /Run the audit on 80 conversations/ }).click({ timeout: 30_000 });
  // The audit is shown step by step for about 7 s before the report opens (AnalyzingScreen).
  await expect(page).toHaveURL(/\/report$/, { timeout: 20_000 });

  // 2. Store it all under the old names, as the previous version did.
  await putBackUnderOldNames(page);

  // 3. Open the app again: everything is there under the new names.
  await page.goto('/settings');
  await page.locator('main').waitFor();
  await expect(page.getByText('A key ending in 1234 is saved.')).toBeVisible();
  await expect(page.getByLabel('Names', { exact: true })).toHaveValue('Priya Natarajan');
  await expect(page.getByLabel('Polish wording with an AI provider')).toBeChecked();
  await expect(page.getByRole('button', { name: /^Delete saved audit:/ })).toHaveCount(1);
  const after = await page.evaluate(async () => ({ dbs: (await indexedDB.databases()).map((d) => d.name).sort(), keys: Object.keys(localStorage).sort() }));
  for (const [oldName, newName] of RENAMED_DATABASES) {
    expect(after.dbs).not.toContain(oldName);
    if (newName !== RENAMED_DATABASES[2]![1]) expect(after.dbs).toContain(newName);
  }
  for (const [oldKey, newKey] of RENAMED_LOCAL_KEYS) {
    expect(after.keys).not.toContain(oldKey);
    expect(after.keys).toContain(newKey);
  }

  // The old share-card placeholder became the real address.
  await page.goto('/share?demo');
  await expect(page.getByTestId('card-preview').locator('svg')).toContainText('umpteenth.app');

  // 4. The migrated key still decrypts: send a polish request with it (to a mocked API).
  await page.goto('/report?demo');
  await page.getByRole('button', { name: 'Polish wording' }).click();
  const dialog = page.getByRole('dialog', { name: 'What will be sent' });
  await dialog.getByLabel(/Passphrase to unlock your Anthropic key/).fill(PASSPHRASE);
  const sent = page.waitForRequest((r) => r.url().startsWith('https://api.anthropic.com/v1/messages') && r.method() === 'POST');
  await dialog.getByRole('button', { name: 'Send to Anthropic' }).click();
  const request = await sent;
  expect(request.headers()['authorization']).toBe('Bearer sk-ant-test-key-1234');
  await expect(page.getByRole('status').filter({ hasText: /Wording polished/ })).toBeVisible();
  expect(new Set(external.map((r) => new URL(r.url()).host))).toEqual(new Set(['api.anthropic.com']));
}
