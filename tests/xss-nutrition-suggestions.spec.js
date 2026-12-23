const { test, expect } = require('@playwright/test');
const { waitForAppReady } = require('./app-ready');

const IMG = '<img src=x onerror=window.__xss=1>';
const QUOTE = 'Bad" onmouseover="window.__xss=1" x="';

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

test('nutrition result renderers escape USDA and local payloads', async ({ page }) => {
  await load(page);
  const out = await page.evaluate(([img, quote]) => {
    const host = document.createElement('div');
    host.id = 'nutrition-db-results';
    const existing = document.getElementById('nutrition-db-results');
    if (existing) existing.remove();
    document.body.appendChild(host);
    renderUSDANutritionResults([{ description: img, brandOwner: img + quote, servingSize: img, servingSizeUnit: img, foodNutrients: [] }]);
    const usda = { imgs: host.querySelectorAll('img').length, text: host.querySelector('.nutrition-db-item-name').textContent, brand: host.querySelector('.nutrition-db-brand').textContent, per: host.querySelector('.nutrition-db-per').textContent };
    renderLocalNutritionResults([{ name: img + quote, calories: 1, protein: 1, carbs: 1, fat: 1 }], 'x');
    const local = { imgs: host.querySelectorAll('img').length, text: host.querySelector('.nutrition-db-item-name').textContent };
    return { usda, local, xss: window.__xss };
  }, [IMG, QUOTE]);
  expect(out.xss).toBeUndefined();
  expect(out.usda.imgs).toBe(0);
  expect(out.usda.text.toLowerCase()).toContain('<img src=x onerror=window.__xss=1>');
  expect(out.usda.brand).toContain(QUOTE);
  expect(out.usda.per).toBe('per ' + IMG + IMG);
  expect(out.local.imgs).toBe(0);
  expect(out.local.text).toBe(IMG + QUOTE);
});

test('ingredient suggestions escape names and keep the original value on click', async ({ page }) => {
  await load(page);
  const out = await page.evaluate(async ([img, quote]) => {
    const wrap = document.createElement('div');
    wrap.innerHTML = '<input id="xss-ing"><div class="ing-suggestions hidden"></div>';
    document.body.appendChild(wrap);
    const input = wrap.querySelector('input');
    const name = 'zz' + img + quote;
    AppState.userIngredients = [{ name: name, unit: 'g"' + quote, category: 'Cat' + img }];
    let picked = null;
    attachIngredientAutocomplete(input, function(d) { picked = { name: d.name, unit: d.unit, cat: d.cat }; });
    input.value = 'zz';
    input.dispatchEvent(new Event('input'));
    const item = wrap.querySelector('.ing-suggestion-item');
    const res = {
      imgs: wrap.querySelectorAll('img').length,
      attrs: wrap.querySelectorAll('[onmouseover]').length,
      text: wrap.querySelector('.ing-sug-name').textContent,
    };
    item.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }));
    res.picked = picked; res.inputValue = input.value; res.name = name; res.unit = 'g"' + quote; res.cat = 'Cat' + img;
    res.xss = window.__xss;
    return res;
  }, [IMG, QUOTE]);
  expect(out.xss).toBeUndefined();
  expect(out.imgs).toBe(0);
  expect(out.attrs).toBe(0);
  expect(out.text).toBe(out.name);
  expect(out.picked).toEqual({ name: out.name, unit: out.unit, cat: out.cat });
  expect(out.inputValue).toBe(out.name);
});
