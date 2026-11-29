// The bridge's name-only fridge safety rules (TASK-099, STRICT review 5 MF-A/MF-C), shared by the
// write paths (pantryItems.js) and the read path (inventory.js pantrySafety) so both use one clock.
//
// The shared rules (shared/foodSafety.js) give a fridge limit only to category Protein and only when
// the food class is perishable, so a name INGREDIENT_DB does not know ("Chicken wings in BBQ sauce",
// "Pork mince") can get no limit, or a looser one, from them. For such a name the bridge FAILS CLOSED:
// any raw meat, poultry or fish word anywhere in the name makes it a safety lot, whatever joins it to
// other words ("w/", "+", "/", "-", ";", "(...)", "plus", "on", "n" or nothing at all). A meat word is
// cleared only when
//   - a false-friend word comes IMMEDIATELY after it as one phrase ("steak sauce", "fish balls",
//     "chicken stock", "goat cheese", "oyster mushrooms", "tuna mayo", "chicken-flavored",
//     "hamburger buns", "mutton curry paste"), or
//   - a veggie word comes just before it in the same phrase ("vegan chicken", "plant-based ground
//     beef", "veggie burger patties", "meatless tapa"), or
//   - "dried" comes immediately before it ("dried fish", "Dried Fish (Tuyo)", "dried squid": the
//     shared exclusion for dried food, narrowed to the meat word it names), or
//   - it is part of a fixed non-meat form ("lamb's lettuce", "hearts of palm", "artichoke hearts").
// A name that says canned, tinned or jarred is not a raw safety lot (the shared exclusion behaviour).
// Every other shared exclusion word (beans, tofu, eggs, dried...) no longer clears a meat word: "Pork
// and beans" is raw pork to the bridge unless the name says canned. That friction is accepted
// (README "Names the bridge reads as raw meat").
//
// Pure: no Firestore, no clock.
import '../../../../shared/foodSafety.js';

const FoodSafety = globalThis.MealPrepFoodSafety;
const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;

// Fridge safety classes the name alone can show. The shared 'ground' rule is left out on purpose: it
// matches "minced", which would catch minced garlic and other prepared vegetables. Its meat-only words
// are matched by NAME_ONLY_GROUND instead.
const NAME_ONLY_CLASSES = ['raw-sausage', 'variety', 'poultry', 'seafood', 'whole-cut'];
const NAME_ONLY_GROUND = { safetyClass: 'ground', days: 2, match: /\b(?:giniling|hamburgers?|stew[ -]+meats?|mince|meat[ -]?balls?|(?:burger[ -]+)?patty|patties)\b/i };
// Meat and fish words the shared regex does not list. Sardines and anchovies are left out on purpose:
// they are commonly canned and kept on the counter.
const NAME_ONLY_EXTRA = [
  { safetyClass: 'raw-sausage', days: 2, match: /\b(?:bratwursts?|kielbasas?)\b/i },
  { safetyClass: 'cured-processed', days: 3, match: /\bhams?\b/i },
  // Raw cured Filipino breakfast meats: kept in the fridge or freezer, never shelf-stable.
  { safetyClass: 'cured-processed', days: 2, match: /\b(?:tocino|tapa)\b/i },
  { safetyClass: 'variety', days: 2, match: /\bgizzards?\b/i },
  { safetyClass: 'poultry', days: 2, match: /\b(?:quails?|geese|goose|pheasants?)\b/i },
  { safetyClass: 'whole-cut', days: 3, match: /\b(?:pata|oxtails?|rabbits?|mutton|venison|carabao)\b/i },
  { safetyClass: 'seafood', days: 2, match: new RegExp('\\b(?:' + [
    'cod', 'mackerel', 'trout', 'halibut', 'haddock', 'pollock', 'snapper', 'sea[ -]?bass', 'catfish', 'hito', 'tanigue',
    'lapu[ -]?lapu', 'maya[ -]?maya', 'milkfish', 'dalagang[ -]+bukid', 'hasa[ -]?hasa', 'tulingan', 'swordfish', 'mahi[ -]?mahi',
    'lobsters?', 'octopus', 'cuttlefish', 'eels?', 'herrings?', 'crayfish', 'crawfish'
  ].join('|') + ')\\b', 'i') }
];

// Ground meat first: "pork mince" is ground (2 days), not only a whole cut (3 days).
const MEAT_RULES = [NAME_ONLY_GROUND]
  .concat(FoodSafety.FRIDGE_SAFETY_LIMITS.filter((rule) => NAME_ONLY_CLASSES.includes(rule.safetyClass)))
  .concat(NAME_ONLY_EXTRA)
  .map((rule) => Object.assign({}, rule, { all: new RegExp(rule.match.source, 'gi') }));

// Not a raw safety lot at all (the shared exclusion for preserved packs).
const PRESERVED = /\b(?:canned|tinned|jarred)\b/i;

// Fixed non-meat forms, removed before the meat words are looked for (the rest of the name is still
// read: "Artichoke hearts with chicken" is raw poultry).
const FIXED_NON_MEAT = /\blamb'?s[ -]+lettuce\b|\bhearts?[ -]+of[ -]+(?:palm|romaine|celery|lettuce)\b|\b(?:artichoke|palm|celery|romaine|lettuce)[ -]+hearts?\b|\bgooseberr(?:y|ies)\b/gi;

