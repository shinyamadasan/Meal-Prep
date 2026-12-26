const { test, expect } = require('@playwright/test');
const { waitForAppReady } = require('./app-ready');

// "Used 1" changes stored portions on one tap, so it needs a full-size phone target (AP-MP-20261225-128).
const TABS = [
  { tab: 'fridge', list: '#fridge-prepared-flavors-list' },
  { tab: 'flavors', list: '#prepared-flavors-list' }
];

async function load(page, tab, list) {
  await page.route('**/firebasejs/**', r => r.abort());
  await page.addInitScript(() => {
    localStorage.setItem('mealPrepHelpSeen', '1');
    localStorage.setItem('pantryOnboardingDone', '1');
    localStorage.setItem('mealPrepStartDone', '1');
  });
  await page.goto('/index.html');
  await waitForAppReady(page);
  await page.evaluate(tab => {
    const flavor = (id, name) => ({ id, name, ingredients: [], instructions: 'Mix.', worksWith: [], tags: [] });
    const batch = (id, flavorId) => ({ id, flavorId, portionsInitial: 8, portionsRemaining: 8, storage: 'freezer', expiresAt: '2099-01-01' });
    AppState.flavors = [
      flavor('f1', 'Curry-Coconut'),
      flavor('f2', 'Extra long soy, calamansi, garlic and black pepper marinade'),
      flavor('f3', 'Soy-Calamansi')
    ];
    AppState.preparedFlavors = [batch('p1', 'f1'), batch('p2', 'f2'), batch('p3', 'f3')];
    showTab(tab);
    renderPreparedFlavors();
  }, tab);
  await expect(page.locator(list + ' .prepared-flavor-use')).toHaveCount(3);
}

for (const { tab, list } of TABS) {
  for (const width of [390, 320]) {
    test(`Used 1 has a 44px hit height on ${tab} at ${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 844 });
      await load(page, tab, list);
      const buttons = page.locator(list + ' .prepared-flavor-use');
      for (let i = 0; i < 3; i++) {
        const r = await buttons.nth(i).evaluate(el => {
          el.scrollIntoView({ block: 'center' });
          const b = el.getBoundingClientRect();
          const x = b.left + b.width / 2;
          const y = b.top + b.height / 2;
          const misses = [-21.5, 0, 21.5].filter(dy => !el.contains(document.elementFromPoint(x, y + dy)));
          const overlaps = [...document.querySelectorAll('button, a[href], input, select, textarea')]
            .filter(other => other !== el && other.getClientRects().length)
            .filter(other => {
              const o = other.getBoundingClientRect();
              return o.left < b.right && o.right > b.left && o.top < b.bottom && o.bottom > b.top;
            })
            // Fixed bars scroll over content; only in-page neighbours count.
            .filter(other => el.closest('.tab-content').contains(other)).length;
          const card = el.closest('.prepared-flavor-card').getBoundingClientRect();
          const inside = b.left >= card.left && b.right <= card.right && b.top >= card.top && b.bottom <= card.bottom;
          return { misses, overlaps, inside };
        });
        expect(r, `button ${i}`).toEqual({ misses: [], overlaps: 0, inside: true });
      }
    });
  }

  test(`Used 1 keeps its compact desktop size on ${tab}`, async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await load(page, tab, list);
    const box = await page.locator(list + ' .prepared-flavor-use').first().boundingBox();
    expect(box.height).toBeLessThan(35);
  });
}

test('a tap near the lower edge of Used 1 takes one portion', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await load(page, 'fridge', TABS[0].list);
  const button = page.locator(TABS[0].list + ' .prepared-flavor-use').first();
  await button.evaluate(el => el.scrollIntoView({ block: 'center' }));
  const b = await button.boundingBox();
  await page.mouse.click(b.x + b.width / 2, b.y + b.height / 2 + 20);
  await expect.poll(() => page.evaluate(() => AppState.preparedFlavors.map(p => p.portionsRemaining).sort())).toEqual([7, 8, 8]);
});
