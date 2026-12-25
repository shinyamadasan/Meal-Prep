const { test, expect } = require('@playwright/test');
const { waitForAppReady } = require('./app-ready');

// AP-MP-20261224-083: the page allows pinch-zoom, so every field must be at least 16px
// or iOS zooms in by itself when the field gets focus. Synthetic data only.

const TABS = ['dashboard', 'cook', 'recipes', 'planner', 'prep', 'fridge', 'grocery',
  'storage', 'nutrition', 'ingredients', 'flavors', 'hacks'];

// Modals whose fields are built when they open. Every other .modal has static fields.
const OPENERS = {
  'recipe-modal': () => openAddRecipeModal(),
  'ingredient-browser-modal': () => openIngredientBrowser(),
  'batch-picker-modal': () => openBatchPickerModal(),
  'manual-cooked-modal': () => openManualCookedModal(),
  'flavor-modal': () => openAddFlavorModal(),
  'bulk-add-modal': () => openBulkAddModal(),
  'settings-modal': () => openSettingsModal()
};

async function boot(page) {
  await page.route('**/firebasejs/**', r => r.abort());
  await page.addInitScript(() => {
    localStorage.setItem('mealPrepHelpSeen', '1');
    localStorage.setItem('pantryOnboardingDone', '1');
    localStorage.setItem('mealPrepStartDone', '1');
  });
  await page.goto('/index.html');
  await waitForAppReady(page);
  await page.evaluate(() => {
    AppState.pantry = [
      { id: 'p1', name: 'Rice', quantity: 2, unit: 'kg', storage: 'counter', category: 'Grain' },
      { id: 'p2', name: 'Extra long native cane vinegar', quantity: 12.75, unit: 'pcs', storage: 'fridge', dateMode: 'expiry', expiryDate: '2099-01-01' },
      { id: 'p3', name: 'Chicken Breast', quantity: 1, unit: 'kg', storage: 'freezer' }
    ];
    AppState.recipes = [{
      id: 'r1', name: 'Test stew', category: 'Dinner', baseServings: 4, currentServings: 4, prepTime: 10, cookTime: 20,
      ingredients: [{ name: 'Rice', quantity: 1, unit: 'kg' }], instructions: 'Cook.'
    }];
    patchMissingNutrition(AppState.recipes);
    AppState.cookedMeals = [{
      id: 'c1', name: 'Test adobo', storage: 'fridge', cookedDate: todayISO(), fridgeLife: 4, freezerLife: 90,
      portionsInitial: 4, portionsRemaining: 3
    }];
    AppState.groceryList = [{ id: 'g1', name: 'Onion', quantity: 3, unit: 'pcs', category: 'Vegetable' }];
    AppState.ingredientPrices = { Onion: { prices: { [getMyStores()[0]]: '₱1,250.50' } } };
    AppState.userIngredients = [{ id: 'u1', name: 'Test tuna', unit: 'pcs', category: 'Protein' }];
  });
}

// Visible fields that are under 16px, and how many visible fields there are.
const fields = page => page.evaluate(() => {
  const skip = ['checkbox', 'radio', 'file', 'hidden', 'button', 'submit', 'range', 'color'];
  const all = Array.from(document.querySelectorAll('input, select, textarea'))
    .filter(el => !skip.includes(el.type) && el.checkVisibility() && el.getClientRects().length);
  return {
    count: all.length,
    small: all.filter(el => parseFloat(getComputedStyle(el).fontSize) < 16)
      .map(el => `${el.id || el.className || el.name}: ${getComputedStyle(el).fontSize}`)
  };
});

const overflow = page => page.evaluate(() => document.documentElement.scrollWidth - innerWidth);

async function check(page, where, minimum = 1) {
  const r = await fields(page);
  expect.soft(r.small, where).toEqual([]);
  expect.soft(r.count, `${where}: fields found`).toBeGreaterThanOrEqual(minimum);
}

test('the viewport allows pinch-zoom', async ({ page }) => {
  await page.goto('/index.html');
  const content = await page.locator('meta[name="viewport"]').getAttribute('content');
  expect(content).toContain('width=device-width');
  expect(content).not.toMatch(/user-scalable|maximum-scale/);
});

