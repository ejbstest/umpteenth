/** Data saved under the product's former name loads under the new one (development build). */
import { test } from '@playwright/test';
import { migrationScenario } from './storage-migration';

test('saved audits, settings and encrypted keys survive the rename', async ({ page }) => {
  test.setTimeout(90_000);
  await migrationScenario(page, 'http://localhost:5180');
});
