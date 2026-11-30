// Register a new pantry lot and correct an existing lot's storage and dates from chat
// (TASK-099, PROP-041 P2-1 + P2-2; owner decisions D2-D3, D-092).
//
// add_pantry_item builds exactly the record the app's own Add paths build (app.js addToPantry() and
// the grocery `buy_` path in stockPurchasedGroceryItem()): id `buy_<ms>_<rand5>`, INGREDIENT_DB
// category (exact name, else exact alias, else the app's loose match only when it gives Protein to a
// name that reads as raw meat, poultry or fish), exact-name shelf life / unit / staple flag,
// purchaseDate = household day, storage, quantity, printed date. Only the shared rules
// (shared/foodSafety.js, MealPrepFoodSafety) and the shared ready-food contract are used; no
// app-only table (PANTRY_KNOWLEDGE) is copied, so a name the shared data cannot place is asked
// about, never guessed.
//
// Raw meat, poultry and fish (and a meat or fish name the ingredient list does not know) never get
// an invented storage or date and never go on the counter (D3): such a lot must name its storage
// (fridge or freezer) and its bought date, and a fridge lot already past its fridge limit on the day
// it was bought is refused. A same-name lot with the same bought day and storage is `ambiguous`
// unless both lots have different printed dates (add_stock to it when neither has a printed date,
// or confirm a new lot); anything else is a new lot, so two safety clocks are never merged.
// update_pantry_item never lets an edit make such a lot read safer than it is (see
// updatePantryItem), and neither does an undo of one (unsafeRestoreReason).
//
// Pure: no Firestore, no clock (callers pass the household day, the time and a random source).
import { AmbiguousError, NotFoundError, ValidationError } from '../errors.js';
import { isCalendarDay, isStoredRecord, listInventoryWithSafety, readableId, requireHouseholdDay, validateBoughtDate } from './inventory.js';
import {
  FOOD_TYPES, FOOD_TYPE_CATEGORY, foodTypeConflict, foodTypeDays, foodTypeRule, fridgeClock, governingNameRule, hasFridgeDaysUsed,
  isFoodType, isSafetyFoodType, isUnreadableName, knownIngredient, knownNameMeatWords, noFridgeLimit, readFridgeLimit,
  stricterNameClock, unrecognizedSafetyFood, unrecognizedSafetyRule
} from './nameSafety.js';
import { HISTORY_FIELDS, HISTORY_PURCHASE_FIELD, historyMayBeIncomplete, stampHistoryWrite, stampWrite } from './historyStamp.js';
import '../../../../shared/foodSafety.js';
import '../../../../shared/readyFoodContract.js';

const FoodSafety = globalThis.MealPrepFoodSafety;
const READY_FOOD_CONTRACT = globalThis.MealPrepReadyFoodContract;

export const PANTRY_STORAGE = Object.freeze(['fridge', 'freezer', 'counter']);
export const PREPARED_STORAGE = Object.freeze(['fridge', 'freezer']);
export const STOCK_LEVELS = Object.freeze(['full', 'ok', 'low', 'empty']);
export const PRINTED_DATE_KINDS = Object.freeze(['use-by', 'best-before']);
// D-094 (TASK-103): how a lot leaving the freezer was thawed. A cold-water or microwave thaw is usable
// on the thaw day only and is never refrozen raw.
export const THAW_METHODS = FoodSafety.THAW_METHODS;
export const MAX_FRIDGE_DAYS_BEFORE_FREEZE = 3650;
// The storage-history fields (D-094 item 2), written only here; historyAt marks them current
// (historyStamp.js).
export { HISTORY_FIELDS };
export const MAX_NAME_LENGTH = 200;
export const MAX_UNIT_LENGTH = 40;
export { FOOD_TYPES, FOOD_TYPE_CATEGORY };

function dbEntryByExactName(name) {
  const n = name.toLowerCase().trim();
  return FoodSafety.INGREDIENT_DB.find((i) => i.name.toLowerCase() === n) || null;
}

// The app's ingredientShelfLife(): exact-name INGREDIENT_DB value, else the category default.
function rawShelfLife(entry, category) {
  if (entry && entry.shelfLifeDays != null) return entry.shelfLifeDays;
  return FoodSafety.categoryShelfLife(category);
}

function readyFoodLife(storage) {
  return storage === 'freezer' ? READY_FOOD_CONTRACT.defaultFreezerLife : READY_FOOD_CONTRACT.defaultFridgeLife;
}

// Category for a new lot. Exact INGREDIENT_DB name first, then an exact alias (the shared
// stockIngredientEntry), so "chicken fillet" is stored as Protein and the app's Kitchen card applies
// the poultry limit. A name the ingredient list does not know that reads as raw meat, poultry or fish
// is stored as Protein (review SF2): the shared fridge limits apply only to category Protein, so
// "Chicken wings" or "Steak" then get their 2-3 day limit in the app and here. Any other unknown
// name gets '' (the app's manual Add with no match).
//
// D-093: a declared foodType sets the category of a name the ingredient list does not know
// (FOOD_TYPE_CATEGORY), and of a known name when the type is a safety type (only allowed when it is
// not looser than the name's shared class, foodTypeConflict), so the app's own read is as close to
// the declared type as it can be. A known name with no type or a non-safety type keeps its DB category.
function categoryFor(name, foodType) {
  const entry = knownIngredient(name);
  if (entry && !isSafetyFoodType(foodType)) return entry.category || '';
  if (isFoodType(foodType)) return FOOD_TYPE_CATEGORY[foodType];
  if (entry) return entry.category || '';
  return unrecognizedSafetyRule(name) ? 'Protein' : '';
}

// Raw meat, poultry, fish (and the other shared fridge safety classes, plus a meat or fish name the
// ingredient list does not know): storage and bought date must be stated, and never the counter.
// A declared safety foodType (D-093) is one too.
function needsStatedStorage(record, today) {
  return !noFridgeLimit(record, today) || unrecognizedSafetyFood(record.name) != null;
}

// The fridge shelf life of a lot leaving the freezer. A bridge-prepared frozen lot carries the
// ready-food freezer life (90); that value is read as the prepared signature whatever the raw item's
// life is (review MF2: prepared rice, pasta or peanut butter has a raw life above 90), and in the
// fridge it gets the ready-food fridge life, never longer than the raw item's. A lot whose shelf life
// is 90 for another reason only gets a shorter life, the safe direction. Any other lot gets the app's
// ingredientShelfLife() (exact-name DB value, else the category default).
function fridgeLifeFor(record, today) {
  let raw = rawShelfLife(dbEntryByExactName(String(record.name || '')), record.category);
  // Never longer than the name-only fridge limit (review 4 MF-2), as on the add path (the same
  // governing rule the read uses, review 7 MF-1).
  const nameOnly = governingNameRule(record);
  if (nameOnly && Number.isFinite(raw)) raw = Math.min(raw, nameOnly.days);
  // Nor longer than a declared safety type's fridge limit (D-093).
  const typed = foodTypeRule(record);
  if (typed && Number.isFinite(raw)) raw = Math.min(raw, typed.days);
  if (record.shelfLifeDays === READY_FOOD_CONTRACT.defaultFreezerLife) {
    return Math.min(READY_FOOD_CONTRACT.defaultFridgeLife, raw);
  }
  return raw;
}

export const CHECK_IN_APP = 'Ask the user to check the item in the app.';

// Shared by update_pantry_item and undo_request (review 3 MF-A). A lot that is not usable now never
// becomes usable by a chat change, and a lot with a warning now (expired, unknown, past its estimate
// or best-before) never loses it. Returns the current verdict when `next` would read safer than
// `current`, else null.
const WARNING_STATUSES = ['expired', 'unknown', 'check'];

function readsSaferThan(current, next, today) {
  const now = readBackItem(current, today).safety;
  const after = readBackItem(next, today).safety;
  if ((now.usable !== true && after.usable === true) ||
      (WARNING_STATUSES.includes(now.status) && !WARNING_STATUSES.includes(after.status))) {
    return now;
  }
  return null;
}

// A fridge lot past the bridge's stricter name clock that the shared rules alone would still call
// usable. (The bridge read now shows it expired too, review 5 MF-C; this keeps refusing the edit or
// undo that would leave it there, as before, while a correction the shared rules already read as
// expired is still made.)
function pastStricterLimit(record, today) {
  const clock = stricterNameClock(record, today);
  if (!clock || clock.daysLeft == null || clock.daysLeft >= 0) return false;
  try {
    return FoodSafety.pantryLotAvailable(record, today) === true;
  } catch {
    return false;
  }
}

function daysFromToday(day, today) {
  return isCalendarDay(day) ? FoodSafety.stockCalendarDay(day) - FoodSafety.stockCalendarDay(today) : null;
}

// Review 5 MF-B: a printed date on a fridge lot never runs past the bridge's name-only fridge clock
// where the shared rule is missing or looser (the shared read would otherwise follow the printed
// date). True when `printedDate` would end later than that clock, or the bought date is unknown.
function printedPastNameClock(record, printedDate, today) {
  const clock = stricterNameClock(record, today);
  if (!clock) return false;
  const left = daysFromToday(printedDate, today);
  return clock.daysLeft == null || left == null || left > clock.daysLeft;
}

// Review 7 should-fix 5, review 8 MF-B: a lot typed cooked whose NAME names raw poultry, fish or meat
// is held to the raw clock, whatever cooked / leftover words the name has (D-093: name words only
// tighten; there is no cooked yield). Its refusals say so and point to record_ready_food.
function cookedTypeNote(record, clock) {
  if (!record || record.foodType !== 'cooked' || !clock || clock.fromName !== true) return '';
  return ' Its foodType is "cooked", but the name "' + record.name + '" names raw poultry, fish or meat (' + clock.safetyClass +
    '), and cooked dishes containing meat or fish are held to the raw ' + clock.limitDays + '-day fridge clock in the pantry. ' +
    'Ask the user whether it is cooked; for ready-to-eat cooked food use record_ready_food instead.';
}

function printedPastClockError(name, clock, record) {
  return new ValidationError('unsafe_printed_date: "' + name + '" looks like raw meat, poultry or fish (' + clock.safetyClass + ', ' +
    clock.limitDays + '-day fridge limit), and the printed date would make it read as good for longer than that limit allows ' +
    'from its bought date, so it is refused.' + cookedTypeNote(record, clock) + ' ' + CHECK_IN_APP,
  { field: 'printedDate', code: 'unsafe_printed_date' });
}

function unsafeCounterError(name) {
  return new ValidationError('unsafe_storage: "' + name + '" looks like raw meat, poultry or fish, or a food the bridge cannot ' +
    'classify, so it is not recorded on the counter (it needs the fridge or the freezer). ' + CHECK_IN_APP,
  { field: 'storage', code: 'unsafe_storage' });
}

function unrecognizedFoodError(name, unknownFood) {
  return new ValidationError('unrecognized_food: "' + name + '" looks like ' + unknownFood + ' food, but the shared food-safety ' +
    'rules have no fridge safety limit for that name, so it is not recorded in the fridge from chat. It can be recorded in ' +
    'the freezer. ' + CHECK_IN_APP, { field: 'name', code: 'unrecognized_food' });
}

