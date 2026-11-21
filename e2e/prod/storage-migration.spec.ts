/**
 * Data saved under the product's former name loads under the new one, in the production build:
 * here /boot.js moves the settings and saved-key list before it writes the security policy, so the
 * migrated key is allowed without a reload.
 */
import { test } from '@playwright/test';
import { migrationScenario } from '../storage-migration';

test('saved audits, settings and encrypted keys survive the rename', async ({ page }) => {
  test.setTimeout(90_000);
  await migrationScenario(page, 'http://localhost:5181');
});
