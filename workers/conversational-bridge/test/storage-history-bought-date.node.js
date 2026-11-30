// TASK-103 STRICT review 3 (MF-1; D-094: unknown history is asked for or read conservatively, a
// recorded count is never lowered): a bought date corrected to an EARLIER day adds days the storage
// history never counted.
//   - Chat route: update_pantry_item asks (needs_storage_history, 0 .. span + 1) and ADDS the answer to
//     fridgeDaysUsed; the history then counts from the new bought date (historyPurchaseDate).
//   - App route: every history write stores historyPurchaseDate; a purchaseDate the app moved earlier
//     reads the uncounted days as fridge days (shared rule), and chat's next freeze or thaw asks first.
// Plus review 3 should-fix 1 (the add question's range) and the property test across both routes.
import test from 'node:test';
import assert from 'node:assert/strict';
import { routeRequest } from '../src/index.js';
import { MCP_ISSUER, MCP_RESOURCE, MCP_SCOPE, MCP_WRITE_SCOPE } from '../src/mcpAuth.js';
import * as pantryItems from '../src/operations/pantryItems.js';
import { testEnv } from './support/fixtures.js';
import { createFakeFirestore, simulateAppWrite } from './support/fakeFirestore.js';
import { historyCurrent, stampHistoryWrite } from '../src/operations/historyStamp.js';
import '../../../shared/foodSafety.js';

const FoodSafety = globalThis.MealPrepFoodSafety;
const NOW = 1_800_000_000;
// 03:04 UTC = 11:04 in Asia/Manila: the household day is 2026-11-27.
const CLOCK_MS = Date.parse('2026-11-27T03:04:05.678Z');
const DAY_MS = 24 * 60 * 60 * 1000;
const TODAY = '2026-11-27';
const OWNER = 'test-owner-subject';
const DAY = (n) => new Date(Date.parse(TODAY + 'T00:00:00Z') + n * DAY_MS).toISOString().slice(0, 10);
const HISTORY_FIELDS = ['fridgeDaysUsed', 'fridgeSince', 'frozenOn', 'thawMethod'];
const STAMP = '2026-11-20T00:00:00.000Z';

function lot(id, name, extra = {}) {
  const record = Object.assign({ id, name, quantity: 1, unit: 'kg', category: 'Protein', staple: false, storage: 'fridge', purchaseDate: TODAY,
    shelfLifeDays: 2, updatedAt: STAMP }, extra);
  if (HISTORY_FIELDS.some((key) => key in extra) && !('historyAt' in extra)) record.historyAt = record.updatedAt;
  return record;
}

function seed(...extra) {
  return { version: 5, pantry: extra.map((p) => structuredClone(p)), cookedMeals: [], mealConsumptions: [], deletions: { pantry: {}, cookedMeals: {} } };
}

function context() {
  return {
    auth: { token: 'not-a-real-token', audience: MCP_RESOURCE, expiresAt: NOW + 300, scope: [MCP_SCOPE, MCP_WRITE_SCOPE], userId: OWNER, clientId: 'https://chatgpt.com/oauth/client.json' },
    props: { ownerSubject: OWNER, issuer: MCP_ISSUER, resource: MCP_RESOURCE, notBefore: NOW - 1 }
  };
}