const FOOD_TYPE_CHOICES = 'raw-meat, raw-poultry, raw-seafood, cured-meat, cooked, produce, dairy, eggs, bread-grain, pantry, condiment';

function unreadableNameError(name) {
  return new ValidationError('unreadable_name: "' + name + '" mixes Latin letters with Cyrillic or Greek look-alike letters, so ' +
    'the bridge cannot read what food it is. Ask the user to retype the name in plain letters, then try again.',
  { field: 'name', code: 'unreadable_name' });
}

function knownNameNeedsFoodTypeError(name, words) {
  return new ValidationError('needs_food_type: "' + name + '" is in the app\'s ingredient list as a canned or shelf item with no ' +
    'fridge safety limit, but its name reads as ' + words.safetyClass + ' food, so in the fridge chat must say what kind of food ' +
    'it is (an opened can of it is "cooked"; a raw cut is raw-meat, raw-poultry or raw-seafood). Ask the user what kind of food ' +
    'it is - one of: ' + FOOD_TYPE_CHOICES + ' - and send foodType; never guess.', { field: 'foodType', code: 'needs_food_type' });
}

function needsFoodTypeError(name) {
  return new ValidationError('needs_food_type: the app\'s ingredient list does not know "' + name + '", so chat must say what kind ' +
    'of food it is. Ask the user what kind of food it is - one of: ' + FOOD_TYPE_CHOICES + ' - and send foodType. Send it ' +
    'without asking only when the user\'s own words make it plain; never guess.', { field: 'foodType', code: 'needs_food_type' });
}

function foodTypeConflictError(name, foodType, conflict, why) {
  return new ValidationError('food_type_conflict: "' + name + '" reads as ' + conflict.reads + ' food (a ' + conflict.limitDays +
    '-day fridge limit), so foodType "' + foodType + '" ' + why + '. Ask the user what kind of food it is; if the bridge has it ' +
    'wrong, ask the user to record or check the item in the app.', { field: 'foodType', code: 'food_type_conflict' });
}

function useReadyFoodError(name) {
  return new ValidationError('use_ready_food: "' + name + '" is cooked ready-to-eat food, which goes to ready food, not the pantry. ' +
    'Record it with record_ready_food (with its cookedDate); to move a cooked lot that is already in the pantry, send ' +
    'record_ready_food with consume naming that lot. Nothing was changed.', { field: 'foodType', code: 'use_ready_food' });
}

function requireFoodType(value) {
  if (value !== undefined && !isFoodType(value)) {
    throw new ValidationError('foodType must be one of: ' + FOOD_TYPE_CHOICES + '.', { field: 'foodType' });
  }
}

function sameText(a, b) {
  return typeof a === 'string' && typeof b === 'string' && a.trim().toLowerCase() === b.trim().toLowerCase();
}

// Storage as the shared default path reads it: the stored value, else INGREDIENT_DB's.
export function effectiveStorage(p) {
  if (PANTRY_STORAGE.includes(p.storage)) return p.storage;
  try { return FoodSafety.defaultInferStorage(p.name) || null; } catch { return null; }
}

// get_inventory's item for this record (same safety computation), plus the stored shelf life.
export function readBackItem(record, today) {
  const [item] = listInventoryWithSafety([record], today);
  return Object.assign(item, {
    shelfLifeDays: typeof record.shelfLifeDays === 'number' && Number.isFinite(record.shelfLifeDays) ? record.shelfLifeDays : null,
    foodType: isFoodType(record.foodType) ? record.foodType : null,
    storageHistory: storageHistoryOf(record)
  });
}

// D-094: the stored storage history as the write results state it back (null = the lot has none).
// Only well-formed values are stated back; anything else reads as null.
function storageHistoryOf(record) {
  if (!HISTORY_FIELDS.some((key) => Object.hasOwn(record, key))) return null;
  return {
    fridgeDaysUsed: hasFridgeDaysUsed(record) ? record.fridgeDaysUsed : null,
    fridgeSince: isCalendarDay(record.fridgeSince) ? record.fridgeSince : null,
    frozenOn: isCalendarDay(record.frozenOn) ? record.frozenOn : null,
    thawMethod: THAW_METHODS.includes(record.thawMethod) ? record.thawMethod : null
  };
}

function requireFridgeDaysBeforeFreeze(value) {
  if (value !== undefined && (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 0 || value > MAX_FRIDGE_DAYS_BEFORE_FREEZE)) {
    throw new ValidationError('fridgeDaysBeforeFreeze must be a whole number of days from 0 to ' + MAX_FRIDGE_DAYS_BEFORE_FREEZE +
      ' (0 = frozen the day it was bought).', { field: 'fridgeDaysBeforeFreeze' });
  }
}

function dayNumber(day) {
  return FoodSafety.stockCalendarDay(day);
}

function needsStorageHistoryError(name, why, ask, how) {
  return new ValidationError('needs_storage_history: "' + name + '" ' + why + ' Ask the user how many days it was in the fridge ' +
    (ask || 'before it was frozen (0 if it was frozen the day it was bought)') + ' and ' +
    (how || 'send fridgeDaysBeforeFreeze as a whole number') + '; never guess.', { field: 'fridgeDaysBeforeFreeze', code: 'needs_storage_history' });
}

// TASK-103 review 3 (MF-1): the bought date a lot's recorded fridge days were counted from - the
// historyPurchaseDate written with the history, else (history written before that field) the stored
// purchaseDate.
function historyCountedFrom(record) {
  return isCalendarDay(record[HISTORY_PURCHASE_FIELD]) ? record[HISTORY_PURCHASE_FIELD] : record.purchaseDate;
}

// The days from `bought` up to the bought date the recorded fridge days were counted from, which the
// history never counted: { from, to, max } (max = the largest answer, every day partly in the fridge
// counted whole, so both ends can count), or null when the lot has no recorded fridge days or `bought`
// is not earlier. A lot with no recorded fridge days needs no such question: its fridge clock is the
// purchase-date clock, and its thaw asks for the days since it was bought.
function uncountedSpan(record, bought) {
  if (!hasFridgeDaysUsed(record) || !isCalendarDay(bought)) return null;
  const to = historyCountedFrom(record);
  if (!isCalendarDay(to) || bought >= to) return null;
  return { from: bought, to, max: dayNumber(to) - dayNumber(bought) + 1 };
}

function spanAsk(span) {
  return 'between ' + span.from + ' and ' + span.to + ' (0 if it was in the freezer all that time; a day partly in the fridge ' +
    'counts as a whole day, so from 0 to ' + span.max + ')';
}

// The app moved the bought date earlier after chat recorded the history (the record's purchaseDate is
// before historyPurchaseDate): a chat freeze or thaw first asks about the uncounted days, answered by a
// bought-date correction (update_pantry_item with the current boughtDate and fridgeDaysBeforeFreeze),
// so the answer is never taken for the freeze's or thaw's own question.
export function uncountedSpanError(name, record, move) {
  const span = uncountedSpan(record, record.purchaseDate);
  if (!span) return null;
  return needsStorageHistoryError(name, 'has storage history recorded from chat counted from its bought date ' + span.to + ', but ' +
    'its bought date was changed to ' + span.from + ' in the app since, so the fridge days between those days were never ' +
    'counted; they still count. ' + move + ' is not recorded until they are.', spanAsk(span),
  'send that number as fridgeDaysBeforeFreeze in a separate update_pantry_item call with boughtDate "' + span.from + '" (its ' +
    'bought date as it is now) and no storage change, then send this move again');
}

// The fridge days before a thaw, counted from the bought day: the question with its range (both the
// bought day and the thaw day can count, a day partly in the fridge counting as a whole day).
function boughtAsk(bought, thawDay) {
  return 'before it was frozen (0 if it was frozen the day it was bought; a day partly in the fridge counts as a whole day, ' +
    'from 0 to ' + (dayNumber(thawDay) - dayNumber(bought) + 1) + ' between ' + bought + ' and the thaw day ' + thawDay + ')';
}

function requireName(name) {
  if (typeof name !== 'string' || !name.trim() || name.trim().length > MAX_NAME_LENGTH) {
    throw new ValidationError('name must be a non-blank string of ' + MAX_NAME_LENGTH + ' characters or fewer.', { field: 'name' });
  }
  return name.trim();
}

function requireOneOf(value, allowed, field) {
  if (value !== undefined && !allowed.includes(value)) {
    throw new ValidationError(field + ' must be one of: ' + allowed.join(', ') + '.', { field });
  }
}

function requirePrintedDate(value) {
  if (!isCalendarDay(value)) {
    throw new ValidationError('printedDate must be a real calendar day in YYYY-MM-DD form.', { field: 'printedDate' });
  }
}

function requireBoolean(value, field) {
  if (value !== undefined && typeof value !== 'boolean') {
    throw new ValidationError(field + ' must be true or false.', { field });
  }
}

