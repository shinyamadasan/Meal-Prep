// Convert raw stock into a prepared-raw lot, and cook with deduction, in ONE write
// (TASK-100, PROP-041 P2-4; owner decision D2, D-094 item 6).
//
// convert_stock consumes 1..10 named pantry lots (ids from reads only; D2) and produces one new
// raw or prepared-raw lot. record_ready_food may consume named pantry lots in the same write as the
// new ready-food batch. Each consumed line follows consume_stock's rules exactly (inventory.js
// consumeStock: units, staples, presence, insufficient stock, removal + tombstone at zero); the
// produced lot is built by add_pantry_item's own record builder (pantryItems.js addPantryItem,
// TASK-099 rules). Any refusal throws before anything is written: all-or-nothing.
//
// Food safety (D-094, owner rules: unknown or conflicting information fails conservatively;
// preparing never restarts a clock):
//   - a consumed line must be usable now with no warning (expired, unknown or check are refused);
//   - a convert input that is cooked is refused (cooked food goes to ready food), and so is a raw
//     safety input that is frozen (record its thaw first: the method and the day set its clock), or
//     whose storage history may be incomplete and would need a question (needs_storage_history);
//   - the produced lot is a fridge-safety lot whenever any input is one (food_type_conflict
//     otherwise), and it carries the D-094 clock: fridgeDaysUsed = the largest days used of any
//     consumed safety input, fridgeSince = today (fridge) or frozenOn = today (freezer). Its fridge
//     time left is never more than any input's (see producedFridgeDaysUsed);
//   - a raw input last thawed in cold water or the microwave passes that on (usable today only, never
//     refrozen raw: cook_before_refreezing for a freezer lot).
// "Prepared" is not stored (no new pantry field, TASK-099): a prepared lot is the add_pantry_item
// prepared shape (fridge or freezer, ready-food shelf life) plus the storage history above.
//
// Pure: no Firestore, no clock (callers pass the household day, the time and a random source).
import { ValidationError } from '../errors.js';
import { consumeStock, isCalendarDay, listInventoryWithSafety, readableId, requireHouseholdDay } from './inventory.js';
import { fridgeClock, fridgeRuleFor, hasFridgeDaysUsed, knownIngredient, noFridgeLimit, readFridgeLimit, unrecognizedSafetyFood } from './nameSafety.js';
import {
  addPantryItem, CHECK_IN_APP, cookBeforeRefreezingError, effectiveStorage, expiredCannotFreezeError, fridgeDaysUsedNow,
  lastThawQuickRaw, readBackItem, staleFreezeStint, uncountedSpanError, validateAddPantryItemArgs
} from './pantryItems.js';
import { historyMayBeIncomplete, stampHistoryWrite } from './historyStamp.js';
import '../../../../shared/foodSafety.js';

const FoodSafety = globalThis.MealPrepFoodSafety;

export const MAX_CONSUME_LINES = 10;
// The add_pantry_item fields a produced lot takes. boughtDate (the conversion day), the storage
// history answers and confirmNewLot are set by the conversion. Callers cannot supply a printed
// date; the earliest input use-by is inherited alongside the carried clock.
export const PRODUCE_FIELDS = Object.freeze(['name', 'quantity', 'unit', 'storage', 'staple', 'level', 'foodType', 'prepared']);
const WARNING_STATUSES = ['expired', 'unknown', 'check'];

function isPlainObject(value) {
  return value != null && typeof value === 'object' && !Array.isArray(value);
}

