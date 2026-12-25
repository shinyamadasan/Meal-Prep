const { test, expect } = require('@playwright/test');
const { waitForAppReady, waitForRestored } = require('./app-ready');

/**
 * AP-MP-20261224-100: Day Copy/Paste and Save Week, driven through the Plan tab's own
 * buttons and checked after a reload. Paste replaces the whole target day; that is the
 * current behaviour these tests describe.
 */

test.use({ viewport: { width: 1200, height: 1500 } });

const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

async function loadLocalApp(page) {
  await page.route('**/firebasejs/**', (r) => r.abort());
  await page.addInitScript(() => {
    try {
      if (localStorage.getItem('__planCopyTestBootstrapped')) return;
      localStorage.clear();
      localStorage.setItem('__planCopyTestBootstrapped', '1');
      localStorage.setItem('mealPrepHelpSeen', '1');
      localStorage.setItem('mealPrepStartDone', '1');
      localStorage.setItem('pantryOnboardingDone', '1');
    } catch (e) {}
  });
  await page.goto('/index.html', { waitUntil: 'domcontentloaded' });
  await waitForAppReady(page);
}

function recipe(id, name) {
  return {
    id,
    name,
    category: 'Main Dish',
    basePrepTime: 10,
    baseCookTime: 30,
    baseServings: 4,
    currentServings: 4,
    fridgeLife: 30,
    freezerLife: 90,
    estimatedCost: 200,
    storageNotes: '',
    instructions: 'Cook it.',
    baseIngredients: [{ name: name + ' Base', baseQuantity: 500, unit: 'g', category: 'Protein' }],
    nutritionPerServing: { calories: 400, protein: 30, carbs: 10, fat: 20, fiber: 1, sodium: 800 }
  };
}

const RECIPES = [
  recipe('r-oats', 'Overnight Oats'),
  recipe('r-soup', 'Lentil Soup'),
  recipe('r-tofu', 'Crispy Tofu'),
  recipe('r-eggs', 'Scrambled Eggs'),
  recipe('r-apple', 'Apple Slices'),
  recipe('r-nuts', 'Spiced Nuts'),
  recipe('r-yogurt', 'Plain Yogurt')
];

// A full week of empty slots, with `fill` merged over the named days.
function week(fill = {}) {
  const plan = {};
  DAYS.forEach((day) => {
    plan[day] = Object.assign({ breakfast: null, lunch: null, dinner: null, snacks: [] }, fill[day]);
  });
  return plan;
}

const MONDAY = { breakfast: 'r-oats', lunch: 'r-soup', dinner: 'r-tofu', snacks: ['r-apple', 'r-nuts'] };
// Every Tuesday slot differs from Monday, and Wednesday is left without a breakfast so a
// paste or cancel that touched the wrong day would show up.
const START = week({
  Monday: MONDAY,
  Tuesday: { breakfast: 'r-eggs', lunch: 'r-oats', dinner: 'r-soup', snacks: ['r-yogurt'] },
  Wednesday: { dinner: 'r-eggs' }
});

async function setupWeek(page, plan) {
  await loadLocalApp(page);
  await page.evaluate(({ recipes, plan }) => {
    AppState.recipes = normalizeRecipes(recipes);
    AppState.weeklyPlan = plan;
    saveData();
    showTab('planner');
    renderWeeklyPlanner();
  }, { recipes: RECIPES, plan });
  await openByDay(page);
}

// The day grid sits in the collapsed "By day" section of the Plan tab.
async function openByDay(page) {
  const details = page.locator('#plan-by-day-details');
  if (!(await details.evaluate((el) => el.open))) await details.locator('> summary').click();
  await expect(page.locator('#meal-planner .day-column').first()).toBeVisible();
}

const currentPlan = (page) => page.evaluate(() => AppState.weeklyPlan);
const storedPlan = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('mealPrepAppData')).weeklyPlan);
const dayColumn = (page, day) => page.locator('.day-column').filter({ has: page.locator('.day-name', { hasText: day }) });
const dayButton = (page, day, name) => dayColumn(page, day).getByRole('button', { name, exact: true });
const slot = (page, day, meal) => page.locator(`.meal-slot[data-day="${day}"][data-meal="${meal}"]`);

