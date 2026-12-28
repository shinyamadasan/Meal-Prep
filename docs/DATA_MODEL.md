# Data Model

> Exact shapes of all state and storage. The `AppState` object IS the spine of this app.
> Read for any task touching state, storage, sync, or the seeded databases.
> If this file is wrong, you get silent data bugs — keep it accurate.

## AppState (global runtime state)
```js
AppState.recipes            // [] recipe objects (includes sampleRecipes on first load)
AppState.weeklyPlan         // { Monday: { breakfast, lunch, dinner, snacks[] }, ... Sunday }
AppState.groceryList        // [] aggregated + custom grocery items
AppState.pantry             // [] pantry items (see shape below)
AppState.cookedMeals        // [] cooked batches with storage location + date (see "Cooked meal" below)
AppState.cookHistory        // [{ recipeId, recipeName, date, servings }] newest-first, max 100
AppState.nutritionGoals     // { calories, protein, carbs, fat, fiber, sodium }
AppState.customIngredients  // [] storage-guide items (feeds dead #storage tab)
AppState.customHacks        // [] user cooking hacks
AppState.flavors            // [] reusable finishing knowledge (see "Flavor object" below, D-070)
AppState.preparedFlavors    // [] physical prepared-flavor stock (see "Prepared flavor object" below, D-074)
AppState.userIngredients    // [] user-created INGREDIENT_DB-style entries
AppState.ingredientPrices   // {} per-store price overrides
AppState.myStores           // [] stores the user shops at (filter)
AppState.customStores        // [] user-added stores
AppState.recentRecipes      // [] recently used recipe ids
AppState.currentUser        // Firebase user object or null
AppState.isOnline           // navigator.onLine (transient)
AppState.cloudReady         // transient: true once this account's cloud doc has been READ.
                            // Gates Firestore writes (saveToFirestore) so we never overwrite
                            // good cloud data with a not-yet-loaded local state. Not persisted.
AppState.dataVersion        // cloud-doc version last loaded (optimistic concurrency)
AppState.prepModeSession    // null, or { active, recipeUsage, checked } for an in-progress
                            // Prep Mode checklist. Persisted through saveData() (localStorage +
                            // Firestore) so a browser close/reopen restores it; cleared on
                            // closePrepMode(). openPrepMode() filters out any recipe id no longer
                            // in AppState.recipes, so a deleted recipe degrades gracefully instead
                            // of crashing the restore.
AppState.inventoryVerifiedAt // ISO string or null. A manual "I physically checked the whole
                            // fridge/freezer/pantry" confidence stamp (D-075) — never an audit,
                            // never household collaboration, no schedule/reminder. Follows the
                            // exact nutritionGoals persistence template (see below): a top-level
                            // scalar, not a collection, absent from TOMBSTONE_KEYS.
AppState.plannedBatches     // [] this week's meal-prep batches, NO day required (D-076). See
                            // "Planned batch" below. Plan state persisted whole like weeklyPlan:
                            // NOT in TOMBSTONE_KEYS; a stale save merges it against the last
                            // cloud copy seen (D-110).
```

## Recipe object
```js
{
  id,                  // number for samples (1–26); string (Firestore id) for user-added.
                       // ALWAYS quote in onclick handlers — see CLAUDE.md rules.
  name,
  category,            // "Breakfast" | "Main Dish" | "Snack" | "Dessert" | ...
  baseServings,        // original serving count
  currentServings,     // scaled serving count
  basePrepTime,        // minutes
  baseCookTime,        // minutes
  baseIngredients: [{ name, baseQuantity, unit, category, pricePerUnit? }],
  nutritionPerServing: { calories, protein, carbs, fat, fiber, sodium },
  fridgeLife,          // days
  freezerLife,         // days
  storageNotes,
  instructions,
  favorite,            // boolean (♥ toggle); Home derives favorites from strict === true
  highlights,          // string[] tag chips — rendered but NO edit-form UI to set

  // ── Low-effort cooking metadata — ALL OPTIONAL, all additive ──
  // Every field below is filled in by normalizeRecipes() -> normalizeRecipeMeta()
  // on load. A recipe saved before these existed gets empty defaults and renders
  // exactly as it did; a valid value is never overwritten, an unknown one is dropped.
  equipment,           // string[] of slugs from RECIPE_EQUIPMENT:
                       //   'rice-cooker' | 'rice-cooker-steamer' | 'instant-pot' |
                       //   'pressure-cooker' | 'oven' | 'air-fryer' | 'pan' | 'egg-boiler' |
                       //   'microwave' | 'no-cook'. Multiple values allowed.
  effort,              // 'assembly' | 'very-low' | 'low' | 'normal', or null
  activeTime,          // minutes you actually have to DO something, or null.
                       // null means NOT STATED — never 0. Different from cook time.
  mealBalance,         // { protein: bool, vegetables: bool, carb: bool }
                       // Informational only: renders "Protein ✓ · Veg ✓ · Carb ✓".
                       // No grams, no goals, no warnings.
  tags,                // string[] of slugs from RECIPE_TAGS: 'batch-friendly' |
                       //   'minimal-cleanup' | 'cook-fresh' | 'freezer-friendly' | 'shortcut'
}
```