function rpc(method, params) {
  return new Request('https://localhost/mcp', {
    method: 'POST',
    headers: { Host: 'localhost', Accept: 'application/json, text/event-stream', 'Content-Type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params })
  });
}

async function messageOf(response) {
  const raw = await response.text();
  if ((response.headers.get('Content-Type') || '').includes('text/event-stream')) {
    return JSON.parse(raw.split(/\r?\n/).find((line) => line.startsWith('data: ')).slice(6));
  }
  return JSON.parse(raw);
}

let ids = 0;
function nextId(prefix = 'bought') {
  ids += 1;
  return prefix + '-' + String(ids).padStart(5, '0');
}

function bridge(fields = seed()) {
  const fake = createFakeFirestore({ fields });
  let commits = 0;
  const fetchImpl = async (url, init = {}) => {
    if (new URL(url).pathname.endsWith('/documents:commit')) commits += 1;
    return fake.fetch(url, init);
  };
  let draws = 0;
  const random = () => { draws += 1; return (0.123456789 + draws / 100) % 1; };
  const deps = { nowSeconds: NOW, now: () => CLOCK_MS, random, fetchImpl, cryptoImpl: globalThis.crypto };
  const raw = (name, args) => routeRequest(rpc('tools/call', { name, arguments: args }), testEnv(), deps, context()).then(messageOf);
  const call = (name, args) => raw(name, Object.assign({ requestId: nextId(), expectedRevision: fake.store.fields.version }, args));
  const snapshot = () => JSON.stringify({ store: fake.store, requests: [...fake.requests.entries()] });
  const setDay = (n) => { deps.now = () => CLOCK_MS + n * DAY_MS; };
  return { fake, deps, raw, call, snapshot, setDay, commits: () => commits };
}

function text(message) {
  return message.result.content && message.result.content[0] && message.result.content[0].text;
}

function ok(message, label = '') {
  assert.equal(message.result.isError, undefined, label + ': ' + text(message));
  return message.result.structuredContent;
}

// Every refusal: the code first, zero commits, nothing written, and the requestId unspent.
async function updateRefused(b, args, code, label = '') {
  const requestId = nextId('refused');
  const before = b.snapshot();
  const commits = b.commits();
  const message = await b.raw('update_pantry_item', Object.assign({ requestId, expectedRevision: b.fake.store.fields.version }, args));
  assert.equal(message.result.isError, true, label + ' expected ' + code + ': ' + JSON.stringify(message.result.structuredContent || text(message)));
  assert.match(text(message), code instanceof RegExp ? code : new RegExp('^' + code + ': '), label + ': ' + text(message));
  assert.equal(b.commits(), commits, label + ': no commit');
  assert.equal(b.snapshot(), before, label + ': nothing written');
  assert.equal(b.fake.requests.has(requestId), false, label + ': requestId unspent');
  return text(message);
}

function stored(b, id) {
  return b.fake.store.fields.pantry.find((p) => String(p.id) === id);
}

async function safetyOf(b, id) {
  const read = ok(await b.raw('get_inventory', {}), 'get_inventory');
  const item = read.items.find((i) => i.ingredientId === id);
  assert.ok(item, id + ' listed');
  return item.safety;
}

// The app edits one lot (a new updatedAt, as the app's stampUpdated() does; never equal to a chat stamp).
let appStamps = 0;
function appEdit(b, id, mutate) {
  simulateAppWrite(b.fake, (doc) => {
    const p = doc.pantry.find((x) => String(x.id) === id);
    mutate(p);
    appStamps += 1;
    p.updatedAt = '2026-11-2' + (appStamps % 10) + 'T0' + (appStamps % 10) + ':00:00.' + String(appStamps).padStart(3, '0') + 'Z';
  });
}

const THAW = (id) => ({ ingredientId: id, storage: 'fridge', thawMethod: 'fridge', thawedToday: true });

// ── Shared rule (both app and chat read it) ────────────────────────────────────────────────────

test('shared: a purchaseDate earlier than historyPurchaseDate reads the uncounted days as fridge days; without the field as before', () => {
  const base = { name: 'Chicken Breast', category: 'Protein', storage: 'fridge', shelfLifeDays: 2, fridgeDaysUsed: 0, fridgeSince: TODAY, thawMethod: 'fridge' };
  // As chat wrote it: 2 days left on the thaw day.
  const written = Object.assign({}, base, { purchaseDate: DAY(-1), historyPurchaseDate: DAY(-1) });
  assert.equal(FoodSafety.historyUncountedDays(written), 0);
  assert.equal(FoodSafety.pantryFridgeSafety(written, TODAY).daysLeft, 2);
  // The app moved the bought date 6 days earlier: those days are read as fridge days (2 - 5 = -3: expired).
  const moved = Object.assign({}, written, { purchaseDate: DAY(-6) });
  assert.equal(FoodSafety.historyUncountedDays(moved), 5);
  assert.equal(FoodSafety.pantryFridgeHistory(moved, TODAY).uncountedDays, 5);
  assert.equal(FoodSafety.pantryFridgeSafety(moved, TODAY).daysLeft, -4, 'the stricter of history + 5 and the purchase-date clock (6 days)');
  assert.equal(FoodSafety.pantryDateSignal(moved, TODAY).kind, 'expired');
  assert.equal(FoodSafety.pantryLotAvailable(moved, TODAY), false);
  // One day earlier: 1 uncounted day; history 0 + 1 = 1 used vs the purchase-date clock's 2.
  const oneDay = Object.assign({}, written, { purchaseDate: DAY(-2) });
  assert.equal(FoodSafety.pantryFridgeSafety(oneDay, TODAY).daysLeft, 0);
  // The estimate starts no later than the earlier bought date either.
  assert.ok(FoodSafety.pantryDaysLeft(moved, TODAY) <= FoodSafety.pantryDaysLeft(written, TODAY) - 5);
  // Many used-up days already recorded: history + the uncounted days, even past the purchase-date clock.
  const cycled = Object.assign({}, written, { fridgeDaysUsed: 1, purchaseDate: DAY(-2) });
  assert.equal(FoodSafety.pantryFridgeSafety(cycled, TODAY).daysLeft, 0, '1 recorded + 1 uncounted');
  // No historyPurchaseDate (written before the field), a malformed one, or a later purchaseDate: as before.
  for (const extra of [{}, { historyPurchaseDate: '2026-02-30' }, { historyPurchaseDate: DAY(-9) }, { historyPurchaseDate: 'x' }]) {
    const record = Object.assign({}, base, { purchaseDate: DAY(-6) }, extra);
    const plain = Object.assign({}, base, { purchaseDate: DAY(-6) });
    assert.equal(FoodSafety.historyUncountedDays(record), 0, JSON.stringify(extra));
    assert.deepEqual(FoodSafety.pantryDateSignal(record, TODAY), FoodSafety.pantryDateSignal(plain, TODAY), JSON.stringify(extra));
    assert.equal(FoodSafety.pantryDaysLeft(record, TODAY), FoodSafety.pantryDaysLeft(plain, TODAY), JSON.stringify(extra));
  }
});

test('shared: the app moved a chat-frozen lot back to the fridge (incomplete history): the uncounted days are added too', () => {
  const record = { name: 'Pork Chop', category: 'Protein', storage: 'fridge', shelfLifeDays: 3, fridgeDaysUsed: 1, frozenOn: DAY(-1),
    purchaseDate: DAY(-2), historyPurchaseDate: DAY(-2) };
  assert.equal(FoodSafety.pantryFridgeSafety(record, TODAY).daysLeft, 1, '1 recorded + 1 since the freeze');
  const moved = Object.assign({}, record, { purchaseDate: DAY(-4) });
  assert.equal(FoodSafety.pantryFridgeSafety(moved, TODAY).daysLeft, -1, '1 recorded + 2 uncounted + 1 since the freeze');
  // In the freezer the read stays quality-only (the uncounted days are asked for at the chat thaw), unless
  // the recorded days already pass the limit.
  const frozen = Object.assign({}, moved, { storage: 'freezer' });
  assert.equal(FoodSafety.pantryDateSignal(frozen, TODAY).safety, undefined);
  assert.equal(FoodSafety.pantryDateSignal(Object.assign({}, frozen, { fridgeDaysUsed: 4 }), TODAY).safety, 'unsafe-before-freeze');
});

// ── Chat route ─────────────────────────────────────────────────────────────────────────────

test('MF-1 repro: added to the freezer bought today, bought date corrected 6 days earlier - asked, added, read by it', async () => {
  const b = bridge();
  const add = ok(await b.call('add_pantry_item', { name: 'Chicken Breast', quantity: 1, unit: 'kg', storage: 'freezer', boughtDate: TODAY }), 'add');
  const id = add.item.ingredientId;
  assert.equal(stored(b, id).historyPurchaseDate, TODAY, 'the history records the bought date it counts from');
  const why = await updateRefused(b, { ingredientId: id, boughtDate: DAY(-6) }, 'needs_storage_history', 'no answer');
  assert.match(why, /counted from its bought date 2026-11-27; a bought date of 2026-11-21 adds days that history never counted/);
  assert.match(why, /between 2026-11-21 and 2026-11-27 \(0 if it was in the freezer all that time; a day partly in the fridge counts as a whole day, so from 0 to 7\)/);
  assert.match(why, /send that number as fridgeDaysBeforeFreeze with this same boughtDate correction; never guess/);
  await updateRefused(b, { ingredientId: id, boughtDate: DAY(-6), fridgeDaysBeforeFreeze: 8 }, 'needs_storage_history', 'out of range');
  // In the fridge 5 days before freezing: past the 2-day limit -> unsafe before freezing, in the freezer
  // today and after the thaw.
  ok(await b.call('update_pantry_item', { ingredientId: id, boughtDate: DAY(-6), fridgeDaysBeforeFreeze: 5 }), 'answered');
  const record = stored(b, id);
  assert.equal(record.purchaseDate, DAY(-6));
  assert.equal(record.fridgeDaysUsed, 5);
  assert.equal(record.historyPurchaseDate, DAY(-6));
  assert.equal(record.frozenOn, TODAY);
  assert.equal(historyCurrent(record), true, 'chat wrote the whole history: still current');
  const frozen = await safetyOf(b, id);
  assert.equal(frozen.status, 'expired');
  assert.equal(frozen.reason, 'unsafe-before-freeze');
  assert.deepEqual(FoodSafety.pantryDateSignal(record, TODAY).safety, 'unsafe-before-freeze', 'the app reads the same');
  b.setDay(1);
  const thawed = ok(await b.call('update_pantry_item', THAW(id)), 'thaw');
  assert.equal(thawed.item.safety.usable, false);
  assert.equal(thawed.item.safety.reason, 'unsafe-before-freeze');
});

test('MF-1: the answer is added to the recorded days (never replaces them); 0 keeps them; the thaw counts it', async () => {
  const b = bridge(seed(lot('c', 'Chicken Breast', { storage: 'freezer', purchaseDate: DAY(-2), fridgeDaysUsed: 1, frozenOn: DAY(-1), historyPurchaseDate: DAY(-2) })));
  ok(await b.call('update_pantry_item', { ingredientId: 'c', boughtDate: DAY(-4), fridgeDaysBeforeFreeze: 0 }), 'frozen all that time');
  assert.equal(stored(b, 'c').fridgeDaysUsed, 1);
  assert.equal(stored(b, 'c').historyPurchaseDate, DAY(-4));
  // A further correction asks only about the newly added days (from the new counted-from day).
  const why = await updateRefused(b, { ingredientId: 'c', boughtDate: DAY(-5) }, 'needs_storage_history');
  assert.match(why, /between 2026-11-22 and 2026-11-23 .* from 0 to 2\)/);
  ok(await b.call('update_pantry_item', { ingredientId: 'c', boughtDate: DAY(-5), fridgeDaysBeforeFreeze: 1 }));
  assert.equal(stored(b, 'c').fridgeDaysUsed, 2);
  const thawed = ok(await b.call('update_pantry_item', THAW('c')), 'thaw');
  assert.equal(stored(b, 'c').fridgeDaysUsed, 2);
  assert.equal(thawed.item.safety.daysLeft, 0, '2 used of 2: usable today only');
  assert.equal(FoodSafety.pantryFridgeSafety(stored(b, 'c'), TODAY).daysLeft, 0);
});

