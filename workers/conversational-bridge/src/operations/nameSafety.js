// The bridge's name-only and declared-type fridge safety rules (TASK-099; STRICT reviews 5-6, owner
// decision D-093), shared by the write paths (pantryItems.js) and the read path (inventory.js
// pantrySafety) so both use one clock.
//
// D-093: a name INGREDIENT_DB does not know (by name or alias) is registered from chat only with a
// declared `foodType`. The type's fridge limit (raw-poultry and raw-seafood 2 days, raw-meat and
// cured-meat 3, cooked 4) applies together with the shared rules and name engine in
// shared/foodSafety.js; the shortest limit wins, so name rules can only make a lot STRICTER. The word
// lists stay for two jobs: refusing a declared non-safety type on a name that reads as raw meat, fish
// or cured meat (`food_type_conflict`), and guarding lots the app created with no type.
//
// D-096: name parsing now lives in shared/foodSafety.js, and ground pantry lots share its governing
// clock with the app. The historical review rationale below still governs the bridge's other classes.
// The original default rules limit category Protein/perishables; an unknown name could have no
// limit or a looser one. The bridge FAILS CLOSED for such a name: any
// raw meat, poultry, fish or cured meat word anywhere in the name makes it a safety lot, whatever
// joins it to other words. A meat word is cleared only when
//   - a false-friend word comes IMMEDIATELY after it as one phrase ("steak sauce", "fish balls",
//     "chicken stock", "goat cheese", "tuna mayo", "chicken-flavored", "hamburger buns", "mutton curry
//     paste"). The vague false friends (butter, oil, cream, milk, eggs, mushroom) clear only when they
//     END the name ("Fish oil", "Quail eggs"; not "Chicken butter masala"); "oyster mushrooms" clears
//     anywhere (review 6 should-fix);
//   - a veggie word comes RIGHT before it, with only ground / minced / burger / style allowed between
//     ("vegan chicken", "plant-based ground beef", "veggie burger patties"; never "vegetarian-fed
//     chicken", review 6 MF-3);
//   - "dried" comes right before a FISH or seafood word ("dried fish", "dried squid"; never "dried
//     pork", review 6 should-fix);
//   - canned / tinned / jarred comes right before it (at most two plain words between, no joining word:
//     "Canned corned beef", "Canned pork and beans") or right after it as "(canned)" / "in can", again
//     with at most two plain words between ("Tuna (canned)", "Chicken thighs (canned)"). A preserved
//     word elsewhere in the name no longer clears it ("Raw chicken (jarred sauce)", "Canned corn and
//     chicken thighs" are raw poultry, review 6 MF-2);
//   - it is part of a fixed non-meat form ("lamb's lettuce", "hearts of palm", "artichoke hearts").
//
// Review 7 (STRICT review 7 rework):
//   - MF-1: a declared foodType 'cooked' never removes a raw clock the name gives. (Its name-based
//     cooked yield is removed by review 8 MF-B, below.) The read path and every write path use the
//     same clock (stricterNameClock / governingNameRule).
//   - MF-2: bare "meat" words, and every INGREDIENT_DB raw-protein entry's name and aliases
//     (DB_DERIVED_RULES: "karne", "baka", "baboy", ...), are name words too.
//   - Names are normalised before matching (review 8 MF-A: several spellings, nameMatchVariants); a
//     name mixing Latin with Cyrillic or Greek letters is refused by the write paths
//     (isUnreadableName -> unreadable_name).
//   - "jarred" clears only fish and seafood words, "-style" never clears, and a raw / uncooked / fresh
//     word anywhere blocks the canned clear.
//   - A KNOWN name with no shared fridge rule whose words read as meat or fish ("Tuna flakes", "Corned
//     beef", "Beef cubes") needs a declared foodType in the fridge (knownNameMeatWords).
//
// Review 8 (STRICT review 8 rework):
//   - MF-A: the name words are read over several spellings of the name (nameMatchVariants: as typed,
//     invisible format characters and combining marks read as a space, format characters deleted,
//     accents stripped then NFKC; each with and without "_" / camelCase as spaces) and the STRICTEST
//     reading wins, so "Chicken<zero-width space>thighs" and "Chickeń" still read as poultry.
//   - MF-B: no cooked yield. A name that reads as raw poultry, fish, meat, ground or cured meat is
//     always on that raw clock, whatever cooked / leftover words it has and whatever its foodType
//     (namedCooked is gone). Cooked dishes with meat or fish are held to the raw clock in the pantry;
//     ready-to-eat cooked food belongs in record_ready_food. Chat is stricter than the app here (D-091).
//   - "sabaw ng ..." clears only for the broths manok, baka, baboy, buto, gulay; "buko meat", "beyond
//     meat", "meat pie crust", "siomai wrapper", "drumsticks (moringa)" and "kidney beans" are cleared.
//
// Residual risk (D-093): word lists will never catch every name (other scripts and languages, joined
// compound words such as "Chickenthighs", long-tail regional names). For a name they do not catch,
// the declared foodType governs; chat must ask the user when unsure.
//
// Pure: no Firestore, no clock.
import '../../../../shared/foodSafety.js';

