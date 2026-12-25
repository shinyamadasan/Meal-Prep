const { test, expect } = require('@playwright/test');
const { waitForAppReady } = require('./app-ready');
const { evidencePath } = require('./support/evidence-path');
test.use({ viewport: { width: 390, height: 844 } });
test.beforeEach(async ({ page, baseURL }) => {
  await page.route('**/*', r => r.request().url().startsWith(new URL(baseURL).origin + '/') ? r.continue() : r.abort());
  await page.addInitScript(() => {
    if (sessionStorage.getItem('dailyBoot')) return;
    sessionStorage.setItem('dailyBoot', '1'); localStorage.clear();
    ['mealPrepHelpSeen','mealPrepStartDone','pantryOnboardingDone'].forEach(k => localStorage.setItem(k,'1'));
  });
  await page.goto('/index.html'); await waitForAppReady(page);
  await page.evaluate(() => {
    const recipe = (id, name, prep, cook, extra = {}) => ({ id, name, category: 'Main Dish', baseServings: 2, currentServings: 2,
      basePrepTime: prep, baseCookTime: cook, instructions: 'Use safe ingredients.', fridgeLife: 3, freezerLife: 30,
      baseIngredients: [{ name: 'Carrot', baseQuantity: 2, unit: 'pcs', category: 'Vegetable' }], ...extra });
    Object.assign(AppState, { recipes: normalizeRecipes([
      recipe('assembly','Carrot salad',5,0,{equipment:['no-cook'],effort:'assembly'}),
      recipe('quick','Carrot skillet',5,20), recipe('slow','Slow carrots',5,90,{activeTime:5}), recipe('boundary','Thirty minute carrots',5,25)
    ]), pantry: [], cookedMeals: [], groceryList: [], plannedBatches: [], preparedFlavors: [], mealConsumptions: [], cookHistory: [], deletions: normalizeDeletions({}) });
    saveData(); showTab('dashboard');
  });
});

