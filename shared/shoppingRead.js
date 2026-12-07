(function () {
const NAME_CACHE_LIMIT = 2048;
const PAIR_CACHE_ROWS = 512;
const PAIR_CACHE_COLUMNS = 256;

function remember(cache, key, value, limit) {
  if (cache.size >= limit) cache.delete(cache.keys().next().value);
  cache.set(key, value);
  return value;
}

function memoizeName(compute) {
  const cache = new Map();
  return function(name) {
    if (typeof name !== 'string') return compute(name);
    if (cache.has(name)) return cache.get(name);
    return remember(cache, name, Object.freeze(compute(name)), NAME_CACHE_LIMIT);
  };
}

const normalizeIngredientName = memoizeName(function(name) {
  return name.toLowerCase()
    .replace(/\([^)]*\)/g, '')        // strip "(bone-in pieces)", "(optional)", etc.
    .replace(/\s+or\s+.*/i, '')       // strip "or sayote", "or chicken broth"
    .replace(/\b(bone-in|boneless|fresh|dried|sliced|diced|chopped|minced|small|medium|large|thumb-sized|instant|whole|raw|cooked)\b/gi, '')
    .replace(/\s+/g, ' ')
    .trim();
});

const SERVING_INGREDIENT_NOTE = /\b(?:for (?:serving|garnish|drizzling|squeezing|coating|dipping)|to serve)\b/i;
const WATER_INGREDIENT_LINE = /^\s*(?:(?:hot|cold|ice)\s+)?water(?:\s*,\s*plus more\b.*)?\s*$/i;

function ingredientLineRole(ing) {
  var name = ing.name || '';
  if (ing.optional === true || /\(optional\)|,\s*optional\b/i.test(name)) return 'optional';
  if (SERVING_INGREDIENT_NOTE.test(name) ||
      (/\bday of serving\b/i.test(name) && /\bgarnish\b/i.test(name))) return 'serving';
  if (WATER_INGREDIENT_LINE.test(name)) return 'water';
  return 'required';
}

const ingredientNameSegments = memoizeName(function(name) {
  // Prep notes follow the first comma, except a leading run of descriptors
  // ("Boneless, skinless chicken thighs") which belongs to the name itself.
  var segments = (name || '').replace(/\([^)]*\)/g, ' ').replace(/\s+packed\s+in\s.*$/i, '')
    .replace(/\bshort-\s*,\s*medium-\s*,\s*(?:or\s+)?long-grain\s+(?=(?:white\s+)?rice\b)/gi, '')
    .split(',').map(function(segment) { return segment.trim(); });
  var descriptor = /^(?:(?:boneless|skinless|fresh|dried|canned|frozen|raw|cooked|large|medium|small|whole|low-sodium|reduced-sodium)(?:\s+|$))+$/i;
  while (segments.length > 1 && descriptor.test(segments[0])) segments.shift();
  return segments;
});

const INGREDIENT_IDENTITY_MODIFIERS = new Set([
  'evaporated', 'condensed', 'coconut', 'almond', 'oat', 'soy', 'powdered',
  'cream', 'peanut', 'sour', 'sweetened', 'glutinous', 'malagkit', 'sticky',
  'sushi', 'sesame', 'toasted'
]);

function hasIngredientIdentityModifier(words, sharedWords = []) {
  var head = words[words.length - 1];
  return words.slice(0, -1).some(function(word) {
    return INGREDIENT_IDENTITY_MODIFIERS.has(word) && !sharedWords.includes(word) &&
      (word !== 'soy' || head === 'milk' || head === 'sauce');
  });
}

const ingredientMatchWords = memoizeName(function(name) {
  var baseName = ingredientNameSegments(name)[0];
  if (/\brice$/i.test(baseName)) {
    baseName = baseName.replace(/\b(?:white|steamed|cooked|plain|leftover|day-old|(?:short|medium|long)-grain)\b/gi, '');
  }
  // The shared normalizer already handles the other prep and size descriptors.
  var normalized = normalizeIngredientName(baseName).replace(
    /^(?:(?:canned|frozen|grated|peeled|skinless|low-sodium|reduced-sodium|of)(?:\s+|$))+/, ''
  );
  var words = (normalized.match(/[\p{L}\p{N}]+/gu) || []).map(function(word) {
    if (word === 'leaves') return 'leaf';
    if (word.length <= 3) return word;
    return word.replace(/(potato|tomato|ch|sh|ss|x|zz)es$/, '$1')
      .replace(/([^sui])s$/, '$1');
  });
  var unit = /^(?:clove|head|bunch|sprig|stalk|piece|slice|fillet|leaf|can|package|pack|bag|jar|bottle|floret)$/;
  while (words.length > 1 && unit.test(words[words.length - 1])) words.pop();
  return words;
});

const ingredientPairCache = new Map();
function ingredientNamesMatch(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string') return matchIngredientNames(a, b);
  let row = ingredientPairCache.get(a);
  if (!row) row = remember(ingredientPairCache, a, new Map(), PAIR_CACHE_ROWS);
  const cached = row.get(b);
  if (cached !== undefined) return cached;
  return remember(row, b, matchIngredientNames(a, b), PAIR_CACHE_COLUMNS);
}

