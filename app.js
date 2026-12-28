// Global state management
const AppState = {
  recipes: [],
  weeklyPlan: {
    Monday: { breakfast: null, lunch: null, dinner: null, snacks: [] },
    Tuesday: { breakfast: null, lunch: null, dinner: null, snacks: [] },
    Wednesday: { breakfast: null, lunch: null, dinner: null, snacks: [] },
    Thursday: { breakfast: null, lunch: null, dinner: null, snacks: [] },
    Friday: { breakfast: null, lunch: null, dinner: null, snacks: [] },
    Saturday: { breakfast: null, lunch: null, dinner: null, snacks: [] },
    Sunday: { breakfast: null, lunch: null, dinner: null, snacks: [] }
  },
  groceryList: [],
  currentEditingRecipe: null,
  selectedRecipeForPlanning: null,
  nutritionGoals: {
    calories: 2000,
    protein: 150,
    carbs: 250,
    fat: 67,
    fiber: 25,
    sodium: 2300
  },
  currentEditingIngredient: null,
  currentEditingHack: null,
  currentEditingFlavor: null,
  customIngredients: [],
  customHacks: [],
  flavors: [],                // reusable finishing knowledge — see the Flavor Library section (D-070)
  preparedFlavors: [],        // physical prepared-flavor stock — see Flavor Bomb v1 (D-074)
  pantry: [],
  userIngredients: [],
  ingredientPrices: {},
  myStores: [],
  customStores: [],
  cookedMeals: [],
  mealConsumptions: [],       // append-only "ate one portion" facts — see recordMealConsumption()
  mealConsumptionConflicts: [], // durable evidence of same-id, different-fact collisions; never source facts
  cookHistory: [],            // [{ recipeId, recipeName, date, servings }] newest-first
  recentRecipes: [],          // recipe ids, most-recently planned first (device-local)
  prepModeSession: null,      // { active, recipeUsage, checked } for an in-progress Prep Mode checklist
  deletions: {},              // { collection: { id: deletedAtISO } } tombstones — sync deletes so a union can't resurrect them
  inventoryVerifiedAt: null,  // ISO timestamp of the last "Inventory checked" tap — a manual confidence stamp, not an audit
  plannedBatches: [],         // [{ id, recipeId, servings, addedAt }] this week's meal-prep batches — no day required (normalizePlannedBatches)
  selectedPlannerDays: [],    // transient: days the picker will assign to
  dataVersion: 0,             // cloud-doc version we last loaded (optimistic concurrency)
  syncStatus: 'idle',         // 'saving' | 'synced' | 'local' — drives the header badge
  profile: null,              // { displayName } — public identity for the community feed
  currentUser: null,
  isOnline: navigator.onLine,
  cloudReady: false,          // true once THIS account's cloud doc has been read.
                              // Gates Firestore WRITES so we never overwrite good
                              // cloud data with a default/empty, not-yet-loaded AppState.
  lastLocalSaveSucceeded: null // outcome of the most recent saveToLocalStorage() call — see
                              // saveData()/useCookedPortion(); null until a save has run
};
// The service worker pins shell assets to one generation with ?shell=<id>; reuse it for
// assets this script loads later (chart.min.js).
const shellAssetQuery = document.currentScript?.src ? new URL(document.currentScript.src).search : '';

// Header badge showing whether data made it to the cloud. Hidden when logged out
// (data is local-only by design then).
function updateSyncIndicator() {
  var el = document.getElementById('sync-status');
  if (!el) return;
  if (!AppState.currentUser) { el.className = 'sync-status hidden'; return; }
  if (!AppState.isOnline) { el.textContent = '⚠ Offline'; el.className = 'sync-status sync-offline'; return; }
  if (AppState.syncStatus === 'saving') { el.textContent = '⏳ Saving…'; el.className = 'sync-status sync-saving'; }
  else if (AppState.syncStatus === 'local') { el.textContent = '⚠ Saved on this device'; el.className = 'sync-status sync-local'; }
  else { el.textContent = '✓ Synced'; el.className = 'sync-status sync-synced'; }
}

// Track a recipe as recently used (front of the list, deduped, capped).
function recordRecentRecipe(recipeId) {
  var id = String(recipeId);
  AppState.recentRecipes = [id].concat(
    (AppState.recentRecipes || []).filter(function(x) { return String(x) !== id; })
  ).slice(0, 8);
}

// ── Freshness tracking (pantry expiry + cooked-meal shelf life) ───────────────
// The food-safety rules live in shared/foodSafety.js (TASK-091, D-090), loaded before this
// file and shared with the conversational Worker. The names below are thin wrappers that
// pass the household day (todayISO()) and this app's inferStorage(), so every call site
// and every verdict is exactly what it was before the move.
var FRESHNESS_WARN_DAYS = MealPrepFoodSafety.FRESHNESS_WARN_DAYS; // warn when this many days or fewer remain

function todayISO() {
  var d = new Date();
  var m = String(d.getMonth() + 1).padStart(2, '0');
  var day = String(d.getDate()).padStart(2, '0');
  return d.getFullYear() + '-' + m + '-' + day;
}

// Rough default shelf life (days) by ingredient category — last-resort fallback only.
// Per-ingredient values in INGREDIENT_DB always take priority via ingredientShelfLife().
function categoryShelfLife(category) {
  return MealPrepFoodSafety.categoryShelfLife(category);
}

// Returns the per-ingredient shelf life from INGREDIENT_DB, or falls back to
// the category default. Always call this instead of categoryShelfLife() directly.
function ingredientShelfLife(name, category) {
  var n = (name || '').toLowerCase().trim();
  var entry = INGREDIENT_DB.find(function(i) { return i.name.toLowerCase() === n; });
  if (entry && entry.shelfLifeDays != null) return entry.shelfLifeDays;
  return categoryShelfLife(category);
}

// Best-effort category for a free-typed ingredient name, via INGREDIENT_DB.
function inferCategory(name) {
  var n = (name || '').toLowerCase();
  var exact = INGREDIENT_DB.find(function (i) { return i.name.toLowerCase() === n; });
  if (exact) return exact.category;
  var loose = INGREDIENT_DB.find(function (i) {
    var x = i.name.toLowerCase();
    return x.includes(n) || n.includes(x);
  });
  return loose ? loose.category : '';
}

// Returns the storage location ('fridge' | 'freezer' | 'counter') for an ingredient.
// Priority: INGREDIENT_DB explicit field → PANTRY_KNOWLEDGE prose → category fallback.
function inferStorage(name, category) {
  var n = (name || '').toLowerCase().trim();
  var dbEntry = INGREDIENT_DB.find(function(i) { return i.name.toLowerCase() === n; });
  if (dbEntry && dbEntry.storage) return dbEntry.storage;

  var k = (typeof lookupPantryKnowledge === 'function') ? lookupPantryKnowledge(name) : null;
  if (k && k.location) {
    var loc = k.location.toLowerCase();
    function pos(words) {
      var best = Infinity;
      words.forEach(function(w) { var i = loc.indexOf(w); if (i >= 0 && i < best) best = i; });
      return best;
    }
    var idx = {
      counter: pos(['counter', 'pantry', 'cabinet', 'shelf', 'cupboard']),
      fridge: /not\s+fridge/.test(loc) ? Infinity : pos(['fridge', 'refriger']),
      freezer: pos(['freezer'])
    };
    var best = null, bestPos = Infinity;
    ['counter', 'fridge', 'freezer'].forEach(function(key) {
      if (idx[key] < bestPos) { bestPos = idx[key]; best = key; }
    });
    if (best) return best;
  }
  var c = (category || '').toLowerCase();
  if (c === 'pantry' || c === 'grain') return 'counter';
  return 'fridge';
}

// Whole days remaining until (startDate + shelfLifeDays). Negative = expired.
function daysLeftFrom(startDateStr, shelfLifeDays) {
  return MealPrepFoodSafety.daysLeftFrom(startDateStr, shelfLifeDays, todayISO());
}

// Days left for a pantry item: printed expiry date (dateMode 'expiry') or bought date + shelf life.
function pantryDaysLeft(p) {
  return MealPrepFoodSafety.pantryDaysLeft(p, todayISO());
}

// Food-specific fridge limits (FDA chart, D-089): FRIDGE_SAFETY_LIMITS in shared/foodSafety.js.
const FRIDGE_SAFETY_LIMITS = MealPrepFoodSafety.FRIDGE_SAFETY_LIMITS;
const COOKED_FRIDGE_LIMIT = MealPrepFoodSafety.COOKED_FRIDGE_LIMIT;
const FRIDGE_SAFETY_EXCLUSIONS = MealPrepFoodSafety.FRIDGE_SAFETY_EXCLUSIONS;
const THAWED_FOOD_DATE_HELP = 'Frozen until recently? Set its bought date to the day it went in the fridge.';

function pantryFridgeSafety(p) {
  return MealPrepFoodSafety.pantryFridgeSafety(p, todayISO(), inferStorage);
}

function pantryDateSignal(p) {
  return MealPrepFoodSafety.pantryDateSignal(p, householdRender?.today || todayISO(), inferStorage, householdRender?.pantry);
}

function pantryLotAvailable(p) {
  return MealPrepFoodSafety.pantryLotAvailable(p, householdRender?.today || todayISO(), inferStorage, householdRender?.pantry);
}

let householdRender = null;
function withHouseholdRender(render) {
  if (householdRender) return render();
  householdRender = { today: todayISO(), pantry: new Map(), prices: new Map() };
  try { return MealPrepFoodSafety.withPantryEvaluation(render); }
  finally { householdRender = null; }
}

// Leave a list's DOM in place when `parts` equal what it already shows and nothing has
// changed it since: any DOM edit (an opened panel, another writer) or typed value forces
// the usual full rebuild, so a render still resets the list exactly as before.
const renderedLists = new WeakMap();
function replaceListIfChanged(list, parts, write) {
  let shown = renderedLists.get(list);
  if (!shown) {
    shown = { parts: null, touched: true };
    const touch = () => { shown.touched = true; };
    shown.observer = new MutationObserver(touch);
    shown.observer.observe(list, { childList: true, subtree: true, attributes: true, characterData: true });
    list.addEventListener('input', touch);
    renderedLists.set(list, shown);
  }
  // takeRecords() first: it also reports edits made earlier in this same task.
  if (!shown.observer.takeRecords().length && !shown.touched && parts.length === shown.parts.length &&
      parts.every((part, i) => part === shown.parts[i])) return;
  if (list.getBoundingClientRect().top < 0) measureListRows(list);
  write();
  shown.observer.takeRecords(); // drop the records of our own write
  shown.parts = parts;
  shown.touched = false;
}

// Off-screen rows hold a guessed height until first shown (style.css, content-visibility).
// Give them all their real height, keeping the row at the top of the screen where it is, before
// anything that depends on scroll position. showTab() goes back to skipping on the next visit.
const measuredLists = new Set();
function measureListRows(list) {
  if (measuredLists.has(list)) return;
  measuredLists.add(list);
  const row = Array.from(list.querySelectorAll('.recipe-card, .pi-item'))
    .find(el => el.getBoundingClientRect().bottom > 0);
  const top = row?.getBoundingClientRect().top;
  list.parentElement.classList.add('rows-measured');
  if (row) window.scrollBy({ top: row.getBoundingClientRect().top - top, behavior: 'instant' });
}

// The calendar date pantryDaysLeft() is actually counting down to, and whether
// that date is the user's own (a printed expiry off the pack) or an estimate the
// app derived from the bought date plus a shelf life.
//
// Deliberately reads the SAME two branches as pantryDaysLeft(), so the date shown
// on a card and the "3d left" sitting beside it can never disagree — they are two
// renderings of one number. Returns null when the item tracks no date at all.
function pantryExpiryInfo(p) {
  if (!p) return null;
  if (p.dateMode === 'expiry') {
    return p.expiryDate ? { date: p.expiryDate, printed: true } : null;
  }
  var shelf = (p.shelfLifeDays != null) ? p.shelfLifeDays : categoryShelfLife(p.category);
  if (!p.purchaseDate || shelf == null || isNaN(shelf)) return null;
  var d = new Date(p.purchaseDate + 'T00:00:00');
  if (isNaN(d.getTime())) return null;
  d.setDate(d.getDate() + Number(shelf));
  var m = String(d.getMonth() + 1).padStart(2, '0');
  var day = String(d.getDate()).padStart(2, '0');
  return { date: d.getFullYear() + '-' + m + '-' + day, printed: false, shelfLifeDays: Number(shelf) };
}

// The last safe day of a fridge lot under its food-safety limit, or null. A lot past
// its limit has its own warning, and a printed date keeps its own label.
function pantryUseByInfo(p, signal) {
  if (signal.safety || signal.printed || signal.limitDays == null) return null;
  var safety = pantryFridgeSafety(p);
  if (!safety || safety.daysLeft == null) return null;
  var d = new Date(todayISO() + 'T00:00:00');
  d.setDate(d.getDate() + safety.daysLeft);
  var date = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  return { date: date, daysLeft: safety.daysLeft, limitDays: safety.limitDays };
}

// Stock health (D-087). The first matching rule wins. Food class is separate
// from the pantry staple flag, which controls how the app tracks quantity.
const STOCK_CLASS_RULES = MealPrepFoodSafety.STOCK_CLASS_RULES;

const STOCK_REVIEW_POLICY = {
  perishable: { label: 'Perishable', reviewAfterDays: 7, safetyNote: 'Based on the shelf-life estimate.' },
  frozen: {
    label: 'Frozen', reviewAfterDays: 90,
    safetyNote: 'Past the estimated freezer quality window — check it.'
  },
  'pantry-staple': { label: 'Pantry staples', reviewAfterDays: 180, safetyNote: 'Follow the printed date.' },
  condiment: { label: 'Condiments', reviewAfterDays: 365, safetyNote: 'Follow the printed date.' },
  'cooked-meal': {
    label: 'Cooked meals',
    fridge: { reviewAfterDays: 4, safetyAfterDays: 4, safetyNote: 'Typical fridge window is 3–4 days.' },
    freezer: {
      reviewAfterDays: 90, qualityAfterDays: 90,
      safetyNote: 'Past the typical freezer quality window of about 2–3 months — check it.'
    }
  }
};

function stockIngredientEntry(name) {
  return MealPrepFoodSafety.stockIngredientEntry(name);
}

function stockFoodClass(record) {
  return MealPrepFoodSafety.stockFoodClass(record);
}

// Calendar day number for a date-only value or a local timestamp (no DST rounding).
function stockCalendarDay(value) {
  return MealPrepFoodSafety.stockCalendarDay(value);
}

function stockUnitKey(value) {
  return MealPrepShoppingRead.stockUnitKey(value);
}

function stockHealthReport(state, todayISO) {
  const today = stockCalendarDay(todayISO);
  const pantry = (state.pantry || []).filter(Boolean);
  const cookedMeals = (state.cookedMeals || []).filter(Boolean);

  function reportRow(record, foodClass, consistency) {
    const cooked = foodClass === 'cooked-meal';
    const name = record.name || 'Unnamed item';
    const storage = record.storage || (cooked ? 'fridge' : inferStorage(name, record.category));
    const classPolicy = STOCK_REVIEW_POLICY[foodClass];
    const policy = cooked ? classPolicy[storage === 'freezer' ? 'freezer' : 'fridge'] : classPolicy;
    const originDay = stockCalendarDay(cooked ? record.cookedDate : record.purchaseDate);
    const updatedDay = stockCalendarDay(record.updatedAt) ?? originDay;
    const printedDate = !cooked && record.dateMode === 'expiry' ? record.expiryDate : null;
    const printedDay = /^\d{4}-\d{2}-\d{2}$/.test(printedDate) ? stockCalendarDay(printedDate) : null;
    const age = today != null && originDay != null ? today - originDay : null;
    const updatedAge = today != null && updatedDay != null ? today - updatedDay : null;
    const entry = !cooked && stockIngredientEntry(name.toLowerCase().trim());
    let safetyAfterDays = policy.safetyAfterDays;
    let qualityAfterDays = policy.qualityAfterDays;
    if (foodClass === 'perishable') {
      // A fresh herb may share a name with a dried entry in the database.
      const driedHerb = entry && STOCK_CLASS_RULES.herbs.test(entry.name.toLowerCase()) && entry.category === 'Pantry';
      safetyAfterDays = record.shelfLifeDays ?? (driedHerb ? categoryShelfLife('Vegetable') :
        ingredientShelfLife(entry?.name || name, record.category || entry?.category));
    } else if (foodClass === 'frozen') {
      qualityAfterDays = entry?.freezerDays;
    }

    const pastPrintedDate = printedDay != null && today != null && printedDay < today;
    const pastBestBefore = pastPrintedDate && record.printedDateKind === 'best-before';
    const expiration = pastPrintedDate && !pastBestBefore
      ? 'Past printed date (' + printedDate + ')' : null;
    const safety = age != null && safetyAfterDays != null && age > safetyAfterDays
      ? 'Past typical safe window — check it' : null;
    const dataStale = updatedAge != null && updatedAge > policy.reviewAfterDays
      ? 'Not updated in ' + updatedAge + ' days — still accurate?' : null;
    const quality = pastBestBefore ? BEST_BEFORE_CHECK_LABEL :
      age != null && qualityAfterDays != null && age > qualityAfterDays ? policy.safetyNote : null;
    const note = safety || (expiration && (foodClass === 'pantry-staple' || foodClass === 'condiment'))
      ? policy.safetyNote : null;
    return { foodClass, name, storage, expiration, safety, dataStale, consistency, quality, note };
  }

  const units = pantry.map(p => stockUnitKey(p.unit));
  const rows = pantry.map((p, i) => {
    const consistency = [];
    const staple = isStaple(p);
    if (p.quantity < 0) consistency.push('Negative quantity.');
    else if (p.quantity === 0 && ['full', 'ok'].includes(p.stockLevel)) {
      consistency.push('Stock marked ' + p.stockLevel + ' with zero quantity.');
    } else if (p.quantity === 0 && p.stockLevel !== 'empty') consistency.push('Zero quantity, still listed as non-empty.');
    else if (!staple && p.quantity == null && units[i]) consistency.push('Unit recorded with no quantity.');
    if (staple && p.stockLevel === 'empty') consistency.push('Empty staple — check whether it needs restocking.');

    // Compare each pair once. Different recorded units get the more specific
    // message. Multiple earlier matches only add each finding once per row.
    let duplicate = null;
    let mixedUnits = null;
    for (let j = 0; j < i; j++) {
      if (!ingredientNamesMatch(p.name, pantry[j].name)) continue;
      if (units[i] && units[j] && units[i] !== units[j]) mixedUnits ??= pantry[j].name;
      else duplicate ??= pantry[j].name;
    }
    if (duplicate) consistency.push('Possible duplicate of ' + duplicate + '.');
    if (mixedUnits) consistency.push('Different units from matching lot ' + mixedUnits + '.');
    return reportRow(p, stockFoodClass(p), consistency);
  });

  return rows.concat(cookedMeals.map(meal => reportRow(meal, 'cooked-meal',
    portionCountOrNull(meal.portionsRemaining, 0) === 0 ? ['Still listed as ready food with no portions remaining.'] : [])));
}

function renderStockHealth() {
  const details = document.getElementById('stock-health');
  if (!details?.open) return;
  const report = stockHealthReport(AppState, todayISO());
  const counts = [
    [report.filter(row => row.expiration).length, 'past printed date'],
    [report.filter(row => row.safety).length, 'safety estimate'],
    [report.filter(row => row.dataStale).length, 'stale record'],
    [report.reduce((total, row) => total + row.consistency.length, 0), 'consistency issue']
  ];
  const summary = '<ul class="stock-health-counts">' + counts.map(([count, label]) =>
    '<li>' + count + ' ' + label + (count === 1 ? '' : 's') + '</li>').join('') + '</ul>';
  const groups = Object.entries(STOCK_REVIEW_POLICY).map(([foodClass, policy]) => {
    const rows = report.filter(row => row.foodClass === foodClass).map(row => {
      const findings = [row.expiration, row.safety, row.dataStale, ...row.consistency, row.quality].filter(Boolean);
      if (!findings.length) return '';
      const storage = row.storage.charAt(0).toUpperCase() + row.storage.slice(1);
      return '<li><strong>' + escapeHtml(row.name) + '</strong> · ' + escapeHtml(storage) +
        '<ul>' + findings.map(text => '<li>' + escapeHtml(text) + '</li>').join('') + '</ul>' +
        (row.note ? '<p class="stock-health-note">' + escapeHtml(row.note) + '</p>' : '') + '</li>';
    }).join('');
    return rows ? '<div class="stock-health-group"><h3>' + policy.label + '</h3><ul>' + rows + '</ul></div>' : '';
  }).join('');
  document.getElementById('stock-health-report').innerHTML = summary + (groups || '<p>No stock records to review.</p>');
  document.getElementById('stock-health-copy-status').textContent = '';
}

function copyStockHealthReport() {
  const report = document.getElementById('stock-health-report');
  const status = document.getElementById('stock-health-copy-status');
  copyTextToClipboard('Stock health\n' + report.innerText.replace(/\n{2,}/g, '\n'),
    () => { status.textContent = 'Report copied.'; },
    () => { status.textContent = 'Could not copy. You can select and copy the report text.'; });
}

// "Aug 10" within the current year, "Aug 10, 2026" outside it. Parsed at LOCAL
// midnight (same as daysLeftFrom) so the rendered day is never off by one.
const dateFormatters = new Map();
let resolvedTimeZone;
function formatLocalDate(date, locale, options) {
  if (resolvedTimeZone === undefined) {
    resolvedTimeZone = new Intl.DateTimeFormat().resolvedOptions().timeZone;
    // Reuse the resolved zone within one synchronous render.
    queueMicrotask(() => { resolvedTimeZone = undefined; });
  }
  const key = JSON.stringify([locale, options, resolvedTimeZone]);
  if (!dateFormatters.has(key)) {
    if (dateFormatters.size >= 20) dateFormatters.clear();
    dateFormatters.set(key, new Intl.DateTimeFormat(locale, { ...options, timeZone: resolvedTimeZone }));
  }
  return dateFormatters.get(key).format(date);
}
const shortDateOptions = { month: 'short', day: 'numeric' };
const fullDateOptions = { ...shortDateOptions, year: 'numeric' };
const longExportDateOptions = { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' };

function formatShortDate(isoStr) {
  if (!isoStr) return '';
  var d = new Date(isoStr + 'T00:00:00');
  if (isNaN(d.getTime())) return '';
  return formatLocalDate(d, undefined, d.getFullYear() === new Date().getFullYear() ? shortDateOptions : fullDateOptions);
}

// True only for a date the calendar actually has. `new Date()` silently ROLLS OVER —
// new Date('2026-02-31') is March 3, not an error — so a round-trip is the only honest
// check. Used by both bulk-add date paths so neither can invent a day.
function isRealCalendarDate(y, m, d) {
  if (!(y >= 1000 && y <= 9999) || !(m >= 1 && m <= 12) || !(d >= 1 && d <= 31)) return false;
  var dt = new Date(y, m - 1, d);
  return dt.getFullYear() === y && dt.getMonth() === (m - 1) && dt.getDate() === d;
}

function toISODate(y, m, d) {
  return y + '-' + String(m).padStart(2, '0') + '-' + String(d).padStart(2, '0');
}

// A two-digit year expands deterministically: 00-99 means 2000-2099, no sliding window.
// The expansion says nothing about whether the result is BELIEVABLE; shortYearPlausible()
// decides that separately, so the two questions never get tangled together.
function expandYear(raw) {
  var n = Number(raw);
  return String(raw).length === 2 ? 2000 + n : n;
}

// How far a two-digit year is allowed to land from today before Bulk Add stops believing
// it. Food does not keep for decades and is not bought long after it expired, so a short
// year outside this window is far more likely to be part of a product name — or a typo —
// than a date. Deliberately NOT a general expiry-age restriction: it gates the two-digit
// SPELLING only. An explicitly typed "May 5 2012" is still stored as 2012.
var SHORT_YEAR_BACK = 1;     // last year's stock can still be sitting in the freezer
var SHORT_YEAR_AHEAD = 10;   // covers tinned goods and long-life staples with room to spare

function shortYearPlausible(y) {
  var now = new Date().getFullYear();
  return y >= (now - SHORT_YEAR_BACK) && y <= (now + SHORT_YEAR_AHEAD);
}

var MONTH_WORDS = {
  jan: 1, january: 1, feb: 2, february: 2, mar: 3, march: 3, apr: 4, april: 4,
  may: 5, jun: 6, june: 6, jul: 7, july: 7, aug: 8, august: 8,
  sep: 9, sept: 9, september: 9, oct: 10, october: 10, nov: 11, november: 11,
  dec: 12, december: 12
};

// Shared verdict for both month-word shapes, so the two branches cannot drift apart.
// Order matters and is deliberate: a day the calendar does not have is not a date at
// ALL, whatever its year, and keeps D-067's original leave-the-text-alone behaviour.
// Only an otherwise-valid date can be rejected for an implausible short year.
function trailingDateVerdict(mon, yearRaw, day, rest) {
  if (!mon) return null;
  var y = expandYear(yearRaw);
  if (!isRealCalendarDate(y, mon, day)) return null;
  if (String(yearRaw).length === 2 && !shortYearPlausible(y)) return { shortYear: yearRaw };
  return { iso: toISODate(y, mon, day), rest: rest };
}

// Deliberately NOT a natural-language date parser. It recognises exactly three shapes,
// and only as a TRAILING segment preceded by whitespace or a comma:
//
//   <month> <day> <year>   "aug 8 2026", "August 8th, 2026", "Aug 8 26"
//   <day> <month> <year>   "8 aug 2026", "8 Aug 26"
//   <year>-<mm>-<dd>       "2026-08-08"          (four-digit year only)
//
// Anything else is left ALONE rather than guessed. 8/8/2026 in particular is day-first in
// half the world and month-first in the other half; guessing it wrong moves an expiry by
// months, which is the exact class of invented freshness D-066 exists to prevent.
//
// The month-word shapes take a four-digit year OR a two-digit one. Groceries are printed
// with "Aug 8 26" and typed that way, and forcing "2026" every time is a tax the user pays
// for the parser's convenience. But a two-digit year is only believed inside the
// shortYearPlausible() window (last year through ten years out): "Juice May 5 12" is a far
// better description of a product name than of milk that expired in 2012. Outside the
// window the grammar still MATCHED, so the text is not quietly buried in the item name —
// the caller is told, and holds the line back for correction.
//
// What keeps product names intact is the COMPLETE grammar, not the year's width: a month
// WORD (or a full ISO date) AND a day AND a year. "7 Up", "Heinz 57 Sauce", "Formula 1
// Protein", "Vitamin B12", "12 Grain Bread", "Formula 26" and "Protein 8 26" all fail
// every pattern for want of a month word; "Sauce Aug 26" and "Vitamin May 26" have a
// month word but only one number where the grammar needs two, so they fail too. A
// two-digit number is never a year on its own — only as the last token of a full date.
//
// Returns exactly one of three things:
//   { iso, rest }        a date, with the date text removed from `rest`
//   { shortYear: 'nn' }  the grammar matched and the calendar agrees, but the two-digit
//                        year is not plausible for food — hold the line back, do not add
//   null                 not a date; leave the text completely alone
function parseTrailingDate(text) {
  var s = String(text || ''), m;

  // <month> <day> <year>
  m = s.match(/^(.*\S)[\s,]+([A-Za-z]{3,9})\.?\s+(\d{1,2})(?:st|nd|rd|th)?,?\s+(\d{4}|\d{2})\s*$/);
  if (m) {
    // looked like a date but is not one -> null, and do not fall through and guess
    return trailingDateVerdict(MONTH_WORDS[m[2].toLowerCase()], m[4], +m[3], m[1]);
  }

  // <day> <month> <year>
  m = s.match(/^(.*\S)[\s,]+(\d{1,2})(?:st|nd|rd|th)?\s+([A-Za-z]{3,9})\.?,?\s+(\d{4}|\d{2})\s*$/);
  if (m) {
    return trailingDateVerdict(MONTH_WORDS[m[3].toLowerCase()], m[4], +m[2], m[1]);
  }

  // <year>-<mm>-<dd> — the app's own format, already unambiguous
  m = s.match(/^(.*\S)[\s,]+(\d{4})-(\d{2})-(\d{2})\s*$/);
  if (m && isRealCalendarDate(+m[2], +m[3], +m[4])) {
    return { iso: toISODate(+m[2], +m[3], +m[4]), rest: m[1] };
  }
  return null;
}

// A trailing all-numeric date with separators — 8/8/2026, 8.8.26. Recognised ONLY so the
// user can be told it is ambiguous; never parsed.
function looksLikeAmbiguousDate(text) {
  return /[\s,]\d{1,2}[\/.\-]\d{1,2}[\/.\-]\d{2,4}\s*$/.test(String(text || ''));
}

// Visual status from days remaining. Threshold is FRESHNESS_WARN_DAYS.
function freshnessStatus(daysLeft) {
  if (daysLeft == null) return { cls: '', icon: '', label: '' };
  if (daysLeft < 0) return { cls: 'fresh-expired', icon: '<span class="fresh-dot"></span>', label: 'Expired ' + Math.abs(daysLeft) + 'd ago' };
  if (daysLeft === 0) return { cls: 'fresh-warn', icon: '<span class="fresh-dot"></span>', label: 'Use today!' };
  if (daysLeft <= FRESHNESS_WARN_DAYS) return { cls: 'fresh-warn', icon: '<span class="fresh-dot"></span>', label: daysLeft + 'd left' };
  return { cls: 'fresh-ok', icon: '<span class="fresh-dot"></span>', label: daysLeft + 'd left' };
}

const BEST_BEFORE_CHECK_LABEL = 'Best before passed — check it';
const FREEZER_CHECK_LABEL = 'Freezer quality window passed — check it';

function pantryCheckLabel(signal) {
  return signal.bestBefore ? BEST_BEFORE_CHECK_LABEL : 'Estimated window passed — check it';
}

function pantrySafetyLabel(signal) {
  if (signal.safety === 'unknown-date') return 'No bought date - add it before use';
  return 'Past safe fridge time - do not use (' + signal.safetyClass + ', ' + signal.limitDays + '-day limit)';
}

function checkFreshnessStatus(label) {
  return { cls: 'fresh-check', icon: '<span class="fresh-dot"></span>', label: label };
}

// Local Storage Management
// ── Icon system (Lucide SVG) ─────────────────────────────────────────────────
// Inline SVG icons replace emoji. They inherit text color (currentColor) and
// scale with font-size, so they look crisp and match the theme in light/dark.
var ICON_PATHS = {
  'chef-hat': '<path d="M17 21a1 1 0 0 0 1-1v-5.35c0-.457.316-.844.727-1.041a4 4 0 0 0-2.134-7.589 5 5 0 0 0-9.186 0 4 4 0 0 0-2.134 7.588c.411.198.727.585.727 1.041V20a1 1 0 0 0 1 1Z"/><path d="M6 17h12"/>',
  'clock': '<circle cx="12" cy="12" r="10"/><path d="M12 6v6l4 2"/>',
  'flame': '<path d="M12 3q1 4 4 6.5t3 5.5a1 1 0 0 1-14 0 5 5 0 0 1 1-3 1 1 0 0 0 5 0c0-2-1.5-3-1.5-5q0-2 2.5-4"/>',
  'refrigerator': '<path d="M5 6a4 4 0 0 1 4-4h6a4 4 0 0 1 4 4v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6Z"/><path d="M5 10h14"/><path d="M15 7v6"/>',
  'snowflake': '<path d="m10 20-1.25-2.5L6 18"/><path d="M10 4 8.75 6.5 6 6"/><path d="m14 20 1.25-2.5L18 18"/><path d="m14 4 1.25 2.5L18 6"/><path d="m17 21-3-6h-4"/><path d="m17 3-3 6 1.5 3"/><path d="M2 12h6.5L10 9"/><path d="m20 10-1.5 2 1.5 2"/><path d="M22 12h-6.5L14 15"/><path d="m4 10 1.5 2L4 14"/><path d="m7 21 3-6-1.5-3"/><path d="m7 3 3 6h4"/>',
  'triangle-alert': '<path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3" /> <path d="M12 9v4" /> <path d="M12 17h.01" />',
  'archive': '<rect width="20" height="5" x="2" y="3" rx="1" /> <path d="M4 8v11a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8" /> <path d="M10 12h4" />',
  'clipboard-list': '<rect width="8" height="4" x="8" y="2" rx="1" ry="1" /> <path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2" /> <path d="M12 11h4" /> <path d="M12 16h4" /> <path d="M8 11h.01" /> <path d="M8 16h.01" />',
  'copy': '<rect width="14" height="14" x="8" y="8" rx="2" ry="2" /> <path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2" />',
  'square-pen': '<path d="M12 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7" /> <path d="M18.375 2.625a1 1 0 0 1 3 3l-9.013 9.014a2 2 0 0 1-.853.505l-2.873.84a.5.5 0 0 1-.62-.62l.84-2.873a2 2 0 0 1 .506-.852z" />',
  'search': '<path d="m21 21-4.34-4.34" /> <circle cx="11" cy="11" r="8" />',
  'globe': '<circle cx="12" cy="12" r="10" /> <path d="M12 2a14.5 14.5 0 0 0 0 20 14.5 14.5 0 0 0 0-20" /> <path d="M2 12h20" />',
  'shopping-cart': '<circle cx="8" cy="21" r="1" /> <circle cx="19" cy="21" r="1" /> <path d="M2.05 2.05h2l2.66 12.42a2 2 0 0 0 2 1.58h9.78a2 2 0 0 0 1.95-1.57l1.65-7.43H5.12" />',
  'download': '<path d="M12 15V3" /> <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" /> <path d="m7 10 5 5 5-5" />',
  'upload': '<path d="M12 3v12" /> <path d="m17 8-5-5-5 5" /> <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />',
  'undo-2': '<path d="M9 14 4 9l5-5" /> <path d="M4 9h10.5a5.5 5.5 0 0 1 5.5 5.5a5.5 5.5 0 0 1-5.5 5.5H11" />',
  'trash-2': '<path d="M10 11v6" /> <path d="M14 11v6" /> <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6" /> <path d="M3 6h18" /> <path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />',
  'salad': '<path d="M7 21h10" /> <path d="M12 21a9 9 0 0 0 9-9H3a9 9 0 0 0 9 9Z" /> <path d="M11.38 12a2.4 2.4 0 0 1-.4-4.77 2.4 2.4 0 0 1 3.2-2.77 2.4 2.4 0 0 1 3.47-.63 2.4 2.4 0 0 1 3.37 3.37 2.4 2.4 0 0 1-1.1 3.7 2.51 2.51 0 0 1 .03 1.1" /> <path d="m13 12 4-4" /> <path d="M10.9 7.25A3.99 3.99 0 0 0 4 10c0 .73.2 1.41.54 2" />',
  'piggy-bank': '<path d="M11 17h3v2a1 1 0 0 0 1 1h2a1 1 0 0 0 1-1v-3a3.16 3.16 0 0 0 2-2h1a1 1 0 0 0 1-1v-2a1 1 0 0 0-1-1h-1a5 5 0 0 0-2-4V3a4 4 0 0 0-3.2 1.6l-.3.4H11a6 6 0 0 0-6 6v1a5 5 0 0 0 2 4v3a1 1 0 0 0 1 1h2a1 1 0 0 0 1-1z" /> <path d="M16 10h.01" /> <path d="M2 8v1a2 2 0 0 0 2 2h1" />',
  'package': '<path d="M11 21.73a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73z" /> <path d="M12 22V12" /> <polyline points="3.29 7 12 12 20.71 7" /> <path d="m7.5 4.27 9 5.15" />',
  'timer': '<line x1="10" x2="14" y1="2" y2="2" /> <line x1="12" x2="15" y1="14" y2="11" /> <circle cx="12" cy="14" r="8" />',
  'hourglass': '<path d="M5 22h14" /> <path d="M5 2h14" /> <path d="M17 22v-4.172a2 2 0 0 0-.586-1.414L12 12l-4.414 4.414A2 2 0 0 0 7 17.828V22" /> <path d="M7 2v4.172a2 2 0 0 0 .586 1.414L12 12l4.414-4.414A2 2 0 0 0 17 6.172V2" />',
  'utensils': '<path d="M3 2v7c0 1.1.9 2 2 2h4a2 2 0 0 0 2-2V2" /> <path d="M7 2v20" /> <path d="M21 15V2a5 5 0 0 0-5 5v6c0 1.1.9 2 2 2h3Zm0 0v7" />',
  'house': '<path d="M15 21v-8a1 1 0 0 0-1-1h-4a1 1 0 0 0-1 1v8" /> <path d="M3 10a2 2 0 0 1 .709-1.528l7-6a2 2 0 0 1 2.582 0l7 6A2 2 0 0 1 21 10v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />',
  'mail': '<path d="m22 7-8.991 5.727a2 2 0 0 1-2.009 0L2 7" /> <rect x="2" y="4" width="20" height="16" rx="2" />',
  'save': '<path d="M15.2 3a2 2 0 0 1 1.4.6l3.8 3.8a2 2 0 0 1 .6 1.4V19a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z" /> <path d="M17 21v-7a1 1 0 0 0-1-1H8a1 1 0 0 0-1 1v7" /> <path d="M7 3v4a1 1 0 0 0 1 1h7" />',
  'printer': '<path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2" /> <path d="M6 9V3a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v6" /> <rect x="6" y="14" width="12" height="8" rx="1" />',
  'users': '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" /> <path d="M16 3.128a4 4 0 0 1 0 7.744" /> <path d="M22 21v-2a4 4 0 0 0-3-3.87" /> <circle cx="9" cy="7" r="4" />',
  'star': '<path d="M11.525 2.295a.53.53 0 0 1 .95 0l2.31 4.679a2.123 2.123 0 0 0 1.595 1.16l5.166.756a.53.53 0 0 1 .294.904l-3.736 3.638a2.123 2.123 0 0 0-.611 1.878l.882 5.14a.53.53 0 0 1-.771.56l-4.618-2.428a2.122 2.122 0 0 0-1.973 0L6.396 21.01a.53.53 0 0 1-.77-.56l.881-5.139a2.122 2.122 0 0 0-.611-1.879L2.16 9.795a.53.53 0 0 1 .294-.906l5.165-.755a2.122 2.122 0 0 0 1.597-1.16z" />',
  'leaf': '<path d="M11 20A7 7 0 0 1 9.8 6.1C15.5 5 17 4.48 19 2c1 2 2 4.18 2 8 0 5.5-4.78 10-10 10Z" /> <path d="M2 21c0-3 1.85-5.36 5.08-6C9.5 14.52 12 13 13 12" />',
  'book-open': '<path d="M12 7v14" /> <path d="M3 18a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h5a4 4 0 0 1 4 4 4 4 0 0 1 4-4h5a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1h-6a3 3 0 0 0-3 3 3 3 0 0 0-3-3z" />',
  'map-pin': '<path d="M20 10c0 4.993-5.539 10.193-7.399 11.799a1 1 0 0 1-1.202 0C9.539 20.193 4 14.993 4 10a8 8 0 0 1 16 0" /> <circle cx="12" cy="10" r="3" />',
  'check': '<path d="M20 6 9 17l-5-5" />',
  'x': '<path d="M18 6 6 18" /> <path d="m6 6 12 12" />',
  'lightbulb': '<path d="M15 14c.2-1 .7-1.7 1.5-2.5 1-.9 1.5-2.2 1.5-3.5A6 6 0 0 0 6 8c0 1 .2 2.2 1.5 3.5.7.7 1.3 1.5 1.5 2.5" /> <path d="M9 18h6" /> <path d="M10 22h4" />',
  'calendar-days': '<path d="M8 2v4" /> <path d="M16 2v4" /> <rect width="18" height="18" x="3" y="4" rx="2" /> <path d="M3 10h18" /> <path d="M8 14h.01" /> <path d="M12 14h.01" /> <path d="M16 14h.01" /> <path d="M8 18h.01" /> <path d="M12 18h.01" /> <path d="M16 18h.01" />',
  'soup': '<path d="M12 21a9 9 0 0 0 9-9H3a9 9 0 0 0 9 9Z" /> <path d="M7 21h10" /> <path d="M19.5 12 22 6" /> <path d="M16.25 3c.27.1.8.53.75 1.36-.06.83-.93 1.2-1 2.02-.05.78.34 1.24.73 1.62" /> <path d="M11.25 3c.27.1.8.53.74 1.36-.05.83-.93 1.2-.98 2.02-.06.78.33 1.24.72 1.62" /> <path d="M6.25 3c.27.1.8.53.75 1.36-.06.83-.93 1.2-1 2.02-.05.78.34 1.24.74 1.62" />',
  'beef': '<path d="M16.4 13.7A6.5 6.5 0 1 0 6.28 6.6c-1.1 3.13-.78 3.9-3.18 6.08A3 3 0 0 0 5 18c4 0 8.4-1.8 11.4-4.3" /> <path d="m18.5 6 2.19 4.5a6.48 6.48 0 0 1-2.29 7.2C15.4 20.2 11 22 7 22a3 3 0 0 1-2.68-1.66L2.4 16.5" /> <circle cx="12.5" cy="8.5" r="2.5" />',
  'fish': '<path d="M6.5 12c.94-3.46 4.94-6 8.5-6 3.56 0 6.06 2.54 7 6-.94 3.47-3.44 6-7 6s-7.56-2.53-8.5-6Z" /> <path d="M18 12v.5" /> <path d="M16 17.93a9.77 9.77 0 0 1 0-11.86" /> <path d="M7 10.67C7 8 5.58 5.97 2.73 5.5c-1 1.5-1 5 .23 6.5-1.24 1.5-1.24 5-.23 6.5C5.58 18.03 7 16 7 13.33" /> <path d="M10.46 7.26C10.2 5.88 9.17 4.24 8 3h5.8a2 2 0 0 1 1.98 1.67l.23 1.4" /> <path d="m16.01 17.93-.23 1.4A2 2 0 0 1 13.8 21H9.5a5.96 5.96 0 0 0 1.49-3.98" />',
  'carrot': '<path d="M2.27 21.7s9.87-3.5 12.73-6.36a4.5 4.5 0 0 0-6.36-6.37C5.77 11.84 2.27 21.7 2.27 21.7zM8.64 14l-2.05-2.04M15.34 15l-2.46-2.46" /> <path d="M22 9s-1.33-2-3.5-2C16.86 7 15 9 15 9s1.33 2 3.5 2S22 9 22 9z" /> <path d="M15 2s-2 1.33-2 3.5S15 9 15 9s2-1.84 2-3.5C17 3.33 15 2 15 2z" />',
  'wheat': '<path d="M2 22 16 8" /> <path d="M3.47 12.53 5 11l1.53 1.53a3.5 3.5 0 0 1 0 4.94L5 19l-1.53-1.53a3.5 3.5 0 0 1 0-4.94Z" /> <path d="M7.47 8.53 9 7l1.53 1.53a3.5 3.5 0 0 1 0 4.94L9 15l-1.53-1.53a3.5 3.5 0 0 1 0-4.94Z" /> <path d="M11.47 4.53 13 3l1.53 1.53a3.5 3.5 0 0 1 0 4.94L13 11l-1.53-1.53a3.5 3.5 0 0 1 0-4.94Z" /> <path d="M20 2h2v2a4 4 0 0 1-4 4h-2V6a4 4 0 0 1 4-4Z" /> <path d="M11.47 17.47 13 19l-1.53 1.53a3.5 3.5 0 0 1-4.94 0L5 19l1.53-1.53a3.5 3.5 0 0 1 4.94 0Z" /> <path d="M15.47 13.47 17 15l-1.53 1.53a3.5 3.5 0 0 1-4.94 0L9 15l1.53-1.53a3.5 3.5 0 0 1 4.94 0Z" /> <path d="M19.47 9.47 21 11l-1.53 1.53a3.5 3.5 0 0 1-4.94 0L13 11l1.53-1.53a3.5 3.5 0 0 1 4.94 0Z" />',
  'milk': '<path d="M8 2h8" /> <path d="M9 2v2.789a4 4 0 0 1-.672 2.219l-.656.984A4 4 0 0 0 7 10.212V20a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2v-9.789a4 4 0 0 0-.672-2.219l-.656-.984A4 4 0 0 1 15 4.788V2" /> <path d="M7 15a6.472 6.472 0 0 1 5 0 6.47 6.47 0 0 0 5 0" />',
  'egg': '<path d="M12 2C8 2 4 8 4 14a8 8 0 0 0 16 0c0-6-4-12-8-12" />',
  'banana': '<path d="M4 13c3.5-2 8-2 10 2a5.5 5.5 0 0 1 8 5" /> <path d="M5.15 17.89c5.52-1.52 8.65-6.89 7-12C11.55 4 11.5 2 13 2c3.22 0 5 5.5 5 8 0 6.5-4.2 12-10.49 12C5.11 22 2 22 2 20c0-1.5 1.14-1.55 3.15-2.11Z" />',
  'drumstick': '<path d="M15.4 15.63a7.875 6 135 1 1 6.23-6.23 4.5 3.43 135 0 0-6.23 6.23" /> <path d="m8.29 12.71-2.6 2.6a2.5 2.5 0 1 0-1.65 4.65A2.5 2.5 0 1 0 8.7 18.3l2.59-2.59" />',
  'citrus': '<path d="M21.66 17.67a1.08 1.08 0 0 1-.04 1.6A12 12 0 0 1 4.73 2.38a1.1 1.1 0 0 1 1.61-.04z" /> <path d="M19.65 15.66A8 8 0 0 1 8.35 4.34" /> <path d="m14 10-5.5 5.5" /> <path d="M14 17.85V10H6.15" />',
  'log-out': '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><polyline points="16 17 21 12 16 7"/><line x1="21" x2="9" y1="12" y2="12"/>',
  'settings': '<path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z"/><circle cx="12" cy="12" r="3"/>',
  'chevron-right': '<path d="m9 18 6-6-6-6"/>',
};
function icon(name) {
  var p = ICON_PATHS[name];
  if (!p) return '';
  return '<svg class="lc-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + p + '</svg>';
}
// Replaces <span data-icon="name"> placeholders in static HTML with real SVGs.
function hydrateIcons() {
  document.querySelectorAll('[data-icon]').forEach(function(el) {
    if (el.dataset.iconDone) return;
    el.innerHTML = icon(el.dataset.icon);
    el.dataset.iconDone = '1';
  });
}
window.icon = icon;
window.hydrateIcons = hydrateIcons;

// Friendly, instructive empty-state block (icon + title + hint).
function emptyState(iconName, title, text) {
  return '<div class="empty-state">' +
    '<div class="empty-state-icon">' + icon(iconName) + '</div>' +
    '<div class="empty-state-title">' + title + '</div>' +
    '<div class="empty-state-text">' + text + '</div>' +
    '</div>';
}

const STORAGE_KEY = 'mealPrepAppData';

// First-run gate (R2): sample recipes are starter content for a brand-new install ONLY. Once a cloud
// doc OR a localStorage record exists, an empty recipe list is the user's deliberate choice and must be
// respected — we must never re-inject the samples over it.
var FIRST_RUN_KEY = 'mealPrepInitialized';
function isFirstRun() { try { return !localStorage.getItem(FIRST_RUN_KEY); } catch (e) { return false; } }
function markInitialized() { try { localStorage.setItem(FIRST_RUN_KEY, '1'); } catch (e) {} }
// sampleRecipes is a module constant, and `[...sampleRecipes]` copies only the
// ARRAY — every recipe object stays shared with the seed. Since the app edits
// recipes in place (toggleFavorite, updateServingSize, normalizeRecipes, the
// photo cache), a seeded session rewrites the constant as the user works, and
// anything that later reads sampleRecipes gets that contamination instead of
// the pristine seed — the starter pack most of all. Every seed entry point
// must therefore hand AppState its own objects. See DECISIONS D-064.
function cloneSeedRecipes() {
  return JSON.parse(JSON.stringify(sampleRecipes));
}

function ensureStarterRecipes() {
  if (!isFirstRun()) return;                 // existing install → respect whatever's there (incl. empty)
  if (!AppState.recipes || AppState.recipes.length === 0) {
    AppState.recipes = cloneSeedRecipes();
    patchMissingNutrition(AppState.recipes);
  }
  markInitialized();
}

function saveToLocalStorage() {
  // The shell can paint and take input before the async SDK reports who is signed in.
  // Until a household has loaded, AppState holds empty defaults: writing them would
  // replace the saved copy on this device.
  if (!householdBooted) {
    showErrorMessage('Still loading your data. Try again in a moment.');
    return false;
  }
  // Sign-in has replaced state but not yet merged this device's cache back: keep the cache as it is
  // (the merge, moments later, writes it). Memory keeps the change meanwhile.
  if (signInStateReplaced && AppState.currentUser && signInStateReplaced === AppState.currentUser.uid) return true;
  try {
    reconcilePantryCache(); // another tab may have saved since this tab last read the cache
    const dataToSave = {
      recipes: AppState.recipes,
      weeklyPlan: AppState.weeklyPlan,
      groceryList: AppState.groceryList,
      nutritionGoals: AppState.nutritionGoals,
      customIngredients: AppState.customIngredients,
      customHacks: AppState.customHacks,
      flavors: AppState.flavors,
      preparedFlavors: AppState.preparedFlavors,
      pantry: AppState.pantry,
      userIngredients: AppState.userIngredients,
      ingredientPrices: AppState.ingredientPrices,
      myStores: AppState.myStores,
      customStores: AppState.customStores,
      cookedMeals: AppState.cookedMeals,
      mealConsumptions: serializableMealConsumptions(AppState.mealConsumptions),
      mealConsumptionConflicts: serializableMealConsumptionConflicts(AppState.mealConsumptionConflicts),
      cookHistory: AppState.cookHistory,
      recentRecipes: AppState.recentRecipes,
      prepModeSession: AppState.prepModeSession,
      deletions: normalizeDeletions(AppState.deletions),
      inventoryVerifiedAt: AppState.inventoryVerifiedAt,
      plannedBatches: normalizePlannedBatches(AppState.plannedBatches),
      version: AppState.dataVersion,
      lastSaved: new Date().toISOString()
    };
    // D-106: the cloud baseline travels in the same blob, so cache and baseline are one atomic write.
    // Items another tab changed are re-paired in this tab (pairBaselineRows, in reconcilePantryCache
    // above), so every cached row is saved with the copy it was compared with, or with none.
    var cloudBaseline = cloudBaselineForCache();
    var cachedBaseline = null;
    try { cachedBaseline = (JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}') || {}).cloudBaseline || null; } catch (error) { cachedBaseline = null; }
    // A tab with no baseline of its own (offline start, SDK unavailable, signed out) keeps the one saved
    // with the cache: its edits are still edits against it. Never another account's.
    var signedInUid = AppState.currentUser && AppState.currentUser.uid;
    if (!cloudBaseline && cachedBaseline && (!signedInUid || cachedBaseline.uid === signedInUid)) cloudBaseline = withTabShopBaseline(cachedBaseline);
    if (cloudBaseline) dataToSave.cloudBaseline = cloudBaseline;
    localStorage.setItem(STORAGE_KEY, JSON.stringify(dataToSave));
    lastLocalHousehold = householdSignature(buildFirestorePayload());
    rememberPantryCache(dataToSave);
    AppState.localSavedAt = dataToSave.lastSaved;
    markInitialized(); // a save means we're past first run — never auto-seed samples again
    console.log('Data saved to local storage');
    return true;
  } catch (error) {
    console.error('Error saving to local storage:', error);
    showErrorMessage(error.pantrySyncConflict ? error.message : 'Failed to save data. Please check your browser storage settings.');
    return false;
  }
}

function loadFromLocalStorage() {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved) {
      const data = JSON.parse(saved);
      rememberPantryCache(data);
      AppState.recipes = data.recipes || [];
      patchMissingNutrition(AppState.recipes); // R2: do NOT re-seed samples over a saved (possibly empty) record
      AppState.weeklyPlan = data.weeklyPlan || {
        Monday: { breakfast: null, lunch: null, dinner: null, snacks: [] },
        Tuesday: { breakfast: null, lunch: null, dinner: null, snacks: [] },
        Wednesday: { breakfast: null, lunch: null, dinner: null, snacks: [] },
        Thursday: { breakfast: null, lunch: null, dinner: null, snacks: [] },
        Friday: { breakfast: null, lunch: null, dinner: null, snacks: [] },
        Saturday: { breakfast: null, lunch: null, dinner: null, snacks: [] },
        Sunday: { breakfast: null, lunch: null, dinner: null, snacks: [] }
      };
      AppState.groceryList = data.groceryList || [];
      // The Shop baseline is taken with the list it was saved with, in the same step (see shopCloudBaseline).
      shopCloudBaseline = data.groceryList && data.cloudBaseline && Array.isArray(data.cloudBaseline.groceryList)
        ? { uid: data.cloudBaseline.uid, rows: pantrySyncCopy(data.cloudBaseline.groceryList),
          // seq 0: saves from before this open are no longer in flight
          sent: (data.cloudBaseline.shopSent || []).map(function(e) { return { seq: 0, id: e.id, row: e.row }; }) } : null;
      AppState.nutritionGoals = data.nutritionGoals || {
        calories: 2000,
        protein: 150,
        carbs: 250,
        fat: 67,
        fiber: 25,
        sodium: 2300
      };
      AppState.customIngredients = data.customIngredients || [];
      AppState.customHacks = data.customHacks || [];
      // A record saved before flavors existed simply has no `flavors` key — it
      // loads as an empty library, exactly as an install that deleted them all.
      AppState.flavors = normalizeFlavors(data.flavors || []);
      // A record saved before preparedFlavors existed simply has no key — loads as
      // empty stock. See Flavor Bomb v1, D-074.
      AppState.preparedFlavors = normalizePreparedFlavors(data.preparedFlavors || []);
      AppState.pantry = data.pantry || [];
      AppState.userIngredients = data.userIngredients || [];
      AppState.ingredientPrices = data.ingredientPrices || {};
      AppState.myStores = data.myStores || [];
      AppState.customStores = data.customStores || [];
      AppState.cookedMeals = normalizeCookedMeals(data.cookedMeals || []);
      // A record saved before this existed simply has no key — reads as no consumption
      // history yet, never backfilled from portionsRemaining deltas. Merged (not replaced):
      // this can run while AppState already holds newer in-memory facts (e.g. sign-out right
      // after a realtime update) that this device's own localStorage snapshot hasn't seen yet.
      reconcileMealConsumptions(data.mealConsumptions || []);
      reconcileMealConsumptionConflicts(data.mealConsumptionConflicts || []);
      AppState.cookHistory = data.cookHistory || [];
      AppState.recentRecipes = data.recentRecipes || [];
      AppState.prepModeSession = data.prepModeSession || null;
      AppState.deletions = normalizeDeletions(data.deletions);
      // A record saved before this feature existed simply has no key — reads as
      // "never verified", never fabricated from another field.
      AppState.inventoryVerifiedAt = data.inventoryVerifiedAt || null;
      AppState.plannedBatches = normalizePlannedBatches(data.plannedBatches); // absent key = no batches
      AppState.dataVersion = data.version || 0;
      cacheInlinePhotos(); // localStorage keeps photos inline; cache them
      markInitialized();   // a saved record exists → not first run
      lastLocalHousehold = householdSignature(buildFirestorePayload());

      console.log('Data loaded from local storage');
      return true;
    }
  } catch (error) {
    console.error('Error loading from local storage:', error);
    showErrorMessage('Failed to load saved data. Starting with fresh data.');
  }
  return false;
}

// Patches nutrition data into sample recipes that were saved before nutrition was added.
// Returns true if anything was patched (caller should re-save to Firebase).
// Defensively fills in any structural fields that old saved recipes may be
// missing, so newer code never crashes on data saved by an earlier version.
// Only fills ABSENT fields — never overwrites values the user already has.
function normalizeRecipes(recipes) {
  if (!Array.isArray(recipes)) return [];
  recipes.forEach(function(recipe) {
    if (recipe.name == null) recipe.name = 'Untitled Recipe';
    if (!Array.isArray(recipe.baseIngredients)) recipe.baseIngredients = [];
    if (recipe.baseServings == null) recipe.baseServings = recipe.currentServings || 1;
    if (recipe.currentServings == null) recipe.currentServings = recipe.baseServings;
    if (!recipe.nutritionPerServing || typeof recipe.nutritionPerServing !== 'object') {
      recipe.nutritionPerServing = { calories: 0, protein: 0, carbs: 0, fat: 0, fiber: 0, sodium: 0 };
    }
    if (recipe.category == null) recipe.category = 'Main Dish';
    if (recipe.instructions == null) recipe.instructions = '';
    if (recipe.fridgeLife === undefined) recipe.fridgeLife = 0;
    if (recipe.freezerLife === undefined) recipe.freezerLife = 0;
    // Optional low-effort metadata. Valid values are preserved untouched; only
    // absent/garbage values are replaced with an empty default.
    normalizeRecipeMeta(recipe);
    recipe.baseIngredients.forEach(function(ing) {
      if (ing.unit == null) ing.unit = 'g';
      // A MISSING baseQuantity (field absent, from data saved before this field
      // existed) defaults to 0. An explicit null means "genuinely unresolved" —
      // e.g. a pasted range like "1-1.5 lb chicken" that parseIngredientLine()
      // deliberately left unresolved rather than fabricate an amount — and must
      // stay null, not get silently rewritten into a confident (and wrong) zero
      // on the next load. See TASK-058.
      if (ing.baseQuantity === undefined) ing.baseQuantity = 0;
      if (ing.category == null) ing.category = '';
    });
  });
  return recipes;
}

// ── Low-effort cooking metadata ──────────────────────────────────────────────
// Additive, OPTIONAL fields on the existing recipe object. Nothing here is a new
// top-level AppState key, so the sync registries are untouched. A recipe saved
// before these existed loads and renders exactly as it did — normalizeRecipes()
// fills in empty defaults and drops garbage, but never invents a value.
//
//   recipe.equipment    []  slugs from RECIPE_EQUIPMENT
//   recipe.effort       ''  one of RECIPE_EFFORTS, or null
//   recipe.activeTime   n   minutes you actually have to DO something, or null
//   recipe.mealBalance  {}  { protein, vegetables, carb } booleans
//   recipe.tags         []  slugs from RECIPE_TAGS

var RECIPE_EQUIPMENT = [
  { id: 'rice-cooker', label: 'Rice cooker', icon: '🍚' },
  { id: 'rice-cooker-steamer', label: 'Rice cooker + steamer', icon: '♨️' },
  { id: 'instant-pot', label: 'Instant Pot', icon: '⏲️' },
  { id: 'pressure-cooker', label: 'Pressure cooker', icon: '⏲️' },
  { id: 'oven', label: 'Oven', icon: '🔥' },
  { id: 'air-fryer', label: 'Air Fryer', icon: '🍟' },
  { id: 'pan', label: 'Pan', icon: '🍳' },
  { id: 'egg-boiler', label: 'Egg boiler', icon: '🥚' },
  { id: 'microwave', label: 'Microwave', icon: '⚡' },
  { id: 'no-cook', label: 'No cook', icon: '🥗' }
];

var RECIPE_EFFORTS = [
  { id: 'assembly', label: 'Assembly only' },
  { id: 'very-low', label: 'Very low' },
  { id: 'low', label: 'Low' },
  { id: 'normal', label: 'Normal' }
];

var RECIPE_TAGS = [
  { id: 'batch-friendly', label: 'Batch-friendly' },
  { id: 'minimal-cleanup', label: 'Minimal cleanup' },
  { id: 'cook-fresh', label: 'Cook fresh' },
  { id: 'freezer-friendly', label: 'Freezer-friendly' },
  { id: 'shortcut', label: 'Shortcut' }
];

function idLookup(list) {
  var map = {};
  list.forEach(function(item) { map[item.id] = item; });
  return map;
}
var EQUIPMENT_BY_ID = idLookup(RECIPE_EQUIPMENT);
var EFFORT_BY_ID = idLookup(RECIPE_EFFORTS);
var TAG_BY_ID = idLookup(RECIPE_TAGS);

// Keep only recognised slugs, deduped and in a stable order. Anything unknown
// (a typo, a value from a future version, junk from an import) is dropped rather
// than left to leak into filters and badges.
function normalizeSlugList(value, lookup) {
  if (!Array.isArray(value)) return [];
  var out = [];
  value.forEach(function(v) {
    var s = String(v == null ? '' : v).trim();
    if (s && lookup[s] && out.indexOf(s) < 0) out.push(s);
  });
  return out;
}

function normalizeEffort(value) {
  var s = String(value == null ? '' : value).trim();
  return EFFORT_BY_ID[s] ? s : null;
}

// Minutes of hands-on work. Blank means "not stated" (null), NOT zero — a recipe
// nobody has filled this in for must not claim to need no attention.
function normalizeActiveTime(value) {
  if (value == null || String(value).trim() === '') return null;
  var n = Number(value);
  return Number.isFinite(n) && n >= 0 ? n : null;
}

function normalizeMealBalance(value) {
  var v = value && typeof value === 'object' && !Array.isArray(value) ? value : {};
  return { protein: !!v.protein, vegetables: !!v.vegetables, carb: !!v.carb };
}

function normalizeRecipeMeta(recipe) {
  if (!recipe) return recipe;
  recipe.equipment = normalizeSlugList(recipe.equipment, EQUIPMENT_BY_ID);
  recipe.effort = normalizeEffort(recipe.effort);
  recipe.activeTime = normalizeActiveTime(recipe.activeTime);
  recipe.mealBalance = normalizeMealBalance(recipe.mealBalance);
  recipe.tags = normalizeSlugList(recipe.tags, TAG_BY_ID);
  return recipe;
}

// ── Flavor Library ───────────────────────────────────────────────────────────
// A flavor is reusable KNOWLEDGE: how to turn a protein you already cooked into a
// different meal. It is deliberately NOT a recipe (no servings, no nutrition, no
// cook time, never planned or shopped for) and NOT a cooking hack (a hack is five
// prose fields; a flavor carries ingredients, instructions, a time, a preparation
// style and a compatibility list).
//
// This IS a new top-level synced collection — AppState.flavors — which is why it
// touches the Firestore payload, the load path, the sign-in union, the cloud-merge
// and TOMBSTONE_KEYS. That is D-032 red-zone work and lands as `approved`, held for
// a human merge. It was taken deliberately rather than hiding flavors inside
// recipes (which would force a filter on every recipe consumer forever) or inside
// customHacks (zero sync cost, but the collection would then hold two unrelated
// shapes). See DECISIONS D-070.
//
// What a flavor deliberately does NOT have, and must not grow without evidence:
// prepared, portionsRemaining, batchSize, freezer quantity, expiry, thaw state,
// nutrition. Any of those turns the library into a daily logging job, which is the
// one outcome that would make the feature a net loss.

// Every flavor id is string-prefixed. Before D-071, AppState.deletions was a
// flat id -> deletedAt map shared by EVERY key in TOMBSTONE_KEYS, so a bare
// numeric flavor id could be matched by an unrelated recipe, hack or pantry
// tombstone. The nested tombstone map fixes that for all collections, and the
// prefix remains part of the Flavor Library wire shape for old-data migration.
var FLAVOR_ID_PREFIX = 'flv-';

// How much work the flavor is, and therefore how the app should talk about it.
// This is a LABEL, not an inventory state: 'freezer-friendly' says a flavor freezes
// well, never that any is currently frozen.
var FLAVOR_PREP_STYLES = [
  { id: 'make-fresh',       label: 'Make fresh',       icon: 'timer',        hint: 'Mix it at the table' },
  { id: 'fridge-batch',     label: 'Fridge batch',     icon: 'refrigerator', hint: 'Worth making a jar' },
  { id: 'freezer-friendly', label: 'Freezer-friendly', icon: 'snowflake',    hint: 'Freezes well ahead' }
];

// The smallest vocabulary that answers "will this go with what I already cooked?".
// Deliberately coarse: no pairwise scoring, no ontology, no per-cut distinctions.
// The slugs line up with INGREDIENT_DB's Protein entries so a future Meal Lego can
// match a cooked batch to a flavor without any new field on either side.
var FLAVOR_PROTEINS = [
  { id: 'chicken',    label: 'Chicken' },
  { id: 'pork',       label: 'Pork' },
  { id: 'beef',       label: 'Beef' },
  { id: 'fish',       label: 'Fish' },
  { id: 'salmon',     label: 'Salmon' },
  { id: 'tuna',       label: 'Tuna' },
  { id: 'shrimp',     label: 'Shrimp' },
  { id: 'egg',        label: 'Egg' },
  { id: 'tofu',       label: 'Tofu' },
  { id: 'vegetables', label: 'Vegetables' },
  { id: 'rice',       label: 'Rice' }
];

// EXTENDS the existing recipe vocabulary rather than forking a parallel one, so a
// flavor tagged 'minimal-cleanup' means exactly what a recipe tagged that means.
// The seed data does not use 'freezer-friendly' as a tag — preparationStyle is the
// authoritative field for that, and saying it twice invites the two to disagree.
var FLAVOR_TAGS = RECIPE_TAGS.concat([
  { id: 'spicy',        label: 'Spicy' },
  { id: 'sweet-savory', label: 'Sweet-savoury' },
  { id: 'creamy',       label: 'Creamy' },
  { id: 'tangy',        label: 'Tangy' },
  { id: 'garlicky',     label: 'Garlicky' }
]);

var FLAVOR_PREP_STYLE_BY_ID = idLookup(FLAVOR_PREP_STYLES);
var FLAVOR_PROTEIN_BY_ID    = idLookup(FLAVOR_PROTEINS);
var FLAVOR_TAG_BY_ID        = idLookup(FLAVOR_TAGS);

function flavorSlug(text) {
  return String(text == null ? '' : text).toLowerCase().trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

// Inbound data missing the prefix is RE-PREFIXED rather than dropped: an unprefixed
// id is precisely the hazard described above, and no legitimate tombstone can refer
// to an id that was never a valid flavor id. Idempotent — an already-prefixed id is
// returned untouched, so normalizing twice can never rewrite a live id and orphan
// its tombstone.
function normalizeFlavorId(id, name) {
  var raw = String(id == null ? '' : id).trim();
  if (raw.indexOf(FLAVOR_ID_PREFIX) === 0 && raw.length > FLAVOR_ID_PREFIX.length) return raw;
  var body = flavorSlug(raw) || flavorSlug(name);
  return FLAVOR_ID_PREFIX + (body || String(Date.now()));
}

function newFlavorId() { return FLAVOR_ID_PREFIX + Date.now(); }

function normalizeFlavorPrepStyle(value) {
  var s = String(value == null ? '' : value).trim();
  return FLAVOR_PREP_STYLE_BY_ID[s] ? s : null;
}

// Same row shape as recipe.baseIngredients, so INGREDIENT_DB lookups and the
// existing ingredient parser keep working with no translation layer. A row with no
// name is not an ingredient and is dropped; a missing quantity becomes 0 rather
// than NaN.
function normalizeFlavorIngredients(value) {
  if (!Array.isArray(value)) return [];
  var out = [];
  value.forEach(function(ing) {
    if (!ing || typeof ing !== 'object') return;
    var name = String(ing.name == null ? '' : ing.name).trim();
    if (!name) return;
    var qty = Number(ing.baseQuantity != null ? ing.baseQuantity : ing.quantity);
    var unit = String(ing.unit == null ? '' : ing.unit).trim();
    out.push({
      name: name,
      baseQuantity: (Number.isFinite(qty) && qty >= 0) ? qty : 0,
      unit: unit || 'pieces',
      category: String(ing.category == null ? '' : ing.category).trim()
    });
  });
  return out;
}

// Fills absent/garbage fields with honest defaults and never invents a value the
// user did not give. Note what it does NOT touch: updatedAt. Stamping one here
// would let a normalize pass hand a flavor a fresh timestamp that beats its own
// tombstone under applyTombstones()' LWW rule, resurrecting a deleted flavor on
// every device. Only stampUpdated() — called from a real user edit — may set it.
function normalizeFlavor(flavor) {
  if (!flavor || typeof flavor !== 'object' || Array.isArray(flavor)) return null;
  flavor.id = normalizeFlavorId(flavor.id, flavor.name);
  flavor.name = String(flavor.name == null ? '' : flavor.name).trim() || 'Untitled Flavor';
  flavor.ingredients = normalizeFlavorIngredients(flavor.ingredients);
  flavor.instructions = String(flavor.instructions == null ? '' : flavor.instructions);
  // null = "not stated", never 0 — a flavor nobody filled this in for must not
  // claim to be instant. Same rule as recipe.activeTime.
  flavor.activeTime = normalizeActiveTime(flavor.activeTime);
  flavor.preparationStyle = normalizeFlavorPrepStyle(flavor.preparationStyle);
  flavor.worksWith = normalizeSlugList(flavor.worksWith, FLAVOR_PROTEIN_BY_ID);
  flavor.tags = normalizeSlugList(flavor.tags, FLAVOR_TAG_BY_ID);
  return flavor;
}

// Returns a NEW array: normalizing can re-prefix ids, and two rows that collide
// after prefixing must not both survive into a collection whose merges are keyed
// by id. First copy wins, matching unionById's existing local-preferred behaviour.
function normalizeFlavors(flavors) {
  if (!Array.isArray(flavors)) return [];
  var out = [], seen = {};
  flavors.forEach(function(f) {
    var n = normalizeFlavor(f);
    if (!n || seen[n.id]) return;
    seen[n.id] = true;
    out.push(n);
  });
  return out;
}

function findFlavor(id) {
  return (AppState.flavors || []).find(function(f) { return String(f.id) === String(id); }) || null;
}

function flavorPrepStyleLabel(flavor) {
  var s = FLAVOR_PREP_STYLE_BY_ID[flavor && flavor.preparationStyle];
  return s ? s.label : '';
}

function flavorProteinLabels(flavor) {
  return ((flavor && flavor.worksWith) || []).map(function(id) {
    return FLAVOR_PROTEIN_BY_ID[id].label;
  });
}

// "3 tbsp Soy Sauce (Toyo)" — a whole quantity prints without a trailing .0, and a
// zero quantity prints the name alone rather than claiming "0 pieces".
function flavorIngredientLine(ing) {
  if (!ing) return '';
  if (!ing.baseQuantity) return ing.name;
  var qty = Number(ing.baseQuantity);
  var shown = Number.isInteger(qty) ? String(qty) : String(qty);
  return shown + ' ' + ing.unit + ' ' + ing.name;
}

// ── Starter flavors ──────────────────────────────────────────────────────────
// Ten flavors covering different taste directions, common ingredients, little
// active work, and more than one protein each. Delivered through the D-063 opt-in
// starter-pack pattern, NOT through first-run auto-seeding: an id already present
// is a permanent skip (the user may have edited it) and an id in AppState.deletions
// is a permanent skip (deleting it was a decision, and re-adding it with a fresh
// updatedAt would beat its own tombstone under LWW and resurrect it everywhere).
const defaultFlavors = [
  {
    id: 'flv-soy-calamansi',
    name: 'Soy-Calamansi',
    ingredients: [
      { name: 'Soy Sauce (Toyo)', baseQuantity: 4, unit: 'tbsp', category: 'Pantry' },
      { name: 'Calamansi', baseQuantity: 6, unit: 'pieces', category: 'Fruit' },
      { name: 'Garlic (Bawang)', baseQuantity: 2, unit: 'cloves', category: 'Vegetable' },
      { name: 'Black Pepper', baseQuantity: 1, unit: 'tsp', category: 'Pantry' }
    ],
    instructions: 'Squeeze the calamansi into the soy sauce. Add crushed garlic and pepper. Stir. Keeps in a jar in the fridge for about a week — shake before using.',
    activeTime: 3,
    preparationStyle: 'fridge-batch',
    worksWith: ['chicken', 'pork', 'beef', 'fish', 'salmon'],
    tags: ['minimal-cleanup', 'tangy', 'batch-friendly']
  },
  {
    id: 'flv-honey-garlic',
    name: 'Honey Garlic',
    ingredients: [
      { name: 'Honey', baseQuantity: 3, unit: 'tbsp', category: 'Pantry' },
      { name: 'Soy Sauce (Toyo)', baseQuantity: 2, unit: 'tbsp', category: 'Pantry' },
      { name: 'Garlic (Bawang)', baseQuantity: 4, unit: 'cloves', category: 'Vegetable' },
      { name: 'Vinegar', baseQuantity: 1, unit: 'tbsp', category: 'Pantry' }
    ],
    instructions: 'Soften the minced garlic in a little oil, then add honey, soy sauce and vinegar. Simmer 2 minutes until it coats a spoon. Pour over already-cooked protein and toss.',
    activeTime: 5,
    preparationStyle: 'fridge-batch',
    worksWith: ['chicken', 'pork', 'salmon', 'tofu'],
    tags: ['sweet-savory', 'garlicky', 'batch-friendly']
  },
  {
    id: 'flv-teriyaki-style',
    name: 'Teriyaki-style',
    ingredients: [
      { name: 'Soy Sauce (Toyo)', baseQuantity: 4, unit: 'tbsp', category: 'Pantry' },
      { name: 'Brown Sugar', baseQuantity: 2, unit: 'tbsp', category: 'Pantry' },
      { name: 'Ginger (Luya)', baseQuantity: 1, unit: 'tbsp', category: 'Vegetable' },
      { name: 'Garlic (Bawang)', baseQuantity: 2, unit: 'cloves', category: 'Vegetable' },
      { name: 'Cornstarch', baseQuantity: 1, unit: 'tsp', category: 'Pantry' }
    ],
    instructions: 'Simmer soy sauce, sugar, grated ginger and garlic with 4 tbsp water. Stir the cornstarch into a little cold water and add it — the sauce thickens in about a minute. Glaze the protein off the heat.',
    activeTime: 8,
    preparationStyle: 'fridge-batch',
    worksWith: ['chicken', 'beef', 'salmon', 'tofu', 'egg'],
    tags: ['sweet-savory', 'batch-friendly']
  },
  {
    id: 'flv-japanese-spicy-mayo',
    name: 'Japanese Spicy Mayo',
    ingredients: [
      { name: 'Mayonnaise', baseQuantity: 3, unit: 'tbsp', category: 'Pantry' },
      { name: 'Sriracha', baseQuantity: 1, unit: 'tbsp', category: 'Pantry' }
    ],
    instructions: 'Stir together. That is the whole recipe. Add a squeeze of calamansi if you have one.',
    activeTime: 1,
    preparationStyle: 'make-fresh',
    worksWith: ['chicken', 'salmon', 'tuna', 'shrimp', 'egg'],
    tags: ['minimal-cleanup', 'spicy', 'creamy', 'shortcut']
  },
  {
    id: 'flv-sesame-soy',
    name: 'Sesame-Soy',
    ingredients: [
      { name: 'Soy Sauce (Toyo)', baseQuantity: 2, unit: 'tbsp', category: 'Pantry' },
      { name: 'Sesame Oil', baseQuantity: 1, unit: 'tbsp', category: 'Pantry' },
      { name: 'Sesame Seeds', baseQuantity: 1, unit: 'tsp', category: 'Pantry' },
      { name: 'Green Onion (Sibuyas Dahon)', baseQuantity: 2, unit: 'stalks', category: 'Vegetable' }
    ],
    instructions: 'Mix the soy sauce and sesame oil, spoon over the protein, then scatter sesame seeds and sliced green onion on top. No cooking.',
    activeTime: 2,
    preparationStyle: 'make-fresh',
    worksWith: ['chicken', 'beef', 'tofu', 'egg', 'vegetables', 'rice'],
    tags: ['minimal-cleanup', 'shortcut']
  },
  {
    id: 'flv-gochujang-sesame',
    name: 'Gochujang-Sesame',
    ingredients: [
      { name: 'Gochujang', baseQuantity: 2, unit: 'tbsp', category: 'Pantry' },
      { name: 'Sesame Oil', baseQuantity: 1, unit: 'tbsp', category: 'Pantry' },
      { name: 'Honey', baseQuantity: 1, unit: 'tbsp', category: 'Pantry' },
      { name: 'Garlic (Bawang)', baseQuantity: 2, unit: 'cloves', category: 'Vegetable' }
    ],
    instructions: 'Whisk gochujang, sesame oil, honey and minced garlic with 1 tbsp water until smooth. Thin with more water if you want it pourable rather than sticky.',
    activeTime: 3,
    preparationStyle: 'fridge-batch',
    worksWith: ['chicken', 'pork', 'beef', 'tofu', 'egg'],
    tags: ['spicy', 'sweet-savory', 'batch-friendly']
  },
  {
    id: 'flv-garlic-yogurt',
    name: 'Garlic Yogurt',
    ingredients: [
      { name: 'Plain Yogurt', baseQuantity: 200, unit: 'g', category: 'Dairy' },
      { name: 'Garlic (Bawang)', baseQuantity: 2, unit: 'cloves', category: 'Vegetable' },
      { name: 'Calamansi', baseQuantity: 2, unit: 'pieces', category: 'Fruit' },
      { name: 'Salt', baseQuantity: 1, unit: 'tsp', category: 'Pantry' }
    ],
    instructions: 'Grate the garlic into the yogurt, add calamansi juice and salt, stir. Better after an hour in the fridge. Cools down anything spicy.',
    activeTime: 3,
    preparationStyle: 'fridge-batch',
    worksWith: ['chicken', 'beef', 'vegetables'],
    tags: ['creamy', 'tangy', 'garlicky', 'minimal-cleanup']
  },
  {
    id: 'flv-curry-coconut-finish',
    name: 'Curry-Coconut Finish',
    ingredients: [
      { name: 'Coconut Milk', baseQuantity: 200, unit: 'ml', category: 'Pantry' },
      { name: 'Curry Powder', baseQuantity: 2, unit: 'tsp', category: 'Pantry' },
      { name: 'Onion (Sibuyas)', baseQuantity: 1, unit: 'pieces', category: 'Vegetable' },
      { name: 'Garlic (Bawang)', baseQuantity: 3, unit: 'cloves', category: 'Vegetable' },
      { name: 'Ginger (Luya)', baseQuantity: 1, unit: 'tbsp', category: 'Vegetable' }
    ],
    instructions: 'Soften onion, garlic and ginger. Add curry powder and cook 30 seconds until fragrant. Pour in coconut milk and simmer 5 minutes. Add cooked protein just to heat through. Freezes well in flat bags.',
    activeTime: 10,
    preparationStyle: 'freezer-friendly',
    worksWith: ['chicken', 'shrimp', 'fish', 'tofu', 'vegetables'],
    tags: ['batch-friendly', 'creamy']
  },
  {
    id: 'flv-garlic-butter',
    name: 'Garlic Butter',
    ingredients: [
      { name: 'Butter', baseQuantity: 100, unit: 'g', category: 'Dairy' },
      { name: 'Garlic (Bawang)', baseQuantity: 6, unit: 'cloves', category: 'Vegetable' },
      { name: 'Green Onion (Sibuyas Dahon)', baseQuantity: 2, unit: 'stalks', category: 'Vegetable' },
      { name: 'Salt', baseQuantity: 1, unit: 'tsp', category: 'Pantry' }
    ],
    instructions: 'Soften the butter, mash in minced garlic, chopped green onion and salt. Roll in baking paper and freeze. Slice off a coin and melt it over hot food straight from the freezer.',
    activeTime: 5,
    preparationStyle: 'freezer-friendly',
    worksWith: ['chicken', 'shrimp', 'fish', 'salmon', 'vegetables', 'rice'],
    tags: ['garlicky', 'minimal-cleanup', 'batch-friendly']
  },
  {
    id: 'flv-chili-garlic',
    name: 'Chili-Garlic',
    ingredients: [
      { name: 'Cooking Oil', baseQuantity: 150, unit: 'ml', category: 'Pantry' },
      { name: 'Garlic (Bawang)', baseQuantity: 10, unit: 'cloves', category: 'Vegetable' },
      { name: 'Chili', baseQuantity: 6, unit: 'pieces', category: 'Vegetable' },
      { name: 'Salt', baseQuantity: 1, unit: 'tsp', category: 'Pantry' }
    ],
    instructions: 'Fry minced garlic in the oil over LOW heat until it just turns pale gold, then take it off the heat and stir in the chopped chili and salt. It keeps going in the residual heat — pull it early or the garlic turns bitter. Store in a jar.',
    activeTime: 10,
    preparationStyle: 'fridge-batch',
    worksWith: ['chicken', 'pork', 'shrimp', 'egg', 'tofu', 'vegetables', 'rice'],
    tags: ['spicy', 'garlicky', 'batch-friendly']
  }
];

// Which starter flavors this install is genuinely missing. Derived from
// defaultFlavors rather than a hand-listed id array (unlike STARTER_PACK_IDS)
// because defaultFlavors IS the pack — there is no other flavor seed — so a future
// addition should become offerable through this same opt-in prompt.
function flavorStarterCandidates() {
  var present = {};
  (AppState.flavors || []).forEach(function(f) { if (f && f.id != null) present[String(f.id)] = true; });
  var deleted = deletionBucket('flavors');
  return defaultFlavors.filter(function(f) {
    var key = String(f.id);
    return !present[key] && !deleted[key];
  });
}

function addStarterFlavors() {
  var missing = flavorStarterCandidates();
  if (!missing.length) { renderFlavors(); return; }

  var stampedAt = new Date().toISOString();
  if (!Array.isArray(AppState.flavors)) AppState.flavors = [];
  missing.forEach(function(source) {
    // Deep copy (D-064): AppState must never hold a reference into the
    // defaultFlavors constant, or editing an added flavor would rewrite the seed.
    var copy = JSON.parse(JSON.stringify(source));
    copy.updatedAt = stampedAt; // an added flavor is a local change now
    AppState.flavors.push(normalizeFlavor(copy));
  });

  saveData(); // Hard Rule 5 — localStorage AND Firestore, through the one save path
  renderFlavors();
  showFlavorStarterAdded(missing.length);
}

function showFlavorStarterAdded(count) {
  var el = document.getElementById('flavor-starter-prompt');
  if (!el) return;
  el.classList.remove('hidden');
  el.innerHTML =
    '<div class="fsp-card fsp-card--done" role="status">' +
      '<div class="fsp-text">' +
        '<div class="fsp-title">' + count + ' flavor' + (count === 1 ? '' : 's') + ' added</div>' +
        '<div class="fsp-sub">Tap any flavor to see how to make it.</div>' +
      '</div>' +
    '</div>';
}

function renderFlavorStarterPrompt() {
  var el = document.getElementById('flavor-starter-prompt');
  if (!el) return;
  var missing = flavorStarterCandidates();
  // Nothing left to offer — the prompt retires itself. No dismiss flag, because
  // there is nothing to remember once the offer is empty.
  if (!missing.length) { el.innerHTML = ''; el.classList.add('hidden'); return; }

  var all = missing.length === defaultFlavors.length;
  el.classList.remove('hidden');
  el.innerHTML =
    '<div class="fsp-card">' +
      '<div class="fsp-text">' +
        '<div class="fsp-title">Starter flavors</div>' +
        '<div class="fsp-sub">' +
          (all ? 'Ten easy ways to make the same protein taste different.'
               : missing.length + ' starter flavor' + (missing.length === 1 ? '' : 's') + ' available.') +
        '</div>' +
      '</div>' +
      '<button type="button" class="btn btn--primary btn--sm flavor-sp-add" onclick="addStarterFlavors()">' +
        'Add flavors</button>' +
    '</div>';
}

// ── Flavor filtering ─────────────────────────────────────────────────────────
// Transient view state, deliberately NOT on AppState — a filter is not user data
// and must not enter the sync payload.
var flavorFilters = { search: '', style: '', protein: '' };

// Deterministic: same state in, same order out. Sorted by name so the list never
// reshuffles between renders.
function getFilteredFlavors() {
  var q = flavorFilters.search.toLowerCase().trim();
  return (AppState.flavors || []).filter(function(f) {
    if (!f) return false;
    if (flavorFilters.style && f.preparationStyle !== flavorFilters.style) return false;
    if (flavorFilters.protein && (f.worksWith || []).indexOf(flavorFilters.protein) < 0) return false;
    if (!q) return true;
    var hay = [f.name, f.instructions]
      .concat((f.ingredients || []).map(function(i) { return i.name; }))
      .concat(flavorProteinLabels(f))
      .join(' ').toLowerCase();
    return hay.indexOf(q) >= 0;
  }).sort(function(a, b) { return String(a.name).localeCompare(String(b.name)); });
}

function filterFlavors() {
  var s = document.getElementById('flavor-search');
  var st = document.getElementById('flavor-style-filter');
  var p = document.getElementById('flavor-protein-filter');
  flavorFilters.search = s ? s.value : '';
  flavorFilters.style = st ? st.value : '';
  flavorFilters.protein = p ? p.value : '';
  renderFlavors();
}

// Fills the two vocabulary-driven selects ONCE at startup. Rebuilding them on every
// render would silently reset whatever the user had selected.
function initFlavorFilters() {
  var st = document.getElementById('flavor-style-filter');
  if (st && !st.dataset.filled) {
    st.innerHTML = '<option value="">Any preparation</option>' +
      FLAVOR_PREP_STYLES.map(function(s) {
        return '<option value="' + s.id + '">' + escapeHtml(s.label) + '</option>';
      }).join('');
    st.dataset.filled = '1';
  }
  var p = document.getElementById('flavor-protein-filter');
  if (p && !p.dataset.filled) {
    p.innerHTML = '<option value="">Goes with anything</option>' +
      FLAVOR_PROTEINS.map(function(x) {
        return '<option value="' + x.id + '">' + escapeHtml(x.label) + '</option>';
      }).join('');
    p.dataset.filled = '1';
  }
}

// ── Flavor rendering ─────────────────────────────────────────────────────────

function flavorStyleChip(flavor) {
  var s = FLAVOR_PREP_STYLE_BY_ID[flavor && flavor.preparationStyle];
  if (!s) return ''; // style not stated — say nothing rather than guess one
  return '<span class="flavor-style flavor-style--' + s.id + '">' +
    icon(s.icon) + ' ' + escapeHtml(s.label) + '</span>';
}

function flavorCardHtml(f) {
  // Hard Rule 3: ids are QUOTED in every handler. Flavor ids are strings, so an
  // unquoted one would render as a bare identifier and throw.
  var id = escJAttr(String(f.id)); // stored ids are untrusted (imports, synced records)
  var proteins = flavorProteinLabels(f);
  var ings = (f.ingredients || []).map(function(i) {
    return '<li>' + escapeHtml(flavorIngredientLine(i)) + '</li>';
  }).join('');
  var tags = (f.tags || []).map(function(t) {
    return '<span class="flavor-tag">' + escapeHtml(FLAVOR_TAG_BY_ID[t].label) + '</span>';
  }).join('');

  return '<div class="flavor-card" data-flavor-id="' + escapeHtml(String(f.id)) + '">' +
    '<button type="button" class="flavor-head" onclick="toggleFlavorDetail(\'' + id + '\')">' +
      '<span class="flavor-name">' + escapeHtml(f.name) + '</span>' +
      '<span class="flavor-meta">' +
        flavorStyleChip(f) +
        (f.activeTime != null ? '<span class="flavor-time">' + f.activeTime + ' min active</span>' : '') +
      '</span>' +
      (proteins.length
        ? '<span class="flavor-proteins">' + escapeHtml(proteins.join(' · ')) + '</span>'
        : '') +
    '</button>' +
    '<div class="flavor-detail hidden" id="flavordetail-' + escapeHtml(String(f.id)) + '">' +
      (ings ? '<div class="flavor-sec-label">You need</div><ul class="flavor-ings">' + ings + '</ul>' : '') +
      (f.instructions ? '<div class="flavor-sec-label">How</div><p class="flavor-instructions">' + escapeHtml(f.instructions) + '</p>' : '') +
      (tags ? '<div class="flavor-tags">' + tags + '</div>' : '') +
      '<div class="flavor-actions">' +
        '<button type="button" class="btn btn--outline btn--sm flavor-prepare" onclick="openPrepareFlavorDialog(\'' + id + '\')">' +
          (findPreparedFlavorByFlavorId(f.id) ? 'Replace batch' : 'I made this') +
        '</button>' +
        '<button type="button" class="btn btn--outline btn--sm flavor-edit" onclick="openEditFlavorModal(\'' + id + '\')">Edit</button>' +
        '<button type="button" class="btn btn--outline btn--sm flavor-delete" onclick="deleteFlavor(\'' + id + '\')">Delete</button>' +
      '</div>' +
    '</div>' +
    '</div>';
}

function toggleFlavorDetail(id) {
  var el = document.getElementById('flavordetail-' + id);
  if (el) el.classList.toggle('hidden');
}

function renderFlavors() {
  var list = document.getElementById('flavor-list');
  if (!list) return;
  renderFlavorStarterPrompt();

  var flavors = getFilteredFlavors();
  if (!flavors.length) {
    var total = (AppState.flavors || []).length;
    list.innerHTML = total
      ? emptyState('search', 'No flavors match', 'Try a different search, preparation style, or protein.')
      : emptyState('citrus', 'No flavors yet',
          'A flavor is a fast way to make a protein you already cooked taste like a different meal. Add the starter set above, or write your own.');
    return;
  }
  list.innerHTML = flavors.map(flavorCardHtml).join('');
}

// ── Flavor CRUD ──────────────────────────────────────────────────────────────

// Checkbox groups are built from the vocabularies so the lists live in exactly one
// place and a new protein or tag needs no HTML change.
function renderFlavorChoiceGroup(containerId, vocabulary, fieldName, selected) {
  var el = document.getElementById(containerId);
  if (!el) return;
  var chosen = selected || [];
  el.innerHTML = vocabulary.map(function(item) {
    var on = chosen.indexOf(item.id) >= 0;
    return '<label class="flavor-choice">' +
      '<input type="checkbox" name="' + fieldName + '" value="' + escapeHtml(item.id) + '"' + (on ? ' checked' : '') + '>' +
      '<span>' + escapeHtml(item.label) + '</span>' +
      '</label>';
  }).join('');
}

function readFlavorChoiceGroup(containerId) {
  var el = document.getElementById(containerId);
  if (!el) return [];
  return Array.prototype.slice.call(el.querySelectorAll('input[type="checkbox"]:checked'))
    .map(function(cb) { return cb.value; });
}

// One ingredient per line, parsed by the EXISTING parseIngredientLine() the recipe
// importer already uses. Deliberately not a four-input row builder: that is what
// makes the recipe modal a recipe modal, and a flavor is three things in a jar.
function flavorIngredientsToText(ingredients) {
  return (ingredients || []).map(flavorIngredientLine).join('\n');
}

function flavorIngredientsFromText(text) {
  return String(text || '').split('\n').map(function(line) {
    var trimmed = line.trim();
    if (!trimmed) return null;
    var parsed = parseIngredientLine(trimmed);
    if (!parsed) return null;
    return { name: parsed.name, baseQuantity: parsed.quantity, unit: parsed.unit, category: parsed.category };
  }).filter(Boolean);
}

function openAddFlavorModal() {
  AppState.currentEditingFlavor = null;
  document.getElementById('flavor-modal-title').textContent = 'Add Flavor';
  document.getElementById('flavor-form').reset();
  document.getElementById('flavor-ingredients').value = '';
  renderFlavorChoiceGroup('flavor-works-with', FLAVOR_PROTEINS, 'worksWith', []);
  renderFlavorChoiceGroup('flavor-tag-choices', FLAVOR_TAGS, 'tags', []);
  document.getElementById('flavor-modal').classList.remove('hidden');
}

function openEditFlavorModal(flavorId) {
  var f = findFlavor(flavorId);
  if (!f) return;
  AppState.currentEditingFlavor = String(f.id);
  document.getElementById('flavor-modal-title').textContent = 'Edit Flavor';
  document.getElementById('flavor-name').value = f.name;
  document.getElementById('flavor-prep-style').value = f.preparationStyle || '';
  document.getElementById('flavor-active-time').value = f.activeTime == null ? '' : f.activeTime;
  document.getElementById('flavor-ingredients').value = flavorIngredientsToText(f.ingredients);
  document.getElementById('flavor-instructions').value = f.instructions || '';
  renderFlavorChoiceGroup('flavor-works-with', FLAVOR_PROTEINS, 'worksWith', f.worksWith);
  renderFlavorChoiceGroup('flavor-tag-choices', FLAVOR_TAGS, 'tags', f.tags);
  document.getElementById('flavor-modal').classList.remove('hidden');
}

function closeFlavorModal() {
  document.getElementById('flavor-modal').classList.add('hidden');
  AppState.currentEditingFlavor = null;
}

function saveFlavor(e) {
  if (e) e.preventDefault();
  var editingId = AppState.currentEditingFlavor;
  var existing = editingId ? findFlavor(editingId) : null;

  var draft = {
    // An EDIT keeps the existing id untouched. Minting a new one would orphan the
    // old id's tombstone and duplicate the flavor on every other device.
    id: existing ? existing.id : newFlavorId(),
    name: document.getElementById('flavor-name').value,
    preparationStyle: document.getElementById('flavor-prep-style').value,
    activeTime: document.getElementById('flavor-active-time').value,
    ingredients: flavorIngredientsFromText(document.getElementById('flavor-ingredients').value),
    instructions: document.getElementById('flavor-instructions').value,
    worksWith: readFlavorChoiceGroup('flavor-works-with'),
    tags: readFlavorChoiceGroup('flavor-tag-choices')
  };
  normalizeFlavor(draft);
  stampUpdated(draft); // LWW: a real user edit, so it must beat an older cloud copy

  if (!Array.isArray(AppState.flavors)) AppState.flavors = [];
  if (existing) {
    var i = AppState.flavors.findIndex(function(f) { return String(f.id) === String(existing.id); });
    AppState.flavors[i] = draft;
  } else {
    AppState.flavors.push(draft);
  }

  closeFlavorModal();
  renderFlavors();
  saveData();
  showSuccessMessage(existing ? 'Flavor updated.' : 'Flavor added.');
}

function deleteFlavor(flavorId) {
  var f = findFlavor(flavorId);
  if (!f) return;
  showConfirmDialog(
    'Delete flavor?',
    '<p>Delete <strong>' + escapeHtml(f.name) + '</strong>?</p>' +
      '<p>It is removed on every signed-in device.</p>',
    'Delete',
    'Cancel',
    function() {
      AppState.flavors = (AppState.flavors || []).filter(function(x) { return String(x.id) !== String(flavorId); });
      // No tombstone is written here on purpose. recordLocalDeletions() diffs the
      // curated lists against the per-session baseline at save time and tombstones
      // whatever vanished — the same path every other collection uses. Writing one
      // by hand would be a second deletion concept to keep in sync.
      //
      // Any preparedFlavors record for this flavorId is DELIBERATELY left alone —
      // deleting a recipe/knowledge entry must never silently claim physical food
      // disappeared (Flavor Bomb v1, D-074). renderPreparedFlavors() below just
      // repaints that card so it shows the "Unknown flavor" fallback immediately
      // instead of on the next reload.
      renderFlavors();
      renderPreparedFlavors();
      saveData();
      showSuccessMessage('Flavor deleted.');
    }
  );
}

window.addStarterFlavors = addStarterFlavors;
window.toggleFlavorDetail = toggleFlavorDetail;
window.openAddFlavorModal = openAddFlavorModal;
window.openEditFlavorModal = openEditFlavorModal;
window.closeFlavorModal = closeFlavorModal;
window.deleteFlavor = deleteFlavor;

// ── Prepared Flavors — physical prepared-flavor stock (Flavor Bomb v1, D-074) ─
//
// The Flavor Library (above) is knowledge: a technique, never a claim about what
// is currently in the fridge or freezer. This section is the opposite: a small,
// separate top-level synced collection recording what has ACTUALLY been batched
// and is physically available right now. The two are deliberately never merged —
// see D-074 for why flavor.preparedPortions and cookedMeals were both rejected.
//
// One active preparedFlavors record per flavorId in v1 (no lot/FIFO tracking):
// making a new batch of a flavor that already has one REPLACES it in place (same
// id, fresh preparedAt/counts) rather than silently creating a second batch.

// Collision-safe and visually distinct from every existing id prefix (flv-, cm_,
// ui_, buy_/ib_/staple_) — see legacyDeletionCollectionForId(). A brand-new
// collection has no legacy data to migrate, so (unlike normalizeFlavorId) a
// missing/garbage id is simply dropped by the normalizer rather than re-minted.
var PREPARED_FLAVOR_ID_PREFIX = 'pfl-';
function newPreparedFlavorId() { return PREPARED_FLAVOR_ID_PREFIX + Date.now(); }

// Idempotent. Repairs an incoherent pair exactly like normalizeCookedMeal() does
// (D-056): never lets remaining exceed initial by CLAMPING remaining down (that
// would silently delete food the user says they still have) — raises initial
// instead. Unlike cookedMeals there is no "untracked" state here: every prepared
// batch always has a definite count, so absent/garbage numbers fall back to a
// safe minimum rather than staying null.
//
// A record with no id or no flavorId at all is genuinely malformed (there is no
// legacy shape to preserve) and is dropped by normalizePreparedFlavors() below —
// but a flavorId that no longer resolves to a live Flavor Library entry is NOT
// touched or dropped here: that is an orphan (its flavor was deleted later), and
// the physical stock it represents must not vanish because the knowledge did.
// Display degrades gracefully instead — see preparedFlavorCardHtml().
//
// Never sets updatedAt — same reason normalizeFlavor() never does: stamping one
// during normalization would let a normalize pass hand a record a fresh
// timestamp that beats its own tombstone under applyTombstones()' LWW rule.
function normalizePreparedFlavor(pf) {
  if (!pf || typeof pf !== 'object' || Array.isArray(pf)) return null;
  var id = String(pf.id == null ? '' : pf.id).trim();
  if (!id) return null;
  var flavorId = String(pf.flavorId == null ? '' : pf.flavorId).trim();
  if (!flavorId) return null;

  var initial = portionCountOrNull(pf.portionsInitial, 1);
  var remaining = portionCountOrNull(pf.portionsRemaining, 0);
  if (initial == null) initial = (remaining != null && remaining > 0) ? remaining : 1;
  if (remaining == null) remaining = initial;
  if (remaining > initial) initial = remaining;

  pf.id = id;
  pf.flavorId = flavorId;
  pf.portionsInitial = initial;
  pf.portionsRemaining = remaining;
  // Unknown/garbage storage defaults to 'fridge' — the same neutral default this
  // app already uses everywhere a storage location is missing (cookedMeal,
  // manual-add form). Never fabricates 'freezer' out of nothing.
  pf.storage = pf.storage === 'freezer' ? 'freezer' : 'fridge';
  pf.preparedAt = /^\d{4}-\d{2}-\d{2}$/.test(pf.preparedAt) ? pf.preparedAt : todayISO();
  // Truthful and optional ONLY — never inferred from any shelf-life table.
  pf.expiresAt = /^\d{4}-\d{2}-\d{2}$/.test(pf.expiresAt) ? pf.expiresAt : null;
  return pf;
}

// Returns a NEW array, same discipline as normalizeFlavors(): a duplicate id
// after normalization keeps the first copy, matching unionById's local-preferred
// behaviour.
function normalizePreparedFlavors(list) {
  if (!Array.isArray(list)) return [];
  var out = [], seen = {};
  list.forEach(function(pf) {
    var n = normalizePreparedFlavor(pf);
    if (!n || seen[n.id]) return;
    seen[n.id] = true;
    out.push(n);
  });
  return out;
}

function findPreparedFlavor(id) {
  return (AppState.preparedFlavors || []).find(function(x) { return String(x.id) === String(id); }) || null;
}

// The v1 one-active-batch-per-flavor lookup. Structured as its own function (not
// inlined at call sites) so a later wave can change this to "all active batches
// for a flavorId" without touching every caller — see D-074.
function findPreparedFlavorByFlavorId(flavorId) {
  return (AppState.preparedFlavors || []).find(function(x) { return String(x.flavorId) === String(flavorId); }) || null;
}

// "I made this" / "Replace batch" — the only creation entry point. Mirrors the
// markRecipeCooked() portions dialog exactly: showConfirmDialog with plain inputs,
// captured via document.getElementById() BEFORE the dialog can close (the overlay
// is removed from the document on confirm, so a query made inside onConfirm itself
// would find nothing — see showConfirmDialog()).
function openPrepareFlavorDialog(flavorId) {
  var flavor = findFlavor(flavorId);
  if (!flavor) return;
  var existing = findPreparedFlavorByFlavorId(flavorId);

  var defaultStorage = existing ? existing.storage
    : (flavor.preparationStyle === 'freezer-friendly' ? 'freezer' : 'fridge');
  var defaultPortions = existing ? existing.portionsInitial : 6;

  var title = existing ? ('Replace ' + escapeHtml(flavor.name) + ' batch?') : ('Made ' + escapeHtml(flavor.name) + '?');
  var noteHtml = existing
    ? '<p class="prepared-flavor-note">You have ' + formatPortions(existing.portionsRemaining) +
      ' left (' + (existing.storage === 'freezer' ? 'Freezer' : 'Fridge') +
      '). Saving replaces it with a new batch.</p>'
    : '';

  showConfirmDialog(
    title,
    noteHtml +
      '<div class="prepared-flavor-field">' +
        '<input id="prepared-flavor-portions" type="number" min="1" step="1" value="' + defaultPortions + '" class="form-control" style="max-width:6rem">' +
        '<span>portions</span>' +
      '</div>' +
      '<div class="prepared-flavor-storage-toggle">' +
        '<label><input type="radio" name="prepared-flavor-storage" value="fridge"' + (defaultStorage === 'fridge' ? ' checked' : '') + '> Fridge</label>' +
        '<label><input type="radio" name="prepared-flavor-storage" value="freezer"' + (defaultStorage === 'freezer' ? ' checked' : '') + '> Freezer</label>' +
      '</div>' +
      '<div class="prepared-flavor-field prepared-flavor-field--stacked">' +
        '<label class="form-label" for="prepared-flavor-expiry">Expiry (optional)</label>' +
        '<input id="prepared-flavor-expiry" type="date" class="form-control">' +
      '</div>',
    existing ? 'Replace' : 'Save',
    'Cancel',
    function() {
      var chosenStorage = defaultStorage;
      for (var i = 0; i < storageRadios.length; i++) {
        if (storageRadios[i].checked) { chosenStorage = storageRadios[i].value; break; }
      }
      savePreparedFlavor(
        flavorId,
        portionsInput ? portionsInput.value : defaultPortions,
        chosenStorage,
        expiryInput ? expiryInput.value : ''
      );
    }
  );

  // querySelectorAll returns a STATIC NodeList (unlike getElementsByName, which is
  // live and would report zero elements once the overlay is detached) — see the
  // comment above showConfirmDialog() usage.
  var portionsInput = document.getElementById('prepared-flavor-portions');
  var expiryInput = document.getElementById('prepared-flavor-expiry');
  var storageRadios = document.querySelectorAll('input[name="prepared-flavor-storage"]');
}

function savePreparedFlavor(flavorId, portionsRaw, storage, expiryRaw) {
  var flavor = findFlavor(flavorId);
  if (!flavor) return;

  var portions = portionCountOrNull(portionsRaw, 1);
  if (portions == null) portions = 1; // never block on a bad number — same leniency as the cook-portions dialog

  if (!Array.isArray(AppState.preparedFlavors)) AppState.preparedFlavors = [];
  var existing = findPreparedFlavorByFlavorId(flavorId);

  var record = {
    id: existing ? existing.id : newPreparedFlavorId(),
    flavorId: String(flavorId),
    portionsInitial: portions,
    portionsRemaining: portions,
    storage: storage,
    preparedAt: todayISO(),
    expiresAt: /^\d{4}-\d{2}-\d{2}$/.test(expiryRaw) ? expiryRaw : null
  };
  normalizePreparedFlavor(record);
  stampUpdated(record); // LWW: a real user action, must beat an older cloud copy

  if (existing) {
    var i = AppState.preparedFlavors.findIndex(function(x) { return String(x.id) === String(existing.id); });
    AppState.preparedFlavors[i] = record;
  } else {
    AppState.preparedFlavors.push(record);
  }

  renderPreparedFlavors();
  renderFlavors(); // the flavor card's "I made this" / "Replace batch" label depends on this state
  saveData();
  showSuccessMessage((existing ? 'Replaced ' : '') + escapeHtml(flavor.name) + ' — ' + formatPortions(portions) + (existing ? '.' : ' saved.'));
}

// One tap = one portion gone — the exact useCookedPortion() shape (D-056), so the
// interaction means the same thing everywhere it appears in this app.
function useOnePreparedFlavor(id) {
  var pf = findPreparedFlavor(id);
  if (!pf) return;

  var next = pf.portionsRemaining - 1;
  if (next <= 0) { finishPreparedFlavor(id); return; }

  pf.portionsRemaining = next;
  stampUpdated(pf);
  saveData();
  renderPreparedFlavors();
  renderFlavors();
  var flavor = findFlavor(pf.flavorId);
  showSuccessMessage((flavor ? flavor.name : 'Prepared flavor') + ' — ' + formatPortions(next) + ' left.');
}

// The last portion. Unlike removeCookedMeal() (which relies solely on the
// recordLocalDeletions() vanish-diff), this collection writes an EXPLICIT
// tombstone before dropping the record — the owner-directed v1 requirement,
// because a batch reaching zero from a single "Used 1" tap must never depend on
// the MASS_DELETE_GUARD-gated vanish-diff to sync the deletion.
function finishPreparedFlavor(id) {
  var pf = findPreparedFlavor(id);
  var flavor = pf ? findFlavor(pf.flavorId) : null;
  var label = (flavor && flavor.name) || 'Prepared flavor';
  removePreparedFlavor(id);
  showSuccessMessage('Finished ' + escapeHtml(label) + ' — removed from Prepared Flavors.');
}

function removePreparedFlavor(id) {
  writeTombstone('preparedFlavors', id);
  AppState.preparedFlavors = (AppState.preparedFlavors || []).filter(function(x) { return String(x.id) !== String(id); });
  snapshotIdBaseline();
  saveData();
  renderPreparedFlavors();
  renderFlavors();
}

function preparedFlavorCardHtml(pf) {
  var flavor = findFlavor(pf.flavorId);
  var name = flavor ? flavor.name : 'Unknown flavor (deleted)';
  var id = escJAttr(String(pf.id)); // stored ids are untrusted (imports, synced records)
  var meta = (pf.storage === 'freezer' ? (icon('snowflake') + ' Freezer') : (icon('refrigerator') + ' Fridge')) +
    ' · ' + formatPortions(pf.portionsRemaining) +
    (pf.expiresAt ? ' · exp ' + escapeHtml(pf.expiresAt) : '');
  return '<div class="prepared-flavor-card" data-prepared-flavor-id="' + escapeHtml(String(pf.id)) + '">' +
    '<div class="prepared-flavor-main">' +
      '<span class="prepared-flavor-name">' + escapeHtml(name) + '</span>' +
      '<span class="prepared-flavor-meta">' + meta + '</span>' +
    '</div>' +
    '<button type="button" class="prepared-flavor-use" onclick="useOnePreparedFlavor(\'' + id + '\')">' + icon('utensils') + ' Used 1</button>' +
  '</div>';
}

function renderPreparedFlavors() {
  var section = document.getElementById('prepared-flavors-section');
  var list = document.getElementById('prepared-flavors-list');
  if (section && list) {
    var items = AppState.preparedFlavors || [];
    if (!items.length) { section.classList.add('hidden'); list.innerHTML = ''; }
    else {
      section.classList.remove('hidden');
      var sorted = items.slice().sort(function(a, b) {
        var fa = findFlavor(a.flavorId), fb = findFlavor(b.flavorId);
        return String(fa ? fa.name : '').localeCompare(String(fb ? fb.name : ''));
      });
      list.innerHTML = sorted.map(preparedFlavorCardHtml).join('');
    }
  }
  renderFridgePreparedFlavors(); // same canonical AppState.preparedFlavors, mirrored into My Fridge — see D-075
}

// My Fridge should answer "what ready/prepared food do I physically have?" without a
// tab switch to the Flavor Library. Reuses preparedFlavorCardHtml() (so Used 1 is the
// SAME useOnePreparedFlavor() call, never a second implementation) — only the container
// and sort order differ from the Flavor Library's rendering above.
function renderFridgePreparedFlavors() {
  var section = document.getElementById('fridge-prepared-flavors-section');
  var list = document.getElementById('fridge-prepared-flavors-list');
  if (!section || !list) return;
  var items = AppState.preparedFlavors || [];
  if (!items.length) { section.classList.add('hidden'); list.innerHTML = ''; return; }
  section.classList.remove('hidden');
  var sorted = items.slice().sort(function(a, b) {
    // fridge before freezer (matches the Cooked & Stored grouping above it)...
    if (a.storage !== b.storage) return a.storage === 'freezer' ? 1 : -1;
    // ...then use-soon first where a truthful expiry exists (nulls last)...
    if (a.expiresAt !== b.expiresAt) {
      if (!a.expiresAt) return 1;
      if (!b.expiresAt) return -1;
      return a.expiresAt < b.expiresAt ? -1 : 1;
    }
    // ...stable fallback: flavor name.
    var fa = findFlavor(a.flavorId), fb = findFlavor(b.flavorId);
    return String(fa ? fa.name : '').localeCompare(String(fb ? fb.name : ''));
  });
  list.innerHTML = sorted.map(preparedFlavorCardHtml).join('');
}

window.openPrepareFlavorDialog = openPrepareFlavorDialog;
window.useOnePreparedFlavor = useOnePreparedFlavor;
window.filterFlavors = filterFlavors;

// ── Recipe times ─────────────────────────────────────────────────────────────
// `recipe.baseCookTime || recipe.cookTime` silently turns a legitimate 0 into
// undefined, and every arithmetic downstream then produced NaN — a no-cook recipe
// rendered "NaN min". Read minutes through these instead: fall back to the legacy
// field only when the base field is genuinely ABSENT, and never return non-numbers.

function recipeMinutes(primary, legacy) {
  var n = Number(primary);
  if (Number.isFinite(n)) return n;
  var l = Number(legacy);
  return Number.isFinite(l) ? l : 0;
}

function recipePrepMinutes(recipe) {
  return recipe ? recipeMinutes(recipe.basePrepTime, recipe.prepTime) : 0;
}

function recipeCookMinutes(recipe) {
  return recipe ? recipeMinutes(recipe.baseCookTime, recipe.cookTime) : 0;
}

function recipeTotalMinutes(recipe) {
  return recipePrepMinutes(recipe) + recipeCookMinutes(recipe);
}

// Minutes the user actually has to be present for. Falls back to total time when
// a recipe hasn't declared it — the conservative reading, so an unlabelled recipe
// is never mistaken for an effortless one.
function recipeActiveMinutes(recipe) {
  if (!recipe) return 0;
  var stated = normalizeActiveTime(recipe.activeTime);
  return stated == null ? recipeTotalMinutes(recipe) : stated;
}

// ── Effort ───────────────────────────────────────────────────────────────────

var EFFORT_RANK = { 'assembly': 0, 'very-low': 1, 'low': 2, 'normal': 3 };

// Lower = easier. Uses the recipe's declared effort when it has one; otherwise
// infers a rank from hands-on time so recipes saved before this wave still sort
// sensibly instead of all landing in one bucket.
function recipeEffortScore(recipe) {
  var declared = normalizeEffort(recipe && recipe.effort);
  if (declared) return EFFORT_RANK[declared];
  var active = recipeActiveMinutes(recipe);
  if (active <= 5) return 1;
  if (active <= 15) return 2;
  return 3;
}

function recipeHasEquipment(recipe, ids) {
  var eq = (recipe && recipe.equipment) || [];
  return ids.some(function(id) { return eq.indexOf(id) >= 0; });
}

function recipeHasTag(recipe, tag) {
  return (((recipe && recipe.tags) || []).indexOf(tag) >= 0);
}

function equipmentLabel(id) {
  var e = EQUIPMENT_BY_ID[id];
  return e ? e.icon + ' ' + e.label : '';
}

function effortLabel(recipe) {
  var declared = normalizeEffort(recipe && recipe.effort);
  return declared ? EFFORT_BY_ID[declared].label : '';
}

// "Protein ✓ · Veg ✓ · Carb ✓" — informational only. Never blocks anything, and
// never asks for a number.
function mealBalanceParts(recipe) {
  var mb = normalizeMealBalance(recipe && recipe.mealBalance);
  var parts = [];
  if (mb.protein) parts.push('Protein');
  if (mb.vegetables) parts.push('Veg');
  if (mb.carb) parts.push('Carb');
  return parts;
}

function canSuggestBalancedPlate(recipe) {
  return recipe && recipe.category !== 'Sauce & Side' && recipe.category !== 'Snack';
}

const BALANCED_PLATE_FLAVOR_BASE = /\b(?:garlic|onions?|shallots?|ginger|scallions?|leeks?|chill?(?:is?|ies|es)|jalape[nñ]os?|siling|lemongrass|cilantro|parsley|basil|dill|mint|chives?|lemons?|limes?|calamansi)\b/i;

function balancedPlateAdditions(recipe, state) {
  if (!canSuggestBalancedPlate(recipe)) return [];
  const balance = normalizeMealBalance(recipe.mealBalance);
  // Older recipes and recipes with no boxes checked normalize to all false.
  if (!Object.values(balance).some(Boolean)) return [];
  const roles = { vegetables: ['veggies', 'fruits'], protein: ['proteins'], carb: ['starches'] };
  const parts = Object.keys(roles).filter(part => !balance[part]);
  if (!parts.length) return [];

  const recipes = state.recipes || [];
  // Staples normally bypass the quantity and printed expiry checks for suggestions.
  const pantry = (state.pantry || []).filter(p => p?.name && pantryLotAvailable(p) &&
    !(Number.isFinite(p.quantity) && p.quantity <= 0) && !lotNeedsCheck(p) &&
    (p.dateMode !== 'expiry' || pantryDateSignal(p).kind !== 'expired'));
  const optionLimit = 2;

  return parts.map(part => {
    const candidates = pantry.filter(({ name }) => roles[part].includes(noPlanRole(name)) &&
      (part !== 'vegetables' || !BALANCED_PLATE_FLAVOR_BASE.test(name)))
      .map(({ name }) => ({
        name,
        // ingredientNamesMatch is symmetric, so generic lines like Rice count for Jasmine Rice.
        recipeCount: recipes.filter(r => (r.baseIngredients || r.ingredients || [])
          .some(ingredient => ingredientNamesMatch(ingredient.name, name))).length,
        versatility: ingredientVersatility(name, recipes)
      }))
      .sort((a, b) => b.recipeCount - a.recipeCount || b.versatility - a.versatility || a.name.localeCompare(b.name));
    const options = [];
    for (const { name } of candidates) {
      if (!options.some(option => ingredientNamesMatch(option, name))) options.push(name);
      if (options.length === optionLimit) break;
    }

    // Quick sides from the recipe book can fill slots if the stock can support them.
    for (const side of recipes) {
      if (options.length === optionLimit) break;
      if (side.category === 'Main Dish' || side.category === 'Breakfast') continue;
      if (!side.name || !normalizeMealBalance(side.mealBalance)[part]) continue;
      const effort = normalizeEffort(side.effort);
      if (effort !== 'assembly' && effort !== 'very-low' && !recipeHasEquipment(side, ['no-cook'])) continue;
      if (options.some(option => ingredientNamesMatch(option, side.name))) continue;

      const ingredients = side.baseIngredients || side.ingredients || [];
      const available = ingredients.every(ingredient => ingredientLineRole(ingredient) !== 'required' ||
        ingredientAlternatives(ingredient.name).some(name => WATER_INGREDIENT_LINE.test(name) ||
          pantry.some(p => ingredientNamesMatch(name, p.name))));
      if (available) options.push(side.name);
    }
    return { part, options };
  }).filter(addition => addition.options.length);
}

function balancedPlateHint(recipe, state) {
  const [addition] = balancedPlateAdditions(recipe, state);
  if (!addition) return '';
  const labels = { vegetables: 'a veg', protein: 'a protein', carb: 'a carb' };
  return 'Optional: add ' + labels[addition.part] + ' — ' + addition.options.join(' or ');
}

// ── Variety, from the cook history we already keep ───────────────────────────

// Days since this recipe was last cooked, or null if it never has been.
// cookHistory is newest-first, so the first match is the most recent cook.
function daysSinceCooked(recipeId) {
  var id = String(recipeId);
  var entry = (AppState.cookHistory || []).find(function(h) {
    return h && String(h.recipeId) === id;
  });
  if (!entry || !entry.date) return null;
  var when = new Date(entry.date);
  if (isNaN(when.getTime())) return null;
  return Math.floor((Date.now() - when.getTime()) / 864e5);
}

// A small, explainable nudge so suggestions stop repeating this week's meals.
// Positive = penalty, negative = boost. It only ever re-orders suggestions — it
// never hides a recipe or stops the user cooking the same thing again.
function varietyPenalty(recipeId) {
  var days = daysSinceCooked(recipeId);
  if (days == null) return 0;   // never cooked — neutral, not "exciting"
  if (days <= 2) return 2;      // cooked in the last couple of days
  if (days <= 6) return 1;      // cooked this week
  return -1;                    // not for over a week — nudge it up
}

function patchMissingNutrition(recipes) {
  normalizeRecipes(recipes);
  var patched = false;
  recipes.forEach(function(recipe) {
    if (!recipe.nutritionPerServing || recipe.nutritionPerServing.calories === 0) {
      // Use loose string comparison — Firestore may store numeric IDs as strings
      var source = sampleRecipes.find(function(s) { return String(s.id) === String(recipe.id); });
      if (source && source.nutritionPerServing) {
        // Copy, don't alias: assigning the seed's own object would let a later
        // nutrition edit rewrite the constant (D-064).
        recipe.nutritionPerServing = Object.assign({}, source.nutritionPerServing);
        patched = true;
      }
    }
  });
  return patched;
}

// ── Backup / Restore safety net ──────────────────────────────────────────────
// Destructive actions (Clear All Data, Import-replace) snapshot the current data
// first, so it can be restored with one click from the "Restore Backup" button.
var BACKUP_KEY = 'mealPrepBackup';

function snapshotData() {
  return {
    recipes: AppState.recipes,
    weeklyPlan: AppState.weeklyPlan,
    groceryList: AppState.groceryList,
    nutritionGoals: AppState.nutritionGoals,
    customIngredients: AppState.customIngredients,
    customHacks: AppState.customHacks,
    flavors: AppState.flavors,
    preparedFlavors: AppState.preparedFlavors,
    pantry: AppState.pantry,
    userIngredients: AppState.userIngredients,
    ingredientPrices: AppState.ingredientPrices,
    myStores: AppState.myStores,
    customStores: AppState.customStores,
    cookedMeals: AppState.cookedMeals,
    mealConsumptions: serializableMealConsumptions(AppState.mealConsumptions),
    mealConsumptionConflicts: serializableMealConsumptionConflicts(AppState.mealConsumptionConflicts),
    cookHistory: AppState.cookHistory,
    recentRecipes: AppState.recentRecipes,
    prepModeSession: AppState.prepModeSession,
    deletions: normalizeDeletions(AppState.deletions),
    inventoryVerifiedAt: AppState.inventoryVerifiedAt,
    plannedBatches: normalizePlannedBatches(AppState.plannedBatches)
  };
}

function createBackup(label) {
  try {
    var backup = { label: label || 'backup', at: new Date().toISOString(), data: snapshotData() };
    localStorage.setItem(BACKUP_KEY, JSON.stringify(backup));
    return true;
  } catch (e) {
    console.error('Backup failed:', e);
    showErrorMessage('Could not save a safety backup. Nothing was changed.');
    return false;
  }
}

// Both imports and backups are untrusted JSON. Missing legacy fields remain optional;
// malformed provided structures must fail before any state or deletion marker changes.
function validateSnapshotData(data) {
  var object = value => value && typeof value === 'object' && !Array.isArray(value);
  var reserved = key => key === 'prototype' || Object.prototype.hasOwnProperty.call(Object.prototype, key);
  var lists = TOMBSTONE_KEYS.concat(['groceryList', 'mealConsumptions', 'mealConsumptionConflicts', 'cookHistory', 'plannedBatches']);
  if (!object(data) || !lists.concat(['weeklyPlan']).some(key => data[key] != null)) throw new Error('Invalid data format');
  lists.forEach(function(key) {
    if (data[key] == null) return;
    if (!Array.isArray(data[key])) throw new Error('Invalid list: ' + key);
    data[key].forEach(function(item) {
      if (!object(item)) throw new Error('Invalid record: ' + key);
      if (item.id != null && !['string', 'number'].includes(typeof item.id)) throw new Error('Invalid record id');
      if (item.id != null && reserved(String(item.id))) throw new Error('Unsupported record id');
      ['name', 'title', 'category', 'unit', 'instructions', 'storageMethod', 'storageTips'].forEach(function(field) {
        if (item[field] != null && typeof item[field] !== 'string') throw new Error('Invalid text: ' + field);
      });
      if (['pantry', 'groceryList', 'userIngredients', 'customIngredients'].includes(key) && typeof item.name !== 'string') throw new Error('Missing item name');
      if (key === 'customIngredients' && ['storageMethod', 'storageTips'].some(field => typeof item[field] !== 'string')) throw new Error('Missing storage guide text');
      if (['groceryList', 'pantry'].includes(key) && item.quantity != null && (typeof item.quantity !== 'number' || !Number.isFinite(item.quantity))) throw new Error('Invalid stock quantity');
      // Cook history reaches Home and the suggestion ranking; the app only ever writes these types.
      if (key === 'cookHistory' && ((item.recipeId != null && !['string', 'number'].includes(typeof item.recipeId)) ||
          [item.recipeName, item.date].some(v => v != null && typeof v !== 'string') ||
          (item.servings != null && !Number.isFinite(item.servings)))) throw new Error('Invalid cook history');
      if (item.highlights != null && (!Array.isArray(item.highlights) || item.highlights.some(h => typeof h !== 'string'))) throw new Error('Invalid highlights');
      if (key === 'mealConsumptionConflicts' && !canonicalizeMealConsumptionConflict(item)) throw new Error('Invalid consumption conflict');
      if (item.sources != null && (!Array.isArray(item.sources) || item.sources.some(s => typeof s !== 'string'))) throw new Error('Invalid grocery sources');
      if (item.baseIngredients != null) {
        if (!Array.isArray(item.baseIngredients)) throw new Error('Invalid ingredients');
        item.baseIngredients.forEach(function(ing) {
          if (!object(ing) || typeof ing.name !== 'string' || (ing.unit != null && typeof ing.unit !== 'string') ||
              (ing.category != null && typeof ing.category !== 'string')) throw new Error('Invalid ingredient');
        });
      }
    });
  });
  ['weeklyPlan', 'ingredientPrices', 'nutritionGoals', 'deletions', 'prepModeSession'].forEach(function(key) {
    if (data[key] != null && !object(data[key])) throw new Error('Invalid object: ' + key);
  });
  ['myStores', 'customStores', 'recentRecipes'].forEach(function(key) {
    if (data[key] != null && (!Array.isArray(data[key]) || data[key].some(value =>
      key === 'recentRecipes' ? !['string', 'number'].includes(typeof value) : typeof value !== 'string'))) throw new Error('Invalid list: ' + key);
  });
  Object.keys(data.ingredientPrices || {}).forEach(function(name) {
    var entry = data.ingredientPrices[name];
    if (reserved(name) || !object(entry) || (entry.unit != null && typeof entry.unit !== 'string') ||
        (entry.prices != null && !object(entry.prices))) throw new Error('Invalid ingredient price');
    Object.keys(entry.prices || {}).forEach(function(store) {
      if (reserved(store) || (entry.prices[store] != null && !['string', 'number'].includes(typeof entry.prices[store]))) throw new Error('Invalid store price');
    });
  });
  Object.keys(data.deletions || {}).forEach(function(key) {
    if (reserved(key)) throw new Error('Invalid deletion id');
    var bucket = data.deletions[key];
    var timestamp = value => typeof value === 'string' && Number.isFinite(Date.parse(value));
    if (TOMBSTONE_KEYS.includes(key)) {
      if (!object(bucket) || Object.keys(bucket).some(id => reserved(id) || !timestamp(bucket[id]))) throw new Error('Invalid deletion bucket');
    } else if (!timestamp(bucket)) throw new Error('Invalid legacy deletion');
  });
  var session = data.prepModeSession;
  if (session) {
    if (typeof session.active !== 'boolean' || !object(session.recipeUsage) || !object(session.checked) ||
        Object.keys(session.recipeUsage).some(id => reserved(id) || !Number.isInteger(session.recipeUsage[id]) || session.recipeUsage[id] < 1) ||
        Object.keys(session.checked).some(id => typeof session.checked[id] !== 'boolean')) throw new Error('Invalid prep session');
  }
  Object.keys(data.weeklyPlan || {}).forEach(function(day) {
    var plan = data.weeklyPlan[day];
    if (!PLAN_WEEK_DAYS.includes(day) || !object(plan)) throw new Error('Invalid plan day');
    ['breakfast', 'lunch', 'dinner'].forEach(function(meal) {
      if (plan[meal] != null && !['string', 'number'].includes(typeof plan[meal])) throw new Error('Invalid plan slot');
    });
    if (plan.snacks != null && (!Array.isArray(plan.snacks) || plan.snacks.some(id => !['string', 'number'].includes(typeof id)))) throw new Error('Invalid snacks');
  });
}

// Build on detached records so normalization, fill-only planning and timestamp updates
// cannot leak into the live state if any preparation step rejects the file.
function prepareSnapshotChange(data, restoring) {
  validateSnapshotData(data);
  var next = JSON.parse(JSON.stringify(snapshotData()));
  TOMBSTONE_KEYS.concat(['groceryList']).forEach(function(key) {
    next[key] = restoring ? (data[key] || []) : unionById(next[key], data[key] || []);
  });
  patchMissingNutrition(next.recipes);
  next.flavors = normalizeFlavors(next.flavors);
  next.preparedFlavors = normalizePreparedFlavors(next.preparedFlavors);
  next.cookedMeals = normalizeCookedMeals(next.cookedMeals);
  var facts = mergeMealConsumptions(next.mealConsumptions, data.mealConsumptions || []);
  if (facts.rejected.length) throw new Error('Invalid meal consumption record');
  next.mealConsumptions = facts.merged;
  next.mealConsumptionConflicts = mergeMealConsumptionConflicts(
    mergeMealConsumptionConflicts(next.mealConsumptionConflicts, data.mealConsumptionConflicts || []), facts.conflicts);
  if (restoring) {
    if (data.weeklyPlan) {
      next.weeklyPlan = {};
      PLAN_WEEK_DAYS.forEach(day => { next.weeklyPlan[day] = { breakfast: null, lunch: null, dinner: null, snacks: [] }; });
      mergeWeeklyPlan(data.weeklyPlan, next);
    }
    next.nutritionGoals = data.nutritionGoals || next.nutritionGoals;
    next.cookHistory = data.cookHistory || [];
    next.recentRecipes = data.recentRecipes || [];
    next.prepModeSession = data.prepModeSession || null;
    next.inventoryVerifiedAt = data.inventoryVerifiedAt || null;
    if (data.plannedBatches) next.plannedBatches = normalizePlannedBatches(data.plannedBatches);
    mergeDeletions(data.deletions, next);
  } else {
    if (data.weeklyPlan) mergeWeeklyPlan(data.weeklyPlan, next);
    if (data.plannedBatches) mergePlannedBatches(data.plannedBatches, next);
    next.cookHistory = mergeCookHistory(next.cookHistory, data.cookHistory);
    if (data.inventoryVerifiedAt && data.inventoryVerifiedAt > (next.inventoryVerifiedAt || '')) next.inventoryVerifiedAt = data.inventoryVerifiedAt;
  }
  next.ingredientPrices = restoring ? (data.ingredientPrices || {}) : Object.assign({}, data.ingredientPrices || {}, next.ingredientPrices);
  ['myStores', 'customStores'].forEach(function(key) {
    next[key] = restoring ? (data[key] || []) : unionStrings(next[key], data[key] || []);
  });
  // Explicit import/restore intent revives only the supplied records in their own
  // collection. Unrelated deletion evidence must survive; immutable facts are not stamped.
  var revivedAt = new Date().toISOString();
  next.deletions = normalizeDeletions(next.deletions);
  TOMBSTONE_KEYS.concat(['groceryList']).forEach(function(key) {
    var ids = new Set((restoring ? next[key] : (data[key] || [])).map(item => String(item.id)));
    next[key].forEach(function(item) {
      if (!ids.has(String(item.id))) return;
      item.updatedAt = revivedAt;
      if (next.deletions[key]) delete next.deletions[key][String(item.id)];
    });
  });
  return next;
}

function commitSnapshotChange(next, suppliedShopRows) {
  var before = snapshotData();
  var shopBefore = shopCloudBaseline;
  forgetShopBaselineRows(suppliedShopRows);
  Object.assign(AppState, next);
  var saving = saveData();
  if (!AppState.lastLocalSaveSucceeded) {
    Object.assign(AppState, before);
    shopCloudBaseline = shopBefore;
    return null;
  }
  cacheInlinePhotos();
  return saving;
}

function canRestoreBackup(userId) {
  if (AppState.currentUser && (!userId || AppState.currentUser.uid === userId) &&
      AppState.isOnline && AppState.cloudReady && window.firebase && window.firebase.runTransaction) return true;
  showErrorMessage('Restore requires an online, signed-in account with cloud data loaded. Your backup is unchanged. Sign in, reconnect and try again.');
  return false;
}

function restoreBackup() {
  var raw;
  try { raw = localStorage.getItem(BACKUP_KEY); } catch (e) { raw = null; }
  if (!raw) {
    showErrorMessage('No backup yet. One is saved automatically before you Clear or Import data.');
    return;
  }
  var backup;
  try { backup = JSON.parse(raw); validateSnapshotData(backup.data); } catch (e) { showErrorMessage('Backup is corrupted and cannot be restored.'); return; }
  if (!canRestoreBackup()) return;
  var restoreUserId = AppState.currentUser.uid;
  const isCurrentSession = bindHouseholdSession();
  var when = backup.at ? new Date(backup.at).toLocaleString() : 'an earlier time';
  showConfirmDialog(
    'Restore backup?',
    '<p>Restore your data from the backup taken ' + escapeHtml(when) + ' (before "' + escapeHtml(backup.label || 'change') + '")?</p>' +
      '<p>This replaces your current data.</p>',
    'Restore Backup',
    'Cancel',
    async function() {
      if (!canRestoreBackup(restoreUserId)) return;
      var next;
      try { next = prepareSnapshotChange(backup.data, true); } catch (e) {
        showErrorMessage('Backup is corrupted and cannot be restored.'); return;
      }
      var saving = commitSnapshotChange(next, backup.data.groceryList);
      if (!saving) return;
      var cloudSaved = await saving;
      if (!isCurrentSession()) return;
      // Only after the household restore reached the cloud; otherwise "restore again" uploads them.
      var photoUpload = cloudSaved ? uploadRecipePhotos(next.recipes) : Promise.resolve([]);

      renderRecipes();
      renderWeeklyPlanner();
      renderGroceryList();
      renderStorageGuide();
      renderCookingHacks();
      renderFlavors();
      renderPreparedFlavors();
      renderCookedMeals();
      renderPantry();
      renderIngredientsTab();
      updateNutritionGoalsDisplay();
      updateFreshnessBadges();
      renderFreshnessBanner();
      renderInventoryVerifiedStatus();
      var missingPhotos = await photoUpload;
      if (!isCurrentSession()) return;
      if (cloudSaved && missingPhotos.length) showErrorMessage('Data restored, but ' + photoUploadShortfall(missingPhotos.length) + ' Restore the backup again while online.');
      else if (cloudSaved) showSuccessMessage('Data restored from backup (' + when + ').');
      else showErrorMessage('Restore is saved only on this device; cloud confirmation failed. Your backup is retained. Reconnect and restore again before signing out or reloading: cloud data may replace restored history and prep progress.');
    }
  );
}

async function clearLocalStorage() {
  const isCurrentSession = bindHouseholdSession();
  showConfirmDialog(
    'Clear all data?',
    '<p>Clear ALL your saved data (recipes, pantry, plan, lists)?</p>' +
      '<p>This wipes it on every signed-in device. A backup is saved first — restore with the "Restore Backup" button while online and signed in.</p>',
    'Clear All Data',
    'Cancel',
    async function() {
      if (!createBackup('Clear All Data')) return;

      // R1: PROPAGATE the wipe via tombstones + an explicit EMPTY document — never deleteDoc.
      // Deleting the doc just lets another live client (or our own 'empty'-path save) re-create it
      // (SYNC_AUDIT F1, proven Path B). Tombstoning every current id makes the deletion survive the merge,
      // and writing an empty (not deleted) doc means loadFromFirestore returns 'loaded' on reload — so the
      // 'empty'-path auto-recreate never fires either.
      var when = new Date().toISOString();
      TOMBSTONE_KEYS.forEach(function (key) {
        (AppState[key] || []).forEach(function (it) { if (it && it.id != null) writeTombstone(key, it.id, when); });
        AppState[key] = [];
      });
      AppState.groceryList = [];
      AppState.recentRecipes = [];
      AppState.ingredientPrices = {};
      AppState.myStores = [];
      AppState.customStores = [];
      AppState.cookHistory = [];
      AppState.prepModeSession = null;
      AppState.plannedBatches = [];
      AppState.weeklyPlan = {
        Monday: { breakfast: null, lunch: null, dinner: null, snacks: [] },
        Tuesday: { breakfast: null, lunch: null, dinner: null, snacks: [] },
        Wednesday: { breakfast: null, lunch: null, dinner: null, snacks: [] },
        Thursday: { breakfast: null, lunch: null, dinner: null, snacks: [] },
        Friday: { breakfast: null, lunch: null, dinner: null, snacks: [] },
        Saturday: { breakfast: null, lunch: null, dinner: null, snacks: [] },
        Sunday: { breakfast: null, lunch: null, dinner: null, snacks: [] }
      };

      // Persist the empty + tombstoned state to BOTH local and cloud (a real versioned doc, not a deletion).
      saveToLocalStorage();
      if (AppState.currentUser && window.firebase) {
        try {
          await saveToFirestore(); // writes empty + tombstones; surfaces its own error on failure
        } catch (e) {
          showErrorMessage('Could not sync the wipe to the cloud: ' + (e && e.message));
        }
      }

      if (isCurrentSession()) location.reload();
    }
  );
}

function showErrorMessage(message) {
  const existingMessage = document.querySelector('.error-message');
  if (existingMessage) {
    existingMessage.remove();
  }
  
  const messageEl = document.createElement('div');
  messageEl.className = 'error-message';
  messageEl.textContent = message;
  document.body.appendChild(messageEl);
  
  setTimeout(() => messageEl.classList.add('show'), 100);
  setTimeout(() => {
    messageEl.classList.remove('show');
    setTimeout(() => messageEl.remove(), 300);
  }, 5000);
}

// Updated cooking hacks data with realistic Philippine context
const defaultCookingHacks = [
  {
    id: 1,
    category: "Batch Cooking",
    title: "Rice and Kamote Prep",
    description: "Cook brown rice + kamote in bulk → refrigerate. Reheat portions throughout the week.",
    timeSaved: "15-20 minutes per meal",
    costSavings: ""
  },
  {
    id: 2,
    category: "Storage",
    title: "Egg Prep Strategy",
    description: "Hard-boil a dozen eggs at once. They last 7 days refrigerated and make instant protein.",
    timeSaved: "10 minutes daily",
    costSavings: ""
  },
  {
    id: 3,
    category: "Equipment",
    title: "One-Pan Veggie Method",
    description: "Use 1 pan for sautéing all veggie dishes. Clean once, cook multiple vegetables.",
    timeSaved: "10-15 minutes cleanup",
    costSavings: ""
  },
  {
    id: 4,
    category: "Budget",
    title: "Bone-In Cuts",
    description: "Chicken thighs and legs are cheaper than breast and more flavorful for stews.",
    timeSaved: "",
    costSavings: "₱50-100 per kilo"
  },
  {
    id: 5,
    category: "Storage",
    title: "2-Hour Safety Rule", 
    description: "Refrigerate cooked food within 2 hours (1 hour if very hot) to prevent spoilage.",
    timeSaved: "",
    costSavings: ""
  },
  {
    id: 6,
    category: "Budget",
    title: "Seasonal Vegetables",
    description: "Buy whatever vegetables are in season and abundant at the market.",
    timeSaved: "",
    costSavings: "₱200-300 per week"
  },
  {
    id: 7,
    category: "Batch Cooking",
    title: "Two Lechon Manok Hack",
    description: "Buy 2 roast chickens instead of 1. Eat one now; shred the other and freeze it in meal-sized portions. Reuse with rice, wraps, eggs, or a different sauce each time.",
    timeSaved: "1-2 hours per week",
    costSavings: ""
  },
  {
    id: 8,
    category: "Equipment",
    title: "Rice and Steamed Veg in One Pot",
    description: "Put vegetables in the rice cooker's steamer tray while the rice cooks underneath. Fresh rice and hot vegetables, one appliance, one wash.",
    timeSaved: "10-15 minutes per meal",
    costSavings: ""
  },
  {
    id: 9,
    category: "Batch Cooking",
    title: "Oven Chicken, Three Sauces",
    description: "Roast 2 kg of chicken in one tray, then split it into 3 containers with different sauces. A week of the same protein without eating the same meal twice.",
    timeSaved: "1 hour per week",
    costSavings: ""
  },
  {
    id: 10,
    category: "Storage",
    title: "Freeze the Protein, Cook Rice Fresh",
    description: "Cooked meat freezes and reheats well; rice does not. Freeze protein portions and cook fresh rice the day you eat it.",
    timeSaved: "20 minutes per meal",
    costSavings: ""
  },
  {
    id: 11,
    category: "Time-Saving",
    title: "Frozen Vegetables Skip the Chopping",
    description: "Frozen mixed vegetables need no washing, peeling, or chopping, and they never spoil before you get to them.",
    timeSaved: "10 minutes per meal",
    costSavings: ""
  },
  {
    id: 12,
    category: "Equipment",
    title: "Pressure-Cooker Batch Meat",
    description: "An Instant Pot or pressure cooker turns cheap cuts into shredded meat in about 30 minutes, almost all of it unattended.",
    timeSaved: "1-2 hours per batch",
    costSavings: "₱100-200 per kilo"
  },
  {
    id: 13,
    category: "Batch Cooking",
    title: "Make Sauces Separately",
    description: "Cook plain protein and rice, and keep 2-3 sauces in jars. The same batch becomes a different meal each day without cooking again.",
    timeSaved: "30 minutes per meal",
    costSavings: ""
  },
  {
    id: 14,
    category: "Storage",
    title: "Count Portions When You Store It",
    description: "When you put cooked food away, add it under Fridge with a portion count — e.g. Landers lechon manok, 6 portions, fridge. Then tap \"Used 1\" each time you eat some. Home shows what is already cooked before it suggests cooking anything new, so ready food gets eaten before it is wasted.",
    timeSaved: "A whole cook session per week",
    costSavings: ""
  }
];

// Enhanced storage guide data with corrected Philippine pricing and nutrition
const defaultStorageData = [
  {
    id: 1,
    name: "Chicken thighs",
    category: "Protein",
    fridgeLife: 2,
    freezerLife: 270,
    pricePerUnit: 190,
    unit: "per kg",
    storageMethod: "Refrigerate in original packaging or airtight container",
    storageTips: "Store on bottom shelf. Use within 2 days or freeze immediately.",
    calories: 209,
    protein: 26,
    carbs: 0,
    fat: 11,
    fiber: 0,
    sodium: 82
  },
  {
    name: "Salmon fillet", 
    category: "Protein",
    fridgeLife: 2,
    freezerLife: 180,
    storageMethod: "Wrap in plastic wrap, store in coldest part of fridge",
    storageTips: "Best used within 24 hours. Pat dry before cooking."
  },
  {
    id: 3,
    name: "Eggs",
    category: "Protein",
    fridgeLife: 35,
    freezerLife: 365,
    pricePerUnit: 7,
    unit: "per piece",
    storageMethod: "Keep in original carton in main body of fridge",
    storageTips: "Don't store in door. Can freeze beaten eggs in ice cube trays.",
    calories: 70,
    protein: 6,
    carbs: 0.6,
    fat: 5,
    fiber: 0,
    sodium: 70
  },
  {
    name: "Greek yogurt",
    category: "Dairy",
    fridgeLife: 14,
    freezerLife: 60,
    storageMethod: "Keep sealed, store in main body of fridge",
    storageTips: "Stir if separated. Freezing changes texture but good for smoothies."
  },
  {
    name: "Tofu",
    category: "Protein",
    fridgeLife: 7,
    freezerLife: 180,
    storageMethod: "Keep in water, change water daily if opened",
    storageTips: "Freeze to change texture for better absorption of flavors."
  },
  {
    name: "Red lentils",
    category: "Protein",
    fridgeLife: 1825,
    freezerLife: 1825,
    storageMethod: "Store in airtight container in cool, dry place",
    storageTips: "Can last years if stored properly. Check for bugs before use."
  },
  {
    name: "Broccoli",
    category: "Vegetable",
    fridgeLife: 7,
    freezerLife: 365,
    storageMethod: "Store unwashed in perforated plastic bag",
    storageTips: "Blanch 3 minutes before freezing. Don't wash until ready to use."
  },
  {
    name: "Carrots",
    category: "Vegetable",
    fridgeLife: 21,
    freezerLife: 365,
    storageMethod: "Remove green tops, store in crisper drawer",
    storageTips: "Keep away from apples. Can freeze without blanching if sliced."
  },
  {
    name: "Onion",
    category: "Vegetable",
    fridgeLife: 60,
    freezerLife: 365,
    storageMethod: "Store whole in cool, dry, well-ventilated area",
    storageTips: "Don't refrigerate whole onions. Can freeze chopped onions for cooking."
  },
  {
    name: "Garlic cloves",
    category: "Vegetable",
    fridgeLife: 90,
    freezerLife: 365,
    storageMethod: "Store whole bulbs in cool, dry place with good air circulation",
    storageTips: "Don't refrigerate whole bulbs. Can freeze peeled cloves in oil."
  },
  {
    name: "Fresh ginger",
    category: "Vegetable",
    fridgeLife: 21,
    freezerLife: 180,
    storageMethod: "Store unpeeled in crisper drawer",
    storageTips: "Can grate frozen ginger directly into dishes. Peel with spoon edge."
  },
  {
    name: "Scallions",
    category: "Vegetable",
    fridgeLife: 7,
    freezerLife: 365,
    storageMethod: "Wrap in damp paper towel, store in plastic bag",
    storageTips: "Can regrow in water. Freeze chopped for cooking use only."
  },
  {
    name: "Soy sauce",
    category: "Pantry",
    fridgeLife: 1095,
    freezerLife: 1095,
    storageMethod: "Store in cool, dark place or refrigerate after opening",
    storageTips: "Quality best for 3 years. Won't spoil but may lose flavor over time."
  },
  {
    name: "White vinegar",
    category: "Pantry",
    fridgeLife: 1825,
    freezerLife: 1825,
    storageMethod: "Store in cool, dark place",
    storageTips: "Never spoils due to acidity. May develop sediment but still safe."
  },
  {
    name: "Sesame oil",
    category: "Pantry",
    fridgeLife: 730,
    freezerLife: 730,
    storageMethod: "Refrigerate after opening",
    storageTips: "Goes rancid quickly. Buy small bottles and refrigerate."
  },
  {
    name: "Bay leaves",
    category: "Pantry",
    fridgeLife: 1095,
    freezerLife: 1095,
    storageMethod: "Store in airtight container in cool, dark place",
    storageTips: "Whole leaves last longer than crushed. Replace yearly for best flavor."
  },
  {
    name: "Mixed berries",
    category: "Fruit",
    fridgeLife: 5,
    freezerLife: 365,
    storageMethod: "Don't wash until ready to eat, store in breathable container",
    storageTips: "Remove any moldy berries immediately. Freeze on tray first, then bag."
  },
  {
    name: "Granola",
    category: "Pantry",
    fridgeLife: 180,
    freezerLife: 365,
    storageMethod: "Store in airtight container in cool, dry place",
    storageTips: "Refrigerate in humid climates. Can freeze to extend life."
  },
  {
    name: "Honey",
    category: "Pantry",
    fridgeLife: 1825,
    freezerLife: 1825,
    storageMethod: "Store at room temperature in tightly sealed container",
    storageTips: "Never spoils. Crystallization is normal - warm to reliquefy."
  },
  {
    name: "Rolled oats",
    category: "Grain",
    fridgeLife: 730,
    freezerLife: 730,
    storageMethod: "Store in airtight container in cool, dry place",
    storageTips: "Can refrigerate or freeze to extend life. Check for rancid smell."
  },
  {
    name: "Milk",
    category: "Dairy",
    fridgeLife: 7,
    freezerLife: 90,
    storageMethod: "Keep in main body of fridge at 40°F or below",
    storageTips: "Don't store in door. Freezing changes texture but good for cooking."
  },
  {
    name: "Chia seeds",
    category: "Pantry",
    fridgeLife: 1460,
    freezerLife: 1460,
    pricePerUnit: 80,
    unit: "per 100g",
    storageMethod: "Store in airtight container in cool, dry place",
    storageTips: "Can refrigerate to extend life. High in omega-3s, keep sealed."
  },
  {
    name: "Sayote",
    category: "Vegetable",
    fridgeLife: 14,
    freezerLife: 365,
    pricePerUnit: 25,
    unit: "per kilo",
    storageMethod: "Store in cool, dry place or crisper drawer",
    storageTips: "Can be stored at room temperature for a week. Refrigerate for longer storage."
  },
  {
    name: "Pechay",
    category: "Vegetable",
    fridgeLife: 5,
    freezerLife: 365,
    pricePerUnit: 15,
    unit: "per bundle",
    storageMethod: "Wrap in damp paper towel, store in plastic bag",
    storageTips: "Very perishable. Use within 3-5 days. Blanch before freezing."
  },
  {
    name: "Malunggay",
    category: "Vegetable",
    fridgeLife: 3,
    freezerLife: 365,
    pricePerUnit: 10,
    unit: "per bundle",
    storageMethod: "Store like herbs - in water or wrapped in damp paper towel",
    storageTips: "Extremely perishable. Freeze leaves for longer storage."
  },
  {
    name: "Kangkong",
    category: "Vegetable",
    fridgeLife: 3,
    freezerLife: 365,
    pricePerUnit: 12,
    unit: "per bundle",
    storageMethod: "Store cut stems in water, refrigerate leaves",
    storageTips: "Use quickly. Can regrow stems in water."
  },
  {
    name: "Kalabasa",
    category: "Vegetable",
    fridgeLife: 30,
    freezerLife: 365,
    pricePerUnit: 40,
    unit: "per kilo",
    storageMethod: "Store whole in cool, dry place. Cut pieces in fridge.",
    storageTips: "Whole squash lasts weeks. Once cut, use within a week."
  },
  {
    name: "Fish sauce",
    category: "Pantry",
    fridgeLife: 1095,
    freezerLife: 1095,
    pricePerUnit: 25,
    unit: "per 200ml bottle",
    storageMethod: "Store in cool, dark place or refrigerate",
    storageTips: "Very long shelf life. Quality best for 2-3 years."
  },
  {
    name: "Coconut milk",
    category: "Pantry",
    fridgeLife: 5,
    freezerLife: 180,
    pricePerUnit: 45,
    unit: "per 400ml can",
    storageMethod: "Refrigerate after opening, freeze in ice cube trays",
    storageTips: "Separation is normal - stir before use."
  },
  {
    name: "Calamansi",
    category: "Fruit",
    fridgeLife: 14,
    freezerLife: 180,
    pricePerUnit: 20,
    unit: "per kilo",
    storageMethod: "Store in crisper drawer",
    storageTips: "Juice and freeze in ice trays for longer use."
  },
  {
    name: "Gochujang",
    category: "Pantry",
    fridgeLife: 365,
    freezerLife: 365,
    pricePerUnit: 120,
    unit: "per 500g container",
    storageMethod: "Refrigerate after opening",
    storageTips: "Long shelf life. A little goes a long way for flavor."
  },
  {
    name: "Kimchi",
    category: "Vegetable",
    fridgeLife: 30,
    freezerLife: 180,
    pricePerUnit: 180,
    unit: "per 500g jar",
    storageMethod: "Keep refrigerated in original brine",
    storageTips: "Gets more sour over time. Use older kimchi for cooking."
  },
  {
    name: "Curry powder",
    category: "Pantry",
    fridgeLife: 1095,
    freezerLife: 1095,
    pricePerUnit: 35,
    unit: "per 50g packet",
    storageMethod: "Store in airtight container in cool, dark place",
    storageTips: "Whole spices last longer than ground. Toast before using for better flavor."
  },
  {
    name: "Garam masala",
    category: "Pantry",
    fridgeLife: 730,
    freezerLife: 730,
    pricePerUnit: 45,
    unit: "per 50g packet",
    storageMethod: "Store in airtight container away from light",
    storageTips: "Loses potency over time. Buy in small quantities."
  },
  {
    name: "Tomato puree",
    category: "Pantry",
    fridgeLife: 5,
    freezerLife: 180,
    pricePerUnit: 25,
    unit: "per 200g can",
    storageMethod: "Refrigerate after opening",
    storageTips: "Freeze leftover portions in ice cube trays for easy use."
  },
  {
    name: "Greek yogurt",
    category: "Dairy",
    fridgeLife: 14,
    freezerLife: 60,
    pricePerUnit: 35,
    unit: "per 200g container",
    storageMethod: "Keep sealed, store in main body of fridge",
    storageTips: "Stir if separated. Freezing changes texture but good for smoothies."
  },
  {
    name: "Banana",
    category: "Fruit",
    fridgeLife: 7,
    freezerLife: 180,
    storageMethod: "Store at room temperature, refrigerate when ripe",
    storageTips: "Peel darkens in fridge but fruit is fine. Freeze peeled for smoothies."
  },
  {
    name: "Peanut butter",
    category: "Pantry",
    fridgeLife: 270,
    freezerLife: 365,
    storageMethod: "Store in cool, dry place or refrigerate after opening",
    storageTips: "Natural PB should be refrigerated. Stir before use if separated."
  },
  {
    name: "Vegetable broth",
    category: "Pantry",
    fridgeLife: 5,
    freezerLife: 180,
    storageMethod: "Refrigerate opened cartons, freeze in ice cube trays",
    storageTips: "Use within 5 days of opening. Freeze portions for easy use."
  },
  {
    id: 2,
    name: "White fish fillet",
    category: "Protein", 
    fridgeLife: 1,
    freezerLife: 180,
    pricePerUnit: 300,
    unit: "per kg",
    storageMethod: "Store on ice in coldest part of fridge",
    storageTips: "Use within 24 hours for best quality. Should smell like ocean, not fishy.",
    calories: 128,
    protein: 26,
    carbs: 0,
    fat: 3,
    fiber: 0,
    sodium: 78
  },
  {
    id: 15,
    name: "Brown rice", 
    category: "Grain",
    fridgeLife: 180,
    freezerLife: 365,
    pricePerUnit: 60,
    unit: "per kg",
    storageMethod: "Store in airtight container in cool, dry place",
    storageTips: "Shorter shelf life than white rice due to oils. Can refrigerate or freeze.",
    calories: 123,
    protein: 2.6,
    carbs: 23,
    fat: 1,
    fiber: 2,
    sodium: 5
  },
  {
    name: "Quinoa",
    category: "Grain",
    fridgeLife: 730,
    freezerLife: 1095,
    storageMethod: "Store in airtight container in cool, dry place",
    storageTips: "Rinse before cooking to remove bitter coating. Very long shelf life."
  }
];

// Base Filipino recipes — seeded for new users on first load
const sampleRecipes = [
  // ─── Breakfast ────────────────────────────────────────────────────────────
  {
    id: 1,
    name: "Sinangag",
    category: "Breakfast",
    baseServings: 2,
    currentServings: 2,
    basePrepTime: 5,
    baseCookTime: 10,
    fridgeLife: 2,
    freezerLife: 30,
    storageNotes: "Use day-old refrigerated rice for best texture.",
    baseIngredients: [
      { name: "White Rice (Bigas)", baseQuantity: 2, unit: "cups cooked", category: "Grain" },
      { name: "Garlic (Bawang)", baseQuantity: 6, unit: "cloves", category: "Vegetable" },
      { name: "Cooking Oil", baseQuantity: 2, unit: "tbsp", category: "Pantry" },
      { name: "Salt", baseQuantity: 1, unit: "tsp", category: "Pantry" },
      { name: "Green Onion (Sibuyas Dahon)", baseQuantity: 2, unit: "stalks", category: "Vegetable" }
    ],
    instructions: "Crush and fry garlic in oil until golden. Add day-old rice, break clumps, season with salt. Stir-fry until heated through. Top with green onion.",
    nutritionPerServing: { calories: 290, protein: 5, carbs: 52, fat: 7, fiber: 1, sodium: 290 },
    equipment: ['pan'],
    effort: 'low',
    activeTime: 15,
    mealBalance: { protein: false, vegetables: false, carb: true },
    tags: ['minimal-cleanup']
  },
  {
    id: 2,
    name: "Arroz Caldo",
    category: "Breakfast",
    baseServings: 4,
    currentServings: 4,
    basePrepTime: 10,
    baseCookTime: 35,
    fridgeLife: 3,
    freezerLife: 60,
    storageNotes: "Thickens in the fridge — add water when reheating.",
    baseIngredients: [
      { name: "Chicken Thigh", baseQuantity: 400, unit: "g", category: "Protein" },
      { name: "White Rice (Bigas)", baseQuantity: 200, unit: "g", category: "Grain" },
      { name: "Ginger (Luya)", baseQuantity: 1, unit: "thumb", category: "Vegetable" },
      { name: "Garlic (Bawang)", baseQuantity: 4, unit: "cloves", category: "Vegetable" },
      { name: "Onion (Sibuyas)", baseQuantity: 1, unit: "pc", category: "Vegetable" },
      { name: "Fish Sauce (Patis)", baseQuantity: 2, unit: "tbsp", category: "Pantry" },
      { name: "Black Pepper", baseQuantity: 1, unit: "tsp", category: "Pantry" }
    ],
    instructions: "Sauté garlic, onion, and ginger. Add chicken and fish sauce. Pour in 1.5L water and rice. Simmer 30–35 min, stirring occasionally, until porridge consistency. Season to taste.",
    nutritionPerServing: { calories: 285, protein: 22, carbs: 30, fat: 8, fiber: 1, sodium: 480 },
    equipment: ['pan'],
    effort: 'low',
    activeTime: 15,
    mealBalance: { protein: true, vegetables: false, carb: true },
    tags: ['minimal-cleanup', 'batch-friendly']
  },
  {
    id: 3,
    name: "Tortang Talong",
    category: "Breakfast",
    baseServings: 2,
    currentServings: 2,
    basePrepTime: 10,
    baseCookTime: 15,
    fridgeLife: 2,
    freezerLife: 30,
    storageNotes: "Best eaten fresh. Reheat in a dry pan.",
    baseIngredients: [
      { name: "Talong (Eggplant)", baseQuantity: 2, unit: "pcs", category: "Vegetable" },
      { name: "Eggs", baseQuantity: 3, unit: "pcs", category: "Protein" },
      { name: "Garlic (Bawang)", baseQuantity: 2, unit: "cloves", category: "Vegetable" },
      { name: "Salt", baseQuantity: 1, unit: "tsp", category: "Pantry" },
      { name: "Cooking Oil", baseQuantity: 2, unit: "tbsp", category: "Pantry" }
    ],
    instructions: "Grill or roast eggplant until soft. Peel skin and flatten with a fork. Dip in beaten egg seasoned with minced garlic and salt. Pan-fry until golden on both sides.",
    nutritionPerServing: { calories: 185, protein: 10, carbs: 9, fat: 13, fiber: 3, sodium: 320 },
    equipment: ['pan'],
    effort: 'normal',
    activeTime: 25,
    mealBalance: { protein: true, vegetables: true, carb: false },
    tags: ['cook-fresh']
  },
  {
    id: 4,
    name: "Corned Beef Guisado",
    category: "Breakfast",
    baseServings: 2,
    currentServings: 2,
    basePrepTime: 5,
    baseCookTime: 10,
    fridgeLife: 3,
    freezerLife: 30,
    storageNotes: "High sodium — store in airtight container.",
    baseIngredients: [
      { name: "Corned Beef (Canned)", baseQuantity: 2, unit: "cans", category: "Protein" },
      { name: "Potato (Patatas)", baseQuantity: 1, unit: "pc", category: "Vegetable" },
      { name: "Onion (Sibuyas)", baseQuantity: 1, unit: "pc", category: "Vegetable" },
      { name: "Garlic (Bawang)", baseQuantity: 3, unit: "cloves", category: "Vegetable" },
      { name: "Tomato (Kamatis)", baseQuantity: 1, unit: "pc", category: "Vegetable" },
      { name: "Black Pepper", baseQuantity: 0.5, unit: "tsp", category: "Pantry" }
    ],
    instructions: "Sauté garlic, onion, and tomato. Add diced potato and cook 5 min. Add corned beef, break apart and mix well. Cook until potato is tender.",
    nutritionPerServing: { calories: 310, protein: 17, carbs: 14, fat: 22, fiber: 1, sodium: 980 },
    equipment: ['pan'],
    effort: 'low',
    activeTime: 15,
    mealBalance: { protein: true, vegetables: true, carb: false },
    tags: ['shortcut', 'minimal-cleanup']
  },

  // ─── Main Dish ────────────────────────────────────────────────────────────
  {
    id: 5,
    name: "Chicken Adobo",
    category: "Main Dish",
    baseServings: 4,
    currentServings: 4,
    basePrepTime: 10,
    baseCookTime: 35,
    fridgeLife: 5,
    freezerLife: 90,
    storageNotes: "Flavors deepen overnight. Store with sauce.",
    baseIngredients: [
      { name: "Chicken Thigh", baseQuantity: 800, unit: "g", category: "Protein" },
      { name: "Soy Sauce (Toyo)", baseQuantity: 80, unit: "ml", category: "Pantry" },
      { name: "Vinegar (Suka)", baseQuantity: 60, unit: "ml", category: "Pantry" },
      { name: "Garlic (Bawang)", baseQuantity: 8, unit: "cloves", category: "Vegetable" },
      { name: "Bay Leaves", baseQuantity: 3, unit: "pcs", category: "Pantry" },
      { name: "Black Pepper", baseQuantity: 1, unit: "tsp", category: "Pantry" },
      { name: "Cooking Oil", baseQuantity: 1, unit: "tbsp", category: "Pantry" }
    ],
    instructions: "Marinate chicken in soy sauce, vinegar, garlic, and pepper for 30 min. Brown chicken in oil. Add marinade and bay leaves. Simmer covered 20 min, then uncovered 10 min to reduce sauce.",
    nutritionPerServing: { calories: 290, protein: 28, carbs: 3, fat: 18, fiber: 0, sodium: 820 },
    equipment: ['pan'],
    effort: 'low',
    activeTime: 18,
    mealBalance: { protein: true, vegetables: false, carb: false },
    tags: ['minimal-cleanup', 'batch-friendly', 'freezer-friendly']
  },
  {
    id: 6,
    name: "Pork Sinigang",
    category: "Main Dish",
    baseServings: 4,
    currentServings: 4,
    basePrepTime: 15,
    baseCookTime: 40,
    fridgeLife: 3,
    freezerLife: 60,
    storageNotes: "Add fresh greens only when reheating — broth keeps well on its own.",
    baseIngredients: [
      { name: "Pork Ribs", baseQuantity: 600, unit: "g", category: "Protein" },
      { name: "Tamarind (Sampalok)", baseQuantity: 100, unit: "g", category: "Pantry" },
      { name: "Tomato (Kamatis)", baseQuantity: 2, unit: "pcs", category: "Vegetable" },
      { name: "Onion (Sibuyas)", baseQuantity: 1, unit: "pc", category: "Vegetable" },
      { name: "Kangkong", baseQuantity: 1, unit: "bunch", category: "Vegetable" },
      { name: "Sitaw (String Beans)", baseQuantity: 100, unit: "g", category: "Vegetable" },
      { name: "Fish Sauce (Patis)", baseQuantity: 2, unit: "tbsp", category: "Pantry" }
    ],
    instructions: "Boil pork with onion and tomato 30 min until tender. Add tamarind broth (or sinigang mix) and sitaw, simmer 5 min. Add kangkong in the last minute. Season with fish sauce.",
    nutritionPerServing: { calories: 340, protein: 24, carbs: 8, fat: 22, fiber: 2, sodium: 560 },
    equipment: ['pan'],
    effort: 'normal',
    activeTime: 22,
    mealBalance: { protein: true, vegetables: true, carb: false },
    tags: ['batch-friendly']
  },
  {
    id: 7,
    name: "Chicken Tinola",
    category: "Main Dish",
    baseServings: 3,
    currentServings: 3,
    basePrepTime: 10,
    baseCookTime: 30,
    fridgeLife: 4,
    freezerLife: 60,
    storageNotes: "Add malunggay or pechay fresh when reheating.",
    baseIngredients: [
      { name: "Chicken Thigh", baseQuantity: 500, unit: "g", category: "Protein" },
      { name: "Ginger (Luya)", baseQuantity: 1, unit: "thumb", category: "Vegetable" },
      { name: "Onion (Sibuyas)", baseQuantity: 1, unit: "pc", category: "Vegetable" },
      { name: "Garlic (Bawang)", baseQuantity: 3, unit: "cloves", category: "Vegetable" },
      { name: "Chayote (Sayote)", baseQuantity: 1, unit: "pc", category: "Vegetable" },
      { name: "Malunggay (Moringa)", baseQuantity: 1, unit: "bunch", category: "Vegetable" },
      { name: "Fish Sauce (Patis)", baseQuantity: 1, unit: "tbsp", category: "Pantry" }
    ],
    instructions: "Sauté ginger, garlic, onion. Add chicken and sear briefly. Pour in 1L water and fish sauce. Simmer 20 min. Add sayote, cook 5 min. Stir in malunggay and turn off heat.",
    nutritionPerServing: { calories: 195, protein: 22, carbs: 5, fat: 9, fiber: 2, sodium: 400 },
    equipment: ['pan'],
    effort: 'low',
    activeTime: 18,
    mealBalance: { protein: true, vegetables: true, carb: false },
    tags: ['minimal-cleanup']
  },
  {
    id: 8,
    name: "Ginisang Monggo",
    category: "Main Dish",
    baseServings: 4,
    currentServings: 4,
    basePrepTime: 10,
    baseCookTime: 45,
    fridgeLife: 3,
    freezerLife: 60,
    storageNotes: "Thickens after cooling — add water when reheating.",
    baseIngredients: [
      { name: "Mung Beans", baseQuantity: 200, unit: "g", category: "Grain" },
      { name: "Pork Belly (Liempo)", baseQuantity: 150, unit: "g", category: "Protein" },
      { name: "Garlic (Bawang)", baseQuantity: 4, unit: "cloves", category: "Vegetable" },
      { name: "Onion (Sibuyas)", baseQuantity: 1, unit: "pc", category: "Vegetable" },
      { name: "Tomato (Kamatis)", baseQuantity: 1, unit: "pc", category: "Vegetable" },
      { name: "Ampalaya (Bitter Melon)", baseQuantity: 1, unit: "pc", category: "Vegetable" },
      { name: "Fish Sauce (Patis)", baseQuantity: 1, unit: "tbsp", category: "Pantry" }
    ],
    instructions: "Boil mung beans 30–40 min until soft. In a separate pan, sauté garlic, onion, tomato, and pork. Add to beans and simmer 10 min. Add ampalaya last 5 min. Season with fish sauce.",
    nutritionPerServing: { calories: 225, protein: 13, carbs: 26, fat: 7, fiber: 7, sodium: 340 },
    equipment: ['pan'],
    effort: 'normal',
    activeTime: 22,
    mealBalance: { protein: true, vegetables: true, carb: false },
    tags: ['batch-friendly']
  },
  {
    id: 9,
    name: "Giniling na Baboy",
    category: "Main Dish",
    baseServings: 4,
    currentServings: 4,
    basePrepTime: 10,
    baseCookTime: 20,
    fridgeLife: 4,
    freezerLife: 90,
    storageNotes: "Freezes very well. Great for weekly meal prep.",
    baseIngredients: [
      { name: "Ground Pork", baseQuantity: 400, unit: "g", category: "Protein" },
      { name: "Potato (Patatas)", baseQuantity: 1, unit: "pc", category: "Vegetable" },
      { name: "Carrot (Karot)", baseQuantity: 1, unit: "pc", category: "Vegetable" },
      { name: "Tomato (Kamatis)", baseQuantity: 1, unit: "pc", category: "Vegetable" },
      { name: "Onion (Sibuyas)", baseQuantity: 1, unit: "pc", category: "Vegetable" },
      { name: "Garlic (Bawang)", baseQuantity: 3, unit: "cloves", category: "Vegetable" },
      { name: "Soy Sauce (Toyo)", baseQuantity: 2, unit: "tbsp", category: "Pantry" },
      { name: "Oyster Sauce", baseQuantity: 1, unit: "tbsp", category: "Pantry" }
    ],
    instructions: "Sauté garlic, onion, tomato. Add ground pork and cook until brown. Add soy sauce, oyster sauce, diced potato, and carrot. Cover and simmer 15 min until vegetables are tender.",
    nutritionPerServing: { calories: 275, protein: 18, carbs: 13, fat: 17, fiber: 2, sodium: 520 },
    equipment: ['pan'],
    effort: 'low',
    activeTime: 15,
    mealBalance: { protein: true, vegetables: true, carb: false },
    tags: ['minimal-cleanup', 'batch-friendly', 'freezer-friendly']
  },
  {
    id: 10,
    name: "Paksiw na Bangus",
    category: "Main Dish",
    baseServings: 3,
    currentServings: 3,
    basePrepTime: 10,
    baseCookTime: 20,
    fridgeLife: 3,
    freezerLife: 30,
    storageNotes: "Store in the braising liquid — keeps very well refrigerated.",
    baseIngredients: [
      { name: "Bangus (Milkfish)", baseQuantity: 500, unit: "g", category: "Protein" },
      { name: "Vinegar (Suka)", baseQuantity: 60, unit: "ml", category: "Pantry" },
      { name: "Garlic (Bawang)", baseQuantity: 4, unit: "cloves", category: "Vegetable" },
      { name: "Ginger (Luya)", baseQuantity: 1, unit: "thumb", category: "Vegetable" },
      { name: "Onion (Sibuyas)", baseQuantity: 1, unit: "pc", category: "Vegetable" },
      { name: "Black Pepper", baseQuantity: 1, unit: "tsp", category: "Pantry" },
      { name: "Salt", baseQuantity: 1, unit: "tsp", category: "Pantry" }
    ],
    instructions: "Place bangus pieces in a pan. Add vinegar, garlic, ginger, onion, pepper, salt, and ¼ cup water. Bring to a boil without stirring. Cover and simmer 15 min on low heat.",
    nutritionPerServing: { calories: 205, protein: 24, carbs: 2, fat: 10, fiber: 0, sodium: 480 },
    equipment: ['pan'],
    effort: 'low',
    activeTime: 12,
    mealBalance: { protein: true, vegetables: false, carb: false },
    tags: ['minimal-cleanup']
  },
  {
    id: 11,
    name: "Bistek Tagalog",
    category: "Main Dish",
    baseServings: 3,
    currentServings: 3,
    basePrepTime: 10,
    baseCookTime: 25,
    fridgeLife: 4,
    freezerLife: 60,
    storageNotes: "Store with onion rings and sauce.",
    baseIngredients: [
      { name: "Beef Sirloin", baseQuantity: 400, unit: "g", category: "Protein" },
      { name: "Soy Sauce (Toyo)", baseQuantity: 60, unit: "ml", category: "Pantry" },
      { name: "Calamansi", baseQuantity: 6, unit: "pcs", category: "Fruit" },
      { name: "Onion (Sibuyas)", baseQuantity: 2, unit: "pcs", category: "Vegetable" },
      { name: "Garlic (Bawang)", baseQuantity: 4, unit: "cloves", category: "Vegetable" },
      { name: "Black Pepper", baseQuantity: 1, unit: "tsp", category: "Pantry" },
      { name: "Cooking Oil", baseQuantity: 2, unit: "tbsp", category: "Pantry" }
    ],
    instructions: "Marinate beef in soy sauce, calamansi juice, and pepper for 30 min. Sear beef in hot oil, set aside. Sauté garlic and onion rings in same pan. Return beef and pour remaining marinade, simmer 10 min.",
    nutritionPerServing: { calories: 285, protein: 27, carbs: 5, fat: 17, fiber: 1, sodium: 880 },
    equipment: ['pan'],
    effort: 'normal',
    activeTime: 20,
    mealBalance: { protein: true, vegetables: true, carb: false },
    tags: []
  },
  {
    id: 12,
    name: "Nilaga",
    category: "Main Dish",
    baseServings: 4,
    currentServings: 4,
    basePrepTime: 10,
    baseCookTime: 50,
    fridgeLife: 4,
    freezerLife: 60,
    storageNotes: "Add fresh cabbage only when reheating — broth keeps well.",
    baseIngredients: [
      { name: "Pork Ribs", baseQuantity: 600, unit: "g", category: "Protein" },
      { name: "Potato (Patatas)", baseQuantity: 2, unit: "pcs", category: "Vegetable" },
      { name: "Cabbage (Repolyo)", baseQuantity: 200, unit: "g", category: "Vegetable" },
      { name: "Onion (Sibuyas)", baseQuantity: 1, unit: "pc", category: "Vegetable" },
      { name: "Peppercorn", baseQuantity: 1, unit: "tsp", category: "Pantry" },
      { name: "Fish Sauce (Patis)", baseQuantity: 2, unit: "tbsp", category: "Pantry" }
    ],
    instructions: "Boil pork and onion with peppercorn in 1.5L water. Simmer 40 min until tender. Add potato, cook 8 min. Add cabbage, cook 2 min. Season with fish sauce.",
    nutritionPerServing: { calories: 310, protein: 22, carbs: 12, fat: 19, fiber: 2, sodium: 480 },
    equipment: ['pan'],
    effort: 'low',
    activeTime: 15,
    mealBalance: { protein: true, vegetables: true, carb: false },
    tags: ['minimal-cleanup', 'batch-friendly']
  },
  {
    id: 13,
    name: "Giniling na Sardinas",
    category: "Main Dish",
    baseServings: 2,
    currentServings: 2,
    basePrepTime: 5,
    baseCookTime: 10,
    fridgeLife: 2,
    freezerLife: 0,
    storageNotes: "Best eaten same day.",
    baseIngredients: [
      { name: "Sardines (Canned)", baseQuantity: 2, unit: "cans", category: "Protein" },
      { name: "Tomato (Kamatis)", baseQuantity: 1, unit: "pc", category: "Vegetable" },
      { name: "Onion (Sibuyas)", baseQuantity: 1, unit: "pc", category: "Vegetable" },
      { name: "Garlic (Bawang)", baseQuantity: 3, unit: "cloves", category: "Vegetable" },
      { name: "Chili (Siling Labuyo)", baseQuantity: 2, unit: "pcs", category: "Vegetable" },
      { name: "Cooking Oil", baseQuantity: 1, unit: "tbsp", category: "Pantry" }
    ],
    instructions: "Sauté garlic, onion, tomato, and chili. Add sardines including the sauce from the can. Stir gently and simmer 5 min. Serve over rice.",
    nutritionPerServing: { calories: 230, protein: 18, carbs: 5, fat: 15, fiber: 1, sodium: 680 },
    equipment: ['pan'],
    effort: 'low',
    activeTime: 12,
    mealBalance: { protein: true, vegetables: true, carb: false },
    tags: ['shortcut', 'minimal-cleanup']
  },
  {
    id: 14,
    name: "Pinakbet",
    category: "Main Dish",
    baseServings: 4,
    currentServings: 4,
    basePrepTime: 15,
    baseCookTime: 20,
    fridgeLife: 3,
    freezerLife: 30,
    storageNotes: "Vegetables soften quickly — best eaten fresh.",
    baseIngredients: [
      { name: "Pork Belly (Liempo)", baseQuantity: 200, unit: "g", category: "Protein" },
      { name: "Ampalaya (Bitter Melon)", baseQuantity: 1, unit: "pc", category: "Vegetable" },
      { name: "Talong (Eggplant)", baseQuantity: 1, unit: "pc", category: "Vegetable" },
      { name: "Okra", baseQuantity: 100, unit: "g", category: "Vegetable" },
      { name: "Kalabasa (Squash)", baseQuantity: 200, unit: "g", category: "Vegetable" },
      { name: "Sitaw (String Beans)", baseQuantity: 100, unit: "g", category: "Vegetable" },
      { name: "Tomato (Kamatis)", baseQuantity: 2, unit: "pcs", category: "Vegetable" },
      { name: "Onion (Sibuyas)", baseQuantity: 1, unit: "pc", category: "Vegetable" },
      { name: "Garlic (Bawang)", baseQuantity: 3, unit: "cloves", category: "Vegetable" },
      { name: "Bagoong", baseQuantity: 2, unit: "tbsp", category: "Pantry" }
    ],
    instructions: "Render pork fat in pan. Sauté garlic, onion, and tomato. Add bagoong and ¼ cup water. Add kalabasa and sitaw first, then eggplant, ampalaya, and okra. Cover and simmer 15 min.",
    nutritionPerServing: { calories: 185, protein: 10, carbs: 11, fat: 11, fiber: 4, sodium: 560 },
    equipment: ['pan'],
    effort: 'normal',
    activeTime: 25,
    mealBalance: { protein: true, vegetables: true, carb: false },
    tags: []
  },
  {
    id: 15,
    name: "Bicol Express",
    category: "Main Dish",
    baseServings: 4,
    currentServings: 4,
    basePrepTime: 15,
    baseCookTime: 30,
    fridgeLife: 4,
    freezerLife: 60,
    storageNotes: "Spice intensifies over time. Stir well when reheating — coconut milk may separate.",
    baseIngredients: [
      { name: "Pork Belly (Liempo)", baseQuantity: 400, unit: "g", category: "Protein" },
      { name: "Coconut Milk", baseQuantity: 400, unit: "ml", category: "Pantry" },
      { name: "Siling Haba (Long Green Chili)", baseQuantity: 5, unit: "pcs", category: "Vegetable" },
      { name: "Chili (Siling Labuyo)", baseQuantity: 3, unit: "pcs", category: "Vegetable" },
      { name: "Garlic (Bawang)", baseQuantity: 4, unit: "cloves", category: "Vegetable" },
      { name: "Onion (Sibuyas)", baseQuantity: 1, unit: "pc", category: "Vegetable" },
      { name: "Bagoong", baseQuantity: 1, unit: "tbsp", category: "Pantry" }
    ],
    instructions: "Sauté garlic and onion. Add pork and cook until browned. Add bagoong and all chilies. Pour in coconut milk. Simmer 20–25 min until pork is tender and sauce has thickened.",
    nutritionPerServing: { calories: 430, protein: 19, carbs: 5, fat: 37, fiber: 1, sodium: 520 },
    equipment: ['pan'],
    effort: 'low',
    activeTime: 20,
    mealBalance: { protein: true, vegetables: true, carb: false },
    tags: ['minimal-cleanup', 'batch-friendly']
  },

  // ─── Additional Breakfast ────────────────────────────────────────────────────
  {
    id: 16,
    name: "Tapsilog",
    category: "Breakfast",
    baseServings: 2,
    currentServings: 2,
    basePrepTime: 10,
    baseCookTime: 15,
    fridgeLife: 3,
    freezerLife: 60,
    storageNotes: "Marinate tapa up to 2 days in the fridge. Cook fresh per serving.",
    baseIngredients: [
      { name: "Beef Sirloin", baseQuantity: 300, unit: "g", category: "Protein" },
      { name: "Soy Sauce (Toyo)", baseQuantity: 3, unit: "tbsp", category: "Pantry" },
      { name: "Calamansi", baseQuantity: 4, unit: "pcs", category: "Fruit" },
      { name: "Garlic (Bawang)", baseQuantity: 6, unit: "cloves", category: "Vegetable" },
      { name: "Sugar", baseQuantity: 1, unit: "tbsp", category: "Pantry" },
      { name: "White Rice (Bigas)", baseQuantity: 2, unit: "cups cooked", category: "Grain" },
      { name: "Eggs", baseQuantity: 2, unit: "pcs", category: "Protein" },
      { name: "Cooking Oil", baseQuantity: 2, unit: "tbsp", category: "Pantry" }
    ],
    instructions: "Marinate sliced beef in soy sauce, calamansi juice, minced garlic, and sugar for at least 1 hour. Pan-fry tapa over high heat until caramelized and slightly crisp. Fry garlic rice in remaining oil. Fry eggs sunny-side up. Serve tapa, sinangag, and itlog together.",
    nutritionPerServing: { calories: 580, protein: 34, carbs: 52, fat: 22, fiber: 1, sodium: 780 },
    equipment: ['pan'],
    effort: 'normal',
    activeTime: 25,
    mealBalance: { protein: true, vegetables: false, carb: true },
    tags: []
  },
  {
    id: 17,
    name: "Longsilog",
    category: "Breakfast",
    baseServings: 2,
    currentServings: 2,
    basePrepTime: 5,
    baseCookTime: 15,
    fridgeLife: 2,
    freezerLife: 30,
    storageNotes: "Cook longganisa fresh; garlic rice can be made ahead.",
    baseIngredients: [
      { name: "Longganisa", baseQuantity: 1, unit: "pack (200g)", category: "Protein" },
      { name: "White Rice (Bigas)", baseQuantity: 2, unit: "cups cooked", category: "Grain" },
      { name: "Eggs", baseQuantity: 2, unit: "pcs", category: "Protein" },
      { name: "Garlic (Bawang)", baseQuantity: 6, unit: "cloves", category: "Vegetable" },
      { name: "Cooking Oil", baseQuantity: 2, unit: "tbsp", category: "Pantry" },
      { name: "Vinegar (Suka)", baseQuantity: 2, unit: "tbsp", category: "Pantry" }
    ],
    instructions: "Prick longganisa with a fork. Pan-fry with a splash of water until water evaporates and longganisa caramelizes in its own fat. Fry garlic rice in a separate pan and eggs to preference. Serve with vinegar dipping sauce.",
    nutritionPerServing: { calories: 570, protein: 22, carbs: 50, fat: 30, fiber: 1, sodium: 820 },
    equipment: ['pan'],
    effort: 'normal',
    activeTime: 20,
    mealBalance: { protein: true, vegetables: false, carb: true },
    tags: []
  },
  {
    id: 18,
    name: "Champorado",
    category: "Breakfast",
    baseServings: 4,
    currentServings: 4,
    basePrepTime: 5,
    baseCookTime: 25,
    fridgeLife: 3,
    freezerLife: 30,
    storageNotes: "Thickens as it cools — add water or milk when reheating.",
    baseIngredients: [
      { name: "Glutinous Rice (Malagkit)", baseQuantity: 200, unit: "g", category: "Grain" },
      { name: "Tablea (Cocoa)", baseQuantity: 4, unit: "tablets", category: "Pantry" },
      { name: "Sugar", baseQuantity: 60, unit: "g", category: "Pantry" },
      { name: "Evaporated Milk", baseQuantity: 1, unit: "can (370ml)", category: "Dairy" },
      { name: "Salt", baseQuantity: 1, unit: "pinch", category: "Pantry" }
    ],
    instructions: "Rinse glutinous rice and boil in 1L water. Simmer 15 min, stirring often, until porridge consistency. Dissolve tablea in a little hot water and stir into the pot. Add sugar and a pinch of salt. Simmer 5 more min. Serve in bowls topped with a drizzle of evaporated milk.",
    nutritionPerServing: { calories: 310, protein: 7, carbs: 58, fat: 7, fiber: 2, sodium: 115 },
    equipment: ['pan'],
    effort: 'normal',
    activeTime: 25,
    mealBalance: { protein: false, vegetables: false, carb: true },
    tags: ['minimal-cleanup']
  },

  // ─── Additional Soups ────────────────────────────────────────────────────────
  {
    id: 19,
    name: "Bulalo",
    category: "Soup",
    baseServings: 4,
    currentServings: 4,
    basePrepTime: 15,
    baseCookTime: 150,
    fridgeLife: 3,
    freezerLife: 90,
    storageNotes: "Skim solidified fat from the surface after refrigerating before reheating.",
    baseIngredients: [
      { name: "Beef Shank", baseQuantity: 800, unit: "g", category: "Protein" },
      { name: "Corn (Mais)", baseQuantity: 2, unit: "pcs", category: "Vegetable" },
      { name: "Cabbage", baseQuantity: 200, unit: "g", category: "Vegetable" },
      { name: "Potato (Patatas)", baseQuantity: 2, unit: "pcs", category: "Vegetable" },
      { name: "Onion (Sibuyas)", baseQuantity: 1, unit: "pc", category: "Vegetable" },
      { name: "Black Pepper", baseQuantity: 1, unit: "tsp", category: "Pantry" },
      { name: "Fish Sauce (Patis)", baseQuantity: 2, unit: "tbsp", category: "Pantry" },
      { name: "Salt", baseQuantity: 1, unit: "tsp", category: "Pantry" }
    ],
    instructions: "Place beef shank and onion in a pot with 2L water. Bring to a boil and skim scum. Lower heat and simmer 2–2.5 hours until meat is very tender. Add corn and potatoes; cook 15 min. Season with fish sauce, salt, and pepper. Add cabbage last and cook 2 min. Serve hot.",
    nutritionPerServing: { calories: 450, protein: 38, carbs: 20, fat: 24, fiber: 3, sodium: 650 },
    equipment: ['pan'],
    effort: 'normal',
    activeTime: 25,
    mealBalance: { protein: true, vegetables: true, carb: false },
    tags: ['batch-friendly', 'freezer-friendly']
  },
  {
    id: 20,
    name: "Chicken Sopas",
    category: "Soup",
    baseServings: 4,
    currentServings: 4,
    basePrepTime: 10,
    baseCookTime: 30,
    fridgeLife: 3,
    freezerLife: 60,
    storageNotes: "Noodles absorb broth overnight — add more liquid when reheating.",
    baseIngredients: [
      { name: "Chicken Breast", baseQuantity: 400, unit: "g", category: "Protein" },
      { name: "Elbow Macaroni", baseQuantity: 150, unit: "g", category: "Grain" },
      { name: "Carrot (Karot)", baseQuantity: 1, unit: "pc", category: "Vegetable" },
      { name: "Celery", baseQuantity: 2, unit: "stalks", category: "Vegetable" },
      { name: "Onion (Sibuyas)", baseQuantity: 1, unit: "pc", category: "Vegetable" },
      { name: "Garlic (Bawang)", baseQuantity: 3, unit: "cloves", category: "Vegetable" },
      { name: "Evaporated Milk", baseQuantity: 1, unit: "can (370ml)", category: "Dairy" },
      { name: "Butter", baseQuantity: 1, unit: "tbsp", category: "Dairy" },
      { name: "Salt", baseQuantity: 1, unit: "tsp", category: "Pantry" },
      { name: "Black Pepper", baseQuantity: 1, unit: "tsp", category: "Pantry" }
    ],
    instructions: "Boil chicken breast until cooked. Shred meat and reserve broth. Sauté garlic, onion, celery, and carrot in butter until soft. Add shredded chicken and broth (about 1L). Bring to a boil and add macaroni; cook 8–10 min until tender. Stir in evaporated milk, season, and simmer 2 min.",
    nutritionPerServing: { calories: 370, protein: 26, carbs: 34, fat: 13, fiber: 2, sodium: 580 },
    equipment: ['pan'],
    effort: 'normal',
    activeTime: 25,
    mealBalance: { protein: true, vegetables: true, carb: true },
    tags: ['batch-friendly']
  },
  {
    id: 21,
    name: "Fish Sinigang",
    category: "Soup",
    baseServings: 4,
    currentServings: 4,
    basePrepTime: 10,
    baseCookTime: 20,
    fridgeLife: 2,
    freezerLife: 60,
    storageNotes: "Fish breaks apart easily — add kangkong just before serving each time.",
    baseIngredients: [
      { name: "Bangus (Milkfish)", baseQuantity: 600, unit: "g", category: "Protein" },
      { name: "Tamarind (Sampalok)", baseQuantity: 100, unit: "g", category: "Vegetable" },
      { name: "Tomato (Kamatis)", baseQuantity: 2, unit: "pcs", category: "Vegetable" },
      { name: "Onion (Sibuyas)", baseQuantity: 1, unit: "pc", category: "Vegetable" },
      { name: "Kangkong", baseQuantity: 1, unit: "bunch", category: "Vegetable" },
      { name: "Okra", baseQuantity: 100, unit: "g", category: "Vegetable" },
      { name: "Siling Haba", baseQuantity: 2, unit: "pcs", category: "Vegetable" },
      { name: "Fish Sauce (Patis)", baseQuantity: 2, unit: "tbsp", category: "Pantry" }
    ],
    instructions: "Boil tamarind in 1.5L water until soft. Strain and discard pulp, keeping sour broth. Add onion, tomato, and siling haba; simmer 5 min. Add bangus pieces and okra; cook 8 min. Season with fish sauce. Add kangkong in the last minute. Serve with rice.",
    nutritionPerServing: { calories: 230, protein: 28, carbs: 14, fat: 6, fiber: 3, sodium: 740 },
    equipment: ['pan'],
    effort: 'normal',
    activeTime: 20,
    mealBalance: { protein: true, vegetables: true, carb: false },
    tags: ['cook-fresh']
  },
  {
    id: 22,
    name: "Lomi",
    category: "Soup",
    baseServings: 3,
    currentServings: 3,
    basePrepTime: 10,
    baseCookTime: 20,
    fridgeLife: 2,
    freezerLife: 0,
    storageNotes: "Fresh noodles do not freeze well. Consume within 2 days.",
    baseIngredients: [
      { name: "Miki Noodles (Fresh)", baseQuantity: 300, unit: "g", category: "Grain" },
      { name: "Pork Belly (Liempo)", baseQuantity: 200, unit: "g", category: "Protein" },
      { name: "Eggs", baseQuantity: 2, unit: "pcs", category: "Protein" },
      { name: "Cabbage", baseQuantity: 100, unit: "g", category: "Vegetable" },
      { name: "Carrot (Karot)", baseQuantity: 1, unit: "pc", category: "Vegetable" },
      { name: "Garlic (Bawang)", baseQuantity: 4, unit: "cloves", category: "Vegetable" },
      { name: "Onion (Sibuyas)", baseQuantity: 1, unit: "pc", category: "Vegetable" },
      { name: "Soy Sauce (Toyo)", baseQuantity: 2, unit: "tbsp", category: "Pantry" },
      { name: "Cornstarch", baseQuantity: 2, unit: "tbsp", category: "Pantry" }
    ],
    instructions: "Sauté garlic and onion. Add sliced pork belly and cook until browned. Pour in 750ml water and bring to a boil. Add noodles, carrot, and cabbage; simmer 5 min. Season with soy sauce. Mix cornstarch in cold water and stir in to thicken broth. Swirl in beaten eggs at the end. Serve hot.",
    nutritionPerServing: { calories: 430, protein: 22, carbs: 46, fat: 17, fiber: 2, sodium: 760 },
    equipment: ['pan'],
    effort: 'normal',
    activeTime: 22,
    mealBalance: { protein: true, vegetables: true, carb: true },
    tags: ['cook-fresh', 'minimal-cleanup']
  },

  // ─── Additional Mains ────────────────────────────────────────────────────────
  {
    id: 23,
    name: "Caldereta",
    category: "Main Dish",
    baseServings: 4,
    currentServings: 4,
    basePrepTime: 15,
    baseCookTime: 90,
    fridgeLife: 4,
    freezerLife: 90,
    storageNotes: "Flavor deepens overnight. Reheat gently to avoid breaking down potatoes.",
    baseIngredients: [
      { name: "Beef Sirloin", baseQuantity: 600, unit: "g", category: "Protein" },
      { name: "Potato (Patatas)", baseQuantity: 2, unit: "pcs", category: "Vegetable" },
      { name: "Carrot (Karot)", baseQuantity: 2, unit: "pcs", category: "Vegetable" },
      { name: "Bell Pepper (Kampanilya)", baseQuantity: 1, unit: "pc", category: "Vegetable" },
      { name: "Tomato Sauce", baseQuantity: 250, unit: "ml", category: "Pantry" },
      { name: "Tomato Paste", baseQuantity: 2, unit: "tbsp", category: "Pantry" },
      { name: "Onion (Sibuyas)", baseQuantity: 1, unit: "pc", category: "Vegetable" },
      { name: "Garlic (Bawang)", baseQuantity: 4, unit: "cloves", category: "Vegetable" },
      { name: "Soy Sauce (Toyo)", baseQuantity: 2, unit: "tbsp", category: "Pantry" },
      { name: "Cooking Oil", baseQuantity: 2, unit: "tbsp", category: "Pantry" }
    ],
    instructions: "Brown beef chunks in oil; set aside. Sauté garlic and onion in same pot. Return beef and add soy sauce, tomato paste, tomato sauce, and 500ml water. Simmer 60–75 min until beef is tender. Add potatoes and carrots; cook 15 min. Add bell pepper in the last 5 min. Adjust seasoning.",
    nutritionPerServing: { calories: 410, protein: 34, carbs: 24, fat: 19, fiber: 4, sodium: 690 },
    equipment: ['pan'],
    effort: 'normal',
    activeTime: 25,
    mealBalance: { protein: true, vegetables: true, carb: false },
    tags: ['batch-friendly', 'freezer-friendly']
  },
  {
    id: 24,
    name: "Menudo",
    category: "Main Dish",
    baseServings: 4,
    currentServings: 4,
    basePrepTime: 15,
    baseCookTime: 40,
    fridgeLife: 4,
    freezerLife: 90,
    storageNotes: "Stores well. Reheat covered with a splash of water.",
    baseIngredients: [
      { name: "Pork Shoulder (Kasim)", baseQuantity: 400, unit: "g", category: "Protein" },
      { name: "Potato (Patatas)", baseQuantity: 2, unit: "pcs", category: "Vegetable" },
      { name: "Carrot (Karot)", baseQuantity: 1, unit: "pc", category: "Vegetable" },
      { name: "Bell Pepper (Kampanilya)", baseQuantity: 1, unit: "pc", category: "Vegetable" },
      { name: "Tomato Sauce", baseQuantity: 250, unit: "ml", category: "Pantry" },
      { name: "Hotdog", baseQuantity: 2, unit: "pcs", category: "Protein" },
      { name: "Onion (Sibuyas)", baseQuantity: 1, unit: "pc", category: "Vegetable" },
      { name: "Garlic (Bawang)", baseQuantity: 3, unit: "cloves", category: "Vegetable" },
      { name: "Soy Sauce (Toyo)", baseQuantity: 2, unit: "tbsp", category: "Pantry" },
      { name: "Cooking Oil", baseQuantity: 1, unit: "tbsp", category: "Pantry" }
    ],
    instructions: "Sauté garlic, onion, and pork cubes until pork is lightly browned. Add soy sauce and tomato sauce. Simmer 20 min. Add potatoes and carrots; cook 10 min. Add sliced hotdog and bell pepper; cook 5 more min until vegetables are tender. Season to taste.",
    nutritionPerServing: { calories: 380, protein: 26, carbs: 28, fat: 18, fiber: 3, sodium: 720 },
    equipment: ['pan'],
    effort: 'normal',
    activeTime: 25,
    mealBalance: { protein: true, vegetables: true, carb: false },
    tags: ['batch-friendly', 'freezer-friendly']
  },
  {
    id: 25,
    name: "Laing",
    category: "Main Dish",
    baseServings: 4,
    currentServings: 4,
    basePrepTime: 10,
    baseCookTime: 40,
    fridgeLife: 4,
    freezerLife: 90,
    storageNotes: "Do not stir while cooking — stirring makes it bitter. Reheat gently.",
    baseIngredients: [
      { name: "Dried Taro Leaves (Laing)", baseQuantity: 100, unit: "g", category: "Vegetable" },
      { name: "Pork Belly (Liempo)", baseQuantity: 200, unit: "g", category: "Protein" },
      { name: "Coconut Milk (Gata)", baseQuantity: 400, unit: "ml", category: "Pantry" },
      { name: "Coconut Cream (Kakang Gata)", baseQuantity: 200, unit: "ml", category: "Pantry" },
      { name: "Shrimp Paste (Bagoong Alamang)", baseQuantity: 1, unit: "tbsp", category: "Pantry" },
      { name: "Garlic (Bawang)", baseQuantity: 4, unit: "cloves", category: "Vegetable" },
      { name: "Onion (Sibuyas)", baseQuantity: 1, unit: "pc", category: "Vegetable" },
      { name: "Siling Haba", baseQuantity: 3, unit: "pcs", category: "Vegetable" },
      { name: "Ginger (Luya)", baseQuantity: 1, unit: "thumb", category: "Vegetable" }
    ],
    instructions: "Layer dried taro leaves in a wide pot without stirring. Arrange pork slices on top. Pour in coconut milk. Add garlic, onion, ginger, shrimp paste, and siling haba on top. Bring to a boil, then simmer uncovered 20 min without stirring. Add coconut cream and cook 15–20 min more until oil rises. Serve with rice.",
    nutritionPerServing: { calories: 390, protein: 14, carbs: 14, fat: 34, fiber: 5, sodium: 560 },
    equipment: ['pan'],
    effort: 'low',
    activeTime: 15,
    mealBalance: { protein: true, vegetables: true, carb: false },
    tags: ['minimal-cleanup', 'batch-friendly', 'freezer-friendly']
  },
  {
    id: 26,
    name: "Ginataang Manok",
    category: "Main Dish",
    baseServings: 4,
    currentServings: 4,
    basePrepTime: 10,
    baseCookTime: 35,
    fridgeLife: 3,
    freezerLife: 90,
    storageNotes: "Coconut milk-based dishes reheat gently — avoid high heat to prevent curdling.",
    baseIngredients: [
      { name: "Chicken Thigh", baseQuantity: 600, unit: "g", category: "Protein" },
      { name: "Coconut Milk (Gata)", baseQuantity: 400, unit: "ml", category: "Pantry" },
      { name: "Ginger (Luya)", baseQuantity: 1, unit: "thumb", category: "Vegetable" },
      { name: "Garlic (Bawang)", baseQuantity: 4, unit: "cloves", category: "Vegetable" },
      { name: "Onion (Sibuyas)", baseQuantity: 1, unit: "pc", category: "Vegetable" },
      { name: "Siling Haba", baseQuantity: 3, unit: "pcs", category: "Vegetable" },
      { name: "Lemongrass (Tanglad)", baseQuantity: 1, unit: "stalk", category: "Vegetable" },
      { name: "Fish Sauce (Patis)", baseQuantity: 1, unit: "tbsp", category: "Pantry" }
    ],
    instructions: "Sauté garlic, onion, ginger, and lemongrass until fragrant. Add chicken pieces and brown lightly. Pour in coconut milk and bring to a gentle simmer. Add siling haba and fish sauce. Cook uncovered 25–30 min, turning chicken occasionally, until sauce thickens and chicken is cooked through.",
    nutritionPerServing: { calories: 420, protein: 32, carbs: 7, fat: 29, fiber: 1, sodium: 470 },
    equipment: ['pan'],
    effort: 'low',
    activeTime: 18,
    mealBalance: { protein: true, vegetables: false, carb: false },
    tags: ['minimal-cleanup', 'batch-friendly', 'freezer-friendly']
  },
  // ─── Low-effort starter set (D-061) ───────────────────────────────────────
  // Added so the cooking-method filters have honest content. Every recipe here
  // is written FOR the appliance it declares — the instructions say how it is
  // cooked in that appliance, not "you could also use a rice cooker". One
  // appliance each, few ingredients, most of the clock unattended.
  {
    id: 27,
    name: "Rice Cooker Chicken & Rice",
    category: "Main Dish",
    baseServings: 4,
    currentServings: 4,
    basePrepTime: 10,
    baseCookTime: 35,
    fridgeLife: 3,
    freezerLife: 60,
    storageNotes: "Portion with the rice. Reheat with a splash of water so the rice loosens.",
    baseIngredients: [
      { name: "Chicken Thigh", baseQuantity: 500, unit: "g", category: "Protein" },
      { name: "White Rice (Bigas)", baseQuantity: 300, unit: "g", category: "Grain" },
      { name: "Water", baseQuantity: 450, unit: "ml", category: "Pantry" },
      { name: "Soy Sauce (Toyo)", baseQuantity: 60, unit: "ml", category: "Pantry" },
      { name: "Garlic (Bawang)", baseQuantity: 6, unit: "cloves", category: "Vegetable" },
      { name: "Ginger (Luya)", baseQuantity: 20, unit: "g", category: "Vegetable" },
      { name: "Sesame Oil", baseQuantity: 1, unit: "tbsp", category: "Pantry" },
      { name: "Pechay", baseQuantity: 200, unit: "g", category: "Vegetable" },
      { name: "Green Onion (Sibuyas Dahon)", baseQuantity: 2, unit: "stalks", category: "Vegetable" }
    ],
    instructions: "Rinse the rice and put it straight into the rice cooker pot with the water, soy sauce, crushed garlic, sliced ginger and sesame oil. Stir once. Lay the chicken thigh pieces on top of the rice — do not stir them in. Close the rice cooker and press Cook. Leave it alone. When it switches to Keep Warm, open it, lay the pechay over the top, close it again and leave 5 min on Keep Warm to wilt. Stir everything together, breaking the chicken up, and top with green onion.",
    nutritionPerServing: { calories: 520, protein: 30, carbs: 60, fat: 17, fiber: 2, sodium: 780 },
    equipment: ['rice-cooker'],
    effort: 'low',
    activeTime: 10,
    mealBalance: { protein: true, vegetables: true, carb: true },
    tags: ['minimal-cleanup', 'batch-friendly']
  },
  {
    id: 28,
    name: "Rice Cooker Chicken Mushroom Rice",
    category: "Main Dish",
    baseServings: 4,
    currentServings: 4,
    basePrepTime: 8,
    baseCookTime: 35,
    fridgeLife: 3,
    freezerLife: 60,
    storageNotes: "Keeps well. The mushrooms season the rice more strongly by day two.",
    baseIngredients: [
      { name: "Chicken Thigh", baseQuantity: 450, unit: "g", category: "Protein" },
      { name: "Mushroom", baseQuantity: 200, unit: "g", category: "Vegetable" },
      { name: "White Rice (Bigas)", baseQuantity: 300, unit: "g", category: "Grain" },
      { name: "Water", baseQuantity: 450, unit: "ml", category: "Pantry" },
      { name: "Soy Sauce (Toyo)", baseQuantity: 50, unit: "ml", category: "Pantry" },
      { name: "Garlic (Bawang)", baseQuantity: 5, unit: "cloves", category: "Vegetable" },
      { name: "Sesame Oil", baseQuantity: 1, unit: "tbsp", category: "Pantry" },
      { name: "Green Onion (Sibuyas Dahon)", baseQuantity: 2, unit: "stalks", category: "Vegetable" }
    ],
    instructions: "Rinse the rice into the rice cooker pot. Add the water, soy sauce, minced garlic and sesame oil. Scatter the sliced mushrooms over the rice, then lay the chicken thigh pieces on top. Close the rice cooker and press Cook — no stirring, no watching. When it switches to Keep Warm, leave it 10 min before opening so the chicken finishes in the residual heat. Stir through and top with green onion.",
    nutritionPerServing: { calories: 500, protein: 28, carbs: 58, fat: 16, fiber: 2, sodium: 700 },
    equipment: ['rice-cooker'],
    effort: 'very-low',
    activeTime: 8,
    mealBalance: { protein: true, vegetables: true, carb: true },
    tags: ['minimal-cleanup', 'batch-friendly']
  },
  {
    id: 29,
    name: "Rice Cooker Chicken with Steamed Vegetables",
    category: "Main Dish",
    baseServings: 4,
    currentServings: 4,
    basePrepTime: 12,
    baseCookTime: 35,
    fridgeLife: 3,
    freezerLife: 0,
    storageNotes: "Best within two days — steamed vegetables soften in the fridge.",
    baseIngredients: [
      { name: "Chicken Breast", baseQuantity: 500, unit: "g", category: "Protein" },
      { name: "White Rice (Bigas)", baseQuantity: 300, unit: "g", category: "Grain" },
      { name: "Water", baseQuantity: 450, unit: "ml", category: "Pantry" },
      { name: "Broccoli", baseQuantity: 250, unit: "g", category: "Vegetable" },
      { name: "Carrot (Karot)", baseQuantity: 150, unit: "g", category: "Vegetable" },
      { name: "Soy Sauce (Toyo)", baseQuantity: 40, unit: "ml", category: "Pantry" },
      { name: "Ginger (Luya)", baseQuantity: 15, unit: "g", category: "Vegetable" },
      { name: "Sesame Oil", baseQuantity: 1, unit: "tbsp", category: "Pantry" }
    ],
    instructions: "Rinse the rice and add it with the water to the rice cooker pot. Slice the chicken breast into strips and toss with the soy sauce, grated ginger and sesame oil. Lay the chicken in the rice cooker's steamer basket with the broccoli florets and sliced carrot around it. Set the basket over the rice, close the lid and press Cook. Rice below and chicken and vegetables above finish together — when the cooker switches to Keep Warm, everything is done. Lift the basket out, fluff the rice, and serve the chicken and vegetables over it.",
    nutritionPerServing: { calories: 470, protein: 36, carbs: 60, fat: 8, fiber: 4, sodium: 560 },
    equipment: ['rice-cooker-steamer'],
    effort: 'low',
    activeTime: 12,
    mealBalance: { protein: true, vegetables: true, carb: true },
    tags: ['minimal-cleanup', 'cook-fresh']
  },
  {
    id: 30,
    name: "Rice Cooker Longganisa & Pechay Rice",
    category: "Breakfast",
    baseServings: 4,
    currentServings: 4,
    basePrepTime: 5,
    baseCookTime: 35,
    fridgeLife: 3,
    freezerLife: 30,
    storageNotes: "Portion with the rice. The sausage fat keeps the rice from drying out.",
    baseIngredients: [
      { name: "Longganisa", baseQuantity: 8, unit: "pcs", category: "Protein" },
      { name: "White Rice (Bigas)", baseQuantity: 300, unit: "g", category: "Grain" },
      { name: "Water", baseQuantity: 450, unit: "ml", category: "Pantry" },
      { name: "Pechay", baseQuantity: 250, unit: "g", category: "Vegetable" },
      { name: "Garlic (Bawang)", baseQuantity: 4, unit: "cloves", category: "Vegetable" }
    ],
    instructions: "Rinse the rice into the rice cooker pot, add the water and the crushed garlic. Prick the longganisa a few times and lay them straight on top of the rice. Close the rice cooker and press Cook — the sausages steam through and their fat drips down into the rice. When the cooker switches to Keep Warm, put the pechay in the steamer basket, set it over the rice, close the lid and leave 5 min: the residual steam wilts the greens without turning them grey. Serve the longganisa and pechay over the rice.",
    nutritionPerServing: { calories: 610, protein: 22, carbs: 60, fat: 30, fiber: 3, sodium: 900 },
    equipment: ['rice-cooker-steamer'],
    effort: 'very-low',
    activeTime: 6,
    mealBalance: { protein: true, vegetables: true, carb: true },
    tags: ['minimal-cleanup', 'shortcut']
  },
  {
    id: 31,
    name: "Oven Garlic-Soy Chicken Breast",
    category: "Main Dish",
    baseServings: 4,
    currentServings: 4,
    basePrepTime: 10,
    baseCookTime: 25,
    fridgeLife: 4,
    freezerLife: 60,
    storageNotes: "Slice only what you are eating — whole pieces stay juicier in the fridge.",
    baseIngredients: [
      { name: "Chicken Breast", baseQuantity: 700, unit: "g", category: "Protein" },
      { name: "Soy Sauce (Toyo)", baseQuantity: 60, unit: "ml", category: "Pantry" },
      { name: "Garlic (Bawang)", baseQuantity: 8, unit: "cloves", category: "Vegetable" },
      { name: "Cooking Oil", baseQuantity: 2, unit: "tbsp", category: "Pantry" },
      { name: "Black Pepper", baseQuantity: 1, unit: "tsp", category: "Pantry" },
      { name: "Calamansi", baseQuantity: 3, unit: "pcs", category: "Fruit" }
    ],
    instructions: "Heat the oven to 200°C. Line one baking tray with parchment. Mix the soy sauce, crushed garlic, oil, pepper and calamansi juice directly on the tray, then turn the chicken breasts in it until coated — no bowl to wash. Spread them out in a single layer. Bake 22–25 min until cooked through, turning once at the halfway point. Rest 5 min before slicing.",
    nutritionPerServing: { calories: 260, protein: 40, carbs: 3, fat: 9, fiber: 0, sodium: 820 },
    equipment: ['oven'],
    effort: 'low',
    activeTime: 10,
    mealBalance: { protein: true, vegetables: false, carb: false },
    tags: ['minimal-cleanup', 'batch-friendly', 'freezer-friendly']
  },
  {
    id: 32,
    name: "Honey-Garlic Oven Chicken",
    category: "Main Dish",
    baseServings: 4,
    currentServings: 4,
    basePrepTime: 10,
    baseCookTime: 40,
    fridgeLife: 4,
    freezerLife: 60,
    storageNotes: "Spoon the tray juices over the portions before storing.",
    baseIngredients: [
      { name: "Chicken Leg", baseQuantity: 900, unit: "g", category: "Protein" },
      { name: "Honey", baseQuantity: 60, unit: "g", category: "Pantry" },
      { name: "Soy Sauce (Toyo)", baseQuantity: 50, unit: "ml", category: "Pantry" },
      { name: "Garlic (Bawang)", baseQuantity: 8, unit: "cloves", category: "Vegetable" },
      { name: "Calamansi", baseQuantity: 4, unit: "pcs", category: "Fruit" },
      { name: "Black Pepper", baseQuantity: 1, unit: "tsp", category: "Pantry" }
    ],
    instructions: "Heat the oven to 190°C. Stir the honey, soy sauce, crushed garlic, calamansi juice and pepper together on a parchment-lined baking tray. Turn the chicken legs in the mixture, then arrange them skin-side up in one layer. Bake 40 min, spooning the tray juices back over the chicken once at around 25 min, until the skin is glazed and dark and the juices run clear.",
    nutritionPerServing: { calories: 380, protein: 32, carbs: 14, fat: 21, fiber: 0, sodium: 720 },
    equipment: ['oven'],
    effort: 'low',
    activeTime: 10,
    mealBalance: { protein: true, vegetables: false, carb: false },
    tags: ['minimal-cleanup', 'batch-friendly']
  },
  {
    id: 33,
    name: "Sheet-Pan Chicken & Vegetables",
    category: "Main Dish",
    baseServings: 4,
    currentServings: 4,
    basePrepTime: 15,
    baseCookTime: 40,
    fridgeLife: 4,
    freezerLife: 30,
    storageNotes: "A complete meal in one container. Reheats well in the oven or microwave.",
    baseIngredients: [
      { name: "Chicken Thigh", baseQuantity: 700, unit: "g", category: "Protein" },
      { name: "Potato (Patatas)", baseQuantity: 400, unit: "g", category: "Vegetable" },
      { name: "Carrot (Karot)", baseQuantity: 250, unit: "g", category: "Vegetable" },
      { name: "Red Bell Pepper", baseQuantity: 2, unit: "pcs", category: "Vegetable" },
      { name: "Onion (Sibuyas)", baseQuantity: 1, unit: "pcs", category: "Vegetable" },
      { name: "Cooking Oil", baseQuantity: 3, unit: "tbsp", category: "Pantry" },
      { name: "Garlic Powder", baseQuantity: 2, unit: "tsp", category: "Pantry" },
      { name: "Paprika", baseQuantity: 1, unit: "tsp", category: "Pantry" },
      { name: "Salt", baseQuantity: 1, unit: "tsp", category: "Pantry" },
      { name: "Black Pepper", baseQuantity: 1, unit: "tsp", category: "Pantry" }
    ],
    instructions: "Heat the oven to 200°C. Cut the potato and carrot into 2cm chunks and the bell pepper and onion into wedges. Pile everything — chicken and vegetables — onto one parchment-lined baking tray, pour over the oil and scatter the garlic powder, paprika, salt and pepper, then toss with your hands on the tray. Spread into a single layer with the chicken skin-side up. Bake 40 min without touching it. The potatoes are the carb, so nothing else needs cooking.",
    nutritionPerServing: { calories: 520, protein: 33, carbs: 32, fat: 27, fiber: 5, sodium: 560 },
    equipment: ['oven'],
    effort: 'low',
    activeTime: 15,
    mealBalance: { protein: true, vegetables: true, carb: true },
    tags: ['minimal-cleanup', 'batch-friendly']
  },
  {
    id: 34,
    name: "Oven-Roast Liempo",
    category: "Main Dish",
    baseServings: 4,
    currentServings: 4,
    basePrepTime: 10,
    baseCookTime: 75,
    fridgeLife: 4,
    freezerLife: 60,
    storageNotes: "Slice cold, then reheat slices in the oven to bring the crackling back.",
    baseIngredients: [
      { name: "Pork Belly (Liempo)", baseQuantity: 800, unit: "g", category: "Protein" },
      { name: "Salt", baseQuantity: 2, unit: "tsp", category: "Pantry" },
      { name: "Garlic Powder", baseQuantity: 2, unit: "tsp", category: "Pantry" },
      { name: "Black Pepper", baseQuantity: 1, unit: "tsp", category: "Pantry" },
      { name: "Calamansi", baseQuantity: 3, unit: "pcs", category: "Fruit" }
    ],
    instructions: "Pat the pork belly completely dry — dry skin is the whole trick. Rub the meat side with garlic powder, pepper and calamansi juice, and rub salt into the skin. Lay it skin-side up on a parchment-lined baking tray. Roast at 180°C for 60 min, then turn the oven up to 220°C for a final 15 min until the skin blisters and crackles. Rest 10 min before slicing. Almost all of the 75 minutes is the oven working on its own.",
    nutritionPerServing: { calories: 640, protein: 26, carbs: 1, fat: 59, fiber: 0, sodium: 720 },
    equipment: ['oven'],
    effort: 'low',
    activeTime: 12,
    mealBalance: { protein: true, vegetables: false, carb: false },
    tags: ['batch-friendly', 'freezer-friendly']
  },
  {
    id: 35,
    name: "Instant Pot Chicken Adobo",
    category: "Main Dish",
    baseServings: 4,
    currentServings: 4,
    basePrepTime: 8,
    baseCookTime: 30,
    fridgeLife: 5,
    freezerLife: 90,
    storageNotes: "Better on day two. Store submerged in its sauce.",
    baseIngredients: [
      { name: "Chicken Thigh", baseQuantity: 800, unit: "g", category: "Protein" },
      { name: "Soy Sauce (Toyo)", baseQuantity: 80, unit: "ml", category: "Pantry" },
      { name: "Vinegar (Suka)", baseQuantity: 60, unit: "ml", category: "Pantry" },
      { name: "Water", baseQuantity: 100, unit: "ml", category: "Pantry" },
      { name: "Garlic (Bawang)", baseQuantity: 8, unit: "cloves", category: "Vegetable" },
      { name: "Bay Leaves", baseQuantity: 3, unit: "pcs", category: "Pantry" },
      { name: "Black Pepper", baseQuantity: 1, unit: "tsp", category: "Pantry" }
    ],
    instructions: "Put the chicken, soy sauce, vinegar, water, crushed garlic, bay leaves and pepper into the Instant Pot. No browning, no marinating. Lock the lid, set the valve to Sealing, and Pressure Cook on High for 12 min. Let it release naturally for 10 min, then vent the rest. That is the whole recipe. If you want a thicker sauce, switch to Sauté and let it bubble 5 min with the lid off.",
    nutritionPerServing: { calories: 300, protein: 29, carbs: 4, fat: 18, fiber: 0, sodium: 850 },
    equipment: ['instant-pot'],
    effort: 'very-low',
    activeTime: 8,
    mealBalance: { protein: true, vegetables: false, carb: false },
    tags: ['minimal-cleanup', 'batch-friendly', 'freezer-friendly']
  },
  {
    id: 36,
    name: "Instant Pot Shredded Chicken",
    category: "Main Dish",
    baseServings: 6,
    currentServings: 6,
    basePrepTime: 5,
    baseCookTime: 20,
    fridgeLife: 4,
    freezerLife: 90,
    storageNotes: "The meal-prep base. Freeze in meal-sized bags with a little of the broth.",
    baseIngredients: [
      { name: "Chicken Breast", baseQuantity: 1000, unit: "g", category: "Protein" },
      { name: "Chicken Broth / Stock", baseQuantity: 250, unit: "ml", category: "Pantry" },
      { name: "Garlic (Bawang)", baseQuantity: 4, unit: "cloves", category: "Vegetable" },
      { name: "Salt", baseQuantity: 1, unit: "tsp", category: "Pantry" },
      { name: "Black Pepper", baseQuantity: 1, unit: "tsp", category: "Pantry" }
    ],
    instructions: "Put the chicken breasts, broth, crushed garlic, salt and pepper into the Instant Pot. Lock the lid, valve to Sealing, Pressure Cook on High for 10 min, then quick release. Shred the chicken with two forks straight in the pot so it soaks the broth back up. One pot, one wash, and enough cooked protein for several meals — use it in rice bowls, wraps, or with any sauce you like.",
    nutritionPerServing: { calories: 180, protein: 34, carbs: 1, fat: 4, fiber: 0, sodium: 420 },
    equipment: ['instant-pot'],
    effort: 'very-low',
    activeTime: 8,
    mealBalance: { protein: true, vegetables: false, carb: false },
    tags: ['minimal-cleanup', 'batch-friendly', 'freezer-friendly', 'shortcut']
  },
  {
    id: 37,
    name: "Pressure Cooker Nilagang Baka",
    category: "Main Dish",
    baseServings: 4,
    currentServings: 4,
    basePrepTime: 12,
    baseCookTime: 50,
    fridgeLife: 4,
    freezerLife: 90,
    storageNotes: "Freeze the beef and broth together; add fresh cabbage when reheating.",
    baseIngredients: [
      { name: "Beef Brisket", baseQuantity: 700, unit: "g", category: "Protein" },
      { name: "Potato (Patatas)", baseQuantity: 400, unit: "g", category: "Vegetable" },
      { name: "Carrot (Karot)", baseQuantity: 200, unit: "g", category: "Vegetable" },
      { name: "Cabbage (Repolyo)", baseQuantity: 300, unit: "g", category: "Vegetable" },
      { name: "Onion (Sibuyas)", baseQuantity: 1, unit: "pcs", category: "Vegetable" },
      { name: "Peppercorn", baseQuantity: 1, unit: "tsp", category: "Pantry" },
      { name: "Fish Sauce (Patis)", baseQuantity: 30, unit: "ml", category: "Pantry" },
      { name: "Water", baseQuantity: 1200, unit: "ml", category: "Pantry" }
    ],
    instructions: "Put the beef, quartered onion, peppercorns and water into the pressure cooker. Lock the lid, bring it to full pressure over high heat, then turn the heat down to keep it just hissing and cook 35 min — what would be two and a half hours in an open pot. Release the pressure and open the lid. Add the potato and carrot and simmer uncovered 8 min, then the cabbage for a final 2 min. Season with fish sauce. The potatoes make it a complete meal on their own.",
    nutritionPerServing: { calories: 480, protein: 34, carbs: 28, fat: 25, fiber: 5, sodium: 700 },
    equipment: ['pressure-cooker'],
    effort: 'low',
    activeTime: 15,
    mealBalance: { protein: true, vegetables: true, carb: true },
    tags: ['batch-friendly', 'freezer-friendly']
  },
  {
    id: 38,
    name: "Lechon Manok Rice Bowl",
    category: "Main Dish",
    baseServings: 4,
    currentServings: 4,
    basePrepTime: 12,
    baseCookTime: 0,
    fridgeLife: 3,
    freezerLife: 30,
    storageNotes: "Store the chicken and the fresh vegetables separately so nothing goes soggy.",
    baseIngredients: [
      { name: "Lechon Manok (Ready-Roasted)", baseQuantity: 800, unit: "g", category: "Protein" },
      { name: "White Rice (Bigas)", baseQuantity: 4, unit: "cups cooked", category: "Grain" },
      { name: "Cucumber", baseQuantity: 2, unit: "pcs", category: "Vegetable" },
      { name: "Tomato (Kamatis)", baseQuantity: 2, unit: "pcs", category: "Vegetable" },
      { name: "Calamansi", baseQuantity: 4, unit: "pcs", category: "Fruit" },
      { name: "Soy Sauce (Toyo)", baseQuantity: 30, unit: "ml", category: "Pantry" }
    ],
    instructions: "Nothing is cooked here — this is assembly from a ready-roasted chicken and rice you already have. Pull the meat off the lechon manok in strips and discard the bones. Slice the cucumber and tomato. Build each bowl with rice at the bottom, chicken on one side, cucumber and tomato on the other. Mix the calamansi juice with the soy sauce and spoon it over. Two chickens is the real trick: eat one tonight, shred the other into portions for the freezer.",
    nutritionPerServing: { calories: 550, protein: 38, carbs: 52, fat: 20, fiber: 3, sodium: 780 },
    equipment: ['no-cook'],
    effort: 'assembly',
    activeTime: 12,
    mealBalance: { protein: true, vegetables: true, carb: true },
    tags: ['shortcut', 'minimal-cleanup', 'freezer-friendly']
  },
  {
    id: 39,
    name: "Tuna Vegetable Rice Bowl",
    category: "Main Dish",
    baseServings: 2,
    currentServings: 2,
    basePrepTime: 8,
    baseCookTime: 0,
    fridgeLife: 2,
    freezerLife: 0,
    storageNotes: "Dress it only when you are about to eat, or the vegetables weep.",
    baseIngredients: [
      { name: "Tuna (Canned)", baseQuantity: 2, unit: "cans", category: "Protein" },
      { name: "White Rice (Bigas)", baseQuantity: 2, unit: "cups cooked", category: "Grain" },
      { name: "Cucumber", baseQuantity: 1, unit: "pcs", category: "Vegetable" },
      { name: "Tomato (Kamatis)", baseQuantity: 2, unit: "pcs", category: "Vegetable" },
      { name: "Lettuce", baseQuantity: 100, unit: "g", category: "Vegetable" },
      { name: "Mayonnaise", baseQuantity: 30, unit: "g", category: "Pantry" },
      { name: "Calamansi", baseQuantity: 2, unit: "pcs", category: "Fruit" },
      { name: "Black Pepper", baseQuantity: 1, unit: "tsp", category: "Pantry" }
    ],
    instructions: "No heat needed. Drain the canned tuna and stir it with the mayonnaise, calamansi juice and pepper. Dice the cucumber and tomato and tear the lettuce. Put rice in each bowl, spoon the tuna over one half and pile the vegetables on the other. Done in the time it takes the kettle to go — the only washing up is a fork and a can opener.",
    nutritionPerServing: { calories: 480, protein: 28, carbs: 50, fat: 17, fiber: 3, sodium: 620 },
    equipment: ['no-cook'],
    effort: 'assembly',
    activeTime: 8,
    mealBalance: { protein: true, vegetables: true, carb: true },
    tags: ['shortcut', 'minimal-cleanup', 'cook-fresh']
  },
  {
    id: 40,
    name: "Overnight Oats with Banana & Peanut Butter",
    category: "Breakfast",
    baseServings: 2,
    currentServings: 2,
    basePrepTime: 5,
    baseCookTime: 0,
    fridgeLife: 3,
    freezerLife: 0,
    storageNotes: "Make both jars at once. They are ready from the next morning onwards.",
    baseIngredients: [
      { name: "Rolled Oats", baseQuantity: 100, unit: "g", category: "Grain" },
      { name: "Milk (Gatas)", baseQuantity: 300, unit: "ml", category: "Dairy" },
      { name: "Peanut Butter", baseQuantity: 40, unit: "g", category: "Pantry" },
      { name: "Banana (Saging)", baseQuantity: 2, unit: "pcs", category: "Fruit" },
      { name: "Honey", baseQuantity: 20, unit: "g", category: "Pantry" },
      { name: "Chia Seeds", baseQuantity: 10, unit: "g", category: "Pantry" }
    ],
    instructions: "No cooking at all. Split the oats, milk, peanut butter, honey and chia seeds between two jars or containers and stir each one until the peanut butter is mixed through. Close them and leave in the fridge overnight — the oats soften on their own. In the morning, slice a banana over the top. Breakfast is already made before you are awake.",
    nutritionPerServing: { calories: 430, protein: 14, carbs: 58, fat: 16, fiber: 8, sodium: 120 },
    equipment: ['no-cook'],
    effort: 'assembly',
    activeTime: 5,
    mealBalance: { protein: false, vegetables: false, carb: true },
    tags: ['shortcut', 'minimal-cleanup', 'batch-friendly']
  }
];

// Utility functions for serving size calculations
function formatQuantity(quantity) {
  // A genuinely-unresolved ingredient (baseQuantity: null, e.g. a pasted range
  // like "1-1.5 lb chicken" — see TASK-058) reaches here as null/undefined/NaN.
  // Render it blank, the same convention the ingredient-review form already
  // uses for an unresolved amount, rather than crashing on .toFixed().
  if (quantity == null || !isFinite(quantity)) return '';
  if (quantity === Math.floor(quantity)) {
    return quantity.toString();
  }
  
  // Handle common fractions
  if (Math.abs(quantity - 0.25) < 0.01) return '1/4';
  if (Math.abs(quantity - 0.33) < 0.01) return '1/3';
  if (Math.abs(quantity - 0.5) < 0.01) return '1/2';
  if (Math.abs(quantity - 0.67) < 0.01) return '2/3';
  if (Math.abs(quantity - 0.75) < 0.01) return '3/4';
  
  // Round to 2 decimal places for other decimals
  return parseFloat(quantity.toFixed(2)).toString();
}

function calculateScaledQuantity(recipe, ingredient) {
  // Contract: null = genuinely unresolved (never fabricate an amount for it —
  // see TASK-058), 0 = a real zero, a number > 0 = a known quantity. Multiplying
  // null by scale would silently coerce "unknown" into a confident 0; every
  // caller (grocery aggregation, costing, nutrition, pantry depletion) must see
  // the unresolved state explicitly instead. A truly-missing (undefined) field
  // keeps its pre-existing legacy behavior (NaN) unchanged.
  if (ingredient.baseQuantity === null) return null;
  const scale = recipe.currentServings / recipe.baseServings;
  return ingredient.baseQuantity * scale;
}

function getStorageIndicatorClass(fridgeLife) {
  if (fridgeLife <= 3) return 'fresh';
  if (fridgeLife <= 7) return 'use-soon';
  return 'freeze-now';
}

// Initialize app
function openHelpModal() {
  var m = document.getElementById('help-modal');
  if (m) { hydrateIcons(); m.classList.remove('hidden'); }
}
function closeHelpModal() {
  var m = document.getElementById('help-modal');
  if (m) m.classList.add('hidden');
}
window.openHelpModal = openHelpModal;
window.closeHelpModal = closeHelpModal;

function initApp() {
  hydrateIcons(); // turn static data-icon placeholders into SVGs
  populateManualCookedProteinSelect(); // the protein vocabulary lives in code, not markup

  // First-run: show the How-to-Use guide once — but not when the Kitchen Setup Wizard
  // will also auto-open (pantryOnboardingDone absent = wizard fires = Help skips).
  try {
    if (!localStorage.getItem('mealPrepHelpSeen')) {
      localStorage.setItem('mealPrepHelpSeen', '1');
      if (localStorage.getItem('pantryOnboardingDone')) {
        setTimeout(openHelpModal, 600);
      }
    }
  } catch (e) { /* ignore storage errors */ }

  // The Firebase SDK loads asynchronously, so the shell paints without waiting for
  // it. Whichever outcome arrives (SDK ready or SDK unavailable) runs the same
  // household boot that the synchronous SDK used to run at this point.
  if (window.firebase?.onAuthStateChanged) startFirebaseHousehold();
  else if (window.mealPrepFirebaseUnavailable) startLocalHousehold();
  else {
    window.addEventListener('mealprep-firebase-ready', startFirebaseHousehold, { once: true });
    window.addEventListener('mealprep-firebase-unavailable', startLocalHousehold, { once: true });
  }

  initWeekTemplateButton();

  // Attach ingredient autocomplete to pantry input
  var pantryInput = document.getElementById('pantry-input');
  if (pantryInput) attachIngredientAutocomplete(pantryInput);

  // ...and to the custom grocery-item modal, filling its unit/category on pick.
  var customItemInput = document.getElementById('custom-item-name');
  if (customItemInput) attachIngredientAutocomplete(customItemInput, function(data) {
    var unitEl = document.getElementById('custom-item-unit');
    var catEl = document.getElementById('custom-item-category');
    if (unitEl && data.unit) unitEl.value = data.unit;
    if (catEl && data.cat) {
      for (var o of catEl.options) { if (o.value === data.cat) { o.selected = true; break; } }
    }
  });

  // Setup event listeners
  setupEventListeners();
  
  // Set up authentication form handlers
  setupAuthFormHandlers();
  
  // Set up online/offline listeners
  setupOnlineOfflineListeners();
  
  // Setup modal event listeners
  setupModalEventListeners();
  
  // Setup auto-save (save every 30 seconds if there are changes)
  setInterval(autosaveChangedHousehold, 30000);
  startFreshnessClock();
}

// Household boot. Exactly one of the two paths below runs per page load. Their
// bodies are the auth callback and no-SDK branch that initApp() ran before
// TASK-121: device storage, the sign-in union and the offline fallback are
// unchanged. Nothing may write the device copy before one of them has run,
// because AppState still holds empty defaults until then (see saveToLocalStorage).
let householdBooted = false;

// F3: every account change starts a new auth session. Confirmations opened under the
// previous account are dismissed, and async mutation callbacks bound with
// bindHouseholdSession() stop once the session has changed.
let authSession = 0;
let authSessionUid;
function beginAuthSession(uid) {
  if (authSessionUid === uid) return;
  authSessionUid = uid;
  authSession++;
  document.querySelectorAll('.confirm-overlay').forEach(overlay => overlay.remove());
}

function bindHouseholdSession() {
  const session = authSession;
  return () => session === authSession;
}

function startFirebaseHousehold() {
  if (householdBooted) return;
  try {
    window.firebase.onAuthStateChanged(window.firebase.auth, (user) => {
      householdBooted = true;
      beginAuthSession(user?.uid || null);
      AppState.currentUser = user;
      updateAuthUI();

      if (user) {
        // User is signed in. Reset the write guard until THIS account's cloud doc is
        // loaded, so we never write before we've read (and never write this account's
        // data into a different account's doc).
        AppState.cloudReady = false;
        loadUserData();
        setupRealtimeListeners();
      } else {
        // User is signed out
        loadFromLocalStorage();
        ensureStarterRecipes(); // R2: first-run starter content (respects an existing empty local record)
        seedPantryIfEmpty();
        seedNewDefaultHacks();
        snapshotIdBaseline(); _idBaselineFromBoot = true; // the first deletion signed out is recorded too
        renderHouseholdViews();
        restorePrepModeSession();
        maybeNotifyAttention(); // app-open attention alert (opt-in; silent otherwise)
        initWeekTemplateButton();
      }
    });
  } catch (error) {
    // Before TASK-121 a throwing SDK left window.firebase unusable and the app ran
    // on local storage only. Keep that outcome.
    reportError(error, 'Firebase auth initialization');
    startLocalHousehold();
  }
}

function startLocalHousehold() {
  if (householdBooted) return;
  householdBooted = true;
  // Firebase not available, use local storage only
  const hasLoadedData = loadFromLocalStorage();

  // If no saved data, use defaults
  if (!hasLoadedData) {
    AppState.recipes = cloneSeedRecipes(); // own objects, not the seed's (D-064)
    AppState.customIngredients = [...defaultStorageData];
    AppState.customHacks = [...defaultCookingHacks];
    // Save the default data
    saveToLocalStorage();
  }

  seedPantryIfEmpty();
  seedNewDefaultHacks();
  // After seeding: the first deletion on this device is recorded too (no sync has set a baseline).
  snapshotIdBaseline(); _idBaselineFromBoot = true;

  renderHouseholdViews();
  restorePrepModeSession();
  maybeNotifyAttention(); // app-open attention alert (opt-in; silent otherwise)
}

// Event listeners
function setupEventListeners() {
  // Tab navigation
  document.querySelectorAll('.tab-btn').forEach(btn => {
    btn.addEventListener('click', (e) => {
      const tabId = e.currentTarget.dataset.tab;
      if (!tabId) return; // e.g. the "More" toggle button has no data-tab
      showTab(tabId);
    });
  });

  // "More" overflow menu (Price Book, Cooking Hacks)
  const moreBtn = document.querySelector('.tab-more-btn');
  const moreMenu = document.querySelector('.tab-more-menu');
  if (moreBtn && moreMenu) {
    // iOS Safari clips a position:fixed element when an ancestor uses -webkit-overflow-scrolling:touch.
    // The mobile .tab-nav is overflow-x:auto, so this dropdown rendered invisibly on iPhone (fine on
    // Android). Reparent it to <body> so the fixed positioning escapes the scroll container.
    document.body.appendChild(moreMenu);
    moreBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      const nowHidden = moreMenu.classList.toggle('hidden');
      moreBtn.setAttribute('aria-expanded', String(!nowHidden));
      if (!nowHidden) {
        // Position as a fixed dropdown so the nav's overflow can't clip it.
        const r = moreBtn.getBoundingClientRect();
        moreMenu.style.top = (r.bottom + 4) + 'px';
        moreMenu.style.right = (window.innerWidth - r.right) + 'px';
      }
    });
    document.addEventListener('click', (e) => {
      if (!moreMenu.contains(e.target) && e.target !== moreBtn) {
        moreMenu.classList.add('hidden');
        moreBtn.setAttribute('aria-expanded', 'false');
      }
    });
  }
  
  // Accessibility: give icon-only "×" close buttons a screen-reader label
  document.querySelectorAll('.modal-close').forEach(b => {
    if (!b.getAttribute('aria-label')) b.setAttribute('aria-label', 'Close');
  });

  // Recipe management
  document.getElementById('add-recipe-btn').addEventListener('click', openAddRecipeModal);
  document.getElementById('recipe-form').addEventListener('submit', saveRecipe);
  document.getElementById('cancel-btn').addEventListener('click', closeRecipeModal);
  document.querySelector('#recipe-modal .modal-close').addEventListener('click', closeRecipeModal);
  document.getElementById('add-ingredient-btn').addEventListener('click', addIngredientField);
  
  // Storage guide search and filter
  document.getElementById('storage-search').addEventListener('input', filterStorageGuide);
  document.getElementById('storage-category-filter').addEventListener('change', filterStorageGuide);
  
  // Cooking hacks filter
  document.getElementById('hack-category-filter').addEventListener('change', filterCookingHacks);
  
  // Nutrition tab
  document.getElementById('set-nutrition-goals').addEventListener('click', openNutritionGoalsModal);
  document.getElementById('nutrition-goals-form').addEventListener('submit', saveNutritionGoals);
  document.getElementById('cancel-goals-btn').addEventListener('click', closeNutritionGoalsModal);
  document.getElementById('filter-recipes-nutrition').addEventListener('click', filterRecipesByNutrition);
  
  // Storage guide CRUD
  document.getElementById('add-ingredient-storage').addEventListener('click', openAddIngredientModal);
  document.getElementById('import-from-recipes').addEventListener('click', importIngredientsFromRecipes);
  document.getElementById('ingredient-form').addEventListener('submit', saveIngredient);
  document.getElementById('cancel-ingredient-btn').addEventListener('click', closeIngredientModal);
  
  // Cooking hacks CRUD
  document.getElementById('add-cooking-hack').addEventListener('click', openAddHackModal);
  document.getElementById('hack-form').addEventListener('submit', saveHack);
  document.getElementById('cancel-hack-btn').addEventListener('click', closeHackModal);

  // Flavor Library
  initFlavorFilters();
  document.getElementById('add-flavor-btn').addEventListener('click', openAddFlavorModal);
  document.getElementById('flavor-form').addEventListener('submit', saveFlavor);
  document.getElementById('cancel-flavor-btn').addEventListener('click', closeFlavorModal);
  document.getElementById('flavor-search').addEventListener('input', filterFlavors);
  document.getElementById('flavor-style-filter').addEventListener('change', filterFlavors);
  document.getElementById('flavor-protein-filter').addEventListener('change', filterFlavors);
  
  // Modal close handlers
  document.getElementById('nutrition-goals-modal').addEventListener('click', (e) => {
    if (e.target.id === 'nutrition-goals-modal') closeNutritionGoalsModal();
  });
  document.getElementById('ingredient-modal').addEventListener('click', (e) => {
    if (e.target.id === 'ingredient-modal') closeIngredientModal();
  });
  document.getElementById('hack-modal').addEventListener('click', (e) => {
    if (e.target.id === 'hack-modal') closeHackModal();
  });
  document.getElementById('flavor-modal').addEventListener('click', (e) => {
    if (e.target.id === 'flavor-modal') closeFlavorModal();
  });
  
  // Additional modal close buttons
  document.querySelectorAll('.modal-close').forEach(btn => {
    btn.addEventListener('click', (e) => {
      const modal = e.target.closest('.modal');
      if (modal) modal.classList.add('hidden');
    });
  });
  
  // Search and filter
  document.getElementById('recipe-search').addEventListener('input', filterRecipes);
  var pantrySearchEl = document.getElementById('pantry-search');
  if (pantrySearchEl) pantrySearchEl.addEventListener('input', renderPantry);
  document.getElementById('category-filter').addEventListener('change', filterRecipes);
  document.getElementById('preptime-filter').addEventListener('change', filterRecipes);
  
  // Weekly planner
  document.getElementById('clear-week').addEventListener('click', clearWeeklyPlan);
  
  // Grocery list
  document.getElementById('clear-grocery').addEventListener('click', clearGroceryList);
  document.getElementById('add-custom-item').addEventListener('click', addCustomGroceryItem);

  // Pantry input: Enter key adds item
  document.getElementById('pantry-input').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') addToPantry();
  });
  
  // Custom item modal: Enter key submits, click outside closes
  document.getElementById('custom-item-modal').addEventListener('click', (e) => {
    if (e.target.id === 'custom-item-modal') closeCustomItemModal();
  });
  document.getElementById('custom-item-name').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') confirmCustomGroceryItem();
  });

  // Modal click outside to close
  document.getElementById('recipe-modal').addEventListener('click', (e) => {
    if (e.target.id === 'recipe-modal') {
      closeRecipeModal();
    }
  });
}

function setupModalEventListeners() {
  // Recipe search in modal
  document.getElementById('recipe-modal-search').addEventListener('input', renderRecipeSelectionGrid);
  
  // Recipe selection modal close
  document.getElementById('recipe-selection-modal').addEventListener('click', (e) => {
    if (e.target.id === 'recipe-selection-modal') {
      closeRecipeSelectionModal();
    }
  });
  
  // Modal close button
  document.querySelector('#recipe-selection-modal .modal-close').addEventListener('click', closeRecipeSelectionModal);
}

function closeRecipeSelectionModal() {
  document.getElementById('recipe-selection-modal').classList.add('hidden');
  AppState.selectedMealSlot = null;
}

// Paste the copied day's meals into a target day, then exit copy mode.
function pasteDayInto(day) {
  if (!AppState.dayToCopy) return;
  AppState.weeklyPlan[day] = JSON.parse(JSON.stringify(AppState.dayToCopy.plan));
  AppState.dayToCopy = null;
  renderWeeklyPlanner();
  updateWeeklyStats();
  generateGroceryList();
  saveData();
  showSuccessMessage('Meals pasted to ' + day + '!');
}

function cancelCopyDay() {
  AppState.dayToCopy = null;
  renderWeeklyPlanner();
}

// Tab management
function showTab(tabId) {
  window.scrollTo(0, 0);
  measuredLists.forEach(list => list.parentElement.classList.remove('rows-measured'));
  measuredLists.clear();
  var cookFamily = ['cook', 'planner', 'prep', 'recipes', 'flavors'].includes(tabId);
  document.getElementById('cook-navigation').classList.toggle('hidden', !cookFamily);
  // Update tab buttons
  document.querySelectorAll('.tab-btn').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.tab === tabId || (btn.closest('.tab-nav') && btn.dataset.tab === 'cook' && cookFamily));
  });

  // Reflect "More" section state + close its menu after navigating
  const moreBtn = document.querySelector('.tab-more-btn');
  const moreMenu = document.querySelector('.tab-more-menu');
  if (moreBtn) moreBtn.classList.toggle('active', ['nutrition', 'ingredients', 'hacks'].includes(tabId));
  if (moreMenu) {
    moreMenu.classList.add('hidden');
    if (moreBtn) moreBtn.setAttribute('aria-expanded', 'false');
  }

  // Update tab content
  document.querySelectorAll('.tab-content').forEach(content => {
    content.classList.toggle('active', content.id === tabId);
  });
  
  renderHouseholdTab(document.getElementById(tabId), true);
}

function renderHouseholdViews() {
  withHouseholdRender(() => {
    renderDashboard();
    const active = document.querySelector('.tab-content.active');
    // renderDashboard() already refreshes an active Cook tab in place.
    if (active?.id !== 'dashboard' && active?.id !== 'cook') renderHouseholdTab(active, false);
    refreshFreshnessAlerts();
  });
}

function renderHouseholdTab(tab, entering) {
  const tabId = tab?.id;
  if (tabId === 'cook') {
    if (entering) renderCookHub();
    else refreshActiveCookHub();
  } else if (tabId === 'dashboard') {
    renderDashboard();
  } else if (tabId === 'planner') {
    renderWeeklyPlanner();
    updateWeeklyStats();
  } else if (tabId === 'prep') {
    renderPrepTab();
  } else if (tabId === 'grocery') {
    if (entering && checkAndReplenishLowStock()) saveData();
    updateGrocerySummary();
    updateBudgetDisplay();
    if (entering) switchShopTab('list');
    else if (document.getElementById('shop-subtab-prices')?.classList.contains('active')) renderGroceryPricePanel();
    renderGroceryList();
  } else if (tabId === 'fridge') {
    renderCookedMeals();
    renderPreparedFlavors(); // keeps the Prepared Flavors mirror fresh on tab entry, same as 'flavors' below
    renderPantry();
    renderInventoryVerifiedStatus();
  } else if (tabId === 'storage') {
    renderStorageGuide();
  } else if (tabId === 'hacks') {
    renderCookingHacks();
  } else if (tabId === 'flavors') {
    renderFlavors();
    renderPreparedFlavors();
  } else if (tabId === 'nutrition') {
    updateNutritionGoalsDisplay();
    renderNutritionTab();
  } else if (tabId === 'ingredients') {
    renderIngredientsTab();
  } else if (tabId === 'recipes') {
    renderRecipes();
    renderGettingStarted();
  }
}

// Navigation is view state only; the existing collection renderers own all stock/actions.
function renderCookChoices(mode) {
  return '<div class="cook-choices" aria-label="How do you want to eat?">' +
    '<button class="cook-choice" aria-pressed="' + String(mode === 'instant') + '" onclick="openCookMode(\'instant\')"><strong>Instant Food</strong><span>No cook · assemble &amp; eat</span></button>' +
    '<button class="cook-choice" aria-pressed="' + String(mode === 'quick') + '" onclick="openCookMode(\'quick\')"><strong>Quick Cook</strong><span>Under 30 min total</span></button>' +
    '<button class="cook-choice" onclick="showTab(\'planner\')"><strong>Meal Prep</strong><span>Plan · shop · prep</span></button></div>';
}

function openCookMode(mode) {
  showTab('cook');
  renderCookHub(mode);
}

function renderCookHub(mode, refresh) {
  return withHouseholdRender(() => renderCookHubContent(mode, refresh));
}

function renderCookHubContent(mode, refresh) {
  mode = mode === 'instant' ? 'instant' : 'quick';
  var el = document.getElementById('cook');
  // A background refresh keeps the mounted search input, so its focus, caret and
  // query survive; only the result list and ready-food card are re-rendered.
  const search = el.querySelector('#cook-search');
  if (!refresh || !search || el.dataset.cookMode !== mode) {
    el.dataset.cookMode = mode;
    const title = mode === 'instant' ? 'Instant Food' : 'Quick Cook';
    el.innerHTML = '<div class="section-header"><h2>' + title + '</h2></div>' + renderCookChoices(mode) +
      (mode === 'instant' ? '<div class="cook-ready-food"></div><p>No-cook recipes may use already cooked components. Check ingredients before assembling.</p>' : '') +
      '<label class="cook-search-label" for="cook-search">Search recipes</label><input id="cook-search" class="form-control" type="search" placeholder="Search these recipes…" oninput="filterCookResults(this.value)"><div class="cook-recipe-list"></div>';
  }
  if (mode === 'instant') el.querySelector('.cook-ready-food').innerHTML = renderReadyFoodCard();
  var filtered = (AppState.recipes || []).filter(function(recipe) {
    if (mode === 'instant') return normalizeEffort(recipe.effort) === 'assembly' || recipeHasEquipment(recipe, ['no-cook']);
    if (mode === 'quick') return recipeTotalMinutes(recipe) > 0 && recipeTotalMinutes(recipe) < 30;
    return false;
  });
  var cookable = getCookableRecipes();
  var availability = new Map(cookable.map(function(pick) { return [String(pick.recipe.id), pick]; }));
  var rank = new Map(cookable.map(function(pick, index) { return [String(pick.recipe.id), index]; }));
  filtered.sort(function(a, b) {
    return (rank.get(String(a.id)) ?? cookable.length) - (rank.get(String(b.id)) ?? cookable.length);
  });
  var rows = filtered.map(function(recipe) {
    var pick = availability.get(String(recipe.id));
    var notes = [];
    if (pick) {
      if (pick.missing) notes.push('Missing ' + pick.missing + ' ingredient(s)');
      if ((pick.needsCheck || []).length) notes.push(cookCheckNote(pick.needsCheck));
      if ((pick.swaps || []).length) notes.push('Swap: ' + pick.swaps.map(function(swap) { return 'use ' + swap.use + ' for ' + swap.need; }).join('; '));
    }
    var note = notes.length ? notes.join(' · ') : pick ? 'Ingredients on hand' : 'Check ingredients';
    var id = escJAttr(String(recipe.id));
    return '<div class="cook-recipe-row"><button class="cook-recipe-details" onclick="openRecipeDetailsModal(\'' + id + '\')"><strong>' + escapeHtml(recipe.name) + '</strong><span>' + recipeTotalMinutes(recipe) + ' min total · ' + escapeHtml(note) + '</span></button>' +
      '<button class="btn btn--secondary btn--sm" onclick="markRecipeCooked(\'' + id + '\', this)">Cooked → Kitchen</button></div>';
  }).join('');
  el.querySelector('.cook-recipe-list').innerHTML = rows || '<p>No matching recipes yet. Add one in Recipes.</p>';
  filterCookResults(el.querySelector('#cook-search').value);
}

function refreshActiveCookHub() {
  var el = document.getElementById('cook');
  if (el.classList.contains('active')) renderCookHub(el.dataset.cookMode, true);
}

function filterCookResults(value) {
  var query = value.trim().toLowerCase();
  document.querySelectorAll('#cook .cook-recipe-row').forEach(function(row) {
    row.classList.toggle('hidden', !row.textContent.toLowerCase().includes(query));
  });
}

function openKitchenSection(section) {
  showTab('fridge');
  document.getElementById('fridge').dataset.kitchenView = section;
  document.querySelectorAll('.kitchen-navigation button').forEach(function(button) {
    button.setAttribute('aria-pressed', String(button.dataset.kitchenSection === section));
  });
  if (section !== 'ready') {
    document.getElementById('pantry-body').classList.remove('hidden');
    document.getElementById('pantry-toggle-icon').textContent = '▼';
  }
  window.scrollTo(0, 0);
}

function openInventoryLogging() {
  openKitchenSection('ingredients');
  document.getElementById('pantry-input').focus();
}

// Recipe management functions
function openAddRecipeModal() {
  setRecipeFormMode('manual');
  AppState.currentEditingRecipe = null;
  document.getElementById('modal-title').textContent = 'Add New Recipe';
  clearRecipeForm();
  renderRecipeMetaFields(null); // blank chips/selects for a brand-new recipe
  addIngredientField(); // Add one ingredient field by default
  document.getElementById('recipe-modal').classList.remove('hidden');
}

function parseNullableDayValue(value) {
  if (value == null || String(value).trim() === '') return null;
  var days = parseInt(value, 10);
  return isNaN(days) ? null : days;
}

function formatStorageLife(days) {
  if (days === null || days === undefined) return 'Unknown';
  return escapeHtml(String(days)) + ' day' + (days === 1 ? '' : 's');
}

function persistRecipe(recipe) {
  const index = AppState.recipes.findIndex(r => String(r.id) === String(recipe.id));
  if (index >= 0) AppState.recipes[index] = recipe;
  else AppState.recipes.push(recipe);

  renderRecipes();
  renderRecipeSelectionGrid();
  saveData();

  if (recipe.photo) savePhotoDoc(recipe.id, recipe.photo);
  else deletePhotoDoc(recipe.id);
}

function updateServingSize(recipeId, newServings) {
  const recipe = AppState.recipes.find(r => String(r.id) === String(recipeId));
  if (!recipe || newServings < 1) return;

  recipe.currentServings = newServings;
  renderRecipes();
  renderRecipeSelectionGrid();
  updateWeeklyStats();
  generateGroceryList();
  saveData();
}

function resetServingSize(recipeId) {
  const recipe = AppState.recipes.find(r => String(r.id) === String(recipeId));
  if (!recipe) return;

  recipe.currentServings = recipe.baseServings;
  renderRecipes();
  renderRecipeSelectionGrid();
  updateWeeklyStats();
  generateGroceryList();
  saveData();
}

function openEditRecipeModal(recipeId) {
  openRecipeModal(recipeId, 'edit');
}

function openRecipeDetailsModal(recipeId) {
  recipeDetailsReturnFocus = document.activeElement;
  openRecipeModal(recipeId, 'details');
}
window.openRecipeDetailsModal = openRecipeDetailsModal;

var recipeDetailsReturnFocus = null;

function openRecipeModal(recipeId, mode) {
  const recipe = AppState.recipes.find(r => String(r.id) === String(recipeId));
  if (!recipe) return;

  setRecipeFormMode(mode);
  
  if (mode === 'edit') AppState.currentEditingRecipe = recipeId;
  const modal = document.getElementById('recipe-modal');
  modal.setAttribute('role', 'dialog');
  modal.setAttribute('aria-modal', 'true');
  modal.setAttribute('aria-labelledby', 'modal-title');
  document.getElementById('modal-title').textContent = mode === 'details' ? 'Recipe Details' : 'Edit Recipe';
  
  // Populate form with recipe data
  document.getElementById('recipe-name').value = recipe.name;
  document.getElementById('recipe-category').value = recipe.category;
  document.getElementById('prep-time').value = recipePrepMinutes(recipe);
  document.getElementById('cook-time').value = recipeCookMinutes(recipe);
  document.getElementById('servings').value = recipe.baseServings || recipe.servings;
  document.getElementById('fridge-life').value = recipe.fridgeLife == null ? '' : recipe.fridgeLife;
  document.getElementById('freezer-life').value = recipe.freezerLife == null ? '' : recipe.freezerLife;
  document.getElementById('estimated-cost').value = recipe.estimatedCost || '';
  const np = recipe.nutritionPerServing || {};
  document.getElementById('nutrition-calories').value = np.calories || '';
  document.getElementById('nutrition-protein').value  = np.protein  || '';
  document.getElementById('nutrition-carbs').value    = np.carbs    || '';
  document.getElementById('nutrition-fat').value      = np.fat      || '';
  document.getElementById('storage-notes').value = recipe.storageNotes;
  document.getElementById('instructions').value = recipe.instructions;
  renderRecipeMetaFields(recipe, mode);
  
  // Handle existing photo
  if (recipe.photo) {
    if (mode === 'edit') currentRecipePhoto = recipe.photo;
    showPhotoPreview(recipe.photo);
  } else if (mode === 'edit') {
    removePhoto();
  } else {
    document.getElementById('photo-preview').style.display = 'none';
  }
  
  // Clear and populate ingredients
  const ingredientsList = document.getElementById('ingredients-list');
  ingredientsList.innerHTML = '';
  const ingredients = recipe.baseIngredients || recipe.ingredients;
  ingredients.forEach(ingredient => {
    addIngredientField({
      name: ingredient.name,
      quantity: ingredient.baseQuantity || ingredient.quantity,
      unit: ingredient.unit,
      category: ingredient.category
    });
  });
  
  setRecipeFormMode(mode);
  modal.classList.remove('hidden');
  if (mode === 'details') modal.querySelector('.modal-close').focus();
}

function closeRecipeModal() {
  const returnFocus = recipeFormMode === 'details' ? recipeDetailsReturnFocus : null;
  recipeDetailsReturnFocus = null;
  document.getElementById('recipe-modal').classList.add('hidden');
  setRecipeFormMode('manual');
  clearRecipeForm();
  if (returnFocus && returnFocus.isConnected) returnFocus.focus();
}

function clearRecipeForm() {
  document.getElementById('recipe-form').reset();
  document.getElementById('ingredients-list').innerHTML = '';
}

function addIngredientField(ingredient = null) {
  const ingredientsList = document.getElementById('ingredients-list');
  const ingredientDiv = document.createElement('div');
  ingredientDiv.className = 'ingredient-item';

  const units = ['g','kg','ml','L','cups','cup','tbsp','tsp','pieces','cloves','can','pack','stalks','bunches','lbs','oz','inches'];
  const cats  = ['Protein','Vegetable','Fruit','Grain','Dairy','Pantry'];

  const unitOpts = units.map(u => `<option value="${u}" ${ingredient?.unit === u ? 'selected' : ''}>${u}</option>`).join('');
  const catOpts  = cats.map(c =>  `<option value="${c}" ${ingredient?.category === c ? 'selected' : ''}>${c}</option>`).join('');

  ingredientDiv.innerHTML = `
    <div class="ing-name-wrap">
      <input type="text" class="form-control" placeholder="Type to search ingredient…" value="${escapeHtml(ingredient?.name || '')}" required>
      <div class="ing-suggestions hidden"></div>
    </div>
    <input type="number" class="form-control" placeholder="Qty" step="0.01" min="0" value="${escapeHtml(ingredient?.quantity || '')}" required>
    <select class="form-control" required>
      <option value="">Unit</option>${unitOpts}
    </select>
    <select class="form-control" required>
      <option value="">Category</option>${catOpts}
    </select>
    <button type="button" class="remove-ingredient" onclick="removeIngredientField(this)">×</button>
  `;

  ingredientsList.appendChild(ingredientDiv);
  attachIngredientAutocomplete(ingredientDiv.querySelector('.ing-name-wrap input'));
}

function removeIngredientField(button) {
  button.closest('.ingredient-item').remove();
}

function saveRecipe(e) {
  e.preventDefault();
  if (recipeFormMode === 'details') return;
  if (recipeFormMode === 'import-review') {
    updateCurrentImportDraftFromRecipeForm();
    saveCurrentRecipeImportDraft();
    return;
  }
  
  const formData = new FormData(e.target);
  const ingredientItems = document.querySelectorAll('.ingredient-item');
  
  const ingredients = [];
  ingredientItems.forEach(item => {
    const inputs = item.querySelectorAll('input, select');
    const ingredient = {
      name: inputs[0].value,
      quantity: parseFloat(inputs[1].value),
      unit: inputs[2].value,
      category: inputs[3].value
    };
    if (ingredient.name && ingredient.quantity && ingredient.unit && ingredient.category) {
      ingredients.push(ingredient);
    }
  });
  
  if (ingredients.length === 0) {
    alert('Please add at least one ingredient.');
    return;
  }
  
  // Helper function to safely get element value
  const getElementValue = (id, defaultValue = '') => {
    const element = document.getElementById(id);
    return element ? element.value : defaultValue;
  };

  const getElementValueAsNumber = (id, defaultValue = 0) => {
    const element = document.getElementById(id);
    return element ? parseFloat(element.value) || defaultValue : defaultValue;
  };

  const existingRecipe = AppState.currentEditingRecipe
    ? AppState.recipes.find(r => String(r.id) === String(AppState.currentEditingRecipe))
    : null;

  // Exactly the fields this form owns and is authoritative for.
  const formFields = {
    id: AppState.currentEditingRecipe || Date.now(),
    name: getElementValue('recipe-name'),
    category: getElementValue('recipe-category'),
    basePrepTime: parseInt(getElementValue('prep-time')) || 0,
    baseCookTime: parseInt(getElementValue('cook-time')) || 0,
    baseServings: parseInt(getElementValue('servings')) || 1,
    currentServings: parseInt(getElementValue('servings')) || 1,
    fridgeLife: parseNullableDayValue(getElementValue('fridge-life')),
    freezerLife: parseNullableDayValue(getElementValue('freezer-life')),
    estimatedCost: getElementValueAsNumber('estimated-cost', 0),
    costPerServing: getElementValueAsNumber('estimated-cost', 0) / (parseInt(getElementValue('servings')) || 1),
    storageNotes: getElementValue('storage-notes'),
    instructions: getElementValue('instructions'),
    photo: currentRecipePhoto,
    baseIngredients: ingredients.map(ing => ({
      name: ing.name,
      baseQuantity: ing.quantity,
      unit: ing.unit,
      category: ing.category
    }))
  };

  // An edit REBUILDS only what the form owns and carries everything else across.
  // Before this, saving from the edit form replaced the whole recipe object, so
  // any property without a form input was silently dropped: favorite, highlights,
  // import provenance, updatedAt (which tombstone LWW depends on), and any field
  // a later feature adds. Starting from the existing recipe makes preservation the
  // default, so a new field can never be forgotten here again.
  const recipe = existingRecipe ? Object.assign({}, existingRecipe, formFields) : formFields;

  const nutCal  = getElementValueAsNumber('nutrition-calories', 0);
  const nutPro  = getElementValueAsNumber('nutrition-protein', 0);
  const nutCarb = getElementValueAsNumber('nutrition-carbs', 0);
  const nutFat  = getElementValueAsNumber('nutrition-fat', 0);
  if (nutCal || nutPro || nutCarb || nutFat) {
    // Fiber and sodium have no inputs on this form, so they are NOT the form's to
    // set — keep whatever the recipe already had instead of zeroing them on
    // every edit (which is what "fiber: 0, sodium: 0" used to do).
    const prevNutrition = (existingRecipe && existingRecipe.nutritionPerServing) || {};
    recipe.nutritionPerServing = {
      calories: nutCal, protein: nutPro, carbs: nutCarb, fat: nutFat,
      fiber: Number(prevNutrition.fiber) || 0,
      sodium: Number(prevNutrition.sodium) || 0
    };
  } else if (existingRecipe) {
    // All four inputs cleared — unchanged behaviour: treat that as clearing the
    // recipe's nutrition rather than silently keeping the old numbers.
    delete recipe.nutritionPerServing;
  }

  readRecipeMetaFromForm(recipe); // optional low-effort metadata

  stampUpdated(recipe); // a form save is a real edit: sign-in keeps the cloud copy on a tie (D-111)
  persistRecipe(recipe);
  closeRecipeModal();
}

function deleteRecipe(recipeId) {
  showConfirmDialog(
    'Delete recipe?',
    '<p>Are you sure you want to delete this recipe?</p>',
    'Delete',
    'Cancel',
    function() {
      // Ids are compared as strings: the card button passes a string, while the add
      // form and both imports create numbers (Date.now()).
      const isDeleted = id => id != null && String(id) === String(recipeId);
      const remaining = AppState.recipes.filter(r => !isDeleted(r.id));
      if (remaining.length === AppState.recipes.length) return; // already gone
      AppState.recipes = remaining;
      deletePhotoDoc(recipeId);

      // Remove from the weekly plan and this week's batches
      let wasPlanned = false;
      Object.values(AppState.weeklyPlan).forEach(plan => {
        Object.keys(plan).forEach(meal => {
          if (Array.isArray(plan[meal])) {
            const kept = plan[meal].filter(id => !isDeleted(id));
            if (kept.length !== plan[meal].length) { plan[meal] = kept; wasPlanned = true; }
          } else if (isDeleted(plan[meal])) {
            plan[meal] = null;
            wasPlanned = true;
          }
        });
      });
      const batches = normalizePlannedBatches(AppState.plannedBatches);
      const keptBatches = batches.filter(b => !isDeleted(b.recipeId));
      if (keptBatches.length !== batches.length) {
        AppState.plannedBatches = keptBatches;
        wasPlanned = true;
      }
      if (wasPlanned) generateGroceryList(); // drop its ingredients from the Shop list

      renderRecipes();
      renderPlannedBatches();
      renderWeeklyPlanner();
      renderRecipeSelectionGrid();
      updateWeeklyStats();
      saveData();
    }
  );
}

function toggleFavorite(recipeId) {
  const recipe = AppState.recipes.find(r => String(r.id) === String(recipeId));
  if (!recipe) return;
  recipe.favorite = !recipe.favorite;
  saveData();
  renderRecipes();
}
window.toggleFavorite = toggleFavorite;
window.setRecipeQuickFilter = setRecipeQuickFilter;
window.useCookedPortion = useCookedPortion;
window.finishCookedMeal = finishCookedMeal;

// Click anywhere on a recipe card to edit it — except on interactive controls
// (serving steppers, quick-serve buttons, Cooked/Edit/Delete).
function handleRecipeCardClick(e, id) {
  if (e.target.closest('button, input, select, a, .serving-controls')) return;
  openEditRecipeModal(id);
}
window.handleRecipeCardClick = handleRecipeCardClick;

// Expand/collapse a recipe card's ingredients + instructions.
function buildDetailIngList(recipe, servings) {
  const scale = servings / recipe.baseServings;
  const ingredients = recipe.baseIngredients || recipe.ingredients || [];
  // A recipe saved without ingredients would otherwise render a blank list
  // under "Ingredients:"; say so plainly instead.
  if (ingredients.length === 0) {
    return '<li class="ingredient-quantity ingredient-list-empty">No ingredients listed yet. Edit this recipe to add them.</li>';
  }
  return ingredients.map(ingredient => {
    // != null (not ||) so a genuine 0 quantity isn't mistaken for "absent" and
    // doesn't fall through to ingredient.quantity. null stays null through the
    // scale multiply — formatQuantity() renders it blank rather than crashing.
    const baseQty = ingredient.baseQuantity != null ? ingredient.baseQuantity : ingredient.quantity;
    const scaledQty = baseQty == null ? null : baseQty * scale;
    const showBoth = servings !== recipe.currentServings || recipe.currentServings !== recipe.baseServings;
    return `<li class="ingredient-quantity">${
      showBoth
        ? `<span class="quantity-original">${escapeHtml(formatQuantity(baseQty))} ${escapeHtml(ingredient.unit || '')}</span>
           <span class="quantity-scaled">${escapeHtml(formatQuantity(scaledQty))} ${escapeHtml(ingredient.unit || '')} ${escapeHtml(ingredient.name || '')}</span>`
        : `<span>${escapeHtml(formatQuantity(baseQty))} ${escapeHtml(ingredient.unit || '')} ${escapeHtml(ingredient.name || '')}</span>`
    }</li>`;
  }).join('');
}

function adjustDetailServings(event, recipeId, delta) {
  const card = event.currentTarget.closest('.recipe-card');
  if (!card) return;
  const recipe = AppState.recipes.find(r => String(r.id) === String(recipeId));
  if (!recipe) return;

  const countEl = card.querySelector('.detail-serving-count');
  const current = parseInt(countEl ? countEl.textContent : recipe.currentServings, 10) || recipe.currentServings;
  const next = Math.max(1, current + delta);

  if (countEl) countEl.textContent = next;
  const ul = card.querySelector('.detail-inglist');
  if (ul) ul.innerHTML = buildDetailIngList(recipe, next);
}
window.adjustDetailServings = adjustDetailServings;

function toggleRecipeDetails(e) {
  e.stopPropagation();
  const btn = e.currentTarget;
  const details = btn.nextElementSibling;
  if (!details) return;
  const nowHidden = details.classList.toggle('hidden');
  btn.setAttribute('aria-expanded', String(!nowHidden));
  const showLabel = btn.getAttribute('data-show-label') || 'Ingredients &amp; steps ▾';
  const hideLabel = btn.getAttribute('data-hide-label') || 'Hide details ▴';
  btn.innerHTML = nowHidden ? showLabel : hideLabel;
}
window.toggleRecipeDetails = toggleRecipeDetails;

function openRecipeFromHome(recipeId) {
  var id = String(recipeId);
  var recipe = AppState.recipes.find(function(r) { return String(r.id) === id; });
  if (!recipe) {
    showTab('recipes');
    return;
  }

  var searchEl = document.getElementById('recipe-search');
  var categoryEl = document.getElementById('category-filter');
  var preptimeEl = document.getElementById('preptime-filter');
  var favoritesEl = document.getElementById('favorites-filter');
  if (searchEl) searchEl.value = '';
  if (categoryEl) categoryEl.value = '';
  if (preptimeEl) preptimeEl.value = '';
  if (favoritesEl) favoritesEl.checked = false;

  showTab('recipes');
  renderRecipes();

  var card = Array.prototype.slice.call(document.querySelectorAll('.recipe-card')).find(function(el) {
    return String(el.dataset.recipeId) === id;
  });
  if (!card) return;

  measureListRows(document.getElementById('recipes-grid'));
  card.scrollIntoView({ behavior: 'smooth', block: 'center' });
}
window.openRecipeFromHome = openRecipeFromHome;

// Generic "click card to edit" — runs editFn(id) unless an inner control was clicked.
function handleCardEdit(e, editFn, id) {
  if (e.target.closest('button, input, select, a')) return;
  if (typeof editFn === 'function') editFn(id);
}
window.handleCardEdit = handleCardEdit;

// Count meals currently placed in the weekly plan (proxy for "started").
function plannedMealCount() {
  var n = 0;
  var plan = AppState.weeklyPlan || {};
  Object.keys(plan).forEach(function(day) {
    var d = plan[day] || {};
    ['breakfast', 'lunch', 'dinner'].forEach(function(m) { if (d[m]) n++; });
    if (Array.isArray(d.snacks)) n += d.snacks.length;
  });
  return n;
}

// "Start here" card on the My Recipes tab: a tiny, self-updating checklist that
// walks a first-time user through the core loop (plan a meal -> grocery list).
// It retires itself once the loop is completed or the user dismisses it.
function renderGettingStarted() {
  var el = document.getElementById('getting-started');
  if (!el) return;

  if (localStorage.getItem('mealPrepStartDone')) {
    el.innerHTML = '';
    el.classList.add('hidden');
    return;
  }

  var hasPlan = plannedMealCount() > 0;
  var hasGrocery = (AppState.groceryList || []).length > 0;

  // Completed the loop — retire the card for good.
  if (hasGrocery) {
    localStorage.setItem('mealPrepStartDone', '1');
    el.innerHTML = '';
    el.classList.add('hidden');
    return;
  }

  el.classList.remove('hidden');
  el.innerHTML =
    '<div class="gs-card">' +
    '<button class="gs-dismiss" onclick="dismissGettingStarted()" aria-label="Dismiss">×</button>' +
    '<div class="gs-title">👋 New here? Two steps to your first grocery list:</div>' +
    '<div class="gs-step ' + (hasPlan ? 'done' : '') + '">' +
    '<span class="gs-num">' + (hasPlan ? '✓' : '1') + '</span>' +
    '<div class="gs-body"><div class="gs-step-title">Plan a meal</div>' +
    '<div class="gs-step-sub">Open the Weekly Planner, tap a day, and add a recipe.</div></div>' +
    (hasPlan ? '' : '<button class="btn btn--primary btn--sm" onclick="goToTab(\'planner\')">Open Planner →</button>') +
    '</div>' +
    '<div class="gs-step">' +
    '<span class="gs-num">2</span>' +
    '<div class="gs-body"><div class="gs-step-title">Get your grocery list</div>' +
    '<div class="gs-step-sub">It builds automatically from your plan — with prices.</div></div>' +
    '<button class="btn btn--secondary btn--sm" onclick="goToTab(\'grocery\')">View List →</button>' +
    '</div>' +
    '</div>';
}

function dismissGettingStarted() {
  localStorage.setItem('mealPrepStartDone', '1');
  renderGettingStarted();
}

function renderCookSuggestions() {
  var el = document.getElementById('cook-suggestions');
  if (!el) return;

  var cookable = getCookableRecipes();
  if (cookable.length === 0) { el.innerHTML = ''; return; }

  var csTiers = [
    { key: 'ready', missing: 0, label: 'Can cook now', tierCls: 'cs-tier--ready', badgeCls: 'cs-badge--full', badgeText: 'All ingredients ✓' },
    { key: 'check', missing: 0, label: 'Check first', tierCls: 'cs-tier--check', badgeCls: 'cs-badge--one', badgeText: '' },
    { key: 'swap', missing: 0, label: 'Cook with a swap', tierCls: 'cs-tier--swap', badgeCls: 'cs-badge--swap', badgeText: 'Swap' },
    { key: 'buy', missing: 1, label: 'Missing 1 ingredient', tierCls: 'cs-tier--one', badgeCls: 'cs-badge--one', badgeText: 'Missing 1' },
    { key: 'buy', missing: 2, label: 'Missing 2 ingredients', tierCls: 'cs-tier--two', badgeCls: 'cs-badge--two', badgeText: 'Missing 2' }
  ];

  var sections = csTiers.map(function(tier) {
    var items = cookable.filter(function(s) { return s.tier === tier.key && s.missing === tier.missing; }).slice(0, 4);
    if (!items.length) return '';
    var cards = items.map(function(s) {
      var badge = tier.check ? '' : tier.badgeText;
      if (s.needsCheck?.length) badge += (badge ? ' · ' : '') + cookCheckNote(s.needsCheck);
      return '<button class="cs-card" onclick="document.getElementById(\'recipe-search\').value=\'' +
        escJAttr(s.recipe.name) + '\';renderRecipes()">' +
        '<span class="cs-name">' + escapeHtml(s.recipe.name) + '</span>' +
        '<span class="cs-badge ' + tier.badgeCls + '">' + escapeHtml(badge) + '</span>' +
        '</button>';
    }).join('');
    return '<div class="cs-tier ' + tier.tierCls + '">' +
      '<div class="cs-tier-label">' + tier.label + '</div>' +
      '<div class="cs-cards">' + cards + '</div>' +
      '</div>';
  }).join('');

  el.innerHTML = '<div class="cook-suggestions">' +
    '<div class="cs-label">' + icon('chef-hat') + ' Based on what\'s in your kitchen</div>' +
    sections + '</div>';
}

// ── Recipe form: low-effort metadata controls ────────────────────────────────
// Rendered from the vocabularies above rather than hand-written in index.html,
// so there is one source of truth for the slugs. Called on every modal open, so
// the form's own reset() can never leave a stale checkbox behind.

function metaCheckboxes(containerId, options, selected, iconed) {
  var chosen = selected || [];
  return options.map(function(opt) {
    var isOn = chosen.indexOf(opt.id) >= 0;
    return '<label class="lowfx-check' + (isOn ? ' is-on' : '') + '">' +
      '<input type="checkbox" value="' + escapeHtml(opt.id) + '" ' + (isOn ? 'checked' : '') +
      ' onchange="this.parentNode.classList.toggle(\'is-on\', this.checked)">' +
      (iconed && opt.icon ? opt.icon + ' ' : '') + escapeHtml(opt.label) +
      '</label>';
  }).join('');
}

function renderRecipeMetaFields(recipe, mode) {
  var r = recipe || {};
  var equipEl = document.getElementById('recipe-equipment-chips');
  if (equipEl) equipEl.innerHTML = metaCheckboxes('recipe-equipment-chips', RECIPE_EQUIPMENT, r.equipment, true);

  var tagEl = document.getElementById('recipe-tag-chips');
  if (tagEl) tagEl.innerHTML = metaCheckboxes('recipe-tag-chips', RECIPE_TAGS, r.tags, false);

  var effortEl = document.getElementById('recipe-effort');
  if (effortEl) {
    effortEl.innerHTML = '<option value="">Not set</option>' + RECIPE_EFFORTS.map(function(e) {
      return '<option value="' + escapeHtml(e.id) + '">' + escapeHtml(e.label) + '</option>';
    }).join('');
    effortEl.value = normalizeEffort(r.effort) || '';
  }

  var activeEl = document.getElementById('recipe-active-time');
  if (activeEl) {
    var active = normalizeActiveTime(r.activeTime);
    activeEl.value = active == null ? '' : active;
  }

  var mb = normalizeMealBalance(r.mealBalance);
  [['balance-protein', mb.protein], ['balance-vegetables', mb.vegetables], ['balance-carb', mb.carb]]
    .forEach(function(pair) {
      var el = document.getElementById(pair[0]);
      if (!el) return;
      el.checked = pair[1];
      if (el.parentNode) el.parentNode.classList.toggle('is-on', pair[1]);
    });

  var hint = mode === 'details' ? balancedPlateHint(recipe, AppState) : '';
  for (const id of ['recipe-name', 'balance-protein']) {
    const group = document.getElementById(id)?.closest('.form-group');
    if (!group) continue;
    group.querySelector('.balanced-plate-hint')?.remove();
    if (hint) group.insertAdjacentHTML('beforeend', '<div class="balanced-plate-hint">' + escapeHtml(hint) + '</div>');
  }
}

function readCheckedValues(containerId) {
  var el = document.getElementById(containerId);
  if (!el) return [];
  return Array.prototype.slice.call(el.querySelectorAll('input[type="checkbox"]:checked'))
    .map(function(input) { return input.value; });
}

function isChecked(id) {
  var el = document.getElementById(id);
  return !!(el && el.checked);
}

// Pull the optional metadata off the form and onto a recipe about to be saved.
function readRecipeMetaFromForm(recipe) {
  recipe.equipment = normalizeSlugList(readCheckedValues('recipe-equipment-chips'), EQUIPMENT_BY_ID);
  recipe.tags = normalizeSlugList(readCheckedValues('recipe-tag-chips'), TAG_BY_ID);
  var effortEl = document.getElementById('recipe-effort');
  recipe.effort = normalizeEffort(effortEl ? effortEl.value : null);
  var activeEl = document.getElementById('recipe-active-time');
  recipe.activeTime = normalizeActiveTime(activeEl ? activeEl.value : null);
  recipe.mealBalance = {
    protein: isChecked('balance-protein'),
    vegetables: isChecked('balance-vegetables'),
    carb: isChecked('balance-carb')
  };
  return recipe;
}

// ── Recipe card: a compact metadata strip ────────────────────────────────────
// Renders nothing at all for a recipe that has no metadata, so old recipes look
// exactly as they did before this wave.

function renderRecipeMetaStrip(recipe) {
  var chips = [];

  var active = normalizeActiveTime(recipe.activeTime);
  if (active != null) {
    chips.push('<span class="lowfx-chip lowfx-chip--time">⚡ ' + active + 'm hands-on</span>');
  }
  var effort = effortLabel(recipe);
  if (effort) chips.push('<span class="lowfx-chip">' + escapeHtml(effort) + '</span>');

  (recipe.equipment || []).forEach(function(id) {
    var label = equipmentLabel(id);
    if (label) chips.push('<span class="lowfx-chip lowfx-chip--equip">' + escapeHtml(label) + '</span>');
  });

  (recipe.tags || []).forEach(function(id) {
    var tag = TAG_BY_ID[id];
    if (tag) chips.push('<span class="lowfx-chip lowfx-chip--tag">' + escapeHtml(tag.label) + '</span>');
  });

  var balance = mealBalanceParts(recipe);
  var balanceHtml = balance.length
    ? '<div class="lowfx-balance">' + balance.map(function(p) { return escapeHtml(p) + ' ✓'; }).join(' · ') + '</div>'
    : '';

  if (!chips.length && !balanceHtml) return '';
  return '<div class="recipe-lowfx">' +
    (chips.length ? '<div class="lowfx-chips-row">' + chips.join('') + '</div>' : '') +
    balanceHtml +
    '</div>';
}

// ── Low-effort starter pack: opt-in, additive, never automatic ───────────────
// ensureStarterRecipes() seeds sampleRecipes on a BRAND-NEW install only, and
// must stay that way — re-seeding a live install is how you overwrite someone's
// data (D-010, and the R2 first-run gate). So an install that predates the
// D-061 low-effort recipes has no way to get them. This is that way: a compact
// prompt on Cook and one tap, adding only what is genuinely absent.
//
// Deliberately NOT built: a pack registry, remote content, versioning, an
// update/overwrite path, or any automatic reseed. It adds missing recipes once
// and then stops offering.

// The ids of the D-061 starter set. Listed explicitly rather than derived from
// "id > 26" so a future seeded recipe does not silently join the pack.
var STARTER_PACK_IDS = [27, 28, 29, 30, 31, 32, 33, 34, 35, 36, 37, 38, 39, 40];

// Which starter recipes this install is genuinely missing.
//
// Two things disqualify an id, and both matter:
//   ALREADY PRESENT — the user may have edited it. Their copy wins, always. We
//     never compare, merge, or overwrite on an id match; presence alone is a
//     permanent skip.
//   TOMBSTONED — AppState.deletions holds collection-keyed tombstones for
//     records the user has deleted, and recipes has its own namespace. Deleting
//     a starter recipe is a decision; re-offering it would undo that decision.
//     Worse, adding it back with a fresh updatedAt would beat its tombstone
//     under applyTombstones()' LWW rule and resurrect it across every device.
//
// Note the one honest limit: purgeOldTombstones() drops markers older than 180
// days, so a recipe deleted longer ago than that becomes offerable again. That
// bound is deliberate in the sync design and is not worth a new field to defeat.
function starterPackCandidates() {
  var present = {};
  (AppState.recipes || []).forEach(function(r) {
    if (r && r.id != null) present[String(r.id)] = true;
  });
  var deleted = deletionBucket('recipes');

  return STARTER_PACK_IDS.filter(function(id) {
    var key = String(id);
    return !present[key] && !deleted[key];
  }).map(function(id) {
    var key = String(id);
    return sampleRecipes.find(function(s) { return String(s.id) === key; });
  }).filter(Boolean);
}

// One tap. Adds the missing starter recipes and nothing else.
function addStarterPackRecipes() {
  var missing = starterPackCandidates();
  if (!missing.length) {          // nothing eligible — re-render so the prompt goes
    renderStarterPackPrompt();
    return;
  }

  var stampedAt = new Date().toISOString();
  var added = missing.map(function(source) {
    // Deep copy: AppState must never hold a reference into the sampleRecipes
    // constant, or editing the added recipe would mutate the seed data.
    var copy = JSON.parse(JSON.stringify(source));
    // updatedAt is what applyTombstones() compares against, and what the
    // local-vs-cloud merge uses. An added recipe is a local change now.
    copy.updatedAt = stampedAt;
    return copy;
  });

  // Hard Rule 4, scoped to the NEW copies only. Running it over the whole list
  // would also stamp empty metadata defaults onto the user's own recipes, and
  // adding a starter pack has no business rewriting anything the user made.
  patchMissingNutrition(added);
  added.forEach(function(r) { AppState.recipes.push(r); });

  saveData(); // Hard Rule 5 — localStorage AND Firestore, via the one save path

  renderRecipes();                         // redraws the prompt and the quick filters
  renderRecipeSelectionGrid();
  showStarterPackAdded(missing.length);
}

function showStarterPackAdded(count) {
  var el = document.getElementById('starter-pack-prompt');
  if (!el) return;
  el.classList.remove('hidden');
  el.innerHTML =
    '<div class="sp-card sp-card--done" role="status">' +
      '<div class="sp-text">' +
        '<div class="sp-title">' + count + ' recipe' + (count === 1 ? '' : 's') + ' added</div>' +
        '<div class="sp-sub">Try the <b>Rice cooker</b>, <b>Oven</b>, <b>Instant Pot</b> and ' +
          '<b>No-cook</b> filters below.</div>' +
      '</div>' +
    '</div>';
}

function renderStarterPackPrompt() {
  var el = document.getElementById('starter-pack-prompt');
  if (!el) return;

  var missing = starterPackCandidates();
  // Nothing left to add — the prompt retires itself. No dismiss button and no
  // "seen" flag: there is nothing to remember once the offer is empty.
  if (!missing.length) {
    el.innerHTML = '';
    el.classList.add('hidden');
    return;
  }

  var all = missing.length === STARTER_PACK_IDS.length;
  var sub = all
    ? 'Rice cooker, oven, Instant Pot and no-cook ideas are available.'
    : missing.length + ' low-effort starter recipe' + (missing.length === 1 ? '' : 's') + ' available.';

  el.classList.remove('hidden');
  el.innerHTML =
    '<div class="sp-card">' +
      '<div class="sp-text">' +
        '<div class="sp-title">Low-effort starter recipes</div>' +
        '<div class="sp-sub">' + sub + '</div>' +
      '</div>' +
      '<button type="button" class="btn btn--primary btn--sm sp-add" onclick="addStarterPackRecipes()">' +
        'Add recipes</button>' +
    '</div>';
}
// ── Quick filters: "easiest thing" and "this appliance", one tap from Cook ────
// One chip at a time, on top of (not instead of) the existing search, category,
// time and favourites filters. Transient view state — deliberately not on
// AppState, so no new synced top-level key is introduced.
//
// The chips are grouped the way a person thinks about dinner, not the way the
// data is stored:
//   EFFORT         "how much work do I want to do?"   → Lowest effort
//   COOKING METHOD "how do I want to cook it?"        → Rice cooker, Oven, ...
// Cooking method is a PRESENTATION grouping over the existing recipe.equipment
// slugs. There is no cookingMethod field and no migration: `Rice cooker` simply
// matches both rice-cooker and rice-cooker-steamer, and `Instant Pot / pressure
// cooker` matches both instant-pot and pressure-cooker, because the distinction
// is a detail of the appliance, not a question the user is asking. The finer
// slugs stay in the data and stay filterable via the refinement chips below.

var recipeQuickFilter = '';

// primary: always rendered, even at zero. The whole failure this wave fixes was
//   a capability nobody could see; a method chip that hides when empty is a
//   capability nobody can see. An empty primary chip is muted and, when tapped,
//   explains how to fill it.
// empty:   what to say when this chip is the only reason the grid is blank.
// sort:    optional ordering applied when the chip is active.
var RECIPE_QUICK_FILTERS = [
  { id: 'lowest-effort', icon: '⚡', label: 'Lowest effort', primary: true,
    // Same honesty gate the Home "Easiest" pick uses (recipeEffortScore <= 2):
    // assembly, very-low and low all count as "not a real cook", normal does
    // not. One definition of easy in the app, not two.
    match: function(r) { return recipeEffortScore(r) <= 2; },
    // Ordered by how much WORK it is, never by total clock time — 5 min active
    // plus 35 unattended must beat 20 min stood over a pan. Reuses the ranking
    // helpers the Home recommendation already scores with.
    sort: function(a, b) {
      return (recipeEffortScore(a) - recipeEffortScore(b)) ||
             (activeTimeFriction(a) - activeTimeFriction(b)) ||
             // Inside one friction bucket, the actual hands-on minutes still
             // separate 15 from 20 — otherwise the list falls to alphabetical
             // and stops looking sorted to the person reading it.
             (recipeActiveMinutes(a) - recipeActiveMinutes(b)) ||
             (cleanupFriction(a) - cleanupFriction(b)) ||
             (applianceFriction(a) - applianceFriction(b)) ||
             String(a.name).localeCompare(String(b.name));
    },
    empty: 'Set <b>Effort</b> or <b>Active time</b> on a recipe and the easy ones collect here.' },

  { id: 'rice-cooker', icon: '🍚', label: 'Rice cooker', primary: true,
    match: function(r) { return recipeHasEquipment(r, ['rice-cooker', 'rice-cooker-steamer']); },
    empty: 'Open a recipe, tick <b>Rice cooker</b> under Cooking method, and it will show up here.' },

  { id: 'oven', icon: '🔥', label: 'Oven', primary: true,
    match: function(r) { return recipeHasEquipment(r, ['oven']); },
    empty: 'Open a recipe, tick <b>Oven</b> under Cooking method, and it will show up here.' },

  { id: 'air-fryer', icon: '🍟', label: 'Air Fryer', primary: true,
    match: function(r) { return recipeHasEquipment(r, ['air-fryer']); },
    empty: 'Open a recipe, tick <b>Air Fryer</b> under Cooking method, and it will show up here.' },

  { id: 'pressure', icon: '⏲️', label: 'Instant Pot', primary: true,
    match: function(r) { return recipeHasEquipment(r, ['instant-pot', 'pressure-cooker']); },
    empty: 'Open a recipe, tick <b>Instant Pot</b> or <b>Pressure cooker</b> under Cooking method, and it will show up here.' },

  { id: 'no-cook', icon: '🥗', label: 'No-cook', primary: true,
    match: function(r) { return recipeHasEquipment(r, ['no-cook']); },
    empty: 'Open a recipe, tick <b>No cook</b> under Cooking method, and it will show up here.' },

  { id: 'pan', icon: '🍳', label: 'Pan', primary: true,
    match: function(r) { return recipeHasEquipment(r, ['pan']); },
    empty: 'Open a recipe, tick <b>Pan</b> under Cooking method, and it will show up here.' },

  // Refinements. Narrower than a cooking method and not something to hunt for,
  // so unlike the primaries these still hide when they match nothing.
  { id: 'rice-steamer', icon: '♨️', label: 'Rice + steamer',
    match: function(r) { return recipeHasEquipment(r, ['rice-cooker-steamer']); } },
  { id: 'batch', icon: '🍱', label: 'Batch-friendly',
    match: function(r) { return recipeHasTag(r, 'batch-friendly'); } }
];

function quickFilterById(id) {
  return RECIPE_QUICK_FILTERS.find(function(f) { return f.id === id; }) || null;
}

function setRecipeQuickFilter(id) {
  // Tapping the active chip clears it, and so does All.
  recipeQuickFilter = recipeQuickFilter === id ? '' : id;
  renderRecipes();
}

function renderRecipeQuickFilters() {
  var el = document.getElementById('recipe-quick-filters');
  if (!el) return;
  var recipes = AppState.recipes || [];

  // Nothing to filter: a row of zeroes above an empty grid helps no one.
  if (!recipes.length) {
    el.innerHTML = '';
    el.classList.add('hidden');
    return;
  }

  function chip(id, cls, pressed, label, count) {
    return '<button type="button" class="rq-chip' + cls + '"' +
      ' aria-pressed="' + (pressed ? 'true' : 'false') + '"' +
      ' onclick="setRecipeQuickFilter(\'' + id + '\')">' + label +
      '<span class="rq-count">' + count + '</span></button>';
  }

  var parts = [chip('', recipeQuickFilter ? '' : ' is-active', !recipeQuickFilter,
    'All', recipes.length)];

  RECIPE_QUICK_FILTERS.forEach(function(f) {
    var count = recipes.filter(f.match).length;
    var active = recipeQuickFilter === f.id;
    if (!count && !active && !f.primary) return;
    parts.push(chip(escapeHtml(f.id),
      (active ? ' is-active' : '') + (count ? '' : ' is-empty'),
      active, f.icon + ' ' + escapeHtml(f.label), count));
  });

  el.innerHTML = parts.join('');
  el.classList.remove('hidden');
}

// ── Home: up to three deterministic "what should I cook?" options ────────────

// Recipes that use an available pantry item expiring today or within 3 days.
// Shared by Home's attention and recipe suggestions.
function getExpirySuggestions(limit) {
  var nearExpiryNames = [];
  (AppState.pantry || []).forEach(function(p) {
    var signal = pantryDateSignal(p);
    if (signal.daysLeft != null && signal.daysLeft >= 0 && signal.daysLeft <= 3 && pantryLotAvailable(p)) {
      nearExpiryNames.push(p.name);
    }
  });
  if (!nearExpiryNames.length) return [];

  var out = [];
  (AppState.recipes || []).forEach(function(r) {
    if (!r.baseIngredients) return;
    var match = r.baseIngredients.find(function(ing) {
      return nearExpiryNames.some(function(name) { return ingredientNamesMatch(ing.name, name); });
    });
    if (match) out.push({ recipe: r, ingredient: match.name });
  });
  return limit ? out.slice(0, limit) : out;
}

// A one-line reason, built from what the recipe actually declares.
function describeEffort(recipe) {
  var bits = [];
  var active = normalizeActiveTime(recipe.activeTime);
  if (active != null) bits.push(active + ' min hands-on');
  else if (recipeTotalMinutes(recipe) > 0) bits.push(recipeTotalMinutes(recipe) + ' min total');
  var equip = (recipe.equipment || [])[0];
  if (equip) bits.push(equipmentLabel(equip));
  if (recipeHasTag(recipe, 'minimal-cleanup')) bits.push('minimal cleanup');
  return bits.join(' · ') || effortLabel(recipe) || 'Low effort';
}

// Up to three suggestions, all derived from data the app already holds — pantry,
// freshness, cook history, and the recipe's own metadata. No model calls, no new
// state, no server. A category is OMITTED rather than filled with a weak guess
// when there isn't enough information to support it.
function getCookSuggestions(cookable = getCookableRecipes(), expiry = getExpirySuggestions()) {
  var recipes = AppState.recipes || [];
  if (!recipes.length) return [];

  var missingById = {};
  var checkById = cookCheckNotesByRecipe(cookable);
  cookable.forEach(function(c) { missingById[String(c.recipe.id)] = c.missing; });

  // Prefer recipes we can nearly cook; fall back to the whole book when the
  // pantry can't narrow it down.
  var pool = cookable.length ? cookable.map(function(c) { return c.recipe; }) : recipes;

  var used = {};
  var out = [];
  function take(key, icon, label, recipe, why) {
    if (!recipe || used[String(recipe.id)]) return;
    used[String(recipe.id)] = true;
    out.push({ key: key, icon: icon, label: label, recipe: recipe, why: checkById.get(String(recipe.id)) || why });
  }

  // Claim order is NOT display order. "Use soon" picks first because food about
  // to spoil is the most time-sensitive reason — if the same recipe is also the
  // easiest, saying "uses the broccoli that expires tomorrow" is more useful than
  // saying "3 min hands-on", and Easiest simply moves to the next-easiest recipe.

  // 🥬 Use soon — something expiring; easiest and least-repetitive one first.
  var expiring = expiry.slice();
  expiring.sort(function(a, b) {
    return (recipeEffortScore(a.recipe) + varietyPenalty(a.recipe.id)) -
      (recipeEffortScore(b.recipe) + varietyPenalty(b.recipe.id));
  });
  if (expiring.length) {
    take('use-soon', '🥬', 'Use soon', expiring[0].recipe, 'Uses ' + expiring[0].ingredient);
  }

  // ⚡ Easiest — least effort, then least hands-on time, then fewest missing
  // ingredients, then variety.
  var easiest = pool.filter(function(r) { return !used[String(r.id)]; }).sort(function(a, b) {
    return recipeEffortScore(a) - recipeEffortScore(b) ||
      recipeActiveMinutes(a) - recipeActiveMinutes(b) ||
      (missingById[String(a.id)] || 0) - (missingById[String(b.id)] || 0) ||
      varietyPenalty(a.id) - varietyPenalty(b.id);
  })[0];
  // Only offer it if it is genuinely easy. If the easiest thing available is
  // still a normal-effort cook, there is no "easiest" worth suggesting.
  if (easiest && recipeEffortScore(easiest) <= 2) {
    take('easiest', '⚡', 'Easiest', easiest, describeEffort(easiest));
  }

  // 🍽️ Something different — only meaningful once there IS a cook history to
  // be different from. With no history, everything is equally new; suggesting
  // one would be fabricating a reason.
  if ((AppState.cookHistory || []).length) {
    var different = pool
      .filter(function(r) { return !used[String(r.id)]; })
      .sort(function(a, b) {
        return varietyPenalty(a.id) - varietyPenalty(b.id) ||
          recipeEffortScore(a) - recipeEffortScore(b);
      })[0];
    // varietyPenalty <= 0 means "not cooked in the last few days".
    if (different && varietyPenalty(different.id) <= 0) {
      var days = daysSinceCooked(different.id);
      take('different', '🍽️', 'Something different', different,
        days == null ? "Haven't cooked this yet" : 'Last cooked ' + days + ' days ago');
    }
  }

  // Always presented in the same order, so the card doesn't reshuffle itself
  // between visits just because a different category claimed a recipe first.
  var displayOrder = { easiest: 0, 'use-soon': 1, different: 2 };
  return out.sort(function(a, b) { return displayOrder[a.key] - displayOrder[b.key]; });
}

// ── "What should we eat?" — one deterministic answer ─────────────────────────
// Composes helpers that already exist rather than starting a second
// recommendation system. Ready food comes straight from getReadyFoodSuggestions()
// (D-056); pantry availability from getCookableRecipes(); expiry pressure from
// getExpirySuggestions(), which is the SAME scan the dashboard's own "Use before
// they expire" block uses; effort/variety from recipeEffortScore() and
// varietyPenalty() (D-055). Nothing here recomputes a freshness boundary, and
// nothing here is persisted — the answer is derived fresh every render.
//
// Ranking is a plain additive cost. LOWER IS BETTER, matching the existing
// recipeEffortScore()/varietyPenalty() convention. No model, no weights to tune,
// no stored preferences. See DECISIONS D-059.

// How much of a chore each appliance is to run AND to wash. The order is the
// point, not the numbers: no-cook < small appliance < set-and-forget pot <
// oven < pan. It is one signal among six, so a genuinely better recipe still
// beats a slightly-lower-friction worse one.
var APPLIANCE_FRICTION = {
  'no-cook': 0,
  'microwave': 1,
  'egg-boiler': 1,
  'rice-cooker': 2,
  'rice-cooker-steamer': 2,
  'instant-pot': 2,
  'pressure-cooker': 2,
  'oven': 3,
  'pan': 4
};
// A recipe that never declared its equipment sits in the middle: not rewarded
// for being unknown, not condemned for it. Most pre-D-055 recipes are here.
var APPLIANCE_FRICTION_UNKNOWN = 2;

// The single least-annoying appliance a recipe declares, or '' if it declares none.
function lowestFrictionEquipment(recipe) {
  var eq = (recipe && recipe.equipment) || [];
  var best = '', bestCost = Infinity;
  eq.forEach(function(id) {
    var c = APPLIANCE_FRICTION[id];
    if (c != null && c < bestCost) { bestCost = c; best = id; }
  });
  return best;
}

// Some slugs are two names for one physical appliance. Counting them as two
// devices charges a juggling penalty for a chore nobody actually does:
//   rice-cooker-steamer  is one rice cooker doing two jobs
//   pressure-cooker      is the same pot as instant-pot, under another name
// Collapsing to a family is the honest count. It deliberately does NOT change
// friction COST (a steamer combo still costs 2) — only how many appliances a
// recipe is judged to use. See DECISIONS D-062.
var APPLIANCE_FAMILY = {
  'rice-cooker-steamer': 'rice-cooker',
  'pressure-cooker': 'instant-pot'
};

function applianceFamilyCount(eq) {
  var seen = {};
  (eq || []).forEach(function(id) { seen[APPLIANCE_FAMILY[id] || id] = true; });
  return Object.keys(seen).length;
}

function applianceFriction(recipe) {
  var eq = (recipe && recipe.equipment) || [];
  if (!eq.length) return APPLIANCE_FRICTION_UNKNOWN;
  var best = lowestFrictionEquipment(recipe);
  var cost = best ? APPLIANCE_FRICTION[best] : APPLIANCE_FRICTION_UNKNOWN;
  // Juggling two genuinely different appliances is its own chore and its own
  // washing up. Two labels for one appliance are not two appliances.
  if (applianceFamilyCount(eq) >= 2) cost += 1;
  return cost;
}

// Hands-on minutes, bucketed. Deliberately NOT total cook time: a 40-minute
// pressure-cooker recipe you start and walk away from is easier than a 20-minute
// pan recipe you have to stand over. recipeActiveMinutes() already falls back to
// total time for recipes that never declared it, which is the safe direction.
function activeTimeFriction(recipe) {
  var m = recipeActiveMinutes(recipe);
  if (m <= 5) return 0;
  if (m <= 10) return 1;
  if (m <= 20) return 2;
  if (m <= 35) return 3;
  return 4;
}

// Protein + vegetables + carb. Two of three is a near miss worth one point; one
// or none is two. "Nothing declared" lands on the same 2 as "only one" — unknown
// is not evidence of imbalance, but it is not evidence of balance either.
function mealBalanceFriction(recipe) {
  var mb = normalizeMealBalance(recipe && recipe.mealBalance);
  var have = (mb.protein ? 1 : 0) + (mb.vegetables ? 1 : 0) + (mb.carb ? 1 : 0);
  if (have === 3) return 0;
  if (have === 2) return 2;
  return 4;
}

// The one thing the user asked for by name. Small on purpose — a tag, not a model.
function cleanupFriction(recipe) {
  return recipeHasTag(recipe, 'minimal-cleanup') ? -2 : 0;
}

// Every cook candidate, scored. Exposed separately from the picker so tests can
// assert the ranking directly instead of inferring it from rendered HTML.
function eatCookCandidates(cookable = getCookableRecipes(), expiry = getExpirySuggestions()) {
  var recipes = AppState.recipes || [];
  if (!recipes.length) return [];

  var availabilityById = new Map(cookable.map(function(c) { return [String(c.recipe.id), c]; }));
  var checkById = cookCheckNotesByRecipe(cookable);

  // Which recipes use something that needs using up. Same scan the dashboard's
  // "Use before they expire" block runs — one expiry rule, not two.
  var expiringBy = {};
  expiry.forEach(function(e) {
    var k = String(e.recipe.id);
    if (!expiringBy[k]) expiringBy[k] = e.ingredient;
  });

  // With a pantry too empty to say anything, getCookableRecipes() returns [] and
  // we fall back to the whole book rather than recommending nothing — the same
  // fallback getCookSuggestions() already uses.
  var pantryInformed = cookable.length > 0;
  var pool = pantryInformed ? cookable.map(function(c) { return c.recipe; }) : recipes;

  return pool.map(function(r) {
    var id = String(r.id);
    var availability = availabilityById.get(id);
    // Weights follow the priority order this wave was briefed with: expiry
    // pressure first, then balance, effort, hands-on time, cleanup, appliance,
    // and variety last as a tie-breaker. Each is small enough that no single
    // signal can drag an obviously worse recipe to the top on its own.
    var parts = {
      expiry: expiringBy[id] ? -8 : 0,
      balance: mealBalanceFriction(r),
      effort: recipeEffortScore(r) * 2,
      activeTime: activeTimeFriction(r),
      cleanup: cleanupFriction(r),
      appliance: applianceFriction(r),
      variety: varietyPenalty(r.id)
    };
    var score = 0;
    Object.keys(parts).forEach(function(k) { score += parts[k]; });
    return {
      recipe: r,
      missing: availability?.missing ?? 0,
      tier: availability?.tier,
      swaps: availability?.swaps ?? [],
      checkNote: checkById.get(id),
      pantryInformed: pantryInformed,
      expiringIngredient: expiringBy[id] || '',
      parts: parts,
      score: score
    };
  }).sort(function(a, b) {
    // Shopping is a different KIND of cost from effort: it happens before you
    // can start, and often means not eating tonight. So it is a tier, not a
    // weight — anything cookable right now outranks anything that isn't, and
    // the score only breaks ties inside a tier. That is also what makes the
    // card explainable: "you have everything for this one" is the first reason.
    return a.missing - b.missing ||
      a.score - b.score ||
      String(a.recipe.name).localeCompare(String(b.recipe.name));
  });
}

// Deterministic side-dish nudge toward protein + veg + carb. Reads the SAME
// normalizeMealBalance() the recipe badges and readyFoodBalanceHint() read — it
// only phrases it for this card. No composition engine, nothing saved, nothing
// to confirm, and no hint at all unless there is a protein to build around.
function mealCompletionHint(mealBalance, equipment) {
  var mb = normalizeMealBalance(mealBalance);
  if (!mb.protein) return '';
  var eq = equipment || [];
  if (!mb.vegetables && !mb.carb) return 'Add rice + steamed veg';
  if (!mb.vegetables) {
    return eq.indexOf('rice-cooker-steamer') >= 0
      ? 'Steam veg above the rice'
      : 'Add steamed veg';
  }
  if (!mb.carb) return 'Add rice or bread';
  return '';
}

// A cooked batch inherits its hint from the recipe it came from, when it came
// from one. A manually added batch has no balance data and gets no hint.
function readyFoodCompletionHint(meal) {
  if (!meal || meal.recipeId == null) return '';
  var recipe = (AppState.recipes || []).find(function(r) {
    return String(r.id) === String(meal.recipeId);
  });
  if (!recipe) return '';
  return mealCompletionHint(recipe.mealBalance, recipe.equipment);
}

function buildReadyEatPick(meal) {
  var reasons = ['Ready now'];
  var freezer = (meal.storage || 'fridge') === 'freezer';
  var daysLeft = daysLeftFrom(meal.cookedDate, cookedShelfLife(meal));
  if (freezer) reasons.push('Freezer');
  else if (daysLeft != null && daysLeft <= FRESHNESS_WARN_DAYS) {
    reasons.push(daysLeft === 0 ? 'Use today' : 'Use soon');
  }
  if (cookedMealTracksPortions(meal)) reasons.push(formatPortions(meal.portionsRemaining));

  var tracks = cookedMealTracksPortions(meal);
  // Meal Lego v1: at most ONE flavor idea on Home — it answers "what should I
  // eat?", not "what can I turn this into?" (that is the Fridge card's job).
  var compat = getCompatibleFlavorsForCookedMeal(meal);
  var legoFlavor = compat.matchable && compat.flavors.length ? compat.flavors[0].flavor : null;
  return {
    key: 'eat-first',
    kind: 'ready',
    icon: 'soup',
    label: 'Eat this first',
    id: String(meal.id),
    name: meal.name,
    reasons: reasons,
    hint: readyFoodCompletionHint(meal),
    flavor: legoFlavor ? { id: String(legoFlavor.id), name: legoFlavor.name } : null,
    action: {
      type: tracks ? 'use-portion' : 'finish',
      id: String(meal.id),
      label: tracks ? 'Used 1' : 'Done'
    }
  };
}

function buildRecipeEatPick(key, cand) {
  var r = cand.recipe;
  var reasons = [];

  // Most-specific reason first — the card shows at most four.
  if (cand.checkNote) reasons.push(cand.checkNote);
  if (cand.expiringIngredient) reasons.push('Uses ' + cand.expiringIngredient);
  if (cand.tier === 'swap') {
    reasons.push('Swap: use ' + cand.swaps.map(function(swap) { return swap.use; }).join(', '));
  }
  if (key === 'different') {
    var days = daysSinceCooked(r.id);
    reasons.push(days == null ? "Haven't cooked this yet" : 'Not for ' + days + ' days');
  }
  var eqId = lowestFrictionEquipment(r);
  if (eqId) reasons.push(EQUIPMENT_BY_ID[eqId].label);
  var active = normalizeActiveTime(r.activeTime);
  if (active != null) reasons.push(active + ' min active');
  var mb = normalizeMealBalance(r.mealBalance);
  if (mb.protein && mb.vegetables && mb.carb) reasons.push('Balanced');
  if (recipeHasTag(r, 'minimal-cleanup')) reasons.push('Minimal cleanup');
  if (cand.tier === 'ready') reasons.push('Have everything');
  else if (cand.missing > 0) reasons.push('Missing ' + cand.missing);
  if (recipeHasTag(r, 'batch-friendly')) reasons.push('Batch-friendly');

  return {
    key: key,
    kind: 'recipe',
    icon: key === 'easiest' ? 'timer' : 'salad',
    label: key === 'easiest' ? 'Easiest' : 'Something different',
    id: String(r.id),
    name: r.name,
    reasons: reasons.slice(0, 4),
    hint: mealCompletionHint(r.mealBalance, r.equipment),
    action: { type: 'open-recipe', id: String(r.id), label: 'Cook' },
    // Carried for tests and debugging only. Never rendered — the user reads
    // reasons, not arithmetic.
    score: cand.score,
    parts: cand.parts
  };
}

// The answer to "what should we eat?". Up to three picks, in the order they
// should be acted on. Returns FEWER when the data doesn't support more — a
// missing category is omitted, never filled with a weak guess.
function getWhatShouldWeEatSuggestions(cookable, expiry) {
  var picks = [];

  // A. Eat this first. Reuses getReadyFoodSuggestions() verbatim, which already
  // ranks fridge-expiring → fridge → freezer, then soonest-to-spoil, then the
  // smallest remainder — and already excludes expired batches outright.
  var ready = getReadyFoodSuggestions(1)[0];
  if (ready) picks.push(buildReadyEatPick(ready));

  var candidates = eatCookCandidates(cookable, expiry);
  var used = {};

  // B. Easiest. Best-scoring candidate, but only if it is GENUINELY easy — if
  // the easiest thing available is still a normal-effort cook, there is nothing
  // honest to label "Easiest" and the category is dropped.
  var easiest = candidates[0];
  if (easiest && recipeEffortScore(easiest.recipe) <= 2) {
    used[String(easiest.recipe.id)] = true;
    picks.push(buildRecipeEatPick('easiest', easiest));
  }

  // C. Something different. Only meaningful once there IS a history to differ
  // from; with none, everything is equally new and the reason would be invented.
  if ((AppState.cookHistory || []).length) {
    var different = candidates.filter(function(c) {
      return !used[String(c.recipe.id)] && varietyPenalty(c.recipe.id) <= 0;
    })[0];
    if (different) picks.push(buildRecipeEatPick('different', different));
  }

  return picks.slice(0, 3);
}

// Home card. Rendering only — every ranking decision was already made above, so
// the ranking can be tested without touching the DOM.
function renderWhatShouldWeEatCard(cookable, expiry) {
  var picks = getWhatShouldWeEatSuggestions(cookable, expiry);
  if (!picks.length) return '';

  var rows = picks.map(function(p) {
    var chips = p.reasons.map(function(t) {
      return '<span class="wse-chip">' + escapeHtml(t) + '</span>';
    }).join('');
    var open = p.kind === 'ready'
      ? 'goToFreshnessTab()'
      : 'openRecipeFromHome(\'' + escJAttr(p.id) + '\')';
    var act = p.action;
    var onAction = act.type === 'use-portion' ? cookedPortionAction(findCookedMeal(p.id))
      : act.type === 'finish' ? 'finishCookedMeal(\'' + escJAttr(p.id) + '\')'
      : 'openRecipeFromHome(\'' + escJAttr(p.id) + '\')';

    return '<div class="wse-row">' +
      '<button class="wse-item" onclick="' + open + '">' +
        '<span class="wse-label">' + icon(p.icon) + ' ' + escapeHtml(p.label) + '</span>' +
        '<span class="wse-name">' + escapeHtml(p.name) + '</span>' +
        '<span class="wse-chips">' + chips + '</span>' +
        (p.flavor ? '<span class="wse-lego">Try ' + escapeHtml(p.flavor.name) + '</span>' : '') +
        (p.hint ? '<span class="wse-hint">' + escapeHtml(p.hint) + '</span>' : '') +
      '</button>' +
      '<button class="dash-inline-btn wse-action" onclick="' + onAction + '">' +
        escapeHtml(act.label) + '</button>' +
      '</div>';
  }).join('');

  return '<div class="dash-card dash-card--eat">' +
    '<div class="dash-level-header">' + icon('utensils') + ' What should we eat?</div>' +
    rows +
    '</div>';
}


// Home card: "do we already have something we can eat?" answered before the app
// suggests cooking anything new. Compact by design — 3 items, not an inventory.
function renderReadyFoodCard(limit, selectedMeals) {
  var ready = selectedMeals || getReadyFoodSuggestions(limit === undefined ? 3 : limit);
  if (!ready.length) return '';

  var rows = ready.map(function(m) {
    var id = escJAttr(m.id);
    var hint = readyFoodBalanceHint(m);
    var action = cookedMealTracksPortions(m)
      ? '<button class="dash-inline-btn dash-ready-use" onclick="' + cookedPortionAction(m) + '">Use 1</button>'
      : '<button class="dash-inline-btn dash-ready-use" onclick="finishCookedMeal(\'' + id + '\')">Done</button>';
    return '<div class="dash-ready-row home-food-row">' +
      '<button class="dash-ready-item" onclick="goToFreshnessTab()">' +
        '<span class="dash-ready-name">' + icon('utensils') + ' ' + escapeHtml(m.name) + '</span>' +
        '<span class="dash-ready-meta">' + escapeHtml(readyFoodMetaLine(m)) + '</span>' +
        (hint ? '<span class="dash-ready-hint balanced-plate-hint">' + escapeHtml(hint) + '</span>' : '') +
      '</button>' + action + (selectedMeals ? '<button class="btn btn--outline" onclick="openHomeFoodActions(\'meal\',\'' + id + '\')" aria-label="Actions for ' + escapeHtml(m.name) + '">Actions</button>' : '') +
      '</div>';
  }).join('');

  return '<div class="dash-card dash-card--ready">' +
    '<div class="dash-level-header">' + icon('utensils') + ' Ready to eat</div>' +
    rows +
    '<div class="dash-ready-note">Eat what is already cooked before making something new.</div>' +
    '</div>';
}

function renderCookSuggestionCard(cookable, expiry) {
  var suggestions = getCookSuggestions(cookable, expiry);
  if (!suggestions.length) return '';

  var rows = suggestions.map(function(s) {
    var sid = String(s.recipe.id);
    return '<div class="dash-sugg-row">' +
      '<button class="dash-sugg-item" onclick="openRecipeFromHome(\'' + escJAttr(sid) + '\')">' +
        '<span class="dash-sugg-label">' + s.icon + ' ' + escapeHtml(s.label) + '</span>' +
        '<span class="dash-sugg-name">' + escapeHtml(s.recipe.name) + '</span>' +
        '<span class="dash-sugg-why">' + escapeHtml(s.why) + '</span>' +
      '</button>' +
      '<button class="dash-inline-btn" onclick="planRecipeForToday(\'' + escJAttr(sid) + '\')">Plan it</button>' +
      '</div>';
  }).join('');

  return '<div class="dash-card dash-card--suggest">' +
    '<div class="dash-level-header">' + icon('chef-hat') + ' What should I cook?</div>' +
    rows +
    '</div>';
}

// A recipe is a "sample" if it's one of the seeded example recipes (ids 1–26).
// Badged on the card so a first-time user knows they didn't add these themselves.
function isSampleRecipe(r) {
  return !!r && sampleRecipes.some(function(s) { return String(s.id) === String(r.id); });
}

function renderRecipes(filterOnly = false) {
  return withHouseholdRender(() => renderRecipeList(filterOnly));
}

const recipeCardTemplates = new WeakMap();
function renderRecipeList(filterOnly) {
  if (filterOnly !== true) {
    renderHomeFavorites();
    renderGettingStarted();
    renderCookSuggestions();
    renderStarterPackPrompt();
    renderRecipeQuickFilters();
  }
  const recipesGrid = document.getElementById('recipes-grid');
  const searchTerm = document.getElementById('recipe-search').value.toLowerCase();
  const categoryFilter = document.getElementById('category-filter').value;
  const preptimeFilter = document.getElementById('preptime-filter').value;
  const favoritesOnly = document.getElementById('favorites-filter') && document.getElementById('favorites-filter').checked;
  // The quick chip narrows on TOP of the existing filters, never instead of them.
  const quick = quickFilterById(recipeQuickFilter);

  let filteredRecipes = AppState.recipes.filter(recipe => {
    const matchesSearch = recipe.name.toLowerCase().includes(searchTerm) ||
                         (recipe.instructions || '').toLowerCase().includes(searchTerm);
    const matchesCategory = !categoryFilter || recipe.category === categoryFilter;
    const totalTime = recipeTotalMinutes(recipe);
    const matchesTime = !preptimeFilter ||
      (preptimeFilter === '999' ? totalTime >= 60 : totalTime < parseInt(preptimeFilter));
    const matchesFavorites = !favoritesOnly || !!recipe.favorite;
    const matchesQuick = !quick || quick.match(recipe);
    return matchesSearch && matchesCategory && matchesTime && matchesFavorites && matchesQuick;
  });

  // An active chip may also reorder, not just narrow — "Lowest effort" is only
  // useful if the easiest thing is at the top. Copy first: AppState.recipes must
  // keep its own order.
  if (quick && quick.sort) filteredRecipes = filteredRecipes.slice().sort(quick.sort);

  const countEl = document.getElementById('recipe-count');
  if (countEl) countEl.textContent = filteredRecipes.length + (filteredRecipes.length === 1 ? ' recipe' : ' recipes');

  if (filteredRecipes.length === 0) {
    // When a quick chip is the ONLY thing narrowing the list, say what would put
    // recipes here instead of the generic "try a different search" dead end.
    const onlyQuick = quick && quick.empty && !searchTerm && !categoryFilter &&
      !preptimeFilter && !favoritesOnly;
    recipesGrid.innerHTML = AppState.recipes.length === 0
      ? emptyState('square-pen', 'No recipes yet', 'Tap <b>Add New Recipe</b> to create your first — or <b>Import Recipe</b> to add one from a URL or text.')
      : onlyQuick
        ? emptyState('chef-hat', 'No ' + quick.label.toLowerCase() + ' recipes yet', quick.empty)
        : emptyState('search', 'No recipes match', 'Try a different search term or filter.');
    return;
  }

  const templates = filteredRecipes.map(recipe => {
    let template;
    if (recipe.nutritionPerServing?.calories > 0) {
      const { photo, ...fields } = recipe;
      const key = JSON.stringify(fields);
      const cached = recipeCardTemplates.get(recipe);
      if (cached?.key === key && cached.photo === photo) template = cached.template;
      else {
        template = document.createElement('template');
        template.innerHTML = recipeCardMarkup(recipe);
        recipeCardTemplates.set(recipe, { key, photo, template });
      }
    } else {
      // Fallback nutrition can depend on today's user ingredient catalog.
      const markup = recipeCardMarkup(recipe);
      const cached = recipeCardTemplates.get(recipe);
      if (cached?.markup === markup) template = cached.template;
      else {
        template = document.createElement('template');
        template.innerHTML = markup;
        recipeCardTemplates.set(recipe, { markup, template });
      }
    }
    return template;
  });
  replaceListIfChanged(recipesGrid, templates, () => {
    const cards = document.createDocumentFragment();
    templates.forEach(template => cards.appendChild(template.content.cloneNode(true)));
    recipesGrid.replaceChildren(cards);
  });
}

function recipeCardMarkup(recipe) {
    const totalPrepTime = recipePrepMinutes(recipe) * recipe.currentServings / recipe.baseServings;
    const totalCookTime = recipeCookMinutes(recipe) * recipe.currentServings / recipe.baseServings;
    const isScaled = recipe.currentServings !== recipe.baseServings;
    const totalCost = calculateRecipeCost(recipe);
    const costPerServing = totalCost / recipe.currentServings;
    const nutrition = calculateRecipeNutrition(recipe);
    const nutritionPerServing = {
      calories: nutritionDisplayValue(nutrition.calories, recipe.currentServings),
      protein: nutritionDisplayValue(nutrition.protein, recipe.currentServings),
      carbs: nutritionDisplayValue(nutrition.carbs, recipe.currentServings),
      fat: nutritionDisplayValue(nutrition.fat, recipe.currentServings),
      fiber: nutritionDisplayValue(nutrition.fiber, recipe.currentServings),
      sodium: nutritionDisplayValue(nutrition.sodium, recipe.currentServings)
    };
    
    return `
    <div class="recipe-card" data-recipe-id="${escapeHtml(String(recipe.id))}" onclick="handleRecipeCardClick(event, '${escJAttr(recipe.id)}')" title="Click to edit">
      ${recipe.photo ? `
        <div class="recipe-photo">
          <img src="${escapeHtml(recipe.photo)}" alt="${escapeHtml(recipe.name)}" class="recipe-image">
        </div>
      ` : `
        <div class="recipe-photo recipe-photo--ph cat-${catSlug(recipe.category)}">
          <span class="recipe-ph-icon">${getCategoryIcon(recipe.category)}</span>
        </div>
      `}
      <div class="recipe-card-header">
        <h3 class="recipe-title">${escapeHtml(recipe.name)}</h3>
        <span class="recipe-category">${escapeHtml(recipe.category)}</span>
        ${isSampleRecipe(recipe) ? '<span class="recipe-sample-badge" title="A built-in example to get you started — edit or delete it anytime">Sample</span>' : ''}
        <button class="recipe-fav-btn${recipe.favorite ? ' active' : ''}" onclick="event.stopPropagation();toggleFavorite('${escJAttr(recipe.id)}')" title="${recipe.favorite ? 'Remove from favorites' : 'Add to favorites'}" aria-label="${recipe.favorite ? 'Remove from favorites' : 'Add to favorites'}">♥</button>
      </div>
      
      <!-- Serving Size Controls -->
      <div class="serving-controls">
        <button class="serving-btn" onclick="updateServingSize('${escJAttr(recipe.id)}', ${recipe.currentServings - 1})"
                ${recipe.currentServings <= 1 ? 'disabled' : ''}>−</button>
        <div class="serving-info">
          <div class="current-servings">${escapeHtml(String(recipe.currentServings))} servings</div>
          <div class="base-servings">Base: ${escapeHtml(String(recipe.baseServings))}</div>
        </div>
        <button class="serving-btn" onclick="updateServingSize('${escJAttr(recipe.id)}', ${Number(recipe.currentServings) + 1})">+</button>
        <div class="quick-servings">
          ${[1, 2, 4, 6, 8].map(size => `
            <button class="quick-serving-btn ${recipe.currentServings === size ? 'active' : ''}"
                    onclick="updateServingSize('${escJAttr(recipe.id)}', ${size})">${size}</button>
          `).join('')}
        </div>
        ${isScaled ? `<button class="reset-servings" onclick="resetServingSize('${escJAttr(recipe.id)}')">Reset</button>` : ''}
      </div>
      
      <div class="prep-time-info">
        <div class="time-item">
          ${icon('clock')}
          <span>Prep: ${Math.round(totalPrepTime)}m</span>
          ${isScaled ? `<span class="time-per-serving">(${recipePrepMinutes(recipe)}m base)</span>` : ''}
        </div>
        <div class="time-item">
          ${icon('flame')}
          <span>Cook: ${Math.round(totalCookTime)}m</span>
          ${isScaled ? `<span class="time-per-serving">(${recipeCookMinutes(recipe)}m base)</span>` : ''}
        </div>
      </div>

      ${renderRecipeMetaStrip(recipe)}

      <div class="recipe-storage">
        <div class="storage-info">${icon('refrigerator')} Fridge: ${formatStorageLife(recipe.fridgeLife)}</div>
        <div class="storage-info">${icon('snowflake')} Freezer: ${formatStorageLife(recipe.freezerLife)}</div>
      </div>
      
      <!-- Nutrition Information -->
      <div class="recipe-nutrition">
        <div class="recipe-nutrition-title">Nutrition per serving:</div>
        <div class="nutrition-grid">
          <div class="nutrition-value">
            <span class="nutrition-value-number">${formatNutritionMetric(nutritionPerServing.calories, '')}</span>
            <span class="nutrition-value-label">cal</span>
          </div>
          <div class="nutrition-value">
            <span class="nutrition-value-number">${formatNutritionMetric(nutritionPerServing.protein, 'g')}</span>
            <span class="nutrition-value-label">protein</span>
          </div>
          <div class="nutrition-value">
            <span class="nutrition-value-number">${formatNutritionMetric(nutritionPerServing.carbs, 'g')}</span>
            <span class="nutrition-value-label">carbs</span>
          </div>
          <div class="nutrition-value">
            <span class="nutrition-value-number">${formatNutritionMetric(nutritionPerServing.fat, 'g')}</span>
            <span class="nutrition-value-label">fat</span>
          </div>
          <div class="nutrition-value">
            <span class="nutrition-value-number">${formatNutritionMetric(nutritionPerServing.fiber, 'g')}</span>
            <span class="nutrition-value-label">fiber</span>
          </div>
          <div class="nutrition-value">
            <span class="nutrition-value-number">${formatNutritionMetric(nutritionPerServing.sodium, 'mg')}</span>
            <span class="nutrition-value-label">sodium</span>
          </div>
        </div>
      </div>
      
      <!-- Cost Information -->
      ${totalCost > 0 ? `
      <div class="recipe-cost-info">
        <div class="recipe-total-cost">Total: ₱${formatQuantity(totalCost)}</div>
        <div class="recipe-cost-per-serving">₱${formatQuantity(costPerServing)} per serving</div>
      </div>
      ` : ''}
      
      <!-- Highlights -->
      ${recipe.highlights ? `
      <div class="recipe-highlights">
        ${recipe.highlights.map(highlight => `<span class="highlight-tag">${escapeHtml(highlight)}</span>`).join('')}
      </div>
      ` : ''}
      
      <!-- Ingredients visible by default; instructions stay collapsed so the grid stays scannable -->
      <div class="recipe-details">
        <div class="detail-scaler">
          <button class="detail-scaler-btn" onclick="event.stopPropagation();adjustDetailServings(event,'${escJAttr(recipe.id)}',-1)">−</button>
          <span class="detail-serving-count">${escapeHtml(String(recipe.currentServings))}</span>
          <button class="detail-scaler-btn" onclick="event.stopPropagation();adjustDetailServings(event,'${escJAttr(recipe.id)}',1)">+</button>
          <span class="detail-scaler-label"> servings</span>
        </div>
        <div class="recipe-ingredients">
          <h4>Ingredients:</h4>
          <ul class="detail-inglist">
            ${buildDetailIngList(recipe, recipe.currentServings)}
          </ul>
        </div>
      </div>
      <button type="button" class="recipe-details-toggle" onclick="toggleRecipeDetails(event)" aria-expanded="false" data-show-label="Instructions ▾" data-hide-label="Hide instructions ▴">Instructions ▾</button>
      <div class="recipe-instructions hidden">
        ${renderInstructionSteps(recipe.instructions || '')}
      </div>

      <div class="recipe-actions">
        <button class="btn btn--outline btn--sm" onclick="openEditRecipeModal('${escJAttr(recipe.id)}')">Edit</button>
        <button class="btn btn--outline btn--sm" onclick="deleteRecipe('${escJAttr(recipe.id)}')">Delete</button>
      </div>
    </div>
  `;
}

function filterRecipes() {
  renderRecipes(true);
}

function nutritionDisplayValue(totalValue, servings) {
  if (totalValue == null) return null;
  const total = Number(totalValue);
  const servingCount = Number(servings);
  if (!Number.isFinite(total) || !Number.isFinite(servingCount) || servingCount <= 0) return null;
  return Math.round(total / servingCount);
}

function formatNutritionMetric(value, suffix) {
  return Number.isFinite(value) ? value + suffix : '—';
}

function renderInstructionSteps(instructions) {
  const steps = parseInstructionSteps(instructions || '');
  if (steps.length === 0) return '<p><strong>Instructions:</strong> —</p>';
  return `
        <h4>Instructions:</h4>
        <ol class="recipe-instruction-list">
          ${steps.map(step => `<li>${escapeHtml(step)}</li>`).join('')}
        </ol>`;
}

// Weekly planner functions
// Days in fridge assuming Sunday batch cook (Monday = 1 day stored, ..., Sunday = 7)
const DAY_FRIDGE_INDEX = { Monday: 1, Tuesday: 2, Wednesday: 3, Thursday: 4, Friday: 5, Saturday: 6, Sunday: 7 };

// ── Mobile day navigator ──────────────────────────────────────────────────────
const PLANNER_DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const _todayName = ['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'][new Date().getDay()];
let mobilePlannerDay = Math.max(PLANNER_DAYS.indexOf(_todayName), 0);

function prevPlannerDay() {
  mobilePlannerDay = (mobilePlannerDay + 6) % 7;
  updateMobileDayNav();
}
function nextPlannerDay() {
  mobilePlannerDay = (mobilePlannerDay + 1) % 7;
  updateMobileDayNav();
}
function updateMobileDayNav() {
  const label = document.getElementById('mobile-day-label');
  if (label) label.textContent = PLANNER_DAYS[mobilePlannerDay];
  document.querySelectorAll('.day-column').forEach((col, i) => {
    col.classList.toggle('mobile-active', i === mobilePlannerDay);
  });
}

function willExpire(recipe, day) {
  if (recipe.fridgeLife == null) return false;
  const fridgeLife = recipe.fridgeLife;
  return fridgeLife < DAY_FRIDGE_INDEX[day];
}

function renderWeeklyPlanner() {
  const plannerGrid = document.getElementById('meal-planner');
  const days = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
  const meals = ['breakfast', 'lunch', 'dinner', 'snacks'];

  plannerGrid.innerHTML = days.map((day, i) => `
    <div class="day-column${i === mobilePlannerDay ? ' mobile-active' : ''}">
      <div class="day-header">
        <span class="day-name">${day}</span>
        <div class="day-actions">
          ${AppState.dayToCopy
            ? (AppState.dayToCopy.from === day
                ? `<button class="day-action-btn" onclick="cancelCopyDay()">Cancel</button>`
                : `<button class="day-action-btn day-action-paste" onclick="pasteDayInto('${day}')">Paste</button>`)
            : `<button class="day-action-btn" onclick="copyDay('${day}')">Copy</button>`}
          <button class="day-action-btn" onclick="clearDay('${day}')">Clear</button>
        </div>
      </div>
      ${meals.map(meal => {
        const mealData = AppState.weeklyPlan[day][meal];
        const hasRecipe = meal === 'snacks' ? mealData.length > 0 : mealData !== null;

        if (hasRecipe) {
          const recipeId = meal === 'snacks' ? mealData[0] : mealData;
          const recipe = AppState.recipes.find(r => String(r.id) === String(recipeId));
          if (recipe) {
            const totalTime = Math.round(recipeTotalMinutes(recipe) * recipe.currentServings / recipe.baseServings);
            const expired = willExpire(recipe, day);
            return `
              <div class="meal-slot has-recipe${expired ? ' expiry-warning' : ''}"
                   data-day="${day}"
                   data-meal="${meal}"
                   onclick="openRecipeSelectionModal('${day}', '${meal}')">
                <button class="remove-recipe" onclick="event.stopPropagation(); removeRecipeFromSlot('${day}', '${meal}')">×</button>
                <div class="meal-slot-label">${meal.charAt(0).toUpperCase() + meal.slice(1)}</div>
                <div class="meal-slot-content">
                  <div class="recipe-details">
                    <div class="recipe-name">${escapeHtml(recipe.name)}${expired ? ' <span class="expiry-badge" title="May expire before this day">' + icon('triangle-alert') + '</span>' : ''}</div>
                    <div class="recipe-meta">${escapeHtml(String(recipe.currentServings))} servings • ${totalTime}m</div>
                  </div>
                  <button class="slot-cooked-btn" onclick="event.stopPropagation(); markRecipeCooked('${escJAttr(recipe.id)}', this)" title="I cooked this — add to My Fridge and deduct ingredients">✓ Cooked</button>
                </div>
              </div>`;
          }
        }

        return `
          <div class="meal-slot"
               data-day="${day}"
               data-meal="${meal}"
               onclick="openRecipeSelectionModal('${day}', '${meal}')">
            <div class="meal-slot-label">${meal.charAt(0).toUpperCase() + meal.slice(1)}</div>
            <div class="meal-slot-content">
              <div class="meal-slot-empty">+ Tap to add a recipe</div>
            </div>
          </div>`;
      }).join('')}
    </div>
  `).join('');

  updateMobileDayNav();
  renderStorageAlerts();
  renderWeeklyNutritionTotals();
  renderPlannedBatches(); // this week's unscheduled batches sit above the day grid
}

function renderWeeklyNutritionTotals() {
  const el = document.getElementById('weekly-nutrition-totals');
  if (!el) return;

  const days = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
  const meals = ['breakfast', 'lunch', 'dinner', 'snacks'];
  let totals = { calories: 0, protein: 0, carbs: 0, fat: 0 };
  let anyRecipe = false;
  let anyMissing = false;

  days.forEach(day => {
    meals.forEach(meal => {
      const mealData = AppState.weeklyPlan[day][meal];
      const ids = meal === 'snacks' ? mealData : (mealData ? [mealData] : []);
      ids.forEach(id => {
        const recipe = AppState.recipes.find(r => String(r.id) === String(id));
        if (!recipe) return;
        anyRecipe = true;
        const n = calculateRecipeNutrition(recipe);
        if (!n || n.calories === 0) { anyMissing = true; return; }
        totals.calories += n.calories;
        totals.protein  += n.protein;
        totals.carbs    += n.carbs;
        totals.fat      += n.fat;
      });
    });
  });

  if (!anyRecipe) { el.innerHTML = ''; return; }

  const fmt = (v, missing) => missing && v === 0 ? '—' : Math.round(v);

  el.innerHTML = `
    <div class="weekly-nutrition-bar">
      <span class="wn-label">Weekly totals</span>
      <span class="wn-item"><strong>${fmt(totals.calories, anyMissing)}</strong> kcal</span>
      <span class="wn-item"><strong>${fmt(totals.protein, anyMissing)}</strong>g protein</span>
      <span class="wn-item"><strong>${fmt(totals.carbs, anyMissing)}</strong>g carbs</span>
      <span class="wn-item"><strong>${fmt(totals.fat, anyMissing)}</strong>g fat</span>
      ${anyMissing ? '<span class="wn-note">— = nutrition data unavailable for some recipes</span>' : ''}
    </div>`;
}

function renderStorageAlerts() {
  const el = document.getElementById('storage-alerts');
  if (!el) return;

  const days = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
  const issues = [];

  days.forEach(day => {
    const plan = AppState.weeklyPlan[day];
    const check = id => {
      const recipe = AppState.recipes.find(r => String(r.id) === String(id));
      if (recipe && willExpire(recipe, day)) {
        // Carries the same stable recipeId the source plan slot stores — deterministic,
        // never a display-name lookup — so the warning can link to the real recipe (TASK-064).
        issues.push({ recipeId: String(recipe.id), name: recipe.name, day, fridgeLife: recipe.fridgeLife });
      }
    };
    ['breakfast', 'lunch', 'dinner'].forEach(meal => { if (plan[meal]) check(plan[meal]); });
    (plan.snacks || []).forEach(check);
  });

  if (issues.length === 0) {
    el.innerHTML = '';
    return;
  }

  el.innerHTML = `
    <div class="storage-alert-banner">
      ${icon('triangle-alert')} <strong>${issues.length} recipe${issues.length > 1 ? 's' : ''} may not stay fresh until their planned day</strong>
      <ul class="storage-alert-list">${issues.map(i =>
        `<li><button type="button" class="storage-alert-recipe-link" onclick="openEditRecipeModal('${escJAttr(i.recipeId)}')">${escapeHtml(i.name)}</button> — planned ${i.day}, but only lasts ${escapeHtml(String(i.fridgeLife))}d</li>`
      ).join('')}</ul>
    </div>`;
}

function removeRecipeFromSlot(day, meal) {
  if (meal === 'snacks') {
    AppState.weeklyPlan[day][meal] = [];
  } else {
    AppState.weeklyPlan[day][meal] = null;
  }
  
  renderWeeklyPlanner();
  updateWeeklyStats();
  generateGroceryList();
  saveData();
  showSuccessMessage('Recipe removed!');
}

function copyDay(day) {
  AppState.dayToCopy = { from: day, plan: JSON.parse(JSON.stringify(AppState.weeklyPlan[day])) };
  renderWeeklyPlanner(); // re-render so each other day shows a "Paste" button
  showSuccessMessage('Copied ' + day + ' — tap "Paste" on another day.');
}

function clearDay(day) {
  showConfirmDialog(
    'Clear day?',
    '<p>Are you sure you want to clear all meals for ' + escapeHtml(day) + '?</p>',
    'Clear Day',
    'Cancel',
    function() {
      AppState.weeklyPlan[day] = { breakfast: null, lunch: null, dinner: null, snacks: [] };
      renderWeeklyPlanner();
      updateWeeklyStats();
      generateGroceryList();
      saveData();
      showSuccessMessage(`${day} cleared!`);
    }
  );
}

function showSuccessMessage(message) {
  const existingMessage = document.querySelector('.success-message');
  if (existingMessage) {
    existingMessage.remove();
  }
  
  const messageEl = document.createElement('div');
  messageEl.className = 'success-message';
  messageEl.textContent = message;
  document.body.appendChild(messageEl);
  
  setTimeout(() => messageEl.classList.add('show'), 100);
  setTimeout(() => {
    messageEl.classList.remove('show');
    setTimeout(() => messageEl.remove(), 300);
  }, 3000);
}

function openRecipeSelectionModal(day, meal) {
  AppState.selectedMealSlot = { day, meal };
  AppState.selectedPlannerDays = [day]; // default: just the day you clicked

  const modal = document.getElementById('recipe-selection-modal');
  const title = document.getElementById('recipe-selection-title');
  const search = document.getElementById('recipe-modal-search');

  title.textContent = `Add to ${meal.charAt(0).toUpperCase() + meal.slice(1)}`;
  if (search) search.value = '';

  renderPlannerDayPicker();
  renderRecipeSelectionGrid();
  modal.classList.remove('hidden');
  if (search) setTimeout(function() { search.focus(); }, 50);
}

// Day chips in the picker: pick which days this recipe will be added to.
function renderPlannerDayPicker() {
  var el = document.getElementById('recipe-selection-days');
  if (!el) return;
  var sel = AppState.selectedPlannerDays || [];
  var allOn = sel.length === PLANNER_DAYS.length;
  var html = '<span class="planner-day-picker-label">Add to:</span>';
  PLANNER_DAYS.forEach(function(d) {
    var on = sel.indexOf(d) >= 0;
    html += '<button type="button" class="planner-day-chip' + (on ? ' active' : '') +
            '" onclick="togglePlannerDay(\'' + d + '\')">' + d.slice(0, 3) + '</button>';
  });
  html += '<button type="button" class="planner-day-chip planner-day-all' + (allOn ? ' active' : '') +
          '" onclick="toggleAllPlannerDays()">All week</button>';
  el.innerHTML = html;
}

function togglePlannerDay(day) {
  var sel = AppState.selectedPlannerDays || [];
  var i = sel.indexOf(day);
  if (i >= 0) {
    if (sel.length > 1) sel.splice(i, 1); // keep at least one day selected
  } else {
    sel.push(day);
  }
  AppState.selectedPlannerDays = sel;
  renderPlannerDayPicker();
}

function toggleAllPlannerDays() {
  var sel = AppState.selectedPlannerDays || [];
  if (sel.length === PLANNER_DAYS.length) {
    AppState.selectedPlannerDays = [AppState.selectedMealSlot.day];
  } else {
    AppState.selectedPlannerDays = PLANNER_DAYS.slice();
  }
  renderPlannerDayPicker();
}

function recipeSelectionCard(recipe) {
  const totalTime = Math.round(recipeTotalMinutes(recipe) * recipe.currentServings / recipe.baseServings);
  const costPerServing = calculateRecipeCost(recipe) / recipe.currentServings;
  return `
    <div class="recipe-selection-card" onclick="selectRecipeForPlanning('${escJAttr(recipe.id)}')">
      <div class="recipe-icon">${getCategoryIcon(recipe.category)}</div>
      <div class="recipe-title">${escapeHtml(recipe.name)}</div>
      <div class="recipe-meta">${escapeHtml(recipe.category)}</div>
      <div class="recipe-stats">
        <span>${escapeHtml(String(recipe.currentServings))} servings</span>
        <span>${totalTime}m</span>
        ${costPerServing > 0 ? `<span>₱${formatQuantity(costPerServing)}</span>` : ''}
      </div>
    </div>`;
}

function renderRecipeSelectionGrid() {
  const grid = document.getElementById('recipe-selection-grid');
  const searchTerm = document.getElementById('recipe-modal-search').value.toLowerCase();

  const filtered = AppState.recipes.filter(recipe =>
    recipe.name.toLowerCase().includes(searchTerm) ||
    recipe.category.toLowerCase().includes(searchTerm)
  );

  let html = '';

  // Recently-used recipes pinned at the top for one-tap adding (only when not searching).
  if (!searchTerm) {
    const recents = (AppState.recentRecipes || [])
      .map(id => AppState.recipes.find(r => String(r.id) === String(id)))
      .filter(Boolean)
      .slice(0, 6);
    if (recents.length) {
      html += '<div class="recipe-selection-group-label">' + icon('star') + ' Recent</div>';
      html += recents.map(recipeSelectionCard).join('');
      html += '<div class="recipe-selection-group-label">All recipes</div>';
    }
  }

  if (filtered.length === 0 && !html) {
    grid.innerHTML = '<p style="text-align: center; color: var(--color-text-secondary);">No recipes found. Try a different search term.</p>';
    return;
  }

  html += filtered.map(recipeSelectionCard).join('');
  grid.innerHTML = html;
}

function getCategoryIcon(category) {
  const icons = {
    'Breakfast': '🥞',
    'Main Dish': '🍽️',
    'Snack': '🥜',
    'Dessert': '🍰',
    'Soup': '🍲',
    'Salad': '🥗'
  };
  return icons[category] || '🍴';
}

// Category → CSS-safe slug for the colored recipe-cover gradients.
function catSlug(category) {
  return String(category || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '');
}

function selectRecipeForPlanning(recipeId) {
  if (!AppState.selectedMealSlot) {
    showSuccessMessage('Please select a meal slot first.');
    return;
  }

  const { day, meal } = AppState.selectedMealSlot;
  const recipe = AppState.recipes.find(r => String(r.id) === String(recipeId));
  const days = (AppState.selectedPlannerDays && AppState.selectedPlannerDays.length)
    ? AppState.selectedPlannerDays : [day];

  // Assign to every selected day for this meal.
  days.forEach(function(d) {
    if (meal === 'snacks') {
      if (!AppState.weeklyPlan[d][meal].includes(recipeId)) {
        AppState.weeklyPlan[d][meal].push(recipeId);
      }
    } else {
      AppState.weeklyPlan[d][meal] = recipeId;
    }
  });

  recordRecentRecipe(recipeId);

  document.getElementById('recipe-selection-modal').classList.add('hidden');
  renderWeeklyPlanner();
  updateWeeklyStats();
  generateGroceryList();
  saveData();

  const where = days.length === 1 ? days[0]
    : (days.length === 7 ? 'every day' : days.length + ' days');
  showSuccessMessage(`${recipe ? recipe.name : 'Recipe'} added to ${meal} (${where})!`);

  AppState.selectedMealSlot = null;
  AppState.selectedPlannerDays = [];
}

function getRecipeName(recipeId) {
  const recipe = AppState.recipes.find(r => String(r.id) === String(recipeId));
  return recipe ? recipe.name : 'Unknown Recipe';
}

function clearWeeklyPlan() {
  showConfirmDialog(
    'Clear weekly plan?',
    '<p>Are you sure you want to clear the entire weekly plan?</p>',
    'Clear Plan',
    'Cancel',
    function() {
      Object.keys(AppState.weeklyPlan).forEach(day => {
        AppState.weeklyPlan[day] = { breakfast: null, lunch: null, dinner: null, snacks: [] };
      });
      renderWeeklyPlanner();
      updateWeeklyStats();
      generateGroceryList();
      saveData();
    }
  );
}

function updateWeeklyStats() {
  let totalPrepTime = 0;
  let totalCookTime = 0;
  let plannedMeals = 0;
  
  Object.keys(AppState.weeklyPlan).forEach(day => {
    Object.keys(AppState.weeklyPlan[day]).forEach(meal => {
      const mealData = AppState.weeklyPlan[day][meal];
      
      if (meal === 'snacks') {
        mealData.forEach(recipeId => {
          const recipe = AppState.recipes.find(r => String(r.id) === String(recipeId));
          if (recipe) {
            const scale = recipe.currentServings / recipe.baseServings;
            totalPrepTime += recipePrepMinutes(recipe) * scale;
            totalCookTime += recipeCookMinutes(recipe) * scale;
            plannedMeals++;
          }
        });
      } else if (mealData) {
        const recipe = AppState.recipes.find(r => String(r.id) === String(mealData));
        if (recipe) {
          const scale = recipe.currentServings / recipe.baseServings;
          totalPrepTime += recipePrepMinutes(recipe) * scale;
          totalCookTime += recipeCookMinutes(recipe) * scale;
          plannedMeals++;
        }
      }
    });
  });
  
  document.getElementById('total-prep-time').textContent = `${Math.round(totalPrepTime)} min`;
  document.getElementById('total-cook-time').textContent = `${Math.round(totalCookTime)} min`;
  document.getElementById('planned-meals').textContent = plannedMeals;
}

// A required line needs a check only when every available lot that satisfies it
// is a "check" lot (D-088) the user has not confirmed today.
function lotNeedsCheck(p) {
  return !isKeptToday(p) && pantryDateSignal(p).kind === 'check';
}

function cookCheckNote(names) {
  return 'check ' + names.join(', ') + ' first';
}

function cookCheckNotesByRecipe(cookable) {
  var notes = new Map();
  cookable.forEach(function(c) {
    if (c.needsCheck?.length) notes.set(String(c.recipe.id), cookCheckNote(c.needsCheck));
  });
  return notes;
}

// Cook Now counts required lines. A swap can cover a gap without counting as a match.
function getCookableRecipes() {
  if (!AppState.pantry.length || !AppState.recipes.length) return [];
  var availablePantry = AppState.pantry.filter(pantryLotAvailable);
  const checkLots = new Set(availablePantry.filter(lotNeedsCheck));
  // Share repeated ingredient queries within this pass. The next render reads
  // current stock, keep confirmations and the household's current day again.
  const matchesByName = new Map();
  const swapsByName = new Map();

  var results = [];
  AppState.recipes.forEach(function(recipe) {
    var ings = recipe.baseIngredients || [];
    if (ings.length < 2) return;
    var requiredTotal = 0;
    var matched = 0;
    var missingIngredients = [];
    var swaps = [];
    var optionalMissing = [];
    var needsCheck = new Set();
    ings.forEach(function(ing) {
      var role = ingredientLineRole(ing);
      if (role === 'water') return;

      let match = matchesByName.get(ing.name);
      if (!match) {
        const alternatives = ingredientAlternatives(ing.name);
        const lots = availablePantry.filter(p => alternatives.some(name => ingredientNamesMatch(name, p.name)));
        match = { alternatives, have: lots.length > 0 || alternatives.some(name => WATER_INGREDIENT_LINE.test(name)),
          check: lots.every(p => checkLots.has(p)) ? lots : [] };
        matchesByName.set(ing.name, match);
      }
      if (role !== 'required') {
        if (!match.have) optionalMissing.push(ing.name);
        return;
      }

      requiredTotal++;
      if (match.have) {
        matched++;
        match.check.forEach(p => needsCheck.add(p.name));
        return;
      }

      if (!swapsByName.has(ing.name)) swapsByName.set(ing.name,
        availablePantry.find(p => match.alternatives.some(name => ingredientSwapMatch(name, p.name))));
      var swapLot = swapsByName.get(ing.name);
      if (swapLot) swaps.push({ need: ing.name, use: swapLot.name });
      else missingIngredients.push(ing.name);
    });
    var missing = missingIngredients.length;
    if (requiredTotal >= 2 && missing <= 2 && matched >= 1) {
      results.push({
        recipe: recipe, matched: matched, total: ings.length, missing: missing,
        missingIngredients: missingIngredients, requiredTotal: requiredTotal,
        swaps: swaps, optionalMissing: optionalMissing, needsCheck: Array.from(needsCheck),
        tier: missing > 0 ? 'buy' : needsCheck.size > 0 ? 'check' : swaps.length > 0 ? 'swap' : 'ready'
      });
    }
  });

  return results.sort(function(a, b) {
    return a.missing - b.missing || a.swaps.length - b.swaps.length || b.matched - a.matched;
  });
}

function renderHomeFavorites() {
  var el = document.getElementById('home-favorites');
  if (!el) return;
  var favorites = AppState.recipes.filter(function(r) { return r.favorite === true; });
  var planned = new Set(normalizePlannedBatches(AppState.plannedBatches).map(function(b) { return b.recipeId; }));
  var cards = favorites.map(function(r) {
    var id = escJAttr(String(r.id));
    var added = planned.has(String(r.id));
    return '<article class="home-favorite-card">' +
      '<div class="batch-info">' +
        '<button type="button" class="batch-name batch-name-btn home-favorite-name" onclick="openRecipeDetailsModal(\'' + id + '\')" aria-label="View ' + escapeHtml(r.name) + ' recipe details">' + escapeHtml(r.name) + '</button>' +
        '<span class="batch-meta">' + escapeHtml(r.category) + '</span>' +
      '</div>' +
      '<button type="button" class="recipe-fav-btn active" onclick="toggleFavorite(\'' + id + '\')" aria-label="Remove ' + escapeHtml(r.name) + ' from favorites" aria-pressed="true" title="Remove from favorites">♥</button>' +
      '<button type="button" class="btn btn--secondary btn--sm" onclick="addPlannedBatch(\'' + id + '\')"' + (added ? ' disabled' : '') + '>' + (added ? 'Added to Plan' : 'Add to Plan') + '</button>' +
      '</article>';
  }).join('');
  el.innerHTML = '<h2 class="recipe-title" id="home-favorites-title">❤️ My Favorites</h2>' +
    (favorites.length ? '<div class="home-favorites-grid">' + cards + '</div>' :
      '<p class="home-favorites-empty">Tap the heart on a recipe to keep your favorites here.</p>');
}

function renderDashboard() {
  return withHouseholdRender(renderDashboardContent);
}

// Home controls are view state only; cloud/local refreshes never reset them.
var homeFoodView = { type: 'ready', storage: 'all', search: '' };

function homeFoodRecords() {
  return (AppState.cookedMeals || []).map(function(m) {
    var signal = MealPrepFoodSafety.cookedDateSignal(m, todayISO());
    var meta = signal.daysLeft == null ? 'Check cooked date before use' : signal.daysLeft < 0 ? (m.storage === 'freezer' ? 'Check before use · freezer quality window passed' : 'Do not use · past safe fridge time') : readyFoodMetaLine(m);
    return { kind: 'meal', id: String(m.id), name: m.name, storage: m.storage || 'fridge', meta: meta + (m.cookedDate ? ' · cooked ' + m.cookedDate : '') };
  }).concat((AppState.preparedFlavors || []).map(function(p) {
    var f = findFlavor(p.flavorId);
    return { kind: 'prep', id: String(p.id), name: f ? f.name : 'Prepared flavor (library entry missing)', storage: p.storage || 'fridge', meta: formatPortions(p.portionsRemaining) + (MealPrepFoodSafety.stockCalendarDay(p.expiresAt) == null ? ' · Check expiry before use' : p.expiresAt < todayISO() ? ' · Do not use · recorded expiry passed' : ' · expires ' + p.expiresAt) };
  }), (AppState.pantry || []).map(function(p) {
    var signal = pantryDateSignal(p);
    var useBy = pantryUseByInfo(p, signal);
    // Same display condition as Kitchen's buildPantryItem().
    if (useBy && signal.daysLeft != null && useBy.daysLeft > signal.daysLeft) useBy = null;
    var storage = p.storage || inferStorage(p.name, p.category);
    return { kind: 'pantry', id: String(p.id), name: p.name, storage: storage === 'counter' ? 'pantry' : storage, meta: (isStaple(p) ? p.stockLevel || 'empty' : (p.quantity == null ? 'Amount unknown' : p.quantity + ' ' + (p.unit || ''))) + (signal.safety ? ' · ' + pantrySafetyLabel(signal) : signal.kind === 'check' ? ' · Check before use' : '') + (useBy ? ' · Use by ' + formatShortDate(useBy.date) : '') };
  }));
}

function setHomeFoodFilter(key, value) {
  homeFoodView[key] = value;
  renderHomeFoodContents();
}

function openHomeUsedFood() {
  homeFoodView = { type: 'everything', storage: 'all', search: '' };
  renderDashboard();
  document.getElementById('home-food-search').focus();
}

function renderHomeFoodContents() {
  var list = document.getElementById('home-food-list');
  if (!list) return;
  var base = homeFoodRecords().filter(function(row) {
    return homeFoodView.type === 'everything' || (homeFoodView.type === 'ready' ? row.kind === 'meal' && MealPrepFoodSafety.cookedMealAvailable(findCookedMeal(row.id), todayISO()) : row.kind !== 'meal');
  });
  document.querySelectorAll('[data-home-type]').forEach(function(b) { b.setAttribute('aria-pressed', b.dataset.homeType === homeFoodView.type); });
  document.querySelectorAll('[data-home-storage]').forEach(function(b) {
    var key = b.dataset.homeStorage;
    b.setAttribute('aria-pressed', key === homeFoodView.storage);
    b.textContent = (key === 'all' ? 'All' : key.charAt(0).toUpperCase() + key.slice(1)) + ' ' + base.filter(function(r) { return key === 'all' || r.storage === key; }).length;
  });
  var rows = base.filter(function(row) { return (homeFoodView.storage === 'all' || row.storage === homeFoodView.storage) && String(row.name || '').toLowerCase().includes(homeFoodView.search.toLowerCase()); });
  document.getElementById('home-food-count').textContent = rows.length + ' items';
  list.classList.toggle('dash-card--ready', homeFoodView.type === 'ready' && rows.length > 0);
  list.innerHTML = rows.map(function(row) {
    var hint = row.kind === 'meal' ? readyFoodBalanceHint(findCookedMeal(row.id)) : '';
    return '<div class="home-food-row dash-ready-row"><div><strong class="dash-ready-name">' + escapeHtml(row.name || 'Unnamed food') + '</strong><div class="dash-ready-meta">' + escapeHtml(row.meta + (row.kind === 'meal' ? '' : ' · ' + row.storage)) + '</div>' + (hint ? '<span class="dash-ready-hint balanced-plate-hint">' + escapeHtml(hint) + '</span>' : '') + '</div><button class="btn btn--outline" onclick="openHomeFoodActions(\'' + row.kind + '\',\'' + escJAttr(row.id) + '\')" aria-label="Actions for ' + escapeHtml(row.name || 'Unnamed food') + '">Actions</button></div>';
  }).join('') || '<p>No food matches. Choose another filter or clear your search.</p>';
}

function renderHomeFoodCard() {
  return '<section class="dash-card home-food"><h2>Your food</h2><div class="home-food-controls">' +
    [['ready', 'Ready meals'], ['ingredients', 'Ingredients & prep'], ['everything', 'Everything']].map(function(pair) { return '<button class="btn btn--outline" data-home-type="' + pair[0] + '" onclick="setHomeFoodFilter(\'type\',\'' + pair[0] + '\')">' + pair[1] + '</button>'; }).join('') +
    '</div><div class="home-food-controls">' + ['all', 'fridge', 'freezer', 'pantry'].map(function(key) { return '<button class="btn btn--outline" data-home-storage="' + key + '" onclick="setHomeFoodFilter(\'storage\',\'' + key + '\')"></button>'; }).join('') +
    '</div><label for="home-food-search">Search your food</label><input class="form-control" id="home-food-search" type="search" value="' + escapeHtml(homeFoodView.search) + '" oninput="setHomeFoodFilter(\'search\',this.value)"><p id="home-food-count" role="status"></p><div id="home-food-list"></div></section>';
}

function openHomeFoodActions(kind, id) {
  var dialog = document.getElementById('home-food-dialog');
  if (!dialog) {
    dialog = document.createElement('dialog');
    dialog.id = 'home-food-dialog';
    dialog.className = 'dash-card home-food-dialog';
    document.body.appendChild(dialog);
    dialog.addEventListener('close', function() { setTimeout(function() { document.getElementById('home-food-search')?.focus(); }, 0); });
  }
  var row = homeFoodRecords().find(function(r) { return r.kind === kind && r.id === id; });
  if (!row) return;
  dialog.setAttribute('aria-label', row.name);
  var actions = '<label>' + (kind === 'meal' ? 'Portions used' : 'Amount used') + '<input class="form-control" id="home-use-amount" type="number" min="0" step="' + (kind === 'pantry' ? 'any' : '1') + '" value="1"></label><p>' + (kind === 'pantry' ? 'Use the recorded unit. Unknown stock and food needing a safety check cannot be used here.' : 'Whole portions only. Consumption cannot be undone.') + '</p><button class="btn btn--primary" id="home-confirm-use">Confirm use</button>' + (kind === 'meal' ? '<button class="btn btn--outline" id="home-move-food">Move storage</button>' : '');
  dialog.innerHTML = '<h2>' + escapeHtml(row.name) + '</h2><p>' + escapeHtml(row.meta + ' · ' + row.storage) + '</p>' + actions + '<p role="alert" id="home-food-error"></p><form method="dialog"><button class="btn btn--outline">Close</button></form>';
  var user = AppState.currentUser && AppState.currentUser.uid;
  var snapshot = JSON.stringify(findCookedMeal(id));
  if (kind === 'pantry') {
    var move = document.createElement('button');
    move.className = 'btn btn--outline'; move.textContent = 'Move storage';
    move.onclick = function() { openHomePantryStorage(id); };
    dialog.querySelector('form').before(move);
  }
  if (kind === 'pantry') {
    var unitButton = document.createElement('button');
    unitButton.className = 'btn btn--outline'; unitButton.textContent = 'Correct unit';
    unitButton.onclick = function() { openHomeStockCorrection(kind, id, 'unit'); };
    dialog.querySelector('form').before(unitButton);
  }
  if (kind === 'prep') {
    var movePrep = document.createElement('button');
    movePrep.className = 'btn btn--outline'; movePrep.textContent = 'Move storage';
    var prepBefore = JSON.stringify(findPreparedFlavor(id));
    var frozenPrep = findPreparedFlavor(id)?.storage === 'freezer';
    if (frozenPrep) {
      var expiryLabel = document.createElement('label');
      expiryLabel.innerHTML = 'Confirmed fridge expiry (cannot extend recorded expiry)<input class="form-control" id="home-prep-fridge-expiry" type="date">';
      dialog.querySelector('form').before(expiryLabel);
    }
    movePrep.onclick = function() {
      var pf = findPreparedFlavor(id);
      var fridgeExpiry = dialog.querySelector('#home-prep-fridge-expiry')?.value;
      if (!pf || AppState.preparedFlavors.filter(function(p) { return String(p.id) === id; }).length !== 1 || ownTombstone(ensureDeletions().preparedFlavors, id) || JSON.stringify(pf) !== prepBefore || (AppState.currentUser && AppState.currentUser.uid) !== user || (AppState.currentUser && !AppState.cloudReady) || MealPrepFoodSafety.stockCalendarDay(pf.expiresAt) == null || pf.expiresAt < todayISO() || (frozenPrep && (MealPrepFoodSafety.stockCalendarDay(fridgeExpiry) == null || fridgeExpiry < todayISO() || fridgeExpiry > pf.expiresAt))) {
        document.getElementById('home-food-error').textContent = 'Move refused: check current stock and its recorded expiry first.'; return;
      }
      // Prepared flavors have an explicit expiry, no thaw clock. Never extend it.
      var previous = Object.assign({}, pf);
      if (frozenPrep) pf.expiresAt = fridgeExpiry;
      pf.storage = pf.storage === 'freezer' ? 'fridge' : 'freezer'; stampUpdated(pf); saveData();
      if (!AppState.lastLocalSaveSucceeded) { Object.assign(pf, previous); document.getElementById('home-food-error').textContent = 'Could not save. Nothing was changed.'; return; }
      dialog.close(); renderPreparedFlavors(); renderDashboard(); refreshFreshnessAlerts();
      showSuccessMessage('Moved ' + escapeHtml(row.name) + ' to ' + pf.storage + '. Recorded expiry remains ' + pf.expiresAt + '.');
    };
    dialog.querySelector('form').before(movePrep);
  }
  if (kind === 'meal') {
    dialog.querySelector('#home-confirm-use').onclick = function() {
      var meal = findCookedMeal(id);
      var amount = Number(document.getElementById('home-use-amount').value);
      if ((AppState.currentUser && AppState.currentUser.uid) !== user || (AppState.currentUser && !AppState.cloudReady) || (AppState.cookedMeals || []).filter(function(m) { return String(m.id) === id; }).length !== 1 || ownTombstone(ensureDeletions().cookedMeals, id) || JSON.stringify(meal) !== snapshot) {
        document.getElementById('home-food-error').textContent = 'Food or account changed. Close and reopen to check the current amount.'; return;
      }
      if (!homeMealUsable(meal) || !Number.isInteger(amount) || amount < 1 || amount > meal.portionsRemaining || !Number.isInteger(meal.portionsRemaining)) {
        document.getElementById('home-food-error').textContent = 'Use a whole number within the remaining portions. Food needs a valid safe cooked date and storage.'; return;
      }
      useCookedPortion(id, amount);
      if (AppState.lastLocalSaveSucceeded) dialog.close();
    };
    dialog.querySelector('#home-move-food').onclick = function() {
      var meal = findCookedMeal(id);
      var destination = meal && meal.storage === 'freezer' ? 'fridge' : 'freezer';
      var next = Object.assign({}, meal, { storage: destination });
      if ((AppState.currentUser && AppState.currentUser.uid) !== user || (AppState.currentUser && !AppState.cloudReady) || AppState.cookedMeals.filter(function(m) { return String(m.id) === id; }).length !== 1 || ownTombstone(ensureDeletions().cookedMeals, id) || JSON.stringify(meal) !== snapshot || !homeMealUsable(meal) || !homeMealUsable(next)) {
        document.getElementById('home-food-error').textContent = 'Move refused: food changed or is unsafe in its current or destination storage. The original cooked date must remain valid.'; return;
      }
      var previous = Object.assign({}, meal);
      meal.storage = destination; stampUpdated(meal); saveData();
      if (!AppState.lastLocalSaveSucceeded) { Object.assign(meal, previous); document.getElementById('home-food-error').textContent = 'Could not save. Nothing was changed.'; return; }
      renderCookedMeals(); refreshFreshnessAlerts();
      renderDashboard();
      dialog.close();
    };
  } else {
    var collection = kind === 'prep' ? 'preparedFlavors' : 'pantry';
    var current = function() { return (AppState[collection] || []).filter(function(p) { return String(p.id) === id; }); };
    var before = JSON.stringify(current());
    var correcting = false;
    var blocked = current().length === 1 ? homeUseBlock(kind, current()[0]) : '';
    var useButton = dialog.querySelector('#home-confirm-use');
    var useLabel = dialog.querySelector('#home-use-amount').parentElement;
    var useNote = useLabel.nextElementSibling;
    if (blocked) {
      useButton.style.display = useLabel.style.display = 'none';
      useNote.textContent = blocked;
    }
    var correctButton = document.createElement('button');
    correctButton.className = 'btn btn--outline'; correctButton.textContent = 'Correct quantity';
    correctButton.onclick = function() {
      correcting = true;
      useButton.style.display = useLabel.style.display = '';
      useNote.textContent = (blocked ? blocked + ' ' : '') + 'Inventory correction only. It does not make food safe to use.';
      var amountInput = dialog.querySelector('#home-use-amount');
      amountInput.parentElement.firstChild.textContent = 'Correct amount';
      var item = current()[0];
      amountInput.value = item ? (kind === 'prep' ? item.portionsRemaining : item.quantity) : '';
      dialog.querySelector('#home-confirm-use').textContent = 'Confirm correction';
      amountInput.focus();
    };
    dialog.querySelector('form').before(correctButton);
    dialog.querySelector('#home-confirm-use').onclick = function() {
      var matches = current();
      var item = matches[0];
      var amount = Number(document.getElementById('home-use-amount').value);
      var count = item && (kind === 'prep' ? item.portionsRemaining : item.quantity);
      var errorEl = document.getElementById('home-food-error');
      var action = correcting ? 'Correction' : 'Use';
      if ((AppState.currentUser && AppState.currentUser.uid) !== user || (AppState.currentUser && !AppState.cloudReady) || ownTombstone(ensureDeletions()[collection], id) || JSON.stringify(matches) !== before || matches.length !== 1) {
        errorEl.textContent = action + ' refused: the food or account changed, or is still loading. Close and reopen.'; return;
      }
      // Correcting the recorded amount is not eating it: the use-safety rules apply to use only.
      var refusal = correcting ? '' : homeUseBlock(kind, item);
      if (!correcting && !refusal && kind === 'pantry' && !(typeof item.unit === 'string' && item.unit.trim().length > 0)) refusal = 'Record its unit with Correct unit first.';
      if (refusal) { errorEl.textContent = 'Use refused: ' + refusal; return; }
      if ((correcting ? !document.getElementById('home-use-amount').value.trim() : !Number.isFinite(count)) || !Number.isFinite(amount) || (correcting ? amount < 0 : amount <= 0 || amount > count) || (kind === 'prep' && (!Number.isInteger(amount) || amount > PORTION_COUNT_MAX || !(Number.isInteger(item.portionsInitial) && (item.portionsInitial >= count || count == null))))) {
        errorEl.textContent = action + ' refused: ' + (correcting ? 'enter an amount of 0 or more' + (kind === 'prep' ? ', in whole portions up to ' + PORTION_COUNT_MAX : '') + '.' : 'enter an amount above 0 and no more than what is left.'); return;
      }
      var previous = pantrySyncCopy(AppState[collection]);
      var previousDeletions = pantrySyncCopy(normalizeDeletions(AppState.deletions));
      var remaining = correcting ? amount : count - amount;
      if (kind === 'prep' && remaining === 0) AppState[collection] = AppState[collection].filter(function(p) { return p !== item; });
      else {
        var historyWasCurrent = typeof item.historyAt === 'string' && item.historyAt.length > 0 && item.historyAt === item.updatedAt;
        item[kind === 'prep' ? 'portionsRemaining' : 'quantity'] = remaining;
        if (kind === 'prep') item.portionsInitial = Math.max(item.portionsInitial, remaining);
        stampUpdated(item);
        if (kind === 'pantry' && historyWasCurrent) item.historyAt = item.updatedAt;
      }
      saveData();
      if (!AppState.lastLocalSaveSucceeded) {
        AppState[collection] = previous;
        AppState.deletions = previousDeletions;
        document.getElementById('home-food-error').textContent = 'Could not save. Nothing was changed.';
        return;
      }
      dialog.close();
      renderDashboard(); renderPantry(); renderPreparedFlavors(); refreshFreshnessAlerts();
      showSuccessMessage((correcting ? 'Corrected ' : 'Recorded use of ') + escapeHtml(row.name) + ' — ' + remaining + ' remaining.');
    };
  }
  dialog.showModal();
  if (kind === 'pantry' && isStaple(AppState.pantry.find(function(p) { return String(p.id) === id; }))) {
    openHomeStockCorrection(kind, id, 'stockLevel');
  } else if (kind === 'meal') {
    var correction = document.createElement('button');
    correction.className = 'btn btn--outline'; correction.textContent = 'Correct quantity';
    correction.onclick = function() { openHomeStockCorrection(kind, id, 'portionsRemaining'); };
    dialog.querySelector('form').before(correction);
  }
}

// Why a pantry lot or prepared flavor cannot be used right now ('' when it can). This is the
// use gate for the Home Actions dialog; a pantry unit is checked separately (Correct unit).
function homeUseBlock(kind, item) {
  if (kind === 'prep') {
    if (MealPrepFoodSafety.stockCalendarDay(item.expiresAt) == null) return 'No valid expiry date is recorded. Check it in Kitchen before using.';
    if (item.expiresAt < todayISO()) return 'Its recorded expiry (' + item.expiresAt + ') has passed. Do not use it; discard it and set the amount to 0.';
    if (!Number.isFinite(item.portionsRemaining)) return 'Portions unknown. Record them with Correct quantity first.';
    if (!(Number.isInteger(item.portionsInitial) && item.portionsInitial >= item.portionsRemaining)) return 'Its portion record is inconsistent. Check it in Kitchen.';
    return '';
  }
  var signal = pantryDateSignal(item);
  var frozen = (item.storage || inferStorage(item.name, item.category)) === 'freezer';
  if (signal.safety === 'unknown-date') return 'No bought date is recorded. Add it in Kitchen before using.';
  if (signal.safety === 'unsafe-before-freeze') return 'Its fridge time ran out before it was frozen. Do not use it.';
  if (signal.safety === 'refrozen-after-quick-thaw') return 'It was refrozen after a quick thaw. Do not use it.';
  if (signal.safety === 'unsafe-storage') return 'This food was kept on the counter. Do not use it.';
  if (signal.safety) return 'Past safe fridge time. Do not use it; if the dates are wrong, fix them in Kitchen.';
  if (signal.kind === 'expired') return 'Past its printed expiry date. Do not use it; if the date is wrong, fix it in Kitchen.';
  if (frozen) return 'Frozen. ' + (item.dateMode === 'expiry' || item.expiryDate ? 'Check its printed date in Kitchen before thawing.' : 'Thaw it with Move storage before using.');
  if (signal.kind === 'check' || (signal.daysLeft != null && signal.daysLeft < 0)) return 'Past its estimated or best-before date. Check it in Kitchen before using.';
  if (Number.isFinite(item.quantity) && item.quantity <= 0) return 'None left. If you still have some, record it with Correct quantity.';
  if (!pantryLotAvailable(item)) return 'Recorded as out of stock. Check it in Kitchen.';
  if (isStaple(item)) return 'This item is tracked by stock level, not amount.';
  if (!Number.isFinite(item.quantity)) return 'Amount unknown. Record it with Correct quantity first.';
  return '';
}

// Corrections change inventory counts, never append or rewrite consumption facts.
function openHomeStockCorrection(kind, id, field) {
  var collection = kind === 'meal' ? 'cookedMeals' : 'pantry';
  var matches = function() { return AppState[collection].filter(function(p) { return String(p.id) === id; }); };
  var rows = matches();
  if (rows.length !== 1) return;
  var item = rows[0];
  var before = JSON.stringify(item);
  var uid = AppState.currentUser && AppState.currentUser.uid;
  var dialog = document.getElementById('home-food-dialog');
  var label = field === 'unit' ? 'Recorded unit' : field === 'stockLevel' ? 'Stock level' : 'Correct portions';
  var control = field === 'stockLevel' ? '<select id="home-correction" class="form-control"><option value="full">Full</option><option value="low">Low</option><option value="empty">Out</option></select>' : '<input id="home-correction" class="form-control" type="' + (field === 'unit' ? 'text' : 'number') + '" min="0" step="1">';
  dialog.innerHTML = '<h2>Correct ' + escapeHtml(item.name) + '</h2><label>' + label + control + '</label><p>Inventory correction only. Recorded consumption stays unchanged.</p><p role="alert" id="home-food-error"></p><button class="btn btn--primary" id="home-save-correction">Confirm ' + (field === 'unit' ? 'unit' : 'correction') + '</button><form method="dialog"><button class="btn btn--outline">Cancel</button></form>';
  var input = dialog.querySelector('#home-correction');
  input.setAttribute('aria-label', label);
  input.value = item[field] == null ? '' : item[field];
  input.focus();
  dialog.querySelector('#home-save-correction').onclick = function() {
    var value = field === 'portionsRemaining' ? Number(input.value) : input.value.trim();
    var current = matches();
    if ((AppState.currentUser && AppState.currentUser.uid) !== uid || (AppState.currentUser && !AppState.cloudReady) || current.length !== 1 || JSON.stringify(current[0]) !== before || ownTombstone(ensureDeletions()[collection], id) ||
        (field === 'unit' && (!value || value.length > 40)) ||
        (field === 'stockLevel' && (!isStaple(item) || !['full', 'low', 'empty'].includes(value))) ||
        (field === 'portionsRemaining' && (!input.value.trim() || !Number.isInteger(value) || value < 0 || value > PORTION_COUNT_MAX || !cookedMealTracksPortions(item)))) {
      dialog.querySelector('#home-food-error').textContent = 'Correction refused: check the value and reopen if food or account changed.'; return;
    }
    var previous = Object.assign({}, item);
    var previousRows = pantrySyncCopy(AppState[collection]);
    var previousDeletions = pantrySyncCopy(normalizeDeletions(AppState.deletions));
    var historyWasCurrent = item.historyAt && item.historyAt === item.updatedAt;
    item[field] = value;
    // The initial total must still include every immutable consumed portion.
    if (field === 'portionsRemaining') {
      var consumed = (AppState.mealConsumptions || []).filter(function(f) { return f.cookedMealId === id; }).reduce(function(n, f) { return n + f.portionsConsumed; }, 0);
      if (value + consumed > PORTION_COUNT_MAX) { Object.assign(item, previous); dialog.querySelector('#home-food-error').textContent = 'Correction exceeds the supported portion total.'; return; }
      item.initialPortions = Math.max(1, value + consumed);
    }
    stampUpdated(item);
    if (historyWasCurrent) item.historyAt = item.updatedAt;
    saveData();
    if (!AppState.lastLocalSaveSucceeded) { AppState[collection] = previousRows; AppState.deletions = previousDeletions; dialog.querySelector('#home-food-error').textContent = 'Could not save. Nothing was changed.'; return; }
    dialog.close(); renderDashboard(); renderCookedMeals(); renderPantry(); refreshFreshnessAlerts();
  };
}

function homeMealUsable(meal) {
  if (!meal || MealPrepFoodSafety.stockCalendarDay(meal.cookedDate) == null || !['fridge', 'freezer'].includes(meal.storage || 'fridge') || !/^\d{4}-\d{2}-\d{2}$/.test(meal.cookedDate || '') || meal.cookedDate > todayISO()) return false;
  var signal = MealPrepFoodSafety.cookedDateSignal(meal, todayISO());
  return signal.daysLeft != null && signal.daysLeft >= 0 && MealPrepFoodSafety.cookedMealAvailable(meal, todayISO());
}

// Bounded Home storage adapter. Canonical history fields and partial-day counting
// match pantryItems.updatePantryItem/historyStamp; no purchase or printed date is reset.
function homePantryStorageCopy(item, destination, thawDay, method, extraRaw, foodTypeChoice) {
  var fs = MealPrepFoodSafety;
  var today = todayISO();
  function day(value) { return /^\d{4}-\d{2}-\d{2}$/.test(value || '') ? fs.stockCalendarDay(value) : null; }
  function refuse(message) { throw new Error(message + ' Nothing was changed.'); }
  var from = item.storage;
  if (!['fridge', 'freezer'].includes(from) || !['fridge', 'freezer'].includes(destination)) refuse('Record an explicit fridge or freezer location first.');
  var known = fs.stockIngredientEntry(String(item.name).trim().toLowerCase());
  // Existing canonical bridge types, with the same conservative fridge bounds.
  var typeDays = { 'raw-poultry': 2, 'raw-seafood': 2, 'raw-meat': 3, 'cured-meat': 3, cooked: 4 };
  var declared = item.foodType || foodTypeChoice;
  if (!known && !Object.prototype.hasOwnProperty.call(typeDays, declared)) refuse('Choose the food type; an unclassified food cannot be moved safely.');
  if (item.foodType && !Object.prototype.hasOwnProperty.call(typeDays, item.foodType)) refuse('This stored food type needs its shelf life checked before moving.');
  if (day(item.purchaseDate) == null || item.purchaseDate > today) refuse('A valid original bought date is required.');
  if (fs.historyUncountedDays(item) > 0) refuse('The bought date changed after history was recorded. Reconcile that history before moving.');
  var next = Object.assign({}, item, { storage: destination });
  var nameRule = fs.unrecognizedSafetyRule(item.name);
  if (declared && Object.prototype.hasOwnProperty.call(typeDays, declared)) {
    if (nameRule && typeDays[declared] > nameRule.days) refuse('That food type would loosen the safety rule for this name. Choose its actual type.');
    next.foodType = declared;
    next.category = declared === 'cooked' ? '' : 'Protein';
  }
  var fridge = Object.assign({}, item, { storage: 'fridge' });
  var safety = fs.pantryFridgeSafety(fridge, today, inferStorage);
  var limit = safety ? safety.limitDays : known?.fridgeDays;
  if (typeDays[declared]) limit = Number.isFinite(limit) ? Math.min(limit, typeDays[declared]) : typeDays[declared];
  if (nameRule && Number.isFinite(nameRule.days)) limit = Math.min(limit, nameRule.days);
  if (!Number.isFinite(limit) || limit <= 0) refuse('A known fridge shelf life is required.');
  if (fs.pantryRefrozenAfterQuickThaw(item, today) || ['cold-water', 'microwave'].includes(item.thawMethod)) refuse('Quick-thawed raw food must be cooked before refreezing or thawing again.');
  var recorded = Number.isSafeInteger(item.fridgeDaysUsed) && item.fridgeDaysUsed >= 0;
  if (Object.prototype.hasOwnProperty.call(item, 'fridgeDaysUsed') && !recorded) refuse('Recorded fridge days are unreadable; correct the history before moving.');
  var hasHistory = fs.pantryHasStorageHistory(item);
  var stale = hasHistory && (!item.historyAt || item.historyAt !== item.updatedAt);
  var extra = extraRaw === '' ? null : Number(extraRaw);
  if (extra !== null && (!Number.isSafeInteger(extra) || extra < 0 || extra > 3650)) refuse('Enter whole fridge days from 0 to 3650.');
  var base = recorded ? item.fridgeDaysUsed : 0;
  var used;
  if (from === 'fridge') {
    if (!pantryLotAvailable(item)) refuse('The food is not currently usable.');
    var sourceClock = fs.pantryFridgeClock(item, limit, today);
    if (sourceClock.daysLeft == null || sourceClock.daysLeft < 0 || sourceClock.unsafeBeforeFreeze) refuse('Food past its fridge safety limit cannot be frozen.');
    var history = fs.pantryFridgeHistory(item, today);
    used = history ? (history.sinceDay === day(today) ? Math.max(history.daysUsed, history.fridgeDaysUsed + 1) : history.daysUsed) : base + day(today) - day(item.purchaseDate);
    if (stale) {
      var since = day(item.fridgeSince) != null ? item.fridgeSince : item.frozenOn;
      if (day(since) == null || extra === null || extra > day(today) - day(since) + 1) refuse('History changed: enter the fridge days since the last recorded thaw or freeze.');
      used = Math.max(used, base + Math.max(1, extra));
    }
    if (!Number.isSafeInteger(used) || used < 0 || used > limit) refuse('Fridge history is unsafe or unreadable.');
    next.fridgeDaysUsed = used;
    next.frozenOn = today;
    delete next.fridgeSince;
  } else {
    if (item.dateMode === 'expiry' || item.expiryDate) refuse('A printed freezer date cannot establish fridge life after thawing. Check the printed date in Kitchen.');
    if (!pantryLotAvailable(item)) refuse('The frozen food needs a safety check before moving.');
    if (day(thawDay) == null || thawDay > today || thawDay < item.purchaseDate || (day(item.frozenOn) != null && thawDay < item.frozenOn) || (day(item.fridgeSince) != null && thawDay < item.fridgeSince)) refuse('Enter the actual thaw day, no earlier than the bought, frozen or previous thaw day and no later than today.');
    if (!fs.THAW_METHODS.includes(method)) refuse('Choose the actual thaw method.');
    var recordedFreeze = recorded && day(item.frozenOn) != null;
    var since = recordedFreeze ? item.frozenOn : day(item.fridgeSince) != null ? item.fridgeSince : item.purchaseDate;
    if ((!recordedFreeze || stale) && extra === null) refuse('Enter the fridge days used before freezing, or additional days since the recorded thaw/freeze if history changed.');
    if (extra !== null && extra > day(thawDay) - day(since) + 1) refuse('Fridge days exceed the calendar span.');
    used = recordedFreeze && !stale ? Math.max(base, extra || 0) : base + (day(item.fridgeSince) != null && !recordedFreeze ? Math.max(1, extra) : extra);
    next.fridgeDaysUsed = used;
    next.fridgeSince = thawDay;
    next.thawMethod = method;
    delete next.frozenOn;
    next.shelfLifeDays = Math.min(Number.isFinite(item.shelfLifeDays) ? item.shelfLifeDays : limit, limit);
    var after = fs.pantryFridgeClock(next, limit, today);
    if ((after && (after.daysLeft == null || after.daysLeft < 0 || after.unsafeBeforeFreeze)) || !pantryLotAvailable(next)) refuse('The food would not be usable after this thaw.');
  }
  var stamp = new Date().toISOString();
  next.updatedAt = stamp; next.historyAt = stamp;
  next.historyPurchaseDate = recorded && day(item.historyPurchaseDate) != null && item.historyPurchaseDate < item.purchaseDate ? item.historyPurchaseDate : item.purchaseDate;
  return next;
}

function openHomePantryStorage(id) {
  var dialog = document.getElementById('home-food-dialog');
  var matches = AppState.pantry.filter(function(p) { return String(p.id) === id; });
  if (matches.length !== 1) return;
  var item = matches[0];
  dialog.setAttribute('aria-label', 'Move ' + item.name);
  var before = JSON.stringify(item);
  var uid = AppState.currentUser && AppState.currentUser.uid;
  var destination = item.storage === 'freezer' ? 'fridge' : 'freezer';
  dialog.innerHTML = '<h2>Move ' + escapeHtml(item.name) + ' to ' + destination + '</h2><p>The bought date and previous fridge days stay recorded.</p>' + (destination === 'fridge' ? '<label>Actual thaw day<input class="form-control" id="home-thaw-day" type="date"></label><label>Thaw method<select class="form-control" id="home-thaw-method"><option value="">Choose method</option><option value="fridge">Fridge</option><option value="cold-water">Cold water</option><option value="microwave">Microwave</option></select></label>' : '') + '<label>Fridge days before freezing / additional days if history changed<input class="form-control" id="home-fridge-days" type="number" min="0" step="1"></label><p>Leave blank only when the existing storage history is complete. A day partly in the fridge counts as a whole day.</p><p role="alert" id="home-food-error"></p><button class="btn btn--primary" id="home-confirm-storage">Confirm move</button><form method="dialog"><button class="btn btn--outline">Cancel</button></form>';
  var methodSelect = dialog.querySelector('#home-thaw-method');
  if (methodSelect) methodSelect.setAttribute('aria-label', 'Thaw method');
  if (!item.foodType && !MealPrepFoodSafety.stockIngredientEntry(String(item.name).trim().toLowerCase())) {
    var typeLabel = document.createElement('label');
    typeLabel.innerHTML = 'Food type<select class="form-control" id="home-food-type" aria-label="Food type"><option value="">Choose type</option><option value="raw-poultry">Raw poultry</option><option value="raw-seafood">Raw seafood</option><option value="raw-meat">Raw meat</option><option value="cured-meat">Cured meat</option><option value="cooked">Cooked food</option></select>';
    dialog.querySelector('#home-food-error').before(typeLabel);
  }
  dialog.querySelector('input, select').focus();
  dialog.querySelector('#home-confirm-storage').onclick = function() {
    try {
      var current = AppState.pantry.filter(function(p) { return String(p.id) === id; });
      if ((AppState.currentUser && AppState.currentUser.uid) !== uid || current.length !== 1 || JSON.stringify(current[0]) !== before || (AppState.currentUser && !AppState.cloudReady) || ownTombstone(ensureDeletions().pantry, id)) throw new Error('Food or account changed. Close and reopen.');
      var updated = homePantryStorageCopy(current[0], destination, document.getElementById('home-thaw-day')?.value, document.getElementById('home-thaw-method')?.value, document.getElementById('home-fridge-days').value, document.getElementById('home-food-type')?.value);
      var index = AppState.pantry.indexOf(current[0]);
      AppState.pantry[index] = updated;
      saveData();
      if (!AppState.lastLocalSaveSucceeded) { AppState.pantry[index] = current[0]; throw new Error('Could not save. Nothing was changed.'); }
      dialog.close(); renderPantry(); renderDashboard(); refreshFreshnessAlerts();
      showSuccessMessage(escapeHtml(item.name) + ' moved to ' + destination + '; bought ' + item.purchaseDate + ', ' + updated.fridgeDaysUsed + ' fridge days already used.');
    } catch (error) { document.getElementById('home-food-error').textContent = error.message; }
  };
}

// The first Home render lays out its below-the-fold cards one task after the first
// paint (see .home-first-paint in style.css), which splits the startup main-thread block.
var homeFirstPaintDone = false;

function revealHomeAfterFirstPaint() {
  requestAnimationFrame(function() {
    setTimeout(function() {
      homeFirstPaintDone = true;
      document.querySelector('#dashboard .home-first-paint')?.classList.remove('home-first-paint');
    }, 0);
  });
}

function renderDashboardContent() {
  var el = document.getElementById('dashboard');
  if (!el) return;

  var hour = new Date().getHours();
  var timeOfDay = hour < 12 ? 'morning' : hour < 17 ? 'afternoon' : 'evening';
  var name = getDisplayName();
  if (!name && AppState.currentUser) {
    var dn = AppState.currentUser.displayName;
    var em = AppState.currentUser.email || '';
    var raw = dn || em.split('@')[0] || '';
    name = raw ? raw.charAt(0).toUpperCase() + raw.slice(1) : '';
  }

  var dayNames = ['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'];
  var today = dayNames[new Date().getDay()];

  // ── Pantry scan ────────────────────────────────────────────────
  // Expiry now comes from collectAttentionItems() (pantry + cooked meals in one
  // pass); this scan only still owns the low-staple list.
  var lowStaples = [];
  var totalPantryItems = AppState.pantry.length;
  AppState.pantry.forEach(function(p) {
    if (isStaple(p) && p.stockLevel === 'low') lowStaples.push(p.name);
  });

  // ── Expiry-based recipe suggestions (≤3 days) ─────────────────
  // Same scan as before, now shared with getCookSuggestions() (see getExpirySuggestions).
  var allExpirySuggestions = getExpirySuggestions();
  var expirySuggestions = allExpirySuggestions.slice(0, 3);
  var cookable = getCookableRecipes();
  var checkById = cookCheckNotesByRecipe(cookable);

  // ══════════════════════════════════════════════════════════════
  // LEVEL 1 — What needs attention?
  // Only rendered when there is something to flag.
  // ══════════════════════════════════════════════════════════════
  var attention = collectAttentionItems();
  var level1Card = '';
  var hasExpired = attention.expired.length > 0;
  var hasCheck = attention.check.length > 0;
  var hasUseSoon = attention.useSoon.length > 0;
  var hasLow = lowStaples.length > 0;
  var hasSuggestions = expirySuggestions.length > 0;
  if (hasExpired || hasCheck || hasUseSoon || hasLow || hasSuggestions) {

    function attentionActionRow(e, check, label) {
      var args = '\'' + e.kind + '\', \'' + escJAttr(String(e.id)) + '\'';
      var state = check ? 'check' : 'expired';
      return '<div class="dash-attn-row dash-attn-row--' + state + '">' +
        '<span class="dash-attn-name">' + escapeHtml(e.name) + '</span>' +
        '<span class="dash-expiry-tag dash-expiry-tag--' + state + (e.safety ? ' dash-expiry-tag--safety' : '') + '">' + escapeHtml(label) + '</span>' +
        (check && !e.safety ? '<button class="dash-inline-btn dash-keep-btn" onclick="keepAttentionItem(' + args + ')">Still good</button>' : '') +
        '<button class="dash-inline-btn dash-remove-btn" onclick="removeAttentionItem(' + args + ')">' + (check ? 'Toss' : 'Remove') + '</button>' +
        '</div>';
    }

    var expiredSection = '';
    if (hasExpired) {
      var bulkCount = attention.expired.filter(e => !e.safety).length;
      var expiredRow = function(e) {
        var days = Math.abs(e.daysLeft);
        var when = days === 1 ? 'Expired yesterday' : 'Expired ' + days + 'd ago';
        return attentionActionRow(e, false, e.safety ? pantrySafetyLabel(e) : when);
      };
      // Expanded state survives re-render, so removing one hidden item keeps the rest in view.
      var prevMore = document.getElementById('dash-expired-more');
      var expiredRows = attention.expired.slice(0, 4).map(expiredRow).join('') + (attention.expired.length > 4
        ? '<details class="dash-expired-more" id="dash-expired-more"' + (prevMore && prevMore.open ? ' open' : '') + '>' +
          '<summary>+ ' + (attention.expired.length - 4) + ' more</summary>' +
          attention.expired.slice(4).map(expiredRow).join('') +
          '</details>'
        : '');
      expiredSection = '<div class="dash-l1-block">' +
        '<div class="dash-l1-sublabel">' + icon('triangle-alert') + ' Expired</div>' +
        expiredRows +
        (bulkCount ? '<button class="dash-inline-btn dash-l1-cta dash-remove-all-btn" onclick="removeAllExpired()">' +
          'Remove expired (' + bulkCount + ')</button>' : '') +
        '</div>';
    }

    var checkSection = '';
    if (hasCheck) {
      checkSection = '<div class="dash-l1-block' + (hasExpired ? ' dash-l1-block--sep' : '') + '">' +
        '<div class="dash-l1-sublabel">' + icon('triangle-alert') + ' Check</div>' +
        attention.check.map(function(e) { return attentionActionRow(e, true, e.checkLabel); }).join('') +
        '</div>';
    }

    // USE SOON — informational only. Never bulk-removable.
    var useSoonItemSection = '';
    if (hasUseSoon) {
      var soonRows = attention.useSoon.slice(0, 4).map(function(e) {
        var tag = e.daysLeft === 0 ? 'Use today' : e.daysLeft + 'd left';
        return '<div class="dash-attn-row">' +
          '<span class="dash-attn-name">' + escapeHtml(e.name) + '</span>' +
          '<span class="dash-expiry-tag">' + tag + '</span>' +
          '</div>';
      }).join('') + (attention.useSoon.length > 4
        ? '<div class="dash-expiry-more">+ ' + (attention.useSoon.length - 4) + ' more</div>' : '');
      useSoonItemSection = '<div class="dash-l1-block' + (hasExpired || hasCheck ? ' dash-l1-block--sep' : '') + '">' +
        '<div class="dash-l1-sublabel">' + icon('hourglass') + ' Use soon</div>' +
        soonRows +
        '<button class="dash-inline-btn dash-l1-cta" onclick="showTab(\'fridge\')">View in Fridge →</button>' +
        '</div>';
    }
    var expirySection = expiredSection + checkSection + useSoonItemSection;
    var hasExpiring = hasExpired || hasCheck || hasUseSoon;

    var lowSection = '';
    if (hasLow) {
      var lowRows = lowStaples.slice(0, 3).map(function(n) {
        return '<div class="dash-attn-row"><span class="dash-attn-name">' + escapeHtml(n) + '</span>' +
          '<span class="dash-low-tag">Running low</span></div>';
      }).join('') + (lowStaples.length > 3 ? '<div class="dash-expiry-more">+ ' + (lowStaples.length - 3) + ' more</div>' : '');
      lowSection = '<div class="dash-l1-block' + (hasExpiring ? ' dash-l1-block--sep' : '') + '">' +
        '<div class="dash-l1-sublabel">' + icon('package') + ' Running low</div>' +
        lowRows +
        '<button class="dash-inline-btn dash-l1-cta" onclick="showTab(\'grocery\')">Add to Shop →</button>' +
        '</div>';
    }
    var useSoonSection = '';
    if (hasSuggestions) {
      var todayPlan = AppState.weeklyPlan[today] || {};
      var todayIds = [todayPlan.breakfast, todayPlan.lunch, todayPlan.dinner].filter(Boolean)
        .concat(todayPlan.snacks || []).map(String);
      var sugRows = expirySuggestions.map(function(s) {
        var sid = String(s.recipe.id);
        var reason = checkById.get(sid) || 'uses ' + s.ingredient;
        var alreadyPlanned = todayIds.indexOf(sid) >= 0;
        var btn = alreadyPlanned
          ? '<span class="dash-planned-badge">Planned ✓</span>'
          : '<button class="dash-inline-btn" onclick="planRecipeForToday(\'' + escJAttr(sid) + '\')">Plan it</button>';
        return '<div class="dash-attn-row">' +
          '<span class="dash-attn-name">' + escapeHtml(s.recipe.name) + '</span>' +
          '<span class="dash-expiry-tag' + (checkById.has(sid) ? ' dash-expiry-tag--check' : '') + '">' + escapeHtml(reason) + '</span>' +
          btn +
          '</div>';
      }).join('');
      useSoonSection = '<div class="dash-l1-block' + (hasExpiring || hasLow ? ' dash-l1-block--sep' : '') + '">' +
        '<div class="dash-l1-sublabel">' + icon('salad') + ' Use before they expire</div>' +
        sugRows +
        '</div>';
    }
    // Compact by default, ALWAYS — even with expired items. It only opens
    // through an explicit action (the Review button, the global banner's View,
    // or openAttentionView()'s notification/deep-link path), never automatically
    // on render. Manually opened/closed state still survives re-render.
    var attnSummaryParts = [];
    if (hasExpired) attnSummaryParts.push(attention.expired.length + ' expired');
    if (hasCheck) attnSummaryParts.push(attention.check.length + ' to check');
    if (hasUseSoon) attnSummaryParts.push(attention.useSoon.length + ' use soon');
    if (hasLow) attnSummaryParts.push(lowStaples.length + ' running low');
    if (hasSuggestions) attnSummaryParts.push(expirySuggestions.length + ' meal idea' + (expirySuggestions.length === 1 ? '' : 's'));
    var prevAttn = document.getElementById('dash-attention');
    var attnOpen = !!(prevAttn && prevAttn.open);
    level1Card = '<details class="dash-card dash-card--warn" id="dash-attention"' + (attnOpen ? ' open' : '') + '>' +
      '<summary class="dash-level-header">' + icon('triangle-alert') +
        '<span class="dash-attn-summary">' + escapeHtml(attnSummaryParts.join(' · ')) + '</span>' +
        '<button type="button" class="dash-attn-review-btn" onclick="event.preventDefault();event.stopPropagation();openAttentionView();">Review</button>' +
      '</summary>' +
      expirySection + lowSection + useSoonSection +
      '</details>';
  }

  // ══════════════════════════════════════════════════════════════
  // LEVEL 2 — What can I do?
  // Always shown. Cook this | Buy this in a split layout.
  // ══════════════════════════════════════════════════════════════
  var cookPane;
  if (totalPantryItems === 0) {
    cookPane = '<div class="dash-l2-empty">Add items to <button class="dash-inline-btn" onclick="showTab(\'fridge\')">Fridge</button> to see what you can make.</div>';
  } else if (cookable.length === 0) {
    cookPane = '<div class="dash-l2-empty">No recipes match your inventory yet. <button class="dash-inline-btn" onclick="showTab(\'recipes\')">Browse Recipes →</button></div>';
  } else {
    var cookTiers = [
      { key: 'ready', label: 'Can cook now', cls: 'dash-cook-tier--ready' },
      { key: 'check', label: 'Check first', cls: 'dash-cook-tier--check' },
      { key: 'swap', label: 'Cook with a swap', cls: 'dash-cook-tier--swap' },
      { key: 1, label: 'Missing 1 ingredient', cls: 'dash-cook-tier--one' },
      { key: 2, label: 'Missing 2 ingredients', cls: 'dash-cook-tier--two' }
    ];
    cookPane = cookTiers.map(function(tier) {
      // Older callers/stubs may omit tier and needsCheck; derive them from missing.
      var items = cookable.filter(function(s) {
        var sTier = s.tier || (s.missing > 0 ? 'buy' : 'ready');
        return sTier === tier.key || (sTier === 'buy' && s.missing === tier.key);
      }).slice(0, 3);
      if (!items.length) return '';
      var rows = items.map(function(s) {
        var sid = String(s.recipe.id);
        var meta = '';
        var note = '';
        if (tier.key === 'ready') {
          meta = '<span class="dash-cook-full">All ingredients ✓</span>';
          if ((s.optionalMissing || []).length) {
            var names = s.optionalMissing.slice(0, 2).map(function(name) {
              return ingredientNameSegments(name)[0].replace(SERVING_INGREDIENT_NOTE, '').trim() || name;
            });
            note = '+ optional: ' + names.join(', ');
          }
        } else if (tier.key === 'check') {
          meta = '<span class="dash-cook-meta dash-cook-meta--check">' + escapeHtml(cookCheckNote(s.needsCheck)) + '</span>';
        } else if (tier.key === 'swap') {
          note = s.swaps.map(function(swap) { return 'use ' + swap.use + ' for ' + swap.need; }).join(' · ');
        } else {
          var checkNames = s.needsCheck || [];
          var text = 'Missing ' + s.missing + (checkNames.length ? ' · ' + cookCheckNote(checkNames) : '');
          meta = '<span class="dash-cook-meta' + (checkNames.length ? ' dash-cook-meta--check' : '') + '">' + escapeHtml(text) + '</span>';
        }
        var buyBtn = '';
        if (tier.key === 1 && s.missingIngredients && s.missingIngredients.length === 1) {
          buyBtn = '<button class="dash-inline-btn dash-buy-it-btn" onclick="event.stopPropagation();buyMissingIngredient(\'' + escJAttr(s.missingIngredients[0]) + '\')">Buy ' + escapeHtml(s.missingIngredients[0]) + '</button>';
        }
        return '<div class="dash-cook-row">' +
          '<button class="dash-cook-item" onclick="openRecipeFromHome(\'' + escJAttr(sid) + '\')">' +
            '<span class="dash-cook-name">' + escapeHtml(s.recipe.name) + '</span>' + meta +
          '</button>' +
          (note ? '<div class="dash-cook-meta dash-cook-note">' + escapeHtml(note) + '</div>' : '') +
          buyBtn + '</div>';
      }).join('');
      return '<div class="dash-cook-tier ' + tier.cls + '">' +
        '<div class="dash-cook-tier-label">' + tier.label + '</div>' + rows + '</div>';
    }).join('');
  }

  var groceryCount = (AppState.groceryList || []).length;
  var buyPane;
  if (lowStaples.length > 0) {
    buyPane = lowStaples.slice(0, 3).map(function(n) {
      return '<div class="dash-buy-row">' + icon('shopping-cart') + ' <span>' + escapeHtml(n) + '</span></div>';
    }).join('') +
    (lowStaples.length > 3 ? '<div class="dash-expiry-more">+ ' + (lowStaples.length - 3) + ' more</div>' : '') +
    '<button class="dash-inline-btn dash-l1-cta" onclick="showTab(\'grocery\')">Open Shop →</button>';
  } else if (groceryCount > 0) {
    buyPane = '<div class="dash-l2-empty">' + groceryCount + ' item' + (groceryCount > 1 ? 's' : '') + ' in your list. ' +
      '<button class="dash-inline-btn" onclick="showTab(\'grocery\')">Open Shop →</button></div>';
  } else {
    buyPane = '<div class="dash-l2-empty">Nothing flagged. <button class="dash-inline-btn" onclick="showTab(\'grocery\')">Shop →</button></div>';
  }

  var level2Card = '<div class="dash-card">' +
    '<div class="dash-level-header">What can I do?</div>' +
    '<div class="dash-l2-split">' +
      '<div class="dash-l2-pane">' +
        '<div class="dash-l2-sublabel">' + icon('chef-hat') + ' Cook this</div>' +
        cookPane +
      '</div>' +
      '<div class="dash-l2-divider"></div>' +
      '<div class="dash-l2-pane">' +
        '<div class="dash-l2-sublabel">' + icon('shopping-cart') + ' Buy this</div>' +
        buyPane +
      '</div>' +
    '</div>' +
    '</div>';

  var history = AppState.cookHistory || [];
  var historyCard = '';
  if (history.length > 0) {
    var recentEntries = history.slice(0, 10);
    var rows = recentEntries.map(function(entry) {
      var d = new Date(entry.date);
      var dateStr = isNaN(d) ? '—' : formatLocalDate(d, undefined, fullDateOptions);
      return '<div class="dash-history-row">' +
        '<span class="dash-history-name">' + escapeHtml(entry.recipeName) + '</span>' +
        '<span class="dash-history-meta">' + escapeHtml(dateStr) + ' &bull; ' + escapeHtml(String(entry.servings || '?')) + ' servings</span>' +
        '</div>';
    }).join('');
    // Secondary by design — a log to glance back at, not something needed to
    // answer "where am I / what's next". Collapsed by default; state preserved.
    var prevHistory = document.getElementById('dash-history');
    var historyOpen = !!(prevHistory && prevHistory.open);
    historyCard = '<details class="dash-card dash-history" id="dash-history"' + (historyOpen ? ' open' : '') + '>' +
      '<summary class="dash-level-header">Cook History <span class="dash-attn-summary">' + history.length + '</span></summary>' +
      rows +
      '</details>';
  }

  var prevFavorites = document.getElementById('home-favorites-details');
  var favoritesOpen = !!(prevFavorites && prevFavorites.open);
  var ideasOpen = !!document.getElementById('dash-ideas')?.open;
  var secondaryOpen = !!document.getElementById('home-secondary')?.open;
  el.innerHTML = '<div class="dashboard' + (homeFirstPaintDone ? '' : ' home-first-paint') + '">' +
    '<div class="dash-greeting-block"><div class="dash-greeting">Good ' + timeOfDay + (name ? ', ' + name : '') + '&nbsp;👋</div></div>' +
    '<div class="routine-log-actions"><button class="btn btn--outline btn--sm" onclick="openBulkAddModal()">Bought groceries</button><button class="btn btn--outline btn--sm" onclick="openManualCookedModal()">Made food</button><button class="btn btn--outline btn--sm" onclick="openHomeUsedFood()">Used something</button></div>' +
    '<div class="home-command-grid"><div>' + renderHomeFoodCard() + '</div><div>' +
    level1Card +
    renderCookSuggestionCard(cookable, allExpirySuggestions) +
    level2Card +
    renderCookChoices() +
    '</div></div>' +
    '<details class="dash-card" id="home-secondary"' + (secondaryOpen ? ' open' : '') + '><summary>Meal prep, favorites &amp; recent cooking</summary>' +
    '<section id="home-meal-prep"><h2>This week’s meal prep</h2>' + renderMealPrepFlowCard() + '</section>' +
    '<details class="dash-card" id="home-favorites-details"' + (favoritesOpen ? ' open' : '') + '><summary>My Favorites</summary><section id="home-favorites" aria-labelledby="home-favorites-title"></section></details>' +
    '<details id="dash-ideas"' + (ideasOpen ? ' open' : '') + '><summary>More meal ideas</summary>' + renderWhatShouldWeEatCard(cookable, allExpirySuggestions) + '</details>' +
    historyCard +
    '</details></div>';
  renderHomeFoodContents();
  renderHomeFavorites();
  refreshActiveCookHub();
  if (!homeFirstPaintDone) revealHomeAfterFirstPaint();
}

// This week at a glance, in flow order. Every number is derived from existing state:
// planned batches, the Shop list's own checked/in-stock view, and stored ready food.
function renderMealPrepFlowCard() {
  var batches = normalizePlannedBatches(AppState.plannedBatches);
  var servings = batches.reduce(function(s, b) { return s + (b.servings || 0); }, 0);
  var toBuy = (AppState.groceryList || []).filter(function(g) { return !groceryItemChecked(g); }).length;
  var ready = getReadyFoodSuggestions(1000);
  var readyPortions = ready.reduce(function(s, m) { return s + (cookedMealTracksPortions(m) ? (m.portionsRemaining || 0) : 0); }, 0);
  var untracked = ready.filter(function(m) { return !cookedMealTracksPortions(m); }).length;

  function step(n, label, value, tab) {
    return '<button type="button" class="dash-flow-step" onclick="showTab(\'' + tab + '\')">' +
      '<span class="dash-flow-num">' + n + '</span>' +
      '<span class="dash-flow-label">' + label + '</span>' +
      '<span class="dash-flow-value">' + value + '</span></button>';
  }
  var planVal = batches.length
    ? batches.length + ' batch' + (batches.length === 1 ? '' : 'es') + (servings ? ' · ' + servings + ' servings' : '')
    : 'Nothing yet';
  var shopVal = toBuy ? toBuy + ' to buy' : ((AppState.groceryList || []).length ? 'All set' : 'Empty');
  var prepVal = batches.length ? batches.length + ' to prep' : 'Nothing to prep';
  var fridgeVal = readyPortions
    ? readyPortions + ' serving' + (readyPortions === 1 ? '' : 's') + ' ready' + (untracked ? ' +' + untracked + ' more' : '')
    : (ready.length ? ready.length + ' meal' + (ready.length === 1 ? '' : 's') + ' ready' : 'Empty');

  // One factual next action, derived from the same state as the four steps
  // above — never a new signal. Follows the pipeline's own direction: plan,
  // then buy, then prep; nothing left is the only case with no action.
  var nextAction;
  if (batches.length === 0) {
    nextAction = { text: 'Add meals to plan for this week', tab: 'planner' };
  } else if (toBuy > 0) {
    nextAction = { text: 'Buy ' + toBuy + ' item' + (toBuy === 1 ? '' : 's') + ' for this week', tab: 'grocery' };
  } else if (batches.length > 0) {
    nextAction = { text: 'Prep ' + batches.length + ' batch' + (batches.length === 1 ? '' : 'es'), tab: 'prep' };
  } else {
    nextAction = null;
  }
  var nextActionHtml = nextAction
    ? '<button type="button" class="dash-flow-next" onclick="showTab(\'' + nextAction.tab + '\')">Next: ' + escapeHtml(nextAction.text) + ' →</button>'
    : '<div class="dash-flow-next dash-flow-next--done">Nothing left to prep this week ✓</div>';

  return '<div class="dash-card dash-card--prepflow">' +
    '<div class="dash-level-header">' + icon('chef-hat') + ' This week\'s meal prep</div>' +
    '<div class="dash-flow">' +
      step(1, 'Plan', planVal, 'planner') +
      step(2, 'Shop', shopVal, 'grocery') +
      step(3, 'Prep', prepVal, 'prep') +
      step(4, 'Fridge', fridgeVal, 'fridge') +
    '</div>' +
    nextActionHtml +
    '</div>';
}

function buyMissingIngredient(ingName, category) {
  var need = { name: ingName, quantity: null };
  var already = AppState.groceryList.some(g => !g.checked && groceryRowsEquivalent(g, need) &&
    groceryUnitsCompatible(groceryRowAmount(g), need));
  if (already) { showSuccessMessage(ingName + ' is already on your grocery list.'); return; }
  var db = INGREDIENT_DB.find(function(i) { return i.name.toLowerCase() === ingName.toLowerCase(); });
  AppState.groceryList.push({
    id: Date.now() + Math.random(),
    name: ingName,
    category: db ? db.category : category || 'Pantry',
    quantity: null,
    unit: db ? db.unit : '',
    sources: category ? [] : ['Cook Now'],
    checked: false,
    custom: true
  });
  renderGroceryList();
  saveData();
  showSuccessMessage(ingName + ' added to grocery list.');
}
window.buyMissingIngredient = buyMissingIngredient;

function planRecipeForToday(recipeId) {
  var dayNames = ['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'];
  var today = dayNames[new Date().getDay()];
  if (!AppState.weeklyPlan[today]) {
    AppState.weeklyPlan[today] = { breakfast: null, lunch: null, dinner: null, snacks: [] };
  }
  var plan = AppState.weeklyPlan[today];
  var id = String(recipeId);

  // Already planned somewhere today — do nothing
  if (plan.breakfast === id || plan.lunch === id || plan.dinner === id ||
      (plan.snacks || []).indexOf(id) >= 0) {
    showSuccessMessage('Already planned for today!');
    return;
  }

  // Find next empty main slot, fall back to snacks
  var slot;
  if (!plan.dinner) { slot = 'dinner'; }
  else if (!plan.lunch) { slot = 'lunch'; }
  else if (!plan.breakfast) { slot = 'breakfast'; }
  else { slot = 'snacks'; }

  var slotLabel = { dinner: "tonight's dinner", lunch: "today's lunch", breakfast: "today's breakfast", snacks: "today's snacks" };
  if (slot === 'snacks') {
    plan.snacks = plan.snacks || [];
    plan.snacks.push(id);
  } else {
    plan[slot] = id;
  }

  generateGroceryList();
  saveData();
  renderWeeklyPlanner();
  renderDashboard();
  showSuccessMessage('Added to ' + slotLabel[slot] + '!');
}
window.planRecipeForToday = planRecipeForToday;

// So Easy So Good's no-plan framework, with generic foods for each role.
const NO_PLAN_TEMPLATE = {
  proteins: {
    label: 'Proteins', target: 4, category: 'Protein',
    candidates: ['Chicken Breast', 'Eggs', 'Tuna (Canned)', 'Tofu (Tokwa)', 'Greek Yogurt',
      'Cottage Cheese', 'Canned Black Beans', 'Red Lentils', 'Edamame', 'Chicken Thigh',
      'Sardines (Canned)', 'Salmon', 'Ground Beef', 'Shrimp', 'Quail Eggs'],
    keywords: /\b(eggs?|chicken|turkey|beef|pork|fish|salmon|tuna|shrimp|tofu|tokwa|tempeh|seitan|beans?|lentils?|chickpeas?|edamame|monggo|munggo)\b/,
    plant: /\b(tofu|tokwa|tempeh|seitan|beans?|lentils?|chickpeas?|edamame|monggo|munggo|mung dal)\b/,
    lowPrep: /\b(canned|eggs?|yoghurts?|yogurts?|cottage cheese|tofu|tokwa|rotisserie|tuna in (oil|water)|tuna flakes|cooked|precooked)\b/,
    convenience: /\b(canned|yoghurt|yogurt|cottage cheese|rotisserie|precooked)\b/,
    rules: [
      { attribute: 'lowPrep', minimum: 1, met: 'low-prep', missing: 'low-prep' },
      { attribute: 'plant', minimum: 1, met: 'plant-based', missing: 'plant-based' }
    ]
  },
  veggies: {
    label: 'Veggies', target: 4, category: 'Vegetable',
    candidates: ['Baby Carrots', 'Spring Mix', 'Mini Peppers', 'Frozen Green Beans',
      'Frozen Broccoli', 'Spinach', 'Cucumber', 'Red Bell Pepper', 'Tomato (Kamatis)',
      'Cabbage (Repolyo)', 'Cauliflower', 'Frozen Mixed Vegetables'],
    keywords: /\b(spring mix|green beans?|snap peas?|snow peas?|vegetables|beets?|kale|zucchini|asparagus|brussels sprouts)\b/,
    convenience: /\b(frozen|precut|baby carrots|spring mix|mini peppers)\b/,
    guidance: 'Mix colors. Fresh, frozen or precut work.'
  },
  starches: {
    label: 'Starches', target: 3, category: 'Grain',
    candidates: ['Whole-Grain Bread', 'Microwave Quinoa', 'Frozen White Rice', 'Brown Rice',
      'Rolled Oats', 'Whole-Wheat Pasta', 'Barley', 'Pasta', 'Sweet Potato (Kamote)', 'Pandesal'],
    keywords: /\b(rice|quinoa|oats?|barley|bread|pasta|noodles?|tortillas?|potatoes|potato|couscous|buckwheat|bulgur)\b/,
    wholeGrain: /\b(whole[ -](grain|wheat)|brown (\w+ )?rice|wild rice|quinoa|oats?|barley|bulgur|buckwheat|farro)\b/,
    convenience: /\b(microwave|frozen|precooked|pouch|bread|pandesal)\b/,
    rules: [{ attribute: 'wholeGrain', minimum: 2, met: '2 whole grains', missing: 'whole grain' }]
  },
  fruits: {
    label: 'Fruits', target: 3, category: 'Fruit',
    candidates: ['Banana (Saging)', 'Apple', 'Frozen Blueberries', 'Mixed Berries', 'Mango (Mangga)',
      'Pineapple (Pinya)', 'Papaya', 'Grapes', 'Orange'],
    keywords: /\b(blueberr(?:y|ies)|strawberr(?:y|ies)|raspberr(?:y|ies)|blackberr(?:y|ies)|grapes?|oranges?|pears?|peach(?:es)?|cherr(?:y|ies))\b/,
    convenience: /\b(frozen|precut)\b/,
    guidance: 'Fresh or frozen.'
  },
  snacks: {
    label: 'Snacks', target: 3, category: 'Pantry',
    candidates: ['Pretzels', 'Roasted Chickpeas', 'Dark Chocolate', 'Granola', 'Cheese',
      'Popcorn', 'Crackers', 'Almonds'],
    keywords: /\b(pretzels?|roasted chickpeas?|chocolate|granola|cheese|popcorn|crackers?|nuts?|almonds?|walnuts?|pistachios?|trail mix)\b/,
    convenience: /\b(pretzels?|roasted|chocolate|granola|crackers?|trail mix)\b/
  },
  flavors: {
    label: 'Flavor enhancers', target: 3, category: 'Pantry',
    candidates: ['Balsamic Vinaigrette', 'Honey Mustard', 'Hummus', 'Soy Sauce (Toyo)',
      'Gochujang', 'Chili Sauce', 'Vinegar (Suka)', 'Lemon', 'Lime', 'Ketchup'],
    keywords: /\b(vinaigrette|dressing|mustard|hummus|sauces?|vinegar|gochujang|miso|sriracha|ketchup|mayonnaise|tahini|seasoning|spices?|dried herbs|salt|black pepper|white pepper|garlic powder|onion powder|peppercorns?|lemons?|limes?|calamansi)\b/,
    convenience: /\b(vinaigrette|dressing|mustard|hummus|sauces?|gochujang|sriracha|ketchup)\b/
  },
  beverages: {
    label: 'Beverages', target: 1, maxTarget: 2, category: 'Pantry',
    candidates: ['Herbal Tea', 'Sparkling Water', 'Milk (Gatas)', 'Unsweetened Tea', 'Water'],
    keywords: /\b(tea|coffee|water|milk|juice|soda|kombucha|seltzer|lemonade)$/,
    convenience: /\b(water|milk|bottled|ready-to-drink)\b/,
    guidance: 'Choose drinks with little or no added sugar.'
  }
};

function noPlanRole(name) {
  const term = (name || '').trim().toLowerCase().split(',')[0].trim();
  const words = ingredientMatchWords(term);
  const entry = stockIngredientEntry(term) || stockIngredientEntry(words.join(' ')) ||
    stockIngredientEntry(words[words.length - 1]);
  const canonical = entry?.name.toLowerCase() || term;
  // Give these forms precedence over the role of the underlying ingredient.
  if (/\b(cottage cheese|yoghurts?|yogurts?)\b/.test(term)) return 'proteins';
  if (/\b(coconut milk|condensed milk|evaporated milk)\b/.test(term + ' ' + canonical)) return 'flavors';
  if (entry?.category === 'Protein') return 'proteins';
  if (NO_PLAN_TEMPLATE.beverages.keywords.test(term) || canonical === 'milk (gatas)') return 'beverages';
  if (NO_PLAN_TEMPLATE.flavors.keywords.test(term)) return 'flavors';
  if (NO_PLAN_TEMPLATE.snacks.keywords.test(term) || canonical === 'cheese') return 'snacks';
  if (NO_PLAN_TEMPLATE.veggies.keywords.test(term)) return 'veggies';
  if (/\b(mung beans?|red lentils?)\b/.test(canonical)) return 'proteins';
  if (NO_PLAN_TEMPLATE.starches.keywords.test(term)) return 'starches';
  const roles = Object.keys(NO_PLAN_TEMPLATE);
  // Pantry is a Shop fallback shared by several roles. Those roles use their food keywords.
  return roles.find(role => entry && entry.category !== 'Pantry' && NO_PLAN_TEMPLATE[role].category === entry.category) ||
    roles.find(role => NO_PLAN_TEMPLATE[role].keywords.test(term)) || null;
}

// Quick uses include assembly/no-cook recipes and staple ingredients used in quick meals.
const NO_PLAN_QUICK_INGREDIENTS = /\b(silken tofu|tofu|tokwa|canned|greek yogurt|cottage cheese|rotisserie chicken|shredded chicken|frozen mixed vegetables|tortillas?|naan|wraps?|lemon|lime)\b/i;

function ingredientVersatility(name, recipes = AppState.recipes) {
  const candidateWords = ingredientMatchWords(name);
  const candidateName = candidateWords.join(' ');
  const methods = new Set();
  let recipeCount = 0;
  let quick = NO_PLAN_QUICK_INGREDIENTS.test(name);
  for (const recipe of recipes) {
    const usesIngredient = (recipe.baseIngredients || recipe.ingredients || []).some(ingredient => {
      if (!ingredientNamesMatch(ingredient.name, name)) return false;
      const words = ingredientMatchWords(ingredient.name);
      // A generic recipe ingredient can use a substitute, but does not establish
      // usage of a named variety (e.g. Eggs for Quail Eggs). Direct aliases do.
      const generic = words.length < candidateWords.length &&
        words[words.length - 1] === candidateWords[candidateWords.length - 1];
      return !generic || INGREDIENT_AVAILABILITY_ALIASES.get(candidateName)?.has(words.join(' '));
    });
    if (!usesIngredient) continue;
    recipeCount++;
    const equipment = normalizeSlugList(recipe.equipment, EQUIPMENT_BY_ID);
    equipment.forEach(method => methods.add(method));
    if (normalizeEffort(recipe.effort) === 'assembly' || equipment.includes('no-cook')) quick = true;
  }
  return recipeCount + methods.size + Number(quick);
}

function uniqueNoPlanNames(names) {
  // Keep named varieties ahead of generic labels such as Rice so the broadest
  // match does not collapse otherwise distinct varieties into one.
  const ordered = names.map(name => ({ name, specificity: ingredientMatchWords(name).length }))
    .sort((a, b) => b.specificity - a.specificity);
  const distinct = [];
  for (const { name } of ordered) {
    if (!distinct.some(other => ingredientNamesMatch(name, other))) distinct.push(name);
  }
  return distinct;
}

function noPlanGaps(state) {
  const available = (state.pantry || []).filter(pantryLotAvailable).map(lot => lot.name);
  const grocery = state.groceryList || [];
  const matchesAvailable = name => available.some(other => ingredientNamesMatch(name, other));
  const unchecked = grocery.filter(row => !row.checked).map(row => row.name);
  const checked = grocery.filter(row => row.checked).map(row => row.name);
  const covered = [...available, ...unchecked];
  const isNearTwin = (name, other) => ingredientNamesMatch(name, other) || ingredientSwapMatch(name, other);
  const toBuy = unchecked.filter(name => !matchesAvailable(name));
  const availableRoles = available.map(name => ({ name, role: noPlanRole(name) }));
  const groceryRoles = toBuy.map(name => ({ name, role: noPlanRole(name) }));
  return Object.fromEntries(Object.entries(NO_PLAN_TEMPLATE).map(([role, template]) => {
    const haveNames = availableRoles.filter(item => item.role === role).map(item => item.name);
    const onListNames = groceryRoles.filter(item => item.role === role).map(item => item.name);
    const have = uniqueNoPlanNames(haveNames).length;
    const onList = uniqueNoPlanNames(onListNames).length;
    const target = template.target;
    const short = Math.max(0, target - have - onList);
    const rules = (template.rules || []).map(rule => ({
      ...rule,
      remaining: Math.max(0, rule.minimum - uniqueNoPlanNames([...haveNames, ...onListNames]
        .filter(name => template[rule.attribute].test(name.toLowerCase()))).length)
    }));
    const unmet = rules.filter(rule => rule.remaining > 0);
    const ranked = (short || unmet.length) ? template.candidates
      .filter(name => !covered.some(other => isNearTwin(name, other)) &&
        !checked.some(other => ingredientNamesMatch(name, other)))
      .map(name => ({
        name,
        unmetRules: unmet.filter(rule => template[rule.attribute].test(name.toLowerCase())).length,
        versatility: ingredientVersatility(name, state.recipes || []),
        convenience: Number(template.convenience.test(name.toLowerCase()))
      }))
      .filter(option => short || option.unmetRules)
      .sort((a, b) => b.unmetRules - a.unmetRules || b.versatility - a.versatility || b.convenience - a.convenience) : [];
    const options = [];
    for (const { name } of ranked) {
      if (!options.some(other => isNearTwin(name, other))) options.push(name);
    }
    return [role, { have, onList, target, short, rules, options }];
  }));
}

const NO_PLAN_CHIP_LIMIT = 4;
const NO_PLAN_RULE_CHIP_LIMIT = 2;
let noPlanIdeasOffset = 0;

function rotateNoPlanIdeas() {
  noPlanIdeasOffset += NO_PLAN_CHIP_LIMIT;
  renderNoPlanGrocery();
}

function renderNoPlanGrocery() {
  const card = document.getElementById('no-plan-grocery');
  if (!card?.open || card.classList.contains('hidden')) return;
  const gaps = noPlanGaps(AppState);
  const roles = card.querySelector('.no-plan-roles');
  const restoreFocus = roles.contains(document.activeElement);
  let hasDifferentIdeas = false;
  roles.innerHTML = Object.entries(NO_PLAN_TEMPLATE).map(([role, template]) => {
    const { have, onList, target, short, rules, options } = gaps[role];
    const goal = template.maxTarget ? target + '–' + template.maxTarget : target;
    const status = rules.map(rule => rule.remaining ? 'needs ' + rule.missing : '✓ ' + rule.met);
    if (template.guidance) status.push(template.guidance);
    const chipLimit = short ? NO_PLAN_CHIP_LIMIT : NO_PLAN_RULE_CHIP_LIMIT;
    const canRotate = options.length > chipLimit && NO_PLAN_CHIP_LIMIT % options.length !== 0;
    hasDifferentIdeas ||= canRotate;
    const start = canRotate ? noPlanIdeasOffset % options.length : 0;
    const rotated = options.slice(start).concat(options.slice(0, start));
    const category = escapeHtml(JSON.stringify(template.category));
    const chips = rotated.slice(0, chipLimit).map(name =>
      `<button type="button" class="btn btn--outline btn--sm"
        onclick="buyMissingIngredient(${escapeHtml(JSON.stringify(name))}, ${category})">${escapeHtml(name)}</button>`);
    return `<li><strong>${template.label} ${have + onList}/${goal}${short ? '' : ' ✓'}</strong>${status.length ? ' · ' + status.join(' · ') : ''}
      ${chips.length ? '<div class="no-plan-chips">' + chips.join('') + '</div>' : ''}</li>`;
  }).join('');
  card.querySelector('.no-plan-different-ideas').classList.toggle('hidden', !hasDifferentIdeas);
  if (restoreFocus) card.querySelector('summary').focus({ preventScroll: true });
}

// Grocery list functions
function groceryRowsEquivalent(a, b) {
  return ingredientNamesMatch(a.name, b.name) || ingredientNamesMatch(b.name, a.name);
}

function groceryUnitsCompatible(a, b) {
  return MealPrepShoppingRead.groceryUnitsCompatible(a, b);
}

function groceryRowAmount(item) {
  return MealPrepShoppingRead.groceryRowAmount(item, groceryUnitsCompatible);
}

function groceryQuantityText(item) {
  const { quantity, unit } = groceryRowAmount(item);
  return quantity ? [formatQuantity(quantity), unit].filter(Boolean).join(' ') : '';
}

function plannedGroceryKey(item) {
  return JSON.stringify([item.category || 'Other', item.name, stockUnitKey(item.unit)]);
}

function generateGroceryList() {
  const ingredients = new Map();
  
  // Collect all ingredients from planned meals
  Object.keys(AppState.weeklyPlan).forEach(day => {
    Object.keys(AppState.weeklyPlan[day]).forEach(meal => {
      const mealData = AppState.weeklyPlan[day][meal];
      
      if (meal === 'snacks') {
        mealData.forEach(recipeId => {
          addRecipeIngredients(recipeId, ingredients);
        });
      } else if (mealData) {
        addRecipeIngredients(mealData, ingredients);
      }
    });
  });

  // This week's batches need no day — they shop exactly like a planned meal, scaled
  // to the batch's own servings.
  normalizePlannedBatches(AppState.plannedBatches).forEach(batch => {
    addRecipeIngredients(batch.recipeId, ingredients, batch.servings);
  });

  const previous = new Map();
  const custom = AppState.groceryList.filter(item => {
    if (!item.custom) previous.set(plannedGroceryKey(item), item);
    else delete item.plannedNeed;
    return item.custom;
  });
  const planned = [];
  for (const [key, need] of ingredients) {
    const prev = previous.get(key);
    const row = custom.find(item => !item.checked && groceryRowsEquivalent(item, need) &&
      groceryUnitsCompatible(groceryRowAmount(item), need));
    if (row) {
      const existing = row.plannedNeed;
      const quantity = existing?.quantity == null ? need.quantity : existing.quantity + (need.quantity ?? 0);
      const unit = existing?.quantity == null ? need.unit : existing.unit;
      row.plannedNeed = { quantity, unit, sources: [...(existing?.sources || []), ...need.sources] };
    } else {
      // Carry purchase receipts with the same exact category, name and unit.
      planned.push({ ...prev, ...need, id: prev?.id ?? Date.now() + Math.random(), checked: !!prev?.checked });
    }
  }
  AppState.groceryList = [...custom, ...planned];
  
  renderGroceryList();
}

function addRecipeIngredients(recipeId, ingredients, servings) {
  const recipe = AppState.recipes.find(r => String(r.id) === String(recipeId));
  if (!recipe) return;

  const recipeIngredients = recipe.baseIngredients || recipe.ingredients;
  recipeIngredients.forEach(ingredient => {
    if (!ingredient.name) return;
    const need = { category: ingredient.category || 'Other', name: ingredient.name, unit: ingredient.unit || '' };
    const key = plannedGroceryKey(need);
    if (!ingredients.has(key)) ingredients.set(key, { ...need, quantity: null, sources: [] });
    const item = ingredients.get(key);
    const quantity = servings ? batchScaledQuantity(recipe, ingredient, servings) : calculateScaledQuantity(recipe, ingredient);
    if (Number.isFinite(quantity)) item.quantity = (item.quantity ?? 0) + quantity;
    item.sources.push(`${recipe.name} (${servings || recipe.currentServings} servings)`);
  });
}

// Same contract as calculateScaledQuantity() (null = unresolved, never a fabricated
// amount), but scaled to an explicit batch size instead of the recipe's currentServings.
function batchScaledQuantity(recipe, ingredient, servings) {
  if (ingredient.baseQuantity === null) return null;
  const base = Number(recipe.baseServings) || Number(recipe.currentServings) || 1;
  return ingredient.baseQuantity * (servings / base);
}

// Collapses repeated source strings into "Name ×N" so an ingredient used on
// several days reads "Pork Ginataan (4 servings) ×4" instead of repeating it.
function summarizeSources(sources) {
  var counts = {};
  (sources || []).forEach(function(s) { counts[s] = (counts[s] || 0) + 1; });
  return Object.keys(counts).map(function(s) {
    return counts[s] > 1 ? s + ' ×' + counts[s] : s;
  }).join(', ');
}

function renderGroceryList() {
  return withHouseholdRender(renderGroceryListContent);
}

function renderGroceryListContent() {
  renderNoPlanGrocery();
  const groceryListEl = document.getElementById('grocery-list');

  // The summary (meal count + cost) reflects the weekly plan, so hide it when
  // the list itself is empty/cleared — otherwise stale numbers linger.
  const summaryEl = document.querySelector('.grocery-summary');
  const isEmpty = AppState.groceryList.length === 0;
  if (summaryEl) summaryEl.style.display = isEmpty ? 'none' : '';

  if (isEmpty) {
    groceryListEl.innerHTML = emptyState('shopping-cart', 'Your grocery list is empty', 'Plan meals in the <b>Weekly Planner</b> — your shopping list builds itself from what you planned.');
    return;
  }
  
  // Imported category names are data, including object-property names such as __proto__.
  const categories = Object.create(null);
  AppState.groceryList.forEach(item => {
    const cat = (item.category && item.category.trim()) ? item.category.trim() : 'Other';
    if (!categories[cat]) categories[cat] = [];
    categories[cat].push(item);
  });

  // Within each category, sink checked / already-in-stock items to the bottom so
  // what you still need to buy stays on top.
  const stock = new Map(AppState.groceryList.map(item => [item, groceryItemInPantry(item)]));
  const groceryDone = item => !!item.checked || stock.get(item);
  Object.keys(categories).forEach(cat => {
    categories[cat].sort((a, b) => (groceryDone(a) ? 1 : 0) - (groceryDone(b) ? 1 : 0));
  });

  // ── Stock summary bar: show what's already at home ─────────────
  const totalItems = AppState.groceryList.length;
  const inStockItems = [...stock.values()].filter(Boolean).length;
  const needToBuyCount = totalItems - inStockItems;
  const stockBar = inStockItems > 0
    ? `<div class="grocery-stock-bar">
        <span class="gstock-have">${icon('check')} ${inStockItems} already in your kitchen</span>
        <span class="gstock-sep">·</span>
        <span class="gstock-need">${needToBuyCount} to buy</span>
      </div>`
    : '';

  const sortedCats = Object.keys(categories).sort((a, b) => {
    if (a === 'Other') return 1;
    if (b === 'Other') return -1;
    return a.localeCompare(b);
  });

  const html = stockBar + sortedCats.map(category => {
    const categoryTotal = categories[category].reduce((total, item) => total + groceryItemCost(item), 0);

    return `
    <div class="grocery-category">
      <h3 class="category-header">${escapeHtml(category)}${categoryTotal > 0 ? ` <span class="category-total">≈ ₱${formatQuantity(categoryTotal)}</span>` : ''}</h3>
      ${categories[category].map(item => {
        // Show an exact line total when we can price it; otherwise fall back to
        // the market reference price (e.g. "₱200/kg") so there's always a price.
        const cost = groceryItemCost(item);
        const priced = findIngredientPrice(item.name);
        let priceHtml = '';
        if (cost > 0) priceHtml = `<div class="ingredient-price">≈ ₱${formatQuantity(cost)}</div>`;
        else if (priced && priced.priceLabel) priceHtml = `<div class="ingredient-price ingredient-price--ref">${escapeHtml(priced.priceLabel)}</div>`;

        // "Running low" staples are in the pantry by definition — don't let the
        // in-stock check hide them; the whole point is that you need to rebuy.
        // Once the user has tapped the row it is theirs; only an untouched row still
        // claims "In stock" from the kitchen.
        const inPantry = stock.get(item);
        const isChecked = groceryDone(item);
        const itemId = escapeHtml(JSON.stringify(item.id));
        const amount = groceryRowAmount(item);
        const quantity = groceryQuantityText(item);
        const sources = Array.isArray(item.plannedNeed?.sources)
          ? [...(item.sources?.length ? item.sources : ['Added by you']), ...item.plannedNeed.sources]
          : item.sources || [];
        const conflicts = AppState.groceryList.filter(other => other !== item && groceryRowsEquivalent(item, other) &&
          !groceryUnitsCompatible(amount, groceryRowAmount(other)));
        const showSources = item.plannedNeed || item.fromStaple;
        const detailsClass = showSources || conflicts.length ? ' grocery-item-info--details' : '';
        return `
        <div class="grocery-item ${isChecked ? 'checked' : ''} ${inPantry ? 'in-pantry' : ''}" role="button" tabindex="0" aria-pressed="${isChecked}" aria-label="${escapeHtml(item.name)}" onclick="toggleGroceryItem(${itemId})" onkeydown="if(event.key==='Enter'||event.key===' '){event.preventDefault();toggleGroceryItem(${itemId})}">
          <input type="checkbox" class="grocery-checkbox" tabindex="-1" aria-hidden="true"
                 ${isChecked ? 'checked' : ''}>
          <div class="grocery-item-info${detailsClass}">
            <div class="grocery-item-name">
              ${quantity ? escapeHtml(quantity) + ' ' : ''}${escapeHtml(item.name)}
              ${inPantry ? '<span class="pantry-badge">' + icon('house') + ' In stock</span><button type="button" class="grocery-not-have-btn" onclick="event.stopPropagation();openNotInKitchenDialog(' + itemId + ')" aria-label="' + escapeHtml(item.name) + ' is not actually in my kitchen">Not anymore?</button>' : ''}
              ${item.suggested ? `<span class="grocery-suggested-badge" title="${escapeHtml(item.suggestedReason || 'suggested')}">Suggested</span><button class="grocery-dismiss-btn" title="Don't suggest this again" onclick="event.stopPropagation();dismissSuggestedGroceryItem(${itemId})" aria-label="Dismiss suggestion for ${escapeHtml(item.name)}">×</button>` : ''}
            </div>
            ${sources.length ? `<div class="grocery-item-source${showSources ? ' grocery-item-source--detail' : ''}">From: ${escapeHtml(summarizeSources(sources))}</div>` : ''}
            ${conflicts.map(other => `<div class="grocery-item-source grocery-item-source--conflict">Also on your list as ${escapeHtml(other.name)} (${escapeHtml(groceryQuantityText(other))}) - check the amount</div>`).join('')}
            ${priceHtml}
          </div>
        </div>
        `;
      }).join('')}
    </div>
    `;
  }).join('');

  // A box ticked without a data change (.checked set directly) leaves no mutation record.
  if ([...groceryListEl.querySelectorAll('.grocery-checkbox')].some(box => box.checked !== box.defaultChecked)) {
    groceryListEl.dispatchEvent(new Event('input'));
  }
  replaceListIfChanged(groceryListEl, [html], () => { groceryListEl.innerHTML = html; });
  updateBudgetDisplay();
}

// Bought ✓ is the whole interaction. Checking transfers the item into
// inventory; unchecking undoes that transfer exactly. Nothing else is asked for.
function toggleGroceryItem(itemId) {
  const item = AppState.groceryList.find(i => i.id === itemId);
  if (!item) return;
  item.checked = !item.checked;
  item.userSet = true;   // the user's tap now outranks the "already at home" auto-tick

  if (item.checked) {
    if (!item.stocked) {
      const { quantity, unit } = groceryRowAmount(item);
      item.stocked = stockPurchasedGroceryItem({ ...item, quantity, unit });
    }
  } else if (item.stocked) {
    unstockPurchasedGroceryItem(item.stocked);
    delete item.stocked;
  }

  checkAndReplenishLowStock();
  saveData();
  renderGroceryList();
  renderPantry();
  renderDashboard();
  refreshFreshnessAlerts();
}

function dismissSuggestedGroceryItem(itemId) {
  var item = AppState.groceryList.find(function(g) { return g.id === itemId; });
  if (!item || !item.suggested) return;
  var pantryItem = AppState.pantry.find(function(p) {
    return p.name.toLowerCase() === item.name.toLowerCase();
  });
  if (pantryItem) { pantryItem.suggestDismissed = true; stampUpdated(pantryItem); }
  AppState.groceryList = AppState.groceryList.filter(function(g) { return g.id !== itemId; });
  if (item.plannedNeed) generateGroceryList();
  saveData();
  renderGroceryList();
}
window.dismissSuggestedGroceryItem = dismissSuggestedGroceryItem;

// ── "Not anymore?" — correcting what the kitchen thinks it has ──────────────
// The Shop list says "In stock" when a kitchen record matches. When that record is
// stale, the user needs to say so explicitly. The correction acts on ONE named kitchen
// record at a time: the Shop match is loose ("Rice" matches "Rice vinegar"), so
// deleting every match would throw away real stock. A staple is marked empty (it stays
// a staple, and the existing Running-low row appears); anything else is removed with
// an explicit tombstone so a synced copy cannot bring it back.
function correctKitchenStock(pantryId) {
  var p = AppState.pantry.find(function(x) { return String(x.id) === String(pantryId); });
  if (!p) return null;
  var result;
  if (isStaple(p)) {
    p.stockLevel = 'empty';
    syncStapleToGrocery(p);
    stampUpdated(p);
    result = 'empty';
  } else {
    writeTombstone('pantry', p.id, new Date().toISOString());
    AppState.pantry = AppState.pantry.filter(function(x) { return String(x.id) !== String(pantryId); });
    result = 'removed';
  }
  // A shopping row whose "bought" receipt points at this record is no longer bought.
  (AppState.groceryList || []).forEach(function(g) {
    if (g.stocked && String(g.stocked.pantryId) === String(pantryId)) {
      delete g.stocked;
      g.checked = false;
      g.userSet = true;
    }
  });
  saveData();
  renderGroceryList();
  renderPantry();
  renderDashboard();
  refreshFreshnessAlerts();
  return result;
}
window.correctKitchenStock = correctKitchenStock;

function describeKitchenRecord(p) {
  var parts = [];
  if (isStaple(p)) parts.push('staple · ' + (p.stockLevel || 'stocked'));
  else if (p.quantity != null && !isNaN(p.quantity)) parts.push(formatQuantity(p.quantity) + (p.unit ? ' ' + p.unit : ''));
  var storage = p.storage || inferStorage(p.name, p.category);
  if (storage) parts.push(storage);
  return parts.join(' · ');
}

function closeNotInKitchenDialog() {
  document.querySelectorAll('.not-in-kitchen-overlay').forEach(function(o) { o.remove(); });
}
window.closeNotInKitchenDialog = closeNotInKitchenDialog;

function openNotInKitchenDialog(groceryId) {
  closeNotInKitchenDialog();
  var item = (AppState.groceryList || []).find(function(g) { return g.id === groceryId; });
  if (!item) return;
  var matches = pantryMatchesForShop(item.name);
  if (!matches.length) return;
  var rows = matches.map(function(p) {
    var staple = isStaple(p);
    var idArg = escapeHtml(JSON.stringify(String(p.id)));
    return '<div class="nik-row">' +
      '<div class="nik-info"><span class="nik-name">' + escapeHtml(p.name) + '</span>' +
      '<span class="nik-meta">' + escapeHtml(describeKitchenRecord(p)) + '</span></div>' +
      '<button type="button" class="btn btn--secondary btn--sm nik-fix-btn" ' +
        'onclick="fixNotInKitchen(' + idArg + ', ' + escapeHtml(JSON.stringify(item.id)) + ')">' +
        (staple ? 'Mark empty' : 'Used up — remove') + '</button>' +
      '</div>';
  }).join('');
  var overlay = document.createElement('div');
  overlay.className = 'confirm-overlay not-in-kitchen-overlay';
  overlay.innerHTML =
    '<div class="confirm-dialog" role="dialog" aria-modal="true" aria-label="Not in kitchen">' +
      '<h3 class="confirm-title">Don\'t have ' + escapeHtml(item.name) + '?</h3>' +
      '<div class="confirm-body">' +
        '<p>Shop marked it in stock because your kitchen lists:</p>' + rows +
        '<p class="nik-note">Only the item you tap changes. If that\'s a different ingredient, close this and tap the row to put it back on your list.</p>' +
      '</div>' +
      '<div class="confirm-btns"><button class="btn btn--ghost" onclick="closeNotInKitchenDialog()">Close</button></div>' +
    '</div>';
  overlay.addEventListener('click', function(e) { if (e.target === overlay) closeNotInKitchenDialog(); });
  document.body.appendChild(overlay);
}
window.openNotInKitchenDialog = openNotInKitchenDialog;

function fixNotInKitchen(pantryId, groceryId) {
  var p = AppState.pantry.find(function(x) { return String(x.id) === String(pantryId); });
  var name = p ? p.name : '';
  var result = correctKitchenStock(pantryId);
  if (!result) return;
  showSuccessMessage(result === 'empty' ? name + ' marked empty.' : name + ' removed from your kitchen.');
  // Re-open with what is left; closes itself once nothing matches any more.
  openNotInKitchenDialog(groceryId);
}
window.fixNotInKitchen = fixNotInKitchen;

function clearGroceryList() {
  showConfirmDialog(
    'Clear grocery list?',
    '<p>Are you sure you want to clear the grocery list?</p>',
    'Clear List',
    'Cancel',
    function() {
      AppState.groceryList = [];
      saveData();
      renderGroceryList();
    }
  );
}

function switchShopTab(subTab) {
  var listEl = document.getElementById('grocery-list');
  var priceEl = document.getElementById('grocery-price-panel');
  var noPlanCard = document.getElementById('no-plan-grocery');
  var summaryEl = document.getElementById('weekly-cost-summary');
  var listBtn = document.getElementById('shop-subtab-list');
  var pricesBtn = document.getElementById('shop-subtab-prices');
  if (!listEl || !priceEl) return;
  noPlanCard?.classList.toggle('hidden', subTab === 'prices');

  if (subTab === 'prices') {
    listEl.classList.add('hidden');
    if (summaryEl) summaryEl.classList.add('hidden');
    priceEl.classList.remove('hidden');
    if (listBtn) listBtn.classList.remove('active');
    if (pricesBtn) pricesBtn.classList.add('active');
    renderGroceryPricePanel();
  } else {
    priceEl.classList.add('hidden');
    if (summaryEl) summaryEl.classList.remove('hidden');
    // Not remove(): that records a mutation even with nothing to remove, forcing a list rebuild.
    listEl.classList.toggle('hidden', false);
    if (noPlanCard?.open && !listBtn?.classList.contains('active')) renderNoPlanGrocery();
    if (pricesBtn) pricesBtn.classList.remove('active');
    if (listBtn) listBtn.classList.add('active');
  }
}
window.switchShopTab = switchShopTab;

function renderGroceryPricePanel() {
  var el = document.getElementById('grocery-price-panel');
  if (!el) return;

  if (!AppState.groceryList || AppState.groceryList.length === 0) {
    el.innerHTML = '<div class="gpl-empty">' + emptyState('piggy-bank', 'No items to price', 'Add items from the Shop List first.') + '</div>';
    return;
  }

  var myStores = getMyStores();
  var prices = AppState.ingredientPrices || {};
  var colTemplate = '1fr ' + myStores.map(function() { return '90px'; }).join(' ');

  var html = '<div class="gpl-scroll"><div class="gpl-wrap">';

  // Header row
  html += '<div class="gpl-header-row" style="grid-template-columns:' + colTemplate + '">';
  html += '<div class="gpl-col-name">Item</div>';
  myStores.forEach(function(s) {
    html += '<div class="gpl-col-store">' + escapeHtml(s) + '</div>';
  });
  html += '</div>';

  // Group by category
  var cats = Object.create(null);
  AppState.groceryList.forEach(function(item) {
    var cat = (item.category && item.category.trim()) ? item.category.trim() : 'Other';
    if (!cats[cat]) cats[cat] = [];
    cats[cat].push(item);
  });

  Object.keys(cats).sort(function(a, b) {
    if (a === 'Other') return 1;
    if (b === 'Other') return -1;
    return a.localeCompare(b);
  }).forEach(function(cat) {
    html += '<div class="gpl-cat-label">' + escapeHtml(cat) + '</div>';
    cats[cat].forEach(function(item) {
      var override = prices[item.name] || {};
      var storePrices = override.prices || {};
      html += '<div class="gpl-row" style="grid-template-columns:' + colTemplate + '">';
      html += '<div class="gpl-col-name">';
      html += '<div class="gpl-item-name">' + escapeHtml(item.name) + '</div>';
      var quantity = groceryQuantityText(item);
      if (quantity) html += '<div class="gpl-item-qty">' + escapeHtml(quantity) + '</div>';
      html += '</div>';
      myStores.forEach(function(s) {
        var p = storePrices[s] || '';
        html += '<div class="gpl-col-store"><input class="gpl-price-input" value="' + escapeHtml(p) +
          '" placeholder="₱—" onblur="saveIngredientStorePrice(' + escapeHtml(JSON.stringify(item.name)) + ',' + escapeHtml(JSON.stringify(s)) + ',this.value)" /></div>';
      });
      html += '</div>';
    });
  });

  html += '</div></div>'; // close .gpl-wrap + .gpl-scroll
  el.innerHTML = html;
}

function addCustomGroceryItem() {
  document.getElementById('custom-item-name').value = '';
  document.getElementById('custom-item-qty').value = '1';
  document.getElementById('custom-item-unit').value = '';
  document.getElementById('custom-item-category').value = 'Other';
  document.getElementById('custom-item-modal').classList.remove('hidden');
  setTimeout(() => document.getElementById('custom-item-name').focus(), 50);
}

function closeCustomItemModal() {
  document.getElementById('custom-item-modal').classList.add('hidden');
}

function confirmCustomGroceryItem() {
  const name = document.getElementById('custom-item-name').value.trim();
  if (!name) { document.getElementById('custom-item-name').focus(); return; }

  const quantity = parseFloat(document.getElementById('custom-item-qty').value);
  if (isNaN(quantity) || quantity <= 0) return;

  const unit = document.getElementById('custom-item-unit').value.trim() || 'pcs';
  const category = document.getElementById('custom-item-category').value;

  const manual = { category, name, quantity, unit, checked: false, custom: true };
  const match = AppState.groceryList.find(item => !item.checked && groceryRowsEquivalent(item, manual) &&
    groceryUnitsCompatible(groceryRowAmount(item), manual));
  if (!match) AppState.groceryList.push({ ...manual, id: Date.now() + Math.random() });
  else {
    if (!match.custom) {
      match.plannedNeed = { quantity: match.quantity, unit: match.unit, sources: match.sources || [] };
      match.custom = true;
      match.sources = ['Added by you'];
      match.quantity = null;
    } else if (match.fromStaple) {
      delete match.fromStaple;
      delete match.suggested;
      delete match.suggestedReason;
      match.sources = ['Added by you'];
    }
    if (match.quantity == null) match.unit = unit;
    match.quantity = Number(match.quantity ?? 0) + quantity;
    showSuccessMessage(name + ' merged with the item already on your grocery list.');
  }

  saveData();
  closeCustomItemModal();
  renderGroceryList();
}

function updateGrocerySummary() {
  const plannedMealsCount = Object.keys(AppState.weeklyPlan).reduce((count, day) => {
    return count + Object.keys(AppState.weeklyPlan[day]).reduce((dayCount, meal) => {
      const mealData = AppState.weeklyPlan[day][meal];
      if (meal === 'snacks') {
        return dayCount + mealData.length;
      } else {
        return dayCount + (mealData ? 1 : 0);
      }
    }, 0);
  }, 0);
  
  var el = document.getElementById('selected-meals-count');
  if (el) el.textContent = plannedMealsCount;
}

// Storage guide functions
function renderStorageGuide() {
  const storageGuideEl = document.getElementById('storage-guide');
  const searchTerm = document.getElementById('storage-search').value.toLowerCase();
  const categoryFilter = document.getElementById('storage-category-filter').value;
  
  let filteredIngredients = AppState.customIngredients.filter(ingredient => {
    const matchesSearch = ingredient.name.toLowerCase().includes(searchTerm) || 
                         ingredient.storageMethod.toLowerCase().includes(searchTerm) ||
                         ingredient.storageTips.toLowerCase().includes(searchTerm);
    const matchesCategory = !categoryFilter || ingredient.category === categoryFilter;
    return matchesSearch && matchesCategory;
  });
  
  storageGuideEl.innerHTML = filteredIngredients.map(ingredient => {
    const indicatorClass = getStorageIndicatorClass(ingredient.fridgeLife);
    
    return `
      <div class="storage-ingredient-card" onclick="handleCardEdit(event, openEditIngredientModal, ${escapeHtml(JSON.stringify(ingredient.id))})" title="Click to edit">
        <div class="ingredient-header">
          <h4 class="ingredient-name">${escapeHtml(String(ingredient.name ?? ''))}</h4>
          <span class="storage-indicator ${indicatorClass}"></span>
        </div>
        
        <!-- Pricing Information -->
        ${ingredient.pricePerUnit ? `
        <div class="ingredient-pricing">
          <strong>Price:</strong> ₱${escapeHtml(String(ingredient.pricePerUnit ?? ''))} ${escapeHtml(String(ingredient.unit ?? ''))}
        </div>
        ` : ''}
        
        <!-- Nutrition Information -->
        ${ingredient.calories ? `
        <div class="ingredient-nutrition">
          <strong>Nutrition (per 100g):</strong>
          <div class="ingredient-nutrition-grid">
            <div class="ingredient-nutrition-item">
              <span class="ingredient-nutrition-value">${escapeHtml(String(ingredient.calories ?? ''))}</span>
              <span class="ingredient-nutrition-label">cal</span>
            </div>
            <div class="ingredient-nutrition-item">
              <span class="ingredient-nutrition-value">${escapeHtml(String(ingredient.protein ?? ''))}g</span>
              <span class="ingredient-nutrition-label">protein</span>
            </div>
            <div class="ingredient-nutrition-item">
              <span class="ingredient-nutrition-value">${escapeHtml(String(ingredient.carbs ?? ''))}g</span>
              <span class="ingredient-nutrition-label">carbs</span>
            </div>
            <div class="ingredient-nutrition-item">
              <span class="ingredient-nutrition-value">${escapeHtml(String(ingredient.fat ?? ''))}g</span>
              <span class="ingredient-nutrition-label">fat</span>
            </div>
            <div class="ingredient-nutrition-item">
              <span class="ingredient-nutrition-value">${escapeHtml(String(ingredient.fiber ?? ''))}g</span>
              <span class="ingredient-nutrition-label">fiber</span>
            </div>
            <div class="ingredient-nutrition-item">
              <span class="ingredient-nutrition-value">${escapeHtml(String(ingredient.sodium ?? ''))}mg</span>
              <span class="ingredient-nutrition-label">sodium</span>
            </div>
          </div>
        </div>
        ` : ''}
        
        <div class="storage-duration">
          <div class="duration-item">
            ${icon('refrigerator')} Fridge: ${escapeHtml(String(ingredient.fridgeLife ?? ''))} day${ingredient.fridgeLife !== 1 ? 's' : ''}
          </div>
          <div class="duration-item">
            ${icon('snowflake')} Freezer: ${escapeHtml(String(ingredient.freezerLife ?? ''))} day${ingredient.freezerLife !== 1 ? 's' : ''}
          </div>
        </div>
        
        <div class="storage-method">
          <strong>Storage:</strong> ${escapeHtml(String(ingredient.storageMethod ?? ''))}
        </div>
        
        <div class="storage-tips">
          <strong>Tips:</strong> ${escapeHtml(String(ingredient.storageTips ?? ''))}
        </div>
        
        <div class="storage-actions">
          <button class="btn btn--outline btn--sm edit-ingredient-btn" onclick="openEditIngredientModal(${escapeHtml(JSON.stringify(ingredient.id))})">Edit</button>
          <button class="btn btn--sm delete-ingredient-btn" onclick="deleteIngredient(${escapeHtml(JSON.stringify(ingredient.id))})">Delete</button>
        </div>
      </div>
    `;
  }).join('');
  
  if (filteredIngredients.length === 0) {
    storageGuideEl.innerHTML = AppState.customIngredients.length > 0
      ? '<p style="text-align:center;color:var(--color-text-secondary);">No ingredients match your search.</p>'
      : emptyState('book-open', 'No storage tips yet', 'Tap <b>Import from Recipes</b> to pull in the ingredients you use, or <b>Add Ingredient</b> to add storage notes manually.');
  }
}

function filterStorageGuide() {
  renderStorageGuide();
}

// Cooking hacks functions
function renderCookingHacks() {
  const hacksContainer = document.getElementById('cooking-hacks');
  const categoryFilter = document.getElementById('hack-category-filter').value;
  
  let filteredHacks = AppState.customHacks;
  if (categoryFilter) {
    filteredHacks = AppState.customHacks.filter(hack => hack.category === categoryFilter);
  }
  
  // Group by category
  const categories = Object.create(null);
  filteredHacks.forEach(hack => {
    if (!categories[hack.category]) {
      categories[hack.category] = [];
    }
    categories[hack.category].push(hack);
  });
  
  hacksContainer.innerHTML = Object.keys(categories).map(category => {
    const hacks = categories[category];
    
    return `
      <div class="hack-category">
        <h3 class="hack-category-title">${getHackIcon(category)} ${escapeHtml(category)}</h3>
        <div class="hack-tips">
          ${hacks.map(hack => `
            <div class="hack-item" onclick="handleCardEdit(event, openEditHackModal, ${escapeHtml(JSON.stringify(hack.id))})" title="Click to edit">
              <div class="hack-item-header">
                <h4 class="hack-item-title">${escapeHtml(hack.title)}</h4>
                <div class="hack-actions">
                  <button class="hack-edit-btn" onclick="openEditHackModal(${escapeHtml(JSON.stringify(hack.id))})">Edit</button>
                  <button class="hack-delete-btn" onclick="deleteHack(${escapeHtml(JSON.stringify(hack.id))})">Delete</button>
                </div>
              </div>
              <div class="hack-item-content">${escapeHtml(hack.description)}</div>
              <div class="hack-benefits">
                ${hack.timeSaved ? `<div class="hack-benefit">${icon('timer')} Saves: ${escapeHtml(hack.timeSaved)}</div>` : ''}
                ${hack.costSavings ? `<div class="hack-benefit">${icon('piggy-bank')} Saves: ${escapeHtml(hack.costSavings)}</div>` : ''}
              </div>
            </div>
          `).join('')}
        </div>
      </div>
    `;
  }).join('');
  
  if (Object.keys(categories).length === 0) {
    hacksContainer.innerHTML = '<p>No cooking hacks found. Add your first hack!</p>';
  }
}

function getHackIcon(category) {
  const icons = {
    'Batch Cooking': '🍱',
    'Storage': '🏪',
    'Budget': '💰',
    'Equipment': '⚡',
    'Time-Saving': '⏱️',
    'Safety': '🛡️'
  };
  return Object.prototype.hasOwnProperty.call(icons, category) ? icons[category] : '📝';
}

function filterCookingHacks() {
  renderCookingHacks();
}

// Cost calculation functions
function calculateRecipeCost(recipe) {
  if (recipe.estimatedCost) {
    return recipe.estimatedCost * recipe.currentServings / recipe.baseServings;
  }
  
  if (!recipe.baseIngredients) return 0;
  
  return recipe.baseIngredients.reduce((total, ingredient) => {
    const scaledQty = calculateScaledQuantity(recipe, ingredient);
    // An unresolved quantity is unpriceable, same as an ingredient with no
    // pricePerUnit — contributes nothing rather than poisoning the whole
    // total with NaN (0 * null / undefined would otherwise propagate NaN
    // through every subsequent addition in this reduce).
    if (scaledQty == null) return total;
    const price = ingredient.pricePerUnit || 0;
    return total + (price * scaledQty / (ingredient.baseQuantity || ingredient.quantity));
  }, 0);
}

function calculateGroceryTotal() {
  return AppState.groceryList.reduce((total, item) => total + groceryItemCost(item), 0);
}

function findIngredientPrice(name) {
  const prices = householdRender?.prices;
  if (!prices) return lookupIngredientPrice(name);
  if (!prices.has(name)) prices.set(name, lookupIngredientPrice(name));
  return prices.get(name);
}

function lookupIngredientPrice(name) {
  // 0. Your own store prices (Ingredients tab) win over every estimate.
  const userPrice = findUserStorePrice(name);
  if (userPrice) return userPrice;

  // First check custom ingredients data
  const storageItem = AppState.customIngredients.find(item =>
    item.name.toLowerCase().includes(name.toLowerCase()) || 
    name.toLowerCase().includes(item.name.toLowerCase())
  );
  if (storageItem && storageItem.pricePerUnit) {
    return storageItem;
  }
  
  // Then check recipe ingredients for pricing
  for (const recipe of AppState.recipes) {
    if (recipe.baseIngredients) {
      const ingredient = recipe.baseIngredients.find(ing =>
        ing.name.toLowerCase().includes(name.toLowerCase()) ||
        name.toLowerCase().includes(ing.name.toLowerCase())
      );
      if (ingredient && ingredient.pricePerUnit) {
        return ingredient;
      }
    }
  }

  // Finally, the built-in ingredient database (prices stored as "₱200/kg").
  const q = priceNameKey(name);
  const dbItem = q && INGREDIENT_DB.find(it => ingredientNameMatches(q, it.name));
  if (dbItem) {
    const parsed = parseDbPrice(dbItem.price);
    if (parsed) {
      return { name: dbItem.name, pricePerUnit: parsed.amount, unit: parsed.unit, priceLabel: dbItem.price };
    }
  }

  return null;
}

// Your own per-store prices from the Ingredients tab. These OVERRIDE the built-in
// estimates — we average the stores you filled in for that ingredient.
function findUserStorePrice(name) {
  const up = AppState.ingredientPrices || {};
  const q = priceNameKey(name);
  if (!q) return null;
  const matchKey = Object.keys(up).find(k => ingredientNameMatches(q, k));
  if (!matchKey) return null;
  const entry = up[matchKey] || {};
  const vals = Object.values(entry.prices || {})
    .map(v => parseFloat(v)).filter(v => !isNaN(v) && v > 0);
  if (!vals.length) return null;
  const avg = vals.reduce((a, b) => a + b, 0) / vals.length;
  const unit = String(entry.unit || '').toLowerCase();
  return {
    name: matchKey,
    pricePerUnit: avg,
    unit: unit,
    priceLabel: '₱' + Math.round(avg) + (unit ? '/' + unit : '') + ' (your price)',
    userPrice: true
  };
}

// Normalized key for price matching: keep the words inside "(...)" (so the
// Filipino name in "Chayote (Sayote)" is still matchable), drop punctuation.
function priceNameKey(s) {
  return String(s || '')
    .toLowerCase()
    .replace(/[()]/g, ' ')
    .replace(/[^a-z ]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

// Do a query key and a candidate name refer to the same ingredient? Exact,
// substring, or shared significant word (singularized so Carrots ~ Carrot).
function ingredientNameMatches(queryKey, candidateName) {
  const n = priceNameKey(candidateName);
  if (!queryKey || !n) return false;
  if (n === queryKey || n.includes(queryKey) || queryKey.includes(n)) return true;
  const singular = w => (w.length > 3 && w.endsWith('s')) ? w.slice(0, -1) : w;
  const qWords = queryKey.split(' ').map(singular);
  const nWords = n.split(' ').map(singular);
  return qWords.some(w => w.length >= 4 && nWords.includes(w));
}

// Parse a DB price string like "₱200/kg" or "₱80/100g" into { amount, unit }.
function parseDbPrice(str) {
  if (!str) return null;
  const m = String(str).match(/([\d.,]+)\s*\/\s*(.+)/);
  if (!m) return null;
  const amount = parseFloat(m[1].replace(/,/g, ''));
  if (isNaN(amount)) return null;
  return { amount: amount, unit: m[2].trim().toLowerCase() };
}

// How many price-units fit in one item-unit (mass/volume aware). Returns null
// when the units can't be converted (e.g. "piece" vs "kg") so we don't guess.
function unitConvertFactor(itemUnit, priceUnit) {
  if (itemUnit === priceUnit) return 1;
  const MASS = { g: 1, gram: 1, grams: 1, kg: 1000, kilo: 1000, kilos: 1000 };
  const VOL = { ml: 1, l: 1000, liter: 1000, litre: 1000, liters: 1000 };
  if (MASS[itemUnit] && MASS[priceUnit]) return MASS[itemUnit] / MASS[priceUnit];
  if (VOL[itemUnit] && VOL[priceUnit]) return VOL[itemUnit] / VOL[priceUnit];
  return null;
}

// Estimated cost of a grocery line, or 0 when it can't be priced reliably
// (unknown ingredient, no quantity, or incompatible units).
function groceryItemCost(item) {
  if (!item) return 0;
  const { quantity, unit } = groceryRowAmount(item);
  if (!quantity) return 0;
  const ing = findIngredientPrice(item.name);
  if (!ing || !ing.pricePerUnit) return 0;
  const itemUnit = String(unit || ing.unit || '').toLowerCase();
  const priceUnit = String(ing.unit || '').toLowerCase();
  const factor = unitConvertFactor(itemUnit, priceUnit);
  if (factor == null) return 0;
  return ing.pricePerUnit * quantity * factor;
}

function getUnitConversion(fromUnit, toUnit) {
  // Simple unit conversion - in practice this would be more comprehensive
  if (fromUnit === toUnit) return 1;
  
  const conversions = {
    'cup': 240,
    'tbsp': 15,
    'tsp': 5,
    'ml': 1,
    'g': 1,
    'kg': 1000,
    'kilo': 1000
  };
  
  const fromFactor = conversions[fromUnit.toLowerCase()] || 1;
  const toFactor = conversions[toUnit.toLowerCase()] || 1;
  
  return fromFactor / toFactor;
}

// Budget display removed - only keep individual item pricing
function updateBudgetDisplay() {
  renderWeeklyCostSummary();
}

function renderWeeklyCostSummary() {
  const el = document.getElementById('weekly-cost-summary');
  if (!el) return;

  let totalCost = 0;
  let mealCount = 0;

  Object.values(AppState.weeklyPlan).forEach(day => {
    ['breakfast', 'lunch', 'dinner'].forEach(meal => {
      if (day[meal]) {
        const recipe = AppState.recipes.find(r => String(r.id) === String(day[meal]));
        if (recipe) { totalCost += calculateRecipeCost(recipe); mealCount++; }
      }
    });
    (day.snacks || []).forEach(id => {
      const recipe = AppState.recipes.find(r => String(r.id) === String(id));
      if (recipe) { totalCost += calculateRecipeCost(recipe); mealCount++; }
    });
  });

  if (totalCost === 0) { el.innerHTML = ''; return; }

  const perMeal = mealCount > 0 ? totalCost / mealCount : 0;

  el.innerHTML = `
    <div class="cost-summary-bar">
      <div class="cost-summary-card">
        <span class="cost-summary-label">Week Total</span>
        <span class="cost-summary-value">₱${Math.round(totalCost).toLocaleString()}</span>
      </div>
      <div class="cost-summary-card">
        <span class="cost-summary-label">Avg per Meal</span>
        <span class="cost-summary-value">₱${Math.round(perMeal).toLocaleString()}</span>
      </div>
    </div>`;
}

// Initialize app when DOM is loaded
document.addEventListener('DOMContentLoaded', initApp);

// Resume: coming back to the app is the closest thing this architecture has to a
// background check. Food that crossed a Kitchen Truth boundary while the app sat
// in the background gets announced here — deduplicated, so nothing unchanged
// repeats. See DECISIONS D-058.
document.addEventListener('visibilitychange', function() {
  if (document.visibilityState !== 'visible') return;
  refreshFreshnessFromClock();
  scheduleFreshnessMidnight();
  maybeNotifyAttention();
});
window.addEventListener('focus', function() {
  refreshFreshnessFromClock();
  scheduleFreshnessMidnight();
});

// Clicking a notification raised by the service worker posts back here; land the
// user on the Needs Attention card rather than acting on their food.
if (navigator.serviceWorker && navigator.serviceWorker.addEventListener) {
  navigator.serviceWorker.addEventListener('message', function(e) {
    if (e && e.data && e.data.type === 'show-attention') openAttentionView();
  });
}

// Nutrition tracking functions
function calculateRecipeNutrition(recipe) {
  if (recipe.nutritionPerServing && recipe.nutritionPerServing.calories > 0) {
    // If recipe already has nutrition data, scale it
    return {
      calories: scaleKnownNutrition(recipe.nutritionPerServing.calories, recipe.currentServings),
      protein: scaleKnownNutrition(recipe.nutritionPerServing.protein, recipe.currentServings),
      carbs: scaleKnownNutrition(recipe.nutritionPerServing.carbs, recipe.currentServings),
      fat: scaleKnownNutrition(recipe.nutritionPerServing.fat, recipe.currentServings),
      fiber: scaleKnownNutrition(recipe.nutritionPerServing.fiber, recipe.currentServings),
      sodium: scaleKnownNutrition(recipe.nutritionPerServing.sodium, recipe.currentServings)
    };
  }
  
  // Calculate from ingredients
  const ingredients = recipe.baseIngredients || recipe.ingredients || [];
  return ingredients.reduce((total, ingredient) => {
    const scaledQty = calculateScaledQuantity(recipe, ingredient);
    // An unresolved quantity gets the same treatment as an ingredient with no
    // nutrition-DB match below: it contributes nothing. Without this guard,
    // toGrams(null, unit) would silently coerce to a computed 0g contribution
    // instead of an explicit "we don't know" skip.
    if (scaledQty == null) return total;

    // Find nutrition data for this ingredient
    const nutritionData = findIngredientNutrition(ingredient.name);
    if (nutritionData) {
      const factor = toGrams(scaledQty, ingredient.unit) / 100; // Nutrition data is per 100g
      total.calories += (nutritionData.calories || 0) * factor;
      total.protein += (nutritionData.protein || 0) * factor;
      total.carbs += (nutritionData.carbs || 0) * factor;
      total.fat += (nutritionData.fat || 0) * factor;
      total.fiber += (nutritionData.fiber || 0) * factor;
      total.sodium += (nutritionData.sodium || 0) * factor;
    }
    
    return total;
  }, { calories: 0, protein: 0, carbs: 0, fat: 0, fiber: 0, sodium: 0 });
}

function scaleKnownNutrition(value, servings) {
  if (value == null) return null;
  const number = Number(value);
  const servingCount = Number(servings);
  if (!Number.isFinite(number) || !Number.isFinite(servingCount)) return null;
  return number * servingCount;
}

function toGrams(quantity, unit) {
  var u = (unit || 'g').toLowerCase().trim();
  var factors = {
    'g': 1, 'kg': 1000, 'ml': 1, 'l': 1000,
    'tbsp': 15, 'tsp': 5, 'cup': 240, 'cups': 240,
    'oz': 28.35, 'lbs': 453.6, 'lb': 453.6,
    'pieces': 100, 'piece': 100, 'cloves': 5,
    'can': 400, 'pack': 200, 'stalks': 50, 'bunches': 150, 'bunch': 150,
    'inches': 25, 'slices': 30, 'slice': 30, 'heads': 200, 'head': 200
  };
  return quantity * (factors[u] !== undefined ? factors[u] : 1);
}

function normalizeIngredientName(name) {
  return MealPrepShoppingRead.normalizeIngredientName(name);
}

const SERVING_INGREDIENT_NOTE = /\b(?:for (?:serving|garnish|drizzling|squeezing|coating|dipping)|to serve)\b/i;
const WATER_INGREDIENT_LINE = /^\s*(?:(?:hot|cold|ice)\s+)?water(?:\s*,\s*plus more\b.*)?\s*$/i;
const QUANTITY_INGREDIENT_NOTE = /(?:\s*,\s*|\s+)or\s+(?:more(?:\s+(?:to taste|if needed))?|as needed|to taste)\s*$|,\s*plus\s+more\b.*$/i;

function ingredientLineRole(ing) {
  return MealPrepShoppingRead.ingredientLineRole(ing);
}

function ingredientNameSegments(name) {
  return MealPrepShoppingRead.ingredientNameSegments(name);
}

function ingredientAlternatives(name) {
  var cleanName = name && name.replace(QUANTITY_INGREDIENT_NOTE, '');
  var segments = ingredientNameSegments(cleanName);
  // A comma list ends at the segment containing "or". Prep wording after a
  // comma, such as "chopped or torn", does not start an ingredient list.
  var prepNote = /^(?:(?:finely|roughly|thinly|coarsely|freshly)\s+)*(?:chopped|torn|sliced|diced|minced|grated|peeled|crushed|drained|rinsed|divided|cooked|optional|plus|for|to serve)\b/i;
  var lastChoice = segments.findIndex(function(segment) { return /\bor\s+/i.test(segment); });
  if (lastChoice < 0 || segments.slice(1, lastChoice + 1).some(function(segment) { return prepNote.test(segment); })) {
    return [cleanName === name ? name : normalizeIngredientName(segments[0])];
  }

  var candidates = segments.slice(0, lastChoice + 1).join(', ').toLowerCase()
    .split(/\s*,\s*(?:or\s+)?|\s+or\s+/)
    .map(function(candidate) { return candidate.replace(/^(?:(?:boneless|skinless|bone-in)\s+)+/, '').trim(); })
    .filter(Boolean);

  // Comma lists supply full names. In a pair, a bare word can share a
  // trailing ingredient ("sunflower oil") or a leading one ("chicken thighs").
  if (candidates.length === 2 && !candidates.some(function(candidate) { return WATER_INGREDIENT_LINE.test(candidate); })) {
    var first = candidates[0].split(/\s+/);
    var second = candidates[1].split(/\s+/);
    if (first.length === 1 && second.length > 1) candidates[0] += ' ' + second[second.length - 1];
    if (first.length > 1 && second.length === 1) candidates[1] = first[0] + ' ' + candidates[1];
  }
  return candidates;
}

function hasIngredientIdentityModifier(words, sharedWords = []) {
  return MealPrepShoppingRead.hasIngredientIdentityModifier(words, sharedWords);
}

function ingredientMatchWords(name) {
  return MealPrepShoppingRead.ingredientMatchWords(name);
}

function ingredientNamesMatch(a, b) {
  return MealPrepShoppingRead.ingredientNamesMatch(a, b);
}

const NO_SWAP_INGREDIENT_HEADS = new Set([
  'powder', 'sauce', 'paste', 'seasoning', 'flake', 'seed', 'extract',
  'vinegar', 'spice', 'salt', 'sugar', 'dressing'
]);

function ingredientSwapMatch(recipeName, lotName) {
  var recipeWords = ingredientMatchWords(recipeName);
  var lotWords = ingredientMatchWords(lotName);
  var head = recipeWords[recipeWords.length - 1];
  if (recipeWords.length < 2 || lotWords.length < 2 || head !== lotWords[lotWords.length - 1]) return false;
  if (hasIngredientIdentityModifier(recipeWords) || hasIngredientIdentityModifier(lotWords)) return false;
  if (NO_SWAP_INGREDIENT_HEADS.has(head) ||
      (head === 'pepper' && !(recipeWords.includes('bell') && lotWords.includes('bell')))) return false;

  // Stock Health treats oils as condiments. Canola and olive oil can still substitute for one another.
  var cookingOilPair = head === 'oil' && [recipeWords, lotWords].every(function(words) {
    return ['canola oil', 'olive oil'].includes(words.join(' '));
  });
  if (!cookingOilPair && (stockFoodClass({ name: recipeName }) === 'condiment' ||
      stockFoodClass({ name: lotName }) === 'condiment')) return false;
  return !ingredientNamesMatch(recipeName, lotName);
}

function findIngredientNutrition(name) {
  var n = name.toLowerCase().trim();
  var normalized = normalizeIngredientName(name);

  function matchTerm(iname, term) {
    return iname.includes(term) || term.includes(iname);
  }

  // 1. User's own custom ingredients (most specific)
  var userIng = (AppState.userIngredients || []).find(function(ing) {
    var iname = ing.name.toLowerCase();
    return matchTerm(iname, n) || matchTerm(iname, normalized);
  });
  if (userIng && userIng.calories != null) return userIng;

  // 2. Storage guide custom ingredients (legacy, rarely has nutrition)
  var custom = AppState.customIngredients.find(function(ing) {
    var iname = ing.name.toLowerCase();
    return matchTerm(iname, n) || matchTerm(iname, normalized);
  });
  if (custom && custom.calories) return custom;

  // 3. Built-in LOCAL_NUTRITION_DB (try original, normalized, first keyword)
  function searchDB(term) {
    if (!term) return null;
    return LOCAL_NUTRITION_DB.find(function(item) {
      var iname = item.name.toLowerCase();
      return iname.includes(term) || term.includes(iname);
    }) || null;
  }
  return searchDB(n)
    || searchDB(normalized)
    || searchDB(normalized.split(/\s+/)[0])
    || null;
}

function openNutritionGoalsModal() {
  // Populate form with current goals
  document.getElementById('goal-calories').value = AppState.nutritionGoals.calories;
  document.getElementById('goal-protein').value = AppState.nutritionGoals.protein;
  document.getElementById('goal-carbs').value = AppState.nutritionGoals.carbs;
  document.getElementById('goal-fat').value = AppState.nutritionGoals.fat;
  document.getElementById('goal-fiber').value = AppState.nutritionGoals.fiber;
  document.getElementById('goal-sodium').value = AppState.nutritionGoals.sodium;
  
  document.getElementById('nutrition-goals-modal').classList.remove('hidden');
}

function closeNutritionGoalsModal() {
  document.getElementById('nutrition-goals-modal').classList.add('hidden');
}

function saveNutritionGoals(e) {
  e.preventDefault();
  
  AppState.nutritionGoals = {
    calories: parseInt(document.getElementById('goal-calories').value),
    protein: parseInt(document.getElementById('goal-protein').value),
    carbs: parseInt(document.getElementById('goal-carbs').value),
    fat: parseInt(document.getElementById('goal-fat').value),
    fiber: parseInt(document.getElementById('goal-fiber').value),
    sodium: parseInt(document.getElementById('goal-sodium').value)
  };
  
  updateNutritionGoalsDisplay();
  closeNutritionGoalsModal();
  saveData();
}

function updateNutritionGoalsDisplay() {
  document.getElementById('daily-calories-goal').textContent = AppState.nutritionGoals.calories;
  document.getElementById('daily-protein-goal').textContent = AppState.nutritionGoals.protein;
  document.getElementById('daily-carbs-goal').textContent = AppState.nutritionGoals.carbs;
  document.getElementById('daily-fat-goal').textContent = AppState.nutritionGoals.fat;
}

function renderNutritionTab() {
  // chart.min.js is no longer parsed at startup; load it the first time Nutrition opens.
  if (window.Chart) renderWeeklyNutritionChart();
  else if (!nutritionChartScript) {
    const script = document.createElement('script');
    nutritionChartScript = script;
    script.src = 'chart.min.js' + shellAssetQuery;
    script.onload = function() {
      if (document.getElementById('nutrition').classList.contains('active')) renderWeeklyNutritionChart();
    };
    script.onerror = function() {
      script.remove();
      nutritionChartScript = null;
      if (document.getElementById('nutrition').classList.contains('active')) showErrorMessage('Could not load the nutrition chart.');
    };
    document.head.appendChild(script);
  }
  renderDailyNutritionBreakdown();
  filterRecipesByNutrition();
}

let nutritionChartScript = null;

function openMissingNutritionHelp() {
  alert('To add nutrition to a recipe:\n1. Click "📊 Set Nutrition" on any recipe card, OR go to My Recipes and click Edit.\n2. In the recipe form, use the "🔍 Look up nutrition data" search box (USDA Food Database).\n3. Search for your main ingredient, click a result to fill in the values, then save the recipe.');
}

function calculateDayNutrition(dayPlan) {
  const totals = { calories: 0, protein: 0, carbs: 0, fat: 0 };
  const addRecipe = id => {
    const recipe = AppState.recipes.find(r => String(r.id) === String(id));
    if (!recipe) return;
    const n = calculateRecipeNutrition(recipe);
    totals.calories += n.calories;
    totals.protein  += n.protein;
    totals.carbs    += n.carbs;
    totals.fat      += n.fat;
  };
  ['breakfast', 'lunch', 'dinner'].forEach(meal => { if (dayPlan[meal]) addRecipe(dayPlan[meal]); });
  (dayPlan.snacks || []).forEach(addRecipe);
  return totals;
}

function renderDailyNutritionBreakdown() {
  const el = document.getElementById('daily-nutrition-breakdown');
  if (!el) return;

  const days = ['Monday','Tuesday','Wednesday','Thursday','Friday','Saturday','Sunday'];
  const goalCal = Number(AppState.nutritionGoals.calories) || 2000;

  const rows = days.map(day => {
    const n = calculateDayNutrition(AppState.weeklyPlan[day]);
    const isEmpty = n.calories === 0 && n.protein === 0;
    const pct = Math.min(Math.round((n.calories / goalCal) * 100), 100);
    const over = n.calories > goalCal * 1.15;
    const low  = n.calories < goalCal * 0.5 && !isEmpty;
    const barColor = over ? '#e74c3c' : low ? '#f39c12' : '#21808D';

    return `
      <div class="day-nutrition-row">
        <div class="day-nutrition-label">${day.slice(0, 3)}</div>
        <div class="day-nutrition-bar-wrap">
          <div class="day-nutrition-bar" style="width:${isEmpty ? 0 : pct}%;background:${barColor};"></div>
        </div>
        ${isEmpty
          ? '<div class="day-nutrition-stats empty">No meals planned</div>'
          : `<div class="day-nutrition-stats">
               <span>${Math.round(n.calories)} kcal</span>
               <span>${Math.round(n.protein)}g protein</span>
               <span>${Math.round(n.carbs)}g carbs</span>
               <span>${Math.round(n.fat)}g fat</span>
             </div>`
        }
      </div>`;
  }).join('');

  el.innerHTML = `
    <div class="day-nutrition-goal-note">Goal: ${goalCal} kcal / day</div>
    ${rows}`;
}

function renderWeeklyNutritionChart() {
  const ctx = document.getElementById('nutrition-chart').getContext('2d');
  
  // Calculate weekly nutrition from planned meals
  const weeklyNutrition = calculateWeeklyNutrition();
  
  if (window.nutritionChart) {
    window.nutritionChart.destroy();
  }
  
  window.nutritionChart = new Chart(ctx, {
    type: 'bar',
    data: {
      labels: ['Calories', 'Protein (g)', 'Carbs (g)', 'Fat (g)', 'Fiber (g)', 'Sodium (mg)'],
      datasets: [{
        label: 'Weekly Average',
        data: [
          weeklyNutrition.calories / 7,
          weeklyNutrition.protein / 7,
          weeklyNutrition.carbs / 7,
          weeklyNutrition.fat / 7,
          weeklyNutrition.fiber / 7,
          weeklyNutrition.sodium / 7
        ],
        backgroundColor: '#1FB8CD',
        borderColor: '#1FB8CD',
        borderWidth: 1
      }, {
        label: 'Daily Goals',
        data: [
          AppState.nutritionGoals.calories,
          AppState.nutritionGoals.protein,
          AppState.nutritionGoals.carbs,
          AppState.nutritionGoals.fat,
          AppState.nutritionGoals.fiber,
          AppState.nutritionGoals.sodium
        ],
        backgroundColor: '#FFC185',
        borderColor: '#FFC185',
        borderWidth: 1
      }]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      scales: {
        y: {
          beginAtZero: true
        }
      },
      plugins: {
        legend: {
          display: true
        }
      }
    }
  });
}

function calculateWeeklyNutrition() {
  const weeklyTotal = { calories: 0, protein: 0, carbs: 0, fat: 0, fiber: 0, sodium: 0 };
  
  Object.keys(AppState.weeklyPlan).forEach(day => {
    Object.keys(AppState.weeklyPlan[day]).forEach(meal => {
      const mealData = AppState.weeklyPlan[day][meal];
      
      if (meal === 'snacks') {
        mealData.forEach(recipeId => {
          const recipe = AppState.recipes.find(r => String(r.id) === String(recipeId));
          if (recipe) {
            const nutrition = calculateRecipeNutrition(recipe);
            weeklyTotal.calories += nutrition.calories;
            weeklyTotal.protein += nutrition.protein;
            weeklyTotal.carbs += nutrition.carbs;
            weeklyTotal.fat += nutrition.fat;
            weeklyTotal.fiber += nutrition.fiber;
            weeklyTotal.sodium += nutrition.sodium;
          }
        });
      } else if (mealData) {
        const recipe = AppState.recipes.find(r => String(r.id) === String(mealData));
        if (recipe) {
          const nutrition = calculateRecipeNutrition(recipe);
          weeklyTotal.calories += nutrition.calories;
          weeklyTotal.protein += nutrition.protein;
          weeklyTotal.carbs += nutrition.carbs;
          weeklyTotal.fat += nutrition.fat;
          weeklyTotal.fiber += nutrition.fiber;
          weeklyTotal.sodium += nutrition.sodium;
        }
      }
    });
  });
  
  return weeklyTotal;
}

function filterRecipesByNutrition() {
  const filterType = document.getElementById('nutrition-filter-type').value;
  const resultsContainer = document.getElementById('nutrition-filtered-recipes');
  
  let filteredRecipes = AppState.recipes;
  
  if (filterType) {
    filteredRecipes = AppState.recipes.filter(recipe => {
      const nutrition = calculateRecipeNutrition(recipe);
      const perServing = {
        calories: nutrition.calories / recipe.currentServings,
        protein: nutrition.protein / recipe.currentServings,
        carbs: nutrition.carbs / recipe.currentServings,
        fat: nutrition.fat / recipe.currentServings,
        fiber: nutrition.fiber / recipe.currentServings
      };
      
      switch (filterType) {
        case 'high-protein':
          return perServing.protein > 25;
        case 'low-carb':
          return perServing.carbs < 15;
        case 'low-calorie':
          return perServing.calories < 300;
        case 'high-fiber':
          return perServing.fiber > 5;
        default:
          return true;
      }
    });
  }
  
  resultsContainer.innerHTML = filteredRecipes.map(recipe => {
    const nutrition = calculateRecipeNutrition(recipe);
    const perServing = {
      calories: Math.round(nutrition.calories / recipe.currentServings),
      protein: Math.round(nutrition.protein / recipe.currentServings),
      carbs: Math.round(nutrition.carbs / recipe.currentServings),
      fat: Math.round(nutrition.fat / recipe.currentServings),
      fiber: Math.round(nutrition.fiber / recipe.currentServings)
    };
    const hasNutrition = perServing.calories > 0;

    return `
      <div class="recipe-card nutr-recipe-card">
        <div class="nutr-card-top">
          <h4 class="nutr-card-name">${escapeHtml(recipe.name)}</h4>
          <span class="nutr-card-servings">${escapeHtml(String(recipe.currentServings))} serving${recipe.currentServings !== 1 ? 's' : ''}</span>
        </div>
        ${hasNutrition ? `
        <div class="nutr-macros">
          <div class="nutr-macro nutr-cal">
            <span class="nutr-macro-val">${perServing.calories}</span>
            <span class="nutr-macro-lbl">kcal</span>
          </div>
          <div class="nutr-macro">
            <span class="nutr-macro-val">${perServing.protein}g</span>
            <span class="nutr-macro-lbl">protein</span>
          </div>
          <div class="nutr-macro">
            <span class="nutr-macro-val">${perServing.carbs}g</span>
            <span class="nutr-macro-lbl">carbs</span>
          </div>
          <div class="nutr-macro">
            <span class="nutr-macro-val">${perServing.fat}g</span>
            <span class="nutr-macro-lbl">fat</span>
          </div>
          ${perServing.fiber > 0 ? `<div class="nutr-macro"><span class="nutr-macro-val">${perServing.fiber}g</span><span class="nutr-macro-lbl">fiber</span></div>` : ''}
        </div>` : `
        <p class="nutrition-missing-note">No nutrition data yet.
          <button class="btn-link" onclick="openEditRecipeModal('${escJAttr(recipe.id)}')">Add in recipe editor →</button>
        </p>`}
        <div class="nutr-card-actions">
          <button class="btn btn--primary btn--sm" onclick="addRecipeToPlanFromNutrition('${escJAttr(recipe.id)}')">+ Add to Plan</button>
          ${!hasNutrition ? `<button class="btn btn--outline btn--sm" onclick="openEditRecipeModal('${escJAttr(recipe.id)}')">Set Nutrition</button>` : ''}
        </div>
      </div>
    `;
  }).join('');
}

// Ingredient CRUD functions
function openAddIngredientModal() {
  AppState.currentEditingIngredient = null;
  document.getElementById('ingredient-modal-title').textContent = 'Add New Ingredient';
  clearIngredientForm();
  document.getElementById('ingredient-modal').classList.remove('hidden');
}

function openEditIngredientModal(ingredientId) {
  const ingredient = AppState.customIngredients.find(i => i.id === ingredientId);
  if (!ingredient) return;
  
  AppState.currentEditingIngredient = ingredientId;
  document.getElementById('ingredient-modal-title').textContent = 'Edit Ingredient';
  
  // Populate form
  document.getElementById('ingredient-name').value = ingredient.name;
  document.getElementById('ingredient-category').value = ingredient.category;
  document.getElementById('ingredient-price').value = ingredient.pricePerUnit || '';
  document.getElementById('ingredient-unit').value = ingredient.unit || '';
  document.getElementById('ingredient-fridge-life').value = ingredient.fridgeLife;
  document.getElementById('ingredient-freezer-life').value = ingredient.freezerLife;
  document.getElementById('ingredient-storage-method').value = ingredient.storageMethod;
  document.getElementById('ingredient-storage-tips').value = ingredient.storageTips || '';
  document.getElementById('ingredient-calories').value = ingredient.calories || '';
  document.getElementById('ingredient-protein').value = ingredient.protein || '';
  document.getElementById('ingredient-carbs').value = ingredient.carbs || '';
  document.getElementById('ingredient-fat').value = ingredient.fat || '';
  document.getElementById('ingredient-fiber').value = ingredient.fiber || '';
  document.getElementById('ingredient-sodium').value = ingredient.sodium || '';
  
  document.getElementById('ingredient-modal').classList.remove('hidden');
}

function closeIngredientModal() {
  document.getElementById('ingredient-modal').classList.add('hidden');
  clearIngredientForm();
}

function clearIngredientForm() {
  document.getElementById('ingredient-form').reset();
}

function saveIngredient(e) {
  e.preventDefault();
  
  const ingredient = {
    id: AppState.currentEditingIngredient || Date.now(),
    name: document.getElementById('ingredient-name').value,
    category: document.getElementById('ingredient-category').value,
    pricePerUnit: parseFloat(document.getElementById('ingredient-price').value) || 0,
    unit: document.getElementById('ingredient-unit').value,
    fridgeLife: parseInt(document.getElementById('ingredient-fridge-life').value),
    freezerLife: parseInt(document.getElementById('ingredient-freezer-life').value),
    storageMethod: document.getElementById('ingredient-storage-method').value,
    storageTips: document.getElementById('ingredient-storage-tips').value,
    calories: parseFloat(document.getElementById('ingredient-calories').value) || 0,
    protein: parseFloat(document.getElementById('ingredient-protein').value) || 0,
    carbs: parseFloat(document.getElementById('ingredient-carbs').value) || 0,
    fat: parseFloat(document.getElementById('ingredient-fat').value) || 0,
    fiber: parseFloat(document.getElementById('ingredient-fiber').value) || 0,
    sodium: parseFloat(document.getElementById('ingredient-sodium').value) || 0
  };
  
  if (AppState.currentEditingIngredient) {
    // Update existing ingredient
    const index = AppState.customIngredients.findIndex(i => i.id === AppState.currentEditingIngredient);
    AppState.customIngredients[index] = ingredient;
  } else {
    // Add new ingredient
    AppState.customIngredients.push(ingredient);
  }
  
  renderStorageGuide();
  closeIngredientModal();
  saveData();
}

function deleteIngredient(ingredientId) {
  showConfirmDialog(
    'Delete ingredient?',
    '<p>Are you sure you want to delete this ingredient?</p>',
    'Delete',
    'Cancel',
    function() {
      AppState.customIngredients = AppState.customIngredients.filter(i => i.id !== ingredientId);
      renderStorageGuide();
      saveData();
    }
  );
}

function importIngredientsFromRecipes() {
  const newIngredients = [];
  
  AppState.recipes.forEach(recipe => {
    const ingredients = recipe.baseIngredients || recipe.ingredients || [];
    ingredients.forEach(ingredient => {
      // Check if ingredient already exists
      const exists = AppState.customIngredients.find(i => 
        i.name.toLowerCase() === ingredient.name.toLowerCase()
      );
      
      if (!exists) {
        newIngredients.push({
          id: Date.now() + Math.random(),
          name: ingredient.name,
          category: ingredient.category,
          pricePerUnit: 0,
          unit: 'per 100g',
          fridgeLife: 7,
          freezerLife: 90,
          storageMethod: 'Store properly in refrigerator',
          storageTips: 'Check regularly for freshness',
          calories: 0,
          protein: 0,
          carbs: 0,
          fat: 0,
          fiber: 0,
          sodium: 0
        });
      }
    });
  });
  
  AppState.customIngredients.push(...newIngredients);
  renderStorageGuide();
  alert(`Imported ${newIngredients.length} new ingredients from recipes.`);
}

// Cooking Hack CRUD functions
function openAddHackModal() {
  AppState.currentEditingHack = null;
  document.getElementById('hack-modal-title').textContent = 'Add New Cooking Hack';
  clearHackForm();
  document.getElementById('hack-modal').classList.remove('hidden');
}

function openEditHackModal(hackId) {
  const hack = AppState.customHacks.find(h => h.id === hackId);
  if (!hack) return;
  
  AppState.currentEditingHack = hackId;
  document.getElementById('hack-modal-title').textContent = 'Edit Cooking Hack';
  
  // Populate form
  document.getElementById('hack-title').value = hack.title;
  document.getElementById('hack-category').value = hack.category;
  document.getElementById('hack-description').value = hack.description;
  document.getElementById('hack-time-saved').value = hack.timeSaved || '';
  document.getElementById('hack-cost-savings').value = hack.costSavings || '';
  
  document.getElementById('hack-modal').classList.remove('hidden');
}

function closeHackModal() {
  document.getElementById('hack-modal').classList.add('hidden');
  clearHackForm();
}

function clearHackForm() {
  document.getElementById('hack-form').reset();
}

function saveHack(e) {
  e.preventDefault();
  
  const hack = {
    id: AppState.currentEditingHack || Date.now(),
    title: document.getElementById('hack-title').value,
    category: document.getElementById('hack-category').value,
    description: document.getElementById('hack-description').value,
    timeSaved: document.getElementById('hack-time-saved').value,
    costSavings: document.getElementById('hack-cost-savings').value
  };
  
  if (AppState.currentEditingHack) {
    // Update existing hack
    const index = AppState.customHacks.findIndex(h => h.id === AppState.currentEditingHack);
    AppState.customHacks[index] = hack;
  } else {
    // Add new hack
    AppState.customHacks.push(hack);
  }
  
  renderCookingHacks();
  closeHackModal();
  saveData();
}

function deleteHack(hackId) {
  showConfirmDialog(
    'Delete cooking hack?',
    '<p>Are you sure you want to delete this cooking hack?</p>',
    'Delete',
    'Cancel',
    function() {
      AppState.customHacks = AppState.customHacks.filter(h => h.id !== hackId);
      renderCookingHacks();
      saveData();
    }
  );
}

// Opens the recipe selection modal pre-filtered so the user can pick a day/meal
function addRecipeToPlanFromNutrition(recipeId) {
  // Switch to planner tab so context is clear, then open meal slot picker
  const days = ['Monday','Tuesday','Wednesday','Thursday','Friday','Saturday','Sunday'];
  const meals = ['breakfast','lunch','dinner','snacks'];
  const dayOpts = days.map(d => `<option value="${d}">${d}</option>`).join('');
  const mealOpts = meals.map(m => `<option value="${m}">${m.charAt(0).toUpperCase()+m.slice(1)}</option>`).join('');

  const existing = document.getElementById('quick-plan-picker');
  if (existing) existing.remove();

  const picker = document.createElement('div');
  picker.id = 'quick-plan-picker';
  picker.style.cssText = 'position:fixed;top:50%;left:50%;transform:translate(-50%,-50%);background:var(--color-surface);border:1px solid var(--color-border);border-radius:12px;padding:1.5rem;z-index:9999;box-shadow:0 8px 32px rgba(0,0,0,0.2);min-width:280px;';
  picker.innerHTML = `
    <h3 style="margin:0 0 1rem">Add to Weekly Plan</h3>
    <label style="display:block;margin-bottom:.5rem">Day
      <select id="qpp-day" style="display:block;width:100%;margin-top:.25rem;padding:.5rem;border:1px solid var(--color-border);border-radius:6px;background:var(--color-surface);">${dayOpts}</select>
    </label>
    <label style="display:block;margin-bottom:1rem">Meal
      <select id="qpp-meal" style="display:block;width:100%;margin-top:.25rem;padding:.5rem;border:1px solid var(--color-border);border-radius:6px;background:var(--color-surface);">${mealOpts}</select>
    </label>
    <div style="display:flex;gap:.5rem;justify-content:flex-end">
      <button onclick="document.getElementById('quick-plan-picker').remove()" style="padding:.5rem 1rem;border:1px solid var(--color-border);border-radius:6px;background:none;cursor:pointer;">Cancel</button>
      <button onclick="confirmQuickPlan('${escJAttr(recipeId)}')" style="padding:.5rem 1rem;border:none;border-radius:6px;background:var(--color-primary);color:#fff;cursor:pointer;">Add</button>
    </div>
  `;
  document.body.appendChild(picker);
}

function confirmQuickPlan(recipeId) {
  const day  = document.getElementById('qpp-day').value;
  const meal = document.getElementById('qpp-meal').value;
  AppState.selectedMealSlot = { day, meal };
  selectRecipeForPlanning(recipeId);
  document.getElementById('quick-plan-picker').remove();
}

// Global functions for onclick handlers
window.updateServingSize = updateServingSize;
window.resetServingSize = resetServingSize;
window.openEditRecipeModal = openEditRecipeModal;
window.deleteRecipe = deleteRecipe;
window.openRecipeSelectionModal = openRecipeSelectionModal;
window.selectRecipeForPlanning = selectRecipeForPlanning;
window.togglePlannerDay = togglePlannerDay;
window.toggleAllPlannerDays = toggleAllPlannerDays;
window.addRecipeToPlanFromNutrition = addRecipeToPlanFromNutrition;
window.confirmQuickPlan = confirmQuickPlan;
window.removeRecipeFromSlot = removeRecipeFromSlot;
window.copyDay = copyDay;
window.clearDay = clearDay;
window.pasteDayInto = pasteDayInto;
window.cancelCopyDay = cancelCopyDay;
window.toggleGroceryItem = toggleGroceryItem;
window.removeIngredientField = removeIngredientField;
window.filterCookingHacks = filterCookingHacks;
window.calculateRecipeCost = calculateRecipeCost;
window.openEditIngredientModal = openEditIngredientModal;
window.deleteIngredient = deleteIngredient;
window.openEditHackModal = openEditHackModal;
window.deleteHack = deleteHack;
window.filterRecipesByNutrition = filterRecipesByNutrition;
window.openMissingNutritionHelp = openMissingNutritionHelp;
window.searchUSDAFallback = searchUSDAFallback;
window.getCategoryIcon = getCategoryIcon;
window.showSuccessMessage = showSuccessMessage;
window.clearLocalStorage = clearLocalStorage;
// These were missing — caused dark mode, pantry, auth, and export buttons to silently do nothing
window.addToPantry = addToPantry;
window.togglePantrySection = togglePantrySection;
window.togglePantryCard = togglePantryCard;
window.removeFromPantry = removeFromPantry;
window.updatePantryDate = updatePantryDate;
window.updatePantryShelf = updatePantryShelf;
window.updatePantryQty = updatePantryQty;
window.setPantryStorage = setPantryStorage;
window.togglePantryStaple = togglePantryStaple;
window.cycleStapleLevel = cycleStapleLevel;
window.togglePantryGuide = togglePantryGuide;
window.togglePantryExpand = togglePantryExpand;
window.togglePantryDateMode = togglePantryDateMode;
window.togglePantrySelectMode = togglePantrySelectMode;
window.exitPantrySelectMode = exitPantrySelectMode;
window.togglePantrySelected = togglePantrySelected;
window.moveSelectedPantryItems = moveSelectedPantryItems;
window.deleteSelectedPantryItems = deleteSelectedPantryItems;
window.clearExpiredPantryItems = clearExpiredPantryItems;
window.keepAttentionItem = keepAttentionItem;
window.removeAttentionItem = removeAttentionItem;
window.removeAllExpired = removeAllExpired;
window.markRecipeCooked = markRecipeCooked;
window.openManualCookedModal = openManualCookedModal;
window.closeManualCookedModal = closeManualCookedModal;
window.saveManualCookedMeal = saveManualCookedMeal;
window.setCookedStorage = setCookedStorage;
window.updateCookedDate = updateCookedDate;
window.removeCookedMeal = removeCookedMeal;
window.renderCookedMeals = renderCookedMeals;
window.dismissFreshnessBanner = dismissFreshnessBanner;
window.goToFreshnessTab = goToFreshnessTab;
window.viewFreshnessDetails = viewFreshnessDetails;
window.goToTab = function (t) { showTab(t); };
window.dismissGettingStarted = dismissGettingStarted;
window.renderIngredientsTab = renderIngredientsTab;
window.openAddUserIngredientModal = openAddUserIngredientModal;
window.openEditUserIngredientModal = openEditUserIngredientModal;
window.closeUserIngredientModal = closeUserIngredientModal;
window.saveUserIngredient = saveUserIngredient;
window.deleteUserIngredient = deleteUserIngredient;
window.filterIngredientCatalog = filterIngredientCatalog;
window.addMyStore = addMyStore;
window.removeMyStore = removeMyStore;
window.saveIngredientUnit = saveIngredientUnit;
window.saveIngredientStorePrice = saveIngredientStorePrice;
window.showPantryAddRow = showPantryAddRow;
window.confirmAddIngredientToPantry = confirmAddIngredientToPantry;
window.removeIngredientFromPantry = removeIngredientFromPantry;
window.searchNutritionDB = searchNutritionDB;
window.applyNutritionResult = applyNutritionResult;
window.exportData = exportData;
window.importData = importData;
window.openLoginModal = openLoginModal;
window.closeLoginModal = closeLoginModal;
window.openSignupModal = openSignupModal;
window.closeSignupModal = closeSignupModal;
window.signOut = signOut;
window.resendVerification = resendVerification;
window.recheckVerification = recheckVerification;
window.saveUsername = saveUsername;
window.openUsernameModal = openUsernameModal;
window.closeUsernameModal = closeUsernameModal;
window.importFromCSV = importFromCSV;
window.saveWeekAsTemplate = saveWeekAsTemplate;
window.loadWeekTemplate = loadWeekTemplate;
window.openPrepMode = openPrepMode;
window.closePrepMode = closePrepMode;
window.prevPlannerDay = prevPlannerDay;
window.nextPlannerDay = nextPlannerDay;
window.printGroceryList = printGroceryList;
window.copyGroceryList = copyGroceryList;
window.openDeleteAccountModal = openDeleteAccountModal;
window.closeDeleteAccountModal = closeDeleteAccountModal;
window.deleteAccount = deleteAccount;
window.removePhoto = removePhoto;
window.closeCustomItemModal = closeCustomItemModal;
window.confirmCustomGroceryItem = confirmCustomGroceryItem;
window.openPasteRecipeModal = openPasteRecipeModal;
window.closePasteRecipeModal = closePasteRecipeModal;
window.parseAndImportRecipe = parseAndImportRecipe;
window.closeCSVPreviewModal = closeCSVPreviewModal;
window.downloadCSVTemplate = downloadCSVTemplate;
window.confirmCSVImport = confirmCSVImport;
window.openNutritionGoalsModal = openNutritionGoalsModal;
window.closeNutritionGoalsModal = closeNutritionGoalsModal;
window.saveNutritionGoals = saveNutritionGoals;

// Export/Import functionality
function exportData() {
  try {
    const dataToExport = {
      recipes: AppState.recipes,
      weeklyPlan: AppState.weeklyPlan,
      groceryList: AppState.groceryList,
      nutritionGoals: AppState.nutritionGoals,
      customIngredients: AppState.customIngredients,
      customHacks: AppState.customHacks,
      flavors: AppState.flavors,
      preparedFlavors: AppState.preparedFlavors,
      pantry: AppState.pantry,
      userIngredients: AppState.userIngredients,
      ingredientPrices: AppState.ingredientPrices,
      myStores: AppState.myStores,
      customStores: AppState.customStores,
      cookedMeals: AppState.cookedMeals,
      mealConsumptions: serializableMealConsumptions(AppState.mealConsumptions),
      mealConsumptionConflicts: serializableMealConsumptionConflicts(AppState.mealConsumptionConflicts),
      cookHistory: AppState.cookHistory,
      recentRecipes: AppState.recentRecipes,
      deletions: normalizeDeletions(AppState.deletions),
      inventoryVerifiedAt: AppState.inventoryVerifiedAt,
      plannedBatches: normalizePlannedBatches(AppState.plannedBatches),
      exportedAt: new Date().toISOString(),
      // Bumped because the payload gained a field. Import accepts ALL of 1.1-1.7
      // — an older file simply has no `flavors`/`preparedFlavors`/`inventoryVerifiedAt`/
      // `mealConsumptions`/`deletions`/`plannedBatches`/`cookHistory` key and imports as it always did.
      version: '1.7'
    };
    
    const dataStr = JSON.stringify(dataToExport, null, 2);
    const dataBlob = new Blob([dataStr], { type: 'application/json' });
    const url = URL.createObjectURL(dataBlob);
    
    const link = document.createElement('a');
    link.href = url;
    link.download = `meal-prep-data-${new Date().toISOString().split('T')[0]}.json`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    
    showSuccessMessage('Data exported successfully!');
  } catch (error) {
    console.error('Error exporting data:', error);
    showErrorMessage('Failed to export data. Please try again.');
  }
}

function unionStrings(a, b) {
  var out = (a || []).slice();
  (b || []).forEach(function(s) { if (out.indexOf(s) < 0) out.push(s); });
  return out;
}

// Fill only EMPTY plan slots from an imported plan — never overwrite a meal you
// already planned. Snacks are unioned.
function mergeWeeklyPlan(imported, state = AppState) {
  ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'].forEach(function(day) {
    if (!imported[day]) return;
    if (!state.weeklyPlan[day]) state.weeklyPlan[day] = { breakfast: null, lunch: null, dinner: null, snacks: [] };
    ['breakfast', 'lunch', 'dinner'].forEach(function(meal) {
      if (!state.weeklyPlan[day][meal] && imported[day][meal]) state.weeklyPlan[day][meal] = imported[day][meal];
    });
    var cur = state.weeklyPlan[day].snacks || [];
    (imported[day].snacks || []).forEach(function(id) { if (cur.indexOf(id) < 0) cur.push(id); });
    state.weeklyPlan[day].snacks = cur;
  });
}

// ── Planned batches (meal-prep plan with no day required) ───────────────────
// A batch is "make N servings of this recipe this week". It is plan state, NOT a
// TOMBSTONE_KEYS collection (a union merge without tombstones would resurrect a batch
// the user removed): a stale save merges it against the last cloud copy seen, see
// mergeUntrackedLists(). Prepping a batch turns it into a cookedMeals record and removes it
// from the plan — see completePlannedBatch().
function normalizePlannedBatch(b) {
  if (!b || typeof b !== 'object') return null;
  var recipeId = b.recipeId == null ? '' : String(b.recipeId).trim();
  if (!recipeId) return null;
  var servings = Number(b.servings);
  servings = (Number.isFinite(servings) && servings >= 1) ? Math.min(99, Math.round(servings)) : null;
  return {
    id: (b.id != null && String(b.id).trim()) ? String(b.id) : ('pb_' + Date.now() + '_' + Math.random().toString(36).slice(2, 7)),
    recipeId: recipeId,
    servings: servings,
    addedAt: typeof b.addedAt === 'string' ? b.addedAt : null
  };
}

function normalizePlannedBatches(list) {
  if (!Array.isArray(list)) return [];
  var seen = {};
  var out = [];
  list.forEach(function(b) {
    var n = normalizePlannedBatch(b);
    if (!n || seen[n.id]) return;
    seen[n.id] = true;
    out.push(n);
  });
  return out;
}

// Fill-only, same rule as mergeWeeklyPlan(): add batches whose id is missing, never
// overwrite or drop one already planned.
function mergePlannedBatches(incoming, state = AppState) {
  var cur = normalizePlannedBatches(state.plannedBatches);
  var have = {};
  cur.forEach(function(b) { have[b.id] = true; });
  normalizePlannedBatches(incoming).forEach(function(b) { if (!have[b.id]) cur.push(b); });
  state.plannedBatches = cur;
}

// Union by recipe and date, newest first, capped at 100 like _doMarkCooked(). Existing
// entries are never dropped: imported ones only fill the room left, newest first.
function mergeCookHistory(existing, incoming) {
  var current = (existing || []).slice();
  var key = h => JSON.stringify([String(h && h.recipeId), String(h && h.date)]);
  var time = h => Date.parse(h && h.date) || 0;
  var newestFirst = (a, b) => time(b) - time(a);
  var have = new Set(current.map(key));
  var added = (incoming || []).filter(function(h) {
    if (have.has(key(h))) return false;
    have.add(key(h));
    return true;
  }).sort(newestFirst).slice(0, Math.max(0, 100 - current.length));
  return added.length ? current.concat(added).sort(newestFirst) : current;
}

function importData() {
  const isCurrentSession = bindHouseholdSession();
  const input = document.createElement('input');
  input.type = 'file';
  input.accept = '.json';
  input.onchange = function(event) {
    if (!isCurrentSession()) return;
    const file = event.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = function(e) {
      if (!isCurrentSession()) return;
      try {
        const importedData = JSON.parse(e.target.result);
        validateSnapshotData(importedData);
        var newRecipeCount = (importedData.recipes || []).filter(function(r) {
          return r && r.id != null && !AppState.recipes.some(function(x) { return String(x.id) === String(r.id); });
        }).length;
        var bodyMsg = newRecipeCount > 0
          ? 'Add <strong>' + newRecipeCount + ' new recipe' + (newRecipeCount === 1 ? '' : 's') + '</strong> and any other data from this file to your collection?<br><br>Nothing is removed — imported items are merged into what you already have.'
          : "Merge this file's data into your collection?<br><br>Nothing is removed — existing items win on any duplicates.";
        showConfirmDialog('Import data?', bodyMsg, 'Import', 'Cancel', async function() {
          var savedLocally = false;
          try {
            var next = prepareSnapshotChange(importedData, false);
            if (!createBackup('Import')) return;
            // Local wins: only recipes this import adds may write a photo doc.
            var existingIds = new Set(AppState.recipes.map(function(r) { return String(r.id); }));
            var saving = commitSnapshotChange(next, importedData.groceryList);
            if (!saving) return;
            savedLocally = true;
            var photoUpload = AppState.currentUser
              ? uploadRecipePhotos(next.recipes.filter(function(r) { return !existingIds.has(String(r.id)); }))
              : Promise.resolve([]);
            renderRecipes();
            renderWeeklyPlanner();
            renderGroceryList();
            renderStorageGuide();
            renderCookingHacks();
            renderFlavors();
            renderPreparedFlavors();
            renderCookedMeals();
            renderPantry();
            renderIngredientsTab();
            updateNutritionGoalsDisplay();
            updateFreshnessBadges();
            renderFreshnessBanner();
            renderInventoryVerifiedStatus();
            var synced = await saving;
            var missingPhotos = await photoUpload;
            if (missingPhotos.length) showErrorMessage((synced ? 'Imported, but ' : 'Imported on this device. Cloud sync is pending, and ') +
              photoUploadShortfall(missingPhotos.length) + ' While online, and before reloading or closing the app, open and save again: ' +
              missingPhotos.map(function(r) { return r.name; }).join(', ') + '.');
            else showSuccessMessage(AppState.currentUser && !synced
              ? 'Imported on this device. Cloud sync is pending.' : newRecipeCount > 0
                ? 'Imported! Added ' + newRecipeCount + ' new recipe' + (newRecipeCount === 1 ? '' : 's') + ' to your collection.'
                : 'Imported and merged into your data.');
          } catch (importErr) {
            console.error('Error applying import:', importErr);
            showErrorMessage(savedLocally
              ? 'Data was imported locally, but the view could not refresh. Reload to view it.'
              : 'Import failed while applying data. Your existing data is unchanged.');
          }
        });
      } catch (error) {
        console.error('Error importing data:', error);
        showErrorMessage('Failed to import data. Please check the file format.');
      }
    };
    reader.readAsText(file);
  };
  input.click();
}

// "⋯ Data" dropdown menu (declutters the My Recipes header).
function toggleDataMenu(e) {
  if (e) e.stopPropagation();
  var panel = document.getElementById('data-menu-panel');
  if (!panel) return;
  var nowHidden = panel.classList.toggle('hidden');
  if (!nowHidden) {
    var btn = e && (e.currentTarget || e.target);
    if (btn) {
      var r = btn.getBoundingClientRect();
      panel.style.position = 'fixed';
      panel.style.top = (r.bottom + 4) + 'px';
      panel.style.left = r.left + 'px';
      panel.style.right = 'auto';
    }
  }
}
// Any click that reaches the document closes the menu. The toggle button calls
// stopPropagation, so opening it doesn't immediately re-close.
document.addEventListener('click', function () {
  var panel = document.getElementById('data-menu-panel');
  if (panel) panel.classList.add('hidden');
});

// Settings modal
function openSettingsModal() {
  var moreMenu = document.querySelector('.tab-more-menu');
  var moreBtn = document.querySelector('.tab-more-btn');
  if (moreMenu) moreMenu.classList.add('hidden');
  if (moreBtn) moreBtn.setAttribute('aria-expanded', 'false');
  updateSettingsModal();
  document.getElementById('settings-modal').classList.remove('hidden');
}
function closeSettingsModal() {
  document.getElementById('settings-modal').classList.add('hidden');
}
function saveDisplayName(value) {
  var name = value.trim();
  if (name) localStorage.setItem('mealPrepDisplayName', name);
  else localStorage.removeItem('mealPrepDisplayName');
}

function getDisplayName() {
  return localStorage.getItem('mealPrepDisplayName') || '';
}

function updateSettingsModal() {
  renderFoodAlertSetting();
  var signedIn = document.getElementById('settings-signed-in');
  var signedOut = document.getElementById('settings-signed-out');
  var emailEl = document.getElementById('settings-user-email');
  var nameInput = document.getElementById('settings-display-name');
  if (!signedIn || !signedOut) return;
  if (nameInput) nameInput.value = getDisplayName();
  if (AppState.currentUser) {
    if (emailEl) emailEl.textContent = AppState.currentUser.email;
    signedIn.classList.remove('hidden');
    signedOut.classList.add('hidden');
  } else {
    signedIn.classList.add('hidden');
    signedOut.classList.remove('hidden');
  }
}

window.openSettingsModal = openSettingsModal;
window.closeSettingsModal = closeSettingsModal;
window.saveDisplayName = saveDisplayName;
window.toggleFoodAlerts = toggleFoodAlerts;
window.exportData = exportData;
window.importData = importData;
window.restoreBackup = restoreBackup;
window.toggleDataMenu = toggleDataMenu;
window.handlePhotoUpload = handlePhotoUpload;
window.removePhoto = removePhoto;

// Firebase Authentication
function openLoginModal() {
  document.getElementById('login-modal').classList.remove('hidden');
}

function closeLoginModal() {
  document.getElementById('login-modal').classList.add('hidden');
  document.getElementById('login-form').reset();
}

function openSignupModal() {
  document.getElementById('signup-modal').classList.remove('hidden');
}

function closeSignupModal() {
  document.getElementById('signup-modal').classList.add('hidden');
  document.getElementById('signup-form').reset();
}

async function signIn(email, password) {
  try {
    const userCredential = await window.firebase.signInWithEmailAndPassword(window.firebase.auth, email, password);
    AppState.currentUser = userCredential.user;
    showSuccessMessage('Signed in successfully!');
    closeLoginModal();
    // R5: do NOT load here. onAuthStateChanged(user) is the SINGLE entry point for loadUserData()
    // + setupRealtimeListeners(). Loading here too ran the sign-in union/save twice (audit F4).
  } catch (error) {
    console.error('Sign in error:', error);
    showErrorMessage('Failed to sign in: ' + error.message);
  }
}

async function signUp(email, password) {
  try {
    const userCredential = await window.firebase.createUserWithEmailAndPassword(window.firebase.auth, email, password);
    AppState.currentUser = userCredential.user;
    // Send a verification link so we can trust the email (needed for sharing).
    if (window.firebase.sendEmailVerification) {
      try { await window.firebase.sendEmailVerification(userCredential.user); }
      catch (e) { console.error('Verification email failed:', e); }
    }
    showSuccessMessage('Account created! We emailed a verification link to ' + email + ' — verify it to enable recipe sharing.');
    closeSignupModal();
    // Initialize user data
    await initializeUserData();
  } catch (error) {
    console.error('Sign up error:', error);
    showErrorMessage('Failed to create account: ' + error.message);
  }
}

async function sendPasswordReset() {
  const email = document.getElementById('login-email').value.trim();
  if (!email) {
    showErrorMessage('Please enter your email address first.');
    return;
  }
  try {
    await window.firebase.sendPasswordResetEmail(window.firebase.auth, email);
    showSuccessMessage('Password reset email sent — check your inbox.');
  } catch (error) {
    console.error('Password reset error:', error);
    showErrorMessage('Could not send reset email: ' + error.message);
  }
}

async function signOut() {
  try {
    await window.firebase.signOut(window.firebase.auth);
    beginAuthSession(null);
    AppState.currentUser = null;
    showSuccessMessage('Signed out successfully!');
    // Clear UI and load local data
    updateAuthUI();
    loadFromLocalStorage();
    renderRecipes();
    renderWeeklyPlanner();
    renderStorageGuide();
    renderCookingHacks();
  } catch (error) {
    console.error('Sign out error:', error);
    showErrorMessage('Failed to sign out: ' + error.message);
  }
}

function updateAuthUI() {
  const userInfo = document.getElementById('user-info');
  const authButtons = document.getElementById('auth-buttons');
  const userEmail = document.getElementById('user-email');

  if (AppState.currentUser) {
    userEmail.textContent = AppState.currentUser.email;
    userInfo.classList.remove('hidden');
    authButtons.classList.add('hidden');
  } else {
    userInfo.classList.add('hidden');
    authButtons.classList.remove('hidden');
  }
  renderVerificationBanner();
  updateSyncIndicator();
  updateSettingsModal();
}

// Shows a banner while signed in with an unverified email. Core app stays
// usable; only sharing is gated (here + in the Firestore rules).
function renderVerificationBanner() {
  var existing = document.getElementById('email-verify-banner');
  var user = AppState.currentUser;
  var needsBanner = !!user && user.emailVerified === false;
  if (!needsBanner) { if (existing) existing.remove(); return; }
  if (existing) return;
  var banner = document.createElement('div');
  banner.id = 'email-verify-banner';
  banner.className = 'email-verify-banner';
  banner.innerHTML =
    '<span>' + icon('mail') + ' Verify your email (' + escapeHtml(user.email) + ') to enable recipe sharing.</span>' +
    '<span class="evb-actions">' +
    '<button type="button" onclick="resendVerification()">Resend email</button>' +
    '<button type="button" onclick="recheckVerification()">I\'ve verified</button>' +
    '</span>';
  var app = document.querySelector('.app') || document.body;
  app.insertBefore(banner, app.firstChild);
}

async function resendVerification() {
  if (!AppState.currentUser || !window.firebase || !window.firebase.sendEmailVerification) return;
  try {
    await window.firebase.sendEmailVerification(AppState.currentUser);
    showSuccessMessage('Verification email sent to ' + AppState.currentUser.email + '. Check your inbox and spam folder.');
  } catch (e) {
    console.error('Resend verification failed:', e);
    showErrorMessage('Could not send verification email: ' + e.message);
  }
}

async function recheckVerification() {
  if (!AppState.currentUser) return;
  try {
    await AppState.currentUser.reload();
    AppState.currentUser = window.firebase.auth.currentUser || AppState.currentUser;
    updateAuthUI();
    if (AppState.currentUser.emailVerified) showSuccessMessage('Email verified — sharing is now enabled! 🎉');
    else showErrorMessage('Not verified yet. Click the link in your email, then try again.');
  } catch (e) {
    console.error('Recheck verification failed:', e);
  }
}

// Firestore Data Management

// Builds the cloud payload from AppState. Photos are stripped (they live in the
// photos subcollection). Returns a plain object WITHOUT a version field.
// ── Delete-aware sync (tombstones) ───────────────────────────────────────────
// Whole-document sync makes a missing item ambiguous: deleted, or not-yet-synced? We resolve it
// by recording deletions as tombstones (id -> time) that sync like any other field and are honoured
// in every merge. Deletions are detected by DIFFING the curated lists against a per-session baseline
// (refreshed after each load/merge) — so no delete handler needs instrumenting. groceryList is
// excluded: it takes no tombstones. Removed Shop rows are detected by comparing with the last cloud
// copy instead (see mergeShopRows).
var TOMBSTONE_KEYS = ['recipes', 'pantry', 'customIngredients', 'customHacks', 'flavors', 'preparedFlavors', 'cookedMeals', 'userIngredients'];
var _idBaseline = null; // map of collection -> ids present right after the last load/merge
// recordLocalDeletions() treats a bigger simultaneous vanish than this as a transient
// load-race artifact, not a real user delete — see the guard there.
var MASS_DELETE_GUARD = 5;
var _warnedDroppedLegacyDeletions = false;

function isTombstoneCollection(collection) {
  return TOMBSTONE_KEYS.indexOf(collection) >= 0;
}

function emptyDeletionMap() {
  var out = {};
  TOMBSTONE_KEYS.forEach(function(key) { out[key] = Object.create(null); });
  return out;
}

function legacyDeletionCollectionForId(id) {
  var key = String(id);
  if (key.indexOf('flv-') === 0) return 'flavors';
  if (key.indexOf('cm_') === 0) return 'cookedMeals';
  if (key.indexOf('ui_') === 0) return 'userIngredients';
  if (key.indexOf('buy_') === 0 || key.indexOf('ib_') === 0 || key.indexOf('staple_') === 0) return 'pantry';
  return null;
}

function normalizeDeletions(raw) {
  var out = emptyDeletionMap();
  var dropped = 0;
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;

  Object.keys(raw).forEach(function(key) {
    var value = raw[key];
    if (isTombstoneCollection(key) && value && typeof value === 'object' && !Array.isArray(value)) {
      Object.keys(value).forEach(function(id) {
        if (value[id]) out[key][String(id)] = String(value[id]);
      });
      return;
    }

    var collection = legacyDeletionCollectionForId(key);
    if (collection && out[collection] && value) out[collection][String(key)] = String(value);
    else if (value) dropped++;
  });

  if (dropped && !_warnedDroppedLegacyDeletions) {
    console.warn('Dropped ' + dropped + ' ambiguous legacy deletion tombstone(s); collection identity was not recoverable.');
    _warnedDroppedLegacyDeletions = true;
  }
  return out;
}

function ensureDeletions() {
  AppState.deletions = normalizeDeletions(AppState.deletions);
  return AppState.deletions;
}

function deletionBucket(collection) {
  var dels = ensureDeletions();
  return isTombstoneCollection(collection) ? dels[collection] : {};
}

function writeTombstone(collection, id, when) {
  if (!isTombstoneCollection(collection) || id == null) return;
  var dels = ensureDeletions();
  when = when || new Date().toISOString();
  // A deletion on this device after an explicit restore stamped ahead of this clock must still win.
  var restored = loadExplicitStamps()[explicitStampKey(collection, id)];
  if (restored && restored >= when) when = new Date(Date.parse(restored) + 1).toISOString();
  dels[collection][String(id)] = when;
}
// D-106: an explicit restore must outrank the saved copy and any deletion even when this
// device's clock is behind theirs, so it is stamped just after them. That stamp is remembered,
// so a later deletion of the same item on this device is stamped after it in turn. Stamps
// more than a day ahead are treated as a broken clock and ignored.
var EXPLICIT_STAMPS_KEY = 'mealPrepExplicitStamps';
var explicitStamps = Object.create(null);
var explicitStampsSaved = true;
// Device-only and kept across restarts, so a deletion after reopening the app is still stamped
// after a restore stamped ahead of this clock. Entries already in the past are dropped.
function explicitStampKey(collection, id) {
  return stampAccountUid() + ':' + collection + ':' + String(id);
}
// Signed out (offline restart, SDK unavailable), the cached rows belong to the account whose
// baseline is saved with the cache, so its restore stamps still apply to them.
function stampAccountUid() {
  if (AppState.currentUser && AppState.currentUser.uid) return AppState.currentUser.uid;
  try { var cached = JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}') || {};
    return (cached.cloudBaseline && cached.cloudBaseline.uid) || ''; } catch (error) { return ''; }
}
function loadExplicitStamps() {
  // Merge, never replace: a stamp that could not be stored stays effective in this session.
  try {
    var stored = JSON.parse(localStorage.getItem(EXPLICIT_STAMPS_KEY) || '{}');
    if (stored && typeof stored === 'object') Object.keys(stored).forEach(function(key) {
      if (typeof stored[key] === 'string' && !(explicitStamps[key] >= stored[key])) explicitStamps[key] = stored[key];
    });
  } catch (error) { /* keep the in-memory copy */ }
  var now = new Date().toISOString(), changed = false;
  Object.keys(explicitStamps).forEach(function(key) { if (!(explicitStamps[key] > now)) { delete explicitStamps[key]; changed = true; } });
  if (changed) saveExplicitStamps();
  return explicitStamps;
}
function saveExplicitStamps() {
  try { localStorage.setItem(EXPLICIT_STAMPS_KEY, JSON.stringify(explicitStamps)); return true; }
  catch (error) { reportError(error, 'saveExplicitStamps'); return false; }
}
function afterKnownStamps(collection, id, stamps) {
  var now = Date.now(), latest = now, key = explicitStampKey(collection, id);
  stamps.concat([loadExplicitStamps()[key]]).forEach(function(at) {
    var t = at ? Date.parse(at) : NaN;
    if (Number.isFinite(t) && t < now + 86400000 && t + 1 > latest) latest = t + 1;
  });
  var stamp = new Date(latest).toISOString();
  if (latest > now) explicitStamps[key] = stamp; else delete explicitStamps[key];
  explicitStampsSaved = saveExplicitStamps();
  return stamp;
}

function readTombstone(collection, id) {
  if (!isTombstoneCollection(collection) || id == null) return null;
  var bucket = deletionBucket(collection);
  return ownTombstone(bucket, id) || null;
}

function ownTombstone(bucket, id) {
  return bucket && Object.prototype.hasOwnProperty.call(bucket, String(id)) ? bucket[String(id)] : undefined;
}

function clearTombstone(collection, id) {
  if (!isTombstoneCollection(collection) || id == null) return;
  var dels = ensureDeletions();
  delete dels[collection][String(id)];
}

function tombstoneCount(deletions) {
  var dels = normalizeDeletions(deletions);
  var n = 0;
  TOMBSTONE_KEYS.forEach(function(key) { n += Object.keys(dels[key] || {}).length; });
  return n;
}

function collectSyncedIds() {
  var s = {};
  TOMBSTONE_KEYS.forEach(function (key) {
    s[key] = Object.create(null);
    (AppState[key] || []).forEach(function (it) { if (it && it.id != null) s[key][String(it.id)] = it.updatedAt || true; });
  });
  return s;
}

// Remember the current id set so the next save can tell which ids the USER removed on this device.
function snapshotIdBaseline() { _idBaseline = collectSyncedIds(); _idBaselineFromBoot = false; }
var _idBaselineFromBoot = false; // taken at a local (no-SDK) start rather than after a sync

// At save time: an id that was in the baseline but is gone now was deleted here → tombstone it.
function recordLocalDeletions() {
  // While sign-in has replaced state but not merged the cache back, a missing row is not a removal (D-106).
  if (signInStateReplaced && AppState.currentUser && signInStateReplaced === AppState.currentUser.uid) return;
  if (!_idBaseline) { snapshotIdBaseline(); return; }
  var now = collectSyncedIds();
  var when = new Date().toISOString();
  var vanishedByCollection = {};
  var totalVanished = 0;
  TOMBSTONE_KEYS.forEach(function(collection) {
    var before = (_idBaseline && _idBaseline[collection]) || {};
    var after = now[collection] || {};
    var known = deletionBucket(collection);
    var vanished = Object.keys(before).filter(function (id) {
      if (after[id]) return false;
      // Already deleted at or after the copy this device last showed: an imported deletion
      // (cloud load, realtime, another tab). Re-stamping it now could delete a later restore.
      var deletedAt = ownTombstone(known, id), shownAt = typeof before[id] === 'string' ? before[id] : '';
      return !(deletedAt && deletedAt >= shownAt);
    });
    vanishedByCollection[collection] = vanished;
    totalVanished += vanished.length;
  });
  // SAFETY GUARD: a real user deletes items one or two at a time, and every edit saves — so a
  // genuine delete records only a few tombstones per call. A large batch vanishing at once almost
  // always means AppState was transiently empty during a startup/sync race, NOT a real delete.
  // Tombstoning those ids would propagate phantom mass-deletes to every device and wipe data.
  // Keep the old aggregate guard semantics even though tombstones are now collection-keyed: a
  // small collection must not fall through just because the larger collections tripped the race.
  // "Clear All Data" tombstones explicitly in clearLocalStorage(), so that intentional wipe is
  // unaffected by this guard.
  if (totalVanished > MASS_DELETE_GUARD) {
    console.warn('recordLocalDeletions: ignored ' + totalVanished + ' simultaneous disappearances across synced collections as a suspected transient load state (not tombstoning).');
    // A boot-time baseline predates any state replacement; start again from what is shown now
    // (the behaviour before a boot baseline existed), so later deletions are still recorded.
    if (_idBaselineFromBoot) snapshotIdBaseline();
    return; // keep _idBaseline unchanged so state can re-align once the transient empty resolves
  }
  TOMBSTONE_KEYS.forEach(function(collection) {
    var vanished = vanishedByCollection[collection] || [];
    vanished.forEach(function (id) { writeTombstone(collection, id, when); });
  });
  _idBaseline = now;
}

// Union two tombstone maps; the later deletedAt wins.
function mergeDeletions(remote, state = AppState) {
  remote = normalizeDeletions(remote);
  var local = state.deletions = normalizeDeletions(state.deletions);
  TOMBSTONE_KEYS.forEach(function(collection) {
    Object.keys(remote[collection] || {}).forEach(function (id) {
      if (!local[collection][id] || remote[collection][id] > local[collection][id]) {
        local[collection][id] = remote[collection][id];
      }
    });
  });
}

// Drop any tombstoned item from the curated lists. A re-add makes a NEW id, so it isn't suppressed.
function applyTombstones() {
  var dels = ensureDeletions();
  TOMBSTONE_KEYS.forEach(function (key) {
    var bucket = dels[key] || {};
    if (!Object.keys(bucket).length) return;
    AppState[key] = (AppState[key] || []).filter(function (it) {
      if (!it || it.id == null) return true;
      var tombAt = ownTombstone(bucket, it.id);
      if (!tombAt) return true;        // no tombstone — keep
      if (!it.updatedAt) return false; // legacy item without timestamp — tombstone wins
      return it.updatedAt > tombAt;    // LWW: keep item only if it's newer than the tombstone
    });
  });
}

// Keep the tombstone map bounded — forget markers older than 180 days.
function purgeOldTombstones() {
  var dels = ensureDeletions();
  var cutoff = new Date(Date.now() - 180 * 864e5).toISOString();
  TOMBSTONE_KEYS.forEach(function(collection) {
    Object.keys(dels[collection] || {}).forEach(function (id) {
      if (dels[collection][id] < cutoff) delete dels[collection][id];
    });
  });
}

function withoutRecipePhoto(recipe) {
  if (!recipe?.photo) return recipe;
  const copy = { ...recipe };
  delete copy.photo;
  return copy;
}

function buildFirestorePayload() {
  return {
    recipes: AppState.recipes.map(withoutRecipePhoto),
    weeklyPlan: AppState.weeklyPlan,
    groceryList: AppState.groceryList,
    nutritionGoals: AppState.nutritionGoals,
    customIngredients: AppState.customIngredients,
    customHacks: AppState.customHacks,
    flavors: AppState.flavors,
    preparedFlavors: AppState.preparedFlavors,
    pantry: AppState.pantry,
    userIngredients: AppState.userIngredients,
    ingredientPrices: AppState.ingredientPrices,
    myStores: AppState.myStores,
    customStores: AppState.customStores,
    cookedMeals: AppState.cookedMeals,
    mealConsumptions: serializableMealConsumptions(AppState.mealConsumptions),
    mealConsumptionConflicts: serializableMealConsumptionConflicts(AppState.mealConsumptionConflicts),
    cookHistory: AppState.cookHistory,
    recentRecipes: AppState.recentRecipes,
    prepModeSession: AppState.prepModeSession,
    deletions: normalizeDeletions(AppState.deletions),
    plannedBatches: normalizePlannedBatches(AppState.plannedBatches),
    inventoryVerifiedAt: AppState.inventoryVerifiedAt,
    lastUpdated: new Date().toISOString(),
    lastSaved: new Date().toISOString()
  };
}

// Union two arrays of {id} items, preferring the local copy on id collisions and
// KEEPING items that exist only remotely (e.g. added on another device).
function unionById(localArr, remoteArr) {
  var map = {};
  (remoteArr || []).forEach(function(it) { if (it && it.id != null) map[String(it.id)] = it; });
  (localArr || []).forEach(function(it) { if (it && it.id != null) map[String(it.id)] = it; });
  return Object.keys(map).map(function(k) { return map[k]; });
}

// Union local into cloud, resolving a duplicate id by last-write-wins: the copy with
// the newer updatedAt survives. A tie or a missing timestamp keeps the CLOUD copy — the
// pre-LWW default — so a stale local session never clobbers good cloud data, while a
// genuine local edit made offline / signed out (newer updatedAt, set by stampUpdated)
// is no longer silently overwritten by the older cloud copy on reload. stats.localWins
// counts duplicates the local copy won so the caller can re-sync the merged superset up.
function unionByIdLWW(cloudArr, localArr, stats) {
  var map = {};
  (cloudArr || []).forEach(function(it) { if (it && it.id != null) map[String(it.id)] = it; });
  (localArr || []).forEach(function(it) {
    if (!it || it.id == null) return;
    var key = String(it.id), cloud = map[key];
    if (!cloud) { map[key] = it; return; }                 // local-only item — keep it
    if ((it.updatedAt || '') > (cloud.updatedAt || '')) {  // local edited more recently → wins
      map[key] = it;
      if (stats) stats.localWins++;
    }
  });
  return Object.keys(map).map(function(k) { return map[k]; });
}

// Record an authored edit for tombstone/restore ordering. Pantry and ready-food
// content is reconciled against confirmed reads; this clock never selects stock.
function stampUpdated(item) { if (item) item.updatedAt = new Date().toISOString(); }

// A read baseline is account-scoped. It lives in memory and is saved with the
// device cache (cloudBaselineForCache), so a reopened app still knows which copy
// it last agreed with the cloud. Without one, different copies are ambiguous.
// Ready-food uses confirmed reads, never timestamps, to reconcile stock.
var readyCloudBaseline = null;
var readyCacheBaseline = null;
function readySyncData(data) {
  return pantrySyncCopy({ cookedMeals: data.cookedMeals || [], mealConsumptions: data.mealConsumptions || [],
    deletions: { cookedMeals: normalizeDeletions(data.deletions).cookedMeals } });
}
function readyBaseline() {
  return readyCloudBaseline && AppState.currentUser && readyCloudBaseline.uid === AppState.currentUser.uid
    ? readyCloudBaseline.data : {};
}
function readySyncConflict(id) {
  var error = new Error('Ready-food sync conflict for ' + id + '. Local and cloud copies retained. Compare both copies before retrying.');
  error.pantrySyncConflict = true;
  return error;
}
function mergeReadyCopies(remote, local, baseline) {
  remote = readyWithoutStaleMeals(remote, baseline);
  var r = pantrySyncCopy(remote.cookedMeals || []), l = pantrySyncCopy(local.cookedMeals || []);
  var b = pantrySyncCopy(baseline.cookedMeals || []);
  var originalRows = r.concat(l).map(function(row) { return Object.assign({}, row); });
  r.concat(l, b).forEach(function(row) {
    ['initialPortions', 'portionsRemaining'].forEach(function(key) { if (row[key] === undefined) row[key] = null; });
  });
  var deletions = mergePantryDeletions(normalizeDeletions(remote.deletions).cookedMeals,
    normalizeDeletions(local.deletions).cookedMeals, normalizeDeletions(baseline.deletions).cookedMeals);
  var facts = mergeMealConsumptions(remote.mealConsumptions || [], local.mealConsumptions || []);
  function affectsMeal(conflict, id) {
    return conflict.canonicalVariants.some(function(fact) { return fact.cookedMealId === id; });
  }
  function factsForMeal(data, id) {
    return (data.mealConsumptions || []).filter(function(fact) { return fact && fact.cookedMealId === id; })
      .slice().sort(function(a, b) { return String(a.id).localeCompare(String(b.id)); });
  }
  // Equal counters alone do not prove equal stock after an offline restart.
  // A new local-only batch has no competing remote claim and remains addable.
  originalRows.forEach(function(row) {
    if (b.some(function(before) { return before.id === row.id; })) return;
    var baselineDeletion = ownTombstone(normalizeDeletions(baseline.deletions).cookedMeals, row.id);
    var remoteRow = r.find(function(other) { return other.id === row.id; });
    var localRow = l.find(function(other) { return other.id === row.id; });
    // Explicit restore/import clears a confirmed tombstone. Its restored row is
    // intentional stock, not evidence of two independent eating events.
    if (baselineDeletion && ((!remoteRow && localRow && !ownTombstone(normalizeDeletions(local.deletions).cookedMeals, row.id)) ||
        (!localRow && remoteRow && !ownTombstone(normalizeDeletions(remote.deletions).cookedMeals, row.id)))) return;
    var remoteFacts = factsForMeal(remote, row.id), localFacts = factsForMeal(local, row.id);
    var remoteClaim = remoteRow ||
      ownTombstone(normalizeDeletions(remote.deletions).cookedMeals, row.id) || remoteFacts.length;
    var localClaim = localRow ||
      ownTombstone(normalizeDeletions(local.deletions).cookedMeals, row.id) || localFacts.length;
    if (remoteClaim && localClaim && !pantrySyncEqual(remoteFacts, localFacts)) throw readySyncConflict(row.id);
  });
  var fields = [];
  r.concat(l, b).forEach(function(row) { Object.keys(row).forEach(function(key) {
    if (key !== 'updatedAt' && key !== 'portionsRemaining' && fields.indexOf(key) < 0) fields.push(key);
  }); });
  b.forEach(function(before) {
    var rr = r.find(function(row) { return row.id === before.id; });
    var ll = l.find(function(row) { return row.id === before.id; });
    var baseFacts = baseline.mealConsumptions || [];
    function delta(rows) {
      var merged = mergeMealConsumptions(baseFacts, rows || []);
      if (merged.conflicts.some(function(conflict) { return affectsMeal(conflict, before.id); }) || merged.rejected.some(function(fact) {
        return fact && fact.cookedMealId === before.id;
      })) throw readySyncConflict(before.id);
      return merged.merged.filter(function(fact) { return fact.cookedMealId === before.id &&
        !baseFacts.some(function(old) { return old.id === fact.id; });
      }).reduce(function(sum, fact) { return sum + fact.portionsConsumed; }, 0);
    }
    function content(row) { var copy = Object.assign({}, row); delete copy.updatedAt; return copy; }
    var rd = delta(remote.mealConsumptions), ld = delta(local.mealConsumptions);
    var combinedDelta = delta(facts.merged);
    if ((rd || ld) && facts.conflicts.some(function(conflict) { return affectsMeal(conflict, before.id); })) throw readySyncConflict(before.id);
    // Last-serving actions remove the row. Validate their union before the
    // missing-row branch so two independent eating events cannot overdraw it.
    if (combinedDelta && (!Number.isFinite(before.portionsRemaining) || combinedDelta > before.portionsRemaining)) throw readySyncConflict(before.id);
    if (!rr || !ll) {
      var survivor = rr || ll;
      if (survivor && !pantrySyncEqual(content(survivor), content(before))) throw readySyncConflict(before.id);
      return;
    }
    var baseDeleted = ownTombstone(normalizeDeletions(baseline.deletions).cookedMeals, before.id);
    var remoteDeleted = ownTombstone(normalizeDeletions(remote.deletions).cookedMeals, before.id);
    var localDeleted = ownTombstone(normalizeDeletions(local.deletions).cookedMeals, before.id);
    if ((remoteDeleted !== baseDeleted && remoteDeleted && !pantrySyncEqual(content(ll), content(before))) ||
        (localDeleted !== baseDeleted && localDeleted && !pantrySyncEqual(content(rr), content(before)))) throw readySyncConflict(before.id);
    var rc = rr.portionsRemaining !== before.portionsRemaining;
    var lc = ll.portionsRemaining !== before.portionsRemaining;
    if ((rd && rr.portionsRemaining !== before.portionsRemaining - rd) ||
        (ld && ll.portionsRemaining !== before.portionsRemaining - ld)) throw readySyncConflict(before.id);
    if ((rc && lc) || (rd && ld)) {
      if (!rd || !ld || facts.conflicts.some(function(conflict) { return affectsMeal(conflict, before.id); })) throw readySyncConflict(before.id);
      var remaining = before.portionsRemaining - combinedDelta;
      if (!Number.isFinite(remaining) || remaining < 0) throw readySyncConflict(before.id);
      rr.portionsRemaining = ll.portionsRemaining = remaining;
    }
  });
  var rows = mergePantryCopies(r, l, b, deletions, true, fields, readySyncConflict);
  rows.forEach(function(row) {
    ['initialPortions', 'portionsRemaining'].forEach(function(key) {
      if (!originalRows.some(function(old) { return old.id === row.id && Object.prototype.hasOwnProperty.call(old, key); })) delete row[key];
    });
  });
  return { rows: rows.filter(function(row) {
    var deletedAt = ownTombstone(deletions, row.id);
    return !deletedAt || (row.updatedAt && row.updatedAt > deletedAt);
  }), deletions: deletions };
}
// D-106: consumption facts are append-only, so a copy missing a fact the baseline already holds
// for a meal is an older copy of that meal (e.g. a delayed snapshot after this tab took another
// tab's confirmed serving). For that meal it is read as unchanged from the baseline, so it can
// neither restore an eaten serving nor separate the serving count from the ledger.
function readyWithoutStaleMeals(remote, baseline) {
  var baseFacts = (baseline && baseline.mealConsumptions) || [];
  if (!baseFacts.length) return remote;
  var remoteIds = Object.create(null);
  (remote.mealConsumptions || []).forEach(function(f) { if (f && f.id != null) remoteIds[f.id] = true; });
  var stale = [];
  baseFacts.forEach(function(f) {
    if (f && f.cookedMealId != null && !remoteIds[f.id] && stale.indexOf(String(f.cookedMealId)) < 0) stale.push(String(f.cookedMealId));
  });
  if (!stale.length) return remote;
  var out = Object.assign({}, remote);
  var isStale = function(id) { return stale.indexOf(String(id)) >= 0; };
  out.cookedMeals = (remote.cookedMeals || []).filter(function(row) { return !row || !isStale(row.id); })
    .concat((baseline.cookedMeals || []).filter(function(row) { return row && isStale(row.id); }));
  var dels = normalizeDeletions(remote.deletions), baseDels = normalizeDeletions(baseline.deletions).cookedMeals;
  var meals = Object.assign({}, dels.cookedMeals);
  stale.forEach(function(id) { delete meals[id]; if (ownTombstone(baseDels, id)) meals[id] = ownTombstone(baseDels, id); });
  out.deletions = Object.assign({}, dels, { cookedMeals: meals });
  out.mealConsumptions = (remote.mealConsumptions || []).concat(baseFacts.filter(function(f) {
    return f && isStale(f.cookedMealId) && !remoteIds[f.id]; }));
  return out;
}
// The cloud copy as this device accepts it: stale cooked meals read as unchanged (above), so the
// baseline remembered afterwards is exactly the copy that was compared.
function effectiveCloudData(data) {
  if (!data) return data;
  var ready = readyWithoutStaleMeals(data, readyBaseline());
  if (ready === data) return data;
  return Object.assign({}, data, { cookedMeals: ready.cookedMeals, mealConsumptions: ready.mealConsumptions,
    deletions: ready.deletions });
}
function acceptReady(result) {
  AppState.cookedMeals = result.rows;
  ensureDeletions().cookedMeals = result.deletions;
}

var pantryCloudBaseline = null;
var pantryCacheBaseline = null;
var PANTRY_STOCK_FIELDS = ['quantity', 'stockLevel', 'staple', 'unit', 'name', 'category', 'foodType',
  'storage', 'purchaseDate', 'shelfLifeDays', 'expiryDate', 'dateMode', 'printedDateKind', 'fridgeDaysUsed',
  'fridgeSince', 'frozenOn', 'thawMethod', 'historyPurchaseDate', 'historyAt'];
function pantrySyncCopy(value) { return JSON.parse(JSON.stringify(value)); }
var seenCachedCloudBaseline = null; // the cloudBaseline the cache carried when this tab last read/wrote it
// D-106: per id, the copy (updatedAt) of each non-pantry record this tab last read or wrote in the
// device cache. A cached copy that differs was saved by another tab (e.g. an offline recipe).
function rememberPantryCache(data) {
  seenCachedCloudBaseline = data.cloudBaseline ? pantrySyncCopy(data.cloudBaseline) : null;
  readyCacheBaseline = readySyncData(data);
  pantryCacheBaseline = { rows: pantrySyncCopy(data.pantry || []),
    deletions: pantrySyncCopy(normalizeDeletions(data.deletions).pantry) };
}
function reconcilePantryCache() {
  var cached = JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}');
  var baseline = pantryCacheBaseline || { rows: [], deletions: {} };
  var deletions = mergePantryDeletions(normalizeDeletions(cached.deletions).pantry,
    normalizeDeletions(AppState.deletions).pantry, baseline.deletions);
  var ready = mergeReadyCopies(cached, AppState, readyCacheBaseline || {});
  var rows = mergePantryCopies(cached.pantry || [], AppState.pantry || [], baseline.rows, deletions, true);
  var parkedDeleted = loadPantryConflicts().filter(function(entry) { return !entry.cloud && entry.phone; });
  var cachePark = pantryConflictParker();
  var cacheBaseRows = Object.create(null);
  (baseline.rows || []).forEach(function(row) { if (row && row.id != null) cacheBaseRows[String(row.id)] = row; });
  rows = rows.filter(function(row) {
    // The exact copy parked against a deletion elsewhere is not live until the owner chooses it.
    if (parkedDeleted.some(function(entry) { return entry.id === String(row.id) &&
      (row.updatedAt || '') === (entry.phone.updatedAt || ''); })) return false;
    var deletedAt = ownTombstone(deletions, row.id);
    if (!deletedAt || (row.updatedAt && row.updatedAt > deletedAt)) return true;
    // A copy changed since this tab last read the cache (e.g. an offline edit saved by another
    // tab) is never dropped silently by a deletion: it is kept for the owner to choose.
    var base = cacheBaseRows[String(row.id)];
    if (base && !pantrySyncEqual(pantryContent(row), pantryContent(base))) cachePark.take(row.id, null, row, base, deletions);
    return false;
  });
  cachePark.commit(cached); // backup + parked copies before memory changes; a refused store throws
  // Assign only after every group passes. On conflict, live memory and the
  // other tab's durable cache remain separate and neither is overwritten.
  var firstRead = !pantryCacheBaseline;
  var changedByOthers = cacheChangedIds(cached);
  var shownBefore = collectSyncedIds();
  acceptReady(ready);
  reconcileMealConsumptions(cached.mealConsumptions || [], true);
  AppState.pantry = rows;
  ensureDeletions().pantry = deletions;
  // A row that leaves memory here was removed by another tab (its deletion is already recorded
  // there). Never let recordLocalDeletions() re-stamp it as a new deletion made in this tab:
  // that newer stamp could delete a copy restored elsewhere since.
  if (_idBaseline) {
    var shownAfter = collectSyncedIds();
    ['pantry', 'cookedMeals'].forEach(function(collection) {
      Object.keys(shownBefore[collection] || {}).forEach(function(id) {
        if (!shownAfter[collection][id] && _idBaseline[collection]) delete _idBaseline[collection][id];
      });
      Object.keys(shownAfter[collection] || {}).forEach(function(id) {
        if (!shownBefore[collection][id] && _idBaseline[collection]) _idBaseline[collection][id] = shownAfter[collection][id];
      });
    });
  }
  // The first read of the cache in this tab takes the cache with its own baseline (restoreCloudBaseline).
  if (!firstRead) pairBaselineRows(cached, changedByOthers);
  rememberPantryCache(cached);
}
// D-106: ids whose cached copy another writer (another tab, or this device before a restart)
// changed since this tab last read the cache.
function cacheChangedIds(cached) {
  function byId(rows) { var out = Object.create(null); (rows || []).forEach(function(row) {
    if (row && row.id != null) out[String(row.id)] = row; }); return out; }
  function changed(nowRows, seenRows, nowDel, seenDel) {
    var now = byId(nowRows), seen = byId(seenRows), ids = [];
    Object.keys(Object.assign(Object.create(null), now, seen, nowDel || {}, seenDel || {})).forEach(function(id) {
      if (!pantrySyncEqual(now[id] || null, seen[id] || null) ||
          (ownTombstone(nowDel || {}, id) || null) !== (ownTombstone(seenDel || {}, id) || null)) ids.push(id);
    });
    return ids;
  }
  var seenPantry = pantryCacheBaseline || { rows: [], deletions: {} };
  var seenReady = readyCacheBaseline || readySyncData({});
  var nowReady = readySyncData(cached);
  var readyIds = changed(nowReady.cookedMeals, seenReady.cookedMeals, nowReady.deletions.cookedMeals, seenReady.deletions.cookedMeals);
  (nowReady.mealConsumptions || []).concat(seenReady.mealConsumptions || []).forEach(function(fact) {
    if (!fact || fact.cookedMealId == null) return;
    var id = String(fact.cookedMealId);
    var inNow = (nowReady.mealConsumptions || []).some(function(f) { return f && f.id === fact.id; });
    var inSeen = (seenReady.mealConsumptions || []).some(function(f) { return f && f.id === fact.id; });
    if (inNow !== inSeen && readyIds.indexOf(id) < 0) readyIds.push(id);
  });
  var pantryIds = changed(cached.pantry, seenPantry.rows, normalizeDeletions(cached.deletions).pantry, seenPantry.deletions);
  // A confirmation by another tab can change only the baseline (the row stays byte-identical).
  var nowBase = cached.cloudBaseline || {}, seenBase = seenCachedCloudBaseline || {};
  if (!pantrySyncEqual(nowBase, seenBase)) {
    changed(nowBase.pantry, seenBase.pantry, normalizeDeletions({ pantry: nowBase.deletions || {} }).pantry,
      normalizeDeletions({ pantry: seenBase.deletions || {} }).pantry).forEach(function(id) {
      if (pantryIds.indexOf(id) < 0) pantryIds.push(id);
    });
    var nowReadyBase = readySyncData(nowBase.ready || {}), seenReadyBase = readySyncData(seenBase.ready || {});
    changed(nowReadyBase.cookedMeals, seenReadyBase.cookedMeals, nowReadyBase.deletions.cookedMeals,
      seenReadyBase.deletions.cookedMeals).forEach(function(id) { if (readyIds.indexOf(id) < 0) readyIds.push(id); });
    nowReadyBase.mealConsumptions.concat(seenReadyBase.mealConsumptions).forEach(function(fact) {
      if (!fact || fact.cookedMealId == null) return;
      var id = String(fact.cookedMealId);
      var a = nowReadyBase.mealConsumptions.some(function(f) { return f && f.id === fact.id; });
      var b = seenReadyBase.mealConsumptions.some(function(f) { return f && f.id === fact.id; });
      if (a !== b && readyIds.indexOf(id) < 0) readyIds.push(id);
    });
  }
  return { pantry: pantryIds, ready: readyIds };
}
// D-106: for an item another writer changed in the cache, this tab's baseline row no longer
// describes the row it now holds. Every cached row must be saved with the copy it was compared
// with, or with none:
// - the merged item is exactly the cached item (all of it came from the cache, or only the cached
//   baseline changed, e.g. another tab's confirmed save): take the cached baseline row with it;
// - a pantry lot merged from field groups of both sides: per field group, the cached baseline's
//   group where the cache (or its baseline) changed that group, this tab's own group elsewhere;
// - anything else (e.g. a cooked meal merged from both sides): keep NO baseline for it. A later
//   difference from the cloud is then parked for a choice, never merged as an edit. A confirmed
//   cloud read or snapshot restores it (rememberPantryCloud).
// A cache without a baseline for this account (written before D-106) changes nothing here,
// exactly as before D-106.
// Baselines are changed in place, so no read guard mistakes this for a newer cloud read.
function pairBaselineRows(cached, changed) {
  var uid = AppState.currentUser && AppState.currentUser.uid;
  if (!uid) return;
  var saved = cached.cloudBaseline && cached.cloudBaseline.uid === uid && Array.isArray(cached.cloudBaseline.pantry)
    ? cached.cloudBaseline : null;
  if (!saved) return;
  var seenCache = pantryCacheBaseline || { rows: [] }, seenBase = seenCachedCloudBaseline || {};
  function find(rows, id) { return (rows || []).find(function(row) { return row && String(row.id) === id; }) || null; }
  if (changed.pantry.length && pantryCloudBaseline && pantryCloudBaseline.uid === uid) {
    var cachedDel = normalizeDeletions(cached.deletions).pantry, liveDel = normalizeDeletions(AppState.deletions).pantry;
    var savedDel = saved ? normalizeDeletions({ pantry: saved.deletions || {} }).pantry : {};
    changed.pantry.forEach(function(id) {
      var whole = pantrySyncEqual(find(AppState.pantry, id), find(cached.pantry, id)) &&
        (ownTombstone(liveDel, id) || null) === (ownTombstone(cachedDel, id) || null);
      var own = find(pantryCloudBaseline.rows, id), other = find(saved.pantry, id);
      var composed = null;
      if (!whole && own && other && (ownTombstone(liveDel, id) || null) === (ownTombstone(cachedDel, id) || null)) {
        // Field groups as mergePantryLot sees them: the stock group, then each other field alone.
        var cachedRow = find(cached.pantry, id) || {}, seenRow = find(seenCache.rows, id) || {};
        var seenOther = find(seenBase.pantry, id) || {};
        var keys = Object.keys(Object.assign({}, own, other, cachedRow, seenRow)).filter(function(key) {
          return key !== 'updatedAt' && key !== 'id' && PANTRY_STOCK_FIELDS.indexOf(key) < 0; });
        composed = pantrySyncCopy(own);
        [PANTRY_STOCK_FIELDS].concat(keys.map(function(key) { return [key]; })).forEach(function(group) {
          var pick = function(row) { var v = {}; group.forEach(function(key) {
            if (Object.prototype.hasOwnProperty.call(row, key)) v[key] = row[key]; }); return v; };
          if (pantrySyncEqual(pick(cachedRow), pick(seenRow)) && pantrySyncEqual(pick(other), pick(seenOther))) return;
          group.forEach(function(key) {
            if (Object.prototype.hasOwnProperty.call(other, key)) composed[key] = pantrySyncCopy(other[key]); else delete composed[key];
          });
        });
      }
      pantryCloudBaseline.rows = (pantryCloudBaseline.rows || []).filter(function(row) { return !row || String(row.id) !== id; });
      delete pantryCloudBaseline.deletions[id];
      if (whole) {
        if (other) pantryCloudBaseline.rows.push(pantrySyncCopy(other));
        if (ownTombstone(savedDel, id)) pantryCloudBaseline.deletions[id] = ownTombstone(savedDel, id);
      } else if (composed) {
        pantryCloudBaseline.rows.push(composed);
      }
    });
  }
  if (changed.ready.length && readyCloudBaseline && readyCloudBaseline.uid === uid && readyCloudBaseline.data) {
    var data = readyCloudBaseline.data;
    var from = saved.ready && typeof saved.ready === 'object' ? readySyncData(saved.ready) : null;
    var nowCached = readySyncData(cached), live = readySyncData(AppState);
    changed.ready.forEach(function(id) {
      var facts = function(d) { return (d.mealConsumptions || []).filter(function(f) { return f && String(f.cookedMealId) === id; })
        .map(function(f) { return f.id; }).sort(); };
      var whole = pantrySyncEqual(find(live.cookedMeals, id), find(nowCached.cookedMeals, id)) &&
        (ownTombstone(live.deletions.cookedMeals, id) || null) === (ownTombstone(nowCached.deletions.cookedMeals, id) || null) &&
        pantrySyncEqual(facts(live), facts(nowCached));
      data.cookedMeals = (data.cookedMeals || []).filter(function(row) { return !row || String(row.id) !== id; });
      data.mealConsumptions = (data.mealConsumptions || []).filter(function(f) { return !f || String(f.cookedMealId) !== id; });
      delete data.deletions.cookedMeals[id];
      if (whole && from) {
        var row = find(from.cookedMeals, id);
        if (row) data.cookedMeals.push(pantrySyncCopy(row));
        data.mealConsumptions = data.mealConsumptions.concat(pantrySyncCopy((from.mealConsumptions || []).filter(function(f) {
          return f && String(f.cookedMealId) === id; })));
        if (ownTombstone(from.deletions.cookedMeals, id)) data.deletions.cookedMeals[id] = ownTombstone(from.deletions.cookedMeals, id);
      }
    });
  }
}

function canonicalSyncJSON(value) {
  function ordered(value) {
    if (Array.isArray(value)) return value.map(ordered);
    if (!value || typeof value !== 'object') return value;
    var out = Object.create(null);
    Object.keys(value).sort().forEach(function(key) { out[key] = ordered(value[key]); });
    return out;
  }
  return JSON.stringify(ordered(value));
}
function pantrySyncEqual(a, b) {
  return canonicalSyncJSON(a) === canonicalSyncJSON(b);
}

var lastLocalHousehold = null;
var lastCloudHousehold = null;
function householdSignature(data) {
  const { lastSaved, lastUpdated, version, ...content } = data;
  if (Array.isArray(content.recipes) && content.recipes.some(recipe => recipe?.photo)) {
    content.recipes = content.recipes.map(withoutRecipePhoto);
  }
  return canonicalSyncJSON(content);
}
function autosaveChangedHousehold() {
  // Nothing to save before the household has loaded, or while a transaction is in flight.
  if (!householdBooted || AppState.syncStatus === 'saving') return;
  recordLocalDeletions();
  const current = householdSignature(buildFirestorePayload());
  const uid = AppState.currentUser?.uid;
  if (uid && AppState.cloudReady && AppState.isOnline) {
    if (AppState.syncStatus === 'local' || lastCloudHousehold?.uid !== uid ||
        current !== lastCloudHousehold.signature) return saveData();
  } else if (AppState.lastLocalSaveSucceeded === false || current !== lastLocalHousehold) {
    return saveData();
  }
}
function pantryReadBaseline() {
  return pantryCloudBaseline && AppState.currentUser && pantryCloudBaseline.uid === AppState.currentUser.uid
    ? pantryCloudBaseline.rows : [];
}
var cloudAcceptSerial = 0; // advances only when a confirmed cloud read/snapshot/commit is accepted
function rememberPantryCloud(rows, deletions, version, readyData) {
  cloudAcceptSerial++;
  // readyData is the accepted cloud document; none means the cloud is confirmed empty.
  var shopSent = shopBaselineRows() && (shopCloudBaseline.sent || [])
    .filter(function(entry) { return shopSavesInFlight.has(entry.seq); });
  shopCloudBaseline = readyData ? { uid: AppState.currentUser.uid, rows: pantrySyncCopy(readyData.groceryList || []),
    sent: shopSent || [] } : null;
  readyCloudBaseline = { uid: AppState.currentUser.uid, data: readySyncData(readyData || {}) };
  pantryCloudBaseline = { uid: AppState.currentUser.uid, rows: pantrySyncCopy(rows || []),
    deletions: pantrySyncCopy(normalizeDeletions(deletions).pantry), version: version || 0, confirmedVersion: version || 0 };
  if (readyData) {
    // Compare the same accepted ledger representation that the payload builder
    // uses. Reading a legacy invalid fact alone is never a reason to write.
    const accepted = { ...readyData,
      mealConsumptions: serializableMealConsumptions(readyData.mealConsumptions),
      mealConsumptionConflicts: serializableMealConsumptionConflicts(readyData.mealConsumptionConflicts) };
    const signature = householdSignature(accepted);
    lastCloudHousehold = { uid: AppState.currentUser.uid, signature, data: JSON.parse(signature) };
  }
}
var parkedOnLoad = false;

// ── Shop rows: three-way merge (planning/SHOP-DELETION-SYNC.md, option A) ────
// The Shop rows of the cloud copy that the list in this tab was built on. INVARIANT: it is set only
// together with that list (an accepted cloud copy, or the cached list with its cached baseline) and
// never re-read at save time. A baseline paired with another or an empty list would read every
// missing row as removed, and the next merge would delete it for the whole household.
// `sent` holds the Shop rows of this device's own saves that are not yet confirmed: { seq, id, row }
// (row null: the save left a baseline row out). It is cached with the baseline, so a reload keeps it.
var shopCloudBaseline = null; // { uid, rows, sent }
var shopSaveSeq = 0;
var shopSavesInFlight = new Set();
function shopBaselineRows() {
  return shopCloudBaseline && AppState.currentUser && shopCloudBaseline.uid === AppState.currentUser.uid
    ? shopCloudBaseline.rows : undefined;
}
// updatedAt is ignored: sign-in stamps rows that nobody edited.
function shopRowEqual(a, b) {
  var plain = function(row) { if (!row) return row; var copy = Object.assign({}, row); delete copy.updatedAt; return copy; };
  return pantrySyncEqual(plain(a), plain(b));
}
// Removed here, but the cloud's row is no longer the one this device last saw: the edit wins.
function shopRowEdited(remote, before) { return !!remote && !!before && !shopRowEqual(remote, before); }
// Records what a save is about to send, before the cloud can hold it.
function rememberShopSent(rows, seq) {
  var base = shopBaselineRows();
  if (!base) return;
  var sent = (shopCloudBaseline.sent || []).slice();
  var add = function(id, row) {
    var same = sent.findIndex(function(e) { return e.id === id && shopRowEqual(e.row, row); });
    if (same >= 0) sent.splice(same, 1);
    sent.push({ seq: seq, id: id, row: row });
  };
  var before = new Map(base.map(function(row) { return [String(row.id), row]; }));
  (rows || []).forEach(function(row) {
    if (!row || row.id == null) return;
    var id = String(row.id);
    // Unchanged rows matter only when an earlier unconfirmed save sent something else for them.
    if (!shopRowEqual(row, before.get(id)) || sent.some(function(e) { return e.id === id; })) add(id, pantrySyncCopy(row));
    before.delete(id);
  });
  before.forEach(function(_row, id) { add(id, null); });
  shopCloudBaseline = { uid: shopCloudBaseline.uid, rows: shopCloudBaseline.rows, sent: sent };
  storeShopSent(rows);
}
// Writes only the record into the cache: the cached list and baseline stay as they were paired.
function storeShopSent(rows) {
  try {
    var cached = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null');
    if (!cached || !cached.cloudBaseline || cached.cloudBaseline.uid !== shopCloudBaseline.uid ||
        !sameShopRows(cached.groceryList, rows)) return; // another tab wrote the cache: leave its pair alone
    cached.cloudBaseline.shopSent = shopCloudBaseline.sent;
    localStorage.setItem(STORAGE_KEY, JSON.stringify(cached));
  } catch (error) { reportError(error, 'storeShopSent'); }
}
// A cloud row that is exactly what this device sent is not an edit made elsewhere: it counts as
// last seen here, so what the device did afterwards wins.
function shopSeenRows(remote, baseline, sent) {
  if (!baseline || !sent || !sent.length) return baseline;
  var byId = new Map(baseline.filter(function(row) { return row && row.id != null; })
    .map(function(row) { return [String(row.id), row]; }));
  var cloudRows = new Map((remote || []).filter(function(row) { return row && row.id != null; })
    .map(function(row) { return [String(row.id), row]; }));
  sent.forEach(function(entry) {
    var row = cloudRows.get(entry.id);
    if (entry.row ? !shopRowEqual(row, entry.row) : !!row) return;
    if (row) byId.set(entry.id, row); else byId.delete(entry.id);
  });
  return Array.from(byId.values());
}
// A row unchanged here takes the cloud's version, including "gone"; a row changed or added here is
// kept; a row removed here stays removed unless it was edited elsewhere.
function mergeShopRows(remote, local, baseline) {
  var byId = function(rows) { return new Map((rows || []).filter(function(row) { return row && row.id != null; })
    .map(function(row) { return [String(row.id), row]; })); };
  var r = byId(remote), l = byId(local), b = byId(baseline);
  return Array.from(new Set(Array.from(r.keys()).concat(Array.from(l.keys())))).map(function(id) {
    if (shopRowEqual(l.get(id), b.get(id))) return r.get(id);
    if (!l.has(id)) return shopRowEdited(r.get(id), b.get(id)) ? r.get(id) : null;
    return l.get(id);
  }).filter(Boolean);
}
function sameShopRows(a, b) {
  var sorted = function(rows) { return (rows || []).slice().sort(function(x, y) { return String(x && x.id).localeCompare(String(y && y.id)); }); };
  var x = sorted(a), y = sorted(b);
  return x.length === y.length && x.every(function(row, i) { return shopRowEqual(row, y[i]); });
}
// Restore and Import are explicit: the rows they supply count as new here, not as unchanged copies.
function forgetShopBaselineRows(rows) {
  if (!shopCloudBaseline || !Array.isArray(rows)) return;
  var ids = new Set(rows.map(function(row) { return String(row && row.id); }));
  shopCloudBaseline = { uid: shopCloudBaseline.uid,
    rows: shopCloudBaseline.rows.filter(function(row) { return !ids.has(String(row.id)); }),
    sent: (shopCloudBaseline.sent || []).filter(function(entry) { return !ids.has(entry.id); }) };
}
// A baseline kept from the cache (signed out, or no baseline of this tab's own) must carry the Shop
// rows paired with the list this tab is about to write, or none.
function withTabShopBaseline(cachedBaseline) {
  var out = Object.assign({}, cachedBaseline);
  delete out.shopSent;
  if (shopCloudBaseline && shopCloudBaseline.uid === out.uid) {
    out.groceryList = shopCloudBaseline.rows;
    if (shopCloudBaseline.sent) out.shopSent = shopCloudBaseline.sent;
  } else delete out.groceryList;
  return out;
}

function cloudBaselineForCache() {
  var uid = AppState.currentUser && AppState.currentUser.uid;
  if (!uid || !pantryCloudBaseline || pantryCloudBaseline.uid !== uid) return null;
  var out = { uid: uid, version: pantryCloudBaseline.confirmedVersion || 0,
    pantry: pantryCloudBaseline.rows, deletions: pantryCloudBaseline.deletions,
    ready: readyCloudBaseline && readyCloudBaseline.uid === uid ? readyCloudBaseline.data : null };
  if (shopBaselineRows()) {
    out.groceryList = shopBaselineRows();
    if (shopCloudBaseline.sent) out.shopSent = shopCloudBaseline.sent;
  }
  return out;
}
// Cold start: adopt the baseline saved with this device's cache, for the same account only.
// Its version is not restored, so a confirmed cloud read is never mistaken for a stale one.
function restoreCloudBaseline() {
  var uid = AppState.currentUser && AppState.currentUser.uid;
  if (!uid || (pantryCloudBaseline && pantryCloudBaseline.uid === uid)) return;
  var saved = null;
  try { saved = (JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}') || {}).cloudBaseline || null; } catch (error) { saved = null; }
  if (!saved || saved.uid !== uid || !Array.isArray(saved.pantry)) return;
  pantryCloudBaseline = { uid: uid, rows: pantrySyncCopy(saved.pantry),
    deletions: pantrySyncCopy(normalizeDeletions({ pantry: saved.deletions || {} }).pantry), version: 0,
    confirmedVersion: saved.version || 0 };
  if ((!readyCloudBaseline || readyCloudBaseline.uid !== uid) && saved.ready && typeof saved.ready === 'object') {
    readyCloudBaseline = { uid: uid, data: readySyncData(saved.ready) };
  }
}

// ── Pantry conflicts (P0 2026-12-13) ─────────────────────────────────────────
// A lot changed both here and elsewhere is never overwritten either way: the saved
// (cloud) copy stays in use and this device's copy is parked for the owner to pick.
// Without a read baseline (first open after an upgrade) a strictly newer cloud copy
// is used and the older device copy is kept, restorable, without asking.
var PANTRY_CONFLICTS_KEY = 'mealPrepPantryConflicts';
// Device-only and deliberately not an AppState key. Storage is the source of truth: every
// read and every change re-reads it, so two tabs never overwrite each other's entries.
// The in-memory copy is only a fallback when storage is unavailable.
var pantryConflictStore = [];
function readPantryConflictStore() {
  try {
    var stored = JSON.parse(localStorage.getItem(PANTRY_CONFLICTS_KEY) || '[]');
    if (Array.isArray(stored)) pantryConflictStore = stored.filter(function(entry) { return entry && entry.id != null; });
  } catch (error) { /* keep the in-memory fallback */ }
  return pantryConflictStore;
}
// Returns false when the change could not be stored. Nothing is changed in memory then,
// so a parked device copy is never dropped by a later storage read.
function updatePantryConflictStore(change) {
  var next = change(readPantryConflictStore().slice());
  try { localStorage.setItem(PANTRY_CONFLICTS_KEY, JSON.stringify(next)); }
  catch (error) { reportError(error, 'savePantryConflicts'); return false; }
  pantryConflictStore = next;
  return true;
}
function newPantryConflictRev() { return Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 10); }
function loadPantryConflicts() {
  var uid = AppState.currentUser && AppState.currentUser.uid;
  return readPantryConflictStore().filter(function(entry) { return entry.uid === uid; });
}
function samePantryConflict(a, b) { return a.uid === b.uid && String(a.id) === String(b.id); }
function pantryConflictParker() {
  var parked = Object.create(null), dropped = [];
  return {
    take: function(id, cloud, phone, base, deletions) {
      if (!cloud) {
        // No baseline row (e.g. a cache from before D-106): it cannot be told whether this copy
        // was edited. Older than the deletion, it goes, kept in the recovery backup; newer, it
        // is parked. Either way it is never restored automatically.
        var unseenAt = deletions && ownTombstone(deletions, id);
        if (!base && unseenAt && !((phone.updatedAt || '') > unseenAt)) { dropped.push(String(id)); return null; }
        // Deleted elsewhere after this device last saw it, and changed here: neither wins unseen.
        parked[id] = { id: String(id), uid: AppState.currentUser && AppState.currentUser.uid,
          name: phone.name || 'Item', kind: 'choose', phone: pantrySyncCopy(phone), cloud: null,
          at: new Date().toISOString(), rev: newPantryConflictRev() };
        return null;
      }
      var deletedAt = deletions && ownTombstone(deletions, id);
      if (deletedAt && !((cloud.updatedAt || '') > deletedAt) && (phone.updatedAt || '') > deletedAt) {
        return pantrySyncCopy(phone); // explicit restore, newer than the deletion and the deleted copy
      }
      var newerCloud = !base && (cloud.updatedAt || '') > (phone.updatedAt || '');
      parked[id] = { id: String(id), uid: AppState.currentUser && AppState.currentUser.uid,
        name: phone.name || cloud.name || 'Item', kind: newerCloud ? 'replaced' : 'choose',
        phone: pantrySyncCopy(phone), cloud: pantrySyncCopy(cloud), at: new Date().toISOString(),
        rev: newPantryConflictRev() };
      return pantrySyncCopy(cloud);
    },
    count: function() { return Object.keys(parked).length + dropped.length; }, // parked or dropped
    // Lots parked because the other side deleted them: the device copy must leave live state too.
    deleted: function() { return Object.keys(parked).filter(function(id) { return !parked[id].cloud; })
      .map(function(id) { return parked[id]; }); },
    // Stores a recovery backup and the parked device copies. Call it BEFORE the merged rows
    // replace anything: if storage refuses either, it throws a pantry conflict marked
    // parkFailed, and the caller keeps every copy exactly as it was.
    commit: function(cloudData) {
      var ids = Object.keys(parked);
      if (!ids.length && !dropped.length) return;
      var stored = backupBeforePantryReconcile(cloudData) && (!ids.length || updatePantryConflictStore(function(store) {
        return store.filter(function(entry) {
          return !ids.some(function(id) { return samePantryConflict(entry, parked[id]); });
        }).concat(ids.map(function(id) { return parked[id]; }));
      }));
      if (!stored) {
        var error = new Error('Could not keep a copy of ' + (ids.length + dropped.length) + ' changed pantry item(s) on this device (storage is full). ' +
          'Nothing was replaced. Free some space or export a backup, then retry.');
        error.pantrySyncConflict = true;
        error.parkFailed = true;
        throw error;
      }
      if (!ids.length) return;
      renderSyncConflictBanner();
      ids.forEach(function(id) { reportError(new Error('Pantry lot parked: ' + parked[id].kind), 'pantry conflict ' + id); });
    }
  };
}
// Device copy of the sync-relevant data before a reconciliation that parks anything (local
// cache and the cloud copy it was compared with). The first backup is kept; later ones rotate.
function backupBeforePantryReconcile(cloudData) {
  try {
    var key = 'mealPrepSyncBackup';
    var cached = JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}');
    var pick = function(d) { return d ? { version: d.version || 0, pantry: d.pantry || [], cookedMeals: d.cookedMeals || [],
      mealConsumptions: d.mealConsumptions || [], deletions: d.deletions || {} } : null; };
    var list = JSON.parse(localStorage.getItem(key) || '[]');
    if (!Array.isArray(list)) list = [];
    list.push({ at: new Date().toISOString(), uid: AppState.currentUser && AppState.currentUser.uid,
      device: pick(cached), memoryPantry: AppState.pantry || [], cloud: pick(cloudData) });
    if (list.length > 3) list = [list[0]].concat(list.slice(-2));
    localStorage.setItem(key, JSON.stringify(list));
    return true;
  } catch (error) { reportError(error, 'backupBeforePantryReconcile'); return false; }
}
function pantryConflictSummary(row) {
  if (!row) return 'removed';
  var parts = [];
  if (row.quantity != null && row.quantity !== '') parts.push(row.quantity + (row.unit ? ' ' + row.unit : ''));
  if (row.stockLevel) parts.push(row.stockLevel === 'empty' ? 'out of stock' : 'stock ' + row.stockLevel);
  if (row.storage) parts.push(row.storage);
  if (row.expiryDate) parts.push('use by ' + row.expiryDate);
  return parts.join(', ') || 'no details';
}
// When stock matches, name the other fields that differ (e.g. notes), so a choice is informed.
function pantryConflictDetails(a, b) {
  var skip = ['id', 'updatedAt', 'historyAt'];
  var keys = Object.keys(Object.assign({}, a || {}, b || {})).filter(function(key) {
    return skip.indexOf(key) < 0 && !pantrySyncEqual(a ? a[key] : undefined, b ? b[key] : undefined); }).slice(0, 3);
  function show(row) {
    return keys.length ? '; ' + keys.map(function(key) {
      var v = row && row[key] !== undefined && row[key] !== null && row[key] !== '' ? String(typeof row[key] === 'object' ? JSON.stringify(row[key]) : row[key]) : 'none';
      return key + ': ' + (v.length > 60 ? v.slice(0, 57) + '...' : v);
    }).join('; ') : ' (other details differ)';
  }
  return { phone: show(a), cloud: show(b) };
}
function livePantryRow(id) {
  return (AppState.pantry || []).find(function(row) { return row && String(row.id) === String(id); }) || null;
}
function pantryContent(row) {
  if (!row) return null;
  var copy = pantrySyncCopy(row);
  delete copy.updatedAt; delete copy.historyAt;
  return copy;
}
var syncConflictBannerHtml = '';
function renderSyncConflictBanner() {
  var banner = document.getElementById('sync-conflict-banner');
  if (!banner) return;
  // Entries are settled only by an explicit choice (resolvePantryConflict): another tab's
  // live row is not evidence that this device's parked copy is no longer needed.
  var entries = loadPantryConflicts();
  if (!entries.length) {
    syncConflictBannerHtml = '';
    if (!banner.classList.contains('hidden')) { banner.classList.add('hidden'); banner.innerHTML = ''; }
    return;
  }
  var choose = entries.filter(function(entry) { return entry.kind === 'choose'; }).length;
  var heading = choose
    ? (choose === 1 ? '1 item was' : choose + ' items were') + ' changed on this device and elsewhere. The other copy is in use; pick which to keep.'
    : 'A newer copy replaced ' + (entries.length === 1 ? 'an older copy' : 'older copies') + ' on this device.';
  var html = '<p class="sync-conflict-heading">' + escapeHtml(heading) + '</p><ul class="sync-conflict-list">' +
    entries.map(function(entry) {
      var phone = pantryConflictSummary(entry.phone), cloud = pantryConflictSummary(livePantryRow(entry.id));
      if (phone === cloud) {
        var diff = pantryConflictDetails(entry.phone, livePantryRow(entry.id));
        phone += diff.phone; cloud += diff.cloud;
      }
      var id = escapeHtml(entry.id), rev = escapeHtml(entry.rev || entry.at || '');
      return '<li class="sync-conflict-item"><span><strong>' + escapeHtml(entry.name) + '</strong><br>' +
        (entry.kind === 'replaced' ? '<span class="sync-conflict-copy">Newer copy in use.</span><br>' : '') +
        '<span class="sync-conflict-copy">This device: ' + escapeHtml(phone) + '</span><br>' +
        '<span class="sync-conflict-copy">In use: ' + escapeHtml(cloud) + '</span></span>' +
        '<span class="freshness-banner-actions">' +
        '<button type="button" class="freshness-banner-view" data-id="' + id + '" data-rev="' + rev + '" onclick="resolvePantryConflict(this.dataset.id, \'device\', this.dataset.rev)">' +
        (entry.kind === 'choose' ? 'Use this device' : 'Restore') + '</button>' +
        '<button type="button" class="freshness-banner-view" data-id="' + id + '" data-rev="' + rev + '" onclick="resolvePantryConflict(this.dataset.id, \'saved\', this.dataset.rev)">' +
        (entry.kind === 'choose' ? 'Keep saved' : 'OK') + '</button></span></li>';
    }).join('') + '</ul>';
  // Re-render only on a real change, so the live region is not re-announced on every refresh.
  if (html !== syncConflictBannerHtml || banner.classList.contains('hidden')) {
    syncConflictBannerHtml = html;
    banner.innerHTML = html;
    banner.classList.remove('hidden');
  }
}
function resolvePantryConflict(id, choice, rev) {
  if (signInMergePending && AppState.currentUser && signInMergePending === AppState.currentUser.uid) {
    showErrorMessage('Still syncing this device. Try again in a moment.');
    return;
  }
  var entry = loadPantryConflicts().find(function(item) { return String(item.id) === String(id); });
  if (!entry) { renderSyncConflictBanner(); return; }
  if (rev !== undefined && rev !== (entry.rev || entry.at || '')) {
    // Another tab parked a different copy of this item since the banner was drawn. Never
    // settle a copy the owner has not seen: show the current one and ask again.
    syncConflictBannerHtml = '';
    renderSyncConflictBanner();
    showErrorMessage('This device has a newer copy of ' + entry.name + '. Check it and choose again.');
    return;
  }
  if (choice === 'device' && householdBooted) {
    // Another tab may have stored a newer saved copy or a deletion: take it in before deciding.
    try { reconcilePantryCache(); } catch (error) {
      if (!error.pantrySyncConflict) {
        reportError(error, 'resolvePantryConflict cache');
        showErrorMessage('Could not read this device\'s storage. Nothing was changed.');
        return;
      }
    }
  }
  var live = livePantryRow(entry.id);
  var deletedAt = readTombstone('pantry', entry.id);
  if (live && deletedAt && !((live.updatedAt || '') > deletedAt)) live = null; // deleted since it was shown
  if (choice === 'device' && !pantrySyncEqual(pantryContent(live), pantryContent(entry.cloud))) {
    // The saved copy changed again since this was parked (e.g. chat restocked it). Never
    // apply the device copy over a newer saved copy unseen: show the new one and ask again.
    updatePantryConflictStore(function(store) {
      return store.map(function(item) {
        return samePantryConflict(item, entry) ? Object.assign({}, item, { cloud: live ? pantrySyncCopy(live) : null,
          kind: 'choose', rev: newPantryConflictRev() }) : item;
      });
    });
    syncConflictBannerHtml = '';
    renderSyncConflictBanner();
    showErrorMessage('The copy of ' + entry.name + ' in use changed again. Check it and choose again.');
    return;
  }
  var previous = null, index = -1, previousTombstone;
  var stampKey = explicitStampKey('pantry', entry.id), previousStamp = loadExplicitStamps()[stampKey];
  if (choice === 'device') {
    var row = pantrySyncCopy(entry.phone);
    index = AppState.pantry.findIndex(function(item) { return String(item.id) === entry.id; });
    previous = index >= 0 ? AppState.pantry[index] : null;
    // An explicit choice is a new edit. It must outrank the saved copy and any deletion even
    // when this device's clock is behind theirs, so it is stamped after all of them.
    var historyCurrent = row.historyAt && row.historyAt === row.updatedAt;
    row.updatedAt = afterKnownStamps('pantry', entry.id, [live && live.updatedAt, entry.cloud && entry.cloud.updatedAt,
      entry.phone && entry.phone.updatedAt, ownTombstone(normalizeDeletions(AppState.deletions).pantry, entry.id),
      ownTombstone(pantryReadDeletions(), entry.id)]);
    if (historyCurrent) row.historyAt = row.updatedAt;
    if (index >= 0) AppState.pantry[index] = row; else AppState.pantry.push(row);
    previousTombstone = ownTombstone(normalizeDeletions(AppState.deletions).pantry, entry.id);
    if (previousTombstone) clearTombstone('pantry', entry.id);
  }
  // The chosen copy must be durable on this device before the parked copy goes, and so must
  // a restore stamp ahead of this clock (a later deletion after a restart must still win).
  var stampStored = choice !== 'device' || !(row.updatedAt > new Date().toISOString()) || explicitStampsSaved;
  if (!stampStored) showErrorMessage('Could not save this choice on this device (storage is full). Nothing was changed.');
  if (!stampStored || (householdBooted && !saveToLocalStorage())) {
    if (choice === 'device') {
      if (previous) AppState.pantry[index] = previous;
      else AppState.pantry = AppState.pantry.filter(function(item) { return String(item.id) !== entry.id; });
      // Put back the stamp of an earlier successful restore; a later deletion must still win.
      if (previousStamp) loadExplicitStamps()[stampKey] = previousStamp; else delete loadExplicitStamps()[stampKey];
      saveExplicitStamps();
      if (previousTombstone) writeTombstone('pantry', entry.id, previousTombstone);
    }
    renderHouseholdViews();
    return;
  }
  if (!updatePantryConflictStore(function(store) { return store.filter(function(item) { return !samePantryConflict(item, entry); }); })) {
    showErrorMessage('Could not update this device\'s storage. Try again.');
    renderHouseholdViews();
    return;
  }
  if (choice === 'device') saveData();
  renderHouseholdViews();
}

function samePantryRowsById(a, b) {
  function byId(rows) { var out = Object.create(null);
    (rows || []).forEach(function(row) { if (row && row.id != null) out[String(row.id)] = row; }); return out; }
  var x = byId(a), y = byId(b), ids = Object.keys(x);
  return ids.length === Object.keys(y).length && ids.every(function(id) { return pantrySyncEqual(x[id], y[id]); });
}
function pantryReadVersion() {
  return pantryCloudBaseline && AppState.currentUser && pantryCloudBaseline.uid === AppState.currentUser.uid
    ? pantryCloudBaseline.version : 0;
}
function mergePantryDeletions(remote, local, baseline) {
  var out = Object.create(null);
  Object.keys(Object.assign(Object.create(null), remote, local, baseline)).forEach(function(id) {
    var r = ownTombstone(remote, id), l = ownTombstone(local, id), b = ownTombstone(baseline, id);
    // A confirmed clear on either side retains explicit import/restore intent.
    var chosen = r === b ? l : l === b ? r : (r || '') > (l || '') ? r : l;
    if (chosen) out[id] = chosen;
  });
  return out;
}
function pantryReadDeletions() {
  return pantryCloudBaseline && AppState.currentUser && pantryCloudBaseline.uid === AppState.currentUser.uid
    ? pantryCloudBaseline.deletions : {};
}
function pantrySyncConflict(id) {
  var error = new Error('Pantry sync conflict for ' + id + '. Local and cloud copies retained. Export a backup, compare this lot on the other device, then make both copies agree and retry.');
  error.pantrySyncConflict = true;
  return error;
}
// onConflict(id, remoteRow, localRow, baselineRow), when given, settles one lot that
// cannot be merged (returning the row to keep) instead of failing the whole merge,
// so one conflicting lot never blocks unrelated changes.
// D-106: ids the remote side deleted since the baseline this device compared against.
function unseenPantryDeletions(remoteDeletions, baselineDeletions) {
  var out = Object.create(null);
  Object.keys(remoteDeletions || {}).forEach(function(id) {
    var r = ownTombstone(remoteDeletions, id);
    if (r && r !== ownTombstone(baselineDeletions || {}, id)) out[id] = true;
  });
  return out;
}
function mergePantryCopies(remoteRows, localRows, baselineRows, deletions, preserveEqualTimestamp, stockFields, conflictError, onConflict, unseenDeleted) {
  conflictError = conflictError || pantrySyncConflict;
  stockFields = stockFields || PANTRY_STOCK_FIELDS;
  var remote = Object.create(null), local = Object.create(null), baseline = Object.create(null), ids = Object.create(null);
  [[remoteRows, remote], [localRows, local], [baselineRows, baseline]].forEach(function(pair) {
    (pair[0] || []).forEach(function(row) { if (row && row.id != null) {
      var id = String(row.id); pair[1][id] = row; ids[id] = true;
    } });
  });
  return Object.keys(ids).map(function(id) {
    var r = remote[id], l = local[id], b = baseline[id];
    // A lot deleted elsewhere since the baseline but changed here (an edit or an explicit
    // restore) is a conflict: the deletion was never seen, so neither copy wins by clock.
    if (!r && l && onConflict && unseenDeleted && unseenDeleted[id] &&
        (!b || !pantrySyncEqual(pantryContent(l), pantryContent(b)))) return onConflict(id, null, l, b, deletions);
    // Absence alone is not deletion: only the existing tombstone protocol deletes.
    if (!r || !l) return r || l;
    if (!onConflict) return mergePantryLot(id, r, l, b);
    try {
      return mergePantryLot(id, r, l, b);
    } catch (error) {
      if (!error.pantrySyncConflict) throw error;
      return onConflict(id, r, l, b, deletions);
    }
  }).filter(Boolean);
  function mergePantryLot(id, r, l, b) {
    var keys = Object.keys(Object.assign({}, b, r, l)).filter(function(key) { return key !== 'updatedAt'; });
    var groups = [stockFields].concat(keys.filter(function(key) {
      return stockFields.indexOf(key) < 0;
    }).map(function(key) { return [key]; }));
    var out = Object.assign({}, r);
    groups.forEach(function(group) {
      function values(row) { var value = {}; group.forEach(function(key) {
        if (row && Object.prototype.hasOwnProperty.call(row, key)) value[key] = row[key];
      }); return value; }
      var rv = values(r), lv = values(l), bv = values(b);
      if (pantrySyncEqual(rv, lv)) {
        // Cache copies of identical stock retain an authored restore/edit stamp.
        // Cloud merges still keep their accepted stock/history source timestamp.
        if (group === stockFields && preserveEqualTimestamp && (l.updatedAt || '') > (r.updatedAt || '')) {
          out.updatedAt = l.updatedAt;
        }
        // D-020 also permits a timestamp-only explicit restore. Keep its stamp
        // when the stock is identical and the older duplicate would be deleted.
        var deletedAt = ownTombstone(deletions, id);
        if (group === stockFields && deletedAt && l.updatedAt > deletedAt && !(r.updatedAt > deletedAt)) {
          out.updatedAt = l.updatedAt;
        }
        return;
      }
      if (b && pantrySyncEqual(lv, bv)) return;
      if (!b || !pantrySyncEqual(rv, bv)) {
        throw conflictError(id);
      }
      group.forEach(function(key) { delete out[key]; });
      Object.assign(out, lv);
      if (group === stockFields) {
        if (l.updatedAt === undefined) delete out.updatedAt; else out.updatedAt = l.updatedAt;
      }
    });
    // Keep the timestamp of the stock/history source: historyAt === updatedAt is
    // meaningful. A merged notes edit must not invalidate accepted thaw history.
    var deletedAt = ownTombstone(deletions, id);
    if (deletedAt && l.updatedAt > deletedAt && !(out.updatedAt > deletedAt)) throw conflictError(id);
    return out;
  }
}

// ── Consumption fact identity + canonical append-only merge ──────────────────
// mealConsumptions is an append-only "ate one portion" fact log (see
// recordMealConsumption()). There is no correction/deletion source action for it in V1, so
// every record is treated as an IMMUTABLE fact once it exists. This is the ONE canonical
// merge primitive for it — every sync/reconciliation/import/restore/realtime path below
// calls this instead of a bespoke array merge (unionById's "local wins on collision" and
// unionByIdLWW's updatedAt-based precedence are both wrong here: there is no legitimate
// "newer" consumption fact, only the SAME fact restated or a genuine identity collision).
//
// This is a CLOSED source schema. Unknown fields are rejected rather than being
// accidentally ignored by comparison code and then resurfacing in a saved fact.
// portionsConsumed is an integer 1..PORTION_COUNT_MAX inclusive — the same bound the
// downstream Life Ledger meal_consumed contract enforces (portionCount 1-99). A malformed
// external/imported/restored record outside that range must not become a durable fact.
var MEAL_CONSUMPTION_KEYS = ['id', 'cookedMealId', 'recipeId', 'mealName', 'portionsConsumed', 'consumedAt'];
function canonicalizeMealConsumption(record) {
  if (!record || typeof record !== 'object' || Array.isArray(record)) return null;
  if (Object.keys(record).some(function(key) { return MEAL_CONSUMPTION_KEYS.indexOf(key) < 0; })) return null;
  if (typeof record.id !== 'string' || !record.id || typeof record.cookedMealId !== 'string' || !record.cookedMealId ||
      !(record.recipeId === null || typeof record.recipeId === 'string') || typeof record.mealName !== 'string' ||
      !Number.isInteger(record.portionsConsumed) || record.portionsConsumed < 1 || record.portionsConsumed > PORTION_COUNT_MAX ||
      typeof record.consumedAt !== 'string') return null;
  var parsed = new Date(record.consumedAt);
  if (isNaN(parsed.getTime()) || parsed.toISOString() !== record.consumedAt) return null;
  return {
    id: record.id,
    cookedMealId: record.cookedMealId,
    recipeId: record.recipeId,
    mealName: record.mealName,
    portionsConsumed: record.portionsConsumed,
    consumedAt: record.consumedAt
  };
}

function consumptionCanonicalFacts(record) {
  var canonical = canonicalizeMealConsumption(record);
  return canonical ? JSON.stringify(canonical) : null;
}

function mealConsumptionConflictId(sourceConsumptionId, variants) {
  // The complete evidence is deliberately embedded, not compressed to a hash: the
  // identifier is collision-free exactly when the two canonical variants differ.
  return 'mcc:' + sourceConsumptionId + ':' + JSON.stringify(variants);
}

function canonicalizeMealConsumptionConflict(conflict) {
  if (!conflict || typeof conflict !== 'object' || Array.isArray(conflict) ||
      Object.keys(conflict).some(function(key) { return key !== 'id' && key !== 'sourceConsumptionId' && key !== 'canonicalVariants'; }) ||
      typeof conflict.id !== 'string' ||
      typeof conflict.sourceConsumptionId !== 'string' || !Array.isArray(conflict.canonicalVariants) || conflict.canonicalVariants.length !== 2) return null;
  var variants = conflict.canonicalVariants.map(canonicalizeMealConsumption);
  if (!variants[0] || !variants[1] || variants[0].id !== conflict.sourceConsumptionId || variants[1].id !== conflict.sourceConsumptionId) return null;
  variants.sort(function(a, b) { return JSON.stringify(a).localeCompare(JSON.stringify(b)); });
  if (JSON.stringify(variants[0]) === JSON.stringify(variants[1])) return null;
  var id = mealConsumptionConflictId(conflict.sourceConsumptionId, variants);
  if (conflict.id !== id) return null;
  return { id: id, sourceConsumptionId: conflict.sourceConsumptionId, canonicalVariants: variants };
}

function mealConsumptionConflictFor(first, second) {
  var a = canonicalizeMealConsumption(first), b = canonicalizeMealConsumption(second);
  if (!a || !b || a.id !== b.id || JSON.stringify(a) === JSON.stringify(b)) return null;
  var variants = [a, b].sort(function(x, y) { return JSON.stringify(x).localeCompare(JSON.stringify(y)); });
  return canonicalizeMealConsumptionConflict({
    id: mealConsumptionConflictId(a.id, variants),
    sourceConsumptionId: a.id,
    canonicalVariants: variants
  });
}

function mergeMealConsumptionConflicts(existing, incoming) {
  var byEvidence = {};
  (existing || []).concat(incoming || []).forEach(function(conflict) {
    var canonical = canonicalizeMealConsumptionConflict(conflict);
    if (canonical) byEvidence[JSON.stringify(canonical)] = canonical;
  });
  return Object.keys(byEvidence).sort().map(function(key) { return byEvidence[key]; });
}

function serializableMealConsumptions(records) {
  return mergeMealConsumptions([], records || []).merged;
}

function serializableMealConsumptionConflicts(records) {
  return mergeMealConsumptionConflicts([], records || []);
}

// Merge `incoming` into `existing` (both arrays of consumption records) and return the
// append-only union. Required invariants (see Life Ledger architectural review):
//   same id + identical canonical facts  -> dedupe (kept once)
//   same id + different canonical facts  -> the already-accepted record is kept and neutral,
//                                           exact conflict evidence retains BOTH claims; callers
//                                           pass accepted cloud facts first when cloud is present
//   id present in only one side          -> both sides' unique ids survive (append-only)
// Never decided by array order, by which side is "local" vs "remote", or by any timestamp —
// only id + canonical content.
function mergeMealConsumptions(existing, incoming) {
  var byId = {};
  var order = [];
  var conflicts = [];
  var rejected = [];
  function add(record, fromIncoming) {
    var canonical = canonicalizeMealConsumption(record);
    if (!canonical) { rejected.push(record); return; }
    var id = canonical.id;
    if (!(id in byId)) { byId[id] = record; order.push(id); return; }
    if (consumptionCanonicalFacts(byId[id]) !== consumptionCanonicalFacts(canonical)) {
      var conflict = mealConsumptionConflictFor(byId[id], canonical);
      if (conflict) conflicts.push(conflict);
    }
    // The first argument is authoritative for a collision. Callers pass the accepted
    // remote document first when reconciling cloud state.
  }
  (existing || []).forEach(function(record) { add(record, false); });
  (incoming || []).forEach(function(record) { add(record, true); });
  return { merged: order.map(function(id) { return byId[id]; }), conflicts: mergeMealConsumptionConflicts(conflicts, []), rejected: rejected };
}

// Apply mergeMealConsumptions() against AppState.mealConsumptions in place, logging (never
// silently swallowing) any detected identity collision so it stays diagnosable. Returns true
// when the merged result actually differs from what was there before, so callers can decide
// whether a re-save/re-sync is warranted.
function reconcileMealConsumptionConflicts(incoming) {
  var before = AppState.mealConsumptionConflicts || [];
  AppState.mealConsumptionConflicts = mergeMealConsumptionConflicts(before, incoming);
  return AppState.mealConsumptionConflicts.length !== before.length;
}

function reconcileMealConsumptions(incoming, incomingIsAuthoritative) {
  var before = AppState.mealConsumptions || [];
  var result = incomingIsAuthoritative ? mergeMealConsumptions(incoming, before) : mergeMealConsumptions(before, incoming);
  if (result.conflicts.length) {
    console.warn('mealConsumptions: ' + result.conflicts.length + ' id(s) had conflicting facts — accepted fact kept, collision evidence retained:', result.conflicts);
    reportError(new Error('mealConsumption id collision with differing facts'), 'reconcileMealConsumptions');
  }
  if (result.rejected.length) {
    console.warn('mealConsumptions: rejected ' + result.rejected.length + ' record(s) outside the closed source schema.');
    reportError(new Error('invalid mealConsumption source schema'), 'reconcileMealConsumptions');
  }
  AppState.mealConsumptions = result.merged;
  var conflictsChanged = reconcileMealConsumptionConflicts(result.conflicts);
  return result.merged.length !== before.length || conflictsChanged || result.conflicts.length > 0 || result.rejected.length > 0;
}

// Collision-resistant, source-owned identity for a mealConsumption fact. Prefers
// crypto.randomUUID() (practically collision-proof); if the runtime lacks it, falls back to a
// much larger random space than the old Date.now()+small-random-suffix scheme, THEN an
// explicit collision check/retry against every id already known to this device — generation
// must never intentionally reuse an id.
function generateMealConsumptionId() {
  function randomToken() {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
      return crypto.randomUUID();
    }
    if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
      var bytes = crypto.getRandomValues(new Uint8Array(16));
      return Array.prototype.map.call(bytes, function(b) { return b.toString(16).padStart(2, '0'); }).join('');
    }
    return Date.now().toString(36) + '_' + Math.random().toString(36).slice(2) + '_' + Math.random().toString(36).slice(2);
  }
  var existingIds = {};
  (AppState.mealConsumptions || []).forEach(function(record) { if (record && record.id != null) existingIds[String(record.id)] = true; });
  var id, attempts = 0;
  do {
    id = 'mc_' + randomToken();
    attempts++;
  } while (existingIds[id] && attempts < 10);
  if (existingIds[id]) {
    // Practically unreachable with a real random source — fail loud rather than silently
    // reuse an id that already identifies a different consumption fact.
    throw new Error('Unable to generate a unique meal consumption id after ' + attempts + ' attempts');
  }
  return id;
}

// When the cloud changed since we loaded (another device wrote first), merge
// instead of clobbering: union list-type fields by id so nothing added
// elsewhere is lost; scalar/object fields keep the local (being-saved) copy.
// mealConsumptions is handled separately via mergeMealConsumptions() — see above — because
// unionById's "local wins on id collision" precedence is wrong for immutable facts.
// baseline (optional) is the cloud copy this device's edits started from; see mergeUntrackedLists().
function mergeCloudConflict(remote, local, shopBaseline, shopSent, baseline) {
  var out = Object.assign({}, local);
  if (baseline) mergeUntrackedLists(out, remote, local, baseline);
  ['recipes', 'pantry', 'cookedMeals', 'userIngredients', 'groceryList', 'customIngredients', 'customHacks', 'flavors', 'preparedFlavors'].forEach(function(key) {
    out[key] = unionById(local[key] || [], remote[key] || []);
  });
  // With a baseline, a Shop row removed on one side stays removed. Without one, every row is kept (above).
  if (shopBaseline && Array.isArray(remote.groceryList)) {
    out.groceryList = mergeShopRows(remote.groceryList, local.groceryList,
      shopSeenRows(remote.groceryList, shopBaseline, shopSent));
  }
  var consumptionResult = mergeMealConsumptions(remote.mealConsumptions || [], local.mealConsumptions || []);
  out.mealConsumptions = consumptionResult.merged;
  out.mealConsumptionConflicts = mergeMealConsumptionConflicts(
    mergeMealConsumptionConflicts(remote.mealConsumptionConflicts || [], local.mealConsumptionConflicts || []),
    consumptionResult.conflicts
  );
  return out;
}

// Planned batches, cook history, stores and prices have no tombstones, so a union would
// bring back removed entries. Compare both copies with the baseline instead: an addition on
// either side is kept, a removal on either side stays removed, and where both sides changed
// the same value the copy being saved wins. A list the cloud doc lacks is left as it is.
function mergeUntrackedLists(out, remote, local, baseline) {
  const has = key => remote[key] !== undefined && remote[key] !== null;
  const rows = (mine, theirs, before, keyOf) => {
    const index = list => new Map((list || []).map(row => [keyOf(row), row]));
    const l = index(mine), r = index(theirs), b = index(before);
    return [...new Set([...l.keys(), ...r.keys()])]
      .map(key => replayHouseholdEdit(r.get(key), l.get(key), b.get(key)))
      .filter(row => row !== undefined);
  };
  if (has('plannedBatches')) {
    out.plannedBatches = rows(normalizePlannedBatches(local.plannedBatches),
      normalizePlannedBatches(remote.plannedBatches), normalizePlannedBatches(baseline.plannedBatches), batch => batch.id);
  }
  if (has('cookHistory')) { // entries carry no id: recipe and date, as in mergeCookHistory()
    const same = h => h && h.date ? JSON.stringify([String(h.recipeId), String(h.date)]) : canonicalSyncJSON(h);
    // A restored backup can hold two different entries with one recipe and date. Keying those
    // by recipe and date would drop one, so they are compared whole instead.
    const shared = new Set();
    [local, remote, baseline].forEach(copy => {
      const seen = new Set();
      (copy.cookHistory || []).forEach(h => { if (seen.has(same(h))) shared.add(same(h)); seen.add(same(h)); });
    });
    const cook = h => shared.has(same(h)) ? canonicalSyncJSON(h) : same(h);
    out.cookHistory = rows(local.cookHistory, remote.cookHistory, baseline.cookHistory, cook)
      .sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')))
      .slice(0, 100);
  }
  if (has('myStores')) {
    if (pantrySyncEqual(local.myStores, baseline.myStores)) out.myStores = remote.myStores;
    else if (!pantrySyncEqual(remote.myStores, baseline.myStores)) {
      // An empty list is shown as the default stores (getMyStores), so compare it as that.
      const shown = list => list && list.length ? list : DEFAULT_MY_STORES;
      out.myStores = rows(shown(local.myStores), shown(remote.myStores), shown(baseline.myStores), name => name);
    }
  }
  if (has('ingredientPrices')) {
    const isMap = value => value && typeof value === 'object' && !Array.isArray(value);
    const merge = (mine, theirs, before) => {
      if (pantrySyncEqual(mine, before)) return theirs;
      if (pantrySyncEqual(theirs, before) || !isMap(mine) || !isMap(theirs)) return mine;
      return Object.fromEntries([...new Set([...Object.keys(mine), ...Object.keys(theirs)])]
        .map(key => [key, merge(mine[key], theirs[key], before?.[key])])
        .filter(([, value]) => value !== undefined));
    };
    out.ingredientPrices = merge(local.ingredientPrices || {}, remote.ingredientPrices, baseline.ingredientPrices || {});
  }
}

// ── Committed-household reconciliation (TASK-121 R1/F1/F5/G5/H6) ───────────────
// Fields other than stock, ready food and the meal ledger have no field-level merge of
// their own. When a transaction or a same-version snapshot carries a remote change, it
// is replayed against the copy this device last saw, so a late local edit survives and
// a remote change reaches live state instead of being overwritten by the next save.
const SPECIAL_SYNC_FIELDS = new Set(['pantry', 'cookedMeals', 'mealConsumptions', 'mealConsumptionConflicts',
  'deletions', 'lastSaved', 'lastUpdated', 'version']);
const ID_SYNC_FIELDS = new Set(['recipes', 'groceryList', 'customIngredients', 'customHacks', 'flavors',
  'preparedFlavors', 'userIngredients', 'plannedBatches']);

function replayHouseholdEdit(remote, local, baseline) {
  if (pantrySyncEqual(local, baseline)) return remote;
  if (pantrySyncEqual(remote, baseline)) return local;
  const isMap = value => value && typeof value === 'object' && !Array.isArray(value);
  if (isMap(remote) && isMap(local) && isMap(baseline)) {
    return Object.fromEntries([...new Set([...Object.keys(remote), ...Object.keys(local), ...Object.keys(baseline)])]
      .map(key => [key, replayHouseholdEdit(remote[key], local[key], baseline[key])])
      .filter(([, value]) => value !== undefined));
  }
  return local;
}

function reconcileCommittedFields(remote, baseline) {
  const current = buildFirestorePayload();
  let changed = false;
  for (const key of Object.keys(current)) {
    if (SPECIAL_SYNC_FIELDS.has(key) || !Object.hasOwn(remote, key) || pantrySyncEqual(remote[key], baseline[key])) continue;
    let next;
    const byId = rows => {
      if (rows == null) return new Map();
      if (!Array.isArray(rows) || rows.some(row => row?.id == null)) return null;
      const index = new Map(rows.map(row => [String(row.id), row]));
      return index.size === rows.length ? index : null;
    };
    const committed = ID_SYNC_FIELDS.has(key) && byId(remote[key]);
    const local = committed && byId(current[key]);
    const before = local && byId(baseline[key]);
    if (key === 'cookHistory' || key === 'myStores') {
      // Replaying the whole array would drop the other device's entries when this list was
      // also edited while the save was in flight, so merge it entry by entry.
      const merged = { ...current };
      mergeUntrackedLists(merged, remote, current, baseline);
      next = merged[key];
    } else if (before) {
      next = [...new Set([...committed.keys(), ...local.keys()])]
        .map(id => key === 'groceryList' && !local.has(id) && shopRowEdited(committed.get(id), before.get(id))
          ? committed.get(id) // removed here, edited elsewhere: the Shop row stays
          : replayHouseholdEdit(committed.get(id), local.get(id), before.get(id))).filter(Boolean);
    } else {
      next = replayHouseholdEdit(remote[key], current[key], baseline[key]);
    }
    if (!pantrySyncEqual(next, current[key])) {
      if (key === 'recipes') cacheInlinePhotos();
      AppState[key] = next;
      if (key === 'recipes') {
        patchMissingNutrition(AppState.recipes);
        attachPhotosFromCache();
      }
      if (key === 'flavors') AppState.flavors = normalizeFlavors(AppState.flavors);
      if (key === 'preparedFlavors') AppState.preparedFlavors = normalizePreparedFlavors(AppState.preparedFlavors);
      changed = true;
    }
  }
  return changed;
}

// A pantry conflict refuses the whole merge, which used to leave every other lot at its
// old state too: an unrelated lot that expired on the other device kept showing as
// "expiring soon" (H6), and a lot the other device added was not shown at all (H6b).
// Apply committed values only to lots this device has not edited since its baseline,
// and add committed lots this device has never seen or deleted. Conflicting lots stay
// local; the baselines do not advance, so the next retry merges again.
function refreshUneditedPantry({ data, version, baseline }) {
  if (version < pantryReadVersion() || !Array.isArray(data?.pantry)) return;
  const before = new Map((baseline || []).map(row => [String(row.id), row]));
  const incoming = new Map(data.pantry.map(row => [String(row.id), row]));
  const tombstones = normalizeDeletions(data.deletions).pantry;
  const localTombstones = normalizeDeletions(AppState.deletions).pantry;
  const local = new Set(AppState.pantry.map(row => String(row.id)));
  let changed = false;
  AppState.pantry = AppState.pantry.flatMap(row => {
    const id = String(row.id);
    const base = before.get(id);
    const committed = incoming.get(id);
    if (!base) return [row];
    const deletedAt = ownTombstone(tombstones, id);
    if (deletedAt && !committed && pantrySyncEqual(row, base)) {
      changed = true;
      writeTombstone('pantry', row.id, deletedAt);
      return [];
    }
    if (committed) {
      try {
        const [merged] = mergePantryCopies([committed], [row], [base], tombstones);
        if (deletedAt && !(merged.updatedAt > deletedAt)) {
          if (!pantrySyncEqual(row, base)) return [row];
          changed = true;
          writeTombstone('pantry', row.id, deletedAt);
          return [];
        }
        if (!pantrySyncEqual(merged, row)) {
          changed = true;
          return [merged];
        }
      } catch (error) {
        if (!error.pantrySyncConflict) throw error;
      }
    }
    return [row];
  });
  for (const [id, row] of incoming) {
    if (local.has(id) || before.has(id) || ownTombstone(localTombstones, id)) continue;
    AppState.pantry.push(pantrySyncCopy(row));
    changed = true;
  }
  if (changed) {
    snapshotIdBaseline();
    renderHouseholdViews();
  }
}

// Report a handled error to Sentry (SDK bundle loaded and initialized with the DSN in index.html).
// No-op if Sentry hasn't initialized yet. Call at data-integrity failure points so a
// swallowed sync failure still produces a signal instead of only a console line.
function reportError(err, context) {
  try {
    if (window.Sentry && window.Sentry.captureException) {
      window.Sentry.captureException(err, context ? { extra: { context: context } } : undefined);
    }
  } catch (_) { /* never let error reporting throw */ }
}

// A confirmed echo of this device's own transaction can arrive before runTransaction()
// resolves. The listener parks it here until the commit has been reconciled (F5).
const inFlightHouseholdSaves = new Map();

async function saveToFirestore() {
  if (!AppState.currentUser || !window.firebase) return false;
  if (!AppState.isOnline) { AppState.syncStatus = 'local'; updateSyncIndicator(); return false; }
  // WRITE GUARD: never push to the cloud until we've read the cloud baseline. Otherwise a
  // save fired during the load window (30s auto-save, the 'online' event, a render) would
  // overwrite good cloud data with a default/empty AppState — the deploy/reload data-loss bug.
  // localStorage still has everything; the cloud syncs once cloudReady flips true.
  if (!AppState.cloudReady) { AppState.syncStatus = 'local'; updateSyncIndicator(); return false; }
  recordLocalDeletions(); // tombstone anything the user removed on this device since the last sync
  AppState.syncStatus = 'saving'; updateSyncIndicator();

  const userDocRef = window.firebase.doc(window.firebase.db, 'users', AppState.currentUser.uid);
  const loadedVersion = AppState.dataVersion || 0;
  const savingUserId = AppState.currentUser.uid;
  const pantryBaseline = pantrySyncCopy(pantryReadBaseline());
  const pantryDeletionBaseline = pantrySyncCopy(pantryReadDeletions());
  const readyRead = pantrySyncCopy(readyBaseline());
  const pendingPayload = pantrySyncCopy(buildFirestorePayload());
  // Captured with pendingPayload: the baseline of the very list being saved.
  const shopRead = shopBaselineRows() && pantrySyncCopy(shopBaselineRows());
  // What earlier unconfirmed saves sent, as of now; then this save joins the record.
  const shopSentBefore = shopRead && pantrySyncCopy(shopCloudBaseline.sent || []);
  const shopSeq = ++shopSaveSeq;
  shopSavesInFlight.add(shopSeq);
  rememberShopSent(pendingPayload.groceryList, shopSeq);
  const listBaseline = lastCloudHousehold?.uid === savingUserId ? lastCloudHousehold.data : null;
  const inFlight = inFlightHouseholdSaves.get(savingUserId) || { count: 0, snapshot: null, sent: [] };
  inFlight.count++;
  inFlightHouseholdSaves.set(savingUserId, inFlight);
  let observedPantry = null;
  const savePark = pantryConflictParker();
  let txPark = pantryConflictParker();

  try {
    // A plain root setDoc can overwrite a fact that this client never read. Immutable
    // facts therefore fail closed when an old cached SDK lacks transactions; local data
    // remains intact and the normal retry paths (autosave/online) will try again later.
    if (!window.firebase.runTransaction) {
      var unavailable = new Error('Firestore transaction API unavailable; retained meal consumption facts locally for retry.');
      console.error(unavailable.message);
      reportError(unavailable, 'saveToFirestore transaction unavailable');
      AppState.syncStatus = 'local'; updateSyncIndicator();
      return false;
    }

    var committed = null;
    // Read the latest cloud document on EVERY transaction attempt. Meal facts and
    // collision evidence are unioned even when the root version is not advanced,
    // because Firestore may retry after another writer races this transaction.
    await window.firebase.runTransaction(window.firebase.db, async function(tx) {
      const snap = await tx.get(userDocRef);
      if (!AppState.currentUser || AppState.currentUser.uid !== savingUserId) throw new Error('Account changed during pantry sync.');
      let payload = pantrySyncCopy(pendingPayload);
      var remote = snap.exists() ? snap.data() : {};
      observedPantry = { data: remote, version: remote.version || 0, baseline: pantryBaseline };
      var pantryDeletions = mergePantryDeletions(normalizeDeletions(remote.deletions).pantry,
        pendingPayload.deletions.pantry, pantryDeletionBaseline);
      txPark = pantryConflictParker(); // per attempt: a retried transaction re-decides every lot
      var mergedPantry = mergePantryCopies(remote.pantry || [], payload.pantry || [], pantryBaseline, pantryDeletions,
        undefined, undefined, undefined, txPark.take,
        unseenPantryDeletions(normalizeDeletions(remote.deletions).pantry, pantryDeletionBaseline));
      var ready = mergeReadyCopies(remote, pendingPayload, readyRead);
      var remoteVersion = remote.version || 0;
      var consumptionResult = mergeMealConsumptions(remote.mealConsumptions || [], payload.mealConsumptions || []);
      payload.mealConsumptions = consumptionResult.merged;
      payload.mealConsumptionConflicts = mergeMealConsumptionConflicts(
        mergeMealConsumptionConflicts(remote.mealConsumptionConflicts || [], payload.mealConsumptionConflicts || []),
        consumptionResult.conflicts
      );

      if (snap.exists()) {
        if (remoteVersion > loadedVersion) {
          mergeDeletions(remote.deletions, payload); // retries never mutate local state
          // If the newer doc is this device's own overlapping save, what that save sent is the
          // baseline: something added and then removed here must not come back.
          const own = inFlight.sent.find(sent => sent.version === remoteVersion && sent.lastSaved === remote.lastSaved);
          payload = mergeCloudConflict(remote, payload, shopRead, shopSentBefore, own ? own.payload : listBaseline);
          TOMBSTONE_KEYS.forEach(function (key) { // same LWW rule as applyTombstones(), including explicit restores
            payload[key] = (payload[key] || []).filter(function (it) {
              var deletedAt = it && it.id != null && ownTombstone(payload.deletions[key], it.id);
              return !deletedAt || (it.updatedAt && it.updatedAt > deletedAt);
            });
          });
          console.warn('Concurrent edit detected (cloud v' + remoteVersion + ') — merged, no data lost');
        }
      }
      payload.deletions.pantry = pantryDeletions;
      payload.pantry = mergedPantry.filter(function(it) {
        var deletedAt = ownTombstone(payload.deletions.pantry, it.id);
        return !deletedAt || (it.updatedAt && it.updatedAt > deletedAt);
      });
      payload.cookedMeals = ready.rows;
      payload.deletions.cookedMeals = ready.deletions;
      payload.version = remoteVersion + 1;

      // Firestore rejects `undefined`; round-trip strips undefined + functions.
      // FULL-DOCUMENT write (NOT merge:true): the `deletions` map must be REPLACED so clearing a
      // tombstone (e.g. on import — D-019) actually removes it from the cloud. Firestore's merge
      // deep-merges maps and never drops absent keys, so a cleared tombstone would silently persist
      // and re-delete the re-imported item on the next sync. See DECISIONS D-031 (reverses D-030).
      tx.set(userDocRef, JSON.parse(JSON.stringify(payload)));
      inFlight.sent.push({ version: payload.version, lastSaved: payload.lastSaved, payload: pendingPayload });
      committed = payload;
    });
    if (!AppState.currentUser || AppState.currentUser.uid !== savingUserId) return false;
    if (committed.version < AppState.dataVersion) return true; // a newer save/snapshot already reconciled this account
    // Replay only edits made while the transaction was pending onto its result. Every
    // merge that can refuse runs before any state changes, and the version and read
    // baselines advance only after reconciliation succeeds (F1): on a conflict they stay
    // behind the cloud, so the next retry merges the committed remote fields again
    // instead of writing the stale local list at an equal version (R1).
    recordLocalDeletions();
    observedPantry = { data: committed, version: committed.version, baseline: pendingPayload.pantry };
    const shownBefore = householdSignature(buildFirestorePayload());
    const readyAfterCommit = mergeReadyCopies(committed, AppState, pendingPayload);
    const localDeletions = normalizeDeletions(AppState.deletions);
    const committedDeletions = normalizeDeletions(committed.deletions);
    const pantryDeletions = mergePantryDeletions(committedDeletions.pantry, localDeletions.pantry,
      pendingPayload.deletions.pantry);
    const parkedDeleted = txPark.deleted();
    const pantryAfterCommit = mergePantryCopies(committed.pantry || [], AppState.pantry || [],
      pendingPayload.pantry || [], pantryDeletions, undefined, undefined, undefined, savePark.take,
      unseenPantryDeletions(committedDeletions.pantry, pendingPayload.deletions.pantry))
      .filter(function(row) { // a device copy parked against a deletion leaves live state (unless edited again)
        return !parkedDeleted.some(function(entry) {
          return entry.id === String(row.id) && (row.updatedAt || '') === (entry.phone.updatedAt || '');
        });
      });
    txPark.commit(committed); // before any state changes: a refused store keeps every copy in memory
    savePark.commit(committed);
    TOMBSTONE_KEYS.forEach(key => {
      if (key === 'pantry' || key === 'cookedMeals') return;
      ensureDeletions()[key] = mergePantryDeletions(committedDeletions[key], localDeletions[key],
        normalizeDeletions(pendingPayload.deletions)[key]);
    });
    AppState.deletions.pantry = pantryDeletions;
    AppState.pantry = pantryAfterCommit;
    acceptReady(readyAfterCommit);
    reconcileCommittedFields(committed, pendingPayload); // a transaction-merged remote change reaches live state
    applyTombstones();
    snapshotIdBaseline();
    reconcileMealConsumptions(committed.mealConsumptions || [], true);
    reconcileMealConsumptionConflicts(committed.mealConsumptionConflicts || []);
    // Confirmed: the committed copy covers this save and every earlier one.
    if (shopCloudBaseline && shopCloudBaseline.sent) {
      shopCloudBaseline.sent = shopCloudBaseline.sent.filter(function(entry) { return entry.seq > shopSeq; });
    }
    rememberPantryCloud(committed.pantry || [], committed.deletions, committed.version, committed);
    AppState.dataVersion = committed.version;
    // A transaction can discover collision evidence that was not present in the
    // pre-transaction local snapshot. Persist that neutral ledger immediately.
    const savedLocally = saveToLocalStorage();
    // Refresh every view (food-safety banner and badges included) when the commit
    // brought in anything this device was not already showing (F5).
    if (householdSignature(buildFirestorePayload()) !== shownBefore) renderHouseholdViews();
    if (!savedLocally) {
      AppState.syncStatus = 'local'; updateSyncIndicator();
      return false;
    }
    console.log('Data saved to Firestore (v' + AppState.dataVersion + ')');
    AppState.syncStatus = pantrySyncEqual(AppState.pantry, committed.pantry) &&
      pantrySyncEqual(AppState.deletions.pantry, committed.deletions.pantry) &&
      pantrySyncEqual(readySyncData(AppState), readySyncData(committed)) ? 'synced' : 'local';
    updateSyncIndicator();
    return true;
  } catch (error) {
    if (!AppState.currentUser || AppState.currentUser.uid !== savingUserId) return false;
    console.error('Error saving to Firestore:', error);
    reportError(error, 'saveToFirestore');
    if (error.pantrySyncConflict && !error.parkFailed && observedPantry) refreshUneditedPantry(observedPantry);
    showErrorMessage(error.pantrySyncConflict ? error.message : 'Failed to sync data to cloud. Changes saved locally.');
    AppState.syncStatus = 'local'; updateSyncIndicator();
    return false;
  } finally {
    shopSavesInFlight.delete(shopSeq);
    if (--inFlight.count === 0) {
      inFlightHouseholdSaves.delete(savingUserId);
      inFlight.snapshot?.deliver();
    }
  }
}

// Returns 'loaded' (cloud data applied), 'empty' (no cloud doc yet), or
// 'error' (offline / read failed), or 'conflict' (retain pending memory/cache).
// The caller seeds the cloud only on 'empty'.
async function loadFromFirestore(mergeLocalPantry, providedDoc) {
  // Don't gate the cloud READ on navigator.onLine — iOS Safari reports it unreliably (often false
  // right after login), which silently skipped the read and left a device showing empty/seeded data
  // while the real data sat in the cloud. Attempt the read; a genuine offline/failure is caught below
  // and returns 'error', so cloudReady stays false and we never overwrite the cloud doc (D-010 holds).
  if (!AppState.currentUser || !window.firebase) return 'error';
  restoreCloudBaseline(); // cold start: the baseline saved with this device's cache
  parkedOnLoad = false;
  // D-106: take this device's cache into memory before awaiting the read. A realtime
  // snapshot can arrive first; merged against empty boot defaults instead of the cache,
  // it would make the device's own cached rows look like a conflicting copy.
  if (mergeLocalPantry && !pantryCacheBaseline) {
    try { reconcilePantryCache(); } catch (error) { if (!error.pantrySyncConflict) throw error; }
  }
  const readingUserId = AppState.currentUser.uid;
  const readingVersion = pantryReadVersion();
  const readingSerial = cloudAcceptSerial;

  try {
    const userDocRef = window.firebase.doc(window.firebase.db, 'users', AppState.currentUser.uid);
    var docSnap, readError;
    if (providedDoc) {
      docSnap = providedDoc;
    } else if (signInMergePending === readingUserId) {
      // D-106: during sign-in the first realtime snapshot is as good as the read (it arrived after
      // the read was issued). Whichever comes first is reconciled by this one sign-in path.
      var signInRead = Promise.resolve().then(function() { return window.firebase.getDoc(userDocRef); })
        .then(function(doc) { return { doc: doc, read: true }; }, function(error) { return { error: error, read: true }; });
      var myWaiter = null;
      var first = await Promise.race([signInRead,
        new Promise(function(resolve) { myWaiter = signInSnapshotWaiter = { uid: readingUserId, resolve: resolve }; })]);
      if (signInSnapshotWaiter === myWaiter) signInSnapshotWaiter = null; // never another sign-in's
      docSnap = first.doc; readError = first.error;
      if (!first.read) {
        // The snapshot won (it may come from the local SDK cache). A newer read reply still counts:
        // it is delivered like any later snapshot once it arrives.
        signInRead.then(function(late) {
          if (late.doc && late.doc.exists() && ((late.doc.data() || {}).version || 0) > (AppState.dataVersion || 0) &&
              householdSnapshotReceiver &&
              householdSnapshotReceiver.uid === readingUserId) householdSnapshotReceiver.receive(late.doc);
        });
      }
    } else {
      try { docSnap = await window.firebase.getDoc(userDocRef); } catch (error) { readError = error; }
    }
    // D-106: a reply served from the SDK's local cache (offline) is not a read of the cloud: writes
    // stay closed (cloudReady false) until the server's copy arrives.
    if (!readError && docSnap && docSnap.metadata && docSnap.metadata.fromCache) {
      readError = new Error('Cloud copy unavailable (offline); using this device\'s data.');
    }
    if (!AppState.currentUser || AppState.currentUser.uid !== readingUserId) return 'error';
    // Accept local state before branching on ANY read outcome. Empty and failed
    // reads must not route around the same cache/memory conflict check.
    if (mergeLocalPantry) reconcilePantryCache();
    if (readError) throw readError;
    const cloudExists = docSnap.exists();
    // Obsolete-read checks look at the reply exactly as received; only an accepted reply is
    // normalised (effectiveCloudData), which must never hide that the reply is outdated.
    const rawData = cloudExists ? docSnap.data() : null;
    const confirmedVersion = pantryReadVersion();
    if (cloudAcceptSerial !== readingSerial && readyCloudBaseline &&
        readyCloudBaseline.uid === readingUserId &&
        (!cloudExists || ((rawData.version || 0) <= confirmedVersion &&
          (!pantrySyncEqual(readySyncData(rawData), readyBaseline()) ||
           !samePantryRowsById(rawData.pantry, pantryReadBaseline()) ||
           !pantrySyncEqual(normalizeDeletions(rawData.deletions).pantry,
             normalizeDeletions({ pantry: pantryReadDeletions() }).pantry))))) return 'loaded';
    // Keep a newer accepted account baseline. An empty reply is obsolete only
    // when a confirmed read/write/listener advanced while this read awaited.
    if ((cloudExists && (rawData.version || 0) < confirmedVersion) ||
        (!cloudExists && confirmedVersion > readingVersion)) return 'loaded';
    const data = cloudExists ? effectiveCloudData(rawData) : null;
    
    if (cloudExists) {
      // Sign-in must reconcile cached edits before replacing anything. There is
      // no durable baseline in old caches, so ambiguous duplicate lots fail closed.
      var pantryDeletions = !mergeLocalPantry ? normalizeDeletions(data.deletions).pantry :
        mergePantryDeletions(normalizeDeletions(data.deletions).pantry,
          normalizeDeletions(AppState.deletions).pantry, pantryReadDeletions());
      var loadPark = pantryConflictParker();
      var mergedPantry = !mergeLocalPantry ? data.pantry || [] :
        mergePantryCopies(data.pantry || [], AppState.pantry || [], pantryReadBaseline(), pantryDeletions,
          undefined, undefined, undefined, loadPark.take,
          unseenPantryDeletions(normalizeDeletions(data.deletions).pantry, pantryReadDeletions()));
      var ready = mergeReadyCopies(data, AppState, readyBaseline());
      loadPark.commit(data); // backup + parked copies before any state changes; a refused store keeps every copy
      parkedOnLoad = loadPark.count() > 0;
      if (mergeLocalPantry) signInStateReplaced = readingUserId;
      AppState.dataVersion = data.version || 0;
      AppState.cloudSavedAt = data.lastSaved || data.lastUpdated || null;
      AppState.recipes = data.recipes || [];
      const didPatch = patchMissingNutrition(AppState.recipes); // R2: respect the cloud doc — never re-seed samples over an existing (possibly empty) account
      AppState.weeklyPlan = data.weeklyPlan || {
        Monday: { breakfast: null, lunch: null, dinner: null, snacks: [] },
        Tuesday: { breakfast: null, lunch: null, dinner: null, snacks: [] },
        Wednesday: { breakfast: null, lunch: null, dinner: null, snacks: [] },
        Thursday: { breakfast: null, lunch: null, dinner: null, snacks: [] },
        Friday: { breakfast: null, lunch: null, dinner: null, snacks: [] },
        Saturday: { breakfast: null, lunch: null, dinner: null, snacks: [] },
        Sunday: { breakfast: null, lunch: null, dinner: null, snacks: [] }
      };
      AppState.groceryList = data.groceryList || [];
      AppState.nutritionGoals = data.nutritionGoals || {
        calories: 2000,
        protein: 150,
        carbs: 250,
        fat: 67,
        fiber: 25,
        sodium: 2300
      };
      AppState.customIngredients = data.customIngredients || [];
      AppState.customHacks = data.customHacks || [];
      // An account whose cloud doc predates flavors has no `flavors` key. It loads
      // as an empty library and the starter prompt offers the seed — it must NOT be
      // auto-seeded, or an account that deliberately deleted every flavor would get
      // them all back on the next sign-in.
      AppState.flavors = normalizeFlavors(data.flavors || []);
      // An account whose cloud doc predates Flavor Bomb has no `preparedFlavors`
      // key. It loads as empty stock — never auto-fabricated from Flavor Library
      // entries. See D-074.
      AppState.preparedFlavors = normalizePreparedFlavors(data.preparedFlavors || []);
      AppState.pantry = mergedPantry;
      AppState.userIngredients = data.userIngredients || [];
      AppState.ingredientPrices = data.ingredientPrices || {};
      AppState.myStores = data.myStores || [];
      AppState.customStores = data.customStores || [];
      AppState.cookedMeals = normalizeCookedMeals(ready.rows);
      // An account whose cloud doc predates this has no key — reads as no consumption
      // history yet, never backfilled from portionsRemaining deltas. Merged (not replaced) —
      // see reconcileMealConsumptions().
      reconcileMealConsumptions(data.mealConsumptions || [], true);
      reconcileMealConsumptionConflicts(data.mealConsumptionConflicts || []);
      AppState.cookHistory = data.cookHistory || [];
      AppState.recentRecipes = data.recentRecipes || [];
      AppState.prepModeSession = data.prepModeSession || null;
      AppState.deletions = normalizeDeletions(data.deletions);
      AppState.deletions.pantry = pantryDeletions;
      AppState.deletions.cookedMeals = ready.deletions;
      // An account whose cloud doc predates this feature has no key — reads as
      // "never verified", never fabricated from another field.
      AppState.inventoryVerifiedAt = data.inventoryVerifiedAt || null;
      // Absent key (doc written by an app version that predates batches) keeps what this
      // device has, rather than reading as "plan cleared". A real clear arrives as [].
      if (Array.isArray(data.plannedBatches)) AppState.plannedBatches = normalizePlannedBatches(data.plannedBatches);
      purgeOldTombstones();
      // Stamp items that pre-date this feature with the document's save time.
      // applyTombstones() uses LWW: a tombstone only removes an item if the tombstone
      // is newer than the item's updatedAt. Without this patch, legacy items have no
      // updatedAt and tombstones would always win — same as the old behaviour. With it,
      // stale tombstones (older than the last Firestore save) lose to existing items.
      // Ready food must retain actual authored stamps: inventing one can turn a
      // legacy stale copy into an apparent restoration after a remote deletion.
      var firestoreSavedAt = data.lastSaved || data.lastUpdated || new Date().toISOString();
      TOMBSTONE_KEYS.forEach(function(key) {
        (AppState[key] || []).forEach(function(it) {
          if (key !== 'cookedMeals' && it && it.updatedAt == null) it.updatedAt = firestoreSavedAt;
        });
      });
      applyTombstones(); // LWW: tombstone wins only if newer than item's updatedAt
      rememberPantryCloud(data.pantry || [], data.deletions, data.version, data);
      markInitialized(); // the account's cloud doc exists → not first run, never auto-seed samples

      // Photos: legacy data may have them inline in this doc; new photos live in
      // the photos subcollection. Cache both, attach to recipes, and migrate any
      // legacy inline photos out so the main doc shrinks below the 1 MiB limit.
      const inlinePhotoIds = [];
      AppState.recipes.forEach(function(r) {
        if (r.photo && typeof r.photo === 'string') {
          recipePhotoCache[String(r.id)] = r.photo;
          inlinePhotoIds.push(String(r.id));
        }
      });
      // Keep photo IO outside sign-in reconciliation: waiting here leaves the pantry cache
      // unwritable while the device's offline edits have not yet been merged (Option A).
      loadPhotoDocsIntoCache().then(function(foundPhotoDocs) {
        if (!AppState.currentUser || AppState.currentUser.uid !== readingUserId) return;
        inlinePhotoIds.forEach(function(id) {
          if (!foundPhotoDocs[id]) savePhotoDoc(id, recipePhotoCache[id]); // production migration policy
        });
        attachPhotosFromCache();
        const migratedAnyPhoto = inlinePhotoIds.some(function(id) { return !foundPhotoDocs[id]; });
        if (didPatch || migratedAnyPhoto) setTimeout(saveToFirestore, 800);
      }).catch(function(error) { reportError(error, 'loadPhotoDocsIntoCache'); });

      console.log('Data loaded from Firestore');
      return 'loaded';
    }
    rememberPantryCloud([]);
    return 'empty'; // signed in, but no data saved to the cloud yet
  } catch (error) {
    console.error('Error loading from Firestore:', error);
    reportError(error, 'loadFromFirestore');
    showErrorMessage(error.pantrySyncConflict ? error.message : 'Failed to load cloud data. Using local data.');
    if (error.pantrySyncConflict) return 'conflict';
  }
  return 'error';
}

async function initializeUserData() {
  // New account: deliberately seed the cloud from this device's local data. The cloud doc
  // doesn't exist yet, so there's nothing to overwrite — allow the write.
  AppState.cloudReady = true;
  await saveToFirestore();
  loadUserData();
}

// Sign-in merge of this device's cached household into memory (D-106): non-pantry collections
// union last-write-wins, append-only logs merge, deletions merge with pantry/cooked meals kept as
// already reconciled. Sign-in merges once before device writes are enabled.
function mergeCachedHouseholdEdits(local) {
  var UKEYS = ['recipes', 'pantry', 'customIngredients', 'customHacks', 'flavors', 'preparedFlavors', 'cookedMeals', 'userIngredients', 'groceryList'];
  var before = 0;
  var localNow = new Date().toISOString();
  var mergeStats = { localWins: 0 };
  // Shop rows: three-way against the baseline saved with this same cached list, same account only.
  var shopBase = local.cloudBaseline && AppState.currentUser && local.cloudBaseline.uid === AppState.currentUser.uid
    && Array.isArray(local.groceryList) ? local.cloudBaseline.groceryList : null;
  var shopChanged = false;
  UKEYS.forEach(function (key) {
    before += (AppState[key] || []).length;
    // Union local into the cloud copy with last-write-wins on a duplicate id, so a
    // fresh local edit made offline / signed out (newer updatedAt) survives sign-in
    // instead of being overwritten by the older cloud copy. Do this BEFORE the stamp
    // below, so the synthetic localNow can't fake an edit and win the union.
    if (key === 'groceryList' && Array.isArray(shopBase)) {
      var cloudShop = AppState.groceryList || [];
      AppState.groceryList = mergeShopRows(cloudShop, local.groceryList,
        shopSeenRows(cloudShop, shopBase, local.cloudBaseline.shopSent));
      shopChanged = !sameShopRows(cloudShop, AppState.groceryList);
    } else if (key !== 'pantry' && key !== 'cookedMeals') {
      AppState[key] = unionByIdLWW(AppState[key] || [], local[key] || [], mergeStats);
    }
    // Stamp any still-untimestamped survivors (legacy local-only items) so LWW can
    // compare them against tombstones. Firestore items already carry updatedAt from
    // the firestoreSavedAt patch in loadFromFirestore(); the union keeps those.
    (AppState[key] || []).forEach(function(it) { if (key !== 'cookedMeals' && it && it.updatedAt == null) it.updatedAt = localNow; });
  });
  patchMissingNutrition(AppState.recipes);
  normalizeCookedMeals(AppState.cookedMeals); // portions may arrive from the other device
  AppState.flavors = normalizeFlavors(AppState.flavors); // flavors may arrive from the other device
  AppState.preparedFlavors = normalizePreparedFlavors(AppState.preparedFlavors); // prepared stock may arrive from the other device
  if (local.weeklyPlan) mergeWeeklyPlan(local.weeklyPlan); // fill empty slots only — never wipe a planned meal
  if (local.plannedBatches) mergePlannedBatches(local.plannedBatches); // add missing ids only — never wipe a planned batch
  AppState.ingredientPrices = Object.assign({}, local.ingredientPrices || {}, AppState.ingredientPrices);
  AppState.myStores = unionStrings(AppState.myStores || [], local.myStores || []);
  AppState.customStores = unionStrings(AppState.customStores || [], local.customStores || []);
  // mealConsumptions is NOT a UKEYS/LWW field: it is an append-only immutable fact log,
  // not an editable record, so it gets the canonical id+content merge instead — never
  // dropped by sign-in reconciliation the way an omitted key previously would be.
  var consumptionsChanged = reconcileMealConsumptions(local.mealConsumptions || []);
  var consumptionConflictsChanged = reconcileMealConsumptionConflicts(local.mealConsumptionConflicts || []);
  var localDeletions = normalizeDeletions(local.deletions);
  localDeletions.cookedMeals = AppState.deletions.cookedMeals;
  localDeletions.pantry = AppState.deletions.pantry; // pantry already reconciled against its read baseline
  mergeDeletions(localDeletions); // LWW in applyTombstones() means stale tombstones lose to newer items
  applyTombstones(); // LWW: tombstone wins only if newer than item's updatedAt (D-020)
  var after = 0;
  UKEYS.forEach(function (key) { after += (AppState[key] || []).length; });
  return { before: before, after: after, localWins: mergeStats.localWins, shopChanged: shopChanged,
    consumptionsChanged: consumptionsChanged, consumptionConflictsChanged: consumptionConflictsChanged };
}
// D-106: the account whose sign-in (read + merge of this device's cache) has not finished. A
// realtime snapshot arriving meanwhile is held (deferredSignInSnapshot) and delivered after it: the
// sign-in path alone reconciles the cache, so no snapshot replaces cached offline edits first.
var signInMergePending = null;
var deferredSignInSnapshot = null; // { uid, version, doc, deliver }
var signInSnapshotWaiter = null;   // { uid, resolve }: the sign-in read races the first snapshot
// D-106: set while the sign-in loader has replaced household state with the cloud copy but has not yet
// merged this device's cache back (it awaits photos in between). Device writes and deletion recording
// wait for that merge, so neither drops nor tombstones the cached offline edits.
var signInStateReplaced = null;
var householdSnapshotReceiver = null; // { uid, receive }: the active realtime handler
// providedDoc: a realtime snapshot used as the sign-in read (the read failed, or the snapshot won).
async function loadUserData(providedDoc) {
  const loadingUserId = AppState.currentUser && AppState.currentUser.uid;
  recordLocalDeletions(); // capture pending removals before any cloud/cache reconciliation
  signInMergePending = loadingUserId;
  try { return await loadUserDataMerge(loadingUserId, providedDoc); }
  finally {
    if (signInMergePending === loadingUserId) signInMergePending = null;
    var held = deferredSignInSnapshot;
    if (held && held.uid === loadingUserId) { // only this sign-in's held snapshot
      deferredSignInSnapshot = null;
      if (AppState.currentUser && AppState.currentUser.uid === loadingUserId) held.deliver();
    }
  }
}
// A realtime snapshot's device write. A refused write shows the device as unsynced.
function saveSnapshotLocally() {
  var saved = saveToLocalStorage();
  AppState.lastLocalSaveSucceeded = saved;
  if (!saved) { AppState.syncStatus = 'local'; updateSyncIndicator(); }
  return saved;
}
async function loadUserDataMerge(loadingUserId, providedDoc) {
  AppState.isOnline = navigator.onLine; // refresh the (iOS-flaky) flag — it's only read once at startup
  // Try to load from Firestore first, fallback to local storage
  let status;
  try { status = await loadFromFirestore(true, providedDoc); }
  finally { if (signInStateReplaced === loadingUserId) signInStateReplaced = null; } // the merge follows synchronously
  if ((AppState.currentUser && AppState.currentUser.uid) !== loadingUserId) return;
  // One final acceptance gate covers loaded/empty/error/conflict, including
  // an unavailable SDK and edits during the loader's later photo await.
  try { reconcilePantryCache(); } catch (error) {
    reportError(error, 'loadUserData pantry acceptance');
    showErrorMessage(error.pantrySyncConflict ? error.message : 'Failed to reconcile saved pantry. Local copies retained.');
    AppState.syncStatus = 'local'; updateSyncIndicator();
    status = 'conflict';
  }
  // We now know the cloud baseline (its data, or that it's confirmed-empty) → writes are safe.
  // On 'error' (offline / read failed) we deliberately leave cloudReady false so a later save
  // can't overwrite the cloud doc we were never able to read.
  if (status === 'loaded' || status === 'empty') AppState.cloudReady = true;
  if (status !== 'loaded') {
    if (status !== 'conflict') {
      // Keep the reconciled pantry while applying the existing fallback for
      // other collections. The durable cache need not contain late memory edits.
      var pendingPantry = AppState.pantry;
      var pendingReady = { rows: AppState.cookedMeals, deletions: normalizeDeletions(AppState.deletions).cookedMeals };
      var pendingPantryDeletions = normalizeDeletions(AppState.deletions).pantry;
      loadFromLocalStorage();
      if (status === 'empty') shopCloudBaseline = null; // no cloud rows, so nothing can count as removed
      AppState.pantry = pendingPantry;
      ensureDeletions().pantry = pendingPantryDeletions;
      acceptReady(pendingReady);
    }
    // First sign-in on an account that has no cloud data yet → push this
    // device's local data up so it reaches your other devices. Only on a
    // confirmed-empty doc (not a transient error) to avoid overwriting good data.
    if (status === 'empty') saveData(); // persist accepted late pantry edits locally before the asynchronous initial cloud seed
  } else {
    var reconciledSave = false;
    var readyNeedsSync = !pantrySyncEqual(AppState.cookedMeals, readyBaseline().cookedMeals || []) ||
      !pantrySyncEqual(normalizeDeletions(AppState.deletions).cookedMeals, normalizeDeletions(readyBaseline().deletions).cookedMeals);
    var pantryNeedsSync = !pantrySyncEqual(AppState.pantry, pantryReadBaseline()) ||
      !pantrySyncEqual(normalizeDeletions(AppState.deletions).pantry, pantryReadDeletions());
    // Firestore loaded. UNION this device's local data into the cloud copy so signing in can
    // never SHADOW or lose data you built on this device (e.g. items added while signed out, or
    // before the account's cloud doc existed). Mirrors the Import merge: union list fields by id
    // (last-write-wins on a true duplicate — see unionByIdLWW), fill empty plan slots only —
    // non-destructive. The merged
    // superset is then pushed back up, so a near-empty session adopts the cloud instead of
    // overwriting it, and a data-rich device gets its items into the account.
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const local = JSON.parse(raw) || {};
        const cloudDelN = tombstoneCount(AppState.deletions);
        var merged = mergeCachedHouseholdEdits(local);
        if (readyNeedsSync || pantryNeedsSync || merged.after !== merged.before || merged.localWins > 0 || merged.shopChanged || tombstoneCount(AppState.deletions) !== cloudDelN || merged.consumptionsChanged || merged.consumptionConflictsChanged) {
          console.log('loadUserData: reconciled local data/tombstones — syncing the merged set up');
          reconciledSave = true;
          saveData(); // persist the reconciled superset to BOTH local + cloud so the account has everything
        }
      }
    } catch (e) {
      console.warn('loadUserData: local-merge on sign-in failed', e);
      reportError(e, 'loadUserData merge');
    }
    // D-106: a device copy parked on load is replaced in the cache now, with the new baseline.
    // Left in place, a later cloud change could make the stale cached copy look like an edit.
    if (parkedOnLoad && !reconciledSave) saveToLocalStorage();
  }

  ensureStarterRecipes(); // R2: seed samples only on a genuine first run — never over a deliberate empty
  seedPantryIfEmpty();    // first-time: pre-fill common staples to set stock on
  seedNewDefaultHacks();  // add default hacks introduced after this device first ran
  applyTombstones();      // honour tombstones on every path (loaded / empty / error)
  purgeOldTombstones();
  snapshotIdBaseline(); // baseline AFTER seeding — so any future delete (incl. of a staple) is detected

  // Update UI
  renderHouseholdViews();
  restorePrepModeSession();
  maybeNotifyAttention(); // app-open attention alert (opt-in; silent otherwise)
  loadProfile(); // load (or prompt for) the community display name
}

// ── Community profile / username ─────────────────────────────────────────────
// Public identity for the shared feed. Stored at /profiles/{uid} so other users
// can see a display name instead of an email.
async function loadProfile() {
  if (!AppState.currentUser || !AppState.isOnline || !window.firebase) return;
  const isCurrentSession = bindHouseholdSession();
  try {
    var ref = window.firebase.doc(window.firebase.db, 'profiles', AppState.currentUser.uid);
    var snap = await window.firebase.getDoc(ref);
    if (!isCurrentSession()) return;
    if (snap.exists() && snap.data().displayName) {
      AppState.profile = { displayName: snap.data().displayName };
    } else {
      AppState.profile = null;
    }
  } catch (e) {
    // /profiles powers the dormant community feed and its rules aren't provisioned,
    // so permission-denied here is expected — stay quiet; still log anything else.
    if (!e || e.code !== 'permission-denied') console.error('Profile load failed:', e);
  }
}

async function saveUsername() {
  var input = document.getElementById('username-input');
  var name = (input ? input.value : '').trim();
  if (name.length < 2) { showErrorMessage('Please enter a name of at least 2 characters.'); return; }
  if (name.length > 30) name = name.slice(0, 30);
  name = name.replace(/[<>]/g, ''); // keep it safe for the public feed
  try {
    var ref = window.firebase.doc(window.firebase.db, 'profiles', AppState.currentUser.uid);
    await window.firebase.setDoc(ref, { displayName: name, updatedAt: new Date().toISOString() }, { merge: true });
    AppState.profile = { displayName: name };
    closeUsernameModal();
    showSuccessMessage('You\'re set up as "' + name + '" 🎉');
  } catch (e) {
    console.error('Username save failed:', e);
    showErrorMessage('Could not save your name: ' + e.message);
  }
}

function openUsernameModal() {
  if (!AppState.currentUser) { showErrorMessage('Sign in first to set a display name.'); return; }
  var input = document.getElementById('username-input');
  if (input) input.value = (AppState.profile && AppState.profile.displayName) || '';
  var modal = document.getElementById('username-modal');
  if (modal) modal.classList.remove('hidden');
  setTimeout(function () { if (input) input.focus(); }, 50);
}

function closeUsernameModal() {
  var modal = document.getElementById('username-modal');
  if (modal) modal.classList.add('hidden');
}

// Returns the user's display name, or prompts them to pick one. Used before
// posting to the community feed so we never share as a raw email.
// Enhanced save function that saves to both local storage and Firestore
function saveData() {
  recordLocalDeletions(); // persist deletion intent even offline or before the first cloud read
  var localSaved = saveToLocalStorage();
  AppState.lastLocalSaveSucceeded = localSaved;
  if (!localSaved) {
    AppState.syncStatus = 'local'; updateSyncIndicator();
    return Promise.resolve(false);
  }
  const p = saveToFirestore(); // async — callers that need cloud durability can await the returned Promise
  updateFreshnessBadges();
  return Promise.resolve(p).catch(function(error) {
    console.error('Unexpected cloud save failure:', error);
    AppState.syncStatus = 'local'; updateSyncIndicator();
    return false;
  });
}

// Setup real-time listeners
function setupRealtimeListeners() {
  if (!AppState.currentUser || !AppState.isOnline) return;
  const listeningUserId = AppState.currentUser.uid;
  
  const userDocRef = window.firebase.doc(window.firebase.db, 'users', AppState.currentUser.uid);
  
  function receiveHouseholdSnapshot(doc) {
    var cachedSnapshot = !!(doc.metadata && doc.metadata.fromCache);
    if (doc.exists() && AppState.currentUser && AppState.currentUser.uid === listeningUserId &&
        !AppState.cloudReady && signInMergePending !== listeningUserId) {
      if (cachedSnapshot) return; // the SDK's local copy is not a server read: wait for the server
      // No sign-in has merged this device's cache with the cloud yet (its read failed): this
      // snapshot is the read. Run the sign-in path with it, never a replacing realtime update.
      loadUserData(doc);
      return;
    }
    if (doc.exists() && AppState.currentUser && AppState.currentUser.uid === listeningUserId &&
        signInMergePending === listeningUserId) {
      if (!cachedSnapshot && signInSnapshotWaiter && signInSnapshotWaiter.uid === listeningUserId) {
        signInSnapshotWaiter.resolve({ doc: doc }); // this snapshot is the sign-in read
        return;
      }
      // Sign-in is merging: hold the newest snapshot until it has finished.
      var heldVersion = (doc.data() || {}).version || 0;
      if (!deferredSignInSnapshot || deferredSignInSnapshot.uid !== listeningUserId || heldVersion >= deferredSignInSnapshot.version) {
        deferredSignInSnapshot = { uid: listeningUserId, version: heldVersion, doc: doc,
          deliver: function() { receiveHouseholdSnapshot(doc); } };
      }
      return;
    }
    if (doc.exists() && AppState.currentUser && AppState.currentUser.uid === listeningUserId) {
      const data = effectiveCloudData(doc.data());
      var remoteVersion = data.version || 0;
      const pending = inFlightHouseholdSaves.get(listeningUserId);
      if (pending) {
        // A confirmed echo can arrive before runTransaction() resolves. Let the commit
        // replay late local edits first, then process the newest parked snapshot.
        if (!pending.snapshot || remoteVersion >= pending.snapshot.version) {
          pending.snapshot = { version: remoteVersion, deliver: () => receiveHouseholdSnapshot(doc) };
        }
        return;
      }
      AppState.cloudReady = true; // we've observed this account's cloud doc → writes are safe
      // Apply only when the cloud VERSION advanced — i.e. a real change from
      // another device/tab. Our own writes bump dataVersion before the echo
      // arrives, so they're skipped. (Comparing recipe contents was unreliable
      // because local recipes are normalized/photo-attached and would look
      // "different" forever, causing constant re-syncs.)
      if (remoteVersion === AppState.dataVersion) {
        try {
          recordLocalDeletions();
          // Same version: the own-write echo, or a writer that does not bump the version.
          // Unchanged content is skipped without a device write or a re-render (P2).
          const baseline = lastCloudHousehold?.uid === listeningUserId ? lastCloudHousehold.data : null;
          if (baseline && householdSignature(data) === lastCloudHousehold.signature &&
              pantrySyncEqual(readySyncData(AppState), readyBaseline())) return;
          // Every merge that can refuse runs before any state changes.
          var equalReady = mergeReadyCopies(data, AppState, readyBaseline());
          var equalPantryDeletions = mergePantryDeletions(normalizeDeletions(data.deletions).pantry,
            normalizeDeletions(AppState.deletions).pantry, pantryReadDeletions());
          var equalPark = pantryConflictParker();
          var equalPantry = mergePantryCopies(data.pantry || [], AppState.pantry || [], pantryReadBaseline(),
            equalPantryDeletions, undefined, undefined, undefined, equalPark.take,
            unseenPantryDeletions(normalizeDeletions(data.deletions).pantry, pantryReadDeletions()));
          equalPark.commit(data); // backup + parked copies before any state changes; a refused store keeps every copy
          const shownBefore = householdSignature(buildFirestorePayload());
          if (baseline) {
            reconcileCommittedFields(data, baseline);
            const incoming = normalizeDeletions(data.deletions);
            const before = normalizeDeletions(baseline.deletions);
            TOMBSTONE_KEYS.filter(key => key !== 'pantry' && key !== 'cookedMeals').forEach(key => {
              ensureDeletions()[key] = mergePantryDeletions(incoming[key], ensureDeletions()[key], before[key]);
            });
          }
          // Same-version stock changes (G5): previously only ready food was applied,
          // leaving a lot that expired elsewhere shown as "expiring soon".
          ensureDeletions().pantry = equalPantryDeletions;
          AppState.pantry = equalPantry;
          acceptReady(equalReady);
          reconcileMealConsumptions(data.mealConsumptions || [], true);
          reconcileMealConsumptionConflicts(data.mealConsumptionConflicts || []);
          applyTombstones();
          if (baseline) {
            rememberPantryCloud(data.pantry || [], data.deletions, remoteVersion, data);
          } else {
            pantryCloudBaseline = { uid: listeningUserId, rows: pantrySyncCopy(data.pantry || []),
              deletions: pantrySyncCopy(normalizeDeletions(data.deletions).pantry), version: remoteVersion,
              confirmedVersion: remoteVersion };
            readyCloudBaseline = { uid: listeningUserId, data: readySyncData(data) };
            cloudAcceptSerial++;
          }
          if (householdSignature(buildFirestorePayload()) === shownBefore) return;
          snapshotIdBaseline();
          saveSnapshotLocally();
          renderHouseholdViews();
        } catch (error) {
          reportError(error, 'realtime same-version sync');
          if (error.pantrySyncConflict && !error.parkFailed) {
            refreshUneditedPantry({ data, version: remoteVersion, baseline: pantryReadBaseline() });
          }
          showErrorMessage(error.message);
          AppState.syncStatus = 'local'; updateSyncIndicator();
        }
        return;
      }
      if (remoteVersion > AppState.dataVersion) {
        var mergedPantry, pantryDeletions, ready;
        try {
          recordLocalDeletions();
          ready = mergeReadyCopies(data, AppState, readyBaseline());
          pantryDeletions = mergePantryDeletions(normalizeDeletions(data.deletions).pantry,
            normalizeDeletions(AppState.deletions).pantry, pantryReadDeletions());
          var newerPark = pantryConflictParker();
          mergedPantry = mergePantryCopies(data.pantry || [], AppState.pantry || [], pantryReadBaseline(), pantryDeletions,
            undefined, undefined, undefined, newerPark.take,
            unseenPantryDeletions(normalizeDeletions(data.deletions).pantry, pantryReadDeletions()));
          newerPark.commit(data); // backup + parked copies before any state changes; a refused store keeps every copy
        } catch (error) {
          reportError(error, 'realtime pantry sync');
          if (error.pantrySyncConflict && !error.parkFailed) {
            refreshUneditedPantry({ data, version: remoteVersion, baseline: pantryReadBaseline() });
          }
          showErrorMessage(error.message);
          AppState.syncStatus = 'local'; updateSyncIndicator();
          return; // no part of a conflicting snapshot replaces pending local state
        }
        AppState.dataVersion = remoteVersion;
        AppState.recipes = data.recipes || [];
        patchMissingNutrition(AppState.recipes);
        attachPhotosFromCache();
        // Pull any photos added on another device, then re-render.
        loadPhotoDocsIntoCache().then(function() {
          if (AppState.currentUser?.uid !== listeningUserId) return;
          attachPhotosFromCache();
          if (document.getElementById('recipes').classList.contains('active')) renderRecipes();
        });
        AppState.weeklyPlan = data.weeklyPlan || AppState.weeklyPlan;
        // Merged, not replaced: rows added or removed here and not yet synced are kept.
        AppState.groceryList = shopBaselineRows()
          ? mergeShopRows(data.groceryList || [], AppState.groceryList,
            shopSeenRows(data.groceryList || [], shopBaselineRows(), shopCloudBaseline.sent))
          : unionById(data.groceryList || [], AppState.groceryList);
        AppState.nutritionGoals = data.nutritionGoals || AppState.nutritionGoals;
        AppState.customIngredients = data.customIngredients || [];
        AppState.customHacks = data.customHacks || [];
        AppState.flavors = normalizeFlavors(data.flavors || []);
        AppState.preparedFlavors = normalizePreparedFlavors(data.preparedFlavors || []);
        AppState.pantry = mergedPantry;
        AppState.userIngredients = data.userIngredients || [];
        AppState.ingredientPrices = data.ingredientPrices || {};
        AppState.myStores = data.myStores || [];
        AppState.customStores = data.customStores || [];
        AppState.cookedMeals = normalizeCookedMeals(ready.rows);
        // A realtime snapshot must never wholesale-replace consumption history — an
        // unrelated remote write (or a stale/reordered snapshot) could otherwise erase local
        // facts this device recorded (e.g. offline) that haven't reached the cloud yet.
        // Merged (not replaced) — see reconcileMealConsumptions().
        reconcileMealConsumptions(data.mealConsumptions || [], true);
        reconcileMealConsumptionConflicts(data.mealConsumptionConflicts || []);
        AppState.cookHistory = data.cookHistory || [];
        AppState.recentRecipes = data.recentRecipes || [];
        AppState.prepModeSession = data.prepModeSession || null;
        mergeDeletions(data.deletions); // retain pending local deletions as well
        AppState.deletions.pantry = pantryDeletions;
        AppState.deletions.cookedMeals = ready.deletions;
        applyTombstones();                          // ...so a delete made on another device lands here too
        rememberPantryCloud(data.pantry || [], data.deletions, remoteVersion, data);
        AppState.inventoryVerifiedAt = data.inventoryVerifiedAt || AppState.inventoryVerifiedAt;
        // Whole-field like weeklyPlan: the remote doc's plan is the plan — but only when the
        // remote doc HAS the key. A save from an older app version (no plannedBatches in its
        // payload) must not read as "the user cleared the plan". A real clear arrives as [].
        if (Array.isArray(data.plannedBatches)) AppState.plannedBatches = normalizePlannedBatches(data.plannedBatches);
        snapshotIdBaseline();
        saveSnapshotLocally(); // retain the reconciled pantry and pending edits across reload

        // Update UI
        renderHouseholdViews();
        // Silent — the ✓ Synced badge already conveys sync status.
      }
    }
  }
  householdSnapshotReceiver = { uid: listeningUserId, receive: receiveHouseholdSnapshot };
  window.firebase.onSnapshot(userDocRef, receiveHouseholdSnapshot);
}

// Global functions for authentication
window.openLoginModal = openLoginModal;
window.closeLoginModal = closeLoginModal;
window.openSignupModal = openSignupModal;
window.closeSignupModal = closeSignupModal;
window.signOut = signOut;

// Account Deletion Functions
function openDeleteAccountModal() {
  document.getElementById('delete-account-modal').classList.remove('hidden');
  
  // Enable/disable delete button based on confirmation text
  const confirmationInput = document.getElementById('delete-confirmation');
  const deleteBtn = document.getElementById('delete-account-btn');
  
  confirmationInput.addEventListener('input', () => {
    deleteBtn.disabled = confirmationInput.value !== 'DELETE';
  });
}

function closeDeleteAccountModal() {
  document.getElementById('delete-account-modal').classList.add('hidden');
  document.getElementById('delete-confirmation').value = '';
  document.getElementById('delete-account-btn').disabled = true;
}

async function deleteAccount() {
  const confirmation = document.getElementById('delete-confirmation').value;
  if (confirmation !== 'DELETE') {
    showErrorMessage('Please type "DELETE" to confirm');
    return;
  }
  
  // Bind every step to the account that opened the deletion. If the account changes
  // while a step is pending, stop before touching the next account's data.
  const user = AppState.currentUser;
  if (!user) return;
  const isCurrentSession = bindHouseholdSession();
  try {
    // Delete user data from Firestore
    const userDocRef = window.firebase.doc(window.firebase.db, 'users', user.uid);
    await window.firebase.deleteDoc(userDocRef);
    if (!isCurrentSession()) return;
    
    // Delete family invitations
    const invitationsRef = window.firebase.collection(window.firebase.db, 'familyInvitations');
    const q = window.firebase.query(invitationsRef, 
      window.firebase.where('familyGroupId', '==', user.uid));
    const querySnapshot = await window.firebase.getDocs(q);
    if (!isCurrentSession()) return;
    
    const deletePromises = querySnapshot.docs.map(doc => 
      window.firebase.deleteDoc(doc.ref)
    );
    await Promise.all(deletePromises);
    if (!isCurrentSession()) return;
    
    // Delete user's shared recipes
    const sharedRecipesRef = window.firebase.collection(window.firebase.db, 'sharedRecipes');
    const sharedQ = window.firebase.query(sharedRecipesRef, 
      window.firebase.where('sharedBy', '==', user.email));
    const sharedQuerySnapshot = await window.firebase.getDocs(sharedQ);
    if (!isCurrentSession()) return;
    
    const deleteSharedPromises = sharedQuerySnapshot.docs.map(doc => 
      window.firebase.deleteDoc(doc.ref)
    );
    await Promise.all(deleteSharedPromises);
    if (!isCurrentSession()) return;
    
    // Delete the user account
    await user.delete();
    // Firebase may report the sign-out before or after delete() resolves. Start the
    // signed-out session here so the clear-data prompt below survives that callback.
    beginAuthSession(null);
    
    showSuccessMessage('Account deleted successfully');
    closeDeleteAccountModal();
    
    // Clear local data and redirect to sign in
    AppState.currentUser = null;
    updateAuthUI();
    clearLocalStorage();
    renderRecipes();
    renderWeeklyPlanner();
    renderStorageGuide();
    renderCookingHacks();
    
  } catch (error) {
    console.error('Error deleting account:', error);
    showErrorMessage('Failed to delete account: ' + error.message);
  }
}

// Setup authentication form handlers
function setupAuthFormHandlers() {
  // Login form
  document.getElementById('login-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const email = document.getElementById('login-email').value;
    const password = document.getElementById('login-password').value;
    await signIn(email, password);
  });
  
  // Signup form
  document.getElementById('signup-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const email = document.getElementById('signup-email').value;
    const password = document.getElementById('signup-password').value;
    const confirmPassword = document.getElementById('signup-confirm-password').value;
    
    if (password !== confirmPassword) {
      showErrorMessage('Passwords do not match');
      return;
    }
    
    await signUp(email, password);
  });
}

// Setup online/offline listeners
function setupOnlineOfflineListeners() {
  window.addEventListener('online', () => {
    AppState.isOnline = true;
    showSuccessMessage('Back online! Syncing data...');
    updateSyncIndicator();
    if (AppState.currentUser) {
      // If the initial load raced a flaky connection and we never read the cloud,
      // LOAD it now instead of pushing — pushing first would overwrite the cloud.
      if (AppState.cloudReady) saveToFirestore(); else loadUserData();
      setupRealtimeListeners();
    }
  });

  window.addEventListener('offline', () => {
    AppState.isOnline = false;
    showErrorMessage('You are offline. Changes will be saved locally.');
    updateSyncIndicator();
  });
}

// Mobile Enhancement Functions
function setupMobileEnhancements() {
  // The planner creates or replaces its slots on render, including first entry.
  const planner = document.getElementById('meal-planner');
  planner.addEventListener('touchstart', event => {
    event.target.closest('.meal-slot')?.classList.add('touch-active');
  }, { passive: true });
  planner.addEventListener('touchend', event => {
    const slot = event.target.closest('.meal-slot');
    if (slot) setTimeout(() => slot.classList.remove('touch-active'), 150);
  }, { passive: true });
  planner.addEventListener('touchcancel', event => {
    event.target.closest('.meal-slot')?.classList.remove('touch-active');
  }, { passive: true });
  planner.addEventListener('click', event => {
    if (event.target.closest('.meal-slot')) addHapticFeedback();
  });
  
  // Add haptic feedback for supported devices
  function addHapticFeedback() {
    if ('vibrate' in navigator) {
      navigator.vibrate(50);
    }
  }
  
  // Add haptic feedback to important actions
  const importantButtons = document.querySelectorAll('.btn--primary, .grocery-checkbox');
  importantButtons.forEach(button => {
    button.addEventListener('click', addHapticFeedback);
  });
  
  // Improve scroll behavior for mobile
  document.body.style.webkitOverflowScrolling = 'touch';

  // No custom pull-to-refresh. One used to live here: any touch that started while
  // window.scrollY === 0 and moved 100px down called location.reload(). The window's
  // scroll position says nothing about what the finger is scrolling (a modal's list,
  // Prep Mode), so ordinary scrolling reloaded the app and threw away unsaved input.
  // Sync already refreshes data live; see tests/scroll-no-reload.spec.js.
}

// Initialize mobile enhancements when DOM is loaded
document.addEventListener('DOMContentLoaded', function() {
  // Check if device is mobile
  const isMobile = /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(navigator.userAgent);
  
  if (isMobile) {
    setupMobileEnhancements();
    document.body.classList.add('mobile-device');
  }
});

// Recipe Photo Management
let currentRecipePhoto = null;

// Photos are NOT stored in the main user document (that would blow Firestore's
// 1 MiB doc limit and break ALL of a user's data). Instead each recipe's photo
// lives in its own doc at users/{uid}/photos/{recipeId}. This cache holds the
// data URLs in memory so rendering/editing code can keep using recipe.photo.
var recipePhotoCache = {}; // { recipeIdString: dataUrl }

// Shrink an image (max dimension + JPEG quality) so each photo doc stays well
// under 1 MiB and storage/bandwidth stay small. Resolves to a data URL.
function compressImage(dataUrl, maxDim, quality) {
  return new Promise(function(resolve) {
    var img = new Image();
    img.onload = function() {
      var w = img.width, h = img.height;
      if (w > maxDim || h > maxDim) {
        if (w >= h) { h = Math.round(h * maxDim / w); w = maxDim; }
        else { w = Math.round(w * maxDim / h); h = maxDim; }
      }
      var canvas = document.createElement('canvas');
      canvas.width = w; canvas.height = h;
      canvas.getContext('2d').drawImage(img, 0, 0, w, h);
      try { resolve(canvas.toDataURL('image/jpeg', quality)); }
      catch (e) { resolve(dataUrl); }
    };
    img.onerror = function() { resolve(dataUrl); };
    img.src = dataUrl;
  });
}

// Re-attach cached photos to AppState.recipes (after a load or a snapshot that
// replaced the recipes array with photo-less copies from the main doc).
function attachPhotosFromCache() {
  (AppState.recipes || []).forEach(function(r) {
    var k = String(r.id);
    if (recipePhotoCache[k]) r.photo = recipePhotoCache[k];
  });
}

// Seed the cache from any inline photos already on recipes (localStorage/legacy).
function cacheInlinePhotos() {
  (AppState.recipes || []).forEach(function(r) {
    if (r.photo && typeof r.photo === 'string') recipePhotoCache[String(r.id)] = r.photo;
  });
}

// Resolves true once the photo doc write is confirmed, false if it was not written.
function savePhotoDoc(recipeId, dataUrl) {
  recipePhotoCache[String(recipeId)] = dataUrl;
  if (!AppState.currentUser || !AppState.isOnline || !window.firebase) return Promise.resolve(false);
  var failed = function(e) { console.error('Photo save failed:', e); return false; };
  try {
    var ref = window.firebase.doc(window.firebase.db, 'users', AppState.currentUser.uid, 'photos', String(recipeId));
    return Promise.resolve(window.firebase.setDoc(ref, { data: dataUrl })).then(function() { return true; }, failed);
  } catch (e) { return Promise.resolve(failed(e)); }
}

// Import and restore supply recipes with inline photos, which the household doc strips, so
// their photo docs are written here. Resolves to the recipes not confirmed within 30 seconds
// (setDoc stays pending while the connection is down). No write before the cloud is read.
function uploadRecipePhotos(recipes) {
  var withPhoto = recipes.filter(function(r) { return r.photo && typeof r.photo === 'string'; });
  return Promise.all(withPhoto.map(function(r) {
    if (!AppState.cloudReady) return false;
    return new Promise(function(resolve) {
      var timer = setTimeout(function() { resolve(false); }, 30000);
      savePhotoDoc(r.id, r.photo).then(function(saved) { clearTimeout(timer); resolve(saved); });
    });
  })).then(function(results) {
    return withPhoto.filter(function(_r, i) { return !results[i]; });
  });
}

function photoUploadShortfall(count) {
  return count + ' recipe photo' + (count === 1 ? ' did' : 's did') + ' not upload, so other devices may not show ' +
    (count === 1 ? 'it' : 'them') + '.';
}

function deletePhotoDoc(recipeId) {
  delete recipePhotoCache[String(recipeId)];
  if (!AppState.currentUser || !AppState.isOnline || !window.firebase) return;
  try {
    var ref = window.firebase.doc(window.firebase.db, 'users', AppState.currentUser.uid, 'photos', String(recipeId));
    window.firebase.deleteDoc(ref).catch(function(e) { console.error('Photo delete failed:', e); });
  } catch (e) { console.error('Photo delete failed:', e); }
}

// Loads all of the user's photo docs into the cache. Returns a set of ids found.
async function loadPhotoDocsIntoCache() {
  var found = {};
  if (!AppState.currentUser || !AppState.isOnline || !window.firebase) return found;
  try {
    var snap = await window.firebase.getDocs(
      window.firebase.collection(window.firebase.db, 'users', AppState.currentUser.uid, 'photos')
    );
    snap.forEach(function(d) {
      var data = d.data();
      if (data && data.data) { recipePhotoCache[d.id] = data.data; found[d.id] = true; }
    });
  } catch (e) { console.error('Photo load failed:', e); }
  return found;
}

function handlePhotoUpload(event) {
  const file = event.target.files[0];
  if (!file) return;

  // Validate file type
  if (!file.type.startsWith('image/')) {
    showErrorMessage('Please select a valid image file.');
    return;
  }

  // Accept larger originals now — we compress before storing.
  if (file.size > 15 * 1024 * 1024) {
    showErrorMessage('Image file is too large. Please select an image smaller than 15MB.');
    return;
  }

  const reader = new FileReader();
  reader.onload = function(e) {
    // Compress to ~1000px / JPEG 0.7 so the stored photo stays well under 1 MiB.
    compressImage(e.target.result, 1000, 0.7).then(function(compressed) {
      currentRecipePhoto = compressed;
      showPhotoPreview(compressed);
    });
  };
  reader.readAsDataURL(file);
}

function showPhotoPreview(imageSrc) {
  const preview = document.getElementById('photo-preview');
  const previewImage = document.getElementById('preview-image');
  
  previewImage.src = imageSrc;
  preview.style.display = 'block';
}

function removePhoto() {
  currentRecipePhoto = null;
  document.getElementById('recipe-photo').value = '';
  document.getElementById('photo-preview').style.display = 'none';
}

function clearRecipeForm() {
  document.getElementById('recipe-form').reset();
  document.getElementById('ingredients-list').innerHTML = '';
  removePhoto();
  AppState.currentEditingRecipe = null;
}

// ── Grocery List — Print & Copy ───────────────────────────────────────────────

function getGroceryByCategory() {
  const categories = Object.create(null);
  AppState.groceryList.forEach(item => {
    if (!categories[item.category]) categories[item.category] = [];
    categories[item.category].push(item);
  });
  return categories;
}

function printGroceryList() {
  if (AppState.groceryList.length === 0) {
    showErrorMessage('Your grocery list is empty — generate it from the Weekly Planner first.');
    return;
  }

  const categories = getGroceryByCategory();
  const date = formatLocalDate(new Date(), 'en-PH', longExportDateOptions);

  const rows = Object.keys(categories).map(cat =>
    '<h3>' + escapeHtml(cat) + '</h3>' +
    categories[cat].map(item => {
      const amount = groceryQuantityText(item);
      return '<div class="gp-item"><span class="gp-box"></span><span>' +
        (amount ? escapeHtml(amount) + ' ' : '') + '<strong>' + escapeHtml(item.name) + '</strong></span></div>';
    }).join('')
  ).join('');

  // Print the MAIN window (reliable on mobile — iframe/popup printing is flaky on
  // iOS Safari). We drop a print-only area into the page; @media print hides
  // everything else and shows just this.
  let area = document.getElementById('grocery-print-area');
  if (!area) {
    area = document.createElement('div');
    area.id = 'grocery-print-area';
    document.body.appendChild(area);
  }
  area.innerHTML = '<h1>🛒 Grocery List</h1><p class="gp-date">' + date + '</p>' + rows;

  document.body.classList.add('printing-grocery');
  const cleanup = function () {
    document.body.classList.remove('printing-grocery');
    window.removeEventListener('afterprint', cleanup);
  };
  window.addEventListener('afterprint', cleanup);
  setTimeout(cleanup, 60000); // safety net if afterprint never fires
  setTimeout(function () { window.print(); }, 80);
}

function copyGroceryList() {
  if (AppState.groceryList.length === 0) {
    showErrorMessage('Your grocery list is empty — generate it from the Weekly Planner first.');
    return;
  }

  const categories = getGroceryByCategory();
  const date = formatLocalDate(new Date(), 'en-PH', fullDateOptions);

  const lines = [`🛒 Grocery List — ${date}`, ''];
  Object.keys(categories).forEach(cat => {
    lines.push(cat.toUpperCase());
    categories[cat].forEach(item => {
      lines.push(`• ${[groceryQuantityText(item), item.name].filter(Boolean).join(' ')}`);
    });
    lines.push('');
  });

  copyTextToClipboard(lines.join('\n'),
    () => showSuccessMessage('Grocery list copied! Paste it into WhatsApp or Notes.'),
    () => showErrorMessage('Could not copy — try selecting and copying the list manually.'));
}

// Clipboard with a fallback: navigator.clipboard isn't available in every mobile
// browser/context, so fall back to a hidden textarea + execCommand.
function copyTextToClipboard(text, onOk, onErr) {
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(text).then(onOk, () => fallbackCopyText(text, onOk, onErr));
  } else {
    fallbackCopyText(text, onOk, onErr);
  }
}

function fallbackCopyText(text, onOk, onErr) {
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.cssText = 'position:fixed;top:0;left:0;opacity:0;';
    document.body.appendChild(ta);
    ta.focus();
    ta.select();
    ta.setSelectionRange(0, text.length);
    const ok = document.execCommand('copy');
    document.body.removeChild(ta);
    ok ? onOk() : onErr();
  } catch (e) {
    onErr();
  }
}

// ── Cook Day / Prep Mode ──────────────────────────────────────────────────────

let prepCheckState = {};

function getPlannedRecipeUsage() {
  const recipeUsage = {};
  Object.values(AppState.weeklyPlan).forEach(day => {
    ['breakfast', 'lunch', 'dinner'].forEach(meal => {
      if (day[meal]) recipeUsage[day[meal]] = (recipeUsage[day[meal]] || 0) + 1;
    });
    (day.snacks || []).forEach(id => {
      recipeUsage[id] = (recipeUsage[id] || 0) + 1;
    });
  });
  // Unscheduled batches are prep work too.
  normalizePlannedBatches(AppState.plannedBatches).forEach(b => {
    recipeUsage[b.recipeId] = (recipeUsage[b.recipeId] || 0) + 1;
  });
  return recipeUsage;
}

function openPrepMode(session) {
  const restoring = session && session.active;
  const recipeUsage = restoring ? (session.recipeUsage || {}) : getPlannedRecipeUsage();
  const ids = Object.keys(recipeUsage);
  if (ids.length === 0) {
    if (!restoring) showErrorMessage('Nothing to prep yet — add a batch in Plan first.');
    return;
  }

  prepCheckState = {};
  const checked = restoring ? (session.checked || {}) : {};
  const recipes = ids.map(id => AppState.recipes.find(r => String(r.id) === String(id))).filter(Boolean);
  const validUsage = {};
  recipes.forEach(recipe => { validUsage[recipe.id] = recipeUsage[recipe.id]; });
  if (recipes.length === 0) {
    AppState.prepModeSession = null;
    saveData();
    return;
  }

  const cards = recipes.map(recipe => {
    const count = recipeUsage[recipe.id];
    const ingredients = recipe.baseIngredients || recipe.ingredients || [];
    const steps = parseInstructionSteps(recipe.instructions || '');

    const ingHTML = ingredients.map((ing, i) => {
      const key = `${recipe.id}-ing-${i}`;
      prepCheckState[key] = !!checked[key];
      const qty = ing.baseQuantity || ing.quantity || '';
      return `
        <label class="prep-check-row" onclick="togglePrepCheck('${escJAttr(key)}')"${prepCheckState[key] ? ' style="opacity:0.45"' : ''}>
          <input type="checkbox" id="chk-${escapeHtml(key)}" onchange="togglePrepCheck('${escJAttr(key)}')"${prepCheckState[key] ? ' checked' : ''}>
          <span>${escapeHtml(ing.name)}${qty ? ' — ' + escapeHtml(qty) + ' ' + escapeHtml(ing.unit || '') : ''}</span>
        </label>`;
    }).join('');

    const stepsHTML = steps.map((step, i) => {
      const key = `${recipe.id}-step-${i}`;
      prepCheckState[key] = !!checked[key];
      return `
        <label class="prep-check-row" onclick="togglePrepCheck('${escJAttr(key)}')"${prepCheckState[key] ? ' style="opacity:0.45"' : ''}>
          <input type="checkbox" id="chk-${escapeHtml(key)}" onchange="togglePrepCheck('${escJAttr(key)}')"${prepCheckState[key] ? ' checked' : ''}>
          <span>${escapeHtml(step)}</span>
        </label>`;
    }).join('');

    return `
      <div class="prep-recipe-card">
        <div class="prep-recipe-header">
          <strong>${escapeHtml(recipe.name)}</strong>
          <span class="prep-usage-badge">×${count} this week</span>
        </div>
        ${ingHTML ? `<p class="prep-section-label">Ingredients</p>${ingHTML}` : ''}
        ${stepsHTML ? `<p class="prep-section-label">Steps</p>${stepsHTML}` : ''}
      </div>`;
  }).join('');

  AppState.prepModeSession = { active: true, recipeUsage: validUsage, checked: Object.assign({}, prepCheckState) };
  saveData();
  document.getElementById('prep-mode-body').innerHTML = cards;
  updatePrepProgress();
  document.getElementById('prep-mode-modal').classList.remove('hidden');
}

function parseInstructionSteps(text) {
  if (!text) return [];
  // Split on newlines first
  let lines = text.split(/\n/).map(l => l.trim()).filter(Boolean);
  // If single long line with numbered steps inline, split on "1.", "2." etc.
  if (lines.length === 1 && /\d+\./.test(lines[0])) {
    lines = lines[0].split(/(?=\d+\.)/).map(l => l.trim()).filter(Boolean);
  }
  return lines
    .map(line => line.replace(/^\s*(?:step\s*)?\d+[\.)]\s*/i, '').trim())
    .filter(Boolean);
}

function togglePrepCheck(key) {
  prepCheckState[key] = !prepCheckState[key];
  if (AppState.prepModeSession) {
    AppState.prepModeSession.checked = Object.assign({}, prepCheckState);
    saveData();
  }
  const chk = document.getElementById('chk-' + key);
  if (chk) chk.checked = prepCheckState[key];
  const label = chk ? chk.closest('label') : null;
  if (label) label.style.opacity = prepCheckState[key] ? '0.45' : '1';
  updatePrepProgress();
}

function updatePrepProgress() {
  const keys = Object.keys(prepCheckState);
  const done = keys.filter(k => prepCheckState[k]).length;
  const pct = keys.length ? Math.round((done / keys.length) * 100) : 0;
  document.getElementById('prep-progress-bar').style.width = pct + '%';
  document.getElementById('prep-progress-label').textContent = `${done} / ${keys.length} done`;
}

function restorePrepModeSession() {
  if (AppState.prepModeSession && AppState.prepModeSession.active) {
    openPrepMode(AppState.prepModeSession);
  }
}

function closePrepMode() {
  document.getElementById('prep-mode-modal').classList.add('hidden');
  prepCheckState = {};
  AppState.prepModeSession = null;
  saveData();
}

// ── Planned batches: PLAN -> SHOP -> PREP -> FRIDGE ──────────────────────────
// A batch is "N servings of this recipe this week", with no day attached. Shopping
// reads it through generateGroceryList(); Prep turns it into a cookedMeals record
// through the existing _doMarkCooked() path (which also deducts raw ingredients) and
// only then does anything enter the Fridge. Buying never does.

function findRecipeById(id) {
  return AppState.recipes.find(function(r) { return String(r.id) === String(id); }) || null;
}

function defaultBatchServings(recipe) {
  var s = Number(recipe && recipe.baseServings) || Number(recipe && recipe.currentServings);
  return Number.isFinite(s) && s >= 1 ? Math.round(s) : null;
}

function afterPlannedBatchesChange() {
  generateGroceryList();
  saveData();
  renderPlannedBatches();
  renderDashboard();
}

function addPlannedBatch(recipeId) {
  var recipe = findRecipeById(recipeId);
  if (!recipe) { showErrorMessage('Recipe not found'); return null; }
  // Adding an already-planned recipe again would create a second row for the
  // same meal — clutter, not a distinct plan. Point at the existing one instead.
  var existing = normalizePlannedBatches(AppState.plannedBatches)
    .find(function(x) { return x.recipeId === String(recipe.id); });
  if (existing) {
    showSuccessMessage(recipe.name + ' is already planned this week — adjust servings below.');
    return existing.id;
  }
  var batch = normalizePlannedBatch({
    recipeId: String(recipe.id),
    servings: defaultBatchServings(recipe),
    addedAt: new Date().toISOString()
  });
  AppState.plannedBatches = normalizePlannedBatches(AppState.plannedBatches).concat([batch]);
  afterPlannedBatchesChange();
  showSuccessMessage('Added ' + recipe.name + (batch.servings ? ' — ' + batch.servings + ' servings' : '') + ' to this week.');
  return batch.id;
}
window.addPlannedBatch = addPlannedBatch;

function changePlannedBatchServings(batchId, delta) {
  var list = normalizePlannedBatches(AppState.plannedBatches);
  var b = list.find(function(x) { return x.id === String(batchId); });
  if (!b) return;
  var cur = b.servings || defaultBatchServings(findRecipeById(b.recipeId)) || 1;
  b.servings = Math.max(1, Math.min(99, cur + delta));
  AppState.plannedBatches = list;
  afterPlannedBatchesChange();
}
window.changePlannedBatchServings = changePlannedBatchServings;

function removePlannedBatch(batchId) {
  AppState.plannedBatches = normalizePlannedBatches(AppState.plannedBatches)
    .filter(function(x) { return x.id !== String(batchId); });
  afterPlannedBatchesChange();
}
window.removePlannedBatch = removePlannedBatch;

// The one PREP -> FRIDGE transition for a batch: creates the cooked batch with its
// servings as tracked portions, deducts raw ingredients, and leaves the plan.
function completePlannedBatchNow(batchId) {
  var list = normalizePlannedBatches(AppState.plannedBatches);
  var b = list.find(function(x) { return x.id === String(batchId); });
  if (!b) return false;
  var recipe = findRecipeById(b.recipeId);
  if (!recipe) { showErrorMessage('That recipe no longer exists.'); return false; }
  var base = Number(recipe.currentServings) || 1;
  var multiplier = b.servings ? b.servings / base : 1;
  _doMarkCooked(recipe, null, multiplier, b.servings);
  AppState.plannedBatches = list.filter(function(x) { return x.id !== b.id; });
  afterPlannedBatchesChange();
  return true;
}

function completePlannedBatch(batchId) {
  var b = normalizePlannedBatches(AppState.plannedBatches).find(function(x) { return x.id === String(batchId); });
  var recipe = b && findRecipeById(b.recipeId);
  if (!recipe) return;
  showConfirmDialog(
    'Move to Fridge?',
    '<p><strong>' + escapeHtml(recipe.name) + '</strong>' + (b.servings ? ' — ' + b.servings + ' servings' : '') +
      ' goes into your Fridge as ready food.</p><p>Its ingredients are deducted from what you have on hand.</p>',
    'Prepped — add to Fridge',
    'Cancel',
    function() { completePlannedBatchNow(batchId); }
  );
}
window.completePlannedBatch = completePlannedBatch;

// Low-effort discovery for planning. Ordering reuses the app's own effort signals
// (recipeEffortScore / recipeActiveMinutes) — nothing new is inferred. All recipes
// are discoverable by default; Low effort is an optional filter, never the default
// universe (see the Batch Picker modal below).
var batchSearchLowEffort = false;
// TASK-064: Favorites is a second optional filter, off by default, composing with Low
// effort by simple AND — reuses the existing recipe.favorite truth, no new state.
var batchSearchFavoritesOnly = false;

// favoritesOnly is appended after the original (query, lowEffort, limit) signature,
// not inserted before it, so existing positional callers (incl. tests) are unaffected.
function getBatchSearchResults(query, lowEffort, limit, favoritesOnly) {
  var q = String(query || '').trim().toLowerCase();
  return (AppState.recipes || []).filter(function(r) {
    if (q && String(r.name || '').toLowerCase().indexOf(q) < 0) return false;
    if (lowEffort && recipeEffortScore(r) > 2) return false;
    if (favoritesOnly && !r.favorite) return false;
    return true;
  }).sort(function(a, b) {
    return (recipeEffortScore(a) - recipeEffortScore(b)) ||
      ((recipeHasTag(a, 'batch-friendly') ? 0 : 1) - (recipeHasTag(b, 'batch-friendly') ? 0 : 1)) ||
      (recipeActiveMinutes(a) - recipeActiveMinutes(b)) ||
      String(a.name).localeCompare(String(b.name));
  }).slice(0, limit || 6);
}

// ── Batch Picker modal: the Plan tab's "+ Add meals" full recipe picker ──────
function openBatchPickerModal() {
  var m = document.getElementById('batch-picker-modal');
  if (!m) return;
  hydrateIcons();
  m.classList.remove('hidden');
  var input = document.getElementById('batch-picker-search');
  if (input) input.value = '';
  renderBatchPickerResults();
  if (input) input.focus();
}
window.openBatchPickerModal = openBatchPickerModal;

function closeBatchPickerModal() {
  var m = document.getElementById('batch-picker-modal');
  if (m) m.classList.add('hidden');
}
window.closeBatchPickerModal = closeBatchPickerModal;

function toggleBatchPickerLowEffort() {
  batchSearchLowEffort = !batchSearchLowEffort;
  renderBatchPickerResults();
}
window.toggleBatchPickerLowEffort = toggleBatchPickerLowEffort;

function toggleBatchPickerFavorites() {
  batchSearchFavoritesOnly = !batchSearchFavoritesOnly;
  renderBatchPickerResults();
}
window.toggleBatchPickerFavorites = toggleBatchPickerFavorites;

function renderBatchPickerResults() {
  var el = document.getElementById('batch-picker-results');
  if (!el) return;
  var chip = document.getElementById('batch-picker-low-effort-chip');
  if (chip) {
    chip.classList.toggle('active', batchSearchLowEffort);
    chip.setAttribute('aria-pressed', String(batchSearchLowEffort));
  }
  var favChip = document.getElementById('batch-picker-favorites-chip');
  if (favChip) {
    favChip.classList.toggle('active', batchSearchFavoritesOnly);
    favChip.setAttribute('aria-pressed', String(batchSearchFavoritesOnly));
  }
  var input = document.getElementById('batch-picker-search');
  var planned = {};
  normalizePlannedBatches(AppState.plannedBatches).forEach(function(b) { planned[b.recipeId] = true; });
  var results = getBatchSearchResults(input ? input.value : '', batchSearchLowEffort, 500, batchSearchFavoritesOnly);
  if (!results.length) {
    var hints = [];
    if (batchSearchLowEffort) hints.push('at low effort');
    if (batchSearchFavoritesOnly) hints.push('in favorites');
    el.innerHTML = '<div class="batch-empty">No matching recipes' + (hints.length ? ' ' + hints.join(' or ') + ' — clear a filter to see all' : '') + '.</div>';
    return;
  }
  el.innerHTML = results.map(function(r) {
    var meta = [];
    var eff = effortLabel(r);
    if (eff) meta.push(eff);
    var active = normalizeActiveTime(r.activeTime);
    if (active != null) meta.push(active + ' min hands-on');
    if (recipeHasTag(r, 'batch-friendly')) meta.push('batch-friendly');
    var s = defaultBatchServings(r);
    if (s) meta.push(s + ' servings');
    var alreadyPlanned = !!planned[String(r.id)];
    var addBtn = alreadyPlanned
      ? '<span class="batch-picker-added">Added ✓</span>'
      : '<button type="button" class="btn btn--secondary btn--sm batch-add-btn" onclick="addPlannedBatch(\'' + escJAttr(String(r.id)) + '\');renderBatchPickerResults()">+ Add</button>';
    // Title details, favorite, and +Add/Added are separate actions (TASK-064/TASK-074).
    var nameBtn = '<button type="button" class="batch-name batch-name-btn" onclick="openRecipeDetailsModal(\'' + escJAttr(String(r.id)) + '\')" aria-label="View ' + escapeHtml(r.name) + ' recipe details">' + escapeHtml(r.name) + '</button>';
    var favBtn = '<button type="button" class="recipe-fav-btn' + (r.favorite ? ' active' : '') + '" onclick="toggleFavorite(\'' + escJAttr(String(r.id)) + '\');renderBatchPickerResults()" title="' + (r.favorite ? 'Remove from favorites' : 'Add to favorites') + '" aria-label="' + (r.favorite ? 'Remove ' + escapeHtml(r.name) + ' from favorites' : 'Add ' + escapeHtml(r.name) + ' to favorites') + '">♥</button>';
    return '<div class="batch-result">' +
      '<div class="batch-info">' + nameBtn +
      (meta.length ? '<span class="batch-meta">' + escapeHtml(meta.join(' · ')) + '</span>' : '') + '</div>' +
      favBtn +
      addBtn +
      '</div>';
  }).join('');
}
window.renderBatchPickerResults = renderBatchPickerResults;

function plannedBatchRowHtml(b, mode) {
  var recipe = findRecipeById(b.recipeId);
  var name = recipe ? recipe.name : 'Unknown recipe (deleted)';
  var idArg = escJAttr(b.id);
  var servingsText = b.servings ? b.servings + ' servings' : 'servings not set';
  var controls;
  if (mode === 'prep') {
    controls = recipe
      ? '<button type="button" class="btn btn--primary btn--sm batch-done-btn" onclick="completePlannedBatch(\'' + idArg + '\')">Prepped → Fridge</button>'
      : '<button type="button" class="btn btn--ghost btn--sm" onclick="removePlannedBatch(\'' + idArg + '\')">Remove</button>';
  } else {
    controls = '<div class="batch-stepper">' +
      '<button type="button" class="batch-step-btn" aria-label="Fewer servings" onclick="changePlannedBatchServings(\'' + idArg + '\', -1)">−</button>' +
      '<span class="batch-servings">' + (b.servings || '—') + '</span>' +
      '<button type="button" class="batch-step-btn" aria-label="More servings" onclick="changePlannedBatchServings(\'' + idArg + '\', 1)">+</button>' +
      '</div>' +
      '<button type="button" class="batch-remove-btn" aria-label="Remove ' + escapeHtml(name) + '" onclick="removePlannedBatch(\'' + idArg + '\')">×</button>';
  }
  // Recipe title is inspectable only on the Plan tab's own batch list, and only when
  // the recipe still exists — reuses the shared modal in read-only mode by stable id.
  // The title button, servings stepper, and remove control stay separate (TASK-074).
  var inspectable = mode !== 'prep' && recipe;
  var nameHtml = inspectable
    ? '<button type="button" class="batch-name batch-name-btn" onclick="openRecipeDetailsModal(\'' + escJAttr(String(recipe.id)) + '\')" aria-label="View ' + escapeHtml(name) + ' recipe details">' + escapeHtml(name) + '</button>'
    : '<span class="batch-name">' + escapeHtml(name) + '</span>';
  return '<div class="batch-row" data-batch-id="' + escapeHtml(b.id) + '">' +
    '<div class="batch-info">' + nameHtml +
    '<span class="batch-meta">' + escapeHtml(servingsText) + '</span></div>' +
    controls + '</div>';
}

function renderPlannedBatches() {
  var batches = normalizePlannedBatches(AppState.plannedBatches);
  var planEl = document.getElementById('planned-batches-list');
  if (planEl) {
    planEl.innerHTML = batches.length
      ? batches.map(function(b) { return plannedBatchRowHtml(b, 'plan'); }).join('')
      : '<div class="batch-empty">No batches yet. Search above and tap <b>+ Add</b> — no days needed.</div>';
  }
  renderPrepTab();
}
window.renderPlannedBatches = renderPlannedBatches;

// ── Prep session + AI Prep Brief ─────────────────────────────────────────────
// Facts only: recipe data -> normalized prep model -> deterministic text. The brief
// is something the user pastes into an external AI; the app itself never sequences
// steps or invents a value. Anything the recipe does not record is "not stated".

var PLAN_WEEK_DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

// Everything planned this week, one entry per recipe, in a stable order: batches in
// the order added, then day-scheduled meals Monday -> Sunday.
function getPrepSessionEntries() {
  var byId = {};
  var order = [];
  function add(recipeId, servings, source) {
    var recipe = findRecipeById(recipeId);
    if (!recipe) return;
    var key = String(recipe.id);
    if (!byId[key]) { byId[key] = { recipe: recipe, servings: 0, unknown: false, sources: [] }; order.push(key); }
    if (servings == null) byId[key].unknown = true; else byId[key].servings += servings;
    byId[key].sources.push(source);
  }
  normalizePlannedBatches(AppState.plannedBatches).forEach(function(b) {
    var r = findRecipeById(b.recipeId);
    add(b.recipeId, b.servings || (r && Number(r.currentServings)) || null, 'batch');
  });
  PLAN_WEEK_DAYS.forEach(function(day) {
    var plan = (AppState.weeklyPlan || {})[day] || {};
    var ids = [plan.breakfast, plan.lunch, plan.dinner].filter(Boolean).concat(plan.snacks || []);
    ids.forEach(function(id) {
      var r = findRecipeById(id);
      add(id, (r && Number(r.currentServings)) || null, day);
    });
  });
  return order.map(function(k) {
    var e = byId[k];
    return { recipe: e.recipe, servings: e.unknown ? null : e.servings, sources: e.sources };
  });
}

// A stated number of minutes, or null. Deliberately NOT recipePrepMinutes(): that
// returns 0 for a missing time, and "0 min" in a brief would be an invented fact.
function statedMinutes(primary, legacy) {
  return MealPrepShoppingRead.statedMinutes(primary, legacy);
}

function statedPositive(v) {
  var n = Number(v);
  return (v != null && String(v).trim() !== '' && Number.isFinite(n) && n > 0) ? n : null;
}

function buildPrepBriefModel(entries) {
  var recipes = (entries || []).map(function(e) {
    var r = e.recipe;
    var base = statedPositive(r.baseServings);
    var scale = (e.servings != null && base) ? e.servings / base : null;
    var ings = (r.baseIngredients || r.ingredients || []).map(function(ing) {
      var q = ing.baseQuantity;
      var known = q != null && String(q).trim() !== '' && Number.isFinite(Number(q));
      return {
        name: String(ing.name || '').trim(),
        quantity: known ? (scale != null ? Number(q) * scale : Number(q)) : null,
        unit: String(ing.unit || '').trim()
      };
    }).filter(function(i) { return i.name; });
    return {
      id: String(r.id),
      name: String(r.name || 'Untitled recipe'),
      servings: e.servings,
      baseServings: base,
      scale: scale,
      plannedAs: e.sources.slice(),
      prepMinutes: statedMinutes(r.basePrepTime, r.prepTime),
      cookMinutes: statedMinutes(r.baseCookTime, r.cookTime),
      activeMinutes: normalizeActiveTime(r.activeTime),
      effort: effortLabel(r) || null,
      equipment: (r.equipment || []).map(function(id) { var e2 = EQUIPMENT_BY_ID[id]; return e2 ? e2.label : null; }).filter(Boolean),
      fridgeDays: statedPositive(r.fridgeLife),
      freezerDays: statedPositive(r.freezerLife),
      storageNotes: String(r.storageNotes || '').trim() || null,
      ingredients: ings,
      steps: parseInstructionSteps(r.instructions || '')
    };
  });

  // Ingredients used by two or more recipes — the "chop all the onions at once" list.
  var shared = {};
  recipes.forEach(function(rec) {
    rec.ingredients.forEach(function(ing) {
      var key = ing.name.toLowerCase();
      if (!shared[key]) shared[key] = { name: ing.name, uses: [] };
      shared[key].uses.push({ recipe: rec.name, quantity: ing.quantity, unit: ing.unit });
    });
  });
  var sharedList = Object.keys(shared).map(function(k) { return shared[k]; })
    .filter(function(s) {
      var names = {};
      s.uses.forEach(function(u) { names[u.recipe] = true; });
      return Object.keys(names).length >= 2;
    })
    .sort(function(a, b) { return a.name.toLowerCase().localeCompare(b.name.toLowerCase()); });

  return { recipes: recipes, sharedIngredients: sharedList };
}

function briefQty(quantity, unit) {
  if (quantity == null) return 'amount not stated';
  var q = Math.round(quantity * 100) / 100;
  return formatQuantity(q) + (unit ? ' ' + unit : '');
}

function briefMinutes(m) { return m == null ? 'not stated' : m + ' min'; }

function formatPrepBrief(model) {
  var L = [];
  var recipes = (model && model.recipes) || [];
  var totalKnown = recipes.every(function(r) { return r.servings != null; });
  var total = recipes.reduce(function(s, r) { return s + (r.servings || 0); }, 0);
  L.push('MEAL PREP BRIEF');
  L.push('Recipes: ' + recipes.length + ' · Total servings: ' + (totalKnown ? total : 'not fully stated'));
  L.push('');
  L.push('These are facts copied from my recipe app. "not stated" means the recipe does not record it — do not assume a value.');
  L.push('Oven temperatures and per-step timings are not stored as separate fields; they appear only where the instructions below state them.');
  if (!recipes.length) {
    L.push('');
    L.push('(Nothing planned yet.)');
    return L.join('\n');
  }
  recipes.forEach(function(r, i) {
    L.push('');
    L.push('== ' + (i + 1) + '. ' + r.name + ' — ' + (r.servings != null ? r.servings + ' servings' : 'servings not stated'));
    L.push('Recipe base: ' + (r.baseServings != null ? r.baseServings + ' servings' : 'not stated') +
      (r.scale != null && Math.abs(r.scale - 1) > 1e-9 ? ' (amounts below scaled ×' + (Math.round(r.scale * 100) / 100) + ')' : ''));
    L.push('Prep time: ' + briefMinutes(r.prepMinutes) + ' · Cook time: ' + briefMinutes(r.cookMinutes) +
      ' · Hands-on time: ' + briefMinutes(r.activeMinutes));
    L.push('Equipment: ' + (r.equipment.length ? r.equipment.join(', ') : 'not stated'));
    L.push('Effort: ' + (r.effort || 'not stated'));
    L.push('Keeps: fridge ' + (r.fridgeDays != null ? r.fridgeDays + ' days' : 'not stated') +
      ' · freezer ' + (r.freezerDays != null ? r.freezerDays + ' days' : 'not stated'));
    L.push('Ingredients:');
    if (r.ingredients.length) r.ingredients.forEach(function(ing) { L.push('- ' + ing.name + ' — ' + briefQty(ing.quantity, ing.unit)); });
    else L.push('- not stated');
    L.push('Instructions (as written in the recipe):');
    if (r.steps.length) r.steps.forEach(function(step, k) { L.push((k + 1) + '. ' + step); });
    else L.push('not stated');
    if (r.storageNotes) L.push('Storage notes: ' + r.storageNotes);
  });
  if (model.sharedIngredients.length) {
    L.push('');
    L.push('== Ingredients shared by more than one recipe');
    model.sharedIngredients.forEach(function(s) {
      L.push('- ' + s.name + ': ' + s.uses.map(function(u) { return u.recipe + ' (' + briefQty(u.quantity, u.unit) + ')'; }).join('; '));
    });
  }
  L.push('');
  L.push('== Request');
  L.push('Give me the most efficient order to prep all of these recipes in one session: long-running and oven items first, batch the shared chopping, use passive cooking time, sequence equipment, and portion everything at the end. Use only the facts above; tell me if something you need is not stated.');
  return L.join('\n');
}

function getPrepBriefText() {
  return formatPrepBrief(buildPrepBriefModel(getPrepSessionEntries()));
}
window.getPrepBriefText = getPrepBriefText;

function copyPrepBrief() {
  var text = getPrepBriefText();
  var preview = document.getElementById('prep-brief-text');
  if (preview) preview.value = text;
  copyTextToClipboard(text,
    function() { showSuccessMessage('Prep brief copied — paste it into your AI chat.'); },
    function() {
      var d = document.getElementById('prep-brief-details');
      if (d) d.open = true;
      showErrorMessage('Could not copy automatically — the brief is shown below to copy by hand.');
    });
}
window.copyPrepBrief = copyPrepBrief;

function renderPrepTab() {
  var listEl = document.getElementById('prep-batches');
  if (!listEl) return;
  var batches = normalizePlannedBatches(AppState.plannedBatches);
  var html = batches.length
    ? batches.map(function(b) { return plannedBatchRowHtml(b, 'prep'); }).join('')
    : '<div class="batch-empty">No batches to prep. <button type="button" class="dash-inline-btn" onclick="showTab(\'planner\')">Plan some →</button></div>';

  // Meals scheduled on specific days are prep work too; they keep their existing
  // per-recipe Cooked flow.
  var scheduled = getPrepSessionEntries().filter(function(e) {
    return e.sources.some(function(s) { return s !== 'batch'; });
  });
  if (scheduled.length) {
    html += '<div class="prep-scheduled"><div class="prep-scheduled-label">Also on your day plan</div>' +
      scheduled.map(function(e) {
        var days = e.sources.filter(function(s) { return s !== 'batch'; });
        return '<div class="batch-row"><div class="batch-info"><span class="batch-name">' + escapeHtml(e.recipe.name) + '</span>' +
          '<span class="batch-meta">' + escapeHtml(days.join(', ')) + '</span></div>' +
          '<button type="button" class="btn btn--secondary btn--sm" onclick="markRecipeCooked(\'' + escJAttr(String(e.recipe.id)) + '\', this)">Cooked → Fridge</button></div>';
      }).join('') + '</div>';
  }
  listEl.innerHTML = html;
  var preview = document.getElementById('prep-brief-text');
  if (preview) preview.value = getPrepBriefText();
}
window.renderPrepTab = renderPrepTab;

// ── CSV Import ────────────────────────────────────────────────────────────────

let csvParsedRecipes = [];

function importFromCSV() {
  const input = document.createElement('input');
  input.type = 'file';
  input.accept = '.csv';
  input.onchange = function(e) {
    const file = e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = function(ev) {
      try {
        const recipes = parseCSVToRecipes(ev.target.result);
        if (recipes.length === 0) {
          showErrorMessage('No valid recipes found in the CSV. Make sure the file has a header row and at least one recipe row.');
          return;
        }
        openCSVPreviewModal(recipes);
      } catch (err) {
        showErrorMessage('Failed to parse CSV: ' + err.message);
      }
    };
    reader.readAsText(file);
  };
  input.click();
}

// Splits CSV text into rows of trimmed cells. A line break belongs to a cell only when
// the cell opens with a quote; a quote elsewhere in a cell never reaches past its line.
function parseCSVRecords(text) {
  const src = text.replace(/\r\n?/g, '\n');
  const records = [];
  let fields = [];
  let current = '';
  let inQuotes = false;
  let cellQuoted = false; // the open quote started its cell
  let line = 1;
  let quoteLine = 0;
  const endField = () => { fields.push(current.trim()); current = ''; };
  const endRecord = () => {
    endField();
    if (fields.length > 1 || fields[0]) records.push(fields); // skip blank lines
    fields = [];
    inQuotes = false;
  };
  const quoteError = () => new Error(`The quoted cell starting on line ${quoteLine} has no matching closing quote. Nothing was imported.`);

  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (ch === '\n') line++;
    if (ch === '"') {
      if (inQuotes && src[i + 1] === '"') { current += '"'; i++; }
      else if (inQuotes) {
        inQuotes = false;
        // Text after the closing quote of a quoted cell means its own closing quote is
        // missing and this one belongs to a later cell, on this row or a following one.
        if (cellQuoted && !/^[^\S\n]*(,|\n|$)/.test(src.slice(i + 1))) throw quoteError();
      } else {
        inQuotes = true;
        cellQuoted = !current.trim();
        quoteLine = line;
      }
    } else if (ch === ',' && !inQuotes) {
      endField();
    } else if (ch === '\n' && !(inQuotes && cellQuoted)) {
      endRecord();
    } else {
      current += ch;
    }
  }
  if (inQuotes && cellQuoted) throw quoteError();
  endRecord();
  return records;
}

function parseCSVToRecipes(text) {
  const records = parseCSVRecords(text);
  if (records.length < 2) throw new Error('CSV must have a header row and at least one recipe.');

  const headers = records[0].map(h => h.toLowerCase().replace(/\s+/g, '_'));
  const recipes = [];

  for (let i = 1; i < records.length; i++) {
    const fields = records[i];
    if (fields.every(f => !f)) continue;

    const row = {};
    headers.forEach((h, idx) => { row[h] = fields[idx] || ''; });

    const name = (row.name || row.recipe_name || '').trim();
    if (!name) continue;

    const servings = parseInt(row.servings) || 1;
    const cost = parseFloat(row.cost || row.estimated_cost) || 0;

    const baseIngredients = (row.ingredients || '').split('|').map(part => {
      const [ingName, qty, unit, cat] = part.split(':');
      return {
        name: (ingName || '').trim(),
        baseQuantity: parseFloat(qty) || 1,
        unit: (unit || 'piece').trim(),
        category: (cat || 'Other').trim()
      };
    }).filter(ing => ing.name);

    recipes.push({
      id: Date.now() + i,
      name,
      category: (row.category || 'Main Dish').trim(),
      basePrepTime: parseInt(row.prep_time) || 0,
      baseCookTime: parseInt(row.cook_time) || 0,
      baseServings: servings,
      currentServings: servings,
      fridgeLife: parseInt(row.fridge_life) || 3,
      freezerLife: parseInt(row.freezer_life) || 30,
      estimatedCost: cost,
      costPerServing: cost / servings,
      storageNotes: (row.storage_notes || '').trim(),
      instructions: (row.instructions || '').trim(),
      photo: null,
      baseIngredients
    });
  }

  return recipes;
}

function openCSVPreviewModal(recipes) {
  csvParsedRecipes = recipes;

  const rows = recipes.map(r => `
    <tr style="border-bottom:1px solid var(--border-color,#e0e0e0);">
      <td style="padding:0.5rem 0.75rem;">${escapeHtml(String(r.name))}</td>
      <td style="padding:0.5rem 0.75rem;">${escapeHtml(String(r.category))}</td>
      <td style="padding:0.5rem 0.75rem;">${escapeHtml(String(r.baseServings))}</td>
      <td style="padding:0.5rem 0.75rem;">${r.baseIngredients.length} item${r.baseIngredients.length !== 1 ? 's' : ''}</td>
    </tr>`).join('');

  document.getElementById('csv-preview-body').innerHTML = `
    <p style="margin-bottom:1rem;">Found <strong>${recipes.length}</strong> recipe${recipes.length !== 1 ? 's' : ''} — these will be added to your existing recipes.</p>
    <div style="max-height:300px;overflow-y:auto;border:1px solid var(--border-color,#e0e0e0);border-radius:8px;">
      <table style="width:100%;border-collapse:collapse;font-size:0.875rem;">
        <thead>
          <tr style="background:var(--surface-secondary,#f5f5f5);position:sticky;top:0;">
            <th style="padding:0.5rem 0.75rem;text-align:left;border-bottom:1px solid var(--border-color,#e0e0e0);">Name</th>
            <th style="padding:0.5rem 0.75rem;text-align:left;border-bottom:1px solid var(--border-color,#e0e0e0);">Category</th>
            <th style="padding:0.5rem 0.75rem;text-align:left;border-bottom:1px solid var(--border-color,#e0e0e0);">Servings</th>
            <th style="padding:0.5rem 0.75rem;text-align:left;border-bottom:1px solid var(--border-color,#e0e0e0);">Ingredients</th>
          </tr>
        </thead>
        <tbody>${rows}</tbody>
      </table>
    </div>`;

  document.getElementById('confirm-csv-import-btn').textContent = `Import ${recipes.length} Recipe${recipes.length !== 1 ? 's' : ''}`;
  document.getElementById('csv-preview-modal').classList.remove('hidden');
}

function closeCSVPreviewModal() {
  document.getElementById('csv-preview-modal').classList.add('hidden');
  csvParsedRecipes = [];
}

function confirmCSVImport() {
  if (!csvParsedRecipes.length) return;
  AppState.recipes.push(...csvParsedRecipes);
  saveData();
  renderRecipes();
  closeCSVPreviewModal();
  showSuccessMessage(`${csvParsedRecipes.length} recipe${csvParsedRecipes.length !== 1 ? 's' : ''} imported successfully!`);
}

// ── Week Template ─────────────────────────────────────────────────────────────

const WEEK_TEMPLATE_KEY = 'mealPrepWeekTemplate';

function saveWeekAsTemplate() {
  const hasAnything = Object.values(AppState.weeklyPlan).some(day =>
    day.breakfast || day.lunch || day.dinner || day.snacks.length > 0
  );
  if (!hasAnything) {
    showErrorMessage('Your week is empty — add some meals before saving.');
    return;
  }
  localStorage.setItem(WEEK_TEMPLATE_KEY, JSON.stringify(AppState.weeklyPlan));
  document.getElementById('load-week-template-btn').disabled = false;
  showSuccessMessage('Week saved! Use "Load Saved Week" next week to restore it.');
}

function loadWeekTemplate() {
  const saved = localStorage.getItem(WEEK_TEMPLATE_KEY);
  if (!saved) return;
  showConfirmDialog(
    'Load saved week?',
    '<p>This will fill the empty slots in your week from your saved week. Meals you\'ve already planned stay unchanged.</p>',
    'Load Week',
    'Cancel',
    function() {
      const savedWeek = JSON.parse(saved) || {};
      const recipeExists = id => AppState.recipes.some(r => String(r.id) === String(id));
      const filledWeek = {};
      let filled = 0;

      ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'].forEach(day => {
        const savedDay = savedWeek[day] || {};
        const plan = Object.assign({ breakfast: null, lunch: null, dinner: null, snacks: [] }, AppState.weeklyPlan[day]);

        ['breakfast', 'lunch', 'dinner'].forEach(meal => {
          if (!plan[meal] && savedDay[meal] && recipeExists(savedDay[meal])) {
            plan[meal] = savedDay[meal];
            filled++;
          }
        });

        // Snacks count as one slot: a non-empty list is left alone, never merged.
        if ((plan.snacks || []).length === 0) {
          const savedSnacks = (Array.isArray(savedDay.snacks) ? savedDay.snacks : []).filter(recipeExists);
          if (savedSnacks.length > 0) {
            plan.snacks = savedSnacks;
            filled++;
          }
        }

        filledWeek[day] = plan;
      });

      if (filled === 0) {
        showSuccessMessage('Nothing to fill: your saved week has no meals for your empty slots.');
        return;
      }

      Object.assign(AppState.weeklyPlan, filledWeek);
      renderWeeklyPlanner();
      updateWeeklyStats();
      generateGroceryList();
      saveData();
      showSuccessMessage(`Filled ${filled} empty slot${filled !== 1 ? 's' : ''} from your saved week.`);
    }
  );
}

function initWeekTemplateButton() {
  if (localStorage.getItem(WEEK_TEMPLATE_KEY)) {
    const btn = document.getElementById('load-week-template-btn');
    if (btn) btn.disabled = false;
  }
}

function downloadCSVTemplate() {
  const header = 'name,category,prep_time,cook_time,servings,fridge_life,freezer_life,cost,storage_notes,instructions,ingredients';
  const example = '"Chicken Adobo","Main Dish",10,30,4,3,30,200,"Keep refrigerated","1. Brown chicken. 2. Add soy sauce and vinegar. 3. Simmer 20 mins.","chicken:500:g:Protein|soy sauce:60:ml:Condiment|garlic:4:cloves:Vegetable"';
  const blob = new Blob([header + '\n' + example], { type: 'text/csv' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = 'recipe-import-template.csv';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
// â”€â”€ Paste Recipe Import â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

var currentRecipeImportDraft = null;
var recipeFormMode = 'manual';
var recipeDetailsDisabledControls = new WeakSet();
var importDuplicateOverride = false;
var importSaveInProgress = false;

function setRecipeFormMode(mode) {
  recipeFormMode = mode || 'manual';
  const details = recipeFormMode === 'details';
  const form = document.getElementById('recipe-form');
  const submitBtn = document.getElementById('recipe-submit-btn');
  if (submitBtn) submitBtn.textContent = 'Save Recipe';
  if (form) {
    form.classList.toggle('recipe-form--readonly', details);
    form.querySelectorAll('input, select, textarea, button').forEach(control => {
      if (control.id === 'cancel-btn') return;
      if (details && !control.disabled) {
        recipeDetailsDisabledControls.add(control);
        control.disabled = true;
      } else if (!details && recipeDetailsDisabledControls.has(control)) {
        control.disabled = false;
        recipeDetailsDisabledControls.delete(control);
      }
    });
  }
  if (submitBtn) submitBtn.hidden = details;
  const closeBtn = document.getElementById('cancel-btn');
  if (closeBtn) closeBtn.textContent = details ? 'Close' : 'Cancel';
  const photoGroup = document.getElementById('recipe-photo')?.closest('.form-group');
  if (photoGroup) photoGroup.classList.toggle('recipe-photo-upload-group', details);
}

function openRecipeImportModal() {
  resetRecipeImportModal();
  document.getElementById('paste-recipe-modal').classList.remove('hidden');
  setRecipeImportMode('url');
  setTimeout(() => document.getElementById('recipe-import-url').focus(), 50);
}
window.openRecipeImportModal = openRecipeImportModal;

function openPasteRecipeModal() {
  resetRecipeImportModal();
  document.getElementById('paste-recipe-modal').classList.remove('hidden');
  setRecipeImportMode('text');
  setTimeout(() => document.getElementById('paste-recipe-text').focus(), 50);
}
window.openPasteRecipeModal = openPasteRecipeModal;

function resetRecipeImportModal() {
  currentRecipeImportDraft = null;
  importDuplicateOverride = false;
  importSaveInProgress = false;
  _lastParsedRecipe = null;
  const urlEl = document.getElementById('recipe-import-url');
  if (urlEl) urlEl.value = '';
  document.getElementById('paste-recipe-text').value = '';
  var fb = document.getElementById('parse-feedback');
  if (fb) { fb.className = 'parse-feedback hidden'; fb.innerHTML = ''; }
  clearRecipeImportStatus();
  clearRecipeImportPreview();
  setRecipeImportLoading(false);
}

function closePasteRecipeModal() {
  document.getElementById('paste-recipe-modal').classList.add('hidden');
  resetRecipeImportModal();
}
window.closePasteRecipeModal = closePasteRecipeModal;

var _lastParsedRecipe = null;

function setRecipeImportMode(mode) {
  const useText = mode === 'text';
  document.getElementById('import-url-panel').classList.toggle('hidden', useText);
  document.getElementById('import-text-panel').classList.toggle('hidden', !useText);
  document.getElementById('import-url-tab').classList.toggle('active', !useText);
  document.getElementById('import-text-tab').classList.toggle('active', useText);
  document.getElementById('parse-btn').classList.toggle('hidden', !useText);
  clearRecipeImportStatus();
  if (useText) {
    currentRecipeImportDraft = null;
    clearRecipeImportPreview();
  }
}
window.setRecipeImportMode = setRecipeImportMode;

function getRecipeImportEndpoint() {
  return (window.RECIPE_IMPORT_ENDPOINT || '').trim();
}

function clearRecipeImportStatus() {
  const el = document.getElementById('recipe-import-status');
  if (el) { el.className = 'parse-feedback hidden'; el.innerHTML = ''; }
}

function showRecipeImportStatus(message, type) {
  const el = document.getElementById('recipe-import-status');
  if (!el) return;
  el.className = 'parse-feedback ' + (type === 'error' ? 'parse-feedback--error' : type === 'warn' ? 'parse-feedback--warn' : 'parse-feedback--summary');
  el.textContent = message;
}

function showRecipeImportError(error) {
  const el = document.getElementById('recipe-import-status');
  if (!el) return;
  el.className = 'parse-feedback parse-feedback--error';
  el.innerHTML = '<div>' + escapeHtml(recipeImportErrorMessage(error)) + '</div>' +
    '<div class="import-preview__actions">' +
    '<button type="button" class="btn btn--outline btn--sm" onclick="importRecipeFromUrl()">Try Again</button>' +
    '<button type="button" class="btn btn--outline btn--sm" onclick="setRecipeImportMode(\'text\')">Paste Recipe Text</button>' +
    '<button type="button" class="btn btn--outline btn--sm" onclick="openAddRecipeModal(); closePasteRecipeModal();">Add Manually</button>' +
    '</div>';
}

function clearRecipeImportPreview() {
  const el = document.getElementById('recipe-import-preview');
  if (el) { el.className = 'import-preview hidden'; el.innerHTML = ''; }
}

function normalizeRecipeSourceUrl(value) {
  const raw = String(value || '').trim();
  if (!raw) return '';
  try {
    const url = new URL(raw);
    if (url.pathname.length > 1) url.pathname = url.pathname.replace(/\/+$/, '');
    return url.href;
  } catch (e) {
    return raw.replace(/\/+$/, '');
  }
}

function setRecipeImportLoading(isLoading) {
  const btn = document.getElementById('recipe-import-url-btn');
  if (!btn) return;
  btn.disabled = !!isLoading;
  btn.textContent = isLoading ? 'Importing...' : 'Import';
}

function recipeImportErrorMessage(error) {
  const code = error && error.code;
  const messages = {
    IMPORT_NOT_CONFIGURED: "Recipe importing isn't configured yet.",
    INVALID_URL: 'Enter a valid recipe URL.',
    BLOCKED_TARGET: "This URL can't be imported.",
    FETCH_FAILED: "We couldn't access this recipe page.",
    TIMEOUT: 'The recipe site took too long to respond.',
    UNSUPPORTED_CONTENT: "This page doesn't appear to be a supported recipe page.",
    NO_RECIPE_FOUND: "We found the page but couldn't detect structured recipe data.",
    INVALID_RESPONSE: "Recipe importing didn't return a usable response."
  };
  return messages[code] || "Recipe importing didn't work. Try again or paste the recipe text.";
}

function validateRecipeImportUrl(value) {
  const trimmed = String(value || '').trim();
  if (!trimmed) {
    const err = new Error('Please enter a recipe URL.');
    err.code = 'BLANK_URL';
    throw err;
  }
  try {
    const url = new URL(trimmed);
    if (url.protocol !== 'http:' && url.protocol !== 'https:') throw new Error('bad protocol');
    return url.href;
  } catch (e) {
    const err = new Error('Enter a valid recipe URL.');
    err.code = 'INVALID_URL';
    throw err;
  }
}

async function fetchRecipeImportSource(url) {
  const endpoint = getRecipeImportEndpoint();
  if (!endpoint) {
    const err = new Error('Recipe importing is not configured.');
    err.code = 'IMPORT_NOT_CONFIGURED';
    throw err;
  }

  let response;
  try {
    response = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ url: url })
    });
  } catch (e) {
    const err = new Error('Recipe import network failed.');
    err.code = 'FETCH_FAILED';
    throw err;
  }

  let data;
  try {
    data = await response.json();
  } catch (e) {
    const err = new Error('Recipe import response was not JSON.');
    err.code = 'INVALID_RESPONSE';
    throw err;
  }

  if (!response.ok || !data || data.ok === false) {
    const err = new Error((data && data.message) || 'Recipe import failed.');
    err.code = (data && data.errorCode) || 'FETCH_FAILED';
    throw err;
  }
  if (!data.recipe || typeof data.recipe !== 'object') {
    const err = new Error('Recipe import response did not include a recipe.');
    err.code = 'INVALID_RESPONSE';
    throw err;
  }
  return data;
}
window.fetchRecipeImportSource = fetchRecipeImportSource;

async function importRecipeFromUrl() {
  const urlEl = document.getElementById('recipe-import-url');
  let url;
  try {
    url = validateRecipeImportUrl(urlEl ? urlEl.value : '');
  } catch (e) {
    showRecipeImportStatus(e.code === 'BLANK_URL' ? 'Please enter a recipe URL.' : 'Enter a valid recipe URL.', 'error');
    return;
  }

  currentRecipeImportDraft = null;
  importDuplicateOverride = false;
  clearRecipeImportPreview();
  showRecipeImportStatus('Importing recipe...', 'summary');
  setRecipeImportLoading(true);
  try {
    const source = await fetchRecipeImportSource(url);
    currentRecipeImportDraft = normalizeRecipeImportDraft(source.recipe, source.warnings || []);
    clearRecipeImportStatus();
    renderRecipeImportPreview(currentRecipeImportDraft);
  } catch (e) {
    showRecipeImportError(e);
  } finally {
    setRecipeImportLoading(false);
  }
}
window.importRecipeFromUrl = importRecipeFromUrl;

function renderRecipeImportPreview(draft) {
  const el = document.getElementById('recipe-import-preview');
  if (!el || !draft) return;
  const status = draft.status || getRecipeImportDraftStatus(draft);
  const ingredients = draft.ingredients || [];
  const reviewIngredients = ingredients.filter(function(ing) { return ing.needsReview; });
  const stepCount = draft.instructions ? parseInstructionSteps(draft.instructions).length : 0;
  const nutritionState = draft.nutritionPerServing ? 'Found' : 'Not found';
  const title = draft.name || 'Imported recipe';
  const source = draft.sourceSite || sourceHostFromUrl(draft.sourceUrl) || 'Source unknown';
  const statusLabel = status.canSaveDirectly ? 'Ready to save' : (status.blockingIssues || []).length ? 'Cannot save yet' : 'Needs review';
  const statusClass = status.canSaveDirectly ? 'pf-ok' : 'pf-warn';
  const issues = []
    .concat((status.blockingIssues || []).map(function(issue) { return issue.message; }))
    .concat(reviewIngredients.length ? [reviewIngredients.length + ' ingredient' + (reviewIngredients.length === 1 ? ' needs' : 's need') + ' quantity/unit review.'] : [])
    .concat((draft.warnings || []).map(function(w) { return w.message || String(w); }));

  el.className = 'import-preview';
  el.innerHTML = `
    <div class="import-preview__header">
      <div>
        <h4>${escapeHtml(title)}</h4>
        <div class="import-preview__source">${escapeHtml(source)}</div>
      </div>
      <span class="import-preview__status ${statusClass}">${escapeHtml(statusLabel)}</span>
    </div>
    <div class="import-preview__stats">
      <div><strong>${draft.baseServings || escapeHtml(draft.yieldText || 'Unknown')}</strong><span>Servings</span></div>
      <div><strong>${draft.basePrepTime == null ? 'Unknown' : draft.basePrepTime + ' min'}</strong><span>Prep</span></div>
      <div><strong>${draft.baseCookTime == null ? 'Unknown' : draft.baseCookTime + ' min'}</strong><span>Cook</span></div>
      <div><strong>${ingredients.length}</strong><span>Ingredients</span></div>
      <div><strong>${stepCount}</strong><span>Steps</span></div>
      <div><strong>${nutritionState}</strong><span>Nutrition</span></div>
    </div>
    ${issues.length ? '<div class="import-preview__issues">' + issues.map(function(issue) { return '<div class="pf-row pf-warn">! ' + escapeHtml(issue) + '</div>'; }).join('') + '</div>' : '<div class="pf-row pf-ok">Recipe imported successfully.</div>'}
    <div class="import-preview__ingredients">
      ${ingredients.slice(0, 8).map(function(ing) {
        return '<div class="pf-row ' + (ing.needsReview ? 'pf-warn' : 'pf-ok') + '">' + (ing.needsReview ? '! ' : 'OK ') + escapeHtml(ing.raw || ing.name) + '</div>';
      }).join('')}
      ${ingredients.length > 8 ? '<div class="pf-row pf-dim">+' + (ingredients.length - 8) + ' more ingredients</div>' : ''}
    </div>
    <div class="import-preview__actions">
      ${status.canSaveDirectly ? '<button type="button" class="btn btn--primary btn--sm" onclick="saveCurrentRecipeImportDraft()">Save Recipe</button>' : ''}
      <button type="button" class="btn btn--primary btn--sm" onclick="reviewImportedRecipeDraft()">Review / Edit Details</button>
      <button type="button" class="btn btn--outline btn--sm" onclick="setRecipeImportMode('text')">Paste Recipe Text</button>
      <button type="button" class="btn btn--outline btn--sm" onclick="openAddRecipeModal(); closePasteRecipeModal();">Add Manually</button>
    </div>
  `;
}

function sourceHostFromUrl(value) {
  try {
    return value ? new URL(value).hostname : '';
  } catch (e) {
    return '';
  }
}

function findDuplicateImportedRecipe(draft) {
  const sourceUrl = normalizeRecipeSourceUrl(draft && draft.sourceUrl);
  if (!sourceUrl) return null;
  return AppState.recipes.find(function(recipe) {
    return normalizeRecipeSourceUrl(recipe.sourceUrl) === sourceUrl;
  }) || null;
}

function showDuplicateImportWarning(existingRecipe) {
  const el = document.getElementById('recipe-import-status');
  if (!el) return;
  el.className = 'parse-feedback parse-feedback--warn';
  el.innerHTML = '<div>This recipe appears to already be in your library.</div>' +
    '<div class="pf-row pf-dim">Existing: ' + escapeHtml(existingRecipe.name || 'Imported recipe') + '</div>' +
    '<div class="import-preview__actions">' +
    '<button type="button" class="btn btn--outline btn--sm" onclick="viewDuplicateImportedRecipe()">View Existing</button>' +
    '<button type="button" class="btn btn--primary btn--sm" onclick="importDuplicateOverride = true; saveCurrentRecipeImportDraft();">Import Anyway</button>' +
    '<button type="button" class="btn btn--outline btn--sm" onclick="clearRecipeImportStatus()">Cancel</button>' +
    '</div>';
}
window.viewDuplicateImportedRecipe = viewDuplicateImportedRecipe;

function viewDuplicateImportedRecipe() {
  const existing = findDuplicateImportedRecipe(currentRecipeImportDraft);
  if (!existing) return;
  closePasteRecipeModal();
  openEditRecipeModal(existing.id);
}

function validateRecipeImportDraftForSave(draft) {
  const errors = [];
  if (!draft || typeof draft !== 'object') errors.push({ code: 'MISSING_DRAFT', message: 'No imported recipe is ready to save.', blocking: true });
  if (!draft || !String(draft.name || '').trim()) errors.push({ code: 'MISSING_NAME', message: 'Recipe name is missing.', field: 'name', blocking: true });
  if (!draft || !(Number(draft.baseServings) > 0)) errors.push({ code: 'MISSING_SERVINGS', message: 'Recipe servings need review.', field: 'baseServings', blocking: true });
  if (!draft || !String(draft.instructions || '').trim()) errors.push({ code: 'MISSING_INSTRUCTIONS', message: 'Recipe instructions are missing.', field: 'instructions', blocking: true });

  const ingredients = draft && Array.isArray(draft.ingredients) ? draft.ingredients : [];
  if (!ingredients.length) {
    errors.push({ code: 'NO_VALID_INGREDIENTS', message: 'At least one ingredient needs a quantity, unit, and name.', field: 'ingredients', blocking: true });
  }
  ingredients.forEach(function(ing) {
    if (!ing || !String(ing.name || '').trim() || !(Number(ing.quantity) > 0) || !String(ing.unit || '').trim() || !String(ing.category || '').trim() || ing.needsReview) {
      errors.push({ code: 'INGREDIENT_NEEDS_REVIEW', message: 'All ingredients need a name, quantity, unit, and category before saving.', field: 'ingredients', blocking: true });
    }
  });
  return errors;
}

function refreshRecipeImportDraftStatus(draft) {
  if (!draft) return null;
  draft.errors = validateRecipeImportDraftForSave(draft);
  draft.status = getRecipeImportDraftStatus(draft);
  return draft.status;
}

function buildRecipeFromImportDraft(draft) {
  const saveErrors = validateRecipeImportDraftForSave(draft);
  if (saveErrors.length) {
    const err = new Error('Imported recipe is not ready to save.');
    err.validationErrors = saveErrors;
    throw err;
  }
  const servings = Number(draft.baseServings);
  const recipe = {
    id: Date.now(),
    name: String(draft.name || '').trim(),
    category: draft.category || 'Main Dish',
    basePrepTime: draft.basePrepTime == null ? 0 : Number(draft.basePrepTime),
    baseCookTime: draft.baseCookTime == null ? 0 : Number(draft.baseCookTime),
    baseServings: servings,
    currentServings: servings,
    fridgeLife: draft.fridgeLife == null ? null : Number(draft.fridgeLife),
    freezerLife: draft.freezerLife == null ? null : Number(draft.freezerLife),
    estimatedCost: 0,
    costPerServing: 0,
    storageNotes: draft.storageNotes || '',
    instructions: String(draft.instructions || '').trim(),
    photo: null,
    baseIngredients: draft.ingredients.map(function(ing) {
      return {
        name: String(ing.name || '').trim(),
        baseQuantity: Number(ing.quantity),
        unit: ing.unit,
        category: ing.category
      };
    }),
    sourceUrl: normalizeRecipeSourceUrl(draft.sourceUrl),
    sourceSite: draft.sourceSite || sourceHostFromUrl(draft.sourceUrl) || '',
    importedAt: draft.importedAt || new Date().toISOString()
  };
  if (draft.nutritionPerServing) recipe.nutritionPerServing = draft.nutritionPerServing;
  return recipe;
}
window.buildRecipeFromImportDraft = buildRecipeFromImportDraft;

function showImportSaveValidationErrors(draft) {
  document.getElementById('paste-recipe-modal').classList.remove('hidden');
  setRecipeImportMode('url');
  renderRecipeImportPreview(draft);
  showRecipeImportStatus('Review the highlighted import issues before saving.', 'warn');
}

function saveCurrentRecipeImportDraft() {
  if (!currentRecipeImportDraft || importSaveInProgress) return;
  refreshRecipeImportDraftStatus(currentRecipeImportDraft);
  if (currentRecipeImportDraft.status && currentRecipeImportDraft.status.blockingIssues.length) {
    showImportSaveValidationErrors(currentRecipeImportDraft);
    return;
  }

  const duplicate = importDuplicateOverride ? null : findDuplicateImportedRecipe(currentRecipeImportDraft);
  if (duplicate) {
    showDuplicateImportWarning(duplicate);
    return;
  }

  let recipe;
  try {
    recipe = buildRecipeFromImportDraft(currentRecipeImportDraft);
  } catch (e) {
    currentRecipeImportDraft.errors = e.validationErrors || currentRecipeImportDraft.errors || [];
    currentRecipeImportDraft.status = getRecipeImportDraftStatus(currentRecipeImportDraft);
    showImportSaveValidationErrors(currentRecipeImportDraft);
    return;
  }

  importSaveInProgress = true;
  persistRecipe(recipe);
  closeRecipeModal();
  closePasteRecipeModal();
  showSuccessMessage('Imported "' + recipe.name + '".');
}
window.saveCurrentRecipeImportDraft = saveCurrentRecipeImportDraft;

function reviewImportedRecipeDraft() {
  if (!currentRecipeImportDraft) return;
  closePasteRecipeModalForReview();
  populateRecipeFormFromImportDraft(currentRecipeImportDraft);
}
window.reviewImportedRecipeDraft = reviewImportedRecipeDraft;

function closePasteRecipeModalForReview() {
  document.getElementById('paste-recipe-modal').classList.add('hidden');
}

function populateRecipeFormFromImportDraft(draft) {
  AppState.currentEditingRecipe = null;
  setRecipeFormMode('import-review');
  document.getElementById('modal-title').textContent = 'Review Imported Recipe';
  clearRecipeForm();
  removePhoto();

  document.getElementById('recipe-name').value = draft.name || '';
  document.getElementById('recipe-category').value = draft.category || '';
  document.getElementById('prep-time').value = draft.basePrepTime == null ? '' : draft.basePrepTime;
  document.getElementById('cook-time').value = draft.baseCookTime == null ? '' : draft.baseCookTime;
  document.getElementById('servings').value = draft.baseServings == null ? '' : draft.baseServings;
  document.getElementById('fridge-life').value = draft.fridgeLife == null ? '' : draft.fridgeLife;
  document.getElementById('freezer-life').value = draft.freezerLife == null ? '' : draft.freezerLife;
  document.getElementById('storage-notes').value = draft.storageNotes || '';
  document.getElementById('instructions').value = draft.instructions || '';

  const nutrition = draft.nutritionPerServing || {};
  document.getElementById('nutrition-calories').value = nutrition.calories || '';
  document.getElementById('nutrition-protein').value = nutrition.protein || '';
  document.getElementById('nutrition-carbs').value = nutrition.carbs || '';
  document.getElementById('nutrition-fat').value = nutrition.fat || '';

  const ingredientsList = document.getElementById('ingredients-list');
  ingredientsList.innerHTML = '';
  (draft.ingredients || []).forEach(function(ing) {
    addIngredientField({
      name: ing.name || ing.raw || '',
      quantity: ing.quantity,
      unit: ing.unit || '',
      category: ing.category || guessIngredientCategory(ing.name || ing.raw || '')
    });
  });
  if (!ingredientsList.children.length) addIngredientField();
  document.getElementById('recipe-modal').classList.remove('hidden');
}

function updateCurrentImportDraftFromRecipeForm() {
  if (!currentRecipeImportDraft) return;
  const ingredients = [];
  document.querySelectorAll('.ingredient-item').forEach(function(item) {
    const inputs = item.querySelectorAll('input, select');
    const name = inputs[0].value.trim();
    const quantity = parseFloat(inputs[1].value);
    const unit = inputs[2].value;
    const category = inputs[3].value;
    if (!name) return;
    ingredients.push({
      raw: [isNaN(quantity) ? '' : quantity, unit, name].filter(Boolean).join(' '),
      name: name,
      quantity: isNaN(quantity) ? null : quantity,
      unit: unit,
      category: category,
      needsReview: !name || isNaN(quantity) || !unit || !category,
      warnings: !name || isNaN(quantity) || !unit || !category ? ['Ingredient needs quantity/unit review.'] : []
    });
  });

  const nutrition = {};
  const calories = parseFloat(document.getElementById('nutrition-calories').value);
  const protein = parseFloat(document.getElementById('nutrition-protein').value);
  const carbs = parseFloat(document.getElementById('nutrition-carbs').value);
  const fat = parseFloat(document.getElementById('nutrition-fat').value);
  if (!isNaN(calories)) nutrition.calories = calories;
  if (!isNaN(protein)) nutrition.protein = protein;
  if (!isNaN(carbs)) nutrition.carbs = carbs;
  if (!isNaN(fat)) nutrition.fat = fat;

  currentRecipeImportDraft.name = document.getElementById('recipe-name').value.trim();
  currentRecipeImportDraft.category = document.getElementById('recipe-category').value;
  currentRecipeImportDraft.basePrepTime = parseNullableDayValue(document.getElementById('prep-time').value);
  currentRecipeImportDraft.baseCookTime = parseNullableDayValue(document.getElementById('cook-time').value);
  currentRecipeImportDraft.baseServings = parseNullableDayValue(document.getElementById('servings').value);
  currentRecipeImportDraft.fridgeLife = parseNullableDayValue(document.getElementById('fridge-life').value);
  currentRecipeImportDraft.freezerLife = parseNullableDayValue(document.getElementById('freezer-life').value);
  currentRecipeImportDraft.storageNotes = document.getElementById('storage-notes').value;
  currentRecipeImportDraft.ingredients = ingredients;
  currentRecipeImportDraft.instructions = document.getElementById('instructions').value.trim();
  currentRecipeImportDraft.nutritionPerServing = Object.keys(nutrition).length ? nutrition : null;
  currentRecipeImportDraft.errors = [];
  if (!currentRecipeImportDraft.name) currentRecipeImportDraft.errors.push({ code: 'MISSING_NAME', message: 'Recipe name is missing.', field: 'name', blocking: true });
  if (!currentRecipeImportDraft.baseServings) currentRecipeImportDraft.errors.push({ code: 'MISSING_SERVINGS', message: 'Recipe servings need review.', field: 'baseServings', blocking: true });
  if (!ingredients.some(function(ing) { return !ing.needsReview && ing.quantity != null && ing.unit && ing.name; })) currentRecipeImportDraft.errors.push({ code: 'NO_VALID_INGREDIENTS', message: 'At least one ingredient needs a quantity, unit, and name.', field: 'ingredients', blocking: true });
  if (!currentRecipeImportDraft.instructions) currentRecipeImportDraft.errors.push({ code: 'MISSING_INSTRUCTIONS', message: 'Recipe instructions are missing.', field: 'instructions', blocking: true });
  currentRecipeImportDraft.status = getRecipeImportDraftStatus(currentRecipeImportDraft);
}

function parseAndPreview() {
  const text = document.getElementById('paste-recipe-text').value.trim();
  if (!text) return;

  const parsed = parseRecipeText(text);
  _lastParsedRecipe = parsed;

  const hasName = !!parsed.name;
  const ingCount = parsed.ingredients.length;
  const hasInstructions = !!parsed.instructions;
  const hasServings = parsed.servings !== 4; // 4 is the default fallback
  const hasTimes = parsed.prepTime !== 15 || parsed.cookTime !== 30;

  const feedbackEl = document.getElementById('parse-feedback');

  // Complete failure
  if (!hasName && ingCount < 2) {
    feedbackEl.className = 'parse-feedback parse-feedback--error';
    feedbackEl.innerHTML =
      '<strong>Couldn\'t read this format.</strong> Try pasting just the ingredients list, ' +
      'or copy the full recipe page text including the title, ingredients, and steps.';
    feedbackEl.classList.remove('hidden');
    return;
  }

  // Build confidence summary
  var rows = '';
  rows += hasName
    ? '<div class="pf-row pf-ok">✓ Title: <strong>' + escapeHtml(parsed.name) + '</strong></div>'
    : '<div class="pf-row pf-warn">⚠ No title found — add one before saving</div>';
  rows += ingCount >= 2
    ? '<div class="pf-row pf-ok">✓ ' + ingCount + ' ingredient' + (ingCount !== 1 ? 's' : '') + ' found</div>'
    : '<div class="pf-row pf-warn">⚠ Only ' + ingCount + ' ingredient' + (ingCount !== 1 ? 's' : '') + ' found — add more manually</div>';
  rows += hasInstructions
    ? '<div class="pf-row pf-ok">✓ Instructions found</div>'
    : '<div class="pf-row pf-warn">⚠ No instructions found — add them in the form</div>';
  rows += hasServings
    ? '<div class="pf-row pf-ok">✓ Servings: ' + parsed.servings + '</div>'
    : '<div class="pf-row pf-dim">— Servings: defaulted to 4</div>';
  rows += hasTimes
    ? '<div class="pf-row pf-ok">✓ Prep ' + parsed.prepTime + ' min · Cook ' + parsed.cookTime + ' min</div>'
    : '<div class="pf-row pf-dim">— Times: using defaults (15 min prep / 30 min cook)</div>';

  feedbackEl.className = 'parse-feedback parse-feedback--summary';
  feedbackEl.innerHTML = rows +
    '<button class="btn btn--primary btn--sm pf-proceed-btn" onclick="proceedToRecipeForm()">Fill Form with This →</button>';
  feedbackEl.classList.remove('hidden');

  // Change parse button to "Re-parse" in case user edits the text
  const parseBtn = document.getElementById('parse-btn');
  if (parseBtn) parseBtn.textContent = 'Re-parse';
}
window.parseAndPreview = parseAndPreview;

function proceedToRecipeForm() {
  const parsed = _lastParsedRecipe;
  if (!parsed) return;

  closePasteRecipeModal();
  AppState.currentEditingRecipe = null;
  document.getElementById('modal-title').textContent = 'Add New Recipe';
  clearRecipeForm();
  removePhoto();
  document.getElementById('recipe-modal').classList.remove('hidden');

  document.getElementById('recipe-name').value = parsed.name;
  document.getElementById('recipe-category').value = parsed.category;
  document.getElementById('prep-time').value = parsed.prepTime || 15;
  document.getElementById('cook-time').value = parsed.cookTime || 30;
  document.getElementById('servings').value = parsed.servings || 4;
  document.getElementById('fridge-life').value = 3;
  document.getElementById('freezer-life').value = 30;
  document.getElementById('instructions').value = parsed.instructions;
  renderRecipeMetaFields(parsed); // equipment/effort/active-time/tags/meal-balance from the paste

  const ingredientsList = document.getElementById('ingredients-list');
  ingredientsList.innerHTML = '';
  if (parsed.ingredients.length > 0) {
    parsed.ingredients.forEach(ing => addIngredientField(ing));
  } else {
    addIngredientField();
  }

  const ingCount = parsed.ingredients.length;
  const hasName = !!parsed.name;
  var msg = hasName && ingCount >= 2
    ? 'Imported: ' + parsed.name + ', ' + ingCount + ' ingredients — review and save.'
    : 'Partial import — fill in the missing fields before saving.';
  showSuccessMessage(msg);
}
window.proceedToRecipeForm = proceedToRecipeForm;

// Keep old name as alias so any existing calls still work
function parseAndImportRecipe() { parseAndPreview(); }
window.parseAndImportRecipe = parseAndImportRecipe;

function parseIsoDurationMinutes(value) {
  if (value == null || value === '') return null;
  var s = String(value).trim();
  var match = s.match(/^P(?:(\d+)D)?T?(?:(\d+)H)?(?:(\d+)M)?$/i);
  if (!match) return null;
  var days = parseInt(match[1] || '0', 10);
  var hours = parseInt(match[2] || '0', 10);
  var minutes = parseInt(match[3] || '0', 10);
  if (!days && !hours && !minutes && !/0D|0H|0M/i.test(s)) return null;
  return (days * 24 * 60) + (hours * 60) + minutes;
}

function parseRecipeYield(value) {
  var values = Array.isArray(value) ? value : (value == null ? [] : [value]);
  var yieldText = values.map(function(v) { return String(v || '').trim(); }).filter(Boolean).join(', ');
  if (!yieldText) return { servings: null, yieldText: '' };

  for (var i = 0; i < values.length; i++) {
    var itemText = String(values[i] || '').trim();
    if (/^\d+(?:\.\d+)?$/.test(itemText)) return { servings: parseFloat(itemText), yieldText: yieldText };
    var itemServingMatch = itemText.match(/\b(?:serves?|servings?|portion)s?\s*:?\s*(\d+(?:\.\d+)?)/i) ||
                           itemText.match(/(\d+(?:\.\d+)?)\s+(?:servings?|portions?|people|persons?)\b/i);
    if (itemServingMatch) return { servings: parseFloat(itemServingMatch[1]), yieldText: yieldText };
  }

  var servingMatch = yieldText.match(/\b(?:serves?|servings?|portion)s?\s*:?\s*(\d+(?:\.\d+)?)/i) ||
                     yieldText.match(/(\d+(?:\.\d+)?)\s+(?:servings?|portions?|people|persons?)\b/i);
  if (servingMatch) return { servings: parseFloat(servingMatch[1]), yieldText: yieldText };

  if (/^\d+(?:\.\d+)?$/.test(yieldText)) return { servings: parseFloat(yieldText), yieldText: yieldText };
  return { servings: null, yieldText: yieldText };
}

function normalizeImportedIngredient(raw) {
  var source = raw == null ? '' : String(raw).trim();
  var result = { raw: source, name: '', quantity: null, unit: '', category: '', needsReview: false, warnings: [] };
  if (!source) {
    result.needsReview = true;
    result.warnings.push('Ingredient line is blank.');
    return result;
  }

  var parsed = parseIngredientLine(source);
  var hasExplicitAmount = importedIngredientHasExplicitAmount(source);
  if (!parsed || !hasExplicitAmount) {
    result.name = source;
    result.category = guessIngredientCategory(source);
    result.needsReview = true;
    result.warnings.push('Ingredient needs quantity/unit review.');
    return result;
  }

  result.name = parsed.name || '';
  result.quantity = parsed.quantity == null || isNaN(parsed.quantity) ? null : parsed.quantity;
  result.unit = parsed.unit || '';
  result.category = parsed.category || guessIngredientCategory(result.name);
  if (!result.name || result.quantity == null || !result.unit) {
    result.needsReview = true;
    result.warnings.push('Ingredient could not be fully parsed.');
  }
  return result;
}

function importedIngredientHasExplicitAmount(line) {
  var s = normalizeUnicodeFractions(String(line || '').trim());
  return /^(\d+\s+\d+\/\d+|\d+\/\d+|\d+(?:\.\d+)?)/.test(s);
}

function normalizeImportedInstructions(instructions) {
  var items = Array.isArray(instructions) ? instructions : (instructions == null ? [] : [instructions]);
  var lines = [];
  items.forEach(function(item) {
    var section = '';
    var text = '';
    if (typeof item === 'string') {
      text = item.trim();
    } else if (item && typeof item === 'object') {
      section = item.section ? String(item.section).trim() : '';
      text = item.text ? String(item.text).trim() : '';
    }
    if (!text) return;
    if (section) lines.push(section + ': ' + text);
    else lines.push(text);
  });
  return lines.join('\n');
}

function parseImportedNutritionValue(value) {
  if (value == null || value === '') return null;
  var match = String(value).replace(/,/g, '').match(/-?\d+(?:\.\d+)?/);
  return match ? parseFloat(match[0]) : null;
}

function normalizeImportedNutrition(nutrition) {
  if (!nutrition || typeof nutrition !== 'object') return null;
  var map = {
    calories: 'calories',
    proteinContent: 'protein',
    carbohydrateContent: 'carbs',
    fatContent: 'fat',
    fiberContent: 'fiber',
    sodiumContent: 'sodium'
  };
  var out = {};
  Object.keys(map).forEach(function(sourceKey) {
    var parsed = parseImportedNutritionValue(nutrition[sourceKey]);
    if (parsed != null) out[map[sourceKey]] = parsed;
  });
  return Object.keys(out).length ? out : null;
}

function normalizeRecipeImportDraft(workerRecipe, workerWarnings) {
  var source = workerRecipe && typeof workerRecipe === 'object' ? workerRecipe : {};
  var warnings = (workerWarnings || []).map(function(w) {
    return typeof w === 'string' ? { code: 'WORKER_WARNING', message: w, field: null, blocking: false } : w;
  });
  var errors = [];

  var name = source.name == null ? '' : String(source.name).trim();
  if (!name) errors.push({ code: 'MISSING_NAME', message: 'Recipe name is missing.', field: 'name', blocking: true });

  function parsedDuration(field) {
    var raw = source[field];
    var minutes = parseIsoDurationMinutes(raw);
    if (raw && minutes == null) warnings.push({ code: 'UNPARSED_DURATION', message: 'Could not parse ' + field + '.', field: field, blocking: false });
    return minutes;
  }

  var yieldInfo = parseRecipeYield(source.recipeYield);
  if (!yieldInfo.servings) errors.push({ code: 'MISSING_SERVINGS', message: 'Recipe servings need review.', field: 'baseServings', blocking: true });

  var ingredients = (Array.isArray(source.rawIngredients) ? source.rawIngredients : []).map(normalizeImportedIngredient);
  if (!ingredients.some(function(ing) { return !ing.needsReview && ing.quantity != null && ing.unit && ing.name; })) {
    errors.push({ code: 'NO_VALID_INGREDIENTS', message: 'At least one ingredient needs a quantity, unit, and name.', field: 'ingredients', blocking: true });
  }

  var instructions = normalizeImportedInstructions(source.instructions);
  if (!instructions) errors.push({ code: 'MISSING_INSTRUCTIONS', message: 'Recipe instructions are missing.', field: 'instructions', blocking: true });

  var prep = parsedDuration('prepTime');
  var cook = parsedDuration('cookTime');
  var total = parsedDuration('totalTime');
  if (prep != null && cook != null && total != null && prep + cook !== total) {
    warnings.push({ code: 'TIME_MISMATCH', message: 'Source total time differs from prep + cook time.', field: 'totalTime', blocking: false });
  }

  var draft = {
    name: name,
    description: source.description == null ? '' : String(source.description).trim(),
    category: guessRecipeCategory((name + ' ' + (source.description || '')).trim()),
    basePrepTime: prep,
    baseCookTime: cook,
    totalTime: total,
    baseServings: yieldInfo.servings,
    yieldText: yieldInfo.yieldText,
    fridgeLife: null,
    freezerLife: null,
    storageNotes: '',
    ingredients: ingredients,
    instructions: instructions,
    nutritionPerServing: normalizeImportedNutrition(source.nutrition),
    imageUrl: source.image == null ? '' : String(source.image).trim(),
    sourceUrl: source.finalUrl || source.requestedUrl || '',
    requestedUrl: source.requestedUrl || '',
    sourceSite: source.sourceSite || '',
    importedAt: new Date().toISOString(),
    warnings: warnings,
    errors: errors
  };
  draft.status = getRecipeImportDraftStatus(draft);
  return draft;
}

function getRecipeImportDraftStatus(draft) {
  var blockingIssues = (draft.errors || []).filter(function(e) { return e && e.blocking; });
  var ingredientNeedsReview = (draft.ingredients || []).some(function(ing) { return ing.needsReview; });
  return {
    canSaveDirectly: blockingIssues.length === 0 && !ingredientNeedsReview,
    needsReview: blockingIssues.length > 0 || ingredientNeedsReview || (draft.warnings || []).length > 0,
    blockingIssues: blockingIssues
  };
}

function parseRecipeText(text) {
  const lines = text.split('\n').map(l => l.trim()).filter(Boolean);
  const nutritionHeaderRe = /^(nutrition(al(\s+info(rmation)?)?)?):?\s*$/i;
  const instructionStopRe = /^(nutrition(al(\s+info(rmation)?)?)?|notes):?\s*$/i;

  function parseNutritionLines(nutritionLines) {
    const nutrition = { calories: 0, carbs: 0, protein: 0, fat: 0, fiber: 0, sodium: 0 };
    const RECOGNIZED = new Set([
      'calorie', 'calories', 'carbohydrate', 'carbohydrates', 'carb', 'carbs',
      'protein', 'fat', 'fiber', 'sodium'
    ]);

    nutritionLines.forEach(function(line) {
      line.split('|').forEach(function(part) {
        const match = part.trim().match(/^([^:]+):\s*([0-9][0-9,]*(?:\.[0-9]+)?)/);
        if (!match) return;

        const key = match[1].trim().toLowerCase();
        if (!RECOGNIZED.has(key)) return;
        const value = Math.min(Math.max(parseFloat(match[2].replace(/,/g, '')) || 0, 0), 99999);

        if (/^calories?$/.test(key)) nutrition.calories = value;
        else if (/^(carbohydrates?|carbs?)$/.test(key)) nutrition.carbs = value;
        else if (/^protein$/.test(key)) nutrition.protein = value;
        else if (/^fat$/.test(key)) nutrition.fat = value;
        else if (/^fiber$/.test(key)) nutrition.fiber = value;
        else if (/^sodium$/.test(key)) nutrition.sodium = value;
      });
    });

    return nutrition.calories ? nutrition : null;
  }

  let name = '';
  for (const line of lines) {
    const clean = line.replace(/[*_#]+/g, '').trim();
    if (clean.length > 3 && !/^(ingredients?|instructions?|directions?|method|notes?|tips?|print|jump|servings?|serves?|prep|cook|total|yield|calories|nutrition)/i.test(clean)) {
      name = clean;
      break;
    }
  }

  let servings = 4;
  const servMatch = text.match(/\b(?:serves?|makes?|yields?|servings?)[:\s]+(\d+)/i) ||
                    text.match(/(\d+)\s+(?:serving|portion|yield)s?\b/i);
  if (servMatch) servings = parseInt(servMatch[1]);

  function extractMins(re) {
    const m = text.match(re);
    if (!m) return 0;
    return /hr|hour/i.test(m[2]) ? parseInt(m[1]) * 60 : parseInt(m[1]);
  }
  const prepTime = extractMins(/prep(?:aration)?\s*(?:time)?[:\s]+(\d+)\s*(hr|hour|min)/i) || 15;
  const cookTime = extractMins(/cook(?:ing)?\s*(?:time)?[:\s]+(\d+)\s*(hr|hour|min)/i) || 30;

  // Recognized recipe metadata headings (Equipment/Effort/Active Time/Tags/Meal
  // Balance). A heading requires a literal colon right after the label, so prose
  // like "Effort is minimal" or "Use a pan" never gets mistaken for one — only
  // "Effort:" (alone, or with an inline value) does.
  const metaHeadingDefs = [
    { key: 'equipment', re: /^equipment\s*:\s*(.*)$/i },
    { key: 'effort', re: /^effort\s*:\s*(.*)$/i },
    { key: 'activeTime', re: /^active\s*time\s*:\s*(.*)$/i },
    { key: 'tags', re: /^tags?\s*:\s*(.*)$/i },
    { key: 'mealBalance', re: /^meal\s*balance\s*:\s*(.*)$/i }
  ];
  function matchMetaHeading(line) {
    for (let h = 0; h < metaHeadingDefs.length; h++) {
      const m = line.match(metaHeadingDefs[h].re);
      if (m) return { key: metaHeadingDefs[h].key, value: m[1].trim() };
    }
    return null;
  }

  let mode = 'none';
  const ingredientLines = [];
  const instructionLines = [];
  const metaLines = { equipment: [], effort: [], activeTime: [], tags: [], mealBalance: [] };
  let nutritionStartIndex = -1;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];

    // A recognized metadata heading always terminates whatever section (including
    // Instructions) came before it, so Equipment/Effort/Tags never become
    // trailing "instructions" again.
    const metaHeading = matchMetaHeading(line);
    if (metaHeading) {
      mode = 'meta:' + metaHeading.key;
      if (metaHeading.value) metaLines[metaHeading.key].push(metaHeading.value);
      continue;
    }
    if (/^ingredients?[:\s]*$/i.test(line)) { mode = 'ingredients'; continue; }
    if (/^(?:instructions?|directions?|method|how to make|steps?|procedure)[:\s]*$/i.test(line)) { mode = 'instructions'; continue; }

    if (mode.indexOf('meta:') === 0) {
      metaLines[mode.slice(5)].push(line);
      continue;
    }

    if (mode === 'ingredients') {
      if (/^[A-Z][A-Z\s]{3,}[:\s]*$/.test(line) && line.length < 35) {
        if (/^(?:instructions?|directions?|method|how to|steps?)/i.test(line)) mode = 'instructions';
        continue;
      }
      const clean = line.replace(/^[-*]\s*/, '').replace(/^\d+\.\s*/, '').trim();
      if (clean) ingredientLines.push(clean);
    } else if (mode === 'instructions') {
      if (instructionStopRe.test(line)) {
        if (nutritionHeaderRe.test(line)) nutritionStartIndex = i + 1;
        mode = 'none';
        continue;
      }
      if (/^[A-Z][A-Z\s]{3,}[:\s]*$/.test(line) && line.length < 35) continue;
      const clean = line.replace(/^[-*]\s*/, '').trim();
      if (clean) instructionLines.push(clean);
    }
  }

  if (ingredientLines.length === 0) {
    for (const line of lines) {
      if (/^[\d]/.test(line) && /\d+\s+\w/.test(line)) {
        ingredientLines.push(line.replace(/^[-*]\s*/, '').trim());
      }
    }
  }
  if (instructionLines.length === 0) {
    for (const line of lines) {
      if (/^\d+[.)]\s/.test(line)) instructionLines.push(line);
    }
  }

  const ingredients = ingredientLines.map(parseIngredientLine).filter(Boolean);
  const instructions = instructionLines.join('\n');
  const category = guessRecipeCategory(name);
  const parsed = { name, servings, prepTime, cookTime, category, ingredients, instructions };
  const nutritionPerServing = nutritionStartIndex >= 0 ? parseNutritionLines(lines.slice(nutritionStartIndex)) : null;
  if (nutritionPerServing && nutritionPerServing.calories) parsed.nutritionPerServing = nutritionPerServing;

  // Map recognized metadata sections onto the existing recipe.equipment /
  // .effort / .activeTime / .tags / .mealBalance fields, reusing the same
  // canonical vocab + normalizers the manual recipe form and normalizeRecipeMeta()
  // already use. Unrecognized tokens are dropped rather than invented as enums.
  function looseSlug(text) {
    return String(text == null ? '' : text).trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
  }
  function metaTokens(rawLines) {
    return rawLines.join(', ').split(',').map(function(s) { return looseSlug(s); }).filter(Boolean);
  }

  parsed.equipment = normalizeSlugList(metaTokens(metaLines.equipment), EQUIPMENT_BY_ID);
  parsed.tags = normalizeSlugList(metaTokens(metaLines.tags), TAG_BY_ID);
  parsed.effort = normalizeEffort(looseSlug(metaLines.effort.join(' ')));

  const activeTimeMatch = metaLines.activeTime.join(' ').trim().match(/^(\d+(?:\.\d+)?)/);
  parsed.activeTime = activeTimeMatch ? normalizeActiveTime(activeTimeMatch[1]) : null;

  const mealBalanceTokens = metaTokens(metaLines.mealBalance);
  parsed.mealBalance = {
    protein: mealBalanceTokens.indexOf('protein') >= 0,
    vegetables: mealBalanceTokens.indexOf('vegetable') >= 0 || mealBalanceTokens.indexOf('vegetables') >= 0 ||
                mealBalanceTokens.indexOf('veggie') >= 0 || mealBalanceTokens.indexOf('veggies') >= 0,
    carb: mealBalanceTokens.indexOf('carb') >= 0 || mealBalanceTokens.indexOf('carbs') >= 0 ||
          mealBalanceTokens.indexOf('carbohydrate') >= 0 || mealBalanceTokens.indexOf('carbohydrates') >= 0
  };

  return parsed;
}

function parseFraction(str) {
  str = str.trim();
  const mixed = str.match(/^(\d+)\s+(\d+)\/(\d+)$/);
  if (mixed) return parseInt(mixed[1]) + parseInt(mixed[2]) / parseInt(mixed[3]);
  const frac = str.match(/^(\d+)\/(\d+)$/);
  if (frac) return parseInt(frac[1]) / parseInt(frac[2]);
  return parseFloat(str) || 1;
}

function normalizeUnicodeFractions(line) {
  return String(line || '')
    .replace(/(\d)\s*½/g, '$1 1/2')
    .replace(/(\d)\s*¼/g, '$1 1/4')
    .replace(/(\d)\s*¾/g, '$1 3/4')
    .replace(/(\d)\s*⅓/g, '$1 1/3')
    .replace(/(\d)\s*⅔/g, '$1 2/3')
    .replace(/(\d)\s*⅛/g, '$1 1/8')
    .replace(/½/g, '1/2')
    .replace(/¼/g, '1/4')
    .replace(/¾/g, '3/4')
    .replace(/⅓/g, '1/3')
    .replace(/⅔/g, '2/3')
    .replace(/⅛/g, '1/8');
}

function normalizeUnit(raw) {
  return MealPrepShoppingRead.normalizeUnit(raw);
}

function guessIngredientCategory(name) {
  const n = name.toLowerCase();
  if (/chicken|pork|beef|fish|tilapia|bangus|milkfish|shrimp|prawn|squid|crab|tuna|salmon|egg|tofu|meat|liver|sardine|galunggong|baboy|manok|baka/.test(n)) return 'Protein';
  if (/garlic|onion|ginger|tomato|potato|carrot|bell pepper|celery|cabbage|kangkong|sitaw|okra|eggplant|ampalaya|pechay|mushroom|broccoli|leek|chili|spinach|bok choy|kalabasa|squash|sibuyas|kamatis|kintsay/.test(n)) return 'Vegetable';
  if (/milk|cream|cheese|butter|yogurt|condensed|evaporated/.test(n)) return 'Dairy';
  if (/rice|flour|bread|pasta|noodles|corn|oats|pancit|bihon|sotanghon|canton|miki|wheat/.test(n)) return 'Grain';
  if (/banana|mango|calamansi|lemon|lime|apple|orange|pineapple|coconut|avocado|papaya|jackfruit|langka/.test(n)) return 'Fruit';
  return 'Pantry';
}

function guessRecipeCategory(name) {
  const n = name.toLowerCase();
  if (/breakfast|oatmeal|toast|pancake|tapsilog|longsilog|tocilog/.test(n)) return 'Breakfast';
  if (/salad|dip|side/.test(n)) return 'Snack';
  if (/cake|cookie|brownie|pudding|leche flan|maja|kalamay|polvoron|pie|dessert/.test(n)) return 'Dessert';
  return 'Main Dish';
}

function parseIngredientLine(line) {
  line = normalizeUnicodeFractions(line);
  line = line.replace(/Â¼/g,'1/4').replace(/Â½/g,'1/2').replace(/Â¾/g,'3/4')
             .replace(/â…“/g,'1/3').replace(/â…”/g,'2/3').replace(/â…›/g,'1/8');

  const units = 'cups?|tbsp|tablespoons?|tsp|teaspoons?|lbs?|pounds?|oz|ounces?|grams?|g|kg|kilos?|kilograms?|ml|milliliters?|L|liters?|litres?|stalks?|stems?|cloves?|cans?|packs?|packets?|bunches?|pieces?|pcs|slices?|heads?|inches?|whole';
  const re = new RegExp('^(\\d+\\s+\\d+\\/\\d+|\\d+\\/\\d+|\\d+(?:\\.\\d+)?)\\s+(' + units + ')\\.?\\s+(.+)', 'i');

  const m1 = line.match(re);
  if (m1) {
    const ingName = m1[3].replace(/[,;(].*/, '').trim();
    return { quantity: parseFraction(m1[1]), unit: normalizeUnit(m1[2]), name: ingName, category: guessIngredientCategory(ingName) };
  }

  const m2 = line.match(/^(\d+(?:\.\d+)?|\d+\/\d+|\d+\s+\d+\/\d+)\s+(.+)/);
  if (m2) {
    const ingName = m2[2].replace(/[,;(].*/, '').trim();
    return { quantity: parseFraction(m2[1]), unit: 'pieces', name: ingName, category: guessIngredientCategory(ingName) };
  }

  // No clean leading quantity (a range like "1-1.5", "Juice of 1-2 lemons", or a
  // bare ingredient name like "Salt"). Fabricating quantity=1/unit=pieces here
  // used to poison nutrition math with a false amount; an unresolved amount must
  // stay unresolved rather than becoming a confident lie.
  if (line.length > 1 && line.length < 80) {
    return { quantity: null, unit: '', name: line, category: guessIngredientCategory(line) };
  }

  return null;
}

// â”€â”€ Pantry Tracker â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

// The available kitchen records behind a Shop row's "In stock" label.
function pantryMatchesForShop(name) {
  return AppState.pantry.filter(p => ingredientNamesMatch(name, p.name) && pantryLotAvailable(p));
}

function isInPantry(name) {
  return pantryMatchesForShop(name).length > 0;
}

// Common household staples for one-tap pantry adding (PH context).
var COMMON_PANTRY_STAPLES = ['Rice', 'Garlic', 'Onion', 'Cooking Oil', 'Soy Sauce', 'Fish Sauce', 'Vinegar', 'Salt', 'Sugar', 'Black Pepper', 'Eggs', 'Ginger'];
var PANTRY_STORAGE_OPTIONS = [['fridge', 'Fridge'], ['freezer', 'Freezer'], ['counter', 'Counter']];
var pantrySelectMode = false;
var pantrySelectedIds = new Set();

function normalizePantrySelection() {
  var existing = {};
  (AppState.pantry || []).forEach(function(p) { existing[String(p.id)] = true; });
  Array.from(pantrySelectedIds).forEach(function(id) {
    if (!existing[id]) pantrySelectedIds.delete(id);
  });
}

function renderPantryBulkActions() {
  normalizePantrySelection();
  var toggle = document.getElementById('pantry-select-toggle');
  if (toggle) {
    toggle.textContent = pantrySelectMode ? 'Done' : 'Select';
    toggle.disabled = (AppState.pantry || []).length === 0;
    toggle.classList.toggle('active', pantrySelectMode);
  }

  var bar = document.getElementById('pantry-bulk-actions');
  if (!bar) return;
  var ids = Array.from(pantrySelectedIds);
  if (!pantrySelectMode || ids.length === 0) {
    bar.classList.add('hidden');
    bar.innerHTML = '';
    return;
  }

  var storageOpts = PANTRY_STORAGE_OPTIONS.map(function(w) {
    return '<option value="' + w[0] + '">' + w[1] + '</option>';
  }).join('');
  bar.classList.remove('hidden');
  bar.innerHTML = '<span class="pantry-bulk-count">' + ids.length + ' selected</span>' +
    '<label class="pantry-bulk-move">Move to <select id="pantry-bulk-storage">' + storageOpts + '</select></label>' +
    '<button class="btn btn--secondary btn--sm" onclick="moveSelectedPantryItems()">Move</button>' +
    '<button class="btn btn--outline btn--sm pantry-bulk-delete" onclick="deleteSelectedPantryItems()">Delete</button>' +
    '<button class="btn btn--ghost btn--sm" onclick="exitPantrySelectMode()">Cancel</button>';
}

// Only a passed printed use-by date qualifies for pantry bulk removal.
function getExpiredPantryItems() {
  return (AppState.pantry || []).filter(function(item) {
    var signal = pantryDateSignal(item);
    return signal.kind === 'expired' && !signal.safety && !isKeptToday(item);
  });
}

function renderPantryClearExpiredButton() {
  var btn = document.getElementById('pantry-clear-expired');
  if (!btn) return;
  btn.classList.toggle('hidden', getExpiredPantryItems().length === 0);
}

function togglePantrySelectMode() {
  pantrySelectMode = !pantrySelectMode;
  pantrySelectedIds.clear();
  renderPantry();
}

function exitPantrySelectMode() {
  pantrySelectMode = false;
  pantrySelectedIds.clear();
  renderPantry();
}

function togglePantrySelected(id) {
  if (!pantrySelectMode) return;
  id = String(id);
  if (pantrySelectedIds.has(id)) pantrySelectedIds.delete(id);
  else pantrySelectedIds.add(id);
  renderPantry();
}

// A move out of the fridge or counter must not clear a past fridge safety limit (D-094: such food
// cannot be frozen). A counter lot is read as a fridge lot, so going through the counter is no way
// round. A lot already in the freezer is not judged here.
function pantryMoveBlocked(p, storage) {
  var from = p.storage || inferStorage(p.name, p.category);
  if (storage === 'fridge' || storage === from || from === 'freezer') return false;
  var safety = pantryFridgeSafety(Object.assign({}, p, { storage: 'fridge' }));
  return !!safety && (safety.daysLeft < 0 || !!safety.unsafeBeforeFreeze);
}

function showPantryMoveRefusal(lots) {
  showErrorMessage('Not moved: ' + lots.map(function(p) { return p.name; }).join(', ') +
    (lots.length === 1 ? ' is past its' : ' are past their') + ' fridge safety limit. Moving does not make food safe.');
}

function applyPantryStorage(p, storage) {
  p.storage = storage;
  stampUpdated(p);
}

function moveSelectedPantryItems() {
  var select = document.getElementById('pantry-bulk-storage');
  var storage = select ? select.value : 'fridge';
  var ids = Array.from(pantrySelectedIds);
  if (ids.length === 0) return;
  var refused = [];
  ids.forEach(function(id) {
    var p = AppState.pantry.find(function(x) { return String(x.id) === id; });
    if (!p) return;
    if (pantryMoveBlocked(p, storage)) refused.push(p);
    else applyPantryStorage(p, storage);
  });
  pantrySelectMode = false;
  pantrySelectedIds.clear();
  saveData();
  renderPantry();
  refreshFreshnessAlerts();
  if (refused.length) showPantryMoveRefusal(refused);
}

function deleteSelectedPantryItems() {
  var ids = Array.from(pantrySelectedIds);
  if (ids.length === 0) return;
  if (AppState.pantry.some(p => pantrySelectedIds.has(String(p.id)) && pantryDateSignal(p).safety)) {
    showErrorMessage('Use Remove on each item with a fridge safety warning.');
    return;
  }
  var selected = {};
  ids.forEach(function(id) { selected[String(id)] = true; });
  var when = new Date().toISOString();
  ids.forEach(function(id) { writeTombstone('pantry', id, when); });
  AppState.pantry = AppState.pantry.filter(function(p) { return !selected[String(p.id)]; });
  pantrySelectMode = false;
  pantrySelectedIds.clear();
  snapshotIdBaseline();
  saveData();
  renderPantry();
  refreshFreshnessAlerts();
  renderGroceryList();
}

function clearExpiredPantryItems() {
  var expired = getExpiredPantryItems().map(function(p) { return attentionEntry('pantry', p); });
  if (expired.length === 0) return;

  confirmExpiredRemoval('Clear expired items?', expired,
    function() {
      var expiredIds = new Set();
      var when = new Date().toISOString();
      expired.forEach(function(item) {
        expiredIds.add(String(item.id));
        writeTombstone('pantry', item.id, when);
      });
      AppState.pantry = AppState.pantry.filter(function(item) {
        return !expiredIds.has(String(item.id));
      });
      pantrySelectMode = false;
      pantrySelectedIds.clear();
      snapshotIdBaseline();
      saveData();
      renderPantry();
      refreshFreshnessAlerts();
      renderGroceryList();
    }
  );
}


function renderPantry() {
  return withHouseholdRender(renderPantryContent);
}

function renderPantryContent() {
  const list = document.getElementById('pantry-list');
  const count = document.getElementById('pantry-count');
  if (!list) return;
  renderStockHealth();

  const n = AppState.pantry.length;
  count.textContent = n > 0 ? '(' + n + ' item' + (n !== 1 ? 's' : '') + ')' : '';
  if (n === 0) {
    pantrySelectMode = false;
    pantrySelectedIds.clear();
  }
  renderPantryBulkActions();
  renderPantryClearExpiredButton();

  // Real-time search: filters the pantry view by name (renderPantry is the renderer, re-run on input).
  const searchWrap = document.getElementById('pantry-search-wrap');
  const searchEl = document.getElementById('pantry-search');
  const q = searchEl ? searchEl.value.trim().toLowerCase() : '';
  const searching = q.length > 0;

  if (n === 0) {
    if (searchWrap) searchWrap.classList.add('hidden');   // nothing to search yet
    list.innerHTML = emptyState('package', 'Your pantry is empty', 'Add ingredients you already have at home — cooking a recipe then deducts from your stock and tracks freshness.');
    return;
  }
  if (searchWrap) searchWrap.classList.remove('hidden');

  var expiredCount = 0, checkCount = 0, expiringCount = 0, lowCount = 0;
  AppState.pantry.forEach(function(p) {
    if (isStaple(p) && p.stockLevel === 'low') lowCount++;
    var kind = pantryDateSignal(p).kind;
    if (kind === 'expired') expiredCount++;
    else if (kind === 'check' && !isKeptToday(p)) checkCount++;
    else if (kind === 'use-soon') expiringCount++;
  });
  var banner = '';
  if (expiredCount || checkCount || expiringCount || lowCount) {
    var parts = [];
    if (expiredCount) parts.push('<span class="fresh-dot fdot-red"></span> ' + expiredCount + ' expired');
    if (checkCount) parts.push('<span class="fresh-dot fdot-amber"></span> ' + checkCount + ' to check');
    if (expiringCount) parts.push('<span class="fresh-dot fdot-amber"></span> ' + expiringCount + ' expiring soon');
    if (lowCount) parts.push('<span class="fresh-dot fdot-amber"></span> ' + lowCount + ' running low');
    banner = '<div class="pantry-fresh-summary ' + (expiredCount ? 'fresh-expired' : 'fresh-warn') + '">' +
             parts.join(' • ') + '</div>';
  }

  function effStorage(p) { return p.storage || inferStorage(p.name, p.category); }

  // Build a compact row + collapsible edit panel per item.
  function buildPantryItem(p) {
    var signal = pantryDateSignal(p);
    var useBy = pantryUseByInfo(p, signal);
    // The safety limit is shown when it ends no later than the shelf-life estimate.
    if (useBy && signal.daysLeft != null && useBy.daysLeft > signal.daysLeft) useBy = null;
    var fs = freshnessStatus(useBy ? useBy.daysLeft : signal.daysLeft);
    if (signal.safety) fs = { cls: 'fresh-expired fresh-safety', icon: '<span class="fresh-dot"></span>', label: pantrySafetyLabel(signal) };
    else if (signal.kind === 'check') fs = checkFreshnessStatus(pantryCheckLabel(signal));
    else if (signal.daysLeft < 0 && !signal.printed) fs = checkFreshnessStatus('Estimated window passed');
    var staple = isStaple(p);
    var k = lookupPantryKnowledge(p.name); // only show guide for recognized items
    var safeId = String(p.id).replace(/[^a-zA-Z0-9_-]/g, '_');
    var expiryMode = p.dateMode === 'expiry';
    var dateVal = expiryMode ? (p.expiryDate || '') : (p.purchaseDate || '');
    var storage = effStorage(p);
    var idArg = escJAttr(p.id); // stored ids are untrusted (imports, synced records)

    // Stock badge — staples cycle on tap; countables show qty read-only in row
    var stockBadge;
    if (staple) {
      var lvl = p.stockLevel || 'empty';
      var lblMap = { empty: '—', full: 'Full', ok: 'OK', low: 'Low' };
      stockBadge = '<button class="pt-level pt-level--' + escapeHtml(lvl) + '" onclick="event.stopPropagation();cycleStapleLevel(\'' + idArg + '\')" title="Tap to cycle">' + escapeHtml(lblMap[lvl]) + '</button>';
    } else {
      var qty = p.quantity != null ? p.quantity : null;
      stockBadge = qty !== null
        ? '<span class="pi-qty">' + escapeHtml(String(qty)) + (p.unit ? ' ' + escapeHtml(p.unit) : '') + '</span>'
        : '<span class="pi-qty pi-qty--empty">—</span>';
    }

    var freshBadge = fs.label ? '<span class="pantry-fresh-badge ' + fs.cls + '">' + fs.icon + ' ' + fs.label + '</span>' : '';

    // Absolute date, shown as its own concept next to the relative "3d left".
    // A printed expiry is the user's own truth and says "Expires"; a date the app
    // worked out from bought-date + shelf life says "Best by", because calling an
    // estimate an expiry date would claim a certainty this app does not have.
    var exp = pantryExpiryInfo(p);
    var dateChip = '';
    if (useBy) {
      dateChip = '<span class="pi-date" title="Safe fridge limit: ' + escapeHtml(String(useBy.limitDays)) + ' days">Use by ' + escapeHtml(formatShortDate(useBy.date)) + '</span>';
    } else if (exp) {
      var dateLabel = (signal.bestBefore ? 'Best before ' : exp.printed ? 'Expires ' : 'Best by ') + formatShortDate(exp.date);
      var dateTitle = exp.printed
        ? (signal.bestBefore ? 'Printed best-before date you entered' : 'Printed expiry date you entered')
        : 'Estimated: bought ' + formatShortDate(p.purchaseDate) + ' + ' + exp.shelfLifeDays + '-day shelf life';
      dateChip = '<span class="pi-date' + (exp.printed ? ' pi-date--printed' : '') +
                 '" title="' + escapeHtml(dateTitle) + '">' + escapeHtml(dateLabel) + '</span>';
    }

    var whereOpts = PANTRY_STORAGE_OPTIONS.map(function(w) {
      return '<option value="' + w[0] + '"' + (storage === w[0] ? ' selected' : '') + '>' + w[1] + '</option>';
    }).join('');
    var selected = pantrySelectedIds.has(String(p.id));
    var selectBox = pantrySelectMode
      ? '<input type="checkbox" class="pi-select-checkbox" ' + (selected ? 'checked ' : '') +
        'onclick="event.stopPropagation();togglePantrySelected(\'' + idArg + '\')" aria-label="Select ' + escapeHtml(p.name) + '">'
      : '';
    var rowClick = pantrySelectMode ? 'togglePantrySelected(\'' + idArg + '\')' : 'togglePantryExpand(\'' + safeId + '\')';
    var removeClick = signal.safety ? 'removeAttentionItem(\'pantry\',\'' + idArg + '\')'
      : 'removeFromPantry(\'' + idArg + '\')';

    var stockEdit = !staple
      ? '<div class="pi-field"><span class="pi-field-label">Qty</span>' +
        '<input class="pt-stock" type="number" min="0" step="0.01" placeholder="—" value="' + (p.quantity != null ? escapeHtml(String(p.quantity)) : '') + '" onchange="updatePantryQty(\'' + idArg + '\', this.value)">' +
        (p.unit ? '<span class="pt-unit">' + escapeHtml(p.unit) + '</span>' : '') + '</div>'
      : '';

    var guideHtml = k
      ? '<div class="pi-guide">' +
        '<button class="pt-guide-btn" onclick="togglePantryGuide(\'' + safeId + '\')">' + icon('book-open') + ' Storage guide</button>' +
        '<div class="pantry-detail-rows hidden" id="ptdetail-' + safeId + '">' +
        '<div class="pantry-detail-row"><b>' + icon('package') + ' How to store:</b> ' + k.store + '</div>' +
        '<div class="pantry-detail-row"><b>' + icon('triangle-alert') + ' Signs it\'s bad:</b> ' + k.spoilage + '</div>' +
        (k.tip ? '<div class="pantry-detail-row pantry-tip">' + k.tip + '</div>' : '') +
        '</div></div>'
      : '';

    return '<div class="pi-item' + (selected ? ' pi-item--selected' : '') + '">' +
      '<div class="pi-row' + (pantrySelectMode ? ' pi-row--selecting' : '') + '" onclick="' + rowClick + '">' +
        selectBox +
        '<div class="pi-main">' +
          '<span class="pi-name">' + escapeHtml(p.name) + '</span>' +
          dateChip +
        '</div>' +
        '<div class="pi-badges">' + stockBadge + freshBadge + '</div>' +
        (pantrySelectMode ? '' : '<span class="pi-chevron">' + icon('chevron-right') + '</span>') +
      '</div>' +
      '<div class="pi-expand hidden" id="piexp-' + safeId + '">' +
        stockEdit +
        '<div class="pi-field"><span class="pi-field-label">Where</span>' +
          '<select class="pt-where" onchange="setPantryStorage(\'' + idArg + '\', this.value)">' + whereOpts + '</select></div>' +
        '<div class="pi-field pi-field--date"><span class="pi-field-label">Date</span>' +
          '<input class="pt-date" type="date" value="' + escapeHtml(dateVal) + '" onchange="updatePantryDate(\'' + idArg + '\', this.value)">' +
          '<button class="pt-datemode" onclick="togglePantryDateMode(\'' + idArg + '\')">' + (signal.bestBefore ? 'printed' : expiryMode ? 'expires' : 'bought') + '</button>' +
          (expiryMode ? '<select class="pt-date-kind" aria-label="Printed date type" onchange="updatePantryPrintedDateKind(\'' + idArg + '\', this.value)">' +
            '<option value="use-by">Use by / expiry</option><option value="best-before"' + (signal.bestBefore ? ' selected' : '') + '>Best before</option></select>' : '') +
          '</div>' +
        (signal.safety ? '<div class="pt-unit">' + THAWED_FOOD_DATE_HELP + '</div>' : '') +
        '<label class="pi-field pi-staple-label"><span class="pi-field-label">Staple</span>' +
          '<input type="checkbox" ' + (staple ? 'checked' : '') + ' onchange="togglePantryStaple(\'' + idArg + '\', this.checked)">' +
          '<span class="pt-unit">not deducted when cooking</span></label>' +
        guideHtml +
        '<div class="pi-footer">' +
          '<button class="btn btn--outline btn--sm pi-remove-btn" onclick="' + removeClick + '">Remove</button>' +
        '</div>' +
      '</div>' +
    '</div>';
  }

  var groups = [
    { key: 'fridge', label: icon('refrigerator') + ' In the Fridge' },
    { key: 'freezer', label: icon('snowflake') + ' In the Freezer' },
    { key: 'counter', label: icon('archive') + ' Counter / Pantry' }
  ];

  var html = searching ? '' : banner;   // hide the kitchen-wide freshness summary while searching
  var matched = 0;
  groups.forEach(function(g) {
    var items = AppState.pantry.filter(function(p) {
        return effStorage(p) === g.key && (!searching || p.name.toLowerCase().includes(q));
      })
      .sort(function(a, b) {
        // Items added in the last 5 minutes float to the top (newest first).
        var RECENT_MS = 5 * 60 * 1000;
        var now = Date.now();
        var aNew = (now - Number(a.id)) < RECENT_MS;
        var bNew = (now - Number(b.id)) < RECENT_MS;
        if (aNew !== bNew) return aNew ? -1 : 1;
        if (aNew && bNew) return Number(b.id) - Number(a.id);
        return a.name.localeCompare(b.name);
      });
    if (items.length === 0) return;
    matched += items.length;
    html += '<div class="fridge-subsection-title">' + g.label +
            ' <span class="fridge-subsection-count">(' + items.length + ')</span></div>';
    html += '<div class="pi-list">' + items.map(buildPantryItem).join('') + '</div>';
  });
  if (searching && matched === 0) {
    list.innerHTML = emptyState('search', 'No matches',
      'Nothing in your kitchen matches “' + escapeHtml(searchEl.value.trim()) +
      '”. Try another word, or add it with <b>+ Add</b> above.');
    return;
  }
  replaceListIfChanged(list, [html], () => { list.innerHTML = html; });
}

function setPantryStorage(id, storage) {
  var p = AppState.pantry.find(function(x) { return String(x.id) === String(id); });
  if (!p) return;
  if (pantryMoveBlocked(p, storage)) {
    showPantryMoveRefusal([p]);
    renderPantryKeepOpen();   // puts the selector back to the saved place
    return;
  }
  applyPantryStorage(p, storage);
  saveData();
  renderPantryKeepOpen();
}

// The fridge limit this lot would lose as a staple, else null (a staple is not classed as
// perishable, so some lots lose their limit). Freezer lots and lots with storage history are
// read as fridge lots, because the limit applies again once they are there. A counter lot with
// no history is shelf-stable and has no limit to lose.
function fridgeLimitLostByStaple(p) {
  var counter = (p.storage || inferStorage(p.name, p.category)) === 'counter';
  if (counter && !MealPrepFoodSafety.pantryHasStorageHistory(p)) return null;
  var lot = Object.assign({}, p, { storage: 'fridge' });
  var before = pantryFridgeSafety(lot);
  if (!before) return null;
  var after = pantryFridgeSafety(Object.assign(lot, { staple: true }));
  return !after || after.limitDays > before.limitDays ? before : null;
}

function togglePantryStaple(id, checked) {
  var p = AppState.pantry.find(function(x) { return String(x.id) === String(id); });
  if (!p) return;
  var lost = checked ? fridgeLimitLostByStaple(p) : null;
  if (lost) {
    showErrorMessage('Staple not ticked: ' + p.name + ' has a ' + lost.limitDays + '-day fridge safety limit, and a staple would lose it.');
    renderPantryKeepOpen();   // puts the checkbox back to the saved state
    return;
  }
  p.staple = !!checked;
  syncStapleToGrocery(p);   // un-stapling clears any auto "running low" entry
  stampUpdated(p);
  saveData();
  renderPantryKeepOpen();
  renderGroceryList();
}

function shouldRestockStaple(p) {
  return MealPrepShoppingRead.shouldRestockStaple(p);
}

// Keep an existing restock row stable until the staple or the shopping list changes.
function syncStapleToGrocery(p) {
  var rows = AppState.groceryList;
  var name = p.name.toLowerCase();
  var ownsRestock = row => row.fromStaple && row.name.toLowerCase() === name;
  var inList = rows.some(row => !row.checked && !ownsRestock(row) && groceryRowsEquivalent(row, p));
  // Duplicate lots of one staple share a row. A later Full lot cannot remove it.
  var restockLots = AppState.pantry.filter(lot => lot !== p && lot.name.toLowerCase() === name && shouldRestockStaple(lot));
  if (shouldRestockStaple(p)) restockLots.push(p);
  var shouldBeInList = restockLots.length > 0;
  var existing = shouldBeInList && !inList ? rows.find(row => !row.checked && ownsRestock(row)) : null;
  var obsolete = rows.filter(row => ownsRestock(row) && row !== existing);
  var changed = obsolete.length > 0;
  if (changed) AppState.groceryList = rows.filter(row => !obsolete.includes(row));

  if (shouldBeInList && !inList) {
    var empty = restockLots.some(lot => lot.stockLevel === 'empty');
    var source = empty ? 'Out' : 'Running low';
    var reason = empty ? 'out of stock' : 'low stock';
    if (!existing) {
      AppState.groceryList.push({
        id: Date.now() + Math.random(),
        name: p.name,
        category: p.category || 'Pantry',
        quantity: null,
        unit: p.unit || '',
        sources: [source],
        checked: false,
        custom: true,
        fromStaple: true,
        suggested: true,
        suggestedReason: reason
      });
      changed = true;
    } else if (existing.sources?.[0] !== source || existing.suggestedReason !== reason) {
      existing.sources = [source];
      existing.suggestedReason = reason;
      changed = true;
    }
  }
  if (p.suggestDismissed && p.stockLevel !== 'empty' && (!isStaple(p) || p.stockLevel !== 'low')) {
    // A restock clears dismissal so the next dip can suggest the staple again.
    delete p.suggestDismissed;
    changed = true;
  }
  if (obsolete.some(row => row.plannedNeed)) generateGroceryList();
  return changed;
}

// ── Grocery → Inventory ──────────────────────────────────────────────
// Checking an item off the shopping list is the only signal we get from the
// store, so it has to be enough on its own: no modal, no quantity prompt, no
// date entry. Everything else is inferred exactly the way a manual pantry add
// infers it. See DECISIONS D-057.

// Exact (case-insensitive) name match. Deliberately NOT findPantryMatch()'s
// fuzzy match: buying "Chicken" must never fold into a "Chicken Breast" record
// the user maintains separately.
function findPantryByExactName(name) {
  var n = (name || '').toLowerCase().trim();
  if (!n) return null;
  return AppState.pantry.find(function(p) {
    return (p.name || '').toLowerCase().trim() === n;
  }) || null;
}

// Whether a purchase can safely fold into an existing record. Two cases stay
// separate because merging them would lie about freshness:
//   - the record tracks a printed expiry date (that date belongs to one pack)
//   - the record is already expired (merging would silently revive old food)
function canMergePurchase(p) {
  if (!p || pantryDateSignal(p).kind === 'expired') return false;
  if (isStaple(p)) return true;               // staples carry a level, not a date
  if (p.dateMode === 'expiry') return false;
  var dl = pantryDaysLeft(p);
  return !(dl != null && dl < 0);
}

// Same unit, or one side doesn't track a unit at all. Deliberately NO conversion:
// this app has no canonical unit-conversion helper for pantry quantities —
// unitConvertFactor() belongs to the price path and getUnitConversion() silently
// returns 1 for anything it doesn't recognise — and "500 g + 1 kg = 501 g" is exactly
// the invented number inventory truth exists to prevent. Different units stay separate.
// See DECISIONS D-069.
function unitsMergeable(a, b) {
  var ua = String(a == null ? '' : a).trim().toLowerCase();
  var ub = String(b == null ? '' : b).trim().toLowerCase();
  return !ua || !ub || ua === ub;
}

// canMergePurchase() judges the EXISTING record alone. This adds the three facts only
// the incoming purchase knows, each of which would make a merge lie:
//   - the purchase carries its own printed expiry (that date belongs to ITS pack, and
//     one record cannot honestly hold two expiry dates — see DECISIONS D-069)
//   - the units don't match and this app cannot safely convert them
//   - the purchase is explicitly destined for different storage than the record's
// Staples are exempt: they carry a level, not a quantity, unit or date.
function canMergePurchaseInto(existing, purchase) {
  if (!canMergePurchase(existing)) return false;
  if (isStaple(existing)) return true;
  var pur = purchase || {};
  if (pur.expiryDate) return false;
  if (!unitsMergeable(existing.unit, pur.unit)) return false;
  if (pur.storage && pur.storage !== (existing.storage || inferStorage(existing.name, existing.category))) return false;
  return true;
}

// First exact-name record this purchase can safely fold into. A plain
// findPantryByExactName() returns whichever copy sorts first, so with a printed-expiry
// Eggs record sitting in front of a mergeable bought-date one, every future purchase
// would spawn yet another record instead of topping up the one it belongs in.
function findMergeableStock(name, purchase) {
  var n = (name || '').toLowerCase().trim();
  if (!n) return null;
  return AppState.pantry.find(function(p) {
    return (p.name || '').toLowerCase().trim() === n && canMergePurchaseInto(p, purchase);
  }) || null;
}

// Fold a purchase into an existing record IN PLACE. Never rebuilds the record, so the
// id, name, category, dates, storage and staple state all survive untouched — only the
// stock level or the quantity changes. Callers must have cleared canMergePurchaseInto()
// first. Returns the same receipt shape stockPurchasedGroceryItem() has always returned,
// so unstockPurchasedGroceryItem() can still reverse it exactly.
function applyPurchaseToStock(existing, purchase) {
  var pur = purchase || {};
  if (isStaple(existing)) {
    var prevLevel = existing.stockLevel;
    existing.stockLevel = 'full';
    delete existing.suggestDismissed;
    syncStapleToGrocery(existing);   // drops the auto "Running low" shopping row
    stampUpdated(existing);
    return { mode: 'staple', pantryId: existing.id, prevLevel: prevLevel };
  }
  // Quantities only add up when BOTH sides are known. If either is unknown the
  // result stays unknown — an approximate "we have some" beats an invented number.
  var prevQty = (existing.quantity == null || isNaN(existing.quantity)) ? null : Number(existing.quantity);
  var addQty = (pur.quantity != null && !isNaN(pur.quantity) && Number(pur.quantity) > 0)
    ? Number(pur.quantity) : null;
  existing.quantity = (prevQty != null && addQty != null)
    ? parseFloat((prevQty + addQty).toFixed(2))
    : null;
  // purchaseDate is deliberately left alone: the OLDEST portion in a merged
  // record decides when it goes bad. Stamping today would quietly make the
  // older stock look fresh again.
  if (!existing.unit && pur.unit) existing.unit = pur.unit;
  stampUpdated(existing);
  return { mode: 'merge', pantryId: existing.id, prevQty: prevQty };
}

// Turn a checked-off grocery item into inventory. Returns a receipt describing
// exactly what changed so that unchecking a mis-tap can undo it precisely.
function stockPurchasedGroceryItem(item) {
  var name = (item.name || '').trim();
  if (!name) return null;

  var existing = findMergeableStock(name, item);
  if (existing) return applyPurchaseToStock(existing, item);

  // No safe merge target → a new record, using the same inference manual adds use.
  var category = item.category || inferCategory(name);
  var db = INGREDIENT_DB.find(function(i) { return i.name.toLowerCase() === name.toLowerCase(); });
  var qty = (item.quantity != null && !isNaN(item.quantity) && Number(item.quantity) > 0)
    ? Number(item.quantity) : null;
  var record = {
    id: 'buy_' + Date.now() + '_' + Math.random().toString(36).slice(2, 7),
    name: name,
    category: category,
    purchaseDate: todayISO(),
    shelfLifeDays: ingredientShelfLife(name, category),
    storage: inferStorage(name, category),
    quantity: qty,
    unit: item.unit || (db ? db.unit : ''),
    staple: db ? !!db.isStaple : undefined,
    updatedAt: new Date().toISOString()
  };
  if (record.staple) record.stockLevel = 'full';
  AppState.pantry.push(record);
  return { mode: 'created', pantryId: record.id };
}

// Reverse exactly what stockPurchasedGroceryItem() did — no more. Unchecking is
// a mis-tap correction, so it must never touch anything the transfer didn't make.
function unstockPurchasedGroceryItem(receipt) {
  if (!receipt || receipt.pantryId == null) return;
  var idx = AppState.pantry.findIndex(function(p) { return String(p.id) === String(receipt.pantryId); });
  if (idx < 0) return;                        // already removed by hand — nothing to undo
  var p = AppState.pantry[idx];
  if (receipt.mode === 'created') {
    // Explicit tombstone: the MASS_DELETE_GUARD diff in recordLocalDeletions()
    // is for detecting deletes, not for recording ones we already know about.
    writeTombstone('pantry', p.id, new Date().toISOString());
    AppState.pantry.splice(idx, 1);
    snapshotIdBaseline();
    return;
  }
  if (receipt.mode === 'staple') {
    p.stockLevel = receipt.prevLevel;
    syncStapleToGrocery(p);
    stampUpdated(p);
    return;
  }
  p.quantity = (receipt.prevQty == null) ? null : receipt.prevQty;
  stampUpdated(p);
}

// Is this shopping row shown as ticked? A row the user has actually tapped is
// authoritative; an untouched one still auto-ticks when it's already at home.
function groceryItemChecked(item) {
  return MealPrepShoppingRead.groceryItemChecked(item, AppState.pantry, pantryLotAvailable);
}

function groceryItemInPantry(item) {
  return MealPrepShoppingRead.groceryItemInPantry(item, AppState.pantry, pantryLotAvailable);
}

// Scan all pantry items and keep the grocery list in sync with low-stock state.
// Staples use stockLevel; non-staples use quantity vs minStockQty.
// Returns true if the grocery list was modified.
function checkAndReplenishLowStock() {
  var changed = false;
  AppState.pantry.forEach(function(p) {
    if (isStaple(p)) {
      if (syncStapleToGrocery(p)) changed = true;
      return;
    }
    var db = INGREDIENT_DB.find(function(i) { return i.name === p.name; });
    if (db && db.minStockQty != null && p.quantity != null) {
      var alreadyInList = AppState.groceryList.some(function(g) {
        return g.fromStaple && g.name.toLowerCase() === p.name.toLowerCase();
      });
      var isBelowMin = p.quantity < db.minStockQty;
      if (isBelowMin && !alreadyInList && !p.suggestDismissed) {
        AppState.groceryList.push({
          id: Date.now() + Math.random(),
          name: p.name,
          category: p.category || db.category,
          quantity: db.minStockQty,
          unit: p.unit || db.unit || '',
          sources: ['Running low'],
          checked: false,
          custom: true,
          fromStaple: true,
          suggested: true,
          suggestedReason: 'low stock'
        });
        changed = true;
      } else if (!isBelowMin && alreadyInList) {
        AppState.groceryList = AppState.groceryList.filter(function(g) {
          return !(g.fromStaple && g.name.toLowerCase() === p.name.toLowerCase());
        });
        delete p.suggestDismissed; // restocked: suggest again next time it drops
        changed = true;
      }
    }
  });
  return changed;
}

// Tap-to-cycle a staple's stock level: Full → OK → Low → Full.
function cycleStapleLevel(id) {
  var p = AppState.pantry.find(function(x) { return String(x.id) === String(id); });
  if (!p) return;
  var order = ['empty', 'full', 'ok', 'low'];
  p.stockLevel = order[(order.indexOf(p.stockLevel || 'empty') + 1) % order.length];
  syncStapleToGrocery(p);
  stampUpdated(p);
  saveData();
  withHouseholdRender(() => {
    renderPantryKeepOpen();
    if (document.getElementById('grocery').classList.contains('active')) renderGroceryList();
  });
}


// Persist edits to a pantry item's purchase date / shelf life, then re-render.
function updatePantryDate(id, value) {
  var p = AppState.pantry.find(function(x) { return String(x.id) === String(id); });
  if (!p) return;
  if (p.dateMode === 'expiry') {
    p.expiryDate = value || null;
  } else {
    p.purchaseDate = value || null;
    if (p.shelfLifeDays == null) p.shelfLifeDays = categoryShelfLife(p.category);
  }
  stampUpdated(p);
  saveData();
  renderPantryKeepOpen();
  refreshFreshnessAlerts();
}

function updatePantryPrintedDateKind(id, value) {
  var p = AppState.pantry.find(function(x) { return String(x.id) === String(id); });
  if (!p || p.dateMode !== 'expiry' || (value !== 'use-by' && value !== 'best-before')) return;
  p.printedDateKind = value;
  stampUpdated(p);
  saveData();
  renderPantryKeepOpen();
  refreshFreshnessAlerts();
}

// Flip an item between "bought date + shelf life" and a printed "expiry date".
function togglePantryDateMode(id) {
  var p = AppState.pantry.find(function(x) { return String(x.id) === String(id); });
  if (!p) return;
  p.dateMode = (p.dateMode === 'expiry') ? 'bought' : 'expiry';
  stampUpdated(p);
  saveData();
  renderPantryKeepOpen();
  refreshFreshnessAlerts();
}

function updatePantryShelf(id, value) {
  var p = AppState.pantry.find(function(x) { return String(x.id) === String(id); });
  if (!p) return;
  var days = parseInt(value, 10);
  p.shelfLifeDays = isNaN(days) ? null : days;
  stampUpdated(p);
  saveData();
  renderPantryKeepOpen();
  refreshFreshnessAlerts();
}

function updatePantryQty(id, value) {
  var p = AppState.pantry.find(function(x) { return String(x.id) === String(id); });
  if (!p) return;
  var q = parseFloat(value);
  p.quantity = isNaN(q) ? null : q;
  checkAndReplenishLowStock();
  stampUpdated(p);
  saveData();
  renderPantryKeepOpen();
}

function togglePantryExpand(safeId) {
  var expand = document.getElementById('piexp-' + safeId);
  if (!expand) return;
  var open = expand.classList.toggle('hidden') === false;
  var row = expand.previousElementSibling;
  if (row) row.classList.toggle('pi-row--open', open);
}

// Re-render the pantry while keeping any currently expanded cards open.
// Use for in-card edits (date, qty, storage, staple) so the card doesn't collapse.
function renderPantryKeepOpen() {
  var openIds = [];
  document.querySelectorAll('.pi-expand:not(.hidden)').forEach(function(el) {
    openIds.push(el.id);
  });
  renderPantry();
  openIds.forEach(function(id) {
    var el = document.getElementById(id);
    if (!el) return;
    el.classList.remove('hidden');
    var row = el.previousElementSibling;
    if (row) row.classList.add('pi-row--open');
  });
}

// Expand/collapse an item's inline storage-guide row (no tab-switching needed).
function togglePantryGuide(safeId) {
  var el = document.getElementById('ptdetail-' + safeId);
  if (el) el.classList.toggle('hidden');
}

// Adds any default hack the user doesn't already have, matched by id. Additive
// only: an edited copy is never overwritten, and a hack the user DELETED stays
// deleted because this runs before applyTombstones() (its tombstone still wins)
// and before snapshotIdBaseline(), so no phantom tombstone is recorded either.
// A device that deleted every hack is left alone entirely.
function seedNewDefaultHacks() {
  if (!Array.isArray(AppState.customHacks)) AppState.customHacks = [];
  if (!AppState.customHacks.length) return; // untouched or deliberately emptied — leave it
  var have = {};
  AppState.customHacks.forEach(function(h) { if (h && h.id != null) have[String(h.id)] = true; });
  defaultCookingHacks.forEach(function(h) {
    if (!have[String(h.id)]) AppState.customHacks.push(Object.assign({}, h));
  });
}

function seedPantryIfEmpty() {
  if ((AppState.pantry || []).length > 0) return;
  if (localStorage.getItem('pantryOnboardingDone')) return;
  openKitchenSetupModal();
}

function openKitchenSetupModal() {
  var el = document.getElementById('kitchen-setup-modal');
  if (!el) return;
  document.getElementById('kitchen-step-1').classList.remove('hidden');
  document.getElementById('kitchen-step-2').classList.add('hidden');
  el.classList.remove('hidden');
}

function skipKitchenSetup() {
  localStorage.setItem('pantryOnboardingDone', '1');
  var el = document.getElementById('kitchen-setup-modal');
  if (el) el.classList.add('hidden');
}

var _kitchenPresetType = 'bare';

function buildKitchenPreset(type) {
  var bare = [
    'White Rice (Bigas)', 'Garlic (Bawang)', 'Onion (Sibuyas)', 'Cooking Oil',
    'Soy Sauce (Toyo)', 'Fish Sauce (Patis)', 'Vinegar (Suka)', 'Salt',
    'Sugar', 'Black Pepper', 'Ginger (Luya)', 'Eggs'
  ];
  var averageAdd = [
    'Chicken Breast', 'Butter', 'Tomato (Kamatis)', 'Potato (Patatas)',
    'Banana (Saging)', 'Oyster Sauce', 'Tomato Sauce', 'Cornstarch',
    'Bay Leaves', 'Banana Ketchup'
  ];
  var fullAdd = [
    'Pork Belly (Liempo)', 'Carrot (Karot)', 'Cabbage (Repolyo)',
    'Milk (Gatas)', 'Tofu (Tokwa)', 'Sweet Potato (Kamote)',
    'Calamansi', 'Coconut Milk', 'Bagoong', 'Paprika',
    'All-Purpose Flour', 'Bihon Noodles'
  ];
  var names = bare.slice();
  if (type === 'average' || type === 'full') names = names.concat(averageAdd);
  if (type === 'full') names = names.concat(fullAdd);
  return names.map(function(name) {
    var db = INGREDIENT_DB.find(function(i) { return i.name === name; });
    var cat = db ? db.category : inferCategory(name);
    return { name: name, category: cat, storage: db && db.storage ? db.storage : inferStorage(name, cat) };
  });
}

function selectKitchenType(type) {
  _kitchenPresetType = type;
  var items = buildKitchenPreset(type);
  var fridge = items.filter(function(i) { return i.storage === 'fridge'; });
  var counter = items.filter(function(i) { return i.storage !== 'fridge' && i.storage !== 'freezer'; });
  function makeGroup(label, icon, list) {
    if (!list.length) return '';
    return '<div class="ks-group"><div class="ks-group-label">' + icon + ' ' + label + '</div>' +
      list.map(function(item) {
        return '<label class="ks-item"><input type="checkbox" class="ks-cb" value="' +
          escapeHtml(item.name) + '" checked> ' + escapeHtml(item.name) + '</label>';
      }).join('') + '</div>';
  }
  document.getElementById('kitchen-review-list').innerHTML =
    makeGroup('Fridge', '🧊', fridge) + makeGroup('Counter & Pantry', '🗄️', counter);
  document.getElementById('kitchen-step-1').classList.add('hidden');
  document.getElementById('kitchen-step-2').classList.remove('hidden');
}

function showKitchenStep1() {
  document.getElementById('kitchen-step-1').classList.remove('hidden');
  document.getElementById('kitchen-step-2').classList.add('hidden');
}

function confirmKitchenSetup() {
  var items = buildKitchenPreset(_kitchenPresetType);
  var itemMap = {};
  items.forEach(function(i) { itemMap[i.name] = i; });
  var checked = document.querySelectorAll('.ks-cb:checked');
  checked.forEach(function(cb) {
    var name = cb.value;
    if (AppState.pantry.some(function(p) { return p.name.toLowerCase() === name.toLowerCase(); })) return;
    var info = itemMap[name] || { category: inferCategory(name), storage: inferStorage(name, inferCategory(name)) };
    var db = INGREDIENT_DB.find(function(i) { return i.name === name; });
    AppState.pantry.push({
      id: 'staple_' + name.toLowerCase().replace(/\s+/g, '_'),
      name: name,
      category: info.category,
      purchaseDate: info.storage === 'counter' ? null : todayISO(),
      shelfLifeDays: ingredientShelfLife(name, info.category),
      storage: info.storage,
      unit: db ? db.unit : '',
      quantity: null,
      staple: db ? !!db.isStaple : (info.category.toLowerCase() === 'pantry'),
      stockLevel: 'ok'
    });
  });
  localStorage.setItem('pantryOnboardingDone', '1');
  saveData();
  renderPantry();
  renderDashboard();
  refreshFreshnessAlerts();
  var el = document.getElementById('kitchen-setup-modal');
  if (el) el.classList.add('hidden');
}

// ── Ingredient Browser ───────────────────────────────────────────────────────

function openIngredientBrowser() {
  var modal = document.getElementById('ingredient-browser-modal');
  if (!modal) return;
  var searchEl = document.getElementById('ib-search');
  if (searchEl) searchEl.value = '';
  renderIngredientBrowserContent('');
  modal.classList.remove('hidden');
}
window.openIngredientBrowser = openIngredientBrowser;

function closeIngredientBrowser() {
  var modal = document.getElementById('ingredient-browser-modal');
  if (modal) modal.classList.add('hidden');
}
window.closeIngredientBrowser = closeIngredientBrowser;

function renderIngredientBrowserContent(filter) {
  var container = document.getElementById('ib-content');
  if (!container) return;
  var f = (filter || '').toLowerCase().trim();
  var pantryNames = new Set(AppState.pantry.map(function(p) { return p.name.toLowerCase(); }));

  var items = f
    ? INGREDIENT_DB.filter(function(i) {
        return i.name.toLowerCase().includes(f) ||
               (i.aliases || []).some(function(a) { return a.toLowerCase().includes(f); });
      })
    : INGREDIENT_DB;

  var groups = {};
  items.forEach(function(i) {
    var cat = i.category || 'Other';
    if (!groups[cat]) groups[cat] = [];
    groups[cat].push(i);
  });

  var catOrder = ['Protein', 'Vegetable', 'Fruit', 'Grain', 'Dairy', 'Pantry', 'Condiment', 'Spice', 'Other'];
  var keys = Object.keys(groups).sort(function(a, b) {
    var ai = catOrder.indexOf(a), bi = catOrder.indexOf(b);
    if (ai < 0) ai = 99;
    if (bi < 0) bi = 99;
    return ai !== bi ? ai - bi : a.localeCompare(b);
  });

  if (!keys.length) {
    container.innerHTML = emptyState('search', 'No ingredients found', 'Try a different search term.');
    return;
  }

  container.innerHTML = keys.map(function(cat) {
    var chips = groups[cat].map(function(item) {
      var pItem = AppState.pantry.find(function(p) { return p.name.toLowerCase() === item.name.toLowerCase(); });
      var active = !!pItem;
      if (active) {
        if (item.isStaple) {
          var level = pItem.stockLevel || 'ok';
          var levelHtml = ['full', 'ok', 'low'].map(function(l) {
            var cls = 'ib-level ib-level--' + l + (l === level ? ' ib-level--active' : '');
            return '<button class="' + cls + '" data-level="' + l + '"' +
                   ' onclick="setBrowserItemLevel(this.closest(\'[data-name]\').dataset.name, this.dataset.level); event.stopPropagation()">' +
                   (l.charAt(0).toUpperCase() + l.slice(1)) + '</button>';
          }).join('');
          return '<span class="ib-chip ib-chip--active" data-name="' + escapeHtml(item.name) + '">' +
                 '<span class="ib-chip-name">' + escapeHtml(item.name) + '</span>' +
                 '<span class="ib-levels">' + levelHtml + '</span>' +
                 '<button class="ib-remove" onclick="toggleIngredientFromBrowser(this.parentElement.dataset.name)" title="Remove">×</button>' +
                 '</span>';
        }
        var qty = pItem.quantity != null ? pItem.quantity : '';
        // The saved number is in the lot's own unit, never the database's default.
        var unit = escapeHtml(String(pItem.unit || '').trim() || 'no unit');
        return '<span class="ib-chip ib-chip--active" data-name="' + escapeHtml(item.name) + '">' +
               '<span class="ib-chip-name">' + escapeHtml(item.name) + '</span>' +
               '<input class="ib-qty" type="number" min="0" step="any" placeholder="qty" value="' + qty + '"' +
               ' onchange="updateBrowserItemQty(this.parentElement.dataset.name, this.value)"' +
               ' onclick="event.stopPropagation()">' +
               '<span class="ib-unit">' + unit + '</span>' +
               '<button class="ib-remove" onclick="toggleIngredientFromBrowser(this.parentElement.dataset.name)" title="Remove">×</button>' +
               '</span>';
      }
      return '<button class="ib-chip"' +
             ' onclick="toggleIngredientFromBrowser(this.dataset.name)"' +
             ' data-name="' + escapeHtml(item.name) + '">' +
             escapeHtml(item.name) + '</button>';
    }).join('');
    return '<div class="ib-group"><div class="ib-cat-label">' + escapeHtml(cat) + '</div>' +
           '<div class="ib-chips">' + chips + '</div></div>';
  }).join('');
}
window.renderIngredientBrowserContent = renderIngredientBrowserContent;

function toggleIngredientFromBrowser(name) {
  var idx = AppState.pantry.findIndex(function(p) {
    return p.name.toLowerCase() === name.toLowerCase();
  });
  if (idx >= 0) {
    confirmRemoveIngredientLot(AppState.pantry[idx]);
    return;
  } else {
    var db = INGREDIENT_DB.find(function(i) { return i.name === name; });
    var cat = db ? db.category : inferCategory(name);
    var storage = db && db.storage ? db.storage : inferStorage(name, cat);
    AppState.pantry.push({
      id: 'ib_' + Date.now() + '_' + Math.random().toString(36).slice(2, 7),
      name: name,
      category: cat,
      purchaseDate: storage !== 'counter' ? todayISO() : null,
      shelfLifeDays: ingredientShelfLife(name, cat),
      storage: storage,
      unit: db ? db.unit : '',
      quantity: null,
      staple: db ? !!db.isStaple : (cat.toLowerCase() === 'pantry'),
      stockLevel: 'ok'
    });
  }
  saveIngredientBrowserChange();
}
window.toggleIngredientFromBrowser = toggleIngredientFromBrowser;

function saveIngredientBrowserChange() {
  saveData();
  renderPantry();
  refreshFreshnessAlerts();
  var searchEl = document.getElementById('ib-search');
  renderIngredientBrowserContent(searchEl ? searchEl.value : '');
}

// Removing a lot tombstones it on every device, so nothing is touched until the
// person confirms. The dialog describes the exact lot: names can repeat.
function confirmRemoveIngredientLot(lot) {
  var lotId = String(lot.id);
  var name = lot.name.toLowerCase();
  var sameName = AppState.pantry.filter(function(p) { return p.name.toLowerCase() === name; }).length;
  var details = [];
  if (isStaple(lot)) details.push('Stock level: ' + (lot.stockLevel || 'ok'));
  else details.push(lot.quantity != null ? 'Quantity: ' + formatQuantity(lot.quantity) + ' ' + (lot.unit || '') : 'Quantity not set');
  if (lot.storage) details.push('Stored: ' + lot.storage);
  if (lot.purchaseDate) details.push('Bought: ' + lot.purchaseDate);
  if (lot.expiryDate) details.push((lot.printedDateKind === 'best-before' ? 'Best before: ' : 'Use by: ') + lot.expiryDate);
  var body =
    (sameName > 1
      ? '<p>You have ' + sameName + ' lots of ' + escapeHtml(lot.name) + '. Only this one will be removed:</p>'
      : '') +
    '<p>' + details.map(function(d) { return escapeHtml(d); }).join('<br>') + '</p>';
  showConfirmDialog('Remove ' + escapeHtml(lot.name) + '?', body, 'Remove', 'Keep', function() {
    // Look the lot up again: a sync may have replaced or removed it meanwhile.
    var idx = AppState.pantry.findIndex(function(p) { return String(p.id) === lotId; });
    if (idx >= 0) AppState.pantry.splice(idx, 1);
    saveIngredientBrowserChange();
  });
}

function updateBrowserItemQty(name, value) {
  var item = AppState.pantry.find(function(p) { return p.name.toLowerCase() === name.toLowerCase(); });
  if (!item) return;
  var qty = parseFloat(value);
  item.quantity = (!isNaN(qty) && qty > 0) ? qty : null;
  checkAndReplenishLowStock();
  stampUpdated(item);
  saveData();
  renderPantry();
}
window.updateBrowserItemQty = updateBrowserItemQty;

function setBrowserItemLevel(name, level) {
  var item = AppState.pantry.find(function(p) { return p.name.toLowerCase() === name.toLowerCase(); });
  if (!item) return;
  item.stockLevel = level;
  syncStapleToGrocery(item);
  stampUpdated(item);
  saveData();
  renderPantry();
  var searchEl = document.getElementById('ib-search');
  renderIngredientBrowserContent(searchEl ? searchEl.value : '');
}
window.setBrowserItemLevel = setBrowserItemLevel;

// ── Cooked meal tracking ─────────────────────────────────────────────────────

// Staples (spices, condiments, salt, sugar, oil) are "always stocked" and never
// deducted when cooking. Default = Pantry category; per-item `staple` overrides.
function isStaple(p) {
  return MealPrepFoodSafety.isStaple(p);
}

// Which pantry record a recipe line means, for cook deduction and the pre-cook
// missing check. Same identity rule as the read paths (ingredientNamesMatch, never
// raw substring — D-086). The exact name wins, then the same name in another form
// (plural, prep words), then a looser match; pantry order only breaks ties.
function findPantryMatch(ingredientName) {
  var exact = (ingredientName || '').toLowerCase().trim();
  if (!exact) return null;
  var named = AppState.pantry.filter(function(p) {
    return typeof p.name === 'string' && p.name.trim();
  });
  var sameName = ingredientMatchWords(ingredientName).join(' ');
  return named.find(function(p) { return p.name.toLowerCase().trim() === exact; }) ||
    named.find(function(p) { return sameName && ingredientMatchWords(p.name).join(' ') === sameName; }) ||
    named.find(function(p) { return ingredientNamesMatch(ingredientName, p.name); }) ||
    null;
}

function capList(arr, max) {
  if (arr.length <= max) return arr.join(', ');
  return arr.slice(0, max).join(', ') + ' +' + (arr.length - max) + ' more';
}

// Subtract a cooked recipe's ingredients from the pantry. Skips staples, items
// not in the pantry, and tracked items with no quantity set. Reconciles units
// through the gram-bridge so kg/g/ml/pieces all line up. Returns a summary.
function deductIngredientsForRecipe(recipe, multiplier = 1) {
  var ingredients = recipe.baseIngredients || recipe.ingredients || [];
  var deducted = [], outOfStock = [], depleted = [];
  ingredients.forEach(function(ing) {
    var p = findPantryMatch(ing.name);
    if (!p) return;                                   // not in pantry
    if (isStaple(p)) return;                           // staple — never deducted
    if (p.quantity == null || isNaN(p.quantity)) return; // tracked but no quantity
    var scaledQty = calculateScaledQuantity(recipe, ing);
    scaledQty *= multiplier;
    if (!scaledQty || isNaN(scaledQty)) return;
    var gramsUsed = toGrams(scaledQty, ing.unit);
    var gramsPerPantryUnit = toGrams(1, p.unit) || 1;
    var used = gramsUsed / gramsPerPantryUnit;        // in the pantry item's unit
    if (used <= 0) return;
    p.quantity = parseFloat(Math.max(0, p.quantity - used).toFixed(2));
    deducted.push('−' + formatQuantity(used) + ' ' + (p.unit || '') + ' ' + p.name);
    if (p.quantity <= 0) {
      outOfStock.push(p.name);
      depleted.push(p.id);
    }
  });
  if (depleted.length) {
    // Explicit tombstone before removal — the same pattern removeAllExpired() uses.
    // The MASS_DELETE_GUARD diff in recordLocalDeletions() ignores >5 simultaneous
    // disappearances as a suspected load race, so a cook that empties more than five
    // tracked items would drop them locally with NO tombstone and let another device
    // resurrect the food on the next merge. Recording the deletes we already know
    // about here makes the cook path independent of the vanish-diff entirely.
    var when = new Date().toISOString();
    var doomed = {};
    depleted.forEach(function(id) {
      doomed[String(id)] = true;
      writeTombstone('pantry', id, when);
    });
    AppState.pantry = AppState.pantry.filter(function(p) {
      return !doomed[String(p.id)];
    });
    snapshotIdBaseline(); // baseline re-aligned before the caller's saveData()
  }
  return { deducted: deducted, outOfStock: outOfStock };
}

// Returns ingredient names that appear to be missing or insufficient in the pantry.
// Skips staples (assumed always available) and items with no quantity tracked.
function checkMissingIngredients(recipe, multiplier = 1) {
  var ingredients = recipe.baseIngredients || recipe.ingredients || [];
  var missing = [];
  ingredients.forEach(function(ing) {
    var p = findPantryMatch(ing.name);
    if (!p) { missing.push(ing.name); return; }
    if (isStaple(p)) return;
    if (p.quantity == null || isNaN(p.quantity)) return;
    var scaledQty = calculateScaledQuantity(recipe, ing);
    scaledQty *= multiplier;
    if (!scaledQty || isNaN(scaledQty)) return;
    var gramsUsed = toGrams(scaledQty, ing.unit);
    var gramsPerPantryUnit = toGrams(1, p.unit) || 1;
    var used = gramsUsed / gramsPerPantryUnit;
    if (used > 0 && p.quantity < used) missing.push(ing.name);
  });
  return missing;
}

function showConfirmDialog(title, bodyHtml, confirmLabel, cancelLabel, onConfirm) {
  var overlay = document.createElement('div');
  overlay.className = 'confirm-overlay';
  overlay.innerHTML =
    '<div class="confirm-dialog">' +
      '<h3 class="confirm-title">' + title + '</h3>' +
      '<div class="confirm-body">' + bodyHtml + '</div>' +
      '<div class="confirm-btns">' +
        '<button class="btn btn--ghost confirm-cancel-btn">' + cancelLabel + '</button>' +
        '<button class="btn btn--primary confirm-ok-btn">' + confirmLabel + '</button>' +
      '</div>' +
    '</div>';
  document.body.appendChild(overlay);
  function close() { if (overlay.parentNode) overlay.parentNode.removeChild(overlay); }
  overlay.querySelector('.confirm-cancel-btn').addEventListener('click', close);
  const isCurrentSession = bindHouseholdSession();
  overlay.querySelector('.confirm-ok-btn').addEventListener('click', function() {
    if (!overlay.isConnected) return;
    close();
    if (isCurrentSession()) onConfirm();
  });
  overlay.addEventListener('click', function(e) { if (e.target === overlay) close(); });
}

function _doMarkCooked(recipe, btn, multiplier = 1, portions = null) {
  AppState.cookHistory = AppState.cookHistory || [];
  AppState.cookHistory.unshift({
    recipeId: String(recipe.id),
    recipeName: recipe.name,
    date: new Date().toISOString(),
    servings: parseFloat((recipe.currentServings * multiplier).toFixed(2))
  });
  if (AppState.cookHistory.length > 100) AppState.cookHistory.length = 100;

  AppState.cookedMeals = AppState.cookedMeals || [];
  // portions == null keeps the pre-wave shape: an untracked batch.
  var storedPortions = portionCountOrNull(portions, 1);
  AppState.cookedMeals.push(normalizeCookedMeal({
    id: 'cm_' + Date.now() + '_' + Math.floor(Math.random() * 1000),
    recipeId: String(recipe.id),
    name: recipe.name,
    cookedDate: todayISO(),
    storage: 'fridge',
    fridgeLife: recipe.fridgeLife == null ? null : recipe.fridgeLife,
    freezerLife: recipe.freezerLife == null ? null : recipe.freezerLife,
    initialPortions: storedPortions,
    portionsRemaining: storedPortions
  }));

  var sum = deductIngredientsForRecipe(recipe, multiplier);
  checkAndReplenishLowStock();

  saveData();
  renderCookedMeals();
  renderPantry();
  refreshFreshnessAlerts();

  if (btn) {
    btn.textContent = '✓ Added to fridge!';
    btn.classList.add('slot-cooked-btn--done');
    btn.disabled = true;
  }

  var multiplierSuffix = multiplier !== 1 ? ' (×' + parseFloat(multiplier.toFixed(2)).toString() + ')' : '';
  var msg = 'Added "' + recipe.name + '"' + multiplierSuffix + ' to 🧊 My Fridge.';
  if (sum.deducted.length) msg += ' Deducted: ' + capList(sum.deducted, 4) + '.';
  else msg += ' (No tracked pantry items to deduct.)';
  if (sum.outOfStock.length) msg += ' ⚠️ Now out: ' + capList(sum.outOfStock, 4) + '.';
  showSuccessMessage(msg);
}

// Mark a recipe as cooked today → create a tracked batch (defaults to fridge)
// AND deduct its ingredients from the pantry.
function markRecipeCooked(recipeId, btn) {
  var recipe = AppState.recipes.find(function(r) { return String(r.id) === String(recipeId); });
  if (!recipe) { showErrorMessage('Recipe not found'); return; }

  var multiplierInput = null;
  var portionsInput = null;
  var suggestedPortions = Math.max(1, Math.round(Number(recipe.currentServings) || 1));

  showConfirmDialog(
    'How many portions cooked?',
    '<p style="margin:0 0 0.5rem">Base recipe: <strong>' + escapeHtml(String(recipe.currentServings)) + ' servings</strong></p>' +
      '<div style="display:flex;align-items:center;gap:0.5rem">' +
        '<input id="cook-portion-multiplier" type="number" min="0.25" step="0.25" value="1" class="form-control" style="max-width:6rem">' +
        '<span>× the recipe</span>' +
      '</div>' +
      '<div style="display:flex;align-items:center;gap:0.5rem;margin-top:0.6rem">' +
        '<input id="cook-portion-count" type="number" min="1" step="1" value="' + suggestedPortions + '" class="form-control" style="max-width:6rem">' +
        '<span>meal portions to store</span>' +
      '</div>' +
      '<p style="margin:0.4rem 0 0;font-size:0.8rem;color:var(--color-text-secondary)">Leave blank if you would rather not track portions.</p>',
    'Continue',
    'Cancel',
    function() {
      var m = multiplierInput ? parseFloat(multiplierInput.value) : 1;
      if (isNaN(m) || m <= 0) m = 1;
      var portions = portionCountOrNull(portionsInput ? portionsInput.value : null, 1);

      var missing = checkMissingIngredients(recipe, m);
      if (missing.length > 0) {
        showConfirmDialog(
          'Not enough ingredients?',
          '<p>These items may not be in your pantry: <strong>' + escapeHtml(capList(missing, 5)) + '</strong>.</p>' +
            '<p>Did you already buy them but forgot to add to the app?</p>',
          'Yes, mark as cooked anyway',
          'Cancel',
          function() { _doMarkCooked(recipe, btn, m, portions); }
        );
        return;
      }
      _doMarkCooked(recipe, btn, m, portions);
    }
  );

  multiplierInput = document.getElementById('cook-portion-multiplier');
  portionsInput = document.getElementById('cook-portion-count');
  // Keep the suggested portion count in step with the batch multiplier, but stop
  // the moment the user types their own number — their count always wins.
  if (multiplierInput && portionsInput) {
    portionsInput.addEventListener('input', function() { portionsInput.dataset.touched = '1'; });
    multiplierInput.addEventListener('input', function() {
      if (portionsInput.dataset.touched) return;
      var mult = parseFloat(multiplierInput.value);
      if (!Number.isFinite(mult) || mult <= 0) return;
      portionsInput.value = Math.max(1, Math.round(suggestedPortions * mult));
    });
  }
}

function openManualCookedModal() {
  var modal = document.getElementById('manual-cooked-modal');
  if (!modal) return;
  var nameEl = document.getElementById('manual-cooked-name');
  if (nameEl) nameEl.value = '';
  var sourceEl = document.getElementById('manual-cooked-source');
  var readyFoodContract = globalThis.MealPrepReadyFoodContract;
  if (sourceEl && readyFoodContract) {
    if (!sourceEl.options.length) {
      readyFoodContract.sources.forEach(function(source) {
        var option = document.createElement('option');
        option.value = source;
        option.textContent = source.charAt(0).toUpperCase() + source.slice(1);
        sourceEl.appendChild(option);
      });
    }
    sourceEl.value = readyFoodContract.sources[0];
  }
  var dateEl = document.getElementById('manual-cooked-date');
  if (dateEl) dateEl.value = todayISO();
  var storageEl = document.getElementById('manual-cooked-storage');
  if (storageEl) storageEl.value = 'fridge';
  var fridgeEl = document.getElementById('manual-cooked-fridge-life');
  if (fridgeEl && readyFoodContract) fridgeEl.value = String(readyFoodContract.defaultFridgeLife);
  var freezerEl = document.getElementById('manual-cooked-freezer-life');
  if (freezerEl && readyFoodContract) freezerEl.value = String(readyFoodContract.defaultFreezerLife);
  var portionsEl = document.getElementById('manual-cooked-portions');
  if (portionsEl) portionsEl.value = ''; // blank = untracked, the pre-wave behaviour
  var proteinEl = document.getElementById('manual-cooked-protein');
  if (proteinEl) proteinEl.value = ''; // blank = unknown; never pre-guessed
  modal.classList.remove('hidden');
  if (nameEl) setTimeout(function() { nameEl.focus(); }, 50);
}

function closeManualCookedModal() {
  var modal = document.getElementById('manual-cooked-modal');
  if (modal) modal.classList.add('hidden');
}

function manualCookedDays(value, fallback) {
  var days = parseInt(value, 10);
  if (isNaN(days) || days < 0) return fallback;
  return days;
}

function saveManualCookedMeal() {
  var nameEl = document.getElementById('manual-cooked-name');
  var name = nameEl ? nameEl.value.trim() : '';
  if (!name) {
    showErrorMessage('Add a meal name first.');
    if (nameEl) nameEl.focus();
    return;
  }

  var sourceEl = document.getElementById('manual-cooked-source');
  var storageEl = document.getElementById('manual-cooked-storage');
  var dateEl = document.getElementById('manual-cooked-date');
  var fridgeEl = document.getElementById('manual-cooked-fridge-life');
  var freezerEl = document.getElementById('manual-cooked-freezer-life');

  var readyFoodContract = globalThis.MealPrepReadyFoodContract;
  var source = sourceEl && readyFoodContract && readyFoodContract.sources.includes(sourceEl.value)
    ? sourceEl.value
    : (readyFoodContract ? readyFoodContract.sources[0] : null);
  var storage = storageEl && storageEl.value === 'freezer' ? 'freezer' : 'fridge';
  var portionsEl = document.getElementById('manual-cooked-portions');
  var portions = portionCountOrNull(portionsEl ? portionsEl.value : null, 1);

  // Optional. Blank means unknown, and unknown is left off the record entirely —
  // the name is NOT consulted to fill it in.
  var proteinEl = document.getElementById('manual-cooked-protein');
  var protein = proteinEl && isCookedProteinChoice(proteinEl.value) ? proteinEl.value : null;

  var meal = normalizeCookedMeal({
    id: 'cm_' + Date.now() + '_' + Math.floor(Math.random() * 1000),
    recipeId: null,
    source: source,
    name: name,
    cookedDate: dateEl && dateEl.value ? dateEl.value : todayISO(),
    storage: storage,
    fridgeLife: manualCookedDays(fridgeEl ? fridgeEl.value : '', 3),
    freezerLife: manualCookedDays(freezerEl ? freezerEl.value : '', 90),
    initialPortions: portions,
    portionsRemaining: portions
  });
  if (protein) meal.proteinType = protein;
  stampUpdated(meal);

  AppState.cookedMeals = AppState.cookedMeals || [];
  AppState.cookedMeals.push(meal);
  saveData();
  closeManualCookedModal();
  renderCookedMeals();
  renderDashboard();
  refreshFreshnessAlerts();
  showSuccessMessage('Added "' + name + '" to your stored meals.');
}

// ── Ready-to-eat portions on cooked meals ────────────────────────────────────
// Two OPTIONAL, additive fields on the existing cookedMeals[] objects. No new
// top-level AppState key, so the sync registries are untouched — cookedMeals
// already round-trips through localStorage, Firestore, export/import and the
// union merge, so these ride along for free.
//
//   meal.initialPortions    how many meal-sized portions the batch started with
//   meal.portionsRemaining  how many are left
//
// BOTH null = an untracked batch, which behaves exactly as it did before this
// existed. Portions are whole meals, never grams, never per-person. See D-056.

// The portion rules live in shared/foodSafety.js (TASK-092) so the conversational Worker
// gives the same ready-food answers; these names are thin wrappers.
var PORTION_COUNT_MAX = MealPrepFoodSafety.PORTION_COUNT_MAX;

// A portion count, or null for "not tracked". Fractions are floored.
function portionCountOrNull(value, min) {
  return MealPrepFoodSafety.portionCountOrNull(value, min);
}

// ── Ready-food protein identity ──────────────────────────────────────────────
// Groundwork for pairing ready food with Flavor Library entries. This wave gives
// cooked food a truthful protein identity; it does NOT recommend anything yet.
//
// THE ONE RULE: a cooked meal's NAME IS NEVER READ. "Landers Lechon Manok" and
// "Chicken of the Sea" are product names, not ingredient declarations, and a
// substring reading of either is wrong in a way the user cannot see or correct.
// Identity comes from explicit user choice or from structured recipe ingredients,
// and from nowhere else. Unknown is a first-class answer, not a failure.
//
// Vocabulary is REUSED from FLAVOR_PROTEINS rather than forked, so a cooked meal's
// proteinType and a flavor's worksWith[] speak the same ids and the Meal Lego join
// is a direct lookup instead of a translation table that can drift.

// Which FLAVOR_PROTEINS ids can describe a cooked batch. 'vegetables' and 'rice'
// are deliberately excluded: they are things a flavor goes WITH, not protein
// identities, and answering "what protein is this?" with "rice" is a category error.
var COOKED_PROTEIN_IDS = ['chicken', 'pork', 'beef', 'fish', 'salmon', 'tuna', 'shrimp', 'egg', 'tofu'];

// Non-family outcomes. Kept out of COOKED_PROTEIN_IDS because they never join to a
// flavor's worksWith[] — they are statements about our certainty, not about food.
var COOKED_PROTEIN_NONE = 'none';       // ingredients are known AND contain no protein
var COOKED_PROTEIN_MIXED = 'mixed';     // two or more distinct families, no single answer
var COOKED_PROTEIN_UNKNOWN = 'unknown'; // we do not know, and will not pretend

// What a user may explicitly store on a batch: a real family, or "no protein".
// 'mixed' and 'unknown' are never STORED — 'mixed' is something only ingredients can
// tell us, and 'unknown' is the absence of a value, not a value.
var COOKED_PROTEIN_CHOICES = COOKED_PROTEIN_IDS.map(function(id) {
  return { id: id, label: FLAVOR_PROTEIN_BY_ID[id].label };
}).concat([{ id: COOKED_PROTEIN_NONE, label: 'No protein (meatless)' }]);

var COOKED_PROTEIN_CHOICE_IDS = COOKED_PROTEIN_CHOICES.map(function(c) { return c.id; });

// EXACT ingredient name -> protein family. A curated table, matched by full
// case-insensitive equality only — never `includes`, never a prefix, never an alias.
// Exact-name lookup against a curated list is what the rest of the app already does
// with INGREDIENT_DB (see ingredientShelfLife(), findIngredientPrice()); substring
// matching is what this wave exists to avoid.
//
// Every INGREDIENT_DB entry with category 'Protein' is listed here EXCEPT the ones
// whose family genuinely cannot be stated:
//   Longganisa, Hotdog  — processed sausages sold in pork, chicken and beef versions
//   Squid, Crab, Mussels, Clams — shellfish/cephalopods, and FLAVOR_PROTEINS has no
//                                 id for them ('shrimp' is the only one represented)
// Those stay unmapped ON PURPOSE. An unmapped ingredient that a recipe declares as
// Protein forces the whole recipe to `unknown` (see recipeProteinType), which is the
// honest outcome: we read an ingredient we could not identify.
//
// The three names carrying a "(recipe)" note are not in INGREDIENT_DB but ARE used by
// seeded recipes, so they are curated here by exact name for the same reason.
var PROTEIN_FAMILY_BY_INGREDIENT = {
  // chicken
  'chicken breast': 'chicken',
  'chicken thigh': 'chicken',
  'chicken leg': 'chicken',
  'ground chicken': 'chicken',
  'whole chicken': 'chicken',
  'lechon manok (ready-roasted)': 'chicken',   // (recipe) — curated exact name, not parsed
  // pork
  'pork belly (liempo)': 'pork',
  'ground pork': 'pork',
  'pork chop': 'pork',
  'pork ribs': 'pork',
  'pork shoulder': 'pork',
  'pork shoulder (kasim)': 'pork',             // (recipe)
  'pork liver': 'pork',
  'bacon': 'pork',
  'ham': 'pork',
  // beef
  'beef': 'beef',
  'ground beef': 'beef',
  'beef brisket': 'beef',
  'beef sirloin': 'beef',
  'beef shank': 'beef',                        // (recipe)
  'corned beef (canned)': 'beef',
  // fish (finfish with no more specific FLAVOR_PROTEINS id)
  'bangus (milkfish)': 'fish',
  'tilapia': 'fish',
  'galunggong': 'fish',
  'sardines (canned)': 'fish',
  // fish with their own id
  'salmon': 'salmon',
  'tuna': 'tuna',
  'tuna (canned)': 'tuna',
  // other
  'shrimp': 'shrimp',
  'eggs': 'egg',
  'tofu (tokwa)': 'tofu'
};

function proteinFamilyForIngredientName(name) {
  if (name == null) return null;
  var key = String(name).toLowerCase().trim();
  return Object.prototype.hasOwnProperty.call(PROTEIN_FAMILY_BY_INGREDIENT, key)
    ? PROTEIN_FAMILY_BY_INGREDIENT[key]
    : null;
}

// Is this a value a user is allowed to have STORED on a batch?
//
// Strict on TYPE, deliberately. The earlier String(value) form accepted ['chicken']
// and { toString: function() { return 'chicken'; } } as legal, because both stringify
// to a real id — so a hand-edited record or a malformed import could persist a
// non-string into the one field Meal Lego is going to trust. Numbers, booleans,
// objects, arrays and String objects are all rejected now; only a primitive string
// that IS one of the ids counts. 'mixed' and 'unknown' are not in the list, so they
// are rejected here too, by the same rule and not by a special case.
function isCookedProteinChoice(value) {
  return typeof value === 'string' && COOKED_PROTEIN_CHOICE_IDS.indexOf(value) >= 0;
}

// Deterministic protein identity of a RECIPE, from its structured ingredients only.
//
//   no ingredient list at all      -> unknown  (we know nothing, not "no protein")
//   any Protein-category ingredient we cannot identify -> unknown
//   zero protein ingredients        -> none     (ingredients are known and meatless)
//   exactly one distinct family     -> that family
//   two or more distinct families   -> mixed
//
// Deliberately NOT done: weighting by quantity, or demoting egg as "probably a side".
// Tapsilog is Beef Sirloin + Eggs and returns `mixed`; calling it beef would require a
// rule that egg is decorative, which is a guess dressed as logic. `mixed` is true.
function recipeProteinType(recipe) {
  if (!recipe) return COOKED_PROTEIN_UNKNOWN;
  var ingredients = recipe.baseIngredients || recipe.ingredients;
  if (!Array.isArray(ingredients) || !ingredients.length) return COOKED_PROTEIN_UNKNOWN;

  var families = [];
  var sawUnidentifiedProtein = false;

  ingredients.forEach(function(ing) {
    if (!ing) return;
    var family = proteinFamilyForIngredientName(ing.name);
    if (family) {
      if (families.indexOf(family) < 0) families.push(family);
      return;
    }
    // Declared a protein by the recipe, but not one we can name. Read, not ignored.
    // Trimmed and lowercased so an imported ' Protein ' or 'PROTEIN' still reads as
    // the canonical category. That is whitespace/case normalisation of a CATEGORY
    // value only — it does not widen what counts as a protein NAME, which stays
    // exact-match against PROTEIN_FAMILY_BY_INGREDIENT.
    if (String(ing.category || '').trim().toLowerCase() === 'protein') sawUnidentifiedProtein = true;
  });

  if (sawUnidentifiedProtein) return COOKED_PROTEIN_UNKNOWN;
  if (!families.length) return COOKED_PROTEIN_NONE;
  if (families.length === 1) return families[0];
  return COOKED_PROTEIN_MIXED;
}

// THE helper Meal Lego will consume. Precedence, highest first:
//   1. what the user explicitly said about THIS batch
//   2. what the batch's recipe deterministically says
//   3. unknown
// There is no step 4. The meal's name is never consulted at any step.
//
// Recipe-derived identity is DERIVED, never copied onto the batch. That follows
// readyFoodBalanceHint(), which reads recipe.mealBalance live for the same reason:
// storing it would duplicate a truth that already exists and then let the copy rot
// when the recipe is edited. The tradeoff is stated in the wave notes — editing a
// recipe retroactively changes what last week's leftovers report, and a deleted
// recipe drops them to unknown. A user who cares can pin the batch explicitly,
// which is exactly what precedence 1 is for.
function getCookedMealProteinType(meal) {
  if (!meal) return COOKED_PROTEIN_UNKNOWN;
  if (isCookedProteinChoice(meal.proteinType)) return meal.proteinType;
  return derivedCookedProteinType(meal);
}

// Precedence step 2 on its own: what the batch's RECIPE says, ignoring any pin.
// Split out because the correction control has to show the user what they would fall
// back to if they cleared their pin, and that answer is unreachable through
// getCookedMealProteinType() once a pin exists.
function derivedCookedProteinType(meal) {
  if (!meal || meal.recipeId == null) return COOKED_PROTEIN_UNKNOWN;
  var recipe = (AppState.recipes || []).find(function(r) {
    return r && String(r.id) === String(meal.recipeId);
  });
  return recipe ? recipeProteinType(recipe) : COOKED_PROTEIN_UNKNOWN;  // deleted recipe -> unknown
}

// Groundwork only — NOTHING renders this yet. Proves a flavor's worksWith[] can be
// joined to a cooked batch's identity by direct id lookup, with no translation.
// Returns [] for unknown / mixed / none: a non-answer must produce no suggestions
// rather than a guess. How to pair a `mixed` batch is Meal Lego's decision, not this
// wave's, so it deliberately returns nothing instead of inventing a rule now.
function flavorsForProteinType(proteinType) {
  if (COOKED_PROTEIN_IDS.indexOf(String(proteinType)) < 0) return [];
  return (AppState.flavors || []).filter(function(f) {
    return f && Array.isArray(f.worksWith) && f.worksWith.indexOf(String(proteinType)) >= 0;
  });
}

// ── Meal Lego v1 — cooked food → flavor compatibility ────────────────────────
// ONE deterministic layer. Every "Try with" surface (the Fridge card, the Home
// "Eat this first" pick) reads getCompatibleFlavorsForCookedMeal() and NOTHING
// else, so the matching rule lives in exactly one place and cannot drift between
// screens. It is a pure function of the batch's already-derived protein identity
// (getCookedMealProteinType(), which is name-blind by contract) and the current
// Flavor Library. It NEVER mutates AppState and NEVER persists — rendering a
// suggestion writes nothing. There is no sauce inventory: a flavor is knowledge,
// not stock, so the UI says "Try with", never "Available".

// One-WAY fish supertype. A flavor authored for generic 'fish' is reasonably
// applicable to salmon and tuna; a flavor authored specifically for 'salmon' is
// NOT automatically proven to suit every fish. So the widening is directional:
//   cooked salmon  -> worksWith 'salmon' (exact) OR 'fish' (supertype)
//   cooked tuna    -> worksWith 'tuna'   (exact) OR 'fish' (supertype)
//   cooked fish    -> worksWith 'fish' ONLY — never widened to salmon/tuna
var COOKED_PROTEIN_SUPERTYPES = { salmon: 'fish', tuna: 'fish' };

// preparationStyle order for the ranking tie-break: when specificity and
// activeTime are equal, the simpler option wins. Mirrors FLAVOR_PREP_STYLES.
var FLAVOR_PREP_STYLE_RANK = { 'make-fresh': 0, 'fridge-batch': 1, 'freezer-friendly': 2 };

var MEAL_LEGO_MAX_SUGGESTIONS = 3;

// THE compatibility + ranking layer. Returns a derived, non-persisted result:
//   {
//     protein:   <string>   resolved identity, verbatim from getCookedMealProteinType
//     matchable: <boolean>  is this an identity we pair flavors for at all?
//     flavors:   [ { flavor, specificity: 'exact' | 'supertype' } ]   ranked, <= 3
//   }
// matchable is false for mixed / none / unknown: each returns flavors: [] with no
// guess. mixed does NOT union its constituent families (getCookedMealProteinType
// does not expose them, and inventing a rule is out of scope for v1); none does
// NOT map to 'vegetables' (a meatless recipe is not proof the ready food is a
// vegetable component); unknown does NOT parse the name.
function getCompatibleFlavorsForCookedMeal(meal) {
  var protein = getCookedMealProteinType(meal);
  var result = { protein: protein, matchable: false, flavors: [] };

  // COOKED_PROTEIN_IDS excludes none / mixed / unknown by construction, so this
  // one membership check rejects all three non-answers.
  if (COOKED_PROTEIN_IDS.indexOf(protein) < 0) return result;
  result.matchable = true;

  var supertype = COOKED_PROTEIN_SUPERTYPES[protein] || null;

  var matches = [];
  (AppState.flavors || []).forEach(function(f) {
    if (!f || !Array.isArray(f.worksWith)) return;
    var exact = f.worksWith.indexOf(protein) >= 0;
    var viaSuper = !exact && supertype != null && f.worksWith.indexOf(supertype) >= 0;
    if (!exact && !viaSuper) return;
    matches.push({ flavor: f, specificity: exact ? 'exact' : 'supertype' });
  });

  matches.sort(function(a, b) {
    // 1. exact family match before generic-supertype match
    var sa = a.specificity === 'exact' ? 0 : 1;
    var sb = b.specificity === 'exact' ? 0 : 1;
    if (sa !== sb) return sa - sb;
    // 2. lower activeTime first; "not stated" (null) sorts last
    var ta = a.flavor.activeTime == null ? Infinity : a.flavor.activeTime;
    var tb = b.flavor.activeTime == null ? Infinity : b.flavor.activeTime;
    if (ta !== tb) return ta - tb;
    // 3. simpler preparation wins when otherwise equal (make-fresh first)
    var pa = FLAVOR_PREP_STYLE_RANK[a.flavor.preparationStyle];
    var pb = FLAVOR_PREP_STYLE_RANK[b.flavor.preparationStyle];
    pa = pa == null ? 99 : pa;
    pb = pb == null ? 99 : pb;
    if (pa !== pb) return pa - pb;
    // 4. stable deterministic tie-break: name, then id
    var n = String(a.flavor.name).localeCompare(String(b.flavor.name));
    if (n !== 0) return n;
    return String(a.flavor.id).localeCompare(String(b.flavor.id));
  });

  result.flavors = matches.slice(0, MEAL_LEGO_MAX_SUGGESTIONS);
  return result;
}

// ── Correcting a batch's identity ────────────────────────────────────────────
// The selector on the add form was the only way to state a protein, which meant a
// batch saved as Unknown, a mis-tap, or a batch whose recipe later changed could
// only be fixed by deleting and re-creating it. These three functions make it an
// in-place correction on the existing record.

// The <option> list for ANY cooked-protein selector, built from COOKED_PROTEIN_CHOICES
// so the vocabulary is written down once. `blankLabel` is what an empty value MEANS in
// this context: "Unknown" on the add form, "Auto · Chicken" on a batch that has a
// recipe to derive from.
function cookedProteinOptionsHtml(blankLabel, selectedId) {
  return [{ id: '', label: blankLabel }].concat(COOKED_PROTEIN_CHOICES).map(function(c) {
    return '<option value="' + escapeHtml(c.id) + '"' +
           (c.id === selectedId ? ' selected' : '') + '>' + escapeHtml(c.label) + '</option>';
  }).join('');
}

// index.html ships the add-form selector EMPTY and it is filled from code at boot,
// the same way hydrateIcons() fills in static icons. Before this, the nine ids and
// their labels were written out a second time in the markup: the invariant test
// caught a drift after the fact, but there is no drift to catch if the list only
// exists in one place.
function populateManualCookedProteinSelect() {
  var el = document.getElementById('manual-cooked-protein');
  if (el) el.innerHTML = cookedProteinOptionsHtml('Unknown', '');
}

// What clearing the pin would leave this batch reading as, spelled out on the empty
// option instead of shown as a blank. A recipe-backed batch still has an answer when
// nothing is pinned, so calling that option "Unknown" would be a lie; naming it
// "Auto · Chicken" is also what makes PINNING discoverable, because the user can see
// that Chicken-by-derivation and Chicken-by-choice are two different selections.
function cookedProteinAutoLabel(meal) {
  var derived = derivedCookedProteinType(meal);
  if (derived === COOKED_PROTEIN_UNKNOWN) return 'Unknown';
  if (derived === COOKED_PROTEIN_NONE) return 'Auto · No protein';
  if (derived === COOKED_PROTEIN_MIXED) return 'Auto · Mixed';
  // A derived family with no FLAVOR_PROTEINS entry is a family we cannot NAME. That
  // cannot happen while the two vocabularies agree, but the unguarded lookup used to
  // throw here instead of degrading, and this runs inside renderCookedMeals() — one
  // such batch would have blanked the entire Fridge list. hasOwnProperty, not
  // truthiness, so an id colliding with an Object.prototype key ('constructor') cannot
  // reach '.label' either. Falling back to 'Unknown' reuses the existing non-answer
  // rather than inventing a label from the slug or widening the vocabulary to fit.
  var known = Object.prototype.hasOwnProperty.call(FLAVOR_PROTEIN_BY_ID, derived)
    ? FLAVOR_PROTEIN_BY_ID[derived]
    : null;
  return known ? 'Auto · ' + known.label : 'Unknown';
}

// Correct or PIN one batch's identity. The only mutation is proteinType on the
// existing cookedMeals[] record, stamped and saved through the same path every other
// cooked-meal edit already uses (see setCookedStorage / updateCookedDate) — no new
// collection, no sync change, and no snapshot of derived truth.
//
// The blank option DELETES the field rather than storing 'unknown'. That is what keeps
// the precedence contract clean: an absent field means "ask the recipe", so a
// recipe-backed batch returns to deriving instead of being frozen at a non-answer, and
// there is still exactly one representation of "we do not know" rather than two.
// Anything that is neither a vocabulary id nor the blank option is ignored outright —
// a rejected value must not silently clear a pin the user already made.
function setCookedProteinType(id, value) {
  var meal = findCookedMeal(id);
  if (!meal) return;

  if (isCookedProteinChoice(value)) meal.proteinType = value;
  else if (value === '') delete meal.proteinType;
  else return;

  stampUpdated(meal);
  saveData();
  renderCookedMeals();
}

// Idempotent. Only ever repairs an incoherent pair; never invents portions for a
// batch that has none, so records saved before this wave stay untracked.
function normalizeCookedMeal(meal) {
  if (!meal || typeof meal !== 'object') return meal;

  var initial = portionCountOrNull(meal.initialPortions, 1);
  var remaining = portionCountOrNull(meal.portionsRemaining, 0);

  // Only one side present (a hand-edited record, or a partial import): mirror it
  // so the pair is coherent rather than half-tracked.
  if (initial == null && remaining != null && remaining > 0) initial = remaining;
  if (remaining == null && initial != null) remaining = initial;

  // Remaining must never exceed the original count. Raise the original rather
  // than clamping remaining down — clamping would silently delete food the user
  // says they still have.
  if (initial != null && remaining != null && remaining > initial) initial = remaining;

  meal.initialPortions = initial;
  meal.portionsRemaining = remaining;

  // Optional and additive. An absent field stays absent — records saved before this
  // wave are left exactly as they were, and nothing is inferred to fill the gap.
  // A value we do not recognise (hand-edited, or from a newer client) is dropped
  // rather than trusted, which returns the batch to `unknown`.
  if (meal.proteinType != null && !isCookedProteinChoice(meal.proteinType)) delete meal.proteinType;

  return meal;
}

function normalizeCookedMeals(meals) {
  if (!Array.isArray(meals)) return [];
  meals.forEach(normalizeCookedMeal);
  return meals;
}

function findCookedMeal(id) {
  return (AppState.cookedMeals || []).find(function(m) { return String(m.id) === String(id); }) || null;
}

// Does this batch track portions at all?
function cookedMealTracksPortions(meal) {
  return MealPrepFoodSafety.cookedMealTracksPortions(meal);
}

function formatPortions(n) {
  return n + (n === 1 ? ' portion' : ' portions');
}

// ── Consuming a portion ──────────────────────────────────────────────────────

// Append-only "ate one portion" fact. Written only from the "Used 1" tap below —
// NOT from the "Done" button (removeCookedMeal), whose own label ("Ate it all /
// remove") admits it also covers discarding food, so it is not a trustworthy
// consumption signal on its own. Never edited or removed afterward: there is no
// undo affordance for a single tap, matching this action's existing no-modal,
// no-confirmation design. recipeId/mealName are snapshotted at the moment of
// consumption so the fact reads correctly even if the batch is later removed.
function recordMealConsumption(meal, portionsConsumed) {
  AppState.mealConsumptions = AppState.mealConsumptions || [];
  var record = canonicalizeMealConsumption({
    // Collision-resistant, source-owned identity (crypto.randomUUID(), with an explicit
    // collision-checked fallback) — see generateMealConsumptionId(). The prior
    // Date.now()+small-random-suffix scheme could and did produce duplicate ids for two
    // distinct consumptions.
    id: generateMealConsumptionId(),
    cookedMealId: String(meal.id),
    recipeId: meal.recipeId != null ? String(meal.recipeId) : null,
    mealName: meal.name,
    portionsConsumed: portionsConsumed,
    consumedAt: new Date().toISOString()
  });
  if (!record) throw new Error('Refused to record an invalid meal consumption fact');
  AppState.mealConsumptions.push(record);
  return record;
}

// One tap = one portion gone. No modal, no fields, no per-person logging.
// The last portion finishes the batch through the SAME removal path the existing
// "Done" button uses, so there is no second deletion concept to keep in sync.
function cookedPortionAction(meal) {
  return 'useCookedPortion(\'' + escJAttr(meal.id) + '\',1,\'' + escJAttr(JSON.stringify(meal)) + '\',\'' + escJAttr(AppState.currentUser ? AppState.currentUser.uid : '') + '\')';
}

function useCookedPortion(id, amount, expectedMeal, expectedUid) {
  var meal = findCookedMeal(id);
  if (!meal || !homeMealUsable(meal) ||
      (meal.portionsRemaining != null && (!Number.isInteger(meal.portionsRemaining) || meal.portionsRemaining < 1 || meal.portionsRemaining > PORTION_COUNT_MAX)) ||
      (expectedMeal !== undefined && (JSON.stringify(meal) !== expectedMeal || (AppState.currentUser ? AppState.currentUser.uid : '') !== expectedUid)) ||
      (AppState.currentUser && !AppState.cloudReady) ||
      (AppState.cookedMeals || []).filter(function(m) { return String(m.id) === String(id); }).length !== 1 ||
      ownTombstone(ensureDeletions().cookedMeals, String(id))) {
    showErrorMessage('Use refused: check the current food, cooked date, storage and account readiness.');
    return;
  }
  amount = amount === undefined ? 1 : amount;
  if (!Number.isInteger(amount) || amount < 1 || amount > PORTION_COUNT_MAX ||
      (cookedMealTracksPortions(meal) && amount > meal.portionsRemaining)) return;

  if (!cookedMealTracksPortions(meal)) {
    // Untracked batch — nothing to count down. Treat it as finished, which is
    // what "Done" already meant for these. No portion count exists to attribute
    // a consumption fact to, so none is recorded here (see recordMealConsumption).
    finishCookedMeal(id);
    return;
  }

  // Generate and append before changing the batch. If local durable storage
  // rejects the combined state, restore BOTH facts and batch exactly as they were.
  var mealIndex = AppState.cookedMeals.indexOf(meal);
  var beforeMeal = Object.assign({}, meal);
  var beforeMeals = AppState.cookedMeals.map(function(row) { return Object.assign({}, row); });
  var beforeMealDeletions = pantrySyncCopy(normalizeDeletions(AppState.deletions).cookedMeals);
  var beforeFacts = AppState.mealConsumptions.slice();
  var next;
  try {
    recordMealConsumption(meal, amount);
    next = meal.portionsRemaining - amount;
    if (next <= 0) AppState.cookedMeals.splice(mealIndex, 1);
    else {
      meal.portionsRemaining = next;
      stampUpdated(meal);
    }
  } catch (error) {
    console.error('Could not record meal consumption:', error);
    showErrorMessage('Could not record that portion. Nothing was changed.');
    return;
  }

  saveData();
  if (!AppState.lastLocalSaveSucceeded) {
    AppState.mealConsumptions = beforeFacts;
    AppState.cookedMeals = beforeMeals;
    ensureDeletions().cookedMeals = beforeMealDeletions;
    renderCookedMeals();
    renderDashboard();
    refreshFreshnessAlerts();
    return;
  }

  if (next <= 0) {
    renderCookedMeals();
    renderDashboard();
    refreshFreshnessAlerts();
    showSuccessMessage('Finished ' + escapeHtml(beforeMeal.name) + ' — removed from your fridge.');
    return;
  }

  renderCookedMeals();
  renderDashboard();
  refreshFreshnessAlerts();
  showSuccessMessage(escapeHtml(meal.name) + ' — ' + formatPortions(next) + ' left.');
}

// Batch is gone. Reuses removeCookedMeal() so the tombstone/deletion behaviour is
// identical to the pre-existing "Done" action.
function finishCookedMeal(id, name) {
  var meal = findCookedMeal(id);
  var label = name || (meal && meal.name) || 'Meal';
  removeCookedMeal(id);
  renderDashboard();
  showSuccessMessage('Finished ' + escapeHtml(label) + ' — removed from your fridge.');
}

// ── "Do we already have something we can eat?" ───────────────────────────────

// Ranking bucket, lower eats first:
//   0  fridge food expiring soon    (use it before it is wasted)
//   1  fridge food generally        (fresher, but still perishable)
//   2  freezer food                 (keeps — the last resort)
function readyFoodBucket(meal) {
  var isFreezer = (meal.storage || 'fridge') === 'freezer';
  if (isFreezer) return 2;
  var daysLeft = daysLeftFrom(meal.cookedDate, cookedShelfLife(meal));
  if (daysLeft != null && daysLeft <= FRESHNESS_WARN_DAYS) return 0;
  return 1;
}

// Deterministic answer to "what ready food should we use first?".
// Uses only data the app already holds — storage, the existing freshness
// calculation, and portions. No model calls, no server, no new state.
//
// Expired batches are deliberately EXCLUDED: the freshness banner and the Home
// attention card already flag those for disposal, and recommending someone eat
// food that is past its date would be actively harmful.
function getReadyFoodSuggestions(limit) {
  // The availability rule is shared with the conversational Worker (TASK-092).
  var meals = (AppState.cookedMeals || []).filter(function(m) {
    return MealPrepFoodSafety.cookedMealAvailable(m, todayISO());
  });

  meals.sort(function(a, b) {
    var bucketDiff = readyFoodBucket(a) - readyFoodBucket(b);
    if (bucketDiff) return bucketDiff;

    // Within a bucket: soonest to spoil first (unknown shelf life sorts last).
    var da = daysLeftFrom(a.cookedDate, cookedShelfLife(a));
    var db = daysLeftFrom(b.cookedDate, cookedShelfLife(b));
    if (da == null && db != null) return 1;
    if (db == null && da != null) return -1;
    if (da != null && db != null && da !== db) return da - db;

    // Then finish the smaller remainder first, so odd single portions clear out
    // instead of lingering. Untracked batches sort after tracked ones.
    var pa = cookedMealTracksPortions(a) ? a.portionsRemaining : Infinity;
    var pb = cookedMealTracksPortions(b) ? b.portionsRemaining : Infinity;
    if (pa !== pb) return pa - pb;

    return String(a.name).localeCompare(String(b.name));
  });

  return limit ? meals.slice(0, limit) : meals;
}

// Use the same optional additions as the recipe details, with the existing
// generic side hint as a fallback for a protein batch.
function readyFoodBalanceHint(meal) {
  if (!meal || meal.recipeId == null) return '';
  var recipe = (AppState.recipes || []).find(function(r) {
    return String(r.id) === String(meal.recipeId);
  });
  if (!canSuggestBalancedPlate(recipe)) return '';
  var hint = balancedPlateHint(recipe, AppState);
  if (hint) return hint;
  var mb = normalizeMealBalance(recipe.mealBalance);
  if (!mb.protein) return ''; // only worth suggesting sides for a protein batch
  var missing = [];
  if (!mb.vegetables) missing.push('veg');
  if (!mb.carb) missing.push('rice');
  return missing.length ? 'add ' + missing.join(' + ') : '';
}

// One short line describing where it is and how long it keeps.
function readyFoodMetaLine(meal) {
  var parts = [];
  if (cookedMealTracksPortions(meal)) parts.push(formatPortions(meal.portionsRemaining));
  parts.push((meal.storage || 'fridge') === 'freezer' ? 'freezer' : 'fridge');

  var daysLeft = daysLeftFrom(meal.cookedDate, cookedShelfLife(meal));
  if (daysLeft != null) {
    if (daysLeft === 0) parts.push('use today');
    else if (daysLeft <= FRESHNESS_WARN_DAYS) parts.push('use soon · ' + daysLeft + 'd left');
    else parts.push(daysLeft + 'd left');
  }
  return parts.join(' · ');
}

function cookedShelfLife(m) {
  return MealPrepFoodSafety.cookedShelfLife(m);
}

function setCookedStorage(id, storage) {
  var m = (AppState.cookedMeals || []).find(function(x) { return String(x.id) === String(id); });
  if (!m) return;
  m.storage = storage;
  stampUpdated(m);
  saveData();
  renderCookedMeals();
  refreshFreshnessAlerts();
}

function updateCookedDate(id, value) {
  var m = (AppState.cookedMeals || []).find(function(x) { return String(x.id) === String(id); });
  if (!m) return;
  m.cookedDate = value || todayISO();
  stampUpdated(m);
  saveData();
  renderCookedMeals();
  refreshFreshnessAlerts();
}

function removeCookedMeal(id) {
  AppState.cookedMeals = (AppState.cookedMeals || []).filter(function(x) { return String(x.id) !== String(id); });
  saveData();
  renderCookedMeals();
  refreshFreshnessAlerts();
}

// ── Meal Lego v1 — "Try with" on a Ready Food card ───────────────────────────
// Pure rendering: the whole decision is getCompatibleFlavorsForCookedMeal(). A
// secondary row UNDER the card controls so it never competes with [Used 1] for
// attention. Nothing here mutates or persists.
function mealLegoTryWithHtml(meal) {
  var compat = getCompatibleFlavorsForCookedMeal(meal);

  if (compat.matchable && compat.flavors.length) {
    var chips = compat.flavors.map(function(entry) {
      var f = entry.flavor;
      var t = f.activeTime != null ? ' · ' + f.activeTime + ' min' : '';
      return '<button type="button" class="meal-lego-chip" ' +
        'onclick="openFlavorFromReadyFood(\'' + escJAttr(String(f.id)) + '\')">' +
        escapeHtml(f.name) + escapeHtml(t) + '</button>';
    }).join('');
    return '<div class="meal-lego-try">' +
      '<span class="meal-lego-label">Try with</span>' +
      '<span class="meal-lego-chips">' + chips + '</span>' +
      '</div>';
  }

  // Unknown ONLY: a quiet, visually secondary nudge toward the protein selector
  // already on this card. Not an error, not a blocker, never a modal. Not shown
  // for mixed / none — those are real answers, not gaps to fill.
  if (compat.protein === COOKED_PROTEIN_UNKNOWN) {
    return '<div class="meal-lego-try meal-lego-try--hint">' +
      '<span class="meal-lego-set-hint">' + icon('lightbulb') + ' Set protein to see flavor ideas</span>' +
      '</div>';
  }
  return '';
}

// Open the Flavor Library entry behind a "Try with" chip. The user's existing
// flavor filters are LEFT INTACT: we navigate to the tab, let renderFlavors()
// apply the filters as it always does, then reveal the target only if it
// survived them. A chip for a flavor the user has filtered out shows a one-line
// notice rather than silently resetting their filter preferences.
function openFlavorFromReadyFood(flavorId) {
  showTab('flavors');
  var card = document.querySelector('.flavor-card[data-flavor-id="' + escJ(String(flavorId)) + '"]');
  if (!card) {
    var f = findFlavor(flavorId);
    showSuccessMessage((f ? f.name : 'That flavor') + ' is hidden by your current Flavor Library filter.');
    return;
  }
  var detail = card.querySelector('.flavor-detail');
  if (detail) detail.classList.remove('hidden');
  if (card.scrollIntoView) card.scrollIntoView({ behavior: 'smooth', block: 'center' });
}

// ── Last full inventory check ────────────────────────────────────────────────
// A manual confidence stamp ("I physically reconciled the fridge/freezer/pantry
// enough to trust the current app inventory"), not an audit and not household
// collaboration. One scalar timestamp — see AppState.inventoryVerifiedAt and D-075.
// Deliberately NOT called "accurate" or "guaranteed" anywhere in the UI: household
// changes can happen after the tap, so only "checked"/"verified" language is used.

// Whole-day granularity (matches todayISO()/daysLeftFrom()'s existing freshness
// math elsewhere in this app) — "today", "yesterday", or "N days ago".
function formatDaysAgo(iso) {
  var then = new Date(iso);
  if (isNaN(then)) return null;
  var startOfThen = new Date(then.getFullYear(), then.getMonth(), then.getDate());
  var startOfNow = new Date();
  startOfNow = new Date(startOfNow.getFullYear(), startOfNow.getMonth(), startOfNow.getDate());
  var days = Math.round((startOfNow - startOfThen) / 86400000);
  if (days <= 0) return 'today';
  if (days === 1) return 'yesterday';
  return days + ' days ago';
}

function verifyInventoryChecked() {
  AppState.inventoryVerifiedAt = new Date().toISOString();
  saveData();
  renderInventoryVerifiedStatus();
  showSuccessMessage('Inventory checked.');
}

function renderInventoryVerifiedStatus() {
  var el = document.getElementById('inventory-verify-status');
  if (!el) return;
  var at = AppState.inventoryVerifiedAt;
  if (!at) { el.textContent = 'Inventory not yet verified'; return; }
  var rel = formatDaysAgo(at);
  const date = new Date(at);
  el.textContent = 'Inventory checked ' + (rel || 'on ' +
    (isNaN(date) ? date.toLocaleDateString() : formatLocalDate(date)));
  el.title = 'Last verified ' + new Date(at).toLocaleString();
}

window.verifyInventoryChecked = verifyInventoryChecked;

function renderCookedMeals() {
  var list = document.getElementById('cooked-meals-list');
  if (!list) return;
  renderStockHealth();
  var section = document.getElementById('cooked-meals-section');
  var meals = AppState.cookedMeals || [];

  if (meals.length === 0) {
    if (section) section.classList.remove('hidden');
    list.innerHTML = emptyState('utensils', 'No stored meals yet', 'Add takeout, leftovers, or mark a recipe cooked to track fridge/freezer freshness.');
    return;
  }
  if (section) section.classList.remove('hidden');

  function buildCookedCard(m) {
    var signal = cookedDateSignal(m);
    var fs = signal.kind === 'check' ? checkFreshnessStatus(FREEZER_CHECK_LABEL) : freshnessStatus(signal.daysLeft);
    var sourceLabel = m.source === 'takeout' ? 'Takeout' : (m.source === 'leftovers' ? 'Leftovers' : '');
    var idArg = escJAttr(m.id); // stored ids are untrusted (imports, synced records)
    var h = '<div class="cooked-card ' + fs.cls + '">';
    h += '<div class="cooked-card-main">';
    h += '<span class="cooked-name">' + icon('utensils') + ' ' + escapeHtml(m.name) + (sourceLabel ? ' <span class="cooked-source">' + sourceLabel + '</span>' : '') + '</span>';
    if (cookedMealTracksPortions(m)) {
      h += '<span class="cooked-portions">' + escapeHtml(formatPortions(m.portionsRemaining)) + '</span>';
    }
    if (fs.label) h += '<span class="cooked-badge">' + fs.icon + ' ' + fs.label + '</span>';
    h += '</div>';
    h += '<div class="cooked-card-meta">';
    h += '<label class="cooked-field" title="Date cooked">' + icon('chef-hat') + ' <input type="date" value="' + escapeHtml(m.cookedDate || '') + '" onchange="updateCookedDate(\'' + idArg + '\', this.value)"></label>';
    h += '<div class="cooked-storage-toggle">';
    h += '<button class="' + (m.storage === 'fridge' ? 'active' : '') + '" onclick="setCookedStorage(\'' + idArg + '\', \'fridge\')">' + icon('refrigerator') + ' Fridge ' + formatStorageLife(m.fridgeLife) + '</button>';
    h += '<button class="' + (m.storage === 'freezer' ? 'active' : '') + '" onclick="setCookedStorage(\'' + idArg + '\', \'freezer\')">' + icon('snowflake') + ' Freezer ' + formatStorageLife(m.freezerLife) + '</button>';
    h += '</div>';
    // Occasional correction, not a logging chore: it sits with the other in-place
    // card fields (date, storage) and is never prompted for. Blank stays blank.
    h += '<label class="cooked-field cooked-protein-field" title="Protein — used to suggest flavours to try">' + icon('drumstick') +
         ' <select aria-label="Protein for ' + escapeHtml(m.name) + '" onchange="setCookedProteinType(\'' + idArg + '\', this.value)">' +
         cookedProteinOptionsHtml(cookedProteinAutoLabel(m), isCookedProteinChoice(m.proteinType) ? m.proteinType : '') +
         '</select></label>';
    if (cookedMealTracksPortions(m)) {
      h += '<button class="cooked-use-one" onclick="' + cookedPortionAction(m) + '" title="Ate one portion">' + icon('utensils') + ' Used 1</button>';
    }
    h += '<button class="cooked-remove" onclick="removeCookedMeal(\'' + idArg + '\')" title="Ate it all / remove">' + icon('check') + ' Done</button>';
    h += '</div>';
    h += mealLegoTryWithHtml(m);
    h += '</div>';
    return h;
  }

  var groups = [
    { key: 'fridge', label: icon('refrigerator') + ' In the Fridge' },
    { key: 'freezer', label: icon('snowflake') + ' In the Freezer' }
  ];
  var html = '';
  groups.forEach(function(g) {
    var items = meals.filter(function(m) { return (m.storage || 'fridge') === g.key; });
    if (items.length === 0) return;
    items.sort(function(a, b) {
      var da = daysLeftFrom(a.cookedDate, cookedShelfLife(a));
      var db = daysLeftFrom(b.cookedDate, cookedShelfLife(b));
      if (da == null) return 1;
      if (db == null) return -1;
      return da - db;
    });
    html += '<div class="fridge-subsection-title">' + g.label +
            ' <span class="fridge-subsection-count">(' + items.length + ')</span></div>';
    items.forEach(function(m) { html += buildCookedCard(m); });
  });
  list.innerHTML = html;
}

// ── Needs Attention ──────────────────────────────────────────────────
// One attention list over TWO record types: raw pantry items and cooked meals.
// Deliberately not one data model — each keeps its own shape and its own
// shelf-life rule; only the presentation is unified. See DECISIONS D-057.

// A same-day acknowledgement applies only to advisory quality checks. Existing
// saved acknowledgements cannot hide mandatory safety or printed use-by limits.
function isKeptToday(rec) {
  if (!rec || rec.keptOn !== todayISO()) return false;
  var signal = rec.cookedDate != null ? cookedDateSignal(rec) : pantryDateSignal(rec);
  return signal.kind === 'check' && !signal.safety;
}

function cookedDateSignal(meal) {
  return MealPrepFoodSafety.cookedDateSignal(meal, todayISO());
}

function findAttentionRecord(kind, id) {
  var list = kind === 'cooked' ? (AppState.cookedMeals || []) : (AppState.pantry || []);
  return list.find(function(r) { return String(r.id) === String(id); }) || null;
}

function attentionEntry(kind, record) {
  return { kind: kind, id: record.id, name: record.name,
    date: kind === 'cooked' ? record.cookedDate : record.expiryDate };
}

function collectAttentionItems() {
  var buckets = { expired: [], check: [], 'use-soon': [] };
  function scan(kind, list) {
    (list || []).forEach(function(rec) {
      var signal = kind === 'cooked' ? cookedDateSignal(rec) : pantryDateSignal(rec);
      if (!signal.kind || (signal.kind === 'check' && !signal.safety && isKeptToday(rec))) return;
      var entry = attentionEntry(kind, rec);
      entry.daysLeft = signal.daysLeft;
      if (signal.safety) {
        entry.safety = signal.safety;
        entry.limitDays = signal.limitDays;
        entry.safetyClass = signal.safetyClass;
      }
      if (signal.kind === 'check') entry.checkLabel = kind === 'cooked' ? FREEZER_CHECK_LABEL : pantryCheckLabel(signal);
      buckets[signal.kind].push(entry);
    });
  }
  scan('pantry', AppState.pantry);
  scan('cooked', AppState.cookedMeals);
  var byDays = function(a, b) { return a.daysLeft - b.daysLeft; };
  Object.values(buckets).forEach(function(items) { items.sort(byDays); });
  var low = (AppState.pantry || []).filter(function(p) {
    return isStaple(p) && p.stockLevel === 'low';
  });
  return { expired: buckets.expired, check: buckets.check, useSoon: buckets['use-soon'], low: low };
}

// Advisory quality acknowledgement; never overrides a mandatory safety limit.
function keepAttentionItem(kind, id) {
  var rec = findAttentionRecord(kind, id);
  if (!rec) return;
  var signal = kind === 'cooked' ? cookedDateSignal(rec) : pantryDateSignal(rec);
  if (signal.kind !== 'check' || signal.safety) {
    showErrorMessage('This safety limit cannot be dismissed. Review the food and its dates.');
    return;
  }
  rec.keptOn = todayISO();
  stampUpdated(rec);
  saveData();
  renderDashboard();
  renderPantry();
  renderCookedMeals();
  refreshFreshnessAlerts();
}

// Remove one named row using the existing explicit deletion path.
function removeAttentionItem(kind, id) {
  var rec = findAttentionRecord(kind, id);
  if (!rec) return;
  var collection = kind === 'cooked' ? 'cookedMeals' : 'pantry';
  writeTombstone(collection, rec.id, new Date().toISOString());
  if (kind === 'cooked') {
    AppState.cookedMeals = (AppState.cookedMeals || []).filter(function(x) { return String(x.id) !== String(id); });
  } else {
    AppState.pantry = (AppState.pantry || []).filter(function(x) { return String(x.id) !== String(id); });
  }
  snapshotIdBaseline();
  saveData();
  renderDashboard();
  renderPantry();
  renderCookedMeals();
  renderGroceryList();
  refreshFreshnessAlerts();
  showSuccessMessage('Removed "' + rec.name + '"');
}

function confirmExpiredRemoval(title, expired, onConfirm) {
  function stillBulkExpired(e) {
    if (e.safety) return false;
    var records = e.kind === 'cooked' ? AppState.cookedMeals : AppState.pantry;
    var matches = (records || []).filter(rec => String(rec.id) === String(e.id));
    if (matches.length !== 1) return false;
    var rec = matches[0];
    var current = attentionEntry(e.kind, rec);
    var signal = e.kind === 'cooked' ? cookedDateSignal(rec) : pantryDateSignal(rec);
    return current.name === e.name && current.date === e.date && signal.kind === 'expired' && !signal.safety && !isKeptToday(rec);
  }
  if (!expired.length || !expired.every(stillBulkExpired)) return;
  var list = expired.map(function(e) {
    return '<li><strong>' + escapeHtml(e.name) + '</strong> — ' +
      (e.kind === 'cooked' ? 'cooked ' : '') + escapeHtml(e.date) + '</li>';
  }).join('');
  showConfirmDialog(title,
    '<ul class="confirm-expired-list" tabindex="0" aria-label="Records to remove">' + list + '</ul>' +
      '<p>Estimated dates and best-before items are not included.</p>',
    'Remove ' + expired.length, 'Cancel', function() {
      // The realtime listener can replace inventory while the dialog is open.
      if (!expired.every(stillBulkExpired)) {
        showErrorMessage('The expired list changed. Review it again before removing food.');
        return;
      }
      if (createBackup('Remove expired food')) onConfirm();
    });
}

// Write one explicit tombstone per confirmed id before dropping the records so
// the MASS_DELETE_GUARD cannot suppress a legitimate bulk removal.
function removeAllExpired() {
  var expired = collectAttentionItems().expired.filter(e => !e.safety);
  if (expired.length === 0) return;

  confirmExpiredRemoval('Remove expired food?', expired,
    function() {
      var when = new Date().toISOString();
      var doomed = { pantry: new Set(), cookedMeals: new Set() };
      expired.forEach(function(e) {
        var collection = e.kind === 'cooked' ? 'cookedMeals' : 'pantry';
        doomed[collection].add(String(e.id));
        writeTombstone(collection, e.id, when);
      });
      AppState.pantry = (AppState.pantry || []).filter(function(x) { return !doomed.pantry.has(String(x.id)); });
      AppState.cookedMeals = (AppState.cookedMeals || []).filter(function(x) { return !doomed.cookedMeals.has(String(x.id)); });
      pantrySelectMode = false;
      pantrySelectedIds.clear();
      snapshotIdBaseline();
      saveData();
      renderDashboard();
      renderPantry();
      renderCookedMeals();
      renderGroceryList();
      refreshFreshnessAlerts();
      showSuccessMessage('Removed ' + expired.length + ' expired item' + (expired.length !== 1 ? 's' : ''));
    }
  );
}

// ── Freshness alerts (app-open banner + Fridge tab badge) ────────────────────

// Counts of items needing attention across pantry + cooked meals.
function getFreshnessAlerts() {
  var attention = collectAttentionItems();
  function count(kind) {
    function ofKind(entry) { return entry.kind === kind; }
    return { expired: attention.expired.filter(ofKind).length, expiring: attention.useSoon.filter(ofKind).length };
  }
  return {
    pantry: count('pantry'),
    cooked: count('cooked'),
    expired: attention.expired.length,
    expiring: attention.useSoon.length,
    check: attention.check.length
  };
}

var _freshnessBannerDismissed = false;

// On-open banner: appears above all tabs when something needs attention.
function renderFreshnessBanner() {
  var el = document.getElementById('freshness-alert-banner');
  if (!el) return;
  var a = getFreshnessAlerts();
  if (_freshnessBannerDismissed || (a.expired + a.expiring + a.check) === 0) {
    el.classList.add('hidden');
    return;
  }
  var parts = [];
  if (a.expired) parts.push('<span class="fresh-dot fdot-red"></span> ' + a.expired + ' expired');
  if (a.check) parts.push('<span class="fresh-dot fdot-amber"></span> ' + a.check + ' to check');
  if (a.expiring) parts.push('<span class="fresh-dot fdot-amber"></span> ' + a.expiring + ' expiring soon');
  el.className = 'freshness-banner ' + (a.expired ? 'fresh-expired' : 'fresh-warn');
  el.innerHTML =
    '<span class="freshness-banner-text">' + icon('triangle-alert') + ' ' + parts.join(' · ') + '</span>' +
    '<span class="freshness-banner-actions">' +
      '<button class="freshness-banner-view" onclick="viewFreshnessDetails()">View</button>' +
      '<button class="freshness-banner-close" onclick="dismissFreshnessBanner()" title="Dismiss">×</button>' +
    '</span>';
}

function dismissFreshnessBanner() {
  _freshnessBannerDismissed = true;
  var el = document.getElementById('freshness-alert-banner');
  if (el) el.classList.add('hidden');
}

function goToFreshnessTab() {
  dismissFreshnessBanner();
  openKitchenSection('ready');
}

// The global banner's own "View" action — distinct from goToFreshnessTab(),
// which the Ready-to-eat / What-should-we-eat cards still use to jump to the
// Fridge tab for a specific item. This one opens Home's own attention detail
// (Keep/Remove/use-soon list) instead, so View never duplicates the banner
// with a second summary — it reveals the one place the actions live.
function viewFreshnessDetails() {
  dismissFreshnessBanner();
  openAttentionView();
}

// Small count badge on the My Fridge tab.
function updateFreshnessBadges() {
  var a = getFreshnessAlerts();
  var count = a.expired + a.expiring + a.check;
  var btn = document.querySelector('.tab-btn[data-tab="fridge"]');
  if (!btn) return;
  var badge = btn.querySelector('.tab-badge');
  if (count <= 0) { if (badge) badge.remove(); return; }
  if (!badge) {
    badge = document.createElement('span');
    badge.className = 'tab-badge';
    btn.appendChild(badge);
  }
  badge.textContent = count;
  badge.classList.toggle('tab-badge--expired', a.expired > 0);
}

function refreshFreshnessAlerts() {
  withHouseholdRender(() => {
    renderFreshnessBanner();
    renderSyncConflictBanner();
    updateFreshnessBadges();
    updateAppAttentionBadge();
  });
}

var lastFreshnessDay;
var freshnessMidnightTimer;

function startFreshnessClock() {
  lastFreshnessDay = todayISO();
  setInterval(refreshFreshnessFromClock, 30000);
  scheduleFreshnessMidnight();
}

function scheduleFreshnessMidnight() {
  clearTimeout(freshnessMidnightTimer);
  const now = new Date();
  const nextDay = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
  freshnessMidnightTimer = setTimeout(function() {
    refreshFreshnessFromClock();
    scheduleFreshnessMidnight();
  }, nextDay - now);
}

function refreshFreshnessFromClock() {
  refreshFreshnessAlerts();
  const day = todayISO();
  if (day === lastFreshnessDay) return;
  lastFreshnessDay = day;
  renderHouseholdTab(document.querySelector('.tab-content.active'), false);
}

// ── Food attention notifications ─────────────────────────────────────────────
// HONEST SCOPE. This app is a static GitHub Pages PWA with no push server, so a
// notification can only be raised while the page is actually running: at app
// open, and when the app is brought back to the foreground. Nothing here fires
// while the app is closed. See DECISIONS D-058.
//
// Notifications consume the Expired and Use soon buckets from collectAttentionItems().
//
// State lives in its own device-local localStorage key, NOT in AppState: this is
// per-device notification bookkeeping, and syncing it would mean one device's
// "already told you" silencing another device. Matches the existing precedent of
// mealPrepHelpSeen / pantryOnboardingDone.

var FOOD_ALERTS_KEY = 'mealPrepFoodAlerts';

function loadFoodAlertPrefs() {
  try {
    var raw = localStorage.getItem(FOOD_ALERTS_KEY);
    if (!raw) return { enabled: false, announced: {} };
    var p = JSON.parse(raw) || {};
    return {
      enabled: !!p.enabled,
      announced: (p.announced && typeof p.announced === 'object') ? p.announced : {}
    };
  } catch (e) {
    return { enabled: false, announced: {} };
  }
}

function saveFoodAlertPrefs(prefs) {
  try { localStorage.setItem(FOOD_ALERTS_KEY, JSON.stringify(prefs)); } catch (e) {}
}

// iOS Safari only exposes Notification to an installed home-screen PWA, so this
// is a real "no" on plenty of devices, not a formality.
function notificationsSupported() {
  return typeof Notification !== 'undefined';
}

function notificationPermission() {
  return notificationsSupported() ? Notification.permission : 'unsupported';
}

// One ledger row per record: "<kind>:<id>" -> the state last announced for it.
// The ledger is rewritten from the CURRENT world on every run, so food that was
// eaten, removed or kept stops being remembered and a genuine relapse later can
// announce again.
function attentionSignature(attention) {
  var sig = {};
  attention.useSoon.forEach(function(e) { sig[e.kind + ':' + e.id] = 'use-soon'; });
  attention.expired.forEach(function(e) { sig[e.kind + ':' + e.id] = 'expired'; });
  return sig;
}

// Only records whose state CHANGED are worth a notification. Unchanged food is
// silent forever; use-soon food that crosses into expired is genuinely new news
// and announces once more.
function findNewAttention(attention, announced) {
  var seen = announced || {};
  function pick(list, state) {
    return list.filter(function(e) { return seen[e.kind + ':' + e.id] !== state; });
  }
  return {
    expired: pick(attention.expired, 'expired'),
    useSoon: pick(attention.useSoon, 'use-soon')
  };
}

function attentionNameList(list) {
  var n = list.map(function(e) { return e.name; });
  if (n.length === 0) return '';
  if (n.length === 1) return n[0];
  if (n.length === 2) return n[0] + ' and ' + n[1];
  return n[0] + ', ' + n[1] + ' and ' + (n.length - 2) + ' more';
}

// Grouped copy: ONE notification for the whole kitchen, never one per item.
// Expired food is only ever offered for review — never for eating. Returns null
// when there is nothing new, which is the common case.
function buildAttentionNotification(fresh) {
  var exp = (fresh && fresh.expired) || [];
  var soon = (fresh && fresh.useSoon) || [];
  if (exp.length + soon.length === 0) return null;

  var soonTail = soon.length
    ? ' ' + attentionNameList(soon) + ' should be used soon.'
    : '';

  if (exp.length === 1) {
    return {
      title: exp[0].name + ' expired',
      body: 'Open Meal Prep to review it.' + soonTail
    };
  }
  if (exp.length > 1) {
    return {
      title: exp.length + ' foods expired',
      body: 'Open Meal Prep to review them.' + soonTail
    };
  }
  return {
    title: 'Food needs attention',
    body: attentionNameList(soon) + ' should be used soon.'
  };
}

// A notification never acts on food. It only lands the user back on the Needs
// Attention card, where Keep / Remove / Use already live.
function openAttentionView() {
  try { window.focus(); } catch (e) {}
  showTab('dashboard');
  var card = document.querySelector('.dash-card--warn');
  if (card && 'open' in card) card.open = true; // compact by default; a notification always reveals detail
  if (card && card.scrollIntoView) {
    // The sticky header's height varies with viewport and text size, so measure it.
    var header = document.querySelector('.app-header');
    card.style.scrollMarginTop = ((header ? header.offsetHeight : 0) + 8) + 'px';
    card.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
}

// Android Chrome forbids the page-side `new Notification()` constructor and
// requires the service worker's showNotification(). Prefer the SW path and fall
// back to the constructor where there is no registration (desktop, file://).
function showAttentionNotification(payload) {
  var opts = {
    body: payload.body,
    tag: 'meal-prep-attention', // replaces the previous alert instead of stacking
    renotify: true,
    icon: './icon.svg',
    badge: './icon.svg',
    data: { action: 'show-attention' }
  };
  var reg = null;
  try {
    if (navigator.serviceWorker && navigator.serviceWorker.getRegistration) {
      reg = navigator.serviceWorker.getRegistration();
    }
  } catch (e) { reg = null; }

  return Promise.resolve(reg).catch(function() { return null; }).then(function(r) {
    if (r && r.showNotification) return r.showNotification(payload.title, opts);
    return showAttentionNotificationFallback(payload, opts);
  }).catch(function() {
    return showAttentionNotificationFallback(payload, opts);
  });
}

function showAttentionNotificationFallback(payload, opts) {
  try {
    var n = new Notification(payload.title, opts);
    n.onclick = function() { openAttentionView(); n.close(); };
  } catch (e) {
    // Some platforms refuse page-constructed notifications. Nothing to do —
    // the in-app banner and badge still carry the same information.
  }
}

// The single entry point. Called at app open and on resume. Silent unless the
// user opted in AND the browser granted permission.
function maybeNotifyAttention() {
  var prefs = loadFoodAlertPrefs();
  if (!prefs.enabled) return Promise.resolve(null);
  if (notificationPermission() !== 'granted') return Promise.resolve(null);

  var attention = collectAttentionItems(); // Kitchen Truth, untouched
  var fresh = findNewAttention(attention, prefs.announced);
  prefs.announced = attentionSignature(attention);
  saveFoodAlertPrefs(prefs);

  var payload = buildAttentionNotification(fresh);
  if (!payload) return Promise.resolve(null);
  return showAttentionNotification(payload).then(function() { return payload; });
}

// App-icon badge for outstanding attention items. No permission of its own, no
// server, and it survives the app being closed on an installed PWA — the one
// piece of "while you're away" signal this architecture can honestly provide.
function updateAppAttentionBadge() {
  try {
    if (!navigator.setAppBadge) return;
    var a = getFreshnessAlerts();
    var count = a.expired + a.expiring + a.check;
    if (count > 0) navigator.setAppBadge(count).catch(function() {});
    else if (navigator.clearAppBadge) navigator.clearAppBadge().catch(function() {});
  } catch (e) { /* unsupported or blocked — the in-app badge still shows it */ }
}

// ── Settings: Food expiry alerts ─────────────────────────────────────────────

function foodAlertStatusText() {
  if (!notificationsSupported()) return 'Not supported on this browser';
  if (Notification.permission === 'denied') return 'Blocked in browser settings';
  return (loadFoodAlertPrefs().enabled && Notification.permission === 'granted') ? 'On' : 'Off';
}

function renderFoodAlertSetting() {
  var el = document.getElementById('settings-food-alerts-state');
  if (!el) return;
  var state = foodAlertStatusText();
  el.textContent = state;
  el.className = 'settings-row-state' + (state === 'On' ? ' settings-row-state--on' : '');
  var btn = document.getElementById('settings-food-alerts-row');
  if (btn) btn.disabled = !notificationsSupported() || Notification.permission === 'denied';
}

// The ONLY place that calls Notification.requestPermission(). Nothing on page
// load asks. A denial changes nothing else about the app.
function toggleFoodAlerts() {
  if (loadFoodAlertPrefs().enabled) {
    var off = loadFoodAlertPrefs();
    off.enabled = false;
    saveFoodAlertPrefs(off);
    renderFoodAlertSetting();
    return Promise.resolve(false);
  }
  if (!notificationsSupported()) { renderFoodAlertSetting(); return Promise.resolve(false); }

  return Promise.resolve()
    .then(function() { return Notification.requestPermission(); })
    .catch(function() { return 'denied'; })
    .then(function(result) {
      if (result !== 'granted') {
        renderFoodAlertSetting();
        return false;
      }
      var on = loadFoodAlertPrefs();
      on.enabled = true;
      saveFoodAlertPrefs(on);
      renderFoodAlertSetting();
      maybeNotifyAttention();
      return true;
    });
}

function togglePantryCard(safeId) {
  var detail = document.getElementById('pdetail-' + safeId);
  var btn = detail ? detail.parentElement.querySelector('.pantry-info-btn') : null;
  if (!detail) return;
  var hidden = detail.classList.toggle('hidden');
  if (btn) btn.textContent = hidden ? 'ℹ️ Guide' : '▲ Hide';
}

function togglePantrySection() {
  const body = document.getElementById('pantry-body');
  const icon = document.getElementById('pantry-toggle-icon');
  const isHidden = body.classList.toggle('hidden');
  icon.textContent = isHidden ? '▶' : '▼';
}

function addToPantry(forceAdd) {
  const input = document.getElementById('pantry-input');
  const name = input.value.trim();
  if (!name) { input.focus(); return; }

  if (!forceAdd && AppState.pantry.some(p => p.name.toLowerCase() === name.toLowerCase())) {
    showConfirmDialog(
      'Already in your kitchen',
      'You already have <strong>' + escapeHtml(name) + '</strong> in your kitchen. Add another one?',
      'Add another',
      'Cancel',
      function() { addToPantry(true); }
    );
    return;
  }

  var category = inferCategory(name);
  var storage = inferStorage(name, category);
  var dbEntry = INGREDIENT_DB.find(function(i) { return i.name.toLowerCase() === name.toLowerCase(); });

  // Quantity, unit and expiry come from their own inputs and are stored in their
  // own fields — never folded into name. Same record shape the bulk-add path
  // produces, so both entry points yield identical inventory.
  var qtyEl = document.getElementById('pantry-qty');
  var unitEl = document.getElementById('pantry-unit');
  var expiryEl = document.getElementById('pantry-expiry');
  var dateKindEl = document.getElementById('pantry-printed-date-kind');
  var qtyRaw = qtyEl ? qtyEl.value.trim() : '';
  var qty = parseFloat(qtyRaw);
  if (qtyRaw === '' || isNaN(qty) || qty <= 0) qty = null;
  var unit = unitEl ? unitEl.value.trim() : '';
  var expiry = (expiryEl && expiryEl.value) ? expiryEl.value : '';

  AppState.pantry.push({
    id: Date.now() + Math.random(),
    name: name,
    category: category,
    // purchaseDate + shelfLifeDays are kept even in expiry mode so that flipping
    // the card's date toggle back to "bought" still has something to count from.
    purchaseDate: todayISO(),
    shelfLifeDays: ingredientShelfLife(name, category),
    storage: storage,
    quantity: qty,
    unit: unit || (dbEntry ? dbEntry.unit : ''),
    staple: dbEntry ? !!dbEntry.isStaple : undefined,
    expiryDate: expiry || null,
    dateMode: expiry ? 'expiry' : undefined,
    ...(expiry && dateKindEl?.value === 'best-before' ? { printedDateKind: 'best-before' } : {})
  });

  input.value = '';
  if (qtyEl) qtyEl.value = '';
  if (unitEl) unitEl.value = '';
  if (expiryEl) expiryEl.value = '';
  if (dateKindEl) dateKindEl.value = '';
  input.focus();

  saveData();
  renderPantry();
  refreshFreshnessAlerts();
  renderGroceryList();
  showSuccessMessage('Added "' + name + '" to your kitchen');
}

function openBulkAddModal() {
  const ta = document.getElementById('bulk-add-textarea');
  if (ta) ta.value = '';
  const warn = document.getElementById('bulk-add-warnings');
  if (warn) warn.innerHTML = '';
  const exp = document.getElementById('bulk-add-expiry');
  if (exp) exp.value = '';
  const storage = document.getElementById('bulk-add-default-storage');
  if (storage) storage.value = '';
  const modal = document.getElementById('bulk-add-modal');
  if (modal) { modal.classList.remove('hidden'); if (ta) setTimeout(() => ta.focus(), 50); }
}
function closeBulkAddModal() {
  stopVoiceInput();
  const modal = document.getElementById('bulk-add-modal');
  if (modal) modal.classList.add('hidden');
}

function confirmBulkAdd() {
  const ta = document.getElementById('bulk-add-textarea');
  const raw = (ta ? ta.value : '').trim();
  if (!raw) { closeBulkAddModal(); return; }

  const expiryInput = document.getElementById('bulk-add-expiry');
  const bulkExpiry = expiryInput ? expiryInput.value : '';
  const defaultStorageInput = document.getElementById('bulk-add-default-storage');
  const defaultStorage = defaultStorageInput ? defaultStorageInput.value.trim() : '';

  const lines = raw.split('\n').map(l => l.trim()).filter(Boolean);
  const lotIds = new Set([...AppState.pantry.map(lot => String(lot.id)), ...Object.keys(ensureDeletions().pantry)]);
  // One result per submitted line, in submission order. Four states, because the user
  // can only act on one of them:
  //   'added'     — a pantry record was created. Finished; drops out of the textarea.
  //   'merged'    — the purchase topped up existing stock. Finished; drops out too.
  //   'skipped'   — deliberately not added and NOT fixable by editing the line (already
  //                 in pantry, and the line carries no quantity to add). Also finished —
  //                 leaving it would re-warn forever.
  //   'attention' — not added, and the user can fix it by editing. Stays in the textarea.
  // Classification is by explicit status, never by matching warning text.
  const results = [];

  // Regex to parse "Name qty unit" when no comma is used (e.g. "Coconut cream 200ml").
  var NO_COMMA_RE = /^(.+?)\s+(\d+(?:\.\d+)?)\s*(g|kg|ml|l|L|oz|lbs?|pcs?|pieces?|cups?|tbsp|tsp|bunch|bunches|cans?|bottles?|boxes?|bags?|packs?|head|cloves?|stalks?|slices?|liters?|litres?|ltr)\s*$/i;

  lines.forEach((line, idx) => {
    const originalLine = line;
    let perLineExpiry = '';
    const expiryMatch = line.match(/\bexp:(\d{4}-\d{2}-\d{2})\b/i);
    if (expiryMatch) {
      const ymd = expiryMatch[1].split('-');
      // Calendar-validated, not just shape-validated: the old `new Date()` check accepted
      // exp:2026-02-31 and silently stored a date that then rendered as "Expires Mar 3".
      if (isRealCalendarDate(+ymd[0], +ymd[1], +ymd[2])) {
        perLineExpiry = expiryMatch[1];
      } else {
        // Previously this warned and then added the item anyway, silently substituting the
        // shared expiry for the date the user actually typed. The line is now held back so
        // the correction lands on the record instead of beside it.
        results.push({ line: originalLine, status: 'attention',
                       message: `"${originalLine}" — invalid expiry date, not added` });
        return;
      }
      line = line.replace(/\s*\bexp:\d{4}-\d{2}-\d{2}\b\s*/i, ' ').trim();
    }

    // Trailing natural date. ALWAYS stripped when RECOGNISED, so a date the user typed can
    // never end up inside the item name; only USED when the line carries no explicit exp:,
    // which outranks it. A short year outside the plausibility window is not recognised,
    // so it is neither stripped nor used — see the branch below for what happens instead.
    // Everything downstream stays the pre-existing qty/unit parser.
    let naturalExpiry = '';
    const trailing = parseTrailingDate(line);
    if (trailing && trailing.iso) {
      naturalExpiry = trailing.iso;
      line = trailing.rest.replace(/[\s,]+$/, '').trim();
    } else if (trailing && trailing.shortYear) {
      // The grammar matched and the calendar agrees, but the two-digit year is not
      // plausible for food. Burying "May 5 12" inside the item name is the exact silent
      // failure D-067 exists to prevent, so by default the line is held back for
      // correction — same treatment, and same reason, as an ambiguous slash date below.
      //
      // A valid explicit exp: outranks that. It is the strongest, least ambiguous expiry
      // signal there is and the deliberate escape hatch from parser ambiguity, so a line
      // carrying one is NOT held back. The short year is still not accepted as a date, so
      // it is also NOT stripped: it stays part of the name and exp: is the only expiry
      // source. Nothing was guessed, so nothing needs correcting.
      //
      // ONLY exp: has this authority. The shared expiry field and bought-date inference
      // must not rescue the line — they would put a date on the record that has nothing
      // to do with the one the user typed, which is invented freshness by a quieter door.
      if (!perLineExpiry) {
        results.push({ line: originalLine, status: 'attention',
                       message: `"${originalLine}" — year "${trailing.shortYear}" is outside the ` +
                                `expected food-expiry range. Use a four-digit year if you mean ` +
                                `${expandYear(trailing.shortYear)}.` });
        return;
      }
    } else if (looksLikeAmbiguousDate(line)) {
      // Also previously warned and then added the item anyway — with the unparsed date
      // still sitting inside the name. Holding it back is what makes the correction pass
      // produce one clean record instead of a junk one plus a second copy.
      results.push({ line: originalLine, status: 'attention',
                     message: `"${originalLine}" — a date like 8/8/2026 is ambiguous ` +
                              `(day or month first?). Write it as "Aug 8 2026" or exp:YYYY-MM-DD.` });
      return;
    }

    const parts = line.split(',').map(p => p.trim());
    let name = parts[0];
    if (!name) {
      results.push({ line: originalLine, status: 'attention',
                     message: `"${originalLine}" — no item name found` });
      return;
    }

    let qty = parts[1] ? parseFloat(parts[1]) : null;
    let unit = parts[2] || null;

    // No-comma path: try to extract trailing "qty unit" (e.g. "Coconut cream 200ml")
    if (parts.length === 1) {
      var m = line.match(NO_COMMA_RE);
      if (m) { name = m[1]; qty = parseFloat(m[2]); unit = m[3]; }
    }

    if (parts[1] && (isNaN(qty) || qty < 0)) {
      results.push({ line: originalLine, status: 'attention',
                     message: `"${originalLine}" — invalid quantity, not added` });
      return;
    }

    const dbEntry = INGREDIENT_DB.find(i =>
      i.name.toLowerCase() === name.toLowerCase() ||
      (i.aliases || []).some(a => a.toLowerCase() === name.toLowerCase())
    );
    const category = dbEntry ? dbEntry.category : inferCategory(name);
    const storage = defaultStorage || inferStorage(name, category);
    // Precedence, strongest first: explicit exp: on the line, then a recognised trailing
    // date on the line, then the shared field. A weaker source never overwrites a stronger
    // one; with none of them the record stays in bought-date + shelf-life mode.
    const itemExpiry = perLineExpiry || naturalExpiry || bulkExpiry;
    const lineQty = (qty && qty > 0) ? qty : null;
    const lineUnit = unit || (dbEntry ? dbEntry.unit : '');

    // A name already in the kitchen is usually MORE of something we have, not a mistake to
    // throw away. Skipping it lost the whole purchase — the eggs the user just carried home
    // were simply not in inventory. See DECISIONS D-069.
    if (findPantryByExactName(name)) {
      const purchase = { name: name, quantity: lineQty, unit: lineUnit,
                         expiryDate: itemExpiry || null, storage: defaultStorage || '' };
      const target = findMergeableStock(name, purchase);
      const stapleTarget = !!target && isStaple(target);
      // Top up only when the sum is honest: the line must say how much was bought AND the
      // record must say how much was already there. A staple has neither — it carries a
      // level, so buying it simply puts it back to full.
      const canTopUp = stapleTarget ||
        (!!target && lineQty != null && target.quantity != null && !isNaN(target.quantity));
      if (canTopUp) {
        const before = stapleTarget ? null : Number(target.quantity);
        applyPurchaseToStock(target, purchase);
        results.push({ line: originalLine, status: 'merged',
          message: stapleTarget
            ? `"${name}" restocked`
            : `"${name}" — ${before} + ${lineQty} = ${target.quantity}` +
              (target.unit ? ' ' + target.unit : '') });
        return;
      }
      if (lineQty == null) {
        // Nothing to add, so there is nothing to record: a second quantity-less row would
        // only repeat "we have this", and folding an unknown amount into a known one would
        // replace a real number with "unknown". The existing record is left exactly as is.
        results.push({ line: originalLine, status: 'skipped',
                       message: `"${name}" already in pantry, no quantity on the line — left as is` });
        return;
      }
      // A real quantity that cannot be folded in truthfully — a printed expiry on either
      // side, expired stock, a unit or storage that does not match, or an existing record
      // whose own quantity is untracked — becomes its OWN record below. Two honest rows
      // beat one averaged one, and beat losing the purchase.
    }

    // Several rows can be processed in one tick. Keep their numeric ids distinct
    // even when adding a random fraction rounds to an id already in use.
    let lotId = Date.now() + Math.random();
    while (lotIds.has(String(lotId))) lotId++;
    lotIds.add(String(lotId));
    AppState.pantry.push({
      id: lotId,
      name,
      category,
      purchaseDate: todayISO(),
      shelfLifeDays: ingredientShelfLife(name, category),
      storage,
      quantity: lineQty,
      unit: lineUnit,
      staple: dbEntry ? !!dbEntry.isStaple : undefined,
      expiryDate: itemExpiry || null,
      dateMode: itemExpiry ? 'expiry' : undefined
    });
    results.push({ line: originalLine, status: 'added', message: '' });
  });

  const addedRows = results.filter(r => r.status === 'added');
  const mergedRows = results.filter(r => r.status === 'merged');
  const skippedRows = results.filter(r => r.status === 'skipped');
  const attentionRows = results.filter(r => r.status === 'attention');
  const summary = buildBulkAddSummary(addedRows.length, mergedRows.length,
                                      skippedRows.length, attentionRows.length);

  // Valid lines are persisted even when a sibling line needs work — Bulk Add stays
  // tolerant rather than transactional. This is the pre-existing behaviour and the whole
  // reason the retry pass must not re-submit them.
  if (addedRows.length > 0 || mergedRows.length > 0) {
    saveData();
    renderPantry();
    refreshFreshnessAlerts();
    renderGroceryList();
  }

  // Only unresolved lines survive, in their original text and original order. Everything
  // finished — added, merged or skipped — drops out, so the correction pass cannot re-add it or
  // re-trigger its warning.
  if (ta) ta.value = attentionRows.map(r => r.line).join('\n');

  const warnEl = document.getElementById('bulk-add-warnings');
  if (attentionRows.length === 0) {
    // Nothing left for the user to do. Shared Storage / Expiry are left alone; the
    // existing openBulkAddModal() reset clears the form on the next open.
    if (warnEl) warnEl.innerHTML = '';
    closeBulkAddModal();
    if (summary) showSuccessMessage(summary);
    return;
  }

  // Modal stays open. The summary goes inline next to the warnings rather than in a toast,
  // so it is still readable while the user edits the remaining line(s).
  if (warnEl) {
    const notes = mergedRows.concat(skippedRows, attentionRows);
    warnEl.innerHTML =
      `<div class="bulk-add-summary">${escapeHtml(summary)}</div>` +
      `<div class="bulk-add-warn"><ul>${
        notes.map(n => `<li>${escapeHtml(n.message)}</li>`).join('')
      }</ul></div>`;
  }
}

// "4 items added." / "2 items added · 1 stock item updated." /
// "2 items added · 1 already in pantry · 1 line needs attention." Empty when a submission
// produced no rows at all, which only happens on blank input. A merge is reported as its
// own outcome, never folded into "added" and never as "skipped": topping up existing stock
// is a success, and calling it a skip is what made the user think the purchase was lost.
function buildBulkAddSummary(added, merged, skipped, attention) {
  const parts = [];
  if (added) parts.push(added + ' item' + (added === 1 ? '' : 's') + ' added');
  if (merged) parts.push(merged + ' stock item' + (merged === 1 ? '' : 's') + ' updated');
  if (skipped) parts.push(skipped + ' already in pantry');
  if (attention) parts.push(attention + ' line' + (attention === 1 ? ' needs' : 's need') + ' attention');
  return parts.length ? parts.join(' · ') + '.' : '';
}
window.openBulkAddModal = openBulkAddModal;
window.closeBulkAddModal = closeBulkAddModal;
window.confirmBulkAdd = confirmBulkAdd;

// ── Voice input for bulk add ─────────────────────────────────────────────────
var _voiceRecognition = null;
var _voiceActive = false;

function parseSpokenItem(transcript) {
  var text = transcript.toLowerCase().trim();

  var unitMap = {
    'grams': 'g', 'gram': 'g',
    'kilograms': 'kg', 'kilogram': 'kg', 'kilos': 'kg', 'kilo': 'kg',
    'milliliters': 'ml', 'milliliter': 'ml', 'millilitres': 'ml', 'millilitre': 'ml',
    'liters': 'L', 'liter': 'L', 'litres': 'L', 'litre': 'L',
    'pieces': 'pieces', 'piece': 'pieces', 'pcs': 'pieces', 'pc': 'pieces',
    'cans': 'can', 'can': 'can',
    'bottles': 'bottle', 'bottle': 'bottle',
    'stalks': 'stalks', 'stalk': 'stalks',
    'bundles': 'bundle', 'bundle': 'bundle',
    'packs': 'pack', 'pack': 'pack',
    'bags': 'bag', 'bag': 'bag',
    'cups': 'cups', 'cup': 'cups',
    'tablespoons': 'tbsp', 'tablespoon': 'tbsp', 'tbsp': 'tbsp',
    'teaspoons': 'tsp', 'teaspoon': 'tsp', 'tsp': 'tsp',
    'cloves': 'cloves', 'clove': 'cloves',
    'heads': 'heads', 'head': 'heads',
  };

  // Sort longest first to prevent partial unit matches
  var unitKeys = Object.keys(unitMap).sort(function(a, b) { return b.length - a.length; });
  var unitPat = unitKeys.join('|');

  var qty = null, unit = null, name = null, m;

  // "[qty] [unit] [name]" → "500 grams pork belly"
  var re1 = new RegExp('^(\\d+(?:\\.\\d+)?)\\s+(' + unitPat + ')\\s+(.+)$');
  // "[name] [qty] [unit]" → "pork belly 500 grams"
  var re2 = new RegExp('^(.+?)\\s+(\\d+(?:\\.\\d+)?)\\s+(' + unitPat + ')$');
  // "[qty] [name]" → "3 eggs"
  var re3 = new RegExp('^(\\d+(?:\\.\\d+)?)\\s+(.+)$');

  if ((m = text.match(re1))) {
    qty = parseFloat(m[1]); unit = unitMap[m[2]]; name = m[3];
  } else if ((m = text.match(re2))) {
    name = m[1]; qty = parseFloat(m[2]); unit = unitMap[m[3]];
  } else if ((m = text.match(re3))) {
    qty = parseFloat(m[1]); name = m[2];
  } else {
    name = text;
  }

  // Match to INGREDIENT_DB for canonical name and default unit
  var dbEntry = INGREDIENT_DB.find(function(i) {
    return i.name.toLowerCase() === name ||
           (i.aliases || []).some(function(a) { return a.toLowerCase() === name; });
  });

  if (dbEntry) {
    name = dbEntry.name;
    if (!unit) unit = dbEntry.unit;
  } else {
    name = name.split(' ').map(function(w) {
      return w.charAt(0).toUpperCase() + w.slice(1);
    }).join(' ');
  }

  var parts = [name];
  if (qty != null) parts.push(qty);
  if (unit) parts.push(unit);
  return parts.join(', ');
}
window.parseSpokenItem = parseSpokenItem;

function toggleVoiceInput() {
  if (_voiceActive) { stopVoiceInput(); } else { startVoiceInput(); }
}
window.toggleVoiceInput = toggleVoiceInput;

function startVoiceInput() {
  var SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  var statusEl = document.getElementById('bulk-voice-status');
  var btn = document.getElementById('bulk-voice-btn');
  if (!SR) {
    if (statusEl) statusEl.textContent = 'Voice not supported in this browser.';
    return;
  }
  _voiceActive = true;
  if (btn) btn.classList.add('voice-btn--active');

  _voiceRecognition = new SR();
  _voiceRecognition.lang = 'en-US';
  _voiceRecognition.continuous = false;
  _voiceRecognition.interimResults = false;

  _voiceRecognition.onresult = function(e) {
    var transcript = e.results[0][0].transcript.trim();
    var line = parseSpokenItem(transcript);
    var ta = document.getElementById('bulk-add-textarea');
    if (ta) {
      var separator = ta.value && !ta.value.endsWith('\n') ? '\n' : '';
      ta.value = ta.value + separator + line.trim() + '\n';
    }
    if (statusEl) statusEl.textContent = '✓ ' + line;
  };

  _voiceRecognition.onerror = function(e) {
    if (e.error === 'not-allowed') {
      if (statusEl) statusEl.textContent = 'Microphone access denied.';
      stopVoiceInput();
    }
    // no-speech and others: onend will restart
  };

  _voiceRecognition.onend = function() {
    if (_voiceActive) {
      // Brief pause so user sees the result, then listen again
      setTimeout(startVoiceInput, 600);
    }
  };

  _voiceRecognition.start();
  if (statusEl) statusEl.textContent = 'Listening…';
}
window.startVoiceInput = startVoiceInput;

function stopVoiceInput() {
  _voiceActive = false;
  if (_voiceRecognition) {
    try { _voiceRecognition.stop(); } catch(e) {}
    _voiceRecognition = null;
  }
  var btn = document.getElementById('bulk-voice-btn');
  var statusEl = document.getElementById('bulk-voice-status');
  if (btn) btn.classList.remove('voice-btn--active');
  if (statusEl) statusEl.textContent = '';
}
window.stopVoiceInput = stopVoiceInput;

function removeFromPantry(id) {
  AppState.pantry = AppState.pantry.filter(p => String(p.id) !== String(id));
  saveData();
  renderPantry();
  refreshFreshnessAlerts();
  renderGroceryList();
}


// ── Ingredient Catalog (Ingredients Tab) ─────────────────────────────────────

const INGREDIENT_UNITS = ['g','kg','ml','L','cups','cup','tbsp','tsp','pieces','cloves','can','pack','stalks','bunches','lbs','oz','slices'];
const DEFAULT_MY_STORES = ['Wet Market / Palengke', 'SM Supermarket', 'Puregold'];

function escJ(str) {
  return String(str).replace(/\\/g, '\\\\').replace(/'/g, "\\'");
}

function escJAttr(str) {
  return escapeHtml(escJ(str).replace(/\r/g, '\\r').replace(/\n/g, '\\n')
    .replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029'));
}

function escapeHtml(str) {
  return String(str || '').replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/\r/g, '&#13;').replace(/\n/g, '&#10;');
}

function getCatEmoji(cat) {
  return icon({ Protein: 'beef', Vegetable: 'carrot', Fruit: 'citrus', Grain: 'wheat', Dairy: 'milk', Pantry: 'archive' }[cat] || 'utensils');
}

function getMyStores() {
  var s = AppState.myStores;
  return (s && s.length) ? s : DEFAULT_MY_STORES.slice();
}

function renderIngredientsTab() {
  var list = document.getElementById('ingredients-catalog');
  if (!list) return;

  var myStores = getMyStores();
  var prices = AppState.ingredientPrices || {};

  // ── Stores management bar ──
  var storesHtml = '<div class="ingcat-stores-bar">';
  storesHtml += '<span class="ingcat-stores-label">My Stores:</span>';
  storesHtml += '<div class="ingcat-stores-tags">';
  myStores.forEach(function(s) {
    storesHtml += '<span class="ingcat-store-tag">' + escapeHtml(s) +
      '<button class="ingcat-store-remove" onclick="removeMyStore(\'' + escJAttr(s) + '\')" title="Remove store">×</button></span>';
  });
  storesHtml += '</div>';
  storesHtml += '<button class="btn btn--sm btn--outline" onclick="addMyStore()">+ Add Store</button>';
  storesHtml += '</div>';

  // ── Search bar ──
  var searchHtml = '<div class="ingcat-search-bar"><input type="text" id="ingcat-search" class="form-control" placeholder="Search ingredients..." oninput="filterIngredientCatalog(this.value)"></div>';

  // ── Column headers ──
  var colHeaderHtml = '<div class="ingcat-header-row">';
  colHeaderHtml += '<div class="ingcat-col-name">Ingredient</div>';
  colHeaderHtml += '<div class="ingcat-col-unit">Unit</div>';
  myStores.forEach(function(s) {
    colHeaderHtml += '<div class="ingcat-col-store">' + escapeHtml(s) + '</div>';
  });
  colHeaderHtml += '<div class="ingcat-col-pantry">Pantry</div>';
  colHeaderHtml += '</div>';

  // ── Ingredient rows grouped by category ──
  var groups = {};
  INGREDIENT_DB.forEach(function(item) {
    if (!groups[item.category]) groups[item.category] = [];
    groups[item.category].push(item);
  });

  var rowsHtml = '';
  var itemIdx = 0;

  Object.keys(groups).forEach(function(cat) {
    rowsHtml += '<div class="ingcat-section" data-cat="' + cat + '">';
    rowsHtml += '<div class="ingcat-cat-header">' + getCatEmoji(cat) + ' ' + cat + '</div>';

    groups[cat].forEach(function(item) {
      var idx = itemIdx++;
      var override = prices[item.name] || {};
      var unit = override.unit || item.unit;
      var storePrices = override.prices || {};
      var pantryEntry = AppState.pantry.find(function(p) {
        return p.name.toLowerCase() === item.name.toLowerCase();
      });

      rowsHtml += '<div class="ingcat-row" data-name="' + escapeHtml(item.name) + '">';

      // Name
      rowsHtml += '<div class="ingcat-col-name"><span class="ingcat-item-name">' + item.name + '</span></div>';

      // Unit selector
      rowsHtml += '<div class="ingcat-col-unit"><select class="ingcat-unit-select" onchange="saveIngredientUnit(\'' + escJAttr(item.name) + '\', this.value)">';
      INGREDIENT_UNITS.forEach(function(u) {
        rowsHtml += '<option value="' + u + '"' + (unit === u ? ' selected' : '') + '>' + u + '</option>';
      });
      rowsHtml += '</select></div>';

      // Price per store
      myStores.forEach(function(s) {
        var p = storePrices[s] || '';
        rowsHtml += '<div class="ingcat-col-store" data-store="' + escapeHtml(s) + '">';
        rowsHtml += '<input class="ingcat-price-input" value="' + escapeHtml(p) + '" placeholder="e.g. ₱150"';
        rowsHtml += ' onblur="saveIngredientStorePrice(\'' + escJAttr(item.name) + '\',\'' + escJAttr(s) + '\',this.value)">';
        rowsHtml += '</div>';
      });

      // Pantry
      rowsHtml += '<div class="ingcat-col-pantry" id="ingpantry-' + idx + '">';
      if (pantryEntry) {
        var qtyStr = pantryEntry.quantity ? pantryEntry.quantity + ' ' + (pantryEntry.unit || '') : '';
        rowsHtml += '<span class="ingcat-in-pantry">' + icon('check') + (qtyStr ? ' ' + escapeHtml(qtyStr) : '') + '</span>';
        rowsHtml += '<button class="btn btn--xs btn--outline" onclick="removeIngredientFromPantry(\'' + escJAttr(String(pantryEntry.id)) + '\')">Remove</button>';
      } else {
        rowsHtml += '<button class="btn btn--xs btn--primary" onclick="showPantryAddRow(' + idx + ',\'' + escJAttr(item.name) + '\',\'' + escJAttr(unit) + '\')">+ Pantry</button>';
      }
      rowsHtml += '</div>';

      rowsHtml += '</div>'; // ingcat-row
    });

    rowsHtml += '</div>'; // ingcat-section
  });

  // ── My Custom Ingredients section ──
  var userIngs = AppState.userIngredients || [];
  var userSection = '';
  if (userIngs.length > 0) {
    userSection += '<div class="ingcat-table ingcat-custom-section">';
    userSection += '<div class="ingcat-header-row">';
    userSection += '<div class="ingcat-col-name">My Ingredients <span class="ingcat-custom-badge">custom</span></div>';
    userSection += '<div class="ingcat-col-unit">Unit</div>';
    myStores.forEach(function(s) { userSection += '<div class="ingcat-col-store">' + escapeHtml(s) + '</div>'; });
    userSection += '<div class="ingcat-col-pantry">Pantry</div>';
    userSection += '<div class="ingcat-col-actions"></div>';
    userSection += '</div>';

    userIngs.forEach(function(item, idx) {
      var uIdx = 'u' + idx;
      var override = prices[item.name] || {};
      var unit = override.unit || item.unit;
      var storePrices = override.prices || {};
      var pantryEntry = AppState.pantry.find(function(p) { return p.name.toLowerCase() === item.name.toLowerCase(); });

      userSection += '<div class="ingcat-row" data-name="' + escapeHtml(item.name) + '">';
      userSection += '<div class="ingcat-col-name"><span class="ingcat-item-name">' + escapeHtml(item.name) + '</span></div>';
      userSection += '<div class="ingcat-col-unit"><select class="ingcat-unit-select" onchange="saveIngredientUnit(\'' + escJAttr(item.name) + '\',this.value)">';
      INGREDIENT_UNITS.forEach(function(u) { userSection += '<option value="' + u + '"' + (unit === u ? ' selected' : '') + '>' + u + '</option>'; });
      userSection += '</select></div>';
      myStores.forEach(function(s) {
        var p = storePrices[s] || '';
        userSection += '<div class="ingcat-col-store" data-store="' + escapeHtml(s) + '"><input class="ingcat-price-input" value="' + escapeHtml(p) + '" placeholder="e.g. ₱55" onblur="saveIngredientStorePrice(\'' + escJAttr(item.name) + '\',\'' + escJAttr(s) + '\',this.value)"></div>';
      });
      userSection += '<div class="ingcat-col-pantry" id="ingpantry-' + uIdx + '">';
      if (pantryEntry) {
        var qtyStr = pantryEntry.quantity ? pantryEntry.quantity + ' ' + (pantryEntry.unit || '') : '';
        userSection += '<span class="ingcat-in-pantry">' + icon('check') + (qtyStr ? ' ' + escapeHtml(qtyStr) : '') + '</span>';
        userSection += '<button class="btn btn--xs btn--outline" onclick="removeIngredientFromPantry(\'' + escJAttr(String(pantryEntry.id)) + '\')">Remove</button>';
      } else {
        userSection += '<button class="btn btn--xs btn--primary" onclick="showPantryAddRow(\'' + uIdx + '\',\'' + escJAttr(item.name) + '\',\'' + escJAttr(unit) + '\')">+ Pantry</button>';
      }
      userSection += '</div>';
      userSection += '<div class="ingcat-col-actions">';
      userSection += '<button class="btn btn--xs btn--outline" onclick="openEditUserIngredientModal(\'' + escJAttr(item.id) + '\')">Edit</button>';
      userSection += '<button class="btn btn--xs btn--outline ingcat-delete-btn" onclick="deleteUserIngredient(\'' + escJAttr(item.id) + '\')">Delete</button>';
      userSection += '</div>';
      userSection += '</div>';
    });
    userSection += '</div>';
  }

  var addBtnHtml = '<button class="btn btn--primary ingcat-add-btn" onclick="openAddUserIngredientModal()">+ Add My Ingredient</button>';

  var noResultsHtml = '<div id="ingcat-no-results" class="ingcat-no-results" style="display:none">No ingredients found for that search.</div>';

  list.innerHTML = storesHtml + searchHtml + addBtnHtml + userSection + noResultsHtml +
    '<div class="ingcat-table">' + colHeaderHtml + rowsHtml + '</div>';
}

function filterIngredientCatalog(query) {
  var q = query.toLowerCase().trim();
  document.querySelectorAll('.ingcat-row').forEach(function(row) {
    var name = (row.dataset.name || '').toLowerCase();
    var match = !q || name.includes(q);
    if (!match && q) {
      var db = INGREDIENT_DB.find(function(i) { return i.name.toLowerCase() === name; });
      if (db && (db.aliases || []).some(function(a) { return a.toLowerCase().includes(q); })) match = true;
    }
    row.style.display = match ? '' : 'none';
  });
  var anyVisible = false;
  document.querySelectorAll('.ingcat-section').forEach(function(section) {
    var visible = Array.from(section.querySelectorAll('.ingcat-row')).some(function(r) { return r.style.display !== 'none'; });
    section.style.display = visible ? '' : 'none';
    if (visible) anyVisible = true;
  });
  var noResultsEl = document.getElementById('ingcat-no-results');
  if (noResultsEl) noResultsEl.style.display = (q && !anyVisible) ? '' : 'none';
}

function addMyStore() {
  const isCurrentSession = bindHouseholdSession();
  var name = prompt('Store name:');
  if (!isCurrentSession() || !name || !name.trim()) return;
  name = name.trim();
  var stores = getMyStores();
  if (!stores.includes(name)) {
    AppState.myStores = stores.concat([name]);
    saveData();
    renderIngredientsTab();
  }
}

function removeMyStore(store) {
  AppState.myStores = getMyStores().filter(function(s) { return s !== store; });
  saveData();
  renderIngredientsTab();
}

function saveIngredientUnit(name, unit) {
  var current = AppState.ingredientPrices[name] || {};
  AppState.ingredientPrices[name] = Object.assign({}, current, { unit: unit });
  saveData();
}

function saveIngredientStorePrice(name, store, price) {
  var current = AppState.ingredientPrices[name] || {};
  var storePrices = Object.assign({}, current.prices || {});
  storePrices[store] = price;
  AppState.ingredientPrices[name] = Object.assign({}, current, { prices: storePrices });
  saveData();
}

function showPantryAddRow(idx, name, unit) {
  var col = document.getElementById('ingpantry-' + idx);
  if (!col) return;
  col.innerHTML =
    '<input type="number" id="ingqty-' + idx + '" class="ingcat-qty-input" placeholder="Qty" min="0.1" step="any">' +
    '<span class="ingcat-qty-unit">' + escapeHtml(unit) + '</span>' +
    '<button class="btn btn--xs btn--primary" onclick="confirmAddIngredientToPantry(\'' + escJAttr(name) + '\',\'' + idx + '\',\'' + escJAttr(unit) + '\')">Add</button>' +
    '<button class="btn btn--xs btn--outline" onclick="renderIngredientsTab()">' + icon('x') + '</button>';
  var input = document.getElementById('ingqty-' + idx);
  if (input) input.focus();
}

function confirmAddIngredientToPantry(name, idx, unit) {
  var qtyInput = document.getElementById('ingqty-' + idx);
  var qty = qtyInput ? parseFloat(qtyInput.value) : null;
  var dbItem = INGREDIENT_DB.find(function(i) { return i.name === name; });
  var category = dbItem ? dbItem.category : '';

  // Setting a quantity on stock we already have must EDIT that record, not replace it.
  // This used to delete every same-name row and push a fresh one, which silently dropped
  // the item's id, printed expiry, date mode, staple flag, stock level and shelf life —
  // so "change the quantity" also wiped "Expires Aug 10". See DECISIONS D-069.
  var existing = findPantryByExactName(name);
  if (existing) {
    existing.quantity = (qty != null && !isNaN(qty) && qty > 0) ? qty : null;
    if (!existing.unit && unit) existing.unit = unit;
    checkAndReplenishLowStock();
    stampUpdated(existing);
  } else {
    AppState.pantry.push({
      id: Date.now() + Math.random(),
      name: name,
      quantity: (qty != null && !isNaN(qty) && qty > 0) ? qty : null,
      unit: unit,
      category: category,
      purchaseDate: todayISO(),
      shelfLifeDays: categoryShelfLife(category),
      storage: inferStorage(name, category),
      updatedAt: new Date().toISOString()
    });
  }
  saveData();
  renderIngredientsTab();
  renderPantry();
  refreshFreshnessAlerts();
}

function removeIngredientFromPantry(id) {
  AppState.pantry = AppState.pantry.filter(function(p) { return String(p.id) !== String(id); });
  saveData();
  renderPantry();
  refreshFreshnessAlerts();
  renderIngredientsTab();
}

// ── Custom (User) Ingredient CRUD ────────────────────────────────────────────

var _editingUserIngredientId = null;

function openAddUserIngredientModal() {
  _editingUserIngredientId = null;
  document.getElementById('user-ingredient-modal-title').textContent = 'Add Custom Ingredient';
  ['ui-name','ui-calories','ui-protein','ui-carbs','ui-fat','ui-fiber','ui-sodium'].forEach(function(id) {
    document.getElementById(id).value = '';
  });
  document.getElementById('ui-unit').value = 'g';
  document.getElementById('ui-category').value = 'Protein';
  document.getElementById('user-ingredient-modal').classList.remove('hidden');
}

function openEditUserIngredientModal(id) {
  var ing = (AppState.userIngredients || []).find(function(i) { return i.id === id; });
  if (!ing) return;
  _editingUserIngredientId = id;
  document.getElementById('user-ingredient-modal-title').textContent = 'Edit Ingredient';
  document.getElementById('ui-name').value = ing.name || '';
  document.getElementById('ui-unit').value = ing.unit || 'g';
  document.getElementById('ui-category').value = ing.category || 'Protein';
  document.getElementById('ui-calories').value = ing.calories || '';
  document.getElementById('ui-protein').value = ing.protein || '';
  document.getElementById('ui-carbs').value = ing.carbs || '';
  document.getElementById('ui-fat').value = ing.fat || '';
  document.getElementById('ui-fiber').value = ing.fiber || '';
  document.getElementById('ui-sodium').value = ing.sodium || '';
  document.getElementById('user-ingredient-modal').classList.remove('hidden');
}

function closeUserIngredientModal() {
  document.getElementById('user-ingredient-modal').classList.add('hidden');
}

function saveUserIngredient() {
  var name = document.getElementById('ui-name').value.trim();
  if (!name) { alert('Name is required.'); return; }

  var ingredient = {
    id: _editingUserIngredientId || ('ui_' + Date.now()),
    name: name,
    unit: document.getElementById('ui-unit').value,
    category: document.getElementById('ui-category').value,
    calories: parseFloat(document.getElementById('ui-calories').value) || 0,
    protein:  parseFloat(document.getElementById('ui-protein').value)  || 0,
    carbs:    parseFloat(document.getElementById('ui-carbs').value)    || 0,
    fat:      parseFloat(document.getElementById('ui-fat').value)      || 0,
    fiber:    parseFloat(document.getElementById('ui-fiber').value)    || 0,
    sodium:   parseFloat(document.getElementById('ui-sodium').value)   || 0
  };

  if (_editingUserIngredientId) {
    AppState.userIngredients = (AppState.userIngredients || []).map(function(i) {
      return i.id === _editingUserIngredientId ? ingredient : i;
    });
  } else {
    AppState.userIngredients = (AppState.userIngredients || []).concat([ingredient]);
  }

  saveData();
  closeUserIngredientModal();
  renderIngredientsTab();
}

function deleteUserIngredient(id) {
  showConfirmDialog(
    'Remove custom ingredient?',
    '<p>Remove this custom ingredient?</p>',
    'Remove',
    'Cancel',
    function() {
      AppState.userIngredients = (AppState.userIngredients || []).filter(function(i) { return i.id !== id; });
      saveData();
      renderIngredientsTab();
    }
  );
}

// ── Pantry Knowledge Base ─────────────────────────────────────────────

const PANTRY_KNOWLEDGE = [
  {
    names: ['potato', 'potatoes', 'patatas'],
    icon: '🥔',
    location: 'Counter / Pantry',
    locationIcon: '🗄️',
    lasts: '2–5 weeks',
    store: 'Cool, dark, dry place with good airflow. Never in the fridge — cold turns starch into sugar and makes them gritty.',
    spoilage: 'Soft or mushy spots, green patches (toxic — cut away generously), foul smell, or shriveled skin.',
    freshness: '🟢 New: firm, smooth, no sprouts. 🟡 OK: small sprouts (remove before cooking). 🔴 Old: shriveled, large sprouts, green tint.',
    tip: '⚠️ Store away from onions — they release gases that make each other rot faster.'
  },
  {
    names: ['sweet potato', 'kamote', 'camote'],
    icon: '🍠',
    location: 'Counter / Pantry',
    locationIcon: '🗄️',
    lasts: '3–5 weeks',
    store: 'Cool, dry, dark place. Fridge makes them hard in the center.',
    spoilage: 'Soft spots, black or white mold, shriveling, unpleasant smell.',
    freshness: '🟢 New: firm, smooth skin, no soft spots. 🟡 OK: small blemishes (cut away). 🔴 Old: very soft, mushy ends.',
    tip: 'Keep at room temp if using within a month. Do not refrigerate uncooked.'
  },
  {
    names: ['onion', 'onions', 'sibuyas', 'red onion', 'white onion'],
    icon: '🧅',
    location: 'Pantry (cool & dry)',
    locationIcon: '🗄️',
    lasts: '1–3 months (whole)',
    store: 'Cool, dry, well-ventilated area. Open basket or mesh bag. Keep away from potatoes.',
    spoilage: 'Mold (fuzzy or dark spots), very soft, slimy layers, foul smell.',
    freshness: '🟢 New: firm, dry papery skin, no soft spots. 🟡 OK: outer skin peeling but inner is firm. 🔴 Old: very soft, sprouting (still edible but use fast).',
    tip: '⚠️ Never mix with potatoes. Once cut, wrap tightly and refrigerate — use within 7–10 days.'
  },
  {
    names: ['garlic', 'bawang', 'garlic clove', 'garlic cloves'],
    icon: '🧄',
    location: 'Counter / Pantry',
    locationIcon: '🗄️',
    lasts: '3–6 months (whole bulb)',
    store: 'Open container at room temp. Good airflow is key. Don\'t seal in a bag.',
    spoilage: 'Mold on cloves, brown/mushy interior, very shriveled, strong sour smell.',
    freshness: '🟢 New: firm, tight skin, white inside. 🟡 OK: slightly soft but white inside, green sprout (still fine). 🔴 Old: mushy, yellow/brown flesh.',
    tip: 'Peeled garlic goes in the fridge (1–2 weeks). Minced garlic in oil must be refrigerated and used within 1 week.'
  },
  {
    names: ['tomato', 'tomatoes', 'kamatis'],
    icon: '🍅',
    location: 'Counter (not fridge)',
    locationIcon: '🍃',
    lasts: '4–7 days at counter',
    store: 'Room temperature, stem side down, away from direct sunlight. Fridge kills the flavor and texture.',
    spoilage: 'Mold, very soft/mushy, split skin with liquid seeping, sour fermented smell.',
    freshness: '🟢 New: firm, bright color, fresh smell. 🟡 OK: slightly soft but no mold. 🔴 Old: very soft, wrinkled, discolored.',
    tip: 'Refrigerate only if fully ripe and you need to extend by 2–3 days. Let it come back to room temp before eating.'
  },
  {
    names: ['egg', 'eggs', 'itlog'],
    icon: '🥚',
    location: 'Fridge',
    locationIcon: '🧊',
    lasts: '3–5 weeks',
    store: 'Main body of fridge (NOT the door — temperature fluctuates). Keep in original carton.',
    spoilage: 'Float test: fill bowl with water — fresh eggs sink flat, old eggs stand upright, bad eggs float. Cracked shell = use immediately or discard.',
    freshness: '🟢 New: sinks flat on its side. 🟡 OK: sinks but stands upright. 🔴 Bad: floats (discard) or smells sulfurous when cracked.',
    tip: 'The float test is reliable. Eggs rarely go "bad" before the date if refrigerated — they just get less fresh (whites get watery).'
  },
  {
    names: ['chicken', 'chicken breast', 'chicken thigh', 'manok', 'raw chicken'],
    icon: '🍗',
    location: 'Fridge / Freezer',
    locationIcon: '🧊',
    lasts: '1–2 days (fridge) • 9 months (freezer)',
    store: 'Bottom shelf of fridge in sealed container to avoid cross-contamination. Freeze if not using within 2 days.',
    spoilage: 'Slimy or sticky texture, gray/green color, sour or ammonia smell — discard immediately.',
    freshness: '🟢 New: pink, firm, mild smell. 🟡 OK: still pink but slightly tacky (rinse and cook same day). 🔴 Old: gray, slimy, strong smell.',
    tip: 'Thaw in the fridge overnight, not on the counter. Never refreeze thawed raw chicken.'
  },
  {
    names: ['pork', 'baboy', 'pork belly', 'pork chop', 'liempo'],
    icon: '🥩',
    location: 'Fridge / Freezer',
    locationIcon: '🧊',
    lasts: '3–5 days (fridge) • 6 months (freezer)',
    store: 'Sealed container, bottom shelf. Keep away from cooked food.',
    spoilage: 'Slimy texture, dull gray-brown (not pink), sour or off smell.',
    freshness: '🟢 New: pink-red, firm, fresh smell. 🟡 OK: slightly darker but firm. 🔴 Old: brown-gray, soft, off smell.',
    tip: 'Cooked pork lasts 3–4 days in fridge. Vacuum-sealed pork can last up to 2 weeks unopened.'
  },
  {
    names: ['beef', 'baka', 'ground beef', 'beef steak', 'karne'],
    icon: '🥩',
    location: 'Fridge / Freezer',
    locationIcon: '🧊',
    lasts: '3–5 days (fridge) • 4–12 months (freezer)',
    store: 'Sealed container, bottom shelf. Keep original packaging if using within 2 days.',
    spoilage: 'Brown-gray color throughout (not just surface), slimy texture, sour smell.',
    freshness: '🟢 New: bright red (surface may be darker underneath — normal). 🟡 OK: slightly brown on surface but red inside. 🔴 Old: brown throughout, off smell.',
    tip: 'Brown surface on beef is just oxidation — it\'s safe if it smells fine. Cut it open: if red inside, it\'s good.'
  },
  {
    names: ['fish', 'isda', 'tilapia', 'bangus', 'milkfish', 'galunggong', 'tuna', 'salmon', 'raw fish'],
    icon: '🐟',
    location: 'Fridge / Freezer',
    locationIcon: '🧊',
    lasts: '1–2 days (fridge) • 3–6 months (freezer)',
    store: 'Coldest part of fridge, in a covered container or on ice. Freeze if not cooking today.',
    spoilage: 'Strong "fishy" ammonia smell (fresh fish smells like the sea), milky eyes, soft/mushy flesh, brown gills.',
    freshness: '🟢 New: clear eyes, red gills, firm flesh, mild sea smell. 🟡 OK: slightly cloudy eyes but firm. 🔴 Old: cloudy/sunken eyes, gray gills, strong odor.',
    tip: 'Fish is the most perishable protein. When in doubt, throw it out.'
  },
  {
    names: ['carrot', 'carrots', 'karot'],
    icon: '🥕',
    location: 'Fridge (crisper)',
    locationIcon: '🧊',
    lasts: '3–4 weeks',
    store: 'Remove green tops (they drain moisture), store in perforated bag in crisper drawer.',
    spoilage: 'Slimy, black mold spots, very rubbery or mushy, sour smell.',
    freshness: '🟢 New: bright orange, very firm, fresh smell. 🟡 OK: slightly limp but no mold (can refresh in ice water). 🔴 Old: very soft, discolored ends, slimy.',
    tip: 'Slightly limp carrots can be revived! Soak in cold water for 30 minutes.'
  },
  {
    names: ['rice', 'bigas', 'white rice', 'brown rice'],
    icon: '🍚',
    location: 'Pantry (airtight)',
    locationIcon: '🗄️',
    lasts: 'White rice: 1–2 years • Brown rice: 6 months',
    store: 'Airtight container in cool, dry, dark place. Keep away from moisture.',
    spoilage: 'Bugs/weevils, clumping from moisture, musty or rancid smell (brown rice goes rancid faster).',
    freshness: '🟢 New: dry, separate grains, no smell. 🟡 OK: slight clumping (dry it out). 🔴 Old/Bad: bugs, strong odor, oily texture (brown rice).',
    tip: 'Store cooked rice in fridge within 1 hour. Never leave cooked rice at room temp — bacteria grow fast.'
  },
  {
    names: ['bread', 'tinapay', 'loaf', 'pandesal'],
    icon: '🍞',
    location: 'Counter / Freezer',
    locationIcon: '🍃',
    lasts: '3–5 days counter • 3 months frozen',
    store: 'Room temp in bread bag or box if using within days. Freeze for longer (toast from frozen).',
    spoilage: 'Visible mold (even a small spot = discard the whole loaf), sour smell, very hard/dry.',
    freshness: '🟢 New: soft, fresh smell. 🟡 OK: slightly stiff but no mold (toast it). 🔴 Old: mold visible anywhere.',
    tip: '⚠️ Don\'t refrigerate bread — it actually goes stale faster in the fridge. Freeze instead.'
  },
  {
    names: ['banana', 'saging', 'lakatan', 'latundan'],
    icon: '🍌',
    location: 'Counter',
    locationIcon: '🍃',
    lasts: '5–7 days at counter',
    store: 'Room temperature, hang if possible. Keep away from other fruits (releases ethylene gas).',
    spoilage: 'Completely black and liquid inside, mold on skin, fermented smell.',
    freshness: '🟢 New: firm, yellow with green tips. 🟡 OK: all yellow or spots — sweetest stage. 🔴 Too ripe: fully black outside (still fine for baking/smoothies). 🔴 Bad: mold, liquid.',
    tip: 'Separate from the bunch to slow ripening. Refrigerate ripe bananas — skin turns black but flesh stays good for 1–2 weeks.'
  },
  {
    names: ['cabbage', 'repolyo', 'napa cabbage', 'pechay baguio'],
    icon: '🥬',
    location: 'Fridge (crisper)',
    locationIcon: '🧊',
    lasts: '1–2 months (whole) • 1–2 weeks (cut)',
    store: 'Whole, unwashed in crisper. Wrap cut cabbage tightly in plastic.',
    spoilage: 'Slimy outer leaves, strong sulfur smell, black/brown spots throughout.',
    freshness: '🟢 New: tight, heavy for its size, crisp outer leaves. 🟡 OK: remove wilted outer leaves — inner is still fine. 🔴 Old: slimy, smells strongly.',
    tip: 'Remove outer leaves as needed. The inner leaves stay fresh much longer.'
  },
  {
    names: ['butter', 'margarine'],
    icon: '🧈',
    location: 'Fridge',
    locationIcon: '🧊',
    lasts: '1 month (counter if salted) • 3 months (fridge) • 1 year (freezer)',
    store: 'Covered container to prevent odor absorption. Can keep salted butter at counter temp in a butter dish for up to 2 weeks.',
    spoilage: 'Yellow discoloration, rancid sour smell, off taste.',
    freshness: '🟢 New: pale yellow, fresh cream smell. 🟡 OK: slightly darker edges (trim if needed). 🔴 Old: rancid smell, very yellow, oily surface.',
    tip: 'Unsalted butter spoils faster than salted. Always smell before using.'
  },
  {
    names: ['milk', 'gatas'],
    icon: '🥛',
    location: 'Fridge',
    locationIcon: '🧊',
    lasts: '5–7 days after opening',
    store: 'Back of fridge (coldest part), not the door. Keep tightly sealed.',
    spoilage: 'Curdled (chunky texture), sour smell, yellow tint.',
    freshness: '🟢 New: white, mild smell. 🟡 OK: slightly sour smell but not curdled (use for baking). 🔴 Old: chunky, sour, discolored.',
    tip: 'Smell test is reliable. Unopened milk can last a week past the date if properly refrigerated.'
  },
  {
    names: ['lemon', 'lime', 'calamansi', 'dayap'],
    icon: '🍋',
    location: 'Counter or Fridge',
    locationIcon: '🍃',
    lasts: '1 week counter • 3–4 weeks fridge',
    store: 'Room temp if using soon. Refrigerate in a bag for longer storage.',
    spoilage: 'Mold (white or green fuzz), very soft/mushy, dried out with no juice, sour fermented smell.',
    freshness: '🟢 New: firm, heavy for size, bright color. 🟡 OK: slightly soft but no mold. 🔴 Old: very light (dried out), mold, hollow feeling.',
    tip: 'Microwave for 10–15 seconds before juicing — you\'ll get 50% more juice.'
  },
  {
    names: ['cooking oil', 'vegetable oil', 'palm oil', 'coconut oil', 'olive oil'],
    icon: '🫙',
    location: 'Pantry (cool & dark)',
    locationIcon: '🗄️',
    lasts: '1–2 years unopened • 6 months opened',
    store: 'Sealed, away from heat and direct light. Don\'t store near the stove.',
    spoilage: 'Rancid smell (like crayons or old paint), very dark color, cloudy (for clear oils).',
    freshness: '🟢 New: clear, neutral smell. 🟡 OK: mild smell (use fast). 🔴 Old: rancid — smells off, tastes bitter.',
    tip: 'Used frying oil should be filtered and stored in a sealed container in the fridge. Discard after 8–10 uses.'
  },
  {
    names: ['soy sauce', 'toyo'],
    icon: '🫙',
    location: 'Pantry or Fridge',
    locationIcon: '🗄️',
    lasts: '2–3 years unopened • 1 year opened',
    store: 'Pantry if using frequently. Fridge after opening for best quality.',
    spoilage: 'Mold growth on surface, very cloudy, off smell. Soy sauce rarely goes "bad" but quality degrades.',
    freshness: '🟢 New: deep brown, savory smell. 🟡 OK: slightly lighter in color. 🔴 Old: mold or very off smell.',
    tip: 'A dark sediment at the bottom is normal and safe.'
  },
  {
    names: ['fish sauce', 'patis'],
    icon: '🫙',
    location: 'Pantry',
    locationIcon: '🗄️',
    lasts: '3–4 years',
    store: 'Cool, dark place. Does not need refrigeration.',
    spoilage: 'Mold on surface, color turns very dark/black, extremely strong rotting smell (beyond the usual pungent smell).',
    freshness: '🟢 New: amber/golden brown. 🟡 OK: darker but clear. 🔴 Old: very dark, mold, off smell.',
    tip: 'High salt content means it rarely spoils. Crystallization around the lid is normal.'
  },
  {
    names: ['vinegar', 'suka'],
    icon: '🫙',
    location: 'Pantry',
    locationIcon: '🗄️',
    lasts: 'Indefinitely',
    store: 'Room temperature, tightly sealed, away from light.',
    spoilage: 'Practically never spoils. A "mother" (dark floating strand) may develop but is harmless.',
    freshness: 'Check that the seal is tight and there\'s no debris.',
    tip: 'Vinegar is self-preserving. No expiry to worry about.'
  },
  {
    names: ['salt', 'asin', 'table salt', 'sea salt'],
    icon: '🧂',
    location: 'Pantry (airtight)',
    locationIcon: '🗄️',
    lasts: 'Indefinite',
    store: 'Cool, dry place in a sealed container. Humidity makes it clump but never spoils it.',
    spoilage: 'Doesn\'t spoil — salt is a preservative itself. Only issue is hard clumps from moisture.',
    freshness: '🟢 Always good. Clumped salt can be broken up and used normally.',
    tip: 'Drop a few grains of rice in the shaker to absorb moisture and stop clumping.'
  },
  {
    names: ['sugar', 'asukal', 'white sugar', 'brown sugar'],
    icon: '🍬',
    location: 'Pantry (airtight)',
    locationIcon: '🗄️',
    lasts: 'Indefinite',
    store: 'Airtight container, cool and dry. Humidity hardens it into a block.',
    spoilage: 'Doesn\'t spoil. Can harden or attract ants if left unsealed.',
    freshness: '🟢 Always usable. Hardened sugar can be softened, not thrown out.',
    tip: 'Keep a slice of bread in brown sugar to keep it soft.'
  },
  {
    names: ['black pepper', 'pepper', 'peppercorn', 'paminta', 'ground pepper'],
    icon: '⚫',
    location: 'Pantry (cool & dark)',
    locationIcon: '🗄️',
    lasts: 'Whole: 3–4 yrs · Ground: ~1 yr',
    store: 'Airtight, away from heat and light. Whole peppercorns keep far longer than pre-ground.',
    spoilage: 'Doesn\'t rot, but slowly loses aroma and bite.',
    freshness: '🟢 Fresh: strong sharp smell. 🟡 OK: mild. 🔴 Old: little to no aroma.',
    tip: 'Grind whole peppercorns fresh — far more flavor than the pre-ground tin.'
  },
  {
    names: ['ginger', 'luya'],
    icon: '🫚',
    location: 'Counter or Fridge',
    locationIcon: '🗄️',
    lasts: 'Counter: ~1 wk · Fridge: 3–4 wks',
    store: 'Unpeeled root in a paper bag in the crisper, or on the counter if using within days. Freezes for months.',
    spoilage: 'Soft, wrinkled, shriveled, or moldy spots.',
    freshness: '🟢 Fresh: firm, smooth, taut skin. 🟡 OK: slightly wrinkled. 🔴 Old: soft, shriveled, mold.',
    tip: 'Freeze it whole and grate from frozen — no peeling, no waste.'
  },
  {
    names: ['bell pepper', 'capsicum', 'atsal', 'sweet pepper'],
    icon: '🫑',
    location: 'Fridge (crisper)',
    locationIcon: '🧊',
    lasts: '1–2 weeks',
    store: 'Whole and unwashed in the crisper. Wash only right before using.',
    spoilage: 'Wrinkled skin, soft sunken spots, mold near the stem, or a slimy inside.',
    freshness: '🟢 Fresh: firm, glossy, taut. 🟡 OK: slight wrinkling. 🔴 Old: soft, wrinkled, moldy.',
    tip: 'Red and yellow peppers spoil faster than green — use them first.'
  },
  {
    names: ['green onion', 'scallion', 'scallions', 'spring onion', 'sibuyas dahon'],
    icon: '🌿',
    location: 'Fridge',
    locationIcon: '🧊',
    lasts: '1–2 weeks',
    store: 'Wrap in a damp paper towel in the crisper, or stand roots-down in a glass with a little water.',
    spoilage: 'Slimy or yellowing tops, mushy white bases.',
    freshness: '🟢 Fresh: crisp, bright green. 🟡 OK: slightly limp. 🔴 Old: slimy, yellow.',
    tip: 'Regrow them — put the white root ends in water on the windowsill.'
  },
  {
    names: ['cheese', 'keso', 'cheddar'],
    icon: '🧀',
    location: 'Fridge',
    locationIcon: '🧊',
    lasts: 'Hard: 3–4 wks · Soft: 1–2 wks',
    store: 'Wrap in wax or parchment paper (not plastic) so it can breathe.',
    spoilage: 'Unexpected mold on soft cheese, ammonia smell, slimy surface, or off taste.',
    freshness: '🟢 Fresh: clean smell, even color. 🟡 OK: dry edges (trim). 🔴 Old: fuzzy mold, sour ammonia smell.',
    tip: 'On hard cheese you can cut away a mold spot (an inch around) and use the rest.'
  },
  {
    names: ['flour', 'all-purpose flour', 'harina', 'bread flour'],
    icon: '🌾',
    location: 'Pantry (airtight)',
    locationIcon: '🗄️',
    lasts: 'White: ~1 yr · Whole wheat: ~3 mo',
    store: 'Airtight container in a cool, dry spot. Whole-wheat goes rancid faster from its oils.',
    spoilage: 'Musty or sour smell, clumping, or tiny bugs (weevils) and webbing.',
    freshness: '🟢 Fresh: neutral smell, fine powder. 🔴 Old: sour/musty smell, bugs.',
    tip: 'Freeze new flour for a few days to kill any weevil eggs, then store airtight.'
  },
  {
    names: ['eggplant', 'talong', 'aubergine'],
    icon: '🍆',
    location: 'Fridge (crisper)',
    locationIcon: '🧊',
    lasts: '5–7 days',
    store: 'Whole and uncut in the crisper. Use within a week — it dislikes long cold storage.',
    spoilage: 'Soft, wrinkled skin, brown mushy spots, or spongy hollow flesh.',
    freshness: '🟢 Fresh: firm, glossy, springs back. 🟡 OK: slight give. 🔴 Old: wrinkled, soft, brown.',
    tip: 'Cut eggplant browns fast — cook soon after slicing or soak in salted water.'
  },
  {
    names: ['cucumber', 'pipino'],
    icon: '🥒',
    location: 'Fridge (crisper)',
    locationIcon: '🧊',
    lasts: '~1 week',
    store: 'In the crisper, wrapped in a paper towel to absorb moisture.',
    spoilage: 'Soft mushy ends, wrinkled skin, or a slimy film.',
    freshness: '🟢 Fresh: firm, dark green. 🟡 OK: soft ends (trim). 🔴 Old: mushy, wrinkled, slimy.',
    tip: 'Keep away from bananas and tomatoes — their ethylene gas makes cucumbers go soft fast.'
  }
];

function lookupPantryKnowledge(name) {
  const n = name.toLowerCase().trim();
  return PANTRY_KNOWLEDGE.find(k =>
    k.names.some(kn => n.includes(kn) || kn.includes(n))
  ) || null;
}

// Code-generated fallback guide by category, so EVERY item gets sensible storage
// advice even when it isn't in the hand-written PANTRY_KNOWLEDGE list. Specific
// entries above always win; this just fills the long tail for free.
function genericStorageGuide(p) {
  const cat = String(p.category || inferCategory(p.name) || '').toLowerCase();
  const byCat = {
    protein: {
      store: 'Keep cold in the coldest part of the fridge; freeze if not using within a day or two.',
      spoilage: 'Slimy or sticky surface, gray/green tint, or a sour, "off" smell.',
      freshness: '🟢 Fresh: firm, normal color, clean smell. 🔴 Off: slimy, dull, sour-smelling.'
    },
    vegetable: {
      store: 'Crisper drawer of the fridge; keep most vegetables unwashed until you use them.',
      spoilage: 'Wilting, sliminess, dark mushy spots, or mold.',
      freshness: '🟢 Fresh: firm, vivid color. 🟡 OK: slightly limp. 🔴 Old: mushy, slimy, moldy.'
    },
    fruit: {
      store: 'Ripen on the counter, then move to the fridge to slow it down.',
      spoilage: 'Soft mushy spots, mold, leaking juice, or a fermented smell.',
      freshness: '🟢 Fresh: firm, fragrant. 🟡 OK: very ripe — eat soon. 🔴 Old: mushy, moldy.'
    },
    dairy: {
      store: 'Keep cold in the main body of the fridge (not the door — it\'s warmer).',
      spoilage: 'Sour smell, mold, curdling, or a bloated container.',
      freshness: '🟢 Fresh: clean smell, smooth. 🔴 Off: sour, lumpy, or moldy.'
    },
    grain: {
      store: 'Cool, dry place in an airtight container.',
      spoilage: 'Musty smell, clumping, or tiny bugs (weevils).',
      freshness: '🟢 Fresh: dry, neutral smell. 🔴 Old: musty smell or bugs.'
    }
  };
  const g = byCat[cat] || {
    store: 'Cool, dry place in a sealed container, away from heat and light.',
    spoilage: 'Off smell, change in color or texture, moisture, or bugs.',
    freshness: '🟢 Good: normal look and smell. 🔴 Toss it if it looks or smells off.'
  };
  const days = categoryShelfLife(p.category);
  return {
    store: g.store,
    spoilage: g.spoilage,
    freshness: g.freshness,
    tip: days ? 'Rough shelf life: about ' + days + ' day' + (days === 1 ? '' : 's') + ' when fresh — always trust what you see and smell.' : '',
    generic: true
  };
}



// ── Local Nutrition Database (per 100g unless noted) ──────────────────────────

const LOCAL_NUTRITION_DB = [
  // Proteins
  { name: 'Chicken Breast', calories: 165, protein: 31, carbs: 0, fat: 3.6, fiber: 0, sodium: 74 },
  { name: 'Chicken Thigh', calories: 209, protein: 26, carbs: 0, fat: 11, fiber: 0, sodium: 84 },
  { name: 'Chicken Leg', calories: 184, protein: 22, carbs: 0, fat: 10, fiber: 0, sodium: 79 },
  { name: 'Whole Chicken', calories: 215, protein: 18, carbs: 0, fat: 15, fiber: 0, sodium: 70 },
  { name: 'Ground Chicken', calories: 170, protein: 21, carbs: 0, fat: 9, fiber: 0, sodium: 80 },
  { name: 'Pork Belly', calories: 518, protein: 9, carbs: 0, fat: 53, fiber: 0, sodium: 39 },
  { name: 'Ground Pork', calories: 297, protein: 17, carbs: 0, fat: 25, fiber: 0, sodium: 63 },
  { name: 'Pork Chop', calories: 231, protein: 25, carbs: 0, fat: 14, fiber: 0, sodium: 62 },
  { name: 'Pork Shoulder', calories: 215, protein: 19, carbs: 0, fat: 15, fiber: 0, sodium: 60 },
  { name: 'Pork Liver', calories: 134, protein: 21, carbs: 3.8, fat: 3.7, fiber: 0, sodium: 87 },
  { name: 'Ground Beef', calories: 254, protein: 17, carbs: 0, fat: 20, fiber: 0, sodium: 75 },
  { name: 'Beef', calories: 250, protein: 26, carbs: 0, fat: 17, fiber: 0, sodium: 55 },
  { name: 'Beef Brisket', calories: 292, protein: 18, carbs: 0, fat: 24, fiber: 0, sodium: 66 },
  { name: 'Sirloin Steak', calories: 207, protein: 26, carbs: 0, fat: 11, fiber: 0, sodium: 59 },
  { name: 'Shrimp', calories: 99, protein: 24, carbs: 0, fat: 0.3, fiber: 0, sodium: 111 },
  { name: 'Bangus', calories: 148, protein: 20, carbs: 0, fat: 7, fiber: 0, sodium: 78 },
  { name: 'Tilapia', calories: 96, protein: 20, carbs: 0, fat: 2, fiber: 0, sodium: 56 },
  { name: 'Salmon', calories: 208, protein: 20, carbs: 0, fat: 13, fiber: 0, sodium: 59 },
  { name: 'Tuna', calories: 144, protein: 23, carbs: 0, fat: 5, fiber: 0, sodium: 47 },
  { name: 'Tuna Canned', calories: 116, protein: 25, carbs: 0, fat: 1, fiber: 0, sodium: 368 },
  { name: 'Sardines', calories: 208, protein: 25, carbs: 0, fat: 11, fiber: 0, sodium: 307 },
  { name: 'Galunggong', calories: 121, protein: 20, carbs: 0, fat: 4, fiber: 0, sodium: 68 },
  { name: 'Squid', calories: 92, protein: 16, carbs: 3, fat: 1.4, fiber: 0, sodium: 44 },
  { name: 'Mussels', calories: 86, protein: 12, carbs: 4, fat: 2.2, fiber: 0, sodium: 286 },
  { name: 'Eggs', calories: 155, protein: 13, carbs: 1.1, fat: 11, fiber: 0, sodium: 124 },
  { name: 'Tofu', calories: 76, protein: 8, carbs: 1.9, fat: 4.8, fiber: 0.3, sodium: 7 },
  { name: 'Longganisa', calories: 290, protein: 12, carbs: 8, fat: 24, fiber: 0, sodium: 520 },
  { name: 'Bacon', calories: 541, protein: 37, carbs: 1.4, fat: 42, fiber: 0, sodium: 1717 },
  { name: 'Corned Beef', calories: 251, protein: 15, carbs: 1, fat: 20, fiber: 0, sodium: 973 },
  // Vegetables
  { name: 'Garlic', calories: 149, protein: 6.4, carbs: 33, fat: 0.5, fiber: 2.1, sodium: 17 },
  { name: 'Onion', calories: 40, protein: 1.1, carbs: 9.3, fat: 0.1, fiber: 1.7, sodium: 4 },
  { name: 'Tomato', calories: 18, protein: 0.9, carbs: 3.9, fat: 0.2, fiber: 1.2, sodium: 5 },
  { name: 'Potato', calories: 77, protein: 2, carbs: 17, fat: 0.1, fiber: 2.2, sodium: 6 },
  { name: 'Sweet Potato', calories: 86, protein: 1.6, carbs: 20, fat: 0.1, fiber: 3, sodium: 55 },
  { name: 'Carrot', calories: 41, protein: 0.9, carbs: 10, fat: 0.2, fiber: 2.8, sodium: 69 },
  { name: 'Cabbage', calories: 25, protein: 1.3, carbs: 5.8, fat: 0.1, fiber: 2.5, sodium: 18 },
  { name: 'Kangkong', calories: 19, protein: 2.6, carbs: 2.1, fat: 0.2, fiber: 2, sodium: 113 },
  { name: 'Pechay', calories: 13, protein: 1.5, carbs: 2.2, fat: 0.2, fiber: 1, sodium: 65 },
  { name: 'Spinach', calories: 23, protein: 2.9, carbs: 3.6, fat: 0.4, fiber: 2.2, sodium: 79 },
  { name: 'Ampalaya', calories: 17, protein: 1, carbs: 3.7, fat: 0.2, fiber: 2.8, sodium: 5 },
  { name: 'Eggplant', calories: 25, protein: 1, carbs: 5.9, fat: 0.2, fiber: 3, sodium: 2 },
  { name: 'Sitaw', calories: 47, protein: 2.6, carbs: 10, fat: 0.3, fiber: 3.7, sodium: 6 },
  { name: 'Okra', calories: 33, protein: 1.9, carbs: 7, fat: 0.2, fiber: 3.2, sodium: 7 },
  { name: 'Kalabasa', calories: 26, protein: 1, carbs: 6.5, fat: 0.1, fiber: 0.5, sodium: 1 },
  { name: 'Malunggay', calories: 64, protein: 9.4, carbs: 8.3, fat: 1.4, fiber: 2, sodium: 9 },
  { name: 'Bell Pepper', calories: 31, protein: 1, carbs: 6, fat: 0.3, fiber: 2.1, sodium: 4 },
  { name: 'Broccoli', calories: 34, protein: 2.8, carbs: 7, fat: 0.4, fiber: 2.6, sodium: 33 },
  { name: 'Mushroom', calories: 22, protein: 3.1, carbs: 3.3, fat: 0.3, fiber: 1, sodium: 5 },
  { name: 'Corn', calories: 86, protein: 3.3, carbs: 19, fat: 1.4, fiber: 2.7, sodium: 15 },
  { name: 'Ginger', calories: 80, protein: 1.8, carbs: 18, fat: 0.8, fiber: 2, sodium: 13 },
  { name: 'Bok Choy', calories: 13, protein: 1.5, carbs: 2.2, fat: 0.2, fiber: 1, sodium: 65 },
  { name: 'Celery', calories: 16, protein: 0.7, carbs: 3, fat: 0.2, fiber: 1.6, sodium: 80 },
  { name: 'Cauliflower', calories: 25, protein: 1.9, carbs: 5, fat: 0.3, fiber: 2, sodium: 30 },
  { name: 'Bean Sprouts', calories: 30, protein: 3, carbs: 5.9, fat: 0.2, fiber: 1.8, sodium: 6 },
  // Fruits
  { name: 'Banana', calories: 89, protein: 1.1, carbs: 23, fat: 0.3, fiber: 2.6, sodium: 1 },
  { name: 'Mango', calories: 60, protein: 0.8, carbs: 15, fat: 0.4, fiber: 1.6, sodium: 1 },
  { name: 'Pineapple', calories: 50, protein: 0.5, carbs: 13, fat: 0.1, fiber: 1.4, sodium: 1 },
  { name: 'Avocado', calories: 160, protein: 2, carbs: 9, fat: 15, fiber: 6.7, sodium: 7 },
  { name: 'Papaya', calories: 43, protein: 0.5, carbs: 11, fat: 0.3, fiber: 1.7, sodium: 8 },
  { name: 'Coconut Meat', calories: 354, protein: 3.3, carbs: 15, fat: 33, fiber: 9, sodium: 20 },
  // Grains & Starches
  { name: 'White Rice (cooked)', calories: 130, protein: 2.7, carbs: 28, fat: 0.3, fiber: 0.4, sodium: 1 },
  { name: 'Brown Rice (cooked)', calories: 123, protein: 2.7, carbs: 26, fat: 1, fiber: 1.8, sodium: 5 },
  { name: 'Pasta (cooked)', calories: 158, protein: 5.8, carbs: 31, fat: 0.9, fiber: 1.8, sodium: 1 },
  { name: 'All-Purpose Flour', calories: 364, protein: 10, carbs: 76, fat: 1, fiber: 2.7, sodium: 2 },
  { name: 'Cornstarch', calories: 381, protein: 0.3, carbs: 91, fat: 0.1, fiber: 0.9, sodium: 9 },
  { name: 'Pandesal', calories: 270, protein: 8, carbs: 50, fat: 4, fiber: 1.5, sodium: 400 },
  { name: 'Bread', calories: 265, protein: 9, carbs: 49, fat: 3.2, fiber: 2.7, sodium: 491 },
  // Dairy
  { name: 'Milk', calories: 61, protein: 3.2, carbs: 4.8, fat: 3.3, fiber: 0, sodium: 43 },
  { name: 'Evaporated Milk', calories: 134, protein: 6.8, carbs: 10, fat: 7.6, fiber: 0, sodium: 106 },
  { name: 'Condensed Milk', calories: 321, protein: 7.9, carbs: 54, fat: 8.7, fiber: 0, sodium: 127 },
  { name: 'Butter', calories: 717, protein: 0.9, carbs: 0.1, fat: 81, fiber: 0, sodium: 576 },
  { name: 'Cheese', calories: 402, protein: 25, carbs: 1.3, fat: 33, fiber: 0, sodium: 621 },
  { name: 'Cream Cheese', calories: 342, protein: 6, carbs: 4.1, fat: 34, fiber: 0, sodium: 321 },
  { name: 'Cream', calories: 340, protein: 2.8, carbs: 2.8, fat: 36, fiber: 0, sodium: 38 },
  { name: 'Yogurt', calories: 59, protein: 3.5, carbs: 3.6, fat: 3.3, fiber: 0, sodium: 36 },
  { name: 'Greek Yogurt', calories: 97, protein: 9, carbs: 3.6, fat: 5, fiber: 0, sodium: 36 },
  { name: 'Coconut Milk', calories: 230, protein: 2.3, carbs: 6, fat: 24, fiber: 0, sodium: 15 },
  { name: 'Coconut Cream', calories: 330, protein: 3.6, carbs: 7, fat: 35, fiber: 0, sodium: 17 },
  // Pantry
  { name: 'Cooking Oil', calories: 884, protein: 0, carbs: 0, fat: 100, fiber: 0, sodium: 0 },
  { name: 'Olive Oil', calories: 884, protein: 0, carbs: 0, fat: 100, fiber: 0, sodium: 2 },
  { name: 'Sesame Oil', calories: 884, protein: 0, carbs: 0, fat: 100, fiber: 0, sodium: 0 },
  { name: 'Soy Sauce', calories: 53, protein: 8.1, carbs: 5, fat: 0.1, fiber: 0.8, sodium: 5493 },
  { name: 'Fish Sauce', calories: 35, protein: 5, carbs: 3.6, fat: 0, fiber: 0, sodium: 5670 },
  { name: 'Oyster Sauce', calories: 51, protein: 0.9, carbs: 10.8, fat: 0.2, fiber: 0, sodium: 2733 },
  { name: 'Vinegar', calories: 18, protein: 0, carbs: 0.6, fat: 0, fiber: 0, sodium: 2 },
  { name: 'Tomato Sauce', calories: 29, protein: 1.6, carbs: 6.2, fat: 0.3, fiber: 1.5, sodium: 397 },
  { name: 'Tomato Paste', calories: 82, protein: 4.3, carbs: 19, fat: 0.5, fiber: 4.3, sodium: 59 },
  { name: 'Sugar', calories: 387, protein: 0, carbs: 100, fat: 0, fiber: 0, sodium: 1 },
  { name: 'Brown Sugar', calories: 380, protein: 0, carbs: 98, fat: 0, fiber: 0, sodium: 28 },
  { name: 'Salt', calories: 0, protein: 0, carbs: 0, fat: 0, fiber: 0, sodium: 38758 },
  { name: 'Mayonnaise', calories: 680, protein: 1, carbs: 5, fat: 75, fiber: 0, sodium: 635 },
  { name: 'Ketchup', calories: 112, protein: 1.3, carbs: 28, fat: 0.1, fiber: 0.3, sodium: 1040 },
  { name: 'Hoisin Sauce', calories: 220, protein: 3.5, carbs: 46, fat: 2.3, fiber: 1.8, sodium: 1750 },
  { name: 'Bagoong', calories: 130, protein: 20, carbs: 2, fat: 4, fiber: 0, sodium: 4200 },
  { name: 'Lentils (cooked)', calories: 116, protein: 9, carbs: 20, fat: 0.4, fiber: 7.9, sodium: 2 },
  { name: 'Chickpeas (cooked)', calories: 164, protein: 8.9, carbs: 27, fat: 2.6, fiber: 7.6, sodium: 7 },
  { name: 'Kimchi', calories: 15, protein: 1.1, carbs: 2.4, fat: 0.5, fiber: 1.6, sodium: 498 },
  { name: 'Gochujang', calories: 175, protein: 5, carbs: 35, fat: 2, fiber: 1.5, sodium: 1490 },
  { name: 'Tamarind', calories: 239, protein: 2.8, carbs: 63, fat: 0.6, fiber: 5.1, sodium: 28 },
  // Filipino ingredients — new entries
  { name: 'Gabi', calories: 112, protein: 1.5, carbs: 27, fat: 0.2, fiber: 4.1, sodium: 11 },
  { name: 'Mung Beans', calories: 347, protein: 24, carbs: 63, fat: 1.2, fiber: 16, sodium: 15 },
  { name: 'Mung Beans (cooked)', calories: 105, protein: 7.2, carbs: 19, fat: 0.4, fiber: 7.6, sodium: 2 },
  { name: 'Monggo', calories: 105, protein: 7.2, carbs: 19, fat: 0.4, fiber: 7.6, sodium: 2 },
  { name: 'Black Beans', calories: 341, protein: 22, carbs: 63, fat: 1.4, fiber: 15, sodium: 5 },
  { name: 'Black Beans (cooked)', calories: 132, protein: 8.9, carbs: 24, fat: 0.5, fiber: 8.7, sodium: 1 },
  { name: 'Jasmine Rice (cooked)', calories: 130, protein: 2.7, carbs: 29, fat: 0.3, fiber: 0.3, sodium: 1 },
  { name: 'Ube', calories: 140, protein: 2, carbs: 34, fat: 0.1, fiber: 4, sodium: 10 },
  { name: 'Sayote', calories: 24, protein: 0.8, carbs: 5.5, fat: 0.2, fiber: 2.2, sodium: 2 },
  { name: 'Labanos', calories: 16, protein: 0.7, carbs: 3.4, fat: 0.1, fiber: 1.6, sodium: 39 },
  { name: 'Calamansi', calories: 30, protein: 0.5, carbs: 7, fat: 0.1, fiber: 2, sodium: 2 },
  { name: 'Siling Haba', calories: 40, protein: 1.9, carbs: 8.8, fat: 0.4, fiber: 1.5, sodium: 9 },
  { name: 'Saging na Saba', calories: 89, protein: 1.1, carbs: 23, fat: 0.3, fiber: 2.6, sodium: 1 },
  { name: 'Achuete', calories: 313, protein: 5.8, carbs: 55, fat: 10, fiber: 6, sodium: 7 },
  { name: 'Bagoong Alamang', calories: 110, protein: 16, carbs: 2, fat: 3.5, fiber: 0, sodium: 4500 },
  { name: 'Tocino', calories: 320, protein: 15, carbs: 18, fat: 20, fiber: 0, sodium: 850 },
  { name: 'Balut', calories: 188, protein: 13, carbs: 9, fat: 12, fiber: 0, sodium: 100 },
  { name: 'Kesong Puti', calories: 280, protein: 20, carbs: 2, fat: 22, fiber: 0, sodium: 480 },
  // Filipino-name aliases for English entries
  { name: 'Kamote', calories: 86, protein: 1.6, carbs: 20, fat: 0.1, fiber: 3, sodium: 55 },
  { name: 'Talong', calories: 25, protein: 1, carbs: 5.9, fat: 0.2, fiber: 3, sodium: 2 },
  { name: 'Gata', calories: 230, protein: 2.3, carbs: 6, fat: 24, fiber: 0, sodium: 15 },
  { name: 'Patis', calories: 35, protein: 5, carbs: 3.6, fat: 0, fiber: 0, sodium: 5670 },
  { name: 'Toyo', calories: 53, protein: 8.1, carbs: 5, fat: 0.1, fiber: 0.8, sodium: 5493 },
  { name: 'Tahong', calories: 86, protein: 12, carbs: 4, fat: 2.2, fiber: 0, sodium: 286 },
];

function searchLocalNutrition(query) {
  var q = query.toLowerCase();
  return LOCAL_NUTRITION_DB.filter(function(item) {
    return item.name.toLowerCase().includes(q);
  }).slice(0, 8);
}

// ── Nutrition Search (local DB first, USDA as fallback) ────────────────────────

// USDA FoodData Central API key. 'DEMO_KEY' is rate-limited to ~30 requests/hour
// per IP and WILL fail for real users. Get a free key (instant) at:
// https://fdc.nal.usda.gov/api-key-signup.html and paste it below.
const USDA_KEY = 'DEMO_KEY';
const USDA_URL = 'https://api.nal.usda.gov/fdc/v1/foods/search';

async function searchNutritionDB() {
  const input = document.getElementById('nutrition-db-query');
  const query = input ? input.value.trim() : '';
  if (!query) return;

  const resultsEl = document.getElementById('nutrition-db-results');
  resultsEl.classList.remove('hidden');

  const localResults = searchLocalNutrition(query);
  if (localResults.length > 0) {
    renderLocalNutritionResults(localResults, query);
    return;
  }

  resultsEl.innerHTML = '<div class="nutrition-db-loading">Not in local DB. Searching USDA…</div>';

  try {
    const params = new URLSearchParams({
      query: query,
      pageSize: '10',
      dataType: 'Survey (FNDDS),Foundation,SR Legacy',
      api_key: USDA_KEY
    });
    const res = await fetch(USDA_URL + '?' + params.toString());
    if (!res.ok) throw new Error('HTTP ' + res.status);
    const data = await res.json();

    if (!data.foods || data.foods.length === 0) {
      resultsEl.innerHTML = '<div class="nutrition-db-empty">No results. Try a simpler term (e.g. "chicken" not "chicken adobo").</div>';
      return;
    }

    renderUSDANutritionResults(data.foods);
  } catch (e) {
    resultsEl.innerHTML = '<div class="nutrition-db-error">USDA search failed. Check your connection.</div>';
  }
}

function renderLocalNutritionResults(items, query) {
  var resultsEl = document.getElementById('nutrition-db-results');
  var html = '<div class="nutrition-db-source">' + icon('package') + ' Local database (instant)</div>';

  items.forEach(function(item) {
    html += '<div class="nutrition-db-item" onclick="applyNutritionResult(' + item.calories + ',' + item.protein + ',' + item.carbs + ',' + item.fat + ')">';
    html += '<div class="nutrition-db-item-name">' + escapeHtml(item.name) + '</div>';
    html += '<div class="nutrition-db-item-values">';
    html += '<span class="nv-cal">' + item.calories + ' kcal</span>';
    html += '<span>P ' + item.protein + 'g</span>';
    html += '<span>C ' + item.carbs + 'g</span>';
    html += '<span>F ' + item.fat + 'g</span>';
    html += '<span class="nutrition-db-per">per 100g</span>';
    html += '</div></div>';
  });

  html += '<div class="nutrition-db-usda-link"><button class="btn-link" onclick="searchUSDAFallback()">Not what you need? Search USDA online →</button></div>';
  resultsEl.innerHTML = html;
}

async function searchUSDAFallback() {
  const input = document.getElementById('nutrition-db-query');
  const query = input ? input.value.trim() : '';
  if (!query) return;

  const resultsEl = document.getElementById('nutrition-db-results');
  resultsEl.innerHTML = '<div class="nutrition-db-loading">Searching USDA…</div>';

  try {
    const params = new URLSearchParams({
      query: query,
      pageSize: '10',
      dataType: 'Survey (FNDDS),Foundation,SR Legacy',
      api_key: USDA_KEY
    });
    const res = await fetch(USDA_URL + '?' + params.toString());
    if (!res.ok) throw new Error('HTTP ' + res.status);
    const data = await res.json();
    if (!data.foods || data.foods.length === 0) {
      resultsEl.innerHTML = '<div class="nutrition-db-empty">No USDA results either. Try a different search term.</div>';
      return;
    }
    renderUSDANutritionResults(data.foods);
  } catch (e) {
    resultsEl.innerHTML = '<div class="nutrition-db-error">USDA search failed. Check your connection.</div>';
  }
}

function getNutrientVal(nutrients, id) {
  var n = nutrients.find(function(x) { return x.nutrientId === id; });
  return n ? Math.round(n.value) : 0;
}

function renderUSDANutritionResults(foods) {
  var resultsEl = document.getElementById('nutrition-db-results');
  var html = '<div class="nutrition-db-source">📡 USDA FoodData Central</div>';

  foods.forEach(function(food) {
    var cal  = getNutrientVal(food.foodNutrients, 1008);
    var pro  = getNutrientVal(food.foodNutrients, 1003);
    var carb = getNutrientVal(food.foodNutrients, 1005);
    var fat  = getNutrientVal(food.foodNutrients, 1004);

    var per = food.servingSize
      ? 'per ' + escapeHtml(String(food.servingSize)) + escapeHtml(String(food.servingSizeUnit || 'g'))
      : 'per 100g';

    var name = escapeHtml(String(food.description || '')
      .toLowerCase()
      .replace(/\b\w/g, function(c) { return c.toUpperCase(); }));

    var brand = food.brandOwner ? ' <span class="nutrition-db-brand">(' + escapeHtml(food.brandOwner) + ')</span>' : '';

    html += '<div class="nutrition-db-item" onclick="applyNutritionResult(' + cal + ',' + pro + ',' + carb + ',' + fat + ')">';
    html += '<div class="nutrition-db-item-name">' + name + brand + '</div>';
    html += '<div class="nutrition-db-item-values">';
    html += '<span class="nv-cal">' + cal + ' kcal</span>';
    html += '<span>P ' + pro + 'g</span>';
    html += '<span>C ' + carb + 'g</span>';
    html += '<span>F ' + fat + 'g</span>';
    html += '<span class="nutrition-db-per">' + per + '</span>';
    html += '</div></div>';
  });

  resultsEl.innerHTML = html;
}

function renderNutritionDBResults(foods) {
  renderUSDANutritionResults(foods);
}

function applyNutritionResult(cal, pro, carb, fat) {
  document.getElementById('nutrition-calories').value = cal || '';
  document.getElementById('nutrition-protein').value  = pro  || '';
  document.getElementById('nutrition-carbs').value    = carb || '';
  document.getElementById('nutrition-fat').value      = fat  || '';

  var resultsEl = document.getElementById('nutrition-db-results');
  var queryEl   = document.getElementById('nutrition-db-query');
  if (resultsEl) resultsEl.classList.add('hidden');
  if (queryEl)   queryEl.value = '';
}



// ── Ingredient Autocomplete Database ──────────────────────────────────────────
// Each entry carries storage location, per-ingredient shelf life, and an
// isStaple flag so inferStorage() / ingredientShelfLife() / isStaple() all
// have correct answers without falling back to coarse category defaults.
// The data lives in shared/foodSafety.js so the Worker reads the same entries.

const INGREDIENT_DB = MealPrepFoodSafety.INGREDIENT_DB;

const INGREDIENT_AVAILABILITY_ALIASES = MealPrepShoppingRead.INGREDIENT_AVAILABILITY_ALIASES;

function filterIngredients(query) {
  var q = query.toLowerCase();
  var userMatches = (AppState.userIngredients || [])
    .filter(function(i) { return i.name.toLowerCase().includes(q); })
    .map(function(i) { return { name: i.name, unit: i.unit, category: i.category, price: '', store: '', isCustom: true }; });
  var dbMatches = INGREDIENT_DB.filter(function(i) { return i.name.toLowerCase().includes(q); });
  return userMatches.concat(dbMatches).slice(0, 10);
}

// Unified ingredient lookup — the app's single answer for "what do we know about
// this ingredient?", merging the separate price / nutrition / storage databases.
// Each field is null when unknown, so callers can fall back gracefully.
function getIngredientInfo(name) {
  var priced = findIngredientPrice(name);
  var nutrition = findIngredientNutrition(name);
  var storage = lookupPantryKnowledge(name);
  return {
    name: name,
    priceLabel: priced ? (priced.priceLabel || ('₱' + priced.pricePerUnit + (priced.unit ? '/' + priced.unit : ''))) : null,
    nutrition: (nutrition && nutrition.calories != null) ? nutrition : null,
    storage: storage // hand-written PK entry, or null (use genericStorageGuide for the long tail)
  };
}

function attachIngredientAutocomplete(nameInput, onSelect) {
  var wrap = nameInput.parentElement;

  nameInput.addEventListener('input', function() {
    var q = this.value.trim();
    var suggestBox = wrap.querySelector('.ing-suggestions');
    if (!q || q.length < 1) { suggestBox.classList.add('hidden'); return; }

    var matches = filterIngredients(q);
    if (matches.length === 0) { suggestBox.classList.add('hidden'); return; }

    suggestBox.innerHTML = matches.map(function(item) {
      var priceStore = (item.price ? escapeHtml(item.price) : '') + (item.store ? ' &nbsp;📍 ' + escapeHtml(item.store) : '');
      // Surface the merged nutrition + storage so all three show at a glance.
      var info = getIngredientInfo(item.name);
      var extra = [];
      if (info.nutrition) extra.push('🔥 ' + Math.round(info.nutrition.calories) + ' cal/100g');
      if (info.storage) extra.push(info.storage.locationIcon + ' ' + escapeHtml(info.storage.location) + (info.storage.lasts ? ' · ' + escapeHtml(info.storage.lasts) : ''));
      return '<div class="ing-suggestion-item" data-name="' + escapeHtml(item.name) +
        '" data-unit="' + escapeHtml(item.unit) + '" data-cat="' + escapeHtml(item.category) + '">' +
        '<div class="ing-sug-main">' +
        '<span class="ing-sug-name">' + escapeHtml(item.name) + '</span>' +
        '<span class="ing-sug-unit">' + escapeHtml(item.unit) + ' &bull; ' + escapeHtml(item.category) + '</span>' +
        '</div>' +
        (priceStore ? '<div class="ing-sug-price">' + priceStore + '</div>' : '') +
        (extra.length ? '<div class="ing-sug-info">' + extra.join(' &nbsp; ') + '</div>' : '') +
        '</div>';
    }).join('');
    suggestBox.classList.remove('hidden');

    suggestBox.querySelectorAll('.ing-suggestion-item').forEach(function(el) {
      el.addEventListener('mousedown', function(e) {
        e.preventDefault(); // prevent blur before click
        nameInput.value = el.dataset.name;
        suggestBox.classList.add('hidden');

        // Custom contexts (e.g. the grocery custom-item modal) handle their own
        // field filling via onSelect. Otherwise use the recipe-row layout.
        if (typeof onSelect === 'function') { onSelect(el.dataset); return; }

        var row = nameInput.closest('.ingredient-item');
        if (!row) return; // e.g. the pantry box infers unit/category itself
        var selects = row.querySelectorAll('select');
        if (selects[0]) for (var o of selects[0].options) {
          if (o.value === el.dataset.unit) { o.selected = true; break; }
        }
        if (selects[1]) for (var o2 of selects[1].options) {
          if (o2.value === el.dataset.cat) { o2.selected = true; break; }
        }
        var qtyInput = row.querySelector('input[type="number"]');
        if (qtyInput) qtyInput.focus();
      });
    });
  });

  nameInput.addEventListener('blur', function() {
    var suggestBox = wrap.querySelector('.ing-suggestions');
    setTimeout(function() { suggestBox.classList.add('hidden'); }, 150);
  });

  nameInput.addEventListener('keydown', function(e) {
    var suggestBox = wrap.querySelector('.ing-suggestions');
    if (e.key === 'Escape') suggestBox.classList.add('hidden');
  });
}

// ── ONE-TIME DATA REPAIR (TASK-058 follow-up) ───────────────────────────────
// Console-only, not wired to any button. Targets exactly 5 named recipes that
// were pasted through parseRecipeText() BEFORE the TASK-058 fix (100d4b4) —
// their instructions may still carry leaked "Equipment:/Effort:/Tags:" heading
// text, and some ingredients may have been fabricated quantity:1/unit:'pieces'
// for range inputs like "2-3 lb chicken". TARGET_RECIPES below is identity
// ONLY (which 5 records are even eligible) — it holds no repair VALUES.
// Every corrected value is derived at RUN TIME from each recipe's CURRENT
// stored instructions, fed back through the real parseRecipeText(), and is
// only ever applied where the current stored state doesn't already look like
// a later, deliberate edit. Delete this whole block once run against
// production data; it is not a general migration facility.
var TARGET_RECIPES = [
  { name: 'Buffalo Ranch Chicken', id: '1788062745911' },
  { name: 'Honey Mustard Chicken', id: 1788062988950 },
  { name: 'Pineapple Teriyaki Chicken', id: 1788063014896 },
  { name: 'Honey Garlic Chicken', id: 1788063044644 },
  { name: 'Lemon Chicken', id: 1788063069099 }
];

function sameSlugSet(a, b) {
  var x = (a || []).slice().sort();
  var y = (b || []).slice().sort();
  return JSON.stringify(x) === JSON.stringify(y);
}

// Textually unambiguous proof of the old-parser fallback: a numeric range
// (two numbers joined by a hyphen/en-dash, e.g. "2-3", "1-1.5") can never be
// the `name` a SUCCESSFUL parseIngredientLine() resolution produces — a
// resolved name always has its leading quantity stripped. A bare word with no
// digits at all (e.g. "Salt") is NOT proof by itself: a legitimately-resolved
// "1 piece Salt"-shaped ingredient would look identical in storage to a
// never-resolved bare "Salt" line — that ambiguity is real and unrepairable
// from stored data alone, so bare-word candidates are reported, not repaired.
// The 'â€“' alternative matches this data's own pre-existing (and separately
// out-of-scope) mojibake corruption of the en-dash — without it a real range
// hides behind that corruption and would silently be missed.
var INGREDIENT_RANGE_RE = /\d[\d.]*\s*(?:[-–—]|â€“)\s*\d/;

function oneTimeRepairEightPastedChickenRecipes() {
  var report = { repaired: [], skipped: [], conflicts: [] };
  var anyMutated = false;

  TARGET_RECIPES.forEach(function(target) {
    var matches = AppState.recipes.filter(function(r) { return r.name === target.name; });
    if (matches.length !== 1) {
      report.skipped.push({ name: target.name, reason: matches.length + ' recipes with this exact name (expected 1)' });
      return;
    }
    var recipe = matches[0];
    if (String(recipe.id) !== String(target.id)) {
      report.skipped.push({ name: target.name, reason: 'id mismatch: found ' + JSON.stringify(recipe.id) + ', expected ' + JSON.stringify(target.id) });
      return;
    }

    var mutated = false;
    var entry = { id: recipe.id, name: recipe.name, instructionsRepaired: false, fieldsApplied: [], conflicts: [], ingredientsFixed: [], ingredientsAmbiguous: [] };

    // Derive from the recipe's OWN current stored (possibly still-polluted)
    // instructions, using the real, current parser — never a hand-written
    // reimplementation and never a hardcoded replacement string.
    var currentInstructions = String(recipe.instructions || '');
    var synthetic = recipe.name + '\n\nInstructions:\n' + currentInstructions;
    var parsed = parseRecipeText(synthetic);
    var pollutionPresent = parsed.instructions !== currentInstructions.trim();

    if (pollutionPresent) {
      recipe.instructions = parsed.instructions;
      entry.instructionsRepaired = true;
      mutated = true;

      // equipment/tags: empty current -> apply derived. Non-empty and
      // differing -> a plausible later manual edit, preserve + report.
      // Matching -> nothing to do. General for all 5, no per-recipe name check.
      ['equipment', 'tags'].forEach(function(field) {
        var derived = parsed[field] || [];
        var current = recipe[field] || [];
        if (current.length === 0) {
          if (derived.length) { recipe[field] = derived.slice(); entry.fieldsApplied.push(field); mutated = true; }
        } else if (!sameSlugSet(current, derived)) {
          entry.conflicts.push({ field: field, current: current, derived: derived });
        }
      });

      // effort: same rule, scalar instead of a list.
      if (!recipe.effort) {
        if (parsed.effort) { recipe.effort = parsed.effort; entry.fieldsApplied.push('effort'); mutated = true; }
      } else if (recipe.effort !== parsed.effort) {
        entry.conflicts.push({ field: 'effort', current: recipe.effort, derived: parsed.effort });
      }
    } else {
      entry.skippedReason = 'no known-pollution signature in current instructions — already clean or edited since import';
    }

    // Ingredients: only a textually-provable range gets repaired, regardless
    // of the instructions-pollution gate above (the proof stands on its own).
    // A bare-word qty:1/unit:pieces candidate is reported, never silently
    // rewritten — see INGREDIENT_RANGE_RE's comment for why.
    (recipe.baseIngredients || []).forEach(function(ing) {
      if (ing.baseQuantity === 1 && ing.unit === 'pieces') {
        if (INGREDIENT_RANGE_RE.test(ing.name || '')) {
          ing.baseQuantity = null;
          ing.unit = '';
          entry.ingredientsFixed.push(ing.name);
          mutated = true;
        } else {
          entry.ingredientsAmbiguous.push(ing.name);
        }
      }
    });

    if (mutated) {
      stampUpdated(recipe);
      anyMutated = true;
      report.repaired.push(entry);
    } else {
      report.skipped.push({ name: target.name, reason: entry.skippedReason || 'already matches derived state — nothing to repair' });
    }
    if (entry.conflicts.length) report.conflicts.push({ name: recipe.name, id: recipe.id, conflicts: entry.conflicts });
  });

  if (!anyMutated) {
    console.log('[oneTimeRepairEightPastedChickenRecipes] report (no mutation):', JSON.stringify(report, null, 2));
    return Promise.resolve(report);
  }

  patchMissingNutrition(AppState.recipes);
  var savePromise = saveData();
  renderRecipes();
  console.log('[oneTimeRepairEightPastedChickenRecipes] report:', JSON.stringify(report, null, 2));
  return savePromise.then(function() {
    console.log('[oneTimeRepairEightPastedChickenRecipes] saveData() resolved.');
    return report;
  });
}

// ── Global error handler ────────────────────────────────────────────────────
window.addEventListener('error', function(event) {
  console.error('[Global error]', event.error || event.message, event);
  var existing = document.getElementById('global-error-banner');
  if (existing) return; // already shown
  var banner = document.createElement('div');
  banner.id = 'global-error-banner';
  banner.className = 'global-error-banner';
  banner.innerHTML =
    '<span>Something went wrong — try refreshing the page.</span>' +
    '<button type="button" onclick="this.parentElement.remove()" aria-label="Dismiss">&times;</button>';
  var app = document.querySelector('.app') || document.body;
  app.insertBefore(banner, app.firstChild);
});