const FoodSafety = globalThis.MealPrepFoodSafety;

// ── Declared food type (D-093) ───────────────────────────────────────────────────────────────────
export const FOOD_TYPES = Object.freeze([
  'raw-meat', 'raw-poultry', 'raw-seafood', 'cured-meat', 'cooked',
  'produce', 'dairy', 'eggs', 'bread-grain', 'pantry', 'condiment'
]);
// The safety types and their fridge limit (FDA chart, conservative end, as FRIDGE_SAFETY_LIMITS).
const SAFETY_FOOD_TYPES = Object.freeze({
  'raw-poultry': Object.freeze({ safetyClass: 'poultry', days: 2 }),
  'raw-seafood': Object.freeze({ safetyClass: 'seafood', days: 2 }),
  'raw-meat': Object.freeze({ safetyClass: 'whole-cut', days: 3 }),
  'cured-meat': Object.freeze({ safetyClass: 'cured-processed', days: 3 }),
  cooked: Object.freeze({ safetyClass: 'cooked-leftover', days: 4 })
});
// The category a declared type stores (INGREDIENT_DB conventions: eggs are Protein; condiments are
// Pantry). Cooked food has no ingredient category ('' is what the app gives a cooked dish name).
export const FOOD_TYPE_CATEGORY = Object.freeze({
  'raw-meat': 'Protein', 'raw-poultry': 'Protein', 'raw-seafood': 'Protein', 'cured-meat': 'Protein', cooked: '',
  produce: 'Vegetable', dairy: 'Dairy', eggs: 'Protein', 'bread-grain': 'Grain', pantry: 'Pantry', condiment: 'Pantry'
});

export function isFoodType(value) {
  return typeof value === 'string' && FOOD_TYPES.includes(value);
}

export function isSafetyFoodType(value) {
  return isFoodType(value) && Object.hasOwn(SAFETY_FOOD_TYPES, value);
}

// The fridge rule a record's stored (or declared) foodType gives, or null.
export function foodTypeRule(record) {
  const type = record && record.foodType;
  return isSafetyFoodType(type) ? { safetyClass: SAFETY_FOOD_TYPES[type].safetyClass, days: SAFETY_FOOD_TYPES[type].days } : null;
}

export function foodTypeDays(foodType) {
  return isSafetyFoodType(foodType) ? SAFETY_FOOD_TYPES[foodType].days : Infinity;
}

// The INGREDIENT_DB entry for an exact name or exact alias (the shared lookup), or null.
export function knownIngredient(name) {
  const n = String(name || '').trim().toLowerCase();
  return n ? (FoodSafety.stockIngredientEntry(n) || null) : null;
}

// Longest shared limit per safety class (cured-processed: 7, the bacon rule).
const SHARED_CLASS_DAYS = FoodSafety.FRIDGE_SAFETY_LIMITS.reduce((map, rule) => {
  map[rule.safetyClass] = Math.max(map[rule.safetyClass] || 0, rule.days);
  return map;
}, {});

// D-093 conflict between a declared type and what the name reads as. Returns null, or
// { reads, limitDays } for the message. `probe` is { name, category } of the lot.
//   - A name INGREDIENT_DB does not know: a non-safety type while the name reads as raw meat, poultry,
//     fish or cured meat to the bridge.
//   - A known name: a type with a longer fridge limit than the safety class the shared rules give it
//     ("Chicken Breast" as cooked or raw-meat).
export function foodTypeConflict(probe, foodType, today) {
  if (!isFoodType(foodType)) return null;
  const name = String((probe && probe.name) || '');
  const entry = knownIngredient(name);
  if (!entry) {
    const rule = unrecognizedSafetyRule(name);
    return rule && !isSafetyFoodType(foodType) ? { reads: rule.safetyClass, limitDays: rule.days } : null;
  }
  const category = probe && typeof probe.category === 'string' ? probe.category : (entry.category || '');
  const shared = fridgeRuleFor({ name, category }, today);
  if (!shared) {
    // Review 7 should-fix 1: a known name with no shared fridge rule whose words read as raw meat, fish
    // or cured meat ("Tuna flakes", "Corned beef", "Beef cubes") takes only a safety type in the fridge.
    const words = probe && probe.storage === 'fridge' ? knownNameMeatWords(name, today) : null;
    return words && !isSafetyFoodType(foodType) ? { reads: words.safetyClass, limitDays: words.days } : null;
  }
  const classDays = SHARED_CLASS_DAYS[shared.safetyClass] || shared.limitDays;
  return foodTypeDays(foodType) > classDays ? { reads: shared.safetyClass, limitDays: classDays } : null;
}