function matchIngredientNames(a, b) {
  var aWords = ingredientMatchWords(a);
  var bWords = ingredientMatchWords(b);
  if (!aWords.length || !bWords.length) return false;
  var aName = aWords.join(' ');
  var bName = bWords.join(' ');
  if (aName === bName) return true;

  var shorter = aWords.length < bWords.length ? aWords : bWords;
  var longer = shorter === aWords ? bWords : aWords;
  if (shorter.length < longer.length &&
      shorter[shorter.length - 1] === longer[longer.length - 1] &&
      shorter.every(function(word) { return longer.includes(word); }) &&
      !hasIngredientIdentityModifier(longer, shorter)) return true;

  return (INGREDIENT_AVAILABILITY_ALIASES.get(aName)?.has(bName) ||
          INGREDIENT_AVAILABILITY_ALIASES.get(bName)?.has(aName)) === true;
}


const INGREDIENT_AVAILABILITY_ALIASES = new Map();
globalThis.MealPrepFoodSafety.INGREDIENT_DB.forEach(function(entry) {
 var name = ingredientMatchWords(entry.name).join(' ');
 var aliases = INGREDIENT_AVAILABILITY_ALIASES.get(name) || new Set();
 (entry.aliases || []).forEach(function(alias) { aliases.add(ingredientMatchWords(alias).join(' ')); });
 INGREDIENT_AVAILABILITY_ALIASES.set(name, aliases);
});
function shouldRestockStaple(p) {
 return globalThis.MealPrepFoodSafety.isStaple(p) && (p.stockLevel === 'low' || p.stockLevel === 'empty') && !p.suggestDismissed;
}
function groceryItemInPantry(item, pantry, available) {
 if (item.fromStaple || item.userSet) return false;
 return pantry.some(p => ingredientNamesMatch(item.name, p.name) && available(p) && (!item.custom || !shouldRestockStaple(p)));
}
function groceryItemChecked(item, pantry, available) {
 if (item.userSet) return !!item.checked;
 return !!item.checked || groceryItemInPantry(item, pantry, available);
}
function groceryRowAmount(item, compatible) {
 const need = item.plannedNeed;
 if (!need || need.quantity == null) return item;
 if (item.quantity == null) return need;
 if (!compatible(item, need)) return item;
 return { quantity: Number(item.quantity) + Number(need.quantity), unit: item.unit };
}
function normalizeUnit(raw) {
  if (!raw) return 'pieces';
  const u = raw.toLowerCase().replace(/\.$/, '');
  if (/^cups?$/.test(u)) return 'cups';
  if (/^(tbsp|tablespoons?)$/.test(u)) return 'tbsp';
  if (/^(tsp|teaspoons?)$/.test(u)) return 'tsp';
  if (/^(lbs?|pounds?)$/.test(u)) return 'lbs';
  if (/^(oz|ounces?)$/.test(u)) return 'oz';
  if (/^(g|grams?)$/.test(u)) return 'g';
  if (/^(kg|kilos?|kilograms?)$/.test(u)) return 'kg';
  if (/^(ml|milliliters?)$/.test(u)) return 'ml';
  if (/^(l|liters?|litres?)$/.test(u)) return 'L';
  if (/^(stalks?|stems?)$/.test(u)) return 'stalks';
  if (/^cloves?$/.test(u)) return 'cloves';
  if (/^cans?$/.test(u)) return 'can';
  if (/^(packs?|packets?)$/.test(u)) return 'pack';
  if (/^bunches?$/.test(u)) return 'bunches';
  return 'pieces';
}
function stockUnitKey(value) {
  const unit = (value || '').trim().toLowerCase();
  const normalized = normalizeUnit(unit);
  // The bulk-add parser defaults unfamiliar units to pieces. Keep the original
  // unit for this comparison so a jar and a bag still produce a finding.
  return normalized !== 'pieces' || /^(?:pcs?|pieces?)\.?$/.test(unit) ? normalized : unit;
}
function groceryUnitsCompatible(a, b) {
  return a.quantity == null || b.quantity == null || stockUnitKey(a.unit) === stockUnitKey(b.unit);
}
function statedMinutes(primary, legacy) {
  var vals = [primary, legacy];
  for (var i = 0; i < vals.length; i++) {
    var v = vals[i];
    if (v == null || String(v).trim() === '') continue;
    var n = Number(v);
    if (Number.isFinite(n) && n >= 0) return n;
  }
  return null;
}
globalThis.MealPrepShoppingRead = Object.freeze({ statedMinutes, normalizeIngredientName, ingredientNameSegments, ingredientMatchWords, hasIngredientIdentityModifier, normalizeUnit, stockUnitKey, INGREDIENT_AVAILABILITY_ALIASES, ingredientNamesMatch, ingredientLineRole, groceryUnitsCompatible,
 groceryItemInPantry, groceryItemChecked, groceryRowAmount, shouldRestockStaple });

})();
