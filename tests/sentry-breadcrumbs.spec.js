const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const { test, expect } = require('@playwright/test');
const { waitForAppReady } = require('./app-ready');

// AP-MP-20261225-136: household text must not travel to Sentry in breadcrumbs.
// Nothing here reaches Sentry: every *.sentry.io request is answered by the test.

// The exact Sentry 7.119.0 bundle.min.js, gzipped so line-ending conversion cannot
// change its bytes. index.html's integrity hash rejects anything else.
const BUNDLE = 'https://browser.sentry-cdn.com/7.119.0/bundle.min.js';
const BUNDLE_BODY = zlib.gunzipSync(
  fs.readFileSync(path.join(__dirname, 'fixtures', 'sentry-browser-7.119.0.bundle.min.js.gz')));

const ITEM = 'Zzitem "Lola" ] [x';
const ITEM_MARK = 'Zzitem';
const RECIPE_MARK = 'Zzrecipe';
const CONSOLE_MARK = 'Zzconsole';
const QUERY_MARK = 'Zzquery';

test('error reports keep the error and context but no household or console text', async ({ page }) => {
  const sent = [];
  await page.route('**/firebasejs/**', r => r.abort());
  await page.route(/^https:\/\/([^/]+\.)?sentry\.io\//, r => {
    sent.push(r.request().postData() || '');
    return r.fulfill({ status: 200, headers: { 'Access-Control-Allow-Origin': '*' }, body: '{}' });
  });
  await page.route(BUNDLE, r => r.fulfill({
    status: 200,
    contentType: 'application/javascript',
    headers: { 'Access-Control-Allow-Origin': '*' },
    body: BUNDLE_BODY
  }));
  await page.route('https://api.nal.usda.gov/**', r => r.fulfill({
    status: 200, headers: { 'Access-Control-Allow-Origin': '*' }, body: '{}'
  }));
  await page.addInitScript(() => {
    localStorage.setItem('mealPrepHelpSeen', '1');
    localStorage.setItem('pantryOnboardingDone', '1');
    localStorage.setItem('mealPrepStartDone', '1');
  });

  await page.goto('/index.html');
  await waitForAppReady(page);
  await page.waitForFunction(() => !!(window.Sentry && window.Sentry.getCurrentHub().getClient()));

  await page.evaluate(item => {
    AppState.groceryList = [{ id: 1, name: item, category: 'Vegetable', quantity: 2, unit: 'pcs', checked: false }];
    showTab('grocery');
  }, ITEM);
  // Tap the row's own padding (the element that carries aria-label="<item name>").
  await page.locator('.grocery-item').click({ position: { x: 4, y: 4 } });

  await page.evaluate(async ([recipe, note, query]) => {
    // Recipe names appear in alt/title/aria-label attributes; click one of each.
    for (const attr of ['alt', 'title', 'aria-label', 'name']) {
      const el = document.createElement(attr === 'alt' ? 'img' : 'button');
      el.setAttribute(attr, recipe + ' ' + attr);
      document.body.appendChild(el);
      el.click();
      el.remove();
    }
    const input = document.createElement('input');
    input.setAttribute('aria-label', recipe + ' input');
    document.body.appendChild(input);
    input.dispatchEvent(new KeyboardEvent('keypress', { key: 'a', bubbles: true }));
    input.remove();
    console.log('saved', note, { name: note });
    console.warn(note);
    console.error(note, new Error(note));
    // Same shape as the app's USDA lookup: the typed food name is in the query string.
    await fetch('https://api.nal.usda.gov/fdc/v1/foods/search?query=' + query);
    reportError(new Error('synthetic sync failure'), 'saveToFirestore');
  }, [RECIPE_MARK, CONSOLE_MARK, QUERY_MARK]);

  await expect.poll(() => sent.some(b => b.includes('synthetic sync failure'))).toBe(true);
  const envelope = sent.find(b => b.includes('synthetic sync failure'));

  const event = JSON.parse(envelope.split('\n')[2]);
  expect(event.exception.values[0].value).toBe('synthetic sync failure');
  expect(event.exception.values[0].stacktrace.frames.length).toBeGreaterThan(0);
  expect(event.extra.context).toBe('saveToFirestore');

  const all = sent.join('\n');
  const found = [ITEM_MARK, RECIPE_MARK, CONSOLE_MARK, QUERY_MARK].filter(m => all.includes(m));
  expect(found, JSON.stringify(event.breadcrumbs, null, 1)).toEqual([]);

  // The trail itself survives: which element was clicked and which endpoint was called.
  const trail = event.breadcrumbs || [];
  expect(trail.filter(b => b.category === 'ui.click').map(b => b.message)).toContain('div');
  expect(trail.filter(b => b.category === 'ui.input').map(b => b.message)).toContain('input');
  expect(trail.filter(b => b.category === 'fetch').map(b => b.data.url))
    .toContain('https://api.nal.usda.gov/fdc/v1/foods/search');
});