// The consume lines of convert_stock and record_ready_food: 1..10 explicit lines, each one lot by
// ingredientId (from a read), never the same lot twice. Each line's own values are checked again by
// consumeStock() (consume_stock's rules).
export function validateConsumeLines(consume, field = 'consume') {
  if (!Array.isArray(consume) || consume.length < 1 || consume.length > MAX_CONSUME_LINES) {
    throw new ValidationError(field + ' must list 1 to ' + MAX_CONSUME_LINES + ' lines, one per pantry lot used ({ ingredientId, ' +
      'quantity, expectedUnit }, ingredientId from get_inventory).', { field });
  }
  const seen = new Set();
  consume.forEach((line, i) => {
    const where = field + '[' + i + ']';
    if (!isPlainObject(line)) throw new ValidationError(where + ' must be { ingredientId, quantity, expectedUnit }.', { field: where });
    const extra = Object.keys(line).filter((key) => !['ingredientId', 'quantity', 'expectedUnit'].includes(key));
    if (extra.length) throw new ValidationError(where + ' has an unknown field "' + extra[0] + '".', { field: where });
    if (typeof line.ingredientId !== 'string' || !line.ingredientId.trim()) {
      throw new ValidationError(where + '.ingredientId must be a non-blank string from get_inventory.', { field: where + '.ingredientId' });
    }
    if (typeof line.quantity !== 'number' || !Number.isFinite(line.quantity) || line.quantity <= 0) {
      throw new ValidationError(where + '.quantity must be a finite number > 0.', { field: where + '.quantity' });
    }
    if (typeof line.expectedUnit !== 'string' || !line.expectedUnit.trim()) {
      throw new ValidationError(where + '.expectedUnit must be a non-blank string.', { field: where + '.expectedUnit' });
    }
    if (seen.has(line.ingredientId)) {
      throw new ValidationError('duplicate_line: ' + field + ' names ingredientId "' + line.ingredientId + '" twice. Send one line per lot ' +
        'with the total amount used.', { field: where + '.ingredientId', code: 'duplicate_line' });
    }
    seen.add(line.ingredientId);
  });
}

// Everything convert_stock can check without the stored document (run before any Firestore access,
// then again inside convertStock). Returns the add_pantry_item arguments of the produced lot.
export function validateConvertArgs(args, today) {
  requireHouseholdDay(today);
  validateConsumeLines(args.consume);
  const produce = args.produce;
  if (!isPlainObject(produce)) {
    throw new ValidationError('produce must be the new lot: { name, foodType, storage, prepared: true, quantity?, unit?, staple?, level? }.', { field: 'produce' });
  }
  const extra = Object.keys(produce).filter((key) => !PRODUCE_FIELDS.includes(key));
  if (extra.length) {
    throw new ValidationError('produce.' + extra[0] + ' is not set on a converted lot (its bought date is the conversion day, its ' +
      'storage history and earliest use-by come from the lots used). Allowed: ' + PRODUCE_FIELDS.join(', ') + '.', { field: 'produce.' + extra[0] });
  }
  if (produce.prepared !== true) {
    throw new ValidationError('produce.prepared must be true: convert_stock makes a prepared-raw lot (marinated, chopped, minced). ' +
      'Cooked ready-to-eat food goes to record_ready_food with consume.', { field: 'produce.prepared' });
  }
  // D-094 amendment: the produced lot's food type is always stated, and never cooked.
  if (produce.foodType === undefined) {
    throw new ValidationError('needs_food_type: produce.foodType is required (what kind of food the new lot is: raw-meat, raw-poultry, ' +
      'raw-seafood, cured-meat, produce, dairy, eggs, bread-grain, pantry or condiment). Ask the user; never guess.',
    { field: 'produce.foodType', code: 'needs_food_type' });
  }
  if (produce.storage === undefined) {
    throw new ValidationError('needs_storage: the new lot ("' + String(produce.name) + '") must say where it is kept (fridge or freezer). ' +
      'Ask the user; do not guess.', { field: 'produce.storage', code: 'needs_storage' });
  }
  const addArgs = Object.assign({}, produce, { boughtDate: today, confirmNewLot: true });
  validateAddPantryItemArgs(addArgs, today);
  return addArgs;
}

// The stored copy a line names (null when absent; consumeStock reports not_found).
function lotById(pantry, ingredientId) {
  return (pantry || []).find((p) => p && readableId(p.id) && String(p.id) === String(ingredientId)) || null;
}

