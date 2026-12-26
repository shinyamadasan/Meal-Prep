// AP-MP-20261225-117: recipe photos live in users/{uid}/photos/{recipeId}, not in the household
// document. JSON import and Restore Backup must write those photo documents, or the photos never
// reach a second device. Synthetic account; the fake cloud lives in this test process so two
// separate browser contexts share it.
const { test, expect } = require('@playwright/test');

const UID = 'synthetic-photo-uid';
const HOUSEHOLD = 'users/' + UID;
const photoPath = id => HOUSEHOLD + '/photos/' + id;
// Two different 1x1 images.
const PHOTO = 'data:image/gif;base64,R0lGODlhAQABAIAAAP8AAAAAACH5BAAAAAAALAAAAAABAAEAAAICRAEAOw==';
const OTHER_PHOTO = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAA/wAAACH5BAAAAAAALAAAAAABAAEAAAICRAEAOw==';

const recipe = (id, name, extra) => Object.assign({ id, name, category: 'dinner', servings: 2, ingredients: [],
  instructions: 'Synthetic.', updatedAt: '2026-12-01T00:00:00.000Z' }, extra);

function fakeCloud(recipes = [], photos = {}) {
  const docs = new Map([[HOUSEHOLD, { version: 1, recipes, pantry: [], cookedMeals: [], deletions: {} }]]);
  for (const [id, data] of Object.entries(photos)) docs.set(photoPath(id), { data });
  return { docs, failPhotoWrites: false };
}

async function openDevice(browser, baseURL, cloud) {
  const context = await browser.newContext({ baseURL, serviceWorkers: 'block' });
  await context.route('**/*', r => new URL(r.request().url()).hostname === '127.0.0.1' ? r.continue() : r.abort());
  await context.exposeFunction('cloudGet', path => cloud.docs.has(path) ? JSON.stringify(cloud.docs.get(path)) : null);
  await context.exposeFunction('cloudList', prefix => JSON.stringify([...cloud.docs]
    .filter(([path]) => path.startsWith(prefix + '/')).map(([path, data]) => [path.slice(prefix.length + 1), data])));
  await context.exposeFunction('cloudSet', (path, json) => {
    if (cloud.failPhotoWrites && path.includes('/photos/')) return false;
    cloud.docs.set(path, JSON.parse(json));
    return true;
  });
  await context.exposeFunction('cloudDelete', path => { cloud.docs.delete(path); });
  await context.addInitScript(uid => {
    for (const k of ['mealPrepHelpSeen', 'mealPrepStartDone', 'pantryOnboardingDone', 'mealPrepInitialized']) localStorage.setItem(k, '1');
    const ref = (_db, ...parts) => ({ path: parts.join('/') });
    const getDoc = async r => {
      const json = await window.cloudGet(r.path);
      return { exists: () => json !== null, data: () => JSON.parse(json) };
    };
    const setDoc = async (r, data) => {
      if (!await window.cloudSet(r.path, JSON.stringify(data))) throw new Error('Synthetic write failure');
    };
    window.firebase = { auth: {}, db: {}, doc: ref, collection: ref, getDoc, setDoc,
      deleteDoc: async r => window.cloudDelete(r.path),
      getDocs: async r => {
        const rows = JSON.parse(await window.cloudList(r.path));
        return { forEach: fn => rows.forEach(([id, data]) => fn({ id, data: () => data })) };
      },
      onAuthStateChanged: (_auth, cb) => setTimeout(() => cb({ uid }), 0),
      onSnapshot: () => () => {},
      runTransaction: async (_db, cb) => {
        const writes = [];
        await cb({ get: getDoc, set: (r, data) => writes.push([r, data]) });
        for (const [r, data] of writes) await setDoc(r, data);
      } };
  }, UID);
  const page = await context.newPage();
  await page.goto('/index.html');
  await page.waitForFunction(() => typeof AppState !== 'undefined' && AppState.cloudReady === true);
  return page;
}

async function importFile(page, recipes) {
  await page.evaluate(() => showTab('recipes'));
  const chooser = page.waitForEvent('filechooser');
  await page.locator('.recipe-io-btns button[onclick="importData()"]').click();
  await (await chooser).setFiles({ name: 'synthetic.json', mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify({ version: '1.6', recipes })) });
  await page.locator('.confirm-overlay').getByRole('button', { name: 'Import', exact: true }).click();
}

async function restore(page) {
  await page.evaluate(() => restoreBackup());
  await page.locator('.confirm-overlay').getByRole('button', { name: 'Restore Backup', exact: true }).click();
}

const loadedPhoto = (page, id) => page.waitForFunction(
  recipeId => AppState.recipes.some(r => String(r.id) === recipeId && r.photo), id);

async function expectPhotoOnSecondDevice(browser, baseURL, cloud, id, photo) {
  const page = await openDevice(browser, baseURL, cloud);
  await loadedPhoto(page, id);
  await page.evaluate(() => showTab('recipes'));
  await expect(page.locator('#recipes-grid img[src="' + photo + '"]')).toHaveCount(1);
  await page.context().close();
}

