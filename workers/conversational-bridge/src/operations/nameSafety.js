// The bridge's name-only and declared-type fridge safety rules (TASK-099; STRICT reviews 5-6, owner
// decision D-093), shared by the write paths (pantryItems.js) and the read path (inventory.js
// pantrySafety) so both use one clock.
//
// D-093: a name INGREDIENT_DB does not know (by name or alias) is registered from chat only with a
// declared `foodType`. The type's fridge limit (raw-poultry and raw-seafood 2 days, raw-meat and
// cured-meat 3, cooked 4) applies together with the shared rules (shared/foodSafety.js) and the name
// word lists below; the shortest limit wins, so the word lists can only make a lot STRICTER. The word
// lists stay for two jobs: refusing a declared non-safety type on a name that reads as raw meat, fish
// or cured meat (`food_type_conflict`), and guarding lots the app created with no type.
//
// Name words. The shared rules give a fridge limit only to category Protein and only when the food
// class is perishable, so a name INGREDIENT_DB does not know ("Chicken wings in BBQ sauce", "Pork
// mince") can get no limit, or a looser one, from them. For such a name the bridge FAILS CLOSED: any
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
// Pure: no Firestore, no clock.
import '../../../../shared/foodSafety.js';

const FoodSafety = globalThis.MealPrepFoodSafety;
const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;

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
  if (!shared) return null;
  const classDays = SHARED_CLASS_DAYS[shared.safetyClass] || shared.limitDays;
  return foodTypeDays(foodType) > classDays ? { reads: shared.safetyClass, limitDays: classDays } : null;
}

// ── Name words ───────────────────────────────────────────────────────────────────────────────────
// Fridge safety classes the name alone can show. The shared 'ground' rule is left out on purpose: it
// matches "minced", which would catch minced garlic and other prepared vegetables. Its meat-only words
// are matched by NAME_ONLY_GROUND instead. The shared cured-processed words are included (review 6
// MF-4).
const NAME_ONLY_CLASSES = ['cured-processed', 'raw-sausage', 'variety', 'poultry', 'seafood', 'whole-cut'];
const NAME_ONLY_GROUND = { safetyClass: 'ground', days: 2, match: /\b(?:giniling|hamburgers?|stew[ -]+meats?|mince|meat[ -]?balls?|(?:burger[ -]+)?patty|patties)\b/i };
// Meat and fish words the shared regex does not list. Sardines and anchovies are left out on purpose:
// they are commonly canned and kept on the counter.
const NAME_ONLY_EXTRA = [
  { safetyClass: 'raw-sausage', days: 2, match: /\b(?:bratwursts?|kielbasas?)\b/i },
  { safetyClass: 'cured-processed', days: 3, match: /\b(?:hams?|luncheon(?:[ -]+meats?)?|lunch[ -]+meats?|deli[ -]+meats?|bolognas?)\b/i },
  // Raw cured Filipino breakfast meats: kept in the fridge or freezer, never shelf-stable.
  { safetyClass: 'cured-processed', days: 2, match: /\b(?:tocino|tapa)\b/i },
  { safetyClass: 'variety', days: 2, match: /\bgizzards?\b/i },
  { safetyClass: 'poultry', days: 2, match: /\b(?:quails?|geese|goose|pheasants?|hens?|pato)\b/i },
  { safetyClass: 'whole-cut', days: 3, match: /\b(?:pata|oxtails?|rabbits?|mutton|venison|carabao|kambing)\b/i },
  { safetyClass: 'seafood', days: 2, match: new RegExp('\\b(?:' + [
    'cod', 'mackerel', 'trout', 'halibut', 'haddock', 'pollock', 'snapper', 'sea[ -]?bass', 'catfish', 'hito', 'tanigue',
    'lapu[ -]?lapu', 'maya[ -]?maya', 'milkfish', 'dalagang[ -]+bukid', 'hasa[ -]?hasa', 'tulingan', 'swordfish', 'mahi[ -]?mahi',
    'lobsters?', 'octopus', 'cuttlefish', 'eels?', 'herrings?', 'crayfish', 'crawfish',
    'dory', 'pangasius', 'basa', 'pompano', 'groupers?', 'talaba', 'kani'
  ].join('|') + ')\\b', 'i') },
  // A fillet is fish or meat (review 6 MF-4): the strictest of the two, 2 days.
  { safetyClass: 'fish-or-meat', days: 2, match: /\bfill?ets?\b/i }
];