// A lot that is not usable now is never used. convert_stock also refuses one that carries a warning
// (past its estimate or best-before, "check"): the new lot would read clean and hide it. Cooking
// (record_ready_food) may use it: frozen raw meat reads "check" once past its fridge estimate, and
// the ready-food batch has its own clock.
function requireUsableInput(record, ingredientId, use) {
  const [read] = listInventoryWithSafety([record], use.today);
  const safety = read.safety;
  if (safety.status === 'expired') {
    throw new ValidationError('expired_input: "' + read.name + '" (ingredientId "' + ingredientId + '") is expired (' + safety.label + '), so ' +
      'it is not ' + use.verb + ' from chat. Tell the user it should not be eaten. Nothing was changed.',
    { field: 'consume', code: 'expired_input', ingredientId });
  }
  if (safety.usable !== true || safety.status === 'unknown' || (use.strict && WARNING_STATUSES.includes(safety.status))) {
    throw new ValidationError('input_not_usable: "' + read.name + '" (ingredientId "' + ingredientId + '") is not usable as it is now (' +
      safety.label + '), so it is not ' + use.verb + ' from chat. Nothing was changed. ' + CHECK_IN_APP,
    { field: 'consume', code: 'input_not_usable', ingredientId });
  }
  return read;
}

// A lot holding cooked food: its declared type, or the shared rule reading it as a cooked leftover.
export function isCookedLot(record, today) {
  if (record.foodType === 'cooked') return true;
  const shared = fridgeRuleFor(record, today);
  return shared != null && shared.safetyClass === 'cooked-leftover';
}

// D-094 item 3 (shared clock): the fridge days a lot has used by today, as the shared read counts
// them - complete history (fridgeDaysUsed + days since fridgeSince, with any uncounted days), else
// the purchase-date clock (never fewer than recorded). null = no bought date.
function sharedDaysUsed(record, today) {
  const asFridge = Object.assign({}, record, { storage: 'fridge' });
  const history = FoodSafety.pantryFridgeHistory(asFridge, today);
  if (history) return history.daysUsed;
  if (!isCalendarDay(record.purchaseDate)) return null;
  const todayDay = FoodSafety.stockCalendarDay(today);
  let used = todayDay - FoodSafety.stockCalendarDay(record.purchaseDate);
  if (hasFridgeDaysUsed(record)) {
    const frozen = isCalendarDay(record.frozenOn) ? Math.max(0, todayDay - FoodSafety.stockCalendarDay(record.frozenOn)) : 0;
    used = Math.max(used, record.fridgeDaysUsed + FoodSafety.historyUncountedDays(record) + frozen);
  }
  return used;
}

function staleHistoryError(name, ingredientId, stint) {
  return new ValidationError('needs_storage_history: "' + name + '" (ingredientId "' + ingredientId + '") was ' + stint.what + ' on ' +
    stint.day + ' (recorded from chat), but it has been changed in the app since chat recorded that, so it may have gone into the ' +
    'freezer and out again in between; the fridge days it has used are not known, and the new lot would carry them. Nothing ' +
    'was changed; never guess. Ask the user to check the item in the app, or record its storage from chat first ' +
    '(update_pantry_item asks for those days when it is frozen).', { field: 'consume', code: 'needs_storage_history', ingredientId });
}

