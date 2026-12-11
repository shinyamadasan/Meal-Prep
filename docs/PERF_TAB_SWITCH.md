# Tab-switch cost: Recipes and Kitchen (Fridge) — findings and ranked fixes

Task AP-MP-20261211-020 · research only, no app code changed · 2026-12-11 · synthetic household (77 recipes), loopback only.

`planning/MEAL-PREP-PERF-RELEASE.md` sets a tab-switch target of < 100 ms and records Recipes and Kitchen as missed.
This note says where the time goes and what to do about it. It is separate from the TASK-122-ARCH startup work.

## Headline

- **Recipes is a layout problem, not a script problem.** On the mobile profile (390 px, 4x CPU) a switch costs
  about 600-700 ms, of which roughly 85 ms is JavaScript and **roughly 515 ms is style + layout** of the 77 freshly
  built cards (8,496 DOM nodes, about 110 per card). `renderRecipeList` self time is only about 29 ms.
- **Fridge (Kitchen) is split about evenly:** about 120 ms script (`renderPantryContent`, 84 ms self) plus about 95 ms
  layout of 5,000 nodes. Each pantry row also ships a hidden edit panel that is built on every render.
- Grocery (about 100 ms) and Cook (about 45 ms) are at or near the target on mobile; desktop is under target
  everywhere except Recipes (about 107-141 ms).
- Neither profile ever tests a re-visit of an unchanged tab, yet every switch tears down and rebuilds the whole list
  (`replaceChildren`), which forces a full re-layout each time.

## Method

1. `node tools/perf/profile.mjs --runs 3 --idle-ms 20000 --hotspots` (the task's command; output kept in
   `docs/perf-tab-switch/profile-hotspots.log`). Its `--hotspots` output is **one aggregate CPU profile over every
   interaction** (all tabs, plus the search-keystroke and stock-tap loops), so it cannot attribute time to a tab. In
   that aggregate `renderPantryContent` is 1,511 ms mainly because the pantry-search and stock-tap loops re-render the
   whole pantry about 27 times; `renderRecipeList` 214 ms, `cloneNode` 314 ms, `replaceChildren` 217 ms.
2. Per-tab attribution: `docs/perf-tab-switch/tab-hotspots.mjs` (derived from `profile.mjs`, same server, fake Firebase,
   household fixture, warm launch). Per profile: 3 runs x 5 switches per tab (15 per tab), returning to Home between
   switches, CPU sampling at 100 us, self time and inclusive time per function averaged per switch. It also splits
   each switch into synchronous script time and a forced style/layout (`getBoundingClientRect`) before the next frame.
   Raw output: `tab-hotspots.json`, `tab-hotspots.log`.
3. Command: `node docs/perf-tab-switch/tab-hotspots.mjs --runs 3 --reps 5 --idle-ms 0 --out docs/perf-tab-switch/tab-hotspots.json`.

Measurement caveats: medians move between runs on this shared machine (Recipes mobile 485 ms in the discovery run, 596,
649 and 707 ms in mine; Fridge 258-330 ms) and the max is often 2x the median (Recipes mobile max 1.4 s), so compare
ratios and the script/layout split, not single figures. The CPU sampler sees JavaScript and native DOM calls only;
style/layout/paint is the gap between the sampled total and the wall time, which is why the layout column comes from
the forced-layout split. Gains below are **estimates, not measured**.

## Per-tab results (median wall time, then self-time hotspots per switch)

| tab | mobile median (min-max) | mobile script / layout | desktop median (min-max) | desktop script / layout |
|---|---:|---:|---:|---:|
| recipes | 707 ms (514-1460) | 87 / 517 ms | 107 ms (72-292) | 14 / 69 ms |
| fridge | 258 ms (229-528) | 121 / 96 ms | 41 ms (29-91) | 19 / 14 ms |
| grocery | 111 ms (84-279) | 48 / 39 ms | 20 ms (18-72) | 9 / 7 ms |
| cook | 46 ms (33-78) | 26 / 14 ms | 17 ms (17-19) | 4 / 2 ms |

Values are from the last harness run (n=15 per cell); the other run's medians are quoted in the caveats above.

## Self-time hotspots per switch (ms, mean of 15 switches; 3 runs)

**mobile / recipes** — median 707 ms (min 514, max 1460, n=15); script 87 ms + forced style/layout 517 ms; DOM nodes in tab: 8496

| self ms per switch | function |
|---:|---|
| 574 | `getBoundingClientRect` |
| 35.3 | `cloneNode` |
| 32.3 | `renderRecipeList app.js:5952` |
| 10.1 | `replaceChildren` |
| 8.2 | `appendChild` |
| 7.6 | `(garbage collector)` |

**mobile / fridge** — median 258 ms (min 229, max 528, n=15); script 121 ms + forced style/layout 96 ms; DOM nodes in tab: 5000