Read the time and effort fields through the helpers, never directly — `baseCookTime ||
cookTime` turns a legitimate `0` into `undefined` and then `NaN`:

| Helper | Returns |
|---|---|
| `recipePrepMinutes(recipe)` / `recipeCookMinutes(recipe)` | minutes; a real `0` stays `0` |
| `recipeTotalMinutes(recipe)` | prep + cook |
| `recipeActiveMinutes(recipe)` | `activeTime` if stated, else total time (conservative) |
| `recipeEffortScore(recipe)` | 0–3, lower = easier; inferred from active time when `effort` is unset |
| `recipeHasEquipment(recipe, ids)` / `recipeHasTag(recipe, tag)` | membership tests |
| `daysSinceCooked(id)` / `varietyPenalty(id)` | from `AppState.cookHistory`; penalty only re-orders suggestions |

See DECISIONS D-055.
Meal-planner slots store **recipe ids** (not objects): `breakfast/lunch/dinner` hold one id or
`null`; `snacks` is an array of ids.

## Planned batch (D-076)
"Make N servings of this recipe this week." Deliberately separate from `weeklyPlan`, whose keys are
iterated as days by nutrition, planned-meal counts and Prep Mode; an "Unscheduled" pseudo-day
there would have been averaged in as an eighth day.

```js
{
  id,          // STRING 'pb_<timestamp>_<rand>'
  recipeId,    // STRING id of a recipe. Not rewritten if the recipe is deleted — the row then
               //   renders "Unknown recipe (deleted)" with a Remove button and is skipped by
               //   Shop and the Prep Brief.
  servings,    // whole servings 1..99, or null = not set. Defaults to recipe.baseServings.
  addedAt      // ISO string or null. Informational only; nothing orders by it.
}
```

`normalizePlannedBatches()` runs on every inbound path (`loadFromLocalStorage()`,
`loadFromFirestore()`, `restoreBackup()`, the realtime listener) and on every outbound one
(`saveToLocalStorage()`, `buildFirestorePayload()`, `snapshotData()`, `exportData()`). It drops
entries with no `recipeId` and de-duplicates by id. It never sets `updatedAt`.

**Merge rules.** Import and sign-in use `mergePlannedBatches()`: fill-only by id, the same
"never wipe a planned meal" rule as `mergeWeeklyPlan()`. The realtime listener and
`loadFromFirestore()` adopt the remote array only when the remote doc HAS the key: a doc
written by an app version that predates batches must not read as "the user cleared the plan".
A real clear arrives as `[]`.

**Lifecycle.** Planned → (Shop reads it) → prepped via `completePlannedBatchNow()`, which
creates a normal `cookedMeals` record through `_doMarkCooked()` and removes the batch. There is
no "prepared" state on the batch itself: once prepped, the Fridge record is the only truth.

**Stale save (D-110).** When `saveToFirestore()` finds a newer cloud copy, `mergeUntrackedLists()`
compares `plannedBatches`, `cookHistory`, `myStores` and `ingredientPrices` with the last cloud copy
this device saw: an addition on either side is kept, a removal on either side stays removed, and
where both sides changed the same value the copy being saved wins. A cook is the same cook when its
recipe and date match, unless one copy already holds two such entries; those are compared whole.

**Known limitation:** this covers the save path only. A newer realtime snapshot still replaces these
lists, so an edit that has not reached the cloud yet is lost there, and sign-in can restore a batch
or store removed elsewhere from this device's cache. `weeklyPlan` stays whole-field, local-wins.

