# UX Consolidation — Mobile Audit, IA Proposal, Prototype

> Research and prototype only. Nothing here changes `app.js`, `index.html` or `style.css`.
> The production redesign needs owner approval, and the application feature scope is currently
> frozen (D-090), so any build would be a new, owner-approved proposal.

- **Prototype:** [`index.html`](index.html). One self-contained file with no network requests, generic
  in-memory sample data (reset on reload), light and dark mode.
- **Evidence:** screenshots in [`audit/`](audit/) (390×844 PNG), raw current-app measurements in
  [`audit-metrics.json`](audit-metrics.json), and the prototype self-test ([`selftest.js`](selftest.js))
  with its results in [`selftest-results.json`](selftest-results.json) (see §8).
- **Method:** `origin/main` @ `4ccc930`, served over local http and walked by a Playwright script
  (Chromium, 390×844, mobile and touch, service workers blocked, all off-origin requests aborted,
  so no sign-in). First run went through the app's own Kitchen Setup wizard ("Average household").
  The script then seeded generic data through app functions (`addPlannedBatch`, `toggleFavorite`,
  `addStarterFlavors`, `savePreparedFlavor`, `generateGroceryList`, `saveData`): 40 shipped sample
  recipes, 25 pantry items (one expired), 3 ready meals, 3 planned batches, 2 prepared sauces and a
  17-row list. "Screens" below means multiples of the 844px viewport height.

---

## 1. Top 10 findings

| # | Finding | Evidence |
|---|---|---|
| 1 | **Recipe cards are about 1.2 screens tall each.** A card is 1039px with 13 buttons and 49 text nodes. It shows two separate servings steppers, a 1/2/4/6/8 preset row, six nutrition tiles and the full ingredient list. With 40 recipes the Recipes tab is **54 screens** long and has 586 interactive elements. | `13-recipe-card.png`, `08b-tab-recipes-scrolled.png` |
| 2 | **No "I cooked this" outside a plan.** `markRecipeCooked()` is only reachable from By-day planner slots and the Prep tab. Tapping a recipe card opens the **edit** form (`handleRecipeCardClick` → `openEditRecipeModal`), not a view. "Cook something quick and log it" currently means planning it first. | `app.js` `handleRecipeCardClick`, `m-recipe-edit.png` |
| 3 | **Recipes and the Flavor Library are hidden on phones.** At 390px the primary nav shows Home · Plan · Shop · Prep · Fridge · More. Recipes is moved into More, alongside Nutrition, Price Book, Flavor Library, Cooking Hacks and Settings. That makes 11 destinations, and the cooking content sits two taps deep. | `14-more-menu.png`, metrics `navLabels` |
| 4 | **Plan and Prep are thin, overlapping tabs.** Plan is one screen (three batch rows plus a collapsed By-day grid) and Prep is one screen (the same three rows plus two buttons). Both list the same batches. Together with Shop and Fridge they make one meal-prep flow spread over four tabs, and Home's "This week's meal prep" card repeats it a fifth time. | `04-tab-planner.png`, `06-tab-prep.png`, `03-tab-dashboard.png` |
| 5 | **Fridge is 4.1 screens, with ingredient search 2.1 screens down.** The order is intro paragraph → "Inventory checked" → Stock health → Cooked & Stored → Prepared Flavors → Ingredients on hand. The add row (input plus Add, Browse, Bulk add, Select, then Qty, Unit, Printed date, date type) sits *above* the search box. | `07-tab-fridge.png`, `07b-…`, `20-fridge-pantry-list.png`; `outOfX.pantrySearchScreen = 2.11` |
| 6 | **Admin detail shows on everyday cards.** Every ready-food card shows a date picker, a fridge/freezer toggle and a protein `<select>` inline, plus "Set protein to see flavor ideas". Fridge opens with "Inventory not yet verified" and Stock health. Recipes opens with Import · Export (whole-app JSON backup) beside "Import Recipe". | `07-tab-fridge.png`, `08-tab-recipes.png` |
| 7 | **Shop lists what you already have before what you need.** In stock, 13 of 17 rows are pre-ticked and struck through, and they come first within each category. The same ingredient appears twice ("2 cups cooked White Rice" and "300 g White Rice", each flagged "also on your list"). The first row you need to buy is about half a screen down, and the list is 2 screens long for 4 purchases. | `05-tab-grocery.png`, `05b-…` |
| 8 | **"We're out of X" has no direct path.** It takes Fridge → scroll about 2 screens → search → open the item → change the staple level or delete → then Shop → Add Item → type. Roughly 7 taps across 2 tabs, with nothing linking "out" to "buy". | `20-fridge-pantry-list.png`, `05-tab-grocery.png` |
| 9 | **Prepared sauces live in two places and prepped ingredients in none.** Prepared Flavors render in both the Flavor Library (under More) and Fridge. Prepped ingredients (cooked rice, frozen minced garlic) have no UI; they are only planned as bridge-side lots (PROP-041 Phase 2, D-092). | `11-tab-flavors.png`, `07b-…`; `planning/PROP-041-PLAN.md` |
| 10 | **Header actions clip, and the alert banner adds a second persistent bar.** On Recipes the `Add New Recipe` button is cut off at the right edge, because the header row overflows inside its container even though the page does not scroll sideways. The freshness banner ("1 expiring soon · View") sits above every tab and duplicates Home's attention card and the Fridge badge. | `08-tab-recipes.png`, every `0x-tab-*.png` |

Other observations:

- The first run opens the Kitchen Setup sheet over a dashboard that says "Nothing yet / Empty" four times (`01-first-run.png`). That is fine, but the dashboard behind it teaches nothing.
- Price Book is 44 screens with 826 interactive elements (`10-tab-ingredients.png`), and it overlaps Shop's own "Price List" sub-tab.
- Nutrition is 10 screens, mostly a second copy of the recipe list (`09-tab-nutrition.png`).
- Cooking Hacks is 4.4 screens of static tips (`12-tab-hacks.png`).
- The recipe details modal is 4 screens, and the edit form is 4.3 screens with 56 fields (`m-recipe-details.png`, `m-recipe-edit.png`).
- The Batch Picker has 121 buttons and the Ingredient Browser has 213 (`m-batch-picker.png`, `m-ingredient-browser.png`).
- Positives worth keeping: "Ready to eat" already sits high on Home (first **Used 1** at 0.59 screens), "No plan? Fill the gaps" works, and there is no horizontal page scroll at 360px on any tab.

## 2. Everyday jobs: current app vs prototype

Taps exclude typing. "Before" is measured or traced on `origin/main`. "After" is the prototype
self-test (Playwright clicks by visible label, as a first-time user). All 73 jobs pass at 390×844 and
360×780 in light and dark, with zero console errors, network requests or horizontal overflow. See §8
for the full results and §§9–10 for the data-semantics review.

| Job | Current app (before) | Prototype (after) |
|---|---|---|
| What can I eat now | Home → **Used 1** (1 tap; first button 0.59 screens down, under the meal-prep flow card and banner) | Home → **Eat 1** (**1 tap**; first card, about 0.25 screens) |
| Cook something quick | More → Recipes → scroll about 1 screen → Lowest effort → scroll 1.2-screen cards → no cook action. Logging it needs Plan → + Add meals → pick → close → Prep → Prepped → Fridge → confirm (**about 10 taps, 3+ screens**) | Cook (opens on Quick cook, can-make-now first) → recipe → **I cooked this** → Save (**4 taps, no scroll**). The sheet shows what it will take out of the kitchen, `markRecipeCooked()`-style: "Canned tuna: use 1 can · 1 can left". Staples are never deducted, and an untracked amount is never removed unless you tick it (§9) |
| Plan a meal-prep batch | Plan → + Add meals → pick → close (4), then Prep tab → **Prepped → Fridge** per batch (+2 each, 3 tabs total) | Home's **Meal prep** card → + Add → pick → Done (**4**; 5 if you start from the Cook tab). The picker lists every recipe, with optional search, a **Low effort only** chip and **View** on each row (D-078). Then Start prep day → **Done: N portions to Kitchen** → **Prepped — add to Kitchen** (+3). Done asks once, like the app's `completePlannedBatch()` confirm, and shows the same take-out list as *I cooked this* ("Mung beans: use 250 g · 250 g left"); confirming deducts the ingredients and adds the portions to Ready food, with Undo. All on one screen, with a 1-2-3-4 progress strip, a live "N of M steps done" count and a "N to buy → Open Shop" link |
| I just shopped | Shop → scroll past struck-through in-stock rows → tick each (1 + n). Unlisted purchases: Fridge → scroll 1.9 screens → Bulk add → type → Add (4) | Shop → tick each (**1 + n**; only items to buy are shown, with amounts and Price book costs). Unlisted: **Bought something else?**, which sits right under the add box at the top of Shop → type → Add to Kitchen (**3**). A tick can be undone from the toast, or later from the collapsed **Bought today** section, which reverses exactly what the tick did (D-057 receipt) |
| We're out of X | Fridge → scroll → search → open → level/delete → Shop → Add Item → type → save (**about 7**, 2 tabs) | Kitchen (or Home) → **We're out of…** → type → tap item (**3**). Results rank whole-word matches first, then starts-with, then contains, so "egg" lists **Eggs** before Eggplant. It is marked out and added to Shop in one step (checkbox on by default), with Undo |
| Make a sauce / prep-ahead | More → Flavor Library → scroll → I made this → save (**4**). Prepped ingredients are **not possible** | Cook → Sauces & prep → **Made it** → Save to Kitchen (**4** for a listed item without a raw input to pick). **Prep-aheads ↓** jumps to the examples. Minced garlic and chopped onions go to **Prepped** as pantry lots. Cooked rice and boiled eggs go to **Ready** (D-094). Rice uses cups and **Eat some**. Eggs use portions and **Eat 1**. Marinated chicken inherits its source lot's bought date. The sheet for a replacement says what will be replaced. Sauces retain the optional user-entered use-by and replace-in-place behavior (D-074). |
| Find a flavor | More → Flavor Library → search/filter (**3**) | Cook → type in the one search box, which searches recipes, sauces and ingredients (**1 + typing**), or tap a sauce chip on a ready-food row or recipe ("Goes well with") |
| Shop without a plan | Shop → open "No plan? Fill the gaps" → tap a chip (**3**) | Shop → tap a chip (**2**; quick picks open automatically while the list is short, and no item appears in two roles). "Running low: Vinegar, Oats → Add" is a one-tap restock |
| Add / edit / delete a flavor | More → Flavor Library → Add flavor → fill → Save (**4**) | Cook → Sauces & prep → **+ Add your own flavor** → fill → Save flavor (**4**). Edit and Delete sit in each flavor's sheet. Delete asks first, then gives Undo |
| Show my favorites | Home → scroll to ❤️ My Favorites (about 1 screen), or Recipes → ♥ Favorites checkbox | Cook → **♥ Favorites** (**2**). The chip shows a live count and combines with the method chips and Filters. A hearted recipe is never silently missing: in Quick cook the list says "1 more favorite over 30 min: Chicken Adobo" with **Show all 4 favorites** |
| Find rice-cooker / oven / low-effort recipes | More → Recipes → scroll to the quick-filter row → tap (**3**) | Cook → Quick cook or All recipes → tap the method chip (**2**). The chips are always visible (D-060; see §3). Switching mode resets the chip to All, so a chip picked in one mode never silently narrows another |