test('MF-1: a chat-thawed lot in the fridge - the correction is asked and the answer can expire it (reads expired)', async () => {
  const b = bridge(seed(lot('c', 'Chicken Breast', { storage: 'freezer', purchaseDate: DAY(-1), fridgeDaysUsed: 0, frozenOn: DAY(-1) })));
  ok(await b.call('update_pantry_item', THAW('c')), 'thaw');
  assert.equal(stored(b, 'c').historyPurchaseDate, DAY(-1));
  const why = await updateRefused(b, { ingredientId: 'c', boughtDate: DAY(-6) }, 'needs_storage_history');
  assert.match(why, /from 0 to 6\)/);
  ok(await b.call('update_pantry_item', { ingredientId: 'c', boughtDate: DAY(-6), fridgeDaysBeforeFreeze: 3 }));
  assert.equal(stored(b, 'c').fridgeDaysUsed, 3);
  const read = await safetyOf(b, 'c');
  assert.equal(read.status, 'expired');
  assert.equal(read.usable, false);
  assert.equal(FoodSafety.pantryLotAvailable(stored(b, 'c'), TODAY), false);
  // The correction cannot be undone (it would move the bought date later and drop the days).
  const undo = await b.raw('undo_request', { requestId: [...b.fake.requests.keys()].pop(), undoRequestId: nextId('undo'), expectedRevision: b.fake.store.fields.version });
  assert.equal(undo.result.isError, true, text(undo));
  assert.equal(stored(b, 'c').fridgeDaysUsed, 3);
});