test('1. Home ready food can be consumed and survives reload', async ({ page }) => {
  await page.evaluate(() => { AppState.cookedMeals = normalizeCookedMeals([{ id:'ready',name:'Ready rice',cookedDate:todayISO(),storage:'fridge',fridgeLife:3,freezerLife:30,initialPortions:3,portionsRemaining:3 }]); saveData(); renderDashboard(); });
  await expect(page.locator('.dash-card--ready')).toBeVisible();
  await page.locator('#home-food-list .home-food-row > button').first().click();
  await page.getByRole('button', { name: 'Confirm use', exact: true }).click();
  expect(await page.evaluate(() => AppState.cookedMeals[0].portionsRemaining)).toBe(2);
  await page.reload(); await waitForAppReady(page);
  expect(await page.evaluate(() => AppState.cookedMeals[0].portionsRemaining)).toBe(2);
});
test('2. Instant Food offers no-cook assembly without slow recipes', async ({ page }) => {
  await page.locator('#dashboard .cook-choice').filter({hasText:'Instant Food'}).click();
  await expect(page.locator('#cook h2')).toHaveText('Instant Food');
  await expect(page.locator('#cook .cook-choice').filter({hasText:'Instant Food'})).toHaveAttribute('aria-pressed','true');
  await expect(page.locator('.cook-recipe-row')).toHaveText(['Carrot salad5 min total · Check ingredientsCooked → Kitchen']);
  await page.locator('.cook-recipe-details').click();
  await expect(page.locator('#recipe-modal')).toBeVisible();
});
test('3. Quick Cook uses total elapsed time, strictly under thirty', async ({ page }) => {
  await page.locator('#dashboard .cook-choice').filter({hasText:'Quick Cook'}).click();
  await expect(page.locator('.cook-recipe-row')).toHaveCount(2);
  await expect(page.locator('#cook')).not.toContainText('Slow carrots');
  await expect(page.locator('#cook')).not.toContainText('Thirty minute carrots');
});
test('4. Meal Prep runs plan, shop, prep and ready food through actual controls', async ({ page }) => {
  await page.locator('#dashboard .cook-choice').filter({hasText:'Meal Prep'}).click();
  await page.getByRole('button',{name:'+ Add meals',exact:true}).click();
  await expect(page.locator('#batch-picker-modal')).toBeVisible();
  await page.locator('#batch-picker-results .batch-result').filter({hasText:'Carrot skillet'}).locator('.batch-add-btn').click();
  await page.locator('#batch-picker-modal').getByRole('button',{name:'Done',exact:true}).click();
  await expect(page.locator('#planned-batches-list')).toContainText('Carrot skillet');
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('mealPrepAppData')).plannedBatches.length)).toBe(1);
  await page.locator('.tab-nav [data-tab="grocery"]').click();
  await page.locator('#grocery-list .grocery-item').filter({hasText:'Carrot'}).click();
  expect(await page.evaluate(() => AppState.cookedMeals.length)).toBe(0);
  await page.locator('.tab-nav [data-tab="cook"]').click();
  await page.locator('#cook-navigation [data-tab="prep"]').click();
  await page.locator('#prep-batches .batch-done-btn').click();
  await page.locator('.confirm-dialog').getByRole('button',{name:'Prepped — add to Fridge',exact:true}).click();
  expect(await page.evaluate(() => AppState.plannedBatches.length)).toBe(0);
  await page.locator('.tab-nav [data-tab="dashboard"]').click();
  await expect(page.locator('.dash-card--ready')).toContainText('Carrot skillet');
});
test('5. Shop purchase and undo retain the existing inventory transfer', async ({ page }) => {
  await page.evaluate(() => { AppState.groceryList=[{id:100,name:'Carrot',category:'Vegetable',quantity:2,unit:'pcs',checked:false}]; });
  await page.locator('.tab-nav [data-tab="grocery"]').click();
  await page.locator('#grocery-list .grocery-item').click();
  expect(await page.evaluate(() => AppState.pantry[0].quantity)).toBe(2);
  await page.locator('#grocery-list .grocery-item').click();
  expect(await page.evaluate(() => AppState.pantry.length)).toBe(0);
});
test('6. Kitchen exposes ready, prepared and ingredient logging without copies', async ({ page }) => {
  await page.evaluate(() => { AppState.flavors=[{id:'flv-daily',name:'House sauce',ingredients:[],instructions:'Mix',tags:[],worksWith:[]}]; AppState.preparedFlavors=[{id:'pfl-daily',flavorId:'flv-daily',portionsInitial:3,portionsRemaining:3,storage:'freezer',preparedAt:todayISO(),expiresAt:null}]; });
  await page.locator('.tab-nav [data-tab="fridge"]').click();
  await page.getByRole('button',{name:'Prepped',exact:true}).click();
  await expect(page.locator('#fridge-prepared-flavors-list')).toContainText('House sauce');
  await page.locator('#fridge-prepared-flavors-list').getByRole('button',{name:'Used 1'}).click();
  expect(await page.evaluate(() => AppState.preparedFlavors[0].portionsRemaining)).toBe(2);
  await expect(page.locator('#kitchen-prepped-guide')).toBeVisible();
  await page.getByRole('button',{name:'+ Raw prepared ingredient',exact:true}).click();
  await expect(page.locator('#pantry-input')).toBeFocused();
  await page.locator('#pantry-input').fill('Chopped carrot');
  await page.locator('#pantry-qty').fill('2');
  await page.getByRole('button',{name:'+ Add',exact:true}).click();
  expect(await page.evaluate(() => AppState.pantry.filter(p => p.name === 'Chopped carrot').length)).toBe(1);
  await page.getByRole('button',{name:'Ready',exact:true}).click();
  await expect(page.locator('#cooked-meals-section')).toBeVisible();
});
test('7. Home logs leftovers and ingredients directly', async ({ page }) => {
  await page.locator('#dashboard .routine-log-actions').getByRole('button',{name:'Made food',exact:true}).click();
  await expect(page.locator('#manual-cooked-modal')).toBeVisible();
  await expect(page.locator('#manual-cooked-name')).toBeFocused(); // Existing modal focuses after its opening transition.
  await page.locator('#manual-cooked-name').fill('Dinner leftovers');
  await page.locator('#manual-cooked-portions').fill('2');
  await page.locator('#manual-cooked-modal').getByRole('button',{name:'Add meal',exact:true}).click();
  expect(await page.evaluate(() => AppState.cookedMeals.some(m => m.name === 'Dinner leftovers' && m.portionsRemaining === 2))).toBe(true);
  await expect(page.locator('#dashboard .dash-card--ready')).toContainText('Dinner leftovers');
  await page.locator('#dashboard .routine-log-actions').getByRole('button',{name:'Bought groceries',exact:true}).click();
  await expect(page.locator('#bulk-add-modal')).toBeVisible();
  await expect(page.locator('#bulk-add-textarea')).toBeFocused();
  await expect(page.locator('#dashboard')).toHaveClass(/active/);
});
test('8. Mandatory expiry resists legacy acknowledgement and direct handler calls', async ({ page }) => {
  const result = await page.evaluate(() => {
    const old=new Date(); old.setDate(old.getDate()-10); const date=old.getFullYear()+'-'+String(old.getMonth()+1).padStart(2,'0')+'-'+String(old.getDate()).padStart(2,'0');
    AppState.pantry=[{id:'unsafe',name:'Chicken Breast',category:'Protein',storage:'fridge',purchaseDate:date,keptOn:todayISO()},
      {id:'useby',name:'Carrot',category:'Vegetable',storage:'fridge',dateMode:'expiry',expiryDate:date,keptOn:todayISO()}];
    AppState.cookedMeals=normalizeCookedMeals([{id:'expired-meal',name:'Old rice',storage:'fridge',cookedDate:date,fridgeLife:3,freezerLife:30,keptOn:todayISO()}]);
    keepAttentionItem('pantry','unsafe'); keepAttentionItem('pantry','useby'); keepAttentionItem('cooked','expired-meal');
    showTab('dashboard'); openAttentionView();
    return {expired:collectAttentionItems().expired.length,kept:AppState.pantry.map(isKeptToday),ready:getReadyFoodSuggestions(100).length};
  });
  expect(result).toEqual({expired:3,kept:[false,false],ready:0});
  await expect(page.locator('#dash-attention .dash-keep-btn')).toHaveCount(0);
  await expect(page.locator('#dash-attention .dash-remove-btn')).toHaveCount(3);
  await page.locator('.error-message').evaluateAll(messages => messages.forEach(message => message.remove()));
  for (const tab of ['dashboard','cook','fridge','grocery']) {
    await page.locator(`.tab-nav [data-tab="${tab}"]`).click();
    await page.screenshot({path:evidencePath('task-114', `${tab}-390.png`), fullPage:true, animations:'disabled'});
  }
});