// Everything add_pantry_item can check without the stored document (run before any Firestore
// access, then again inside addPantryItem).
export function validateAddPantryItemArgs(args, today) {
  requireHouseholdDay(today);
  const name = requireName(args.name);
  // Review 7 should-fix 2: a name mixing Latin and Cyrillic/Greek letters is never read (or stored).
  if (isUnreadableName(name)) throw unreadableNameError(name);
  if (args.quantity !== undefined && args.quantity !== null &&
      (typeof args.quantity !== 'number' || !Number.isFinite(args.quantity) || args.quantity <= 0 || args.quantity > Number.MAX_SAFE_INTEGER)) {
    throw new ValidationError('quantity must be a finite number > 0, or left out when the amount is not known.', { field: 'quantity' });
  }
  if (args.unit !== undefined && (typeof args.unit !== 'string' || !args.unit.trim() || args.unit.trim().length > MAX_UNIT_LENGTH)) {
    throw new ValidationError('unit must be a non-blank string of ' + MAX_UNIT_LENGTH + ' characters or fewer.', { field: 'unit' });
  }
  requireOneOf(args.storage, PANTRY_STORAGE, 'storage');
  validateBoughtDate(args.boughtDate, today);
  if (args.printedDate !== undefined) requirePrintedDate(args.printedDate);
  requireOneOf(args.printedDateKind, PRINTED_DATE_KINDS, 'printedDateKind');
  if (args.printedDateKind !== undefined && args.printedDate === undefined) {
    throw new ValidationError('printedDateKind needs printedDate (the date printed on the pack).', { field: 'printedDateKind' });
  }
  requireBoolean(args.staple, 'staple');
  requireOneOf(args.level, STOCK_LEVELS, 'level');
  requireBoolean(args.prepared, 'prepared');
  requireBoolean(args.confirmNewLot, 'confirmNewLot');
  // D-094: the fridge days a lot used before it went into the freezer, only for a freezer lot, and
  // never more days than it has had since it was bought.
  requireFridgeDaysBeforeFreeze(args.fridgeDaysBeforeFreeze);
  if (args.fridgeDaysBeforeFreeze !== undefined) {
    if (args.storage !== 'freezer') {
      throw new ValidationError('fridgeDaysBeforeFreeze goes with storage: "freezer" (the fridge days it used before it was frozen).', { field: 'fridgeDaysBeforeFreeze' });
    }
    // TASK-103 review 3 (should-fix 1): the same range as every other storage-history question - a day
    // partly in the fridge counts as a whole day, so from 0 to (today - bought day + 1).
    const bought = args.boughtDate !== undefined ? args.boughtDate : today;
    const maxGiven = dayNumber(today) - dayNumber(bought) + 1;
    if (args.fridgeDaysBeforeFreeze > maxGiven) {
      throw new ValidationError('fridgeDaysBeforeFreeze (' + args.fridgeDaysBeforeFreeze + ') is more days than it can have been in ' +
        'the fridge since it was bought (' + bought + '): from 0 to ' + maxGiven + ', a day partly in the fridge counting as a whole ' +
        'day. Ask the user again how many days it was in the fridge before it was frozen.', { field: 'fridgeDaysBeforeFreeze' });
    }
  }
  // D-093: a name the ingredient list does not know (name or alias) must say what kind of food it is,
  // and a declared type never reads looser than the name.
  requireFoodType(args.foodType);
  // D-094 item 6 (TASK-100): cooked ready-to-eat food belongs in ready food, never a new pantry lot.
  if (args.foodType === 'cooked') throw useReadyFoodError(name);
  const entry = knownIngredient(name);
  if (!entry && args.foodType === undefined) throw needsFoodTypeError(name);
  // Review 7 should-fix 1: a known canned/shelf name whose words read as raw meat or fish ("Tuna
  // flakes", "Corned beef") needs a type in the fridge; on the counter or in the freezer it does not.
  const storageFor = args.storage !== undefined ? args.storage : effectiveStorage({ name });
  const knownWords = storageFor === 'fridge' ? knownNameMeatWords(name, today) : null;
  if (knownWords && args.foodType === undefined) throw knownNameNeedsFoodTypeError(name, knownWords);
  const conflict = foodTypeConflict({ name, category: entry ? (entry.category || '') : '', storage: storageFor }, args.foodType, today);
  if (conflict) {
    throw foodTypeConflictError(name, args.foodType, conflict, entry && !knownWords
      ? 'would give it a longer fridge time than the app\'s ingredient list allows (the list knows this name: leave foodType out)'
      : 'does not match it');
  }
  if (args.prepared === true) {
    if (args.storage === undefined) {
      throw new ValidationError('needs_storage: a prepared ingredient ("' + name + '") must say where it is kept (fridge or freezer). ' +
        'Ask the user; do not guess.', { field: 'storage', code: 'needs_storage' });
    }
    if (!PREPARED_STORAGE.includes(args.storage)) {
      throw new ValidationError('A prepared ingredient is kept in the fridge or the freezer, not on the counter. Ask the user where it is.', { field: 'storage' });
    }
  }
  return name;
}

function newLotId(pantry, deletionsPantry, nowMs, random) {
  const taken = new Set((pantry || []).filter((p) => p && readableId(p.id)).map((p) => String(p.id)));
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const id = 'buy_' + nowMs + '_' + random().toString(36).slice(2, 7);
    if (!taken.has(id) && !(deletionsPantry && Object.hasOwn(deletionsPantry, id))) return id;
  }
  throw new Error('Could not mint a new pantry id.');
}

// add_pantry_item: one new lot, shaped like the app's manual Add. Returns the new pantry array, the
// stored record, the read-back item and where the storage came from.
export function addPantryItem(pantry, deletionsPantry, args, { today, nowMs, random = Math.random }) {
  const name = validateAddPantryItemArgs(args, today);
  if (typeof nowMs !== 'number' || !Number.isFinite(nowMs)) throw new Error('A finite clock is required.');
  const entry = dbEntryByExactName(name);
  const foodType = args.foodType;
  const category = categoryFor(name, foodType);
  const purchaseDate = args.boughtDate !== undefined ? args.boughtDate : today;
  const probe = { name, category, purchaseDate };
  if (foodType !== undefined) probe.foodType = foodType;
  const safetyLot = needsStatedStorage(probe, today);

  let storage = args.storage;
  let storageSource = 'given';
  if (storage === undefined) {
    if (safetyLot) {
      throw new ValidationError('needs_storage: "' + name + '" looks like raw meat, poultry or fish, or a food the bridge cannot ' +
        'classify, so its storage is never guessed. Ask the user whether it is in the fridge or the freezer, and send storage.',
      { field: 'storage', code: 'needs_storage' });
    }
    storage = effectiveStorage({ name });
    storageSource = 'inferred';
    if (!storage) {
      throw new ValidationError('needs_storage: the app\'s ingredient list does not say where "' + name + '" is kept. Ask the user ' +
        'whether it is in the fridge, the freezer or on the counter, and send storage.', { field: 'storage', code: 'needs_storage' });
    }
  }
  if (storage === 'counter' && safetyLot) throw unsafeCounterError(name);

  if (args.boughtDate === undefined && safetyLot) {
    throw new ValidationError('needs_bought_date: "' + name + '" has a fridge safety limit (raw meat, poultry, fish or a cooked ' +
      'leftover), so its bought date is never assumed. Ask the user what day it was bought and send boughtDate (YYYY-MM-DD); use ' +
      'today only if they said "today" or "just bought".', { field: 'boughtDate', code: 'needs_bought_date' });
  }

  if (storage === 'fridge') {
    const unknownFood = unrecognizedSafetyFood(name);
    if (unknownFood && noFridgeLimit(probe, today)) throw unrecognizedFoodError(name, unknownFood);
    const fridge = fridgeClock(probe, today);
    if (fridge && fridge.daysLeft != null && fridge.daysLeft < 0) {
      throw new ValidationError('past_safety_limit: "' + name + '" bought on ' + purchaseDate + ' is past its ' + fridge.limitDays +
        '-day fridge safety limit (' + fridge.safetyClass + ') today, so it is not recorded as fridge stock.' + cookedTypeNote(probe, fridge) +
        ' Tell the user it should not be eaten if it is raw; if it was frozen in time, record it with storage freezer and ' +
        'fridgeDaysBeforeFreeze (the days it was in the fridge before freezing).',
      { field: 'boughtDate', code: 'past_safety_limit' });
    }
    // Review 5 MF-B: a printed date never runs past the bridge's stricter fridge clock.
    if (args.printedDate !== undefined && printedPastNameClock(probe, args.printedDate, today)) {
      throw printedPastClockError(name, stricterNameClock(probe, today), probe);
    }
  }

  let shelfLifeDays = rawShelfLife(entry, category);
  // A name the ingredient list does not know never keeps a shelf life longer than its name-only
  // fridge limit ("pork mince": 2 days, not the 3-day Protein default). The governing rule is the one
  // the read applies (review 8 MF-B: no cooked yield, "Cooked chicken curry" is 2 days).
  const nameOnly = governingNameRule(probe);
  if (nameOnly) shelfLifeDays = Math.min(shelfLifeDays, nameOnly.days);
  // A declared safety type in the fridge: its fridge limit (D-093).
  if (storage === 'fridge' && isSafetyFoodType(foodType)) shelfLifeDays = Math.min(shelfLifeDays, foodTypeDays(foodType));
  if (args.prepared === true) {
    // Frozen prepared food keeps the ready-food freezer life (freezing is what makes it last; the
    // raw item's fridge life does not apply), with or without a printed date (review 3 MF-B): the
    // printed date governs the read while it is set, and the 90-day value stays the prepared
    // signature, so a later printed-date clear plus a move to the fridge still needs the thaw day
    // and is capped at the fridge life (fridgeLifeFor). In the fridge the ready-food life is never
    // longer than the raw item's own life.
    if (storage === 'freezer') shelfLifeDays = readyFoodLife('freezer');
    else shelfLifeDays = Math.min(readyFoodLife(storage), shelfLifeDays);
  }

  let staple;
  if (args.staple !== undefined) staple = args.staple;
  else if (entry) staple = !!entry.isStaple;
  // An unknown name typed pantry or condiment gets category Pantry, which the app's own rule would read
  // as a staple (isStaple) with no stock level; it stays counted as before unless the user said
  // staple, so the flag is stored.
  else if (category === 'Pantry') staple = false;
  if (args.level !== undefined && staple !== true) {
    throw new ValidationError('level is only for staples (tracked by stock level). Send staple: true with it, or leave level out.', { field: 'level' });
  }

  const quantity = typeof args.quantity === 'number' ? args.quantity : null;
  const unit = args.unit !== undefined ? args.unit.trim() : (entry && entry.unit ? entry.unit : '');
  const record = {
    id: newLotId(pantry, deletionsPantry, nowMs, random),
    name,
    category,
    purchaseDate,
    shelfLifeDays,
    storage,
    quantity,
    unit
  };
  if (foodType !== undefined) record.foodType = foodType;
  if (staple !== undefined) record.staple = staple;
  if (staple === true) record.stockLevel = args.level !== undefined ? args.level : 'full';
  if (args.printedDate !== undefined) {
    record.expiryDate = args.printedDate;
    record.dateMode = 'expiry';
    if (args.printedDateKind === 'best-before') record.printedDateKind = 'best-before';
  }
  record.updatedAt = new Date(nowMs).toISOString();

  // D-094: a safety lot registered straight into the freezer starts its freezer stint today with the
  // fridge days it used before freezing: 0 when bought today, else the user's fridgeDaysBeforeFreeze.
  if (storage === 'freezer' && safetyLot) {
    if (purchaseDate !== today && args.fridgeDaysBeforeFreeze === undefined) {
      throw needsStorageHistoryError(name, 'was bought on ' + purchaseDate + ' and is being recorded in the freezer, so the fridge ' +
        'days it used before freezing still count once it thaws.', 'before it was frozen (0 if it was frozen the day it was bought; ' +
        'a day partly in the fridge counts as a whole day, from 0 to ' + (dayNumber(today) - dayNumber(purchaseDate) + 1) +
        ' between ' + purchaseDate + ' and today ' + today + ')');
    }
    record.fridgeDaysUsed = args.fridgeDaysBeforeFreeze !== undefined ? args.fridgeDaysBeforeFreeze : 0;
    record.frozenOn = today;
    stampHistoryWrite(record, record.updatedAt);
  }

  if (args.confirmNewLot !== true) {
    // Only two different printed dates, both present, make a different lot. A printed date missing
    // on either side is unknown, not different (review SF1), so it is still asked about. A lot with a
    // printed date on either side is never merged by add_stock (it has no printed-date input), so
    // only a separate lot is offered then.
    const newPrinted = args.printedDate !== undefined ? args.printedDate : null;
    const twins = (pantry || []).filter((p) => isStoredRecord(p) && readableId(p.id) && sameText(p.name, name) &&
      p.purchaseDate === purchaseDate && effectiveStorage(p) === storage &&
      (printedDateOf(p) === newPrinted || printedDateOf(p) == null || newPrinted == null) &&
      !(deletionsPantry && Object.hasOwn(deletionsPantry, String(p.id))));
    if (twins.length) {
      const ids = twins.map((p) => '"' + String(p.id) + '"').join(', ');
      const anyPrinted = newPrinted != null || twins.some((p) => printedDateOf(p) != null);
      const where = '"' + name + '" bought ' + purchaseDate + ' and stored in the ' + storage +
        (newPrinted ? ' with printed date ' + newPrinted : '') + ' is already recorded (ingredientId ' + ids + '). ';
      const message = anyPrinted
        ? where + 'Ask the user whether this is a separate lot; if so, call add_pantry_item again with confirmNewLot: true (and a ' +
          'new requestId). add_stock cannot be used for a lot with a printed date.'
        : where + 'Ask the user which they mean: 1) more of that same lot -> add_stock with that ingredientId; or 2) a separate lot ' +
          '-> call add_pantry_item again with confirmNewLot: true (and a new requestId).';
      throw new AmbiguousError(message, { field: 'name', code: 'ambiguous', existing: twins.map((p) => String(p.id)) });
    }
  }

  return {
    pantry: (pantry || []).concat([record]),
    record,
    item: readBackItem(record, today),
    storageSource
  };
}