## Cooked meal object
```js
{
  id,                  // 'cm_<timestamp>_<rand>'
  recipeId,            // string id of the source recipe, or null for manually added food
  source?,             // optional leftovers/takeout source for manual or conversational records
  name,
  cookedDate,          // 'YYYY-MM-DD' (LOCAL calendar date — daysLeftFrom() parses it as local midnight)
  storage,             // 'fridge' | 'freezer' — drives which shelf life applies
  fridgeLife,          // days, or null = unknown
  freezerLife,         // days, or null = unknown
  updatedAt?,          // ISO string — set by stampUpdated() on manual adds and edits.
                       // NOTE: _doMarkCooked() does NOT set it (pre-existing gap, see D-056).

  // ── Ready-food portions — OPTIONAL and additive (D-056) ──
  initialPortions,     // whole meal portions the batch started with, or null
  portionsRemaining,   // whole meal portions left, or null
                       // BOTH null = an untracked batch, which behaves exactly as it
                       // did before portions existed. Never grams, never per-person.

  // ── Protein identity — OPTIONAL and additive (D-072) ──
  proteinType?         // an EXPLICIT pin by the user: one of COOKED_PROTEIN_IDS, or
                       // 'none'. ABSENT is the normal state and means "no pin" — ask
                       // the recipe. Clearing the control DELETES the key rather than
                       // storing 'unknown', so there is exactly one representation of
                       // "we do not know". 'mixed' and 'unknown' are NEVER stored.
}
```

`normalizeCookedMeals()` runs at all six points `cookedMeals` is assigned from stored data
(localStorage load, backup restore, Firestore load, the live cloud listener, the import union,
the sign-in merge). It is idempotent and only repairs an incoherent pair — it never invents
portions for a batch that has none. Read portions through the helpers:

| Helper | Returns |
|---|---|
| `cookedMealTracksPortions(meal)` | whether this batch counts portions at all |
| `useCookedPortion(id)` | one-tap decrement; the last portion routes into `removeCookedMeal()` |
| `finishCookedMeal(id)` | finish now, via the same existing removal/tombstone path |
| `getReadyFoodSuggestions(limit)` | ranked ready food — expiring fridge, then fridge, then freezer. Excludes EXPIRED batches. |
| `readyFoodBucket(meal)` | 0 = fridge expiring soon, 1 = fridge, 2 = freezer |
| `readyFoodMetaLine(meal)` | "2 portions · fridge · use soon · 1d left" |
| `readyFoodBalanceHint(meal)` | "add veg + rice" from the source recipe's `mealBalance` (D-055), or '' |

## Cooked-meal protein identity (D-072)

What protein a cooked batch *is*. `getCookedMealProteinType()` is consumed by Meal Lego v1
(`getCompatibleFlavorsForCookedMeal()`, D-073); `flavorsForProteinType()` remains the unrendered
D-072 groundwork join.

**The one rule: a cooked meal's NAME is never read.** "Landers Lechon Manok" and "Chicken of the
Sea" are product names, not ingredient declarations. Identity comes from an explicit user choice or
from structured recipe ingredients, and from nowhere else.

**Precedence, highest first** — `getCookedMealProteinType(meal)`:

1. `meal.proteinType`, if it passes `isCookedProteinChoice()` (a primitive string in the vocabulary).
2. the batch's recipe, via `derivedCookedProteinType(meal)` → `recipeProteinType(recipe)`.
3. `'unknown'`.

There is no step 4. **Derived identity is never copied onto the batch** — same rule as
`readyFoodBalanceHint()` reading `recipe.mealBalance` live. Editing a recipe therefore changes what
its existing batches report, and deleting a recipe drops them to `unknown`; a user who wants a
batch frozen pins it, which is what precedence 1 is for.

Recipe derivation reads `baseIngredients` only, by **exact case-insensitive name** against the
curated `PROTEIN_FAMILY_BY_INGREDIENT` table — never a substring, prefix or alias, the same way
`ingredientShelfLife()` and `findIngredientPrice()` read `INGREDIENT_DB`. `recipeProteinType()`:

| Recipe | Result |
|---|---|
| no ingredient list at all | `'unknown'` (we know nothing — not "no protein") |
| any `category: 'Protein'` ingredient the table cannot name | `'unknown'` (read, not ignored) |
| zero protein ingredients | `'none'` (ingredients are known and meatless) |
| exactly one distinct family | that family |
| two or more distinct families | `'mixed'` |

Ingredient **category** is whitespace/case-normalised (`' Protein '` reads as `Protein`); ingredient
**names** are not — that would widen what counts as a protein.

