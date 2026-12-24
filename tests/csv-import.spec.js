const fs = require('fs');
const { test, expect } = require('@playwright/test');
const { waitForAppReady, waitForRestored } = require('./app-ready');

const HEADER = 'name,category,prep_time,cook_time,servings,fridge_life,freezer_life,cost,storage_notes,instructions,ingredients';
const STEPS = ['Brown the chicken.', 'Add vinegar.', 'Simmer 30 minutes.'];
const TYPED = '1. Brown the chicken.\n2. Add vinegar.\n\n3. Simmer 30 minutes.';

function row(name, instructions) {
  return `${name},Main Dish,10,30,4,3,30,200,Keep cold,${instructions},chicken:500:g:Protein`;
}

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

// Goes through the real file picker and FileReader, as a user's file would.
async function chooseCSV(page, text) {
  const chooser = page.waitForEvent('filechooser');
  await page.evaluate(() => importFromCSV());
  await (await chooser).setFiles({ name: 'recipes.csv', mimeType: 'text/csv', buffer: Buffer.from(text, 'utf8') });
}

const parse = (page, text) => page.evaluate(t => parseCSVToRecipes(t), text);
const recipeCount = page => page.evaluate(() => AppState.recipes.length);

for (const [label, eol] of [['LF', '\n'], ['CRLF', '\r\n']]) {
  test(`a quoted cell with ${label} line breaks imports as one recipe with every step`, async ({ page }) => {
    await load(page);
    const before = await recipeCount(page);
    const csv = [HEADER, row('Adobo', `"${TYPED.split('\n').join(eol)}"`), row('Sinigang', 'Boil.')].join(eol) + eol;
    await chooseCSV(page, csv);

    const modal = page.locator('#csv-preview-modal');
    await expect(modal).toBeVisible();
    await expect(modal.locator('tbody tr')).toHaveCount(2);
    await expect(page.locator('#confirm-csv-import-btn')).toHaveText('Import 2 Recipes');
    expect(await recipeCount(page)).toBe(before);

    await page.locator('#confirm-csv-import-btn').click();
    await expect(modal).toBeHidden();
    expect(await recipeCount(page)).toBe(before + 2);

    await page.reload({ waitUntil: 'domcontentloaded' });
    await waitForRestored(page, () => AppState.recipes.some(r => r.name === 'Adobo'));
    const saved = await page.evaluate(typed => {
      const adobo = AppState.recipes.find(r => r.name === 'Adobo');
      return {
        instructions: adobo.instructions,
        steps: parseInstructionSteps(adobo.instructions),
        typedSteps: parseInstructionSteps(typed),
        ingredients: adobo.baseIngredients.map(i => i.name)
      };
    }, TYPED);
    expect(saved.instructions).toBe(TYPED);
    expect(saved.steps).toEqual(STEPS);
    expect(saved.steps).toEqual(saved.typedSteps);
    expect(saved.ingredients).toEqual(['chicken']);
    expect(await recipeCount(page)).toBe(before + 2);
  });
}

test('cancel adds nothing', async ({ page }) => {
  await load(page);
  const before = await recipeCount(page);
  await chooseCSV(page, `${HEADER}\n${row('Cancelled dish', '"One.\nTwo."')}`);
  const modal = page.locator('#csv-preview-modal');
  await expect(modal).toBeVisible();
  await modal.getByRole('button', { name: 'Cancel' }).click();
  await expect(modal).toBeHidden();
  await page.evaluate(() => confirmCSVImport());
  expect(await recipeCount(page)).toBe(before);
});

test('quoted commas, doubled quotes and blank rows parse as before', async ({ page }) => {
  await load(page);
  const recipes = await parse(page, '\n' + [
    HEADER,
    '',
    row('"Rice, garlic ""fried"""', '"Heat oil, then ""toss""."'),
    '   ',
    ',,,,,,,,,,',
    row('The "best" pie', 'Chill.'),
    ''
  ].join('\n'));
  expect(recipes.map(r => [r.name, r.instructions])).toEqual([
    ['Rice, garlic "fried"', 'Heat oil, then "toss".'],
    ['The best pie', 'Chill.']
  ]);
});