test('MF-1: refusals - a correction with a move, an unasked answer, and the answer with a thaw or alone', async () => {
  const history = lot('c', 'Chicken Breast', { storage: 'fridge', purchaseDate: DAY(-1), fridgeDaysUsed: 0, fridgeSince: TODAY, thawMethod: 'fridge' });
  const b = bridge(seed(history, lot('plain', 'Pork Chop', { shelfLifeDays: 3, purchaseDate: DAY(-1) }), lot('appfrozen', 'Tilapia', { storage: 'freezer', purchaseDate: DAY(-1) })));
  await updateRefused(b, { ingredientId: 'c', storage: 'freezer', boughtDate: DAY(-3) }, 'bought_date_with_move');
  await updateRefused(b, { ingredientId: 'c', storage: 'freezer', boughtDate: DAY(-3), fridgeDaysBeforeFreeze: 0 }, 'bought_date_with_move');
  // No recorded fridge days: no question (the purchase-date clock already reads the earlier day), and an
  // answer is refused rather than stored.
  await updateRefused(b, { ingredientId: 'plain', boughtDate: DAY(-2), fridgeDaysBeforeFreeze: 0 }, /^fridgeDaysBeforeFreeze goes with a bought-date correction only when chat asked/);
  ok(await b.call('update_pantry_item', { ingredientId: 'plain', boughtDate: DAY(-2) }));
  assert.equal('fridgeDaysUsed' in stored(b, 'plain'), false);
  // A lot frozen in the app (no history): no question at the correction; its thaw asks from the new bought day.
  ok(await b.call('update_pantry_item', { ingredientId: 'appfrozen', boughtDate: DAY(-3) }));
  const thawWhy = await updateRefused(b, THAW('appfrozen'), 'needs_storage_history');
  assert.match(thawWhy, /from 0 to 4 between 2026-11-24 and the thaw day 2026-11-27/);
  // The answer with a thaw is the thaw's own (bought_date_not_thaw with a bought date).
  await updateRefused(b, { ingredientId: 'c', storage: 'fridge', boughtDate: DAY(-3), fridgeDaysBeforeFreeze: 0 }, /fridgeDaysBeforeFreeze|bought_date_not_thaw/);
  // A later bought date is still refused.
  await updateRefused(b, { ingredientId: 'c', boughtDate: TODAY }, 'later_bought_date');
});

// ── App route ──────────────────────────────────────────────────────────────────────────────

test('MF-1 app route: the app moves a chat-frozen lot\'s bought date earlier - the chat thaw asks for those days first, by a correction', async () => {
  const b = bridge(seed(lot('c', 'Chicken Breast', { storage: 'fridge', purchaseDate: TODAY })));
  ok(await b.call('update_pantry_item', { ingredientId: 'c', storage: 'freezer' }), 'freeze');
  assert.equal(stored(b, 'c').historyPurchaseDate, TODAY);
  appEdit(b, 'c', (p) => { p.purchaseDate = DAY(-6); });
  b.setDay(1);
  // Asked whatever is sent with the thaw (the answer belongs to a separate correction).
  for (const extra of [{}, { fridgeDaysBeforeFreeze: 0 }]) {
    const why = await updateRefused(b, Object.assign(THAW('c'), extra), 'needs_storage_history', JSON.stringify(extra));
    assert.match(why, /its bought date was changed to 2026-11-21 in the app since, so the fridge days between those days were never counted/);
    assert.match(why, /between 2026-11-21 and 2026-11-27 \(0 if it was in the freezer all that time; .* from 0 to 7\)/);
    assert.match(why, /in a separate update_pantry_item call with boughtDate "2026-11-21" \(its bought date as it is now\) and no storage change, then send this move again/);
  }
  // In the freezer the read stays quality-only meanwhile; the same lot moved out in the app reads the
  // uncounted days as fridge days (expired).
  const outInApp = Object.assign({}, stored(b, 'c'), { storage: 'fridge' });
  assert.equal(FoodSafety.pantryDateSignal(outInApp, DAY(1)).kind, 'expired');
  // The correction (the current bought date) answers it: 2 fridge days, added; the history counts from 2026-11-21.
  await updateRefused(b, { ingredientId: 'c', boughtDate: DAY(-6) }, 'needs_storage_history', 'no answer');
  ok(await b.call('update_pantry_item', { ingredientId: 'c', boughtDate: DAY(-6), fridgeDaysBeforeFreeze: 2 }), 'answered');
  assert.equal(stored(b, 'c').fridgeDaysUsed, 2);
  assert.equal(stored(b, 'c').historyPurchaseDate, DAY(-6));
  assert.equal(historyCurrent(stored(b, 'c')), false, 'the app edit is still unaccounted for: stays stale');
  // Then the thaw asks its own question (the app touched the lot since the freeze): it never left.
  await updateRefused(b, THAW('c'), /^needs_storage_history: .*since it was frozen on 2026-11-27/);
  const thawed = ok(await b.call('update_pantry_item', Object.assign(THAW('c'), { fridgeDaysBeforeFreeze: 0 })), 'thaw');
  assert.equal(stored(b, 'c').fridgeDaysUsed, 2);
  assert.equal(thawed.item.safety.daysLeft, 0);
  assert.equal(FoodSafety.pantryFridgeSafety(stored(b, 'c'), DAY(1)).daysLeft, 0, 'app and chat read the same');
});

test('MF-1 app route: the app moves a chat-thawed lot\'s bought date earlier - it reads the days as fridge days; a chat freeze asks first', async () => {
  const b = bridge(seed(lot('c', 'Pork Chop', { shelfLifeDays: 3, storage: 'freezer', purchaseDate: DAY(-1), fridgeDaysUsed: 0, frozenOn: DAY(-1) })));
  ok(await b.call('update_pantry_item', THAW('c')), 'thaw');
  assert.equal((await safetyOf(b, 'c')).daysLeft, 3);
  appEdit(b, 'c', (p) => { p.purchaseDate = DAY(-3); });
  const read = await safetyOf(b, 'c');
  assert.equal(read.daysLeft, 0, 'max(0 + 2 uncounted + 0, the purchase-date clock 3) = 3 used of 3');
  assert.equal(FoodSafety.pantryFridgeSafety(stored(b, 'c'), TODAY).daysLeft, 0);
  const why = await updateRefused(b, { ingredientId: 'c', storage: 'freezer' }, 'needs_storage_history');
  assert.match(why, /The freeze is not recorded until they are/);
  ok(await b.call('update_pantry_item', { ingredientId: 'c', boughtDate: DAY(-3), fridgeDaysBeforeFreeze: 0 }), 'answered: frozen all that time');
  assert.equal((await safetyOf(b, 'c')).daysLeft, 3, 'the answer replaces the assumption: 0 + 0 since the thaw');
});

