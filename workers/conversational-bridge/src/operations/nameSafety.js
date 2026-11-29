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

// ── Name words ───────────────────────────────────────────────────────────────────────────────────
// Fridge safety classes the name alone can show. The shared 'ground' rule is left out on purpose: it
// matches "minced", which would catch minced garlic and other prepared vegetables. Its meat-only words
// are matched by NAME_ONLY_GROUND instead. The shared cured-processed words are included (review 6
// MF-4).
const NAME_ONLY_CLASSES = ['cured-processed', 'raw-sausage', 'variety', 'poultry', 'seafood', 'whole-cut'];
const NAME_ONLY_GROUND = { safetyClass: 'ground', days: 2, match: new RegExp('\\b(?:' + [
  'giniling', 'hamburgers?', 'stew[ -]+meats?', 'mince', 'meat[ -]?balls?', '(?:burger[ -]+)?patty', 'patties',
  // Review 7 MF-2 / should-fix 3: ground meat named as such, and Filipino ground-meat products.
  '(?:ground|minced?)[ -]+meats?', 'embutido', 'siomai', 'shu[ -]?mai', 'lumpia(?:ng)?[ -]+shanghai', '(?:lumpia|shanghai)[ -]+fillings?'
].join('|') + ')\\b', 'i') };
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
  // Review 7 should-fix 3: cuts, bones and offal, and the Spanish / French words.
  { safetyClass: 'whole-cut', days: 3, match: /\b(?:spare[ -]?ribs?|tenderloins?|rib[ -]?eyes?|soup[ -]+bones?|trotters?|cerdo)\b/i },
  { safetyClass: 'variety', days: 2, match: /\b(?:bone[ -]+marrow|sisig)\b/i },
  { safetyClass: 'poultry', days: 2, match: /\b(?:drumsticks?|wings?|thighs?|pollo|poulet)\b/i },
  // "Breast" alone (cut words only around it) is poultry; next to a meat word, that word already reads.
  { safetyClass: 'poultry', days: 2, match: /^(?:(?:boneless|skinless|bone[ -]+in|raw|fresh|whole|split|half)[ -]+)*breasts?(?:[ -]+(?:fillets?|halves|cutlets?|strips?|cubes?|pieces?))?$/i },
  { safetyClass: 'seafood', days: 2, match: /\bfrog[ -]+legs?\b/i },
  { safetyClass: 'cured-processed', days: 2, match: /\bhamonado\b/i },
  // Raw fish or meat dishes and processed fish-or-meat rolls: the strictest of the two, 2 days.
  { safetyClass: 'fish-or-meat', days: 2, match: /\b(?:kikiam|tartare|carpaccio)\b/i },
  { safetyClass: 'seafood', days: 2, match: new RegExp('\\b(?:' + [
    'cod', 'mackerel', 'trout', 'halibut', 'haddock', 'pollock', 'snapper', 'sea[ -]?bass', 'catfish', 'hito', 'tanigue',
    'lapu[ -]?lapu', 'maya[ -]?maya', 'milkfish', 'dalagang[ -]+bukid', 'hasa[ -]?hasa', 'tulingan', 'swordfish', 'mahi[ -]?mahi',
    'lobsters?', 'octopus', 'cuttlefish', 'eels?', 'herrings?', 'crayfish', 'crawfish',
    'dory', 'pangasius', 'basa', 'pompano', 'groupers?', 'talaba', 'kani',
    // Review 7 should-fix 3.
    'crab[ -]?meat', 'langoustines?', 'abalones?', 'uni', 'roe', 'ikura', 'sashimi', 'ceviche', 'lox', 'gravlax', 'surimi', 'tinapa',
    'sapsap', 'tamban', 'dilis', 'dulong', 'espada', 'dalag', 'pampano', 'talakitok', 'bisugo', 'pescados?', 'camaron(?:es)?'
  ].join('|') + ')\\b', 'i') },
  // A fillet is fish or meat (review 6 MF-4): the strictest of the two, 2 days.
  { safetyClass: 'fish-or-meat', days: 2, match: /\bfill?ets?\b/i },
  // Review 7 MF-2: bare "meat" ("Raw meat", "Mixed meat"). Cleared by "coconut meat", "imitation meat",
  // "plant-based meat" (right before), and "meat tenderizer", "meat substitute", "meat-free" (right after).
  { safetyClass: 'whole-cut', days: 3, match: /\bmeats?\b/i,
    // Review 8 should-fix 3: "buko meat" (young coconut), "Beyond meat" (a plant-based brand) and "meat pie crust".
    clearBefore: /\b(?:coconut|buko|beyond|imitation|plant[ -]?based)[ -]+$/i,
    clearAfter: /^(?:[ -]+(?:tenderi[sz]ers?|tenderi[sz]ing|substitutes?|alternatives?|analogues?|pie[ -]+crusts?)\b|-free\b)/i }
];

