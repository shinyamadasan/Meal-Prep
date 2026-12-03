// TASK-100 (PROP-041 P2-4, D2, D-094 item 6): convert raw stock into a prepared-raw lot, and cook
// with deduction, in ONE write. Class-level tests (D-094 item 7): every D-093 food type x storage,
// the produced lot is never looser than any input; an expired input is always refused; every refusal
// writes nothing and leaves the requestId unspent; undo restores every consumed lot with its history.
import test from 'node:test';
import assert from 'node:assert/strict';
import { routeRequest } from '../src/index.js';
import { MCP_ISSUER, MCP_RESOURCE, MCP_SCOPE, MCP_WRITE_SCOPE } from '../src/mcpAuth.js';
import * as convert from '../src/operations/convert.js';
import * as pantryItems from '../src/operations/pantryItems.js';
import { listInventoryWithSafety } from '../src/operations/inventory.js';
import { fridgeClock, readFridgeLimit } from '../src/operations/nameSafety.js';
import { historyCurrent } from '../src/operations/historyStamp.js';
import { testEnv } from './support/fixtures.js';
import { createFakeFirestore, simulateAppWrite } from './support/fakeFirestore.js';
import '../../../shared/foodSafety.js';

const FoodSafety = globalThis.MealPrepFoodSafety;
const NOW = 1_800_000_000;
// 03:04 UTC = 11:04 in Asia/Manila: the household day is 2026-11-27.
const CLOCK_MS = Date.parse('2026-11-27T03:04:05.678Z');
const DAY_MS = 24 * 60 * 60 * 1000;
const TODAY = '2026-11-27';
const OWNER = 'test-owner-subject';
const DAY = (n) => new Date(Date.parse(TODAY + 'T00:00:00Z') + n * DAY_MS).toISOString().slice(0, 10);
const STAMP = '2026-11-20T00:00:00.000Z';
const HISTORY_FIELDS = ['fridgeDaysUsed', 'fridgeSince', 'frozenOn', 'thawMethod'];
const SAFETY_DAYS = { 'raw-meat': 3, 'raw-poultry': 2, 'raw-seafood': 2, 'cured-meat': 3, cooked: 4 };

function lot(id, name, extra = {}) {
  const record = Object.assign({ id, name, quantity: 1, unit: 'kg', category: 'Protein', staple: false, storage: 'fridge', purchaseDate: TODAY,
    shelfLifeDays: 2, updatedAt: STAMP }, extra);
  if (HISTORY_FIELDS.some((key) => key in extra) && !('historyAt' in extra)) record.historyAt = record.updatedAt;
  return record;
}

const CHICKEN = lot('chicken', 'Chicken Breast', { quantity: 1000, unit: 'g', purchaseDate: DAY(-1) });
const GARLIC = lot('garlic', 'Garlic', { quantity: 10, unit: 'pcs', category: 'Vegetable', storage: 'counter', shelfLifeDays: 30, purchaseDate: DAY(-5) });
const SOY = lot('soy', 'Soy Sauce', { quantity: 500, unit: 'ml', category: 'Pantry', storage: 'counter', shelfLifeDays: 365, purchaseDate: DAY(-20) });