| self ms per switch | function |
|---:|---|
| 132 | `getBoundingClientRect` |
| 88.6 | `renderPantryContent app.js:13513` |
| 3.5 | `renderCookedMeals app.js:15405` |
| 3.1 | `formatLocalDate app.js:363` |
| 3 | `(anon) app.js:13674` |
| 2.7 | `buildPantryItem app.js:13563` |

**mobile / grocery** — median 111 ms (min 84, max 279, n=15); script 48 ms + forced style/layout 39 ms; DOM nodes in tab: 682

| self ms per switch | function |
|---:|---|
| 50.1 | `getBoundingClientRect` |
| 16.1 | `renderGroceryListContent app.js:7499` |
| 6.1 | `canonicalSyncJSON app.js:9951` |
| 4.1 | `ordered app.js:9952` |
| 3.1 | `pantrySyncCopy app.js:9926` |
| 3 | `lookupIngredientPrice app.js:8103` |

**mobile / cook** — median 46 ms (min 33, max 78, n=15); script 26 ms + forced style/layout 14 ms; DOM nodes in tab: 50

| self ms per switch | function |
|---:|---|
| 18.2 | `getBoundingClientRect` |
| 2.3 | `stockIngredientEntry foodSafety.js:451` |
| 2.3 | `querySelectorAll` |
| 2.2 | `renderCookHubContent app.js:4476` |
| 2.1 | `(anon) foodSafety.js:455` |
| 1.7 | `exactIngredientEntry foodSafety.js:39` |

**desktop / recipes** — median 107 ms (min 72, max 292, n=15); script 14 ms + forced style/layout 69 ms; DOM nodes in tab: 8496

| self ms per switch | function |
|---:|---|
| 79.9 | `getBoundingClientRect` |
| 5.9 | `cloneNode` |
| 4.5 | `renderRecipeList app.js:5952` |
| 3.2 | `(garbage collector)` |
| 1.8 | `replaceChildren` |
| 1.2 | `appendChild` |

**desktop / fridge** — median 41 ms (min 29, max 91, n=15); script 19 ms + forced style/layout 14 ms; DOM nodes in tab: 5000

| self ms per switch | function |
|---:|---|
| 19.7 | `getBoundingClientRect` |
| 12.8 | `renderPantryContent app.js:13513` |
| 0.7 | `(anon) foodSafety.js:455` |
| 0.6 | `buildPantryItem app.js:13563` |
| 0.5 | `renderCookedMeals app.js:15405` |
| 0.5 | `formatLocalDate app.js:363` |

**desktop / grocery** — median 20 ms (min 18, max 72, n=15); script 9 ms + forced style/layout 7 ms; DOM nodes in tab: 682

| self ms per switch | function |
|---:|---|
| 9.7 | `getBoundingClientRect` |
| 2.5 | `renderGroceryListContent app.js:7499` |
| 1.1 | `lookupIngredientPrice app.js:8103` |
| 0.5 | `exactIngredientEntry foodSafety.js:39` |
| 0.4 | `querySelectorAll` |
| 0.4 | `pantrySyncCopy app.js:9926` |

**desktop / cook** — median 17 ms (min 17, max 19, n=15); script 4 ms + forced style/layout 2 ms; DOM nodes in tab: 50

| self ms per switch | function |
|---:|---|
| 2.8 | `getBoundingClientRect` |
| 0.6 | `querySelectorAll` |
| 0.6 | `stockIngredientEntry foodSafety.js:451` |
| 0.3 | `finishVariant foodSafety.js:939` |
| 0.3 | `renderCookHubContent app.js:4476` |
| 0.2 | `(anon) foodSafety.js:455` |

Inclusive times worth knowing (mobile, per switch): Recipes `renderRecipeList` 112 ms, of which `renderCookSuggestions`
22 ms (`getCookableRecipes` 19 ms, i.e. pantry evaluation for a panel on the Recipes tab) and `cloneNode` 34 ms;
Fridge `renderPantryContent` 116 ms, of which `buildPantryItem` 17 ms and `renderPantryClearExpiredButton` 10 ms
(a second pass of `pantryDateSignal` over every item); Grocery `saveToFirestore` 20 ms inclusive via `saveData()`
on tab entry (`checkAndReplenishLowStock`) plus `renderGroceryListContent` 35 ms.

## Ranked fixes

Hard Rule surface = Firestore/sync/storage, `saveData()` / `cloudReady` guard, tombstones, auth, security, or
`:root` CSS / recipe-id `onclick` quoting (CLAUDE.md Hard Rules, risk-gated merge D-032). Estimates are for the mobile
profile and are unmeasured.