// Review 7 should-fix 1: a name INGREDIENT_DB knows (exact or alias) whose entry has NO shared fridge
// rule (the canned and shelf entries, "beef cubes" for Beef Broth/Stock) but whose words read as raw
// meat, fish or cured meat. In the fridge such a lot is registered only with a declared foodType
// (needs_food_type), which then governs. Returns the name-word rule, or null.
export function knownNameMeatWords(name, today) {
  const entry = knownIngredient(name);
  if (!entry) return null;
  if (fridgeRuleFor({ name: String(name), category: entry.category || '' }, today)) return null;
  return nameWordRule(name);
}

// D-096: the accepted name engine lives in the shared core. These ESM exports keep
// the bridge read/write/conflict interfaces unchanged. No ingredient words are added.
export const DB_DERIVED_RULES = FoodSafety.DB_DERIVED_RULES;
export const normalizeNameForMatch = FoodSafety.normalizeNameForMatch;
export const nameMatchVariants = FoodSafety.nameMatchVariants;
export const isUnreadableName = FoodSafety.isUnreadableName;
export const unrecognizedSafetyRule = FoodSafety.unrecognizedSafetyRule;
export const nameWordRule = FoodSafety.nameWordRule;
export const unrecognizedSafetyFood = FoodSafety.unrecognizedSafetyFood;

// The shared fridge safety rule for this lot as if it were stored in the fridge (null = the lot has
// no shared fridge safety limit).
export function fridgeRuleFor(record, today) {
  return FoodSafety.pantryFridgeSafety(Object.assign({}, record, { storage: 'fridge' }), today);
}

function registrationFridgeRuleFor(record, today) {
  return FoodSafety.pantryRegistrationFridgeSafety(Object.assign({}, record, { storage: 'fridge' }), today);
}

// D-096: preserve registration/move eligibility from the unchanged default
// rules plus declared type. A stricter shared read clock must not authorize a
// previously refused thaw of an unknown name declared as a non-safety type.
export function noFridgeLimit(record, today) {
  return registrationFridgeRuleFor(record, today) == null && foodTypeRule(record) == null;
}

// The name-word rule that governs this lot (null = none). Review 8 MF-B: there is no cooked yield.
// A name that reads as raw poultry, fish, meat, ground or cured meat is always on that raw clock,
// whatever cooked / leftover words it has and whatever its foodType ("Cooked chicken curry",
// "Leftover pork stew", "Leftover salmon sashimi": 2 or 3 days, not the shared 4-day cooked rule).
// Non-ground chat clocks remain stricter where D-091 requires it; ground clocks are shared (D-096).
// Ready-to-eat cooked food belongs in record_ready_food.
export function governingNameRule(record) {
  return unrecognizedSafetyRule(record && record.name);
}

// The bridge's fridge clock for this lot as if it sat in the fridge - the strictest of its name-word
// rule (governingNameRule) and its declared-type rule - ONLY when it is stricter than the unchanged
// registration/default rule (null, or a longer limit); else null. D-096: keep this write-guard
// contract even when the common read now enforces the same ground limit. daysLeft null = the bought date is
// unknown. The read path (inventory.js pantrySafety) and every write path use this same clock (review
// 7 MF-1: writes and reads agree). `fromName` says the name words set the clock.
// D-094 (TASK-103): the days are counted by the shared clock (MealPrepFoodSafety.pantryFridgeClock):
// storage history when the lot carries a complete one, else the bought date; a lot whose
// fridgeDaysUsed goes past the limit is unsafe before freezing (`unsafeBeforeFreeze`, expired).
export function stricterNameClock(record, today) {
  const shared = registrationFridgeRuleFor(record, today);
  let rule = governingNameRule(record);
  let fromName = rule != null;
  const typed = foodTypeRule(record);
  if (typed && (!rule || typed.days < rule.days)) { rule = typed; fromName = false; }
  if (!rule) return null;
  if (shared && shared.limitDays <= rule.days) return null;
  const clock = FoodSafety.pantryFridgeClock(record, rule.days, today);
  const result = {
    daysLeft: clock.daysLeft,
    limitDays: rule.days,
    safetyClass: rule.safetyClass,
    fromName
  };
  if (clock.unsafeBeforeFreeze) result.unsafeBeforeFreeze = true;
  return result;
}

// D-094: the lot carries fridgeDaysUsed (a whole number >= 0), so its fridge time before freezing is
// known and counts wherever it is stored.
export function hasFridgeDaysUsed(record) {
  const used = record ? record.fridgeDaysUsed : undefined;
  return typeof used === 'number' && Number.isSafeInteger(used) && used >= 0;
}

// The fridge clock of a lot as if it sat in the fridge: the shared rule and the bridge rule,
// whichever limit is SHORTER. Every place the bridge writes against a fridge limit uses this clock.
export function fridgeClock(record, today) {
  return stricterNameClock(record, today) || fridgeRuleFor(record, today);
}

// The fridge limit (days) the bridge READ applies to this lot as if it sat in the fridge (Infinity =
// none). update_pantry_item and undo_request never let a food-type change raise it.
export function readFridgeLimit(record, today) {
  const p = Object.assign({}, record, { storage: 'fridge' });
  const clock = stricterNameClock(p, today) || fridgeRuleFor(p, today);
  return clock ? clock.limitDays : Infinity;
}