// Review 7 MF-2: every INGREDIENT_DB entry the shared rules give a raw-protein fridge class adds its
// name and aliases (lowercased, word-bounded, optional plural s) to the name words, with that entry's
// class and fridge limit ("karne", "baka", "baboy", "isda", "sugpo", "calamares"). Built once at
// module load from the same INGREDIENT_DB the bridge reads; the hand-written lists above stay.
const RAW_PROTEIN_CLASSES = ['poultry', 'seafood', 'ground', 'whole-cut', 'raw-sausage', 'variety', 'cured-processed'];
const REFERENCE_DAY = '2000-01-01';

function escapePhrase(phrase) {
  return phrase.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/ /g, '[ -]+');
}

export const DB_DERIVED_RULES = (() => {
  const groups = new Map();
  for (const entry of FoodSafety.INGREDIENT_DB) {
    const rule = FoodSafety.pantryFridgeSafety({ name: entry.name, category: entry.category, storage: 'fridge', purchaseDate: REFERENCE_DAY }, REFERENCE_DAY);
    if (!rule || !RAW_PROTEIN_CLASSES.includes(rule.safetyClass)) continue;
    const key = rule.safetyClass + '/' + rule.limitDays;
    if (!groups.has(key)) groups.set(key, { safetyClass: rule.safetyClass, days: rule.limitDays, phrases: new Set() });
    for (const value of [entry.name, ...(entry.aliases || [])]) {
      // "Pork Belly (Liempo)" gives "pork belly" and "liempo".
      for (const part of String(value).toLowerCase().split(/[()/]/)) {
        const phrase = part.trim().replace(/\s+/g, ' ');
        if (phrase) groups.get(key).phrases.add(phrase);
      }
    }
  }
  return Object.freeze([...groups.values()].map((group) => Object.freeze({
    safetyClass: group.safetyClass,
    days: group.days,
    match: new RegExp('(?<![a-z0-9])(?:' + [...group.phrases].sort((a, b) => b.length - a.length).map(escapePhrase).join('|') +
      ')s?(?![a-z0-9])', 'i')
  })));
})();

// Ground meat first: "pork mince" is ground (2 days), not only a whole cut (3 days).
const MEAT_RULES = [NAME_ONLY_GROUND]
  .concat(FoodSafety.FRIDGE_SAFETY_LIMITS.filter((rule) => NAME_ONLY_CLASSES.includes(rule.safetyClass)))
  .concat(NAME_ONLY_EXTRA)
  .concat(DB_DERIVED_RULES)
  .map((rule) => Object.assign({}, rule, { all: new RegExp(rule.match.source, 'gi') }));

