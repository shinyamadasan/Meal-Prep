const { test, expect } = require('@playwright/test');
const { waitForAppReady } = require('./app-ready');

// AP-MP-20261224-112: the Sentry bundle is pinned with Subresource Integrity.
// Nothing here reaches Sentry: the bundle URL is served by the test and ingest is aborted.

const BUNDLE = 'https://browser.sentry-cdn.com/7.119.0/bundle.min.js';

test('altered bytes at the Sentry bundle URL do not run and the app still boots', async ({ page }) => {
  await page.route('**/firebasejs/**', r => r.abort());
  await page.route('**/*.sentry.io/**', r => r.abort());

  let served = 0;
  await page.route(BUNDLE, r => {
    served++;
    return r.fulfill({
      status: 200,
      contentType: 'application/javascript',
      // Without this the CORS check would reject the script before integrity is looked at.
      headers: { 'Access-Control-Allow-Origin': '*' },
      body: 'window.__tampered = true; window.Sentry = { init() { window.__tamperedInit = true; } };'
    });
  });

  const errors = [];
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });

  await page.goto('/index.html');
  await waitForAppReady(page);

  // The browser names the integrity check as the reason for blocking.
  await expect.poll(() => errors.some(e => /integrity/i.test(e) && e.includes(BUNDLE))).toBe(true);
  expect(served).toBe(1);
  expect(await page.evaluate(() => [window.__tampered, window.__tamperedInit, typeof window.Sentry]))
    .toEqual([undefined, undefined, 'undefined']);
  await expect(page.locator('#dashboard')).toBeVisible();
});