// Ground meat first: "pork mince" is ground (2 days), not only a whole cut (3 days).
const MEAT_RULES = [NAME_ONLY_GROUND]
  .concat(FoodSafety.FRIDGE_SAFETY_LIMITS.filter((rule) => NAME_ONLY_CLASSES.includes(rule.safetyClass)))
  .concat(NAME_ONLY_EXTRA)
  .map((rule) => Object.assign({}, rule, { all: new RegExp(rule.match.source, 'gi') }));

// Fixed non-meat forms, removed before the meat words are looked for (the rest of the name is still
// read: "Artichoke hearts with chicken" is raw poultry).
const FIXED_NON_MEAT = /\blamb'?s[ -]+lettuce\b|\bhearts?[ -]+of[ -]+(?:palm|romaine|celery|lettuce)\b|\b(?:artichoke|palm|celery|romaine|lettuce)[ -]+hearts?\b|\bgooseberr(?:y|ies)\b/gi;

// A false friend must follow the meat word as one phrase: only spaces or hyphens between, with at most
// sauce-style words in between ("mutton curry paste", "chicken bbq sauce").
const PHRASE_LEAD = '^(?:[ -]+(?:curry|bbq|barbecue|teriyaki|satay))*[ -]+';
const STRONG_FRIENDS = [
  'sauces?', 'stocks?', 'broths?', 'bouillon', 'powders?', 'granules', 'gravy', 'cheeses?', 'mayo', 'mayonnaise',
  'flavou?r(?:ed|ing|s)?', 'buns?', 'seasonings?', 'rubs?', 'marinades?', 'dressings?', 'pastes?', 'ketchup', 'chips?',
  'crackers?', 'crisps?', 'noodles?', 'ramen', 'yogh?urts?'
];
const FALSE_FRIEND_AFTER = new RegExp(PHRASE_LEAD + '(?:' + STRONG_FRIENDS.join('|') + ')\\b', 'i');
// Vague false friends clear only at the very end of the name ("Fish oil", "Chicken eggs").
const VAGUE_FRIEND_AT_END = /^[ -]+(?:butter|oils?|creams?|milk|eggs?|mushrooms?)\s*$/i;
// "Oyster mushrooms" is a mushroom wherever it stands in the name.
const OYSTER_MUSHROOM = /^[ -]+mushrooms?\b/i;
// "Fish balls" are a processed fish product; "beef balls" are meatballs, so balls only clears these.
const BALLS_AFTER = /^[ -]+balls?\b/i;
const BALLS_MEAT = /^(?:fish|squid|shrimp|prawn|cuttlefish|lobster|crab)s?$/i;
// A veggie word RIGHT before the meat word; only these words may stand between (review 6 MF-3).
const VEGGIE_BEFORE = /\b(?:veggie|vegan|vegetarian|meatless|meat[ -]?free|plant[ -]?based)(?:[ -]+(?:ground|minced|burger|style))*[ -]+$/i;
// Dried fish or seafood named as such ("dried fish", "dried squid") - fish and seafood only.
const DRIED_BEFORE = /\b(?:dried|dehydrated)[ -]+$/i;
const DRIED_CLASSES = ['seafood'];
// Canned / tinned / jarred right before the meat word, or right after it as "(canned)" / "in can": at
// most two plain words between (no joining word, no sauce-style word) on either side (review 6 MF-2).
const PRESERVED_BEFORE = /\b(?:canned|tinned|jarred)((?:[ -]+[a-z']+){0,2})[ -]+$/i;
const PRESERVED_AFTER = /^((?:[ -]+[a-z']+){0,2})(?:\s*\(\s*(?:canned|tinned|jarred)\s*\)|[ -]+in[ -]+(?:a[ -]+)?(?:cans?|tins?|jars?)\b)/i;
const JOINING_WORDS = /^(?:and|with|w|in|on|plus|n|or|the|a|of|over|under|for|to|from|into|inside)$/i;
const SAUCE_WORDS = new RegExp('^(?:' + STRONG_FRIENDS.join('|') + '|butter|oils?|creams?|milk)$', 'i');

function plainWords(between) {
  return between.split(/[ -]+/).filter(Boolean).every((word) => !JOINING_WORDS.test(word) && !SAUCE_WORDS.test(word));
}

function clearedByPreserved(before, after) {
  const a = PRESERVED_AFTER.exec(after);
  if (a && plainWords(a[1])) return true;
  const m = PRESERVED_BEFORE.exec(before);
  return m != null && plainWords(m[1]);
}

function clearedOccurrence(name, start, end, word, rule) {
  const after = name.slice(end);
  const before = name.slice(0, start);
  if (FALSE_FRIEND_AFTER.test(after) || VAGUE_FRIEND_AT_END.test(after)) return true;
  if (/^oysters?$/i.test(word) && OYSTER_MUSHROOM.test(after)) return true;
  if (BALLS_MEAT.test(word) && BALLS_AFTER.test(after)) return true;
  if (DRIED_CLASSES.includes(rule.safetyClass) && DRIED_BEFORE.test(before)) return true;
  return VEGGIE_BEFORE.test(before) || clearedByPreserved(before, after);
}

function isCalendarDay(value) {
  return typeof value === 'string' && DATE_ONLY.test(value) && FoodSafety.stockCalendarDay(value) != null;
}

// The raw meat, poultry, fish or cured meat rule a name INGREDIENT_DB does not know (by name or alias)
// reads as (the shortest limit over every meat word that is not cleared), or null.
export function unrecognizedSafetyRule(name) {
  const n = String(name || '').trim().toLowerCase();
  if (!n || FoodSafety.stockIngredientEntry(n)) return null;
  // Typographic apostrophes ("Lamb’s lettuce") read as plain ones.
  const text = n.replace(/[‘’ʼ]/g, "'").replace(FIXED_NON_MEAT, ' ');
  let strictest = null;
  for (const rule of MEAT_RULES) {
    if (rule.exclude && rule.exclude.test(text)) continue;
    rule.all.lastIndex = 0;
    let m;
    while ((m = rule.all.exec(text)) !== null) {
      const start = m.index;
      const end = start + m[0].length;
      if (!clearedOccurrence(text, start, end, m[0], rule) && (!strictest || rule.days < strictest.days)) {
        strictest = { safetyClass: rule.safetyClass, days: rule.days };
      }
      if (m[0].length === 0) rule.all.lastIndex += 1;
    }
  }
  return strictest;
}

export function unrecognizedSafetyFood(name) {
  const rule = unrecognizedSafetyRule(name);
  return rule ? rule.safetyClass : null;
}

// The shared fridge safety rule for this lot as if it were stored in the fridge (null = the lot has
// no shared fridge safety limit).
export function fridgeRuleFor(record, today) {
  return FoodSafety.pantryFridgeSafety(Object.assign({}, record, { storage: 'fridge' }), today);
}

// No fridge limit at all for this lot: no shared rule and no declared safety type.
export function noFridgeLimit(record, today) {
  return fridgeRuleFor(record, today) == null && foodTypeRule(record) == null;
}

// Cooked food named or typed as such (review 6 MF-1): only these yield to the shared cooked rule.
const COOKED_WORDS = /\b(?:cooked|leftovers?)\b/i;

function namedOrTypedCooked(record) {
  return COOKED_WORDS.test(String((record && record.name) || '')) || (record && record.foodType === 'cooked');
}

// The bridge's fridge clock for this lot as if it sat in the fridge - the strictest of its name-word
// rule and its declared-type rule - ONLY when it is stricter than the shared rule (the shared rule is
// null, or has a longer limit); else null. daysLeft null = the bought date is unknown.
//
// `yieldToCooked` (the read path only): when the shared rules read the lot as a cooked leftover AND
// the name says "cooked" / "leftover(s)" or the stored foodType is `cooked`, the NAME words yield to
// the shared 4-day rule ("Cooked chicken", parity with the app). A declared type never yields. Dish
// words alone (adobo, curry, stew, soup) no longer yield (review 6 MF-1): "Chicken adobo cut" keeps
// the raw poultry clock. The write paths never yield.
export function stricterNameClock(record, today, { yieldToCooked = false } = {}) {
  const shared = fridgeRuleFor(record, today);
  let rule = unrecognizedSafetyRule(record && record.name);
  if (rule && yieldToCooked && shared && shared.safetyClass === 'cooked-leftover' && namedOrTypedCooked(record)) rule = null;
  const typed = foodTypeRule(record);
  if (typed && (!rule || typed.days < rule.days)) rule = typed;
  if (!rule) return null;
  if (shared && shared.limitDays <= rule.days) return null;
  const bought = isCalendarDay(record.purchaseDate) ? FoodSafety.stockCalendarDay(record.purchaseDate) : null;
  return {
    daysLeft: bought == null ? null : bought + rule.days - FoodSafety.stockCalendarDay(today),
    limitDays: rule.days,
    safetyClass: rule.safetyClass
  };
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
  const clock = stricterNameClock(p, today, { yieldToCooked: true }) || fridgeRuleFor(p, today);
  return clock ? clock.limitDays : Infinity;
}