// Fixed non-meat forms, removed before the meat words are looked for (the rest of the name is still
// read: "Artichoke hearts with chicken" is raw poultry).
// Review 7: moringa "drumstick" leaves and pods, the Carabao mango, winged beans, and "sabaw ng ..."
// (broth of ...) are not meat. Review 8: only the listed broths; kidney beans.
const FIXED_NON_MEAT = new RegExp([
  "\\blamb'?s[ -]+lettuce\\b", '\\bhearts?[ -]+of[ -]+(?:palm|romaine|celery|lettuce)\\b', '\\b(?:artichoke|palm|celery|romaine|lettuce)[ -]+hearts?\\b',
  '\\bgooseberr(?:y|ies)\\b', '\\bdrumsticks?[ -]+(?:leaves|leaf|pods?)\\b', '\\b(?:moringa|malunggay)[ -]+drumsticks?\\b',
  '\\bcarabao[ -]+mangoe?s?\\b', '\\bwing(?:ed)?[ -]+beans?\\b',
  // Review 8 should-fix 2: only these broths ("sabaw ng isda" and "sabaw ng hipon" read as fish).
  '\\bsabaw[ -]+ng[ -]+(?:manok|baka|baboy|buto|gulay)\\b',
  // Review 8 should-fix 3: moringa pods named "drumsticks (moringa)", and kidney beans.
  '\\bdrumsticks?[ -]*\\(\\s*(?:moringa|malunggay)\\s*\\)', '(?<!\\b(?:pork|beef|lamb|veal|goat|chicken|baboy|baka|kambing)[ -]+)\\bkidney[ -]+beans?\\b',
  // Review 9 MF-1: only a siomai / shumai / lumpia wrapper is a dough sheet; other ground words keep their clock.
  // Review 9 should-fix 1: a meat word right before kidney beans keeps the kidney ("Pork kidney beans").
  '\\b(?:siomai|shu[ -]?mai|lumpia(?:ng)?(?:[ -]+shanghai)?)[ -]+wrappers?\\b'
].join('|'), 'gi');

