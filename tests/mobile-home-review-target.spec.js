const { test, expect } = require('@playwright/test');
const { waitForAppReady } = require('./app-ready');

// The attention header's Review button sits inside a <summary>, so a near miss
// used to toggle the list instead of opening the attention view.

async function loadWithAttention(page) {
  await page.route('**/firebasejs/**', (r) => r.abort());
  await page.addInitScript(() => {
    localStorage.clear();
    localStorage.setItem('mealPrepHelpSeen', '1');
    localStorage.setItem('mealPrepStartDone', '1');
    localStorage.setItem('pantryOnboardingDone', '1');
  });
  await page.goto('/index.html', { waitUntil: 'domcontentloaded' });
  await waitForAppReady(page);
  await page.evaluate(() => {
    const d = new Date();
    d.setDate(d.getDate() - 4);
    const day = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
    AppState.deletions = {};
    AppState.cookedMeals = [];
    AppState.pantry = [
      { id: 'mhr_1', name: 'Old Broccoli', category: 'Vegetable', dateMode: 'expiry', expiryDate: day, storage: 'fridge' },
      { id: 'mhr_2', name: 'Old Milk', category: 'Dairy', dateMode: 'expiry', expiryDate: day, storage: 'fridge' }
    ];
    showTab('dashboard');
    renderDashboard();
    // Count calls so "Review opened the view" is distinct from a plain toggle.
    const original = window.openAttentionView;
    window.__reviewCalls = 0;
    window.openAttentionView = function () { window.__reviewCalls++; return original.apply(this, arguments); };
  });
  await settledHeader(page);
}

// openAttentionView() smooth-scrolls, so wait for the header to stop moving.
async function settledHeader(page) {
  await page.evaluate(async () => {
    const header = document.querySelector('#dash-attention > summary');
    header.scrollIntoView({ block: 'center', behavior: 'instant' });
    let last = null;
    for (let still = 0; still < 5;) {
      await new Promise((r) => setTimeout(r, 50));
      const top = header.getBoundingClientRect().top;
      still = top === last ? still + 1 : 0;
      last = top;
    }
  });
}

const isOpen = (page) => page.evaluate(() => document.getElementById('dash-attention').open);
const reviewCalls = (page) => page.evaluate(() => window.__reviewCalls);

// The contiguous run of pixels, through the button's centre, that hit-test to it.
function hitArea(page) {
  return page.evaluate(() => {
    const btn = document.querySelector('.dash-attn-review-btn');
    const r = btn.getBoundingClientRect();
    const x = r.left + r.width / 2;
    const mid = r.top + r.height / 2;
    const hits = (y) => document.elementFromPoint(x, y) === btn;
    let top = mid;
    let bottom = mid;
    while (hits(top - 0.5)) top -= 0.5;
    while (hits(bottom + 0.5)) bottom += 0.5;
    return { x, top, bottom, height: bottom - top };
  });
}

for (const width of [390, 320]) {
  test.describe('Home attention header at ' + width + 'px', () => {
    test.use({ viewport: { width, height: 844 }, hasTouch: true });

    test('Review has a 44px hit area that opens the view', async ({ page }) => {
      await loadWithAttention(page);
      const area = await hitArea(page);
      expect(area.height).toBeGreaterThanOrEqual(44);

      // Near both edges of the area, well outside the visible 20px pill.
      for (const edge of ['top', 'bottom']) {
        await page.evaluate(() => { document.getElementById('dash-attention').open = false; });
        await settledHeader(page);
        const fresh = await hitArea(page);
        const before = await reviewCalls(page);
        await page.touchscreen.tap(fresh.x, edge === 'top' ? fresh.top + 1 : fresh.bottom - 1);
        await expect.poll(() => reviewCalls(page)).toBe(before + 1);
        expect(await isOpen(page)).toBe(true);
      }

      // A second Review tap on an open list must not toggle it shut.
      await page.locator('.dash-attn-review-btn').tap();
      expect(await isOpen(page)).toBe(true);
    });

    test('the rest of the header still toggles the list', async ({ page }) => {
      await loadWithAttention(page);
      await page.locator('#dash-attention .dash-attn-summary').tap();
      expect(await isOpen(page)).toBe(true);
      await page.locator('#dash-attention .dash-attn-summary').tap();
      expect(await isOpen(page)).toBe(false);
      expect(await reviewCalls(page)).toBe(0);
    });

    test('the enlarged area stays above the rows of an open list', async ({ page }) => {
      await loadWithAttention(page);
      await page.locator('#dash-attention .dash-attn-summary').tap();
      const area = await hitArea(page);
      const contentTop = await page.evaluate(() =>
        document.querySelector('#dash-attention > summary').nextElementSibling.getBoundingClientRect().top);
      expect(area.bottom).toBeLessThanOrEqual(contentTop + 0.5);
    });
  });
}