## 3. Information architecture

### Current → proposed map

| Current tab / section | Goes to |
|---|---|
| Home: greeting, Ready to eat | **Home** · Ready to eat (first card) |
| Home: meal-prep flow card (Plan/Shop/Prep/Fridge) | **Home** · "Meal prep" mode card with a one-line status. The full flow lives in **Cook › Meal prep** |
| Home: What needs attention? | **Home** · "Needs attention" (first 3) and **Kitchen › Review** (all). **Expired** offers **Keep** / **Remove**. **Check** offers **Still good** / **Toss**. **Use soon** offers **Cook** where a pantry lot matches a recipe. Ready food offers **Eat 1**, **Eat some**, or **Used it up** based on its amount and unit. Keep and Still good hide the row for today and leave its date intact (D-057, D-088). Keep never makes expired food usable. Still good on a Check lot clears the recipe's "Check X first" note for today. Prepared-raw lots follow pantry attention rules (D-094). The scan covers pantry and ready food. |
| Home: Record leftovers/takeout | **Home** quick action, plus **Kitchen** › Ready |
| Home: My Favorites (`#home-favorites`) | Hearts on every recipe row, plus a **♥ Favorites** chip in **Cook** (Quick cook and All recipes). It shows only hearted recipes, with a count, and is ANDed with the method chip and Filters. Recipes' `#favorites-filter` checkbox maps to the same chip |
| Home: Need ideas? (What should we eat / cook / can I do) | **Home** · "Or make something" (Instant / Quick / Meal prep, plus "You can make right now") |
| Need ideas: **Something different** (`getCookSuggestions()` / D-055, D-059) | **Home** · "Or make something" › **Something different**: one recipe not in your recent cook history, can-make-now first. Shown only when there is a cook history to differ from, same rule as today |
| Home: Cook History (`#dash-history`) | **Settings › Cook history**, a working list of the last 10 cooks (tap one to open the recipe). Each recipe sheet also shows "Last cooked N days ago". *I cooked this* and prep-day *Done* both add to it, and Undo removes the entry |
| Home: Getting Started card (2-step onboarding) | **Home**, first run only, above Ready to eat. Unchanged: two steps (set up kitchen, then add a recipe or batch) and auto-dismiss. The prototype's sample kitchen is past first run, so the card is not drawn |
| Plan: This week's batches, Batch Picker (`openBatchPickerModal()`, D-078) | **Cook › Meal prep**. The **+ Add** picker keeps D-078: every recipe with no query, keep-well first, an optional search box (name or ingredient), an optional **Low effort only** chip (off by default) and **View** on each row, which opens the recipe sheet with a "‹ Back to the list" button |
| Plan: By day grid, Save/Load week, Clear week | **Cook › Meal prep › More planning tools** (collapsed, kept intact) |
| Prep: Prepped → Fridge, Prep checklist | **Cook › Meal prep › Start prep day** (one checklist, done per batch) |
| Prep: Copy AI Prep Brief | **Cook › Meal prep › More planning tools** |
| Fridge: Cooked & Stored | **Kitchen › Ready** (cooked dishes, leftovers and cooked prep-aheads) |
| Fridge: Prepared Flavors | **Kitchen › Prepped** (prepared sauces next to prepared-raw pantry lots) |
| Fridge: Ingredients on hand, add row, Bulk add, Browse | **Kitchen › Ingredients** + "+ Add" sheet (one textarea, optional qty/date) |
| Fridge: Inventory checked, Stock health, Select | **Kitchen ⋯** menu (and Settings › Stock health) |
| Fridge: bulk **Remove expired (N)** | **Kitchen ⋯ › Remove expired (N)** lists the pantry and ready food records before removal (D-088). Undo restores those records. Safety-expired lots require individual removal (D-089). See §10, R1. |
| Fridge: Bulk add + voice (`startVoiceInput()`) | **Kitchen › + Add** and **Shop › Bought something else?** use the same one-item-per-line box, with a **Say it instead** button that fills it (stub for the existing Web Speech path, Chrome/Edge only) |
| Fridge: freshness banner / badge | **Kitchen** tab badge + one "N to check · N use soon → Review" bar inside Kitchen. No global banner |
| Recipes: list, search | **Cook** (Instant / Quick cook / All recipes + global search) |
| Recipes: cooking-method quick filters (`#recipe-quick-filters`, D-060) | **Cook › Quick cook** and **Cook › All recipes**: an always-visible, wrapping **Cooking method** chip row: All · Lowest effort · Rice cooker · Oven · Air Fryer · Instant Pot · No-cook · Pan, plus the Batch-friendly refinement. D-060 is kept as is. A primary method chip **never hides**: at zero it renders dashed with its count (for example "Rice cooker 0" in Quick cook), and tapping it shows "No rice cooker recipes under 30 min yet — open a recipe, tick Rice cooker under Cooking method, and it will show up here". Only refinements (Batch-friendly, Rice + steamer) hide when empty. One chip at a time; tapping the active chip clears it |
| Recipes: category, prep-time and favorites filters (`#category-filter`, `#preptime-filter`, `#favorites-filter`) | **Cook › Filters** sheet (Category: Breakfast / Main dish / Snack / Dessert; Prep time: under 15 / 30 / 45 min, under 1 hour, 1 hour+, the same buckets as today), with live counts and a "Show N recipes" button. Active filters show as removable chips next to Filters. Favorites is the ♥ chip, not part of the sheet |
| Nutrition: Find Recipes by Nutrition (`#nutrition-filter-type`) | The same **Cook › Filters** sheet, Nutrition group: High protein (>25 g), Low carb (<15 g), Low calorie (<300), High fiber (>5 g). It is ANDed with the other filters instead of being a separate list on another tab |
| Recipes: serving scaler (`adjustDetailServings()` / `buildDetailIngList()`) | **Recipe sheet › Ingredients**: a Servings stepper that rescales amounts in place (1 kg → 1¼ kg; "to taste" left alone) with an "As written / Scaled from N" note. *I cooked this* pre-fills leftovers from the scaled servings |
| Recipes: Sample badge (`isSampleRecipe()`) | A **Sample** chip on rows in **Cook › All recipes** and in the recipe sheet's facts. Quick cook stays uncluttered |
| Recipes: opt-in starter pack (`#starter-pack-prompt`, D-063) | **Cook › All recipes**, a compact "Low-effort starter recipes → Add starter recipes" card below the list (stub). Same rules as today: adds only absent ids and never re-adds deleted ones |
| Recipes: Add / Import recipe / CSV | **Cook › All recipes** footer |
| Recipes: Import / Export (JSON backup) | **Settings › Backup & restore** |
| Recipes: "Based on what's in your kitchen" strip | Folded into every recipe row ("✓ Have everything" / "Need 1: …"), sorted can-make-first. The counts use D-086 matching (see §5 risk 7) |
| Recipes: metadata strip balance line ("Protein ✓ · Veg ✓ · Carb ✓", `renderRecipeMetaStrip()`) | **Recipe sheet**, directly under the facts chips: "Protein ✓ · Veg ✓ · Carb —" |
| Shop: list, Add item, check-off → inventory | **Shop** (to-buy only; ticking moves it to Kitchen, with Undo). Each row shows its amount (recipe lines scaled by batch servings and summed when units agree) and its cost when the Price book has the item; the header gives the total for priced items |
| Shop: untick a checked item (`unstockPurchasedGroceryItem()`, D-057) | **Shop › Bought today (N)**, collapsed. Each ticked row stays there with its receipt ("New in Kitchen", "Vinegar set to Full (was Low)", "Added to your Eggs"). **Untick** reverses exactly that receipt and puts the row back on the list, long after the toast has gone |
| Shop: in-stock rows | **Shop** · collapsed "Already in your kitchen (N)" |
| Shop: **Not anymore?** (`openNotInKitchenDialog()` / `correctKitchenStock()`) | **Shop › Already in your kitchen**, a **Not anymore?** button on each row, working. The row shows which kitchen record matched. The confirm sheet names that one record, and *It's gone · add to list* corrects only it (staple → out, otherwise removed) and adds the item to the list, with Undo |
| Shop: No plan? Fill the gaps | **Shop** · "No plan? Quick picks" (role-based, always reachable) |
| Shop: Print / Copy / Clear / Price List | **Shop ⋯** menu |
| More › Recipes | **Cook** (primary tab) |
| More › Flavor Library | **Cook › Sauces & prep** (knowledge) + **Kitchen › Prepped** (stock) + "try with" chips on ready food |
| Flavor Library: add your own flavor | **Cook › Sauces & prep › Flavor Library › + Add your own flavor** (card header), working. The form has name (required, with an inline error), how it's made, hands-on minutes, goes-with chips, ingredients and steps. Saved flavors get a "Yours" chip |
| Flavor Library: edit / delete | **Flavor sheet › Edit / Delete**, working. Edit reuses the same form. Delete asks first, says any stock in Kitchen › Prepped stays, and the toast's Undo brings the flavor back |
| Flavor Library: search, preparation-style filter, protein filter (`getFilteredFlavors()`) | The global **Cook search** covers flavors. In the Flavor Library card, **How it's made** (Any · Make fresh · Fridge batch · Freezer-friendly) and **Goes with** (Any · Chicken · Pork · Fish · Tofu · Egg) chip rows are ANDed, sorted by name, with a "Clear filters" empty state |
| Flavor Library: opt-in starter flavors (`flavorStarterCandidates()` / `addStarterFlavors()`) | **Cook › Sauces & prep**, a "Starter flavors" card above the library, working: "N starter flavors you don't have yet: … → Add them / Not now". It follows D-063: a flavor already present is skipped, and a deleted starter is never offered again. The card retires itself when nothing is eligible |
| More › Nutrition | **Settings › Nutrition**, plus per-recipe facts in the recipe sheet |
| More › Price Book | **Settings › Price book** and **Shop ⋯ › Prices** |
| More › Cooking Hacks | **Settings › Cooking tips** (later: contextual tips in Meal prep) |
| More › Settings (account, sync, alerts, backup, clear all) | **⚙ in the header**, everywhere. Sync status shows only inside Settings (or as a header dot on error). **Clear all data** is the last real row in Settings, in red, with its existing double confirmation (stub) |
| Help modal, Kitchen Setup wizard | Unchanged; Help sits in Settings |

### Challenge: four tabs, three, or five?