// The printed date a lot is tracked by, or null.
function printedDateOf(p) {
  return p.dateMode === 'expiry' && typeof p.expiryDate === 'string' && p.expiryDate ? p.expiryDate : null;
}

// Everything update_pantry_item can check without the stored document.
export function validateUpdatePantryItemArgs(args, today) {
  requireHouseholdDay(today);
  if (typeof args.ingredientId !== 'string' || !args.ingredientId.trim()) {
    throw new ValidationError('ingredientId must be a non-blank string.', { field: 'ingredientId' });
  }
  requireOneOf(args.storage, PANTRY_STORAGE, 'storage');
  validateBoughtDate(args.boughtDate, today);
  if (args.printedDate !== undefined && args.printedDate !== null) requirePrintedDate(args.printedDate);
  requireOneOf(args.printedDateKind, PRINTED_DATE_KINDS, 'printedDateKind');
  if (args.printedDateKind !== undefined && args.printedDate === null) {
    throw new ValidationError('printedDateKind cannot be set while clearing printedDate.', { field: 'printedDateKind' });
  }
  if (args.thawedToday !== undefined && args.thawedToday !== true) {
    throw new ValidationError('thawedToday is only sent as true (the item was moved from the freezer to the fridge today).', { field: 'thawedToday' });
  }
  // D-094: the thaw day is thawedToday or thawedOn (a real day, not in the future); the method is one
  // of THAW_METHODS. A thaw never moves the bought date (bought_date_not_thaw).
  if (args.thawedOn !== undefined) {
    if (!isCalendarDay(args.thawedOn)) {
      throw new ValidationError('thawedOn must be a real calendar day in YYYY-MM-DD form (the day it moved from the freezer to the fridge).', { field: 'thawedOn' });
    }
    if (args.thawedOn > today) {
      throw new ValidationError('thawedOn ' + args.thawedOn + ' is after today (' + today + ' in the household time zone). Ask the user which day ' +
        'it moved from the freezer to the fridge.', { field: 'thawedOn' });
    }
    if (args.thawedToday !== undefined) {
      throw new ValidationError('Send thawedToday or thawedOn, not both.', { field: 'thawedOn' });
    }
  }
  requireOneOf(args.thawMethod, THAW_METHODS, 'thawMethod');
  requireFridgeDaysBeforeFreeze(args.fridgeDaysBeforeFreeze);
  const thawKeys = thawKeysOf(args);
  if (thawKeys.length && args.storage !== 'fridge') {
    throw new ValidationError(thawKeys[0] + ' goes with storage: "fridge" (moving an item out of the freezer).', { field: thawKeys[0] });
  }
  if (thawKeys.length && args.boughtDate !== undefined) throw boughtDateNotThawError();
  requireFoodType(args.foodType);
  const changes = ['storage', 'boughtDate', 'printedDate', 'printedDateKind', 'foodType'].concat(thawKeys).filter((key) => args[key] !== undefined);
  if (!changes.length) {
    throw new ValidationError('Nothing to change: send at least one of storage, boughtDate, printedDate, printedDateKind, thawedToday, ' +
      'thawedOn, thawMethod or foodType.', { field: 'ingredientId' });
  }
}

// The thaw fields sent. fridgeDaysBeforeFreeze is one of them, except with storage: "freezer", where
// it answers a freeze's needs_storage_history (D-094, TASK-103: stale history at a chat freeze), and
// with a boughtDate and no storage, where it answers a bought-date correction's (review 3 MF-1).
function thawKeysOf(args) {
  const keys = ['thawedToday', 'thawedOn', 'thawMethod'];
  if (args.storage !== 'freezer' && !answersBoughtCorrection(args)) keys.push('fridgeDaysBeforeFreeze');
  return keys.filter((key) => args[key] !== undefined);
}

function answersBoughtCorrection(args) {
  return args.boughtDate !== undefined && args.storage === undefined && args.fridgeDaysBeforeFreeze !== undefined &&
    ['thawedToday', 'thawedOn', 'thawMethod'].every((key) => args[key] === undefined);
}

function boughtDateNotThawError(name) {
  return new ValidationError('bought_date_not_thaw: ' + (name ? '"' + name + '" is moving from the freezer to the fridge, and ' : '') +
    'a thaw never changes the bought date (fridge time used before freezing still counts). Send the day it moved to the fridge as ' +
    'thawedOn (or thawedToday: true) and leave boughtDate out. If the bought date itself is wrong, correct it in a separate call ' +
    '(only to an earlier day) or ask the user to check the item in the app.',
  { field: 'boughtDate', code: 'bought_date_not_thaw' });
}

const EDITED_FIELDS = ['storage', 'purchaseDate', 'expiryDate', 'dateMode', 'printedDateKind', 'shelfLifeDays', 'foodType'].concat(HISTORY_FIELDS, [HISTORY_PURCHASE_FIELD]);

function pastLimitError(name, clock, when, record) {
  if (clock.daysLeft == null) {
    return new ValidationError('unknown_bought_date: "' + name + '" looks like raw meat, poultry or fish, or a food the bridge cannot ' +
      'classify, and its bought date is not known, so ' + when + ' cannot be done from chat. ' + CHECK_IN_APP,
    { field: 'boughtDate', code: 'unknown_bought_date' });
  }
  return new ValidationError('past_safety_limit: "' + name + '" is past its ' + clock.limitDays + '-day fridge safety limit (' +
    clock.safetyClass + '), so ' + when + ' is refused: freezing or moving it does not make it safe again.' + cookedTypeNote(record, clock) +
    ' Tell the user it should not be eaten if it is raw. ' + CHECK_IN_APP, { field: 'storage', code: 'past_safety_limit' });
}

// Review 8 should-fix 1: the fridge limit of the declared type a name's raw class belongs to (poultry
// and seafood: raw-poultry / raw-seafood, 2 days; a fish-or-meat word: 2; ground, whole cuts, variety
// meat and raw sausage: raw-meat, 3; cured: cured-meat, 3).
const TWO_DAY_TYPE_CLASSES = ['poultry', 'seafood', 'fish-or-meat'];
function nameClassTypeDays(safetyClass) {
  return TWO_DAY_TYPE_CLASSES.includes(safetyClass) ? 2 : 3;
}

export function expiredCannotFreezeError(name, why, note) {
  return new ValidationError('expired_cannot_freeze: "' + name + '" cannot be frozen: ' + why + '. Freezing does not make it safe ' +
    'again.' + note + ' Tell the user it should not be eaten if it is raw. ' + CHECK_IN_APP, { field: 'storage', code: 'expired_cannot_freeze' });
}

export function cookBeforeRefreezingError(name, method) {
  return new ValidationError('cook_before_refreezing: "' + name + '" was thawed ' + (method === 'microwave' ? 'in the microwave' : 'in cold water') +
    ', so it must be cooked before it goes back in the freezer (raw food thawed that way is never refrozen). Tell the user to ' +
    'cook it first; the cooked dish can be recorded with record_ready_food.', { field: 'storage', code: 'cook_before_refreezing' });
}

// D-094 item 3: a raw lot whose latest thaw was cold-water or microwave. Raw = any fridge safety
// class but a cooked leftover (no clock reads as raw). The class is read as if the lot sat in the
// fridge, so a frozen lot is judged the same way.
export function lastThawQuickRaw(record, today) {
  if (!FoodSafety.QUICK_THAW_METHODS.includes(record.thawMethod)) return false;
  const clock = fridgeClock(Object.assign({}, record, { storage: 'fridge' }), today);
  return !clock || clock.safetyClass !== 'cooked-leftover';
}

// Such a lot leaving the fridge for the freezer (cook_before_refreezing).
function refreezesQuickThaw(record, fromStorage, today) {
  return fromStorage === 'fridge' && lastThawQuickRaw(record, today);
}

// D-094 item 4: the fridge days a lot has used by today, as the read counts them: the recorded days
// plus the current stint from fridgeSince when the history is complete; otherwise the recorded days
// (if any) plus every day since it was bought (the conservative purchase-date stint).
// D-094 addendum (S1): a stint that began with a thaw (fridgeSince) counts at least 1 day, so a
// same-day thaw -> refreeze adds 1 and freeze-thaw cycles on one day never leave fridge time
// unbounded. A lot bought and frozen the same day (no fridgeSince) still adds 0.
export function fridgeDaysUsedNow(record, today) {
  const history = FoodSafety.pantryFridgeHistory(record, today);
  if (history) {
    return history.sinceDay === dayNumber(today) ? Math.max(history.daysUsed, history.fridgeDaysUsed + 1) : history.daysUsed;
  }
  // Incomplete history: every day since it was bought (or since a recorded freeze before that), at
  // least 1 when the lot carries a thaw or freeze marker (it came out of the freezer: S1).
  const start = isCalendarDay(record.frozenOn) ? Math.min(dayNumber(record.purchaseDate), dayNumber(record.frozenOn)) : dayNumber(record.purchaseDate);
  const stint = dayNumber(today) - start;
  const thawed = isCalendarDay(record.fridgeSince) || isCalendarDay(record.frozenOn);
  return (hasFridgeDaysUsed(record) ? record.fridgeDaysUsed : 0) + (thawed ? Math.max(1, stint) : stint);
}

// D-094 (TASK-103, tech-lead decision after round 3; owner rule: unknown or conflicting information
// fails conservatively, freezing never erases history): a chat freeze over storage history the app
// may have changed since chat wrote it (historyMayBeIncomplete) - the same rule as the thaw. The app
// may have frozen and thawed the lot in between, which leaves the record looking like one fridge
// stint; each such trip can hold a fridge day the calendar count cannot see (chat thaw D13, app
// freeze D15, app thaw D15, chat freeze D15: the calendar says 2 days, the same moves from chat 3).
// The stint is the one since the chat thaw (fridgeSince) or the chat freeze (frozenOn) the record
// shows; null when the history is current, absent, or names no such day up to today.
export function staleFreezeStint(record, today) {
  if (!historyMayBeIncomplete(record)) return null;
  for (const [day, what] of [[record.fridgeSince, 'thawed'], [record.frozenOn, 'frozen']]) {
    if (isCalendarDay(day) && day <= today) return { day, what };
  }
  return null;
}