test('Cook preserves substitution detail and live Instant servings/search', async ({ page }) => {
  await page.evaluate(() => {
    AppState.pantry=[{id:'carrot',name:'Carrot',category:'Vegetable',storage:'fridge',quantity:5,unit:'pcs',purchaseDate:todayISO()},
      {id:'rice',name:'Jasmine Rice',category:'Grain',storage:'counter',quantity:5,unit:'cups'}];
    AppState.recipes[1].baseIngredients.push({name:'Brown Rice',baseQuantity:1,unit:'cups',category:'Grain'});
    AppState.cookedMeals=normalizeCookedMeals([{id:'instant-live',name:'Ready rice',cookedDate:todayISO(),storage:'fridge',fridgeLife:3,freezerLife:30,initialPortions:2,portionsRemaining:2}]);
    saveData(); renderDashboard();
  });
  await page.locator('.tab-nav [data-tab="cook"]').click();
  const swap = page.locator('.cook-recipe-row').filter({hasText:'Carrot skillet'});
  await expect(swap).toContainText('Swap: use Jasmine Rice for Brown Rice');
  await expect(swap).not.toContainText('Ingredients on hand');
  await page.locator('#cook .cook-choice').filter({hasText:'Instant Food'}).click();
  await page.locator('#cook-search').fill('salad');
  await page.locator('#cook .dash-ready-use').click();
  await expect(page.locator('#cook .dash-ready-meta')).toContainText('1');
  await expect(page.locator('#cook-search')).toHaveValue('salad');
  await expect(page.locator('#cook h2')).toHaveText('Instant Food');
  await expect(page.locator('#cook .cook-choice').filter({hasText:'Instant Food'})).toHaveAttribute('aria-pressed','true');
  await page.locator('#cook .dash-ready-use').click();
  await expect(page.locator('#cook .dash-ready-row')).toHaveCount(0);
  expect(await page.evaluate(() => AppState.cookedMeals.length)).toBe(0);
});