| Helper | Returns |
|---|---|
| `getCookedMealProteinType(meal)` | the answer, full precedence — **consumed by Meal Lego v1 (D-073)** |
| `derivedCookedProteinType(meal)` | precedence step 2 alone, ignoring any pin (what clearing would leave) |
| `recipeProteinType(recipe)` | a recipe's identity from its ingredients |
| `proteinFamilyForIngredientName(name)` | exact-name lookup, or `null` |
| `isCookedProteinChoice(value)` | is this legal to STORE (primitive string, in vocabulary) |
| `setCookedProteinType(id, value)` | pin, correct, or clear; anything else is ignored outright |
| `cookedProteinAutoLabel(meal)` | the blank option's label: `'Auto · Chicken'`, `'Auto · Mixed'`, `'Auto · No protein'`, or `'Unknown'` |
| `flavorsForProteinType(type)` | D-072 groundwork join (exact `worksWith` only) — `[]` for `none` / `mixed` / `unknown` |
| `getCompatibleFlavorsForCookedMeal(meal)` | Meal Lego v1 (D-073): `{ protein, matchable, flavors: [{ flavor, specificity }] }`, ranked, ≤ 3, never mutates/persists. One-way fish supertype; `mixed`/`none`/`unknown` → `matchable: false` |

**Correcting and un-pinning.** The card control writes through `setCookedProteinType()`, which
mutates only `proteinType` on the existing record and saves through `saveData()` like every other
cooked-meal edit. Choosing the blank **Auto** option deletes the key, so a recipe-backed batch
returns to deriving instead of being frozen at a non-answer. A value that is neither a vocabulary id
nor `''` is rejected outright and must not clear a pin the user already made.

**Shared vocabulary.** `COOKED_PROTEIN_IDS` is a strict subset of `FLAVOR_PROTEINS` ids, and
`COOKED_PROTEIN_CHOICES` takes its labels from `FLAVOR_PROTEIN_BY_ID`, so a cooked batch's
`proteinType` and a flavor's `worksWith[]` speak the same ids and the Meal Lego join is a direct
lookup with no translation table to drift. `'vegetables'` and `'rice'` are deliberately excluded
from the cooked side: they are things a flavor goes *with*, not answers to "what protein is this?".
The reverse subset is not required, and `cookedProteinAutoLabel()` falls back to `'Unknown'` rather
than throwing or inventing a name if a derived family ever lacks a `FLAVOR_PROTEINS` label.

`'none'`, `'mixed'` and `'unknown'` are answers, not families: none of them joins to a flavor.
`'none'` is the only one a user may store.

## Flavor object (D-070)
Reusable finishing knowledge: how to make a protein you already cooked taste like a different meal.
Deliberately NOT a recipe (no servings, no nutrition, no cook time; never planned or shopped for)
and NOT a cooking hack (a hack is five prose fields).

```js
{
  id,                 // STRING, always prefixed 'flv-'. Never a bare number - see below.
  name,               // 'Soy-Calamansi'
  ingredients: [      // same row shape as recipe.baseIngredients, so INGREDIENT_DB lookups work
    { name, baseQuantity, unit, category }
  ],
  instructions,       // prose string, like recipe.instructions - not an array of steps
  activeTime,         // minutes, or null = 'not stated' (never 0 as a stand-in - D-055's rule)
  preparationStyle,   // 'make-fresh' | 'fridge-batch' | 'freezer-friendly', or null.
                      // A LABEL, not a state: 'freezer-friendly' means it freezes well,
                      // never that any is currently frozen.
  worksWith: [],      // slugs from FLAVOR_PROTEINS (chicken, pork, beef, fish, salmon, tuna,
                      // shrimp, egg, tofu, vegetables, rice). The first nine are also
                      // COOKED_PROTEIN_IDS — see "Cooked-meal protein identity" above.
  tags: [],           // slugs from FLAVOR_TAGS (= RECIPE_TAGS + spicy, sweet-savory, creamy,
                      // tangy, garlicky)
  updatedAt           // set ONLY by stampUpdated() on a real user edit - see below
}
```

**The `flv-` id prefix is part of the wire shape.** `normalizeFlavorId()` re-prefixes any inbound
id that lacks it, idempotently. It originally existed because `AppState.deletions` was a single FLAT
`id -> deletedAt` map shared by every key in `TOMBSTONE_KEYS`, so a bare numeric flavor id could be
matched by a tombstone written for a recipe, hack or pantry item sharing the number. **D-071 fixed
that for every collection** (see `deletions` below), so the prefix is now id hygiene and old-data
migration rather than the only thing protecting flavors.