test('MF-1 app route: the app moves the bought date later, then back - nothing uncounted until it is earlier than the counted-from day', async () => {
  const record = lot('c', 'Chicken Breast', { storage: 'freezer', purchaseDate: DAY(-2), fridgeDaysUsed: 1, frozenOn: DAY(-1), historyPurchaseDate: DAY(-2) });
  const b = bridge(seed(record));
  appEdit(b, 'c', (p) => { p.purchaseDate = DAY(-1); });
  assert.equal(FoodSafety.historyUncountedDays(stored(b, 'c')), 0);
  appEdit(b, 'c', (p) => { p.purchaseDate = DAY(-2); });
  assert.equal(FoodSafety.historyUncountedDays(stored(b, 'c')), 0);
  await updateRefused(b, THAW('c'), /^needs_storage_history: .*since it was frozen on/, 'only the touched-freeze question');
});

// ── Review 4 should-fixes ──────────────────────────────────────────────────────────────────────

function undoLast(b) {
  return b.raw('undo_request', { requestId: [...b.fake.requests.keys()].pop(), undoRequestId: nextId('undo'), expectedRevision: b.fake.store.fields.version });
}

test('review 4 should-fix 1: an undo never lowers a recorded count - the answering correction of an app-moved bought date', async () => {
  // Repro: added to the freezer from chat bought today; the app moves the bought date to yesterday; the
  // next day chat answers the correction with 2 fridge days. Undoing it would put fridgeDaysUsed back to 0.
  const b = bridge();
  const id = ok(await b.call('add_pantry_item', { name: 'Chicken Breast', quantity: 1, unit: 'kg', storage: 'freezer', boughtDate: TODAY }), 'add').item.ingredientId;
  appEdit(b, id, (p) => { p.purchaseDate = DAY(-1); });
  b.setDay(1);
  ok(await b.call('update_pantry_item', { ingredientId: id, boughtDate: DAY(-1), fridgeDaysBeforeFreeze: 2 }), 'answered');
  assert.equal(stored(b, id).fridgeDaysUsed, 2);
  const before = b.snapshot();
  const undo = await undoLast(b);
  assert.equal(undo.result.isError, true, 'refused: ' + text(undo));
  assert.match(text(undo), /^unsafe_restore: .*has 2 fridge days recorded, and the undo would lower that to 0 \(a recorded count of fridge days is never lowered\)/);
  assert.equal(b.snapshot(), before, 'nothing written');
  assert.equal(stored(b, id).fridgeDaysUsed, 2);

  // An answer that does not raise the count (0: in the freezer all that time) can be undone: the restored
  // copy reads the assumption again (stricter) and chat asks again before its next move.
  const c = bridge();
  const cid = ok(await c.call('add_pantry_item', { name: 'Chicken Breast', quantity: 1, unit: 'kg', storage: 'freezer', boughtDate: TODAY }), 'add').item.ingredientId;
  appEdit(c, cid, (p) => { p.purchaseDate = DAY(-1); });
  c.setDay(1);
  ok(await c.call('update_pantry_item', { ingredientId: cid, boughtDate: DAY(-1), fridgeDaysBeforeFreeze: 0 }), 'answered 0');
  ok(await undoLast(c), 'undo of a correction that raised nothing');
  assert.equal(stored(c, cid).fridgeDaysUsed, 0);
  assert.equal(stored(c, cid).historyPurchaseDate, TODAY);
  assert.equal(FoodSafety.historyUncountedDays(stored(c, cid)), 1);
  await updateRefused(c, THAW(cid), 'needs_storage_history', 'asked again');
});

test('review 4 should-fix 2: historyPurchaseDate never moves later - bought D-2, app moves it to D0, chat thaw, app moves it back', async () => {
  const b = bridge();
  const id = ok(await b.call('add_pantry_item', { name: 'Pork Chop', quantity: 1, unit: 'kg', storage: 'freezer', boughtDate: DAY(-2), fridgeDaysBeforeFreeze: 1 }), 'add').item.ingredientId;
  assert.equal(stored(b, id).historyPurchaseDate, DAY(-2));
  assert.equal(stored(b, id).fridgeDaysUsed, 1);
  appEdit(b, id, (p) => { p.purchaseDate = TODAY; });
  // The app edit made the freeze stale: the thaw asks whether it left the freezer (it did not).
  ok(await b.call('update_pantry_item', Object.assign(THAW(id), { fridgeDaysBeforeFreeze: 0 })), 'thaw');
  const thawed = stored(b, id);
  assert.equal(thawed.fridgeDaysUsed, 1);
  assert.equal(thawed.purchaseDate, TODAY);
  assert.equal(thawed.historyPurchaseDate, DAY(-2), 'kept: the recorded day was counted from D-2, not the later D0');
  // The app moves the bought date back to D-2: nothing is uncounted (those days were counted), so the
  // read is the history's own and a chat freeze is not asked about them again. (Had the thaw moved
  // historyPurchaseDate to D0, the freeze would be refused for 2 "uncounted" days already counted.)
  appEdit(b, id, (p) => { p.purchaseDate = DAY(-2); });
  assert.equal(FoodSafety.historyUncountedDays(stored(b, id)), 0);
  const read = await safetyOf(b, id);
  assert.doesNotMatch(read.label, /earlier than its storage history counts from/);
  assert.equal(read.daysLeft, FoodSafety.pantryFridgeSafety(stored(b, id), TODAY).daysLeft);
  ok(await b.call('update_pantry_item', { ingredientId: id, storage: 'freezer' }), 'refreeze: not asked about counted days');
  assert.equal(stored(b, id).fridgeDaysUsed, 2, '1 recorded + the same-day thawed stint (at least 1); D-2..D0 not counted twice');
  assert.equal(stored(b, id).historyPurchaseDate, DAY(-2));

  // Direct: kept only when the prior copy had recorded days and its day is earlier.
  const now = '2026-11-27T00:00:00.000Z';
  const keep = stampHistoryWrite({ purchaseDate: TODAY }, now, { fridgeDaysUsed: 1, historyPurchaseDate: DAY(-2), purchaseDate: TODAY });
  assert.equal(keep.historyPurchaseDate, DAY(-2));
  const later = stampHistoryWrite({ purchaseDate: DAY(-3) }, now, { fridgeDaysUsed: 1, historyPurchaseDate: DAY(-2), purchaseDate: DAY(-3) });
  assert.equal(later.historyPurchaseDate, DAY(-3), 'the earlier of the two');
  const noDays = stampHistoryWrite({ purchaseDate: TODAY }, now, { historyPurchaseDate: DAY(-5), purchaseDate: TODAY });
  assert.equal(noDays.historyPurchaseDate, TODAY, 'no recorded days before: a leftover day is not trusted');
  const added = stampHistoryWrite({ purchaseDate: TODAY, historyPurchaseDate: DAY(-5) }, now);
  assert.equal(added.historyPurchaseDate, TODAY, 'no prior copy (a lot added into the freezer)');
});

