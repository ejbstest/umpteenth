// Dev helper: screenshots a URL at a width. node e2e/shoot.mjs <url> <out.png> [width] [height]
import { chromium } from 'playwright';
const [url, out, width = '1440', height = '900'] = process.argv.slice(2);
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: Number(width), height: Number(height) }, deviceScaleFactor: 1 });
await page.goto(url);
await page.waitForLoadState('networkidle');
await page.evaluate(() => document.fonts.ready);
await page.screenshot({ path: out, fullPage: true });
await browser.close();
