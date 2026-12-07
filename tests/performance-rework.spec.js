// TASK-121 safe release candidate: regressions for the performance work and the review
// rounds' fixes that were ported without the withdrawn P4 device-cache layout. The
// synthetic Firebase below drives the unchanged 0679ca8 auth callback, so the device
// copy stays the single untagged `mealPrepAppData` key throughout.
const { test, expect } = require('@playwright/test');

const A = 'account-a';
const B = 'account-b';

function installSyntheticFirebase() {
  for (const key of ['mealPrepHelpSeen', 'mealPrepStartDone', 'pantryOnboardingDone', 'mealPrepInitialized']) {
    localStorage.setItem(key, '1');
  }
  const snap = (data, fromCache = false) => ({
    exists: () => data != null,
    data: () => structuredClone(data),
    metadata: { fromCache, hasPendingWrites: false }
  });
  const control = window.household = {
    cloud: {}, reads: {}, writes: [], listeners: {}, snap, photos: async () => ({ forEach() {} }),
    receive(uid) { return this.listeners[uid].callback(snap(this.cloud[uid])); },
    // The 0679ca8 auth callback starts loadUserData() without awaiting it. Settle the
    // sign-in (read, union, any seed write) before a test continues.
    async auth(uid) {
      control.authCallback(uid && { uid, email: uid + '@example.invalid' });
      if (!uid) return;
      for (let i = 0; i < 400; i++) {
        await new Promise(resolve => setTimeout(resolve, 5));
        if (AppState.cloudReady && AppState.syncStatus !== 'saving' && control.listeners[uid]) break;
      }
      await new Promise(resolve => setTimeout(resolve, 20));
    }
  };
  if (localStorage.getItem('blockFirebase')) return;
  window.firebase = {
    auth: {}, db: {}, doc: (_db, ...path) => path.join('/'), collection: () => ({}),
    onAuthStateChanged: (_auth, callback) => { control.authCallback = callback; },
    signOut: async () => control.auth(null),
    onSnapshot: (ref, options, callback) => {
      const uid = ref.split('/')[1];
      control.listeners[uid] = { callback: typeof options === 'function' ? options : callback };
      return () => { delete control.listeners[uid]; };
    },
    getDoc: ref => {
      const [collection, uid] = ref.split('/');
      return collection === 'users' && control.reads[uid] ? control.reads[uid]() : Promise.resolve(snap(control.cloud[uid]));
    },
    getDocs: () => control.photos(),
    runTransaction: async (_db, body) => {
      if (control.failNextWrite) {
        control.failNextWrite = false;
        throw new Error('Synthetic transient transaction failure');
      }
      let writtenUid;
      await body({
        get: async ref => snap(control.cloud[ref.split('/')[1]]),
        set: (ref, data) => {
          writtenUid = ref.split('/')[1];
          control.cloud[writtenUid] = structuredClone(data);
          control.writes.push({ uid: writtenUid, data: structuredClone(data) });
        }
      });
      await control.afterWrite?.(writtenUid);
    }
  };
}

async function openSyntheticApp(page) {
  await page.route('**/*', route => new URL(route.request().url()).hostname === '127.0.0.1' ? route.continue() : route.abort());
  await page.addInitScript(installSyntheticFirebase);
  await page.goto('/index.html');
  await page.waitForFunction(() => typeof household.authCallback === 'function' || typeof householdBooted !== 'undefined' && householdBooted);
}

test.beforeEach(({ page }) => openSyntheticApp(page));

test('expiry date formatting follows a live time zone change', async ({ page, context }) => {
  const cdp = await context.newCDPSession(page);
  await cdp.send('Emulation.setTimezoneOverride', { timezoneId: 'America/Phoenix' });
  await page.reload();
  expect(await page.evaluate(() => formatShortDate('2026-12-07'))).toMatch(/Dec 7/);
  await cdp.send('Emulation.setTimezoneOverride', { timezoneId: 'Asia/Tokyo' });
  expect(await page.evaluate(() => formatShortDate('2026-12-07'))).toMatch(/Dec 7/);
  await cdp.detach();
});