// One convert input: its safety reading for the produced lot. null = no fridge safety limit.
function convertInput(record, ingredientId, produceStorage, today) {
  const name = String(record.name);
  if (isCookedLot(Object.assign({}, record, { storage: 'fridge' }), today)) {
    throw new ValidationError('cooked_input: "' + name + '" (ingredientId "' + ingredientId + '") is cooked food. Cooked food becomes ready ' +
      'food, not a prepared-raw pantry lot: use record_ready_food with consume naming this lot (its cookedDate on or before ' +
      'the lot\'s bought date). Nothing was changed.', { field: 'consume', code: 'cooked_input', ingredientId });
  }
  const storage = effectiveStorage(record);
  const asFridge = Object.assign({}, record, { storage: 'fridge' });
  if (storage === 'counter') {
    // D3: raw meat, poultry and fish (a shared or declared fridge limit, or a meat or fish name the
    // ingredient list does not know) are never kept on the counter; such a lot is not used from chat.
    // A known shelf name (canned corned beef) is not one.
    if (!noFridgeLimit(asFridge, today) || (unrecognizedSafetyFood(name) != null && knownIngredient(name) == null)) {
      throw new ValidationError('unsafe_storage: "' + name + '" (ingredientId "' + ingredientId + '") looks like raw meat, poultry or fish, or ' +
        'another food with a fridge safety limit, but it is recorded on the counter, so its fridge time is not known and it is ' +
        'not converted from chat. Nothing was changed. ' + CHECK_IN_APP, { field: 'consume', code: 'unsafe_storage', ingredientId });
    }
    return null;
  }
  const clock = fridgeClock(asFridge, today);
  if (!clock) return null;
  if (storage === 'freezer') {
    throw new ValidationError('thaw_first: "' + name + '" (ingredientId "' + ingredientId + '") is raw meat, poultry or fish (or another ' +
      'food with a fridge safety limit) recorded in the freezer. How and when it thawed sets how long it keeps, so record the ' +
      'thaw first with update_pantry_item (storage "fridge", thawMethod and the thaw day), then convert it. Nothing was changed.',
    { field: 'consume', code: 'thaw_first', ingredientId });
  }
  // TASK-103 rules: a bought date the app moved earlier since chat recorded the history, or history
  // the app changed since, is asked about before it is relied on.
  const uncounted = uncountedSpanError(name, record, 'The conversion');
  if (uncounted) throw uncounted;
  const stint = staleFreezeStint(record, today);
  if (stint && historyMayBeIncomplete(record)) {
    const base = hasFridgeDaysUsed(record) ? record.fridgeDaysUsed : 0;
    const maxGiven = FoodSafety.stockCalendarDay(today) - FoodSafety.stockCalendarDay(stint.day) + 1;
    if (fridgeDaysUsedNow(record, today) < base + maxGiven) throw staleHistoryError(name, ingredientId, stint);
  }
  const quick = lastThawQuickRaw(record, today) && isCalendarDay(record.fridgeSince) ? record.thawMethod : null;
  if (quick && produceStorage === 'freezer') throw cookBeforeRefreezingError(name, quick);
  // Fridge: the shared count. Freezer: the count a chat freeze of this lot records (a stint that
  // began with a thaw counts at least 1 day; D-094 addendum).
  const used = produceStorage === 'freezer' ? fridgeDaysUsedNow(record, today) : sharedDaysUsed(record, today);
  if (!Number.isSafeInteger(used) || used < 0) {
    throw new ValidationError('unknown_bought_date: "' + name + '" (ingredientId "' + ingredientId + '") has no known bought date, so its ' +
      'fridge time cannot be carried. Nothing was changed. ' + CHECK_IN_APP, { field: 'consume', code: 'unknown_bought_date', ingredientId });
  }
  if (produceStorage === 'freezer' && used > clock.limitDays) {
    throw expiredCannotFreezeError(name, 'it has used ' + used + ' fridge days counting today, past its ' + clock.limitDays +
      '-day fridge safety limit (' + clock.safetyClass + ')', '');
  }
  return { ingredientId, name, used, limitDays: clock.limitDays, safetyClass: clock.safetyClass, left: clock.limitDays - used, quick };
}

// The produced lot's fridgeDaysUsed: the largest days used of any consumed safety input. When the
// new lot's own fridge limit is longer than an input's (an input whose ingredient-list limit is
// shorter than any food type, such as 1-day crab), the days that input had LEFT are kept instead:
// limit - fewest days left. Equal to the largest days used whenever the new lot's limit is the
// same or shorter (left = limit_i - used_i >= limit - used_i). Either way the new lot never has more
// fridge time left than any input it was made from.
function producedFridgeDaysUsed(inputs, producedLimit) {
  let used = 0;
  inputs.forEach((input) => {
    used = Math.max(used, input.used, producedLimit - input.left);
  });
  return used;
}