| # | Fix | Targets | Est. gain (mobile) | Risk | Hard Rule surface? |
|---|---|---|---|---|---|
| 1 | `content-visibility: auto` with `contain-intrinsic-size` on `.recipe-card` (and `.pi-item`): the browser skips style/layout of off-screen cards | Recipes layout 515 ms; Fridge layout 95 ms | Recipes about -300 to -400 ms (to roughly 250-350 ms); Fridge about -40 ms | Low. CSS only. Watch scroll-height jumps, in-page find, and tests that scroll to a card | No (do not touch the `:root` block, rule 7) |
| 2 | Skip the rebuild when nothing changed: keep the rendered list and only rebuild when a render signature (recipes, filters, quick chip, any pantry/price input to card cost and fallback nutrition) changes | Recipes script + layout on every repeat visit | Repeat visits to under 100 ms (script about 85 ms, layout about 0); first visit unchanged | Medium. A missed dependency shows stale cost/nutrition on a card | No directly, but it reads pantry/price state; keep it read-only. Not a storage write |
| 3 | Render the first N cards (for example 12) and append the rest on scroll via `IntersectionObserver` or idle callbacks | Recipes first-visit layout and `cloneNode` | Recipes about -400 ms (layout 515 to about 80 ms, `cloneNode` 34 to about 5 ms); first visit under 150 ms | Medium. Search, filter and count behaviour, "scroll to the card I just edited", tests that count `.recipe-card` | Only the existing quoted-id `onclick` markup must be preserved (rule 3) |
| 4 | Do not compute cook suggestions on the Recipes tab entry (`renderCookSuggestions` / `getCookableRecipes`): defer to idle or cache by pantry signature | Recipes script about 22 ms | About -20 ms | Low-medium. Suggestion panel could flash or lag | No |
| 5 | Build each pantry row's hidden edit panel on first expand instead of on every render (`togglePantryExpand` fills `piexp-<id>`) | Fridge script (`renderPantryContent` 84 ms self) and DOM (5,000 nodes) | About -50 to -70 ms; Fridge to roughly 130-160 ms | Medium. Many inline `onchange` handlers with ids move into the lazy builder; `updatePantryQty` etc. must still run through `saveData()` unchanged | Touches id-quoted handlers (rule 3); does not change `saveData()` |
| 6 | Compute `pantryDateSignal` once per item per render and reuse it (banner counts, clear-expired button, `buildPantryItem`) | Fridge about 10-15 ms | About -10 ms | Low | No |
| 7 | Slim the card DOM (about 110 nodes per card: five quick-serving buttons, nutrition grid, storage lines) by deferring the serving and nutrition controls until the card is opened | Recipes layout and clone cost on every visit | About -150 to -250 ms on its own (fewer nodes to lay out and clone) | Medium-high. Visible UI change, needs `ui-design` review and QA | rule 3 handlers move |
| 8 | Grocery: avoid `saveData()` on tab entry when `checkAndReplenishLowStock()` changed nothing material (`canonicalSyncJSON` and `saveToFirestore` cost about 20 ms) | Grocery about -15 to -25 ms | Not needed for the target (Grocery is about 100 ms) | **High** | **Yes: `saveData()` / cloud write guard**; red zone, held for owner merge; recommend not doing this for performance alone |

Suggested combination to reach < 100 ms on the mobile profile: Recipes needs #1 plus #3 (or #2 for repeat visits);
Fridge needs #5 plus #6 plus #1. Both are estimates until built and measured with the same harness.

## Proposed follow-up tasks (proposed only, not built, not in `TASKS.md`)

1. **PERF-TAB-1 (Low risk, `done` gate):** CSS `content-visibility` on `.recipe-card` and `.pi-item`; measure with
   `tab-hotspots.mjs` before and after; `ui-design` visual QA at 390 px and 200 % text.
2. **PERF-TAB-2 (Medium):** progressive card rendering for Recipes (first 12, rest on scroll/idle), keeping search,
   filters, count, quoted ids and edit-then-scroll behaviour; update tests that count cards.
3. **PERF-TAB-3 (Medium):** lazy pantry-row edit panels plus one `pantryDateSignal` evaluation per item; keep every write
   path through `saveData()` unchanged; add a test that expand-then-edit still persists.
4. **PERF-TAB-4 (Medium):** unchanged-tab render signature for Recipes (#2) and deferral of cook suggestions (#4).
   Only after #1-#3 are measured, since it adds correctness risk.
5. **Not recommended now:** #7 (UI redesign) and #8 (`saveData()` on Grocery entry; red zone). Record #8 as a known
   observation only.

Open question for the owner (no decision needed to proceed with PERF-TAB-1): is a first-visit Recipes switch of 250-350 ms
on a 4x-throttled phone acceptable, or must every first visit be under 100 ms (which needs #3 as well)?

## Reproduce

```
node tools/perf/profile.mjs --runs 3 --idle-ms 20000 --hotspots
node docs/perf-tab-switch/tab-hotspots.mjs --runs 3 --reps 5 --idle-ms 0 --out docs/perf-tab-switch/tab-hotspots.json
```

Both serve the working tree on loopback, abort every non-loopback request and use a fake in-page Firebase. No
production access, no credentials, no private data.
