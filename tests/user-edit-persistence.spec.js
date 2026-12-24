// @ts-check
const { test, expect } = require('@playwright/test');
const { waitForAppReady, waitForRestored } = require('./app-ready');

/**
 * AP-MP-20261224-079: Hard Rule 5 (persist through saveData()) for 11 user actions.
 *
 * Each case drives the action through its real control, reloads at once and checks the
 * change is still there. The 30 s autosave is switched off in this file: it would save a
 * change that the action itself forgot to save, and hide the regression on a slow run.
 */

test.use({ viewport: { width: 1280, height: 900 } });

async function loadLocalApp(page) {
  await page.route('**/firebasejs/**', (r) => r.abort());
  await page.addInitScript(() => {
    const realSetInterval = window.setInterval.bind(window);
    window.setInterval = (handler, ...rest) =>
      handler && handler.name === 'autosaveChangedHousehold' ? 0 : realSetInterval(handler, ...rest);
    localStorage.setItem('mealPrepHelpSeen', '1');
    localStorage.setItem('mealPrepStartDone', '1');
    localStorage.setItem('pantryOnboardingDone', '1');
  });
  await page.goto('/index.html', { waitUntil: 'domcontentloaded' });
  await waitForAppReady(page);
}

// Synthetic records that the edit and delete cases act on.
function seed() {
  AppState.nutritionGoals = { calories: 2000, protein: 150, carbs: 250, fat: 67, fiber: 25, sodium: 2300 };
  AppState.customHacks = [{
    id: 9001, title: 'Seed Hack', category: 'Storage', description: 'Seed description',
    timeSaved: '', costSavings: ''
  }];
  AppState.customIngredients = [{
    id: 9002, name: 'Seed Ingredient', category: 'Protein', pricePerUnit: 10, unit: 'g',
    fridgeLife: 3, freezerLife: 30, storageMethod: 'Sealed box', storageTips: '',
    calories: 0, protein: 0, carbs: 0, fat: 0, fiber: 0, sodium: 0
  }];
  AppState.userIngredients = [{
    id: 'ui_seed', name: 'Seed Own Ingredient', unit: 'g', category: 'Protein',
    calories: 0, protein: 0, carbs: 0, fat: 0, fiber: 0, sodium: 0
  }];
  AppState.myStores = ['Seed Store'];
  AppState.ingredientPrices = {};
  AppState.groceryList = [];
}

async function openTab(page, tabId) {
  await page.evaluate((id) => showTab(id), tabId);
}

async function confirmDialog(page) {
  await page.locator('.confirm-overlay .confirm-ok-btn').click();
}

const CASES = [
  {
    action: 'saveNutritionGoals',
    run: async (page) => {
      await openTab(page, 'nutrition');
      await page.click('#set-nutrition-goals');
      await page.fill('#goal-calories', '1850');
      await page.click('#nutrition-goals-form [type="submit"]');
    },
    persisted: () => AppState.nutritionGoals.calories === 1850
  },
  {
    action: 'saveHack',
    run: async (page) => {
      await openTab(page, 'hacks');
      await page.click('#add-cooking-hack');
      await page.fill('#hack-title', 'New Hack');
      await page.selectOption('#hack-category', 'Budget');
      await page.fill('#hack-description', 'New description');
      await page.click('#hack-form [type="submit"]');
    },
    persisted: () => AppState.customHacks.some((h) => h.title === 'New Hack')
  },
  {
    action: 'deleteHack',
    run: async (page) => {
      await openTab(page, 'hacks');
      await page.click('#cooking-hacks .hack-delete-btn[onclick="deleteHack(9001)"]');
      await confirmDialog(page);
    },
    persisted: () => !AppState.customHacks.some((h) => h.id === 9001)
  },
  {
    action: 'saveIngredient',
    run: async (page) => {
      await openTab(page, 'storage');
      await page.locator('#storage-guide .edit-ingredient-btn').click();
      await page.fill('#ingredient-name', 'Edited Ingredient');
      await page.click('#ingredient-form [type="submit"]');
    },
    persisted: () => AppState.customIngredients.some((i) => i.id === 9002 && i.name === 'Edited Ingredient')
  },
  {
    action: 'deleteIngredient',
    run: async (page) => {
      await openTab(page, 'storage');
      await page.locator('#storage-guide .delete-ingredient-btn').click();
      await confirmDialog(page);
    },
    persisted: () => !AppState.customIngredients.some((i) => i.id === 9002)
  },
  {
    action: 'saveUserIngredient',
    run: async (page) => {
      await openTab(page, 'ingredients');
      await page.click('#ingredients-catalog .ingcat-add-btn');
      await page.fill('#ui-name', 'New Own Ingredient');
      await page.click('#user-ingredient-modal button[onclick="saveUserIngredient()"]');
    },
    persisted: () => AppState.userIngredients.some((i) => i.name === 'New Own Ingredient')
  },
  {
    action: 'deleteUserIngredient',
    run: async (page) => {
      await openTab(page, 'ingredients');
      await page.locator('#ingredients-catalog .ingcat-delete-btn').click();
      await confirmDialog(page);
    },
    persisted: () => !AppState.userIngredients.some((i) => i.id === 'ui_seed')
  },
  {
    action: 'confirmCustomGroceryItem',
    run: async (page) => {
      await openTab(page, 'grocery');
      await page.click('#add-custom-item');
      await page.fill('#custom-item-name', 'Synthetic Napkins');
      await page.fill('#custom-item-qty', '2');
      await page.click('#custom-item-modal button[onclick="confirmCustomGroceryItem()"]');
    },
    persisted: () => AppState.groceryList.some((i) => i.name === 'Synthetic Napkins' && i.quantity === 2)
  },
  {
    action: 'addMyStore',
    run: async (page) => {
      await openTab(page, 'ingredients');
      page.once('dialog', (dialog) => dialog.accept('New Store'));
      await page.click('#ingredients-catalog button[onclick="addMyStore()"]');
    },
    persisted: () => AppState.myStores.includes('New Store')
  },
  {
    action: 'removeMyStore',
    run: async (page) => {
      await openTab(page, 'ingredients');
      await page.locator('#ingredients-catalog .ingcat-store-remove').click();
    },
    persisted: () => !AppState.myStores.includes('Seed Store')
  },
  {
    action: 'saveIngredientStorePrice',
    run: async (page) => {
      await openTab(page, 'ingredients');
      const price = page.locator('#ingredients-catalog .ingcat-custom-section .ingcat-price-input');
      await price.fill('55');
      await price.blur();
    },
    persisted: () => AppState.ingredientPrices['Seed Own Ingredient']?.prices?.['Seed Store'] === '55'
  }
];

for (const { action, run, persisted } of CASES) {
  test(`${action}: the change survives an immediate reload`, async ({ page }) => {
    await loadLocalApp(page);
    await page.evaluate(seed);
    await page.evaluate(() => saveData());
    await page.reload({ waitUntil: 'domcontentloaded' });
    await waitForRestored(page, () => AppState.myStores.includes('Seed Store'));
    expect(await page.evaluate(persisted), 'precondition: the change is not there yet').toBe(false);

    await run(page);
    expect(await page.evaluate(persisted), 'the action changed the running app').toBe(true);

    await page.reload({ waitUntil: 'domcontentloaded' });
    // Not the change itself: a delete would look done on the empty state before the restore.
    await waitForRestored(page, () => householdBooted);
    expect(await page.evaluate(persisted), 'the change is still there after reload').toBe(true);
  });
}