// A quote in the middle of an unquoted cell only ever affects its own line, as before.
test('stray quotes in unquoted cells never join rows together', async ({ page }) => {
  await load(page);
  const recipes = await parse(page, [HEADER, row('12" flatbread', 'Bake.'), row('Plain', 'Stir.'), row('9" pie', 'Chill.')].join('\n'));
  expect(recipes).toHaveLength(3);
  expect(recipes[1]).toMatchObject({ name: 'Plain', instructions: 'Stir.' });
});

test('the downloaded template imports unchanged', async ({ page }) => {
  await load(page);
  const download = page.waitForEvent('download');
  await page.evaluate(() => downloadCSVTemplate());
  const template = fs.readFileSync(await (await download).path(), 'utf8');
  const recipes = await parse(page, template);
  expect(recipes).toHaveLength(1);
  expect(recipes[0]).toMatchObject({
    name: 'Chicken Adobo', category: 'Main Dish', basePrepTime: 10, baseCookTime: 30,
    baseServings: 4, fridgeLife: 3, freezerLife: 30, estimatedCost: 200, costPerServing: 50,
    storageNotes: 'Keep refrigerated',
    instructions: '1. Brown chicken. 2. Add soy sauce and vinegar. 3. Simmer 20 mins.',
    baseIngredients: [
      { name: 'chicken', baseQuantity: 500, unit: 'g', category: 'Protein' },
      { name: 'soy sauce', baseQuantity: 60, unit: 'ml', category: 'Condiment' },
      { name: 'garlic', baseQuantity: 4, unit: 'cloves', category: 'Vegetable' }
    ]
  });
});

test('a UTF-8 byte-order mark does not hide the name header', async ({ page }) => {
  await load(page);
  for (const header of [HEADER, HEADER.replace('name', '"name"')]) {
    await chooseCSV(page, `\uFEFF${header}\n${row('Bom dish', 'Cook.')}`);
    await expect(page.locator('#csv-preview-body tbody tr')).toHaveText(/Bom dish/);
    await page.evaluate(() => closeCSVPreviewModal());
    expect((await parse(page, `\uFEFF${header}\n${row('Bom dish', 'Cook.')}`)).map(r => r.name)).toEqual(['Bom dish']);
  }
});

for (const [label, body] of [
  ['never closed', [row('Good dish', 'Cook.'), row('Broken dish', '"Never closed.')]],
  // The next row's quote would otherwise close the stray one and swallow that row.
  ['closed only by a later cell', [row('Broken dish', '"Never closed.'), row('"Next dish"', 'Cook.')]]
]) {
  test(`an unterminated quote (${label}) is rejected and nothing is added`, async ({ page }) => {
    await load(page);
    const before = await recipeCount(page);
    await chooseCSV(page, [HEADER, ...body].join('\n'));
    await expect(page.getByText(/Failed to parse CSV: .*quote/)).toBeVisible();
    await expect(page.locator('#csv-preview-modal')).toBeHidden();
    expect(await recipeCount(page)).toBe(before);
  });
}

// Template style: every text cell quoted. Each case drops one closing quote, so the next
// cell's opening quote on the same row would otherwise close it.
const quotedRow = instructions => [
  '"Chicken Adobo"', '"Main Dish"', 10, 30, 4, 3, 30, 200, '"Keep refrigerated"', instructions, '"chicken:500:g:Protein"'
].join(',');

for (const [label, broken] of [
  ['name cell', quotedRow('"1. Brown. 2. Simmer."').replace('Adobo"', 'Adobo')],
  ['category cell', quotedRow('"1. Brown. 2. Simmer."').replace('Dish"', 'Dish')],
  ['storage notes cell', quotedRow('"1. Brown. 2. Simmer."').replace('refrigerated"', 'refrigerated')],
  ['instructions cell', quotedRow('"1. Brown. 2. Simmer.')],
  ['name cell before a multi-line cell', quotedRow('"1. Brown.\n2. Simmer."').replace('Adobo"', 'Adobo')]
]) {
  test(`a missing closing quote in the ${label}, with a later quoted cell on the row, is rejected`, async ({ page }) => {
    await load(page);
    const before = await recipeCount(page);
    await chooseCSV(page, [HEADER, broken, row('Good dish', 'Cook.')].join('\n'));
    await expect(page.getByText(/Failed to parse CSV: .*quote/)).toBeVisible();
    await expect(page.locator('#csv-preview-modal')).toBeHidden();
    expect(await recipeCount(page)).toBe(before);
  });
}