function lineReport(line, before, after, removed) {
  const level = (p) => (p && typeof p.stockLevel === 'string' ? p.stockLevel : null);
  const qty = (p) => (p && typeof p.quantity === 'number' && Number.isFinite(p.quantity) ? p.quantity : null);
  return {
    ingredientId: String(line.ingredientId),
    name: typeof before.name === 'string' ? before.name : null,
    unit: typeof before.unit === 'string' ? before.unit : null,
    used: line.quantity,
    usedUnit: line.expectedUnit,
    quantityBefore: qty(before),
    quantityAfter: removed ? null : qty(after),
    stockLevelBefore: level(before),
    stockLevelAfter: removed ? null : level(after),
    removed
  };
}

// Consume every line on the evolving arrays with consume_stock's own operation, then hold each
// used lot to the input rules. Returns the arrays, the stored copies used and the per-line reports.
export function consumeLines(pantry, deletionsPantry, consume, use) {
  validateConsumeLines(consume);
  let nextPantry = pantry || [];
  let nextDeletions = deletionsPantry || {};
  let removedAny = false;
  const used = [];
  consume.forEach((line) => {
    const before = lotById(nextPantry, line.ingredientId);
    const r = consumeStock(nextPantry, nextDeletions, line);
    requireUsableInput(before, line.ingredientId, Object.assign({}, use, { strict: false }));
    const after = r.removed ? null : lotById(r.pantry, line.ingredientId);
    nextPantry = r.pantry;
    if (r.removed) {
      nextDeletions = r.deletionsPantry;
      removedAny = true;
    }
    used.push({ line, record: before, report: lineReport(line, before, after, r.removed) });
  });
  return { pantry: nextPantry, deletionsPantry: nextDeletions, removedAny, used };
}