function seed(...pantry) {
  return { version: 5, pantry: pantry.map((p) => structuredClone(p)), cookedMeals: [], mealConsumptions: [], deletions: { pantry: {}, cookedMeals: {} } };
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
function nextId(prefix = 'convert') {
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
async function refusedCall(b, tool, args, code, label = '') {
  const requestId = nextId('refused');
  const before = b.snapshot();
  const commits = b.commits();
  const message = await b.raw(tool, Object.assign({ requestId, expectedRevision: b.fake.store.fields.version }, args));
  assert.equal(message.result.isError, true, label + ' expected ' + code + ': ' + JSON.stringify(message.result.structuredContent || text(message)));
  assert.match(text(message), code instanceof RegExp ? code : new RegExp('^' + code + ': '), label + ': ' + text(message));
  assert.equal(b.commits(), commits, label + ' ' + code + ': no commit');
  assert.equal(b.snapshot(), before, label + ' ' + code + ': nothing written');
  assert.equal(b.fake.requests.has(requestId), false, label + ' ' + code + ': requestId unspent');
  return text(message);
}

const convertRefused = (b, args, code, label) => refusedCall(b, 'convert_stock', args, code, label);

function stored(b, id) {
  return b.fake.store.fields.pantry.find((p) => String(p.id) === id);
}

function storedByName(b, name) {
  return b.fake.store.fields.pantry.find((p) => p.name === name);
}

const MARINADE = { name: 'Marinated chicken', foodType: 'raw-poultry', storage: 'fridge', prepared: true, quantity: 1, unit: 'kg' };
const line = (ingredientId, quantity, expectedUnit) => ({ ingredientId, quantity, expectedUnit });

test('convert_stock: every input use-by survives in fridge and freezer, including future reads and atomic undo', async () => {
  for (const storage of ['fridge', 'freezer']) {
    // The earliest hard date is deliberately on the second line; best-before is earlier still.
    const inputs = [
      lot('later', 'Spinach', { category: 'Vegetable', shelfLifeDays: 5, expiryDate: DAY(3), dateMode: 'expiry' }),
      lot('earliest', 'Spinach', { category: 'Vegetable', shelfLifeDays: 5, expiryDate: DAY(1), dateMode: 'expiry' }),
      lot('quality', 'Spinach', { category: 'Vegetable', shelfLifeDays: 5, expiryDate: TODAY, dateMode: 'expiry', printedDateKind: 'best-before' })
    ];
    const b = bridge(seed(...inputs));
    const requestId = nextId('useby');
    const r = ok(await b.call('convert_stock', { requestId,
      consume: inputs.map((p) => line(p.id, 1, 'kg')),
      produce: { name: 'Chopped greens', foodType: 'produce', storage, prepared: true, quantity: 3, unit: 'kg' } }));
    assert.equal(b.commits(), 1);
    const made = stored(b, r.produced.item.ingredientId);
    assert.equal(made.dateMode, 'expiry', storage);
    assert.equal(made.expiryDate, DAY(1), storage + ': earliest hard date across all inputs');
    assert.notEqual(made.printedDateKind, 'best-before');
    assert.equal(r.produced.item.expiryDate, DAY(1), 'readback exposes inherited use-by');
    for (const d of [0, 1, 2, 4]) {
      b.setDay(d);
      const read = ok(await b.raw('get_inventory', {})).items.find((p) => p.ingredientId === made.id).safety;
      assert.equal(read.usable, d <= 1, storage + ' D+' + d);
      if (d > 1) assert.equal(read.status, 'expired', storage + ' D+' + d);
    }
    // An edit to one member prevents any part of the conversion from being undone.
    b.setDay(0);
    const originalName = made.name;
    made.name = 'Changed greens';
    await refusedCall(b, 'undo_request', { requestId, undoRequestId: nextId('undo') }, 'changed_since');
    made.name = originalName;
    ok(await b.call('undo_request', { requestId, undoRequestId: nextId('undo') }));
    assert.equal(stored(b, made.id), undefined);
    for (const input of inputs) {
      const restored = Object.assign({}, stored(b, input.id));
      restored.updatedAt = input.updatedAt;
      assert.deepEqual(restored, input, storage + ': undo restores printed-date fields exactly');
    }
  }
});

test('convert_stock: best-before alone is never promoted to a hard use-by', async () => {
  const input = lot('quality', 'Spinach', { category: 'Vegetable', shelfLifeDays: 5,
    expiryDate: DAY(1), dateMode: 'expiry', printedDateKind: 'best-before' });
  for (const storage of ['fridge', 'freezer']) {
    const b = bridge(seed(input));
    const r = ok(await b.call('convert_stock', { consume: [line(input.id, 1, 'kg')],
      produce: { name: 'Chopped greens', foodType: 'produce', storage, prepared: true } }));
    const made = stored(b, r.produced.item.ingredientId);
    assert.ok(made.dateMode !== 'expiry' || made.printedDateKind === 'best-before');
    assert.notEqual(listInventoryWithSafety([made], DAY(2))[0].safety.status, 'expired');
  }
});

test('convert_stock: chicken use-by remains hard alongside the raw clock and a later freeze', async () => {
  for (const storage of ['fridge', 'freezer']) {
    const input = lot('chicken', 'Chicken Breast', { expiryDate: TODAY, dateMode: 'expiry' });
    const b = bridge(seed(input));
    const r = ok(await b.call('convert_stock', { consume: [line(input.id, 1, 'kg')],
      produce: Object.assign({}, MARINADE, { storage }) }));
    const made = stored(b, r.produced.item.ingredientId);
    assert.equal(made.expiryDate, TODAY);
    assert.equal(made.fridgeDaysUsed, 0);
    if (storage === 'fridge') {
      ok(await b.call('update_pantry_item', { ingredientId: made.id, storage: 'freezer' }));
      assert.equal(stored(b, made.id).expiryDate, TODAY, 'a subsequent storage change keeps the inherited use-by');
      assert.equal(stored(b, made.id).dateMode, 'expiry');
    }
    b.setDay(1);
    const safety = ok(await b.raw('get_inventory', {})).items.find((p) => p.ingredientId === made.id).safety;
    assert.equal(safety.status, 'expired', storage + ': use-by ends before the raw fridge limit');
    assert.equal(safety.usable, false);
  }
});

// ── The basic conversion ─────────────────────────────────────────────────────────────────────

test('convert_stock: consumes each named line and adds one prepared lot in ONE commit; the lot carries the fridge days used', async () => {
  const b = bridge(seed(CHICKEN, GARLIC, SOY));
  const r = ok(await b.call('convert_stock', {
    consume: [line('chicken', 0.5, 'kg'), line('garlic', 3, 'pcs'), line('soy', 50, 'ml')],
    produce: MARINADE
  }), 'convert');
  assert.equal(b.commits(), 1, 'one commit');
  assert.equal(r.revision, 6);
  assert.deepEqual(r.consumed.map((c) => [c.ingredientId, c.quantityBefore, c.quantityAfter, c.removed]),
    [['chicken', 1000, 500, false], ['garlic', 10, 7, false], ['soy', 500, 450, false]]);
  assert.equal(r.consumed[0].used, 0.5);
  assert.equal(r.consumed[0].usedUnit, 'kg');
  assert.equal(r.consumed[0].unit, 'g');
  const made = storedByName(b, 'Marinated chicken');
  assert.ok(made, 'the produced lot is stored');
  assert.match(String(made.id), /^buy_/);
  assert.equal(made.purchaseDate, TODAY, 'bought date = the conversion day');
  assert.equal(made.foodType, 'raw-poultry');
  assert.equal(made.category, 'Protein');
  assert.equal(made.storage, 'fridge');
  // Chicken bought yesterday: 1 fridge day used; the new lot starts its fridge stint today with it.
  assert.equal(made.fridgeDaysUsed, 1);
  assert.equal(made.fridgeSince, TODAY);
  assert.equal(made.frozenOn, undefined);
  assert.equal(made.historyAt, made.updatedAt, 'history marker current');
  assert.equal(made.historyPurchaseDate, TODAY);
  assert.equal(Object.hasOwn(made, 'prepared'), false, 'prepared is not stored (no new pantry field)');
  assert.equal(r.produced.prepared, true);
  assert.equal(r.produced.carriedFrom, 'chicken');
  assert.equal(r.produced.item.ingredientId, String(made.id));
  assert.equal(r.produced.item.safety.daysLeft, 1, 'the same 1 day the chicken had left');
  assert.equal(r.produced.item.safety.usable, true);
  assert.deepEqual(r.produced.item.storageHistory, { fridgeDaysUsed: 1, fridgeSince: TODAY, frozenOn: null, thawMethod: null });
  assert.equal(stored(b, 'chicken').quantity, 500);
  assert.equal(stored(b, 'garlic').quantity, 7);
  // The request record holds the undo input: the three changed lots before, the new lot added.
  const record = b.fake.requestRecord([...b.fake.requests.keys()][0]);
  assert.equal(record.tool, 'convert_stock');
  assert.deepEqual(record.before.pantry.map((p) => p.id).sort(), ['chicken', 'garlic', 'soy']);
  assert.deepEqual(record.added.pantry.map((p) => p.id), [made.id]);
  // The bridge read agrees day by day with the chicken it was made from: last day D+1, expired D+2.
  for (const [d, status] of [[1, 'use-soon'], [2, 'expired']]) {
    b.setDay(d);
    const read = ok(await b.raw('get_inventory', {}));
    assert.equal(read.items.find((i) => i.name === 'Marinated chicken').safety.status, status, 'D+' + d);
    assert.equal(read.items.find((i) => i.ingredientId === 'chicken').safety.status, status, 'D+' + d + ' chicken');
  }
});

test('convert_stock: a line that uses up a lot removes it with a tombstone in the same commit', async () => {
  const b = bridge(seed(CHICKEN, GARLIC));
  const r = ok(await b.call('convert_stock', { consume: [line('chicken', 1, 'kg'), line('garlic', 10, 'pcs')], produce: MARINADE }));
  assert.equal(b.commits(), 1);
  assert.equal(stored(b, 'chicken'), undefined);
  assert.equal(stored(b, 'garlic'), undefined);
  assert.ok(b.fake.store.fields.deletions.pantry.chicken, 'chicken tombstone');
  assert.ok(b.fake.store.fields.deletions.pantry.garlic, 'garlic tombstone');
  assert.deepEqual(r.consumed.map((c) => [c.quantityAfter, c.removed]), [[null, true], [null, true]]);
});

// ── All-or-nothing refusals ──────────────────────────────────────────────────────────────────

test('convert_stock: every refusal writes nothing and leaves the requestId unspent', async () => {
  const STAPLE = lot('salt', 'Salt', { staple: true, stockLevel: 'full', quantity: 1, unit: 'kg', category: 'Pantry', storage: 'counter', shelfLifeDays: 3650 });
  const PRESENCE = lot('pepper', 'Black Pepper', { quantity: null, unit: '', category: 'Pantry', storage: 'counter', shelfLifeDays: 365 });
  const OLD = lot('old', 'Chicken Breast', { purchaseDate: DAY(-3) });
  const FROZEN = lot('frozen', 'Chicken Breast', { storage: 'freezer', purchaseDate: DAY(-10), fridgeDaysUsed: 0, frozenOn: DAY(-10) });
  const STALE = lot('stale', 'Chicken Breast', { purchaseDate: DAY(-10), fridgeDaysUsed: 0, fridgeSince: DAY(-1), thawMethod: 'fridge', historyAt: '2026-11-19T00:00:00.000Z' });
  const COOKED = lot('stew', 'Leftover Adobo', { category: '', foodType: 'cooked', shelfLifeDays: 4, purchaseDate: DAY(-1) });
  const COUNTER = lot('counter-chicken', 'Chicken Breast', { storage: 'counter' });
  const QUICK = lot('quick', 'Chicken Breast', { purchaseDate: DAY(-10), fridgeDaysUsed: 0, fridgeSince: TODAY, thawMethod: 'cold-water' });
  const b = bridge(seed(CHICKEN, GARLIC, STAPLE, PRESENCE, OLD, FROZEN, STALE, COOKED, COUNTER, QUICK));
  const cases = [
    // consume_stock's own rules, on the second line (the first would have applied alone).
    [{ consume: [line('garlic', 1, 'pcs'), line('chicken', 2, 'kg')], produce: MARINADE }, 'insufficient_stock'],
    [{ consume: [line('garlic', 1, 'pcs'), line('nope', 1, 'kg')], produce: MARINADE }, 'not_found'],
    [{ consume: [line('garlic', 1, 'pcs'), line('chicken', 1, 'cup')], produce: MARINADE }, /./],
    [{ consume: [line('garlic', 1, 'pcs'), line('pepper', 1, 'g')], produce: MARINADE }, 'presence_only'],
    [{ consume: [line('garlic', 1, 'pcs'), line('salt', 0.5, 'kg')], produce: MARINADE }, /Partial staple consumption/],
    // Input rules.
    [{ consume: [line('garlic', 1, 'pcs'), line('old', 0.5, 'kg')], produce: MARINADE }, 'expired_input'],
    [{ consume: [line('garlic', 1, 'pcs'), line('frozen', 0.5, 'kg')], produce: MARINADE }, 'thaw_first'],
    [{ consume: [line('garlic', 1, 'pcs'), line('stale', 0.5, 'kg')], produce: MARINADE }, 'needs_storage_history'],
    [{ consume: [line('garlic', 1, 'pcs'), line('stew', 0.5, 'kg')], produce: MARINADE }, 'cooked_input'],
    [{ consume: [line('garlic', 1, 'pcs'), line('counter-chicken', 0.5, 'kg')], produce: MARINADE }, /^(unsafe_storage|input_not_usable): /],
    [{ consume: [line('quick', 0.5, 'kg')], produce: Object.assign({}, MARINADE, { storage: 'freezer' }) }, 'cook_before_refreezing'],
    [{ consume: [line('garlic', 1, 'pcs'), line('garlic', 1, 'pcs')], produce: MARINADE }, 'duplicate_line'],
    // The produced lot.
    [{ consume: [line('chicken', 0.5, 'kg')], produce: Object.assign({}, MARINADE, { foodType: 'produce', name: 'Prepared mix' }) }, 'food_type_conflict'],
    [{ consume: [line('chicken', 0.5, 'kg')], produce: Object.assign({}, MARINADE, { foodType: 'cooked', name: 'Prepared mix' }) }, 'use_ready_food'],
    [{ consume: [line('garlic', 1, 'pcs')], produce: { name: 'Mystery paste', storage: 'fridge', prepared: true, foodType: 'produce', boughtDate: TODAY } }, /./],
    [{ consume: [line('garlic', 1, 'pcs')], produce: { name: 'Minced garlic', storage: 'counter', prepared: true, foodType: 'produce' } }, /./],
    [{ consume: [line('garlic', 1, 'pcs')], produce: { name: 'Minced garlic', storage: 'fridge', prepared: false, foodType: 'produce' } }, /./],
    [{ consume: [], produce: MARINADE }, /./],
    [{ consume: Array.from({ length: 11 }, (_, i) => line('x' + i, 1, 'g')), produce: MARINADE }, /./]
  ];
  for (const [args, code] of cases) await convertRefused(b, args, code, JSON.stringify(args.consume.map((l) => l.ingredientId)));
  // The arguments alone: refused before any Firestore access.
  const why = await convertRefused(b, { consume: [line('garlic', 1, 'pcs')], produce: { name: 'Minced garlic', storage: 'fridge', prepared: true } }, /./);
  assert.match(why, /foodType/);
});

test('convert_stock: an expired input is always refused, on any line, with no write', async () => {
  for (const [name, days, extra] of [['Chicken Breast', 2, {}], ['Pork Liver', 1, {}], ['Item Q', 3, { foodType: 'raw-meat', category: 'Protein' }],
    ['Item R', 2, { foodType: 'raw-seafood' }], ['Bacon', 7, { shelfLifeDays: 7 }]]) {
    const expired = lot('exp', name, Object.assign({ purchaseDate: DAY(-(days + 1)) }, extra));
    const read = listInventoryWithSafety([expired], TODAY)[0].safety;
    assert.equal(read.status, 'expired', name + ' fixture');
    for (const consume of [[line('exp', 0.1, 'kg')], [line('garlic', 1, 'pcs'), line('exp', 0.1, 'kg')], [line('exp', 0.1, 'kg'), line('garlic', 1, 'pcs')]]) {
      await convertRefused(bridge(seed(expired, GARLIC)), { consume, produce: Object.assign({}, MARINADE, { foodType: 'raw-poultry' }) }, 'expired_input', name);
    }
    // Expired before freezing (unsafe-before-freeze) in the freezer is expired too.
  }
  const unsafe = lot('exp', 'Chicken Breast', { storage: 'freezer', purchaseDate: DAY(-10), fridgeDaysUsed: 3, frozenOn: DAY(-5) });
  await convertRefused(bridge(seed(unsafe)), { consume: [line('exp', 0.1, 'kg')], produce: MARINADE }, 'expired_input', 'unsafe before freeze');
});

test('convert_stock: duplicate requestId replays the stored result; a different change under it is request_id_reused', async () => {
  const b = bridge(seed(CHICKEN, GARLIC));
  const args = { requestId: 'convert-dup-0001', expectedRevision: 5, consume: [line('chicken', 0.5, 'kg')], produce: MARINADE };
  const first = ok(await b.raw('convert_stock', args));
  const after = b.snapshot();
  const again = ok(await b.raw('convert_stock', Object.assign({}, args, { expectedRevision: 6 })));
  assert.equal(again.replayed, true);
  assert.deepEqual(Object.assign({}, again, { replayed: undefined }), Object.assign({}, first, { replayed: undefined }));
  assert.equal(b.snapshot(), after, 'a replay writes nothing');
  assert.equal(b.commits(), 1);
  const reused = await b.raw('convert_stock', Object.assign({}, args, { expectedRevision: 6, consume: [line('chicken', 0.25, 'kg')] }));
  assert.match(text(reused), /^request_id_reused: /);
  assert.equal(b.snapshot(), after);
});

test('convert_stock: a stale expectedRevision is revision_conflict with zero writes and the requestId unspent', async () => {
  const b = bridge(seed(CHICKEN, GARLIC));
  const before = b.snapshot();
  const message = await b.raw('convert_stock', { requestId: 'convert-stale-01', expectedRevision: 4, consume: [line('chicken', 0.5, 'kg')], produce: MARINADE });
  assert.match(text(message), /^revision_conflict: /);
  assert.equal(b.snapshot(), before);
  assert.equal(b.commits(), 0);
  assert.equal(b.fake.requests.has('convert-stale-01'), false);
});

// ── Undo ─────────────────────────────────────────────────────────────────────────────────────

test('undo_request: a conversion is undone whole - every consumed lot back with its history, the new lot removed', async () => {
  const THAWED = lot('thawed', 'Chicken Breast', { quantity: 800, unit: 'g', purchaseDate: DAY(-20), fridgeDaysUsed: 1, fridgeSince: TODAY, thawMethod: 'fridge' });
  const original = seed(THAWED, GARLIC, SOY);
  const b = bridge(original);
  const r = ok(await b.call('convert_stock', { requestId: 'convert-undo-001', consume: [line('thawed', 800, 'g'), line('garlic', 2, 'pcs')], produce: MARINADE }));
  const madeId = r.produced.item.ingredientId;
  assert.equal(stored(b, 'thawed'), undefined, 'used up');
  assert.equal(stored(b, madeId).fridgeDaysUsed, 1, 'thawed today with 1 day used: carried');
  const undo = ok(await b.call('undo_request', { requestId: 'convert-undo-001', undoRequestId: 'convert-undo-002' }));
  assert.deepEqual(undo.restored.map((e) => e.id).sort(), ['garlic', 'thawed']);
  assert.deepEqual(undo.removed.map((e) => e.id), [madeId]);
  assert.equal(stored(b, madeId), undefined);
  assert.ok(b.fake.store.fields.deletions.pantry[madeId], 'the new lot is tombstoned');
  assert.equal(Object.hasOwn(b.fake.store.fields.deletions.pantry, 'thawed'), false, 'the restored lot has no tombstone');
  for (const before of original.pantry) {
    const now = stored(b, before.id);
    const strip = (p) => { const out = Object.assign({}, p); delete out.updatedAt; delete out.historyAt; return out; };
    assert.deepEqual(strip(now), strip(before), before.id + ' restored exactly');
    if (HISTORY_FIELDS.some((k) => k in before)) assert.equal(historyCurrent(now), true, before.id + ' history marker still current');
  }
});

test('undo_request: refused as a whole (changed_since) when the new lot or a consumed lot changed since', async () => {
  // The new lot used since.
  const b = bridge(seed(CHICKEN, GARLIC));
  const r = ok(await b.call('convert_stock', { requestId: 'convert-undo-101', consume: [line('chicken', 0.5, 'kg'), line('garlic', 1, 'pcs')], produce: MARINADE }));
  ok(await b.call('consume_stock', { ingredientId: r.produced.item.ingredientId, quantity: 0.5, expectedUnit: 'kg' }));
  await refusedCall(b, 'undo_request', { requestId: 'convert-undo-101', undoRequestId: 'convert-undo-102' }, 'changed_since', 'new lot used');
  // A consumed lot changed since.
  const b2 = bridge(seed(CHICKEN, GARLIC));
  ok(await b2.call('convert_stock', { requestId: 'convert-undo-201', consume: [line('chicken', 0.5, 'kg'), line('garlic', 1, 'pcs')], produce: MARINADE }));
  ok(await b2.call('consume_stock', { ingredientId: 'garlic', quantity: 1, expectedUnit: 'pcs' }));
  await refusedCall(b2, 'undo_request', { requestId: 'convert-undo-201', undoRequestId: 'convert-undo-202' }, 'changed_since', 'garlic used');
  // The app changed the new lot.
  const b3 = bridge(seed(CHICKEN));
  const r3 = ok(await b3.call('convert_stock', { requestId: 'convert-undo-301', consume: [line('chicken', 0.5, 'kg')], produce: MARINADE }));
  simulateAppWrite(b3.fake, (fields) => {
    const p = fields.pantry.find((x) => String(x.id) === r3.produced.item.ingredientId);
    p.storage = 'freezer';
    p.updatedAt = '2026-11-27T05:00:00.000Z';
  });
  await refusedCall(b3, 'undo_request', { requestId: 'convert-undo-301', undoRequestId: 'convert-undo-302' }, 'changed_since', 'app moved it');
});

// ── Storage history carried (D-094) ──────────────────────────────────────────────────────────

test('history: the new lot carries the most fridge days any raw input used; a quick thaw passes on "usable today only"', async () => {
  const PORK = lot('pork', 'Pork Belly', { quantity: 1, purchaseDate: DAY(-2), shelfLifeDays: 3 });
  const THAWED = lot('thawed', 'Chicken Breast', { purchaseDate: DAY(-30), fridgeDaysUsed: 1, fridgeSince: DAY(-1), thawMethod: 'fridge' });
  // Pork: 2 days used (3-day limit, 1 left); chicken: 1 + 1 = 2 days used (2-day limit, 0 left).
  const b = bridge(seed(PORK, THAWED));
  const r = ok(await b.call('convert_stock', { consume: [line('pork', 0.5, 'kg'), line('thawed', 0.5, 'kg')],
    produce: { name: 'Mixed skewers', foodType: 'raw-poultry', storage: 'fridge', prepared: true } }));
  const made = stored(b, r.produced.item.ingredientId);
  assert.equal(made.fridgeDaysUsed, 2);
  assert.equal(r.produced.item.safety.daysLeft, 0);
  assert.equal(r.produced.item.safety.usable, true);
  // Typed raw-meat (3 days), it still has the chicken's 0 days left: the shorter input's days left are carried.
  const b2 = bridge(seed(PORK, THAWED));
  const r2 = ok(await b2.call('convert_stock', { consume: [line('pork', 0.5, 'kg'), line('thawed', 0.5, 'kg')],
    produce: { name: 'Mixed skewers', foodType: 'raw-meat', storage: 'fridge', prepared: true } }));
  assert.equal(stored(b2, r2.produced.item.ingredientId).fridgeDaysUsed, 3, 'limit 3 - 0 days left');
  assert.equal(r2.produced.item.safety.daysLeft, 0);
  // A 1-day ingredient (crab) never gives a 2-day prepared lot.
  const CRAB = lot('crab', 'Crab', { purchaseDate: TODAY, shelfLifeDays: 1 });
  const b3 = bridge(seed(CRAB));
  const r3 = ok(await b3.call('convert_stock', { consume: [line('crab', 0.5, 'kg')], produce: { name: 'Marinated crab', foodType: 'raw-seafood', storage: 'fridge', prepared: true } }));
  assert.equal(r3.produced.item.safety.daysLeft, 1);
  b3.setDay(2);
  assert.equal(ok(await b3.raw('get_inventory', {})).items.find((i) => i.name === 'Marinated crab').safety.status, 'expired');
  // Quick thaw today: the new lot is usable today only and never frozen raw.
  const QUICK = lot('quick', 'Chicken Breast', { purchaseDate: DAY(-30), fridgeDaysUsed: 0, fridgeSince: TODAY, thawMethod: 'microwave' });
  const b4 = bridge(seed(QUICK));
  const r4 = ok(await b4.call('convert_stock', { consume: [line('quick', 0.5, 'kg')], produce: MARINADE }));
  const made4 = stored(b4, r4.produced.item.ingredientId);
  assert.equal(made4.thawMethod, 'microwave');
  assert.equal(r4.produced.item.safety.daysLeft, 0);
  await refusedCall(b4, 'update_pantry_item', { ingredientId: r4.produced.item.ingredientId, storage: 'freezer' }, 'cook_before_refreezing');
  b4.setDay(1);
  assert.equal(ok(await b4.raw('get_inventory', {})).items.find((i) => i.ingredientId === r4.produced.item.ingredientId).safety.status, 'expired');
});

test('history: a freezer lot records the fridge days a chat freeze of its inputs would; never restarted by the freeze', async () => {
  const THAWED = lot('thawed', 'Chicken Breast', { purchaseDate: DAY(-30), fridgeDaysUsed: 1, fridgeSince: TODAY, thawMethod: 'fridge' });
  const b = bridge(seed(THAWED, GARLIC));
  const r = ok(await b.call('convert_stock', { consume: [line('thawed', 0.5, 'kg'), line('garlic', 2, 'pcs')],
    produce: Object.assign({}, MARINADE, { storage: 'freezer' }) }));
  const made = stored(b, r.produced.item.ingredientId);
  // Thawed today with 1 day used: a freeze today counts the stint at least 1 day (D-094 addendum): 2.
  assert.equal(made.fridgeDaysUsed, pantryItems.fridgeDaysUsedNow(THAWED, TODAY));
  assert.equal(made.fridgeDaysUsed, 2);
  assert.equal(made.frozenOn, TODAY);
  assert.equal(made.fridgeSince, undefined);
  assert.equal(made.shelfLifeDays, 90, 'the prepared freezer life (TASK-099)');
  // Thawed again (in the fridge) the next week: 0 days left, never a fresh 2.
  b.setDay(7);
  const thawed = ok(await b.call('update_pantry_item', { ingredientId: String(made.id), storage: 'fridge', thawedToday: true, thawMethod: 'fridge' }));
  assert.equal(thawed.item.safety.daysLeft, 0);
});

test('history: a bought date the app moved earlier is asked about first (needs_storage_history), never guessed', async () => {
  // Chat recorded the history counted from D-1; the app moved the bought date to D-2 since. The read
  // counts the extra day (0 days left, usable), but how many of those days were fridge days is asked.
  const MOVED = lot('moved', 'Chicken Breast', { purchaseDate: DAY(-2), historyPurchaseDate: DAY(-1), fridgeDaysUsed: 0, fridgeSince: TODAY, thawMethod: 'fridge' });
  assert.equal(listInventoryWithSafety([MOVED], TODAY)[0].safety.usable, true, 'fixture: usable today');
  const why = await convertRefused(bridge(seed(MOVED)), { consume: [line('moved', 0.5, 'kg')], produce: MARINADE }, 'needs_storage_history');
  assert.match(why, /The conversion is not recorded until they are/);
});

test('history: a freezer lot is refused expired_cannot_freeze when freezing an input now would put it past its limit', async () => {
  // Thawed today with its 2 days already used: usable today (0 left), but a freeze today counts the
  // thawed stint at least 1 day (3 > 2), so a frozen prepared lot of it is refused; a fridge one is made.
  const LAST = lot('last', 'Chicken Breast', { purchaseDate: DAY(-30), fridgeDaysUsed: 2, fridgeSince: TODAY, thawMethod: 'fridge' });
  assert.equal(listInventoryWithSafety([LAST], TODAY)[0].safety.daysLeft, 0, 'fixture: last day');
  const why = await convertRefused(bridge(seed(LAST)), { consume: [line('last', 0.5, 'kg')], produce: Object.assign({}, MARINADE, { storage: 'freezer' }) }, 'expired_cannot_freeze');
  assert.match(why, /3 fridge days counting today/);
  const r = ok(await bridge(seed(LAST)).call('convert_stock', { consume: [line('last', 0.5, 'kg')], produce: MARINADE }));
  assert.equal(r.produced.item.safety.daysLeft, 0);
});

// ── Class-level: every D-093 food type x storage (D-094 item 7) ───────────────────────────────

const CLASS_TYPES = pantryItems.FOOD_TYPES;
const ALLOWED_REFUSALS = new Set(['expired_input', 'input_not_usable', 'cooked_input', 'thaw_first', 'unsafe_storage', 'food_type_conflict',
  'use_ready_food', 'cook_before_refreezing', 'expired_cannot_freeze', 'produce_not_usable', 'needs_storage_history']);

function typedInput(id, foodType, storage, used, name = 'Item Q') {
  const category = pantryItems.FOOD_TYPE_CATEGORY[foodType];
  const life = FoodSafety.categoryShelfLife(category);
  const days = SAFETY_DAYS[foodType];
  const record = { id, name, quantity: 2, unit: 'kg', category, storage, shelfLifeDays: days ? Math.min(life, days) : life, foodType, updatedAt: STAMP,
    purchaseDate: DAY(-used) };
  // As add_pantry_item stores it: an unknown name typed pantry or condiment stays counted.
  if (category === 'Pantry') record.staple = false;
  if (storage === 'freezer' && days) {
    record.purchaseDate = DAY(-used - 3);
    record.fridgeDaysUsed = used;
    record.frozenOn = DAY(-3);
    record.historyAt = STAMP;
    record.historyPurchaseDate = record.purchaseDate;
  }
  return record;
}

function codeOf(error) {
  return (error && error.detail && error.detail.code) || String(error && error.message).split(':')[0];
}

const readAt = (record, day) => listInventoryWithSafety([record], day)[0].safety;

// The new lot is never looser than an input with a fridge safety limit: its fridge clock never has
// more days left on any day, and it is never usable on a day the input is not. Inputs without a
// limit: the new fridge lot's estimate never runs past theirs.
function assertNeverLooser(input, made, label) {
  const asFridge = (p) => Object.assign({}, p, { storage: 'fridge' });
  const inClock = fridgeClock(asFridge(input), TODAY);
  if (inClock && input.storage !== 'counter') {
    assert.ok(Number.isFinite(readFridgeLimit(made, TODAY)), label + ': the new lot keeps a fridge safety limit');
    if (made.storage === 'fridge') {
      for (let d = 0; d <= 8; d += 1) {
        const day = DAY(d);
        const a = fridgeClock(made, day);
        const i = fridgeClock(input, day);
        assert.ok(a.daysLeft <= i.daysLeft, label + ' D+' + d + ': ' + a.daysLeft + ' <= ' + i.daysLeft);
        if (readAt(made, day).usable) assert.equal(readAt(input, day).usable, true, label + ' D+' + d + ' usable only while the input is');
      }
    } else {
      // A freezer lot: what freezing the input today would record, never less; and as many days left at most.
      assert.ok(made.fridgeDaysUsed >= pantryItems.fridgeDaysUsedNow(input, TODAY), label + ' freezer days used');
      assert.ok(readFridgeLimit(made, TODAY) - made.fridgeDaysUsed <= inClock.limitDays - pantryItems.fridgeDaysUsedNow(input, TODAY), label + ' freezer days left');
      for (let d = 0; d <= 8; d += 1) {
        // Thawed (in the fridge) on day d: never more days left than the input frozen today and thawed then.
        const thawedMade = Object.assign({}, made, { storage: 'fridge', fridgeSince: DAY(d), thawMethod: 'fridge' });
        delete thawedMade.frozenOn;
        const a = fridgeClock(thawedMade, DAY(d));
        assert.ok(a.daysLeft <= inClock.limitDays - pantryItems.fridgeDaysUsedNow(input, TODAY), label + ' thawed D+' + d);
      }
    }
  } else if (made.storage === 'fridge') {
    const left = readAt(input, TODAY).daysLeft;
    const madeLeft = readAt(made, TODAY).daysLeft;
    if (Number.isFinite(left)) assert.ok(madeLeft != null && madeLeft <= left, label + ' estimate ' + madeLeft + ' <= ' + left);
  }
}

test('class: every food type x input storage x produce storage x produce type - never looser, expired always refused, refusals whole', () => {
  const counts = { ok: 0, refused: {}, expired: 0 };
  for (const inputType of CLASS_TYPES) {
    for (const inputStorage of ['fridge', 'freezer', 'counter']) {
      for (let used = 0; used <= 5; used += 1) {
        for (const produceStorage of ['fridge', 'freezer']) {
          for (const produceType of CLASS_TYPES) {
            const input = typedInput('in', inputType, inputStorage, used);
            const pantry = [input, structuredClone(GARLIC)];
            const frozenPantry = JSON.stringify(pantry);
            const label = inputType + '/' + inputStorage + '/used ' + used + ' -> ' + produceType + '/' + produceStorage;
            const args = { consume: [line('in', 1, 'kg'), line('garlic', 1, 'pcs')],
              produce: { name: 'Prepared mix', foodType: produceType, storage: produceStorage, prepared: true, quantity: 1, unit: 'kg' } };
            const inputRead = readAt(input, TODAY);
            let result;
            try {
              result = convert.convertStock(pantry, {}, args, { today: TODAY, nowMs: CLOCK_MS, random: () => 0.5 });
            } catch (error) {
              const code = codeOf(error);
              assert.ok(ALLOWED_REFUSALS.has(code), label + ': unexpected ' + error.message);
              assert.equal(JSON.stringify(pantry), frozenPantry, label + ': refused without touching the input');
              counts.refused[code] = (counts.refused[code] || 0) + 1;
              if (inputRead.status === 'expired') counts.expired += 1;
              if (produceType === 'cooked') assert.equal(code, 'use_ready_food', label);
              continue;
            }
            assert.notEqual(inputRead.status, 'expired', label + ': an expired input is always refused');
            assert.notEqual(produceType, 'cooked', label + ': cooked produce is always refused');
            assert.notEqual(inputType, 'cooked', label + ': a cooked input is always refused');
            assert.equal(JSON.stringify(pantry), frozenPantry, label + ': the input array is never mutated');
            assertNeverLooser(input, result.record, label);
            assert.equal(readAt(result.record, TODAY).usable, true, label + ': the new lot is usable');
            counts.ok += 1;
          }
        }
      }
    }
  }
  assert.ok(counts.ok > 200, 'many conversions made: ' + JSON.stringify(counts));
  for (const code of ['expired_input', 'cooked_input', 'thaw_first', 'unsafe_storage', 'food_type_conflict', 'use_ready_food']) {
    assert.ok(counts.refused[code] > 0, code + ' reached: ' + JSON.stringify(counts.refused));
  }
  assert.ok(counts.expired > 0);
});

test('class: known ingredient-list names (shared and name clocks, 1-day limits) - never looser in either storage', () => {
  const KNOWN = [['Chicken Breast', 2], ['Crab', 1], ['Pork Liver', 1], ['Bacon', 7], ['Ground Pork', 2], ['Mussels (Tahong)', 1], ['Spinach', 5], ['Eggs', 35]];
  let made = 0;
  for (const [name, limit] of KNOWN) {
    assert.ok(FoodSafety.stockIngredientEntry(name.toLowerCase()), name + ' is known');
    for (let used = 0; used <= limit + 1; used += 1) {
      for (const produceStorage of ['fridge', 'freezer']) {
        for (const foodType of ['raw-poultry', 'raw-seafood', 'raw-meat', 'cured-meat', 'produce']) {
          const entry = FoodSafety.stockIngredientEntry(name.toLowerCase());
          const input = lot('in', name, { category: entry.category, shelfLifeDays: entry.shelfLifeDays, purchaseDate: DAY(-used), quantity: 2 });
          const label = name + ' used ' + used + ' -> ' + foodType + '/' + produceStorage;
          let result;
          try {
            result = convert.convertStock([input], {}, { consume: [line('in', 1, 'kg')],
              produce: { name: 'Prepared mix', foodType, storage: produceStorage, prepared: true } }, { today: TODAY, nowMs: CLOCK_MS, random: () => 0.5 });
          } catch (error) {
            assert.ok(ALLOWED_REFUSALS.has(codeOf(error)), label + ': ' + error.message);
            if (readAt(input, TODAY).status === 'expired') assert.equal(codeOf(error), 'expired_input', label);
            continue;
          }
          assertNeverLooser(input, result.record, label);
          made += 1;
        }
      }
    }
  }
  assert.ok(made > 50, 'made ' + made);
});

// ── record_ready_food + consume ──────────────────────────────────────────────────────────────

test('record_ready_food + consume: raw ingredients are used up in the same write as the new batch; undo reverses both', async () => {
  const FROZEN = lot('frozen', 'Chicken Breast', { quantity: 2, storage: 'freezer', purchaseDate: DAY(-10), fridgeDaysUsed: 0, frozenOn: DAY(-10) });
  const b = bridge(seed(CHICKEN, GARLIC, FROZEN));
  const r = ok(await b.call('record_ready_food', { requestId: 'cook-0000001', name: 'Chicken adobo', servings: 4, storage: 'fridge', cookedDate: TODAY,
    consume: [line('chicken', 1, 'kg'), line('garlic', 4, 'pcs'), line('frozen', 1, 'kg')] }));
  assert.equal(b.commits(), 1);
  assert.equal(r.item.name, 'Chicken adobo');
  assert.deepEqual(r.consumed.map((c) => [c.ingredientId, c.quantityAfter, c.removed]), [['chicken', null, true], ['garlic', 6, false], ['frozen', 1, false]]);
  assert.equal(b.fake.store.fields.cookedMeals.length, 1);
  assert.equal(stored(b, 'chicken'), undefined);
  assert.deepEqual(b.fake.store.fields.mealConsumptions, [], 'the ledger is untouched');
  const undo = ok(await b.call('undo_request', { requestId: 'cook-0000001', undoRequestId: 'cook-0000002' }));
  assert.deepEqual(undo.removed.map((e) => e.collection), ['cookedMeals']);
  assert.equal(b.fake.store.fields.cookedMeals.length, 0);
  assert.equal(stored(b, 'chicken').quantity, 1000);
  assert.equal(stored(b, 'garlic').quantity, 10);
  assert.equal(stored(b, 'frozen').quantity, 2);
});

test('record_ready_food + consume: a cooked pantry lot moves to ready food only with a cookedDate on or before its date', async () => {
  const STEW = lot('stew', 'Leftover Adobo', { category: '', foodType: 'cooked', shelfLifeDays: 4, quantity: 1, unit: 'kg', purchaseDate: DAY(-1) });
  const why = await refusedCall(bridge(seed(STEW)), 'record_ready_food', { name: 'Leftover Adobo', servings: 2, storage: 'fridge', cookedDate: TODAY,
    consume: [line('stew', 1, 'kg')] }, 'later_cooked_date');
  assert.match(why, /on or before/);
  for (const cookedDate of [DAY(-1), DAY(-2)]) {
    const b = bridge(seed(STEW));
    ok(await b.call('record_ready_food', { name: 'Leftover Adobo', servings: 2, storage: 'fridge', cookedDate, consume: [line('stew', 1, 'kg')] }), cookedDate);
    assert.equal(stored(b, 'stew'), undefined, 'moved out of the pantry');
    assert.equal(b.fake.store.fields.cookedMeals[0].cookedDate, cookedDate);
  }
  // An untyped app lot the shared rules read as a cooked leftover is a cooked lot too.
  const APP = lot('app', 'Leftover adobo', { category: '', shelfLifeDays: 4, quantity: 1, unit: 'kg', purchaseDate: DAY(-1) });
  await refusedCall(bridge(seed(APP)), 'record_ready_food', { name: 'Adobo', servings: 1, storage: 'fridge', cookedDate: TODAY, consume: [line('app', 1, 'kg')] }, 'later_cooked_date');
  // Cooking raw chicken bought yesterday today is the normal cookedDate.
  ok(await bridge(seed(CHICKEN)).call('record_ready_food', { name: 'Adobo', servings: 1, storage: 'fridge', cookedDate: TODAY, consume: [line('chicken', 0.2, 'kg')] }));
});

test('record_ready_food + consume: refusals write nothing (no batch, no deduction); without consume nothing changes', async () => {
  const OLD = lot('old', 'Chicken Breast', { purchaseDate: DAY(-3) });
  const b = bridge(seed(CHICKEN, GARLIC, OLD));
  const base = { name: 'Adobo', servings: 2, storage: 'fridge', cookedDate: TODAY };
  await refusedCall(b, 'record_ready_food', Object.assign({ consume: [line('garlic', 1, 'pcs'), line('chicken', 5, 'kg')] }, base), 'insufficient_stock');
  await refusedCall(b, 'record_ready_food', Object.assign({ consume: [line('garlic', 1, 'pcs'), line('old', 0.1, 'kg')] }, base), 'expired_input');
  await refusedCall(b, 'record_ready_food', Object.assign({ consume: [line('garlic', 1, 'pcs'), line('ghost', 1, 'kg')] }, base), 'not_found');
  await refusedCall(b, 'record_ready_food', Object.assign({ consume: [line('garlic', 1, 'pcs'), line('garlic', 1, 'pcs')] }, base), 'duplicate_line');
  await refusedCall(b, 'record_ready_food', Object.assign({ consume: [line('garlic', 1, 'pcs')] }, base, { cookedDate: 'yesterday' }), /cookedDate/);
  const plain = ok(await b.call('record_ready_food', base));
  assert.equal(Object.hasOwn(plain, 'consumed'), false, 'no consumed field without consume');
  assert.equal(stored(b, 'garlic').quantity, 10);
  const record = b.fake.requestRecord([...b.fake.requests.keys()].pop());
  assert.deepEqual(record.before, { pantry: [], cookedMeals: [], deletions: {} });
});

test('add_pantry_item foodType cooked is refused use_ready_food with zero writes and the requestId unspent', async () => {
  const b = bridge(seed(GARLIC));
  const why = await refusedCall(b, 'add_pantry_item', { name: 'Chicken adobo', foodType: 'cooked', storage: 'fridge', boughtDate: TODAY }, 'use_ready_food');
  assert.match(why, /record_ready_food/);
  // Before any Firestore access: the arguments alone are refused.
  await refusedCall(b, 'add_pantry_item', { name: 'Rice', foodType: 'cooked', storage: 'fridge', boughtDate: TODAY }, 'use_ready_food');
});

// ── Seeded property: random conversions and undo ───────────────────────────────────────────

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

test('property: 400 seeded random conversions - all or nothing, amounts conserved, never looser, undo restores the pantry exactly', async () => {
  const rand = mulberry32(0x7A5100);
  const int = (lo, hi) => lo + Math.floor(rand() * (hi - lo + 1));
  const pick = (list) => list[Math.floor(rand() * list.length)];
  const counts = { converted: 0, refused: {}, undone: 0 };
  for (let s = 0; s < 400; s += 1) {
    const pantry = [];
    const n = int(1, 4);
    for (let i = 0; i < n; i += 1) {
      const kind = pick(['typed', 'typed', 'known', 'thawed', 'veg']);
      const id = 'lot' + i;
      let record;
      if (kind === 'typed') record = typedInput(id, pick(CLASS_TYPES), pick(['fridge', 'fridge', 'freezer', 'counter']), int(0, 4), 'Item ' + i);
      else if (kind === 'known') record = lot(id, pick(['Chicken Breast', 'Crab', 'Ground Pork', 'Bacon']), { purchaseDate: DAY(-int(0, 3)), quantity: int(1, 3) });
      else if (kind === 'thawed') {
        record = lot(id, 'Chicken Breast', { purchaseDate: DAY(-20), fridgeDaysUsed: int(0, 2), fridgeSince: DAY(-int(0, 1)), thawMethod: pick(['fridge', 'fridge', 'cold-water']), quantity: 2 });
        if (rand() < 0.2) record.historyAt = '2026-11-19T00:00:00.000Z';
      } else record = lot(id, 'Spinach', { category: 'Vegetable', shelfLifeDays: 5, purchaseDate: DAY(-int(0, 6)), quantity: 2 });
      pantry.push(record);
    }
    const original = seed(...pantry);
    const b = bridge(original);
    const consume = pantry.filter(() => rand() < 0.7).map((p) => line(p.id, pick([0.5, 1, p.quantity, p.quantity + 1]), p.unit));
    if (!consume.length) consume.push(line(pantry[0].id, 1, pantry[0].unit));
    const produce = { name: 'Prepared ' + s, foodType: pick(['raw-poultry', 'raw-seafood', 'raw-meat', 'cured-meat', 'produce', 'pantry']),
      storage: pick(['fridge', 'freezer']), prepared: true, quantity: 1, unit: 'kg' };
    const requestId = 'prop-convert-' + String(s).padStart(5, '0');
    const before = b.snapshot();
    const message = await b.raw('convert_stock', { requestId, expectedRevision: 5, consume, produce });
    if (message.result.isError) {
      const code = text(message).split(':')[0];
      counts.refused[code] = (counts.refused[code] || 0) + 1;
      assert.equal(b.snapshot(), before, '#' + s + ' refused ' + code + ': nothing written');
      assert.equal(b.commits(), 0, '#' + s);
      assert.equal(b.fake.requests.has(requestId), false, '#' + s + ' requestId unspent');
      continue;
    }
    counts.converted += 1;
    const r = message.result.structuredContent;
    assert.equal(b.commits(), 1, '#' + s + ' one commit');
    // Amounts conserved, line by line.
    consume.forEach((l, i) => {
      const was = pantry.find((p) => p.id === l.ingredientId);
      const now = stored(b, l.ingredientId);
      assert.equal(r.consumed[i].quantityBefore, was.quantity, '#' + s);
      if (l.quantity === was.quantity) assert.equal(now, undefined, '#' + s + ' used up');
      else assert.equal(now.quantity, was.quantity - l.quantity, '#' + s + ' amount');
    });
    // Never looser than any input.
    const made = stored(b, r.produced.item.ingredientId);
    consume.forEach((l) => assertNeverLooser(pantry.find((p) => p.id === l.ingredientId), made, '#' + s + ' ' + l.ingredientId));
    // Undo restores the pantry exactly (updatedAt/historyAt restamped), removes the new lot.
    const undo = await b.raw('undo_request', { requestId, undoRequestId: requestId + '-u', expectedRevision: 6 });
    ok(undo, '#' + s + ' undo');
    counts.undone += 1;
    const strip = (p) => { const out = Object.assign({}, p); delete out.updatedAt; delete out.historyAt; return out; };
    const live = b.fake.store.fields.pantry.map(strip).sort((x, y) => String(x.id).localeCompare(String(y.id)));
    const want = original.pantry.map(strip).sort((x, y) => String(x.id).localeCompare(String(y.id)));
    assert.deepEqual(live, want, '#' + s + ' pantry restored exactly');
    for (const p of original.pantry) {
      if (historyCurrent(p)) assert.equal(historyCurrent(stored(b, p.id)), true, '#' + s + ' ' + p.id + ' history marker kept current');
      assert.equal(Object.hasOwn(b.fake.store.fields.deletions.pantry, p.id), false, '#' + s + ' no tombstone left on ' + p.id);
    }
    assert.ok(b.fake.store.fields.deletions.pantry[made.id], '#' + s + ' new lot tombstoned');
  }
  assert.ok(counts.converted > 60, JSON.stringify(counts));
  assert.ok(Object.keys(counts.refused).length >= 5, JSON.stringify(counts));
});