- **Three tabs (Home+Kitchen merged as "Eat", Cook, Shop):** rejected. The Fridge content alone is
  4.1 screens today. Merging it into Home recreates the long, mixed scroll this audit is trying to
  fix, and "I just shopped" / "we're out of X" need a stable place to manage stock that is not a
  feed.
- **Five tabs (keep Plan separate):** rejected. Plan and Prep are each one screen of the same batch
  rows (finding 4), and the owner wants planning to be **optional**. A primary tab called "Plan"
  says the opposite. Meal prep is one of three ways to cook, so it belongs beside the other two.
- **Recommendation: keep the four destinations — Home · Cook · Kitchen · Shop — with five changes
  to the proposal:**
  1. **Bottom tab bar** (thumb reach, always visible) instead of a top row. Settings, sync, backups
     and data tools move to a **⚙ header button**, which removes the More menu entirely.
  2. **Cook has five modes in one control:** Instant · Quick cook · Meal prep · Sauces & prep · All
     recipes. A **single search** spans recipes, sauces and prep-aheads. It opens on *Quick cook*,
     the most common fresh-cooking job. Instant also covers "heat & eat" ready food.
  3. **Flavor Library is split by purpose, not duplicated.** Knowledge (how to make it, what it goes
     with) lives in Cook. Physical stock (portions on hand) lives in Kitchen › Prepped. The two are
     joined by "In kitchen: N" chips and "try with …" hints on ready food.
  4. **Prep-aheads follow the preparation state** (D-094). From Cook › Sauces & prep › *Made it*,
     prepared-raw ingredients become pantry lots in Kitchen › Prepped next to sauces. Cooked
     prep-aheads go to Kitchen › Ready and can be eaten by the portion.
  5. **Home is a decision page, not a dashboard.** It has three blocks (Ready to eat → Or make
     something → Needs attention) and three quick actions (We're out of… · I just shopped · Leftovers). The
     meal-prep flow card, Favorites, Need ideas and Cook History move off it (to Cook › Meal prep, the
     Cook ♥ Favorites chip, can-make-now sorting and Settings › Cook history).

### Recipe cards: key facts first

A recipe row is 86–109px (average 88px at 390px wide, vs 1039px): initial, name, *time · effort · equipment*, one status chip
("✓ Have everything" / "Need 1: pechay") and a heart. Tapping opens a **sheet** with these facts:
time, hands-on time, effort, equipment, serves, keeps well, what you have or need, plus *Add them to
Shop*. Sticky actions are **I cooked this** and **Add to meal prep**. Ingredients are open by
default. Steps, nutrition/cost/storage, pairings and edit/delete are each one tap away. Viewing is
never editing.

## 4. What moves where (summary)

- **Removed from primary navigation:** Plan, Prep, Fridge, Recipes, More (Nutrition, Price Book,
  Flavor Library, Cooking Hacks).
- **Added:** Cook, Kitchen, the ⚙ header button and bottom navigation.
- **Merged:** Plan + Prep + the Home flow card → Cook › Meal prep. "Based on your kitchen" strip +
  quick filters + Need ideas → can-make-now sorting in Cook and Home. Freshness banner + attention
  card → Kitchen badge + Review bar + Home "Needs attention". Prepared Flavors (two places) → Kitchen ›
  Prepped.
- **Prep-aheads:** *Made it* uses the item's existing preparation state or asks when it is unknown.
  Prepared-raw lots count as pantry stock and get the same attention signals. Cooked prep-aheads have
  a Ready amount in their own unit, a date signal and a matching eat action. A prepared-raw protein
  retains its raw input's bought date (D-094).
- **Demoted behind one tap:** By-day grid, week templates, AI Prep Brief, Stock health,
  Inventory-checked stamp, select mode, ingredient browser, print/copy/clear, prices, JSON
  import/export, nutrition, price book, tips, cook history.
- **New interactions (all reuse existing data):** "We're out of…" (out + add to Shop in one write),
  "I cooked this" from any recipe, "Bought something else?", prep-ahead *Made it*, and Undo on every
  destructive or stock-moving action. Each toast's Undo reverses only that action's own writes; see §8.

## 5. Risks

Kitchen Add and **Bought something else?** use the same `confirmBulkAdd()` rules from
`origin/main:app.js` (`f8fe25ad`). `parseKitchenAddLines()` uses the app's calendar and trailing-date
helpers and passes each parsed line to the save phase in input order. `saveBulkAddLine()` uses the
app's catalog alias lookup, category and storage defaults, positive quantity and unit defaults,
case-insensitive exact-name lookup, first compatible target, and added, merged and skipped outcomes.
`buildBulkAddSummary()` and the correction notes use the app's wording. The catalog projection
carries `unit` and `isStaple` for all 164 app entries alongside the previously copied stock fields.

The prototype adapts the save path in these places.

- The sheet receives shared storage and expiry in **Storage and shared use-by**. The parser returns
  data and the save phase handles each line within `commit()`. The template uses the app's four
  outcome counts, displays notes inline for attention cases, and keeps the prototype's Undo toast
  for successful writes in mixed submissions.
- `kitchenRecord()` creates the row with a prototype ID and maps storage to Pantry, Fridge or
  Freezer, maps quantity and unit to `amt` and `unit`, and represents `dateMode: 'expiry'` with
  `printed` and `useBy`. `localISO()` supplies the bought day. The row carries the app's category
  and shelf-life days and the factory projects those days into `estimatedBy` for raw purchases.
  Initial staple levels use the prototype's Out display for the app's unset level. Inferred
  staples are materialized for the prototype's stock controls.
- `canMergeBulkPurchaseInto()` uses the app's printed-date, unit, storage and expired-estimate gates.
  For seed or older prototype lots the estimate can be stored directly, or reconstructed from
  the bought day and category. Ready purchases use `portions`, `portionUnit` and `cookedDate`.
  Candidate Ready lots are restricted to purchases that carry Bulk Add's shelf-life metadata.
- `applyBulkPurchase()` updates quantity, unit, or the staple level in place and stamps `updatedAt`
  through `set()` so Undo can restore the fields and preserve the original purchase date and ID.
  The prototype represents a restocked staple as Full. `commit()` derives Shop and renders from
  the in-memory state. The prototype's matching Shop-row cleanup runs for successful purchases.
  Automatic restock rows follow aggregate stock across matching lots (§10, re-review 11). The prototype
  has no `suggestDismissed` flag or app grocery receipts to update for this path.

1. **Scope freeze and approval.** D-090 freezes application feature scope. This needs a new owner-approved proposal (PROP) before any task is written.
2. **Data integrity (red zone).** "We're out of…", "I cooked this", prepped ingredients and Undo all touch `pantry` / `cookedMeals` / `preparedFlavors` and the tombstone machinery. They must reuse `correctKitchenStock()`, `markRecipeCooked()`/`_doMarkCooked()`, `savePreparedFlavor()` and `saveData()`, never new write paths. Undo must restore through the same paths, or deletions can resurrect. These tasks land `approved` (held), not auto-merged.
3. **Prepared-ingredient model.** D-094 item 6 places prepared-raw food in pantry lots with `prepared: true` and cooked food in `cookedMeals`. Prepared sauces use `preparedFlavors` (D-074). TASK-100 is the production preparation-state work and TASK-103 defines the shared thaw and storage-history rule.
4. **Muscle memory and deep links.** `showTab('fridge'|'planner'|'prep'|'recipes')`, the notification click (`show-attention` → `openAttentionView()`), and tests that select `.tab-btn[data-tab=…]` all assume today's ids. Keep the `data-tab` ids as internal section ids and remap the nav only, so existing specs and the service-worker route keep working.
5. **Dark mode.** The released app is deliberately **light-only** (`color-scheme: light`; ROADMAP "Do Not Work On" lists a manual toggle). The prototype honours `prefers-color-scheme` as asked. Shipping that is a separate product decision, and Hard Rule 7 (single `:root`) still applies.
6. **Discoverability of demoted tools.** People who use Nutrition, the Price Book or the By-day grid daily lose one tap. Mitigation: Settings rows plus contextual links (recipe sheet → nutrition, Shop ⋯ → prices, Meal prep → By day).
7. **Matching quality.** "✓ Have everything" is only as good as ingredient matching. The prototype no longer approximates it: `ingredientNamesMatch()` and the helpers it needs (`normalizeIngredientName()`, `ingredientNameSegments()`, `ingredientAlternatives()`, `ingredientMatchWords()`, `hasIngredientIdentityModifier()`, `INGREDIENT_IDENTITY_MODIFIERS`, `WATER_INGREDIENT_LINE`, `QUANTITY_INGREDIENT_NOTE`) are **copied verbatim from `app.js` on `origin/main`**, and recipe lines are matched the way Cook Now does it (`ingredientAlternatives(line).some(n => ingredientNamesMatch(n, lot))`). The only difference is the alias table: the app builds `INGREDIENT_AVAILABILITY_ALIASES` from `INGREDIENT_DB`; the prototype leaves the recipe matcher's table **empty**, and an alias-only match the app makes would be missed here. Pairs re-run against the port (self-test job 24): "Garlic cloves"/"Garlic" **true**, "Onion, chopped"/"Onion" **true**, "Bay leaves"/"Bay leaf" **true**, "Rice"/"Sticky rice" **false** (identity modifier), "Eggs"/"Egg noodles" false, "Rice"/"Rice vinegar" false, and "Soy-Calamansi sauce"/"Soy sauce" **true**, which is an app finding (§10). Availability follows `pantryLotAvailable()`: an Out staple, a lot with amount ≤ 0, or an **expired** lot is not stock (Keep does not change that), an estimate that has passed (Check) still counts, and an untracked amount counts as "have some". The cooked-rice tub is checked first by exact name, but with the app's rice-family rule a "Cooked rice" line is also satisfied by raw Rice when there is no tub. **Food-safety source.** The prototype adapts `pantryFridgeSafety()` with an injected clock, a storage lookup hook, and strict calendar-day validation. The clock and storage hooks come from TASK-091's `shared/foodSafety.js` (`116a3a9`). `stockIngredientEntry()`, `stockFoodClass()`, and `stockCalendarDay()` come from `origin/main:app.js`. The port carries the safety-related fields from main's ingredient catalog. The adapter supplies the display category or an explicit protein category for freeform names recognized by those same rules. Prepared raw stock inherits its source's class and fridge limit. Production must keep these read paths on the real functions. The write path (`findPantryMatch()` in `deductIngredientsForRecipe()`) is still substring-based and is the deferred red-zone task D-086 records; the prototype's "I cooked this" assumes that alignment has happened.
8. **Size of `app.js`.** Navigation is woven through about 17k lines of imperative `render*()`. A big-bang change is high risk, hence the phased plan below.

## 6. Phased production plan (smallest first)

Each phase is independently shippable and reversible, and follows D-001 (no framework or build step).

| Phase | Change | Risk / gate |
|---|---|---|
| **0 — Smallest first step** | **Recipe view-not-edit + compact card.** Recipe card tap opens the read-only `openRecipeDetailsModal()` (already exists) instead of the editor. The grid card collapses to name · time · effort · equipment · have/need chip · heart, with steppers, nutrition and ingredients moving into the details view. No data change and no nav change. Fixes findings 1–2 for the 54-screen list on its own. | Low · UI only · `done` |
| 1 | **Add "I cooked this" to the recipe details view**, reusing `markRecipeCooked()` unchanged. Enables quick cook without a plan. | Medium · touches the cook path but reuses it · `approved` |
| 2 | **Settings to the header (⚙), JSON Import/Export out of Recipes, freshness banner folded into the Fridge badge + Home attention card.** | Low · `done` |
| 3 | **Shop: to-buy first, in-stock rows collapsed, ⋯ menu for print/copy/clear/prices, quick picks inline when the list is short.** Reuses `groceryItemChecked()` and the existing check-off. | Low–Medium · `done` |
| 4 | **"We're out of…" sheet** in Fridge/Home over `correctKitchenStock()` + the existing add-to-grocery path. | High (stock + tombstones) · solo · `approved` |
| 5 | **Navigation: bottom bar Home · Cook · Kitchen · Shop.** Cook hosts Recipes + Plan/Prep (as Meal prep) + Flavor Library sections. Kitchen = Fridge reordered (Ready · Prepped · Ingredients, search first, admin in ⋯). Internal `data-tab` ids are kept, More is removed, and Nutrition, Price Book and Hacks move to Settings. | Medium · large UI diff, split per tab · Playwright nav specs updated |
| 6 | **Prepared ingredients in Kitchen › Prepped and Cook › Sauces & prep**, after PROP-041 Phase 2 lands its lot model (TASK-099/100). | High · data model · `approved` |
| 7 | **Undo** for eat / toss / out / bought, implemented as inverse operations through existing functions (the check-off already has an exact inverse via the `stocked` receipt). | High · `approved` |

## 7. Screenshot index

**Current app** (`audit/`): `01-first-run`, `02-kitchen-setup-review`, `03-tab-dashboard`(+`b`),
`04-tab-planner`, `05-tab-grocery`(+`b`), `06-tab-prep`, `07-tab-fridge`(+`b`), `08-tab-recipes`(+`b`),
`09-tab-nutrition`, `10-tab-ingredients`, `11-tab-flavors`, `12-tab-hacks`, `13-recipe-card`,
`14-more-menu`, `20-fridge-pantry-list`, `21-shop-no-plan-open`. Modals: `m-recipe-details`,
`m-recipe-edit`, `m-add-recipe`, `m-batch-picker`, `m-prep-mode`, `m-manual-cooked`, `m-bulk-add`,
`m-settings`, `m-help`, `m-ingredient-browser`.

**Prototype** (`audit/`, regenerated by `selftest.js`): `proto-01-home`, `proto-02-cook-quick`
(method chips + Favorites), `proto-03-recipe-sheet`, `proto-04-meal-prep`, `proto-05-prep-day`,
`proto-06-shop`, `proto-07-kitchen` (Prepped), `proto-08-out-of` ("egg" → Eggs first),
`proto-09-flavors` (starter prompt, + Add your own flavor, style filter), `proto-10-search`,
`proto-11-settings`, `proto-12-home-360-light`, `proto-12-home-360-dark`, `proto-13-kitchen-dark`,
`proto-15-flavor-editor`, `proto-16-favorites` (with the "1 more favorite over 30 min" note),
`proto-17-method-empty` (D-060 empty chip), `proto-18-filters`, `proto-19-cooked-deduct` (what
"I cooked this" takes out), `proto-20-picker` (search + Low effort), `proto-21-bought-today`,
`proto-22-made-use-by` (optional use-by), `proto-23-batch-done` (what prep-day Done takes out),
`proto-24-attention-tiers` (Expired / Check / Use soon in Kitchen › Review), `proto-25-made-replace`
("Replaces your … cups (2d left)"), `proto-26-remove-expired-confirm` (the record list before Remove expired).

Note: some prototype screenshots show the toast from the previous step, because the self-test
captures them mid-flow.

## 8. Self-test and accessibility (re-run after review)

Method: [`selftest.js`](selftest.js) runs Playwright (Chromium) against the file directly with
`isMobile` + `hasTouch`. Every non-`file:` request is logged and aborted. The everyday jobs click visible labels and accessible names (`getByRole('button', { name })`,
`getByLabel`). The class regressions also invoke the real handlers with isolated state fixtures and
advance the page clock. Job 44 derives commit-calling handlers from the implementation's `A` table,
including calls through `A['action']()` and `A.action()`. Jobs 47–48 and 56 inspect the prototype
script using Playwright's bundled JavaScript parser. `checkInvariants()` runs after each runtime
handler invocation, including Undo, after a macrotask, after every controlled clock advance, and at
the end of every job. The runner uses Playwright's clock to drain pending timers one deadline at a
time and check the view at each deadline. The recurring midnight refresh is exercised by explicit
day advances. The invariant calls
`classifyFood()` with each lot's name and factory inputs, compares stored Shop rows with
`planShopRows()` (including manual rows), and checks every inventory card, Review row, and stock
detail against the record identified on the element. It derives the expected title, date badge,
formatted stock amounts and units, printed use-by in the item detail, and each button's action target
from the record and the shared date and availability rules. It also validates stored quantity precision,
inline stock amounts, Shop amounts and the restock banner. The Ready allowlist covers the shared availability and attention
helpers, record identity lookups for Review
and replacement, and record writes. The suite runs four configurations:
390×844 light, 390×844 dark, 360×780 light and 360×780 dark (`colorScheme`). It measures visible
elements at checkpoints across about 30 screens, sheets and toasts. Raw output:
[`selftest-results.json`](selftest-results.json). The re-check used Playwright 1.61.
Run from the repository root with
`node prototypes/ux-consolidation/selftest.js prototypes/ux-consolidation/index.html`.
The runner exits with status 1 when any job fails.
An optional second argument gives the directory for screenshots. The preparation-state check also
inspected Kitchen › Ready and the marinated chicken sheet at 390px.

Job 67 pins 11 input sequences from a Node `vm` scratch harness against
`f8fe25adbed7445a0f2e66c4b4ed0c26a71df628:app.js` (`origin/main`). The harness used `git show`
and copied the top-level declarations for `confirmBulkAdd()`, `buildBulkAddSummary()`, its parsing,
stock, date and inference helpers, `INGREDIENT_DB`, and `PANTRY_KNOWLEDGE` unchanged into the VM.
Each sequence started with empty `AppState.pantry` and `AppState.groceryList`. The harness stubbed
the textarea, storage, date and warnings elements via `document.getElementById`, captured
`showSuccessMessage()`, and stubbed persistence, render and modal-close effects. A fixed local
noon on 29 Nov 2026 (or the day in the step) controlled the app's actual `Date` calls. The harness
called `confirmBulkAdd()` once per submission and serialized the resulting ordered pantry rows and
summary messages. Job 67 compares the entire pantry snapshot after every Kitchen Add submission.
The Out-staple case records the deliberate difference described in §10. Job 67 also checks that
skipped records stay intact, merges preserve identity, and Undo restores
the previous record. The sequences cover measured repeats, missing amounts, unit compatibility,
both directions of the printed-date gate, explicit versus inferred storage, case and plural
names, expired estimates, shared date precedence, catalog defaults and staple restock, and
repeated lines within one submission.

The re-review 10 matrix ran the four configurations in separate Chromium processes and combined
the runner's per-configuration JSON. Job 68 checks 24 repeat-purchase sequences and asserts lot
count, quantity, unit and displayed amount after each submission. It combines fresh and past-window
lots with Ready food, pantry estimates and fridge safety, testing servings, grams, a unitless count
and an untracked amount. Job 69 exercises the Ready actions and Undo, including partial use in grams.
Job 70 repeats the fridge rice purchase four calendar days later and also covers a past printed
use-by, a zero-amount lot, and Shop purchases for an expired protein and an Out staple.
Job 44 checks the catalog's fixed `shelfLifeDays` duration
alongside the absolute bought date and still rejects stored relative countdowns. Jobs 54 and 65
start with no matching rows so they measure fresh creation and the app's unit defaults.

Re-review 11 also ran each configuration in its own Chromium process and adds three table jobs.
Job 71 checks 15 storage cases across Ready food, pantry
ingredients and fridge-safety ingredients. It compares Kitchen and detail clocks, checks the
offered actions, and calls the move handler directly when the move should be unavailable. Job 72
drives Garlic through Out, Bought and Undo, then checks nine staple and tracked-lot combinations
for the Shop row, banner and Add action. Job 73 checks fractional purchases and consumption in
storage and on the card, including Undo. Job 69 checks the rounded amount in the Ready edit flow.
Job 67 records the prototype's two-decimal rounding on creation (§10).

| Config | Jobs | Console errors | Network requests | Horizontal scroll |
|---|---|---|---|---|
| 390×844 light | 73/73 pass | 0 | 0 | none |
| 390×844 dark | 73/73 pass | 0 | 0 | none |
| 360×780 light | 73/73 pass | 0 | 0 | none |
| 360×780 dark | 73/73 pass | 0 | 0 | none |

The repository's separate `npm test` app suite recorded 903 passes and two failures. The
release-hardening expiry-plan fixture could not find its button, and the namespaced Firestore
tombstone round-trip fixture returned a nonempty list. Both specs exercise the app checkout.

The jobs are the 8 everyday jobs in §2, plus: (9) Flavor authoring (empty-name error, add, edit,
delete, Undo, Freezer-friendly filter, starter prompt that never re-offers a deleted starter and
retires after "Add them"); (10) Favorites (heart a recipe, then ♥ Favorites lists exactly the hearted
ones); (11) all eight method chips visible in Quick cook, the empty "Rice cooker 0" D-060 message,
"Rice cooker 1" in All recipes, and Filters (Breakfast + High fiber → "Show 1 recipe"); (12) undo
isolation; (13) serving scaler (Chicken Adobo 4 → 5 servings: 1 kg → 1¼ kg); (14) Settings › Cook
history; (15) Kitchen ⋯ Remove expired (1) → **Remove expired food?** lists "Pechay — use-by …" and
nothing is removed before **Remove 1** → Undo; (16) Shop "Not anymore?"; (17) Keep an expired
item (hidden from Review today, still "Expired · Kept today" in Kitchen) + Undo; (18) D-086 matching
(Stir-Fried Noodles shows "Need 3: Egg noodles, Cabbage…" although Eggs are at home); (19) the new homes
(Home "Something different", the recipe-sheet balance line, Settings › Clear all data).

Semantic re-check repros (§10): (20) **Keep Pechay** (expired, printed use-by), then Mung Bean Stew
still says "Need …: Pechay", its sheet still lists Pechay under "You need", and Pechay is still on
Shop; (21) **attention tiers**: Chicken thigh (1d left, Use soon) has no Keep or Still good button;
Radish (fridge, estimate passed, no printed date) is Check with **Still good** / **Toss**, and Pork &
Tamarind Sour Soup says "Check Radish first"; Still good hides Radish, keeps Chicken thigh listed and
clears the note; (22) **meal prep Done deducts**: Rice Cooker Chicken & Rice → Done → the sheet lists
"Chicken thigh: use … kg · … kg left" and "Staples are never deducted: Rice…" → confirm → the toast
says "1 reduced", Kitchen shows less chicken, Undo restores 1 kg; (23) **Made it on an existing
batch**: Cooked rice says "Replaces your N cups (2d left)" and saves as "Replaced Cooked rice — …";
Soy-Calamansi says "Replaces your 4 portions (5d left)"; (24) the matcher pairs in §5 risk 7 and the
Shop pluralisation (`2 bunches`, `1 bunch`).

Re-check 2 repros (§10, R1–R5; each starts from fresh sample data): (25) with Chicken thigh marked
safety-expired, Remove expired still says (1), the confirm lists Pechay only and says the safety item
is not included, Remove 1 leaves Chicken thigh, a list that changes while the sheet is open removes
nothing, and the safety lot's sheet has no Cook with it; (26) use-soon Leftover fried rice shows
**Eat 1**, no Cook; (27) expired Pechay's sheet has no Cook with it, Tofu's does; (28) Made it
defaults: Soy-Calamansi replace = 6 (`portionsInitial`, 4 left), new Chili-Garlic Oil = 6, sauce
places Fridge, Freezer; (29) Replace batch / Made it row labels, the Kitchen filter resets on return
(Home › Review still opens it), and the Banana row reads "Cook Overnight Oats with Banana". Job 3 also now confirms the batch-done sheet ("Mung
beans: use 250 g · 250 g left", "Its ingredients are deducted…") before the portions reach Kitchen.

Preparation-state jobs (D-094): (30) minced garlic and new chopped onions count as pantry stock.
The new lot has a Prepped chip, appears in Review and stops counting when expired. (31) Boiled eggs
appear in Ready with a date and portions. **Eat 1** consumes one portion from the attention list.
(32) Marinating part of a chicken lot preserves its bought date and the fridge clock even when the
typed date is later. The item sheet shows where the clock started. (33) Undo restores stock for new
and replacement sauces and cooked batches, a prepared-raw protein transfer and both classifications
of a custom item. An existing classified item skips the classification prompt.

Preparation-state re-check (§10, jobs 34–36): (34) Boiled eggs with a fridge use-by ten days out
show 3d left. Blank freezer use-by shows 90d left, an earlier cooked date reduces days left, and
use-by today shows Today. (35) Chopped onions with blank use-by inherit the selected Onion lot's
bought date and 1d left and deduct the amount used. Two lots keep the oldest bought date and earliest
deadline. Undo restores the source amounts and removes the prepared lot. Expired sources cannot be
selected, and the explicit external-stock choice records today's bought date. (36) With raw Rice Out,
eating the last Cooked rice portion adds Cooked rice to Shop for planned Garlic Fried Rice, even
when Rice is already on the list. Undo restores the portion and clears the Cooked rice row.

Follow-up regressions (§10, jobs 37–42) verify expiry at midnight while Kitchen stays open, the
declared and inherited raw protein classes, the source picker after Kitchen Add, Shop refresh and
Undo after each stock action, cooked rice purchase receipts, and use-by dates that only shorten
the cooked fridge window. All six jobs fail on `60b830f` in all four configurations.

Class regressions against `7d5cba0` (§10, jobs 43–46):

| Job | Coverage | Failure on `7d5cba0` |
|---|---|---|
| 43 | Absolute dates in seed state, a fridge/freezer round trip, and two days of aging with the Kitchen and a Ready sheet open. Keep and Still good end at midnight. | Ready seeds, cooked prep and history stored relative counts. |
| 44 | Each stock, Shop or plan mutation handler, including servings, picker add/remove, receipts, corrections, and available Undo actions. Compare the resulting Shop with a fresh recompute and inspect the whole state for relative date fields after each action. | Changing servings left the planned quantities stale. Other handlers also left the list out of sync with a fresh recompute. |
| 45 | Kitchen Add, Bought something else?, check-off, named and custom Made it, I cooked this, prep-day Done and manual leftovers. Checks the stored collection, preparation, safety class and dates. Exercises all declared raw safety classes as custom sources, including rejection after expiry. | Chicken thigh lost its poultry class, freeform Cooked rice went to Ingredients, a custom prep accepted an expired poultry lot, and cooked recipe/leftover records lacked cooked dates. |
| 46 | Expired fridge and freezer Ready records across Home, Heat & eat, Kitchen and its search, flavor pairings, prep-ahead hints and recipe stock/deductions. Review and its record sheet offer no Eat 1 for either record. | Expired batches reached suggestion lists, flavor pairings and Eat 1 on the record sheet. |

All four class jobs fail on `7d5cba0` in all four configurations. Existing jobs 25 and 37 changed
only their fixtures for the date model. Job 25 sets today's `keptOn` to simulate a concurrent
change, and job 37 drops its redundant `days: 0` field because it already has a printed use-by.

**Re-review 4 regressions against `fb77465`**

| Job | Failure on `fb77465` |
|---|---|
| 45 (extended) | Kitchen Add gave Pork chops and Ground pork no safety class. Custom-prep source fixtures now go through the real name lookup and expose the same gap for other raw meats. |
| 47 | State writes ran outside the `commit()` callback. |
| 48 | Recipe stock and prep-ahead hints accessed the raw Ready collection directly. |
| 49 | Both take-out sheets and the single and multiple raw-source pickers left newly expired lots selectable after midnight. |
| 50 | A fresh plan batch inherited an older batch's dismissal, and We're out wrote to Shop after publishing the derived rows. |
| 51 | Made it created a second record for an expired batch instead of replacing it by identity. |
| 52 | A new Chicken Adobo batch had a 60-day freezer window. |
| 53 | The audit misstated the manual form, and Review called a freezer use-by a fridge window. |

Two scratch edits verified the guards. Adding an `A` handler that called `S.plan.push()` directly
failed job 47. Adding a render surface that called `S.ready.map()` directly failed job 48.
The scratch edits were discarded.

**Re-review 6 regressions against `2cfc967`.** Job 58 covers a legacy cooked pantry lot with an
invalid or missing bought date. Job 59 pins the poultry limit for free-typed Chicken wings (§10).
Three scratch copies ran the static guards and Job 1 (*What can I eat now*) at 390×844 light.
All three passed the static guards and failed the runtime check.

| Scratch mutation | Job that failed | Exit |
|---|---|---|
| Inside `commit()`, rename a `structuredClone(S.ing[0])` to Chicken stew and append it with `Object.assign(S.ing, { [S.ing.length]: dup })`. | 1 · `ing:i1 Chicken stew belongs in ready` | 1 |
| Computed `['review-' + 'refresh']` handler calls `commit(() => queueMicrotask(() => push(S.plan, batch)))`. | 1 · `review-refresh after macrotask: Shop differs from planShopRows() plus manual rows` | 1 |
| Set the first rendered date badge's `'text' + 'Content'` to `99d left` via `Reflect.set()` after Eat 1. | 1 · `ready:m4 date badge shows [99d left], expected [2d left]` | 1 |

The separate production `npm test` run passed 903 tests. The two failures reproduced in a targeted run of
`release-hardening.spec.js` (expiry-plan imported handler arguments) and
`tombstone-namespace.spec.js` (Firestore tombstone round trip).

**Re-review 7 scratch checks at 390×844 light**

| Scratch mutation | Invariant failure | Exit |
|---|---|---|
| Schedule a 1.5-second timeout that rewrites the Chicken wings badge to `99d left`. | Job 59, after the controlled clock advance and at job end: badge shows `99d left`, expected `2d left`. | 1 |
| Title the Ready card `Pork chops` while its Eat 1 button still targets Cooked rice. | Job 1, after Eat 1: `ready:m4` title shows `Pork chops`, expected `Cooked rice`. | 1 |

The re-review 7 `npm test` attempt exited 1 before running tests because another process was
serving the configured port (47813). Both local Bulk Add suites, `bulk-add-date-truth.spec.js`
and `bulk-add-partial-retry.spec.js`, passed all 64 tests using port 47814 and a temporary config.

The re-review 8 local app suite (`npm run test:local`) used free port 47813. It passed 903 tests
and reproduced the two re-review 6 failures in `release-hardening.spec.js` and
`tombstone-namespace.spec.js`.

The re-review 9 and 10 `npm test` runs passed 903 tests and reproduced the same
two failures, the imported expiry-plan handler in `release-hardening.spec.js` and the Firestore
tombstone round trip in `tombstone-namespace.spec.js`.

The re-review 10 scratch check replaced the Ready card's amount with `500 portions`.
Job 1 failed at the Eat 1 handler and after its macrotask because `ready:m4` held `3 cups`.

Jobs 2, 3, 4, 6, 10 and 11 also gained checks for the second-review fixes: the cook sheet's deductions
(tuna 2 → 1 can, cooked rice 3 → 2 cups, untracked Cucumber unticked and still in Kitchen afterwards,
Soy sauce listed as a staple that is not deducted); picker search, Low effort and View; the live prep-day
step count; Shop amounts and costs; unticking Milk from **Bought today** after the toast has gone (Milk
is back on the list and no longer in Kitchen); a sauce saved with no use-by shows no date chip while
boiled eggs with a use-by 4 days out show "3d left" in Ready; the "1 more favorite over 30 min" note; and the
method chip resetting to All on a mode switch.

**Contrast** (WCAG relative luminance; alpha backgrounds composited up the DOM; every text node is
held to 4.5:1, with no large-text allowance):

| Config | Text samples | Lowest text ratio | Text < 4.5 |
|---|---|---|---|
| 390×844 light | 3,059 | 4.65 (primary button text) | 0 |
| 390×844 dark | 3,059 | 4.80 (recipe initial tile) | 0 |
| 360×780 light | 3,010 | 4.65 | 0 |
| 360×780 dark | 3,010 | 4.80 | 0 |

**Non-text UI contrast** (WCAG 1.4.11, held to 3:1). The self-test now measures five kinds of element.
The **focus ring** is the `--focus` outline that sits 2px outside every visible button, input, select,
textarea and summary, measured against the surface it lands on; `--focus` is read per element, so the
inverted toast's own ring colour is used there. **Selected chip** is the fill of every `aria-pressed="true"`
control against what surrounds it. **Control border** is every input, select, textarea and stepper
border, against both the outside and the control's own fill, taking the lower of the two. **Checkbox**
and **badge** are as before.

| Kind | Samples (390 light) | Lowest, light | Lowest, dark | Before this round (light / dark) |
|---|---|---|---|---|
| Focus ring | 1,526 | 6.88 | 5.07 | 1.48 / 2.01 (45% alpha green) |
| Selected chip fill | 42 | 6.89 | 6.31 | 2.56 / 6.31 |
| Control border | 67 | 3.88 (search box) | 3.76 (search box) | 1.36 / 1.94 (20% / 22% alpha) |
| Checkbox | 15 | 6.67 | 6.92 | unchanged |
| Nav badge | 94 | 6.61 | 5.30 | unchanged |

0 UI samples are below 3:1 in any of the four configs (1,744 / 1,744 / 1,722 / 1,722 samples). The
360px runs give the same lowest values.

Token changes behind this (prototype only; production `style.css` is untouched):

- **Orange text:** a new `--warn-text` is used for chip text, the Review and Running-low bars, sauce
  tiles and "need" bullets. It is rgb(150,70,14) in light (was the fill orange, about 3:1) and
  rgb(250,190,140) in dark. The orange fill `--warn` is now only a non-text accent.
- **Nav badges:** `--badge-bg`/`--badge-fg` (dark orange with white text in light, light orange with
  near-black text in dark) and `--badge2-*` for Shop. Dark mode previously put white text on light
  green.
- **Grey text:** dark `--text-2` is raised to rgb(204,206,208), which fixes the dark grey chips and the
  Settings subtext. Light `--text-2` is rgb(98,91,86). Light `--primary-strong` is darkened to
  rgb(58,94,62) so "✓ Have everything" chips pass. Dark `--danger` is raised to rgb(255,160,164).
- **Toast Undo:** its own `--toast-link` in each mode. Placeholder text uses `--text-2` at full opacity.
- **Focus ring:** `--focus` is a solid colour, rgb(46,92,52) in light and rgb(171,214,175) in dark, and
  the toast redefines it as `--toast-link`.
- **Selected chips:** a new `--sel-bg`/`--sel-fg` pair (rgb(58,94,62) with white text in light; the
  light green with near-black text in dark). Primary buttons keep `--primary`.
- **Control borders:** a new solid `--control-border`, rgb(133,123,111) in light and rgb(146,152,162)
  in dark, on inputs, the search boxes, selects, textareas, steppers, the mode, method and filter chips, and the goes-with picks.
  Card borders stay subtle; they are not controls.

**Tap targets** (bounding box of every visible button, input, select, textarea, summary and
checkbox label):

| Config | Targets measured | Smallest | Below 44 px |
|---|---|---|---|
| 390×844 light | 1,526 | 44×44 (icon buttons) | 0 |
| 390×844 dark | 1,526 | 44×44 | 0 |
| 360×780 light | 1,505 | 44×44 | 0 |
| 360×780 dark | 1,505 | 44×44 | 0 |

`.btn.sm`, mode, method and flavor-filter chips, the stock-level chip (`.lvl`, min 60×44), steppers,
hearts and ✕ buttons, the Shop checkbox (a 44×44 `.check-btn` around the 26px box) and toast Undo
(min 64×44) are all at least 44px. The Review and Running-low bars are at least 52px tall.

**Undo, as built:** each action records the inverse of only its own writes (`push`/`del`/`set` into a
per-action journal). The toast's Undo replays that journal newest-first against the live state, then
recomputes the plan-derived Shop rows. Job 12 proves the isolation: remove the Mung Bean Stew batch,
then raise the Rice Cooker batch from 4 to 5 servings, then tap Undo. The batch comes back and the
servings stay at 5. Non-destructive view changes (servings steppers, picker ticks, hearts, filters)
are not undoable, by design. Production must still implement each inverse through the existing write
paths (§5 risk 2).

## 9. Second review: data semantics and should-fixes (2026-11-27)

The independent re-review passed the prototype but asked that it show the app's real data semantics,
so the production proposal is not built on behaviour the app does not have. Each item below is checked
by the self-test (§8).

| # | Review item | What the prototype does now | App behaviour it models |
|---|---|---|---|
| 1 | "I cooked this" deleted whole records | The sheet lists what it will **take out**, scaled by the servings made: "Canned tuna: use 1 can · 1 can left", "Cooked rice: use 1 cup · 2 cups left". A lot is removed only when it reaches zero ("that uses it up, so it is removed"). Staples are listed as "never deducted". A matched lot with **no tracked amount**, or with a unit that does not convert, goes under "Amount not tracked", **unticked**, and stays in the kitchen unless you tick "Used it all up?". Undo restores every amount | `markRecipeCooked()` → `deductIngredientsForRecipe()`: skips staples, skips null-quantity lots, converts units, subtracts, and tombstones only lots that hit zero (D-057 addendum). The explicit "used it all up" tick is a prototype addition; in production it would route through the existing single-item removal, never a new delete path |
| 2 | Matching too loose | D-086 head-noun matching (§5 risk 7). "Need N" counts changed accordingly, e.g. Stir-Fried Noodles is now "Need 3: Egg noodles, Cabbage…" although Eggs are at home | `ingredientNamesMatch()`, `pantryLotAvailable()` |
| 3a | "Still good" rewrote the date | *Corrected in §10.* **Keep** (Expired rows) and **Still good** (Check rows only) set a same-day `kept` flag. The row leaves Home "Needs attention", Kitchen Review and **Remove expired** for today; its date is untouched and Kitchen still shows "Expired · Kept today". Use-soon rows have neither button and are never hidden. Keep does **not** make an expired lot count as stock. (This row first said Keep/Still good applied to use-soon rows and, through `haveLot()`, made kept food available; both were wrong) | D-057 / D-088 `keptOn`, `isKeptToday()`; `collectAttentionItems()` skips kept only when the signal is not use-soon; `pantryLotAvailable()` ignores `keptOn` |
| 3b | Expired rows offered only Toss | Expired rows (Home and Kitchen Review) offer **Keep** or **Remove**, and say "past its printed use-by" | FEATURES Home attention: Keep / Remove per row, bulk Remove expired |
| 3c | "Made it" inferred a sauce expiry | **Use by (optional)** date field. Blank means no date and no "Nd left" chip ("no use-by date" in Kitchen › Prepped). A new batch of the same flavor replaces the record in place (same id) | D-074: `preparedFlavors` has no inferred shelf life; one active batch per `flavorId` |
| 4 | A tick could only be reversed while the toast showed | Ticked rows move to a collapsed **Bought today (N)** section with their receipt. **Untick** reverses exactly that receipt (new lot removed, staple level restored, merged amount restored) and puts the row back on the list | D-057 `stockPurchasedGroceryItem()` / `unstockPurchasedGroceryItem()` receipts: created / staple / merged |
| 5 | Favorites hid hearted recipes over 30 min | Quick cook's ♥ Favorites view adds "1 more favorite over 30 min: Chicken Adobo" and **Show all N favorites** (also counts any hidden by a method chip or Filters) | — |
| 6a | Meal-prep picker was a bare list | Search, **Low effort only** (off by default) and **View** per row, with a way back | D-078 batch picker |
| 6b | Shop rows had no amounts | Amounts on every plan row (scaled by batch servings, summed when units agree), per-row cost when the Price book has the item, and a total for priced items | `generateGroceryList()` amounts, Price book / Price List |
| 6c | Homes missing | "Something different" on Home; Clear all data in Settings; the balance line in the recipe sheet (all in the §3 map) | D-055 / D-059, Settings, `renderRecipeMetaStrip()` |
| 7 | UI contrast | Focus ring, selected-chip fill and control borders all at least 3:1 in light and dark (§8 table) | — |
| 8a | Prep-day count was static | "N of M steps done" updates live and is announced (`aria-live`) | — |
| 8b | Prep-aheads "Made it" below the fold | **Prep-aheads ↓** jump link at the top of Sauces & prep; it scrolls and moves focus | — |
| 8c | Method chip carried across modes | Switching between Quick cook and All recipes resets the chip to **All** | — |

The D-088 **Check** tier is now modelled (§10): Radish, a fridge lot past its estimate with no printed
date, is Check with Still good / Toss and is never bulk-removed. Pechay (printed use-by) stays Expired.

## 10. Semantic re-check: model the app, do not approximate it (2026-11-28)

An independent re-check failed the prototype on semantics: production will copy it, so it must do what
`origin/main` does. Each fix below is copied from `app.js` and has a self-test repro (§8, jobs 20–24; re-check 2 fixes: jobs 25–29).

| # | Finding | Fix in the prototype | App code it now copies |
|---|---|---|---|
| M1 | **Keep made expired food available.** `haveLot()` had `\|\| i.kept`, so after Keep Pechay, Mung Bean Stew stopped needing Pechay and *I cooked this* offered to deduct it | `haveLot()` → `lotAvailable()`, which never reads `kept`. A kept expired lot is never "have", never recommended, never in the take-out list, and stays on Shop. Its sheet says "it still does not count" (job 20) | `pantryLotAvailable()` ignores `keptOn`; `keepAttentionItem()` only writes `keptOn` |
| M2 | **Attention lists did not match the app.** Use-soon rows offered Still good and hid when tapped; there was no Check tier | One `dateSignal()` (Expired / Check / Use soon) and one `attentionRow()`: Expired → Keep / Remove, Check → Still good / Toss, Use soon → no keep button and never hidden. A sample Check item, **Radish** (fridge, estimate passed, no printed date), shows "estimated window passed — check it", still counts as stock, and puts "Check Radish first" on Pork & Tamarind Sour Soup until Still good (job 21). The Kitchen bar reads "1 expired · 1 to check · 4 use soon" | `collectAttentionItems()` (`signal.kind !== 'use-soon' && isKeptToday(rec)`), `pantryDateSignal()`, `cookedDateSignal()`, `attentionActionRow()` (`check ? 'Still good' : 'Keep'`, `check ? 'Toss' : 'Remove'`), `lotNeedsCheck()` |
| M3 | **Prep-day Done did not deduct ingredients** | Done opens **Move to Kitchen?** with the same take-out list as *I cooked this* (tracked amounts ticked, untracked unticked, staples never), and **Prepped — add to Kitchen** deducts, adds the servings as portions and logs history, all in one Undo (jobs 3, 22). Tap count is now +3 (§2) | `completePlannedBatch()` confirm → `completePlannedBatchNow()` → `_doMarkCooked()` → `deductIngredientsForRecipe()` |
| S1 | **Made it on an existing batch was silent** | The sheet is titled "Replace … batch?", says **Replaces your 3 cups (2d left)** (or "no use-by date"), defaults to the batch's `portionsInitial` (the size it was made at, not what is left) and its place, and the button is **Replace batch**; the toast says "Replaced …" (job 23). The batch is replaced, never merged, so the new date never makes old food look fresh | `openPrepareFlavorDialog()` ("You have N left (Fridge). Saving replaces it with a new batch.", "Replace"), `savePreparedFlavor()`, `findPreparedFlavorByFlavorId()` (D-074) |
| S2 | **Matcher was a re-implementation** | The app's matcher is pasted verbatim with an empty alias table (§5 risk 7; job 24) | `ingredientNamesMatch()` and helpers |
| S3 | **Deduction ran once per lot** (a `seen` set in `cookPlan()`) | `cookPlan()` walks the ingredient **lines**; two lines on the same lot both deduct, each from what the previous line left | Line-by-line walk only, as in `deductIngredientsForRecipe()` (`ingredients.forEach`, no per-lot dedupe). **Lot choice is NOT copied:** see the take-out-list bullet below |
| N1 | Shop said "2 bunch" | Count units agree with the amount: "1 bunch", "2 bunches", "1 can", "2 cans"; g, kg, ml, L, tbsp and tsp never change | — |

**App finding (not fixed; the app is out of scope here).** `ingredientNamesMatch('Soy-Calamansi sauce',
'Soy sauce')` is **true** on `origin/main`: the hyphen splits into the words soy · calamansi · sauce, the
shorter name's words (soy, sauce) are all present, the head noun (sauce) is shared, and "calamansi" is
not in `INGREDIENT_IDENTITY_MODIFIERS`. So a recipe that needs a made sauce counts plain soy sauce as
"have" — a likely false positive. The prototype shows it honestly: with no Soy-Calamansi batch in the
kitchen, Crispy Tofu, Soy-Calamansi still reads "✓ Have everything" through the Soy sauce staple. A fix
belongs in its own reviewed app task (for example, treating a compound hyphenated modifier as identity).

**Preparation-state decision and remaining differences from the app:**

- *Prep-aheads* follow D-094 item 6. Minced garlic, chopped onions and marinated chicken are pantry
  lots with `prepared: true` and a Prepped chip. They use pantry availability and attention rules.
  Cooked rice, boiled eggs and other ready-to-eat prep-aheads are ready food (`cookedMeals`).
  Prepared sauces remain in `preparedFlavors` (D-074).
- *Stock used by recipes*: the app's Cook Now reads pantry lots. The prototype also matches sauces
  and the measured cooked-rice portion by exact name. Taking rice for a recipe and tapping **Eat 1**
  update the same Ready record. Attention lists scan pantry lots and ready food.
- *Untracked amounts in the take-out list* are shown unticked with "Used it all up?"; the app simply
  skips them. Unticked is the app's behaviour; the tick is an addition (§9 #1).
- *The take-out list follows the read path, not the app's deduction.* It picks lots with
  `lotAvailable()` + `ingredientNamesMatch()` (with the exact matches above) and lets the user untick tracked
  rows. The app's `deductIngredientsForRecipe()` uses `findPantryMatch()` — a substring match that takes
  the first lot of any date, including an expired or kept-expired one — and has no checklist. Example:
  after Keep Pechay, cooking Mung Bean Stew in the app deducts (and may remove) the expired Pechay; the
  prototype leaves it. D-086 deliberately left that write path alone. Adopting the prototype's behaviour
  needs the deferred D-086 High-risk write-path task and an owner decision on whether kept-expired food
  is deducted. Do **not** port `findPantryMatch()` into the prototype: it would bring back the earlier
  finding that *I cooked this* offered to deduct expired Pechay.
- *Raw clocks.* The prototype counts prepared-raw sources from their bought date. It will use
  thaw-history-aware clocks from `shared/foodSafety.js` after TASK-103.
- *Cooked dates.* The app's manual Ready form takes shelf-life days. Typing 4 gives a four-day
  fridge window. In the prototype, Kitchen → Add leftovers/takeout has no date inputs and records today.
  Made it supplies the calendar inputs for cooked-on and optional use-by. The use-by can shorten
  the three-day fridge default or the 90-day freezer default. Recipe batches use their recipe's
  storage limits and the app's four-day fridge cap.
- *Cooked prep-ahead purchases.* The app's `stockPurchasedGroceryItem()` buys the exact name as
  pantry stock. The prototype logs a measured Cooked rice purchase in Ready as cooked today.
  For a row without an amount, check-off opens the prep-ahead sheet to enter portions. Both paths
  use a purchase receipt that Undo or **Bought today** can reverse.
- *Ready food in the Remove expired list* reads "<name> — fridge window ended <date>"; the app's
  `confirmExpiredRemoval()` prints "cooked <cookedDate>" (from `attentionEntry()`). Wording only; the
  records listed and removed are the same.

**Open items from re-check 2 (2026-11-28): fixed.** Each now copies `origin/main` and has its own
self-test job (§8, jobs 25–29; jobs 15 and 23 were also tightened).

| # | Finding | Fix in the prototype | App code it now copies |
|---|---|---|---|
| R1 | Kitchen ⋯ **Remove expired** removed in one tap, and would have included safety-expired lots | The menu row counts only bulk-removable records. Tapping it opens **Remove expired food?**, which lists each record and its date ("Pechay — use-by …"; ready food differs in wording, see the bullets above), says "Estimated dates and best-before items are not included", and removes nothing until **Remove N**. Safety-expired lots (`safety`, D-089) are left out, the menu and the sheet say how many and that they are removed one by one, and their own sheet says "Remove expired never includes it". On confirm the list is re-checked; if it changed while the sheet was open, nothing is removed ("The expired list changed. Review it again…"). Undo still restores everything (jobs 15, 25). The sample data has no safety lot; job 25 marks Chicken thigh `safety` to run the path | `removeAllExpired()` (`collectAttentionItems().expired.filter(e => !e.safety)`), `confirmExpiredRemoval()` (record list, `stillBulkExpired()` re-check, "Remove N"), `deleteSelectedPantryItems()` (refuses safety lots) |
| R2 | A use-soon **ready food** row offered **Cook** in a recipe that never uses the leftover | Ready-food use-soon rows show "Ready food · N portions · Fridge" and **Eat 1** (job 26). Ingredient use-soon rows keep **Cook** | `useCookedPortion()` (the Ready list's eat action) and `buildReadyEatPick()`; Cook Now reads pantry lots only, never cooked meals |
| R3 | The expired Pechay sheet said "never suggested for a recipe" but offered **Cook with it** | **Cook with it** is shown only when the lot counts as stock (`lotAvailable()`), so expired and safety-expired lots never offer it; Tofu still does (jobs 25, 27) | `pantryLotAvailable()` (expired is not stock), which gates every Cook Now suggestion |
| R4 | *Made it* defaults differed from the app | Sauce replacement defaults to the batch's `portionsInitial` (stored as `init`; Soy-Calamansi has 4 left of 6, and the sheet defaults to 6). A new sauce batch defaults to **6**. Sauces and cooked prep-aheads offer **Fridge or Freezer**. Prepared-raw produce may also go in Pantry (job 28). | `openPrepareFlavorDialog()`, `savePreparedFlavor()` (sauces, D-074) |
| R5 | Nits | (a) Sauce and cooked prep-ahead rows say **Replace batch** when a batch exists. Prepared-raw food gets a new pantry lot each time. (b) Returning to Kitchen clears its attention filter. Home › Review still opens it. (c) A use-soon ingredient's Cook label says "Cook Overnight Oats with Banana" (job 29). | (a) `openPrepareFlavorDialog()` (sauces); (b) Fridge has no persistent attention filter; (c) — |

**Preparation-state re-check of `7c6a1d3` (D-094 item 6).** Jobs 34–36 each failed on that head in all
four configurations before the fixes.

| Job | Finding | Fix in the prototype |
|---|---|---|
| 34 | A typed use-by could give fridge Ready food ten days, and the freezer default was 60 | **Cooked on** defaults to today and accepts earlier dates. `dateSignal()` uses the 3-day fridge and 90-day freezer defaults from `shared/readyFoodContract.js`. A typed use-by can shorten either window. |
| 35 | A prepared-raw lot with blank use-by skipped the source picker and its clock | Pick the raw lot or lots used. A batch carries the oldest bought date, the earliest limit and the strictest applicable safety class. An earlier typed use-by still applies. Saving deducts each source and rechecks that it's available. Undo restores those sources and removes the prepared lot. **Not from kitchen stock** states that it creates a new lot bought today. |
| 36 | Eating the last Cooked rice portion left Shop stale | **Eat 1** deducts the portion inside `commit()`. Shop keeps the two rice rows distinct when both are needed. Undo restores stock and refreshes Shop through the same function. |

**Preparation-state follow-up on `60b830f`**

| Job | Fix |
|---|---|
| 37 | Prepared-raw lots inherit absolute dates. Calendar rollover updates availability, Kitchen and planned Shop rows while the page stays open. |
| 38 | Prepared-raw protein uses the source's class or the prep-ahead's declared class. External stock starts its clock today. A typed use-by can shorten the D-089 limit. |
| 39 | The raw picker checks the source's class or uses the same ingredient matcher as recipes against the declared input. Every eligible Chicken thigh lot appears, including a new lot from Kitchen Add. |
| 40 | Stock mutations and their Undo refresh plan-derived Shop rows through `commit()`. Shop keeps cooked rice and made sauces distinct from their raw or plain alternatives. |
| 41 | A Shop purchase stocks the exact row identity. Cooked rice goes to Ready and its receipt leaves the raw Rice staple alone. |
| 42 | A typed cooked use-by can only shorten the fridge default. |


**Structural rework after `7d5cba0`**

- Stock and history store calendar dates. `dateSignal()` derives the remaining time and attention
  tier for pantry lots, sauces and Ready food. Moving a Ready batch changes storage and keeps the
  original cooked date, like `setCookedStorage()`. The midnight refresh updates the open view and
  date-sensitive sheets, including both take-out lists and the raw-source picker. Newly expired lots
  are unticked and disabled. `keptOn` suppresses an Expired or Check alert for the current day.
- Stock, plan and Shop writes and Undo run inside `commit()` before it publishes the planned Shop
  rows and renders the active screen. Removing a derived row dismisses it only for the affected
  plan entries. Removing a batch clears its dismissals. Undo restores the changes from its own action.
- `classifyFood()` uses prep-ahead definitions for preparation and the app's D-089 lookup for raw safety
  classes and fridge limits. Purchases, Made it and cooked batches use the same record constructor.
  Named and custom prepared-raw paths share source validation at selection and save. Inherited dates
  and the oldest source bought date carry through to the new lot. Made it looks up a replacement by
  identity even when the old batch has expired.
- `readyAvailable()` applies the Ready suggestion filter to Home, Heat & eat, Kitchen, recipe stock
  and flavor pairings. Past-window freezer batches appear in Review as Check. Ready batches past a
  fridge window or typed use-by appear in Review as Expired. Neither gets an Eat 1 action.

**Re-review of `347e067`**

Jobs 54–57 each failed on that revision in all four configurations.

| Job | Fix |
|---|---|
| 54 | Kitchen Add, Bought something else and Shop check-off use the app's shelf-life and storage inference. Pechay gets 3 days in the fridge, Bacon 7 days in the fridge, and Mixed Berries 365 days in the freezer. |
| 55 | The app's `cooked-leftover` class routes names such as Chicken stew into Ready under D-094 item 6. Purchase and manual entry use today's cooked date and the Ready defaults. Recipes keep their own Ready limits. A legacy cooked pantry lot in the fridge stops counting as available after day four. |
| 56 | `kitchenRecord()` creates all pantry lots, Ready batches and prepared sauces, including sample stock. It classifies each record and sets the appropriate calendar fields. The static check flags stock inserts or assignments that bypass it. |
| 57 | Made it shows the same default clock used by the replacement record, including Chicken Adobo's four-day fridge limit. The old batch's message distinguishes its storage window from an entered use-by date. |

The prototype copies `categoryShelfLife()`, `ingredientShelfLife()`, `inferCategory()`,
`inferStorage()` and `lookupPantryKnowledge()` verbatim from `origin/main:app.js` (`89072267`),
with the catalog and pantry-knowledge fields those functions read. Kitchen Add takes a name,
optional amount and unit, and an optional printed use-by (§10 re-review 7). The app also offers a
best-before choice on its single-item form and fills a missing unit and staple status from its catalog. The prototype uses the sample
Kitchen's existing staples. Ready-food routing follows D-094, while the app's pantry Add still
stores cooked names as pantry lots. Prepared-raw lots made from kitchen stock retain the source
clock. External prepared-raw lots start with today's bought date and any applicable safety limit
or supplied use-by.

**Re-review 6 of `2cfc967`**

- A legacy cooked pantry lot in the fridge with an invalid `purchaseDate` is Expired with
  `unknown-date` and unavailable, following the app's `pantryFridgeSafety()` and
  `pantryDateSignal()`. Job 58 covers `unknown`, the impossible calendar day `2026-11-31`,
  an empty string and a missing date. Review explains the unknown fridge window and excludes
  the lot from bulk removal.
- **Deliberate difference:** the prototype applies a stricter two-day poultry fridge limit to
  free-typed Chicken wings under D-093/D-094 (job 59). The app's `pantryFridgeSafety()` requires
  `category === 'protein'` for its poultry, seafood and whole-cut rules. An uncatalogued name
  without a category skips that limit in the app. This app safety gap is recorded in
  `origin/main:planning/ROADMAP.md` under Known Issues.
- The runtime audit checks classifications, derived Shop rows, and rendered date and availability
  cues throughout the suite. Sauce **Use 1** and Review **Cook** follow the shared availability
  gates. The static mutation guard drops its obsolete allowance for `saveKitchenRecord`.
  See §8 for the scratch results.

**Re-review 7 of `f7bca36`**

- Job 1 checks that Home's **Eat 1** consumes exactly one portion from the selected Ready lot.
- Job 60 adds Mayonnaise and Cucumber through Kitchen and advances 181 days. Mayonnaise keeps a
  quality note in Ingredients and stays out of Review. Cucumber gets **Still good** and **Toss**.
  The overdue-estimate condition is copied from `pantryDateSignal()` in
  `origin/main:app.js` (`f8fe25ad`). The prototype translates its storage labels to app values
  before applying the condition.
- Jobs 61–64 cover a valid `exp:` with quantity, an expired `exp:2020-01-01`, invalid and
  ambiguous dates kept in the correction form, and trailing month-first, day-first and ISO dates.
  The date helpers are copied from `origin/main:app.js` (`f8fe25ad`). As in `confirmBulkAdd()`,
  a valid explicit `exp:` takes precedence over a recognized trailing date, and an impossible
  explicit date holds the line back. Re-review 8 supersedes the prototype-only rejection of
  malformed or repeated `exp:` tokens.
- The rendered-view invariant compares each stock row and detail with its own record even when
  another record would have the same date or button label. Job 59 leaves Chicken wings rendered so
  the job-end check also covers changes that run after the click and macrotask checks.

**Re-review 8 of `2e2a044`**

- Job 65 runs the copied Bulk Add parser and compares its results with the Kitchen records.
  `Formula 26 exp:2026-12-15` keeps `Formula 26` intact with quantity untracked.
  `Chicken thigh 1 kg exp:2026-12-15` records 1 kg, plain `cucumber` keeps its name and untracked
  quantity, and `Bacon exp:tomorrow` keeps the unmatched token in the name with no printed date.
  Job 63 checks that an impossible calendar date stays in the correction form. Job 45 submits
  plain `Pork chops` when its fixture has no unit, since a bare trailing number belongs to the name.
- **Deliberate difference.** For chicken bought 29 Nov 2026 with a printed use-by of 15 Dec,
  the prototype follows D-094 and surfaces the earlier fridge safety deadline in Review as
  **Use soon** with **2d left**. The item detail shows the 1 Dec safety deadline and the
  entered 15 Dec printed use-by. The app's `pantryDateSignal()` assigns no attention tier yet
  for this lot. Job 66 verifies the Review badge and both dates in the detail.

**Re-review 9 of `b6f2919`**

- **Deliberate difference.** The prototype keeps preparation classification for purchased food.
  Cooked purchases go into Ready and prepared-raw purchases retain their classification and fridge
  clock. The app's Bulk Add places every purchase in pantry. The prototype applies the app's
  merge rules to its projected purchase records and keeps other Ready batches separate.
- **Deliberate difference.** The prototype keeps Undo and the Shop shortcut. Adding or merging a
  purchase can clear the first matching Shop row. The app leaves ordinary
  grocery rows in place and syncs staple restock suggestions on a staple merge. The prototype also
  offers Undo when a valid purchase succeeds alongside a line that remains in the correction form.

**Re-review 10 of `67805e7`**

- **Deliberate difference.** Every purchase checks the target lot's availability and its own date
  limits before merging. The app's Bulk Add checks the pantry estimate or printed date and lets
  staples bypass that check. The prototype also checks the fridge safety and Ready windows.
  When the only matching stock is past a limit or unavailable, the purchase gets a fresh lot,
  even when the amount is untracked. For an Out staple, the new lot is Full and the old lot
  keeps its identity and level. For example, cooked rice bought four days after a fridge purchase
  gets a separate Ready lot, and an expired poultry lot stays intact when the same item is bought
  from Shop.
- **Deliberate difference.** Ready preserves the entered amount and unit. A measured purchase
  with a blank unit stays separate from one with a stated unit. **Eat 1** is available for a
  remaining whole portion or serving. **Eat some** saves the amount left in its own unit, and
  **Used it up** removes that lot. Undo restores the original amount and unit.

**Re-review 11 of `36eb9ca`**

- `dateSignal()` derives the clock and the available Ready move from the record's actual storage.
  Ready uses `cookedShelfLife()` and `shared/readyFoodContract.js` for Fridge and Freezer. Auto
  uses the Ready default for cooked purchases. A move requires a current batch and a valid
  destination window from its original cooked date. **Thaw for this week** appears only in the
  freezer case when the batch still has a fridge window.
- **Deliberate difference.** The app's Ready form only offers Fridge and Freezer, and
  `cookedShelfLife()` falls back to a fridge clock for other values. The prototype records an
  explicit Pantry choice as `unsafe-storage`, following D-094 and TASK-103's conservative
  rule for cold-storage foods on the counter. The same rule covers a pantry lot with a known
  fridge-safety class. These lots are unavailable, appear in Review as Expired with an unsafe
  storage explanation, and are removed individually. Ordinary counter ingredients retain the
  app's pantry estimate behavior. The TASK-103 app read path applies its counter safety warning
  to pantry lots carrying storage history. The prototype applies it to known cold-storage lots
  directly and has no storage-history editor.
- **Deliberate difference.** The prototype keeps each lot's level and uses `hasStock()` for
  Shop restock. Any available same-name lot satisfies the item, including a Low staple or an
  untracked amount. An Out, zero-amount or expired lot does not satisfy it. The banner, restock
  action, stock correction and automatic row cleanup share this rule. The app's
  `syncStapleToGrocery()` keeps a suggestion when any same-name staple is Low or Out.
- `normalizeQty()` applies the app's two-decimal purchase and deduction precision to each
  prototype quantity write, including initial amounts. The app retains extra precision on some
  creations. `fmtQty()` formats all quantities from those values. Ready uses decimal text, and
  recipe and ingredient displays retain fraction glyphs where they represent the normalized
  amount. For example, eating one serving from 1.1 leaves 0.1 servings on the card and in stock.


**TASK-106 — re-review 12 repair**

- Ready move previews use `dateSignal().moveDate`, the earliest destination storage window and
  inherited date. The helper names the actual date and keeps printed use-by caps explicit; a
  freezer move never promises extra time. Freezer quality windows retain quality wording.
- **Deliberate safety difference:** review 12 requires the prototype to exclude staples past a
  hard use-by even where the production staple-availability shortcut historically ignores dates.
  This repair does not claim literal production parity and does not change production behavior.
  Staples retain advisory best-before/estimate behavior, but `dateSignal()` includes hard use-by
  and fridge safety dates. `lotAvailable()` rejects hard expiry and zero amounts before applying
  the staple level. Restock and purchase selection share that availability gate, so expired
  Garlic or Cooking oil stays intact when a fresh purchase creates another lot. Good sibling
  lots still satisfy stock, and Undo restores the prior lot identity, level and date.
- `save-made` normalizes each source transfer before validation, produced quantity and deduction.
  Single-source transfers use the same amount in their source unit on both sides. Multiple-source
  preparation keeps its existing explicit output yield, including when source units differ;
  each source deduction is normalized independently. The declared yield is not a unit conversion
  or a claim that dissimilar source quantities sum to the output. Zero-rounded inputs reject the
  whole save without stock changes, and Undo restores all source records.
- Jobs 74–76 add 14 Ready storage/date-cap cases, 108 staple level/date cases and 44 transfer cases
  covering fraction boundaries, four source units, mixed-unit multiple sources, declared yield,
  zero-rounded saves and Undo. Existing midnight, source-date inheritance and rendering invariants
  remain enabled. No Phase 2 runtime code or new ingredient lists were imported.
- Before the fixes, the three added jobs failed in all four configurations in an extracted temporary
  harness: missing effective destination date, past-use-by Garlic available, and `0.125 kg`
  creating stock. The full pre-fix run passed its first 29 existing jobs before it was stopped;
  this is not a claim of a full pre-fix baseline pass.

- The first post-fix full run exposed stale fixture renders in jobs 67 and 70: those tests
  directly changed the calendar with `setFixedTime()` before clicking Reset, bypassing midnight
  timers. This produced badge/Review and derived Shop invariant failures. `setCalendarTime()`
  now synchronizes direct calendar jumps through the existing `commit()` and
  `refreshSheetDates()` path before checking invariants. Normal timer advances in jobs 37, 43
  and 49 remain unchanged and continue to test midnight expiry and open-sheet refresh.