// The fridge days a chat freeze records: `used` (the calendar count, fridgeDaysUsedNow) unless the
// history is stale. Then the user's count of the fridge days since the stint began - every day partly
// in the fridge counted whole, from 0 to (today - that day + 1), a stint that began with a thaw at
// least 1 - is ADDED to the recorded days, and the stricter of that and the calendar count is kept.
// It is asked for (needs_storage_history) unless the calendar count already covers the largest
// answer the user could give (a stint begun today), so asking could not make it stricter. A count
// that puts the lot past its fridge limit is expired_cannot_freeze. fridgeDaysBeforeFreeze sent with
// any other freeze is refused (it answers only this question).
function staleFreezeDays(record, next, name, used, given, today) {
  const stint = staleFreezeStint(record, today);
  if (!stint) {
    if (given !== undefined) {
      throw new ValidationError('fridgeDaysBeforeFreeze goes with a move to the freezer only when chat asked for it ' +
        '(needs_storage_history); "' + name + '" has no changed storage history to ask about, so send the move without it.',
      { field: 'fridgeDaysBeforeFreeze' });
    }
    return used;
  }
  const base = hasFridgeDaysUsed(record) ? record.fridgeDaysUsed : 0;
  const maxGiven = dayNumber(today) - dayNumber(stint.day) + 1;
  const range = 'a stint that began with a thaw counts at least 1 day, and a day partly in the fridge counts as a whole day, ' +
    'so from 0 to ' + maxGiven + ' between ' + stint.day + ' and today ' + today;
  const ask = 'since it was ' + stint.what + ' on ' + stint.day + ', counting today (' + range + ')';
  if (given === undefined) {
    if (used >= base + maxGiven) return used;
    const recorded = '(recorded from chat, ' + base + ' fridge day' + (base === 1 ? '' : 's') + ' used before that)';
    throw needsStorageHistoryError(name, stint.what === 'thawed'
      ? 'was thawed on ' + stint.day + ' ' + recorded + ', but it has been changed in the app since chat recorded that, so it ' +
        'may have gone back into the freezer and out again in between; every fridge day since that thaw still counts once it ' +
        'is frozen.'
      : 'was frozen on ' + stint.day + ' ' + recorded + ' and is in the fridge now, moved there in the app, maybe more than ' +
        'once; every fridge day since then still counts once it is frozen again.', ask);
  }
  if (given > maxGiven) {
    throw needsStorageHistoryError(name, 'was ' + stint.what + ' on ' + stint.day + ' and is being frozen on ' + today + ', so it ' +
      'can have been in the fridge on at most ' + maxGiven + ' day' + (maxGiven === 1 ? '' : 's') + ' since then (from 0 to ' +
      maxGiven + '), not ' + given + '.', ask);
  }
  // The calendar count already counts a stint that began with a thaw at least 1 day (S1), so an
  // answer of 0 ("the same day") is never below it.
  const counted = Math.max(used, base + given);
  const clock = fridgeClock(Object.assign({}, next, { storage: 'fridge' }), today);
  if (clock && counted > clock.limitDays) {
    throw expiredCannotFreezeError(name, 'with the ' + given + ' fridge day' + (given === 1 ? '' : 's') + ' since it was ' + stint.what +
      ' on ' + stint.day + ' it has used ' + counted + ' fridge days, past its ' + clock.limitDays + '-day fridge safety limit (' +
      clock.safetyClass + ')', cookedTypeNote(next, clock));
  }
  return counted;
}

