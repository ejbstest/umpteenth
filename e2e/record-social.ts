/**
 * Renders the GitHub social preview, 1280 × 640, from the sample report (synthetic data).
 *
 *   pnpm exec tsx e2e/record-social.ts          → docs/social-preview.png
 *
 * Needs the app running (dev on 5180 or production preview on 5181; BASE picks one).
 */
import { chromium } from '@playwright/test';

const BASE = process.env.BASE ?? 'http://localhost:5180';
const OUT = process.argv[2] ?? 'docs/social-preview.png';

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1280, height: 640 }, deviceScaleFactor: 1, reducedMotion: 'reduce' });
await page.goto(`${BASE}/social`);
await page.locator('[data-ready="true"]').waitFor();
await page.locator('.social-frame').screenshot({ path: OUT });
await browser.close();
console.log(`${OUT}: 1280×640`);