## `AppState.deletions` — collection-keyed tombstones (D-071)

Deletions sync as tombstones so a union merge cannot resurrect a deleted record. Since D-071 the map
is **namespaced by collection**, one bucket per key in `TOMBSTONE_KEYS`:

```js
AppState.deletions = {
  recipes:           { "5": "2026-06-01T00:00:00.000Z" },
  pantry:            { "buy_17...": "..." },
  customIngredients: { ... },
  customHacks:       { ... },
  flavors:           { "flv-x": "..." },
  preparedFlavors:   { "pfl-x": "..." },
  cookedMeals:       { "cm_...": "..." },
  userIngredients:   { "ui_...": "..." }
}
```

The invariant: **a tombstone may affect records only inside the collection that created it.** Before
D-071 the map was flat (`{ [rawId]: deletedAtISO }`) and consulted against every collection, so
deleting recipe `5` also destroyed hack `5`, pantry item `5`, custom ingredient `5`, cooked meal `5`
and user ingredient `5` — seeded recipe ids `1-40` and default-hack ids `1-14` overlap completely.

Access goes through helpers, never a raw index: `normalizeDeletions()` (accepts a missing key, a
legacy flat map, or an already-namespaced map; idempotent), `ensureDeletions()`, `deletionBucket()`,
`writeTombstone(collection, id, when)`, `readTombstone()`, `clearTombstone()`, `tombstoneCount()`.
Every persistence path normalizes on the way in and out — `saveToLocalStorage()`,
`loadFromLocalStorage()`, `buildFirestorePayload()`, `loadFromFirestore()`, the `saveToFirestore()`
conflict retry, `setupRealtimeListeners()`, `snapshotData()`.

**Legacy migration is knowingly lossy.** Collection-exclusive prefixes migrate (`flv-` to `flavors`,
`cm_` to `cookedMeals`, `ui_` to `userIngredients`, `buy_`/`ib_`/`staple_` to `pantry`). Ambiguous
keys — bare numerics, timestamps, imported ids — are **dropped**, counted, and `console.warn`ed once.
There is no `_legacy` bucket and no global fallback. The accepted consequence: some historical
ambiguous deletes may resurrect from stale remote copies. See D-071.

**LWW is unchanged:** `applyTombstones()` removes an item only when the tombstone is newer than the
item's `updatedAt`; an item with no `updatedAt` loses. `purgeOldTombstones()` drops markers older
than 180 days, per bucket.

**`normalizeFlavor()` never sets `updatedAt`.** Stamping one during normalization would let a
normalize pass hand a flavor a fresh timestamp that beats its own tombstone under
`applyTombstones()`' LWW rule, resurrecting a deleted flavor on every device.

`normalizeFlavors()` runs at every point `flavors` is assigned from stored data:
`loadFromLocalStorage()`, `loadFromFirestore()`, `restoreBackup()`, `importData()`,
`setupRealtimeListeners()`, and after the `loadUserData()` sign-in union.

Explicitly NOT in v1, and each would create a recurring logging job: `prepared`,
`portionsRemaining`, `batchSize`, freezer quantity, expiry, thaw state, nutrition. **Those fields now
live on a separate collection** — see "Prepared flavor object (D-074)" below — never on the flavor
itself, so editing the recipe and editing the stock stay two different records with two different
`updatedAt` timestamps.

## Prepared flavor object (D-074)
Physical prepared-flavor stock: what has actually been batched and is currently on hand. Deliberately
a SEPARATE top-level collection from both the Flavor Library (knowledge) and `cookedMeals` (ready
protein) — see DECISIONS D-074 for why `flavor.preparedPortions` and a `cookedMeals` entry were both
rejected.

