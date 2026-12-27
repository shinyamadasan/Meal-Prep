const { test, expect } = require('@playwright/test');
const { waitForAppReady } = require('./app-ready');

// AP-MP-20261226-167: at 320-360px and normal text size, a quantity or staple control plus a
// long freshness badge squeezed the name to one letter per line and cut off the use-by date.

async function loadKitchen(page, { select }) {
  await page.route('**/firebasejs/**', (r) => r.abort());
  await page.addInitScript(() => {
    localStorage.clear();
    localStorage.setItem('mealPrepHelpSeen', '1');
    localStorage.setItem('mealPrepStartDone', '1');
    localStorage.setItem('pantryOnboardingDone', '1');
  });
  await page.goto('/index.html', { waitUntil: 'domcontentloaded' });
  await waitForAppReady(page);
  await page.evaluate((selectMode) => {
    const day = (n) => {
      const d = new Date();
      d.setDate(d.getDate() + n);
      return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
    };
    const item = (id, name, extra) => Object.assign({ id, name, quantity: 2, unit: 'pcs', storage: 'fridge', purchaseDate: day(0) }, extra);
    const staple = (id, name, extra) => item(id, name, Object.assign({ storage: 'counter', isStaple: true, stockLevel: 'low', quantity: null, unit: '' }, extra));
    AppState.pantry = [
      staple('n1', 'Brown Sugar', { purchaseDate: day(-900) }),
      staple('n2', 'Cooking Oil 2', { purchaseDate: day(-900) }),
      item('n3', 'Ground beef', { quantity: 500, unit: 'g', purchaseDate: day(-10) }),
      item('n4', 'Chicken breast', { purchaseDate: '' }),
      item('n5', 'Spinach', { purchaseDate: day(-30) }),
      item('n6', 'Frozen peas', { storage: 'freezer', purchaseDate: day(-500) }),
      item('n7', 'Parmesan cheese', { quantity: 1000, unit: 'containers', expiryDate: day(200), dateMode: 'expiry' }),
      item('n8', 'Champignoncremesuppe mit Pilzen und Kräutern', { quantity: 1.5, unit: 'containers', expiryDate: day(3), dateMode: 'expiry' }),
      item('n9', 'Eggs', { quantity: 12, expiryDate: day(-12), dateMode: 'expiry' })
    ];
    showTab('fridge');
    if (selectMode) { pantrySelectMode = true; renderPantry(); }
  }, select);
  await expect(page.locator('#pantry-list .pi-row')).toHaveCount(9);
}

function measure(page) {
  return page.evaluate(() => {
    const rows = [...document.querySelectorAll('#pantry-list .pi-row')].map((row) => {
      row.scrollIntoView();
      const name = row.querySelector('.pi-name');
      const date = row.querySelector('.pi-date');
      const level = row.querySelector('button.pt-level');
      const badge = row.querySelector('.pantry-fresh-badge');
      const lb = level && level.getBoundingClientRect();
      const bb = badge && badge.getBoundingClientRect();
      // The 44px tap area is centred on the button; a badge stacked under it must stay clear.
      const covered = !!(lb && bb && bb.top >= lb.bottom && lb.top + lb.height / 2 + 22 > bb.top + 0.5);
      return {
        name: name.textContent,
        nameWidth: name.getBoundingClientRect().width,
        nameLines: Math.round(name.getBoundingClientRect().height / parseFloat(getComputedStyle(name).lineHeight)),
        dateCut: !!date && (date.scrollWidth > date.clientWidth + 1 || date.getBoundingClientRect().right > row.getBoundingClientRect().right),
        covered,
        tap: level && {
          width: lb.width,
          height: parseFloat(getComputedStyle(level, '::after').height)
        }
      };
    });
    return { rows, overflow: document.documentElement.scrollWidth - window.innerWidth };
  });
}

for (const width of [320, 360, 375, 390]) {
  for (const select of [false, true]) {
    test(`${width}px keeps names and dates readable${select ? ' while selecting' : ''}`, async ({ page }) => {
      await page.setViewportSize({ width, height: 844 });
      await loadKitchen(page, { select });
      const { rows, overflow } = await measure(page);
      expect(overflow).toBeLessThanOrEqual(0);
      for (const row of rows) {
        expect(row.nameWidth, row.name).toBeGreaterThanOrEqual(60);
        expect(row.nameLines, row.name).toBeLessThan(3);
        expect(row.dateCut, row.name).toBe(false);
        expect(row.covered, row.name).toBe(false);
        if (row.tap) {
          expect(row.tap.width, row.name).toBeGreaterThanOrEqual(44);
          expect(row.tap.height, row.name).toBeGreaterThanOrEqual(44);
        }
      }
      expect(rows.some((row) => row.tap), 'a staple level button is on screen').toBe(true);
    });
  }
}