// update_pantry_item: correct storage and dates of one existing lot. Never changes name, amount,
// staple flag or level. Returns unchanged:true (no write) when the values already match.
//
// Food safety (D3): an edit never makes raw meat, poultry or fish (or a meat or fish name the
// ingredient list does not know) read safer than it is:
//   - it never goes on the counter (unsafe_storage);
//   - it never leaves the fridge (or the counter) for the freezer while past its fridge limit or with
//     no known bought date (past_safety_limit / unknown_bought_date);
//   - its bought date only moves earlier, except when it leaves the freezer for the fridge with the
//     thaw day (thawedToday or boughtDate), which restarts the fridge clock (later_bought_date);
//   - a name the shared rules cannot place never moves into the fridge (unrecognized_food);
//   - it never enters the freezer while its verdict is not usable for any reason (not_usable);
//   - its printed date is never loosened once passed, nor past its fridge limit (unsafe_printed_date),
//     and never cleared while it is frozen (frozen_printed_date);
//   - it is never left in the fridge past the stricter fridge limit (fridgeClock) while the shared
//     read would call it usable (past_safety_limit).
// And for any lot: an edit never makes a lot that is not usable, or carries a warning, read usable
// or clean (unsafe_edit, the readsSaferThan rule undo shares), except the thaw restart and a
// storage-only change placing a lot whose only warning is its unknown storage.
// Any lot leaving the freezer for the fridge with a shelf life longer than its fridge life (a frozen
// prepared ingredient) needs the thaw day too, and its shelf life is capped at the fridge life.
export function updatePantryItem(pantry, deletionsPantry, args, { today, nowMs }) {
  validateUpdatePantryItemArgs(args, today);
  if (typeof nowMs !== 'number' || !Number.isFinite(nowMs)) throw new Error('A finite clock is required.');
  const ingredientId = args.ingredientId;
  const index = (pantry || []).findIndex((p) => p && readableId(p.id) && String(p.id) === String(ingredientId));
  if (index === -1 || (deletionsPantry && Object.hasOwn(deletionsPantry, String(ingredientId)))) {
    throw new NotFoundError('No active pantry record with ingredientId "' + ingredientId + '". Take ingredientId from get_inventory.');
  }
  const record = pantry[index];
  // The same gate as get_inventory: a lot it reports as invalid-record is never changed.
  const [read] = listInventoryWithSafety([record], today);
  if (read.tracking == null || typeof record.name !== 'string' || !record.name.trim()) {
    throw new ValidationError('invalid_record: ingredientId "' + ingredientId + '" could not be read safely, so it cannot be changed ' +
      'from chat. Ask the user to check it in the app.', { field: 'ingredientId', code: 'invalid_record' });
  }
  const name = record.name;

  const next = Object.assign({}, record);
  if (args.storage !== undefined) next.storage = args.storage;
  // D-093: a food type may be set or changed only to one that is not looser - no conflict with the
  // name, and the bridge read's fridge limit never grows (a lot typed raw-poultry never becomes
  // raw-meat or cooked; "Chicken adobo cut" never becomes cooked to get the 4-day cooked rule).
  if (args.foodType !== undefined) {
    const conflict = foodTypeConflict(Object.assign({}, record, { storage: effectiveStorage(next) }), args.foodType, today);
    if (conflict) throw foodTypeConflictError(name, args.foodType, conflict, 'does not match it');
    // Review 8 should-fix 1: the new type's own fridge limit is never longer than the stored type's
    // ("raw-poultry" -> "cooked" is refused even though the name would still hold the lot to 2 days),
    // nor than the limit of the type the name's raw class belongs to (an untyped "Chicken Curry" never
    // becomes "cooked" or "raw-meat"; "Pork mince", ground meat, may become "raw-meat").
    const newDays = foodTypeDays(args.foodType);
    const storedDays = isFoodType(record.foodType) ? foodTypeDays(record.foodType) : Infinity;
    const nameRule = unrecognizedSafetyRule(name);
    const nameDays = nameRule ? nameClassTypeDays(nameRule.safetyClass) : Infinity;
    if (newDays > storedDays || newDays > nameDays) {
      const from = newDays > storedDays
        ? 'is recorded as foodType "' + record.foodType + '" (a ' + storedDays + '-day fridge limit)'
        : 'reads as ' + nameRule.safetyClass + ' food (at most a ' + nameDays + '-day fridge limit for its type)';
      throw new ValidationError('food_type_conflict: "' + name + '" ' + from + ', and foodType "' + args.foodType + '" would ' +
        (Number.isFinite(newDays) ? 'have a ' + newDays + '-day limit' : 'have no fridge limit') + '. A food type is only changed ' +
        'from chat to one that is the same or stricter. Ask the user to check the item in the app.', { field: 'foodType', code: 'food_type_conflict' });
    }
    next.foodType = args.foodType;
    const before = readFridgeLimit(record, today);
    const after = readFridgeLimit(next, today);
    if (after > before) {
      throw new ValidationError('food_type_conflict: "' + name + '" is recorded with a ' + before + '-day fridge limit' +
        (isFoodType(record.foodType) ? ' (foodType "' + record.foodType + '")' : '') + ', and foodType "' + args.foodType + '" would ' +
        (Number.isFinite(after) ? 'give it ' + after + ' days' : 'remove that limit') + '. A food type is only changed from chat to ' +
        'one that is the same or stricter. Ask the user to check the item in the app.', { field: 'foodType', code: 'food_type_conflict' });
    }
  }
  const fromStorage = effectiveStorage(record);
  const toStorage = effectiveStorage(next);
  const wasFrozen = fromStorage === 'freezer';
  // Judged both as it is and as it would be (a newly declared safety type makes it a safety lot).
  const safetyLot = needsStatedStorage(record, today) || needsStatedStorage(next, today);
  const leavesFreezerForFridge = wasFrozen && toStorage === 'fridge';
  // D-094: the day it moved from the freezer to the fridge (undefined = not given).
  const thawDay = args.thawedToday === true ? today : args.thawedOn;
  const thawKeys = thawKeysOf(args);
  // Review 4 SF (point 4): a storage-only change on a lot whose storage is not recorded places it.
  // Every destination keeps its own guard (below); only the "unknown" warning itself may go.
  // A foodType sent with it still counts as storage only: the type is then known (D-093).
  const storageOnly = args.storage !== undefined && !thawKeys.length &&
    ['boughtDate', 'printedDate', 'printedDateKind', 'fridgeDaysBeforeFreeze'].every((key) => args[key] === undefined);
  const placingStorage = storageOnly && fromStorage == null;

  if (thawKeys.length && !wasFrozen) {
    throw new ValidationError(thawKeys[0] + ' is only for an item that was in the freezer; "' + name + '" is not recorded in the freezer.', { field: thawKeys[0] });
  }
  // D-094 item 1: a thaw never moves the bought date.
  if (leavesFreezerForFridge && args.boughtDate !== undefined) throw boughtDateNotThawError(name);
  if (args.boughtDate !== undefined) next.purchaseDate = args.boughtDate;

  // Unknown raw meat, poultry or fish never enters the fridge without its limit (same as add).
  const unknownFood = unrecognizedSafetyFood(name);
  if (toStorage === 'fridge' && fromStorage !== 'fridge' && unknownFood && noFridgeLimit(next, today)) {
    throw unrecognizedFoodError(name, unknownFood);
  }
  if (safetyLot && toStorage === 'counter') throw unsafeCounterError(name);
  // Review 7 should-fix 1: a known canned/shelf name whose words read as raw meat or fish moves into
  // the fridge only once it has a foodType (stored, or sent with the move).
  const knownWords = toStorage === 'fridge' && fromStorage !== 'fridge' && !isFoodType(next.foodType) ? knownNameMeatWords(name, today) : null;
  if (knownWords) throw knownNameNeedsFoodTypeError(name, knownWords);

  // Leaving the fridge (or the counter, or an unknown place) for the freezer: freezing does not make
  // expired food safe again (expired_cannot_freeze, D-094), and an unknown bought date cannot show it
  // is within its limit (unknown_bought_date).
  const freezing = safetyLot && toStorage === 'freezer' && fromStorage !== 'freezer';
  if (args.fridgeDaysBeforeFreeze !== undefined && args.storage === 'freezer' && !freezing) {
    throw new ValidationError('fridgeDaysBeforeFreeze goes with a move to the freezer only when chat asked for it ' +
      '(needs_storage_history); "' + name + '" is not being frozen with storage history, so send the change without it.',
    { field: 'fridgeDaysBeforeFreeze' });
  }
  // TASK-103 review 3 (MF-1): a bought date moved earlier in the app since chat recorded the history.
  if (freezing) {
    const uncounted = uncountedSpanError(name, record, 'The freeze');
    if (uncounted) throw uncounted;
  }
  if (freezing) {
    for (const lot of [record, next]) {
      const clock = fridgeClock(lot, today);
      if (clock && clock.daysLeft == null) throw pastLimitError(name, clock, 'moving it to the freezer', lot);
      if (clock && (clock.daysLeft < 0 || clock.unsafeBeforeFreeze)) {
        throw expiredCannotFreezeError(name, clock.unsafeBeforeFreeze
          ? 'it used up its ' + clock.limitDays + '-day fridge safety limit (' + clock.safetyClass + ') before it was frozen'
          : 'it is past its ' + clock.limitDays + '-day fridge safety limit (' + clock.safetyClass + ')', cookedTypeNote(lot, clock));
      }
    }
    // Not usable for any other reason (a passed use-by, an unknown storage): freezing it would hide
    // that, because the freezer read has no fridge limit (review 3 MF-A). A lot with no recorded
    // storage being placed (storage only, review 4 SF) is judged as if it were in the fridge, the
    // strictest place it could have been. An expired lot is expired_cannot_freeze (D-094).
    const nowSafety = readBackItem(placingStorage ? Object.assign({}, record, { storage: 'fridge' }) : record, today).safety;
    if (nowSafety.status === 'expired') throw expiredCannotFreezeError(name, 'it is expired (' + nowSafety.label + ')', '');
    if (nowSafety.usable !== true) {
      throw new ValidationError('not_usable: "' + name + '" is not safe to use as it is now (' + nowSafety.label + '), so moving it ' +
        'to the freezer is refused: freezing does not make it safe again. ' + CHECK_IN_APP, { field: 'storage', code: 'not_usable' });
    }
    // D-094 item 3: raw food thawed in cold water or the microwave is cooked, never refrozen raw.
    if (refreezesQuickThaw(record, fromStorage, today)) throw cookBeforeRefreezingError(name, record.thawMethod);
  }

  // A fridge-safety lot's bought date only moves earlier (a later date would hide used-up fridge
  // time). A thaw never moves it (D-094; bought_date_not_thaw above).
  if (safetyLot && next.purchaseDate !== record.purchaseDate) {
    if (!isCalendarDay(record.purchaseDate)) {
      throw pastLimitError(name, { daysLeft: null }, 'setting its bought date');
    }
    if (next.purchaseDate > record.purchaseDate) {
      throw new ValidationError('later_bought_date: "' + name + '" looks like raw meat, poultry or fish, or a food the bridge cannot ' +
        'classify; its bought date (' + record.purchaseDate + ') can only be corrected to an earlier day from chat, because a later ' +
        'day would hide fridge time it already used. A thaw does not change it either: send the thaw day as thawedOn or ' +
        'thawedToday with the move to the fridge. ' + CHECK_IN_APP, { field: 'boughtDate', code: 'later_bought_date' });
    }
  }

  // TASK-103 review 3 (MF-1; D-094: unknown history is asked for, a recorded count is never lowered): a
  // bought date moved earlier than the day a safety lot's recorded fridge days were counted from adds
  // days that history never counted. The user's count of fridge days in them is asked for
  // (needs_storage_history; from 0 to the span + 1, a day partly in the fridge counting whole) and
  // ADDED to fridgeDaysUsed; the history then counts from the new bought date. A count that puts the
  // lot past its limit reads expired in the fridge and unsafe-before-freeze in the freezer. The same
  // call answers an earlier bought date the app set (boughtDate = the current one). Never with a move.
  const span = safetyLot && args.boughtDate !== undefined ? uncountedSpan(record, next.purchaseDate) : null;
  if (span) {
    if (fromStorage !== toStorage) {
      throw new ValidationError('bought_date_with_move: "' + name + '" has storage history recorded from chat, and an earlier bought ' +
        'date adds days that history never counted, so the bought date is corrected in its own call: send update_pantry_item ' +
        'with boughtDate and no storage first (it asks how many of those days it was in the fridge), then the move.',
      { field: 'boughtDate', code: 'bought_date_with_move' });
    }
    const given = args.fridgeDaysBeforeFreeze;
    const what = 'has storage history recorded from chat counted from its bought date ' + span.to + '; a bought date of ' +
      span.from + ' adds days that history never counted, and any fridge days among them still count.';
    const how = 'send that number as fridgeDaysBeforeFreeze with this same boughtDate correction';
    if (given === undefined) throw needsStorageHistoryError(name, what, spanAsk(span), how);
    if (given > span.max) {
      throw needsStorageHistoryError(name, 'can have been in the fridge on at most ' + span.max + ' day' + (span.max === 1 ? '' : 's') +
        ' between ' + span.from + ' and ' + span.to + ' (from 0 to ' + span.max + '), not ' + given + '.', spanAsk(span), how);
    }
    next.fridgeDaysUsed = record.fridgeDaysUsed + given;
    next[HISTORY_PURCHASE_FIELD] = next.purchaseDate;
  } else if (args.fridgeDaysBeforeFreeze !== undefined && answersBoughtCorrection(args)) {
    throw new ValidationError('fridgeDaysBeforeFreeze goes with a bought-date correction only when chat asked for it ' +
      '(needs_storage_history); "' + name + '" has no recorded storage history before ' + next.purchaseDate + ' to ask about, so ' +
      'send the correction without it.', { field: 'fridgeDaysBeforeFreeze' });
  }

  // Leaving the freezer: a shelf life longer than the fridge life (a frozen prepared ingredient)
  // does not carry over.
  const fridgeLife = fridgeLifeFor(record, today);
  const longLife = wasFrozen && Number.isFinite(record.shelfLifeDays) && record.shelfLifeDays > fridgeLife;
  if (longLife && toStorage === 'counter') {
    throw new ValidationError('unsafe_storage: "' + name + '" has a freezer shelf life (' + record.shelfLifeDays + ' days) that does not ' +
      'apply out of the freezer, so it is not moved to the counter from chat. ' + CHECK_IN_APP, { field: 'storage', code: 'unsafe_storage' });
  }
  const frozenPrinted = leavesFreezerForFridge && printedDateOf(record) != null;
  const thawing = leavesFreezerForFridge && (safetyLot || longLife || frozenPrinted);
  // D-094 addendum (review MF-3): raw food whose latest thaw was cold-water or microwave is never
  // thawed again raw, even when the app put it back in the freezer (the chat freeze refuses it:
  // cook_before_refreezing). Asked before the method, so chat does not ask the user for nothing.
  if (thawing && safetyLot && lastThawQuickRaw(record, today)) {
    throw new ValidationError('refrozen_after_quick_thaw: "' + name + '" was last thawed ' +
      (record.thawMethod === 'microwave' ? 'in the microwave' : 'in cold water') +
      (isCalendarDay(record.fridgeSince) ? ' on ' + record.fridgeSince : '') + ' and then went back into the freezer raw ' +
      '(raw food thawed that way must be cooked that day and never refrozen raw), so it is not recorded as thawed and usable ' +
      'from chat. Tell the user it should not be eaten as raw stock; if it was cooked before it was frozen, ask them to ' +
      'record the cooked dish with record_ready_food. ' + CHECK_IN_APP, { field: 'storage', code: 'refrozen_after_quick_thaw' });
  }
  // D-094 item 4: a safety lot's thaw needs the method (it sets how long it keeps), the thaw day and
  // its storage history; each missing piece is asked for, never assumed.
  // TASK-103 review 3 (MF-1): a bought date moved earlier in the app since chat recorded the history.
  if (thawing && safetyLot) {
    const uncounted = uncountedSpanError(name, record, 'The thaw');
    if (uncounted) throw uncounted;
  }
  if (thawing && safetyLot && args.thawMethod === undefined) {
    throw new ValidationError('needs_thaw_method: "' + name + '" is moving from the freezer to the fridge, and how it was thawed sets ' +
      'how long it keeps: thawed in the fridge it keeps its remaining fridge days; thawed in cold water or the microwave it must ' +
      'be cooked that day. Ask the user how it was thawed and send thawMethod ("fridge", "cold-water" or "microwave") with the ' +
      'thaw day (thawedToday: true, or thawedOn); never guess.', { field: 'thawMethod', code: 'needs_thaw_method' });
  }
  if (thawing && thawDay === undefined) {
    let why = 'has a freezer shelf life; moved';
    if (safetyLot) why = 'looks like raw meat, poultry or fish, or a food the bridge cannot classify; moved';
    else if (frozenPrinted && !longLife) why = 'has a printed date and is moving';
    throw new ValidationError('needs_thaw_date: thaw reminder - "' + name + '" ' + why + ' from the freezer to the fridge, its ' +
      'fridge time counts again from the day it thawed (its bought date does not change). Ask the user: if it moved to the ' +
      'fridge today, send thawedToday: true; otherwise send thawedOn as the day it moved.',
    { field: 'thawedToday', code: 'needs_thaw_date' });
  }
  // D-094 item 4: freezing adds the current fridge stint to the fridge days used and starts the
  // freezer stint today; the bought date stays.
  if (freezing) {
    let used = fridgeDaysUsedNow(next, today);
    if (!Number.isSafeInteger(used) || used < 0) throw pastLimitError(name, { daysLeft: null }, 'moving it to the freezer');
    used = staleFreezeDays(record, next, name, used, args.fridgeDaysBeforeFreeze, today);
    next.fridgeDaysUsed = used;
    next.frozenOn = today;
    delete next.fridgeSince;
  }
  // A printed date is read for the pack's own storage; out of the freezer it no longer says how long
  // the lot keeps, and the bridge never invents or silently clears it (review MF2).
  if (frozenPrinted) {
    throw new ValidationError('frozen_printed_date: "' + name + '" has a printed date (' + printedDateOf(record) + ') recorded while ' +
      'it was in the freezer. Once it thaws that date no longer says how long it keeps in the fridge, so the move is not made ' +
      'from chat. ' + CHECK_IN_APP, { field: 'storage', code: 'frozen_printed_date' });
  }
  // D-094 addendum (review MF-2): a lot thawed from chat and then put back in the freezer in the app
  // keeps its recorded fridgeDaysUsed and the fridgeSince of that thaw but has no frozenOn: the
  // fridge stint from fridgeSince to the unknown refreeze was never recorded.
  const recordedFreeze = isCalendarDay(record.frozenOn) && hasFridgeDaysUsed(record);
  const staleSince = thawing && safetyLot && !recordedFreeze && hasFridgeDaysUsed(record) && isCalendarDay(record.fridgeSince)
    ? record.fridgeSince : null;
  // D-094 (TASK-103 round 3, tech-lead decision): a freeze chat recorded, on a lot the app has changed
  // since (its updatedAt no longer equals historyAt, or historyAt is missing): the app may have taken
  // it out and put it back, which leaves the record looking exactly as if it stayed frozen. Those
  // fridge days are asked for and added (historyStamp.js).
  const touchedFreeze = thawing && safetyLot && recordedFreeze && historyMayBeIncomplete(record) ? record.frozenOn : null;
  if (thawing) {
    const bounds = [['purchaseDate', record.purchaseDate, 'it was bought'], ['frozenOn', record.frozenOn, 'it was frozen']];
    if (staleSince) bounds.push(['fridgeSince', staleSince, 'it was last thawed']);
    for (const [field, day, what] of bounds) {
      if (isCalendarDay(day) && thawDay < day) {
        throw new ValidationError('The thaw day ' + thawDay + ' is before the day ' + what + ' (' + day + '). Ask the user which day "' +
          name + '" moved from the freezer to the fridge.', { field: 'thawedOn', stored: field });
      }
    }
  }
  if (thawing && safetyLot) {
    const given = args.fridgeDaysBeforeFreeze;
    if (touchedFreeze && given === undefined) {
      throw needsStorageHistoryError(name, 'was frozen on ' + touchedFreeze + ' (recorded from chat, ' + record.fridgeDaysUsed +
        ' fridge day' + (record.fridgeDaysUsed === 1 ? '' : 's') + ' used before that), but it has been changed in the app since ' +
        'chat recorded that, so it may have left the freezer and gone back in; fridge days spent out of the freezer still count ' +
        'after it thaws.',
      'since it was frozen on ' + touchedFreeze + ' - whether it left the freezer since then, and if so for how many days (0 if ' +
        'it never left the freezer; a day partly in the fridge counts as a whole day, so from 0 to ' +
        (dayNumber(thawDay) - dayNumber(touchedFreeze) + 1) + ' between ' + touchedFreeze + ' and the thaw day ' + thawDay + ') -');
    }
    if (!recordedFreeze && given === undefined) {
      if (staleSince) {
        throw needsStorageHistoryError(name, 'was thawed on ' + staleSince + ' (recorded from chat, ' + record.fridgeDaysUsed +
          ' fridge day' + (record.fridgeDaysUsed === 1 ? '' : 's') + ' used before that) and then went back into the freezer in ' +
          'the app, so the fridge days after that thaw are not known; they still count after it thaws again.',
        'after it was thawed on ' + staleSince + ' before it went back into the freezer (0 if the same day; a thawed stint ' +
          'counts at least 1 day, and a day partly in the fridge counts as a whole day, so from 0 to ' +
          (dayNumber(thawDay) - dayNumber(staleSince) + 1) + ')');
      }
      throw needsStorageHistoryError(name, 'has no recorded freezing history (it was frozen in the app, or before chat recorded ' +
        'freezing), so the fridge days it used before it was frozen are not known, and they still count after it thaws.',
      isCalendarDay(record.purchaseDate) ? boughtAsk(record.purchaseDate, thawDay) : undefined);
    }
    // The user's count never lowers a recorded one (D-094 addendum): with a recorded freeze chat can
    // trust it is the stricter of the two; with an unrecorded stint (or fridge days since a freeze the
    // app may have broken) it is ADDED to the recorded days (a stint that began with a thaw counts at
    // least 1 day, S1).
    let used;
    if (touchedFreeze) used = record.fridgeDaysUsed + given;
    else if (recordedFreeze) used = Math.max(record.fridgeDaysUsed, given !== undefined ? given : 0);
    else if (staleSince) used = record.fridgeDaysUsed + Math.max(1, given);
    else used = (hasFridgeDaysUsed(record) ? record.fridgeDaysUsed : 0) + given;
    // The user's count must fit between the start of the stint it describes and the thaw. Fridge days
    // since a recorded freeze or a recorded thaw are counted as the question asks: every day partly in
    // the fridge counts as a whole day, so the first day and the thaw day both can (review 2 MF-A: a
    // trip out and back on the freeze day, thawed that day, is 1; out one day and back the next is 2).
    // The same for the days since it was bought (review 2 S-3: bought, frozen in the app, out and back
    // and thawed all on one day is 1, as the same moves made from chat record). Every answer is added
    // (a stale stint at least 1) or taken when larger, so a larger one only reads stricter.
    const stintFrom = touchedFreeze || staleSince || record.purchaseDate;
    const maxGiven = isCalendarDay(stintFrom) ? dayNumber(thawDay) - dayNumber(stintFrom) + 1 : null;
    if (given !== undefined && maxGiven != null && given > maxGiven) {
      let what = 'was bought on ' + stintFrom + ' and is being thawed on ' + thawDay + ', so it can have been in the fridge on at ' +
        'most ' + maxGiven + ' day' + (maxGiven === 1 ? '' : 's') + ' before that (from 0 to ' + maxGiven + '), not ' + given + '.';
      let ask = boughtAsk(stintFrom, thawDay);
      if (touchedFreeze) {
        what = 'was frozen on ' + stintFrom + ' and is being thawed on ' + thawDay + ', so it can have been in the fridge on at most ' +
          maxGiven + ' day' + (maxGiven === 1 ? '' : 's') + ' since then (from 0 to ' + maxGiven + '), not ' + given + '.';
        ask = 'since it was frozen on ' + stintFrom + ' (0 if it never left the freezer; a day partly in the fridge counts as a ' +
          'whole day, from 0 to ' + maxGiven + ')';
      } else if (staleSince) {
        what = 'was last thawed on ' + stintFrom + ' and is being thawed again on ' + thawDay + ', so it can have been in the fridge ' +
          'on at most ' + maxGiven + ' day' + (maxGiven === 1 ? '' : 's') + ' after that (from 0 to ' + maxGiven + '), not ' + given + '.';
        ask = 'after it was thawed on ' + staleSince + ' before it went back into the freezer (0 if the same day; a day partly ' +
          'in the fridge counts as a whole day, from 0 to ' + maxGiven + ')';
      }
      throw needsStorageHistoryError(name, what, ask);
    }
    next.fridgeDaysUsed = used;
    next.fridgeSince = thawDay;
    next.thawMethod = args.thawMethod;
    delete next.frozenOn;
  }
  // TASK-103 review 3 (should-fix 3): the shelf life becomes the fridge life and is never stretched by
  // the days spent frozen. A lot with no storage history (not a safety lot) keeps its bought date, so
  // its quality estimate is the bought date + the fridge life (a long-frozen lot reads past its
  // estimate: check it); a safety lot's estimate follows its storage history (pantryDaysLeft).
  if (leavesFreezerForFridge && longLife) next.shelfLifeDays = fridgeLife;
  // A declared safety type in the fridge never keeps a shelf life longer than its fridge limit (set
  // when the type is declared here or the lot moves into the fridge).
  const typed = foodTypeRule(next);
  if (typed && toStorage === 'fridge' && (args.foodType !== undefined || fromStorage !== 'fridge') &&
      !(Number.isFinite(next.shelfLifeDays) && next.shelfLifeDays <= typed.days)) {
    next.shelfLifeDays = typed.days;
  }

  // Nor is a frozen safety lot's printed date cleared from chat (review 4 SF): clear-then-thaw would
  // otherwise get around the refusal above.
  if (wasFrozen && safetyLot && args.printedDate === null && printedDateOf(record) != null) {
    throw new ValidationError('frozen_printed_date: "' + name + '" looks like raw meat, poultry or fish, or a food the bridge cannot ' +
      'classify, and has a printed date (' + printedDateOf(record) + ') recorded while it is in the freezer. Clearing it from chat ' +
      'is refused, so the date cannot be dropped before a thaw. ' + CHECK_IN_APP, { field: 'printedDate', code: 'frozen_printed_date' });
  }

  if (args.printedDate === null) {
    delete next.expiryDate;
    delete next.dateMode;
    delete next.printedDateKind;
  } else if (args.printedDate !== undefined) {
    next.expiryDate = args.printedDate;
    next.dateMode = 'expiry';
    // A new printed date is a use-by unless the user says best before (the stricter default).
    delete next.printedDateKind;
  }
  if (args.printedDateKind !== undefined) {
    if (next.dateMode !== 'expiry' || !isCalendarDay(next.expiryDate)) {
      throw new ValidationError('printedDateKind needs a printed date: send printedDate with it.', { field: 'printedDateKind' });
    }
    if (args.printedDateKind === 'best-before') next.printedDateKind = 'best-before';
    else delete next.printedDateKind;
  }

  // A fridge-safety lot's printed date is never loosened (cleared, moved later, or turned from a
  // use-by into a best-before) once it has passed, nor past the lot's fridge limit counted from its
  // bought date (review 3 MF-A). Moving it earlier, or a correction within the fridge limit on an
  // in-date lot, is still made.
  const oldPrinted = printedDateOf(record);
  const newPrinted = printedDateOf(next);
  const loosens = oldPrinted != null && (newPrinted == null || newPrinted > oldPrinted ||
    (next.printedDateKind === 'best-before' && record.printedDateKind !== 'best-before'));
  if (safetyLot && loosens) {
    const clock = fridgeClock(next, today);
    const oldLeft = daysFromToday(oldPrinted, today);
    let newLeft = newPrinted != null ? daysFromToday(newPrinted, today) : FoodSafety.pantryDaysLeft(next, today);
    if (newPrinted == null && toStorage === 'fridge' && clock && clock.daysLeft != null && Number.isFinite(newLeft)) newLeft = Math.min(newLeft, clock.daysLeft);
    if (oldLeft == null || oldLeft < 0 || !clock || clock.daysLeft == null || !Number.isFinite(newLeft) || newLeft > clock.daysLeft) {
      const what = newPrinted == null ? 'clearing it' : (newPrinted > oldPrinted ? 'moving it later' : 'making it a best-before date');
      throw new ValidationError('unsafe_printed_date: "' + name + '" has a fridge safety limit (raw meat, poultry, fish or a cooked ' +
        'leftover) and its printed date (' + oldPrinted + ') ' + (oldLeft != null && oldLeft < 0 ? 'has passed' : 'ends its safe time') +
        ', so ' + what + ' is refused: it would make the item read safer than it is. ' + CHECK_IN_APP,
      { field: 'printedDate', code: 'unsafe_printed_date' });
    }
  }

  // In the fridge the stricter fridge limit counts even where the shared read cannot show it
  // (review 4 MF-2: "Pork mince" thawed or bought 3 days ago reads usable by the shared 3-day rule
  // but is past its 2-day ground-meat limit).
  if (safetyLot && toStorage === 'fridge' && pastStricterLimit(next, today)) {
    throw pastLimitError(name, fridgeClock(next, today), 'recording it in the fridge', next);
  }

  // Review 5 MF-B: a NEW printed date (or kind) on a lot that ends up in the fridge never runs past
  // the bridge's stricter fridge clock where the shared rule is missing or looser.
  const printedChanged = newPrinted != null && (newPrinted !== oldPrinted || next.printedDateKind !== record.printedDateKind);
  if (safetyLot && toStorage === 'fridge' && printedChanged && printedPastNameClock(next, newPrinted, today)) {
    throw printedPastClockError(name, stricterNameClock(next, today), next);
  }

  // Any route: an edit never makes a lot read safer than it is now (the rule undo_request uses).
  // The one exception is a thaw: a frozen lot past only its quality estimate (frozen food stays safe;
  // USDA) is read in the fridge by its storage history from the thaw day.
  let nowWarning = readsSaferThan(record, next, today);
  // TASK-103 review 3 (MF-1): days the app added before the history's counted-from day are read as
  // fridge days only until the user is asked. A correction that answers them (and changes nothing
  // else) replaces that assumption, so it is held to the read without it: never safer than the
  // record's own history and bought date.
  // The relaxation itself is needed (mutant M11, keeping the first comparison, refuses a truthful
  // answer unsafe_edit in the property test). The inner re-check below is a DEFENSIVE guard that is
  // unreachable by construction today (mutant M12, dropping it, survives): the answer only adds days
  // and moves the counted-from day earlier, so `next` never reads safer than the record without the
  // assumption. It stays so a later change to this path cannot silently make a lot read safer.
  if (nowWarning && span && FoodSafety.historyUncountedDays(record) > 0 &&
      ['printedDate', 'printedDateKind', 'foodType'].every((key) => args[key] === undefined)) {
    nowWarning = readsSaferThan(Object.assign({}, record, { [HISTORY_PURCHASE_FIELD]: record.purchaseDate }), next, today);
  }
  const thawRestart = thawing && thawDay !== undefined && nowWarning && nowWarning.status === 'check' && nowWarning.reason === 'estimate-passed';
  // Placing a lot whose only warning is its unknown storage: allowed only when the read in the new
  // place carries no warning of its own (a lot also past its estimate or use-by stays refused).
  // D-093: only for a name the ingredient list knows, or a lot with a stored (or just declared)
  // foodType - an untyped unknown name is never placed by a storage-only edit.
  const placed = placingStorage && nowWarning && nowWarning.reason === 'unknown-storage' &&
    (knownIngredient(name) != null || isFoodType(next.foodType)) &&
    !WARNING_STATUSES.includes(readBackItem(next, today).safety.status);
  if (nowWarning && !thawRestart && !placed) {
    throw new ValidationError('unsafe_edit: "' + name + '" is not safe to use as it is now (' + nowWarning.label + '), and this ' +
      'change would make it read as usable. ' + CHECK_IN_APP, { field: 'ingredientId', code: 'unsafe_edit' });
  }

  let storageSource = null;
  if (args.storage !== undefined) storageSource = 'given';
  else if (PANTRY_STORAGE.includes(record.storage)) storageSource = 'recorded';
  else if (effectiveStorage(record)) storageSource = 'inferred';

  const unchanged = EDITED_FIELDS.every((key) => next[key] === record[key] && Object.hasOwn(next, key) === Object.hasOwn(record, key));
  if (unchanged) {
    return { pantry, record, item: readBackItem(record, today), storageSource, unchanged: true, thawed: false };
  }
  // historyAt (historyStamp.js): a freeze or a safety-lot thaw records the history, complete as of
  // now; any other edit keeps the marker in step only when it was, and only if the lot stays where it
  // is (a storage change that writes no history leaves it stale, so the next thaw asks).
  const nowIso = new Date(nowMs).toISOString();
  if (freezing || (thawing && safetyLot)) stampHistoryWrite(next, nowIso, record);
  else if (fromStorage === toStorage) stampWrite(record, next, nowIso);
  else next.updatedAt = nowIso;
  const nextPantry = pantry.slice();
  nextPantry[index] = next;
  return { pantry: nextPantry, record: next, item: readBackItem(next, today), storageSource, unchanged: false, thawed: thawing };
}