```js
{
  id,                 // STRING, always prefixed 'pfl-'. Collision-safe against flv-/cm_/ui_/
                      // buy_/ib_/staple_ — see legacyDeletionCollectionForId().
  flavorId,           // FK into AppState.flavors (a 'flv-' id). NOT resolved/rewritten by the
                      // normalizer — an id that stops resolving (its flavor was deleted) is an
                      // ORPHAN, not an error; see "Unknown flavor (deleted)" below.
  portionsInitial,    // whole units the batch started with. Never grams, never ml.
  portionsRemaining,  // whole units left. Never exceeds portionsInitial (normalizer raises
                      // initial rather than clamping remaining — same D-056 rule).
  storage,            // 'fridge' | 'freezer' — reuses cookedMeal.storage's vocabulary verbatim.
  preparedAt,         // 'YYYY-MM-DD' — the local date the batch was recorded. Always truthful:
                      // it is when the user tapped Save, never inferred.
  expiresAt,          // 'YYYY-MM-DD' or null. OPTIONAL, user-entered ONLY — never computed from
                      // any shelf-life table. The Flavor Library carries no shelf-life knowledge
                      // to infer from in the first place.
  updatedAt           // set ONLY by stampUpdated() on a real user action — same discipline as
                      // the Flavor object; normalizePreparedFlavor() never sets it.
}
```

**One active record per `flavorId` in v1.** `findPreparedFlavorByFlavorId()` is the lookup every
creation path uses; making a new batch of an already-stocked flavor REPLACES the existing record in
place (same `id`, fresh `preparedAt`/counts) rather than creating a second row. No lot/FIFO tracking.

**An orphan `flavorId` (its Flavor Library entry was deleted) is never cascade-deleted or repaired.**
`deleteFlavor()` does not touch `preparedFlavors` at all. The record survives and renders as "Unknown
flavor (deleted)" — physical food a person has does not disappear because a recipe card did. See
DECISIONS D-074.

`normalizePreparedFlavor()` / `normalizePreparedFlavors()` run at every point `preparedFlavors` is
assigned from stored data: `loadFromLocalStorage()`, `loadFromFirestore()`, `restoreBackup()`,
`importData()`, `setupRealtimeListeners()`, and after the `loadUserData()` sign-in union — the same
six points `normalizeCookedMeals()` runs at.

**Known, accepted limitation: concurrent decrement is not atomic.** `preparedFlavors` merges through
the same whole-object `unionById()` conflict path as every other synced list. Two devices decrementing
the same prepared-flavor record near-simultaneously can lose one decrement. This limitation was
inherited from the old cookedMeals behavior and explicitly accepted for v1 (D-074). TASK118 now
repairs cookedMeals separately using confirmed reads and canonical consumption facts (D-101);
it does not change preparedFlavors or introduce consumption facts for prepared flavors.

## Pantry item
```js
{
  id, name,
  quantity?,          // number — tracked for non-staples vs minStockQty
  unit?,
  purchaseDate? | expiryDate?, shelfLifeDays?,
  dateMode?,          // 'expiry' -> count down to the printed expiryDate;
                      //   anything else (incl. absent) -> purchaseDate + shelfLifeDays.
                      //   pantryDaysLeft() and pantryExpiryInfo() both branch on this.
  printedDateKind?,   // 'use-by' | 'best-before'. Applies in dateMode 'expiry'.
                      //   Absent defaults to use-by. Only set by the printed date selector.
  storage?,           // 'fridge' | 'freezer' | 'counter' (inferred INGREDIENT_DB → PANTRY_KNOWLEDGE → category)
  staple?,            // boolean — staple cycles: none → staple → running low; staples not deducted on cook
  stockLevel?,        // 'full' | 'ok' | 'low' | 'empty' — for staples
  suggestDismissed?,  // boolean — user dismissed the auto-grocery suggestion; skip re-add until restocked
  storageHistory (D-094, written by the chat bridge; the app keeps them through every save):
  fridgeDaysUsed?,    // integer — fridge days used before the current freezer or fridge stint; never lowered
  fridgeSince?,       // 'YYYY-MM-DD' — the day the current fridge stint began (a thaw)
  frozenOn?,          // 'YYYY-MM-DD' — the day the lot was last frozen
  thawMethod?,        // 'fridge' | 'cold-water' | 'microwave' — a quick thaw is usable on the thaw day only
  historyAt?,         // ISO — equals updatedAt when chat wrote the history last; otherwise the app changed
                      //   the lot since and chat asks before its next freeze or thaw
  historyPurchaseDate?, // 'YYYY-MM-DD' — the purchaseDate the history counts from; an earlier
                      //   purchaseDate counts the gap as fridge days until chat asks. Never moves later.
  keptOn?,            // 'YYYY-MM-DD' — set by Keep or Still good. Suppresses Expired and Check
                      //   attention for that calendar day. Date fields stay as entered. (D-088)
  updatedAt?,         // ISO — set by stampUpdated(); tombstone last-write-wins
}
```
`keptOn` also exists on **cooked meal** objects, with identical meaning.
`printedDateKind` travels with the pantry record through localStorage, Firestore, backup and
JSON import/export. Existing records retain their original shape on load.