// The false friend must follow the meat word as one phrase: only spaces or hyphens between, with at
// most a sauce-style word in between ("mutton curry paste", "chicken bbq sauce"). Anything else
// between them ("chicken WINGS bbq sauce", "chicken, sauce", "chicken (sauce)") leaves the meat word
// standing.
const FALSE_FRIEND_AFTER = new RegExp('^(?:[ -]+(?:curry|bbq|barbecue|teriyaki|satay))*[ -]+(?:' + [
  'sauces?', 'stocks?', 'broths?', 'bouillon', 'powders?', 'granules', 'gravy', 'cheeses?', 'mushrooms?', 'mayo', 'mayonnaise',
  'flavou?r(?:ed|ing|s)?', 'buns?', 'seasonings?', 'rubs?', 'marinades?', 'dressings?', 'pastes?', 'oils?', 'ketchup', 'chips?',
  'crackers?', 'crisps?', 'noodles?', 'ramen', 'milk', 'yogh?urts?', 'creams?', 'butter', 'eggs?'
].join('|') + ')\\b', 'i');
// "Fish balls" are a processed fish product; "beef balls" are meatballs, so balls only clears these.
const BALLS_AFTER = /^[ -]+balls?\b/i;
const BALLS_MEAT = /^(?:fish|squid|shrimp|prawn|cuttlefish|lobster|crab)s?$/i;
// A veggie word just before the meat word, in the same phrase (at most two words between it and the
// meat word, joined only by spaces or hyphens, none of them a joining word).
const VEGGIE_BEFORE = /\b(?:veggie|vegan|vegetarian|meatless|meat[ -]?free|plant[ -]?based)((?:[ -]+[a-z']+){0,2})[ -]+$/i;
const JOINING_WORDS = /^(?:and|with|w|in|on|plus|n|or|the|a|of|over|under|for|to)$/i;
// Dried meat or fish named as such ("dried fish", "dried squid"): the shared exclusion, but only for
// the meat word "dried" comes right before ("Chicken wings with dried herbs" is still raw poultry).
const DRIED_BEFORE = /\b(?:dried|dehydrated)[ -]+$/i;

function clearedByVeggie(before) {
  const m = VEGGIE_BEFORE.exec(before);
  if (!m) return false;
  return m[1].split(/[ -]+/).filter(Boolean).every((word) => !JOINING_WORDS.test(word));
}

function clearedOccurrence(name, start, end, word) {
  const after = name.slice(end);
  if (FALSE_FRIEND_AFTER.test(after)) return true;
  if (BALLS_MEAT.test(word) && BALLS_AFTER.test(after)) return true;
  const before = name.slice(0, start);
  return DRIED_BEFORE.test(before) || clearedByVeggie(before);
}

function isCalendarDay(value) {
  return typeof value === 'string' && DATE_ONLY.test(value) && FoodSafety.stockCalendarDay(value) != null;
}

// The raw meat, poultry or fish rule a name INGREDIENT_DB does not know (by name or alias) reads as
// (the shortest limit over every meat word that is not cleared), or null.
export function unrecognizedSafetyRule(name) {
  const n = String(name || '').trim().toLowerCase();
  if (!n || FoodSafety.stockIngredientEntry(n) || PRESERVED.test(n)) return null;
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
      if (!clearedOccurrence(text, start, end, m[0]) && (!strictest || rule.days < strictest.days)) {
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

// The bridge's name-only fridge clock for this lot as if it sat in the fridge, ONLY when it is
// stricter than the shared rule (the shared rule is null, or has a longer limit); else null.
// daysLeft null = the bought date is unknown.
//
// `yieldToCooked` (the read path only): when the shared rules read the lot as a cooked leftover
// ("Chicken Curry", 4 days), the read keeps the shared verdict (parity with the app). The write paths
// do not pass it: a raw "Chicken adobo cut" also matches the shared cooked words, so chat writes keep
// the stricter raw clock.
export function stricterNameClock(record, today, { yieldToCooked = false } = {}) {
  const rule = unrecognizedSafetyRule(record && record.name);
  if (!rule) return null;
  const shared = fridgeRuleFor(record, today);
  if (shared && (shared.limitDays <= rule.days || (yieldToCooked && shared.safetyClass === 'cooked-leftover'))) return null;
  const bought = isCalendarDay(record.purchaseDate) ? FoodSafety.stockCalendarDay(record.purchaseDate) : null;
  return {
    daysLeft: bought == null ? null : bought + rule.days - FoodSafety.stockCalendarDay(today),
    limitDays: rule.days,
    safetyClass: rule.safetyClass
  };
}

// The fridge clock of a lot as if it sat in the fridge: the shared rule and the name-only rule,
// whichever limit is SHORTER. Every place the bridge reads a fridge limit uses this clock.
export function fridgeClock(record, today) {
  return stricterNameClock(record, today) || fridgeRuleFor(record, today);
}