// undo_request of an update_pantry_item (review MF1): the restore is an edit from the CURRENT lot
// (what the request left, which planUndo has checked is still live) back to the restored lot, so it
// must pass the same food-safety rules updatePantryItem applies. Returns null when the restore is
// safe, else the reason it would make the lot read safer than it is. `today` is the household day,
// fixed once per call. The restore is never refused only for leaving the freezer: the restored
// fridge lot keeps its original bought date, which is never later than a thaw day.
export function unsafeRestoreReason(current, restored, today) {
  requireHouseholdDay(today);
  const name = String((restored && restored.name) || (current && current.name) || 'this item');
  const from = effectiveStorage(current);
  const to = effectiveStorage(restored);
  const safetyLot = needsStatedStorage(current, today) || needsStatedStorage(restored, today);

  if (safetyLot && to === 'counter' && from !== 'counter') {
    return '"' + name + '" looks like raw meat, poultry or fish, or a food the bridge cannot classify, and the undo would put it on the counter.';
  }
  // Leaving the fridge (or anywhere but the freezer) for the freezer: freezing does not make a lot
  // past its fridge limit, or with no known bought date, safe again.
  if (safetyLot && to === 'freezer' && from !== 'freezer') {
    const clock = fridgeClock(current, today);
    if (clock && clock.daysLeft == null) return '"' + name + '" has no known bought date, and the undo would move it into the freezer.';
    if (clock && (clock.daysLeft < 0 || clock.unsafeBeforeFreeze)) {
      return '"' + name + '" is past its ' + clock.limitDays + '-day fridge safety limit (' + clock.safetyClass + '), and the undo ' +
        'would move it back into the freezer, where it would read as safe.';
    }
    // D-094: raw food thawed in cold water or the microwave never goes back in the freezer raw.
    if (refreezesQuickThaw(current, from, today)) {
      return '"' + name + '" was thawed ' + (current.thawMethod === 'microwave' ? 'in the microwave' : 'in cold water') + ', and the ' +
        'undo would put it back in the freezer raw (it must be cooked first).';
    }
    // D-094 addendum (review MF-1): undoing a thaw once fridge days have passed since it would put the
    // lot back in the freezer with its old history and drop the days used since the thaw. A same-day
    // undo of a mistaken thaw is still made.
    if (isCalendarDay(current.fridgeSince) && current.fridgeSince < today) {
      return '"' + name + '" has been recorded in the fridge since ' + current.fridgeSince + ', and the undo would put it back ' +
        'in the freezer without counting the fridge days since then. Ask the user where it is now: if it is back in the ' +
        'freezer, record that with update_pantry_item storage "freezer" (that counts the fridge days since the thaw); if the ' +
        'thaw was recorded by mistake, the user corrects it in the app.';
    }
    const nowSafety = readBackItem(current, today).safety;
    if (nowSafety.usable !== true) {
      return '"' + name + '" is not safe to use as it is now (' + nowSafety.label + '), and the undo would move it into the freezer.';
    }
  }
  // A fridge-safety lot's bought date never moves later (that would hide used-up fridge time).
  if (safetyLot && restored.purchaseDate !== current.purchaseDate) {
    if (!isCalendarDay(current.purchaseDate) || (isCalendarDay(restored.purchaseDate) && restored.purchaseDate > current.purchaseDate)) {
      return '"' + name + '" would get a later bought date (' + String(restored.purchaseDate) + ' instead of ' +
        String(current.purchaseDate) + '), which would hide fridge time it already used.';
    }
  }
  // D-094 addendum (TASK-103 review 4 should-fix 1): a recorded count is never lowered, by an undo
  // either. A bought-date correction that answered the days the app added before the history's
  // counted-from day (same bought date, fridgeDaysUsed raised) would otherwise go back to the lower
  // count. A restored copy with no recorded count reads by its bought-date clock (not later, above).
  // Only a restore that keeps the lot where it is: a lot that stays put changes its recorded count only
  // by such a correction. Undoing a move has its own rules above (a thaw undone after fridge days is
  // refused; a refreeze undone puts the lot back in the fridge, where the days since its fridgeSince
  // keep counting, and a restored copy whose history was stale asks again at its next move).
  if (safetyLot && from === to && hasFridgeDaysUsed(current) && hasFridgeDaysUsed(restored) &&
      restored.fridgeDaysUsed < current.fridgeDaysUsed) {
    return '"' + name + '" has ' + current.fridgeDaysUsed + ' fridge day' + (current.fridgeDaysUsed === 1 ? '' : 's') + ' recorded, ' +
      'and the undo would lower that to ' + restored.fridgeDaysUsed + ' (a recorded count of fridge days is never lowered).';
  }
  // A name the shared rules cannot place never moves into the fridge without its limit.
  const unknownFood = unrecognizedSafetyFood(name);
  if (to === 'fridge' && from !== 'fridge' && unknownFood && noFridgeLimit(restored, today)) {
    return '"' + name + '" looks like ' + unknownFood + ' food with no shared fridge safety limit, and the undo would move it into the fridge.';
  }
  // The stricter fridge limit the shared read cannot show (review 4 MF-2).
  if (safetyLot && to === 'fridge' && pastStricterLimit(restored, today)) {
    const clock = fridgeClock(restored, today);
    return '"' + name + '" is past its ' + clock.limitDays + '-day fridge safety limit (' + clock.safetyClass + '), and the undo ' +
      'would leave it in the fridge reading as usable.';
  }
  // D-093: an undo never gives the lot a food type with a longer fridge limit (or none).
  const limitNow = readFridgeLimit(current, today);
  const limitAfter = readFridgeLimit(restored, today);
  if (limitAfter > limitNow) {
    return '"' + name + '" would go back to a food type with ' + (Number.isFinite(limitAfter) ? 'a ' + limitAfter + '-day' : 'no') +
      ' fridge limit instead of ' + limitNow + ' days.';
  }
  // Any other route: a lot that is not usable now never becomes usable by an undo, and a lot with a
  // warning now (expired, unknown, past its estimate) never loses it (a frozen prepared lot thawed a
  // week ago would otherwise get its 90-day freezer life back).
  const now = readsSaferThan(current, restored, today);
  if (now) {
    return '"' + name + '" is not safe to use as it is now (' + now.label + '), and the undo would make it read as usable.';
  }
  return null;
}