// Reload, wait until the seeded recipes are back (the plan is restored with them), and
// return to the Plan tab.
async function reloadToPlanner(page) {
  await page.reload({ waitUntil: 'domcontentloaded' });
  await waitForRestored(page, () => AppState.recipes.some((r) => r.id === 'r-yogurt'));
  await page.evaluate(() => showTab('planner'));
  await openByDay(page);
}

test('Copy Monday then Paste on Tuesday replaces all of Tuesday, and survives a reload', async ({ page }) => {
  await setupWeek(page, START);

  await dayButton(page, 'Monday', 'Copy').click();
  await dayButton(page, 'Tuesday', 'Paste').click();

  const expected = week({ Monday: MONDAY, Tuesday: MONDAY, Wednesday: START.Wednesday });
  expect(await currentPlan(page)).toEqual(expected);
  await expect(page.getByRole('button', { name: 'Paste', exact: true })).toHaveCount(0);

  await reloadToPlanner(page);

  expect(await currentPlan(page)).toEqual(expected);
  await expect(slot(page, 'Tuesday', 'breakfast')).toContainText('Overnight Oats');
  await expect(slot(page, 'Tuesday', 'lunch')).toContainText('Lentil Soup');
  await expect(slot(page, 'Tuesday', 'dinner')).toContainText('Crispy Tofu');
  await expect(slot(page, 'Tuesday', 'snacks')).toContainText('Apple Slices');
});

test('adding a snack to the source day after pasting does not change the pasted day', async ({ page }) => {
  await setupWeek(page, START);

  await dayButton(page, 'Monday', 'Copy').click();
  await dayButton(page, 'Tuesday', 'Paste').click();

  // The picker appends to the existing snacks array, so a shared array would show on both days.
  await slot(page, 'Monday', 'snacks').click();
  await page.locator('#recipe-selection-grid .recipe-selection-card', { hasText: 'Plain Yogurt' }).first().click();

  const expected = week({
    Monday: Object.assign({}, MONDAY, { snacks: ['r-apple', 'r-nuts', 'r-yogurt'] }),
    Tuesday: MONDAY,
    Wednesday: START.Wednesday
  });
  expect(await currentPlan(page)).toEqual(expected);

  await reloadToPlanner(page);

  expect(await currentPlan(page)).toEqual(expected);
});

test('Cancel leaves every day unchanged and removes the Paste buttons', async ({ page }) => {
  await setupWeek(page, START);

  await dayButton(page, 'Monday', 'Copy').click();
  await expect(page.getByRole('button', { name: 'Paste', exact: true })).toHaveCount(6);
  await dayButton(page, 'Monday', 'Cancel').click();

  await expect(page.getByRole('button', { name: 'Paste', exact: true })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Copy', exact: true })).toHaveCount(7);
  expect(await currentPlan(page)).toEqual(START);
  expect(await storedPlan(page)).toEqual(START);

  await reloadToPlanner(page);

  expect(await currentPlan(page)).toEqual(START);
});

test('Save Week, clear the week, reload, then Load Saved Week brings the saved slots back', async ({ page }) => {
  await setupWeek(page, START);
  const loadButton = page.locator('#load-week-template-btn');
  await expect(loadButton).toBeDisabled();

  await page.getByRole('button', { name: 'Save Week' }).click();
  await expect(loadButton).toBeEnabled();

  await page.locator('#clear-week').click();
  await page.locator('.confirm-overlay .confirm-ok-btn').click();
  expect(await currentPlan(page)).toEqual(week());

  await reloadToPlanner(page);
  expect(await currentPlan(page)).toEqual(week());
  await expect(loadButton).toBeEnabled();

  await loadButton.click();
  await page.locator('.confirm-overlay .confirm-ok-btn').click();
  expect(await currentPlan(page)).toEqual(START);

  await reloadToPlanner(page);
  expect(await currentPlan(page)).toEqual(START);
});