test('Home food Actions stays available after an Ingredients visit', async ({ page }) => {
  await page.evaluate(() => { AppState.cookedMeals=normalizeCookedMeals([{id:'jump',name:'Ready rice',cookedDate:todayISO(),storage:'fridge',fridgeLife:3,freezerLife:30,initialPortions:2,portionsRemaining:2}]); saveData(); renderDashboard(); });
  await page.locator('.tab-nav [data-tab="fridge"]').click();
  await page.getByRole('button',{name:'Ingredients',exact:true}).click();
  await expect(page.locator('#cooked-meals-section')).toBeHidden();
  await page.locator('.tab-nav [data-tab="dashboard"]').click();
  await page.locator('#home-food-list .home-food-row > button').first().click();
  await expect(page.locator('#home-food-dialog')).toBeVisible();
  await expect(page.locator('#home-food-dialog')).toContainText('Ready rice');
  await expect(page.locator('#dashboard')).toBeVisible();
});


test('Quick Cook records cooked portions, deducts inventory and supports eating a portion', async ({ page }) => {
  await page.evaluate(() => { AppState.pantry=[{id:'daily-carrot',name:'Carrot',category:'Vegetable',storage:'fridge',purchaseDate:todayISO(),quantity:4,unit:'pcs',staple:false}]; saveData(); renderDashboard(); });
  await page.locator('#dashboard .cook-choice').filter({hasText:'Quick Cook'}).click();
  await page.locator('.cook-recipe-row').filter({hasText:'Carrot skillet'}).getByRole('button',{name:'Cooked → Kitchen',exact:true}).click();
  await expect(page.locator('.confirm-dialog')).toContainText('How many portions cooked?');
  await page.locator('.confirm-dialog').getByRole('button',{name:'Continue',exact:true}).click();
  expect(await page.evaluate(() => AppState.pantry[0].quantity)).toBe(2);
  expect(await page.evaluate(() => AppState.cookedMeals[0].portionsRemaining)).toBe(2);
  await page.locator('.tab-nav [data-tab="dashboard"]').click();
  await expect(page.locator('.dash-card--ready')).toContainText('Carrot skillet');
  await page.locator('#home-food-list .home-food-row > button').first().click();
  await page.getByRole('button', { name: 'Confirm use', exact: true }).click();
  expect(await page.evaluate(() => ({left:AppState.cookedMeals[0].portionsRemaining,facts:AppState.mealConsumptions.length}))).toEqual({left:1,facts:1});
});


test('Cook ranks canonical available recipes first with stable unknown fallback order', async ({ page }) => {
  await page.evaluate(() => {
    const base=AppState.recipes[1];
    const recipe=(id,name,ingredient)=>({...base,id,name,baseIngredients:[{name:'Carrot',baseQuantity:1,unit:'pcs'},{name:ingredient,baseQuantity:1,unit:'cups'}]});
    AppState.recipes=[recipe('unknown-a','Unknown A','Milk'),recipe('available','Available rice bowl','Jasmine Rice'),recipe('unknown-b','Unknown B','Egg')];
    AppState.recipes[0].baseIngredients=[{name:'Milk',baseQuantity:1,unit:'cups'},{name:'Egg',baseQuantity:1,unit:'pcs'}];
    AppState.recipes[2].baseIngredients=[{name:'Flour',baseQuantity:1,unit:'cups'},{name:'Milk',baseQuantity:1,unit:'cups'}];
    AppState.pantry=[{id:'carrot',name:'Carrot',category:'Vegetable',storage:'fridge',purchaseDate:todayISO(),quantity:5,unit:'pcs'},
      {id:'rice',name:'Jasmine Rice',category:'Grain',storage:'counter',quantity:5,unit:'cups'}];
    saveData(); renderDashboard();
  });
  await page.locator('.tab-nav [data-tab="cook"]').click();
  await expect(page.locator('.cook-recipe-details strong')).toHaveText(['Available rice bowl','Unknown A','Unknown B']);
  await expect(page.locator('.cook-recipe-row').first()).toContainText('Ingredients on hand');
});