### Merge rules for a purchase (D-057)
`stockPurchasedGroceryItem()` folds a checked-off grocery item into an existing
pantry record only when `findPantryByExactName()` matches AND `canMergePurchase()`
holds. A purchase stays a **separate record** when the existing one uses
`dateMode: 'expiry'` or is already expired — merging either would make old food
look fresh. On a merge, `purchaseDate` is deliberately **not** touched (the oldest
portion governs freshness), and `quantity` only sums when both sides are known —
otherwise it becomes `null` (unknown) rather than an invented number.

## Grocery item
```js
{
  id,               // Date.now() + Math.random()
  name,
  category,
  quantity,         // number or null
  unit,
  sources,          // string[] — e.g. ['Running low'], ['Monday lunch']
  checked,          // boolean
  custom,           // boolean — user-added or auto-added (not from weekly plan)
  fromStaple?,      // boolean — auto-added by checkAndReplenishLowStock / syncStapleToGrocery
  suggested?,       // boolean — true on auto-suggested items (fromStaple items only)
  suggestedReason?, // string — why it was suggested (e.g. 'low stock')
  userSet?,         // boolean — the user actually tapped this row. When true, `checked` is
                    //   authoritative; when absent, an untouched row still auto-ticks if the
                    //   item is already in the pantry (groceryItemChecked()). (D-057)
  stocked?,         // receipt of the inventory transfer, so unchecking undoes exactly what
                    //   checking did: { mode: 'created'|'merge'|'staple', pantryId,
                    //   prevQty?, prevLevel? }. (D-057)
}
```