// A false friend must follow the meat word as one phrase: only spaces or hyphens between, with at most
// sauce-style words in between ("mutton curry paste", "chicken bbq sauce").
const PHRASE_LEAD = '^(?:[ -]+(?:curry|bbq|barbecue|teriyaki|satay))*[ -]+';
const STRONG_FRIENDS = [
  'sauces?', 'stocks?', 'broths?', 'bouillon', 'powders?', 'granules', 'gravy', 'cheeses?', 'mayo', 'mayonnaise',
  'flavou?r(?:ed|ing|s)?', 'buns?', 'seasonings?', 'rubs?', 'marinades?', 'dressings?', 'pastes?', 'ketchup', 'chips?',
  'crackers?', 'crisps?', 'noodles?', 'ramen', 'yogh?urts?', 'bagoong', 'patis'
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
// Fermented shrimp and fish pastes ("bagoong hipon", "fermented shrimp"): seafood words only.
const FERMENTED_BEFORE = /\b(?:bagoong|fermented)[ -]+$/i;
// Canned / tinned / jarred right before the meat word, or right after it as "(canned)" / "in can": at
// most two plain words between (no joining word, no sauce-style word, no "style") on either side
// (review 6 MF-2). Review 7 should-fix 4: "jarred" / "in a jar" clears only fish and seafood words
// (jarred chicken or meat is not a shelf-stable form the household buys), "-style" never clears
// ("Canned-style chicken"), and a raw / uncooked / fresh word anywhere in the name blocks the clear.
const PRESERVED_BEFORE = /\b(canned|tinned|jarred)((?:[ -]+[a-z']+){0,2})[ -]+$/i;
const PRESERVED_AFTER = /^((?:[ -]+[a-z']+){0,2})(?:\s*\(\s*(canned|tinned|jarred)\s*\)|[ -]+in[ -]+(?:a[ -]+)?(cans?|tins?|jars?)\b)/i;
const JAR_FORM = /^(?:jarred|jars?)$/i;
const JAR_CLASSES = ['seafood'];
const RAW_WORD_ANYWHERE = /\b(?:raw|uncooked|fresh)\b/i;
const JOINING_WORDS = /^(?:and|with|w|in|on|plus|n|or|the|a|of|over|under|for|to|from|into|inside)$/i;
const SAUCE_WORDS = new RegExp('^(?:' + STRONG_FRIENDS.join('|') + '|butter|oils?|creams?|milk)$', 'i');
const STYLE_WORDS = /^(?:style|styled)$/i;

function plainWords(between) {
  return between.split(/[ -]+/).filter(Boolean).every((word) => !JOINING_WORDS.test(word) && !SAUCE_WORDS.test(word) && !STYLE_WORDS.test(word));
}

function preservedFormClears(form, rule) {
  return !JAR_FORM.test(form) || JAR_CLASSES.includes(rule.safetyClass);
}

function clearedByPreserved(name, before, after, rule) {
  if (RAW_WORD_ANYWHERE.test(name)) return false;
  const a = PRESERVED_AFTER.exec(after);
  if (a && plainWords(a[1]) && preservedFormClears(a[2] || a[3], rule)) return true;
  const m = PRESERVED_BEFORE.exec(before);
  return m != null && plainWords(m[2]) && preservedFormClears(m[1], rule);
}

function clearedOccurrence(name, start, end, word, rule) {
  const after = name.slice(end);
  const before = name.slice(0, start);
  if (rule.clearBefore && rule.clearBefore.test(before)) return true;
  if (rule.clearAfter && rule.clearAfter.test(after)) return true;
  if (FALSE_FRIEND_AFTER.test(after) || VAGUE_FRIEND_AT_END.test(after)) return true;
  if (/^oysters?$/i.test(word) && OYSTER_MUSHROOM.test(after)) return true;
  if (BALLS_MEAT.test(word) && BALLS_AFTER.test(after)) return true;
  if (DRIED_CLASSES.includes(rule.safetyClass) && (DRIED_BEFORE.test(before) || FERMENTED_BEFORE.test(before))) return true;
  return VEGGIE_BEFORE.test(before) || clearedByPreserved(name, before, after, rule);
}

// ── Name normalisation (review 7 should-fix 2, review 8 MF-A) ──────────────────────────────────
// For MATCHING only; the name is stored as given. One spelling (normalizeNameForMatch) is not
// enough: deleting a zero-width space joins "Chicken<ZWSP>thighs" into "chickenthighs", and NFKC
// composes "Chicken" + a combining accent into "chickeń"; neither matches a word. So the words are
// read over every spelling below (nameMatchVariants) and the STRICTEST reading wins.
const FORMAT_CHARS = /[\p{Cf}\u180E]/gu;
const COMBINING_MARKS = /\p{M}/gu;

// "_" always reads as a space; the camelCase split is made in one copy and not the other, so an odd
// capital inside a word ("ChicKen") is still read as the plain word.
function finishVariant(text, split) {
  let t = text.replace(/_+/g, ' ');
  if (split) t = t.replace(/(\p{Ll})(\p{Lu})/gu, '$1 $2');
  return t.toLowerCase().replace(/[\u2018\u2019\u02BC]/g, "'").replace(/\s+/g, ' ').trim();
}

export function normalizeNameForMatch(name) {
  return finishVariant(String(name || '').normalize('NFKC').replace(FORMAT_CHARS, ''), true);
}

// The spellings of a name the name words are read over (review 8 MF-A), each with "_" read as a space
// and with and without camelCase boundaries read as spaces:
//   1. as typed (lowercased);
//   2. format characters (\p{Cf}: zero-width spaces and joiners, word joiner, soft hyphen, BOM) and
//      combining marks read as a space ("Chicken<ZWSP>thighs" -> "chicken thighs");
//   3. format characters deleted ("Chic<ZWSP>ken" -> "chicken"), then NFKC;
//   4. NFKD with every combining mark removed, then NFKC ("Chícken", "Póllo", "Camarón" -> plain
//      letters; full-width letters read as plain ones).
export function nameMatchVariants(name) {
  const raw = String(name || '');
  const bases = [
    raw,
    raw.replace(FORMAT_CHARS, ' ').replace(COMBINING_MARKS, ' '),
    raw.replace(FORMAT_CHARS, '').normalize('NFKC'),
    raw.normalize('NFKD').replace(COMBINING_MARKS, '').normalize('NFKC')
  ];
  const variants = new Set();
  for (const base of bases) {
    for (const split of [false, true]) {
      const text = finishVariant(base, split);
      if (text) variants.add(text);
    }
  }
  return [...variants];
}

// A name that mixes Latin letters with Cyrillic or Greek ones ("Сhicken" with a Cyrillic С) cannot
// be read safely: the words would not match. Refused as unreadable_name (ask the user to retype it).
const LATIN_LETTER = /\p{Script=Latin}/u;
const LOOKALIKE_LETTER = /[\p{Script=Cyrillic}\p{Script=Greek}]/u;

export function isUnreadableName(name) {
  const text = String(name || '').normalize('NFKC');
  return LATIN_LETTER.test(text) && LOOKALIKE_LETTER.test(text);
}

// The raw meat, poultry, fish or cured meat rule a name INGREDIENT_DB does not know (by name or alias)
// reads as (the shortest limit over every meat word that is not cleared), or null. The known-name
// check uses the name exactly as the shared rules read it (trimmed, lowercased), so "Chicken_Breast"
// is NOT the known Chicken Breast (the shared read would not see "chicken" in it) and is read here.
export function unrecognizedSafetyRule(name) {
  const n = String(name || '').trim().toLowerCase();
  if (!n || FoodSafety.stockIngredientEntry(n)) return null;
  return nameWordRule(name);
}

// What the name's words read as, whether or not INGREDIENT_DB knows the name (null = nothing): the
// strictest reading over every spelling of the name (review 8 MF-A).
export function nameWordRule(name) {
  let strictest = null;
  for (const variant of nameMatchVariants(name)) {
    const rule = variantWordRule(variant);
    if (rule && (!strictest || rule.days < strictest.days)) strictest = rule;
  }
  return strictest;
}

function variantWordRule(variant) {
  const text = variant.replace(FIXED_NON_MEAT, ' ');
  if (!text.trim()) return null;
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

// The name-word rule that governs this lot (null = none). Review 8 MF-B: there is no cooked yield.
// A name that reads as raw poultry, fish, meat, ground or cured meat is always on that raw clock,
// whatever cooked / leftover words it has and whatever its foodType ("Cooked chicken curry",
// "Leftover pork stew", "Leftover salmon sashimi": 2 or 3 days, not the shared 4-day cooked rule).
// Chat is stricter than the app here (D-091); ready-to-eat cooked food belongs in record_ready_food.
export function governingNameRule(record) {
  return unrecognizedSafetyRule(record && record.name);
}

// The bridge's fridge clock for this lot as if it sat in the fridge - the strictest of its name-word
// rule (governingNameRule) and its declared-type rule - ONLY when it is stricter than the shared rule
// (the shared rule is null, or has a longer limit); else null. daysLeft null = the bought date is
// unknown. The read path (inventory.js pantrySafety) and every write path use this same clock (review
// 7 MF-1: writes and reads agree). `fromName` says the name words set the clock.
// D-094 (TASK-103): the days are counted by the shared clock (MealPrepFoodSafety.pantryFridgeClock):
// storage history when the lot carries a complete one, else the bought date; a lot whose
// fridgeDaysUsed goes past the limit is unsafe before freezing (`unsafeBeforeFreeze`, expired).
export function stricterNameClock(record, today) {
  const shared = fridgeRuleFor(record, today);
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