test('review 4 should-fix 3: the read label says when uncounted days make it stricter', async () => {
  const b = bridge(seed(lot('c', 'Pork Chop', { shelfLifeDays: 3, storage: 'freezer', purchaseDate: DAY(-1), fridgeDaysUsed: 0, frozenOn: DAY(-1) })));
  ok(await b.call('update_pantry_item', THAW('c')), 'thaw');
  assert.doesNotMatch((await safetyOf(b, 'c')).label, /storage history counts from/);
  appEdit(b, 'c', (p) => { p.purchaseDate = DAY(-3); });
  assert.match((await safetyOf(b, 'c')).label,
    /; its bought date was moved 2 days earlier than its storage history counts from, and those days are counted as fridge days until the user says how many were\)$/);
  ok(await b.call('update_pantry_item', { ingredientId: 'c', boughtDate: DAY(-3), fridgeDaysBeforeFreeze: 0 }), 'answered');
  assert.doesNotMatch((await safetyOf(b, 'c')).label, /storage history counts from/, 'answered: no assumption left');
});

// ── Class-level property test (seeded) ─────────────────────────────────────────────────────────

function mulberry32(seedValue) {
  let a = seedValue >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const LOTS = [
  { name: 'Chicken Breast', limit: 2 },
  { name: 'Tilapia', limit: 2 },
  { name: 'Pork Chop', limit: 3 },
  { name: 'Ham', limit: 3 }
];
const SEQUENCES = 6_000;

// The physical truth: the lot was bought on trueBought and spent fridge stints [from, to] (day numbers
// relative to TODAY; `to` null while open), each tagged with the move that began it (`event`, a running
// count). The user may first tell a later bought date than the truth (a mistake) and correct it later,
// in chat or in the app, earlier or later. The bridge is accountable for the fridge days on or after
// the earliest bought date it has been told (`told`), except that a later date set in the app retracts
// the days before it that the history never counted (from historyPurchaseDate on, they stay counted). Every question is answered truthfully: the
// calendar days of the window the lot was in the fridge at some point (a day partly in the fridge
// counts whole), within the stated range.
// Invariants, at every step and a few days on:
//   - in the fridge, a usable read never has more days left than the limit minus the true calendar
//     fridge days since `told` (so never usable past them);
//   - in the freezer, while chat's history is current (historyAt = updatedAt and no bought date before
//     historyPurchaseDate), fridgeDaysUsed >= the true closed fridge days, and a usable read means they
//     are within the limit;
//   - a chat thaw records at least the true closed fridge days since `told`;
//   - the bridge read equals the shared read; a later bought date from chat is refused (later_bought_date).
// Out of scope (their own tests): undo, quick thaws, the counter and the save-merge exception. A later
// bought date in the app is taken only on a lot with recorded fridge days (without them the app's own
// date is all either side has, as in the main property test).
test('property: ' + SEQUENCES + ' seeded sequences with earlier and later bought-date corrections in chat and in the app - never usable past the true fridge days, bridge = shared', () => {
  const rand = mulberry32(0xB0A6D7);
  const int = (lo, hi) => lo + Math.floor(rand() * (hi - lo + 1));
  const pick = (list) => list[Math.floor(rand() * list.length)];
  const counts = { sequences: 0, chat: { earlier: 0, later: 0, asked: 0, noHistory: 0 }, app: { earlier: 0, later: 0 }, spanAsked: { thaw: 0, freeze: 0 },
    freezes: 0, thaws: 0, appMoves: 0, usableReads: 0, expiredReads: 0, unsafeBeforeFreeze: 0, uncountedReads: 0, refusals: {}, otherQuestions: 0 };
  let nowMs = CLOCK_MS;
  const refuse = (code) => { counts.refusals[code] = (counts.refusals[code] || 0) + 1; };
  const codeOf = (error) => String(error && error.message).split(':')[0];
  const dn = (value) => FoodSafety.stockCalendarDay(value) - FoodSafety.stockCalendarDay(TODAY);

  for (let s = 0; s < SEQUENCES; s += 1) {
    const spec = LOTS[s % LOTS.length];
    const label = '#' + s + ' ' + spec.name;
    const trueBought = -int(0, 6);
    const stints = [];
    let event = 0;
    let physical;
    // Before it was recorded: in the fridge from the day it was bought, then maybe frozen.
    if (rand() < 0.5) {
      const frozeOn = int(trueBought, 0);
      stints.push({ from: trueBought, to: frozeOn, event });
      physical = 'freezer';
    } else {
      stints.push({ from: trueBought, to: null, event });
      physical = 'fridge';
    }
    event += 1;
    // The bought date first told: often later than the truth (bought "today").
    let told = rand() < 0.5 ? 0 : int(trueBought, 0);
    let today = 0;
    // Calendar fridge days of [lo, hi) (open stints end at `today`).
    const calendar = (lo, hi) => stints.reduce((sum, st) => sum + Math.max(0, Math.min(st.to == null ? today : st.to, hi) - Math.max(st.from, lo)), 0);
    // Days d in [lo, hi] the lot was in the fridge at some point, counting only stints begun at or after `fromEvent`.
    const touched = (lo, hi, fromEvent = 0) => {
      let n = 0;
      for (let d = lo; d <= hi; d += 1) {
        if (stints.some((st) => st.event >= fromEvent && st.from <= d && d <= (st.to == null ? today : st.to))) n += 1;
      }
      return n;
    };
    const args = { name: spec.name, storage: physical, boughtDate: DAY(told), quantity: 1, unit: 'kg' };
    if (physical === 'freezer' && told < 0) args.fridgeDaysBeforeFreeze = touched(told, 0);
    let record;
    try {
      record = pantryItems.addPantryItem([], {}, args, { today: TODAY, nowMs, random: rand }).record;
    } catch (error) {
      assert.equal(codeOf(error), 'past_safety_limit', label + ': ' + error.message);
      refuse('add:' + codeOf(error));
      continue;
    }
    let chatFreezeEvent = physical === 'freezer' ? event - 1 : null;
    let chatThawEvent = null;

    const apply = (callArgs) => pantryItems.updatePantryItem([record], {}, callArgs, { today: DAY(today), nowMs });
    const check = (d) => {
      const day = DAY(d);
      const read = pantryItems.readBackItem(record, day).safety;
      const signal = FoodSafety.pantryDateSignal(record, day);
      const where = label + ' day ' + d + ' ' + JSON.stringify({ told, trueBought, stints, record, read });
      assert.equal(signal.kind === 'expired', read.status === 'expired', where + ': bridge = shared (expired)');
      assert.equal(FoodSafety.pantryLotAvailable(record, day) && signal.kind !== 'expired', read.usable, where + ': bridge = shared (usable)');
      if (read.usable) counts.usableReads += 1; else counts.expiredReads += 1;
      if (read.reason === 'unsafe-before-freeze') counts.unsafeBeforeFreeze += 1;
      if (FoodSafety.historyUncountedDays(record) > 0) counts.uncountedReads += 1;
      // The true calendar fridge days since `told`, up to day d (an open stint runs to d).
      const saved = today;
      today = d;
      const truth = calendar(told, d);
      today = saved;
      if (record.storage === 'fridge' && read.usable) {
        assert.ok(truth <= spec.limit, where + ': usable with ' + truth + ' true fridge days');
        if (read.daysLeft != null) assert.ok(read.daysLeft <= spec.limit - truth, where + ': ' + read.daysLeft + ' days left with ' + truth + ' true fridge days');
      }
      if (record.storage === 'freezer' && historyCurrent(record) && FoodSafety.historyUncountedDays(record) === 0 && Number.isSafeInteger(record.fridgeDaysUsed)) {
        assert.ok(record.fridgeDaysUsed >= truth, where + ': recorded ' + record.fridgeDaysUsed + ' < true ' + truth);
        if (read.usable) assert.ok(truth <= spec.limit, where + ': usable in the freezer past the limit');
      }
    };
    // A bought-date correction from chat: asked when it adds uncounted days; answered truthfully.
    const chatCorrect = (n) => {
      const callArgs = { ingredientId: record.id, boughtDate: DAY(n) };
      for (let attempt = 0; attempt < 2; attempt += 1) {
        try {
          return apply(callArgs);
        } catch (error) {
          const code = codeOf(error);
          if (code === 'needs_storage_history' && callArgs.fridgeDaysBeforeFreeze === undefined) {
            const m = /between (\d{4}-\d{2}-\d{2}) and (\d{4}-\d{2}-\d{2}) \(0 if it was in the freezer all that time; a day partly in the fridge counts as a whole day, so from 0 to (\d+)\)/.exec(error.message);
            assert.ok(m, label + ': ' + error.message);
            assert.equal(m[1], DAY(n), label + ': the span starts at the new bought date');
            const lo = dn(m[1]);
            const hi = dn(m[2]);
            assert.equal(Number(m[3]), hi - lo + 1, label + ': range 0 .. span + 1');
            callArgs.fridgeDaysBeforeFreeze = touched(lo, hi);
            counts.chat.asked += 1;
            continue;
          }
          throw error;
        }
      }
      throw new Error('unreachable');
    };
    // A freeze or thaw that may first ask for the uncounted days (answered by a chat correction to the
    // current bought date), then its own question (answered from the window it names).
    const move = (callArgs, kind) => {
      for (let attempt = 0; attempt < 4; attempt += 1) {
        try {
          return apply(callArgs);
        } catch (error) {
          const code = codeOf(error);
          if (code !== 'needs_storage_history') throw error;
          if (/its bought date was changed to .* in the app since/.test(error.message)) {
            assert.equal(callArgs.fridgeDaysBeforeFreeze, undefined, label + ': the span is asked before the move\'s own question');
            counts.spanAsked[kind] += 1;
            record = chatCorrect(dn(record.purchaseDate)).record;
            continue;
          }
          assert.equal(callArgs.fridgeDaysBeforeFreeze, undefined, label + ': asked twice: ' + error.message);
          counts.otherQuestions += 1;
          const day = /(?:since it was (?:frozen|thawed) on|after it was thawed on|between) (\d{4}-\d{2}-\d{2})/.exec(error.message);
          assert.ok(day, label + ': ' + error.message);
          const lo = dn(day[1]);
          let fromEvent = 0;
          if (/since it was frozen on/.test(error.message)) fromEvent = chatFreezeEvent + 1;
          else if (/since it was thawed on|after it was thawed on/.test(error.message)) fromEvent = chatThawEvent;
          callArgs.fridgeDaysBeforeFreeze = touched(lo, today, fromEvent);
        }
      }
      throw new Error('unreachable');
    };

    check(today);
    const steps = int(2, 9);
    for (let step = 0; step < steps; step += 1) {
      today += rand() < 0.35 ? 0 : int(1, 4);
      nowMs += 1000;
      check(today);
      const action = rand();
      if (action < 0.22) {
        // ── A bought-date correction from chat ──
        const purchase = dn(record.purchaseDate);
        if (rand() < 0.75) {
          const n = int(Math.min(trueBought, purchase) - 1, purchase);
          if (!Number.isSafeInteger(record.fridgeDaysUsed)) counts.chat.noHistory += 1;
          try {
            record = chatCorrect(n).record;
            told = Math.min(told, n);
            counts.chat.earlier += 1;
          } catch (error) {
            // Only a correction the shared rules read as expired in the fridge is refused this way.
            assert.ok(['past_safety_limit', 'unsafe_edit'].includes(codeOf(error)), label + ': ' + error.message);
            refuse('correct:' + codeOf(error));
          }
        } else if (purchase < today) {
          assert.throws(() => apply({ ingredientId: record.id, boughtDate: DAY(int(purchase + 1, today)) }), (error) => codeOf(error) === 'later_bought_date');
          counts.chat.later += 1;
        }
      } else if (action < 0.40) {
        // ── A bought-date edit in the app (no history written; a new updatedAt) ──
        const purchase = dn(record.purchaseDate);
        let n;
        if (rand() < 0.7) {
          n = int(Math.min(trueBought, purchase) - 1, purchase - 1);
          told = Math.min(told, n);
          counts.app.earlier += 1;
        } else {
          if (!Number.isSafeInteger(record.fridgeDaysUsed) || purchase >= today) continue;
          n = int(purchase + 1, Math.min(today, purchase + 3));
          // A later date retracts the days before it that the history never counted: the bridge is
          // accountable from the new date, or from the day its history counts from if that is earlier.
          told = Math.max(told, Math.min(n, dn(record.historyPurchaseDate)));
          counts.app.later += 1;
        }
        record = Object.assign({}, record, { purchaseDate: DAY(n), updatedAt: new Date(nowMs + 7).toISOString() });
      } else if (action < 0.55) {
        // ── The app moves the lot (storage only; a new updatedAt) ──
        if (physical === 'fridge') {
          stints[stints.length - 1].to = today;
          physical = 'freezer';
        } else {
          stints.push({ from: today, to: null, event });
          physical = 'fridge';
        }
        event += 1;
        record = Object.assign({}, record, { storage: physical, updatedAt: new Date(nowMs + 9).toISOString() });
        counts.appMoves += 1;
      } else if (physical === 'fridge') {
        // ── Chat freeze ──
        try {
          record = move({ ingredientId: record.id, storage: 'freezer' }, 'freeze').record;
        } catch (error) {
          assert.ok(['expired_cannot_freeze', 'not_usable', 'past_safety_limit'].includes(codeOf(error)), label + ': ' + error.message);
          refuse('freeze:' + codeOf(error));
          continue;
        }
        stints[stints.length - 1].to = today;
        physical = 'freezer';
        chatFreezeEvent = event;
        event += 1;
        counts.freezes += 1;
        assert.ok(record.fridgeDaysUsed >= calendar(told, today), label + ': a freeze records every true fridge day ' + JSON.stringify({ today, told, trueBought, stints, record }));
      } else {
        // ── Chat thaw (in the fridge) ──
        let result;
        try {
          result = move({ ingredientId: record.id, storage: 'fridge', thawMethod: 'fridge', thawedToday: true }, 'thaw');
        } catch (error) {
          assert.ok(['past_safety_limit'].includes(codeOf(error)), label + ': ' + error.message);
          refuse('thaw:' + codeOf(error));
          continue;
        }
        record = result.record;
        stints.push({ from: today, to: null, event });
        physical = 'fridge';
        chatThawEvent = event;
        event += 1;
        counts.thaws += 1;
        assert.ok(record.fridgeDaysUsed >= calendar(told, today), label + ': a thaw records every true fridge day before it ' + JSON.stringify({ today, told, trueBought, stints, record }));
      }
      assert.equal(record.storage, physical, label + ': the record follows the lot');
      check(today);
    }
    // A few days on, without any move.
    for (const later of [1, 2, 5]) check(today + later);
    counts.sequences += 1;
  }
  console.log('bought-date property counts ' + JSON.stringify(counts));
  assert.equal(counts.sequences + (counts.refusals['add:past_safety_limit'] || 0), SEQUENCES);
  assert.ok(counts.sequences > 5000, JSON.stringify(counts));
  assert.ok(counts.chat.earlier > 1000 && counts.chat.asked > 300 && counts.chat.later > 200 && counts.chat.noHistory > 100, JSON.stringify(counts));
  assert.ok(counts.app.earlier > 1000 && counts.app.later > 100, JSON.stringify(counts));
  assert.ok(counts.spanAsked.thaw > 100 && counts.spanAsked.freeze > 50, JSON.stringify(counts));
  assert.ok(counts.freezes > 1000 && counts.thaws > 1000 && counts.appMoves > 1000, JSON.stringify(counts));
  assert.ok(counts.usableReads > 5000 && counts.expiredReads > 5000 && counts.unsafeBeforeFreeze > 100 && counts.uncountedReads > 300, JSON.stringify(counts));
});