test.describe('390x844', () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test('fields on every tab are at least 16px and no tab overflows', async ({ page }) => {
    await boot(page);
    // A new tab must be added to TABS.
    expect((await page.locator('.tab-content').evaluateAll(els => els.map(el => el.id))).sort()).toEqual([...TABS].sort());

    const withFields = { recipes: 3, fridge: 6, storage: 2, nutrition: 1, ingredients: 10, flavors: 3, hacks: 1 };
    for (const tab of TABS) {
      await page.evaluate(id => showTab(id), tab);
      await check(page, tab, withFields[tab] || 0);
      expect.soft(await overflow(page), `${tab} overflow`).toBeLessThanOrEqual(0);
    }

    // States inside tabs that show more fields.
    await page.evaluate(() => { showTab('grocery'); switchShopTab('prices'); });
    await expect(page.locator('.gpl-price-input').first()).toBeVisible();
    await check(page, 'Price Book');
    expect.soft(await overflow(page), 'Price Book overflow').toBeLessThanOrEqual(0);

    await page.evaluate(() => {
      showTab('fridge');
      document.querySelectorAll('.pi-expand').forEach(el => el.classList.remove('hidden'));
    });
    await expect(page.locator('.pt-stock').first()).toBeVisible();
    await expect(page.locator('.pt-date-kind').first()).toBeVisible();
    await expect(page.locator('.cooked-protein-field select')).toBeVisible();
    await check(page, 'Kitchen rows expanded', 12);
    expect.soft(await overflow(page), 'Kitchen expanded overflow').toBeLessThanOrEqual(0);

    await page.evaluate(() => { togglePantrySelectMode(); togglePantrySelected('p1'); });
    await expect(page.locator('#pantry-bulk-storage')).toBeVisible();
    await check(page, 'Kitchen select mode');
    expect.soft(await overflow(page), 'Kitchen select overflow').toBeLessThanOrEqual(0);

    await page.evaluate(() => { showTab('ingredients'); showPantryAddRow(0, 'Test', 'pcs'); });
    await expect(page.locator('#ingqty-0')).toBeVisible();
    await check(page, 'Ingredients add to pantry');
    expect.soft(await overflow(page), 'Ingredients add overflow').toBeLessThanOrEqual(0);

    await page.evaluate(() => { showTab('cook'); openCookMode('recipes'); });
    await check(page, 'Cook recipes', 0);
    await page.evaluate(() => { showTab('dashboard'); openHomeUsedFood(); });
    await check(page, 'Home food search');
  });

  test('fields in every modal and dialog are at least 16px', async ({ page }) => {
    await boot(page);
    const ids = await page.locator('.modal').evaluateAll(els => els.map(el => el.id));
    expect(ids.length).toBeGreaterThan(15);
    // Modals with no text field at all.
    const noFields = ['help-modal', 'prep-mode-modal', 'csv-preview-modal', 'kitchen-setup-modal'];
    for (const id of ids) {
      // The nutrition goals modal lives inside its tab.
      await page.evaluate(m => showTab(m === 'nutrition-goals-modal' ? 'nutrition' : 'dashboard'), id);
      if (OPENERS[id]) await page.evaluate(OPENERS[id]);
      const r = await page.evaluate(m => {
        const modal = document.getElementById(m);
        modal.classList.remove('hidden');
        // Unfold optional sections so their fields are measured too.
        modal.querySelectorAll('.hidden').forEach(el => el.classList.remove('hidden'));
        modal.querySelectorAll('details').forEach(el => { el.open = true; });
        const box = modal.querySelector('.modal-content') || modal;
        return { fields: Array.from(modal.querySelectorAll('input, select, textarea')).filter(el => el.getClientRects().length).length, overflow: box.scrollWidth - box.clientWidth };
      }, id);
      await check(page, id);
      if (!noFields.includes(id)) expect.soft(r.fields, `${id}: own fields`).toBeGreaterThan(0);
      expect.soft(r.overflow, `${id} overflow`).toBeLessThanOrEqual(0);
      await page.evaluate(m => document.getElementById(m).classList.add('hidden'), id);
    }

    // Dialogs built in app.js.
    await page.evaluate(() => addRecipeToPlanFromNutrition('r1'));
    await expect(page.locator('#qpp-day')).toBeVisible();
    await check(page, 'Add to Weekly Plan', 2);
    await page.evaluate(() => document.getElementById('quick-plan-picker').remove());

    await page.evaluate(() => markRecipeCooked('r1'));
    await expect(page.locator('#cook-portion-count')).toBeVisible();
    await check(page, 'Portions cooked', 2);

    await page.evaluate(() => { showTab('dashboard'); openHomeUsedFood(); openHomeFoodActions('pantry', 'p1'); });
    await expect(page.locator('#home-use-amount')).toBeVisible();
    await check(page, 'Food actions');
    await page.evaluate(() => openHomePantryStorage('p3'));
    await expect(page.locator('#home-thaw-method')).toBeVisible();
    await check(page, 'Move food', 3);
  });
});

test.describe('touch device wider than 768px', () => {
  test.use({ viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true });

  test('a phone held sideways also gets 16px fields', async ({ page }) => {
    await boot(page);
    await page.evaluate(() => showTab('fridge'));
    await check(page, 'fridge', 6);
    await page.evaluate(() => { showTab('grocery'); switchShopTab('prices'); });
    await check(page, 'Price Book');
  });
});

test('desktop field sizes are unchanged (1280px)', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await boot(page);
  await page.evaluate(() => showTab('fridge'));
  const size = await page.locator('#pantry-qty').evaluate(el => parseFloat(getComputedStyle(el).fontSize));
  expect(size).toBeLessThan(14);
});
