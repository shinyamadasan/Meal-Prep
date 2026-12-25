const { test, expect } = require('@playwright/test');
const { waitForAppReady, waitForRestored } = require('./app-ready');

// AP-MP-20261224-072: imported recipe servings reach the Cook confirmation's innerHTML.
// Every value here is synthetic.

const TAG = '<img src=x onerror="window.__xss=1">';

async function load(page) {
  await page.route('**/firebasejs/**', r => r.abort());
  await page.addInitScript(() => {
    localStorage.setItem('mealPrepHelpSeen', '1');
    localStorage.setItem('pantryOnboardingDone', '1');
    localStorage.setItem('mealPrepStartDone', '1');
  });
  await page.goto('/index.html');
  await waitForAppReady(page);
}

// Opens the Cook confirmation and returns it. The marker is cleared first, so that what is
// measured afterwards comes from the dialog alone.
async function openCook(page, id) {
  await page.waitForTimeout(250);
  await page.evaluate(recipeId => {
    delete window.__xss;
    markRecipeCooked(recipeId);
  }, id);
  const dialog = page.locator('.confirm-dialog');
  await expect(dialog).toBeVisible();
  // Give an injected <img onerror> time to fire before looking.
  await page.waitForTimeout(250);
  return dialog;
}

test('imported markup in servings stays inert in the Cook confirmation, before and after reload', async ({ page }) => {
  await load(page);
  const recipe = (id, fields) => ({ id, name: id, baseIngredients: [], ...fields });
  const file = {
    recipes: [
      recipe('xss-current', { baseServings: 2, currentServings: TAG }),
      recipe('xss-base', { baseServings: TAG }),
      recipe('xss-both', { baseServings: TAG, currentServings: TAG })
    ]
  };

  const chooser = page.waitForEvent('filechooser');
  await page.evaluate(() => importData());
  await (await chooser).setFiles({
    name: 'hostile.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(file))
  });
  await page.locator('.confirm-overlay').getByRole('button', { name: 'Import', exact: true }).click();
  const imported = () => AppState.recipes.filter(r => String(r.id).startsWith('xss-')).length === 3;
  await page.waitForFunction(imported);

  for (const pass of ['first open', 'after reload']) {
    if (pass === 'after reload') {
      await page.reload({ waitUntil: 'domcontentloaded' });
      await waitForRestored(page, imported);
    }
    for (const { id } of file.recipes) {
      const stored = () => page.evaluate(
        recipeId => JSON.stringify(AppState.recipes.find(r => r.id === recipeId)), id);
      const before = await stored();
      const dialog = await openCook(page, id);
      expect(await page.evaluate(() => window.__xss), `${id}, ${pass}`).toBeUndefined();
      await expect(dialog.locator('img')).toHaveCount(0);
      // The stored value is shown as text.
      const shown = await page.evaluate(
        recipeId => String(AppState.recipes.find(r => r.id === recipeId).currentServings), id);
      await expect(dialog.locator('strong')).toHaveText(shown + ' servings');
      await expect(dialog.locator('#cook-portion-count')).toHaveValue('1');
      expect(await stored()).toBe(before);
      await dialog.getByRole('button', { name: 'Cancel' }).click();
    }
  }
});

test('numeric servings display and suggest portions as before', async ({ page }) => {
  await load(page);
  await page.evaluate(() => {
    AppState.recipes.push({ id: 'num', name: 'Num', baseIngredients: [], baseServings: 4, currentServings: 6 });
  });
  const dialog = await openCook(page, 'num');
  await expect(dialog.locator('strong')).toHaveText('6 servings');
  await expect(dialog.locator('#cook-portion-count')).toHaveValue('6');
  await dialog.locator('#cook-portion-multiplier').fill('0.5');
  await expect(dialog.locator('#cook-portion-count')).toHaveValue('3');
});