// convert_stock: consume the lines and add the produced lot, all in one result.
export function convertStock(pantry, deletionsPantry, args, { today, nowMs, random = Math.random }) {
  const addArgs = validateConvertArgs(args, today);
  if (typeof nowMs !== 'number' || !Number.isFinite(nowMs)) throw new Error('A finite clock is required.');
  const consumed = consumeLines(pantry, deletionsPantry, args.consume, { today, verb: 'converted' });
  const storage = addArgs.storage;
  const inputs = consumed.used.map((u) => {
    const input = convertInput(u.record, String(u.line.ingredientId), storage, today);
    // After the input rules (a frozen raw lot is told to thaw first): no warning is hidden.
    requireUsableInput(u.record, String(u.line.ingredientId), { today, verb: 'converted', strict: true });
    return input;
  }).filter(Boolean);

  const added = addPantryItem(consumed.pantry, consumed.deletionsPantry, addArgs, { today, nowMs, random });
  const record = added.record;
  const name = record.name;
  const producedLimit = readFridgeLimit(record, today);
  if (inputs.length && !Number.isFinite(producedLimit)) {
    const strictest = inputs.reduce((a, b) => (b.limitDays < a.limitDays ? b : a));
    throw new ValidationError('food_type_conflict: the new lot "' + name + '" is made from "' + strictest.name + '" (' + strictest.safetyClass +
      ', a ' + strictest.limitDays + '-day fridge limit), so it keeps that safety limit, but foodType "' + record.foodType + '" has none. ' +
      'Ask the user what kind of food the new lot is (raw-poultry, raw-seafood, raw-meat or cured-meat for a lot with raw meat, ' +
      'poultry or fish in it). Nothing was changed.', { field: 'produce.foodType', code: 'food_type_conflict' });
  }

  // D-094: the new lot carries the inputs' fridge history from today; preparing never restarts it.
  let carriedFrom = null;
  if (Number.isFinite(producedLimit)) {
    const fridgeDaysUsed = producedFridgeDaysUsed(inputs, producedLimit);
    const most = inputs.find((input) => Math.max(input.used, producedLimit - input.left) === fridgeDaysUsed);
    if (most && fridgeDaysUsed > 0) carriedFrom = most.ingredientId;
    record.fridgeDaysUsed = fridgeDaysUsed;
    delete record.fridgeSince;
    delete record.frozenOn;
    delete record.thawMethod;
    if (storage === 'freezer') {
      record.frozenOn = today;
    } else {
      record.fridgeSince = today;
      const quick = inputs.find((input) => input.quick);
      if (quick) record.thawMethod = quick.quick;
    }
    stampHistoryWrite(record, record.updatedAt);
  }

  // A fridge lot's own estimate never runs past any input's days left (a printed use-by or a quality
  // estimate the input had): counted from the start of its fridge time.
  if (storage === 'fridge') {
    const offset = hasFridgeDaysUsed(record) ? record.fridgeDaysUsed : 0;
    consumed.used.forEach((u) => {
      const left = listInventoryWithSafety([u.record], today)[0].safety.daysLeft;
      if (Number.isSafeInteger(left) && Number.isFinite(record.shelfLifeDays)) {
        record.shelfLifeDays = Math.min(record.shelfLifeDays, Math.max(0, left) + offset);
      }
    });
  }

  // A shelf-life estimate only becomes a quality warning when passed. Keep an input's hard
  // use-by as a hard deadline, in either storage, using the app's existing printed-date fields.
  // Best-before is advisory and must not become an expiry. Every input was validated above.
  const useBy = consumed.used.map((u) => u.record)
    .filter((p) => p.dateMode === 'expiry' && p.printedDateKind !== 'best-before' && isCalendarDay(p.expiryDate))
    .map((p) => p.expiryDate).sort()[0];
  if (useBy) {
    record.expiryDate = useBy;
    record.dateMode = 'expiry';
    delete record.printedDateKind;
  }

  const item = readBackItem(record, today);
  if (item.safety.usable !== true || WARNING_STATUSES.includes(item.safety.status)) {
    throw new ValidationError('produce_not_usable: the new lot "' + name + '" would not be usable as it is (' + item.safety.label + '), ' +
      'so the conversion is not recorded. Tell the user; nothing was changed. ' + CHECK_IN_APP, { field: 'produce', code: 'produce_not_usable' });
  }
  return {
    pantry: added.pantry,
    deletionsPantry: consumed.deletionsPantry,
    removedAny: consumed.removedAny,
    consumed: consumed.used.map((u) => u.report),
    record,
    produced: { item, prepared: true, carriedFrom }
  };
}

// record_ready_food + consume: the lines are used up in the same write as the new batch. A cooked
// pantry lot moved this way needs a cookedDate on or before its own bought date (later_cooked_date):
// the ready-food clock then counts from a day no later than the pantry clock did.
export function consumeForCooking(pantry, deletionsPantry, consume, { today, cookedDate }) {
  requireHouseholdDay(today);
  const consumed = consumeLines(pantry, deletionsPantry, consume, { today, verb: 'used for cooking' });
  consumed.used.forEach((u) => {
    const record = u.record;
    if (!isCookedLot(Object.assign({}, record, { storage: 'fridge' }), today)) return;
    if (!isCalendarDay(record.purchaseDate) || cookedDate > record.purchaseDate) {
      throw new ValidationError('later_cooked_date: "' + record.name + '" (ingredientId "' + String(u.line.ingredientId) + '") is cooked ' +
        'food recorded in the pantry on ' + String(record.purchaseDate) + '; moved to ready food its cookedDate must be on or before ' +
        'that day (a later day would give it more time). Ask the user what day it was cooked. Nothing was changed.',
      { field: 'cookedDate', code: 'later_cooked_date', ingredientId: String(u.line.ingredientId) });
    }
  });
  return consumed;
}
