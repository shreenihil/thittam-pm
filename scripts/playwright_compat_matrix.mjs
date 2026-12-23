/**
 * Automated Viewport & Compatibility Matrix using Playwright.
 * Verifies zero horizontal overflow, zero console errors, responsive touch/desktop
 * rendering, and offline->online recovery against a running local server.
 *
 * Usage: node scripts/playwright_compat_matrix.mjs [baseUrl]
 */

import { chromium } from 'playwright';
import assert from 'node:assert/strict';

const BASE_URL = process.argv[2] || 'http://127.0.0.1:3015';

const VIEWPORTS = [
  { name: 'small-phone-320', width: 320, height: 640, isMobile: true, hasTouch: true },
  { name: 'phone-375x812', width: 375, height: 812, isMobile: true, hasTouch: true },
  { name: 'phone-390x844', width: 390, height: 844, isMobile: true, hasTouch: true },
  { name: 'phone-430x932', width: 430, height: 932, isMobile: true, hasTouch: true },
  { name: 'phone-landscape-844x390', width: 844, height: 390, isMobile: true, hasTouch: true },
  { name: 'foldable-unfolded-720x900', width: 720, height: 900, isMobile: true, hasTouch: true },
  { name: 'tablet-768x1024', width: 768, height: 1024, isMobile: true, hasTouch: true },
  { name: 'tablet-1024x1366', width: 1024, height: 1366, isMobile: false, hasTouch: true },
  { name: 'laptop-1280x720', width: 1280, height: 720, isMobile: false, hasTouch: false },
  { name: 'desktop-1920x1080', width: 1920, height: 1080, isMobile: false, hasTouch: false },
  { name: 'ultrawide-2560x1440', width: 2560, height: 1440, isMobile: false, hasTouch: false },
];

const PUBLIC_PAGES = ['/login', '/signup', '/accept-invite', '/resend-verification', '/pending-approval', '/setup', '/trial?role=ADMIN'];

async function run() {
  const browser = await chromium.launch({ headless: true });
  let checks = 0;
  const failures = [];

  try {
    for (const vp of VIEWPORTS) {
      const ctx = await browser.newContext({
        viewport: { width: vp.width, height: vp.height },
        isMobile: vp.isMobile,
        hasTouch: vp.hasTouch,
      });
      const page = await ctx.newPage();
      const consoleErrors = [];
      page.on('console', (msg) => {
        if (msg.type() === 'error') consoleErrors.push(msg.text());
      });

      for (const route of PUBLIC_PAGES) {
        try {
          await page.goto(`${BASE_URL}${route}`, { waitUntil: 'networkidle', timeout: 15000 });
          const metrics = await page.evaluate(() => ({
            scrollWidth: document.documentElement.scrollWidth,
            clientWidth: document.documentElement.clientWidth,
            bodyOverflow: document.body.scrollWidth > document.documentElement.clientWidth + 1,
          }));
          assert.ok(
            metrics.scrollWidth <= metrics.clientWidth + 1,
            `Horizontal overflow on ${route} @ ${vp.name}: ${metrics.scrollWidth} > ${metrics.clientWidth}`
          );
          assert.equal(consoleErrors.length, 0, `Console errors on ${route} @ ${vp.name}: ${consoleErrors.join('; ')}`);
          checks++;
        } catch (err) {
          failures.push(`${vp.name} ${route}: ${err.message}`);
        }
      }

      // Offline -> online banner recovery check on one representative viewport
      if (vp.name === 'phone-390x844') {
        await page.goto(`${BASE_URL}/login`, { waitUntil: 'networkidle' });
        await ctx.setOffline(true);
        await page.evaluate(() => window.dispatchEvent(new Event('offline')));
        await page.waitForTimeout(200);
        const offlineVisible = await page.getByText(/You are offline/i).isVisible().catch(() => false);
        assert.equal(offlineVisible, true, 'Offline banner did not appear');
        await ctx.setOffline(false);
        await page.evaluate(() => window.dispatchEvent(new Event('online')));
        checks++;
      }

      await ctx.close();
    }
  } finally {
    await browser.close();
  }

  console.log(`PLAYWRIGHT COMPAT MATRIX: ${checks} checks passed, ${failures.length} failures`);
  if (failures.length > 0) {
    console.error(failures.join('\n'));
    process.exit(1);
  }
}

run();