const expectNoInlinePhotos = cloud => expect(JSON.stringify(cloud.docs.get(HOUSEHOLD))).not.toContain('data:image');

test.describe.configure({ timeout: 90000 }); // several cold app loads per test

test('an imported recipe photo reaches a second device', async ({ browser, baseURL }) => {
  const cloud = fakeCloud();
  const page = await openDevice(browser, baseURL, cloud);
  await importFile(page, [recipe('imported', 'Imported dinner', { photo: PHOTO })]);
  await expect(page.getByText('Imported! Added 1 new recipe to your collection.')).toBeVisible();

  expect(cloud.docs.get(photoPath('imported'))).toEqual({ data: PHOTO });
  expectNoInlinePhotos(cloud);
  await expectPhotoOnSecondDevice(browser, baseURL, cloud, 'imported', PHOTO);
});

test('import never overwrites the photo of an existing recipe', async ({ browser, baseURL }) => {
  const cloud = fakeCloud([recipe('mine', 'My dinner'), recipe('bare', 'No photo yet')], { mine: PHOTO });
  const page = await openDevice(browser, baseURL, cloud);
  await loadedPhoto(page, 'mine');
  await importFile(page, [
    recipe('mine', 'File copy', { photo: OTHER_PHOTO }),
    recipe('bare', 'File copy', { photo: OTHER_PHOTO }),
    recipe('new', 'New from file', { photo: OTHER_PHOTO })
  ]);
  await expect(page.getByText('Imported! Added 1 new recipe to your collection.')).toBeVisible();

  expect(cloud.docs.get(photoPath('mine'))).toEqual({ data: PHOTO });
  expect(cloud.docs.has(photoPath('bare'))).toBe(false); // the file record lost, so did its photo
  expect(cloud.docs.get(photoPath('new'))).toEqual({ data: OTHER_PHOTO });
  expectNoInlinePhotos(cloud);
});

test('restoring a backup brings a deleted recipe photo back to a second device', async ({ browser, baseURL }) => {
  const cloud = fakeCloud([recipe('mine', 'My dinner')], { mine: PHOTO });
  const page = await openDevice(browser, baseURL, cloud);
  await loadedPhoto(page, 'mine');
  await importFile(page, [recipe('other', 'Unrelated')]); // takes the safety backup
  await expect(page.getByText('Imported! Added 1 new recipe to your collection.')).toBeVisible();
  await page.evaluate(() => deleteRecipe('mine'));
  await page.locator('.confirm-overlay').getByRole('button', { name: 'Delete', exact: true }).click();
  await expect.poll(() => cloud.docs.has(photoPath('mine'))).toBe(false);

  await restore(page);
  await expect(page.getByText(/^Data restored from backup/)).toBeVisible();

  expect(cloud.docs.get(photoPath('mine'))).toEqual({ data: PHOTO });
  expectNoInlinePhotos(cloud);
  await expectPhotoOnSecondDevice(browser, baseURL, cloud, 'mine', PHOTO);
});

test('a failed photo write is not reported as a synced import, and saving the recipe again uploads it', async ({ browser, baseURL }) => {
  const cloud = fakeCloud();
  const page = await openDevice(browser, baseURL, cloud);
  cloud.failPhotoWrites = true;
  await importFile(page, [recipe('imported', 'Imported dinner',
    { photo: PHOTO, category: 'Main Dish', fridgeLife: 3, freezerLife: 30, // a form the editor accepts
      baseIngredients: [{ name: 'Rice', baseQuantity: 1, unit: 'cup', category: 'Grain' }] })]);
  await expect(page.getByText('1 recipe photo did not upload', { exact: false })).toBeVisible();
  await expect(page.getByText('Imported! Added', { exact: false })).toHaveCount(0);

  await expect(page.getByText('open and save again: Imported dinner.', { exact: false })).toBeVisible();

  // No reload: sign-in prefers the cloud's photo-less copy, so the retry is for this session.
  cloud.failPhotoWrites = false;
  await page.evaluate(() => openEditRecipeModal('imported'));
  await page.locator('#recipe-submit-btn').click();
  await expect.poll(() => cloud.docs.get(photoPath('imported'))).toEqual({ data: PHOTO });
});

test('a failed photo write is not reported as a completed restore, and restoring again uploads it', async ({ browser, baseURL }) => {
  const cloud = fakeCloud([recipe('mine', 'My dinner')], { mine: PHOTO });
  const page = await openDevice(browser, baseURL, cloud);
  await loadedPhoto(page, 'mine');
  await page.evaluate(() => createBackup('Test'));
  cloud.docs.delete(photoPath('mine'));

  cloud.failPhotoWrites = true;
  await restore(page);
  await expect(page.getByText('1 recipe photo did not upload', { exact: false })).toBeVisible();
  await expect(page.getByText(/^Data restored from backup \(.*\)\.$/)).toHaveCount(0);

  cloud.failPhotoWrites = false;
  await restore(page);
  await expect(page.getByText(/^Data restored from backup \(.*\)\.$/)).toBeVisible();
  expect(cloud.docs.get(photoPath('mine'))).toEqual({ data: PHOTO });
});
