const { test, expect } = require('@playwright/test');
const { waitForAppReady } = require('./app-ready');

// AP-MP-20261225-127: phone dialogs keep their primary button on screen. Synthetic data only.
async function load(page, width, height) {
  await page.setViewportSize({ width, height });
  await page.route('**/firebasejs/**', r => r.abort());
  await page.addInitScript(() => {
    localStorage.setItem('mealPrepHelpSeen', '1');
    localStorage.setItem('pantryOnboardingDone', '1');
    localStorage.setItem('mealPrepStartDone', '1');
  });
  await page.goto('/index.html');
  await waitForAppReady(page);
}

const DIALOGS = [
  {
    name: 'Edit Recipe', modal: '#recipe-modal', button: 'Save Recipe', last: '#instructions',
    open: () => openEditRecipeModal(String(AppState.recipes[0].id))
  },
  {
    name: 'Add meal', modal: '#manual-cooked-modal', button: 'Add meal', last: '#manual-cooked-freezer-life',
    open: () => openManualCookedModal()
  },
  {
    name: 'Bulk Add', modal: '#bulk-add-modal', button: 'Add Items', last: '#bulk-add-expiry',
    open: () => openBulkAddModal()
  }
];

async function openDialog(page, dialog) {
  await page.evaluate(dialog.open);
  const content = page.locator(dialog.modal + ' .modal-content');
  await expect(content).toBeVisible();
  // Let the sheet's rise animation finish before measuring.
  await content.evaluate(el => Promise.all(el.getAnimations().map(a => a.finished)));
  return content;
}

// Is the element fully in the viewport and the thing hit at its centre?
const reachable = el => {
  const b = el.getBoundingClientRect();
  return b.top >= 0 && b.left >= 0 && b.bottom <= innerHeight && b.right <= innerWidth &&
    el.contains(document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2));
};

const gapAboveFooter = (field, modal) =>
  document.querySelector(modal + ' .modal-footer').getBoundingClientRect().top -
  field.getBoundingClientRect().bottom;

for (const height of [844, 667]) {
  for (const dialog of DIALOGS) {
    test(`${dialog.name} at 390x${height}: primary button, last field and focus`, async ({ page }) => {
      await load(page, 390, height);
      const content = await openDialog(page, dialog);
      const primary = page.locator(dialog.modal + ' .modal-footer .btn--primary');
      await expect(primary).toHaveText(dialog.button);
      expect(await content.evaluate(el => el.scrollTop)).toBe(0);
      expect(await primary.evaluate(reachable)).toBe(true);

      // Every field, focused from the top and from the bottom, clears the footer and stays on screen.
      const hidden = await content.evaluate((el, modal) => {
        const footer = el.querySelector('.modal-footer');
        const fields = [...el.querySelectorAll('input, select, textarea')]
          .filter(f => !f.disabled && f.offsetParent);
        const bad = [];
        for (const start of [0, el.scrollHeight]) {
          for (const f of fields) {
            document.activeElement.blur();
            el.scrollTop = start;
            f.focus();
            const b = f.getBoundingClientRect();
            if (b.bottom > footer.getBoundingClientRect().top + 0.5 || b.top < el.getBoundingClientRect().top - 0.5) {
              bad.push(`${f.id || f.className} from ${start}`);
            }
          }
        }
        return bad;
      }, dialog.modal);
      expect(hidden).toEqual([]);

      await content.evaluate(el => { el.scrollTop = el.scrollHeight; });
      const last = page.locator(dialog.last);
      expect(await last.evaluate(gapAboveFooter, dialog.modal)).toBeGreaterThanOrEqual(0);
      expect(await last.evaluate(reachable)).toBe(true);
      expect(await primary.evaluate(reachable)).toBe(true);
      expect(await content.evaluate(el => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(0);
    });
  }
}

test('Recipe Details and desktop keep the plain footer', async ({ page }) => {
  await load(page, 390, 844);
  const position = sel => page.locator(sel).evaluate(el => getComputedStyle(el).position);
  await page.evaluate(() => openRecipeDetailsModal(String(AppState.recipes[0].id)));
  expect(await position('#recipe-modal .modal-footer')).toBe('static');

  await page.setViewportSize({ width: 1280, height: 800 });
  await page.evaluate(() => openEditRecipeModal(String(AppState.recipes[0].id)));
  for (const dialog of DIALOGS) {
    expect(await position(dialog.modal + ' .modal-footer'), dialog.name).toBe('static');
  }
});

// The dialog stays open when a line is rejected; the reason must not end up behind the footer.
for (const [width, height] of [[390, 844], [390, 701], [390, 667], [360, 640]]) {
  for (const count of [1, 6]) {
    test(`Bulk Add at ${width}x${height}: reasons for ${count} rejected line(s) show above the footer`, async ({ page }) => {
      await load(page, width, height);
      const dialog = DIALOGS.find(d => d.name === 'Bulk Add');
      const content = await openDialog(page, dialog);
      const textarea = page.locator('#bulk-add-textarea');
      // Setting the value and clicking with the mouse leaves the sheet where it opened.
      await textarea.evaluate((el, n) => {
        el.value = Array.from({ length: n }, (_, i) => `Garlic${i} 5 pcs 8/8/2026`).join('\n');
      }, count);
      expect(await content.evaluate(el => el.scrollTop)).toBe(0);
      const button = await page.locator('#bulk-add-modal .modal-footer .btn--primary').boundingBox();
      await page.mouse.click(button.x + button.width / 2, button.y + button.height / 2);

      const list = page.locator('#bulk-add-warnings');
      await expect(list.locator('li')).toHaveCount(count);
      expect(await list.locator('.bulk-add-summary').evaluate(reachable)).toBe(true);
      // The first reason starts on screen, above the footer.
      expect(await list.locator('li').first().evaluate(el => {
        const b = el.getBoundingClientRect();
        const x = b.left + b.width / 2;
        const y = b.top + 8;
        return y + 8 < document.querySelector('#bulk-add-modal .modal-footer').getBoundingClientRect().top &&
          el.contains(document.elementFromPoint(x, y));
      })).toBe(true);
      expect(await list.evaluate(gapAboveFooter, dialog.modal)).toBeGreaterThanOrEqual(-0.5);
      // The whole text box can be brought above the list, so editing it is never blocked.
      expect(await textarea.evaluate(el => {
        el.scrollIntoView({ block: 'nearest' });
        const b = el.getBoundingClientRect();
        return b.top >= el.closest('.modal-content').getBoundingClientRect().top &&
          b.bottom <= document.getElementById('bulk-add-warnings').getBoundingClientRect().top + 0.5;
      })).toBe(true);

      // Every reason can be reached by scrolling the list, and the last field still clears it.
      await list.evaluate(el => { el.scrollTop = el.scrollHeight; });
      expect(await list.locator('li').last().evaluate((el, modal) =>
        el.getBoundingClientRect().bottom <=
          document.querySelector(modal + ' .modal-footer').getBoundingClientRect().top + 0.5, dialog.modal)).toBe(true);
      await content.evaluate(el => { el.scrollTop = el.scrollHeight; });
      expect(await page.locator(dialog.last).evaluate(reachable)).toBe(true);
    });
  }
}
