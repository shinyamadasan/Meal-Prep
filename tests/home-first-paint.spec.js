// AP-MP-20261224-074: on a phone the below-the-fold Home cards skip layout for the first paint only.
const { test, expect } = require('@playwright/test');
const { waitForAppReady } = require('./app-ready');

const CARDS = '#dashboard .home-command-grid > div + div > div';

// Records each card's content-visibility the moment the first Home render reaches the DOM.
async function boot(page) {
  await page.route('**/firebasejs/**', r => r.abort());
  await page.addInitScript(cards => {
    localStorage.setItem('mealPrepHelpSeen', '1');
    localStorage.setItem('mealPrepStartDone', '1');
    localStorage.setItem('pantryOnboardingDone', '1');
    new MutationObserver((_, observer) => {
      if (!document.querySelector(cards)) return;
      const visibility = selector => [...document.querySelectorAll(selector)].map(e => getComputedStyle(e).contentVisibility);
      window.__firstHome = { cards: visibility(cards), food: visibility('#dashboard .home-food, #dashboard .routine-log-actions') };
      observer.disconnect();
    }).observe(document, { subtree: true, childList: true });
  }, CARDS);
  await page.goto('/index.html');
  await waitForAppReady(page);
  await expect(page.locator('#dashboard .home-first-paint')).toHaveCount(0);
}

const current = page => page.locator(CARDS).evaluateAll(els => els.map(e => getComputedStyle(e).contentVisibility));

test('phone: cards below the fold are deferred for the first paint, then shown', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await boot(page);
  const first = await page.evaluate(() => window.__firstHome);
  expect(first.cards.length).toBeGreaterThan(1);
  expect(new Set(first.cards)).toEqual(new Set(['hidden']));
  expect(new Set(first.food)).toEqual(new Set(['visible']));
  expect(new Set(await current(page))).toEqual(new Set(['visible']));
  await expect(page.locator('#dashboard .cook-choices strong').first()).toBeVisible();

  // Later renders never defer again.
  const later = await page.evaluate(() => {
    renderDashboard();
    return document.querySelector('#dashboard .dashboard').classList.contains('home-first-paint');
  });
  expect(later).toBe(false);
});

test('desktop: nothing is deferred', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await boot(page);
  const first = await page.evaluate(() => window.__firstHome);
  expect(first.cards.length).toBeGreaterThan(1);
  expect(new Set(first.cards)).toEqual(new Set(['visible']));
});