## Firestore layout
- `users/{uid}` — main user-data doc (no inline photos). Carries the `version` concurrency field.
- `users/{uid}/photos/{recipeId}` — one doc per recipe photo (data URL).
- `users/{uid}/mcpRequests/{requestId}` — one record per applied chat (MCP) write, written only by
  the conversational bridge Worker (TASK-093, PROP-041 P1-3), never by the app. Created in the SAME
  `documents:commit` as the guarded `users/{uid}` update (create-only, `exists:false`), so it
  exists exactly when the write applied. Fields: `tool`, `argsHash` (SHA-256 of the canonical args
  without `requestId`/`expectedRevision`), `actor` (OAuth subject), `createdAt` and `expireAt`
  (timestamps, +30 days for logical undo expiry; this Spark release enables no TTL cleanup and
  retains request IDs/results for replay protection),
  `revisionBefore`, `revisionAfter`, `result` (the tool result, returned again with
  `replayed: true` on a retry), and `before` = `{ pantry: [...], cookedMeals: [...], deletions:
  { pantry?: { id: priorValue|null }, cookedMeals?: {...} } }` — full copies of the records the
  write changed or removed and the prior value of each tombstone entry it touched, and `added` =
  `{ pantry?, cookedMeals?, mealConsumptions?: [...] }` — full copies of records the write added
  (TASK-095 undo input), and `after` (TASK-095) = same shape as `before` — full copies of the
  records the write changed or added and the value it left in each touched tombstone entry
  (null = none), which undo compares with the live document. An `undo_request` record also has
  `undoes` (the requestId it undid); an undone record gains `undoneBy` (the undo's id), set in the
  undo's own commit under the record's `updateTime` precondition. A no-op change (already out /
  already full) stores a record with empty `before`/`added`/`after` and does not touch
  `users/{uid}`. A subcollection because the app saves `users/{uid}` with a full overwrite. Not read,
  synced or restored by the app; not part of `version`.
- `sharedRecipes` — public community feed (orphaned feature).
- `familyInvitations` — invitation records, `status: pending | accepted` (accept flow incomplete).

## localStorage keys
| Key | Holds |
|---|---|
| `mealPrepAppData` | full AppState snapshot (primary offline store) |
| `mealPrepBackup` | pre-destructive-action snapshot (Restore Backup / Import) |
| `colorScheme` | **unused** — light-only release; no longer read or written (theme script removed, D-013) |
| `mealPrepDisplayName` | display name |
| `mealPrepHelpSeen` | first-run flag — set on first load; gates Help modal auto-open (only opens if wizard already done) |
| `pantryOnboardingDone`, `mealPrepStartDone` | first-run flags — `pantryOnboardingDone` set by wizard skip or confirm; gates Kitchen Setup Wizard auto-open and Help modal auto-open |
| `mealPrepFoodAlerts` | `{ enabled, announced }` — food-expiry notification opt-in plus the per-record dedup ledger (`"<kind>:<id>" -> "expired" | "use-soon"`). **Device-local by design and never synced** — see D-058 |
| `mealPrepWeekTemplate` | saved weekly-plan template (device-local) |

## Hardcoded databases (in app.js; `INGREDIENT_DB` in shared/foodSafety.js)
| Object | ~Size | Entry shape / purpose |
|---|---|---|
| `sampleRecipes` | ~26 | Built-in Filipino recipes with `nutritionPerServing` (ids 1–26); seeded on first load |
| `INGREDIENT_DB` | ~175 | `{ name, unit, category, price, store, aliases, fridgeDays, freezerDays, trackExpiry, priceValue, minStockQty }` — autocomplete, pricing, storage inference. Defined in `shared/foodSafety.js` (`MealPrepFoodSafety.INGREDIENT_DB`, shared with the Worker); `app.js` binds the same array (TASK-091) |
| `LOCAL_NUTRITION_DB` | ~120 | `{ name, calories, protein, carbs, fat, fiber, sodium }` per 100g — offline nutrition |
| `PANTRY_KNOWLEDGE` | 22 | Storage guidance prose (location, lasts, store, spoilage, freshness) |
| `defaultCookingHacks` | 14 | Seeded hacks (ids 1-14) |
| `defaultFlavors` | 10 | Starter Flavor Library, ids `flv-*`; offered opt-in via `flavorStarterCandidates()`, never auto-seeded (D-070) |
| `defaultStorageData` | ~40 | Seeds `customIngredients` ONLY in the Firebase-unavailable fallback |

## Versioning
### Internal recovery snapshots (D-083)

`snapshotData()` / `mealPrepBackup.data` include all locally persisted domain fields, including
`cookHistory` and `prepModeSession`; cloud revision and last-save bookkeeping are excluded.
Older backups lacking those two fields restore them as `[]` and `null`. JSON export (1.7) carries `cookHistory` but not the transient
`prepModeSession`.
Local backups have no account ownership metadata. D-084 therefore restricts `restoreBackup()` to
an online signed-in account after its cloud read, with the same account checked at confirmation.
No pending-restore field or scalar merge precedence is added. Refused restore leaves local state
and backup untouched; failed cloud confirmation retains the backup and warns that later cloud
loads can replace locally restored history/session data. Imported text is escaped at rendering,
without sanitizing or changing persisted content, ids, export format, or ledger facts.
Import remains a duplicate-id/local-wins merge with fill-only planning. Backup restore replaces
mutable collections, but consumption facts and conflict evidence always use their canonical unions.

`prepareSnapshotChange()` validates provided structures and builds detached state. Explicitly
restored records keep their ids and historical fields, receive a fresh mutable `updatedAt`, and
clear only their own collection's tombstone. Current and backup deletion maps are otherwise
combined. Stale remote markers lose to the restored `updatedAt`; later real deletions still win
under the same LWW comparison used by cloud reads and transaction-conflict filtering.

`version` on the Firestore doc is incremented every save and used to detect concurrent edits.
It is **not** a schema-migration system — backward-compat is handled by `patchMissingNutrition()`
and defensive `|| []` / `|| {}` defaults on load.

The export payload carries its own `version` string: `1.1` predates the Flavor Library, `1.2`
adds `flavors`, `1.3` adds `preparedFlavors`, `1.4` adds `inventoryVerifiedAt` (D-075), `1.5` adds
`mealConsumptions`, `1.6` adds `plannedBatches` (D-076), `1.7` adds `cookHistory`. `importData()` accepts
all of them - an older file simply has no `flavors`/`preparedFlavors`/`inventoryVerifiedAt`/
`plannedBatches`/`cookHistory` key.
Import unions `cookHistory` by `recipeId` + `date` (the existing entry wins), newest-first. Existing
entries are never removed: imported ones only fill the room left under the 100 cap, newest first.
A record whose `recipeId`, `recipeName`, `date` or `servings` has a type the app never writes rejects
the whole file (this also applies to backup restore).
Unlike the list-type fields, an imported `inventoryVerifiedAt` only replaces the current one when it
is textually newer (never regresses an existing verification with an older file's value).
