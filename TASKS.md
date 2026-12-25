# Tasks

### AP-MP-20261224-103 · Mobile Plan By day: 44px "✓ Cooked" button
status: review
owner: autopilot
source: discovery (usability) proposal; .autopilot/TASK.md
depends-on: none
risk: Low (CSS only)
objective: The "✓ Cooked" button on a filled day slot is 21px high on phones, inside a slot with its own tap action. Make it at least 44px high.
files: style.css, tests/mobile-tap-targets.spec.js, sw.js (shell manifest)
acceptance:
  - [x] At 390x844 every .slot-cooked-btn has a tap area at least 44px high that does not overlap the slot's remove button or the next slot
  - [x] Tapping anywhere in that area opens the portions dialog, not the slot's own action
  - [x] Desktop layout is unchanged; a local Playwright test asserts the hit area
constraints: CSS only for the app; branch only; no push, merge, deploy or release without a separate owner yes.
verification: npx playwright test --project=local tests/mobile-tap-targets.spec.js; npm test
### AP-MP-20261224-108 · Recipes at 320px: stop the 16px sideways overflow from the card grid
status: review
owner: autopilot
source: discovery (backlog) proposal; .autopilot/TASK.md; owner approved 2026-12-25 (build and review only, no release without a separate yes)
depends-on: none
risk: Low (CSS only; the sw.js change is the generated shell manifest)
objective: On a 320px phone the Recipes cards reach 336px and the page scrolls sideways. Make the cards fit, with no change at wider widths.
files: style.css, tests/recipes-header-mobile.spec.js, sw.js (shell manifest), TASKS.md, CHANGELOG.md, TEST_REPORT.md
acceptance:
  - [x] At 320px on Recipes, documentElement.scrollWidth does not exceed innerWidth and every .recipe-card ends within the viewport
  - [x] Card widths and column counts at 390, 768 and 1280px are unchanged
  - [x] A local Playwright spec covers 320px and fails on the old style.css
  - [x] Shell manifest regenerated with tools/update-shell-manifest.mjs
constraints: branch only; no push, merge or deploy.
verification: npx playwright test --project=local tests/recipes-header-mobile.spec.js; npm test

### AP-MP-20261224-082 · Mobile Price Book: tappable store remove button and price fields
status: done
owner: autopilot
source: discovery (usability) proposal; .autopilot/TASK.md
risk: Low (CSS only)
objective: On phones, give the Price Book store-remove button a 44px hit area and make the price and unit fields at least 44px high with 16px text.
files: style.css, tests/price-book-mobile-targets.spec.js, sw.js (shell manifest)
acceptance:
  - [x] At 390x844 each .ingcat-store-remove has a hit area of at least 44x44px that does not overlap a neighbouring chip's remove button or the + Add Store button
  - [x] At phone width .ingcat-price-input and .ingcat-unit-select are at least 44px high with at least 16px text
  - [x] Desktop layout of the Price Book is unchanged; no horizontal overflow at 390px
  - [x] A local Playwright test asserts the sizes and fails on the old CSS; saving a price and removing a store still persist through saveData()
constraints: CSS only for the app; no push, merge or deploy.
verification: npx playwright test --project=local price-book-mobile-targets; npm test

### AP-MP-20261224-081 · Kitchen: 44px cooked-meal Fridge/Freezer toggle on phones
status: done
owner: autopilot
source: discovery (usability) proposal; .autopilot/TASK.md
depends-on: none
risk: Low (CSS only)
objective: The Fridge/Freezer segments on a cooked-meal card are 22px high and save on one tap. Make each at least 44px high on phones.
files: style.css, tests/cooked-storage-toggle-tap-target.spec.js, sw.js (shell manifest)
acceptance:
  - [x] At 390x844 both .cooked-storage-toggle buttons on every cooked-meal card are at least 44px high; the local spec fails on the old CSS
  - [x] The date input, protein select, Used 1 and Done do not overlap the toggle; no horizontal overflow at 390px, also at 200% text
  - [x] Active button and what a tap saves are unchanged; no JS change
  - [x] The prepared-flavor storage toggle is not regressed
constraints: CSS only for the app; branch only; no push, merge or deploy.
verification: npx playwright test --project=local tests/cooked-storage-toggle-tap-target.spec.js; npm test

### AP-MP-20261224-083 · Allow pinch-zoom on phones and keep every field at 16px
status: done
owner: autopilot
source: discovery (usability) proposal; .autopilot/TASK.md
depends-on: none
risk: Low (viewport meta and CSS only)
objective: Remove the viewport zoom lock without introducing iOS focus auto-zoom.
files: index.html, style.css, tests/mobile-zoom.spec.js, sw.js (shell manifest)
acceptance:
  - [x] The viewport meta has no user-scalable=no or maximum-scale=1.0
  - [x] At 390x844 every visible text, number and date input, select and textarea on all tabs and modals computes to at least 16px
  - [x] No horizontal overflow at 390px on any tab
  - [x] A local Playwright test covers both; sw.js shell manifest regenerated and npm test passes
  - [ ] Owner verification: pinch-zoom and field focus on a real iPhone and a real Android phone
constraints: branch only; no push, merge or deploy.
verification: npx playwright test --project=local tests/mobile-zoom.spec.js; npm test

### AP-MP-20261224-092 · Mobile Kitchen at 200% text: keep ingredient names visible
status: done
owner: autopilot
source: discovery (backlog) proposal; .autopilot/TASK.md
depends-on: none
risk: Low (CSS only)
objective: At 200% text on a phone the quantity and freshness badge took the whole Kitchen row and the ingredient name had zero width. Let the row wrap so the name stays readable.
files: style.css, tests/kitchen-large-text.spec.js, sw.js (shell manifest)
acceptance:
  - [x] At 360px and 390px with 200% root text every Kitchen row shows its full name, quantity and freshness badge, with no horizontal page overflow
  - [x] At 100% text on phone and desktop the row layout is unchanged
  - [x] A local spec fails before the change and passes after; rows stay at least 44px tall
  - [x] No change to food-safety labels, date calculations or stored data; shell manifest regenerated
constraints: branch only; no push, merge or deploy.
verification: npx playwright test --project=local tests/kitchen-large-text.spec.js; npm test

### AP-MP-20261224-090 · Recipe-import Worker: allow public fc*/fd* hostnames and block the remaining non-public address forms
status: done
owner: autopilot
source: discovery (backlog) proposal; .autopilot/TASK.md
depends-on: none
risk: High (Worker URL safety check)
objective: Apply IPv6 range checks to IPv6 literals only, and block fe80::/10, ::127.0.0.1, 64:ff9b::7f00:1 and 100.64.0.0/10.
files: workers/recipe-import/src/index.js, workers/recipe-import/test/recipe-import.node.js
acceptance:
  - [x] fda.gov, fdc.nal.usda.gov and fcbarcelona.com pass validation when they resolve to public addresses
  - [x] A CNAME answer beginning with fc or fd does not block a host whose A/AAAA records are public
  - [x] fc00::/7, fe80::/10, ::127.0.0.1, 64:ff9b::7f00:1 and 100.64.0.0/10 are blocked as URL literals and as DNS results
  - [x] Previously blocked addresses stay blocked; existing public cases stay allowed
  - [x] New Worker tests fail before the fix and pass after it; the Worker suite passes
  - [x] No deployment
constraints: branch only; no push, merge or deploy.
verification: npm run test:worker

### OWN-MP-261224174522 · Bridge duplicate-request test: independent of request order
status: done
owner: autopilot
source: owner request (orchestrator chat); .autopilot/TASK.md
depends-on: none
risk: Low (test only)
objective: The duplicate-requestId test assumed the first payload always wins. It failed once on a busy PC, and CI now runs this suite.
files: workers/conversational-bridge/test/request-capacity.node.js
acceptance:
  - [x] Either payload may win; the test still asserts one stored request, one real write, replays for the winner's callers and request_id_reused for every caller of the losing payload
  - [x] The test fails if the hash check is removed, or if both payloads are accepted
  - [x] The test passes 30 times in a row, including runs in parallel, and npm run test:bridge passes
  - [x] No file outside the test and the task logs changes
constraints: test only, no Worker code; branch only; no push, merge or deploy.
verification: npm run test:bridge

### AP-MP-20261224-099 · Test that planned batches survive sign-in and JSON import merges
owner: autopilot
status: done
source: discovery (test-gaps) proposal; .autopilot/TASK.md
depends-on: none
risk: Low (tests only)
objective: Guard the two mergePlannedBatches() calls (mergeCachedHouseholdEdits and prepareSnapshotChange).
files: tests/signin-merge-household.spec.js
acceptance:
  - [x] Sign-in: a device-only and a cloud-only batch are both in AppState, localStorage and the fake cloud after the autosave
  - [x] For a batch id on both sides with different servings, the cloud value wins
  - [x] Import: a file with one new batch and one existing id keeps the existing servings, adds the new one, and both survive a reload
  - [x] The sign-in and import assertions each fail when the matching mergePlannedBatches call is removed (recorded in TEST_REPORT.md, then reverted)
  - [x] No application code changes
constraints: tests and evidence only; branch only; no push, merge or deploy.
verification: npx playwright test --project=local tests/signin-merge-household.spec.js

### AP-MP-20261224-100 · Test that Day Copy/Paste and Save Week persist across reload
status: done
owner: autopilot
source: discovery (test-gaps) proposal; .autopilot/TASK.md
depends-on: none
risk: Low (test only)
objective: Cover copy/paste day and Save Week, which no spec exercised.
files: tests/plan-copy-template.spec.js
acceptance:
  - [x] Copy Monday, paste to Tuesday through the UI buttons: Tuesday equals Monday (all slots and snacks) after a reload
  - [x] After pasting, changing the source day's snacks does not change the pasted day
  - [x] Cancel leaves every day unchanged and removes the Paste buttons
  - [x] Save Week through the UI, clear the week, reload, Load Saved Week: the saved slots return
  - [x] The persistence assertions fail when saveData() is temporarily removed from pasteDayInto (recorded in TEST_REPORT.md, then reverted)
  - [x] No application code changes; the tests describe current paste-replaces behaviour
constraints: no application code changes; no push, merge or deploy.
verification: npx playwright test --project=local tests/plan-copy-template.spec.js; npm test

### AP-MP-20261224-085 · Shell manifest: npm script and deploy steps that include sw.js
status: done
owner: autopilot
source: discovery (workflow) proposal; .autopilot/TASK.md
depends-on: none
risk: Low (docs, one npm script, one assertion message)
objective: Make shell manifest regeneration one named command and put it in the instructions agents and the operator follow.
files: package.json, CLAUDE.md, AGENTS.md, TESTING.md, tests/app-shell-update.spec.js
acceptance:
  - [x] package.json has a `manifest` script that runs node tools/update-shell-manifest.mjs
  - [x] CLAUDE.md Deploy section runs the script and stages sw.js
  - [x] AGENTS.md and TESTING.md say when to run it, including after merging branches that both changed shell assets
  - [x] The drift assertion message in tests/app-shell-update.spec.js names the npm script
  - [x] npx playwright test --project=local tests/app-shell-update.spec.js passes
constraints: branch only; no push, merge or deploy.
verification: npm run manifest leaves sw.js unchanged; npx playwright test --project=local tests/app-shell-update.spec.js

### AP-MP-20261224-086 · Release smoke: verify every shell asset and allow an app-only run
status: done
owner: autopilot
source: discovery (workflow) proposal; .autopilot/TASK.md
depends-on: none
risk: Low (release tooling and tests only)
objective: Make a passing release smoke cover every shell asset, and let it run without a Worker URL.
files: tools/release-readiness-smoke.mjs, tools/update-shell-manifest.mjs, tests/release-readiness.spec.js
acceptance:
  - [x] The checked asset list comes from the list in tools/update-shell-manifest.mjs plus sw.js
  - [x] An explicit app-only option needs no Worker URL and reports the Worker/OAuth checks as not run; the Worker checks are unchanged by default
  - [x] Explicit read-only authorization is still required; requests stay GET-only with credentials omitted
  - [x] tests/release-readiness.spec.js covers a stale shared/shoppingRead.js and the app-only run with a fake fetch; no live URL is contacted
constraints: branch only; no push, merge or deploy; no live smoke run.
verification: npx playwright test --project=local tests/release-readiness.spec.js; npm test

### AP-MP-20261224-087 · Archive old STATUS.md entries so session startup reads only current state
status: done
owner: autopilot
source: discovery (workflow) proposal; .autopilot/TASK.md
depends-on: none
risk: Low (docs only; one-time move under the "never edit past entries" convention, needs owner approval to merge)
objective: Keep STATUS.md to the header and recent entries; move older entries verbatim to docs/STATUS_ARCHIVE.md.
files: STATUS.md, docs/STATUS_ARCHIVE.md
acceptance:
  - [x] STATUS.md keeps the header and the most recent entries and is under 30 KB
  - [x] All older entries are moved unchanged to docs/STATUS_ARCHIVE.md, linked from STATUS.md; old plus new content accounts for every original line
  - [x] STATUS.md header states when and how to rotate
  - [x] run-claude.ps1 and Dispatch-Commands.ps1 are not run; their STATUS.md readers are checked statically
constraints: branch only; no push, merge or deploy.
verification: line-for-line reconstruction of the original from the two files; byte size; static search of the scripts.

### AP-MP-20261224-079 · Test that Price Book, hack, ingredient and nutrition-goal edits survive an immediate reload
status: done
owner: autopilot
source: discovery (test-gaps) proposal; .autopilot/TASK.md
depends-on: none
risk: Low (test only)
objective: Guard Hard Rule 5 (persist through saveData()) for 11 user actions that no test covered.
files: tests/user-edit-persistence.spec.js, TASKS.md, CHANGELOG.md, TEST_REPORT.md
acceptance:
  - [x] A table-driven local spec drives each of the 11 actions with synthetic data, reloads at once, and asserts the add, edit or delete is still in effect
  - [x] Each case fails when saveData() is removed from its action (mutation run recorded in TEST_REPORT.md)
  - [x] No change to app.js; npx playwright test --project=local passes
constraints: branch only; no push, merge or deploy.
verification: npx playwright test --project=local
### AP-MP-20261224-064 · Mobile Kitchen: 44px tap area on the tap-to-cycle staple level pill
status: done
owner: autopilot
source: discovery (usability) proposal; .autopilot/TASK.md
risk: Low (CSS only)
objective: Give #pantry-list button.pt-level a 44x44 tap area on phones without changing its look or behaviour.
files: style.css, tests/mobile-tap-targets.spec.js, sw.js (shell manifest)
acceptance:
  - [x] At 390x844 every #pantry-list button.pt-level has a tap area at least 44px high and 44px wide
  - [x] Spec measures the rendered controls at 390x844 with synthetic data using a local server only
  - [x] Desktop (1280px) sizing is unchanged and there is no horizontal overflow at 390px
  - [x] The generated shell manifest in sw.js is regenerated and npm test passes
constraints: CSS only for the app; no push, merge or deploy.
verification: npx playwright test --project=local mobile-tap-targets; npm test
### AP-MP-20261224-065 · Mobile Home: make the "Cook this" recipe rows real tap targets
status: done
owner: autopilot
source: discovery (usability) proposal; .autopilot/TASK.md
depends-on: none
risk: Low (CSS only)
objective: Give .dash-cook-item a 44px minimum height on phones, absorbing the row padding.
files: style.css, tests/mobile-tap-targets.spec.js, sw.js (shell manifest)
acceptance:
  - [x] At 390x844 every .dash-cook-item is at least 44px high
  - [x] The "Buy <item>" link stays separately tappable and does not overlap the recipe button
  - [x] Spec measures the rendered controls at 390x844 with synthetic data using a local server only
  - [x] Desktop (1280px) sizing is unchanged and there is no horizontal overflow at 390px
  - [x] sw.js shell manifest regenerated and npm test passes
constraints: branch only; no push, merge or deploy.
verification: npx playwright test --project=local tests/mobile-tap-targets.spec.js; npm test
### AP-MP-20261224-074 · Mobile startup: shorten the first Home render's main-thread block
status: review
owner: autopilot
source: discovery (performance) proposal; .autopilot/TASK.md
risk: Low (render timing and CSS; no data, sync or food-safety rule change)
objective: Find why the longest mobile startup task grew with the Home command center and reduce it without changing what Home shows.
files: app.js, style.css, sw.js (shell manifest), tests/home-first-paint.spec.js
acceptance:
  - [x] Cause named with trace evidence in TEST_REPORT.md
  - [x] Median warm and cold max long task at or below 350 ms on the mobile profile, or the remainder explained
  - [ ] Median warm total long-task time at or below 620 ms, with a same-machine baseline recorded (NOT MET: warm 662 ms; accepted by the owner 2026-12-25 for the shorter longest task, see TEST_REPORT.md)
  - [x] Home content, filters, search, actions and 44px targets unchanged; npm test passes
constraints: no Firestore, sync, storage or food-safety rule change; no push, merge or deploy.
verification: node tools/perf/profile.mjs --runs 3 --profiles mobile; npm test

### OWN-MP-TESTPORT-20261224 · Tests: let each worktree run the local Playwright suite on its own port
status: done
owner: autopilot
source: owner request (orchestrator chat); .autopilot/TASK.md
risk: Low (test tooling only)
objective: Let LOCAL_APP_PORT set the local suite's port (default 47813) so two worktrees can test at the same time.
files: playwright.config.js, tests/home-favorites-air-fryer.spec.js, tests/release-hardening.spec.js, tests/reliability-recovery-v1.spec.js
acceptance:
  - [x] Two worktrees run the local suite at the same time on different ports, and each one tests its own files
  - [x] With no port set, everything runs on 47813 as before and the full test suite passes
constraints: test tooling only; no app code changes; reuseExistingServer stays false.
verification: npm test with no port set; the three specs run concurrently from two checkouts on different ports.
### OWN-MP-261224035836 · Price Book: escape imported pantry, unit and ingredient values before innerHTML
status: done
owner: autopilot
source: owner request (orchestrator chat); .autopilot/TASK.md
risk: Medium (security fix, render-only; no storage or sync change)
objective: Imported or synced values must not run script when the Price Book (renderIngredientsTab, showPantryAddRow) renders or its controls are used.
files: app.js, tests/xss-price-book-import.spec.js, sw.js (shell manifest)
acceptance:
  - [x] Hostile pantry ids, quantities, units, store names and custom ingredient ids and units run no script in the Price Book, including after reload; the test fails on the old code
  - [x] Names and units with apostrophes display correctly; Remove, + Pantry, Edit, Delete and price saving work
  - [x] npm test passes
constraints: escape at render time only; stored data unchanged; no duplicate of AP-MP-20261224-056 Kitchen changes; no push, merge or deploy.
verification: npx playwright test tests/xss-price-book-import.spec.js --project=local; npm test
### AP-MP-20261224-062 · Persist Shop "Clear List"
owner: autopilot
status: done
source: discovery (test-gaps) proposal; .autopilot/TASK.md
depends-on: none
files: app.js, tests/grocery-clear-persistence.spec.js (sw.js regenerated manifest only)
objective: clearGroceryList() must persist the cleared list through saveData().
acceptance:
  - [x] After Clear List and confirm, a reload shows no cleared items (manual and plan-generated rows not regenerated by a later plan change)
  - [x] With a synthetic signed-in cloud stub, the cleared list reaches the cloud document through saveData() and a later snapshot does not restore the rows
  - [x] Cancelling the dialog leaves the list and storage unchanged
  - [x] Pantry stock already added by checked items is not changed by clearing
  - [x] The new local spec fails on the current code and passes after the fix
constraints: branch only; no push, merge or deploy.
verification: npx playwright test tests/grocery-clear-persistence.spec.js --project=local; npm test
### AP-MP-20261224-061 · Delete recipe does nothing for recipes with numeric ids
status: done
owner: autopilot
source: discovery (test-gaps) proposal; .autopilot/TASK.md
risk: High (recipe deletion feeds tombstones and saveData(); red zone under D-032, so approval lands as `approved`)
objective: Compare recipe ids as strings in deleteRecipe(), clear the deleted recipe from weekly-plan slots, snacks and planned batches, and delete its photo only when the recipe is removed.
files: app.js, tests/recipe-delete.spec.js, sw.js (shell manifest)
acceptance:
  - [x] Card Delete removes add-form, CSV-imported, draft-imported and string-id recipes, immediately and after reload, with a recipes tombstone
  - [x] Plan slots and snacks holding the id as number or string are cleared; other slots unchanged
  - [x] A photo is deleted only when its recipe is removed
  - [x] New spec fails before the fix and passes after; ids stay quoted in handlers (Hard Rule 3)
constraints: branch only; no push, merge or deploy; local tests with synthetic data.
verification: npx playwright test --project=local tests/recipe-delete.spec.js; npm test

### AP-MP-20261211-039 · Shop list: 44px tap targets for suggestion dismiss and "Not anymore?"
status: done
owner: autopilot
source: discovery (usability) proposal; .autopilot/TASK.md
risk: Low (CSS only)
objective: Give .grocery-dismiss-btn and .grocery-not-have-btn a 44px hit area on phones without changing their look much.
files: style.css, tests/grocery-tap-targets.spec.js, sw.js (shell manifest)
acceptance:
  - [x] At 390x844 both controls measure at least 44x44 via getBoundingClientRect
  - [x] Tapping either control does not toggle the row's checked state
  - [x] No horizontal overflow on the Shop tab at 390px
  - [x] Existing local Playwright specs still pass
constraints: CSS only for the app; no push, merge or deploy.
verification: npx playwright test --project=local grocery-tap-targets; npm test

<!-- ═══════════════════════════════════════════════════════
     TASK-121 · Performance optimization (owner GOAL 2026-12-07)
     Risk: High (touches saveData autosave, realtime listener, startup load order, sw.js) · Execution: solo
     ═══════════════════════════════════════════════════════ -->

### TASK-122-CHRONA · Study: ChronaSense performance architecture, what fits Meal Prep
status: done
owner: autopilot (research; no app code)
source: TASK-122 "required before any implementation" item 2
depends-on: none
files: planning/TASK-122-CHRONASENSE-STUDY.md
acceptance:
  - [x] Study covers startup, cache ownership, account scoping, sync/reconciliation, diagnostics, with ChronaSense file and function names and a fit verdict plus reasons
  - [x] Explicitly covers account-scoped local cache, startup from cache, write queue/offline replay, conflict handling, performance diagnostics
  - [x] No personal data, credentials or Life Ledger content; code citations only
  - [x] Nothing in the ChronaSense snapshot modified
constraints: read-only reference; no app code, deploy or push. Does not change TASK-122's own status.
verification: every cited ChronaSense file/function checked present in the snapshot (grep).
### TASK-122-FEAS · TASK-122 feasibility study: when each performance target is achievable
status: done
owner: autopilot (owner-authorized 2026-12-09, branch auto/TASK-122-FEAS only)
source: TASK-122 'required before any implementation' item 1
risk: Low (research only; no app code, no production contact)
objective: State, with measurements, the device / authentication / network conditions under which each TASK-122 target is achievable (warm < 500 ms, cold < 2 s, navigation and recipe search < 100 ms, zero unnecessary idle saves) and where it is not achievable without unacceptable data-integrity risk.
files: planning/TASK-122-FEASIBILITY.md, planning/perf-feasibility/**
acceptance:
  - [x] Matrix target x condition with measured value and yes/no/only-with-architecture-change
  - [x] Every number reproducible from a recorded command; raw outputs under planning/perf-feasibility/
  - [x] Dominant cost identified, with evidence, for each failing cell
  - [x] Synthetic data and local servers only; app.js, sw.js, index.html, style.css unchanged
constraints: read-only with respect to app code; 3-5 runs per cell, median reported.
verification: re-run one measurement and confirm it reproduces within noise.
### TASK-122-ARCH · TASK-122 architecture design: account-scoped local-first startup and P0 contamination fix
status: done
owner: autopilot (owner-authorized 2026-12-09, branch auto/TASK-122-ARCH only)
source: TASK-122 'required before any implementation' items 3-4; inputs: reviewed branches
  auto/TASK-122-FEAS (planning/TASK-122-FEASIBILITY.md) and auto/TASK-122-CHRONA
  (planning/TASK-122-CHRONASENSE-STUDY.md)
risk: Low for this task (design document only; no app code). The design it proposes is High / red zone.
objective: Write the TASK-122 architecture design: P0 cross-account local data contamination;
  account-scoped local-first startup; cache ownership (account, guest, signed-out); migration of existing
  device copies without losing unsynced edits or guest data; offline writes and replay; account switching
  with saves in flight; cloud reconciliation (stale saves vs newer MCP changes, tombstones); hanging saves;
  food-safety freshness while showing cached data; service-worker interaction and rollback; Recipes/Kitchen
  rendering. Address TASK-121 findings R1-R6, F1-F8, G1-G7, H1-H6, U1-U6 and D-104.
files: planning/TASK-122-ARCHITECTURE.md
acceptance:
  - [x] planning/TASK-122-ARCHITECTURE.md covers every area in the objective, each with failure modes and
        how the design prevents data loss
  - [x] States which targets the design can meet under which conditions, citing the feasibility study
  - [x] Migration and rollback plan; implementation split into small, independently reviewable tasks
        (proposed only; not queued)
  - [x] Respects D-001, Firebase Spark, Hard Rules 5 and 6; no new backend or paid service
  - [x] No code changes; TASKS.md entry and CHANGELOG.md evidence on the branch
constraints: design only; implementation gated on independent architecture review and owner approval.
verification: each TASK-121 finding ID is addressed or explicitly out of scope with a reason (finding map
  in the design); `git diff --name-only main...HEAD` shows no app code.
rework round 1 (review R20261210T165617Z-312f4d): (1) §14 item-by-item table for every D-104 'Not ported'
  entry, with the owner-approval requirement for superseding D-104; (2) §8.3/§9 re-claim into a non-empty
  slot is a merge, mirror write re-claims an unclaimed old-build write first; both in §8.4 and T2/T9 scope.

### TASK-122 · Performance and data integrity follow-up: account-scoped local-first startup
status: todo
owner: Claude (architecture and review); builder assigned only after the architecture review passes
source: owner direction 2026-12-09, after the TASK-121 release. The performance initiative stays open.
risk: High (device storage, sign-in merge, sync, boot order, service worker). D-032 gate `approved`
  (held). Solo; never chained.
objective: Fix cross-account local data contamination, then design and (after architecture review)
  build a safe account-scoped local-first startup that can meet the original targets without
  sacrificing data integrity.
priorities:
  - P0: Eliminate cross-account local data contamination. Today the single device copy is unioned
    into whichever account signs in next (ROADMAP Known Issue; TASK-121 reviews V3). Needs an
    upgrade path for existing device copies that never loses unsynced edits or guest data.
  - P1: Safe, account-scoped local-first startup architecture (replaces withdrawn TASK-121 P4, see
    D-104 and the five rounds of TASK-121 findings in REVIEW.md: R1-R6, F1-F8, G1-G7, H1-H6, U1-U6).
  - P1: A cloud save that never settles must not block live updates indefinitely (TASK-121 should-fix).
  - P2: Recipes and Kitchen tab rendering (mobile 357 ms / 175 ms after TASK-121).
  - Also: extend the service-worker scope test to project subpath, query-string and offline cases;
    add an automated rollback test to the released shell (TASK-121 final review should-fixes 2-3);
    bridge `shared/shoppingRead.js` caches vs TASK-120's per-request cache rule.
targets (unchanged from TASK-121): warm startup < 500 ms; cold startup < 2 s; navigation and recipe
  search < 100 ms; zero unnecessary idle saves.
required before any implementation:
  - [ ] Feasibility: state the device, authentication and network conditions under which each target is
        achievable (for example: returning signed-in user, warm service-worker cache, mid-range phone,
        offline / slow 4G / fast network), measured with tools/perf on synthetic data and, where the
        owner verifies, on real devices. Say plainly where a target is not achievable without
        unacceptable risk.
  - [ ] Study the ChronaSense performance architecture for reusable patterns (startup, cache ownership,
        sync, diagnostics). Record what fits this app and what does not; do not copy it wholesale.
  - [ ] Architecture design covering: cache ownership (per account, guest, signed-out), migration of
        existing device copies, offline writes and their replay, account switching (including saves
        in flight), cloud reconciliation (stale saves vs newer MCP changes, tombstones), food-safety
        freshness while showing cached data, service-worker interaction and rollback.
  - [ ] Independent architecture review (fresh reviewer, provider-independent) approves the design
        before any builder starts. Owner approves the design.
constraints: no new backend or paid service (Firebase stays on Spark); no rewrite; no framework or build
  step (D-001); Hard Rules 5 and 6 (saveData, cloudReady read-before-write) unchanged in spirit;
  the 20 V2.1 MCP tools, household data, recipes and flavors preserved; offline operation and recovery
  preserved; never show stale food-safety information as current; data integrity over speed.
verification: per phase, mobile and desktop measurements (>= 5 runs, median and range), npm test,
  test:bridge, test:worker, test:ledger-contract, stale-save suites, upgrade and rollback specs, an
  independent review, and owner real-device checks before release.

### TASK-121 · Meal Prep performance: fast startup, responsive interactions, no idle writes
status: done
owner: Codex builder on branch perf/task-121 (from perf/task-121-baseline); separate fresh independent reviewers
source: owner-direct GOAL "Meal Prep Performance Optimization" 2026-12-07. Strictly performance: no
  feature, UX or data-model change beyond the minimal freshness/sync indicator the goal requires.
objective: Make startup local-first and non-blocking, remove redundant CPU work on render and input
  paths, and stop household writes when nothing changed, without any behavior or safety regression.
evidence: planning/MEAL-PREP-PERF-BASELINE.md (measured baseline, hotspots, method). Harness:
  `node tools/perf/profile.mjs --ref <sha|working> [--runs 5] [--hotspots]` (mobile 390x844, 4x CPU,
  9 Mbps/70 ms; desktop) and `node tools/perf/live-thirdparty.mjs` (signed-out public site only).
files: shared/shoppingRead.js, shared/foodSafety.js (pure memoization only), app.js, index.html, sw.js,
  style.css (font-display only), tools/perf/*, new/updated tests under tests/ and bridge tests if the
  shared module changes; root owns STATUS/TASKS/docs/planning.
acceptance:
  - [ ] P1 CPU: memoize pure ingredient-name work in shared/shoppingRead.js (normalizeIngredientName,
        ingredientNameSegments, ingredientMatchWords, ingredientNamesMatch) keyed by exact raw string,
        bounded size, returning values callers cannot mutate into the cache. Cache Intl date
        formatters (formatShortDate and similar) per options. Results byte-identical: equivalence
        tests over the full INGREDIENT_DB names/aliases and synthetic recipe/pantry names, and bridge
        shopping-read parity tests unchanged and passing.
  - [ ] P2 Idle writes: the 30 s interval must not write when nothing meaningful changed. Compare a
        canonical payload (excluding lastSaved/lastUpdated/version) with the last committed one.
        Keep retry of pending/failed saves, the 'online' retry, every explicit saveData() call site
        and the transactional stale-save merge exactly as now. Realtime echo of this device's own
        write must not trigger saveToLocalStorage + re-render when nothing changed.
  - [ ] P3 Freshness truth: removing the periodic saveData() must not stop periodic re-evaluation of
        time-sensitive food-safety verdicts. Re-evaluate badges/banners/attention on a timer, on
        visibilitychange/focus and at local-day rollover, with no household write.
  - [ ] P4 Local-first startup: once auth reports a user whose uid matches a uid-tagged local cache,
        render Home from that cache immediately with a truthful "saved copy · syncing" indicator,
        then reconcile with the cloud as today. The cloudReady write guard, read-before-write,
        account isolation (never show another account's cache) and the sign-in union merge remain
        unchanged. Food-safety verdicts are computed against the current clock on every render.
        No cache-before-auth rendering for a different or unknown account.
  - [ ] P5 Lazy secondary screens: startup and cloud load render Home and badges only; other tabs
        render on entry (or when marked dirty), with identical content to today on entry.
  - [ ] P6 Shell loading: Firebase SDK and chart.min.js must not block first render (chart loaded
        on demand by Nutrition). Service worker serves the app shell from cache immediately with
        background revalidation, and activates a new deploy without leaving a user on old code for
        more than one launch; coordinated asset set and cache generation are bumped together.
        Offline launch keeps working. font-display: swap on the existing font.
  - [ ] Targets (engineering targets, report actuals): warm usable < 500 ms, cold < 2 s
        (representative mobile profile), tab switch < 100 ms, recipe search keystroke < 200 ms,
        zero household writes in a 65 s unchanged idle window. Report before/after with the harness
        on synthetic data, mobile and desktop, >= 5 runs, median and range.
  - [ ] Optional lightweight startup diagnostics (ChronaSense TASK-063 pattern): device-local marks
        for the last launches, never synced, read-only display in an existing settings/sync area.
  - [ ] All existing gates pass: npm test (local suite), test:bridge, test:ledger-contract,
        test:worker, stale-save suites (release-readiness, concurrent-pantry-save,
        concurrent-ready-food-save, meal-consumption-durability, cook-depletion-tombstones);
        node --check; git diff --check. No test weakened or deleted.
constraints:
  No Worker/MCP, Firestore rules, data schema or bridge contract change (20 V2.1 tools untouched).
  No production access, household reads/writes, merge, push to main or deploy. No paid service or
  new infrastructure. Do not change food-safety rules or thresholds. Commit in small steps per
  P-item with measured results in CHANGELOG.md/TEST_REPORT.md.
verification:
  Harness before (ref 0679ca8) vs after (branch head), mobile+desktop, 5 runs; hotspots after.
  Offline launch, account switch, stale-save, midnight-rollover freshness tests.

### TASK-120 · V2.1 authoritative recipe, flavor and shopping reads
status: approved
note: reconciled 2026-12-25 (AP-MP-20261225-125): code is on origin/main (PR #10, 47e97f1) and deployed. Waits for the owner's authenticated ChatGPT acceptance (planning/MEAL-PREP-V21-PRODUCTION.md); no pass is recorded.
release: DEPLOYED 2026-12-05 under owner approval. main 47e97f1 (PR #10), Worker 249d1cc6 at
  100%, rollback 162d32de. Public smoke PASS. Owner authenticated ChatGPT acceptance pending;
  see planning/MEAL-PREP-V21-PRODUCTION.md. Feature freeze follows acceptance.
owner: Codex builder; separate fresh independent Codex reviewers
source: Owner GOAL Meal Prep V2.1 Complete AI Data Access; standalone V3 cancelled.
objective: Add exactly3read-only MCP capabilities get_recipes, get_flavors, get_shopping_list.
  MCP exposes authoritative data/validated actions; ChatGPT reasons, recommends and plans.
baseline: Local463a98c includes accepted V2/119 records; deployed runtime matches main967242f,
  Worker162d32de. Do not recover older MCP or repeat accepted V2 development.
files: workers/conversational-bridge/src/ and test/; minimal pure shared read-model module and
  app.js/index.html/sw.js loader/cache wrappers only where needed to reuse unchanged grocery
  semantics; necessary tests/; root owns journals/status/architecture/release records.
acceptance:
  - [x] Preserve all17existing tools' metadata, auth, schemas, safety, CAS, replay, undo and
        immutable consumption contracts. Three new tools use existing mealprep:read and owner
        OAuth, readonly annotations; no new scope, arbitrary field/path/UID or recommendation API.
  - [x] Recipes: mutually exclusive bounded search/filter/list or stable-ID full detail. Preserve
        saved ingredients/quantities/servings/instructions/methods/equipment and source/adaptation
        labels. Declared active time is distinct from total/fallback estimate; missing stays null.
        Include relevant saved metadata/nutrition when present; no recipe enrichment/invention.
  - [x] Flavors: bounded search/detail plus prepared-stock facts using current records; no duplicate
        records or invented safety clocks. Library freezer-friendly style is not actual frozen
        stock. Orphan prepared-stock records remain retrievable with explicit missing-library flag.
  - [x] Shopping: stored grocery list enriched by existing pure presentation/availability/role
        logic. Distinguish required/optional/uncertain role, available/selected/purchased, low-stock
        restock evidence and suggested rows as overlapping facts. fromStaple alone does not mean
        essential; presence coverage is not quantity sufficiency; do not subtract quantities or
        invent optional provenance from recipe display strings. No generator/replenishment writes.
  - [x] Reuse a minimal shared pure seam for existing ingredient/grocery rules if needed, retaining
        app wrappers and all prior behavior. Browser uses existing availability; Worker uses V2's
        stricter pantrySafety.usable. No importing/executing app.js in Worker or new shopping engine.
  - [x] Bounded strict inputs and whole-record output pages, stable deterministic order and ID
        handling. Default10/max20 rows; complete tool-result budgets32KiB lists/64KiB details,
        including duplicated structured/text content; account for JSONRPC envelope in capacity.
        Never silently truncate instructions/ingredients, drop records to fit, or loop oversized
        pages: explicit record_too_large refusal. Clear completion/nextCursor and stale refusal.
  - [x] Cursor context includes capability, normalized args/order, position, schema version,
        canonical updateTime and revision (same-version changes exist), household day when stock/
        safety affects response. Cursors cannot influence paths/owner or bypass limits.
  - [x] Existing V2 Firestore mask/decoder stays unchanged. New separate fixed-mask readers select
        only capability-required fields; shopping uses one coherent union-mask snapshot. Request-
        local coalescing per fixed reader identity shares token safely; parameterized projection
        cache keys include normalized args/cursor. No cross-request canonical/auth/safety cache.
  - [x] Exact mask-aware transport/sentinel tests prove no unrelated household/ledger/recipe
        leakage. All read paths make zero commits/PATCH/ledger reads or records/app saves, even
        failures/refusals. Malformed records fail safely without mutation or edible claims.
  - [x] Verify early actual-SDK capacity with synthetic representative77recipes/12flavors and a
        near-limit canonical document, repeated/distinct searches/details/pages and maximum8192B
        valid/mixed batches. Keep existing supported limits; actual response bytes/fetch bounds,
        full response consumption, no test weakening. Then bounded isolated Free proof if existing
        authorized access permits, with real external synthetic transport and verified teardown.
  - [x] Acceptance transcripts demonstrate data needed for all6owner questions; ChatGPT supplies
        reasoning, not server ranking/recommendations. Full relevant app/bridge/ledger gates,
        deployment dry-run, fresh independent Spec/Standards review and repairs pass.
  - [x] One frozen candidate + consolidated checklist; no production inventory writes, merge,
        deployment, paid service, extra feature development or private cookbook data in repo/tests.
constraints: Spark/Free/Firebase canonical, existing17tools/OAuth, safety/privacy/integrity and
  ChronaSense preserved. D102 token stays until its independent gates pass; do not ask policy again.
  Use synthetic fixtures only; no credential/private-key files or live household data needed.
verification: Synthetic actualSDK/read-projection tests, complete pre/post extraction parity,
  pagination/byte/cursor/concurrency tests, early capacity evidence and fresh independent reviews.

### TASK-119 · Production get_ready_food read failure
status: done
outcome: Live acceptance recovered and post-rollback reads/zero-write preview PASS. Initial cause
  remains unattributed; no functional fix, data repair or OAuth reset claimed. Reopen on recurrence.
source: Owner live acceptance: inventory97/revision35240 succeeds, ready-food read fails twice.
objective: Diagnose and repair only the ready-food production read failure, finish authenticated
  acceptance and D-102 gates without another OAuth reconnection unless evidence requires it.
files: workers/conversational-bridge/src/mcp.js, necessary bridge tests/; release evidence/journals.
acceptance:
  - [x] Investigate with exact snapshot/source/bundle replay; record unisolated cause honestly
        when live failure does not reproduce. Preserve rows/data; never invent a permanent fix.
  - [x] Bounded privacy-safe diagnostics reviewed/deployed, then removed; no sensitive logs.
  - [x] Diagnostic gates779bridge/1013app/13ledger; restored approved source775bridgePASS.
        Independent diagnostic and rollback/preview-contract audits PASS.
  - [x] Owner-executed post-rollback inventory/ready-food reads and dryRun preview PASS;
        no commits, consumption, food creation or OAuth reconnection.
  - [x] REST retained under D-102: OAuth/rollback pass, external dependency clearance unverified
        because existing historical-usage permission returns403. No extra permission requested.
constraints: Spark/Free, existing safety/data-integrity/ChronaSense preserved, no invented meal
  consumption facts or household stock writes. Use existing owner connection; no auth bypass.
verification: private canonical snapshot and exact-bundle local replay pass97inventory/2ready rows;
  narrow production diagnostic evidence, bridge suites, actual owner-tool acceptance.

### TASK-118 · V2 blocker — stale ready-food saves must not overwrite conversation updates
status: done
note: reconciled 2026-12-25 (AP-MP-20261225-125): branch tip 4da6838 is on origin/main; app released with V2 (PR #9, 967242f; bridge 162d32de); production acceptance PASS (planning/MEAL-PREP-V2-PRODUCTION.md). The older 'release: held' line is historical.
release: held; fresh independent Spec61/61 and Standards/fixture recheck PASS after rework.
owner: Codex builder; fresh independent Codex reviewers
source: Owner V2 goal requires legitimate concurrent synchronization and data integrity;
  root isolated confirmed-load/save reproduction on released app bits (2026-12-03).
objective: Fix the shared ready-food synchronization cause across transactions, load/realtime,
  pending saves and device cache, reusing the confirmed-read approach rather than timestamps.
files: app.js, sw.js (cache version only), relevant tests/; root owns documentation/journals.
acceptance:
  - [x] Regression first: known baseline6fridge, remote4freezer+consumption2, unrelated stale
        app save must retain4freezer and the fact. Existing released code reproduces6fridge.
  - [x] Preserve independent ready-food edits/consumptions with confirmed baselines, including
        same-version remote changes, transaction retries and actions while awaiting a commit.
  - [x] Use immutable consumption facts only when they establish exact independent decrements;
        preserve both legitimate eating events without phantom portions or duplicated facts.
        Ambiguous edits, inconsistent counters/facts, negative totals or unknown conflicting
        copies fail visibly, retaining local/cloud copies and unspent pending changes.
  - [x] Cloud load, realtime, offline/reconnect, restart and cross-tab cache cannot reintroduce
        the loss; respect account changes and read-before-write/cloudReady guards.
  - [x] Preserve tombstones, removal/restore/undo, recipes77/flavors12 and all other household
        data. Never erase/correct immutable consumption facts to make counters agree.
  - [x] Original R1 pantry and R2 shared-safety regressions remain unchanged and green;
        complete app/bridge/ledger gates and fresh independent review pass after integration.
  - [x] No UI redesign or persistent model change; bump service-worker cache for approved
        future app update and verify compatibility/rollback. No production changes now.
constraints: Necessary safety/data-integrity repair only, authorized by V2 goal. No main merge,
  deployment, production data writes, paid services, speculative feature work or V3 implementation.
  Preserve source request/capacity repair and keep all cookbook material private.
verification: Root private probe-ready-food-sync.cjs reproduces actual saveToFirestore with
  mocked canonical read/transaction and external requests blocked,0productionwrites. Add fast
  public synthetic regressions at actual app call sites, then full relevant suites/reviews.

### TASK-117 · Meal Prep V2 — conversational inventory and Free capacity
status: done
note: reconciled 2026-12-25 (AP-MP-20261225-125): release commit 6e59412 is on origin/main; released with V2 (PR #9, 967242f; bridge 162d32de); production acceptance PASS (planning/MEAL-PREP-V2-PRODUCTION.md). REST token retained by the D-102 rule, no owner step requested.
release: Technical GO after independent source/capacity/artifact reviews; production held for
  writer pause, explicit release approval and owner consent. D-102 permanently approves conditional
  REST retirement; agent verifies dependencies, candidate OAuth and rollback before removal.
owner: Codex builder; fresh independent Codex reviewers
source: Owner GOAL — Meal Prep V2: Effortless Conversational Inventory (2026-12-03)
objective: Recover completed Phase1/2, eliminate redundant requests/processing, verify useful
  conversational inventory workflows and Free hosting capacity, prepare the release candidate.
baseline: origin/prop041-release-repairs 8b32fd89a518d1b45a3c9ad583923639098e1db7;
  released app runtime matches origin/main9921ff7; main has older MCP. Do not rebuild completed work.
files: workers/conversational-bridge/src/, workers/conversational-bridge/test/,
  necessary synthetic diagnostics/configuration; TASKS.md, CHANGELOG.md, TEST_REPORT.md,
  REVIEW.md, STATUS.md, planning/MEAL-PREP-V2-RELEASE.md, planning/MEAL-PREP-V2-MANIFEST.json,
  planning/MEAL-PREP-V3-PLAN.md (plan only after readiness); necessary architecture docs.
acceptance:
  - [x] Reconcile main, development and approvals; preserve TASK109/110 and DO integration.
  - [x] Prove simplest viable capacity repair early using supported100-call/read/write/mixed
        batches,1000lots, concurrent changes, refusals/replays/undo/restarts; no weakened limits.
  - [x] Verify owner examples through actual MCP: purchases, out/low, mince/freeze, portions,
        cook/eat/freeze, consume and quantity correction; safe classification/history/readback.
  - [x] Complete relevant bridge/app/ledger suites and dry run; fresh independent Codex review.
  - [x] Actual-entry isolated Free capacity proof passes and temporary resources cleaned up.
  - [x] Consolidate IAM/authentication, Spark/Free, backup/compatible rollback, REST retirement,
        smoke and approval gates; only after V2 readiness draft smallest useful V3 plan.
constraints: Explicit owner V2 assignment reopens MCP development only. No production inventory
  writes, main merge/deploy, paid services, public cookbook content or V3 implementation.
  Preserve77recipes,12flavors and all household data; production UI unchanged. Synthetic isolated
  diagnostics only, no production data/credentials in test Worker. No speculative infrastructure.
verification: Request/fetch counts, safety/concurrency, bounded actual-entry cloud diagnostics,
  full relevant suites, dry run, independent review and realistic workflow evidence.

### TASK-113 · Final build day — MCP Durable Object integration
status: done
note: reconciled 2026-12-25 (AP-MP-20261225-125): integration commit 1859c61 is on origin/main; released with V2 (PR #9, 967242f; bridge 162d32de); production acceptance PASS (planning/MEAL-PREP-V2-PRODUCTION.md).
resolution: Historical external-request blocker closed under TASK117 source556c34b request-local
  I/O repair and fresh independent actual-Free evidence review. Completed100read batches use2/1
  externalfetches cold/warm, functional write/mixed batches at most4; front/DO controls enforce50.
  Earlier failed evidence remains preserved. No exact DOCPU/memory headroom or realKV quota claim.
  Production remains held for TASK118 client sync repair, final integrated review and owner approval.
owner: Codex builder; fresh independent Codex reviewer; separate from app delivery
source: Owner FINAL BUILD DAY explicitly approves Durable Object compute, Firebase canonical
objective: Integrate the proven compute placement with unchanged OAuth/MCP, safety and guarded
  Firestore semantics. Finish representative Free verification; hold MCP separately if incomplete.
files: workers/conversational-bridge/src/, workers/conversational-bridge/test/, workers/conversational-bridge/wrangler.jsonc; necessary deployment config and private isolated diagnostics
acceptance:
  - [x] Thin public entry delegates compute to SQLite-backed Durable Object without auth bypass,
        cached authorization, automatic retries of writes or alternate canonical storage.
  - [x] Existing safety, CAS, request ledger, duplicate protection, undo, scopes and ChronaSense
        compatibility preserved; regression and representative concurrent/restart tests pass.
  - [x] Fresh independent review, complete relevant suites, deployment dry-run and bounded
        synthetic Free capacity evidence pass; qualify telemetry gaps truthfully.
  - [x] Temporary resources removed, production unchanged; namespace-aware containment recorded.
constraints: Spark/Free only; no production writes, main merge, production deploy or paid/new scope;
  no app/UI changes. App release must not depend on MCP completion. Root owns journals/task status.
verification: bridge full tests, relevant ledger/compatibility tests, dry-run; fresh reviewer;
  isolated bounded actual-entry capacity test with verified cleanup.

### TASK-115 · Publish the verified app-only release after owner approval
status: done
owner: Owner approved; Codex executed publication and verification
source: Historical explicit app-only approval, apps closed; reconciled during V2 recovery.
objective: Publish the verified Home/Cook/Kitchen/Shop app independently of MCP.
files: release/final-build-day-app, nine assets in FINAL-BUILD-DAY-APP-MANIFEST;
  private canonical backup and publication evidence; no new work assigned.
acceptance:
  - [x] Owner approval and writer pause recorded; private canonical backup verified.
  - [x] PR7 merged9921ff7; Pages run46979846727 succeeded; all nine served hashes verified.
  - [x] Independent app verification retained; later hosted run46984308313 attempt2 passed
        992local/155production checks,4existing notification skips. Old main CI had stale smoke
        selectors; accepted five test repairs are carried into V2, not asserted already merged.
  - [x] Existing household data preserved, no authenticated inventory smoke writes; MCP held.
constraints: Historical acceptance does not authorize any V2 merge/deployment. Preserve data,
  Spark/Free and all current release gates. Old UI rollback is not the TASK118 sync floor.
verification: Private release-execution/public-assets reports and current main ancestry;
  TASK114/app-only manifest. No publication repeated during reconciliation.

### TASK-114 · Final build day — usable mobile app UX delivery
status: done
release: Published under explicit owner approval in PR7/main9921ff7; nine served asset hashes
  verified. Existing app992 and independent89 workflow checks, later hosted155 smoke pass.
  Reconciled historical status only; no implementation or deployment repeated.
owner: Codex app builder; fresh independent reviewer
source: Owner FINAL BUILD DAY; UX implementation depends on quick prototype usability approval
objective: Recover reviewed TASK-106 prototype, present for approval, then implement its simplified
  interface over existing functionality and prepare an app-only release independent of MCP.
files: index.html, app.js, style.css, sw.js, shared/foodSafety.js, tests/; recovered prototypes/ux-consolidation/;
  workers/conversational-bridge/test/ (shared-safety regression corrections only; MCP remains held);
  TASKS.md, STATUS.md, REVIEW.md, CHANGELOG.md, TEST_REPORT.md, necessary release evidence
acceptance:
  - [x] Reviewed prototype recovered and shown; Home direction accepted with compact layout,
        easy inventory logging and mandatory safety restrictions. Cook/Kitchen/Shop shown
        together and accepted by owner; implementation authorized under Final Build Day.
  - [x] Instant Food, Quick Cook, Meal Prep, Recipe/Flavor Libraries, prepared ingredients,
        inventory, food safety and actionable shopping remain easily accessible on phone.
  - [x] All eight owner daily workflows verified; safety/data integrity/sync safeguards preserved.
        Final safety check also fixes inherited staple availability past hard use-by; quality
        best-before checks remain advisory. Repaired rollback must retain this safety floor.
  - [x] Relevant full regression, mobile checks, fresh independent review and app-only compatibility,
        backup/rollback/deployment procedures pass; no MCP dependency introduced.
constraints: Reuse existing behavior; no speculative features, paid services, production data writes,
  main merge or deployment without final approval. UI implementation awaits prototype approval.
verification: prototype selftest; essential mobile workflows and complete npm test; independent
  review and app-only release compatibility audit. Production approval remains owner-only.

### TASK-112 · Disposable Free SQLite Durable Object capacity proof
status: blocked
blocker:
  - Functional/isolation/teardown independently PASS:53 representative requests and94 large
    requests including90 successful1000-lot reads. DO CPU datasets empty; class CPU/headroom
    remains unverified, not waived. Worker deleted, namespace set0 restored, production unchanged.
    CPU qualification continues under TASK-113. Owner FINAL BUILD DAY now approves permanent
    development integration; historical diagnostic did not close the full capacity gate.
owner: Codex diagnostic builder; separate fresh independent Codex reviewer
source: GOAL authorized bounded isolated Free diagnostics; architecture integration remains undecided
branch: prop041-release-repairs (preparation only)
objective:
  Test the recommended compute option without changing application architecture or production.
  Use the frozen TASK-111 handlers and synthetic fixture in one temporary SQLite-backed class;
  prove capacity and complete Worker/namespace deletion before any integration decision.
files:
  - Private diagnostic artifacts under C:/Users/DevLabs-Test/.mealprep-release-private/20261202/do-proof/
  - TASKS.md, planning/PROP-041-CAPACITY-BLOCKER.md, TEST_REPORT.md, REVIEW.md
acceptance:
  - [x] Separate independent isolation review; actual frozen source uses synthetic data/credentials
        and no production bindings. Fresh review_do_proof PASS after manifest/timeout fixes.
  - [x] Explicit SQLite backend, confirmed Free account, bounded at100 operator requests/run.
  - [ ] Actual OAuth/MCP and valid1000-lot workload preserve all safety/CAS/replay/undo behavior.
  - [ ] Capture class-specific CPU/errors and front-Worker behavior; do not assume budget separation.
  - [x] Delete only the owned synthetic class/namespace and Worker; verify original namespace set
        and production metadata restored. No permanent diagnostic infrastructure.
constraints:
  - No permanent architecture integration, paid services, new permissions, production inventory
    writes, production uploads/merge/deploy, Phase3 or UX work. Existing credentials only.
  - Namespace read preflight succeeded with existing access and found0 namespaces. New class
    deletion must use the documented class tombstone and be verified before Worker deletion.
verification:
  - Local workerd/dry-run, frozen bundle/source hashes, fresh independent reviewer, bounded cloud
    proof and verified teardown. Stop on actual access/plan/cleanup mismatch; never enable billing.

### TASK-111 · Release capacity repair and Free-tier verification
status: blocked
blocker:
  - Current single-request/full-inventory architecture failed isolated Workers Free enforcement
    after the reviewed optimizations:35 total synthetic requests,30 successful large reads, then
    large-read-steady-30 returned HTTP503/CloudflareError1102; adaptive metrics35requests/1error.
    Temporary Worker deleted and all production metadata unchanged. Fullfunctional gates and
    independent source reviews pass; stop minor tuning. Fundamental compute/workflow architecture
    decision required; see planning/PROP-041-CAPACITY-BLOCKER.md. No paid fallback or production release.
owner: Codex builder; separate fresh independent Codex reviewers
source: Owner GOAL Finish the Meal Prep Release, 2026-12-02; supersedes routine task approval gates
branch: prop041-release-repairs (held development only)
objective:
  Remove repeated safety/transport work preventing reliable Cloudflare Free headroom while
  preserving exact food-safety, write-guard, concurrency, undo and replay behavior. Complete
  full relevant regression gates, fresh independent review and representative isolated edge
  capacity verification; no production activation.
files:
  - shared/foodSafety.js, workers/conversational-bridge/src/ (necessary capacity paths only)
  - tests/ and workers/conversational-bridge/test/ (equivalence/performance regression evidence)
  - .github/workflows/test.yml (checkout history required by immutable compatibility fixtures)
  - TASKS.md, STATUS.md, REVIEW.md, CHANGELOG.md, TEST_REPORT.md
  - planning/PROP-041-RELEASE.md, planning/PROP-041-RELEASE-SOURCES.md, docs/ARCHITECTURE.md, docs/DECISIONS.md, docs/DATA_MODEL.md
  - planning/PROP-041-CAPACITY-BLOCKER.md
acceptance:
  - [x] Shared per-lot/date/name work is reused without global mutable verdict caching; retain
        read versus registration semantics, all unknown/refusal/history/date rules and public APIs.
  - [x] Complete old/new result equivalence includes generated synthetic data, malformed inputs,
        dates/day boundaries, printed dates, quick thaw, ground/variety/cooked/preserved names,
        mutation between evaluations and existing safety/history/parity cases.
  - [x] Full npm test, bridge, ledger and recipe Worker suites, original R1/R2 assertions,
        syntax, self-review/AI QA and deployment dry-run pass; no weakened/skipped assertions.
  - [x] Separate independent Codex review passes; integrate reviewed development only and
        replace immutable candidate/runtime manifests after all repairs.
  - [ ] Isolated Free cold/warm safety and representative full MCP/OAuth maximum-preview,
        replay/undo/refusal/token paths establish CPU/startup/subrequest/size headroom.
        If bounded meaningful attempts demonstrate an architectural blocker, record it and
        stop for the owner's compute-placement/workflow decision; this release gate remains blocked.
  - [x] Every diagnostic is synthetic, bounded and cleaned up; verify production unchanged.
constraints:
  - Firebase Spark, Cloudflare Free, no paid services/new permissions/production inventory writes.
  - No main merge, production Worker deployment, production secret change, Phase3 or UX expansion.
  - No safety threshold/word/date/guard weakening, discarded legitimate updates or altered replay/undo.
  - Stop repeated symptom patches; assess smallest viable alternatives if free-tier architecture fails.
verification:
  - Baseline runtime895022f; complete result differential checks, full relevant suites and dry-run.
  - Fresh independent review, isolated bounded synthetic edge tests and verified cleanup.
  - Record exact evidence, runtime hashes and remaining operational gates; production held until owner approval.

> **Handoff document.** Claude writes tasks; Codex checks them off.
> Tasks must come from an approved item in `planning/BUILD_QUEUE.md`.
> One task = one atomic, independently testable unit.

### TASK-106 · UX consolidation prototype — close independent re-review 12 findings
status: done
note: reconciled 2026-12-25 (AP-MP-20261225-125): tip c19a6ef is not an ancestor, but index.html, selftest.js, selftest-results.json and AUDIT.md are identical on origin/main (8b32fd8, via PR #9); audit screenshots and audit-metrics.json stayed on the branch. Offline prototype, no deploy step.
owner: Codex builder; fresh independent Codex reviewers
source: Owner autonomous continuation 2026-12-01; prototype AUDIT.md; independent re-review 12
depends-on: TASK-104 verified and reviewed on Phase 2 development track
branch: task-106-ux-consolidation-rework from origin/ux-consolidation-prototype at 07e5928
objective:
  Resume the existing offline consolidation prototype, preserving completed work, and repair the
  three outstanding review findings as classes of behavior without changing production code.
files:
  - prototypes/ux-consolidation/index.html, selftest.js, selftest-results.json, AUDIT.md
  - TASKS.md (this task), STATUS.md, REVIEW.md (independent review evidence), CHANGELOG.md, TEST_REPORT.md
  - tests/tombstone-namespace.spec.js, tests/release-hardening.spec.js (approved TASK-102/105 clock fixes only)
acceptance:
  - [ ] Ready-food storage-move helper text follows the effective destination deadline, including
        inherited printed use-by; never promises extra time when the deadline does not improve.
  - [ ] Past hard use-by lots, including staples, cannot satisfy availability/restock or merge into
        purchases. Preserve advisory quality-date behavior, available sibling lots and undo.
  - [ ] Prepared transfers normalize each transferred amount once for both source deduction and
        produced quantity; no stock creation/loss around fractional boundaries or multiple sources.
  - [ ] Extend existing class/table tests for destination clocks, staple stock/date states, fractional
        quantities/units, multiple sources, zero-rounded amounts and undo; retain prior invariants.
  - [ ] Four viewport/theme self-test runs pass with no network requests, console errors or horizontal
        overflow; full local npm test and ledger gate pass; fresh independent review has no must-fixes.
constraints:
  - Prototype only; synthetic in-memory data, no production reads/writes, deployment or main merge.
  - No redesign, new framework/dependency, new ingredient-word lists or automatic synchronization of
    the prototype with unreleased Phase 2 behavior. Preserve the self-contained offline HTML artifact.
  - Do not edit production app.js, index.html, style.css, shared/, workers/ or infrastructure.
  - Preserve prior evidence; only approved clock-fixture repair hunks may change tests outside prototype.
verification:
  - Reproduce three review failures before fixes, then extend class coverage and run
    node prototypes/ux-consolidation/selftest.js prototypes/ux-consolidation/index.html.
  - Run npm test, npm run test:ledger-contract, changed-JS syntax checks and git diff --check.
  - Complete SELF_REVIEW.md/AI QA, record exact evidence and independent review, commit/push task
    branch; integrate reviewed prototype development branch only, approved (held), never main/deploy.

### TASK-107 · Bridge operations documentation and historical evidence reconciliation
status: done
note: reconciled 2026-12-25 (AP-MP-20261225-125): branch tip d500510 is on origin/main; documentation only, no deploy step.
owner: Codex; fresh independent Codex review
source: Owner authorized other unblocked work, 2026-12-01; independent TASK-066 evidence audit
depends-on: Phase 2 development at 9fbfb92; independent historical evidence audit complete
branch: task-107-bridge-operations-evidence from prop041-p2
objective:
  Correct the current bridge runbook's false immediate-cutoff claim after service-account key
  deletion, add explicit version rollback guidance, and reconcile historical TASK-065/066 evidence
  without claiming fresh production verification or approving production actions.
files:
  - workers/conversational-bridge/README.md (operations sections only)
  - TASKS.md (this task and historical TASK-065/066 notes/status), REVIEW.md, STATUS.md
  - CHANGELOG.md, TEST_REPORT.md
acceptance:
  - [ ] Explain cached short-lived credentials, revocation limitations and authorized emergency
        containment using current primary Google guidance and local auth implementation.
  - [ ] Document explicit known-good version rollback, bindings/secrets compatibility and persisted
        data limitations using official Cloudflare guidance; production actions remain owner-gated.
  - [ ] Reconcile TASK-065 to historical approved (held) using recorded STRICT PASS/integration;
        retain TASK-066's missing evidence/security confirmations and unapproved checkpoint B.
  - [ ] Fresh independent review confirms accurate primary citations, no source/infrastructure
        changes, no false historical/current PASS and no implied production authorization.
constraints:
  - Documentation only. No source, dependencies, secrets, credentials, infrastructure, production
    access, cloud commands, deployments, or merge/push to main. No new live verification.
  - Preserve old evidence as history; qualify limitations. Never retrofit later releases as proof
    that the original TASK-066 gates were independently met.
verification:
  - Check primary sources, local auth cache and source-identical runtime against reviewed base;
    git diff --check, decision pointers, documentation warning delta, self-review/AI QA.
  - Record applicable existing app/bridge/ledger gates for unchanged runtime, commit/push task
    branch and reviewed documentation integration into development only; approved (held).

### TASK-108 · PROP-041 combined release readiness (preparation only)
status: blocked
blocker:
  - Latest GOAL checkpoint: TASK-111 functional repairs independently accepted at9de34e3;
    app976/bridge721/ledger13/recipe9 and pinned readiness8 pass. Final bounded Free diagnostic
    reproduces Error1102 on31st valid1000-lot read; production NO-GO requires fundamental
    compute-placement/workflow decision. Current access, minimal IAM and preflight backup are
    verified/qualified in the consolidated checklist; no new authentication presently required.
  - 2026-12-02: original preparation reproduced stale app saves and ground-meat safety disagreement
    (919 passed / 2 failed). TASK-109 R1 repair at 54d3d37 now independently passed both axes;
    integrated candidate 895022f now independently passes app976/bridge696/ledger13, including both repairs.
    Release execution preparation update: Wrangler OAuth access restored; live Worker/version/KV/secret
    names captured; private canonical snapshot and offline candidate round-trip passed; minimal custom
    role create/get/update confirmed by fresh readback. Remaining gates: actual Workers plan/candidate
    edge capacity, external REST dependencies, sealed identity/Access-policy qualification, controlled
    writer pause/fresh snapshot and explicit release/containment approval. Post-write rollback is restricted.
    Neither original assertion is skipped or weakened. A prior-main/P1 reader also misinterprets new carried
    clocks, so blanket post-write app rollback is unsafe. Owner approved the bounded D-090 exception
    on 2026-12-02; TASK-109/110 now execute the two repairs with fresh independent review. Preparation, checklist and smoke/rollback
    artifacts remain under final operational review; production release is NO-GO. Candidate edge CPU
    evidence remains open; no paid fallback, merge or deploy authorized. No completed repair is reopened.
    Focused synthetic safety test completed within40requests; temporary Worker removed and production
    deployment metadata unchanged. Core CPU group medians17.583–28.532ms exceed10ms headroom despite
    successful responses. Independently reviewed proposal: eliminate duplicated per-lot safety
    evaluation while preserving all rules and distinct registration guards. No optimization implemented;
    new candidate equivalence/full suites/review and end-to-end capacity remain necessary.
owner: Codex preparation; fresh independent Codex review
source: Owner release-readiness assignment, 2026-12-02
branch: task-108-combined-release-readiness from prop041-p2 at d500510
objective:
  Assess Phase 1/2 combined versus separate release, consolidate all current prerequisites and
  owner actions, prepare compatibility/rollback/read-only production smoke evidence, and separate
  genuine current gates from incomplete historical TASK-066 evidence.
files:
  - planning/PROP-041-RELEASE.md, planning/PROP-041-RELEASE-SOURCES.md
  - planning/PROP-041-P1-RELEASE.md (superseded guidance only)
  - tests/release-readiness.spec.js, tools/release-readiness-smoke.mjs (local/mock and future read-only checks)
  - TASKS.md (this task/release holds), PLAN.md, STATUS.md, REVIEW.md, CHANGELOG.md, TEST_REPORT.md
acceptance:
  - [ ] Evidence-based combined/separate recommendation, precise immutable candidate/runtime manifest,
        mixed-version/rollback compatibility and any genuine blockers recorded honestly.
  - [ ] One consolidated checklist covers approvals, authenticated operator access, minimal permissions,
        REST decision, timezone, backup, current-state verification, staged rollout, no-write smoke and rollback.
  - [ ] Spark remains mandatory; no paid services/TTL/billing change. Request retention/quotas explicit.
  - [ ] Historical TASK-066 gaps classified against current release requirements without unrelated redo.
  - [ ] UX prototype retained separately for owner usability review; no redesign/Phase 3/features added.
  - [ ] Local compatibility and smoke-harness tests, required local regression/ledger gates, static checks
        and independent review pass or genuine failures are documented as blockers.
constraints:
  - Preparation only. No main merge/push, deploy/version upload, IAM/secret/account/billing changes,
    production inventory mutation or authenticated production data-plane calls. Read-only control-plane
    metadata/auth-status checks may use existing access; never start login/consent or expose secret values.
    Never run production-writing tests.
    Owner's later final-execution-preparation instruction supersedes the original restriction only
    for prerequisite authentication, private read-only backup and the necessary minimal IAM create
    addition. No other IAM change, secret retirement, main merge or deployment is authorized.
  - No feature/domain implementation changes; a compatibility defect is a release finding, not a silent fix.
  - Synthetic local data only; secrets never logged, persisted or requested in chat. No new paid dependency.
verification:
  - Local synthetic current/candidate compatibility, persistence/safety/ledger and mocked GET-only smoke;
    complete npm test, bridge and ledger gates, syntax/whitespace, decision/doc checks, offline Worker dry-run.
  - Record evidence with stable anchors and primary sources; fresh independent review; commit/push
    preparation branch only, status review/approved (held), never done or release approval.

### TASK-109 · Bounded D-090 repair R1 — concurrent pantry saves
status: done
note: reconciled 2026-12-25 (AP-MP-20261225-125): branch tip 67f7d7e is on origin/main; released with V2 (PR #9, 967242f; bridge 162d32de); production acceptance PASS (planning/MEAL-PREP-V2-PRODUCTION.md).
owner: Codex builder; fresh independent Codex review
source: Explicit owner exception 2026-12-02 for release blocker R1
branch: task-109-concurrent-pantry-sync from task-108 ee93d1e
objective:
  Prevent an app save from silently replacing newer chat stock/thaw state while retaining legitimate
  concurrent/offline app edits, deletions/restores, unrelated fields and immutable consumption facts.
files: app.js; tests/concurrent-pantry-save.spec.js; tests/release-readiness.spec.js (R1 supporting coverage only);
  docs/ARCHITECTURE.md, docs/DECISIONS.md (bounded sync repair notes); TASKS.md (this task), CHANGELOG.md, TEST_REPORT.md
acceptance:
  - [ ] Original real-transaction R1 gate passes unchanged; actual cloud read precedes cloudReady.
  - [ ] Stale copies cannot undo newer stock/history; genuine local edits/additions survive. Opposite
        read/write order, transaction retry, timestamps/ties/legacy rows, multiple rows, undo records,
        tombstones and append-only ledger remain correct or fail closed without silent data loss.
  - [ ] No global local-wins shortcut or broad unrelated-field rewrite; use the existing sync/record
        contracts, and explicitly surface/refuse genuinely unresolvable conflicts where needed.
  - [ ] Focused red/green regressions, related merge/persistence/ledger coverage, self-review and AI QA
        verified; full relevant suites rerun on final integrated repair candidate; fresh review passes.
constraints:
  - Exception is only R1 and necessary support. No production/cloud calls, paid service, main merge,
    deploy, unrelated feature/UX/Phase 3 work, schema/ledger contract change or weakened release assertions.
  - Retain read-before-write guard, saveData persistence, deletion namespaces, MASS_DELETE_GUARD and
    immutable facts. Record any explicit conflict policy; do not quietly discard legitimate edits.
verification:
  - Existing release R1 red then green; new public save/load/transaction seam cases before each fix;
    focused suites and npm test/bridge/ledger plus dry-run on integrated R1/R2 candidate.
  - Syntax/whitespace, SELF_REVIEW/AI QA; commit/push task branch, fresh independent review, approved
    (held) only. Integration is development/release candidate only; main/deployment remain prohibited.

### TASK-110 · Bounded D-090 repair R2 — shared ground-meat safety
status: done
note: reconciled 2026-12-25 (AP-MP-20261225-125): branch tip 42a97e0 is on origin/main; released with V2 (PR #9, 967242f; bridge 162d32de); production acceptance PASS (planning/MEAL-PREP-V2-PRODUCTION.md).
owner: Codex builder; fresh independent Codex review
source: Explicit owner exception 2026-12-02 for release blocker R2
depends-on: TASK-109 reviewed/integrated into combined repair candidate
branch: task-110-shared-ground-safety from prop041-release-repairs at 67f7d7e
objective:
  Remove app/bridge ground-meat verdict drift by sharing the governing existing safety rule,
  preserving strict limits, food-type conflicts and storage/thaw history rather than name patches.
files: shared/foodSafety.js; workers/conversational-bridge/src/operations/nameSafety.js;
  workers/conversational-bridge/src/operations/pantryItems.js (existing write-guard baseline call only);
  workers/conversational-bridge/test/*safety*.node.js and ground-safety regression tests;
  tests/ground-meat-safety.spec.js; tests/fixtures/food-safety-parity* (necessary boundary cases);
  docs/ARCHITECTURE.md, docs/DECISIONS.md; TASKS.md (this task), CHANGELOG.md, TEST_REPORT.md
acceptance:
  - [ ] Original R2 gate passes unchanged; app and bridge agree for existing ground-meat names/types,
        aliases/case, storage/date boundaries and history, without a new ingredient-word list.
  - [ ] Existing whole-cut, poultry, seafood, cooked/condiment/exclusion and unknown/conflicting-type
        safeguards do not become looser. Undo/duplicate protection/ChronaSense shapes unchanged.
  - [ ] Underlying rule is shared, with independent literal safety expectations and class-level
        regression/parity coverage; red/green, self-review/AI QA and fresh review pass.
constraints:
  - Only R2 and required support; no inventory migration, production calls, billing, main/deploy,
    Phase 3 or UX change. Do not expand word lists or relax expiry/unknown-history safeguards.
verification:
  - R2 red/green and shared/app/bridge matrix; final integrated complete npm/bridge/worker/ledger suites,
    deployment dry-run, immutable manifest update and fresh integrated independent review.

## Status legend

Owner override (2026-12-01): builder and reviewer roles are provider-independent. Codex may
build and a fresh independent Codex session may review; a Claude routing label is not a blocker.
Preserve separate review, QA, evidence and deployment approval gates. Reconcile against current
main and existing candidates before starting work; never repeat released tasks. This assignment
authorizes registry reconciliation and continuing eligible work, not a production release.

`todo` → `codex` → `in-progress` → `review` → `approved` / `rework` → `done`
`blocked` = Codex hit an ambiguity; Claude must resolve before work continues. Under Sprint
Execution Mode (a group header marked `Risk: Low/Medium · Execution: Chained` — see
CLAUDE.md/AGENTS.md), a blocked task doesn't halt the whole group by default: Codex skips only
tasks that depend on it and keeps building independent ones, unless the blocker is architecture/
scope-level or file-overlapping. See DECISIONS D-023.

---

<!-- ═══════════════════════════════════════════════════════
     BQ-016 · Modal mobile-footer-stacking fix
     ═══════════════════════════════════════════════════════ -->

### TASK-001 · Add CSS modal size modifier classes
status: done
owner: codex
source: BQ-016
depends-on: none
files: style.css

blocker:
  - 2026-07-03: CSS change implemented, but required Playwright verification could not be completed. `npm test` failed in sandbox with `spawn EPERM`, then approved runs timed out after 124s and 304s. Diagnostic `npx playwright test tests/mobile-layout.spec.js --workers=1 --reporter=list --timeout=60000` failed before reaching the CSS overflow assertion because `#kitchen-setup-modal` intercepted the tab click.
  - 2026-07-03 (resolved by Claude review, see REVIEW.md): failure traced to a pre-existing gap in `tests/mobile-layout.spec.js` (missing `pantryOnboardingDone` seed / `closeAllModals()` call), unrelated to this task's CSS-only diff. CSS verified correct by direct code trace. Approved; split off TASK-004 to fix the test fixture.

acceptance:
  - [ ] Three new modifier classes exist in style.css immediately after the last `.modal-content` block (around line 3015): `.modal-content--sm`, `.modal-content--md`, `.modal-content--lg`
  - [ ] `.modal-content--sm  { max-width: 420px }` — used by username + custom-item modals
  - [ ] `.modal-content--md  { max-width: 480px }` — used by user-ingredient + bulk-add modals
  - [ ] `.modal-content--lg  { max-width: 600px }` — used by paste-recipe modal
  - [ ] No other CSS is changed
  - [ ] The small-screen override at line 5460 (`max-width: 100% !important`) still takes precedence over all three classes on narrow viewports (no change needed — just verify it applies)

constraints:
  - Do not alter the base `.modal-content` blocks (lines 1304 and 3007) — they set the 700px default
  - Do not add `!important` to the modifier classes — specificity from the class selector is enough
  - No JavaScript changes

test steps:
  - [ ] Open app in browser at desktop width (≥1024px): no modals visible yet — no regression
  - [ ] Open any modal that will receive a class in TASK-002/003; confirm it still renders at its correct width (visual check only — class not applied yet, so this is a baseline)

---

### TASK-002 · Fix #username-modal: convert button row to .modal-footer + apply size class
status: done
owner: codex
source: BQ-016
depends-on: TASK-001
files: index.html

context:
  The username modal (line ~833) is the only modal where action buttons don't stack on mobile.
  Its button row is a raw div with inline flex styles, bypassing the .modal-footer mobile rule.
  Current HTML (line ~842):
    <div style="display:flex; justify-content:flex-end; gap:0.5rem; margin-top:1rem;">
      <button class="btn btn--outline" onclick="closeUsernameModal()">Cancel</button>
      <button class="btn btn--primary" onclick="saveUsername()">Save name</button>
    </div>
  Current .modal-content (line ~834):
    <div class="modal-content" style="max-width: 420px;">

acceptance:
  - [ ] `#username-modal .modal-content` has class `modal-content--sm` added; `style="max-width: 420px;"` attribute removed entirely
  - [ ] The button row `<div style="display:flex; justify-content:flex-end; gap:0.5rem; margin-top:1rem;">` is replaced with `<div class="modal-footer">` — no inline style attributes on it
  - [ ] Both buttons (Cancel + Save name) remain inside the new `.modal-footer` div with onclick handlers unchanged
  - [ ] No other HTML in `#username-modal` is changed

constraints:
  - Do not touch any other modal's HTML
  - Do not change button labels, onclick handlers, or IDs
  - No CSS or JavaScript changes

test steps:
  - [ ] Open app; trigger the username modal (Settings → change name, or first-run prompt)
  - [ ] At desktop width (≥768px): modal appears at ~420px wide, buttons are side by side on the right — same as before
  - [ ] At mobile width (≤480px or DevTools mobile emulation): Cancel and Save name buttons each take full width and stack vertically
  - [ ] Clicking Cancel closes the modal; clicking Save name with a name entered saves it

---

### TASK-003 · Sweep 4 remaining modals: inline max-width → CSS modifier class
status: done
owner: codex
source: BQ-016
depends-on: TASK-001
files: index.html

context:
  Four modals already use .modal-footer correctly (no behavior change needed) but carry inline
  max-width on .modal-content. Replace each with the matching size class from TASK-001.
  Prep Mode modal (#prep-mode-modal, line ~881) is explicitly out of scope — its inline style
  bundles a flex layout for scrollable body; leave it untouched.

  Modals to fix:
    #custom-item-modal   line ~905  style="max-width: 420px;"  → modal-content--sm
    #user-ingredient-modal line ~985 style="max-width:480px"   → modal-content--md
    #bulk-add-modal       line ~1124 style="max-width:480px"   → modal-content--md
    #paste-recipe-modal   line ~963  style="max-width: 600px;" → modal-content--lg

acceptance:
  - [ ] `#custom-item-modal .modal-content`: class `modal-content--sm` added, `style="max-width: 420px;"` removed
  - [ ] `#user-ingredient-modal .modal-content`: class `modal-content--md` added, `style="max-width:480px"` removed
  - [ ] `#bulk-add-modal .modal-content`: class `modal-content--md` added, `style="max-width:480px"` removed
  - [ ] `#paste-recipe-modal .modal-content`: class `modal-content--lg` added, `style="max-width: 600px;"` removed
  - [ ] `#prep-mode-modal` is untouched
  - [ ] No other HTML, CSS, or JS is changed

constraints:
  - Only remove the max-width inline style — do not touch any other inline styles on .modal-content
  - Do not change .modal-footer contents, button labels, or onclick handlers in any of these modals

test steps:
  - [ ] Open each of the 4 modals at desktop width; confirm they render at the same width as before (420 / 480 / 480 / 600px) — visual check
  - [ ] Open each at mobile width (DevTools); confirm buttons still stack vertically (they already used .modal-footer, so this should pass without change)
  - [ ] Confirm #prep-mode-modal is unchanged: open Prep Mode, confirm layout is identical to before

### TASK-004 · Fix mobile-layout.spec.js onboarding-modal interception
status: done
owner: codex
source: TASK-001 review (see REVIEW.md)
depends-on: none
files: tests/mobile-layout.spec.js

context:
  On a fresh Playwright profile, `seedPantryIfEmpty()` (app.js:6921) auto-opens
  `#kitchen-setup-modal` because the pantry is empty and `pantryOnboardingDone` is unset.
  `mobile-layout.spec.js` only seeds `mealPrepHelpSeen` and never seeds `pantryOnboardingDone`
  or force-closes modals, so the wizard intercepts the first tab-button click. Every other spec
  in this suite (e.g. `button-smoke.spec.js`) survives the same condition via a `closeAllModals()`
  helper called right after page load — `mobile-layout.spec.js` is the one file missing it.

acceptance:
  - [ ] `mobile-layout.spec.js`'s `addInitScript` also seeds `localStorage.setItem('pantryOnboardingDone', '1')` (or equivalent), matching the pattern in the other specs
  - [ ] Add a `closeAllModals()`-style call (or reuse the one in `button-smoke.spec.js`) immediately after `page.goto` / initial wait, before the tab loop
  - [ ] `npx playwright test tests/mobile-layout.spec.js` runs past the onboarding modal and reaches the overflow assertion for every tab
  - [ ] No other spec files changed

constraints:
  - Do not change app.js or style.css — this is a test-fixture-only fix
  - If `npm test` / sandboxed runs still fail with `spawn EPERM` or time out, record that separately as an environment blocker rather than treating it as a code defect

test steps:
  - [ ] Run `npx playwright test tests/mobile-layout.spec.js --reporter=list`; confirm it completes (pass or a real overflow finding) instead of failing on modal interception
  - [ ] Run the full `npm test` suite once the environment allows it; confirm no regressions in the other specs

<!-- ═══════════════════════════════════════════════════════
     BQ-017 · Planner tab mobile horizontal overflow
     ═══════════════════════════════════════════════════════ -->

### TASK-005 · Constrain .planner-controls width so it stops overflowing the viewport on mobile
status: done
owner: codex
source: BQ-017
depends-on: none
files: style.css

context:
  `.planner-controls` (the Clear Week / Save Week / Load Saved Week / Prep Mode button row on the
  Planner tab) is targeted by three separate `@media (max-width: 768px)` blocks in `style.css`
  (~3316, ~3715, ~5483) — pre-existing duplicate-CSS debt (same shape as BQ-014/BQ-015, not in scope
  to consolidate here). Two of them correctly force a horizontally-scrolling nowrap row, but none
  constrain the box's own width, so it renders at its full intrinsic content width (397px) instead of
  clipping to the 358px available inside `.section-header`, dragging the whole `#planner` section
  23px past a 390px viewport (confirmed live via Playwright at 390×844: `document.documentElement.scrollWidth
  - window.innerWidth === 23` on the planner tab only; all other 6 tabs measure 0).

  Root cause + fix already verified live (not just code-traced): adding `width: 100%; max-width: 100%;`
  to the `.planner-controls` rule in the block at ~line 5483 (already commented "compact scrollable
  pill row") drops the overflow to 0px, while the row still scrolls internally
  (`el.scrollWidth (397) > el.clientWidth (358)`), all 4 buttons stay present/clickable, and the other
  6 tabs remain unaffected.

  Current block (style.css ~line 5481-5498):
    @media (max-width: 768px) {
      /* Planner action buttons: compact scrollable pill row */
      .planner-controls {
        display: flex;
        flex-wrap: nowrap;
        gap: 6px;
        overflow-x: auto;
        -webkit-overflow-scrolling: touch;
        padding-bottom: 2px;
      }
      .planner-controls::-webkit-scrollbar { display: none; }
      .planner-controls .btn {
        flex: 0 0 auto;
        font-size: 0.8rem;
        padding: 0.3rem 0.7rem;
        white-space: nowrap;
      }
    }

acceptance:
  - [ ] `.planner-controls` inside the `@media (max-width: 768px)` block at ~line 5483 gains two new
        declarations: `width: 100%;` and `max-width: 100%;` (any order, alongside the existing ones)
  - [ ] No other property in that block, and no other `.planner-controls` block (~3316, ~3715), is changed
  - [ ] `npx playwright test tests/mobile-layout.spec.js --reporter=list` passes with zero failures
        (this is currently the one real failure the suite reports — `planner (+23px)` — and should
        become clean once this fix lands)
  - [ ] No other CSS, HTML, or JS is changed

constraints:
  - Do not touch or consolidate the other two `.planner-controls` media blocks (~3316, ~3715) — that
    is separate, already-tracked debt (BQ-014/BQ-015), not this task
  - Do not add `!important` — the two-line addition alone is sufficient (verified live) because
    neither of the other two blocks sets `width`/`max-width` on `.planner-controls`, so ordinary
    cascade/source-order already lets this block's value win
  - No JavaScript changes

test steps:
  - [ ] Run `npx playwright test tests/mobile-layout.spec.js --reporter=list`; confirm 0 failures
        (was: 1 failure, `planner (+23px)`)
  - [ ] At desktop width (≥1024px): Planner tab's button row renders unchanged (visual check — this
        media query only applies ≤768px)
  - [ ] At mobile width (390px, DevTools or the Playwright viewport): Planner tab no longer scrolls
        sideways; the Clear Week / Save Week / Load Saved Week / Prep Mode buttons still all appear,
        scrolling horizontally within their own row (not off the edge of the page)
  - [ ] Tap/click each of the 4 buttons on the Planner tab at mobile width; confirm they still work
        (Clear Week clears, Save Week / Load Saved Week / Prep Mode open their respective flows)

<!-- ═══════════════════════════════════════════════════════
     BQ-018 · Bulk add: default storage location selector
     ═══════════════════════════════════════════════════════ -->

### TASK-006 · Add default storage selector to #bulk-add-modal
status: done
owner: codex
source: BQ-018
priority: P2
depends-on: none
files: index.html, app.js

context:
  Bulk add currently infers storage per-item via `inferStorage(name, category)` in
  `confirmBulkAdd()` (app.js:7612). PROP-024 asks for an optional default-storage override at
  the top of the modal so bulk-adding "everything I just put on the counter" doesn't require a
  per-card storage edit afterward. The app's storage model is three values: `counter | fridge |
  freezer` (see `inferStorage()` at app.js:115-142; there is no `pantry` storage — PROP-024's
  "counter/fridge/pantry" wording is a misspoke, treat as counter/fridge/freezer).

  Insertion point in HTML: `#bulk-add-modal .modal-body` (index.html:1130-1142). Place the new
  selector row directly above the existing `.bulk-voice-row` (index.html:1132) so it reads as
  a bulk-add-wide setting before the input surface. Use `class="form-label"` + `<select
  class="form-control">` to match the existing `.bulk-expiry-row` pattern (index.html:1137-1140).

acceptance:
  - [ ] index.html: a new row is inserted inside `#bulk-add-modal .modal-body`, immediately
        before the existing `<div class="bulk-voice-row">` (line ~1132), containing:
        - a `<label class="form-label">Storage <span style="font-weight:400;color:var(--text-secondary)">(optional — applies to all items)</span></label>`
        - a `<select id="bulk-add-default-storage" class="form-control" style="max-width:12rem">`
          with exactly these four options in this order:
          `<option value="">Auto (infer per item)</option>`
          `<option value="counter">Counter</option>`
          `<option value="fridge">Fridge</option>`
          `<option value="freezer">Freezer</option>`
  - [ ] app.js: `openBulkAddModal()` (near app.js:7550) resets the selector to `''` (Auto) each
        time the modal opens — same shape as the existing `bulk-add-expiry` reset at app.js:7557-7558.
  - [ ] app.js `confirmBulkAdd()` (app.js:7568): read the selector's value once at the top; when
        non-empty, use it as the item's `storage` field instead of calling `inferStorage(name,
        category)` — the existing `const storage = inferStorage(name, category);` at app.js:7612
        becomes `const storage = defaultStorage || inferStorage(name, category);` (where
        `defaultStorage` is the trimmed selector value).
  - [ ] No change to the existing bulk-add flow when the selector is left at "Auto" (empty
        string) — every item still calls `inferStorage()` per-item exactly as today.
  - [ ] No change to the existing shared-expiry field, textarea parsing, or warnings logic.

constraints:
  - Do not change `inferStorage()` itself
  - Do not add a per-line storage override in the textarea (that would be its own BQ)
  - Do not modify the `#custom-item-modal` where-selector or any other pantry-add path
  - Match existing style: global function, no framework, `document.getElementById(...)` reads
  - If any storage-option value in the app model is different from the three listed above,
    raise a blocker rather than adding new values

test steps:
  - [ ] Open the pantry, hit **Bulk Add**; confirm the new "Storage" row appears above the
        Speak/Textarea rows and defaults to "Auto (infer per item)"
  - [ ] Leave the selector at "Auto" and add 3 items (`Coconut cream 200ml`, `Chicken thigh 500g`,
        `Garlic`); confirm each lands in the storage `inferStorage()` would have picked (unchanged
        from before)
  - [ ] Set the selector to "Fridge" and add 3 counter-typical items (e.g. `Rice 1kg`,
        `Garlic 1 head`, `Sugar 500g`); confirm ALL three land in Fridge on the pantry view
  - [ ] Set the selector to "Freezer" and add 1 item; confirm it lands in Freezer
  - [ ] Close and reopen the modal; confirm the selector resets to "Auto (infer per item)"
  - [ ] Run `npx playwright test`; confirm no regressions (this task adds one field; existing
        tests should still pass without change)

---

<!-- ═══════════════════════════════════════════════════════
     BQ-021 · Cook confirmation: optional serving multiplier
     ═══════════════════════════════════════════════════════ -->

### TASK-007 · Add portion multiplier to cook confirmation + scale pantry deduction
status: done
blocker:
  - RESOLVED 2026-07-08 — the block was a crashed auto-review (`claude -p` exit 1), not a code/design issue. Branch task-007 (d8acde3) went ~12 commits stale behind D-028/029/030; the isolated feature was re-applied onto current main via `git apply --3way` (branch NOT merged), reviewed → APPROVED. See REVIEW.md / CHANGELOG.md / TEST_REPORT.md.
owner: codex
source: BQ-021
priority: P2
depends-on: none
files: app.js

context:
  `markRecipeCooked()` (app.js:7314) → `_doMarkCooked()` (app.js:7271) always deducts 1× the
  recipe's ingredient amounts via `deductIngredientsForRecipe(recipe)` (app.js:7203). Cook
  history stores `servings: recipe.currentServings` (app.js:7277). PROP-027 asks for a portion
  multiplier so cooking 2× a 4-serving recipe deducts 2× the base ingredients, and the cook-
  history entry reflects 8 servings, not 4.

  Add a single number-input prompt to the existing cook flow. It should appear BEFORE the
  missing-ingredients check so the check can also scale (otherwise cooking at 3× against a
  1× pantry passes the check silently and takes pantry qty negative).

  New signatures:
    - `deductIngredientsForRecipe(recipe, multiplier = 1)` — scale `scaledQty *= multiplier`
      inside the ingredient loop at app.js:7211
    - `checkMissingIngredients(recipe, multiplier = 1)` — same scale (app.js:7234)
    - `_doMarkCooked(recipe, btn, multiplier = 1)` — record `servings: recipe.currentServings *
      multiplier` in cookHistory (app.js:7277); pass `multiplier` through to `deductIngredients-
      ForRecipe`
    - `markRecipeCooked(recipeId, btn)` — before anything, open a portion-prompt dialog

  Portion-prompt UX (reuse `showConfirmDialog` at app.js:7252 — its `bodyHtml` allows arbitrary
  HTML including an input):
    - Title: "How many portions cooked?"
    - Body: recipe base servings hint + `<input id="cook-portion-multiplier" type="number"
      min="0.25" step="0.25" value="1" class="form-control" style="max-width:6rem">` + label
      "× the recipe" (so 1 = base recipe, 2 = double batch)
    - Confirm label: "Continue"
    - On confirm: read the input value; parse `var m = parseFloat(el.value)`; fall back to 1 if
      NaN, <=0, or missing; then run the existing missing-check-then-cook flow with `multiplier
      = m`

acceptance:
  - [ ] `markRecipeCooked()` first shows the portion-multiplier dialog described above; on
        confirm, reads the input; falls back to `1` on empty/NaN/<=0
  - [ ] The dialog's `bodyHtml` includes the input with `id="cook-portion-multiplier"`, the
        exact attribute set above, and a short hint line showing the recipe's current base:
        e.g. `<p style="margin:0 0 0.5rem">Base recipe: <strong>${recipe.currentServings}
        servings</strong></p>`
  - [ ] After the multiplier is captured, the existing missing-check runs with
        `checkMissingIngredients(recipe, multiplier)`; if `missing.length > 0`, the existing
        "Not enough ingredients?" confirm dialog appears exactly as today (no other UX change)
  - [ ] `_doMarkCooked(recipe, btn, multiplier)` records `servings: recipe.currentServings *
        multiplier` in cookHistory (round to 2 decimals if fractional)
  - [ ] `deductIngredientsForRecipe(recipe, multiplier)` scales `scaledQty` by `multiplier`
        before the `toGrams(scaledQty, ing.unit)` line at app.js:7213; NO other math changes
        (unit conversion, gramsPerPantryUnit, out-of-stock detection stay identical)
  - [ ] `checkMissingIngredients(recipe, multiplier)` applies the same scaling
  - [ ] Existing callers of these three functions that don't pass a multiplier get identical
        behavior (default parameter = 1)
  - [ ] The success toast at app.js:7305-7309 gains a "(×N)" suffix when `multiplier !== 1`,
        e.g. `Added "Adobo" (×2) to 🧊 My Fridge.` — otherwise unchanged
  - [ ] No change to `cookedMeals` (fridge/freezer entry stays 1 batch — multiplier only affects
        deduction accuracy and cook history counts)

constraints:
  - Do not add a stepper widget or extra buttons — a single number input is the whole UX
  - Do not introduce new global state; multiplier is passed through function args
  - Do not change the `.slot-cooked-btn` markup at app.js:2637
  - Do not change how `checkAndReplenishLowStock()` runs — it doesn't take a recipe
  - If the reuse of `showConfirmDialog` for the portion prompt turns out to need a different
    return shape (e.g. can't hold a form input in `bodyHtml`), raise a blocker rather than
    inventing a new dialog primitive — verify by reading app.js:7252-7269 first

test steps:
  - [ ] Cook a recipe at default multiplier (1); confirm the toast reads exactly as today (no
        "×1" suffix) and pantry deductions match today's values
  - [ ] Cook the same recipe at 2×; confirm pantry deductions are exactly double, toast reads
        `(×2)`, and cookHistory records `servings = currentServings * 2`
  - [ ] Cook at 0.5×; confirm deductions halve, toast reads `(×0.5)`
  - [ ] Enter empty/invalid multiplier; confirm falls back to 1× silently (no error toast)
  - [ ] Cook a recipe when pantry lacks enough for 3× the ingredients; confirm the
        "Not enough ingredients?" dialog appears with a scaled missing list, and cooking anyway
        still works (existing behavior)
  - [ ] Run `npx playwright test`; confirm no regressions

---

<!-- ═══════════════════════════════════════════════════════
     BQ-019 · Bulk add: per-item expiry date in the line format
     ═══════════════════════════════════════════════════════ -->

### TASK-008 · Add inline `exp:YYYY-MM-DD` per-line expiry keyword to bulk-add parser
status: done
owner: codex
source: BQ-019
priority: P2
depends-on: none
files: index.html, app.js

context:
  PROP-025 flags three format ambiguities: (A) append date to line, (B) separate column, (C)
  inline `exp:` keyword; and (D) shared vs per-line conflict rules. **Defended default for this
  task: inline `exp:YYYY-MM-DD` keyword, and per-line wins over the shared expiry field.**
  Rationale: keyword syntax doesn't collide with the existing two parser paths (`Name, Qty, Unit`
  and no-comma `Name qty unit` — see NO_COMMA_RE at app.js:7581), is discoverable from the
  placeholder, and doesn't require a new column that would break the current textarea format.

  Parser change is minimal: strip the `\bexp:(\d{4}-\d{2}-\d{2})\b` capture from each line
  BEFORE the current comma/no-comma parsing, remember the captured date, and use it as the
  item's `expiryDate` (with `dateMode: 'expiry'`) — falling back to the shared
  `bulkExpiry` if no per-line date matched.

  Currently the shared date is applied at app.js:7623-7624:
    `expiryDate: bulkExpiry || null,`
    `dateMode: bulkExpiry ? 'expiry' : undefined`
  Replace with `perLineExpiry || bulkExpiry` in both.

acceptance:
  - [ ] `confirmBulkAdd()` (app.js:7568): for each line, before the existing `parts.split(',')`
        at app.js:7584, extract any inline `exp:YYYY-MM-DD` token via regex
        `/\bexp:(\d{4}-\d{2}-\d{2})\b/i` — capture the date into `perLineExpiry`, then strip the
        matched substring (and any adjacent extra whitespace) from `line` before further parsing
  - [ ] Regex is strict about the date shape: only ISO-8601 `YYYY-MM-DD`; malformed dates
        (e.g. `exp:2026-13-45`) are validated with the standard `!isNaN(new Date(dateStr +
        'T00:00:00').getTime())` check — invalid dates push a warning `Line N: "..." — invalid
        exp date, ignored` and fall through to `bulkExpiry`
  - [ ] The item written to `AppState.pantry` uses `perLineExpiry || bulkExpiry` as
        `expiryDate` and sets `dateMode: (perLineExpiry || bulkExpiry) ? 'expiry' : undefined`
  - [ ] The placeholder in `#bulk-add-textarea` (index.html:1136) gains one example showing
        the inline syntax, e.g. `Chicken Thigh 500g exp:2026-07-20` — insert it as the third
        line of the placeholder string
  - [ ] The hint line above the textarea (index.html:1131) gains one short trailing sentence
        after "or just `Garlic`":
        `<br>Add <code>exp:YYYY-MM-DD</code> anywhere in a line to set that item's expiry
        (overrides the shared date below).`
  - [ ] Existing lines with no `exp:` token behave identically to today (fall back to shared
        `bulkExpiry`); existing shared-date-only flows produce identical pantry writes
  - [ ] No change to warnings surface, closeBulkAddModal behavior, or storage inference (that
        is TASK-006's scope)

constraints:
  - Regex must be word-bounded — `\bexp:` — so it can appear at the start, middle, or end of a
    line without breaking multi-token names (e.g. `Chicken exp: 2026-07-20` with a space after
    the colon MUST be treated as no match — force the date to abut the colon)
  - Do not add a new date-parsing library
  - Do not change the comma/no-comma parser structure — only pre-process the line to strip
    `exp:DATE` before it hits the existing `parts` split
  - Do not accept alternate keyword forms (`expires:`, `exp=`, etc.) — the token is exactly
    `exp:YYYY-MM-DD`, case-insensitive on the `exp` prefix
  - If Codex, on reading the current parser, judges the inline-keyword approach hurts the
    current no-comma pattern (e.g. `NO_COMMA_RE`'s greedy name capture can accidentally include
    the keyword), raise a blocker before shipping rather than introducing a fragile fix

test steps:
  - [ ] Bulk-add three lines with no `exp:` token and no shared date: pantry entries have
        `expiryDate: null`, `dateMode: undefined` (unchanged)
  - [ ] Bulk-add with shared date = `2026-08-01`, all three lines lacking `exp:`: all three
        get `expiryDate: '2026-08-01'`, `dateMode: 'expiry'` (unchanged)
  - [ ] Bulk-add with shared date = `2026-08-01`, one line = `Milk 1L exp:2026-07-15`: that
        line gets `2026-07-15`, the others get `2026-08-01`
  - [ ] Bulk-add with `Chicken thigh 500g exp:2026-13-45` (invalid date): warning surfaces
        `Line 1: "..." — invalid exp date, ignored`; item still added with `expiryDate` = shared
        date (or null)
  - [ ] Bulk-add with `Chicken exp: 2026-07-20` (space after colon): the `exp:` is NOT parsed
        as a date (name captured as `Chicken exp: 2026-07-20` unchanged)
  - [ ] Run `npx playwright test`; confirm no regressions

---

<!-- ═══════════════════════════════════════════════════════
     BQ-020 · Recipe card: compact header + always-expanded detail
     ═══════════════════════════════════════════════════════ -->

### TASK-009 · Compact recipe-card-header CSS pass
status: done
owner: codex
source: BQ-020
priority: P3
depends-on: none
files: style.css

context:
  PROP-026 has two sub-asks: (A) compact header, (B) "always-expanded detail". (B) is
  ambiguous in the proposal itself ("Confirm interpretation at build") and is TASK-010's
  scope. This task ships (A) only — a pure CSS tightening of the `.recipe-card-header`
  block (style.css:1185-1205), its title, and its category chip. No HTML/JS changes.

  Current header footprint (style.css:1185-1205):
    - `.recipe-card-header` → margin-bottom: `var(--space-12)` (12px)
    - `.recipe-title`        → `var(--font-size-xl)` (~20px), `--font-weight-semibold`
    - `.recipe-category`     → padding `var(--space-4) var(--space-8)`, `--font-size-xs`

acceptance:
  - [ ] `.recipe-card-header` `margin-bottom` reduced from `var(--space-12)` to
        `var(--space-8)` (12→8px)
  - [ ] `.recipe-title` `font-size` reduced from `var(--font-size-xl)` to
        `var(--font-size-lg)` (one step down in the type scale); `line-height: 1.25` added
  - [ ] `.recipe-category` `padding` reduced from `var(--space-4) var(--space-8)` to
        `var(--space-2) var(--space-6)` (or the nearest existing token) to shrink the chip
        vertically without losing readability
  - [ ] No other rule in `.recipe-card-header` block is changed; no HTML changes; no JS changes;
        no changes outside style.css:1185-1205
  - [ ] All existing tokens used above (`--space-8`, `--space-6`, `--space-2`, `--font-size-lg`)
        already exist in style.css — verify by grep before editing; if any is missing, raise a
        blocker rather than defining new tokens (that would be a design-system decision)

constraints:
  - Do not touch the `.recipe-photo`, `.serving-controls`, or `.prep-time-info` blocks below
    the header — those are TASK-010's scope if the "always-expanded detail" interpretation
    lands
  - Do not add media queries — the compact treatment applies at all breakpoints
  - Do not modify `.recipe-fav-btn` (visually anchors the header; changes here risk misalignment)

test steps:
  - [ ] Open the Recipes tab; visually compare the header row on 3-4 cards before/after —
        the title should read one step smaller, the category chip one step slimmer, and the
        gap under the header row visibly tighter, without truncation or clipping
  - [ ] Confirm the ♥ favorite button remains flush-right and centered against the tightened
        title/category row
  - [ ] Confirm both photo and photo-placeholder cards render correctly (no reflow overlap)
  - [ ] Run `npx playwright test`; confirm no regressions

---

### TASK-010 · Recipe card: show ingredients by default, instructions behind a toggle
status: done
owner: codex
source: BQ-020 (PROP-026)
priority: P3
depends-on: TASK-009

decision (human, 2026-07-08):
  Resolved the "always-expanded detail" ambiguity → interpretation C, "Open → Ingredients first":
  the recipe's Ingredients should be visible at a glance WITHOUT turning the grid into a wall of
  text. Concretely: show the Ingredients list expanded by default on each card; keep the longer
  Instructions collapsed behind a toggle. Interpretation A (auto-expand everything) was rejected;
  B (persisted expand state) was rejected.

files: app.js, style.css

context:
  In `renderRecipes()` (app.js ~2572) each card has ONE collapsible block:
    `<button class="recipe-details-toggle" onclick="toggleRecipeDetails(event)">Ingredients & steps ▾</button>`
    `<div class="recipe-details hidden">` [serving scaler] [.recipe-ingredients] [instructions <p>] `</div>`
  Ingredients already render before Instructions inside `.recipe-details`. There is no separate
  "detail view / modal tabs" — the edit modal (`openEditRecipeModal`) is a plain form, out of scope.

acceptance:
  - [ ] The serving scaler + `.recipe-ingredients` list render VISIBLE by default on every card
        (not inside a hidden container).
  - [ ] The Instructions (`<p><strong>Instructions:</strong> …</p>`) render COLLAPSED by default,
        behind a toggle button (e.g. "Instructions ▾") — reuse the `toggleRecipeDetails` pattern or a
        small variant; `aria-expanded` updates on toggle.
  - [ ] Tapping the instructions toggle expands/collapses only the instructions.
  - [ ] The serving +/- scaler still scales the shown ingredient quantities (`adjustDetailServings`).
  - [ ] With instructions collapsed a card is ≈ header + ingredient list only (no wall of text).
  - [ ] Only the recipe-card markup/CSS changes; other tabs unaffected.

constraints:
  - Minimal: reuse the existing toggle + CSS patterns; NO new AppState, NO persisted expand state.
  - Do not auto-expand instructions (interpretation A is rejected).
  - Match existing card style; light-only; no second `:root` block.

test steps:
  - [ ] `node --check app.js`; recipe grid shows ingredients inline, instructions collapsed.
  - [ ] Toggle instructions on a card → expands; scaler still adjusts ingredient amounts.
  - [ ] `npx playwright test tests/smoke.spec.js tests/button-smoke.spec.js` — 0 broken.

---

<!-- ═══════════════════════════════════════════════════════
     BQ-022 · Long-press to enter bulk multi-select mode
     ═══════════════════════════════════════════════════════ -->

### TASK-011 · Pantry bulk multi-select: Select mode → bulk delete + bulk move
status: done
owner: codex
source: BQ-022 (PROP-028)
priority: P3
depends-on: none

decision (human, 2026-07-08):
  Resolved PROP-028's three ambiguities → BUILD MINIMAL:
    (a) scope: PANTRY ONLY (skip the grocery list).
    (b) enter selection: a "Select" toggle button — NOT long-press — so it works on touch AND desktop.
    (c) bulk actions: bulk DELETE + bulk MOVE (storage picker: counter / fridge / freezer).

files: app.js, index.html, style.css

context:
  Pantry renders via `buildPantryItem()` inside `renderPantry()` (app.js ~6759). Each item is
  `.pi-item` > `.pi-row` (`onclick="togglePantryExpand(...)"`) + `.pi-expand`. Move uses
  `setPantryStorage(id, storage)` (already stamps `updatedAt`); storage options come from the `WHERE`
  array (counter/fridge/freezer). A per-item delete already exists in the item's expand controls —
  reuse its handler for the delete mechanics.

acceptance:
  - [ ] A "Select" toggle button in the pantry tab header (near the search / add controls) enters and
        exits selection mode.
  - [ ] In selection mode each `.pi-item` shows a checkbox; tapping a row toggles its checkbox and does
        NOT expand the item. Leaving selection mode restores normal tap-to-expand.
  - [ ] A bulk action bar shows the selected count + "Move to…" (storage picker: counter/fridge/freezer)
        + "Delete" + a way to cancel/exit. It is hidden when not in selection mode or nothing is selected.
  - [ ] Bulk MOVE sets storage on every selected item (reuse `setPantryStorage` per id), re-renders, exits.
  - [ ] Bulk DELETE removes every selected pantry item, re-renders, and exits selection mode.
  - [ ] Works with mouse (desktop) and touch — no long-press anywhere.
  - [ ] The grocery list is NOT touched (out of scope).

constraints:
  - CRITICAL: bulk DELETE must tombstone each removed id EXPLICITLY (`AppState.deletions[String(id)] =
    new Date().toISOString()`) BEFORE `saveData()`, exactly like `clearLocalStorage()` (app.js ~479).
    Reason: `recordLocalDeletions()`'s `MASS_DELETE_GUARD` (D-029) ignores a batch of >5 simultaneous
    disappearances, so a 6+ item bulk delete would otherwise NOT propagate to other devices. Do not
    rely on the baseline-diff to tombstone bulk deletions.
  - Selection state is transient: a mode flag + a Set of selected ids. NO persisted AppState, NO new
    saved fields.
  - Reuse existing helpers (`setPantryStorage`, the per-item delete path, `saveData`, `renderPantry`);
    match existing pantry CSS; light-only; no second `:root` block.
  - Do not change single-item tap-to-expand behavior outside selection mode.

test steps:
  - [ ] `node --check app.js`; enter Select mode → checkboxes appear, rows don't expand.
  - [ ] Select 3 → Move to Fridge → all three show fridge; Select 2 → Delete → both gone.
  - [ ] Bulk-delete 6+ items, then reload → they stay deleted (verifies the explicit-tombstone
        workaround for the D-029 guard). Flag human/emulator-verified if not automatable.
  - [ ] `npx playwright test tests/smoke.spec.js tests/button-smoke.spec.js` — 0 broken.

---

<!-- ═══════════════════════════════════════════════════════
     review-2026-07-08 · Data-integrity review follow-ups
     Risk: Medium · Execution: NOT chained (build + review each solo)
     ═══════════════════════════════════════════════════════ -->

### TASK-012 · Fix stale `reportError()` comment (Loader Script → SDK)
status: done
source: review-2026-07-08
depends-on: none
priority: P3
files: app.js

context:
  `reportError()`'s doc comment says the Sentry SDK is "loaded via the Sentry Loader Script in
  index.html". That was true briefly, but the hosted Loader Script no-op'd and was replaced with a
  direct DSN + SDK bundle (`Sentry.init({ dsn })`) in `index.html` (commit 14a7cbd, see DECISIONS
  D-030's Sentry half). The comment is now inaccurate. Comment-only fix.

acceptance:
  - [ ] The comment on `reportError()` no longer references "Loader Script".
  - [ ] It accurately states the SDK is loaded + initialized (DSN) in `index.html`.
  - [ ] NO behavior change — only the comment lines are touched.

constraints:
  - Comment-only. Do not touch `reportError()`'s body or any other code.

test steps:
  - [ ] `node --check app.js` passes.
  - [ ] `grep -n "Loader Script" app.js` returns nothing.

---

### TASK-013 · Stamp imported items with `updatedAt` so a surviving tombstone can't delete them
status: done
source: review-2026-07-08
depends-on: none
priority: P2
files: app.js

context:
  `importData()` (app.js — the `showConfirmDialog('Import data?'...)` confirm callback) unions the
  imported file into `AppState` and clears tombstones for imported ids (D-019). But imported JSON
  items usually have NO `updatedAt`. `applyTombstones()` does `if (!it.updatedAt) return false` — an
  item with no timestamp LOSES to any tombstone. So if a tombstone for an imported id survives (e.g.
  it still exists on another device that hasn't synced the clear yet), the freshly-imported item is
  deleted on the next merge. Stamping imported items with `updatedAt = now` makes them win the LWW
  (`it.updatedAt > tombAt`) against any older tombstone — the same durability `stampUpdated()` gives
  inventory edits (D-028). This is additive hardening on top of D-019's clear + D-031's full-overwrite
  write; it does NOT replace either. See DECISIONS D-019, D-020, D-028, D-031.

acceptance:
  - [ ] After the `unionById(...)` merges in the import confirm callback, every item whose id is
        present in the imported file has `updatedAt` set to the import time (one ISO string), across
        `recipes, pantry, customIngredients, customHacks, userIngredients, cookedMeals, groceryList`
        (the same key set D-019's tombstone-clear loop uses).
  - [ ] Items NOT in the import file keep their existing `updatedAt` unchanged.
  - [ ] The stamp is applied BEFORE `var savePromise = saveData();` so it persists to localStorage +
        Firestore in the same save.
  - [ ] Trace: a previously-deleted item (tombstone time T in the past) re-imported now has
        `updatedAt > T`, so `applyTombstones()` keeps it (does not fall into the `!it.updatedAt` or
        `updatedAt <= tombAt` delete branches).
  - [ ] Existing import behavior is otherwise unchanged (existing-wins-on-collision union, D-019
        tombstone-clear, backup, render calls, awaited save + success toast).

constraints:
  - Reuse the existing `stampUpdated(item)` helper (or an inline `new Date().toISOString()`); do not
    add a new helper.
  - Do NOT change `unionById` argument order (existing item wins a true duplicate — D-003 / import
    semantics stay intact).
  - Do NOT modify the D-019 tombstone-clear block or the write path; this task is purely additive.
  - app.js only. Data-integrity surface — build solo, do not chain.

test steps:
  - [ ] `node --check app.js` passes.
  - [ ] `npx playwright test tests/smoke.spec.js tests/button-smoke.spec.js` — 0 broken.
  - [ ] Manual/emulator (flag as human-verified if not automatable): import a file containing an id
        that currently carries a tombstone → item appears AND still there after a reload + ~2 min.

---

<!-- ═══════════════════════════════════════════════════════
     gap-2026-07-14 · /go idle-triage gap (found live, via chat)
     Risk: High · Execution: NOT chained (automation/OS surface — Hard Rule 10 / D-023)
     ═══════════════════════════════════════════════════════ -->

### TASK-014 · Fix `/go` idle-triage gap: Invoke-Autopilot never triggers Triage for untriaged captures
status: done
review: Codex correctly implemented and tested this fix on branch `task-014` (commit 37f58b9), but
  its own commit-scope guard permanently blocks it from committing anything under `tools/` (deny-
  listed as "this repo's own automation scripts") — so it could never land this itself. Claude
  verified the diff against every acceptance criterion, verified the CHANGELOG.md/TEST_REPORT.md
  evidence (isolated `/go -DryRun` fixture reproduced the exact TRIAGED-message scenario), and
  completed the commit. Held at `approved` rather than `done` per D-032 (automation/OS surface) —
  note this means the same session both completed and reviewed this change; there was no
  independent second set of eyes for this one. Land with `/merge TASK-014` then `/merge TASK-014
  yes` when ready.
source: human-reported gap (2026-07-14 conversation) — the intended behavior is already documented at DECISIONS.md D-035, code just doesn't implement it
priority: P1
depends-on: none
files: tools/Dispatch-Commands.ps1

context:
  DECISIONS.md D-035 ("An idle `/go` triages instead of dead-ending") says `/go`'s planning phase
  should fire when there is EITHER approved work to convert OR new captures to triage. The shipped
  `Invoke-Autopilot` only implements the first half:

    if (-not (Get-TaskTable | Where-Object { $_.Status -eq 'codex' }) -and (Get-UnconvertedBQCount) -gt 0) {

  There is no check for untriaged files in `captures/inbox/`. Today, sending `/go` with a fresh,
  untriaged capture and nothing else build-ready silently replies "Nothing to do -- no approved
  work is build-ready." instead of triaging it and reporting the resulting PROP number — exactly
  the dead-end D-035 was written to close. Confirmed live by reading the current script; D-035's
  own text warns about this exact failure mode elsewhere ("documentation that describes machinery
  nobody built is not aspiration; it is a false claim").

acceptance:
  - [ ] Add a way to detect untriaged captures — e.g. a `Get-UntriagedCaptureCount` helper counting
        `*.md` files in `captures/inbox/` with frontmatter `status: new` (mirror
        `Get-UnconvertedBQCount`'s shape and style).
  - [ ] Widen the "Plan once" trigger in `Invoke-Autopilot` to also fire when untriaged captures
        exist: `-not (codex-status task exists) -and ((Get-UnconvertedBQCount) -gt 0 -or
        (Get-UntriagedCaptureCount) -gt 0)`.
  - [ ] When planning ran ONLY because of untriaged captures (no unconverted BUILD_QUEUE items) and
        still leaves nothing build-ready, the summary must say so plainly and name the next action —
        e.g. "TRIAGED n new idea(s) into proposals. Reply Approve <n>, then /go." (matching D-035's
        own described summary text) — instead of falling into the generic "Nothing to do" branch.
  - [ ] No change to `/run`, `/build`, `/review`, `/merge`, `/status`, `/next`, `/stop`, `/enable`,
        `/disable` behavior.
  - [ ] No change to the "build exactly one task" loop, dependency handling, or auto-merge logic in
        `Invoke-Autopilot` — only the planning trigger condition and the idle-triage-only summary.

constraints:
  - Automation/OS-surface change (Hard Rule 10 / D-023): build solo, never chained, regardless of
    what any group header elsewhere says.
  - Red-zone surface (D-032: "the AI Dev OS / automation itself") — review should land this at
    `status: approved` (held for human merge via `/merge`), never auto-merge to `done`, no matter
    how clean the diff looks.
  - Do not touch `Apply-Decisions.ps1` or its ordering relative to Triage inside `run-claude.ps1` —
    that decisions-before-triage sequencing is intentional; this task only changes whether `/go`
    decides to invoke planning at all, not what planning does once invoked.
  - Do not add a new scheduled task, dispatcher, or polling mechanism — reuse the existing
    `Invoke-RunPhase` call already used for the BUILD_QUEUE case.

test steps:
  - [ ] `-DryRun`: with a fresh `captures/inbox/*.md` (status: new) and nothing else build-ready,
        confirm the dry-run path reports it would run planning instead of "nothing to do".
  - [ ] Live: with one fresh test capture and nothing else queued, send `/go`; confirm the reply
        shows a new PROP number was created and reads like the D-035 example, not "Nothing to do".
  - [ ] Regression: confirm today's only supported case (BUILD_QUEUE already has an unconverted
        approved item) still triggers planning and builds identically to before.
  - [ ] Confirm `/run`, `/build`, `/review` are byte-for-byte unchanged in behavior.

---

<!-- ═══════════════════════════════════════════════════════
     gap-2026-07-15/16 · less-babysitting redesign: auto-promote (D-042) + /audit (D-043)
     Risk: High · Execution: NOT chained (automation/OS surface — Hard Rule 10 / D-023)
     ═══════════════════════════════════════════════════════ -->

### TASK-016 · Auto-promote (D-042) + redesigned `/audit` (D-043) — supersedes TASK-015
status: done
review: Claude implemented directly (same `tools/` reasoning as TASK-014/017/018 — Codex cannot
  commit here). Held at `approved` for human `/merge`, not auto-merged, same disclosed same-session
  build+review caveat as every other automation-surface item tonight. Landed on branch `task-016`
  (commit a8bbf60), pushed. Land with `/merge TASK-016` then `/merge TASK-016 yes` when ready.
source: human request (2026-07-15/16 conversation) — "I want less role as much as possible," followed
  by a full redesign discussion (musing-vs-commitment risk, D-032 scope mismatch, audit token cost,
  summary drift) before landing on this shape. Supersedes the original **TASK-015 (`/suggest`)** plan
  entirely — `/suggest`'s whole job (recommend the best pending item) stops being needed once nothing
  routine sits pending waiting for a reply; TASK-015 is retired, not built.
priority: P1
depends-on: none
files: planning/PROPOSALS.md, PROMPTS.md, run-claude.ps1, tools/Invoke-AutoPromote.ps1 (new),
  planning/AUDIT_SUMMARY.md (new), tools/Run-Audit.ps1 (new), tools/Dispatch-Commands.ps1,
  n8n-telegram-inbox.json

context:
  **D-042 (auto-promote):** every proposal now leads with TWO fields, not one — the existing
  `▶ Decision` (Approve/Park/Reject/Clarify) plus a new `▶ Risk` (Low/High, the exact reversible-
  vs-red-zone criteria D-032 already uses at merge time, applied here at idea time instead).
  `Decision: Approve` + `Risk: Low` auto-promotes straight to `BUILD_QUEUE.md` — no human reply
  needed. Everything else (any other Decision, `Risk: High`, or no Risk field at all — e.g. an old
  proposal from before this existed) is completely untouched and still waits for a human reply,
  exactly as before. Deterministic, no LLM judgment at the promotion step itself — Triage only ever
  recommends; `tools/Invoke-AutoPromote.ps1` (mirroring `Apply-Decisions.ps1`'s own shape) is the
  mechanical act, run from `run-claude.ps1` between Phase 2 (Claude's Triage session) and Phase 2b
  (the commit-scope guard) so its edits land in the same allowed-surface check and commit.

  **D-043 (`/audit` redesign):** `/audit` is on-demand only — never scheduled, never polled. It
  triggers two ways: (1) a human sends `/audit` directly; (2) `/go`'s autopilot falls back to it
  automatically, but ONLY when genuinely nothing else is queued (no `status: codex` task, nothing
  unconverted in `BUILD_QUEUE.md`) — the same "no idea, just find something and build it" case the
  human described wanting. Cost-gated two ways: a cheap `git diff <last-audited-commit>..HEAD --
  app.js index.html style.css` runs BEFORE any LLM call — an empty diff means "nothing changed,
  nothing new to look for," reported and exited with ZERO tokens spent, however many times `/go` is
  pressed with nothing changing (the human's stated brain-fog-week worry). A non-empty diff (or a
  stale/missing summary) triggers a real Claude session, but handed only the diff + the persisted
  `planning/AUDIT_SUMMARY.md` notes, never the whole app again — except a full re-scan every 30 days
  flat (one rule, not a count-or-time combo), so the incrementally-maintained summary's drift can't
  compound indefinitely uncorrected. Findings flow through the exact same Proposal contract (and
  therefore the exact same D-042 auto-promote gate) as a human capture — `Run-Audit.ps1` calls
  `Invoke-AutoPromote.ps1` itself right after writing findings, so a Low-risk finding is immediately
  queue-ready, and the SAME `/go` press that triggered the audit can also plan-convert and build it —
  "find AND build," not "find, then wait for another press."

acceptance:
  - [x] `planning/PROPOSALS.md`'s Proposal contract gains the `▶ Risk` field; header explains the
        auto-promote behavior.
  - [x] `PROMPTS.md` P9 and `run-claude.ps1`'s STEP A prompt both require Risk on every proposal.
  - [x] `tools/Invoke-AutoPromote.ps1`: scans every `status: pending` proposal; auto-promotes only
        `Decision: Approve` + `Risk: Low`; leaves everything else (other Decision, Risk: High, no
        Risk field, already-decided) completely untouched. No LLM call.
  - [x] Wired into `run-claude.ps1` between Phase 2 and Phase 2b.
  - [x] `planning/AUDIT_SUMMARY.md` scaffold: `last-audited-commit` / `last-full-refresh` state lines
        (script-owned) + prose sections (Claude-owned).
  - [x] `tools/Run-Audit.ps1`: Preflight (repo/git/branch/clean-tree), git-diff gate before any LLM
        call, 30-day flat full-refresh rule, capped at 5 new findings, commit-scope guard (only
        `PROPOSALS.md`/`AUDIT_SUMMARY.md` from the LLM session), calls `Invoke-AutoPromote.ps1`
        itself afterward, self-contained commit + push (same style as `Run-Merge.ps1`).
  - [x] `/audit` wired into `Dispatch-Commands.ps1`'s switch, gated behind `$AUTOMATION_ENABLED`
        (mutates the repo, same treatment as `/run`/`/build`/`/review`/`/go`).
  - [x] `n8n-telegram-inbox.json`'s command regex + comment updated to recognize `audit` — learned
        from `/merge` silently mis-routing as an unrecognized capture for a full day after D-036
        shipped it; would have hit `/audit` too if left unfixed.
  - [x] `Invoke-Autopilot`'s idle path: triggers the audit only when truly nothing is queued; if the
        audit auto-promotes something, immediately runs Plan (`Invoke-RunPhase`) so the build loop
        below can still pick it up in the same `/go` press; summary reports the audit's own result
        when nothing else happened.

constraints:
  - Automation/OS-surface (Hard Rule 10 / D-023): solo, never chained.
  - `/audit` never edits `app.js`/`index.html`/`style.css` — read-only against the app, exactly like
    Triage is read-only against captures.
  - No new scheduled task, cron, or polling loop for `/audit` — on-demand only, per the human's
    explicit ask.
  - Auto-promote never applies to a proposal missing the Risk field (safe default: treat as needing
    a human reply, never guess risk retroactively for old proposals).

test steps:
  - [x] `Invoke-AutoPromote.ps1` verified in isolation against a 5-proposal fixture: Approve+Low
        promoted; Approve+High untouched; Approve+no-Risk-field untouched; Park+Low untouched;
        already-decided untouched. `build:`/`priority:` fields in the resulting `BUILD_QUEUE.md`
        block verified correct after fixing two regex mismatches found during this same testing.
  - [x] `Run-Audit.ps1`'s mode-decision logic (fresh scaffold / recently-refreshed / stale /
        exactly-at-the-30-day-boundary) verified in isolation against fixture summary text — all
        four cases resolved correctly.
  - [x] All changed `.ps1` files parse clean (`[System.Management.Automation.Language.Parser]::
        ParseFile`); `n8n-telegram-inbox.json` re-validated as well-formed JSON after the raw-text
        regex edit.
  - [ ] Live (human-verified, next real idle `/go` or manual `/audit`): confirm a real audit run
        produces a sensible finding, auto-promotes correctly, and the summary/state file updates as
        expected.

---

<!-- ═══════════════════════════════════════════════════════
     gap-2026-07-15 · overnight run notifies on failure instead of failing silently (D-039)
     Risk: High · Execution: NOT chained (automation/OS surface — Hard Rule 10 / D-023)
     ═══════════════════════════════════════════════════════ -->

### TASK-017 · Add Send-Notification: push a Telegram notice on any Preflight abort or mid-run halt
status: done
review: Same reasoning as TASK-014 (D-040) — this touches `run-claude.ps1` directly, which Codex's
  commit-scope guard would also permanently block, so Claude wrote it directly rather than queuing
  a doomed Codex build. Verified in isolation (a scratch outbox file, no git/repo involved): empty
  outbox, second-entry accumulation with the `---` separator, and the `No pending replies.`
  placeholder all format correctly; the full script parser-checks clean. Held at `approved` rather
  than `done` per D-032 — same session wrote and reviewed this, no independent second set of eyes.
  Land with `/merge TASK-017` then `/merge TASK-017 yes` when ready.
source: human request (2026-07-15 conversation) — "how would we know that something is ongoing" /
        "why do we keep having problems" led to: failures should push a notification, not sit silent
priority: P1
depends-on: none
files: run-claude.ps1

context:
  `Abort-Preflight` and `Halt-Automation` in `run-claude.ps1` previously only wrote to
  `claude-session.log` (and, for halts, `STATUS.md`) — there was no Telegram notification path at
  all, since this scheduled-task script has no Telegram command/reply of its own to attach one to.
  That silence is exactly what let the overnight run abort on a dirty working tree for at least
  three consecutive runs (2026-07-14 02:00/21:00, 2026-07-15 02:00) before a human noticed — and it
  was only noticed because `planning/DIGEST.md` sat on 2026-07-05 content for ten days. See D-039.

acceptance:
  - [x] New `Send-Notification` function: appends an entry to `captures/replies/OUTBOX.md` using the
        exact same format `Dispatch-Commands.ps1`'s `Write-Reply` already uses (`## <id>` header,
        timestamp, blank line, text; `---`-separated when the outbox already has real content;
        correctly treats the `No pending replies.` placeholder as empty).
  - [x] Only attempts `git add`/`commit`/`push` of that one file when already on a clean `main`
        (checked via `git branch --show-current`) — never tries to switch branches to deliver a
        notification, matching Preflight's own no-auto-remediation stance.
  - [x] Wrapped in try/catch so notification delivery can never itself fail the abort/halt path.
  - [x] Called from both `Abort-Preflight` (exit 2) and `Halt-Automation` (exit 1), with a concise,
        actionable message (Reason + Required action, or Reason + "investigate before next run").
  - [x] `STATUS.md`'s halt-entry wording updated to stop claiming "nothing... was notified this run"
        now that it is.

constraints:
  - Automation/OS-surface change (Hard Rule 10 / D-023): build solo, never chained.
  - Red-zone surface (D-032) — held at `approved`, never auto-merged.
  - No new n8n workflow, no new scheduled task — reuses the existing `n8n-telegram-replies.json`
    relay (~2 min poll) and the existing `captures/replies/OUTBOX.md` outbox exactly as-is.

test steps:
  - [x] Isolated scratch-file test (no git): write to empty/nonexistent outbox, append a second entry
        (confirms `---` separator + accumulation), and confirm the placeholder is treated as empty —
        all three passed.
  - [x] `[System.Management.Automation.Language.Parser]::ParseFile` on the full script: no syntax
        errors.
  - [ ] Live (human-verified, next real Preflight abort or halt): confirm a Telegram message actually
        arrives via the existing relay.

---

<!-- ═══════════════════════════════════════════════════════
     gap-2026-07-15 · /merge crash + silent -DryRun failure (D-041)
     Risk: High · Execution: NOT chained (automation/OS surface — Hard Rule 10 / D-023)
     ═══════════════════════════════════════════════════════ -->

### TASK-018 · Fix array-splat parameter binding in Invoke-MergePhase/BuildPhase/ReviewPhase
status: done
review: Landed directly on `main` (bootstrapping exception, see below), not held at `approved` —
  this is the one case tonight that could NOT be held for `/merge`. `/merge` was the thing
  broken, so there was no way to use it to land its own fix. Verified directly against the real
  target scripts before landing: `/merge TASK-014` (summary) and `/merge TASK-014 yes` (Confirm,
  forced `-DryRun` for safety) both bound correctly and produced expected output; `Run-Codex-Build.ps1
  -DryRun` and `Run-Claude-Review.ps1 -DryRun` via the fixed pattern also bound correctly. Landed with
  explicit human authorization for this specific bootstrapping step (2026-07-15 conversation), not a
  general precedent for skipping the hold-for-`/merge` gate.
source: found live while testing `/merge TASK-014` for real (2026-07-15 conversation)
priority: P0
depends-on: none
files: tools/Dispatch-Commands.ps1

context:
  `Invoke-MergePhase`, `Invoke-BuildPhase`, and `Invoke-ReviewPhase` all built an array and splatted
  it (`$a = @('-TaskId', $taskId); ... @a`), assuming array splatting binds `-Name value` pairs the
  way hashtable splatting does. It doesn't — PowerShell array splatting is purely positional.
  Confirmed empirically (plain function, builtin cmdlet, script files, switch-only and mandatory-
  positional targets): every case silently or loudly mis-bound. For `/merge`: `'-TaskId'` itself got
  bound to `Run-Merge.ps1`'s mandatory `$TaskId`, leaving the real task id nowhere to go — crashed
  the whole dispatcher every time, so `/merge` has never worked over Telegram since D-036 shipped it
  the day before. For `/build`/`/review`: no crash, but `-DryRun` silently never activated at all.
  See DECISIONS.md D-041.

acceptance:
  - [x] `Invoke-MergePhase`: `$a` is now a hashtable (`@{ TaskId = $taskId }`, `Confirm`/`DryRun` keys
        added conditionally), splatted the same way.
  - [x] `Invoke-BuildPhase`/`Invoke-ReviewPhase`: same hashtable-splat conversion for `-DryRun`.
  - [x] No change to any other function or command's behavior.

constraints:
  - Automation/OS-surface change (Hard Rule 10 / D-023): solo, never chained.
  - Bootstrapping exception to D-032/D-040's hold-for-`/merge` pattern — see review note above. Not
    a precedent; every other automation-surface change still gets held.

test steps:
  - [x] `[System.Management.Automation.Language.Parser]::ParseFile`: no syntax errors.
  - [x] Real `Run-Merge.ps1` invocation via the fixed pattern, summary mode: correct output, exit 0.
  - [x] Real `Run-Merge.ps1` invocation via the fixed pattern, Confirm + forced `-DryRun`: correct
        "[DRY RUN] would run the auto-merge gates..." output, exit 0.
  - [x] Real `Run-Codex-Build.ps1 -DryRun` / `Run-Claude-Review.ps1 -DryRun` via the fixed pattern:
        both responded sensibly (no crash) — build correctly reported the actual dirty-tree state at
        the time, review correctly reported nothing pending.
  - [ ] Live (human-verified): a real `/merge TASK-014` from Telegram now returns the summary instead
        of crashing.

---

### TASK-019 · `/merge` auto-rebases the branch when its own dispatch commit stales it
status: done
review: Claude implemented directly (tools/, same D-040 reasoning as TASK-014/016/017/018 — Codex
  cannot commit here). Held at `approved` for human `/merge`, not auto-merged — this is the merge
  gate itself, squarely automation-surface/Hard-Rule territory. Verified the two new code paths
  (clean auto-rebase, conflicting auto-rebase) in an isolated scratch git repo before landing, since
  a bug in this exact file is unusually expensive to discover. The branch will need one manual
  `git rebase main` + force-push immediately before this specific `/merge` lands, same as any other
  held task caught by the bug this fixes — the fix cannot retroactively apply to its own first
  landing.
source: found live while repeatedly retrying `/merge TASK-014 yes` / `/merge TASK-016 yes`
  (2026-07-16 conversation)
priority: P0
depends-on: none
files: tools/Run-Merge.ps1

context:
  Both TASK-014 and TASK-016 blocked over and over with "MERGE BLOCKED: main is not an ancestor of
  task-X (it moved on). Rebase the branch, then /merge again" — even seconds after being freshly
  rebased onto main by hand. Root cause, confirmed by reading `claude-session.log` and the exact
  commit sequence on `main`: `Dispatch-Commands.ps1` commits an administrative "command received"
  marker to `main` immediately before dispatching to any handler (its own Preflight needs a clean
  tree, and the freshly-arrived command file is itself an uncommitted change). That marker commit
  advances `main` by exactly one commit every single time a `/merge` command is processed, so the
  ancestor check in `Run-Merge.ps1` was checking against a `main` that had *already* moved past
  whatever the branch was rebased onto, moments earlier, in the very same run. This is structural,
  not incidental — no `/merge` could ever succeed through the normal dispatch path for this reason
  alone, independent of the branch's real content. See DECISIONS.md D-044.

acceptance:
  - [x] `Run-Merge.ps1`: when the ancestor check fails, auto-rebase the branch onto `main`
        (`git rebase main`) before running `npm test`.
  - [x] Clean rebase: force-push the branch (`git push --force-with-lease origin <branch>`, never
        `main`) and continue the merge normally.
  - [x] Conflicting rebase: abort the rebase, check out `main`, block with a clear message asking a
        human to resolve it by hand — the auto-rebase only removes the self-inflicted case, it does
        not weaken the gate for a genuinely stale or conflicting branch.
  - [x] The pre-existing ancestor check right before the actual fast-forward is left in place as a
        final safety net (handles the rare case of something else landing on `main` during the
        `npm test` window).
  - [x] No change to any other gate (task must be `approved`, main/branch clean, npm test passes and
        leaves the tree clean, fast-forward only).

constraints:
  - Automation/OS-surface change (Hard Rule 10 / D-023): solo, never chained.
  - Never force-push `main` itself — only the task branch. This is the property every other
    decision in this file depends on (main is append-only, safe for any clone to pull).

test steps:
  - [x] `[System.Management.Automation.Language.Parser]::ParseFile`: no syntax errors.
  - [x] Isolated scratch repo, guaranteed-conflict scenario (both branches edit the same line):
        auto-rebase correctly detects the conflict (`$LASTEXITCODE -ne 0`), aborts, reports.
  - [x] Isolated scratch repo, conflict-free scenario (branches touch different files): auto-rebase
        completes cleanly (`$LASTEXITCODE -eq 0`), branch ends up correctly rebased onto main.
  - [x] Live (human-verified): landed (commit 6f7c471) after one more manual rebase (the fix cannot
        rescue its own first landing, as noted above) plus a human-authorized direct `Run-Merge.ps1
        -Confirm` invocation when a second self-inflicted staling recurred mid-Telegram-round-trip.

---

### TASK-020 · Fix Invoke-Git crashing on git's own stderr progress output in Run-Merge.ps1
status: done
owner: claude
source: found live the first real time TASK-019's auto-rebase step ran, processing `/merge TASK-014
  yes` (2026-07-16 conversation)
priority: P0
depends-on: TASK-019
files: tools/Run-Merge.ps1

context:
  The very first live run of D-044's auto-rebase step crashed the whole dispatcher instead of
  rebasing task-014. `Run-Merge.ps1` sets `$ErrorActionPreference = 'Stop'` at the top; under that
  setting, PowerShell promotes ANY stderr text from a native command into a terminating exception --
  even a fully successful `git rebase` printing its ordinary "Rebasing (1/1)" progress line, which
  git always writes to stderr by design. `Run-Merge.ps1`'s own `Invoke-Git` was a bare `git @args`
  passthrough with none of the EAP-lowering protection `Dispatch-Commands.ps1`'s sibling helper
  already had (see that file's own `Invoke-Git`, lines 86-91) -- every OTHER git call in this file
  had simply never happened to write anything to stderr, so the gap stayed invisible until `git
  rebase` (which always does) finally exercised it. Confirmed the actual `git rebase` had succeeded
  before the script died (`git merge-base --is-ancestor main task-014` was true afterward) -- this
  was purely a PowerShell error-handling bug, not a git or logic bug. See DECISIONS.md D-044 addendum.

acceptance:
  - [x] `Invoke-Git` lowers `$ErrorActionPreference` to `'Continue'` for the duration of each git
        call (restored in a `finally`), matching `Dispatch-Commands.ps1`'s pattern.
  - [x] Does not swallow stderr at the source -- callers that want it (the auto-rebase conflict
        message) can still capture it via their own `2>&1`.
  - [x] No change to any other gate or behavior.

constraints:
  - Automation/OS-surface change (Hard Rule 10 / D-023): solo, never chained.
  - Bootstrapping exception to D-032/D-040's hold-for-`/merge` pattern, same as TASK-018 -- `/merge`
    was the thing broken, so there was no way to use it to land its own fix. Not a precedent.

test steps:
  - [x] `[System.Management.Automation.Language.Parser]::ParseFile`: no syntax errors.
  - [x] Isolated scratch repo, reproducing the EXACT `$ErrorActionPreference = 'Stop'` context (the
        gap in D-044's own first verification, which had NOT reproduced this): conflict-free rebase
        now completes without crashing (`LASTEXITCODE -eq 0`, no exception).
  - [x] Same context, guaranteed-conflict scenario: still correctly detected (`LASTEXITCODE -ne 0`),
        no crash, conflict path reports as designed.
  - [x] Live: TASK-014's actual merge (the run that first crashed) completed successfully
        immediately after this fix landed (commit 976ad4d), fully automated, no manual rebase
        needed. TASK-016 landed the same way shortly after, confirming both fixes together.

---

### TASK-021 · Docs-vs-code consistency checker (tools/Check-DocsConsistency.ps1)
status: done
owner: claude
source: "ok lets do these" -- first of three follow-ups approved during the "less babysitting"
  philosophy discussion (2026-07-16 conversation), prioritized after the /merge blocker (TASK-019/020)
priority: P2
depends-on: none
files: tools/Check-DocsConsistency.ps1 (new), docs/ARCHITECTURE.md

context:
  Prose-encoded knowledge (CLAUDE.md, docs/DECISIONS.md, architecture docs) has no self-checking
  mechanism analogous to lint/type-checking for code, so it silently rots the same way tribal
  knowledge used to. First real run of this checker proved it isn't hypothetical: it found
  `docs/ARCHITECTURE.md` still describing `stripTagsDeep()` as an active safety measure, when that
  function (and the entire "shared recipes" import feature it protected) had been removed together
  in an earlier "remove dead code" commit. Not a live security hole -- the vulnerable import path is
  gone too -- but exactly the class of drift this tool exists to catch. See DECISIONS.md D-045.

acceptance:
  - [x] `tools/Check-DocsConsistency.ps1` extracts backtick-quoted identifiers from
        docs/ARCHITECTURE.md, docs/DATA_MODEL.md, docs/DECISIONS.md, and CLAUDE.md.
  - [x] Filters out wildcards, multi-word spans, file references, and D-NNN/TASK-NNN/BQ-NNN
        cross-references before checking.
  - [x] docs/ARCHITECTURE.md and docs/DATA_MODEL.md check against app.js/index.html/style.css only;
        docs/DECISIONS.md and CLAUDE.md additionally check against run-claude.ps1, AGENTS.md, and
        every tools/*.ps1, since those two docs cover the automation layer too.
  - [x] Reports each finding as `[doc] `span` -- 'identifier' not found in ...`; exits 1 if any found,
        0 if clean.
  - [x] The one real finding it surfaced (`stripTagsDeep()`) is fixed in docs/ARCHITECTURE.md.
  - [x] Standalone script only -- not wired into /audit or any Telegram command yet (D-045's
        deliberate scope limit).

constraints:
  - Automation/OS-surface change (Hard Rule 10 / D-023): solo, never chained.
  - No LLM call -- deterministic grep only, per CLAUDE.md's "if code can answer, code answers."
  - Held at `approved` for human `/merge`, not auto-merged, matching every other automation-surface
    task this session (D-040).

test steps:
  - [x] `[System.Management.Automation.Language.Parser]::ParseFile`: no syntax errors.
  - [x] Real run against the current repo: found 28 raw hits, reduced to 9 after the per-doc scope
        fix (the other ~19 were TASKS.md status vocabulary and automation-script identifiers now
        correctly resolved by the broadened scope). Manually reviewed all 9 remaining: 1 real
        (stripTagsDeep, fixed), rest are references to a separate ai-dev-os repo's config schema or
        one illustrative example in prose -- both acceptable per D-045's stated trade-off.
  - [ ] Live (human-verified): a real `/merge TASK-021 yes` lands it.

---

### TASK-022 · `DECISIONS.md` verify-pointer mechanism (tools/Verify-Decisions.ps1)
status: done
owner: claude
source: "ok lets do these" -- second of three follow-ups approved during the "less babysitting"
  philosophy discussion (2026-07-16 conversation)
priority: P2
depends-on: none
files: tools/Verify-Decisions.ps1 (new), docs/DECISIONS.md

context:
  D-045's docs-vs-code checker catches "this identifier doesn't exist anywhere anymore" for free, but
  some decisions are wrong in a way pure existence-checking can't see -- D-010's write guard is only
  actually honored if the guard clause is still in place, not just if the word `cloudReady` appears
  somewhere in the file. A decision record should be able to say, in one line, how a machine would
  confirm the guarantee it describes still holds. See DECISIONS.md D-046.

acceptance:
  - [x] `docs/DECISIONS.md` entries may carry `Verify: <file> contains "<text>"` or
        `Verify: <file> does not contain "<text>"` lines -- literal substring only, no regex, no
        shell execution, no `eval` (a decision record's check must stay as inspectable as its prose).
  - [x] `tools/Verify-Decisions.ps1` parses every `Verify:` line across the file, runs each one,
        reports any that fail, exits 1 if any fail / 0 if all pass or none exist.
  - [x] Three real pointers added as first working examples: D-003 (both write paths present),
        D-005 (`patchMissingNutrition(` exists), D-010 (`AppState.cloudReady` referenced).
  - [x] The file's own header documents the convention for future entries.
  - [x] Optional and additive -- not retrofitted onto all ~45 existing entries (Simplicity First).

constraints:
  - Automation/OS-surface change (Hard Rule 10 / D-023): solo, never chained.
  - No LLM call, no arbitrary code execution -- literal substring match only.
  - Held at `approved` for human `/merge`, not auto-merged, matching every other automation-surface
    task this session (D-040).

test steps:
  - [x] `[System.Management.Automation.Language.Parser]::ParseFile`: no syntax errors.
  - [x] Baseline (no Verify: lines): correctly reports "No Verify: pointers found."
  - [x] All 3 real pointers (4 total lines): correctly report pass.
  - [x] Temporarily broke one pointer (pointed at a nonexistent function name): correctly detected
        and reported the failure with the exact reason; restored and re-confirmed all pass.
  - [ ] Live (human-verified): a real `/merge TASK-022 yes` lands it.

---

### TASK-023 · Proactive pass: document undocumented Claude/Codex operating constraints
status: done
owner: claude
source: "ok lets do these" -- third of three follow-ups approved during the "less babysitting"
  philosophy discussion (2026-07-16 conversation)
priority: P3
depends-on: none
files: CLAUDE.md, docs/DECISIONS.md, docs/AI_OS_NOTES.md, planning/ROADMAP.md

context:
  A proactive review for constraints this session actually tripped over but that weren't recorded
  anywhere a future session would see them before hitting the same wall:
  - The TASKS.md-must-land-on-main-directly rule (D-040 addendum) cost ~15 minutes to diagnose the
    first time (TASK-019) because it was only implicit in how prior tasks happened to be committed,
    never stated as a rule.
  - The PowerShell EAP=Stop / native-stderr gotcha had already bitten Dispatch-Commands.ps1 once
    (fixed, with a good inline comment) and then bit Run-Merge.ps1 again (TASK-020) because the
    inline-comment fix was never promoted to CLAUDE.md's Tooling Gotchas, the one place a future
    session reads before touching either file.
  - The OUTBOX.md race between the PC dispatcher and n8n's reply-clearing step recurred five times
    this session with no stable record beyond a transient STATUS.md session-log entry.
  - `planning/ROADMAP.md`'s Known Issues still listed `printGroceryList()` as "defined, no button
    wired" -- stale since this session's earlier e2e-suite fix restored the button.

acceptance:
  - [x] CLAUDE.md's Tooling Gotchas gained three entries: the EAP/stderr promotion rule, the
        TASKS.md-goes-to-main rule, and the Start-ScheduledTask unreliability workaround.
  - [x] DECISIONS.md D-040 gained an addendum stating the commit-split rule explicitly.
  - [x] docs/AI_OS_NOTES.md (previously empty) gained three dated friction-log entries: the OUTBOX
        race, the Start-ScheduledTask unreliability, and the TASKS.md-to-main rule.
  - [x] planning/ROADMAP.md's stale `printGroceryList()` line removed.
  - [x] Pure documentation, no executable code touched -- committed directly to main, no branch/hold
        (unlike TASK-021/022, which ship actual tools/*.ps1 scripts with real execution risk).

constraints:
  - Docs-only; Claude's own ownership of CLAUDE.md/docs//planning/ per this file's own Claude
    Workflow section covers this directly, no /merge gate needed.

test steps:
  - [x] Re-read each edited file after writing to confirm no structural markdown breakage.
  - [x] Cross-checked the OUTBOX-race and TASKS-to-main claims against this session's actual git
        history before writing them down, rather than relying on memory of what happened.

---

### TASK-024 · Fix the OUTBOX.md / command-file push race at the root (retry, don't drop)
status: done
owner: claude
source: docs/AI_OS_NOTES.md's 2026-07-16 OUTBOX-race entry, fixed same-day at the user's request
  ("so why doont we fix it now")
priority: P1
depends-on: none
files: tools/Dispatch-Commands.ps1

context:
  Dispatch-Commands.ps1's two per-command commit+push sites (the "received" status marker on
  captures/commands/*.md, and the reply append to OUTBOX.md) never checked whether the push actually
  succeeded. n8n's independent reply-clearing step polls and pushes to the same OUTBOX.md on its own
  schedule, uncoordinated with this script -- when the two land close together, the dispatcher's push
  is silently rejected and the commit sits orphaned locally, later surfacing as a confusing rebase
  conflict on an unrelated branch. Hit five times in one session, each requiring manual diagnosis.
  See DECISIONS.md D-047.

acceptance:
  - [x] New shared `Invoke-CommitPushWithRetry` helper: on push rejection, fetch + reset --hard to
        origin's fresh tip, re-run a `Reapply` scriptblock that re-derives the change from in-scope
        values (never the stale file), retry -- up to 5 attempts with a short increasing backoff.
  - [x] Applied to both commit sites (the "received" marker and the OUTBOX.md reply).
  - [x] The reply site's pre-existing `Write-Reply` call (unconditional, before the DryRun-gated
        block) is NOT duplicated by the reapply block on the first attempt -- only re-invoked on an
        actual retry after a reset.
  - [x] No change to any other command's behavior.

constraints:
  - Automation/OS-surface change (Hard Rule 10 / D-023): solo, never chained.
  - The reset --hard is only ever applied to a commit this same script just created and never pushed
    -- never to a commit that reached origin or that any other actor could have seen.
  - Held at `approved` for human `/merge`, not auto-merged, matching every other automation-surface
    task this session (D-040).

test steps:
  - [x] `[System.Management.Automation.Language.Parser]::ParseFile`: no syntax errors.
  - [x] Real simulated race in an isolated sandbox: bare "origin" repo + two clones ("dispatcher" and
        "n8n"). Dispatcher stages a change against a stale base; n8n commits and pushes a conflicting
        change first; dispatcher's retry function correctly rejects on attempt 1, fetches/resets/
        reapplies, and succeeds on attempt 2 -- final origin content correct, no orphaned commits.
  - [ ] Live (human-verified): a real `/merge TASK-024 yes` lands it, and no further OUTBOX-race
        friction recurs across subsequent /merge cycles.

<!-- ═══════════════════════════════════════════════════════
     BQ-023 · Recipe paste: parse nutrition block + stop instructions at Nutrition header
     ═══════════════════════════════════════════════════════ -->

### TASK-025 · Recipe paste: parse nutrition block and stop instructions at Nutrition header
status: done
review: Codex's rework-retry (a24cdbc) flipped status to review without applying either must-fix
  security patch from the prior review (app.js was byte-identical); the follow-up auto-review then
  crashed (exit 1), leaving this stuck at blocked in a shape the auto-release logic doesn't match.
  Claude applied both patches directly (RECOGNIZED key whitelist + value clamp), verified with a
  9-case regression harness plus smoke/button-smoke, and re-applied the isolated app.js hunk onto
  main via `git apply --3way` (branch task-025 left unmerged, ~30+ commits stale). See REVIEW.md.
owner: codex
source: BQ-023
priority: P2
depends-on: none
files: app.js

context:
  `parseRecipeText()` (app.js) currently captures everything after the `Instructions:` section
  into the recipe's `instructions` field — it never stops at a `Nutrition` header, so the
  published nutrition block from structured recipe sites (panlasangpinoy, AllRecipes, etc.) is
  appended into `instructions` verbatim (pre-existing bug, confirmed PROP-030). The Recipe model
  already stores `nutritionPerServing` (calories, carbs, protein, fat, fiber, sodium) but the
  parser doesn't populate it — macros are estimated from `LOCAL_NUTRITION_DB` /
  `patchMissingNutrition()` instead, even when the pasted page supplies exact per-serving values.

  Typical nutrition line format (`|`-delimited, from PROP-030 example):
    Calories: 284kcal | Carbohydrates: 15g | Protein: 14g | Fat: 20g | Saturated Fat: 4g |
    Cholesterol: 31mg | Sodium: 793mg | Potassium: 1242mg | Fiber: 5g | Sugar: 6g | …
  Some sites use newline-separated `Key: value` lines instead — handle both.
  Extra micros (saturated fat, cholesterol, potassium, sugar, vitamins, calcium, iron) are
  silently dropped; the 6-field `nutritionPerServing` model is NOT extended.

acceptance:
  - [ ] `parseRecipeText()` stops appending to `instructions` when a line matches
        `/^(nutrition(al(\s+info(rmation)?)?)?|notes):?\s*$/i` (case-insensitive standalone
        header line) — no other change to how ingredients, servings, prep/cook time are parsed
  - [ ] After the Nutrition stop-point, the parser scans remaining lines for a nutrition block:
        (a) a single `|`-delimited `Key: value | Key: value …` line, or
        (b) consecutive `Key: value` lines (newline-per-nutrient format)
  - [ ] Parsed values mapped to `nutritionPerServing`: `Calories` → `calories` (strip `kcal`/`cal`),
        `Carbohydrates`/`Carbs` → `carbs` (strip `g`), `Protein` → `protein` (strip `g`),
        `Fat` (not Saturated Fat) → `fat` (strip `g`), `Fiber` → `fiber` (strip `g`),
        `Sodium` → `sodium` (strip `mg`). Keys are case-insensitive; a `Fat` match must not
        accidentally capture `Saturated Fat`.
  - [ ] When at least `calories` is parsed, set all six `nutritionPerServing` fields from the
        block (nutrients not found default to `0`).
  - [ ] When the pasted text has NO `Nutrition` header, the parser leaves `nutritionPerServing`
        unmodified — the existing `patchMissingNutrition()` estimation still runs as today.
  - [ ] No change to the paste-recipe modal UI, the post-parse save flow, or any code path
        other than `parseRecipeText()` itself.
  - [ ] `node --check app.js` passes.

constraints:
  - Do not add a parsing library — regex and string splits only.
  - Do not change the `nutritionPerServing` model shape or add new Recipe fields.
  - Do not modify `patchMissingNutrition()` or `LOCAL_NUTRITION_DB`.
  - If on reading `parseRecipeText()` the stop-point cannot be added cleanly, raise a blocker
    rather than restructuring the whole parser.

test steps:
  - [ ] Paste the PROP-030 example (Ginisang Pechay): confirm `instructions` contains none of
        `Calories / Carbohydrates / Protein / Sodium` and `nutritionPerServing` =
        `{calories:284, carbs:15, protein:14, fat:20, fiber:5, sodium:793}`
  - [ ] Paste a recipe with no `Nutrition` header: confirm `instructions` is unchanged from
        today and `nutritionPerServing` is still estimated (not zeroed out)
  - [ ] Paste a recipe with a newline-per-nutrient nutrition block: confirm parsing works
  - [ ] Run `npx playwright test tests/smoke.spec.js tests/button-smoke.spec.js` — 0 broken

---

<!-- ═══════════════════════════════════════════════════════
     BQ-024/025/026 · Alpha-stability batch: pantry clear-expired, voice bulk-add newline,
     Prep Mode persistence
     Risk: Low · Execution: Chained
     ═══════════════════════════════════════════════════════ -->

### TASK-026 · Add "Clear expired" button to pantry header (bulk-delete all expired items)
status: done
owner: codex
source: BQ-024/025/026 (alpha-stability batch)
priority: P2
depends-on: none
files: app.js, index.html

context:
  Users can mark pantry items with `expiryDate` (card expand, or `exp:DATE` from TASK-008) but
  there is no fast path to remove all expired items at once — only one-by-one card delete.
  TASK-011 established the mandatory explicit-tombstone pattern for bulk deletes: set
  `AppState.deletions[String(id)] = new Date().toISOString()` for EVERY deleted id BEFORE
  calling `saveData()`, bypassing `recordLocalDeletions()`'s MASS_DELETE_GUARD (D-029, which
  ignores batches > 5 simultaneous disappearances). This task reuses that exact pattern.

  Expired = `item.expiryDate` is truthy AND `new Date(item.expiryDate) < todayMidnight`
  where `todayMidnight = new Date(new Date().toDateString())`.

acceptance:
  - [ ] A "Clear expired" button appears in the pantry section header near the existing
        Select/search controls — rendered ONLY when at least one item in `AppState.pantry`
        is expired (per the definition above); hidden otherwise
  - [ ] Clicking "Clear expired" opens a confirm dialog: "Remove N expired item(s) from your
        pantry?" where N = count of expired items. Use the existing `showConfirmDialog()`.
  - [ ] On confirm: for each expired item, set
        `AppState.deletions[String(item.id)] = new Date().toISOString()`, then remove it from
        `AppState.pantry`, then call `saveData()` once and `renderPantry()` — all tombstones
        set BEFORE the single save call.
  - [ ] Items with no `expiryDate` or `expiryDate >= today` are untouched.
  - [ ] After deletion, the button is hidden if no expired items remain.
  - [ ] TASK-011 "Select" mode state is unaffected (exits cleanly if "Clear expired" is used
        while Select is active).
  - [ ] `node --check app.js` passes.

constraints:
  - CRITICAL: explicit tombstone per item BEFORE `saveData()` — do NOT rely on
    `recordLocalDeletions()`'s diff to capture bulk deletes (D-029 guard blocks batches > 5).
  - Do not change the single-item delete path or the Select-mode bulk delete from TASK-011.
  - Match existing pantry header control style; minimize CSS additions.
  - If any Prep Mode recipe-step state references `AppState.pantry` items by id, raise a
    blocker rather than silently clearing them from under an active session.

test steps:
  - [ ] Add 3 pantry items: 1 expired (yesterday), 1 expiring tomorrow, 1 no expiry.
        Confirm "Clear expired" button is visible.
  - [ ] Click "Clear expired"; dialog shows "Remove 1 expired item(s)…"; confirm → only the
        yesterday item disappears; the other two remain.
  - [ ] Reload; confirm the deleted item is gone and the other two persist.
  - [ ] With only non-expiring items, confirm "Clear expired" is hidden.
  - [ ] Bulk-delete 6+ expired items; reload; confirm all stay deleted (tombstone test).
        Flag as human-verified if not automatable.
  - [ ] Run `npx playwright test tests/smoke.spec.js tests/button-smoke.spec.js` — 0 broken.

---

### TASK-027 · Bulk add voice: auto-insert newline after each recognized item (no manual Enter)
status: done
owner: codex
source: BQ-024/025/026 (alpha-stability batch)
priority: P2
depends-on: none
files: app.js

context:
  PROP-033: current voice bulk-add requires the user to press Enter between each spoken
  ingredient, making the flow a tap-type hybrid instead of truly hands-free. The fix is to
  auto-append a newline after each FINAL speech recognition result so the next spoken item
  lands on its own line automatically.

  Before writing code: trace the voice-add flow. Find the `SpeechRecognition` handler
  (likely near `openBulkAddVoice()` / `#bulk-add-textarea`). Confirm whether each `result`
  event appends to the textarea or replaces it, and whether interim vs final results are
  handled separately. If the implementation cannot be extended cleanly, raise a blocker.

acceptance:
  - [ ] After each FINAL `SpeechRecognition` result is appended to `#bulk-add-textarea`,
        a newline (`\n`) is automatically inserted — the user does NOT need to press Enter
        or tap between items
  - [ ] Speaking two items in sequence ("Chicken thigh 500g" then pause then "Garlic 3 cloves")
        produces two separate lines in the textarea with no manual input
  - [ ] Each appended item is trimmed of leading/trailing whitespace before the newline is added
  - [ ] Interim (in-progress) recognition results are NOT auto-newlined; only the FINAL result
        for each utterance gets the trailing newline
  - [ ] Manual typing between voice entries still works; the textarea remains editable
  - [ ] The existing Speak button toggle, mic icon state, and stop-voice flow are unchanged
  - [ ] `node --check app.js` passes.

constraints:
  - Do not add silence-detection or pause-length logic — the newline after a final result is
    sufficient; do not change `SpeechRecognition` config (language, interimResults setting, etc.)
  - Do not change `confirmBulkAdd()` parsing — it already handles one item per line
  - No HTML or CSS changes
  - If interim results are currently appended (not just shown), only the final result gets the
    auto-newline; interim content is replaced by the final result as today

test steps:
  - [ ] Open Bulk Add, tap Speak, say "Chicken thigh 500g" then pause; confirm a line appears
        and the cursor is on the next line automatically (no manual Enter)
  - [ ] Say "Garlic 3 cloves" next; confirm it appears as a second separate line
  - [ ] Submit the textarea as-is; confirm both items parse correctly into the pantry
  - [ ] Run `npx playwright test tests/smoke.spec.js tests/button-smoke.spec.js` — 0 broken

---

### TASK-028 · Persist Prep Mode active session to localStorage (survive browser close/reopen)
status: done
review: Retroactively verified 2026-07-22 — never got a real review because it was chained onto
  TASK-027's branch (`task-027`), which merged to `main` under TASK-027's own review/approval
  before TASK-028's status was ever flipped off `review`. No `task-028` branch was ever created
  (correct — Sprint Execution Mode built both on one shared branch), but `Run-Claude-Review.ps1`'s
  "first status: review task" lookup derives a branch name mechanically from the task ID, so it
  kept trying (and failing) to find `task-028` on every subsequent /review, blocking TASK-036's
  real auto-chained review behind it. Code confirmed present and correct on `main` by direct
  inspection: `AppState.prepModeSession` persists via the existing `saveData()` path (localStorage
  + Firestore, Hard Rule 5 respected — no new write call site), `restorePrepModeSession()` is
  wired into all three init/data-load paths, `openPrepMode()` filters deleted-recipe ids via
  `.filter(Boolean)` and clears the session if none remain (graceful degradation, matches
  acceptance criterion), `closePrepMode()` clears state. All 6 acceptance criteria verified met.
  `docs/DATA_MODEL.md` documentation gap (flagged in this task's own CHANGELOG deviation, never
  done) closed in the same pass. See `docs/AI_OS_NOTES.md` for the underlying OS gap this
  surfaced (chained-task review-branch lookup).
owner: codex
source: BQ-024/025/026 (alpha-stability batch)
priority: P2
depends-on: none
files: app.js

context:
  PROP-034: starting a Prep Mode work session and closing the browser reverts to the "Start
  Work" prompt on reopen — the active session state is not persisted. The fix must identify
  whether the relevant Prep Mode state already lives in `AppState` (and therefore in the
  existing `saveData()` path) or only in memory, then fix accordingly.

  Before writing code: trace `renderPrepMode()` to understand the exact shape of an "active"
  Prep Mode session — which recipes, current step index or equivalent. Determine whether this
  state is already in `AppState` (fix: read it back correctly in `renderPrepMode()`) or
  transient (fix: add it to AppState so `saveData()` captures it). The two approaches differ:
    (A) Already in AppState → `renderPrepMode()` isn't restoring it; fix the read path only.
    (B) Transient → add to AppState; persist via the existing `saveData()` call.
  If the state includes non-JSON-serializable values, raise a blocker first.

acceptance:
  - [ ] Starting a Prep Mode work session persists the active state so it survives a browser
        close (via approach A or B above, whichever the code trace indicates)
  - [ ] On app load / `renderPrepMode()` run, the active session is restored and the user sees
        their in-progress session rather than the "Start Work" prompt
  - [ ] Ending the session (existing end/stop action) clears the persisted state so the next
        open shows "Start Work"
  - [ ] If the persisted session references recipes since deleted, the restore degrades
        gracefully: falls back to "Start Work" or filters missing recipes — no crash
  - [ ] No change to Prep Mode UX beyond the restore behavior; no new UI elements
  - [ ] `node --check app.js` passes.

constraints:
  - Prefer approach A (minimal fix) if available; use approach B (add to AppState) only if
    the session state is genuinely transient.
  - If approach B introduces a new localStorage key, add a note in `CHANGELOG.md` flagging
    it for Claude to document in `docs/DATA_MODEL.md` at review.
  - Do not change how Prep Mode calculates or displays recipe steps.
  - Hard Rule 5: any new persist call must go through `saveData()`, not `saveToLocalStorage()`
    alone, so the signed-in user's cloud copy stays in sync.

test steps:
  - [ ] Start a Prep Mode session with 1–2 recipes; close the browser tab completely.
  - [ ] Reopen the app; confirm Prep Mode shows the in-progress session (not "Start Work").
  - [ ] End the session; close and reopen; confirm "Start Work" is shown (session cleared).
  - [ ] Delete one recipe that was in the last session; reopen; confirm no crash.
  - [ ] Run `npx playwright test tests/smoke.spec.js tests/button-smoke.spec.js` — 0 broken.

---

<!-- ═══════════════════════════════════════════════════════
     gap-2026-07-16/17 · symmetric builder/reviewer engine fallback on quota exhaustion (D-048)
     Risk: High · Execution: NOT chained (automation/OS surface — Hard Rule 10 / D-023)
     ═══════════════════════════════════════════════════════ -->

### TASK-029 · Codex↔Claude builder/reviewer fallback on quota exhaustion + self-healing (D-048)
status: done
review: Claude implemented directly (tools/, same D-040 reasoning as TASK-014/016/017/018/019/020/021/
  022/024 — Codex cannot commit there). Held at `approved` for human `/merge`, not auto-merged — same
  disclosed same-session build+review caveat as every other automation-surface item this session.
  Quota-detection regex verified in isolation against 11 representative pass/fail strings (11/11
  correct); builder-identity extraction regex verified against 5 representative commit-message strings
  (5/5 correct); both changed `.ps1` files parse clean via
  `[System.Management.Automation.Language.Parser]::ParseFile`. Land with `/merge TASK-029` then
  `/merge TASK-029 yes` when ready.
source: human question "if codex doesnt have enough tokens, then this workflow wont work?" followed by
  "can we make the builder claude also if codex runs out of tokens? what about self healing" and then
  "I also want this vice versa, if claude cant review... codex can take over" (2026-07-16/17
  conversation) — corrected mid-design after "so you are telling me claude can review and build its
  own, but codex cant do that?" exposed an inconsistent first draft (see D-048's Context)
priority: P1
depends-on: none
files: tools/Run-Codex-Build.ps1, tools/Run-Claude-Review.ps1, tools/CODEX_REVIEW_INSTRUCTIONS.md (new),
  AGENTS.md, docs/DECISIONS.md

context:
  Every prior run had exactly one engine wired per role — `codex exec` builds, Claude reviews — with
  no automatic recovery if that engine ran out of quota or was briefly unavailable; the task would
  simply sit blocked (build side) or the review would just fail (review side) until a human noticed.
  See DECISIONS.md D-048 for the full design history, including the self-review-inconsistency
  correction.

acceptance:
  - [x] `Run-Codex-Build.ps1`: builder invocation extracted into `Invoke-BuilderEngine` (parameterized
        by engine); `Test-QuotaExhaustionSignal` added; on a quota signal or missing-CLI failure (never
        a normal build failure), automatically retries the SAME task on the SAME branch with the other
        engine, discarding the failed attempt's partial changes first (`git reset --hard` + `git clean
        -fd`).
  - [x] Landing commit records builder identity (`"<id>: built via codex"` / `"built via claude
        (fallback after ...)"`) instead of a new `TASKS.md` field.
  - [x] Double-engine build failure (both tried, both quota-signal): tracked tasks marked `blocked`
        with an `auto:`-prefixed note, reusing `Invoke-Autopilot`'s existing rework-strike auto-release
        logic (capped at 3) rather than inventing a second retry mechanism.
  - [x] `Run-Claude-Review.ps1`: reviewer invocation made pluggable (`Invoke-ReviewerEngine`, mirroring
        the builder's pattern); same quota-signal detection and single fallback retry, discarding
        partial state first.
  - [x] `tools/CODEX_REVIEW_INSTRUCTIONS.md` (new): the Codex-as-reviewer contract — no `Task` tool, no
        Guardian Gauntlet, must say so explicitly in `REVIEW.md`, must never choose `status: done`
        (reuses the existing "gauntlet didn't run → `approved` at most" clause, no new verdict logic).
        Invoked via the short, parameterized `codex exec ... "Review TASK-<id>"`, mirroring the
        already-verified `"Continue"` contract rather than risking a large inline prompt argument.
  - [x] `AGENTS.md` documents `Review TASK-<id>` as an exceptional, wrapper-only invocation — explicit
        that a human should never type it directly, and that Codex must not fall back to normal
        `Continue` behavior mid-review.
  - [x] After any review (fallback or not), the runner checks via `git log` on the branch whether the
        same engine both built and reviewed the task and, if so, appends a plain, non-blocking
        self-review disclosure to the result.
  - [x] No change to any existing gate: commit-scope guards (build deny-list, review allow-list),
        verdict rules, risk-gated merge status selection, and auto-merge gates are all unchanged and
        engine-agnostic.

constraints:
  - Automation/OS-surface change (Hard Rule 10 / D-023): solo, never chained.
  - Red-zone surface (D-032: "the AI Dev OS / automation itself") — held at `approved`, never
    auto-merged.
  - Fallback triggers ONLY on a detected quota/capacity signal or a missing CLI — never on a normal
    task/review failure (an unmet acceptance criterion, a real bug, a REWORK verdict are not failures
    of the engine and must never trigger a silent second attempt with a different engine).
  - Self-review is never blocked or prevented — only disclosed. Same trade-off already accepted for
    Claude-only installs; D-048 requires naming it out loud whenever a fallback causes it, not
    forbidding it.

test steps:
  - [x] `[System.Management.Automation.Language.Parser]::ParseFile` on both changed `.ps1` files: no
        syntax errors.
  - [x] `Test-QuotaExhaustionSignal` tested in isolation against 11 representative strings (rate-limit,
        quota, 429, insufficient-quota, resource-exhausted, usage-limit phrasing vs. unrelated errors
        and empty/null input): 11/11 correct.
  - [x] Builder-identity extraction regex tested in isolation against 5 representative commit-message
        strings (plain build, fallback build, partial-progress-only, unrelated commit, review commit):
        5/5 correct, including correctly resolving the fallback case to the actual builder (`claude`)
        even though the commit message also mentions `codex` in its parenthetical.
  - [ ] Live (human-verified): a real quota-exhaustion or forced-unavailable scenario for each engine,
        in each role, confirms the fallback actually fires, lands correctly, and discloses both the
        fallback and any resulting self-review in the Telegram-relayed result.

---

<!-- ═══════════════════════════════════════════════════════
     gap-2026-07-17 · /merge's final push race silently destroyed a real merge (D-047 addendum)
     Risk: High · Execution: NOT chained (automation/OS surface — Hard Rule 10 / D-023)
     ═══════════════════════════════════════════════════════ -->

### TASK-030 · Retry Run-Merge.ps1's final push-to-main with rebase, not reset (D-047 addendum)
status: done
review: Claude implemented directly (tools/, same D-040 reasoning as every other automation-surface
  item this session — Codex cannot commit there). Held at `approved` for human `/merge`, not
  auto-merged. Verified against a real simulated version of the exact failure (bare origin + two
  clones; one pushes an unrelated commit first, the other holds the merge commit and runs the same
  retry-with-rebase loop): recovered on attempt 2, both commits survived to origin. File parses clean.
  Land with `/merge TASK-030` then `/merge TASK-030 yes` when ready.
source: found live while landing TASK-029 (2026-07-17) — the operator's own confirmed `/merge TASK-029
  yes` silently lost its merge to exactly the race D-047 was built to survive, one script over
priority: P0
depends-on: none
files: tools/Run-Merge.ps1, docs/DECISIONS.md

context:
  `Run-Merge.ps1`'s final `git push origin main` (after the ff-only merge + status-flip commit) had
  no retry at all. When it lost the race against an unrelated commit landing on origin first (n8n's
  reply-clearing step, or — as happened live — the dispatcher's OWN later OUTBOX-reply commit), it
  correctly reported failure and exited, leaving the merge sitting locally, unpushed. Control then
  returned to `Dispatch-Commands.ps1`, which wrote its Telegram reply via `Invoke-CommitPushWithRetry`
  (D-047) — THAT push also lost the same still-open race, so its retry did `git reset --hard
  origin/main`, silently discarding the still-unpushed merge underneath it. The operator's real,
  already-approved `/merge TASK-029 yes` was destroyed, and the Telegram message they received ("MERGED
  into local main, but PUSH FAILED, push it yourself") was stale by the time they read it — there was
  nothing left to push. Recovered by hand this time (task-029's content was independently safe on its
  own origin branch); this task closes the hole so the next `/merge` doesn't need the same manual
  recovery. See docs/DECISIONS.md D-047's addendum for the full sequence.

acceptance:
  - [x] `Run-Merge.ps1`'s final `push origin main` retries up to 5 times (matching D-047's convention)
        on rejection.
  - [x] Each retry fetches origin and rebases (never resets) onto the fresh tip before retrying — the
        merge/status-flip commits are real content, not a message that can be safely discarded and
        regenerated the way `Invoke-CommitPushWithRetry`'s own two call sites can.
  - [x] A genuine rebase conflict (rare — would mean something else touched the same lines) aborts the
        rebase and reports clearly, asking a human to resolve by hand; does not loop forever.
  - [x] `Invoke-CommitPushWithRetry` (D-047) itself is unchanged — its two existing call sites are
        still correctly scoped to freely-regenerable messages; the gap was `Run-Merge.ps1`'s
        unprotected push, not that function.
  - [x] docs/DECISIONS.md D-047 gains an addendum describing the failure and the fix.

constraints:
  - Automation/OS-surface change (Hard Rule 10 / D-023): solo, never chained.
  - Red-zone surface (D-032: "the AI Dev OS / automation itself") — held at `approved`, never
    auto-merged.
  - Never reset/discard the merge commits on conflict — rebase-or-report-and-stop only.

test steps:
  - [x] `[System.Management.Automation.Language.Parser]::ParseFile`: no syntax errors.
  - [x] Real simulated race (bare "origin" + two clones, "runner" holding the merge commit and "racer"
        pushing an unrelated commit first): runner's first push correctly rejected, fetch+rebase
        applied cleanly, second push succeeded; final origin history contains BOTH commits — the
        racer's, and the one the old reset-based path would have destroyed.
  - [ ] Live (human-verified): a future `/merge ... yes` that happens to race an OUTBOX-clearing cycle
        recovers automatically instead of needing manual `git push origin main` recovery.

---

<!-- ═══════════════════════════════════════════════════════
     gap-2026-07-17/18 · full push-to-main retry audit, six more sites found (D-047 addendum)
     Risk: High · Execution: NOT chained (automation/OS surface — Hard Rule 10 / D-023)
     ═══════════════════════════════════════════════════════ -->

### TASK-031 · Retry every remaining unprotected push-to-main site (D-047 addendum)
status: done
review: Claude implemented directly (tools/ + run-claude.ps1, same D-040 reasoning as every other
  automation-surface item this session — Codex cannot commit there). Held at `approved` for human
  `/merge`, not auto-merged. All six sites use the same rebase-based retry pattern already verified
  live for TASK-030 (`Run-Merge.ps1`); no new mechanism, just the same fix applied everywhere it was
  missing. All changed files parse clean.
  Land with `/merge TASK-031` then `/merge TASK-031 yes` when ready.
source: user asked "should we move to this already?" after the Level 2→3 AI-adoption discussion
  identified "audit every other push-to-main site" as the direct next step from TASK-030 (2026-07-17/18
  conversation) — confirmed to go ahead with all six, one by one
priority: P1
depends-on: none
files: tools/Run-Claude-Review.ps1, tools/Run-Audit.ps1, tools/Dispatch-Commands.ps1, run-claude.ps1,
  docs/DECISIONS.md

context:
  `grep -rn "push origin main" tools/*.ps1 run-claude.ps1` after TASK-030 landed found six more
  unretried push-to-main sites with the exact same shape as `Run-Merge.ps1`'s. Full detail (which
  site, how often each is actually hit, and the two independent bugs found in `Set-AutomationFlag`)
  is in docs/DECISIONS.md D-047's TASK-031 addendum — not duplicated here.

acceptance:
  - [x] `Run-Claude-Review.ps1`'s `Invoke-AutoMerge` (highest-traffic site — every reversible task's
        auto-merge) retries with rebase on push rejection, same 5-attempt convention as TASK-030.
  - [x] `Run-Audit.ps1`'s push retries the same way.
  - [x] `Dispatch-Commands.ps1`'s `Publish-TasksChange` retries; on exhausted failure or conflict,
        logs a warning to claude-session.log rather than staying silent (it has no return value any
        of its 5 callers check, so this is the minimal honest fix rather than widening its contract).
  - [x] `Dispatch-Commands.ps1`'s `Set-AutomationFlag` retries; ALSO no longer unconditionally
        reports "Automation enabled/disabled" when the push actually failed — a second, independent
        bug found in the same pass.
  - [x] `run-claude.ps1`'s three sites (Apply-Decisions commit, plan-conversion commit, digest
        refresh) share one local `Push-MainWithRetry` helper (single file, unlike the other sites
        which duplicate per this repo's convention) and retry the same way, falling through to the
        existing `Halt-Automation` on exhausted failure or conflict.
  - [x] Re-ran the same grep after all six fixes: every remaining `push origin main` hit is either
        inside a retry loop's own call or a human-facing message string — none are bare/unretried.
  - [x] docs/DECISIONS.md D-047 gains a second addendum documenting all six sites and the fix.

constraints:
  - Automation/OS-surface change (Hard Rule 10 / D-023): solo, never chained.
  - Red-zone surface (D-032) — held at `approved`, never auto-merged.
  - Same rebase-not-reset rule as TASK-030: never discard the commit being pushed on conflict —
    rebase or report-and-stop only.
  - Duplicate the retry logic per file (matching this repo's existing convention), except within a
    single file's own multiple sites, where sharing one local helper is the more natural fit.

test steps:
  - [x] `[System.Management.Automation.Language.Parser]::ParseFile` on all four changed `.ps1` files:
        no syntax errors.
  - [x] `grep -rn "push origin main" tools/*.ps1 run-claude.ps1` re-run after the fixes: confirmed
        every hit resolves to a retry loop's internal call or a message string, not a bare push.
  - [ ] Live (human-verified): a future auto-merge, audit run, `/enable`/`/disable`, or scheduled
        planning run that happens to race an OUTBOX-clearing cycle recovers automatically instead of
        needing manual `git push origin main` recovery.

### TASK-032 · Fix silent no-op rework retry + stuck crashed-review state
status: done
review: Claude implemented directly (tools/Dispatch-Commands.ps1, tools/Run-Codex-Build.ps1 — same
  D-040 reasoning as every other automation-surface item: Codex cannot commit under tools/). Held at
  `approved` for human `/merge`, not auto-merged, per D-032/Hard Rule 10. Same disclosed same-session
  caveat as TASK-014/016/031 — no independent second set of eyes on this specific diff. Verified with
  an isolated fixture harness (below), not a live end-to-end run. Both changed files parse clean.
  Land with `/merge TASK-032` then `/merge TASK-032 yes` when ready.
source: found live while investigating why TASK-025's `/go` reply ("done") turned out not to be true
  (2026-07-20 conversation) — user then asked to fix it, framing the request as "be my junior dev:
  investigate, build, verify, and just give me a yes/no" rather than a spec to build from
priority: P1
depends-on: none
files: tools/Run-Codex-Build.ps1, tools/Dispatch-Commands.ps1, docs/DECISIONS.md

context:
  TASK-025's rework-retry (commit a24cdbc) flipped `TASKS.md` status from `codex` to `review` while
  changing nothing else at all (`git diff 03b6b7c a24cdbc -- app.js` was empty) — neither must-fix
  security patch from the prior review was actually applied. The follow-up automated `claude -p`
  re-review then crashed (exit 1), and `Invoke-Autopilot`'s classifier had no case for "review engine
  crashed, not a verdict" — it fell into the generic `else` branch and got marked `blocked` with a
  note ("build stopped -- ...") that doesn't match either of `Invoke-Autopilot`'s own auto-release
  patterns (`waiting on merge of` / `strike N/3`). The task's own note claimed "automatic retry on the
  next /review or /go", but neither actually would have resumed it: `/review` found nothing because
  main's `TASKS.md` said `blocked`, not `review`, and a plain `/go` only ever searches for
  `status: codex`. Full detail: docs/DECISIONS.md D-051.

acceptance:
  - [x] `Run-Codex-Build.ps1`: before auto-chaining a build that reached `status: review` into review,
        verify the build touched at least `CHANGELOG.md` or `TEST_REPORT.md` (AGENTS.md's own
        mandated evidence steps). If not, mark it `blocked` with a clear "no-op" note and skip the
        review chain entirely, rather than let a no-op reach review.
  - [x] `Dispatch-Commands.ps1`: factor the build/review outcome classification into one shared
        `Resolve-ReviewOutcome` function used by both the build loop's auto-chained-review outcome
        and a new pending-review-resume step, so the two call sites cannot drift apart.
  - [x] Add a case recognizing Run-Claude-Review.ps1's crash signal ("Left at status: review for
        automatic retry") that sets `status: review` on main (not `blocked`), with no strike cap —
        transient engine flakiness, not a task-level defect.
  - [x] Add a case recognizing the new "build NO-OP" signal from Run-Codex-Build.ps1, reusing the
        existing `strike N/3` bounded-retry idiom REWORK already has.
  - [x] Fix a latent bug found while consolidating the classifier: a red-zone "APPROVED but HELD"
        review message contains the literal word APPROVED, so the old inline classifier would have
        matched it and marked the task `done` on main even though the branch was never actually
        merged. Now checked before the generic APPROVED match and routed to `status: approved`
        instead.
  - [x] Add a pending-review-resume step to `Invoke-Autopilot` so a plain `/go` (not just an explicit
        `/review`) resumes a task stuck at `status: review`, taking priority over starting a new build
        (it's further along) and counting as that mission's one action.
  - [x] The `/go` summary says `RETRYING:` (not `NEEDS YOU:`) for a self-healing crash retry, since no
        human action is actually needed there — distinguished via a new `.NeedsHuman` field on the
        classifier's return object.
  - [x] docs/DECISIONS.md gains a D-051 entry.

constraints:
  - Automation/OS-surface change (Hard Rule 10 / D-023): solo, never chained.
  - Red-zone surface (D-032) — held at `approved`, never auto-merged.
  - No strike cap on the pure engine-crash retry case (unlike REWORK and the new no-op case, which
    both must stay bounded at 3 — a genuinely broken task must not retry forever).
  - Do not change `/run`, `/build`, `/review`, `/merge`, `/status`, `/next`, `/stop`, `/enable`,
    `/disable` behavior beyond what's needed for the pending-review-resume step to reuse the existing
    `Invoke-ReviewPhase`.

test steps:
  - [x] `[System.Management.Automation.Language.Parser]::ParseFile` on both changed `.ps1` files: no
        syntax errors.
  - [x] Isolated fixture harness against `Resolve-ReviewOutcome` (extracted from the real file, its
        real `Split-TaskBlock`/`Set-TaskStatus`/`Set-TaskBlockedAuto` dependencies, `Publish-
        TasksChange` stubbed to avoid touching git): 7 cases / 16 assertions, all pass — real
        auto-merge → `done`; APPROVED-but-HELD → `approved` (not `done`); REWORK → `blocked` with
        strike incremented from a prior note; crash signal → `status: review`, no strike; no-op signal
        → `blocked` with strike incremented, including from a pre-existing strike count; unrecognized
        failure → generic `blocked`.
  - [x] 5-case check of the `$hasEvidence` no-op guard logic, including the exact TASK-025 repro
        (`$changed` containing only `TASKS.md`) correctly flagged as no evidence.
  - [ ] Live (human-verified): the next real crashed review or real no-op rework retry in production
        resolves itself on the next `/go` instead of getting stuck. Not safely reproducible without
        spawning real `codex`/`claude` CLI processes against a live branch.

### TASK-033 · Port ChronaSense's digest-length + stale-lock fixes back here
status: done
review: Claude implemented directly (tools/Generate-Digest.ps1, tools/Dispatch-Commands.ps1 —
  Codex cannot commit under tools/). Held at `approved` for human `/merge` — touches the AI Dev OS
  itself (D-032 red-zone). Digest fix run against this app's own real planning/PROPOSALS.md (530
  chars, unaffected at this size, confirming no change to normal-case output). Stale-lock/status
  logic confirmed byte-identical to ChronaSense's already fixture-tested version (9/9 assertions
  there — not re-derived here, verified via direct diff against that branch). Both files parse
  clean. Land with `/merge TASK-033` then `/merge TASK-033 yes`.
source: ported from the sibling ChronaSense app (its TASK-002/DECISIONS #20), which hit both bugs
  live first in the same session as this app's TASK-032 — same shared tools/Dispatch-Commands.ps1 /
  tools/Generate-Digest.ps1 template, so a bug found in one is latent in the other, same reasoning
  as TASK-032's own port in the opposite direction
priority: P2
depends-on: none
files: tools/Generate-Digest.ps1, tools/Dispatch-Commands.ps1

context:
  Two reliability bugs, found live on ChronaSense. (1) `Generate-Digest.ps1` had no cap on digest
  length — ChronaSense's digest hit ~5000 chars with 12 pending proposals and Telegram rejected the
  send outright ("Bad Request: message is too long"), total silence instead of even a partial
  digest. This app's own digest is currently small (530 chars, one proposal) so it hasn't hit this
  yet, but the same unbounded-growth bug is latent here too — proposals accumulate over time. (2)
  `Dispatch-Commands.ps1`'s stale-lock wait was 2 hours and cleared silently. On ChronaSense, a
  genuinely hung process (0% CPU, no log output, no working child process) held
  `automation.lock` for 48+ minutes, invisible, until a human found it by hand in Task Manager —
  two queued `/merge` commands sat stuck behind it the whole time.

acceptance:
  - [x] `Generate-Digest.ps1` builds the digest incrementally, stops before a safe 3700-char content
        threshold, and appends a "+N more, see PROPOSALS.md" note rather than truncating the raw
        string (which risks cutting a Markdown entity in half).
  - [x] `Dispatch-Commands.ps1`'s lock check verifies the recorded PID is actually still running —
        stale immediately if not, regardless of age.
  - [x] If the PID is still running, the wait is lowered from 2 hours to 45 minutes (this app's own
        Run-Codex-Build.ps1 caps its build step at 20 min; Run-Claude-Review.ps1's auto-merge caps
        npm test at 10 min).
  - [x] Clearing a stale lock sends a Telegram notice via the existing OUTBOX relay instead of
        clearing silently.
  - [x] Does not auto-kill the lingering process — `/stop` remains the explicit, human-triggered way
        to do that.
  - [x] `/status` now reports how many minutes a lock has been held, not just "BUSY".

constraints:
  - Automation/OS-surface change: solo, never chained.
  - Red-zone surface — held at `approved`, never auto-merged.
  - Digest truncation must stop at item boundaries, never mid-string.
  - No auto-kill of the lingering process.

test steps:
  - [x] `[System.Management.Automation.Language.Parser]::ParseFile` on both changed files: no syntax
        errors.
  - [x] `Generate-Digest.ps1` run against this app's own real `planning/PROPOSALS.md`: 530 chars,
        unaffected at this size (confirms no regression to normal-case output).
  - [x] Stale-lock/status logic confirmed byte-identical (via direct diff) to ChronaSense's
        already-verified `task-002` branch, which itself passed a 4-case fixture test of the exact
        decision branching (dead PID, live+fresh, live+46min, live+44min-boundary).
  - [ ] Live (human-verified): the next real oversized digest or real hung process resolves the way
        this fix intends, in production.

### TASK-034 · Per-task scope note: flag builds that touch files their own task never declared
status: done
review: Claude implemented directly (tools/Run-Codex-Build.ps1, tools/Run-Claude-Review.ps1 —
  Codex cannot commit under tools/). Held at `approved` for human `/merge` — touches the AI Dev OS
  itself (D-032 red-zone). Deliberately a SOFT gate, not a hard block: an adjacent file can be a
  legitimate dependency, so this only surfaces the mismatch to the reviewer instead of silently
  trusting them to notice it in a raw diff. Verified via two isolated fixture harnesses (14
  assertions total, all pass). Both files parse clean. Land with `/merge TASK-034` then
  `/merge TASK-034 yes`.
source: comparison against github.com/cathrynlavery/codex-build (a similar Claude-orchestrates/
  Codex-builds skill) surfaced its `check_scope.py` per-task allowlist enforcer as something this
  repo didn't have — Run-Codex-Build.ps1's existing `$deniedPatterns` is a repo-wide deny-list
  (blocks the OS/automation surface outright) but never checked whether a build stayed inside the
  specific files ITS OWN task declared
priority: P2
depends-on: none
files: tools/Run-Codex-Build.ps1, tools/Run-Claude-Review.ps1, .gitignore

context:
  The existing commit-scope guard in Run-Codex-Build.ps1 is a repo-wide deny-list: it blocks
  Codex/Claude from ever touching tools/, docs/, CLAUDE.md, etc., regardless of which task is
  running. That's the right tool for "never touch the OS itself," but it says nothing about
  whether a build stayed within the app-code surface its OWN task actually declared in TASKS.md's
  `files:` field — e.g. a task that says `files: app.js` but also edits `style.css` sails through
  the deny-list untouched (CSS is legitimate app-code surface) with nothing flagging that the
  touch was never requested. The reviewer sees the raw diff, but nothing prompts them to
  cross-check it against the task's own declared scope.

acceptance:
  - [x] New `Get-TaskBlockText`/`Get-TaskDeclaredFiles` helpers parse a task's `files:` field
        (single-line and multi-line-continuation forms, both seen in this file's real entries),
        stripping `(new)` annotations, returning `@()` (never a false "everything is out of
        scope") when the field is missing/unparseable.
  - [x] After the existing deny-list guard passes, Run-Codex-Build.ps1 computes the union of
        declared files across every tracked task in this invocation (Sprint Execution Mode can
        chain several), and flags any changed file that is neither declared nor a standard
        evidence file (CHANGELOG.md/TEST_REPORT.md/TASKS.md).
  - [x] This is a SOFT gate: a mismatch never blocks the build or marks it blocked. It only writes
        a task-ID-tagged note to a new gitignored `.scope-note.txt` handoff file when reaching
        `status: review`.
  - [x] Run-Claude-Review.ps1 reads `.scope-note.txt`, uses it ONLY if the task currently under
        review is one of the ID(s) the note names (a stale note from an unrelated earlier run
        never attaches to the wrong task), and always deletes the file after reading regardless of
        match so nothing can leak into a later run.
  - [x] When present, the note is folded into the Claude reviewer's prompt as an explicit item:
        reviewer must state in REVIEW.md whether the extra file is a legitimate dependency or
        unrequested scope creep. (Codex-as-reviewer fallback path does not receive this signal —
        consistent with its existing documented degraded-capability status under D-048.)
  - [x] `.scope-note.txt` added to `.gitignore`, matching `.last-phase-result.txt`'s existing
        transient-handoff-file convention.

constraints:
  - Automation/OS-surface change: solo, never chained (Hard Rule 10).
  - Red-zone surface — held at `approved`, never auto-merged.
  - Must never become a hard block — false positives (a legitimate adjacent-file touch) are
    expected and must not stall a real fix.

test steps:
  - [x] `[System.Management.Automation.Language.Parser]::ParseFile` on both changed `.ps1` files:
        no syntax errors.
  - [x] Fixture harness against `Get-TaskBlockText`/`Get-TaskDeclaredFiles` (extracted from the
        real file via brace-matching): 8/8 assertions pass — single-line field, multi-line
        continuation with `(new)` stripping, missing field, correct isolation of one task among
        several (no bleed into neighbors), unknown task ID, and the actual out-of-scope diff logic
        both in-scope and out-of-scope.
  - [x] Second fixture harness against the note read/match/consume logic replicated from
        Run-Claude-Review.ps1: 6/6 assertions pass — matching ID, ID among several covered IDs,
        unrelated stale ID correctly ignored, file always deleted after read (match or not),
        missing file handled without crash.
  - [ ] Live (human-verified): a real build that touches an undeclared file produces a visible
        scope note in a real REVIEW.md entry, in production.

### TASK-036 · Replace native confirm() with showConfirmDialog() in destructive flows (iOS PWA fix)
status: done
source: live UX customer-journey audit this session, Tier 1 finding #2 — approved directly by the
  human in conversation (not yet a numbered BQ item); reordered ahead of TASK-035/037 at the human's
  explicit request since this is the active data-loss-risk item
priority: P0
depends-on: none
files: app.js

context:
  This app is a PWA (`manifest.json`, `sw.js` present), and `docs/FEATURES.md` already documents
  that native `confirm()` is silently blocked in standalone mode on iOS — meaning any of these
  buttons may appear to simply do nothing when tapped on an installed iOS PWA, with no visible
  error. Two other flows (JSON import, duplicate pantry add) already work around this exact bug
  using `showConfirmDialog(title, bodyHtml, confirmLabel, cancelLabel, onConfirm)` (app.js ~7576),
  but ten other destructive call sites still use native `confirm()`:

    - restore backup (app.js ~437)
    - clear-all-data (app.js ~472)
    - `deleteRecipe` (app.js ~2193)
    - `clearDay` (app.js ~2783)
    - `clearWeeklyPlan` (app.js ~2976)
    - `clearGroceryList` (app.js ~3568)
    - delete ingredient (app.js ~4538)
    - delete cooking hack (app.js ~4644)
    - `loadWeekTemplate` (app.js ~6460)
    - delete custom ingredient (app.js ~8568)

  `showConfirmDialog` is NON-BLOCKING (it appends a DOM overlay and calls `onConfirm` from a click
  handler), unlike `confirm()` which blocks inline. Each of the ten call sites currently reads
  `if (confirm(...)) { ...destructive logic... }` or `if (!confirm(...)) return; ...destructive
  logic...` — converting these requires moving the destructive logic into the `onConfirm` callback,
  not just swapping the condition.

acceptance:
  - [ ] All ten call sites listed above use `showConfirmDialog()` instead of native `confirm()`,
        each preserving its existing confirmation message text (adapted to the dialog's
        title/body/button-label shape) and its existing destructive logic, unchanged in behavior —
        only the confirmation delivery mechanism changes.
  - [ ] No call site's destructive action can now fire without the user tapping the dialog's
        confirm button (i.e. the restructuring into a callback must not accidentally make anything
        fire immediately or skip confirmation).

constraints:
  - Mechanical, single-concern change — do not alter what any of these ten actions actually do,
    only how they ask for confirmation.
  - Match `showConfirmDialog`'s existing call pattern exactly (see the two existing call sites in
    `addToPantry()` and the JSON-import flow) rather than inventing a variant.

test steps:
  - [ ] `node --check app.js`
  - [ ] `grep -n "confirm(" app.js` re-run after the change: only non-native usages (e.g. inside
        `showConfirmDialog`'s own definition, or comments) should remain — zero bare `confirm(...)`
        guard calls at the ten listed sites.
  - [ ] `npx playwright test tests/smoke.spec.js tests/button-smoke.spec.js --reporter=list
        --workers=1 --timeout=60000`
  - [ ] For at least 2-3 of the ten (reviewer's choice), manually trace that Cancel truly cancels
        and Confirm truly performs the original action, matching pre-change behavior.

---

### TASK-038 · loadWeekTemplate() should fill only empty slots, not overwrite the whole week
status: approved
note: reconciled 2026-12-25 (AP-MP-20261225-125): code is on origin/main (43aa739, via PR #4, e497156), but REVIEW.md still says integration approval PENDING and no later record of production acceptance was found. Waits for the owner to confirm acceptance.
source: live UX customer-journey audit this session, Tier 1 finding #4 — approved directly by the
  human in conversation (not yet a numbered BQ item); reordered ahead of TASK-035/037 at the human's
  explicit request since this is the active data-loss-risk item
priority: P0
depends-on: TASK-036 (loadWeekTemplate's confirm() copy needs to match the new fill-empty-only
  behavior, not still warn about a full replace — sequence after TASK-036 lands, or coordinate if
  built in parallel)
files: app.js, tests/week-template-fill.spec.js

context:
  `docs/FEATURES.md` documents `loadWeekTemplate()` as "fills empty slots only," but the actual code
  (app.js ~6460) is an unconditional `AppState.weeklyPlan = JSON.parse(saved)` — a full overwrite.
  Combined with TASK-036 (native `confirm()` silently doing nothing on an installed iOS PWA), a
  user on iOS could tap "Load Template" and have a week's planning silently wiped with no visible
  warning at all.

acceptance:
  - [x] `loadWeekTemplate()` fills only slots that are currently empty in `AppState.weeklyPlan` —
        any slot that already has a recipe assigned is left untouched.
  - [x] `saveData()` and `generateGroceryList()` are still called after loading (confirm neither
        call was lost in the change).
  - [x] The confirmation copy (once routed through `showConfirmDialog()` per TASK-036, or still via
        `confirm()` if built before it) is updated to describe "fill empty slots" rather than
        "replace your current week's plan," since the destructive framing no longer matches what
        the function actually does.

constraints:
  - This is a real behavior change to existing data — do not also change the template
    save/selection UI in this task; scope is limited to the load/fill logic and its confirmation
    copy.

test steps:
  - [x] `node --check app.js`
  - [x] Deterministic case: a week with some slots already filled and a saved template loaded —
        confirm the already-filled slots are untouched and only empty ones receive the template's
        recipes.
  - [ ] `npx playwright test tests/smoke.spec.js tests/button-smoke.spec.js --reporter=list
        --workers=1 --timeout=60000`

release readiness (2026-11-01, owner approval to integrate NOT YET GIVEN):
  - Reviewed candidate `43aa739a17dd9b49682b0b7ff5c21720fc663527` on base
    `032e600ffc0f3b6d9d8e6d7e6998ed5d126dc77d`; AI Dev OS separate read-only
    Claude Reviewer PASS. This is not Codex cross-provider review or owner release approval.
  - Owner-relayed isolated validation: `npm ci` and JS syntax PASS; 43/43 focused local
    tests (including 9/9 new cases), 736/736 full local tests, and 45/45 repeated
    feature tests PASS. The AI Dev OS Builder itself did not execute tests.
  - Production `smoke.spec.js` and `button-smoke.spec.js` are NOT RUN; they target the
    live GitHub Pages site and remain open for post-deployment acceptance.
  - No integration, deployment or main-branch changes. Status stays `approved`, not `done`,
    pending owner authorization and production gates. The malformed-current-plan
    boot issue is a separate pre-existing follow-up, not a TASK-038 fix.

---

### TASK-035 · Grocery → Pantry auto-transfer on check, with undo
status: approved
note: reconciled 2026-12-25 (AP-MP-20261225-125): tip 3173f92 (origin/task-035) is NOT on origin/main. main has a different grocery-to-pantry transfer (toggleGroceryItem; unchecking undoes it, unlike this entry's acceptance). Waits for the owner to close it as superseded or re-scope it.
blocker:
  - auto: review rework, strike 1/3 -- see REVIEW.md on task-035 for must-fix items.
source: live UX customer-journey audit this session, Tier 1 finding #1 — approved directly by the
  human in conversation (not yet a numbered BQ item)
priority: P1
depends-on: none
files: app.js

context:
  `FEATURES.md` documents "Grocery → Pantry auto-transfer on check (with undo)" but no such logic
  exists. `toggleGroceryItem()` (app.js ~3546) only flips `item.checked` and calls
  `renderGroceryList()` — it doesn't even call `saveData()` today, so the checked state itself isn't
  persisted either. This breaks the "buy → stock" link in the core value loop (docs/PROJECT.md):
  after shopping, a user has to separately re-enter every purchased item into Inventory by hand.

  Existing helpers to reuse rather than reinvent: `inferCategory(name)`, `inferStorage(name,
  category)`, `ingredientShelfLife(name, category)`, `todayISO()` (all used by `addToPantry()`,
  app.js ~7928, which is the canonical shape a pantry entry should have — id, name, category,
  purchaseDate, shelfLifeDays, storage, quantity, unit). `isInPantry(name)` (app.js ~6782) already
  does a fuzzy substring match for presentation purposes elsewhere — decide whether that's the
  right dedupe check here or whether an exact-name match (like `addToPantry`'s own duplicate check)
  is more correct; state which you chose and why.

  `showSuccessMessage()` (app.js ~2792) is the existing toast pattern but is text-only, no action
  button. "With undo" will need either a small extension to it or a minimal variant — keep it
  simple, matching the app's existing toast visual style rather than introducing a new UI system.

acceptance:
  - [ ] Checking a grocery item (not unchecking) adds it to `AppState.pantry` using the same field
        shape `addToPantry()` produces, mapping the grocery item's `quantity`/`unit` across.
  - [ ] If an equivalent item already exists in the pantry, do not create a silent duplicate — either
        skip with a clear signal, or increment quantity; state which and why in `CHANGELOG.md`.
  - [ ] Unchecking a grocery item does NOT remove anything from the pantry (only a fresh check
        triggers the transfer) — this must never be a destructive/surprising action.
  - [ ] `saveData()` is called after the pantry mutation (Hard Rule 5) — and after this task,
        `toggleGroceryItem()` should persist the checked state too, since it currently doesn't.
  - [ ] An undo affordance is shown after the transfer (a toast with an "Undo" action, or equivalent)
        that removes the just-added pantry entry if tapped within a few seconds.
  - [ ] Existing grocery list and pantry rendering both still work unchanged for every other path.

constraints:
  - Must not silently create duplicate pantry rows for the same ingredient without at least matching
    this app's existing "ask before duplicate" spirit (see `addToPantry()`'s own dedupe prompt) —
    a fully silent duplicate is not acceptable, but a fully silent skip is also worth avoiding since
    the user may have genuinely bought a second one.
  - Persist through `saveData()`, not `saveToLocalStorage()` alone (Hard Rule 5).
  - No new Firestore read/write call sites — reuse the existing `saveData()` path so the
    `cloudReady` write-guard (Hard Rule 6) is respected automatically, not bypassed.

test steps:
  - [ ] `node --check app.js`
  - [ ] Deterministic case check: checking a grocery item with no pantry match creates one pantry
        entry with the right name/quantity/unit/category/storage; checking one that already matches
        an existing pantry item does not create a duplicate (per whichever dedupe choice was made);
        unchecking never touches the pantry array.
  - [ ] `npx playwright test tests/smoke.spec.js tests/button-smoke.spec.js --reporter=list
        --workers=1 --timeout=60000`
  - [ ] Manual/human verification: the undo action actually removes the added pantry entry within
        its window.

---

### TASK-037 · Make "mark cooked" reachable from the recipe card and dashboard
status: blocked
blocker:
  - 2026-12-01 reconciliation: the test regression below was repaired by TASK-040, as already recorded under TASK-041. This feature remains unmerged (candidate 7c4785d); current main lacks the card action. Hold for reconciliation with the later D-090 app-feature freeze and fresh implementation/QA against current architecture. The historical failure is not a current test verdict.
  - auto: build stopped -- TASK-037 build reached REVIEW (1 of 1 tracked task(s)) after 352s, pushed to task-037. -> auto-review: Review passed, but auto-merge BLOCKED: npm test failed on task-037 (exit 1). Main was not changed.
source: live UX customer-journey audit this session, Tier 1 finding #3 — approved directly by the
  human in conversation (not yet a numbered BQ item)
priority: P1
depends-on: none
files: app.js, index.html, style.css

context:
  `markRecipeCooked()`/`_doMarkCooked()` (app.js ~7602-7636) — the only function that deducts
  pantry stock and logs cook history — is reachable from exactly one place: the "✓ Cooked" button
  on an already-planned weekly-planner slot (app.js ~2657). The recipe card itself (`renderRecipes()`,
  app.js ~2438-2578) only offers Edit/Delete. The dashboard's "Cook this now" suggestions
  (`openRecipeFromHome()`, app.js ~2271-2298, wired from the cook tiers ~3178-3210) only switch to
  the Cook tab and scroll to the card — a dead end, not an action. A user who wants to log a cook
  for a recipe NOT in this week's plan currently has no path to do so without first planning it.

acceptance:
  - [ ] Recipe cards (Cook tab) gain a "Cooked" action alongside Edit/Delete that triggers the same
        confirm-portions → deduct-pantry → log-history flow `markRecipeCooked()` already performs
        for a planned slot — reusing that logic rather than duplicating it.
  - [ ] The dashboard's "Cook this now" tiles gain a direct way to log the cook (either a dedicated
        action on the tile, or — at minimum — landing on a card that itself now has the "Cooked"
        action from the previous bullet, so it's no longer a pure dead end).
  - [ ] Any new onclick handler references a recipe id in quotes (Hard Rule 3 —
        `onclick="markRecipeCookedFromCard('${recipe.id}')"`-style, not unquoted) since Firestore
        ids are strings.
  - [ ] Existing behavior for the planner-slot "✓ Cooked" button is unchanged.

constraints:
  - Reuse the existing deduction/logging logic in `markRecipeCooked()`/`_doMarkCooked()` — do not
    write a second, parallel pantry-deduction path.
  - If `markRecipeCooked()` currently assumes a planner-slot context that a card-triggered cook
    won't have (e.g. day/meal-slot references used only for UI, not for deduction logic), trace
    this carefully before assuming a trivial reuse — flag as `blocked` with specifics if the
    coupling is deeper than expected rather than guessing.

test steps:
  - [ ] `node --check app.js`
  - [ ] Deterministic case: triggering "Cooked" from a recipe card not in this week's plan correctly
        deducts pantry stock and logs history, matching what the planner-slot path already does for
        the same recipe.
  - [ ] `npx playwright test tests/smoke.spec.js tests/button-smoke.spec.js --reporter=list
        --workers=1 --timeout=60000`

---

### TASK-039 · Fix confirmed XSS in openPrepMode() — unescaped recipe/ingredient/step interpolation
status: done
review: Claude implemented directly (security fix, small and well-understood — trivial-change
  exception to the Delegation Policy). Held at `approved` — security is an explicit red-zone
  category (D-032), never auto-merged regardless of how small the diff is.

  Found while retroactively reviewing TASK-028: `REVIEW.md`'s actual TASK-027 review entry (only
  visible after checking out that branch — this entry was on-disk the whole time, just never
  surfaced) already contained a CONFIRMED security-guardian finding against this exact code, with
  an explicit gate: "Branch merge gate: ... The branch MUST NOT merge to main until TASK-028's
  review passes and the confirmed XSS in openPrepMode() is fixed." TASK-028 never got a real
  review (see TASK-028's own entry / `docs/AI_OS_NOTES.md`), so that gate was silently never
  enforced, and the branch merged anyway. This means the vulnerability has been live in production
  since TASK-027/028 merged.
owner: claude
source: discovered while retroactively reviewing TASK-028 — a pre-existing, already-recorded
  security-guardian finding that was never acted on because the task that should have required it
  never completed a real review
priority: P0
depends-on: none
files: app.js

context:
  `openPrepMode()` (app.js ~6185-6245) interpolates `recipe.name`, `ing.name`, `qty`, `ing.unit`,
  and `step` directly into a template literal assigned to `.innerHTML`, with no `escapeHtml()`
  call — `escapeHtml()` exists and is used elsewhere in the codebase, just not here. All five
  values are user-editable (recipe form / paste-import). Before TASK-028 this required the user to
  manually open Prep Mode (self-XSS only). TASK-028's `restorePrepModeSession()` now calls
  `openPrepMode()` automatically on every app load/login if a session was active — so a recipe
  containing a crafted name/ingredient/step (e.g. imported from a shared/pasted source) can now
  execute script on ANY future login, not just when the user chooses to open Prep Mode. Confirmed
  still present and unpatched by direct code read before starting this fix.

acceptance:
  - [x] `recipe.name`, `ing.name`, `qty`, `ing.unit`, and `step` are all passed through
        `escapeHtml()` before interpolation into the `.innerHTML` template in `openPrepMode()`.
  - [x] No other behavior changes — same cards, same checklist state, same layout.
  - [x] `node --check app.js` passes.
  - [x] Existing Playwright smoke/button-smoke suites still pass (confirms no rendering breakage
        from the added escaping).

constraints:
  - Security fix — held at `approved`, never auto-merged, regardless of diff size (D-032).
  - Minimal, surgical: only wrap the five identified interpolation points; no refactor of
    `openPrepMode()` beyond that.

test steps:
  - [x] `node --check app.js` — pass.
  - [x] `npx playwright test tests/smoke.spec.js tests/button-smoke.spec.js --reporter=list
        --workers=1 --timeout=60000` — 2 passed, 467 buttons discovered, 200 clicked, 0 broken.
  - [x] Deterministic payload check: `escapeHtml('<img src=x onerror=alert(1)>')` produces
        `&lt;img src=x onerror=alert(1)&gt;` — no raw `<img` survives.
  - [ ] Live/human verification: a recipe with a crafted name opened in Prep Mode after this fix
        renders as inert text, not executing script.

---

### TASK-040 · Fix pre-existing TASK-036 test regression: buttons-functional.spec.js clear-grocery
status: done
review: Claude implemented directly (test-fixture-only, trivial fix, blocking every future
  auto-merge — matches the Delegation Policy's "implementation required to unblock" exception).
  Held at `approved` per this session's own convention of never self-merging, though this is
  arguably Low risk (test file only, no production code, no data/sync/security surface).
owner: claude
source: discovered while investigating TASK-037's auto-merge gate failure — `npm test` failed on a
  test unrelated to TASK-037's own changes, already flagged as a known gap in TASK-035's review
  nits ("the pre-existing TASK-036 regression... carry it as an open item")
priority: P1
depends-on: none
files: tests/buttons-functional.spec.js

context:
  `TASK-036` converted `clearGroceryList()` (and nine other call sites) from native `confirm()` to
  the non-blocking `showConfirmDialog()` custom overlay. `tests/buttons-functional.spec.js`'s
  "Clear All empties the list" test still used
  `page.once('dialog', (d) => d.accept())` — a listener for the NATIVE browser dialog event, which
  no longer fires since there's no native `confirm()` call left at that site. The click on
  `#clear-grocery` opens the custom dialog, nothing clicks it, the test immediately asserts the
  list is empty and fails because the item is still there. This blocks `npm test` for every future
  task's auto-merge gate, not just TASK-037's, until fixed.

acceptance:
  - [x] The test clicks `.confirm-ok-btn` (the custom dialog's confirm button, per
        `showConfirmDialog`'s own DOM structure) instead of listening for a native dialog event.
  - [x] The test passes: grocery item is actually cleared and the assertion succeeds.
  - [x] No other test in the suite relies on a native dialog event for a call site `TASK-036`
        converted (checked: `button-smoke.spec.js`'s dialog listener is a global dismiss-only
        safety net, unaffected either way).

constraints:
  - Test-fixture-only change — no production code (`app.js`/`index.html`/`style.css`) touched.

test steps:
  - [x] `npx playwright test tests/buttons-functional.spec.js -g "Clear All empties" --reporter=list
        --workers=1 --timeout=60000` — 1 passed (previously failing).
  - [x] Full suite: `npx playwright test --reporter=list --workers=1 --timeout=60000
        --global-timeout=300000` — 21/21 passed, confirming no other regression.

---

<!-- ═══════════════════════════════════════════════════════
     RECOVERY · Recipe URL import backfill (out-of-band work)
     Risk: High · Execution: Solo
     ═══════════════════════════════════════════════════════ -->

### TASK-041 · Backfill: recipe URL import landed outside the Claude→Codex pipeline
status: done
owner: claude
source: none — recovery task. This work did NOT originate from `planning/BUILD_QUEUE.md` and was
  never a `TASKS.md` handoff. It is recorded here after the fact so the OS record matches the repo.
priority: P1
depends-on: none
files: app.js, index.html, style.css, package.json, tests/recipe-import-*.spec.js,
  tests/recipe-storage-persistence.spec.js, tests/button-smoke.spec.js,
  tests/buttons-functional.spec.js, workers/recipe-import/**

context:
  - On 2026-08-09 a recipe URL import feature (app UI + a Cloudflare Worker at
    `workers/recipe-import/`) was built directly by the human operator in a separate git worktree
    (`Meal prep app - recipe import release`) and pushed straight to `main` as `9007d4e`.
  - It bypassed Triage → BUILD_QUEUE → TASKS.md → Codex → REVIEW.md entirely. There is no
    originating capture, no BQ item, no task entry, and no `CHANGELOG.md`/`TEST_REPORT.md`
    evidence from Codex. This entry exists so that gap is visible, not hidden.
  - Because it was pushed straight to `main`, GitHub Pages has been serving it since 2026-08-09
    (Pages build `9007d4e`, 2026-08-09T21:20:35Z) with no red-zone review having been performed.
  - Separately, the main working directory sat in a parked interactive rebase of `task-037` from
    2026-07-23. That left HEAD detached, which made the overnight automation abort its
    "Correct branch" preflight every single night from 2026-07-23 to 2026-08-21 — roughly 50
    consecutive aborted runs recorded in `captures/replies/OUTBOX.md`.

acceptance:
  - [x] Parked `task-037` rebase resolved without losing work (aborted; both commits still on
        `task-037` and `origin/task-037` at `7c4785d`)
  - [x] Working tree reconciled against `release/recipe-url-import-clean`; every untracked file
        proven byte-identical or committed
  - [x] Uncommitted production-polish work found in the release worktree committed (`c01206a`)
  - [x] New test coverage for the red-zone surfaces committed (`f0c0ffa`)
  - [x] Full suite green: Playwright 45/45, Worker `node --test` 9/9
  - [x] Red-zone review performed and recorded in `REVIEW.md`
  - [x] `main` updated without force-push or history rewrite (fast-forward `9007d4e` → `f0c0ffa`)
  - [x] Deployment verified live, not assumed (Pages build `f0c0ffa` = `built`; live assets
        re-fetched and confirmed to contain the new code)

constraints:
  - No new meal-prep product features during recovery — reconciliation and verification only
  - No force-push, no rewriting of published `main` history
  - No weakening of existing tests to obtain a green run

verification:
  - `node --test workers/recipe-import/test/*.node.js` → 9/9 pass
  - `npx playwright test` → 45/45 pass (11 spec files; button smoke 471 in DOM / 199 clicked /
    0 broken)
  - `gh api repos/shinyamadasan/Meal-Prep/pages/builds` → `built f0c0ffa`
  - `curl https://shinyamadasan.github.io/Meal-Prep/app.js` → contains `nutritionDisplayValue`

follow-ups:
  - TASK-037 is still unmerged on branch `task-037` (`7c4785d`), status `blocked`. Its original
    blocker (the TASK-036 test regression) was fixed by TASK-040 and is now on `main`, so the
    blocker is stale. It needs a fresh rebase onto `main` and a re-run before it can land.
  - Aggregate nutrition totals now treat a missing metric as 0 rather than poisoning the total
    with `NaN`. That is an improvement, but partial-nutrition recipes now under-count silently in
    weekly/daily totals. Worth a follow-up decision on whether to surface "incomplete" there too.

<!-- ═══════════════════════════════════════════════════════
     Low-effort cooking wave · D-055
     Risk: Low · Execution: Solo (Claude-implemented, human-directed)
     ═══════════════════════════════════════════════════════ -->

### TASK-042 · Low-effort cooking metadata, discovery, Home suggestions, and the recipe-edit data-loss fix
status: done
owner: claude
source: direct operator brief (not BQ — see notes)
depends-on: none
files: app.js, index.html, style.css, docs/DECISIONS.md, docs/DATA_MODEL.md, docs/FEATURES.md,
        tests/low-effort-metadata.spec.js (new), tests/low-effort-zero-time.spec.js (new),
        tests/low-effort-discovery.spec.js (new), tests/recipe-edit-preservation.spec.js (new),
        tests/production-smoke-low-effort.spec.js (new)

objective:
  Reduce the friction around "what should we cook, what should we buy, and how can we cook with
  the least effort", while keeping daily usage input-free. Explicitly NOT a macro-tracking or
  logging feature.

acceptance:
  - [x] Existing recipes without the new metadata still load and render unchanged (no metadata strip)
  - [x] A recipe can be marked rice cooker / rice cooker + steamer / Instant Pot / pressure cooker /
        oven / pan / egg boiler / microwave / no-cook, multiple values allowed
  - [x] Active time and a simple effort level can be set
  - [x] Protein / vegetables / carb can be marked — informational only, no grams, no goals, no warnings
  - [x] batch-friendly / minimal-cleanup / cook-fresh / freezer-friendly / shortcut are markable
  - [x] The recipe list can surface low-effort recipes quickly (8 quick-filter chips)
  - [x] Home shows a small deterministic suggestion set without a new screen (max 3 rows)
  - [x] Recent cook history influences variety without blocking any choice
  - [x] A `0` cook-time recipe never displays `NaN min` — all 10 call sites fixed
  - [x] Lechon-manok-style shortcuts are representable (no-cook + shortcut + assembly)
  - [x] Rice-cooker + steamer recipes are representable
  - [x] Instant Pot / pressure-cooker recipes are representable
  - [x] Existing Plan → Shop → Cook flow still works (asserted end to end)
  - [x] Existing grocery / pantry / freshness behaviour unchanged
  - [x] Existing test suite stays green
  - [x] Editing a recipe preserves properties the form does not own (favorite, highlights,
        provenance, updatedAt, fiber/sodium)

constraints:
  - Additive only — no new top-level `AppState` key (none was added; sync registries untouched)
  - Weekly-plan slot shape unchanged (still bare recipe ids — asserted in tests)
  - No household/person model, no per-person portions, no eaten-logging, no gram entry,
    no calorie/protein targets, no freezer portion tracking, no thaw workflow, no sauce engine,
    no recipe composition, no appliance timers, no AI/model calls, no server dependency,
    no dashboard redesign, no sync refactor, no unrelated tech-debt cleanup
  - Do not add daily chores: metadata is entered once per recipe and every field is optional

verification:
  - `npx playwright test tests/` → 74/74 pass on merged `main` (15 spec files)
  - Edit-preservation suite re-run against the PRE-FIX `saveRecipe()` → 4/5 fail, proving the
    tests actually bite; all 5 pass after the fix
  - `gh api .../pages/builds/latest` → `built`, commit `944c8b0`, 37.7s, 2026-08-22T03:41:26Z
  - `curl https://shinyamadasan.github.io/Meal-Prep/app.js` → contains the new code
  - `tests/production-smoke-low-effort.spec.js` → 6/6 against the deployed site
  - `git ls-remote origin refs/heads/main` → `944c8b0`

notes:
  - Implemented directly by Claude at the operator's explicit instruction rather than delegated to
    Codex (CLAUDE.md Delegation Policy). Recorded here as a backfill so the pipeline record matches
    what actually shipped — same pattern as TASK-041.
  - Merged `--no-ff` as `944c8b0`; no force-push, no history rewrite. Landed `done` per D-032:
    no red-zone surface is touched (no Firestore guard, no tombstone machinery, no `saveData()`
    internals, no auth, no `:root`, no OS files).
  - Decision recorded as **D-055**, not D-054: the unmerged `wave1-portion-truth` branch claims
    D-054, so this took the next number to stay collision-free.

follow-ups:
  - `wave1-portion-truth` (`88b5598`) remains unmerged and unreviewed-for-merge: per-person planned
    servings, red-zone (Firestore payload, localStorage, import/sign-in merges), and it visibly
    changes grocery quantities for existing plans. Needs an explicit merge/rework/abandon decision.
  - `recipeEffortScore()` infers effort from active time when `effort` is unset — an unlabelled
    long-but-passive recipe under-ranks until the field is filled.
  - `seedNewDefaultHacks()` writes to the synced, tombstoned `customHacks` list; a hack deleted
    more than 180 days ago could reappear once its tombstone is purged.

---

<!-- ═══════════════════════════════════════════════════════
     Ready-food-first wave · D-056
     Risk: Low · Execution: Solo (Claude-implemented, human-directed)
     ═══════════════════════════════════════════════════════ -->

### TASK-043 · Ready food first: portion counts on cookedMeals, one-tap use, and a Home ready-to-eat card
status: done
owner: claude
source: direct operator brief (not BQ — see notes)
depends-on: TASK-042 (reuses D-055 `mealBalance` for the side-dish hint only)
files: app.js, index.html, style.css, .gitignore, docs/DECISIONS.md, docs/DATA_MODEL.md,
        docs/FEATURES.md, tests/ready-food-portions.spec.js (new),
        tests/ready-food-home.spec.js (new), tests/production-smoke-ready-food.spec.js (new),
        tests/low-effort-discovery.spec.js, tests/production-smoke-low-effort.spec.js

objective:
  Make the app prefer food that is already cooked and ready before telling the user to cook
  something new — without becoming an inventory-management system, and without adding a daily
  chore. Using stored food must usually take one tap.

acceptance:
  - [x] Old cooked-food records still load and render (no portion badge, no Used 1, Done intact)
  - [x] New cooked batches can optionally carry a portion count
  - [x] Manual cooked food can optionally carry a portion count
  - [x] `Used 1` decrements one portion with a single tap — asserted: zero overlays open after
  - [x] Portions cannot go negative (guarded at decrement AND in the normalizer)
  - [x] Finished food is removed via the EXISTING `removeCookedMeal()` path — one deletion
        concept, one tombstone behaviour
  - [x] Fridge/freezer freshness behaviour unchanged (`cookedShelfLife`, `daysLeftFrom`,
        `getFreshnessAlerts` untouched; asserted)
  - [x] Home surfaces ready food ABOVE the cook suggestions; both cards coexist
  - [x] Expiring fridge food ranks ahead of general fridge, which ranks ahead of freezer
  - [x] Existing low-effort Home suggestions (D-055) still work
  - [x] Landers lechon manok representable with no special-case architecture — asserted by
        checking the stored object's exact key set
  - [x] No macro or per-person input introduced
  - [x] Export/import/reload preserves portion data
  - [x] LocalStorage/Firestore payload round-trip preserves portion data
  - [x] Plan → Shop → Cook stays green
  - [x] Full existing test suite stays green (100/100)
  - [x] Mobile interaction remains simple (mobile Home + stored-food screenshots)

constraints:
  - Additive fields on existing `cookedMeals` only — no new top-level `AppState` key
    (none was added; no sync registry edited)
  - No gram weights, per-person portions, calories/macros, thaw-state enums, or freezer
    location systems
  - Do not modify the Firestore/sync architecture
  - Preserve the D-055 low-effort cooking system

verification:
  - `npx playwright test tests/` → 100/100 pass on merged `main` (18 spec files)
  - Pages build `352a799` = `built`, 35.8s, 2026-08-22T06:51:22Z
  - `curl https://shinyamadasan.github.io/Meal-Prep/app.js` → contains `normalizeCookedMeal`,
    `useCookedPortion`, `getReadyFoodSuggestions`, `renderReadyFoodCard`, `portionsRemaining`
  - `tests/production-smoke-ready-food.spec.js` → 8/8 against the deployed site
  - `git ls-remote origin refs/heads/main` → `352a799`

notes:
  - Implemented directly by Claude at the operator's explicit instruction rather than delegated
    to Codex (CLAUDE.md Delegation Policy). Recorded here as a backfill so the pipeline record
    matches what shipped — same pattern as TASK-041 and TASK-042.
  - Merged `--no-ff` as `352a799`; no force-push, no history rewrite. Landed `done` per D-032:
    no red-zone surface touched.
  - `normalizeCookedMeal/s()` is the first normalizer `cookedMeals` has ever had. Wired at all
    six assignment sites, including the live cloud listener.
  - Also resolved the `recipe-request.json` automation blocker: an untracked 53-byte curl payload
    in the repo root, zero references, never tracked. Ignored (root-anchored) rather than deleted,
    because the 2026-08-21 recovery sweep audited untracked files and deliberately left it.

follow-ups:
  - `_doMarkCooked()` does not call `stampUpdated()` on the batch it creates, so recipe-cooked
    batches have no `updatedAt` and lose tombstone LWW to a stale tombstone. Pre-existing;
    deliberately untouched here (sync-adjacent). Needs its own task.
  - Portions count meals, not mass — two people eating one batch at different rates drift from
    the card. Accepted; per-person servings is what the parked `wave1-portion-truth` does.
  - Moving a batch fridge → freezer restarts freezer life from the original `cookedDate`.
    Pre-existing freshness behaviour.
  - `wave1-portion-truth` (`88b5598`) still parked, still claiming D-054.

next:
  - The operator has re-pointed the roadmap away from the full "What should we eat?" engine
    toward **keeping grocery/fridge inventory truthful with almost no maintenance**. Everything
    shipped so far leans on inventory accuracy — `getCookableRecipes()`, the expiry scan, and this
    wave's ready-food ranking all degrade quietly when the pantry drifts from reality. No design
    work has been done; it needs its own brief before any task is written.

---

### TASK-044 · Kitchen truth: grocery check-off writes inventory, safe merge, and one-tap expired cleanup
status: done
owner: claude
source: direct operator brief (not BQ — see notes)
depends-on: TASK-043 (reuses D-056 `cookedMeals` as the attention list's second record type)
files: app.js, style.css, docs/DECISIONS.md, docs/ARCHITECTURE.md, docs/DATA_MODEL.md,
        docs/FEATURES.md, planning/ROADMAP.md, tests/kitchen-truth.spec.js (new),
        tests/production-smoke-kitchen-truth.spec.js (new)

objective:
  Make it almost effortless for the app to know what food we actually have, what is running out,
  and what should be removed — without becoming a warehouse system, without weighing food, and
  without adding a daily inventory chore. Inventory maintenance must cost less effort than
  remembering the inventory mentally.

notes:
  Phase 1 found that the highest-priority loop did not exist at all: `toggleGroceryItem()` flipped
  `item.checked`, re-rendered, and stopped — it never wrote to `AppState.pantry` and never called
  `saveData()`, so the tick did not survive a reload. `docs/FEATURES.md` had listed the transfer as
  *Working* regardless. Two further defects fell out of the same audit: `getExpiredPantryItems()`
  classified by `item.expiryDate` alone (so bought-date items — the common case — never matched and
  "Clear expired" stayed permanently hidden), and `addToPantry()` still read two DOM ids removed
  from `index.html` long ago.

acceptance:
  - [x] Existing grocery → pantry behaviour still works (it did not exist; it does now)
  - [x] Checking a grocery item requires NO additional input — asserted: zero modals opened
  - [x] Category, storage, shelf life and purchase date are all inferred, never asked for
  - [x] Existing pantry stock is merged where safe rather than duplicated
  - [x] Merge is exact-name only — "Chicken" never folds into "Chicken Breast" (asserted)
  - [x] A printed-expiry record is never merged into (asserted)
  - [x] An already-expired record is never merged into — a merge must not revive old food (asserted)
  - [x] A merge does NOT rewrite `purchaseDate`; the oldest portion still governs freshness (asserted)
  - [x] Unknown quantity stays unknown — never invented as 0 or 1 (asserted, both sides)
  - [x] Buying a low staple restores `stockLevel: 'full'` and clears its auto shopping row
  - [x] Have/Low/Gone reuses the existing `cycleStapleLevel()` — no parallel status system
  - [x] Unchecking a mis-tap reverses the transfer exactly, via the `stocked` receipt
  - [x] Home surfaces Expired / Use soon / Low in one compact card, pantry AND cooked food
  - [x] Expired food removable in one tap
  - [x] Bulk "Remove expired" exists and is provably safe (explicit tombstones; see below)
  - [x] "Use soon" is NEVER bulk-removed — 0 days left is "Use today", not expired (asserted)
  - [x] `Keep` invents no date; it is a one-day acknowledgement that lapses at midnight (asserted
        by advancing the wall clock, and mutation-checked)
  - [x] Ready Food First, portion tracking and one-tap `Used 1` unchanged (asserted)
  - [x] Low-effort filters/suggestions unchanged (asserted)
  - [x] Old saved data without the new fields still loads and classifies (asserted)
  - [x] LocalStorage round-trip, export and Firestore payload compatible — top-level key set
        unchanged (asserted)
  - [x] Mobile cleanup simple: every destructive control ≥30×44px and inside the viewport (asserted)
  - [x] No new recurring inventory chore introduced
  - [x] Full existing suite stays green (100/100 unchanged) — total 127/127
  - [x] Production smoke green against the deployed build — 11/11 against `cb7fcd7`

constraints:
  - Additive fields on existing objects only — no new top-level `AppState` key (none added:
    `pantry[].keptOn`, `cookedMeals[].keptOn`, `groceryList[].userSet`, `groceryList[].stocked`)
  - Do NOT modify tombstone architecture, `cloudReady`, Firestore merge, conflict resolution or
    `saveData()` semantics — verified by grepping the diff for every one of those symbols: zero hits.
    The new code *uses* the existing explicit-tombstone pattern already present at
    `main:app.js:8326` and `8352`; it does not change it.
  - No receipt OCR, AI extraction, barcode, retailer APIs, lot/FIFO, thaw tracking, notifications,
    household model, macros or gram-level requirements
  - Preserve the D-055 low-effort system and the D-056 ready-food system

sync/deletion safety (the reason this is D-032 red zone):
  Bulk removal deletes only records classified `daysLeft < 0` by the same `pantryDaysLeft()` /
  `cookedShelfLife()` rules the badges use, so "use soon" is structurally excluded rather than
  filtered by a second, drift-prone predicate. Every removed id gets an EXPLICIT tombstone before
  the record is dropped, then `snapshotIdBaseline()` is called — because `recordLocalDeletions()`
  deliberately ignores more than `MASS_DELETE_GUARD` (5) simultaneous disappearances as a suspected
  load race. A large cleanup relying on the vanish-diff would record zero tombstones and let another
  device resurrect the food. The regression test seeds six expired pantry items specifically to
  cross that threshold.

verification:
  - [x] `npx playwright test` — 127 passed (100 pre-existing + 27 new)
  - [x] Local mobile smoke at 390×844: shop → inventory → attention → cleanup, no horizontal
        overflow, no console errors
  - [x] Mutation check: replacing `isKeptToday()` with permanent suppression fails the two Keep
        lifecycle tests, proving they are not vacuous
  - [x] Production smoke against the deployed GitHub Pages build

merge gate:
  D-032 **red zone** — bulk delete + tombstone writes. Claude recommended `approved` (held) and did
  not merge on its own judgement. Merged `--no-ff` only after the operator's explicit written
  authorisation. See REVIEW.md TASK-044.

---

### TASK-045 · Cook-path depletion tombstones: stop sync resurrecting pantry items emptied by cooking
status: done
owner: claude
source: D-057 follow-up #1 / planning/ROADMAP.md Known Issues (not BQ — direct operator brief)
depends-on: TASK-044 (reuses the explicit-tombstone pattern D-057 established)
files: app.js, tests/cook-depletion-tombstones.spec.js (new),
        tests/production-smoke-cook-tombstones.spec.js (new), docs/DECISIONS.md,
        planning/ROADMAP.md

objective:
  Prevent pantry items depleted during cooking from being silently resurrected by sync when more
  than five items are removed at once. Smallest consistent fix, reusing the established deletion
  path — a red-zone safety patch, not a product feature wave.

notes:
  `deductIngredientsForRecipe()` drops a pantry record once cooking empties it, but wrote no
  tombstone — the delete rode entirely on the generic vanish-diff in `recordLocalDeletions()`,
  which returns early and records NOTHING when more than `MASS_DELETE_GUARD` (5) ids disappear at
  once. A cook emptying six or more tracked items therefore removed them locally with nothing to
  sync, and the next merge from another device brought the food back. Single call site:
  `_doMarkCooked()`. `checkAndReplenishLowStock()`, which runs between the deduction and
  `saveData()`, only touches `groceryList` — no other cook-path helper removes pantry records.

acceptance:
  - [x] A depleted pantry record gets an explicit tombstone written before it is removed
  - [x] Removal, then `snapshotIdBaseline()`, then the caller's existing `saveData()` — ordering
        preserved exactly as the current sync model requires
  - [x] Works past `MASS_DELETE_GUARD`: 6- and 8-item depletions tombstone every removed id
  - [x] Does NOT depend on vanish-diff detection — asserted by a control arm in the same test
  - [x] Items merely decremented keep their record, keep the correct quantity, get no tombstone
  - [x] Unknown-quantity (`null`) items are still neither deducted nor removed (unchanged)
  - [x] Insufficient-inventory warning dialog still fires, then clamps at zero (unchanged)
  - [x] Cooked-food batch creation, portion count and `cookHistory` still work (unchanged)
  - [x] Local save + reload preserves the result; nothing is resurrected
  - [x] The Firestore payload carries every expected tombstone
  - [x] Existing Kitchen Truth bulk-cleanup tests stay green
  - [x] Full Playwright suite stays green

constraints:
  - Do NOT change tombstone architecture, `MASS_DELETE_GUARD`, `cloudReady`, Firestore
    merge/conflict logic, `saveData()` semantics, grocery behaviour, freshness logic, Ready Food
    First, the recipe planner, notifications or the recommendation engine
  - Do NOT create a second deletion mechanism — reuse the D-057 pattern exactly
  - Do NOT refactor the cook pipeline
  - Do NOT touch `wave1-portion-truth`

sync/deletion safety (the reason this is D-032 red zone):
  This task exists solely to write into `AppState.deletions`. The diff is 15 lines inside the
  existing `if (depleted.length)` block of one function: build the id set, stamp
  `AppState.deletions[String(id)] = now` for each, filter the pantry by that set, call
  `snapshotIdBaseline()`. The array filter now keys on `String(p.id)` to match the tombstone map's
  own keying — strictly more inclusive than the previous `indexOf(p.id)` identity check, and the
  ids come from the same objects either way. Nothing else in the file changed.

verification:
  - [x] `npx playwright test tests/cook-depletion-tombstones.spec.js` — 9 passed
  - [x] `npm test` on the branch — 147 passed, 0 failed
  - [x] Mutation check: reverting `app.js` to `main`'s version fails all 9, the resurrection case
        with `Expected: 0, Received: 6` — the exact bug. Fix restored and re-verified.
  - [x] `npm test` on final `main` after the merge — 151 passed, 0 failed
  - [x] Production smoke against the deployed GitHub Pages build — 4/4 new, and the
        D-057 kitchen-truth smoke still 11/11 (15/15 run together)

merge gate:
  D-032 **red zone** — deletion/tombstone behaviour. Claude recommended `approved` (held) and did
  not merge on its own judgement. Merged `--no-ff` only after the operator's explicit written
  authorisation. See REVIEW.md TASK-045.

---

### TASK-046 · Food attention notifications: foreground-only alerts, dedup ledger, and the PWA app badge
status: done
owner: claude
source: direct operator brief ("Build a small Food Attention Notifications wave") — not BQ
depends-on: TASK-044 (consumes D-057 `collectAttentionItems()` and its `keptOn` suppression)
files: app.js, index.html, style.css, sw.js,
        tests/food-attention-notifications.spec.js (new),
        tests/production-smoke-attention-notifications.spec.js (new),
        docs/DECISIONS.md, docs/FEATURES.md, docs/DATA_MODEL.md

objective:
  Notify the user only when food genuinely needs attention, reusing the existing Kitchen Truth
  freshness model — and be honest about what a static GitHub Pages PWA can actually deliver.
  Explicitly NOT a generic reminder platform.

notes:
  Phase 1 characterised the platform before any code was written. There is no push server and
  none can exist here without new backend infrastructure: hosting is static GitHub Pages, the
  only backend is a stateless recipe-import Worker, `sw.js` was cache-only, and the Firebase
  project is Auth + Firestore with no FCM registration, no VAPID key and no messaging SDK. Adding
  Web Push would mean a VAPID keypair, a per-device subscription store and a scheduled service
  reading every user's inventory. Periodic Background Sync is Chromium-only, installed-PWA-only,
  engagement-gated and free to never fire; the Notification Triggers API never shipped past
  origin trial. The operator's decision gate was therefore hit and reported rather than built
  through — see DECISIONS D-058.

  What was built instead: `maybeNotifyAttention()` at app open (all three load paths) and on
  `visibilitychange` → visible. It CONSUMES `collectAttentionItems()` and defines no expiry
  boundary of its own.

acceptance:
  - [x] Permission is requested from exactly one place, reached only by a deliberate Settings tap;
        zero `requestPermission()` calls after a cold page load
  - [x] A denied permission, and a browser with no `Notification` object at all, both leave the
        app fully working
  - [x] Expired / use-soon classification comes from `pantryDaysLeft()`, `cookedShelfLife()` and
        `FRESHNESS_WARN_DAYS` — no second freshness system
  - [x] Expired food is never suggested for consumption; the copy says "review", never eat/use/cook
  - [x] Several attention items produce ONE grouped notification, `tag: 'meal-prep-attention'`
  - [x] Unchanged food never notifies twice, across repeated passes and across a reload
  - [x] A newly expired or newly use-soon item notifies once; use-soon → expired notifies once more
  - [x] Keep suppression (D-057 `isKeptToday()`) is respected — inherited, not re-implemented
  - [x] Cooked Ready Food freshness is included; freezer batches and null-shelf-life meals excluded
  - [x] Old saved data loads unchanged; a corrupt prefs value falls back to off instead of throwing
  - [x] No new top-level `AppState` key — bookkeeping lives in device-local `mealPrepFoodAlerts`
  - [x] Mobile settings row is reachable, tappable and introduces no horizontal overflow
  - [x] Full existing suite remains green

constraints:
  - Do NOT add a push server, FCM, Cloud Functions, Cloud Scheduler or any notification backend
  - Do NOT build a reminder scheduler, user-created reminders, meal/calorie/water/shopping
    reminders, recipe recommendations, SMS/email/Telegram delivery, AI, or a household model
  - Do NOT touch sync, tombstones, `saveData()`, the `cloudReady` write-guard or auth
  - Do NOT touch `wave1-portion-truth`

sync/deletion safety (why this is D-032 red zone despite touching no sync code):
  This wave writes NOTHING to `AppState`, `AppState.deletions`, Firestore or localStorage's
  `mealPrepAppData`. Its only persistent state is the separate device-local key
  `mealPrepFoodAlerts`, and a regression test asserts that neither `AppState` nor the persisted
  payload grows an alert field. The red-zone trigger is `sw.js`: the service worker is the
  offline-cache surface every user loads through, and a broken worker is not a one-minute revert.
  The change there is additive — one `notificationclick` listener plus a `CACHE` bump v4 → v5 —
  and the worker schedules and sends nothing of its own.

verification:
  - [x] `npx playwright test tests/food-attention-notifications.spec.js` — 27 passed
  - [x] `npm test` on the branch — 178 passed, 0 failed (baseline on `main@4de1512` was 151)
  - [x] `npm test` on final `main` after the merge — 183 passed, 4 skipped, 0 failed
  - [x] Production smoke against the deployed GitHub Pages build over real HTTPS with a live
        service worker and a genuinely granted notification permission — 9/9 headed
        (`npm run test:smoke:notifications`); 5 passed / 4 skipped headless, because headless
        Chromium hard-denies the Notifications permission and a vacuous pass was refused
  - [ ] **Real Android device / installed PWA — NOT PERFORMED. Owner/manual item.** See the
        merge gate below and REVIEW.md TASK-046 for the exact residual list.

merge gate:
  D-032 **red zone** — `sw.js`, the service-worker/offline-cache surface. Claude recommended
  `approved` (held) and did not merge on its own judgement. Merged `--no-ff` only after the
  operator's explicit written authorisation ("Approved pending one final device verification…
  Merge wave-food-attention-notifications @ 31bf98d into current main with --no-ff"). See
  REVIEW.md TASK-046.

---

### TASK-047 · "What should we eat?" — one deterministic recommendation composed from the existing helpers
status: done
owner: claude
source: direct operator brief ("Help us decide what to eat with the least possible friction") — not BQ
depends-on: TASK-042 (D-055 recipe metadata), TASK-043 (D-056 ready-food ranking),
        TASK-044 (D-057 Kitchen Truth attention model)
files: app.js, style.css, tests/what-should-we-eat.spec.js (new),
        tests/production-smoke-what-should-we-eat.spec.js (new),
        docs/DECISIONS.md, docs/FEATURES.md,
        docs/screenshots/wave-what-should-we-eat/ (review evidence)

objective:
  Answer "what should we eat?" in one compact Home card with at most three explainable picks,
  ranked deterministically from data the app already holds. Not an AI feature, not a reminder
  platform, and not a new recommendation subsystem — a ranking + UX composition wave.

notes:
  Phase 1 characterised every existing helper before any code was written. Home already knew
  everything needed; it just never combined it. `getReadyFoodSuggestions()` (D-056) already ranked
  cooked food fridge-expiring → fridge → freezer and already excluded expired batches;
  `getCookableRecipes()` knew pantry availability; `getExpirySuggestions()` knew what was about to
  spoil; `recipeEffortScore()` / `recipeActiveMinutes()` / `varietyPenalty()` (D-055) knew effort and
  repetition; `normalizeMealBalance()` knew protein/veg/carb. One helper composes them.

  A material Phase 1 finding: **none of the 26 seeded sample recipes carry any D-055 metadata** —
  no equipment, effort, activeTime, mealBalance or tags. Every default in this wave was therefore
  chosen so a pre-D-055 recipe ranks sensibly rather than being buried (undeclared appliance scores
  the neutral middle, undeclared balance is neither rewarded nor condemned).

  Two ranking weights were wrong on the first cut and were caught by tests, not by eyeballing the
  card. Shopping priced at 2/missing recommended a shopping trip over dinner (a no-cook assembly
  recipe missing two items scored 5 against 12 for a pan recipe that could actually be cooked), so
  availability became a **tier** rather than a weight. The expiry bonus at −3 lost to an easier
  rival's effort-plus-appliance edge, contradicting the briefed priority order, and was raised
  to −8. Both are recorded in D-059.

acceptance:
  - [x] One helper, `getWhatShouldWeEatSuggestions()`, returning at most 3 structured picks;
        ranking contains no DOM access so it is testable directly
  - [x] Eat this first / Easiest / Something different, in that order
  - [x] Ready food reuses `getReadyFoodSuggestions()` verbatim — expiring fridge → fridge → freezer,
        then soonest-to-spoil, then smallest remainder
  - [x] Expired food is never recommended (inherited from the existing filter, asserted anyway)
  - [x] Cook candidates tier on availability, then score on expiry / balance / effort / active time
        / cleanup / appliance / variety
  - [x] Hands-on time drives effort, NOT total cook time — a 40-min walk-away pot beats a 20-min pan
  - [x] Appliance and `minimal-cleanup` are real but bounded signals
  - [x] Use-soon ingredients boost a recipe, via the SAME `getExpirySuggestions()` scan
  - [x] Categories are omitted rather than guessed: no ready food, no genuinely-easy recipe, or no
        cook history each drop their category; 1–2 picks is a valid answer; 0 hides the card
  - [x] Deterministic completion hints, only when a protein is declared to build around
  - [x] Reasons shown as chips; no numeric score ever rendered
  - [x] One-tap actions reuse `useCookedPortion()` / `finishCookedMeal()` / `openRecipeFromHome()`
  - [x] Existing Ready-to-eat and What-should-I-cook cards unchanged and still below it
  - [x] Existing recipe equipment/effort quick-filters unchanged, every chip covered by a test
  - [x] Zero new persisted state — no `AppState` key, no localStorage key
  - [x] Displaying a recommendation mutates nothing
  - [x] Old saved data with no recipe metadata ranks and renders
  - [x] Mobile card compact with no horizontal overflow; no console/page errors

constraints:
  - Do NOT add AI/LLM, external APIs, or any learned ranking
  - Do NOT persist recommendation results or add a preference/weights screen
  - Do NOT expand into grocery planning, portion maths, macros, or meal-component architecture
  - Do NOT change sync, tombstones, `saveData()`, the `cloudReady` write-guard, auth, the service
    worker, or any D-058 notification state
  - Do NOT touch `wave1-portion-truth`

sync/deletion safety:
  Nothing to assess: this wave writes nothing. `git diff` against `main` greps clean for
  `saveData(`, `saveToFirestore`, `cloudReady`, `AppState.deletions`, `snapshotIdBaseline`,
  `tombstone`, `onAuthStateChanged`, `serviceWorker`, `showNotification` and `FOOD_ALERTS_KEY`, and
  adds no `AppState.<key> =` assignment. A regression test hammers the read path — rank, build
  candidates, render the card, render the dashboard twice — and asserts pantry, cooked meals,
  grocery list, deletions, cook history and the `mealPrepFoodAlerts` ledger are byte-identical
  afterwards.

verification:
  - [x] `npx playwright test tests/what-should-we-eat.spec.js` — 26 passed
  - [x] Full suite on the branch — 209 passed, 4 skipped, 0 failed
  - [x] Full suite on final `main` after the merge — 219 passed, 4 skipped, 0 failed
  - [x] Production smoke against the deployed GitHub Pages build — 10/10

merge gate:
  D-032 **`done`** — approved and reversible. Derived ranking plus one additive Home card; no
  red-zone surface is touched. Landed `--no-ff` on the operator's explicit approval.

---

### TASK-048 · Cooking-method discovery — make "easy meal with this appliance" findable, and give it something to find
status: done
owner: claude
source: direct operator brief ("Low-effort cooking and appliance-based discovery exist in the
        architecture but are not obvious/useful enough in the actual UI") — not BQ
depends-on: TASK-042 (D-055 recipe metadata), TASK-047 (D-059 what-should-we-eat ranking)
files: app.js, index.html, style.css,
        tests/cook-method-discovery.spec.js (new), tests/starter-pack.spec.js (new),
        tests/seed-isolation.spec.js (new),
        tests/production-smoke-cook-method.spec.js (new),
        tests/low-effort-discovery.spec.js, tests/what-should-we-eat.spec.js,
        docs/DECISIONS.md

objective:
  Make "I want an easy meal using this cooking method" usable in one obvious interaction after
  opening Cook — then make the filters actually return something, and deliver that content to
  installs that predate it. Presentation, seed content and delivery: no schema change, no new
  recommendation engine.

notes:
  Phase 1 characterised the shipped build before any code was written, and the finding inverted the
  brief's assumption. The filters were NOT missing: `RECIPE_QUICK_FILTERS` had working
  rice-cooker / oven / no-cook / lowest-effort matchers since D-055, and D-059 added a test
  exercising every chip. Both were green the whole time. On `main @ 52f33ce`,
  `#recipe-quick-filters` rendered as `display: none` with `innerHTML: ""` and ZERO chips, because
  `renderRecipeQuickFilters()` hides any chip matching no recipes — and all 26 seeded recipes
  carried no `equipment` / `effort` / `activeTime` / `mealBalance` / `tags` at all. D-059 recorded
  that gap in writing and designed neutral fallbacks around it rather than fixing it. Every
  discovery test passed because each injected its own fully-tagged fixtures.

  The lesson, recorded because it will recur: **a feature test that supplies its own data proves
  the code works, not that the product does.** The new specs assert against the shipped
  `sampleRecipes`, not fixtures, for exactly this reason.

acceptance:
  - [x] Cook exposes a visible quick-filter row: All | Lowest effort | Rice cooker | Oven |
        Instant Pot | No-cook | Pan, plus Rice + steamer and Batch-friendly refinements
  - [x] Primary cooking-method chips never hide, even at zero — an empty one is muted and its
        empty state says how to fill it
  - [x] Rice cooker matches `rice-cooker` AND `rice-cooker-steamer`; Instant Pot matches
        `instant-pot` AND `pressure-cooker` — presentation grouping over existing `equipment[]`
  - [x] No recipe appears under a cooking method its own metadata does not support
  - [x] Lowest effort uses `recipeEffortScore() <= 2`, the same gate the Home "Easiest" pick uses,
        and orders by hands-on work rather than total clock time
  - [x] All 26 original recipes backfilled with truthful metadata; none retagged to populate a chip
  - [x] 14 new starter recipes (ids 27–40): 4 rice cooker, 4 oven, 3 Instant Pot, 3 no-cook, each
        written FOR its appliance and proven by a grep of its own instructions
  - [x] Existing installs get an opt-in prompt that adds only genuinely absent starter recipes
  - [x] A deleted starter recipe is never resurrected (`AppState.deletions` honoured)
  - [x] Repeated Add and reload never duplicate
  - [x] `AppState.recipes` never shares objects with the `sampleRecipes` constant
  - [x] Zero new persisted state; no `AppState` key, no localStorage key
  - [x] Mobile: no horizontal PAGE overflow, chips ≥32px tap target

constraints:
  - No new persisted schema, no new top-level `AppState` collection
  - Do NOT weaken `isFirstRun()` or the deliberate empty-recipe-list behaviour
  - Do NOT change sync, tombstones, `saveData()`, the `cloudReady` write-guard, auth, the service
    worker, or notifications
  - Do NOT fabricate recipe metadata; a method claim must be described by the recipe's own
    instructions
  - Do NOT touch `wave1-portion-truth`

sync/deletion safety:
  The wave READS `AppState.deletions` (starter-pack eligibility) and never writes it — a test
  asserts the map is byte-identical after an add. Recipes are added through `saveData()` like any
  edit, each deep-copied and `stampUpdated()`-stamped so tombstone LWW and the local-vs-cloud merge
  behave normally. `git diff` against `52f33ce` adds no `AppState.<key> =` assignment and touches
  no tombstone, sync, auth or service-worker function.

verification:
  - [x] `tests/cook-method-discovery.spec.js` — 41 passed
  - [x] `tests/starter-pack.spec.js` — 17 passed
  - [x] `tests/seed-isolation.spec.js` — 9 passed
  - [x] `tests/what-should-we-eat.spec.js` — 26 passed (unchanged behaviour)
  - [x] Local suite on the branch — 224 passed, 0 failed (deterministic across repeat runs)
  - [x] Full suite on the branch — 286 passed, 4 skipped, 0 failed
  - [x] Local suite on merged `main` — 224 passed, 0 failed
  - [x] Production smoke against the deployed build — 15/15

merge gate:
  D-032 **`done`** — approved and reversible. Recipe metadata, filtering, presentation and an
  additive opt-in action; no red-zone surface is touched. Landed `--no-ff` at `8e847c6` on the
  operator's explicit approval of `5f3c342`.

post-merge (CI caught what the pre-merge suite structurally could not):
  - `production-smoke-low-effort.spec.js` still asserted the OLD `Lowest effort` contract
    (`recipeEffortScore() <= 1`). I updated its local twin during the wave and missed this
    production-smoke copy. It runs against the DEPLOYED site, so it could not fail until the
    merge actually shipped the new gate — which is exactly why the pre-merge suite was green.
    Fixed at `b31e035`, and made stricter: it now asserts the full easiest-first ORDER rather
    than a sorted set.
  - All four production smokes shared a console-error filter that missed the App Check reCAPTCHA
    iframe (`Framing 'https://www.google.com/' violates ... frame-ancestors`), named by URL
    rather than by "recaptcha". Verified environmental via three bare `page.goto` loads with
    zero app interaction. Widened in all four at `b31e035` and `34cd3a8`.
  - One CI run (`b31e035`) failed two LOCAL specs — `ready-food-home.spec.js:253` and
    `ready-food-portions.spec.js:307` — that pass locally on every run and did not fail in the
    two CI runs before or the two after, on the same code. Unreproduced; assessed as the same
    fixed-`waitForTimeout` fragility diagnosed below, which those pre-existing specs also use.
    Not changed: they are outside this wave and were not demonstrably broken.
  - CI on `2226651` then failed `seed-isolation.spec.js:175`, and that one WAS a real defect
    in a spec this wave added. The failure shape gave it away: `count` was 40 but `favorite`
    was false, so the reload had RE-SEEDED rather than restored — the fixed
    `waitForTimeout(2500)` fired mid-initialisation on the slower runner, `toggleFavorite()`
    mutated a list init then overwrote, nothing persisted, and the reload correctly found
    empty storage. The assertion was right; the harness was wrong. Fixed at `f00fdfc`: all
    three specs this wave added now wait on real conditions (`settled()`, and a
    storage-contents check before any reload) instead of a clock. Also ~4x faster.

---

### TASK-049 · Test-infrastructure trust: non-fatal docs check, local/prod suite split, fixed-wait audit
status: done
owner: claude
source: direct operator brief ("make the automated development/test loop trustworthy again without
        changing product behavior") — not BQ
depends-on: none
files: run-claude.ps1, package.json, playwright.config.js (new), .github/workflows/test.yml,
        tests/app-ready.js (new), tests/suite-classification.spec.js (new),
        tests/{cook-depletion-tombstones,food-attention-notifications,kitchen-truth,
        low-effort-discovery,low-effort-metadata,low-effort-zero-time,recipe-actions,
        recipe-storage-persistence,what-should-we-eat}.spec.js, docs/DECISIONS.md

objective:
  Make the automated loop trustworthy: a hygiene check must not be able to halt the overnight run,
  a branch gate must not depend on the deployed site, and an initialisation wait must not be a
  guess. No product behaviour changes.

notes:
  Phase 1 disproved the brief's first premise before any edit. `run-claude.ps1` has ALWAYS invoked
  the checker by full path, that line is byte-identical to the halting commit, and it runs correctly
  under both PowerShell 5.1 (what the scheduled task uses) and pwsh 7. Experimentally, the observed
  message is produced ONLY by a bare-name call — a path yields the whole path in the error — and no
  bare-name call exists in the repo. The halt is not reproducible from HEAD and its trigger is still
  unknown; nothing was changed to make an unreproducible error disappear.

  The real defect found instead: Phase 3b's own comment promised it "never halts automation" while
  the very next line called `Halt-Automation`. A docs-drift report took down the whole overnight run.

acceptance:
  - [x] Phase 3b resolves the script once, tests existence explicitly, and cannot halt the run
  - [x] Both new branches (missing script, throwing script) verified under PowerShell 5.1 to warn
        and continue
  - [x] `npm test` == `npm run test:local` == the deterministic offline branch gate
  - [x] `npm run test:prod` runs exactly the specs that hit the deployed site
  - [x] CI runs the local gate FIRST, then the existing Pages wait, then the prod gate
  - [x] Suite classification is guarded by a test — a misfiled spec fails the local suite
  - [x] Every `tools/*.ps1` path referenced by run-claude.ps1 is asserted to exist
  - [x] All 16 fixed 2500ms waits classified before editing; all were category A (init)
  - [x] No assertion weakened, no test deleted, no product source touched

constraints:
  - No product behaviour change; no D-032 red-zone code
  - Do not duplicate test files, weaken assertions, or reclassify prod tests as local
  - Do not mechanically replace waits that have no deterministic condition
  - Do not absorb the automation-generated STATUS.md / CODEX_READY.md / DIGEST.md edits

verification:
  - [x] `npm run test:local` — 230 passed, 0 failed (repeated runs, ~59s; was 224 in ~2.4min)
  - [x] `npm run test:prod` — 77 passed, 4 skipped, 0 failed
  - [x] `npm test` — 230 passed (confirms it is the local gate)
  - [x] `tools/Verify-Decisions.ps1` — all 7 pointers hold (3 new, added by D-065)
  - [x] `tools/Check-DocsConsistency.ps1` runs correctly under both PS 5.1 and pwsh 7
  - [x] `git diff main -- app.js index.html style.css sw.js manifest.json` — empty

merge gate:
  D-032 **`done`** — approved and reversible. Test harness, npm scripts, CI wiring and one
  automation error-handling path; no product source and no red-zone surface.

landed:
  Merged `--no-ff` at `a067b8c` on the operator's approval of `55f83c2`. Post-merge: CI runs the
  local gate then the prod gate in the intended order; `npm test` is the local gate; the
  docs-consistency phase was re-proven through the scheduler's own PowerShell 5.1 invocation.

open items (recorded, deliberately NOT fixed):
  - The root trigger of the historical bare-name `Check-DocsConsistency.ps1` error is still
    unknown. The fix makes it non-fatal, which is a mitigation, not a diagnosis.
  - `Check-DocsConsistency.ps1` still emits 16 findings that are almost entirely prose
    false-positives (PowerShell/service-worker identifiers named in docs). It needs its own
    precision pass; until then the drift warning is noise.
  - Production tests inherently cannot validate an unmerged branch — they measure whatever is
    deployed. The split stops that from being confusing; it cannot remove the limitation.
  - Shorter mid-test fixed waits (500/600ms) outside the audited 2500ms initialisation class
    were not examined.
  - The three specs hardened in D-064 keep their own local condition helper rather than the new
    shared one; re-pointing them is churn with no behavioural gain.

---

<!-- ═══════════════════════════════════════════════════════
     Inventory expiry truth · TASK-050
     ═══════════════════════════════════════════════════════ -->

### TASK-050 · Inventory: store and render name, quantity/unit and expiry as three concepts
status: done
owner: claude
source: direct operator brief (dogfooding screenshot — "eggs 12pcs august 10 2026" rendering as one
        item name next to "3d left") — not BQ
depends-on: none
files: app.js, index.html, style.css, tests/inventory-expiry-display.spec.js (new),
        docs/FEATURES.md, docs/DATA_MODEL.md, docs/DECISIONS.md

objective:
  An item's name, its quantity/unit and its expiry date must be stored and rendered as three
  separate concepts. Keep the existing relative freshness indicator ("3d left" / "Use today!" /
  "Expired Nd ago") — it was never the problem.

notes:
  The brief asked for characterisation before any fix, and that changed what the defect was.
  `addToPantry()` read `#pantry-input` verbatim into `name`, so the whole typed string WAS the
  name — `quantity` stayed null, `unit` stayed '', `expiryDate` was never set. `inferCategory()`
  still loose-matched "eggs" inside the string and returned Protein, whose `categoryShelfLife()`
  default is 3 days. **That, not the typed date, produced "3d left."** Replaying the exact input
  against the shipped code confirms it; the same item entered with its real date is
  "Expired 14d ago".

  So the badge was not ambiguous, it was **wrong** — three days of claimed life for food whose
  printed date had already passed. Classified as a data-entry defect wearing a rendering defect's
  clothes. The schema needed no change: every field already existed and the bulk-add path already
  populated them correctly. The quick-add form was collecting one of seven.

  Mobile pass (second commit): `.pantry-add-row` was `display: flex` with no `flex-wrap`, and
  `.ing-name-wrap` carries a global `min-width: 0` with a `width: 100%` input, so the name field's
  min-content contribution was zero and five buttons crushed `#pantry-input` to **26px** at 320px
  and 390px. Measured on unmodified `main`, so pre-existing — but it made the new fields unusable
  on the phone this app is dogfooded on, so it was pulled into scope rather than deferred.

acceptance:
  - [x] `#pantry-qty`, `#pantry-unit`, `#pantry-expiry` exist on the add row and are optional
  - [x] `addToPantry()` stores each in its own field; the name field holds only the name
  - [x] Blank quantity stores `null`; blank date leaves the item in bought-date mode
  - [x] Produced record shape matches what `confirmBulkAdd()` already produced
  - [x] Cards render `.pi-name`, `.pi-qty` and `.pi-date` as separate elements
  - [x] A printed expiry renders "Expires <date>"; a derived one renders "Best by <date>"
  - [x] The relative `.pantry-fresh-badge` is unchanged and still present
  - [x] `pantryExpiryInfo()` branches on `dateMode` exactly as `pantryDaysLeft()` does — date and
        badge always name the same day (swept ±400 days across both modes)
  - [x] An item tracking no date renders neither a date chip nor a freshness badge
  - [x] 390px: no horizontal overflow; `#pantry-input` keeps a usable width; qty/unit/expiry/Add
        all reachable and operable; an explicit expiry survives reload and renders date + freshness
  - [x] 320px: no horizontal overflow; name input still usable
  - [x] Desktop add row still renders on one line

constraints:
  - No natural-language / heuristic date or quantity parsing, and no NLP layer
  - Do not change freshness boundaries (`FRESHNESS_WARN_DAYS`, `pantryDaysLeft()` semantics)
  - Do not redesign the Inventory page
  - Do not touch Firestore, `saveData()`, `cloudReady`, tombstones, merge/deletion or auth
  - Do not modify `wave1-portion-truth`
  - Do not absorb the automation-generated STATUS.md / CODEX_READY.md / DIGEST.md edits

verification:
  - [x] `tests/inventory-expiry-display.spec.js` — 14 passed (8 data/display, 6 mobile)
  - [x] focused inventory-expiry + kitchen-truth + food-attention — 68 passed
  - [x] `npm run test:local` — 244 passed (was 238)
  - [x] `npm run test:prod` — post-merge, against the deployed site
  - [x] `tools/Verify-Decisions.ps1` — all 12 pointers hold (2 new, added by D-066)
  - [x] Mutation-checked twice: 7-of-8 data/display cases fail against unmodified `main`; both
        width cases fail against the pre-wrap CSS
  - [x] `#pantry-input` width before → after: 320px 26→188, 390px 26→179, 414px 45→203,
        768px 399→399, 1280px 943→943

merge gate:
  D-032 **`done`** — approved and reversible. UI, CSS and one manual-entry function. No red-zone
  surface: `git diff` touches no Firestore, sync, tombstone, `saveData()` or auth code, and
  `dateMode: undefined` cannot reach Firestore because both write sites pass through
  `JSON.parse(JSON.stringify(payload))`.

landed:
  Merged `--no-ff` at `142ec35` on the operator's explicit approval of `e8ad4fb`.

open items (recorded, deliberately NOT fixed):
  - Pantry records created before this task keep their free-text names. They are not auto-parsed
    and not migrated; the app has no trustworthy way to split "eggs 12pcs august 10 2026" back
    into fields, and guessing would re-introduce the exact defect this task closed.
  - The structured add form is taller on narrow phones — four wrapped lines at 390px. Fitting
    Qty/Unit/Expires on one 390px line is not possible without shrinking the date input below a
    workable size.
  - The quick-add box still does not accept the bulk parser's `Name, Qty, Unit` grammar. The two
    entry points now agree on the record they produce, which was the real inconsistency.
  - `wave1-portion-truth` remains parked at `88b5598`, untouched.

---

<!-- ═══════════════════════════════════════════════════════
     Bulk Add date truth · TASK-051
     ═══════════════════════════════════════════════════════ -->

### TASK-051 · Bulk Add: read a trailing date instead of burying it in the item name
status: done
owner: claude
source: direct operator brief (production dogfooding — `eggs 12 pcs aug 8 2026` in Bulk Add) — not BQ
depends-on: TASK-050 (uses its `expiryDate` / `dateMode` fields and its renderer unchanged)
files: app.js, index.html, tests/bulk-add-date-truth.spec.js (new),
        docs/DECISIONS.md, docs/FEATURES.md

objective:
  Let Bulk Add understand common structured pantry input without special syntax, landing it in the
  SAME `expiryDate` / `dateMode` fields TASK-050 established. No second expiry model, no NLP layer,
  no migration of existing records.

notes:
  TASK-050 fixed the quick-add path; Bulk Add kept its older text parser, so the identical Kitchen
  Truth failure survived at the other entry point. `confirmBulkAdd()` stored the whole typed string
  as `name`, `inferCategory()` loose-matched "eggs" → Protein, and `categoryShelfLife('Protein')`
  supplied **3 days** from today. The Aug 8 the user typed was never read.

  Characterisation (driven through the real `confirmBulkAdd()` in a browser) surfaced two things the
  brief did not name:
    - `eggs, 12, pcs, aug 8 2026` parsed name/qty/unit correctly and then **discarded the fourth
      comma field entirely**, with no warning. The date vanished silently.
    - `exp:2026-02-31` passed the old `!isNaN(new Date(...))` check and stored a date the D-066
      renderer showed as **"Expires Mar 3"**. `new Date()` rolls over rather than erroring, so shape
      validation is not date validation.
    - Bulk Add had **no parser test coverage at all**; every pre-existing spec matching "bulk" tests
      bulk *cleanup* (`removeAllExpired`), an unrelated feature.

acceptance:
  - [x] `eggs 12 pcs aug 8 2026` → name `eggs`, quantity 12, unit `pcs`, expiryDate `2026-08-08`
  - [x] `eggs, 12, pcs aug 8 2026` and `eggs, 12, pcs, aug 8 2026` both work
  - [x] Full month form `august 8 2026` works; so do `8 aug 2026`, `2026-08-08`, `Aug 8th, 2026`
  - [x] Existing `exp:YYYY-MM-DD` still works and still beats the shared field
  - [x] Trailing natural date beats the shared field; shared field still applies with no line date
  - [x] No date anywhere → still bought-date + shelf-life mode
  - [x] Invalid dates (`exp:2026-02-31`, `feb 31 2026`, `blah 8 2026`) rejected, never rolled over
  - [x] Ambiguous slash dates refused and reported, text left untouched
  - [x] `7 Up`, `Heinz 57 Sauce`, `Formula 1 Protein`, `Vitamin B12`, `12 Grain Bread`,
        `Omega 3 6 9`, `Vitamin 2000`, `Sauce 12 2026` all intact, quantity `null`
  - [x] One submission can mix natural / `exp:` / shared / no date
  - [x] Structured fields survive save + reload
  - [x] Renders through the unchanged D-066 model: absolute date + relative badge
  - [x] Existing free-text records are NOT migrated or re-parsed

constraints:
  - No broad NLP; only a trailing month-word (or full ISO) date with a four-digit year
  - No slash-date support — ambiguous by construction
  - Reuse the existing quantity/unit parser; do not build a parallel one
  - No second expiry model; no new top-level `AppState` key
  - Do not change `pantryDaysLeft()`, `pantryExpiryInfo()`, the D-066 renderer, freshness
    boundaries, Kitchen Truth, grocery → pantry, tombstones, `saveData()`, Firestore merge,
    notifications or recommendation ranking
  - Do not modify `wave1-portion-truth`
  - Do not absorb the automation-generated STATUS.md / CODEX_READY.md / DIGEST.md edits

verification:
  - [x] `tests/bulk-add-date-truth.spec.js` — 21 passed (first parser coverage this feature has had)
  - [x] focused bulk-add + inventory-expiry + kitchen-truth + food-attention — 89 passed
  - [x] `npm run test:local` — 265 passed (was 244)
  - [x] `npm run test:prod` — post-merge, against the deployed site
  - [x] `tools/Verify-Decisions.ps1` — all 16 pointers hold (4 new, added by D-067)
  - [x] Mutation-checked: 14 of 21 fail against unmodified `main`; the 7 that pass are the
        backward-compatibility guards, which are supposed to hold on both sides
  - [x] Red-zone grep over the diff returns no sync/storage/auth/freshness identifier touched;
        `style.css`, `sw.js` and `manifest.json` are byte-unchanged

merge gate:
  D-032 **`done`** — approved and reversible. Input parsing plus modal copy in `app.js` and
  `index.html` only. No red-zone surface, no persisted-shape change (the fields already existed),
  and no migration, so a revert restores prior behaviour exactly.

landed:
  Merged `--no-ff` at `d2abf03` on the operator's explicit approval of `281c0b4`.

open items (recorded, deliberately NOT fixed):
  - Warnings keep the Bulk Add modal open even when some items were added successfully; correcting
    the offending line and resubmitting then hits "already in pantry — skipped". Pre-existing
    behaviour for ALL warnings, not introduced here, but now easier to reach.
  - Slash dates (`8/8/2026`) remain intentionally unsupported and only produce a warning.
  - No year sanity range: `aug 8 1801` is a real calendar date and is accepted, rendering as
    expired ~82,000 days ago. Garbage-in, honestly displayed.
  - Historical free-text pantry names are not migrated or back-parsed.
  - A product whose name genuinely ends in a month and a year (`Special Edition May 5 2026`, typed
    with no quantity) is read as name + expiry. Adding a quantity moves the date out of trailing
    position and the name survives whole.
  - `wave1-portion-truth` remains parked at `88b5598`, untouched.

---

<!-- ═══════════════════════════════════════════════════════
     Bulk Add partial-retry · TASK-052
     ═══════════════════════════════════════════════════════ -->

### TASK-052 · Bulk Add: finish what succeeded, keep only what the user can fix
status: done
owner: claude
source: direct operator brief (dogfooding — partial Bulk Add left every line in the textarea) — not BQ
depends-on: TASK-051 (starts after D-067 classifies each line; that parser is untouched)
files: app.js, style.css, tests/bulk-add-partial-retry.spec.js (new),
        tests/bulk-add-date-truth.spec.js (2 assertions updated), docs/DECISIONS.md, docs/FEATURES.md

objective:
  After a partial Bulk Add, successful lines are clearly finished and only unresolved lines remain
  for correction. Improve transparency and retry behaviour — do NOT make the batch transactional,
  and do not redesign Bulk Add.

notes:
  Characterising all eight cases through the real modal found what the brief's model could not
  accommodate: **two warning paths warned and then added the item anyway**, neither returning.
  `"Milk 2 L 8/8/2026"` was added as `name="Milk 2 L 8/8/2026"` with the shared expiry substituted;
  `"Eggs, 12, pcs exp:2026-02-31"` was added as `Eggs` with the shared expiry standing in for the
  rejected date. Both are meant to be corrected and resubmitted, but their records already existed —
  so a correction produced a junk record plus a clean second copy (Milk: different names, duplicate
  guard never fires) or a confusing bounce (Eggs).

  **A line cannot both be kept for correction and already be committed.** Bulk Add therefore changes
  from `warn + add anyway` to `actionable warning = hold the line back for correction`. Operator
  reviewed and explicitly approved this; the previous behaviour must not be restored.

acceptance:
  - [x] `added` lines are committed once and removed from the retry textarea
  - [x] `skipped` (already in pantry) lines are resolved and removed, but still reported
  - [x] `attention` lines are NOT committed and remain for correction
  - [x] Unresolved line text and order are preserved exactly
  - [x] Shared Storage and Expiry survive a partial submit and still apply on the retry
  - [x] Correcting the one remaining line adds only that item; nothing is reprocessed
  - [x] Summary reports added / already-in-pantry / needs-attention counts accurately
  - [x] All-valid still closes the modal and toasts as before
  - [x] All-actionable adds nothing and keeps every line
  - [x] All-duplicate adds nothing, says so honestly, and closes rather than trapping the user
  - [x] Classification is by explicit status, never by matching warning wording
  - [x] Save/reload shows each successful record exactly once; retry creates no duplicates
  - [x] D-067 parsing untouched: natural dates, `exp:`, precedence, slash refusal, numeric names
  - [x] 390px: summary readable, textarea editable, Add Items reachable, no horizontal overflow

constraints:
  - Do not restore warn-and-add for actionable rows
  - Do not defer persistence of valid lines — Bulk Add stays tolerant, not transactional
  - Do not change D-067 date parsing or expiry precedence
  - Do not change the duplicate policy itself, quantity merging, storage inference,
    `pantryDaysLeft()`, `pantryExpiryInfo()`, Kitchen Truth, grocery → pantry, tombstones,
    `saveData()`, Firestore merge, Food Attention or recommendations
  - No new top-level `AppState` state; no generic import framework
  - Do not modify `wave1-portion-truth`
  - Do not absorb the automation-generated STATUS.md / CODEX_READY.md / DIGEST.md edits

verification:
  - [x] `tests/bulk-add-partial-retry.spec.js` — 18 passed
  - [x] focused partial-retry + date-truth + inventory-expiry + kitchen-truth + food-attention — 107 passed
  - [x] `npm run test:local` — 283 passed (was 265)
  - [x] `npm run test:prod` — post-merge, after the prod smoke was updated to the new contract
  - [x] `tools/Verify-Decisions.ps1` — all 20 pointers hold (4 new, added by D-068)
  - [x] Mutation-checked by restoring "every submitted line stays": 7 of 18 fail, including the
        central retry case. The retry assertion had to be sharpened to the SUMMARY text — the
        notes panel is cleared when the modal closes, so asserting on notes could not detect it.
  - [x] Red-zone grep returns no sync/storage/auth/freshness/parser identifier touched;
        `index.html`, `sw.js`, `manifest.json` byte-unchanged

merge gate:
  D-032 **`done`** — approved and reversible. Control flow and feedback inside one function plus a
  small CSS block. No red-zone surface and no persisted-shape change; `results` is a local array.

landed:
  Merged `--no-ff` at `dcd69a1` on the operator's explicit approval of `73bee77`.

open items (recorded, deliberately NOT fixed):
  - Slash dates remain unsupported; no year sanity range.
  - Historical free-text pantry records are not migrated.
  - Skipped-line detail is transient: once the modal closes only the toast summary carries the
    count, and the per-line notes are cleared.
  - A typo'd but otherwise valid name is classified `added` and drops out of the textarea. Correct —
    it is in inventory, and the Inventory card is where it gets edited. Bulk Add is an input surface,
    not an editor.
  - `wave1-portion-truth` remains parked at `88b5598`, untouched.

---

### TASK-057 · Collection-aware deletion tombstones: a recipe delete stops destroying the hack, pantry item and ingredient that share its id
status: done
owner: codex
source: docs/DECISIONS.md **D-071** (open, red zone) — direct operator brief, 2026-08-26. Not a BQ item.
depends-on: none. Phase 1 characterization is COMPLETE and is reproduced in full below — Codex
       needs no other source and must not re-derive it.
priority: P0 (deterministic, reproducible user-data loss)

branch: **`d-071-tombstone-namespace`** — already created off `main @ 98cf393`, currently zero
       commits. Commit onto that existing branch. This overrides AGENTS.md § Git Workflow's
       `task-<id>` convention by explicit operator instruction (Decision Priority #1). Do NOT
       create `task-057`, do NOT rebase, do NOT push, do NOT merge to `main`.

canonical base: `main @ 98cf393`

files: app.js,
       tests/tombstone-namespace.spec.js (new),
       tests/flavor-library.spec.js,
       and, only where they assert the flat tombstone shape and would otherwise break:
       tests/cook-depletion-tombstones.spec.js, tests/kitchen-truth.spec.js,
       tests/starter-pack.spec.js, tests/what-should-we-eat.spec.js
       — no `docs/`, no `planning/`, no `STATUS.md`/`REVIEW.md`/`PLAN.md`. See § documentation
       ownership below: documentation for this change is Claude/owner work, deliberately removed
       from this handoff because AGENTS.md § Ownership forbids Codex editing `docs/`.

objective:
       Give every deletion tombstone a collection identity, so a tombstone for id `5` can only
       ever remove the record it was actually written for. Today `AppState.deletions` is ONE flat
       `id -> deletedAtISO` map consulted against EVERY collection in `TOMBSTONE_KEYS`, so
       deleting recipe 5 deterministically also destroys cooking-hack 5, pantry item 5, custom
       ingredient 5, cooked meal 5 and user ingredient 5 — on this device and every synced device.
       Fix the identity. Change nothing else about the sync model.

characterization already done (treat as given — do NOT re-derive):
  Current shape is one flat map, `AppState.deletions = { [rawId]: deletedAtISO }`, shared by every
  collection in `var TOMBSTONE_KEYS = ['recipes', 'pantry', 'customIngredients', 'customHacks',
  'flavors', 'cookedMeals', 'userIngredients'];`

  Known live collision: seeded recipes use numeric ids `1..40`; seeded `customHacks` use numeric
  ids `1..14`. They overlap completely on `1..14`. Other collections also mint numeric or
  timestamp-shaped ids. D-070's Flavor Library dodged NEW collisions with the `flv-` prefix; it did
  nothing for the six pre-existing collections, and D-071 stays live for them.

  Everything that currently assumes a raw id is globally unique: `collectSyncedIds()` ·
  `snapshotIdBaseline()` · `recordLocalDeletions()` · `mergeDeletions()` · `applyTombstones()` ·
  `purgeOldTombstones()` · `saveToFirestore()`'s conflict-path payload filter ·
  `loadFromFirestore()`'s adopt-and-apply path · the sign-in local/cloud merge · the realtime
  listener's remote-tombstone adopt · `importData()`'s tombstone clear · `starterPackCandidates()` ·
  `flavorStarterCandidates()`.

  Explicit raw-id tombstone writers, every one of which must become collection-aware:
  `clearLocalStorage()` (Clear All Data — writes one tombstone per id across ALL `TOMBSTONE_KEYS`) ·
  `deleteSelectedPantryItems()` · `clearExpiredPantryItems()` · `unstockPurchasedGroceryItem()` ·
  `deductIngredientsForRecipe()` (cook depletion) · `removeAttentionItem(kind, id)` (its `kind`
  already distinguishes `'cooked'` from pantry — the collection is already in hand at the call
  site) · `removeAllExpired()`.

  Every other single-item deletion rides the generic vanish-diff in `recordLocalDeletions()`, which
  diffs `collectSyncedIds()` against `_idBaseline` — both of which flatten collection identity away
  today.

  **Migration is inherently lossy and the task must not pretend otherwise.** Once
  `deletions["5"] = ts` exists there is nothing persisted anywhere saying whether `5` meant a
  recipe, a hack, a pantry item, a custom ingredient, a cooked meal or a user ingredient.
  `_idBaseline` is in-memory only and cannot reconstruct history. A fully lossless automatic
  migration is impossible.

  Two inconsistencies found during characterization — do NOT reflexively "fix" either; see
  acceptance §F:
    1. `snapshotData()` includes `deletions`, but `restoreBackup()` never assigns
       `AppState.deletions` back from the backup. A restore keeps whatever tombstones are live now.
    2. `exportData()` omits `deletions` entirely, while `importData()` actively deletes existing
       tombstones for every imported id.

target architecture (pinned by Claude — not Codex's call):
  Collection-keyed tombstones. Collection isolation is the INVARIANT; the nested map is the
  required representation:

      AppState.deletions = {
        recipes:           { "5": "2026-06-01T00:00:00.000Z" },
        pantry:            { "5": "..." },
        customHacks:       { "5": "..." },
        customIngredients: { ... },
        cookedMeals:       { ... },
        userIngredients:   { ... },
        flavors:           { "flv-x": "..." }
      }

  A composite-key flat representation (`"recipes:5"`) is permitted ONLY if the nested shape has a
  concrete defect Codex can name — in that case record the comparison and the defect in
  `CHANGELOG.md`, and every criterion below still applies unchanged. Do not switch shapes on taste.
  Do NOT change any record's id to sidestep the migration. The ids are user data.

legacy policy — VALIDATE BEFORE IMPLEMENTING (this is a gate, see acceptance §E):
  Proposed policy, which Codex must confirm against the repository before relying on it:
  - A legacy flat tombstone key converts to a namespaced one ONLY when its collection identity can
    be inferred SAFELY — i.e. the id carries a prefix proven by repository inspection to be minted
    by exactly one collection and by no other.
  - Candidate prefixes observed during characterization, each to be re-proven by Codex:
    `flv-` → `flavors` · `cm_` → `cookedMeals` · `ui_` → `userIngredients` ·
    `buy_` / `ib_` / `staple_` → `pantry`. Prove each by inspecting every id-minting site in
    `app.js`, not by pattern-matching the name. If a prefix is minted by two collections it is NOT
    inferable and its keys are dropped.
  - Ambiguous keys (bare numerics, timestamps, anything without an exclusive prefix) must NOT keep
    applying globally across every collection. That is the bug.
  - **Ambiguous keys are DROPPED — not preserved, and not quarantined into a new persisted bucket.**
    What they carry is already unusable (it cannot be applied to any collection safely), and a
    `_legacy` bucket would add a persisted shape every round-trip path must then carry for no
    behavioural gain. Log the dropped count once at migration time via `console.warn`, so the loss
    is observable rather than silent.
  - The tradeoff goes into `CHANGELOG.md` in plain words, unsoftened:
    "Some ambiguous historical deletes may become capable of resurrection from stale remote data
    after this migration, because their original collection identity was already lost before the
    migration ran. That is preferable to continuing deterministic cross-collection data loss."
  - If the validation FAILS — prefixes not exclusive, or a case this policy cannot classify — set
    `status: blocked`, record exactly what broke, and stop. Do not invent a fallback rule.

acceptance:

  A · Reproduce first, on unmodified behaviour
  - [ ] Before touching `app.js`, land a reproduction of the cross-collection collision against the
        branch base (`main @ 98cf393`): one tombstone for raw id `5` removes the recipe, the hack,
        the pantry item, the custom ingredient, the cooked meal and the user ingredient sharing it.
  - [ ] The reproduction is a real test in `tests/tombstone-namespace.spec.js`, not a transcript.

  B · Collection-aware tombstones
  - [ ] `AppState.deletions` becomes collection-keyed per the pinned shape.
  - [ ] Tombstone access is centralized enough that a new raw-id write cannot easily reappear —
        conceptually `writeTombstone(collection, id, when)` / `readTombstone(collection, id)`, or
        equivalent helpers that fit the existing one-file, global-function, no-module style (D-001).
        Every writer goes through them.
  - [ ] `applyTombstones()` isolates strictly: a `recipes` tombstone for `5` removes recipe 5 and
        NOTHING in `pantry`, `customHacks`, `customIngredients`, `cookedMeals`, `userIngredients`
        or `flavors` sharing the id `5`.
  - [ ] Generic vanish-diff preserves collection identity end to end: `collectSyncedIds()`,
        `snapshotIdBaseline()` and `recordLocalDeletions()` all carry the collection, so a
        disappearance is tombstoned into its own collection only.
  - [ ] `mergeDeletions()` and `purgeOldTombstones()` operate per collection.
  - [ ] All seven explicit writers listed above are updated and pass their own collection;
        `removeAttentionItem()` uses the `kind` it already receives.
  - [ ] `clearLocalStorage()` still tombstones every id in every collection — each into its own
        namespace — and still writes the explicit EMPTY document instead of deleting the doc (R1 /
        SYNC_AUDIT F1 behaviour preserved exactly).
  - [ ] `starterPackCandidates()` and `flavorStarterCandidates()` consult only their own
        collection's tombstones: a deleted starter recipe is still not re-offered, and a deleted
        hack no longer suppresses a starter recipe.
  - [ ] At completion, grep every direct reference to `AppState.deletions` in `app.js` and account
        for EVERY hit in `CHANGELOG.md` — updated, routed through the new helpers, or deliberately
        unchanged with the reason. No unexplained survivors.

  C · Preserved semantics
  - [ ] LWW unchanged: an item newer than its tombstone survives; a tombstone newer than its item
        wins; an item with no `updatedAt` still loses to a tombstone.
  - [ ] `MASS_DELETE_GUARD` (5) still suppresses a suspected transient mass-vanish, and still does
        not interfere with the explicit writers.
  - [ ] The 180-day tombstone retention horizon still purges.
  - [ ] `AppState.cloudReady` write-guard untouched (Hard Rule: never write to Firestore before
        reading it — D-010).
  - [ ] `saveData()` semantics untouched (Hard Rule: persist through `saveData()`).
  - [ ] `patchMissingNutrition()` call sites untouched (Hard Rule / D-005).
  - [ ] The sync/conflict architecture is otherwise unchanged — the ONLY thing that changes is
        deletion identity.

  D · Compatibility across every persistence path
  - [ ] The normalizer accepts all three inputs without crashing: no `deletions` key at all; a
        legacy flat map; an already-namespaced map. Idempotent — running it twice changes nothing.
  - [ ] localStorage save → load round-trip.
  - [ ] Firestore `buildFirestorePayload()` → `loadFromFirestore()` round-trip.
  - [ ] Sign-in local/cloud union.
  - [ ] Concurrent-writer conflict merge (the `saveToFirestore()` retry path that calls
        `mergeDeletions(remote.deletions)` and re-filters the payload).
  - [ ] Realtime listener adopting a remote deletion.
  - [ ] `importData()`'s tombstone clear only clears the imported item's OWN collection.
  - [ ] Backup/restore behaves exactly as §F concludes — no silent change either way.
  - [ ] Do NOT invent export tombstone support. `exportData()` omits `deletions` today; change that
        only if §F concludes D-071 genuinely requires it, and say why.

  E · Legacy migration
  - [ ] The prefix-exclusivity validation is performed and its result recorded in `CHANGELOG.md`
        BEFORE the migration is written — including any prefix that failed.
  - [ ] Inferable legacy keys migrate into the right collection.
  - [ ] Ambiguous legacy keys are dropped, counted, and `console.warn`ed once.
  - [ ] An ambiguous legacy numeric tombstone can no longer delete unrelated live records in any
        collection.

  F · Investigate, decide, do NOT reflexively fix
  - [ ] Determine whether D-071 requires adapting `restoreBackup()` (which never restores
        `deletions`) to the new shape, or whether existing product semantics should stay unchanged.
        Record the determination and the reasoning in `CHANGELOG.md`.
  - [ ] Same for the `exportData()`-omits / `importData()`-manipulates asymmetry.
  - [ ] Neither is to be "fixed" as a bonus. If correcting either would materially expand product
        behaviour beyond deletion identity, STOP: leave it unchanged, report it separately in
        `CHANGELOG.md` as a recommendation for Claude/owner, and carry on with the rest.

  G · Tests (LOCAL suite)
  New `tests/tombstone-namespace.spec.js` proves at minimum:
  - [ ] the current recipe/hack collision reproduces on base behaviour (§A)
  - [ ] a recipe deletion does not remove the hack with the same id
  - [ ] a recipe deletion does not remove the pantry item with the same id
  - [ ] a pantry deletion does not remove the recipe with the same id
  - [ ] a hack deletion does not remove the recipe with the same id
  - [ ] a flavor deletion stays isolated
  - [ ] `cm_` (cookedMeals) and `ui_` (userIngredients) prefixed records stay safe
  - [ ] each explicit tombstone writer is collection-aware — one case per writer
  - [ ] the generic vanish-diff is collection-aware
  - [ ] `MASS_DELETE_GUARD` still works
  - [ ] a newer item still beats an older tombstone
  - [ ] a newer tombstone still beats an older item
  - [ ] the purge horizon still works
  - [ ] a legacy flat `deletions` payload loads without crashing
  - [ ] inferable legacy prefixes migrate to the correct collection
  - [ ] an ambiguous numeric legacy tombstone does not globally delete unrelated objects
  - [ ] localStorage round trip
  - [ ] Firestore payload/load round trip
  - [ ] sign-in union
  - [ ] concurrent/cloud conflict merge
  - [ ] realtime remote deletion
  Existing suites:
  - [ ] `tests/flavor-library.spec.js` green. NOTE: two of its tests currently assert the BUG as
        known behaviour and must be rewritten to assert isolation instead — `prefixed flavor ids
        survive a numeric tombstone that deletes a recipe, hack and pantry item` and `MUTATION: an
        unprefixed flavor id is destroyed by an unrelated numeric tombstone`. **Both test-name
        strings must survive verbatim**: `tools/Verify-Decisions.ps1` pins them via D-070/D-071
        `Verify:` pointers, and Codex cannot edit `docs/DECISIONS.md` to update those pointers.
        Change the bodies and the assertions; keep the titles. Same for the pinned `app.js`
        strings `var TOMBSTONE_KEYS =` and `'customHacks', 'flavors', 'cookedMeals'`.
  - [ ] `tests/kitchen-truth.spec.js` green
  - [ ] `tests/cook-depletion-tombstones.spec.js` green
  - [ ] the whole deterministic local suite (`npm test`) green
  - [ ] `tests/suite-classification.spec.js` green — the new spec is local-only and must not
        reference the deployed site
  - [ ] Mutation-check at least the collection-isolation invariant: collapse the namespaces back to
        one flat map and confirm the isolation tests fail with the exact collateral-damage
        signature. Record the mutation and its result.
  - [ ] The four `production-smoke-*` specs that reference `deletions` are AUDITED and the result
        reported: leave them unchanged unless they assert the flat shape and would break. If one
        must change, change it and state plainly in `CHANGELOG.md` that it cannot pass until this
        work is deployed and was therefore not run.

constraints:
  - Product code + tests ONLY. Do NOT edit `docs/`, `planning/`, `PLAN.md`, `REVIEW.md`,
    `STATUS.md`, `CLAUDE.md`, or any `TASKS.md` field other than this task's `status`
    (AGENTS.md § Ownership).
  - Do NOT change any record's id to avoid the migration.
  - Do NOT introduce a second deletion mechanism alongside the new one.
  - Do NOT change `MASS_DELETE_GUARD`, the 180-day horizon, `cloudReady`, `saveData()` semantics,
    the Firestore read-before-write guard, auth, or `sw.js`.
  - Do NOT add a framework, build step or module system (D-001). One file, global functions.
  - Do NOT touch Playwright retries or timeouts. The `tests/inventory-quantity-truth.spec.js`
    `waitForRestored()` CI timeout seen after D-070 landed is NOT part of this task and must not be
    absorbed into it — unless D-071's own change demonstrably causes it, in which case say so
    explicitly rather than silently patching the harness.
  - Do NOT touch the `wave1-portion-truth` branch. It stays parked at `88b5598`.
  - Do NOT modify `planning/CODEX_READY.md` or `planning/DIGEST.md`. Both carry uncommitted
    operator edits on `main` and must be preserved byte-for-byte.
  - Do NOT push, do NOT merge to `main`, do NOT rebase the branch.

sync/deletion safety (the reason this is D-032 RED ZONE):
  This changes the tombstone WIRE FORMAT and every path that reads or writes it — the Firestore
  payload, the localStorage record, the sign-in union, the concurrent-conflict merge, the realtime
  adopt, and the import clear — and it carries an admitted lossy migration. That is squarely the
  surface CLAUDE.md's risk-gated merge policy names red zone: the tombstone-merge-deletion
  machinery, `saveData()`, the `cloudReady` write-guard, storage and sync. A broken UI change is
  reverted in a minute; lost user data cannot be reverted at all. Hard Rule 10 applies: **never
  chained**, solo execution only, regardless of any group header.

verification steps:
  - [ ] `npx playwright test tests/tombstone-namespace.spec.js` — all pass, count recorded
  - [ ] `npx playwright test tests/flavor-library.spec.js` — all pass
  - [ ] `npx playwright test tests/kitchen-truth.spec.js tests/cook-depletion-tombstones.spec.js tests/starter-pack.spec.js tests/what-should-we-eat.spec.js` — all pass
  - [ ] `npm test` (local project) — full result recorded in `TEST_REPORT.md`, pass AND fail
  - [ ] mutation check performed and recorded (§G)
  - [ ] full `AppState.deletions` grep accounted for in `CHANGELOG.md` (§B)
  - [ ] `SELF_REVIEW.md` code-health checklist passes; `QA.md` AI-verifiable checks pass
  - [ ] `git diff 98cf393 --stat` shows ONLY `app.js` and files under `tests/` — no `docs/`, no
        `planning/`, no `style.css`, no `index.html`, no `sw.js`, no `manifest.json`
  - [ ] `planning/CODEX_READY.md` and `planning/DIGEST.md` remain the only modified files in the
        working tree, unchanged in content
  - [ ] `status: review` set in `TASKS.md`; `CHANGELOG.md` and `TEST_REPORT.md` appended

merge gate:
  D-032 **RED ZONE → `approved` (HELD)**. Deletion/tombstone machinery, a wire-format change and a
  lossy migration. Codex hands off at `status: review` and stops. Claude reviews and may recommend
  `approved` at most — **never `done`, never auto-merge, never push**. The owner reads the branch
  and merges by hand, or does not. Nothing here ships on an agent's judgement.

review outcome (Claude, independent review, 2026-08-26):
  **PASS** — no P0, P1 or P2 findings remaining. Implementation candidate `1f443ac`; repair
  `f73ce3c`. The first review pass did NOT pass: it found that namespacing had also split
  `MASS_DELETE_GUARD` per collection, letting small collections take phantom tombstones during a
  transient-empty load race, plus a signed-out `loadFromLocalStorage()` side effect outside scope.
  Both were repaired in `f73ce3c` and re-reviewed clean, with production-code mutation proofs for
  namespace isolation and the aggregate guard. Full verdict in `REVIEW.md`.

landed:
  Owner-authorized under D-032 (authorization recorded on `main` in `6e28903` before the merge).
  Merged `--no-ff` at `bd89d5d`, parents `6e28903` + `f73ce3c`; `1f443ac` and `f73ce3c` landed
  unrebased, unsquashed and unamended. Pushed to `origin/main`.
  Local on merged main: `npm test` / `npm run test:local` 404/404, focused deletion/sync specs
  154/154, suite-classification green, `Verify-Decisions.ps1` 41/41, `git diff --check` clean.
  First push-triggered CI recorded as it happened and NOT re-run: run `33000618114` attempt 1
  failed the local gate with three pre-existing `waitForRestored()` timeouts (D-065 class;
  `bulk-add-partial-retry:416` had already failed on `main` at run `32899800754` before D-071
  existed), so the production gate was skipped. Pages deployed the SHA in run `33000615788`; all
  five served assets match landed `main`. Production smoke run separately against the deployed
  build: 137 passed / 4 skipped / 0 failed, plus 26/26 on a serial re-run of two specs that
  stalled under parallel load, plus ten live D-071 isolation/guard/migration/LWW proofs.
  D-071 closed as landed in `docs/DECISIONS.md`; `docs/DATA_MODEL.md`, `docs/ARCHITECTURE.md`,
  `planning/ROADMAP.md`, `planning/DONE.md` and `STATUS.md` updated.

open items (recorded, deliberately NOT fixed):
  - **More than `MASS_DELETE_GUARD` genuine vanish-diff deletions can still be suppressed
    indefinitely.** `_idBaseline` is left unchanged on a trip, so the guard re-trips on the same
    set every save. Predates D-071 and was not introduced by it. Now in ROADMAP Known Issues and
    D-071 § Residual limitation; needs its own decision.
  - `restoreBackup()` still does not restore `deletions`; `exportData()` still omits them. Both
    investigated under §F and deliberately left — fixing either expands product behaviour beyond
    deletion identity.
  - Old clients preserve but do not honor nested tombstones until they update.
  - The ten live D-071 proofs run against the deployed build are not pinned as a committed
    production-smoke spec.
  - `wave1-portion-truth` remains parked at `88b5598`, untouched.

documentation ownership:
  Deliberately excluded from this handoff. AGENTS.md § Ownership says Codex never edits `docs/`, so
  no documentation criterion appears above. After the held implementation returns and is reviewed,
  Claude/owner writes `REVIEW.md`, updates `STATUS.md`, closes out `docs/DECISIONS.md` D-071 (plus
  any new record the implementation warrants), refreshes the deletion-shape section of
  `docs/DATA_MODEL.md` and the sync section of `docs/ARCHITECTURE.md`, updates
  `planning/ROADMAP.md` Known Issues, and appends `planning/DONE.md`. Codex's evidence goes only in
  `CHANGELOG.md` and `TEST_REPORT.md`, which it owns.

---

### TASK-056 · Reload-state harness audit: every persisted-state reload waits on its state
status: done
source: first push-triggered CI failure after TASK-055 landed (operator, 2026-08-25)
depends-on: TASK-055 (`waitForRestored`), TASK-049 (D-065, `waitForAppReady`)
files: tests/bulk-add-date-truth.spec.js, tests/bulk-add-partial-retry.spec.js,
       tests/inventory-quantity-truth.spec.js, tests/inventory-expiry-display.spec.js,
       tests/food-attention-notifications.spec.js, tests/ready-food-portions.spec.js,
       tests/recipe-edit-preservation.spec.js, tests/seed-isolation.spec.js,
       tests/starter-pack.spec.js, tests/cook-method-discovery.spec.js,
       docs/DECISIONS.md
objective: finish the audit TASK-055 started — classify every local `page.reload()` site and
       migrate the ones whose assertions depend on restored state. Test/harness only; no
       product behaviour, no retries, no general timeout cleanup.
acceptance:
  - [x] Census recounted from source rather than trusting the prior list: **16 reload sites
        across 13 local specs**, not the eleven across ten TASK-055 reported. Three were
        already fixed; two more already carried correct inline restore-waits.
  - [x] Every site classified BEFORE any edit — A (persisted-state) 14, B (boot-only) 1,
        C (harness defect) 1 (same site as B), D (absence claim) 1.
  - [x] **11 sites migrated** to `waitForRestored()`; 14 of 16 now use it. **Zero** reload
        sites read persisted state after a bare `waitForAppReady()`.
  - [x] `waitForAppReady()` unchanged — `git diff` on `tests/app-ready.js` is empty. No
        second helper forked.
  - [x] Predicate discipline: wait on the record's IDENTITY, let assertions own its fields
        (a row restores atomically out of one `JSON.parse`, so a real persistence bug stays
        a readable diff instead of a timeout). Two deliberate exceptions where identity
        cannot distinguish restored from re-seeded — `seed-isolation`'s edited recipes
        (a fresh seed also has ids 27 and 5) and `starter-pack`'s saved id set (a fresh
        seed also yields 40 ids).
  - [x] Class B retained: `cook-method-discovery`'s reload asserts `recipeQuickFilter === ''`,
        a module-scoped view variable that a reload clears regardless. Not converted.
  - [x] Class C fixed: that same spec was the ONLY one of thirteen with no bootstrap
        sentinel, so `localStorage.clear()` ran on every navigation including reload. Not a
        false positive today — the assertion holds either way — but it primed the file.
        Sentinel added to match all twelve siblings.
  - [x] Class D retained: `seed-isolation:239` asserts an ABSENCE (the empty list must not
        be re-seeded); no predicate can prove a thing that must not happen has finished not
        happening, and inventing a completion signal would be a product change. Left with
        its 1500ms wait and its risk recorded.
  - [x] Reproduced at the exact failing site: A/B against the same 20x-throttled page, ten
        runs — bare `waitForAppReady()` failed **4/10** reading `[]` (the CI symptom
        exactly), `waitForRestored()` **0/10**. Abort-Firebase control 0/10 both, so the
        class is reproduced and the runner condition stays inferred.
  - [x] Negative-proofed in one sweep: sabotaging every restored collection makes all
        **11** migrated waits time out naming their missing state, across every predicate
        shape used (pantry-by-name, pantry-by-id, recipe-by-id, cookedMeal-by-id, alert
        ledger, edit-witness, id-set).
  - [x] **No assertion added, removed or altered** — verified by grep for `expect(` over the
        whole diff. Two `waitForTimeout(300)` removed, both trailing settles inside the
        inline restore-waits folded onto the shared helper; none added; no unrelated
        interaction wait touched.
  - [x] Retries still absent (`playwright.config.js` has no `retries` key).
  - [x] Focused x10 on all ten touched specs; the previously failing test x20; 13 reload
        specs together at `--workers=2` x2 (254 each); `npm run test:local` and `npm test`
        335/335; suite-classification 6/6; `Verify-Decisions.ps1` 30/30.
  - [x] Product source byte-unchanged: `git diff 8b13ddf -- app.js index.html style.css
        sw.js manifest.json` is empty.
constraints: test/harness only; no product code; no retries; no general timeout cleanup;
       `wave1-portion-truth` untouched.

merge gate:
  D-032 **`done`** — reversible and outside the product entirely: eleven files, all tests or
  docs. Operator directed the landing explicitly.

landed:
  Merged `--no-ff` at `92dbdea` (parents `8b13ddf` + `ac64da8`), commit `ac64da8` unchanged —
  not rebased, squashed or amended. Final main: see STATUS/DONE for the documentation SHA.
  First push-triggered CI result recorded in REVIEW/STATUS exactly as it happened.

open items (recorded, deliberately NOT fixed):
  - **`seed-isolation:239` (Class D)** keeps a fixed 1500ms. Its claim is an absence, so no
    predicate can wait for it; closing it needs a product completion signal that does not
    exist. **The one remaining special-case risk in the reload surface.**
  - The specific runner condition that opened the >150ms gap remains **inferred** — the
    reproduction needs the async-init path and the specs abort Firebase.
  - Short 200–600ms interaction/animation waits untouched — none implicated.
  - `loadFromLocalStorage()` swallows exceptions and continues with default state. Product
    code; not touched.
  - `wave1-portion-truth` remains parked at `88b5598`, untouched.

---

### TASK-055 · Test gate determinism: a painted app is not a restored one
status: done
source: CI flakes on `56d8da7` (operator, 2026-08-25)
depends-on: TASK-049 (D-065, `waitForAppReady`)
files: tests/app-ready.js, tests/kitchen-truth.spec.js, tests/low-effort-metadata.spec.js,
       tests/cook-depletion-tombstones.spec.js, docs/DECISIONS.md
objective: make the deterministic local branch gate trustworthy by removing the timing
       assumption behind three observed GitHub Actions flakes. Test/harness only — no
       product behaviour, no Playwright retries.
acceptance:
  - [x] Each of the three flakes characterised from the real CI logs before any edit:
        `kitchen-truth:737` (`pantryHas: false`), `low-effort-metadata:232` (recipe
        `undefined`), `cook-depletion-tombstones:349` (`pantryIds: []`).
  - [x] One root cause identified for all three, not three: `initApp()` ends with
        `showTab('dashboard')` → `renderDashboard()` unconditionally, so the dashboard can
        paint — and `waitForAppReady()`'s condition go true — against a still-default
        `AppState` when restore happens later in the async `onAuthStateChanged` callback.
        Measured: readiness 346ms, saved pantry 406ms. Only the helper's trailing
        `waitForTimeout(150)` covered the gap — elapsed time standing in for a state check.
  - [x] Failure class REPRODUCED, not assumed: under 20× CPU throttling with 8-way
        parallelism the pantry read back empty after reload — the exact CI symptom.
  - [x] A/B on the same throttled page, 10 runs: old pattern **2/10 failed**, waiting on
        the state itself **0/10**.
  - [x] `waitForRestored(page, predicate)` added to `tests/app-ready.js`; it CALLS
        `waitForAppReady()` then waits for the caller's narrowest condition. One helper
        family, not two competing ones.
  - [x] `waitForAppReady()` itself unchanged — "booted and painted" is still correct for
        the ~300 tests that need only that, and narrowing it globally would break the specs
        that deliberately boot an empty or seeded document.
  - [x] Three call sites converted to the state each test is actually about: Chicken Breast
        pantry record + checked grocery row; recipe `ip-1`; pantry non-empty + all six
        tombstones.
  - [x] No assertion changed or weakened. The spec diff is three `require` lines and three
        `waitForAppReady` → `waitForRestored` replacements.
  - [x] Reload/bootstrap audit: all three `addInitScript` blocks correctly guard with a
        bootstrap key, so `page.reload()` does not reseed. No test was green for the wrong
        reason.
  - [x] Negative proof ×3: sabotaging the restored state makes each new wait time out
        naming that state.
  - [x] Repeat runs after the fix: kitchen-truth 270/270, low-effort-metadata 50/50,
        cook-depletion-tombstones 90/90; the three together at CI's 2-worker config
        123/123; `npm run test:local` and `npm test` 335/335; suite-classification 6/6;
        `Verify-Decisions.ps1` 30/30.
  - [x] Retries NOT added and not recommended. `playwright.config.js` has no `retries` key
        (Playwright default 0), and a retry would have printed green while the tests kept
        asserting against pre-restore state.
  - [x] Product source byte-unchanged: `git diff 56d8da7 -- app.js index.html style.css
        sw.js manifest.json` is empty.
constraints: test/harness infrastructure only; no product code; no repo-wide reload
       migration; `wave1-portion-truth` untouched.

merge gate:
  D-032 **`done`** — approved and reversible, and outside the product entirely: five files,
  all tests or docs. Operator directed the landing explicitly.

landed:
  Merged `--no-ff` at `1cee2d9` (parents `56d8da7` + `4f1b9d9`), commit `4f1b9d9`
  unchanged — not rebased, squashed or amended. Final main: see STATUS/DONE for the
  documentation commit SHA.

  **First push-triggered CI run failed — and the failure is the predicted evidence, not a
  regression.** Run `32899800754` (attempt 1, no retries) went red on
  `bulk-add-partial-retry.spec.js:426` with `AppState.pantry` reading back `[]` after
  reload — the identical signature, in one of the ELEVEN reload sites this task
  deliberately did not migrate. All three fixed specs passed. The production gate was
  skipped because the local gate runs first and failed, which is D-065's intended ordering.
  Recorded rather than re-run for green, per operator instruction.

open items (recorded, deliberately NOT fixed — these are the follow-up audit):
  - **Eleven `page.reload()` sites across ten specs still use bare `waitForAppReady()`**
    and carry the same latent exposure: `bulk-add-date-truth` ×2,
    `inventory-quantity-truth` ×2, `seed-isolation` ×2, `bulk-add-partial-retry`,
    `cook-method-discovery`, `food-attention-notifications`, `inventory-expiry-display`,
    `ready-food-portions`, `recipe-edit-preservation`, `starter-pack`.
    `bulk-add-partial-retry` has now been OBSERVED failing, which promotes this from
    theory to evidence. Its own task.
  - The exact condition that opened the gap past 150ms on the runner remains **inferred**:
    the reproduction needed the async-init path, and the specs abort Firebase, where
    `initApp()` is synchronous and readiness genuinely implies restore.
  - Short 200–400ms interaction waits (kitchen-truth ×8, cook-depletion ×2) untouched —
    none implicated, and D-065 kept them on purpose.
  - `loadFromLocalStorage()` swallows exceptions and lets init continue with default
    state. Product code; not touched.
  - `wave1-portion-truth` remains parked at `88b5598`, untouched.

---

### TASK-054 · Bulk Add short years: `Aug 8 26`, bounded and never guessed
status: done
source: dogfooding (operator, 2026-08-25) — follow-up to TASK-051
depends-on: TASK-051 (D-067 parser), TASK-052 (D-068 retry), TASK-053 (D-069 merge)
files: app.js, index.html, docs/DECISIONS.md, docs/FEATURES.md,
       tests/bulk-add-date-truth.spec.js, tests/bulk-add-partial-retry.spec.js,
       tests/inventory-quantity-truth.spec.js,
       tests/production-smoke-bulk-add-dates.spec.js,
       tests/production-smoke-bulk-add-partial-retry.spec.js,
       tests/production-smoke-inventory-quantity-truth.spec.js
objective: let a trailing month-word date use a two-digit year, without letting two-digit
       numbers anywhere else in an item name start being read as years, and without
       putting a plausibility check above `exp:` in the D-067 precedence ladder.
acceptance:
  - [x] `Eggs 12 pcs Aug 8 26`, `August 8 26`, `8 Aug 26` and `Eggs, 12, pcs, Aug 8 26`
        all produce Eggs / 12 / pcs / `2026-08-08` / `dateMode: expiry` — characterised on
        `main @ 6692e2a` first, where the no-comma forms stored the whole line as the name
        and took a 3-day Protein guess, and the comma form dropped the date silently.
  - [x] Short years expand deterministically (00-99 → 2000-2099, never 19xx) and are then
        accepted only inside `[currentYear - 1, currentYear + 10]` inclusive.
  - [x] The window is clock-relative, proven from ONE input across two pinned clocks:
        `Aug 8 26` parses in 2026 and is refused in 2030.
  - [x] Four-digit years are NOT windowed — `May 5 2012`, `May 5 1999`, `May 5 2099` and
        ISO `2012-05-05` all store as typed. No general expiry-age restriction added.
  - [x] An implausible short year is D-068 `attention`: not persisted, exact original line
        kept, modal open, guidance to use a four-digit year. Never buried in the name.
  - [x] A valid `exp:` outranks it (D-067 ladder intact): line accepted, short year stays
        in the name because it was never read as a date, `exp:` supplies the expiry.
        Shared expiry and shelf-life inference do NOT rescue. Invalid `exp:` does not either.
  - [x] A PLAUSIBLE trailing date plus `exp:` is unchanged: date stripped, `exp:` wins.
  - [x] Calendar validity is judged BEFORE the year, so `Feb 31 26` / `31 Feb 26` /
        `Feb 29 26` stay "not a date at all" and nothing rolls over into March. The
        `exp:2026-02-31` guard from D-067 is untouched.
  - [x] Slash dates still refused at every year width, `exp:` present or not (carried
        forward deliberately — see open items).
  - [x] Numeric-name safeguards intact: `7 Up`, `Heinz 57 Sauce`, `Formula 1 Protein`,
        `Vitamin B12`, `12 Grain Bread`, `Omega 3 6 9`, `Vitamin 2000`, `Sauce 12 2026`,
        `Blend 2026`, plus new adversarial two-digit cases `Formula 26`, `Protein 8 26`,
        `Sauce Aug 26`, `Vitamin May 26`, `Eggs 8 26`, `Bar 99`.
  - [x] D-068 retry unchanged: resolved short-year lines leave the textarea, actionable
        ones stay byte-for-byte, correction adds exactly one record, no reprocessing.
  - [x] D-069 unchanged: short and four-digit lines produce byte-identical records and
        identical verdicts; safe top-up, explicit-expiry separation, unit incompatibility
        and unknown-quantity all hold; a rejected line never reaches the merge path.
  - [x] Clock-controlled tests (`page.clock.setFixedTime`) wherever a literal expansion is
        asserted, so no case rots as the calendar advances; one case derives the bounds
        from the app's own clock and states the rule instead of a literal.
  - [x] Mutation-checked NINE ways, every one caught: four-digit-only (12 fail); window
        removed (3); `SHORT_YEAR_BACK` 1→0 and 1→2 (3 each); `SHORT_YEAR_AHEAD` 10→9 and
        10→11 (3 each); rejected year buried in the name (7); `exp:` rescue removed (4);
        rescue extended to the shared field (1); rescued line's name stripped (4).
  - [x] Local suite 306→335. Production suite 137 passed / 4 skipped.
  - [x] Red-zone grep over the whole branch diff returns ZERO lines touching `saveData`,
        `saveToFirestore`, `cloudReady`, tombstones, `MASS_DELETE_GUARD`,
        `recordLocalDeletions`, `buildFirestorePayload`, `applyPurchaseToStock`,
        `canMergePurchase*`, `findMergeableStock`, `pantryDaysLeft`, `pantryExpiryInfo`,
        `FRESHNESS_WARN_DAYS`, `renderPantry`, `:root`, `serviceWorker` or auth.
        `style.css`, `sw.js` and `manifest.json` byte-unchanged; `index.html` is one
        sentence of Bulk Add help copy.
constraints: extend `parseTrailingDate()` — no second parser, no NLP layer, no slash-date
       support, no new expiry model, no new persisted state, `wave1-portion-truth` untouched.

merge gate:
  D-032 **`done`** — approved and reversible. Text parsing plus one branch of Bulk Add
  control flow. No red-zone surface and no persisted-shape change. Operator directed the
  landing explicitly after a four-round review.

landed:
  Merged `--no-ff` at `7ce77cc` (parents `6692e2a` + `f2aaca8`), commits `b594e74`,
  `c649e81`, `3aceda5` and `f2aaca8` unchanged — not rebased, squashed or amended.
  Production smoke follow-up at `88d6357`, written only after Pages served `7ce77cc`.
  Final main: `88d6357`. Pages deployed; served `app.js`/`index.html`/`style.css` verified
  SHA-256-identical to final main, and the bundle confirmed to contain `expandYear`,
  `shortYearPlausible`, `trailingDateVerdict`, the `{ shortYear }` verdict and the updated
  help copy.

open items (recorded, deliberately NOT fixed):
  - **Slash date + `exp:` stays `attention`.** `Milk 1 L 8/8/26 exp:2026-08-08` is still
    held back, so `exp:` is not the top of the ladder there. Different in kind: `8/8/26`
    cannot be read at all (day-first and month-first equally defensible), whereas
    `May 5 12` reads fine and is merely implausible. Operator carried it forward
    explicitly; revisit only if real usage shows a need.
  - **`Trail Mix May 5 26`** is read as `Trail Mix` + expiry — the D-067 trailing-date
    tradeoff, now narrowed to plausible years. Same escape: put a quantity/unit after the
    name and the date leaves trailing position.
  - Historical pantry names are never re-parsed. New submissions only.
  - Input-path consolidation (quick-add vs Bulk Add grammars) remains separate work.
  - Two-tap pantry-card collapse, unknown-quantity paired rows: carried from TASK-053.
  - `wave1-portion-truth` remains parked at `88b5598`, untouched.

---

### TASK-053 · Inventory Quantity Truth: a purchase tops up stock when the sum is honest
status: done
source: dogfooding (operator, 2026-08-25)
depends-on: TASK-052 (D-068 partial retry)
files: app.js, docs/DECISIONS.md, docs/FEATURES.md, docs/ARCHITECTURE.md,
       tests/inventory-quantity-truth.spec.js, tests/bulk-add-partial-retry.spec.js,
       tests/production-smoke-inventory-quantity-truth.spec.js,
       tests/production-smoke-bulk-add-partial-retry.spec.js, playwright.config.js
acceptance:
  - [x] Characterise the quantity-edit complaint BEFORE coding. Result: the pantry card's own
        editor (`updatePantryQty`) is correct — driven through typed/Tab/Enter/row-tap/tab-switch,
        touch and keyboard, float / `buy_` / `ib_` / `staple_` ids, string / null / zero
        quantities, duplicate names, a 20-item scrolled list, 390px and 1280px, locally AND
        against the deployed site. It persisted every time. NOT the bug.
  - [x] Real root cause found: `confirmAddIngredientToPantry()` (Price Book "Add to pantry")
        deleted EVERY same-name record and pushed a rebuilt one — dropping the id, `expiryDate`,
        `dateMode`, `staple`, `stockLevel`, resetting `purchaseDate` to today and recomputing
        `shelfLifeDays` from a blank category (20 → 3). Now edits in place and stamps.
  - [x] Bulk Add no longer discards a duplicate line's purchase. Three-way: merge when the sum is
        honest, `skipped` when the line has no quantity, own record when merging would lie.
  - [x] Safe boundary REUSES `canMergePurchase()`; `canMergePurchaseInto()` only adds the three
        facts the incoming purchase knows (its own printed expiry, unit, explicit storage).
        No second merge policy.
  - [x] Explicit expiry: Eggs 6 pcs/Aug 28 + "Eggs 12 pcs Sep 10 2026" stays two records. No
        18-piece row under either date.
  - [x] Derived expiry: `applyPurchaseToStock()` never rewrites `purchaseDate` (D-057 preserved);
        `pantryDaysLeft` asserted identical before and after a merge.
  - [x] Units added, never converted — no second conversion table. 500 g + 1 kg stays two records.
        Same gate fixes the latent 501 g bug in grocery check-off.
  - [x] Unknown quantities never fabricate a total, in either direction.
  - [x] D-068 partial retry intact: a merged line is resolved and leaves the retry textarea;
        `attention` lines stay; re-pressing Add cannot double-merge.
  - [x] Mobile 390px: editor usable, feedback visible, no horizontal overflow, no app errors.
  - [x] Mutation checks both confirmed — reverting the Price Book fix fails exactly the
        field-preservation test; restoring the duplicate-skip fails 12 merge tests.
  - [x] Red-zone grep over the whole branch diff returns ZERO lines touching `cloudReady`,
        tombstones/`AppState.deletions`, `saveToFirestore`, `runTransaction`,
        `mergeCloudConflict`, `unionById`, `recordLocalDeletions`, `MASS_DELETE_GUARD`,
        `saveData` semantics, auth or `serviceWorker`. No new `AppState` collection; Firestore
        payload keys asserted unchanged.
constraints: no lot/FIFO architecture, no unit-conversion table, no new top-level AppState key,
       `wave1-portion-truth` untouched.

merge gate:
  D-032 **`done`** — approved and reversible. Pantry-record field logic and Bulk Add control flow.
  No red-zone surface and no persisted-shape change. Operator directed the landing explicitly.

landed:
  Merged `--no-ff` at `0fe2a63` (parents `0922ab7` + `4b0d761`), commits `bf4ad68` and `4b0d761`
  unchanged — not rebased, squashed or amended. Production smoke follow-up at `006f779`.
  Final main: `006f779`. CI green; Pages deployed; deployed `app.js`/`style.css`/`index.html`/
  `sw.js` verified SHA-256-identical to `006f779`.

open items (recorded, deliberately NOT fixed):
  - **Two-tap pantry-card collapse.** After editing a quantity, the first tap on the row header is
    swallowed: the `change` handler's `renderPantryKeepOpen()` replaces `#pantry-list.innerHTML`
    before the `click` lands, so the card does not collapse until a second tap. Pre-existing, not
    introduced here, and cosmetic — the value IS saved. Recorded because it is the most likely
    thing to make a SUCCESSFUL quantity edit look broken, which is how this task began.
  - **Unknown-quantity paired row.** A record with an untracked quantity cannot be topped up, so
    bulk-adding "Eggs 12 pcs" over it yields two rows. Deliberate (see D-069's tradeoff section);
    left unresolved by operator instruction.
  - `updateBrowserItemQty()` treats an explicit `0` as unknown and matches names without trimming,
    diverging from `updatePantryQty()`. Loses nothing; left alone.
  - The card's number input is ~27px tall at 390px — below the 44px target. Pre-existing.
  - `wave1-portion-truth` remains parked at `88b5598`, untouched.

---

### TASK-058 · Backfill: pasted-recipe metadata/range import repair landed outside the Claude→Codex pipeline
status: done
owner: claude
source: none — recovery task. This did NOT originate from `planning/BUILD_QUEUE.md` and was never a
  `TASKS.md` handoff before now. The task began from a direct owner instruction after observing a
  real pasted-recipe import failure (a "Lemon Chicken" paste whose `Equipment:`/`Effort:`/`Tags:`
  sections leaked into Instructions as bogus steps, and whose range-shaped ingredients like
  `1-1.5 lb chicken` were fabricated to `quantity: 1, unit: 'pieces'`). It is recorded here after the
  fact so the OS record matches the repo, per the same convention as TASK-041.
priority: P2
depends-on: none
files: app.js, tests/paste-import-metadata-and-ranges.spec.js
branch: fix/paste-import-metadata-and-ranges
reviewed commit: 100d4b4 (base main @ b34f8f9)
review verdict: PASS (independent review) — see REVIEW.md

context:
  - `parseRecipeText()` (the deterministic paste-recipe importer) had no concept of the
    `Equipment:`/`Effort:`/`Active Time:`/`Tags:`/`Meal Balance:` sections the recipe model already
    supports (`recipe.equipment`/`.effort`/`.activeTime`/`.tags`/`.mealBalance`), so those headings
    and their values fell into the Instructions list as bogus numbered steps.
  - `parseIngredientLine()`'s final fallback fabricated `quantity: 1, unit: 'pieces'` for any
    ingredient line without a clean leading number, including digit-leading ranges like
    `1-1.5 lb chicken` that aren't a single parsed amount — poisoning nutrition math with a false,
    confident quantity. The same function is shared by the URL-importer's
    `normalizeImportedIngredient()`, so the bug silently affected that path's `needsReview` safety
    net too.

acceptance:
  - [x] `parseRecipeText()` recognizes the five metadata headings (case-insensitive, colon required
        so prose like "Effort is minimal" is never misclassified), stops Instructions capture at
        them, and maps their values onto the existing canonical vocab
        (`RECIPE_EQUIPMENT`/`RECIPE_EFFORTS`/`RECIPE_TAGS`) via the existing
        `normalizeSlugList`/`normalizeEffort`/`normalizeActiveTime` normalizers; unrecognized tokens
        are dropped, never turned into new enum values
  - [x] `proceedToRecipeForm()` calls the existing `renderRecipeMetaFields(parsed)` so parsed
        metadata pre-fills the same equipment/effort/tags controls the manual recipe form already
        uses; the existing save path (`readRecipeMetaFromForm`) picks them up with no changes
  - [x] `parseIngredientLine()`'s catch-all fallback returns `quantity: null, unit: ''` with the full
        raw line as `name` instead of fabricating 1 piece; deterministic forms (`2 lbs pork belly`,
        `3 cloves garlic`, `2 eggs`) are unaffected
  - [x] No new recipe/schema fields, no `AppState` shape change, no sync/Firestore/tombstone/
        nutrition-architecture change
  - [x] `tests/paste-import-metadata-and-ranges.spec.js` added: 12 tests covering metadata mapping,
        instruction-boundary safety, ingredient-range safety, and the full paste → form → save →
        reload → export/import path
  - [x] Two mutations applied and reverted: disabling metadata-heading recognition fails 7 tests;
        restoring the fabricated 1-piece fallback fails 4 tests
  - [x] Full deterministic suite green: 556/556 on the reviewed branch

constraints:
  - No new product feature beyond the parser repair — recovery/repair only
  - No AppState top-level shape change, no sync/Firestore/tombstone/auth/service-worker change
  - `wave1-portion-truth` untouched

verification:
  - `npx playwright test tests/paste-import-metadata-and-ranges.spec.js --project=local` → 12/12 pass
  - `npx playwright test --project=local` (full local suite) → 556/556 pass
  - Independent review: PASS, no P0/P1/P2, one non-blocking P3 parsing-format ambiguity, D-032 done
    tier — see REVIEW.md

follow-ups:
  - CHANGELOG.md / TEST_REPORT.md are Codex-owned append-only evidence logs (CLAUDE.md: "Reviewer...
    Do not edit CHANGELOG.md or TEST_REPORT.md"). This task was implemented directly by Claude, not
    Codex, so — matching TASK-041's precedent — no CHANGELOG.md/TEST_REPORT.md entry is added here.
    If Codex ever needs Codex-format build/test evidence for this change, that entry remains owed and
    is not backfilled by this record.
  - The one open P3 (a non-blocking parsing-format ambiguity) is recorded in REVIEW.md and left
    deferred, not fixed in this task.

---

### TASK-059 · Backfill: Prepared Flavors in My Fridge + last-inventory-check timestamp (D-075)
status: done
owner: claude
source: none — recovery task. This did NOT originate from `planning/BUILD_QUEUE.md` and was never a
  `TASKS.md` handoff before now. The work began from a direct owner brief (a small two-part UX wave)
  and was implemented directly by Claude, not Codex, then held on-branch for review per D-032 —
  exactly like TASK-058. It is recorded here after the fact so the OS record matches the repo, per
  the same convention as TASK-041/TASK-058.
priority: P2
depends-on: none
files: app.js, index.html, style.css, docs/ARCHITECTURE.md, docs/DATA_MODEL.md, docs/FEATURES.md,
  docs/DECISIONS.md, tests/fridge-prepared-flavors.spec.js, tests/inventory-verification.spec.js,
  tests/kitchen-truth.spec.js, tests/meal-lego.spec.js, tests/prepared-flavors.spec.js,
  tests/ready-food-protein-hardening.spec.js, tests/ready-food-protein-identity.spec.js
branch: wave/fridge-prepared-flavors-and-inventory-check
reviewed commit: 089d097 (base main @ 4b44ed9)
review verdict: PASS (independent review) — see REVIEW.md

context:
  - Part A: prepared Flavor Bomb stock (D-074) was only visible from the Flavor Library tab, so
    seeing "what ready food do I physically have" required a tab switch even though My Fridge already
    answers that question for `cookedMeals`.
  - Part B: multiple people use the physical fridge/freezer; the app had no way to record "I
    physically reconciled everything against what's actually there right now."
  - Explicitly out of scope per the brief and honored by the diff: household member accounts,
    shelf/bin location architecture, Flavor Bomb inventory redesign, Meal Lego "Ready now" ranking,
    reminders/schedules, confidence scoring.

acceptance:
  - [x] `renderFridgePreparedFlavors()` renders `AppState.preparedFlavors` into a new "Prepared
        Flavors" block on My Fridge, reusing `preparedFlavorCardHtml()` and `useOnePreparedFlavor()`
        verbatim — no new state, no second Used-1 path, confirmed by direct code read (the function
        only reads `AppState.preparedFlavors`/`findFlavor()`, never writes `AppState`)
  - [x] Sort: fridge before freezer, then earlier truthful `expiresAt` first (nulls last), then name
  - [x] Empty state omits the section entirely (`classList.add('hidden')`) — no giant empty card
  - [x] Zero-portion Used-1 preserves the existing `finishPreparedFlavor()`/tombstone path exactly
        (same function, no fork)
  - [x] `AppState.inventoryVerifiedAt`: single scalar ISO timestamp added at the same 9 sites as the
        `nutritionGoals` template (default, save/load-localStorage, snapshot/restore, export/import,
        Firestore payload/load/listener) — no new `TOMBSTONE_KEYS` entry, no `mergeCloudConflict()`
        edit needed (verified by reading `mergeCloudConflict()`: it unions only 9 named collection
        keys and otherwise keeps every field of its `local` argument via `Object.assign`)
  - [x] `verifyInventoryChecked()` only stamps `new Date().toISOString()` + `saveData()` + a render —
        no pantry/cookedMeals/preparedFlavors read or write, no schedule/notification/scoring
  - [x] Old data with no `inventoryVerifiedAt` key loads as "Inventory not yet verified", no migration
  - [x] `tests/fridge-prepared-flavors.spec.js` (23 tests) + `tests/inventory-verification.spec.js`
        (13 tests) = 32 new/incl. tests (t1-16+sorting+mobile+console for Part A; t17-26+4 more for
        Part B), covering the full 30-item acceptance checklist in the owner brief
  - [x] 5 pre-existing "no new AppState key" pins updated to allowlist `inventoryVerifiedAt` (same
        pattern D-070/D-074 used) — allowlisted, not loosened; one ambiguous `.prepared-flavor-use`
        selector in `prepared-flavors.spec.js` scoped to `#prepared-flavors-list` since the Fridge
        mirror now renders a second element matching that class

constraints:
  - No household/member tracking, no shelf/bin architecture, no Flavor Bomb inventory redesign, no
    Meal Lego "Ready now" integration — none introduced (confirmed by diff read)
  - No reminder/schedule/notification/confidence-scoring system — none introduced (confirmed by test
    24/25 asserting no `Notification` construction and unchanged `getCompatibleFlavorsForCookedMeal()`
    ranking)
  - `wave1-portion-truth` untouched

verification (independently re-run by the reviewer, not merely trusted from the commit message):
  - `npx playwright test tests/fridge-prepared-flavors.spec.js tests/inventory-verification.spec.js
    --project=local` → **32/32 pass**
  - `npx playwright test --project=local` (full local suite) → **606/606 pass**
  - `tools/Verify-Decisions.ps1` → **61/61**
  - `tools/Check-DocsConsistency.ps1` → **31 drift items**, byte-identical to the same script run
    against `main` — this commit introduces zero new doc/code drift
  - Independent review: PASS, no P0/P1/P2, one non-blocking P3 (concurrent multi-device Firestore
    merge keeps the local device's `inventoryVerifiedAt` rather than the textually newer one — an
    inherited `nutritionGoals` limitation, not a new regression), D-032 `approved` tier — see
    REVIEW.md

follow-ups:
  - Owner authorization on 2026-08-31 released the D-032 `approved` hold. Candidate `089d097`
    landed unchanged via `--no-ff` merge `2259a4b`; local `main` and `origin/main` matched
    immediately after push. CHANGELOG.md / TEST_REPORT.md landing evidence was added in the
    documentation-only landing record.
  - First Button tests CI run `33365117642`, attempt 1, SHA `2259a4b`, failed in the local branch
    gate with 601 passed / 5 failed across unrelated restore/seed-isolation paths; CI production
    smokes were skipped and no CI rerun was started. Pages run `33365116743` succeeded, and a
    focused isolated live D-075 smoke against GitHub Pages passed.
  - The one open P3 (concurrent-merge "local wins" on `inventoryVerifiedAt`) is recorded in REVIEW.md
    and left deferred, not fixed in this task — it mirrors `nutritionGoals`' existing accepted
    behavior and only matters in a genuine concurrent Firestore version-bump collision.
  - `wave1-portion-truth` remained untouched at `88b5598`.

---

### TASK-060 · Backfill: Meal-prep first — unscheduled batches, Prep tab + AI Prep Brief, "Not anymore?" stock correction, scroll-reload fix (D-076)
status: done
owner: claude
source: none — direct owner brief ("You are the BUILDER"), implemented directly by Claude, not Codex,
  and NOT from `planning/BUILD_QUEUE.md`. Recorded here so the OS record matches the repo, the
  same convention as TASK-041/058/059. Awaiting INDEPENDENT review; not self-approved.
priority: P1
risk: High (touches `buildFirestorePayload()`, `loadFromFirestore()`, `setupRealtimeListeners()`,
  and pantry tombstone writes). Expected D-032 gate: `approved` (held), never `done`.
depends-on: none
files: app.js, index.html, style.css, docs/ARCHITECTURE.md, docs/DATA_MODEL.md, docs/FEATURES.md,
  docs/DECISIONS.md, tests/scroll-no-reload.spec.js (new), tests/meal-prep-first.spec.js (new),
  tests/kitchen-truth.spec.js, tests/meal-consumption-events.spec.js, tests/meal-lego.spec.js,
  tests/ready-food-protein-hardening.spec.js, tests/ready-food-protein-identity.spec.js,
  tests/what-should-we-eat.spec.js, tests/cook-method-discovery.spec.js
branch: wave/meal-prep-first (base main @ e7c3777)

acceptance:
  - [x] Scrolling never reloads: custom pull-to-refresh removed from `setupMobileEnhancements()`;
        reproduced first (3 failing gesture tests under a phone UA), now passing
  - [x] Buying never creates a `cookedMeals` record (verified in code; tested)
  - [x] "Not anymore?" on an untouched In-stock Shop row lists the matched kitchen record(s) and
        corrects only the tapped one: staple → `stockLevel: 'empty'`, else tombstoned removal;
        stays gone after reload; loosely matched other stock is untouched
  - [x] D-069 "tap an in-stock row = bought more" preserved (6 existing tests pin it)
  - [x] `AppState.plannedBatches`: add/adjust/remove a batch with no day; Shop scales to batch
        servings; persists across reload; export `1.6`; fill-only import/sign-in merge; listener and
        cloud load adopt only a PRESENT key
  - [x] Prep tab: Prepped → Fridge via existing `_doMarkCooked()` (portions = servings); batch leaves plan
  - [x] Copy AI Prep Brief: deterministic, scaled, instructions as written, shared ingredients,
        "not stated" for missing data, identical on repeated calls; copy == preview == generator
  - [x] Home leads with Plan/Shop/Prep/Fridge; "what to cook/eat" cards in collapsed `#dash-ideas`
  - [x] No horizontal overflow at 390px on Home/Plan/Prep; existing mobile-layout test passes

landing: owner-approved candidate 288fd58 merged `--no-ff` into LOCAL `main` as 9ba4c25 (2026-09-25).
  NOT pushed, NOT deployed — pushing `main` deploys and needs separate authorization. See REVIEW.md.
release (2026-09-25): status corrected from a PREMATURE `done` back to `review`. The release
  Definition of Done is NOT met yet.
  - [x] owner-authorized push: `main` e6f7650 = `origin/main`; Pages run 36153456540 succeeded; the
        served app.js/index.html/style.css/sw.js/manifest.json match the Git blobs
  - [x] live functional smoke of every TASK-060 outcome: 2/2 (read-only, Firebase blocked)
  - [x] production smokes (`npm run test:prod`): 143 passed / 4 failed / 4 skipped on e6f7650. The 4
        failures were stale pre-TASK-060 Home-layout expectations, corrected test-only on
        `wave/meal-prep-first-prod-smokes` @ 207d262 and PUSHED (`origin/main` 207d262). In CI run
        36236203757 the production-smoke step RAN: 147 passed / 0 failed / 4 skipped (the
        pre-existing notification-permission skips).
  - [x] CI "Button tests" run 36153457263 on e6f7650: FAILED in the local branch gate, 674/675,
        on `tests/cook-depletion-tombstones.spec.js` "a full cook still creates the batch…" (restore
        timeout after reload); the prod-smoke step was skipped. Assessed as the known CI
        restore-timeout flake (15/15 locally under repeat); NOT modified. Needs a green CI run on
        the next push, or an explicit owner decision.
        CLEARED 2026-09-26: the root cause was the harness, not TASK-060 (TASK-061 / D-077). CI run
        36236203757 on f58bfe5 is green end to end: local gate 679/679, production smokes
        147 passed / 0 failed / 4 skipped, and Pages deploy succeeded. Served
        app.js/index.html/style.css/sw.js/manifest.json match Git. TASK-060 product files are
        byte-unchanged since e6f7650, so the live smoke evidence still holds. Status: done.
review 1 (candidate e1c9f1c): FIX FIRST — two bounded blockers, both fixed in a new commit on top
  (e1c9f1c preserved, not amended):
  - [x] `generateGroceryList()` reset every plan-generated row to unchecked, so a batch +/- un-bought
        unrelated items. Now carries `checked`/`userSet`/`stocked` over by exact category + name.
  - [x] stale user-facing "Inventory" text on Home (and in built-in hack #14) now says "Fridge".

not covered by automated tests (reviewer attention):
  - the present-key guards in `loadFromFirestore()` / the realtime listener (Firebase-only paths;
    the offline suite cannot reach them) — reviewed by reading only
  - real-device touch scrolling (tests use synthetic TouchEvents)

---

### TASK-061 · CI restore reliability: serve the local suite over http, not file:// (D-077)
status: done
owner: claude
source: owner brief ("NEW BUILDER for a separate CI reliability task"). Not from
  `planning/BUILD_QUEUE.md`. Deliberately SEPARATE from TASK-060, which stays `review` until its
  required CI gate is rerun green.
risk: Medium. Test harness and config only; no product file. Touches no Hard Rule surface.
  Expected D-032 gate: `done` is defensible (reversible, outside the product), but the owner asked
  for an independent reviewer first.
depends-on: none. Relates to TASK-055/056, whose "runner condition remains inferred" open item
  this resolves.
files: playwright.config.js, tests/static-server.js (new), tests/local-harness-origin.spec.js (new),
  tests/app-ready.js (comment only), 41 local specs (navigation URL only), docs/DECISIONS.md (D-077)
branch: task-061-ci-restore-reliability (base main @ 207d262)

acceptance:
  - [x] Root cause measured, not assumed. On `file://`, a fresh context's first reload loses the
        ENTIRE localStorage in 8/2200 runs (sessionStorage survives; a second reload does not
        recover it). Over http: 0/2300. The same save→reload 25× in a warm context: 0/1200.
        No renderer swap on reload (CDP). CI logs confirm `waitForAppReady()` passed and only
        the restored-state predicate never came true.
  - [x] One shared fix: the local project uses `baseURL` http://127.0.0.1:47813 via `webServer`
        (`tests/static-server.js`), `serviceWorkers: 'block'`, and `reuseExistingServer: false`
  - [x] 45 navigations in 41 local specs changed to `page.goto('/index.html')`. Only imports
        orphaned by that change were removed.
  - [x] No assertion, predicate, timeout, retry, skip or fixme changed. `waitForRestored()` is
        unchanged.
  - [x] Regression spec `tests/local-harness-origin.spec.js` (4 tests): a no-`file://` guard
        (flags all 41 pre-fix specs), the http origin with no SW controller, a fresh test
        starting with empty storage, and the last of 3 rapid saves restored by the first reload
  - [x] Product source byte-unchanged vs 207d262 (app.js, index.html, style.css, sw.js,
        manifest.json). `prod` project unchanged (151 tests listed).
  - [x] Independent review: STRICT, verdict PASS on f58bfe5 (relayed by the owner; see REVIEW.md)
  - [x] Green CI run on push: owner-authorized fast-forward of `main` 207d262 -> f58bfe5 (reviewed
        SHA preserved, no new commit). "Button tests" run 36236203757: local gate 679/679 with
        zero `waitForRestored`/test timeouts, production smokes 147 passed / 0 failed /
        4 skipped. Pages run 36236203463: success.

verification: see TEST_REPORT.md "TASK-061".

open items (recorded, deliberately NOT fixed):
  - A ~0.3% browser race cannot be forced to fail inside one test. The static guard is the
    deterministic protection.
  - The Chromium-internal cause of the `file://` loss is unidentified. Not needed for the fix.
  - Run 33128957608's meal-lego / ready-food ranking failures are a different class: hard-coded
    2026-08-2x cooked dates against the real clock, with no reload involved. Out of scope.
  - `seed-isolation`'s Class-D fixed 1500ms wait is kept as it was. Its CI failure (40 recipes)
    was this storage loss, not the wait.

---

### TASK-062 · Backfill: Plan + Home simplification — one recipe picker, collapsed by-day scheduler, compact Home (D-078)
status: done
owner: claude
source: direct owner brief ("EXTEND THE CURRENT UX PHASE — INCLUDE HOME"). Not from
  `planning/BUILD_QUEUE.md`. Explicitly bundles the Plan-tab and Home simplifications as one
  UX phase rather than freezing Plan first, per the brief.
risk: UI/CSS/markup only — no Firestore/sync/storage/auth/tombstone/`saveData()` call site touched.
  Per D-032's own tie-break, this reads as reversible (`done`-eligible), but the diff spans two
  whole tab surfaces at once, so the reviewer may reasonably prefer `approved` and hold it for a
  human look before merge — call left to review, not decided here.
depends-on: none. Builds on TASK-060/D-076 (meal-prep-first) and does not change its persistence
  semantics.
files: app.js, index.html, style.css, tests/meal-prep-first.spec.js, docs/ARCHITECTURE.md,
  docs/FEATURES.md, docs/DECISIONS.md (D-078)
branch: wave/plan-home-simplification (base main @ a64d186)

acceptance:
  - [x] Plan: planned batches are the primary content; "+ Add meals" opens a full recipe picker
        (`#batch-picker-modal`) listing all recipes by default
  - [x] Plan: Low effort is an optional filter defaulting OFF, not the default universe
        (`getBatchSearchResults()` no longer returns `[]` for an empty, non-low-effort query)
  - [x] Plan: adding an already-planned recipe again does not create a duplicate row
        (`addPlannedBatch()` returns the existing batch id instead)
  - [x] Plan: the Monday–Sunday scheduler is collapsed by default (`<details id="plan-by-day-details">`)
  - [x] Plan: the redundant Plan-header "Prep Mode" button is removed (the Prep tab's "Prep
        checklist" button already calls the identical `openPrepMode()`)
  - [x] `plannedBatches`/`weeklyPlan` persistence semantics unchanged — no schema, storage key, or
        sync-path edit
  - [x] Home: Plan → Shop → Prep → Fridge flow card stays first and gains one factual contextual
        next action derived from its own existing counts
  - [x] Home: Ready to eat moved up, directly under the flow card
  - [x] Home: the expiry/attention card is collapsed to a compact summary + View, opening
        automatically whenever an expired item needs same-day action
  - [x] Home: the duplicate "Planning" panel (week-dot strip + Weekly plan/Nutrition/Goals links)
        is removed — Nutrition/Goals stay reachable from the top nav's "More" menu
  - [x] Home: Record leftovers/takeout kept, Need ideas? stays collapsed (unchanged), Cook History
        is now collapsed
  - [x] `cookedMeals`/expiration/pantry/sync data semantics unchanged
  - [x] Targeted tests updated for the new Plan-tab markup; every other spec touching
        `.dash-card--warn` / `.dash-card--ready` / `.dash-ideas` / `openAttentionView()` passed
        unmodified
  - [x] Full local regression suite green; `Verify-Decisions.ps1` and docs-drift baseline held

verification: full local suite 680/680 (679 baseline + 1 new duplicate-batch-guard test),
  `tools/Verify-Decisions.ps1` 79/79, `tools/Check-DocsConsistency.ps1` drift 31 -> 35 (4 new items
  are the D-078 entry itself citing removed identifiers `dayMealCounts`/`daysPlanned`/`weekStrip`/
  `planLabel` by name, the same pattern already used for old commit SHAs elsewhere in
  docs/DECISIONS.md — not accidental drift), `git diff --check` clean, `node --check app.js` clean.
  Claude built this directly (owner brief), bypassing Codex, so `CHANGELOG.md`/`TEST_REPORT.md`
  (Codex-owned append-only logs) get no entry — same convention as TASK-058/059/060.

landing (2026-09-26): independent review verdict PASS on `d7b5197`; one non-blocking docs
  correction requested (D-078's Consequences section understated the docs-drift delta as
  "31 -> zero new drift" when it is actually 31 -> 35) — fixed as its own commit `9a88169` on
  `main`, no implementation code touched. `main` fast-forwarded `a64d186` -> `d7b5197` -> `9a88169`
  and pushed; `origin/main` confirmed at `9a88169`. Served `app.js`/`index.html`/`style.css` are
  byte-identical to the repo after line-ending normalization. CI run `36257430742` ("Button tests",
  SHA `9a88169`) **green end to end, first attempt**: local gate 680/680, Pages wait passed,
  production smokes 147 passed / 4 skipped / 0 failed. Pages run `36257430014`: success. A
  disposable, throwaway Playwright pass against the live site (not committed) confirmed every
  Plan/Home/attention behavior in the acceptance list, including the duplicate-batch guard and the
  attention card's auto-open-on-expired rule, plus no console errors and no phone-width overflow.
  TASK-062 -> `done`.

open items (recorded, deliberately NOT fixed):
  - No picker affordance shows *why* a recipe is low-effort beyond the existing meta line.
  - Multiple batches of the same recipe are prevented outright rather than merged/grouped visually
    — no product need for a second batch of the same recipe was named in the brief.
  - `docs/DATA_MODEL.md`/`docs/AI_OS_NOTES.md` were not touched; nothing in this wave changes a
    data shape, so none was owed.

---

### TASK-063 · Backfill: Mobile Home polish — compact attention ALWAYS, Recipes behind More, compact leftover row (D-079)
status: done
owner: claude
source: direct owner brief ("BUILDER for a focused MOBILE HOME POLISH wave"). Not from
  `planning/BUILD_QUEUE.md`. Explicitly a bounded follow-up to TASK-062, fixing four real-usage
  friction points its own screenshots surfaced — not a redesign.
risk: UI/CSS/markup + responsive nav only — no Firestore/sync/storage/auth/tombstone/`saveData()`
  call site touched; no expiration/pantry/deletion calculation changed. Per D-032's tie-break this
  reads as reversible (`done`-eligible), matching TASK-062's own precedent, but left to the
  reviewer to decide, same as TASK-062.
depends-on: TASK-062/D-078 (reverses its auto-open-on-expired rule specifically; does not touch
  anything else it shipped).
files: app.js, index.html, style.css, tests/mobile-home-polish.spec.js (new),
  tests/mobile-layout.spec.js, tests/kitchen-truth.spec.js, tests/production-smoke-kitchen-truth.spec.js,
  docs/ARCHITECTURE.md, docs/FEATURES.md, docs/DECISIONS.md (D-079)
branch: wave/mobile-home-polish (base main @ 416c0be)

acceptance:
  - [x] `#dash-attention` is closed by default even when expired items exist — `hasExpired` no
        longer forces it open
  - [x] The compact summary shows truthful expired/use-soon/running-low/meal-idea counts, unchanged
        source (`collectAttentionItems()` / `getExpirySuggestions()`), no new calculation
  - [x] A new `.dash-attn-review-btn` ("Review") force-opens the card via `openAttentionView()` —
        a second tap does not close it back (not a native toggle)
  - [x] The global banner's View action opens the same Home detail via a new `viewFreshnessDetails()`,
        kept deliberately separate from `goToFreshnessTab()` (still used by the Ready-to-eat /
        What-should-we-eat row buttons to jump to Fridge — an unrelated call site)
  - [x] `openAttentionView()` (notification/deep-link path) still force-opens the card
  - [x] Keep / Remove / Remove expired / View in Fridge / Plan it / use-soon detail all remain
        reachable once opened — nothing removed, only default visibility changed
  - [x] Manually-opened state still survives a subsequent re-render (same pattern as
        `#dash-ideas`/`#dash-history`)
  - [x] Ready to eat still renders above the attention card; Need ideas? and Cook History stay
        collapsed by default (TASK-062 behavior preserved, not regressed)
  - [x] "Have leftovers or takeout?" reduced to one compact row (`.dash-leftover-compact`),
        same `openManualCookedModal()`; orphaned old CSS removed with it
  - [x] Recipes reachable behind "More" at phone width (`.tab-more-recipes-link`, no `data-tab`)
        without duplicating `data-tab="recipes"` (would have made all 13 existing
        `page.locator('.tab-btn[data-tab="recipes"]')` call sites ambiguous)
  - [x] Home/Plan/Shop/Prep/Fridge + "More" fit the primary nav row at 390px AND 360px with no
        internal horizontal scroll (`.tab-nav` `scrollWidth` <= `clientWidth`); desktop nav
        unchanged; the visible "More" button (not just the hidden primary tab) shows active state
        when Recipes is open at phone width
  - [x] Greeting's wave emoji glued to the last word via `&nbsp;` — cannot land alone on its own
        line; long names can still wrap
  - [x] No expiration calculation, pantry truth, deletion/tombstone semantics, `cookedMeals`/Fridge
        truth, `plannedBatches`, `weeklyPlan`, Shop, Prep, Firestore/sync, import/export, or the
        TASK-061 Playwright harness changed

verification (candidate d47387d): full local suite 693/693 (680 baseline + 12 new in
  `tests/mobile-home-polish.spec.js` + 1 new in `tests/mobile-layout.spec.js` = +13 total);
  `tests/kitchen-truth.spec.js` 27/27 and `tests/mobile-layout.spec.js` 2/2 after updating both for
  the new default-closed/Recipes-behind-More behavior; `tools/Verify-Decisions.ps1` 84/84;
  `tools/Check-DocsConsistency.ps1` drift 35 -> 38 at the time; `git diff --check` clean;
  `node --check app.js` clean. A disposable Playwright screenshot pass (not committed) at 390px
  confirmed the compact attention summary + Review, the opened detail with
  Keep/Remove/Remove-expired/View-in-Fridge/Plan-it all reachable, and Recipes at the top of the
  More menu with no visible nav scrollbar. Claude built this directly (owner brief), bypassing
  Codex, so `CHANGELOG.md`/`TEST_REPORT.md` get no entry — same convention as TASK-058/059/060/062.

review 1 (candidate d47387d): FIX FIRST — one blocking regression, fixed in new commits on top
  (d47387d preserved, not amended), plus two small cleanup items:
  - [x] At phone width, tapping Recipes through "⋯ More" opened the right content but gave no
        VISIBLE current-tab indicator — the hidden primary Recipes button got `.active`, the
        visible More button did not. Fixed in `showTab()`: a `recipesInMore` clause
        (`tabId === 'recipes' && window.matchMedia('(max-width: 768px)').matches`, the exact
        breakpoint `style.css` already hides the primary Recipes tab at) added to the existing
        `moreBtn` active condition. Desktop unaffected — the primary Recipes tab stays visible and
        already got `.active` from the pre-existing per-button check.
  - [x] 360px had no automated nav-fit coverage (only 390px did) and, once measured, was genuinely
        2px over `clientWidth` — imperceptible (the nav already hides its own scrollbar) but a real
        margin. Closed by tightening `.tab-nav`'s mobile horizontal padding once more
        (`--space-8` → `--space-4`), not by loosening the test's tolerance. Both widths now pinned
        in a parametrized loop in `tests/mobile-layout.spec.js`.
  - [x] Doc/bookkeeping said `tests/mobile-home-polish.spec.js` had 13 tests; verified count is 12
        (the 693 total was already correct — only this file's own attribution was wrong). Corrected
        here, in `STATUS.md`, and in `docs/DECISIONS.md` D-079's addendum; no test added/removed to
        chase a number.

  See `docs/DECISIONS.md` D-079's addendum for the full root-cause writeup and the final,
  re-verified gate numbers (full local suite 696/696, `Verify-Decisions.ps1` 86/86,
  `Check-DocsConsistency.ps1` drift 38 — composed of the 35-item baseline + `scrollWidth`/
  `clientWidth` + this fix's own `d47387d` SHA citation, the same already-tolerated historical-
  reference category used elsewhere in that file).

not covered by automated tests (reviewer attention):
  - the `.dash-attn-review-btn`-inside-`<summary>` accessibility observation from review 1 — noted
    non-blocking by the reviewer, explicitly out of scope for this fix-first pass, recorded here as
    deferred technical debt.

review 2 (targeted re-review of candidate c67b47c): PASS. Owner-authorized safe integration:
  `main` fast-forwarded `416c0be -> c67b47c` (no new commit; `git diff c67b47c main` empty
  immediately after). All gates re-run fresh on the integrated tree, no retries: full local suite
  696/696, targeted `tests/mobile-layout.spec.js` + `tests/mobile-home-polish.spec.js` 17/17,
  `tests/kitchen-truth.spec.js` 27/27, `tools/Verify-Decisions.ps1` 86/86,
  `tools/Check-DocsConsistency.ps1` drift 38 (unchanged from the fix-first candidate),
  `git diff --check` clean, `node --check app.js` clean.

landing (2026-09-26): pushed `main` `416c0be -> 59840f6` (fast-forward `c67b47c` plus a docs-only
  landing-bookkeeping commit; both preserved unamended). **CI run `36266036118` ("Button tests")
  green end to end, first attempt, no retries:** local gate `696/696` (11m56s total), Pages-deploy
  wait passed, production smokes `147 passed / 0 failed / 4 skipped` (the pre-existing
  notification-permission skips). **Pages run `36266035143`: success.** Served
  `app.js`/`index.html`/`style.css` fetched from `https://shinyamadasan.github.io/Meal-Prep/` are
  byte-identical to `git show main:<file>` after line-ending normalization and carry
  `recipesInMore`/`dash-attn-review-btn`/`viewFreshnessDetails`/`tab-more-recipes-link`. A
  disposable, throwaway Playwright pass (not committed) against the live site confirmed every
  acceptance item: attention stays closed by default with expired items present and shows truthful
  counts; Review opens it and a repeated tap does not close it; the banner's View action opens
  Home's attention from both Home and a non-Home tab; `openAttentionView()` works directly;
  Keep/Remove/Remove-expired stay reachable; Ready to Eat renders above attention; Need
  ideas/Cook History stay collapsed; the compact leftover row opens the real modal; at both 390px
  and 360px the 5 primary tabs + More are reachable with no nav/page overflow, Recipes opens via
  More, and the visible More button (not the hidden primary tab) carries the active state while
  Recipes is open, clearing once Home is reselected; on desktop the primary Recipes tab is active
  and More is not, with no mobile-only Recipes duplicate visible; the greeting's emoji stays glued
  to the last word via the nbsp mechanism. No unexpected console/page errors (after the same
  benign-Firebase-noise filter every existing production smoke already uses). **TASK-063 is `done`.**

open items (recorded, deliberately NOT fixed):
  - The compact summary's "running low" staple count still shares `#dash-attention` with
    expired/use-soon/meal-idea counts; the wave's target mockup did not call it out separately and
    the brief said existing counts should only become optional to view, never recomputed or hidden.
  - Desktop nav is unchanged — Recipes still sits in the primary row there; only the phone-width
    (≤768px) breakpoint moves it behind More.

---

<!-- ═══════════════════════════════════════════════════════
     TASK-065 · Conversational Control Bridge v1 (D-082)
     Risk: High · Execution: Solo (Hard Rule 10 — never chained)
     ═══════════════════════════════════════════════════════ -->

### TASK-065 · Conversational Control Bridge v1 — read/write pantry + ready-food via a new authenticated Cloudflare Worker
status: done
note: reconciled 2026-12-25 (AP-MP-20261225-125): reviewed candidate 7a49a3e is on origin/main; bridge since deployed, released with V2 (PR #9, 967242f; bridge 162d32de); production acceptance PASS (planning/MEAL-PREP-V2-PRODUCTION.md).
historical reconciliation (2026-12-01): approved (held), not a new code review or deployment.
  TASK-066 depends-on records independent STRICT PASS and main integration at 7a49a3e;
  TASK-065's review-fix test evidence records 68/68. The candidate-stage paragraphs below and
  D-082's pending-review wording are preserved history, not instructions to rebuild the bridge.
owner: codex (built by Claude this cycle — Codex was unavailable; confirmed explicitly by the
  human before implementation started, per the AI Dev OS's documented exception. See CHANGELOG.md
  and D-082's implementation addendum for the full builder-identity note.)
branch task-065 is at candidate stage: locally built and tested only, not merged, not deployed, no
  production secrets exist. First candidate `9961521` got an independent STRICT review: FIX FIRST
  on 5 bounded findings (2 must-fix — pantry staple misclassification risk, cookedDate UTC vs.
  local-calendar mismatch; 3 low — test-count reporting, malformed-JSON status, missing
  body-size-limit test coverage). All 5 fixed in the current candidate on top of `9961521` (not
  amended) — see CHANGELOG.md and D-082's "Corrections after independent review" addendum. Needs a
  targeted Reviewer pass on just those 5 fixes (Claude, a NEW session — the builder must not
  self-approve).
source: direct owner brief ("Conversational Control Bridge v1"). Not from `planning/BUILD_QUEUE.md`.
  Architecture decided with Claude in chat 2026-09-27 after Phase 0 discovery — see D-082 for the
  full reasoning; this task is D-082's implementation.
risk: New auth surface, new secrets, new backend, Firestore writes from outside the app. Every box
  Hard Rule 10 names. Build this solo — do NOT batch or chain it with any other task, regardless of
  what else is queued when Codex picks this up.
depends-on: none
files (new): workers/conversational-bridge/src/index.js, workers/conversational-bridge/src/auth.js,
  workers/conversational-bridge/src/firestore.js (REST client + typed-value <-> plain-JS converter),
  workers/conversational-bridge/src/operations/inventory.js,
  workers/conversational-bridge/src/operations/readyFood.js,
  workers/conversational-bridge/wrangler.jsonc, workers/conversational-bridge/package.json,
  workers/conversational-bridge/README.md (contract + local setup, mirror
  workers/recipe-import/README.md's structure), workers/conversational-bridge/openapi.yaml,
  workers/conversational-bridge/test/*.node.js (chaos + security + consistency suites)
files (docs, update): docs/DECISIONS.md (D-082 — fill in the `Verify:` lines and any correction once
  built), docs/ARCHITECTURE.md (one short section describing the bridge exists and what it touches),
  AGENTS.md (if a new local test command is added, e.g. `npm run test:bridge`)
branch: task-065 (base main @ current tip — re-verify the exact SHA before branching; do not assume
  it is still `07f4b41`)

objective:
  A candidate, locally-built-and-tested Cloudflare Worker that lets an authenticated external
  caller (eventually ChatGPT) read and write the SAME canonical pantry (`AppState.pantry`) and
  ready-food (`AppState.cookedMeals`) state the app itself uses — never a competing model, never
  raw Firestore CRUD. Full design is D-082; do not re-derive or second-guess the architecture
  choice there (runtime, auth model, concurrency/idempotency model) — implement it. Where D-082 is
  silent on a mechanical detail, use judgment consistent with its stated reasoning and note the
  choice in `CHANGELOG.md`.

operation contract (exact — do not rename):
  Every request requires header `Authorization: Bearer <BRIDGE_API_TOKEN>`; missing/wrong →
  `401 { ok:false, error:{ code:"unauthorized" } }`.

  Read:
  - `GET /v1/inventory` → `{ ok:true, revision, items:[{ ingredientId, name, quantity, unit,
    inStock, staple, stockLevel, storage, updatedAt }] }`. `inStock` is derived (non-staple:
    presence in `pantry` = true; staple: `stockLevel !== 'empty'`) — never a stored field that can
    drift from the records it's supposed to summarize.
  - `GET /v1/ready-food` → `{ ok:true, revision, items:[{ cookedMealId, recipeId, name,
    servingsRemaining, trackedPortions, storage, cookedDate, updatedAt }] }`. `trackedPortions`
    false ⇒ `servingsRemaining` is `null` (untracked batch — see `cookedMealTracksPortions()`).

  Write (inventory — `pantry` field only):
  - `POST /v1/inventory/set-quantity { ingredientId, quantity, unit?, expectedRevision }` —
    absolute set on an EXISTING record only. Unknown `ingredientId` → `404 not_found`. Idempotent
    by construction (absolute set).
  - `POST /v1/inventory/mark-out-of-stock { ingredientId, expectedRevision }` — mirrors
    `correctKitchenStock()`: staple → `stockLevel:'empty'`; non-staple → removed with an EXPLICIT
    tombstone written the same way `writeTombstone('pantry', id)` does client-side (reimplement the
    write, do not skip it — D-071). Already-out/already-removed → `200 { ok:true, unchanged:true,
    ... }`, not an error (chaos test #4).
  - `POST /v1/inventory/mark-in-stock { ingredientId, expectedRevision }` — staples only
    (`stockLevel` → `'full'`). Targeting a non-staple record (whose presence already means in
    stock) → `422 validation_failed` with a message saying why, not a silent no-op.

  Write (ready food — `cookedMeals` field only):
  - `POST /v1/ready-food/record { name, recipeId?, servings, storage, expectedRevision }` — creates
    one record shaped exactly like `_doMarkCooked()`'s output (`id: 'cm_<ts>_<rand>'`,
    `initialPortions`/`portionsRemaining` = `servings`, `cookedDate` = today, local calendar date
    per `docs/DATA_MODEL.md`'s note that this is NOT a UTC timestamp).
  - `POST /v1/ready-food/consume { cookedMealId, servings, expectedRevision }` — decrements
    `portionsRemaining`. `servings` > remaining → `422 insufficient_servings` with the actual
    remaining count attached; nothing is applied. Consuming exactly the remainder removes the
    record via the same tombstoned path `removeCookedMeal()` uses when `useCookedPortion()`'s last
    portion is taken — do not leave a zero-portion record behind.
  - `POST /v1/ready-food/finish { cookedMealId, expectedRevision }` — removes the record regardless
    of servings remaining, mirroring `finishCookedMeal()`.

  Every write response on success: `{ ok:true, revision, <the changed record's new state> }` — the
  brief requires enough structured post-write state for the caller to verify the result without a
  second read.

  Shared error codes (uniform envelope `{ ok:false, error:{ code, message, detail? } }`):
  `unauthorized`, `not_found`, `ambiguous` (reserved — no v1 operation currently triggers it, but
  the code must exist in the contract), `validation_failed`, `revision_conflict` (409, current
  state attached), `insufficient_servings` (422), `infrastructure_error` (502/504, no secrets or
  stack traces in the body).

concurrency + idempotency (implements D-082 — do not redesign):
  - `expectedRevision` is REQUIRED on every write, no exceptions, including `ready-food/record`.
  - Read current doc, compare `expectedRevision` to the live `version` field AND pass
    `currentDocument.updateTime` from that same read as a Firestore REST commit precondition, so
    the check is atomic at the protocol level, not a separate read-then-hope race.
  - On mismatch: `409 revision_conflict`, apply nothing, return current `revision` + current state
    of the specific record(s) the caller asked about so it can decide whether to reread and retry.
  - Every write PATCH uses `updateMask.fieldPaths` scoped to exactly the touched top-level field
    (`pantry` or `cookedMeals`) plus `version` — never a whole-document overwrite. This is a hard
    constraint, not a style preference: the service account has admin-equivalent access, and the
    field mask is what stands between "domain operation" and "arbitrary Firestore CRUD."

auth + secrets (implements D-082):
  - Secrets via `wrangler secret put` only — `BRIDGE_API_TOKEN`, `FIREBASE_SERVICE_ACCOUNT_JSON` (or
    split fields), `TARGET_UID`. None committed, none in `vars` (unlike `recipe-import`'s
    `ALLOWED_ORIGINS`, which is genuinely non-secret).
  - Worker → Firestore auth is the service-account JWT-bearer OAuth2 flow via Web Crypto (no
    `firebase-admin` — it is not Workers-compatible). Cache the exchanged access token in module
    scope for reuse across requests in the same isolate; do not fetch a fresh one per call.
  - The Worker acts ONLY on `TARGET_UID` — no request field can select a different document. There
    is no code path that accepts a caller-supplied uid or Firestore path.

acceptance:
  - [ ] All 8 operations above implemented exactly as specified (paths, request/response shapes,
        error codes)
  - [ ] `inventory_get` / `ready_food_get` return the same canonical data the app itself would
        render — proven by a consistency test, not just an inspection (see below)
  - [ ] No operation accepts an arbitrary Firestore path, collection name, or uid
  - [ ] No secret appears in any response body, log line, or error message
  - [ ] `create_inventory_item` is NOT implemented (out of v1 scope per D-082) — confirm no route
        exists for it
  - [ ] No Plan/Shop/Prep write, no recipe generation, no MCP server, no natural-language parsing
        inside the Worker
  - [ ] `openapi.yaml` documents all 8 operations with request/response schemas and every error
        code above
  - [ ] `workers/conversational-bridge/README.md` documents local setup (emulating or mocking
        Firestore for tests — do not require a live GCP project to run the test suite) and states
        in as many words that this is a local-only candidate, not deployed

chaos test matrix (from the brief — implement all, against a mocked/local Firestore, never a real
  production account):
  inventory: 1) set quantity 5→12 · 2) repeat identical idempotent set · 3) mark milk out of stock
  · 4) mark already-out milk out again (no error, `unchanged:true`) · 5) unknown ingredientId → 404
  · 6) two records with the same display name but different ids — operate on the id given, never
  resolve by name · 7) invalid quantity/unit → 422 · 8) stale `expectedRevision` → 409 · 9)
  simulated concurrent app-side edit between bridge read and bridge write → 409, not a silent
  overwrite
  ready food: 10) record cooked food · 11) consume 1 serving · 12) consume exactly the remainder
  (record removed) · 13) consume more than remaining → 422, nothing applied · 14) retry an
  already-applied consume with the same `expectedRevision` → 409, not double-consumed · 15) unknown
  `cookedMealId` → 404 · 16) finish/remove per existing semantics · 17) stale revision → 409
  auth: 18) missing bearer token → 401 · 19) wrong token → 401 · 20) (only if a second account
  scenario is meaningfully testable given the single-`TARGET_UID` design — otherwise state in
  `CHANGELOG.md` why it's structurally inapplicable, don't fake a test) · 21) a payload that
  supplies an arbitrary Firestore path/collection field → ignored/rejected, never followed · 22)
  malformed JSON body → 400
  failure behavior: 23) a validation error must not partially mutate state (assert via a follow-up
  read) · 24) a failed request leaves state byte-identical to before (assert via a snapshot diff,
  not just "no error thrown") · 25) retry semantics are deterministic — running the same chaos case
  twice produces the same outcome both times

security tests: unauthenticated read rejected · unauthenticated write rejected · malformed
  `Authorization` header rejected · unrecognized/extra fields in a request body are ignored, never
  applied to a protected field (over-posting) · request body size bounded · wrong `Content-Type`
  rejected · no stack trace or secret value ever appears in a 4xx/5xx body

app↔bridge consistency tests (the brief's non-negotiable "no separate bridge truth" requirement):
  Because the Worker cannot run the actual `app.js` in a browser, prove consistency by writing the
  SAME Firestore document shape both paths use and asserting both a bridge read and a reimplemented
  reference read (using `docs/DATA_MODEL.md`'s documented shape, not the Worker's own code) agree.
  At minimum: bridge write → assert the resulting Firestore document, decoded, matches exactly what
  `_doMarkCooked()` / `correctKitchenStock()` / `useCookedPortion()` would have produced for the
  same logical action (name every field, don't assert loosely). If a real local Firestore emulator
  is available and can run in this sandbox, prefer it over a hand-rolled mock for this suite
  specifically, since the whole point is proving fidelity to the real system, not to a
  reimplementation of it — but do not block the whole task on emulator availability; if it can't
  run here, say so explicitly and use the strongest mock you can, documented as a known gap.

constraints:
  - Do NOT deploy this Worker (no `wrangler deploy`, no real secrets set on any live Cloudflare
    account, no live Firebase service-account key generated against the real `meal-prep-f8907`
    project for this task — use a fake/local service-account fixture for tests)
  - Do NOT touch `app.js`, `index.html`, `style.css`, or any existing Playwright test
  - Do NOT modify Firestore security rules
  - Do NOT add `create_inventory_item`, Plan/Shop/Prep writes, MCP, or any AI/LLM call inside the
    Worker
  - Do NOT invent a second tombstone/deletion mechanism — reimplement the D-071 explicit-tombstone
    write for the one path that needs it (`mark-out-of-stock` on a non-staple)
  - Do NOT use `firebase-admin` (not Workers-compatible) — Firestore REST API + Web Crypto only
  - If any acceptance item or chaos case turns out to require a schema/migration change D-082
    didn't anticipate, STOP and set `status: blocked` with the specific gap recorded — do not
    improvise a new persisted field to work around it

verification:
  - [ ] `npm run test:bridge` (or equivalent, added to `package.json`) — full chaos + security +
        consistency suite, exact pass count recorded in `TEST_REPORT.md`
  - [ ] `node --check` (or the Worker-appropriate syntax check) on every new file
  - [ ] `npx wrangler deploy --dry-run --config workers/conversational-bridge/wrangler.jsonc` —
        config is valid, without actually deploying
  - [ ] Existing full local Playwright suite still green (proves nothing in `app.js`/`index.html`/
        `style.css` was touched)
  - [ ] `tools/Verify-Decisions.ps1` and `tools/Check-DocsConsistency.ps1` both run clean or with
        only the pre-existing baseline drift

merge gate:
  This lands at `status: review`, never `done` or `approved` on Codex's own say-so. D-032 red
  zone (auth + new backend + Firestore writes) — Claude reviews, and even a clean PASS stays
  `approved` (held) for explicit human sign-off, same as D-080. Separately, and regardless of the
  code review outcome: production enablement (real secrets, a real deploy, connecting ChatGPT) is
  explicitly OUT of scope for this task and requires its own later approval — do not fold it into
  this task's Definition of Done.

---

<!-- ═══════════════════════════════════════════════════════
     TASK-066 · Conversational Bridge Production Enablement
     Risk: CRITICAL · Execution: Solo (Hard Rule 10 — never chained)
     ═══════════════════════════════════════════════════════ -->

### TASK-066 · Conversational Bridge Production Enablement
status: blocked
blocker (historical evidence review, 2026-12-01): checkpoint A observations are documented but
  unconditional acceptance is unproven. No independently replayable complete production-field
  parity evidence or targeted provisioning-config review was found; bootstrap-token revocation,
  secret-delete capability and update-permission sufficiency remain explicitly unverified.
  TASK-107 corrects local runbook gaps, not these historical/current cloud facts. New live checks
  and checkpoint B need explicit owner authorization; no production action is authorized here.
owner: claude (builder, under the same "Codex unavailable" exception as TASK-065); every production
  gate below needs explicit owner approval — no gate is implied by an earlier one.
source: direct owner briefs 2026-09-28 ("APPROVE TASK-066 PHASE A", then "OWNER INPUTS READY").
depends-on: TASK-065 (code integrated on `main` @ 7a49a3e, STRICT review PASS). TASK-065's own
  scope text already separates code completion from production enablement; this task does not
  reopen, rewrite, or re-status it. (Its status line still reads `review` although the code is
  reviewed, integrated and pushed — under D-032 a clean PASS on red-zone work lands as `approved`
  (held). That bookkeeping is the owner's/reviewer's call and is deliberately NOT changed here.)
files: none in tracked source. Production state only: one dedicated GCP service account, Cloudflare
  Worker `meal-prep-conversational-bridge` and its four Worker secrets. Evidence is recorded in
  this task's `checkpoint A RESULT` below and in `workers/conversational-bridge/README.md` by name,
  never by value.
branch: none — no product/security code changes are permitted in this task. If `workers/
  conversational-bridge/` differs from 7a49a3e in any product or security respect, STOP and require
  a fresh review before any deploy.

objective:
  Make the reviewed TASK-065 Worker real, in two owner-gated checkpoints, without ever exposing a
  credential in chat, docs, logs, or git.

checkpoint A — provision + deploy + READ-ONLY (approved 2026-09-28):
  - Verify live GCP/Firebase/Cloudflare state and prove `TARGET_UID` (do not infer it).
  - Create a NEW dedicated service account with the narrowest practical Firestore role; never
    Owner/Editor, never the existing `firebase-adminsdk` account, never a personal credential.
  - Store `FIREBASE_SERVICE_ACCOUNT_JSON`, `BRIDGE_API_TOKEN`, `TARGET_UID`, `FIRESTORE_PROJECT_ID`
    only as Cloudflare Worker secrets (`wrangler secret put`); no plaintext copy survives.
  - Deploy ONLY workers/conversational-bridge. recipe-import is not touched.
  - Negative auth/security smokes first, then READ-ONLY calls: GET /v1/inventory, GET /v1/ready-food.
  - Compare bridge reads to app canonical state; check logs for credential leakage; document
    rotation / revocation / rollback / emergency stop.
  - HARD BOUNDARY: ZERO bridge write endpoints are called. No ChatGPT. No MCP.

checkpoint A progress (2026-09-28):
  - DONE, read-only: gcloud account `shinyamadasan.co@gmail.com` (project Owner) and project
    `meal-prep-f8907` verified; `TARGET_UID` proven (Firebase Auth resolves it to that same email;
    `users/{uid}` exists in Firestore `(default)`, asia-southeast1). Only pre-existing service
    account is the standard `firebase-adminsdk` — not reused.
  - DONE: pre-deploy gates on `main` (no drift from 7a49a3e in workers/, app files, package.json):
    bridge 68/68, recipe-import 9/9, node --check, Verify-Decisions 110/110, diff --check, secret
    scan clean, `wrangler deploy --dry-run` valid (no bindings, no vars).
  - BLOCKED before any credential was created: the Cloudflare API token in this environment
    (`CLOUDFLARE_API_TOKEN`, status active) has no Workers write access — a real `wrangler
    deploy` was denied at `/deployments`. The failed attempt created no new Worker. The
    restricted token's visible scripts list stayed empty afterwards; that did NOT prove the
    account had zero Workers (see the CORRECTION below). No GCP role, service account, key,
    Worker, or Worker secret exists yet.
  - CORRECTION (same day): an earlier version of this note read that observation as "the account
    has zero Workers" (originally recorded as "0 scripts in the account afterwards"). That was
    wrong, and this correction is the authoritative current fact. Later read-only probes showed
    that `meal-prep-recipe-import` already existed and was simply not visible to that token.
    `GET .../workers/scripts` only lists what the token is allowed to see. The live
    `meal-prep-recipe-import` Worker exists (the token got 403 on `workers/services/
    meal-prep-recipe-import` but 404 on nonexistent names; the app's `RECIPE_IMPORT_ENDPOINT`
    answers with the repo's exact `METHOD_NOT_ALLOWED` envelope), and the account's workers.dev
    subdomain (`shinyamadasan`) already exists. Do not treat an empty list as "no Workers".
  - OWNER DECISION (2026-09-28): `workers_dev: true` APPROVED for the bridge, replacing the
    reviewed `false` (which would have given the Worker no URL). Expected endpoint:
    `https://meal-prep-conversational-bridge.shinyamadasan.workers.dev`. The account's workers.dev
    subdomain (`shinyamadasan`) already exists. `preview_urls: false` is set explicitly alongside
    it, so the production hostname is the only public hostname and Version/Preview URLs are
    disabled (not left to Wrangler defaults). NO custom domain, route, or DNS change is part of
    this. The bearer token remains the only gate on that public URL. This is a config-only
    candidate awaiting a targeted re-review; no credential, Worker, or secret is created before
    that review returns PASS.
  - BOOTSTRAP CREDENTIAL PLAN (owner-accepted): a short-lived, single-account Cloudflare token with
    only the minimum Workers script create/deploy permission (Workers Scripts: Edit, or Workers
    product Admin if that is the only form that can create a new Worker). No DNS, Routes, KV, R2,
    billing, cache, security or AI permissions. Accepted limitation: for its short life it has
    Workers-level authority over `meal-prep-recipe-import` too. It is used only for bridge
    provisioning and revoked right after bootstrap. Creating the initially nonexistent Worker
    may require Workers product/account-wide authority (per-Worker scope cannot apply to a Worker
    that does not exist yet). Afterwards a per-Worker maintenance credential scoped to
    `meal-prep-conversational-bridge` only is PREFERRED, but adopted ONLY IF Cloudflare supports
    every maintenance operation actually needed at that narrower scope — deployment AND secret
    maintenance (`wrangler secret put`). Neither has been tested against this account: the
    per-Worker Editor role is documented as updating and deploying an existing Worker, but
    coverage of secret changes was not confirmed in the documentation reviewed. If it does not
    cover them, the fallback (a short-lived broader token
    for secret rotation, or another owner-approved arrangement) is an owner decision, not
    something to assume.

checkpoint A RESULT (2026-09-28) — supersedes the "BLOCKED" and "no Worker/secret exists yet" notes
  above, which stay as history:
  - Worker `meal-prep-conversational-bridge` created from `main` @ 1c213f2 (reviewed source and
    config unchanged; `workers_dev: true`, `preview_urls: false`). Public URL
    `https://meal-prep-conversational-bridge.shinyamadasan.workers.dev`. Version-prefixed preview
    hostnames return 404. No routes, no custom domains, no bindings other than the four secrets.
    (First attempt with the bootstrap token failed because its policy was scoped below product-level
    Admin; the owner edited it to Workers/Admin/Entire Account, the retry succeeded. Nothing was
    created by the failed attempts.)
  - The broad bootstrap Workers-Admin token was used only to create the Worker. All later Cloudflare
    work used a per-Worker Editor token scoped to the bridge: it sees only the bridge and is
    denied (403) on `meal-prep-recipe-import`, and it successfully ran `wrangler secret put` — so
    per-Worker Editor secret installation is now VERIFIED, while `secret delete` is not. Bootstrap
    token revocation could not be inspected with the narrower token: UNVERIFIED (it was set to
    expire 2026-09-28 23:59:59; the owner should confirm it is revoked).
  - GCP (project `meal-prep-f8907`), all new, none pre-existing: service account
    `meal-prep-bridge@meal-prep-f8907.iam.gserviceaccount.com`; project custom role
    `projects/meal-prep-f8907/roles/mealPrepBridgeFirestore` containing EXACTLY
    `datastore.entities.get` and `datastore.entities.update` (no create, delete or list); that role
    is the service account's only project-level binding. One USER_MANAGED key (id
    `13e1ffab597929c27372c13fc04302ffc90722a2`) plus Google's SYSTEM_MANAGED key. The key was
    written to a protected temp file outside the repo, streamed straight into
    `FIREBASE_SERVICE_ACCOUNT_JSON`, then overwritten and deleted (verified gone).
  - Worker secrets present (names only): `BRIDGE_API_TOKEN`, `FIREBASE_SERVICE_ACCOUNT_JSON`,
    `TARGET_UID`, `FIRESTORE_PROJECT_ID`. `TARGET_UID` was proven to resolve to the owner's account.
    `BRIDGE_API_TOKEN` was rotated during the log check and its value was never persisted: nobody
    currently holds a valid bridge token, which is intended — checkpoint B generates a fresh one.
  - Read-only production smoke: no-auth and invalid-bearer requests to `/v1/inventory` and
    `/v1/ready-food` -> 401 (before any secret existed, and again after). Authenticated GET
    `/v1/inventory` -> 200, revision 29473, 97 items; GET `/v1/ready-food` -> 200, revision 29473,
    1 item; both revisions equal the Firestore document `version`, the bridge's sorted pantry names
    matched Firestore exactly, and the cookedMeal id sets matched. Responses carry only
    `ok`, `revision`, `items`.
  - No mutation: Firestore `version` 29473 and `updateTime` 01:48:06 were identical before and after
    all bridge traffic, and a canonical (key-sorted) content hash of pantry/cookedMeals/deletions/
    version was identical across repeated reads. (An earlier "content hash changed" reading was a
    flaw in my first hash, which depended on JSON key order; it changed across three reads with no
    write. The canonical hash was only measured after the first smoke, so it proves stability from
    then on; the pre-smoke proof of no write is the unchanged `version` + `updateTime` and the
    absence of any write path on GET routes.) ZERO bridge writes were performed.
  - Logs: a live `wrangler tail` over four requests (2 x 401, 2 x 200) contained no bearer token
    (valid or canary), no key material, no OAuth token, no `TARGET_UID`, and no response-body
    fields; Cloudflare itself redacts the `authorization` header. The Worker emitted no console
    logs or exceptions.
  - Not re-verifiable with the narrow token: account custom domains and zone routes (403). The
    bootstrap-token checks right after creation showed 0 custom domains, 0 zone routes, and a null
    `routes` field, and only secrets were added afterwards.
  - The `update` path (`datastore.entities.update` alone being sufficient for the reviewed PATCH)
    is deliberately UNTESTED until checkpoint B's first controlled write.
  - Operational runbook (rotate/revoke/disable/emergency stop): `workers/conversational-bridge/
    README.md`, "Operations".

checkpoint B — controlled first write + ChatGPT connection (NOT approved; requires a separate
  explicit owner decision after checkpoint A's evidence is reviewed).

honest scope note (must stay in every doc that describes this): Firestore IAM has no per-document
  restriction. The service-account credential can reach whatever its role allows across the whole
  `meal-prep-f8907` database; the fixed `TARGET_UID` inside the Worker is an APPLICATION-level
  boundary, not an IAM one. Compromise of that key is a larger blast radius than compromise of the
  bearer token alone.

---

<!-- ═══════════════════════════════════════════════════════
     TASK-067 · MCP Feasibility Spike
     Risk: High · Execution: Solo (new remote protocol surface; local-only candidate)
     ═══════════════════════════════════════════════════════ -->

### TASK-067 · MCP FEASIBILITY SPIKE
status: done
owner: codex
source: direct owner approval in the TASK-067 planning-only unblock. This task is intentionally
  not Phase B implementation and does not authorize production enablement.
depends-on: the integrated TASK-065 bridge and completed TASK-066 checkpoint A evidence. TASK-066
  checkpoint B is not a dependency and remains unapproved.
files: workers/conversational-bridge/** (only the MCP adapter, its focused tests, directly required
  dependency metadata, and the bridge README); package.json and package-lock.json only if a root
  test command or dependency lock update is genuinely required; CHANGELOG.md; TEST_REPORT.md;
  TASKS.md status field only after this planning entry lands
branch: task-067 (branch from the verified planning commit on main)

objective:
  Determine whether the owner's actual ChatGPT "Create MCP App" capability can connect to a custom
  remote MCP endpoint and invoke BOTH a read-classified tool and a write-classified tool, while
  both tools remain harmless, stateless probes that perform zero external mutation. Add only a thin
  MCP adapter to the existing conversational-bridge Worker; do not move or duplicate canonical
  meal-prep business rules. This local implementation is a feasibility candidate, not Phase B.

acceptance:
  - [ ] The existing Cloudflare Worker serves a standards-compliant MCP Streamable HTTP endpoint at
        `/mcp`; no second server, process, or backend is introduced.
  - [ ] `tools/list` exposes exactly two model-visible tools: `probe_read` and `probe_write`. No
        real meal-prep tool (`get_inventory`, `get_ready_food`, `set_inventory_item`,
        `mark_inventory_out`, `record_ready_food`, `remove_ready_food`, or equivalent) exists.
  - [ ] `probe_read` accepts no inputs, returns harmless static data equivalent to
        `{ ok:true, probe:"read" }`, and declares `readOnlyHint:true`, `destructiveHint:false`, and
        `openWorldHint:false`.
  - [ ] `probe_write` accepts no inputs, returns harmless static data equivalent to
        `{ ok:true, probe:"write-classified-noop" }`, and declares `readOnlyHint:false`,
        `destructiveHint:false`, `idempotentHint:true`, and `openWorldHint:false`.
  - [ ] Both probes are structurally isolated from Firestore and the existing inventory/ready-food
        domain operations. They make no external network call, write no Cloudflare or durable
        state, alter no file, expose no user data, and perform zero durable or external mutation.
  - [ ] Neither probe depends on or reads `TARGET_UID`, `FIREBASE_SERVICE_ACCOUNT_JSON`,
        `FIRESTORE_PROJECT_ID`, or `BRIDGE_API_TOKEN`.
  - [ ] Existing REST routes retain their current fail-closed bearer-auth boundary and request/
        response behavior. MCP must not make `/v1/inventory`, `/v1/ready-food`, or any REST
        mutation route reachable without their existing reviewed authorization and domain layers.
  - [ ] Focused automated tests prove MCP initialize/handshake success; `tools/list` returns exactly
        the two probes; every annotation above is exact; both tool calls succeed; neither probe
        reaches Firestore, `fetch`, a meal-prep domain operation, or any mutation/state primitive;
        malformed MCP requests and unknown tools fail safely with no secret or stack disclosure.
  - [ ] Existing bridge tests remain green, including explicit REST bearer-auth regression
        coverage for missing and incorrect credentials.
  - [ ] The bridge README records the feasibility contract: this is NOT Phase B; local build/test
        only; no deployment or ChatGPT configuration is authorized by this task.
  - [ ] The README records the later live decision rule without claiming a result: PASS only when
        the owner's real ChatGPT surface connects to a reviewed deployment and invokes BOTH probes;
        FAIL if write-classified invocation is unavailable or the required connection/auth model
        is disproportionately complex. PASS prefers MCP as a thin ChatGPT adapter; FAIL stops MCP
        work and keeps the existing deterministic REST bridge.

constraints:
  - LOCAL IMPLEMENTATION ONLY. Do not deploy, configure ChatGPT, change a production Worker secret
    or bearer, create a Cloudflare token, modify GCP IAM, create a service-account key, access
    production Firestore, add a route/domain, or perform any production write.
  - Phase A remains complete. Production bridge writes and ChatGPT integration remain unapproved.
    `PRODUCTION_WRITE_COUNT` must remain 0 throughout this task.
  - No backend, Supabase, or Firebase migration; no Firebase Functions rewrite; no redesign of the
    canonical bridge/domain logic. MCP is an adapter only.
  - Do not add any real inventory, ready-food, planning, shopping, prep, recipe, or natural-language
    MCP tool. Do not duplicate business rules in the adapter.
  - Prefer the official MCP SDK only if its current Streamable HTTP server approach integrates
    cleanly with the existing Cloudflare Worker runtime. Do not add a second server/process to
    accommodate it; record the exact dependency/runtime choice in `CHANGELOG.md`.
  - Probe code must have no import or call path into `src/firestore.js` or
    `src/operations/{inventory,readyFood}.js`. Tests must prove this isolation with spies/test
    doubles in addition to code inspection.
  - Do not log Authorization headers, bridge bearer values, service-account JSON, OAuth tokens,
    `TARGET_UID`, or Firestore document bodies.
  - Do not touch `app.js`, `index.html`, `style.css`, existing Playwright specs, Firestore rules,
    docs outside the bridge README, or any unrelated worker.
  - If a standards-compliant `/mcp` endpoint cannot coexist safely in the current Worker, or the
    SDK requires a second process/backend or weakens REST auth, set `status: blocked` and record
    the exact incompatibility instead of redesigning the backend.

verification:
  - [ ] Run the focused MCP test file directly; record its exact pass/fail count in
        `TEST_REPORT.md`.
  - [ ] Run `npm run test:bridge`; all existing and new bridge tests pass, with exact counts
        recorded.
  - [ ] Run explicit REST auth regression tests showing missing/wrong bearer credentials still
        fail closed before Firestore or domain access.
  - [ ] Run `node --check` on every changed/new JavaScript file.
  - [ ] Run `npx wrangler deploy --dry-run --config workers/conversational-bridge/wrangler.jsonc`;
        validate only, never deploy.
  - [ ] Run the repo-required `npm test` Playwright suite and record the result; the task must not
        change any app or Playwright file.
  - [ ] Run `tools/Verify-Decisions.ps1` and `tools/Check-DocsConsistency.ps1`; report only the
        pre-existing docs-drift baseline, if any.
  - [ ] Run a secret scan over the diff and changed files (the repo has no dedicated secret-scan
        script), plus `git diff --check`; both must be clean.

merge gate:
  Hand off at `status: review`. A new independent reviewer must return PASS before any deployment.
  Deployment and live ChatGPT testing are a separate, later owner-approved step; this task neither
  authorizes nor performs them.

live result (2026-10-01): PASS — independently reviewed, integrated, and verified on the owner's
  actual ChatGPT "Create MCP App" surface. A bounded production deployment connected successfully;
  `probe_read` returned `{ "ok":true, "probe":"read" }`; write-classified `probe_write` returned
  `{ "ok":true, "probe":"write-classified-noop" }`. Both probes remained stateless and made zero
  Firestore calls; production write count remained 0; no real meal-prep MCP tool was exposed.
decision: MCP is selected as the preferred thin ChatGPT adapter over the existing conversational
  bridge. This closes feasibility only: authenticated real-data MCP reads are not yet implemented,
  Phase-B writes are not complete, and production writes remain unapproved.

---

<!-- ═══════════════════════════════════════════════════════
     TASK-068 · Authenticated MCP Real-Data Read Layer
     Risk: High · Execution: Solo (auth/security + private production data; never chained)
     ═══════════════════════════════════════════════════════ -->

### TASK-068 · AUTHENTICATED MCP REAL-DATA READ LAYER
status: done
owner: codex
source: direct owner governance transition after TASK-067's successful live feasibility result
  (2026-10-01). This is approved Phase B1 only; production writes remain unapproved.
depends-on: TASK-067 (`done`) and TASK-066 checkpoint A's completed read-only production evidence.
  TASK-066 checkpoint B's controlled write is not a dependency and remains unapproved.
files: workers/conversational-bridge/** (MCP adapter/auth/resource-server code, focused tests,
  provider/config integration needed for local implementation, directly required dependency
  metadata/locks, and bridge README); CHANGELOG.md; TEST_REPORT.md; TASKS.md status field only
  during Builder execution. Do not touch app/UI files, existing Playwright specs, Firestore rules,
  another Worker, or unrelated root metadata.
branch: task-068 (branch from the verified planning commit on main)

objective:
  Replace the public feasibility-only MCP probe surface with a standards-compliant, authenticated,
  owner-only MCP read layer that exposes the existing canonical inventory and ready-food read
  semantics to the owner's ChatGPT account. This is Phase B1 and is LOCAL IMPLEMENTATION ONLY.
  The architecture is fixed:

    ChatGPT
        ↓ authenticated MCP (OAuth 2.1; owner + `mealprep:read` required)
    thin MCP adapter
        ↓
    existing reviewed bridge/domain read layer
        ↓
    Firestore (`TARGET_UID` remains server-controlled)

  MCP is an adapter only. The existing REST bridge remains supported with its current bearer-auth
  contract. Do not create a second canonical model or duplicate pantry/ready-food semantics.

model-visible tool contract (exact for Phase B1):
  Canonical inspection established that REST `/v1/inventory` delegates to
  `inventory.listInventory()` and `/v1/ready-food` delegates to `readyFood.listReadyFood()`.
  Expose exactly these two private real-data tools and no write tool:

  - `get_inventory` — no caller-supplied identity/path input; returns the existing inventory read
    shape, including the canonical `revision` and stable `ingredientId` values.
  - `get_ready_food` — no caller-supplied identity/path input; returns the existing ready-food read
    shape, including the canonical `revision` and stable `cookedMealId` values.

  Each tool requires the authenticated owner and `mealprep:read`, reuses the existing reviewed
  Firestore decode + domain-list functions, performs zero mutation, and declares per-tool OAuth
  `securitySchemes` plus `readOnlyHint:true`, `destructiveHint:false`, and `openWorldHint:false`.
  Remove `probe_read` and `probe_write` from the production model-visible surface when these tools
  replace them. Test-only helpers/fixtures may remain only when they are not model-visible.

authentication contract:
  Current official OpenAI MCP authentication guidance is the implementation baseline
  (`https://developers.openai.com/plugins/build/auth`). Before exposing any private data:

  - Use OAuth 2.1 authorization-code flow with PKCE; authorization-server metadata MUST advertise
    `code_challenge_methods_supported` containing `S256`.
  - Publish correct protected-resource metadata at the standards-defined well-known URL and use
    standards-compliant authorization-server/OIDC discovery metadata.
  - Propagate the canonical MCP resource identifier through authorization and token exchange via
    `resource`; bind the resulting credential to that resource/audience.
  - Support a ChatGPT-compatible client identity/registration mode: CIMD is preferred where the
    selected provider supports it cleanly; otherwise use DCR or a compatible predefined OAuth
    client. Record the exact redirect URI and token-endpoint auth method required by that mode.
  - Verify the credential/assertion on EVERY protected tool call: cryptographic signature where
    applicable, exact issuer, expected audience/resource, `exp`, `nbf`, required scope, and owner
    authorization. Do not trust ChatGPT to perform resource-server validation.
  - Declare `securitySchemes: [{ type:"oauth2", scopes:["mealprep:read"] }]` on each real-data
    tool. Unauthenticated or insufficient-scope calls must return protocol-correct HTTP
    `WWW-Authenticate` protected-resource discovery metadata and MCP
    `_meta["mcp/www_authenticate"]` challenge data so ChatGPT can initiate/retry account linking.
  - The selected provider must support the exact production ChatGPT callback/redirect mode shown
    by ChatGPT for this connection; do not guess or hard-code a stale callback.

auth-provider decision gate (do not prejudge):
  Prefer an established OAuth provider over implementing OAuth cryptography/protocol storage from
  scratch. Cloudflare documents Access/Managed OAuth as one available MCP provider direction, but
  it is NOT preselected. Before choosing a provider, record live documentation/test evidence that
  it satisfies ALL requirements above: protected-resource and authorization-server metadata,
  PKCE S256, `resource` propagation and audience binding, ChatGPT-compatible CIMD and/or DCR or a
  predefined client, redirect URI behavior, scope enforcement, owner identity claims, and token /
  forwarded-assertion validation semantics. If Cloudflare Access satisfies the full contract
  cleanly, prefer it because the Worker already runs on Cloudflare. Otherwise use the smallest
  established provider that does. Do not build a home-grown authorization server merely to retain
  a preferred provider. If no candidate can be proven locally/documentarily without a materially
  different architecture, set `status: blocked` with the exact gap rather than guessing.

owner authorization + scope boundary:
  - This is a single-owner personal application. Successful authentication alone is insufficient:
    provider policy should allow only the owner, and the Worker must independently compare a
    configured authorized-owner claim when the provider exposes a stable claim.
  - Prefer an immutable/stable subject identifier over mutable email. Do not hard-code a personal
    subject, email, UID, or other identity in source control; keep provider and owner identifiers
    in secrets/config appropriate to the selected provider.
  - No model/tool input may select an owner, UID, Firebase user document, Firestore collection, or
    Firestore path. `TARGET_UID` remains fixed and server-controlled.
  - Phase B1's only live scope is `mealprep:read`. `mealprep:write` is reserved for a later,
    separately approved phase and MUST NOT be advertised, requested, granted, accepted as a
    substitute, or used by TASK-068's live path.
  - Do not give ChatGPT `BRIDGE_API_TOKEN`, service-account credentials, a static key in tool
    parameters, a secret URL, or an unauthenticated real-data tool.

credential boundary:
  - REST `/v1/*` continues to require the existing `BRIDGE_API_TOKEN` exactly as before.
  - MCP `/mcp` real-data tools use OAuth owner authentication only.
  - A REST bridge bearer MUST NOT authorize MCP. An MCP OAuth credential MUST NOT authorize REST.
  - Exact `/mcp` and required well-known metadata paths may be added/handled deliberately; near
    paths and malformed requests remain fail-closed and expose no private data.

acceptance:
  AUTH DISCOVERY / CHATGPT LINKING
  - [ ] Protected-resource metadata is standards-correct, names the canonical HTTPS MCP resource,
        identifies the selected authorization server, and advertises only `mealprep:read` for B1.
  - [ ] Authorization-server/OIDC discovery is compatible with current ChatGPT requirements;
        PKCE S256 and the selected CIMD/DCR/predefined-client mode are advertised and work in the
        local/provider test seam.
  - [ ] Authorization and token requests preserve `resource`; the resulting token/assertion is
        bound to the expected MCP audience/resource.
  - [ ] Both real tools declare exact per-tool OAuth `securitySchemes` for `mealprep:read` and exact
        read-only/non-destructive/closed-world annotations.
  - [ ] Missing auth and insufficient scope produce correct HTTP and MCP challenge metadata that
        triggers ChatGPT-compatible linking/reauthorization behavior; challenges disclose no secret.

  TOKEN VALIDATION
  - [ ] A valid, correctly signed, unexpired owner credential for the expected issuer, resource /
        audience, and `mealprep:read` passes.
  - [ ] Missing, malformed, invalid-signature, expired, not-yet-valid, wrong-issuer, wrong-audience /
        resource, and missing-scope credentials are each denied before Firestore/domain access.
  - [ ] A validly authenticated non-owner identity is denied before Firestore/domain access.

  AUTHORIZATION / IDENTITY
  - [ ] Authenticated identity deterministically resolves to the one configured owner using a stable
        provider subject where available; source contains no hard-coded personal identity.
  - [ ] Tool schemas reject/omit alternate UID, owner identity, document, collection, and Firestore
        path inputs; over-posting cannot influence server-controlled `TARGET_UID`.
  - [ ] Reordered fields, duplicate/ambiguous claims, or display-name/email changes cannot select a
        different identity or create input-order-dependent authorization.

  REAL READ TOOLS
  - [ ] `tools/list` exposes exactly `get_inventory` and `get_ready_food`; production-visible
        `probe_read`, `probe_write`, and every real write tool are absent.
  - [ ] `get_inventory` uses the existing Firestore read/decode path plus
        `inventory.listInventory()` and preserves the canonical response, revision, and stable IDs.
  - [ ] `get_ready_food` uses the existing Firestore read/decode path plus
        `readyFood.listReadyFood()` and preserves the canonical response, revision, and stable IDs.
  - [ ] Focused tests prove both tools are read-only: no `patchUserDocument`, write operation,
        tombstone mutation, revision increment, or other mutation primitive is invoked.

  CREDENTIAL / ROUTING BOUNDARIES
  - [ ] Existing REST missing/wrong/correct bearer behavior remains green and unchanged.
  - [ ] REST bearer cannot authorize MCP; OAuth credential cannot authorize REST.
  - [ ] Missing/invalid MCP auth cannot expose private data through initialize, tool listing,
        invocation, error details, or a near-path routing variation.
  - [ ] Exact `/mcp`, well-known metadata paths, wrong methods/content types, malformed MCP bodies,
        unknown tools, host/origin validation, and near paths all behave intentionally and safely.

  LOGGING / SECRETS
  - [ ] No OAuth access/refresh token, authorization code, PKCE verifier, service-account material,
        bridge bearer, unnecessary identity claim, `TARGET_UID`, or full private Firestore document
        appears in application logs, responses, thrown messages, snapshots, fixtures, or commits.
  - [ ] Bridge README documents the chosen provider evidence, discovery/redirect/resource contract,
        owner mapping, scopes, credential separation, local verification, deployment plan, rollback /
        revocation considerations, and the still-unapproved production-write gate without claiming
        that live provisioning or deployment occurred.

constraints:
  - LOCAL IMPLEMENTATION ONLY. Do not create a live OAuth/Access application or any other live auth
    resource; do not deploy TASK-068; do not configure production ChatGPT with private tools; do
    not rotate production credentials; do not access production Firestore; do not call any bridge
    or MCP production write; do not change Cloudflare settings, DNS, routes, custom domains, GCP
    IAM, service-account keys, Firebase configuration, or Firestore rules.
  - `PRODUCTION_WRITE_COUNT` remains 0. No TASK-068 path may mutate inventory, ready food,
    Firestore, revisions, or tombstones. Do not expose, implement, wire, or test against production
    any MCP write tool.
  - Preserve the approved architecture: no Supabase/Firebase/backend migration, no Firebase
    Functions rewrite, no direct model-to-Firestore access, no alternate canonical business logic,
    and no duplicate pantry/ready-food read mapping. Existing REST remains supported.
  - Reuse deterministic code for routing, scope checks, claim validation, and protocol transforms;
    do not use an LLM for auth decisions, routing, retries, identity mapping, or data transforms.
  - Production writes remain UNAPPROVED. The first real MCP write requires a separate owner decision
    only after: independent review PASS of this authenticated read layer; successful live OAuth
    linking from the owner's ChatGPT account; successful real inventory and ready-food reads; and
    proof that Firestore version/state remained unchanged.
  - If the selected provider requires a materially broader architecture, cannot enforce the owner /
    scope/resource contract, or cannot interoperate with current ChatGPT OAuth requirements, set
    `status: blocked`; do not weaken authentication or silently switch to static credentials.

verification:
  - [ ] Run focused MCP OAuth discovery/challenge/token-validation tests, including every malformed
        and adversarial credential case above; record exact command and pass/fail count.
  - [ ] Run focused `get_inventory` / `get_ready_food` contract tests against the existing fake
        Firestore/auth seams; prove canonical shapes/revision/IDs and zero write-function calls.
  - [ ] Run explicit REST↔MCP cross-credential and exact/near-path routing regression tests.
  - [ ] Run `npm run test:bridge`; record the exact full bridge pass/fail count.
  - [ ] Run the repo-required `npm test` Playwright suite; TASK-068 must not change app or existing
        Playwright files.
  - [ ] Run `node --check` on every changed/new JavaScript file.
  - [ ] Run `npx wrangler deploy --dry-run --config workers/conversational-bridge/wrangler.jsonc`;
        validate only and do not deploy.
  - [ ] Run the appropriate dependency audit from `workers/conversational-bridge` and record exact
        findings; no unresolved high/critical issue in the introduced auth/MCP dependency path.
  - [ ] Run `tools/Verify-Decisions.ps1` and `tools/Check-DocsConsistency.ps1`; report any existing
        baseline separately from TASK-068-caused failures.
  - [ ] Run `git diff --check` and a secret scan over the complete diff/changed files; both clean.
  - [ ] Complete `SELF_REVIEW.md` and `QA.md` gates before handoff. No production Firestore access
        is required or permitted for any local verification.

merge/deployment gate:
  Hand off at `status: review`. Because this is auth/security/private-data work, a NEW independent
  STRICT reviewer must return PASS before any provisioning or deployment. Only after that PASS may
  a separately authorized bounded step create the required OAuth infrastructure, deploy, connect
  the owner's ChatGPT account, perform authenticated READ-only live verification, and prove the
  Firestore version/state remained unchanged. That later step still may not perform a real write.

---

### TASK-069 · MCP FIRST-WRITE PILOT — authenticated `record_ready_food` write tool (Phase B2A)
status: done
owner: codex
landed: `2026-10-02`, fast-forwarded onto `main` at `2020a1a9b887d42c50344106ff59df2e21c18e4b` after
  independent STRICT PASS (2 fix-first rounds) and explicit owner merge authorization.
deployed: `2026-10-02`, owner-authorized, by Worker version `0b94a570-b196-499a-b411-5e6082060894`
  at 100% production traffic (rollback target `03a9032d-02c9-47a5-95be-524d07c97281`). Live
  verification confirmed the three-way scope split, REST/MCP isolation, and near-path closure all
  landed correctly.
closed: `2026-10-02`, after the owner reports performing the first controlled production write
  through the real ChatGPT connection — revision `29473` -> `29474`, one new `cookedMealId
  cm_1790984064952_501`. **Owner-attested, NOT independently re-verified by this session**: doing
  so would require either the owner's own linked OAuth credential or direct production Firestore
  access, neither of which this session obtained or should obtain. See REVIEW.md and STATUS.md for
  the full record, including the explicit limitation on the inventory-preservation evidence.
source: direct owner governance transition, Phase B2A first-write approval (2026-10-01). This
  approval covers local implementation of exactly ONE real MCP write tool, its tests, and
  documentation. It does NOT authorize deployment, a real production write, additional write
  tools, delete/remove operations, or broad write rollout. The first controlled production write
  remains a separate owner gate after implementation AND an independent STRICT review PASS.
depends-on: TASK-068 (`done`). Builds on its OAuth/MCP read-layer architecture, `mealprep:read`
  scope, and owner-authorization model; does not reopen or weaken any of it.
files: workers/conversational-bridge/** (MCP adapter/auth/resource-server code, focused tests,
  directly required dependency metadata if actually needed, and bridge README); CHANGELOG.md;
  TEST_REPORT.md; TASKS.md status field only during Builder execution. Do not touch app/UI files,
  existing Playwright specs, Firestore rules, another Worker, or unrelated root metadata.
branch: task-069 (branch from the verified planning commit on main)

objective:
  Add exactly ONE authenticated MCP write tool, proving ChatGPT can make one conflict-safe,
  owner-authorized meal-prep mutation without broadening the write surface beyond that single
  tool. MCP remains an adapter only:

    ChatGPT
        ↓ authenticated MCP (OAuth 2.1; owner + `mealprep:write` required)
    thin MCP adapter
        ↓
    existing reviewed `readyFood.recordCookedFood()` domain function (unchanged)
        ↓
    Firestore (`TARGET_UID` remains server-controlled)

  Do not duplicate mutation logic inside MCP; do not invent a new domain operation.

selected first-write operation (do not substitute):
  Canonical inspection of `workers/conversational-bridge/src/operations/readyFood.js` and its
  existing REST route `POST /v1/ready-food/record` (`src/index.js`) confirms `recordCookedFood()`
  is the correct candidate:
  - already typed and validated (name, servings 1-99, storage enum, real-calendar-date
    `cookedDate`)
  - already revision/conflict-guarded at the REST layer (`index.js` requires `expectedRevision`,
    returns `revision_conflict` 409 on mismatch — the same mechanism this tool must reuse, not
    reimplement)
  - pure creation: appends one new `cookedMeals` record; touches no other collection, no existing
    record, and performs no delete/remove/tombstone write
  - reversible through existing product semantics: the owner (or a later, separately approved
    tool) can finish the created batch via the existing `finish` operation
  `consume` and `finish` were considered and rejected for this pilot: both operate on an
  *existing* record (removal or a tombstone-producing decrement) and are strictly more destructive
  than a pure append. Do not select either for Phase B2A.

authorization model:
  Preserve the TASK-068 authentication architecture (Cloudflare Access + OAuth 2.1, PKCE S256,
  owner-subject comparison, `TARGET_UID` fixed, `/mcp` resource/audience unchanged). Introduce
  `mealprep:write` alongside the existing `mealprep:read`. Current code requires generalizing two
  exact-match checks found by live inspection — do not leave either as a silent single-scope
  assumption:
  - `src/oauth.js`: `requireExactAuthorizationScope()` currently requires the request scope be
    *exactly* `mealprep:read` (`"Exactly mealprep:read must be requested."`). Must become a
    deliberate allow-list of supported scope combinations.
  - `src/mcpAuth.js`: `requireMcpReadContext()` currently requires `auth.scope.length === 1 &&
    auth.scope[0] === MCP_SCOPE`. Must accept a write-authorized token for the new write tool
    while continuing to reject a write-only or malformed token for the two existing read tools.
  Supported request sets (verify against current OAuth/MCP client behavior before finalizing — do
  not assume): `mealprep:read`, `mealprep:write`, `mealprep:read mealprep:write`. Any other scope
  string is rejected.
  Hard requirements, matching the TASK-068 scope-rewrite fix (`fe49a3b`, `b585569`) exactly — do
  not reintroduce that defect:
  - Unsupported/malformed scopes are rejected before grant creation.
  - Duplicate scope tokens normalize deterministically (no silent dedup surprises).
  - The original stored authorization request is revalidated before grant creation — no silent
    narrowing or widening of what was actually requested.
  - Consent UI names read vs write authority exactly as requested; a write-capable grant is never
    created from a request that did not include `mealprep:write`.
  - Owner identity, `TARGET_UID`, OAuth resource/audience, and the REST `BRIDGE_API_TOKEN`
    boundary are all unchanged. Do not build a second auth system.

write tool contract:
  Register exactly one new model-visible tool, naming it to match the existing `get_inventory` /
  `get_ready_food` verb_noun convention and the REST route it wraps:

  `record_ready_food` — maps directly to `POST /v1/ready-food/record` / `readyFood.recordCookedFood()`.
  - requires `mealprep:write` (a read-only token must be rejected the same way a missing-scope
    request is rejected today)
  - requires the authenticated configured owner (reuses the existing owner-subject check; no new
    identity path)
  - input: `name`, `servings`, `storage`, `cookedDate`, `recipeId` (optional), `expectedRevision`
    (required) — no UID, document id, collection name, or Firestore path input of any kind
  - calls the existing `recordCookedFood()` plus the existing Firestore read-modify-write path
    exactly as REST does; does not reimplement validation or persistence inside `mcp.js`
  - rejects a stale/missing/malformed `expectedRevision` the same way the REST route does (409
    `revision_conflict` semantics surfaced as a tool error, not silently retried)
  - returns the resulting canonical `get_ready_food`-shaped item plus the resulting `revision`
  - performs exactly one domain mutation per call; never auto-retries a conflict as last-write-wins

mcp write safety annotations:
  - `readOnlyHint: false`
  - `destructiveHint: false` (bounded, non-delete, append-only)
  - `idempotentHint: false` — `recordCookedFood()` mints a fresh random `cm_<timestamp>_<rand>` id
    on every call; two calls made with two different (sequentially valid) `expectedRevision`
    values create two distinct records. Conflict-safety under `expectedRevision` is NOT the same
    property as idempotence; do not claim it is.
  - `openWorldHint: false`
  - No generic "execute"/"patch"/"update document" tool; no caller-selected Firestore field or
    path, under any name.

revision/conflict contract (tests must prove, not just assert):
  - correct `expectedRevision` → success, revision increments by exactly 1, response reports the
    new revision
  - stale `expectedRevision` → `revision_conflict`, zero mutation
  - missing `expectedRevision` → rejected before any Firestore read/write
  - malformed `expectedRevision` (non-integer, negative, string) → rejected before any Firestore
    read/write
  - two concurrent calls racing the same `expectedRevision`: exactly one succeeds, the other gets
    `revision_conflict`; no silent overwrite
  - the tool never reads the current revision internally and silently retries the mutation under
    it — the caller (ChatGPT) is expected to read via `get_ready_food` first and write against
    that known revision

acceptance:
  AUTH
  - [ ] A `mealprep:read`-only grant can still call `get_inventory`/`get_ready_food` and is denied
        `record_ready_food` with correct insufficient-scope challenge metadata.
  - [ ] A `mealprep:write` (or combined) grant can call `record_ready_food`; verify against real
        client behavior (don't assume) whether a write-only grant without `read` is denied the two
        read tools, matching whatever TASK-068 already does for a missing-scope request.
  - [ ] Wrong owner is denied `record_ready_food` the same way it is already denied the two read
        tools.
  - [ ] Missing/wrong/unsupported/duplicate scope tokens are each rejected with the correct error,
        before any grant is created.
  - [ ] Stored-scope revalidation before grant creation still holds (TASK-068's fix is not
        reopened); add a regression test asserting it explicitly for the new scope combinations.
  - [ ] REST `BRIDGE_API_TOKEN` and MCP OAuth credentials remain mutually non-authorizing.

  WRITE TOOL
  - [ ] `record_ready_food` input maps 1:1 onto `recordCookedFood()`'s existing fields; no extra
        field reaches the domain function un-validated.
  - [ ] Correct-revision call succeeds and returns the new canonical item + revision.
  - [ ] Stale-revision call is rejected with zero mutation.
  - [ ] Missing/malformed `expectedRevision`, `name`, `servings`, `storage`, or `cookedDate` is
        rejected before any Firestore write, using the existing validation error shapes.
  - [ ] Exactly one `cookedMeals` record is created per successful call; no unrelated field in the
        user document changes.
  - [ ] The resulting `cookedMealId` is stable and reusable by a later `get_ready_food` call.

  ADVERSARIAL
  - [ ] Caller cannot supply a UID, Firebase user path, or Firestore collection/path in any field;
        over-posting any such field is ignored or rejected, never honored.
  - [ ] Caller cannot reach `consume`, `finish`, or any inventory mutation through
        `record_ready_food`'s input, extra fields, or any other exposed surface.
  - [ ] A transport-level retry of the exact same request (same `expectedRevision`) cannot produce
        a second record — the second attempt observes the already-advanced revision and fails
        `revision_conflict`; it does not silently duplicate.
  - [ ] `tools/list` exposes exactly three tools total: `get_inventory`, `get_ready_food`,
        `record_ready_food`. No delete/remove/clear/patch/execute tool appears anywhere.

  REGRESSION
  - [ ] `get_inventory` and `get_ready_food` behavior, schemas, and annotations are unchanged
        except where scope-check generalization strictly requires touching shared code.
  - [ ] Existing REST `/v1/ready-food/*` and `/v1/inventory/*` mutations are unchanged.
  - [ ] All TASK-068 OAuth/MCP tests remain green; focused new tests are additive, not
        replacements.
  - [ ] No delete/remove MCP tool exists anywhere in the diff, including as a disabled/test-only
        helper that could become model-visible.

constraints:
  - LOCAL IMPLEMENTATION ONLY. Do not deploy; do not alter Cloudflare Access/Zero Trust
    infrastructure; do not create a second OAuth system; do not perform a production Firestore
    read or write; do not reconnect the real ChatGPT plugin; do not add a second write tool.
  - `PRODUCTION_WRITE_COUNT` remains 0 through this task's entire lifecycle, including review.
  - Do not select, implement, or expose `consume`, `finish`, or any inventory write as a
    model-visible tool in this task. One write tool only.
  - Reuse deterministic code for scope checks, routing, and validation; do not use an LLM for
    auth decisions, routing, retries, or data transforms.
  - If the current OAuth/MCP client scope-combination model cannot be verified against real
    ChatGPT/MCP behavior, or if generalizing the two exact-match scope checks would require
    materially weakening either, set `status: blocked` with the exact gap rather than guessing.

verification:
  - [ ] Run focused new scope-combination + write-tool-auth tests covering every AUTH/ADVERSARIAL
        case above; record exact command and pass/fail count.
  - [ ] Run focused `record_ready_food` contract tests against the existing fake Firestore/auth
        seams; prove the revision/conflict matrix above.
  - [ ] Run `npm run test:bridge`; record the exact full bridge pass/fail count (must be ≥
        TASK-068's 95 passing plus the new focused tests, 0 regressions).
  - [ ] Run the repo-required `npm test` Playwright suite; this task must not change app or
        existing Playwright files.
  - [ ] Run `node --check` on every changed/new JavaScript file.
  - [ ] Run `npx wrangler deploy --dry-run --config workers/conversational-bridge/wrangler.jsonc`;
        validate only, do not deploy.
  - [ ] Run the appropriate dependency audit from `workers/conversational-bridge`; no unresolved
        high/critical issue in the touched auth/MCP dependency path.
  - [ ] Run `tools/Verify-Decisions.ps1` and `tools/Check-DocsConsistency.ps1`; report any existing
        baseline failure separately from anything this task caused.
  - [ ] Run `git diff --check` and a secret scan over the complete diff/changed files; both clean.
  - [ ] Complete `SELF_REVIEW.md` and `QA.md` gates before handoff. No production Firestore access
        is required or permitted for any local verification.

merge/deployment gate:
  Hand off at `status: review`. Because this touches Firestore write capability, OAuth scope
  authorization, and the automation/write surface, this is red-zone under D-032: a NEW
  independent STRICT reviewer must return PASS, and the landing status must be `approved` (held
  for owner merge), never `done` (auto-merge), regardless of how clean the diff looks.
  Implementation review PASS authorizes nothing beyond itself — no deployment, no OAuth
  infrastructure, no production write. The first controlled production write (read current state
  → write once → read back → verify expected revision progression and no unrelated field changes
  → reverse only via existing product semantics if explicitly planned) remains a separate owner
  gate, granted only after this task's STRICT review PASS.

---

### TASK-070 · MCP READY-FOOD CONSUMPTION — authenticated `consume_ready_food` write tool (Phase B2B)
status: done
owner: claude (planning) → codex (on owner build authorization)
hold: PLANNING ONLY. Implementation is NOT authorized by this entry. The owner flips `status:` to
  `codex` (or tells Claude to) to release it to the Builder; until then `Next` will report it as a
  `todo`. Deployment and any production write are separate, later owner gates.
source: direct owner governance transition after TASK-069 `done` (2026-10-02) — "NEXT PHASE —
  READY-FOOD CONSUMPTION MCP TOOL". Lets ChatGPT handle "I ate one serving of the chicken." through
  exactly ONE existing canonical mutation.
depends-on: TASK-069 (`done`), TASK-068 (`done`). Reuses their Worker, OAuth, `mealprep:write`
  scope, owner authorization, `expectedRevision` conflict handling, `TARGET_UID` boundary, and MCP
  adapter pattern. No new infrastructure.
files: workers/conversational-bridge/src/mcp.js (new tool registration + handler, error mapping,
  `TOOL_SECURITY_SCHEMES` entry); workers/conversational-bridge/test/mcp-write.node.js and
  test/mcp.node.js (new focused tests; the existing "exactly three tools" assertion becomes
  "exactly four"); test/oauth-provider-integration.node.js only if its tool-count/scope assertions
  require it; workers/conversational-bridge/README.md; CHANGELOG.md; TEST_REPORT.md; TASKS.md
  status field only during Builder execution. Expected ZERO changes to `src/oauth.js`,
  `src/mcpAuth.js`, `src/index.js`, `src/operations/readyFood.js`, `src/firestore.js`. Do not touch
  app/UI files, Playwright specs, Firestore rules, another Worker, or unrelated root metadata.
branch: task-070 (branch from the verified planning commit on main)

live-inspection findings (verified against `main` @ 669463e, not assumed):
  - Existing typed domain operation: `readyFood.consumePortions(cookedMeals,
    deletionsCookedMeals, { cookedMealId, servings })`.
  - Existing REST route: `POST /v1/ready-food/consume` (route name `readyFood.consume`); body
    schema `required: [cookedMealId, servings, expectedRevision]`, `optional: []`.
  - Input contract: `servings` must be a JS number, whole 1..99 (`validateServings`, floored);
    `cookedMealId` matched by `String(m.id) === String(cookedMealId)`.
  - servings remaining > 0 after consume: record kept, `portionsRemaining` decremented,
    `updatedAt` refreshed; write touches `cookedMeals` only; returns the updated item,
    `removed: false`.
  - servings reach exactly 0: the record is REMOVED from `cookedMeals` and an explicit tombstone
    `deletions.cookedMeals[<id>] = <ISO now>` is written (no zero-portion record is left behind);
    write touches `cookedMeals` AND `deletions.cookedMeals`; returns `item: null, removed: true`.
  - Over-consume (`servings > portionsRemaining`): `InsufficientServingsError` (REST 422
    `insufficient_servings`), zero mutation. Untracked batch (no `portionsRemaining`):
    `ValidationError` directing the caller to `finish`. Unknown id: `NotFoundError` (REST 404
    `not_found`).
  - Revision behavior: REST requires integer `expectedRevision >= 0`; mismatch against the doc's
    `version` → `RevisionConflictError` (409), zero write; a successful write advances `version`
    by exactly 1 (`nextVersion: doc.revision + 1`), guarded by `expectedUpdateTime`.
  - Stable-ID behavior: partial consume keeps the same `cookedMealId`; exact-remainder consume
    retires the id permanently (tombstone) — a later `get_ready_food` will no longer list it.
  Invariant held: the existing operation cleanly represents "consume N servings from an existing
  cookedMealId". No new domain operation is needed or permitted.

objective:
  Register exactly ONE new model-visible tool, `consume_ready_food`, mapping 1:1 onto
  `readyFood.consumePortions()` / `POST /v1/ready-food/consume`. The name matches the live domain
  vocabulary (`consumePortions`, route `/consume`) and the existing verb_noun convention
  (`record_ready_food`). MCP remains a thin adapter: do not reimplement consumption, tombstone,
  validation, or persistence semantics in `mcp.js`.

    ChatGPT → authenticated MCP (owner + `mealprep:write`) → thin adapter
      → existing `readyFood.consumePortions()` (unchanged) → Firestore (`TARGET_UID` server-fixed)

  Model-visible surface afterward: `get_inventory`, `get_ready_food`, `record_ready_food`,
  `consume_ready_food` — exactly four. NO `finish` tool, NO inventory write, NO generic mutation
  tool.

tool contract:
  - input: `cookedMealId` (string), `servings` (number), `expectedRevision` (required). Nothing
    else: no UID, document path, collection, arbitrary field, or operation selector. Over-posted
    keys are never honored.
  - flow mirrors `recordReadyFoodTool` and the REST handler exactly: `requireMcpWriteContext` →
    `requireValidExpectedRevision` (reject before any Firestore read) → read doc → compare
    `expectedRevision` to `doc.revision` (mismatch → `RevisionConflictError`, no write, NO retry)
    → `consumePortions(doc.cookedMeals, doc.deletions.cookedMeals || {}, { cookedMealId,
    servings })` → write using the SAME fieldPaths split as REST (`['cookedMeals']` when the
    record survives; `['cookedMeals', 'deletions.cookedMeals']` with
    `fields.deletions = { cookedMeals: ... }` when `removed`) → `nextVersion: doc.revision + 1`.
  - result: `{ ok: true, revision, item, removed }` (item is the updated `get_ready_food`-shaped
    item, or `null` when `removed: true`).
  - error mapping must surface, as tool errors (`isError: true`) with the existing messages:
    `revision_conflict`, `ValidationError`, `NotFoundError`, and `InsufficientServingsError`
    (the current `record_ready_food` catch block only maps the first two plus a generic fallback;
    `NotFoundError`/`InsufficientServingsError` must not collapse into the generic "could not be
    created" message — give this tool its own accurate fallback text).
  - never auto-retries; never re-reads the revision and silently re-applies.

mcp annotations (derived from live semantics, not convenience):
  - `readOnlyHint: false`
  - `destructiveHint: true` — consuming the final serving removes the record and writes a
    tombstone, a meaningful (non-conceptually-reversible-by-the-tool) deletion. Partial
    consumption alone would be non-destructive, but the annotation describes the tool's worst case.
    Do NOT label it `false`. This needs its own annotations constant; `WRITE_ANNOTATIONS`
    (`destructiveHint: false`) must remain untouched for `record_ready_food`.
  - `idempotentHint: false` — replaying a call decrements again (or fails). Retry/replay is
    UNSAFE. Document this in the tool description and README: a transport-level retry with the
    SAME `expectedRevision` is safe only because the first success advanced the revision and the
    replay then fails `revision_conflict`; a replay with a freshly re-read revision consumes
    AGAIN. Conflict-safety is not idempotence.
  - `openWorldHint: false`

authorization:
  ZERO OAuth-layer changes. Reuse `mealprep:write` via `requireMcpWriteContext`.
  `scopesSupported`, `requiredScopes`, `SUPPORTED_MCP_SCOPE_SETS`, owner authorization, and
  stored-consent behavior are untouched. If live implementation evidence shows any change is
  actually required, STOP, set `status: blocked`, and record the exact gap — do not widen the
  OAuth layer on a hunch. A `TOOL_SECURITY_SCHEMES` entry for `consume_ready_food` with
  `WRITE_SECURITY_SCHEMES` is the only auth-adjacent edit expected.

acceptance:
  AUTH
  - [ ] `mealprep:read`-only grant is denied `consume_ready_food` with the same
        insufficient-scope challenge as `record_ready_food`; read tools still work.
  - [ ] `mealprep:write` and combined grants can call it; wrong owner is denied identically to
        the existing tools; REST `BRIDGE_API_TOKEN` and MCP credentials remain mutually
        non-authorizing.
  - [ ] No change to any OAuth scope list, requirement, or consent behavior (diff proves it).

  REVISION / CONFLICT
  - [ ] Correct `expectedRevision` → exactly one canonical consume mutation; revision +1;
        reported revision matches written revision.
  - [ ] Stale `expectedRevision` → `revision_conflict`, zero mutation, no retry.
  - [ ] Missing / non-integer / negative / string `expectedRevision` → rejected before any
        Firestore read or write.
  - [ ] Exact retry with the old revision cannot consume twice (second attempt →
        `revision_conflict`); two racing calls on one revision → exactly one succeeds.

  DOMAIN FIDELITY (via the unchanged domain function)
  - [ ] Partial consume: requested servings subtracted exactly; `servingsRemaining` correct;
        same `cookedMealId`; write touches `cookedMeals` only.
  - [ ] Final-serving consume: record removed, `deletions.cookedMeals[<id>]` tombstone written,
        `removed: true`, `item: null`; both fieldPaths written.
  - [ ] Over-consume → insufficient-servings error, zero mutation. Invalid `servings` (0, 100,
        negative, non-number, NaN) → existing validation error, zero mutation. Untracked batch →
        existing validation error. Unknown `cookedMealId` → existing not-found behavior.
  - [ ] Unrelated `cookedMeals` records, `pantry`, and every other doc field are byte-for-byte
        unchanged after a successful consume.

  ADVERSARIAL / SURFACE
  - [ ] Over-posted `uid`/`path`/`collection`/`operation`/extra keys never reach Firestore or the
        domain function.
  - [ ] `tools/list` exposes exactly four tools: `get_inventory`, `get_ready_food`,
        `record_ready_food`, `consume_ready_food`. No finish, inventory-write, delete, patch, or
        execute tool anywhere in the diff, including disabled/test-only helpers.
  - [ ] Annotations on `consume_ready_food` exactly as specified above.

  REGRESSION
  - [ ] `record_ready_food` behavior, schema, and annotations unchanged; `get_inventory` and
        `get_ready_food` unchanged; REST `/v1/*` behavior unchanged.
  - [ ] All existing OAuth provider and MCP tests remain green; new tests are additive (the single
        "three tools" assertion update is the only permitted edit to an existing assertion).

constraints:
  - LOCAL IMPLEMENTATION ONLY once released. No deployment, no production Firestore read or
    write, no OAuth grant change, no reconnecting the real ChatGPT plugin, no second write tool.
    `PRODUCTION_WRITE_COUNT` stays 0 through the task's lifecycle, including review.
  - Do not redesign consume semantics. If the domain contract proves not to fit (e.g. the
    tombstone path cannot be written through the existing seam), STOP: `status: blocked`.
  - Deterministic code only for auth, routing, validation, retries; no LLM in any decision path.
  - Governance note: TASK-065 still reads `status: review` and sits earlier in the review FIFO.
    It is unrelated and untouched here; if it blocks automated review routing, report separately.

verification:
  - [ ] Focused new tests covering every acceptance line above; record exact command and counts.
  - [ ] `npm run test:bridge` — record exact full pass/fail (must be ≥ the current TASK-069
        baseline plus the new tests, 0 regressions).
  - [ ] `npm test` (Playwright) — task must not change app or existing Playwright files.
  - [ ] `node --check` on every changed/new JS file.
  - [ ] `npx wrangler deploy --dry-run --config workers/conversational-bridge/wrangler.jsonc`
        (validate only, do not deploy).
  - [ ] Dependency audit from `workers/conversational-bridge`; no unresolved high/critical.
  - [ ] `tools/Verify-Decisions.ps1` and `tools/Check-DocsConsistency.ps1`; report baseline
        failures separately.
  - [ ] `git diff --check` and secret scan clean; `SELF_REVIEW.md` and `QA.md` gates complete.

merge/deployment gate:
  Hand off at `status: review`. Red-zone under D-032 (Firestore write capability, tombstone/
  deletion machinery, write-tool surface): a NEW independent STRICT reviewer must return PASS and
  the landing status must be `approved` (held for owner merge), never `done`. Review PASS
  authorizes nothing beyond itself — deployment and the first controlled production consume are
  separate owner gates, and that first production consume must be planned as irreversible if it
  takes the final serving (tombstone), so it should target a disposable record created via
  `record_ready_food` first.

---

### TASK-071 · consume_ready_food mealConsumptions parity
status: done
owner: claude (planning) → codex (implementation)
risk: STRICT (red-zone, D-032): canonical append-only history, cross-field atomic persistence,
  destructive final-serving path, stable event identity, revision/concurrency semantics,
  Firestore field-mask expansion.
source: owner "TASK-071 — MCP CONSUME PARITY WITH mealConsumptions" (2026-10-03). Supersedes the
  earlier uncommitted `set_inventory_quantity` TASK-071 plan, which was never committed. That tool
  is the next planned inventory task AFTER this one (no task id reserved yet).
depends-on: TASK-069, TASK-070 (both `done`).
files: workers/conversational-bridge/src/operations/readyFood.js (canonical operation);
  src/firestore.js (read mask + `mealConsumptions` decode); src/index.js (REST consume route uses
  the canonical op); src/mcp.js (adapter delegates to the canonical op); test/operations.node.js,
  test/firestore.node.js, test/mcp-consume.node.js, test/mcp.node.js, test/consistency.node.js
  and test/support/* only as needed; workers/conversational-bridge/README.md; CHANGELOG.md;
  TEST_REPORT.md; TASKS.md status field. Expected ZERO changes to src/oauth.js, src/mcpAuth.js,
  app UI, OAuth scopes, Cloudflare routing, secrets, dependencies.
branch: task-071 (isolated worktree, from the planning commit on main)

live-inspection findings (verified against `main` @ d81e103):
  - The app's canonical "Used 1" path (`useCookedPortion` -> `recordMealConsumption`) appends one
    immutable fact `{id, cookedMealId, recipeId, mealName, portionsConsumed, consumedAt}` together
    with the batch decrement/removal. Closed six-field schema (`canonicalizeMealConsumption`);
    `portionsConsumed` integer 1..99; id `mc_<crypto.randomUUID()>`; recipeId/mealName snapshotted
    from the batch BEFORE removal. LEDGER_CONTRACT.md + ChronaSense
    MEAL_LEDGER_SOURCE_CONTRACT_V1.md allow `portionsConsumed` 1..99 as ONE fact -> `portionCount`.
  - The bridge `consumePortions()` mutated cookedMeals (+ tombstone) but wrote NO consumption
    fact: MCP/REST consumes were invisible to the Life Ledger. That is the defect.
  - The bridge field mask was `pantry, cookedMeals, deletions, version`; `mealConsumptions` was
    neither read nor written.
  - Exactly one known pre-fix production consume: disposable acceptance record
    `cm_1791045734557_839` (TASK-070 acceptance). NOT backfilled; its fact stays absent.

objective:
  ONE canonical Worker operation owns: validate the batch, resolve the canonical consumed serving
  count, snapshot cookedMealId/recipeId/mealName from the PRE-mutation record, create ONE
  `mealConsumptions` fact (mc_<UUID>, one ISO instant generated once), decrement/remove
  cookedMeals, and tombstone on the final serving. REST `/v1/ready-food/consume` and MCP
  `consume_ready_food` both delegate to it. No second business-logic path, no new MCP tool, no
  contract change to `consume_ready_food` input/result, no OAuth change.

semantics:
  - N servings in one command -> ONE fact, `portionsConsumed` = floored/validated N (2.9 -> 2).
  - Success is ONE update-time-guarded PATCH and ONE revision +1.
    Partial: fieldPaths `cookedMeals`, `mealConsumptions` (+ version).
    Final:   fieldPaths `cookedMeals`, `deletions.cookedMeals`, `mealConsumptions` (+ version).
  - Append-only: existing facts are passed through untouched (no canonicalize/dedupe/reorder);
    exactly one fact appended; a collision-checked new id (<=10 attempts, then fail loud).
  - A present-but-non-array `mealConsumptions` is NOT overwritten: the op fails, zero mutation.
  - Any failure (conflict, validation, not found, insufficient, untracked, persistence) -> zero
    cookedMeals / tombstone / fact change. No retries. No backfill.

acceptance:
  - [ ] Partial, multi-serving (2.9 -> one fact, portionsConsumed=2), final-serving (snapshot taken
        pre-removal, tombstone, item=null/removed=true) all write exactly one fact, correct id
        convention, valid ISO consumedAt, prior facts preserved byte-for-byte, revision +1.
  - [ ] Concurrency: two same-revision calls -> one success, one conflict, exactly one fact, <=1
        tombstone, revision +1 once, no retry.
  - [ ] Stale revision / not found / insufficient / invalid input / untracked / persistence failure
        -> zero new facts, zero mutation.
  - [ ] Field mask gains exactly `mealConsumptions`; REST and MCP share the canonical operation.
  - [ ] Four-tool MCP surface, record_ready_food, reads, OAuth unchanged.

constraints: LOCAL ONLY. No push, deploy, production Firestore access, production consume, OAuth
  change or backfill. Deterministic code only.

verification:
  - [ ] Focused parity, history, final-serving, concurrency, zero-fact tests; `npm run test:bridge`;
        root `npm test` if AGENTS.md requires; `node --check`; `npm audit --omit=dev`; Wrangler
        `--dry-run` only; `tools/Verify-Decisions.ps1`; `tools/Check-DocsConsistency.ps1` with
        baseline comparison; `git diff --check`; delta secret scan; SELF_REVIEW.md; QA.md.

merge/deployment gate:
  Hand off at `status: review`. Red-zone under D-032: independent STRICT review; landing status
  `approved` (held for owner merge), never `done`. Deployment and any production verification are
  separate owner gates.

---

### TASK-072 · MCP STOCK-STATE TOOLS — authenticated `mark_out_of_stock` + `mark_in_stock`
status: done
owner: claude (planning) → codex (on owner build authorization)
hold: PLANNING ONLY. Implementation is NOT authorized by this entry. The owner flips `status:` to
  `codex` to release it. Deployment and any production write/verification are separate owner gates.
risk: STRICT (red-zone, D-032): first pantry WRITE reachable from ChatGPT; one tool can tombstone a
  real inventory row; widens what the existing `mealprep:write` scope can do.
source: owner "NEXT PHASE — FRICTION-FIRST INVENTORY + LEFTOVERS / OUTSIDE-FOOD AUDIT" (2026-10-03),
  selected by chaos-test evidence: "We're out of milk." / "I threw the expired milk away." /
  "I used the last of <non-staple|staple>." / "I restocked the rice." — five chaos cases that need
  ZERO new domain behavior, because both canonical operations already exist and are reviewed.
depends-on: TASK-065 (REST `inventory.markOutOfStock` / `inventory.markInStock` operations are on
  `main`; this task does NOT touch TASK-065's status), TASK-069, TASK-070, TASK-071 (all `done`).
files: workers/conversational-bridge/src/mcp.js (two tool registrations + handlers + error mapping);
  test/mcp-*.node.js (new `mcp-stock-state.node.js`), test/mcp.node.js (tool-list assertion
  four -> six), test/support/* only as needed; workers/conversational-bridge/README.md;
  docs/DECISIONS.md (one addendum to D-082, see constraints); CHANGELOG.md; TEST_REPORT.md;
  TASKS.md status field. Expected ZERO changes to src/operations/inventory.js, src/firestore.js,
  src/index.js REST routes, src/oauth.js, src/mcpAuth.js, app.js/index.html/style.css, OAuth
  scopes, Cloudflare routing, secrets, dependencies.
branch: task-072 (isolated worktree off the planning commit on main)

live-inspection findings (verified against `main` @ 7e6bd12):
  - `operations/inventory.js` already implements `markOutOfStock(pantry, deletionsPantry, {ingredientId})`
    (staple -> `stockLevel:'empty'`; non-staple -> remove + explicit `deletions.pantry` tombstone;
    already-empty / already-tombstoned -> deterministic `unchanged:true` success; staple flag absent
    and category != 'pantry' -> `AmbiguousError`, refuse) and `markInStock(pantry, {ingredientId})`
    (staples only; non-staple -> `ValidationError`; already full -> `unchanged:true`).
  - REST routes `/v1/inventory/mark-out-of-stock` and `/v1/inventory/mark-in-stock` (index.js
    ROUTES) already write via ONE guarded PATCH: `['pantry']` or `['pantry','deletions.pantry']`.
  - The MCP surface is exactly four tools today (get_inventory, get_ready_food, record_ready_food,
    consume_ready_food). No inventory write is reachable from ChatGPT.
  - `mcp.js` error mapping handles RevisionConflict / InsufficientServings / NotFound / Validation
    only. `AmbiguousError` (code `ambiguous`) would fall through to the generic failure string.
    That MUST be mapped explicitly — it is the safety signal for "ask the user", not an outage.
  - The firestore field mask already includes `pantry` and `deletions`; no firestore.js change.
  - Client side effects NOT reproduced (by design, D-082 #4 one-collection rule): the client's
    `correctKitchenStock()` also clears `groceryList[].stocked` receipts and calls
    `syncStapleToGrocery()`. The app's load-time `checkAndReplenishLowStock()` + `saveData()`
    reconciles the grocery list on next open. This is eventual, accepted, and must be documented.

objective:
  Expose the two EXISTING canonical stock-state operations as two thin MCP adapters, with the same
  adapter pattern TASK-069/070 used (auth -> expectedRevision shape -> read -> compare revision ->
  call the canonical operation -> ONE guarded write -> sanitized result). No business logic in
  mcp.js. Two separate semantic tools; NO generic `mutate_inventory`.

tool contracts:
  - `mark_out_of_stock`  input `{ ingredientId: string(min 1), expectedRevision: int>=0 }` (strict).
    Result `{ ok:true, revision, item: inventoryItem|null, unchanged: boolean, removed: boolean }`.
    Annotations: readOnlyHint false, destructiveHint TRUE (non-staple removal tombstones the row),
    idempotentHint TRUE (replay converges: staple already empty -> unchanged; row already
    tombstoned -> unchanged+removed), openWorldHint false.
  - `mark_in_stock`      input `{ ingredientId: string(min 1), expectedRevision: int>=0 }` (strict).
    Result `{ ok:true, revision, item: inventoryItem, unchanged: boolean }`.
    Annotations: destructiveHint false, idempotentHint true. This is the inverse of the staple path
    of mark_out_of_stock and is included so a mistaken "out of" on a staple is reversible through
    the same surface (a non-staple removal is NOT reversible through any tool — say so in the
    mark_out_of_stock description).
  - Descriptions must tell the model: take `ingredientId` ONLY from `get_inventory`; never guess
    or fuzzy-match; if more than one row matches the user's words (e.g. two "chicken" rows) ASK
    which; on `ambiguous` ask the user to set the staple flag in the app; on `revision_conflict`
    re-read before deciding whether to retry; non-staple removal is permanent from ChatGPT.

acceptance:
  - [ ] Tool list is exactly six: get_inventory, get_ready_food, record_ready_food,
        consume_ready_food, mark_out_of_stock, mark_in_stock. Schemas strict; unknown keys
        (uid/path/collection/quantity/unit) rejected before any Firestore read.
  - [ ] Both tools call `inventory.markOutOfStock` / `inventory.markInStock` unchanged; a grep-level
        test proves mcp.js contains no staple classification, tombstone, or pantry-array logic.
  - [ ] Parity matrix, MCP vs REST, byte-identical results and write specs for: staple -> empty;
        staple already empty (unchanged, NO write, NO revision bump); non-staple -> removed +
        tombstone (`deletions.pantry[id]` ISO string, field paths `pantry`+`deletions.pantry`);
        already tombstoned -> unchanged+removed; unknown id -> `not_found`; staple flag absent +
        category not pantry -> `ambiguous` mapped to a distinct, model-actionable message,
        zero write; mark_in_stock on non-staple -> validation error, zero write; already full ->
        unchanged, zero write.
  - [ ] Concurrency: two same-revision calls -> exactly one success, one `revision_conflict`,
        revision +1 once, at most one tombstone, no retry. Stale revision -> zero mutation.
  - [ ] Chaos: duplicate-name rows (two "chicken" rows) — the tool acts on exactly the named id and
        leaves the other row byte-identical; numeric/float pantry ids round-trip through
        `ingredientId`; Firestore persistence failure -> zero mutation, sanitized message.
  - [ ] Auth: read-scope-only token rejected with the write-scope challenge for both tools; no
        token -> 401 challenge; no OAuth/scope/discovery change (mcpAuth.js, oauth.js diff empty).
  - [ ] REST routes and the four existing MCP tools behave exactly as before (existing suites green).
  - [ ] README documents: six tools, the eventual grocery-list reconciliation on next app open,
        the permanence of non-staple removal, and that `mealprep:write` now also covers pantry
        stock-state writes.

constraints: LOCAL ONLY. No push, deploy, production Firestore access, production write, OAuth
  change or secret change. Deterministic code only; no natural-language parsing in the Worker.
  The owner-visible scope decision is RECORDED, not re-litigated: keep the single existing
  `mealprep:write` scope (single-account personal Worker; a new scope would force an OAuth re-link
  and change provider tests) — add a short D-082 addendum stating the scope now spans cookedMeals
  AND pantry stock-state writes. If the Builder believes a separate scope is required, STOP and
  set `status: blocked` rather than deciding. Do not add `set_inventory_quantity`, add/consume
  stock, create-item, or any leftovers/external-meal behavior (separate future tasks).

verification:
  - [ ] Focused new suite + `npm run test:bridge` (record exact pass/fail; must be >= current
        baseline); `node --check` on touched files; `npm audit --omit=dev`; Wrangler `--dry-run`
        only; `tools/Verify-Decisions.ps1`; `tools/Check-DocsConsistency.ps1` with baseline
        comparison; `git diff --check`; delta secret scan; root `npm test` if AGENTS.md requires;
        SELF_REVIEW.md; QA.md.

merge/deployment gate:
  Hand off at `status: review`. Red-zone under D-032: independent STRICT review; landing status
  `approved` (held for owner merge), never `done`. Deployment, ChatGPT tool-list refresh and any
  production acceptance (use a DISPOSABLE staple/non-staple row, never a real one) are separate
  owner gates.

---

### TASK-073 · MCP ABSOLUTE INVENTORY COUNT — authenticated `set_inventory_quantity`
status: done
owner: claude (planning) → claude (builder; owner explicitly directed the build in an isolated
  worktree in the TASK-073 request, same exception TASK-069..072 used) — no Codex relay
risk: STRICT (red-zone, D-032): pantry WRITE from ChatGPT that overwrites a stored quantity.
source: owner "TASK-073 — CONVERSATIONAL INVENTORY QUANTITY RECONCILIATION" (2026-10-04) —
  "I have 7 eggs." / "Chicken is 650g." / "Only 2 cans of tuna left." Absolute count only.
depends-on: TASK-069, TASK-070, TASK-071, TASK-072 (all `done`). Does NOT touch TASK-065's status.
files: workers/conversational-bridge/src/mcp.js (one tool + handler); src/operations/inventory.js
  (ONE additive exported wrapper that enforces the narrower MCP contract and delegates to the
  unchanged `setQuantity`); test/mcp-set-quantity.node.js (new); test/mcp.node.js and
  test/mcp-stock-state.node.js (tool-list assertion six -> seven only); README.md; docs/DECISIONS.md
  (one D-082 addendum); CHANGELOG.md; TEST_REPORT.md; TASKS.md status field.
  Expected ZERO changes to `setQuantity`, REST routes, src/firestore.js, src/oauth.js,
  src/mcpAuth.js, app.js/index.html/style.css, OAuth scopes, Cloudflare routing, secrets, deps.
branch: task-073 (isolated worktree off the release commit on main)

live-inspection findings (verified against `main` @ 959ad21):
  - `inventory.setQuantity(pantry, {ingredientId, quantity, unit})` is existing-row-only
    (NotFoundError otherwise), absolute, `quantity` finite >= 0, optional `unit` that OVERWRITES the
    row unit with no conversion; writes pantry only; no tombstone; always stamps `updatedAt` and
    returns `unchanged:false` — a same-value call is a real write (revision +1), not a no-op.
  - It has NO staple handling: a staple row would silently get a `quantity` while `stockLevel`
    stays authoritative for stocked-ness. REST route `/v1/inventory/set-quantity` stays as is.
  - `classifyStaple()` is module-private to inventory.js, so a wrapper in mcp.js cannot classify
    without duplicating it. The narrower contract therefore lives as a thin exported wrapper in
    inventory.js next to its siblings; mcp.js keeps zero classification logic (same grep-test
    discipline as TASK-072).

contract:
  - Tool `set_inventory_quantity`, input (strict) `{ ingredientId: string(min 1),
    quantity: number > 0 (finite), expectedRevision: int >= 0 }`. NO `unit` input.
  - Result `{ ok:true, revision, item: inventoryItem }`.
  - quantity 0 / negative / non-finite -> rejected; the message points to `mark_out_of_stock`.
    Never translated to out-of-stock inside the tool.
  - Explicit staple row -> ValidationError directing to mark_in_stock / mark_out_of_stock.
    Ambiguous classification (no flag, category != pantry) -> `ambiguous`, refuse (same safety
    signal as TASK-072). Missing id -> `not_found`.
  - Row's existing unit is preserved (wrapper passes no `unit`). No conversion helpers used.
  - One canonical write: ONE guarded PATCH of `['pantry']`; stale revision -> `revision_conflict`,
    zero mutation, no retry. Annotations: readOnly false, destructive false, idempotent per
    verified behavior (decided and recorded in the CHANGELOG entry), openWorld false.
  - Surface after this task is exactly seven tools. No add/consume stock, create-item,
    conversion, shopping, leftovers, or generic mutate tool.

acceptance:
  - [ ] Seven-tool list; strict schema; uid/owner/path/collection/unit/staple/etc. rejected before
        any Firestore access; missing/malformed expectedRevision rejected before Firestore.
  - [ ] Write scope required; read-only / wrong-owner / no-token touch no Firestore;
        oauth.js and mcpAuth.js diff empty.
  - [ ] Valid set: quantity changes, id stable, unit preserved, other rows / cookedMeals /
        mealConsumptions / deletions byte-identical, revision +1.
  - [ ] Zero / negative / NaN-shaped / string / object rejected; staple + ambiguous rejected with
        zero mutation; unknown id `not_found`.
  - [ ] Same-revision race: exactly one success, one `revision_conflict`; stale -> zero mutation;
        persistence failure sanitized, source untouched.
  - [ ] Parity with REST for the same absolute set (state + item); mcp.js contains no classification
        or pantry-array logic; `setQuantity` body unchanged.
  - [ ] Existing six tools and REST behave exactly as before; README documents absolute-only
        semantics, zero -> mark_out_of_stock, no unit input, staple policy, same-value behavior.

constraints: LOCAL ONLY. No merge, push, deploy, production access or production write. No
  natural-language parsing in the Worker. If live source contradicts the staple or unit policy:
  STOP — INVARIANT DIFFERED.

verification:
  - [ ] Focused suite + `npm run test:bridge` (>= baseline); `node --check`; `npm audit --omit=dev`;
        Wrangler `--dry-run` only; `tools/Verify-Decisions.ps1`; `tools/Check-DocsConsistency.ps1`
        vs baseline; `git diff --check`; delta secret scan; root `npm test` if AGENTS.md requires;
        SELF_REVIEW.md; QA.md.

merge/deployment gate:
  Hand off at `status: review`. Red-zone under D-032: independent STRICT review; landing status
  `approved` (held for owner merge), never `done`. Deploy / ChatGPT refresh / production acceptance
  (disposable row only) are separate owner gates.

---

### TASK-074 · Plan recipe preview/details
status: done
owner: owner-directed planning + implementation (Codex)
priority: P1
source: owner "OWNER OVERRIDE + TASK-074 — PLAN RECIPE PREVIEW / DETAILS" (2026-10-06)
owner override (2026-10-06): authorized safe integration, normal push to main, static GitHub Pages release, read-only production verification, and governance closeout. No backend, Worker, MCP, inventory, shopping, or production-data mutation.
files: app.js; style.css; docs/FEATURES.md; tests/plan-persistence-and-picker.spec.js;
  tests/production-smoke-plan-persistence.spec.js (stale edit-mode assertion corrected for details);
  CHANGELOG.md; TEST_REPORT.md;
  TASKS.md status field only during implementation.

live-inspection findings (verified against origin/main @ ce9bbb6):
  - The Add-meals picker is `#batch-picker-modal`, rendered by `renderBatchPickerResults()`;
    search, filters, Added state, and results already remain mounted while another modal opens.
  - Plan batch rows are rendered by `plannedBatchRowHtml()` and resolve recipe identity with
    `findRecipeById(b.recipeId)`.
  - The shared top-level `#recipe-modal` is opened by `openEditRecipeModal(recipeId)` and is an
    editable form (including Save, ingredient removal, and photo controls), not a read-only viewer.
    Reuse this modal in a locked details mode; do not expose editor mutations from Plan inspection.
  - Existing picker and Plan-row inspection handlers target a wrapping `.batch-info` div around a
    title button. Replace these with a semantic title button handler to avoid nested/conflicting
    click targets. Keep `+ Add`, favorite, servings, and remove actions separate.
  - Closing the top-level recipe modal leaves the picker visible underneath; preserve its current
    query/filter/results and do not re-open or re-render it as part of the details close path.

objective:
  Let a user inspect a recipe from the Plan Add-meals picker and This week's batches without
  leaving Plan or changing the plan. Reuse the canonical recipe lookup and existing recipe modal
  in an explicitly read-only details mode. Viewing a recipe is separate from adding it.

acceptance:
  - [x] In the Add-meals picker, the recipe title is a semantic, keyboard-operable button that opens
        the shared recipe modal in a clearly read-only details mode; it shows canonical recipe
        information including ingredients and instructions. It never adds the recipe. The Add,
        Added, and favorite controls retain independent behavior.
  - [x] In This week's batches, the recipe title opens that same read-only details mode by stable
        recipe id. The servings stepper and remove control remain separate and work after viewing.
  - [x] Read-only details hide/disable every recipe mutation control, including save, editable
        fields, ingredient removal, and photo upload/removal. Closing restores the normal editor
        behavior at other existing entry points.
  - [x] Closing details returns to the same picker or Plan view, preserving search, filters, Added
        state, plan membership, and servings. Sequential inspection of multiple recipes works.
  - [x] Inspection leaves recipe data/favorites, weekly-plan membership, servings, inventory,
        shopping, ready food, and MCP state unchanged; inspecting then Add adds exactly one entry.
  - [x] Recipe title activation works by mouse and keyboard with visible focus; there are no nested
        or conflicting click targets. Details modal scrolling works on desktop and narrow/mobile
        viewports without horizontal overflow.
  - [x] `docs/FEATURES.md` describes recipe inspection from the picker and Plan batch list using
        stable anchors; no recipe data-model documentation changes are needed.
  - [x] Focused Playwright cases cover: unadded inspect-close-Add; already-added inspect; search and
        filter return; sequential inspection; Added-state preservation; no duplicate; unchanged
        servings; +/- and remove after viewing; keyboard activation; narrow layout; unchanged
        recipe/inventory/shopping state.

constraints: Reuse `#recipe-modal`; do not create a competing recipe viewer or edit/import/recommend
  recipes. Do not redesign Plan. No conversational planning, MCP tools/state, recipe data model,
  favorites, inventory, shopping, or ready-food mutations. The owner override authorizes only the
  static GitHub Pages release and read-only production verification.
  Keep existing editor entry points and Plan action semantics unchanged.

verification:
  - [x] Run focused `tests/plan-persistence-and-picker.spec.js` coverage and the repo-required
        `npm test`; record exact results in `TEST_REPORT.md`.
  - [x] Complete `SELF_REVIEW.md` and all AI-verifiable `QA.md` checks. Check desktop and narrow
        viewport behavior in Playwright, `git diff --check`, and ensure no domain state changes on
        view-only open/close.

merge/deployment gate: Owner-relayed targeted reviewer PASS; integrated and released on main;
  direct read-only GitHub Pages verification passed. No backend release or production-data writes.

<!-- ═══════════════════════════════════════════════════════
     FFS-V1 · Flexible Food System V1 — wave 1 (PROP-035/036/037 → BQ-027/028/029)
     Risk: Medium · Execution: Solo (one task per Continue; Claude reviews each before the next)
     Build order = dependency order: TASK-080 → TASK-081 → TASK-082. TASK-083 is wave 2 (held).
     Branching: stacked off `ffs-v1` (planning branch). task-080 from ffs-v1; task-081 from the
     reviewed task-080 head; task-082 from the reviewed task-081 head.
     DEPLOY GATE (owner, 2026-11-25): "Do not deploy to production without my approval."
     → No task in this group may be merged to `main`, pushed to `main`, or set to `done`.
       The maximum landing state is `approved` (held). The owner merges.
     Shared context: planning/flexible-food-system-v1/*.md · DECISIONS D-086, D-087.
     Primary objective (owner): versatility — prep, cook fresh, or assemble low-effort meals from
     the SAME kitchen inventory, with no extra admin work and no unnecessary UI complexity.
     ═══════════════════════════════════════════════════════ -->

### TASK-080 · FFS-0 Truthful availability — read path only
status: done
owner: codex
risk: Medium (logic change on read paths; no stock writes). Merge gate: `approved` (owner deploy hold).
source: BQ-027 · PROP-035 · audit-evidence/2026-11-06 F1, F2 · D-086
depends-on: none
branch: task-080-ffs-truthful-availability (from `ffs-v1`)
objective:
  Make every "do we have it?" answer the app SHOWS honest, without changing any stored record and
  without changing how cooking deducts stock. Today empty/0-quantity/expired lots count as in stock
  and substring matching lets "Rice" satisfy "Rice Vinegar" and "Egg" satisfy "Eggplant".
files:
  - app.js (new pure helpers + the read-path call sites listed below)
  - tests/ffs-truthful-availability.spec.js (new)
  - docs/ARCHITECTURE.md, docs/FEATURES.md (short notes; stable anchors only)
  - CHANGELOG.md, TEST_REPORT.md, TASKS.md (status field only)
design (binding):
  1. Add pure helper `ingredientNamesMatch(a, b)` → boolean:
     - normalize both with existing `normalizeIngredientName()` (lowercase, trimmed, singular).
     - match when normalized names are equal; OR the shorter name's word tokens are ALL whole
       words of the longer name AND both names share the same final token (head noun)
       ("jasmine rice" ↔ "rice", "red onion" ↔ "onion");
       OR either name is an `INGREDIENT_DB` alias of the other's canonical entry
       ("chicken" ↔ "Chicken Breast" via aliases).
     - never by raw substring.
  2. Add pure helper `pantryLotAvailable(p)` → boolean:
     - staple (`isStaple(p)`): available unless `stockLevel === 'empty'` (unchanged rule).
     - non-staple: NOT available if `stockLevel === 'empty'`; NOT available if `quantity` is a
       finite number `<= 0`; NOT available if `pantryDaysLeft(p) < 0` (past its date);
       `quantity == null` = unknown → available (unchanged).
  3. Route ONLY these read paths through the two helpers:
     `pantryMatchesForShop` (therefore `isInPantry`, `groceryItemChecked`, Shop "In stock"),
     `getCookableRecipes` (its inner `pantryHas`), and `getExpirySuggestions`
     (name match + lower bound: only `0 <= daysLeft <= 3` lots seed "use soon" suggestions;
     past-date lots are excluded from cooking suggestions).
     Audit every other Home/Cook suggestion helper (`getCookSuggestions`,
     `getWhatShouldWeEatSuggestions`, `getReadyFoodSuggestions`, attention helpers) and list in
     CHANGELOG which availability checks they use; switch any that do raw substring pantry
     matching for availability to the helpers.
  4. DO NOT change `findPantryMatch`, `deductIngredientsForRecipe`, `checkMissingIngredients`,
     `toGrams`, quantity merge, staple replenish, or anything in `workers/`. Those are red-zone
     stock WRITES (audit F3/F4/F9) and are explicitly deferred.
  5. Past-date items must stay visible where they already are (Fridge cards, Attention list).
     Verify the Attention list still surfaces expired items; do not add a new surface.
acceptance:
  - [x] `ingredientNamesMatch`: false for Rice/Rice Vinegar, Rice/Rice Noodles, Egg/Eggplant,
        Corn/Cornstarch, Garlic/Garlic Powder, Black Pepper/Bell Pepper; true for Jasmine Rice/Rice,
        Eggs/Egg, Red Onion/Onion, Chicken/Chicken Breast (alias). Table-driven unit test.
  - [x] `pantryLotAvailable`: 0 g, negative qty, `stockLevel:'empty'`, and past-date non-staple
        lots → false; null-quantity in-date lot → true; staple `low` → true; staple `empty` → false.
  - [x] Audit F1 repro: a 0 g / expired / empty lot no longer auto-ticks its Shop row; a user-ticked
        row (`userSet`) is unchanged; Rice in stock does not tick "Rice Vinegar".
  - [x] Audit F2 repro: an expired raw lot does not appear in "use soon" cooking suggestions; a lot
        with 0–3 days left still does.
  - [x] Cookable tiers no longer count Eggplant as available because Eggs are stocked.
  - [x] Rendering Home, Shop and Fridge with the fixtures leaves `AppState.pantry`,
        `AppState.groceryList` and `AppState.cookedMeals` deep-equal to before (no writes).
  - [x] Cooking a recipe deducts exactly as before (existing deduction tests unchanged and green).
  - [ ] `npm test` green; `npm run test:ledger-contract` green; `node --check app.js`;
        `git diff --check` clean.
constraints:
  - Synthetic fixtures only. No production reads/writes, no live MCP/bridge calls.
  - No new persisted fields, collections, schema/export-version change, framework or dependency.
  - No UI additions in this task. Copy changes only where an existing label would now be wrong.
  - Hard Rules 3–9 apply. Do not touch `saveToFirestore`, `cloudReady`, tombstones, merge,
    `cookedMeals` / `mealConsumption` shapes (ChronaSense contract).
  - Never merge or push to `main`. Never deploy. Stop at `status: review`.
verification:
  - Write the new tests first; show them failing on the base, then green.
  - Full `npm test` (local project) + `npm run test:ledger-contract`; record exact counts.
  - Complete `SELF_REVIEW.md` and AI-verifiable `QA.md` items; note results in TEST_REPORT.md.
  - Commit on the task branch with a descriptive message; push the task branch only.

blocker:
  - The full local suite has one failing legacy assertion in
    `tests/meal-prep-first.spec.js` ("a loose match never deletes unrelated stock"). It expects
    `pantryMatchesForShop('Rice Vinegar')` to return Rice and `isInPantry('Rice Vinegar')` to
    remain true after the vinegar is removed. TASK-080 requires the opposite Shop result.
    The spec is outside the task's file list. Authorize updating those expectations while
    retaining the assertion that correcting the vinegar leaves the Rice record intact.

### TASK-081 · FFS-1 Stock health — read-only inventory review by food class
status: done
owner: codex
risk: Low (render-only). Merge gate: `approved` (owner deploy hold).
source: BQ-028 · PROP-036 (revised by owner 2026-11-25: no universal cutoff) · D-087
depends-on: TASK-080 (uses `pantryLotAvailable`, `ingredientNamesMatch`)
branch: task-081-ffs-stock-health (from reviewed task-080 head)
objective:
  Let the household see which kitchen records may be outdated or inconsistent, judged per food
  class, with three separate signals that are never merged into one verdict. Investigation only:
  nothing is edited, fixed, or deleted by this feature.
files:
  - app.js, index.html, style.css
  - tests/ffs-stock-health.spec.js (new)
  - docs/FEATURES.md, docs/ARCHITECTURE.md (notes)
  - CHANGELOG.md, TEST_REPORT.md, TASKS.md (status field only)
design (binding):
  1. Pure `stockFoodClass(record)` → one of:
     `perishable` (fridge/counter raw food: Protein, Vegetable, Fruit, Dairy, fresh herbs),
     `frozen` (raw lot with `storage === 'freezer'`),
     `pantry-staple` (shelf-stable dry goods: rice, pasta, canned goods, flour, oats …),
     `condiment` (sauces, oils, vinegars, spices, pastes, dressings — keyword map on name and
     `INGREDIENT_DB` entry), `cooked-meal` (records in `AppState.cookedMeals`, READ ONLY).
     Classification order and keyword lists are a single constant `STOCK_CLASS_RULES`.
  2. A single constant `STOCK_REVIEW_POLICY` per class with:
     `reviewAfterDays` (data staleness) and `safetyNote` (food-safety guidance text). Defaults:
     perishable 7 · frozen 90 · pantry-staple 180 · condiment 365 · cooked-meal fridge 4 / freezer 90.
     Food-safety guidance (estimate, never a verdict): perishable = existing shelf-life estimate;
     cooked-meal fridge 3–4 days, freezer quality ~2–3 months; frozen raw = quality, not safety;
     pantry-staple / condiment = rely on the printed date only.
  3. Pure `stockHealthReport(state, todayISO)` → per record, three INDEPENDENT signals:
     a. `expiration` — ACTUAL: printed date (`dateMode === 'expiry'`) in the past →
        "Past printed date (YYYY-MM-DD)". Estimated dates are NOT expiration.
     b. `safety` — ESTIMATE: age since purchase/cook vs the class guidance →
        "Past typical safe window — check it". Never says "unsafe"/"throw away".
     c. `dataStale` — RECORD CONFIDENCE: days since `updatedAt` (fall back to purchase/cook date)
        > class `reviewAfterDays` → "Not updated in N days — still accurate?".
     Plus `consistency` issues: quantity ≤ 0 while not `empty`; negative quantity; null quantity
     on a non-staple with a unit; same-name lots (via `ingredientNamesMatch`) in different units;
     duplicate same-name lots; staple `empty` (needs restock); `stockLevel` full/ok with qty 0;
     cooked meal with no portions remaining (per the app's existing remaining-portions helper)
     still listed as ready food.
  4. UI: one collapsed `<details>` "Stock health" section in the Fridge tab header area, showing
     counts per signal, then grouped lists (class · name · storage · signal text). No buttons that
     edit, fix, delete, restock, or mark anything. Optional "Copy report" (clipboard text) only.
  5. Must not call `saveData()`, `saveToLocalStorage()`, `stampUpdated()` or mutate any record.
acceptance:
  - [ ] Each class is assigned correctly for a fixture of ≥ 15 representative records (incl.
        soy sauce → condiment, rice → pantry-staple, frozen chicken → frozen, spinach → perishable,
        a cooked meal → cooked-meal).
  - [ ] The same record can show expiration, safety and staleness independently; a frozen item
        with an old purchase date shows staleness/quality only, never "past printed date".
  - [ ] No universal cutoff: a 60-day-old condiment is not flagged stale; a 10-day-old perishable is.
  - [ ] Consistency fixtures (0 qty not empty, negative, mixed units, duplicates, empty staple)
        each produce exactly one matching issue.
  - [ ] Opening/closing the section and copying the report leaves `AppState` deep-equal (JSON) to
        before and makes zero `saveData` calls (spy).
  - [ ] No new persisted fields; cooked meals are read, never written (ledger-contract green).
  - [ ] Mobile 390px: no horizontal overflow; section collapsed by default.
  - [ ] `npm test` and `npm run test:ledger-contract` green; `node --check`; `git diff --check`.
constraints:
  - Same as TASK-080. No production data. No auto-cleanup of any kind. No delete affordance.
  - Never merge or push to `main`. Never deploy. Stop at `status: review`.
verification:
  - Tests first (fail on base), then green. Screenshot desktop + 390px into
    feature-evidence/task-081/. Full suite + ledger contract; SELF_REVIEW + QA notes.

### TASK-082 · FFS-2 No-plan grocery — "Fill the gaps" (Kylie's framework, inventory-aware)
status: done
owner: codex
risk: Low (additive Shop card; adds rows only through the existing `buyMissingIngredient`
  path on tap). Merge gate: `approved` (owner deploy hold).
source: BQ-029 · PROP-037 · planning/flexible-food-system-v1/KNOWLEDGE_BASE.md F5 · D-086
depends-on: TASK-080 (availability truth)
branch: task-082-ffs-no-plan-grocery (from reviewed task-081 head)
objective:
  Without any meal plan, show a short, flexible shopping suggestion that tops up the kitchen to
  Kylie Sakaida's no-plan framework, counting what is already available, never suggesting what we
  already have, and preferring ingredients that serve many meals and cooking styles.
files:
  - app.js, index.html, style.css
  - tests/ffs-no-plan-grocery.spec.js (new)
  - docs/FEATURES.md, docs/ARCHITECTURE.md (notes)
  - CHANGELOG.md, TEST_REPORT.md, TASKS.md (status field only)
design (binding):
  1. Constant `NO_PLAN_TEMPLATE` preserving the original framework exactly (source:
     So Easy So Good, "A Plan for When You Don't Have a Plan"):
     proteins 4 (rules: ≥1 low-prep, ≥1 plant-based) · veggies 4 (fresh or frozen, many colors;
     precut is fine) · starches 3 (≥2 whole grain; precooked/frozen OK) · fruits 3 (fresh or
     frozen) · snacks 3 · flavor enhancers 3 · beverages 1–2 (minimal added sugar).
     Each role holds generic candidate names (the book's examples + matching `INGREDIENT_DB`
     items) and attribute keyword lists (`plant`, `lowPrep`, `wholeGrain`, `convenience`).
     The template text shown in the UI is our own short wording with "So Easy So Good" credit.
     No verbatim book prose.
  2. Pure `noPlanRole(name)` maps any pantry/grocery name to a role (INGREDIENT_DB category
     Protein/Vegetable/Grain/Fruit + keyword map for snack/flavor/beverage; Dairy split: yogurt,
     cottage cheese, eggs → protein; milk → beverage; cheese → snack).
  3. Pure `noPlanGaps(state)` → per role: `have` (available lots via `pantryLotAvailable`, deduped
     by `ingredientNamesMatch`), `onList` (unchecked grocery rows), `target`, `short` =
     max(0, target − have − onList), rule status (e.g. "no plant protein yet"), and ranked
     `options` (candidates NOT available and NOT already on the list).
  4. Ranking = versatility first: `ingredientVersatility(name)` = number of household recipes
     using it (via `ingredientNamesMatch`) + number of distinct cooking methods/equipment across
     those recipes + 1 if it fits a quick/no-cook use (assembly/no-cook recipe or book quick
     list); unmet-rule candidates (plant protein, low-prep, whole grain) sort first; ties by
     convenience form. Derived on the fly, never stored.
  5. UI: one collapsed card at the top of Shop: "No plan? Fill the gaps" with one line per role:
     "Proteins 3/4 ✓ low-prep · needs plant-based" and up to 4 option chips. Tapping a chip calls
     the existing `buyMissingIngredient(name)` (one item, one tap). Roles already met show ✓ and no
     chips. No "add all", no auto-add, no plan required, no new navigation.
  6. Works identically with zero `plannedBatches`; does not touch `generateGroceryList`.
acceptance:
  - [ ] With an empty plan and a fixture pantry, roles count available items; 0-qty/expired/empty
        lots do not count (TASK-080 rules).
  - [ ] Never suggests an item already available or already on the grocery list; a role whose
        have + onList ≥ target shows ✓ with no chips (no unnecessary purchases).
  - [ ] Rules surface correctly: no plant protein → plant options first; fewer than 2 whole-grain
        starches → whole-grain options first.
  - [ ] Options are flexible: at least 2 choices per short role when candidates exist; the user
        picks any; picking one decrements that role's shortfall on re-render.
  - [ ] Versatility ranking: with fixtures where "Eggs" are used by 5 recipes across 3 methods and
        "Quail eggs" by 0, Eggs ranks above.
  - [ ] Tap → exactly one grocery row via `buyMissingIngredient`; duplicate tap → existing
        "already on your grocery list" message; no other state changes.
  - [ ] Rendering the card alone leaves `AppState` deep-equal (no writes until a tap).
  - [ ] Card collapsed by default; 390px no overflow; plan-driven grocery generation unchanged.
  - [ ] `npm test` and `npm run test:ledger-contract` green; `node --check`; `git diff --check`.
constraints:
  - Same as TASK-080. No new persisted fields (grocery rows use the existing shape).
  - Never merge or push to `main`. Never deploy. Stop at `status: review`.
verification:
  - Tests first (fail on base), then green. Screenshots desktop + 390px into
    feature-evidence/task-082/. Full suite + ledger contract; SELF_REVIEW + QA notes.

### TASK-084 · FFS-4 Private cookbook recipes: source, original vs adaptation (DEFERRED by owner 2026-11-26)
status: todo
deferred (owner, 2026-11-26): "Defer TASK-084 and full cookbook integration." The 21-recipe pack stays
  private; source references use existing fields (`source`, `highlights`, `adaptationNotes` where the
  import keeps them). Garlicky Roasted Chickpeas dropped from the initial pack (incomplete source).
owner: claude (release to codex after wave 1 review; owner approved PROP-039 rev 2 on 2026-11-25,
  "subject to implementation review after Wave 1")
risk: High (adds optional fields to the Firestore-synced Recipe shape; D-032 red zone).
  Merge gate: `approved` (held). Solo; never chained.
source: BQ-031 · PROP-039 rev 2 · planning/flexible-food-system-v1/IMPLEMENTATION_PLAN.md FFS-4 rev 2
depends-on: none in code (independent of TASK-080..083); released after wave 1
objective:
  Let the household cook selected So Easy So Good recipes directly in the app (ingredients,
  verified quantities, instructions, page reference, original/adapted status) while ALL cookbook
  text stays out of the public repo and the public app bundle. Content arrives only as the owner's
  private recipe data via the existing JSON import.
design (binding at release; refine with the owner's review notes):
  1. Optional Recipe fields, patched on load in `patchMissingNutrition()` (Hard Rule 4):
     `source: { book, author, page, kind: 'original'|'adaptation', verifiedAt, adaptedFrom }`,
     `adaptationNotes: ''`. Absent on all existing recipes → no behavior change.
  2. Originals preserved: `source.kind === 'original'` → content fields read-only in the editor
     (name, ingredients, quantities, instructions, nutrition); favorite / plan / cook still work.
     "Make our version" (existing duplicate path if present, else a small new action) creates a new
     recipe with `kind:'adaptation'`, `adaptedFrom` = original id (quoted, Hard Rule 3), editable,
     with an "Our changes" text field (`adaptationNotes`).
  3. Badges on recipe card + details: "📖 <book> p. <page>" and "Original" / "Our adaptation";
     "Quantities not yet verified" when `verifiedAt` is null.
  4. Categories for FFS-V1 use reuse existing fields (no new taxonomy):
     Cook Now = tag `cook-fresh` · Meal Prep = tags `batch-friendly` / `freezer-friendly` ·
     Quick Eat = effort `assembly` OR equipment `no-cook` (NOT `very-low`: hands-off oven dishes are
     low-supervision, not quick) · Breakfast = category
     `Breakfast` · Snacks = category `Snack` · Sauces & sides = NEW category option `Sauce & Side`
     (added to `#recipe-category` and any category normalizer; the only vocabulary addition).
     One extra Recipes quick-filter chip "📖 Cookbook" (recipes with a `source`). Existing effort,
     time and appliance filters must work unchanged on imported cookbook recipes.
  5. Import/export (JSON) round-trips `source` and `adaptationNotes`; imported text stays inert
     (D-084 escaping). Restore/backup unchanged otherwise.
  6. Leak guards: `.gitignore` adds `*.private.json`, `private/`, `Meal-Prep-private/`; a test fails
     if any tracked file matches `*.private.json`, and if app.js / index.html / sw.js / shared/
     contain any canary phrase hash from a list kept in the test (hashes only, no text).
     Fixtures use invented recipes, never book text.
acceptance (draft):
  - legacy recipes load identical; originals reject content edits; adaptations editable and linked;
    badges render; "Sauce & Side" selectable; Cookbook chip filters; effort/time/appliance filters
    match imported fixture recipes; JSON round-trip preserves fields; leak guard green;
    npm test + ledger contract green; Hard Rules 3–6 respected; 390px clean.
private data (NOT part of this task's commits): the curated recipe import file is prepared by
  Claude outside the repo at Desktop\Meal-Prep-private\cookbook\ and imported by the owner.
  Status 2026-11-25: 21 curated recipes transcribed from PAGE IMAGES (not OCR) across Cook Now 8,
  Meal Prep 8, Quick Eat 5, Breakfast 2, Sauces & sides 3, Snacks 4 (some in two groups);
  20 verified, 1 escalated (Garlicky Roasted Chickpeas: roast step on a missing page). File:
  Meal-Prep-private\cookbook\so-easy-so-good.private.json (outside the repo).

### TASK-086 · FFS-V1 fix: estimated shelf-life dates never make a lot unavailable
status: done
owner: codex
risk: Medium (read-path logic in `pantryLotAvailable`; no write path, no persisted change).
  Merge gate: `approved` (owner deploy hold).
source: TASK-085 preview walkthrough finding (Claude, 2026-11-26) · D-086 addendum · D-087
depends-on: TASK-080, TASK-081, TASK-082 (approved)
branch: task-086-ffs-estimated-dates (from approved TASK-082 head `5b9221c`)
problem (found in the integrated preview with a realistic household):
  `pantryLotAvailable()` treats a lot as unavailable once `pantryDaysLeft()` < 0. For lots without
  a printed date, that day count is an ESTIMATE (purchaseDate + `shelfLifeDays` or the category
  fallback) and the estimate ignores storage. Results: chicken thigh in the FREEZER bought 40 days
  ago is "not available"; "Canned tuna" (Protein fallback = 3 days) is "not available" after 3
  days; onions on the counter vanish after 7 days. Fill the gaps then suggests rebuying food we
  have, and Cook Now tiers list it as missing. This contradicts the owner rule "separate data
  staleness from food safety and actual expiration" (D-087).
objective:
  Only an actual expiration (a printed date, `dateMode: 'expiry'`) can make a lot unavailable.
  Estimated shelf-life windows stay a "check it" safety signal (Fridge badges, Home Attention,
  Stock Health) but never remove a lot from availability.
files:
  - app.js (`pantryLotAvailable` only, plus any comment)
  - tests/ffs-truthful-availability.spec.js and any other spec whose expectation relied on an
    estimated date making a lot unavailable (list each one in CHANGELOG with the reason)
  - tests/ffs-no-plan-grocery.spec.js (new regression rows)
  - docs/ARCHITECTURE.md (availability note), CHANGELOG.md, TEST_REPORT.md, TASKS.md status only
design (binding):
  `pantryLotAvailable(p)`: empty stockLevel → false; staple → true; finite quantity ≤ 0 → false;
  `dateMode === 'expiry'` with a valid printed date before today → false; everything else → true.
  Do NOT change `pantryDaysLeft`, `pantryExpiryInfo`, Fridge cards, Home Attention, expiry badges,
  use-soon suggestions (`getExpirySuggestions` keeps its today..+3 window), Stock Health, or any
  write path (`findPantryMatch`, `deductIngredientsForRecipe`, `checkMissingIngredients`,
  `toGrams`, workers/).
acceptance:
  - [ ] Freezer lot "Chicken Thigh" bought 40 days ago (no printed date) → available; Fill the gaps
        does not suggest Chicken Thigh; Cook tiers do not list it as missing.
  - [ ] "Canned tuna" (Protein, estimated 3-day shelf life) bought 30 days ago → available.
  - [ ] Fridge "Spinach" past its estimated window → still available, AND still shown with its
        estimate warning on the Fridge card / Home Attention and in Stock Health ("safety estimate").
  - [ ] Printed date yesterday → unavailable (unchanged); printed today → available (unchanged);
        0-qty / empty / staple rules unchanged.
  - [ ] Rendering Home, Shop and Fridge leaves `AppState` deep-equal (unchanged guarantee).
  - [ ] Focused specs fail on base where behavior changes, then pass; full `npm test`,
        `npm run test:ledger-contract`, `node --check app.js`, `git diff --check` green.
constraints:
  - Synthetic test data only. No persisted-field change. Never merge or push `main`/`ffs-v1`.
    Never deploy. Stop at `status: review`.
verification:
  - Tests first (red on base), then green. No screenshots needed (no visual change).

### TASK-085 · FFS-V1 integrated owner preview (after TASK-080..084 reviewed)
status: done
checkpoint (2026-11-26, final refinement): integrated household-acceptance preview ready.
  Branch `ffs-v1-refine` = wave 1 + TASK-087/088/089/083-lite, all `approved` (held). Full local
  894/894, ledger contract 13/13 on the merged head. Preview rebuilt from it (private folder),
  seed v2 adds best-before, fridge-check and freezer-quality cases; 8 acceptance checks walked at
  390px; offline verified (only an external font request, blocked by CSP). TASK-084 deferred.
checkpoint (2026-11-26): Wave-1-only preview ready for owner testing, per owner instruction "after
  Wave 1, prepare an integrated preview". Branch `ffs-v1-preview` = TASK-080/081/082/086 approved
  heads. Harness + SCENARIO-GUIDE.md + walkthrough screenshots in the private preview folder.
  Offline verified (no Firebase/Sentry request, CSP blocks all external). Wave 2 (083/084)
  still unreleased; scenario 5 partial until TASK-083.
owner: claude (integration + preview harness; no production code)
risk: Low (no app-code changes; preview is local and offline). No merge to `main`, no deploy.
depends-on: TASK-080, 081, 082 (wave 1) and TASK-083, 084 (wave 2) at `approved`
objective:
  Give the owner one local, offline build of all FFS-V1 work to test five scenarios before any
  release decision: (1) grocery shopping without a meal plan; (2) cooking a fresh, healthy meal
  from available ingredients; (3) batch cooking with minimal supervision; (4) eating a balanced
  meal with almost no cooking; (5) improving the nutritional balance of an existing meal.
design:
  - Integration branch `ffs-v1-preview` = ffs-v1 + reviewed task heads (080 → 084), merged in
    order; full `npm test` + `npm run test:ledger-contract` re-run on the merged head.
  - Preview harness kept OUTSIDE the repo (Desktop\Meal-Prep-private\preview\): copies the app
    files from the merged head, removes the Firebase SDK script tags (so nothing can sign in or
    write to Firestore), adds a visible "PREVIEW — offline, nothing syncs" banner, and seeds
    localStorage with a synthetic household (realistic pantry incl. stale/expired/zero-qty lots,
    a ready-food leftover, no meal plan) plus the private cookbook pack. Served on
    http://127.0.0.1:8765 only.
  - A one-page scenario guide (private folder) with steps and what "good" looks like per scenario.
acceptance:
  - No Firebase network request is possible from the preview (verified in a browser run).
  - Each of the five scenarios is walked through once by Claude in a browser with screenshots.
  - Nothing is merged to `main`; nothing deployed; no production data touched.

<!-- ═══════════════════════════════════════════════════════
     FFS-V1 · Final refinement (owner approval 2026-11-26: findings A, B, C; TASK-083 lite;
     grocery-mode review; TASK-084 deferred; drop Garlicky Roasted Chickpeas)
     Risk: High (TASK-088 touches deletion/tombstone paths) · Execution: Solo, one task per run
     Build order: TASK-087 and TASK-088 are independent (different functions) and may be built in
     separate worktrees; TASK-089 and TASK-083 build on the reviewed TASK-087 head.
     Branching: integration branch `ffs-v1-refine` (= `ffs-v1-preview` + this plan). Each task
     branches from `ffs-v1-refine` (or the head named under the task) and is merged back into
     `ffs-v1-refine` by Claude after review. NEVER `main`.
     DEPLOY GATE (owner): "Maintain the production deployment hold." Max landing state `approved`.
     Decisions: D-086 addendum 2 (matching) and D-088 (expiry signals) are written by Claude in
     the plan commit; Codex does not edit docs/DECISIONS.md in this group.
     Owner objective: maximum food flexibility with minimum decision-making and management.
     Shopping modes (restock / no-plan / planned) are all optional; none becomes mandatory.
     Review of existing capability (Claude, 2026-11-26) — what is NOT being built:
       - Restock essentials already exists: any pantry item can be marked a staple (user-
         configurable, persistent); a staple at Low/Empty auto-adds a "Running low" row to the
         Shop list (`checkAndReplenishLowStock`, `syncStapleToGrocery`); non-staples use
         `INGREDIENT_DB.minStockQty`. No new essentials model.
       - Planned grocery already exists (`generateGroceryList` from the week plan + batches).
       - The three cooking modes already exist as Recipes quick filters (🥗 No-cook / ⚡ Lowest
         effort / 🍱 Batch-friendly) plus Home "Ready to eat" leftovers. No new mode UI.
       - Ready-to-eat already hides leftovers past their safety window (`getReadyFoodSuggestions`).
     ═══════════════════════════════════════════════════════ -->

### TASK-087 · FFS-V1 Cook Now ingredient matching: required vs optional, alternatives, swaps
status: done
owner: codex
risk: Medium (read-path logic; no persisted change, no write path). Merge gate: `approved` (hold).
source: owner approval 2026-11-26 "Approve finding A" + finding D (compound names) · D-086
depends-on: TASK-080/081/082/086 (approved, all in `ffs-v1-preview`)
branch: task-087-ffs-cook-now-matching (from `ffs-v1-refine`)
problem (TASK-085 preview, realistic household + 21 cookbook recipes):
  - Every ingredient line is required, so "Steamed rice, for serving", "Fresh cilantro, chopped,
    for garnish", "(optional)" lines and water push most recipes to "missing 3+".
  - "Canola or avocado oil", "Boneless, skinless chicken breasts or thighs", "Spaghetti,
    bucatini, penne rigate, or rigatoni" only match if a lot contains the whole phrase.
  - "White rice" / "Cooked short-grain white rice" do not match "Jasmine Rice".
  - `ingredientNamesMatch` lets a generic name match an identity-changing compound:
    "Milk" ↔ "Evaporated Milk", "Milk" ↔ "Coconut milk" (shorter-subset + shared head noun).
objective:
  Cook Now tells the truth in three tiers: genuinely cookable now; cookable with a swap you
  already have; needs buying. Optional, garnish and serving lines never block, but are shown;
  missing essential lines are never hidden.
files:
  - app.js: new pure `ingredientLineRole(ing)`, `ingredientAlternatives(name)`,
    `ingredientSwapMatch(a, b)`; `ingredientMatchWords` / `ingredientNamesMatch` (identity-
    modifier guard and the rice family rule only); `getCookableRecipes`; the Home cook pane in
    `renderDashboard` (tier labels/meta only). Every other caller of `getCookableRecipes`
    (`getCookSuggestions`, the Cook-tab / "what should we eat" consumers) must keep working with
    the result shape (add fields, never rename/remove `missing`, `matched`, `total`,
    `missingIngredients`).
  - tests/ffs-cook-now-matching.spec.js (new), plus any existing spec whose expectation changes
    (name each in CHANGELOG with the reason)
  - docs/ARCHITECTURE.md (availability/matching note), CHANGELOG.md, TEST_REPORT.md, TASKS.md status only
design (binding):
  1. `ingredientLineRole(ing)` → 'required' | 'optional' | 'serving' | 'water'.
     - `ing.optional === true` (explicit flag, if a recipe ever has it) → 'optional'.
     - name contains "(optional)" or ", optional" → 'optional'.
     - "for serving", "for garnish", "to serve", "for drizzling", "for squeezing", "for coating",
       "for dipping", "day of serving" + garnish wording → 'serving'.
     - the whole line is water ("Water", "Hot water", "Cold water", "Ice water", "Water, plus
       more") → 'water'. "Veggie broth or water" is NOT water-only; it is required with
       alternatives (water satisfies it).
     - Everything else, including salt, pepper and spices, is 'required'. No assumed pantry.
  2. `ingredientAlternatives(name)` → array of candidate names. Strip notes after the first
     comma that is not part of a leading descriptor run (reuse the `ingredientMatchWords`
     segment logic), drop parentheticals, then split on " or " and list commas:
     "Canola or avocado oil" → [canola oil, avocado oil]; "Vegetable or chicken broth" →
     [vegetable broth, chicken broth]; "Boneless, skinless chicken breasts or thighs" →
     [chicken breasts, chicken thighs]; "Soft or silken tofu" → [soft tofu, silken tofu];
     "Spaghetti, bucatini, penne rigate, or rigatoni" → [spaghetti, bucatini, penne rigate,
     rigatoni]; "Greek yogurt or sour cream" → [greek yogurt, sour cream]; "Veggie broth or
     water" → [veggie broth, water]. Shared-noun rule: when one side is a single word and the
     other side has ≥ 2 words, distribute the other side's head noun (suffix: "canola" +
     "oil") or leading noun (prefix: "chicken" + "thighs"). A line with no "or" → [name].
     A line satisfied by any alternative counts as matched; "water" as an alternative is always
     satisfied.
  3. Identity-modifier guard in `ingredientNamesMatch`: the shorter-subset rule must NOT match
     when the longer name's extra words include an identity-changing modifier:
     evaporated, condensed, coconut, almond, oat, soy (as a milk/sauce qualifier, i.e. "soy
     milk"), powdered, cream (as in "cream cheese" is already a different head; keep it so),
     peanut (peanut butter vs butter), sour (sour cream vs cream), sweetened, vinegar-bearing
     heads stay separate as today. Keep the list as one const near `ingredientMatchWords`
     with a comment. INGREDIENT_DB aliases still win (an alias pair always matches).
  4. Rice family rule: for head noun "rice", the descriptors white, steamed, cooked, plain,
     leftover, day-old, short-grain, medium-grain, long-grain (and "short-, medium-, or
     long-grain") are ignored when matching, so "White rice", "Steamed rice", "Cooked
     short-grain white rice", "Rice (short-, medium-, or long-grain)" all match "Jasmine Rice".
     "Brown rice", "wild rice", "rice vinegar", "rice noodles", "rice flour" do NOT match
     "Jasmine Rice" (vinegar/noodles/flour are different heads; brown/wild are swaps — see 5).
  5. `ingredientSwapMatch(recipeName, lotName)`: same final head noun, both names have ≥ 1
     qualifier, no identity-modifier on either side, and `ingredientNamesMatch` is false.
     Examples that ARE swaps: "Brown rice" ↔ "Jasmine Rice"; "Cheddar cheese" ↔ "Parmesan
     cheese"; "Red onion" ↔ "Onion"? NO — that is already a subset match (have). Examples that
     are NOT swaps: "Rice vinegar" ↔ "Jasmine Rice" (different head); "Evaporated milk" ↔
     "Milk"; "Coconut milk" ↔ "Milk". Swaps are only for Cook Now tiering, never for "have".
  6. `getCookableRecipes()` per recipe, required lines only (water lines skipped, optional and
     serving lines reported separately): each required line is `have` (any alternative matches
     an available lot via `ingredientNamesMatch`), `swap` (no have, but an alternative swap-
     matches an available lot; record `{ need, use }`), or `missing`.
     Result adds: `requiredTotal`, `swaps: [{ need, use }]`, `optionalMissing: [names]`,
     `tier: 'ready' | 'swap' | 'buy'` (ready = 0 missing, 0 swaps; swap = 0 missing, ≥ 1 swap;
     buy = 1–2 missing). Keep `missing` = number of missing REQUIRED lines and
     `missingIngredients` = their names (existing consumers). Keep the existing inclusion rule
     shape: include when missing ≤ 2 and at least one required line is have.
     Recipes with fewer than 2 required lines are skipped as today.
  7. Home "Cook this" pane tiers: "Can cook now" (tier ready, meta "All ingredients ✓", plus
     "· no garnish" style is NOT needed — show "+ optional: cilantro" only when optionalMissing
     is non-empty, max 2 names); "Cook with a swap" (meta "use Jasmine Rice for Brown rice");
     "Missing 1 ingredient" / "Missing 2 ingredients" (unchanged, Buy button unchanged). Three
     rows per tier max, as today.
acceptance:
  - [ ] Line roles: "Steamed rice, for serving" → serving; "Fresh cilantro, chopped, for
        garnish" → serving; "Chili oil (optional)" → optional; "Hot water, plus more if
        needed" → water; "Kosher salt" → required; "Veggie broth or water" → required and
        satisfied with no broth in stock.
  - [ ] Alternatives: each example in design 2 produces exactly the listed names (order free).
  - [ ] Have/matching: "White rice", "Steamed rice", "Cooked short-grain white rice",
        "Rice (short-, medium-, or long-grain)" ↔ "Jasmine Rice" true; "Canola or avocado oil"
        satisfied by "Canola Oil"; "Boneless, skinless chicken breasts or thighs" satisfied by
        "Chicken Thigh".
  - [ ] Never match: "Rice vinegar" ↔ "Jasmine Rice"; "Rice" ↔ "Rice Vinegar"; "Milk" ↔
        "Evaporated Milk"; "Milk" ↔ "Coconut milk"; "Butter" ↔ "Peanut Butter"; "Cream" ↔
        "Sour Cream"; "Brown rice" ↔ "Jasmine Rice" is NOT a have (it is a swap).
  - [ ] Existing TASK-080 matching cases still pass unchanged (tests/ffs-truthful-availability).
  - [ ] Tiering with a synthetic pantry: a recipe whose only gaps are garnish/serving/optional
        lines is tier ready and lists them as optionalMissing; a recipe needing "Brown rice"
        with only Jasmine Rice is tier swap with `{ need: 'Brown rice', use: 'Jasmine Rice' }`;
        a recipe missing one required spice is tier buy with missing 1 — the spice is never
        hidden; an expired-printed-date lot is still missing (D-086).
  - [ ] Home cook pane renders the swap tier and the optional note at 390px without overflow;
        `getCookSuggestions` and the other consumers still render.
  - [ ] Rendering Home leaves `AppState` deep-equal.
  - [ ] Focused specs fail on base where behavior changes, then pass; full `npm test`,
        `npm run test:ledger-contract`, `node --check app.js`, `git diff --check` green.
constraints:
  - No persisted-field change, no recipe data change, no write path (`findPantryMatch`,
    `deductIngredientsForRecipe`, `checkMissingIngredients`, workers/) touched.
  - Synthetic test data only; no cookbook text in tests (use invented ingredient lines of the
    same shapes). Never merge or push `main`/`ffs-v1`/`ffs-v1-refine`. Never deploy. Stop at
    `status: review`.
verification:
  - Tests first (red on base), then green. Screenshots desktop + 390px of the Home cook pane
    showing all three tiers into feature-evidence/task-087/.

### TASK-088 · FFS-V1 Food availability and deletion safety: expired vs check vs stale
status: done
owner: codex
risk: High (deletion paths, tombstones, a new optional synced pantry field; D-032 red zone).
  Solo build. Merge gate: `approved` (hold).
source: owner approval 2026-11-26 "Approve finding B" · D-086 addendum · D-087
depends-on: TASK-086 (approved)
branch: task-088-ffs-expiry-deletion-safety (from `ffs-v1-refine`)
problem:
  Home Attention "Expired" and **Remove expired (N)** (`collectAttentionItems`,
  `removeAllExpired`) and Fridge **Clear expired** (`getExpiredPantryItems`,
  `clearExpiredPantryItems`) use `pantryDaysLeft() < 0`, which for purchase-mode lots is an
  ESTIMATE. In the preview, frozen chicken and canned tuna (estimate only) were offered for bulk
  deletion, and the confirm dialog does not name the records. Owner rule: never delete records
  solely because of estimated shelf life or staleness.
objective:
  Three separate signals, never merged: (1) Expired = a printed use-by/expiry date has passed
  (or a cooked meal is past its fridge safety window); (2) Check = an estimate has passed or a
  printed best-before date has passed — quality/safety unknown, the user decides; (3) Stale =
  record not updated (Stock Health only, unchanged). Only (1) can ever be bulk-removed, and only
  after a confirmation that lists every record by name. Perishable food in "Check" needs a
  one-tap confirmation before it is recommended for eating.
files:
  - app.js: new pure `pantryDateSignal(p)` → { kind: 'expired' | 'check' | 'use-soon' | null,
    daysLeft, printed, bestBefore }; `collectAttentionItems` (adds a `check` bucket);
    `renderDashboard` Home Attention block; `removeAllExpired`; `getExpiredPantryItems` /
    `clearExpiredPantryItems` / `renderPantryClearExpiredButton`; `pantryLotAvailable`
    (best-before rule only); Fridge card badge text for check items; the add/edit pantry modal
    date section (one optional select); `getCookableRecipes` ONLY to attach `needsCheck` names
    (coordinate: TASK-087 edits the same function — keep this to one added field computed from
    the lots that satisfied a line; Claude resolves the merge).
  - index.html (the select in the pantry modal), style.css (check tag; no new `:root`)
  - tests/ffs-expiry-deletion-safety.spec.js (new) + affected specs (name each in CHANGELOG)
  - docs/DATA_MODEL.md (new optional field), docs/ARCHITECTURE.md, CHANGELOG.md, TEST_REPORT.md, TASKS.md status only
design (binding):
  1. Optional pantry field `printedDateKind`: 'use-by' | 'best-before' | absent. Only meaningful
     when `dateMode === 'expiry'`. Absent = treat as use-by (today's behavior). Set only by the
     user via a select ("Use by / expiry" default, "Best before") next to the printed-date input
     in the add/edit pantry modal. Never written by any automatic path; never back-filled.
  2. `pantryDateSignal(p)`:
     - printed date (dateMode 'expiry') past and kind ≠ best-before → 'expired'.
     - printed best-before past → 'check' (wording: "Best before passed — check it").
     - purchase-mode estimate past → 'check' ONLY for food class perishable (fridge raw / fresh,
       via `stockFoodClass`); frozen, pantry-staple and condiment classes → null on Home/Cook
       (their estimate is a quality note that stays in Stock Health and on the Fridge card as
       today). Wording: "Estimated window passed — check it".
     - within FRESHNESS_WARN_DAYS → 'use-soon' (unchanged behavior).
     - Kept-today (`keptOn === todayISO()`) suppresses 'check' and 'expired' from Home as today.
  3. Cooked meals: past fridge safety window → 'expired' (unchanged); freezer past quality
     window → 'check' (not expired, never bulk-removable).
  4. Home Attention: "Expired" bucket = signal 'expired' only (per-row Keep/Remove unchanged).
     New "Check" bucket (estimate/best-before): per-row **Still good** (= existing
     `keepAttentionItem`, sets keptOn today) and **Toss** (= existing single
     `removeAttentionItem`, explicit user choice on one named row). No bulk action on Check.
     Summary chip text includes "N to check".
  5. Bulk removal (`removeAllExpired`, `clearExpiredPantryItems`): input = signal 'expired' only.
     The confirm dialog lists every record by name with its printed date (or "cooked <date>")
     — escaped, scrollable when long — and states "Estimated dates and best-before items are
     not included." Button "Remove N". Each removal keeps the existing explicit tombstone +
     `snapshotIdBaseline()` + `saveData()` sequence exactly (MASS_DELETE_GUARD contract). The
     Fridge "Clear expired" button is hidden when there are no 'expired' records.
  6. `pantryLotAvailable`: printed best-before past → available (quality, not safety); every
     other rule unchanged (use-by/absent past → unavailable).
  7. Recommendation confirmation: a lot with signal 'check' (perishable estimate or best-before)
     that is not kept today is "needs check". `getCookableRecipes` adds `needsCheck: [lot names]`
     for lines satisfied only by such lots; Home cook rows then show "check Spinach first"
     instead of "All ingredients ✓" and are never labelled ready without it. Ready-to-eat stays
     as is (already hides past-window leftovers). `getExpirySuggestions` ("use before it
     expires") must not suggest recipes for 'expired' lots (already true) and must label
     'check' lots "check first" if it surfaces them.
  8. No automatic deletion, no automatic date change, no automatic field write anywhere.
acceptance:
  - [ ] Frozen chicken (purchase 40 days, freezer) and canned tuna (purchase 30 days): not in
        Expired, not in Check, not in any bulk removal set; still available.
  - [ ] Fridge spinach past its estimate: in Check with Still good / Toss; not in any bulk set;
        Cook Now rows using it say "check Spinach first"; after Still good, the note disappears
        for today and nothing else changed except `keptOn`/`updatedAt` on that record.
  - [ ] Printed use-by yesterday → Expired, unavailable, included in bulk removal; printed
        best-before yesterday → Check, available, excluded from bulk removal; lot without
        `printedDateKind` and printed date yesterday → Expired (backward compatible).
  - [ ] Bulk confirm dialog names every record that will be removed (test asserts the exact
        list) and Cancel removes nothing; Confirm removes exactly that list, writes one
        tombstone per id, and no other record changes (deep-equal on the remainder).
  - [ ] Fridge Clear expired: same rules and same named confirmation.
  - [ ] Cooked meal past fridge window → Expired; frozen soup past quality window → Check only.
  - [ ] The pantry modal select round-trips `printedDateKind` through save, reload, Firestore
        payload shape (field present only when set), import/export; old records without it load
        unchanged; no migration writes.
  - [ ] Rendering Home, Fridge and Shop leaves `AppState` deep-equal.
  - [ ] Focused specs fail on base where behavior changes, then pass; full `npm test`,
        `npm run test:ledger-contract`, `node --check app.js`, `git diff --check` green.
constraints:
  - Do not change `writeTombstone`, `snapshotIdBaseline`, `recordLocalDeletions`, the
    MASS_DELETE_GUARD, `saveData`, `saveToFirestore`, the `cloudReady` guard, cooked-meal write
    paths, or workers/ (ChronaSense ledger contract). Synthetic data only.
  - Never merge or push `main`/`ffs-v1`/`ffs-v1-refine`. Never deploy. Stop at `status: review`.
verification:
  - Tests first (red on base), then green. Screenshots desktop + 390px: Home Attention with
    Expired + Check, the named bulk-confirm dialog, the pantry modal select →
    feature-evidence/task-088/.

### TASK-089 · FFS-V1 Fill the gaps polish: categories, whole grain, near-twins, variety
status: done
owner: codex
risk: Medium (render + suggestion logic; grocery rows use the existing shape). Gate: `approved`.
source: owner approval 2026-11-26 "Approve finding C" + "Refine the grocery system" (B: rotate
  for variety, fewer choices) · TASK-082 review follow-ups
depends-on: TASK-087 (identity-modifier guard and `ingredientSwapMatch` are reused)
branch: task-089-ffs-fill-gaps-polish (from the reviewed TASK-087 head)
problem:
  - 31 template candidates are not in INGREDIENT_DB, so `buyMissingIngredient` files them under
    "Pantry" (e.g. Frozen Blueberries, Pretzels, Herbal Tea).
  - "Starches 4/3 ✓ · needs whole grain" shows no chips: options are only computed when the
    count is short, not when a rule is unmet.
  - Near-twins: it can suggest "Mixed Berries" when "Frozen Blueberries" is on the list, or a
    second cheese when one is in stock.
  - The same top 4 chips every time; no way to ask for something different.
objective:
  Fill the gaps stays one collapsed card with ≤ 4 chips per short role, files every item in the
  right Shop category, shows whole-grain chips when that rule is unmet, never suggests a near-
  twin of what you have or listed, and offers one "Different ideas" control for variety.
files:
  - app.js: `NO_PLAN_TEMPLATE` (add `category` per role), `noPlanGaps`, `renderNoPlanGrocery`,
    `buyMissingIngredient` (category fallback only); index.html only if the card needs the button
    host; style.css (chip wrap, no new `:root`)
  - tests/ffs-no-plan-grocery.spec.js (extend), CHANGELOG.md, TEST_REPORT.md, TASKS.md status
design (binding):
  1. Category: each role carries a Shop category (proteins → Protein, veggies → Vegetable,
     fruits → Fruit, starches → Grain, snacks → Snacks if that Shop category exists else
     Pantry, flavors → Pantry, beverages → Beverages if it exists else Pantry — Codex checks the
     category list the Shop renders and uses existing names only). `buyMissingIngredient(name,
     category?)` uses INGREDIENT_DB first, then the passed role category, then 'Pantry'. Chips
     pass their role category. Other callers unchanged.
  2. Rules: compute options when `short > 0` OR any rule has `remaining > 0`; when only a rule is
     unmet, show only candidates that satisfy that rule (e.g. whole-grain starches), ≤ 2 chips.
  3. Near-twins: exclude a candidate when it `ingredientNamesMatch`es OR `ingredientSwapMatch`es
     any available lot or any unchecked list row (e.g. "Parmesan Cheese" vs "Cheddar Cheese" is a
     swap; "Cheese" vs "Cheddar Cheese" is a have). Also de-duplicate within the chips.
  4. Variety: a single small "↻ Different ideas" button in the card. It advances an in-memory
     offset (module variable, not persisted, resets on reload) that rotates each role's ranked
     candidate list by 4 so the next 4 show; the ranking itself (rules, versatility, convenience)
     is unchanged. Default (offset 0) shows the best 4, so the card never needs a decision.
  5. No new persisted state. Restock (staples) and planned grocery are untouched.
acceptance:
  - [ ] Tapping "Frozen Blueberries" files it under Fruit; "Pretzels" under the snacks role's
        category; DB items keep their DB category.
  - [ ] Starches at/above target with no whole grain: shows ≤ 2 whole-grain chips; adding one
        removes the "needs whole grain" note.
  - [ ] With "Cheddar Cheese" in stock, neither "Cheese" nor another "… Cheese" is offered; with
        "Greek Yogurt" on the list, no other "… Yogurt" is offered; Evaporated Milk in stock does
        NOT count as Milk (Milk can still be suggested under beverages).
  - [ ] "Different ideas" shows a different set of chips for a role with > 4 candidates and
        wraps around; reload returns to the default set; AppState unchanged by the button.
  - [ ] Card stays collapsed by default; ≤ 4 chips per role; 390px clean.
  - [ ] Focused specs red on base where behavior changes, then green; full `npm test`,
        `npm run test:ledger-contract`, `node --check app.js`, `git diff --check` green.
constraints:
  - Synthetic data only. Never merge or push `main`/`ffs-v1`/`ffs-v1-refine`. Never deploy.
    Stop at `status: review`.
verification:
  - Screenshots desktop + 390px into feature-evidence/task-089/.

### TASK-083 · FFS-3 Balanced Plate — lightweight, optional suggestions (owner-approved lite)
status: done
owner: codex
risk: Medium (render-only logic; no persisted state). Merge gate: `approved` (owner deploy hold).
source: BQ-030 · PROP-038 · owner approval 2026-11-26 "Approve a lightweight version of TASK-083…
  Defer the dedicated Snack Pack feature."
depends-on: TASK-087 (matching), TASK-082 (`noPlanRole`, `ingredientVersatility`)
branch: task-083-ffs-balanced-plate-lite (from the reviewed TASK-087 head; Claude merges with 089)
scope change vs the prepared draft: Snack Pack DEFERRED. No new Home card. Reuse the two places
  that already show balance: the Ready-to-eat hint (`readyFoodBalanceHint`, today generic "add
  veg + rice") and the recipe details modal's balance tags (`mealBalanceParts`).
objective:
  When a meal is missing a Protein, Veg or Carb part per its existing `mealBalance`, show ONE
  optional line naming something we already have that fills it: "Optional: add a veg — Broccoli
  or Spinach". Nothing to tick, nothing tracked, never blocks cooking/eating/planning.
files:
  - app.js: new pure `balancedPlateAdditions(recipe, state)` → [{ part: 'vegetables' | 'protein'
    | 'carb', options: [≤ 2 names] }]; `readyFoodBalanceHint` (use it); the recipe details
    modal render (one line under the balance tags); style.css (muted one-line style, no new
    `:root`)
  - tests/ffs-balanced-plate.spec.js (new), CHANGELOG.md, TEST_REPORT.md, TASKS.md status only
design (binding):
  - Parts come only from `normalizeMealBalance(recipe.mealBalance)`. A recipe with no balance
    data, or all three parts true, gets no line. No inference, no scores, no nutrient numbers.
  - Fillers: available lots (`pantryLotAvailable`, and not a TASK-088 "needs check" lot if that
    helper exists on the branch) whose `noPlanRole` is veggies / fruits (for vegetables), proteins
    (for protein) or starches (for carb); plus quick recipes already in the book whose own
    mealBalance supplies that part and are effort assembly/very-low or tagged no-cook (e.g. a
    side salad) — max 2 names total per part, available lots first, ranked by
    `ingredientVersatility`, de-duplicated with `ingredientNamesMatch`.
  - Show at most one line per meal, for the first missing part in the order vegetables →
    protein → carb. If nothing in stock fills it, show nothing (no buy prompt).
  - Ready-to-eat: replace the generic "add veg + rice" with the named line when fillers exist;
    otherwise keep today's generic hint. Sauce & Side / Snack category recipes get no line.
  - Render-only. No AppState writes, no new persisted field, no new tab or card, no Snack Pack.
acceptance:
  - [ ] Chicken adobo leftover (recipe protein only) with Broccoli + Jasmine Rice in stock →
        "Optional: add a veg — Broccoli…"; with no veg/fruit in stock and rice in stock →
        "Optional: add a carb — Jasmine Rice".
  - [ ] Recipe with full balance, no balance data, or category Sauce & Side → no line.
  - [ ] Never names an unavailable lot (0 qty, empty, printed-date expired) or a needs-check lot.
  - [ ] Modal and Ready-to-eat show the same suggestion for the same recipe; 390px one line,
        no overflow.
  - [ ] Rendering leaves `AppState` deep-equal; no nutrition score, total or tracking UI added.
  - [ ] Focused specs red on base, then green; full `npm test`, `npm run test:ledger-contract`,
        `node --check app.js`, `git diff --check` green.
constraints:
  - Synthetic data only; no cookbook text in tests. Never merge or push `main`/`ffs-v1`/
    `ffs-v1-refine`. Never deploy. Stop at `status: review`.
verification:
  - Screenshots desktop + 390px (Ready-to-eat + recipe modal) into feature-evidence/task-083/.

### TASK-090 · FFS-V1 release blockers from the final verification round
status: done
owner: codex
risk: High (TASK-088 safety logic, Shop list generation, staple sync, synced grocery rows).
  Solo build, never chained. Merge gate: `approved` (owner deploy hold).
source: owner approval of TASK-090 with refinements, 2026-11-26 · probe `verify-final.js` (private)
depends-on: TASK-083/087/088/089 (approved, integrated on `ffs-v1-refine`)
branch: task-090-ffs-release-blockers (from `origin/ffs-v1-refine`)
reference (authoritative limits, refrigerator at 40°F / 4°C):
  FDA "Refrigerator & Freezer Storage Chart" (https://www.fda.gov/media/74435/download) and
  FoodSafety.gov cold storage chart (https://www.foodsafety.gov/food-safety-charts/cold-food-storage-charts).
  Chart rows used (fridge): fresh poultry whole/parts/giblets 1-2 d; hamburger, ground and stew
  meat 1-2 d; raw sausage 1-2 d; variety meats (liver, kidney, heart, tongue) 1-2 d; steaks, chops,
  roasts 3-5 d; lean/fatty fish and shrimp/scallops/squid 1-2 d; bacon 7 d; smoked links 7 d;
  hot dogs opened 1 wk; lunch meat opened 3-5 d; ham slices 3-4 d; cooked meat/poultry/fish
  leftovers, soups and stews 3-4 d. Freezer times are quality only.
blockers (reproduced on the integrated build):
  B1: raw meat/poultry/seafood in the fridge past its window lands in Check; one "Still good"
      (look/smell) makes it available and Cook Now calls the recipe ready.
  B2: planned rows duplicate manual / Fill the gaps / Cook Now / restock rows; planned rows of one
      ingredient in different units are summed into one number (`addRecipeIngredients`).
  B3: an Empty staple never reaches the Shop list; `checkAndReplenishLowStock()` reports a change
      on every call (Empty staple, or a dismissed Low staple), so every Shop open calls `saveData()`.

design (binding):
B1 — food-specific fridge safety limits
  1. One const `FRIDGE_SAFETY_LIMITS` (ordered rules, first match wins, comment cites the FDA chart),
     matched on lot name + INGREDIENT_DB name/aliases, category Protein (or the cooked rule):
       cooked-leftover  /cooked|leftover|adobo|curry|stew|soup/ name on a pantry lot ... 4 d
       cured-processed  bacon, smoked link 7 · hot dog/hotdog 7 · ham, luncheon/lunch meat,
                        deli meat, spam-type opened 3 (conservative end; opened state unknown)
       raw-sausage      sausage, longganisa, chorizo (not "smoked") ................ 2 d
       ground           ground, minced, giniling, hamburger, stew meat ............... 2 d
       variety          liver, kidney, heart, tongue, giblets, tripe, atay, isaw ..... 2 d
       poultry          chicken, turkey, duck, manok ................................. 2 d
       seafood          fish, bangus, tilapia, salmon, tuna (not canned), galunggong,
                        shrimp, prawn, hipon, squid, pusit, crab, mussels, clams,
                        scallops, oysters, isda ...................................... 2 d
       whole-cut        beef, pork, lamb, veal, goat, steak, chop, roast, ribs, brisket,
                        sirloin, liempo, kasim ....................................... 3 d (low end of 3-5)
     Effective limit = min(class days, INGREDIENT_DB fridgeDays when lower; e.g. liver 1,
     crab/mussels/clams 1). Never exclude-list misses: egg(s), tofu, tokwa, tempeh, beans,
     lentils, canned/tinned, dried, powder never take this path (eggs stay an estimate; out of scope).
  2. Applies only when storage is not 'freezer' (fridge or counter). Frozen lots: unchanged
     (quality only). Storage duration = days since `purchaseDate`. Never use `updatedAt`
     (record age) or `keptOn` for this.
  3. `pantryDateSignal()` returns, for a matched lot:
       - past limit -> kind 'expired', `safety: 'past-limit'`, `limitDays`, `safetyClass`.
       - no valid `purchaseDate` (unknown storage history) -> kind 'expired',
         `safety: 'unknown-date'` (conservative: unusable until a bought date is entered).
       - a printed use-by on the same lot still applies; the earlier of the two wins.
       - inside the limit -> existing behaviour (use-soon etc.).
  4. Thawed food: the data has no thaw date (moving a lot freezer -> fridge keeps `purchaseDate`),
     so the clock counts from purchase — conservative. The row copy tells the user the one honest
     correction: "Frozen until recently? Set its bought date to the day it went in the fridge."
     No new field, no automatic date rewrite on move.
  5. Effects: `pantryLotAvailable()` returns false for any `safety` signal — checked BEFORE the
     staple early-return — so Cook Now, suggestions, Ready/Use-soon and Fill the gaps coverage
     treat it as missing. `keptOn` / "Keep" / "Still good" never restore availability (Keep may
     still hide the attention row for today). Labels: past-limit "Past safe fridge time - do not
     use (<class>, <n>-day limit)"; unknown-date "No bought date - add it before use".
  6. Deletion: `safety` lots are NEVER in `getExpiredPantryItems()`, `removeAllExpired()` /
     `confirmExpiredRemoval()` or any bulk set (bulk stays printed use-by + cooked fridge meals,
     D-088). Per-row Remove stays the only removal, one explicit tap, existing backup/tombstone
     path unchanged. Nothing is ever deleted automatically.
  7. Cooked meals (`cookedDateSignal`, fridge only): limit = min(recipe fridgeLife, 4); a missing
     fridgeLife uses 4 (was: no signal). Freezer unchanged. Bulk rules for cooked fridge meals unchanged.
B2 — one row per real need on the Shop list
  1. Helper `groceryRowsEquivalent(a, b)`: `ingredientNamesMatch` in either direction with the
     existing identity guards (rice != rice vinegar, milk != evaporated milk). Helper
     `groceryUnitsCompatible(a, b)`: same `stockUnitKey`, or one side has quantity null.
  2. `addRecipeIngredients`: key planned needs by category + name + unit key, so different units
     are never summed into one number (they become separate planned rows).
  3. `generateGroceryList()`: first clear `plannedNeed` from every custom row. For each planned
     need, if an UNCHECKED custom row (manual, Fill the gaps, Cook Now Buy, or staple restock) is
     equivalent and unit-compatible, store it on that row as
     `plannedNeed = { quantity, unit, sources }` and push no planned row. Otherwise push the
     planned row exactly as today (including "In stock" behaviour and checked carry-over).
     One optional field on custom rows; recomputed on every run, so re-running is idempotent.
  4. Display/purchase quantity of a row with `plannedNeed`: row quantity null -> planned quantity;
     both numeric, same unit -> sum (independent needs); sources list both ("Added by you" /
     "Running low" / "Cook Now" + planned recipes). Ticking the row runs the existing
     grocery -> pantry path once with that quantity.
  5. Equivalent but unit-incompatible rows stay separate; each renders a computed note "Also on
     your list as <name> (<qty unit>) - check the amount" (render-time only, nothing stored).
  6. Adds from other sources dedupe with the same helpers against UNCHECKED rows:
     `buyMissingIngredient` (Cook Now, Fill the gaps) -> "already on your list";
     `addCustomGroceryItem` with a compatible unchecked match -> merge quantity into it
     (sum, or set when it was null) and say so; incompatible -> separate row (note in 5);
     `syncStapleToGrocery` -> no restock row when an equivalent unchecked custom row exists.
B3 — essentials restock without churn
  1. `syncStapleToGrocery()` adds the restock row for Low OR Empty (source "Running low" / "Out"),
     respecting `suggestDismissed` and B2.6. Never two rows for one staple.
  2. `checkAndReplenishLowStock()`: `shouldBeInList` = (Low or Empty) and not dismissed, and
     `inList` counts an equivalent unchecked row from any source. A second call with no data
     change returns false; opening Shop with nothing changed calls `saveData()` zero times.

acceptance:
  - [ ] Fridge raw chicken breast bought 3 d ago -> Expired, "Past safe fridge time", unavailable;
        Cook Now lists it missing; still missing after Keep and with a "Still good"-style keptOn.
        Marked staple: still unavailable. Ground pork 3 d, bangus 3 d, liver 2 d -> same.
        Pork chop 3 d -> fine (limit 3, day 3 inclusive per existing `daysLeft < 0` rule); 4 d -> expired.
        Cooked "Chicken adobo" pantry lot 5 d -> expired.
  - [ ] Raw chicken in the fridge with no purchaseDate -> "No bought date - add it before use",
        unavailable; adding a date of today makes it available.
  - [ ] Frozen raw chicken 200 d, eggs 40 d, tofu, canned tuna, canned beans, fridge spinach past
        estimate: unchanged signals (null / Check / existing).
  - [ ] Past-limit and unknown-date lots are absent from every bulk-removal set and the bulk
        confirm text; per-row Remove removes only that lot and writes one tombstone; `updatedAt`
        changes never move the safety clock.
  - [ ] Cooked fridge meal with fridgeLife 7 cooked 5 d ago -> expired; fridgeLife missing,
        cooked 5 d ago -> expired; freezer meals unchanged.
  - [ ] Manual "Frozen Blueberries" (qty null) + planned recipe needing 1 pack -> one unticked row,
        quantity 1 pack, both sources; `generateGroceryList()` x3 -> same single row, same quantity.
        Manual 2 cup + planned 1 cup -> 3 cup. Manual 200 g + planned 1 cup -> two rows, each with
        the "Also on your list" note. Checked manual row: planned row added as today.
  - [ ] Cook Now "Buy Bay Leaves", then plan a recipe with bay leaves -> one row. Fill the gaps
        chip for an item already planned/unticked -> "already on your list". Rice vs rice vinegar,
        milk vs evaporated milk never merge.
  - [ ] Staple Low -> one restock row; Empty -> one "Out" row; dismissed -> none; second
        `checkAndReplenishLowStock()` returns false in each case; `showTab('grocery')` twice with
        no data change -> zero `saveData()` calls. Staple Low + manual same item -> one row.
  - [ ] Ticking a merged row adds stock once (pantry quantity increases once).
  - [ ] Full local suite, `npm run test:ledger-contract` (13), `node --check app.js`,
        `git diff --check`. New tests in `tests/ffs-release-blockers.spec.js`.
constraints:
  - No new screen, button, recipe, or infrastructure. Only new stored field: optional
    `plannedNeed` on custom grocery rows (B2.3). No change to tombstone, backup, restore,
    `saveData()`/`cloudReady` guard, auth, ChronaSense or `workers/`.
  - Never delete records automatically. Never merge/push `main`, `ffs-v1`, `ffs-v1-refine`. Never
    deploy. Push only the task branch. Stop at `status: review` with CHANGELOG/TEST_REPORT entries.

<!-- ═══════════════════════════════════════════════════════
     BQ-032 · PROP-041 Phase 1 — Conversational food management: safety and reliability
     (owner approval 2026-11-26: "Approve PROP-041 Phase 1 only: shared food safety logic, MCP safety
     visibility, duplicate-write protection, safe purchase handling and recoverable removals.")
     Risk: High (red zone: Worker Firestore writes, tombstones, app safety code) · Execution: Solo,
     one task per run (Hard Rule 10). Build order is strictly TASK-091 → 092 → 093 → 094 → 095.
     Branching: integration branch `prop041-p1` (from `main` at this plan commit). Each task branches
     from the CURRENT `prop041-p1` head (after Claude merged the previous reviewed task) as
     `task-0NN-<slug>`. Claude merges reviewed heads into `prop041-p1`. NEVER `main`.
     DEPLOY GATE (owner): "Hold deployment until approval." Max landing state `approved`. No push to
     `main`, no `wrangler deploy`, no Firestore console/TTL change, no production read or write.
     SCOPE FREEZE (owner, D-090): no new application feature. App changes are limited to moving the
     pure safety code into `shared/` with identical behaviour (TASK-091). Phase 2/3 are NOT approved.
     Review: independent QA + STRICT review per task (a reviewer that did not build it), then Claude
     re-runs the gates and writes REVIEW.md.
     Detail and binding principles: planning/PROP-041-PLAN.md (Phase 1, owner decisions 1-6).
     ═══════════════════════════════════════════════════════ -->

### TASK-091 · PROP-041 P1-1 Shared food-safety core (app + Worker, identical verdicts)
status: done
note: reconciled 2026-12-25 (AP-MP-20261225-125): branch tip 116a3a9 is on origin/main; released with V2 (PR #9, 967242f; bridge 162d32de); production acceptance PASS (planning/MEAL-PREP-V2-PRODUCTION.md).
owner: Codex (build) · independent QA/review · Claude (verdict)
risk: High (moves the app's food-safety rules; red zone because the Worker will rely on them)
source: BQ-032 / PROP-041 P1-1
branch: `task-091-shared-food-safety` from `prop041-p1`
files: `shared/foodSafety.js` (new); `app.js`; `index.html` (one `<script>` tag); `sw.js` (STATIC
  list); `workers/conversational-bridge/src/operations/*.js` (import only, no behaviour use yet);
  `tests/fixtures/food-safety-parity.json` (new); `tests/food-safety-parity.spec.js` (new, local);
  `workers/conversational-bridge/test/food-safety-parity.node.js` (new); `docs/ARCHITECTURE.md`,
  `docs/DATA_MODEL.md` (where the rules now live); CHANGELOG.md; TEST_REPORT.md; TASKS.md status.

objective:
  One source of truth for "safe to eat". Move the pure safety rules out of `app.js` into
  `shared/foodSafety.js` (classic script, `(function (root) { ... })(globalThis)`, same pattern as
  `shared/readyFoodContract.js`), exposed as a frozen `globalThis.MealPrepFoodSafety`. The app keeps
  every existing global name as a thin wrapper, so no call site and no behaviour changes.

scope (move, do not rewrite):
  - Data: `INGREDIENT_DB`, `STOCK_CLASS_RULES`, `FRIDGE_SAFETY_LIMITS`, `COOKED_FRIDGE_LIMIT`,
    `FRIDGE_SAFETY_EXCLUSIONS`, `FRESHNESS_WARN_DAYS`. The app binds
    `const INGREDIENT_DB = MealPrepFoodSafety.INGREDIENT_DB` (etc.) so existing references keep working.
  - Pure functions: `categoryShelfLife`, `stockIngredientEntry`, `stockFoodClass`, `stockCalendarDay`,
    `daysLeftFrom`, `pantryDaysLeft`, `pantryFridgeSafety`, `pantryDateSignal`, `pantryLotAvailable`
    (and the staple rule it needs, `isStaple`), `cookedShelfLife`, `cookedDateSignal`, plus the app's
    existing ready-food usability rule if it is pure (find it from `getReadyFoodSuggestions`; if it is
    not pure, leave it and say so in CHANGELOG).
  - Every shared function takes `today` (`'YYYY-MM-DD'`, household calendar day) as an explicit
    argument; none reads the clock. App wrappers pass `todayISO()`.
  - Storage inference: shared functions take an optional `inferStorage(name, category)` hook. The app
    passes its existing `inferStorage` (with `PANTRY_KNOWLEDGE`). The default (used by the Worker)
    returns the lot's own `storage`, else INGREDIENT_DB's explicit `storage`, else `null`. A `null`
    storage makes the safety verdict `unknown` (never usable) in the shared default path only; the
    app's verdicts must not change.
acceptance:
  - [ ] `app.js` no longer defines any moved item; it defines thin wrappers with the old names and
        signatures. `git grep` shows one definition of each rule (in `shared/foodSafety.js`).
  - [ ] Full local suite passes with no edited expectations (`npm test`, currently 905/905).
        `npm run test:ledger-contract` 13/13. `npm run test:bridge` all pass.
  - [ ] Parity fixture (≥ 40 cases: each `FRIDGE_SAFETY_LIMITS` class, exclusions, freezer, counter,
        printed expiry vs best-before, malformed dates, missing bought date, estimated windows, staples
        Low/Empty, cooked fridge/freezer, `keptOn`) produces identical verdicts in the browser
        (Playwright local) and in Node (Worker test), for a fixed `today` and for a month-end/leap-day
        `today`.
  - [ ] Worker loads the module by side-effect import (like `readyFoodContract.js`) and a Node test
        proves it is available; Worker behaviour is otherwise unchanged in this task.
  - [ ] `index.html` loads `shared/foodSafety.js` before `app.js`; `sw.js` STATIC includes it (and
        `shared/readyFoodContract.js` if missing) so the offline app still works.
  - [ ] No user-visible change: the restore/round-trip check against the private release fixture is
        NOT required (Claude runs it), but no stored field, render, or copy changes.
constraints:
  - No new feature, field, UI, copy or rule change. Do not "fix" a rule while moving it — if you find
    a bug, record it in CHANGELOG as a finding and leave behaviour identical.
  - No framework, bundler, module system for the app (Hard Rule 9). No `saveData()`/`cloudReady`,
    tombstone, auth or Firestore change. Push only the task branch. Stop at `status: review`.
verification: `npm test`; `npm run test:ledger-contract`; `npm run test:bridge` (run `npm ci` in
  `workers/conversational-bridge` first if needed); `node --check` on changed JS; `git diff --check`;
  SELF_REVIEW.md + QA.md; CHANGELOG/TEST_REPORT entries.

### TASK-092 · PROP-041 P1-2 Truthful MCP reads: safety verdict on every inventory and ready-food item
status: done
note: reconciled 2026-12-25 (AP-MP-20261225-125): branch tip 323dfd4 is on origin/main; released with V2 (PR #9, 967242f; bridge 162d32de); production acceptance PASS (planning/MEAL-PREP-V2-PRODUCTION.md).
owner: Codex (build) · independent QA/review · Claude (verdict)
risk: High (Worker; what chat is allowed to recommend)
source: BQ-032 / PROP-041 P1-2; audit C1 and C3 (planning/PROPOSALS.md PROP-041)
depends-on: TASK-091 merged into `prop041-p1`
branch: `task-092-mcp-truthful-reads` from `prop041-p1`
files: `workers/conversational-bridge/src/mcp.js`; `src/operations/inventory.js`;
  `src/operations/readyFood.js`; `src/householdDay.js` (new, pure); `wrangler.jsonc` (`vars`);
  Worker tests; Worker README.md; CHANGELOG.md; TEST_REPORT.md; TASKS.md status.
objective: Chat can no longer call unsafe or unknown food available.
acceptance:
  - [ ] Household calendar day comes from one Worker setting `HOUSEHOLD_TIME_ZONE` (`vars`,
        default `"Asia/Manila"`) via `Intl.DateTimeFormat`; pure helper with an injectable clock;
        tests cover the UTC/Manila midnight boundary. Invalid zone fails closed (`InfrastructureError`
        at read, never a guessed day).
  - [ ] `get_inventory` items add `purchaseDate`, `expiryDate`, `dateMode`, `printedDateKind`,
        `category`, `storage`, `staple`, `stockLevel` (null when absent) and
        `safety: { status, reason, label, daysLeft, usable }` computed ONLY with TASK-091's shared
        functions. `status` ∈ `ok | use-soon | check | expired | unknown`; `usable` equals the app's
        `pantryLotAvailable` verdict; unknown safety ⇒ `usable:false`.
  - [ ] `get_ready_food` items add the same `safety` object from the shared cooked-meal rules.
  - [ ] Tool descriptions say: never suggest an item with `usable:false`; `unknown` is not usable;
        `check` means look at it first. `record_ready_food` description fixed for audit C3.
  - [ ] Output schemas updated (strict); all existing read and write tools keep behaviour; a test
        proves the shared verdict and the response verdict match for every parity-fixture case.
planning notes from the TASK-091 review (binding, D-091):
  - Chat `usable` is STRICTER than the app for one case (TASK-091 finding F2): an item whose
    `status` is `expired` or `unknown` is `usable:false` even when the app's `pantryLotAvailable`
    is true (e.g. a staple past its printed use-by). Otherwise `usable` equals `pantryLotAvailable`.
    Do not change the app.
  - Ready food: move the pure portion helpers the app uses in `getReadyFoodSuggestions`
    (`cookedMealTracksPortions`, `portionCountOrNull`) into `shared/foodSafety.js` with app
    wrappers (same pattern and parity rule as TASK-091) and derive ready-food `usable` from the same
    shared rule the app uses; add parity cases. Do not reimplement it in the Worker.
  - The Worker uses the shared default storage path (no `PANTRY_KNOWLEDGE`): a lot with no
    `storage` whose exact name has no INGREDIENT_DB storage is `unknown` / not usable. Keep that.
constraints: Read tools only (plus descriptions). No write behaviour, no new tool, no OAuth/route/
  secret change. No deploy. Stop at `status: review`.
verification: `npm run test:bridge`; `npm test`; `npm run test:ledger-contract`; `git diff --check`;
  `npx wrangler deploy --dry-run` only; SELF_REVIEW + QA; CHANGELOG/TEST_REPORT.

### TASK-093 · PROP-041 P1-3 No duplicate writes: required requestId + atomic request record
status: done
note: reconciled 2026-12-25 (AP-MP-20261225-125): branch tip eff5099 is on origin/main; released with V2 (PR #9, 967242f; bridge 162d32de); production acceptance PASS (planning/MEAL-PREP-V2-PRODUCTION.md). The TTL owner step was dropped (D-092, no TTL on Spark).
owner: Codex (build) · independent QA/review · Claude (verdict)
risk: High (every Worker write path; Firestore commit)
source: BQ-032 / PROP-041 P1-3; owner decisions 2 and 5
depends-on: TASK-092 merged into `prop041-p1`
branch: `task-093-mcp-request-ids` from `prop041-p1`
files: `workers/conversational-bridge/src/firestore.js`; `src/mcp.js`; `src/index.js` (REST write
  routes, if they share the write path); `src/operations/requests.js` (new, pure); Worker tests;
  README.md; `docs/DATA_MODEL.md` (new subcollection); CHANGELOG.md; TEST_REPORT.md; TASKS.md status.
objective: A retried or replayed chat write can never apply twice.
acceptance:
  - [ ] Every MCP write tool requires `requestId` (string, 8-128 chars, `[A-Za-z0-9_-]`). Missing or
        malformed ⇒ validation error before any Firestore access.
  - [ ] Each write is ONE Firestore `documents:commit` containing (a) the existing guarded user-doc
        update (same field paths, `version` increment, `currentDocument.updateTime` precondition) and
        (b) a create-only `users/{uid}/mcpRequests/{requestId}` document (`currentDocument.exists:
        false`). Both apply or neither does.
  - [ ] The request record stores: `tool`, `argsHash` (SHA-256 of canonical args without
        `requestId`/`expectedRevision`), `actor` (OAuth subject or `rest`), `createdAt`, `expireAt`
        (createdAt + 30 days, for an owner-set Firestore TTL policy), `revisionBefore`,
        `revisionAfter`, the tool result, and `before`: a full copy of every pantry / cookedMeals
        record the write changed or removed plus the prior tombstone entries it touched (input for
        TASK-095).
  - [ ] Replay with the same `requestId` and same `argsHash` returns the stored result with
        `replayed:true` and writes nothing (even if `expectedRevision` is now stale). Same `requestId`
        with different args ⇒ `request_id_reused` error, zero writes. Commit race on the request doc
        ⇒ read it back and return it as a replay.
  - [ ] Tests: replay after success, replay after a simulated timeout where the commit DID land,
        concurrent identical requests (one write), different-args reuse, record contents, 30-day
        `expireAt`, and every existing write-tool test still passes with a `requestId` added.
  - [ ] README documents the one-time owner step: Firestore TTL policy on collection group
        `mcpRequests`, field `expireAt` (not performed by this task).
constraints: No change to which fields each tool changes or to its validation. No Firestore rules
  change (the Worker uses its service account). No pruning job. No deploy, no production access.
  Stop at `status: review`.
verification: as TASK-092.

### TASK-094 · PROP-041 P1-4 Safe purchase handling in `add_stock`
status: done
note: reconciled 2026-12-25 (AP-MP-20261225-125): branch tip eff9993 is on origin/main; released with V2 (PR #9, 967242f; bridge 162d32de); production acceptance PASS (planning/MEAL-PREP-V2-PRODUCTION.md).
owner: Codex (build) · independent QA/review · Claude (verdict)
risk: High (inventory write; food safety)
source: BQ-032 / PROP-041 P1-4; audit C2; owner decision 4
depends-on: TASK-093 merged into `prop041-p1`
branch: `task-094-safe-add-stock` from `prop041-p1`
files: `workers/conversational-bridge/src/operations/inventory.js`; `src/mcp.js`; Worker tests;
  README.md; CHANGELOG.md; TEST_REPORT.md; TASKS.md status.
objective: New food never inherits an older or unsafe lot's clock, and no bought date is invented.
acceptance:
  - [ ] `add_stock` decides mergeability ONLY with the shared verdict (TASK-091) for the household
        day (TASK-092). Remove `CATEGORY_SHELF_LIFE_DAYS`, `DEFAULT_CATEGORY_SHELF_LIFE_DAYS` and the
        UTC ±1-day skew logic from `validateMergeFreshness`.
  - [ ] Refuse (validation error, zero writes, message says "record the new purchase separately in
        the app") when the target lot is not `usable`, is `unknown`, is `check`, or has a printed date.
  - [ ] For a lot with a fridge safety class (raw meat, poultry, seafood, ground, variety, sausage,
        cooked): require a new optional input `boughtDate` (`YYYY-MM-DD`). Missing ⇒ `needs_bought_date`
        clarification error (description: ask the user; use today only if they said "today"/"just
        bought"). Different from the lot's `purchaseDate` ⇒ refuse as a separate lot. Equal ⇒ merge.
        A future `boughtDate` is rejected.
  - [ ] Staples and non-safety lots keep today's merge behaviour when usable. The success result
        states back the lot's bought date and storage.
  - [ ] Tests for each branch, including the household-day boundary and a lot exactly at its limit.
constraints: No new tool, no lot creation (that is Phase 2). Keep `requestId` / revision guards.
  No deploy. Stop at `status: review`.
verification: as TASK-092.

### TASK-095 · PROP-041 P1-5 Recoverable chat removals: `undo_request`
status: done
note: reconciled 2026-12-25 (AP-MP-20261225-125): branch tip 119c107 is on origin/main; released with V2 (PR #9, 967242f; bridge 162d32de); production acceptance PASS (planning/MEAL-PREP-V2-PRODUCTION.md).
owner: Codex (build) · independent QA/review · Claude (verdict)
risk: High (restores records and clears tombstones)
source: BQ-032 / PROP-041 P1-5; owner decisions 3 and 5
depends-on: TASK-094 merged into `prop041-p1`
branch: `task-095-mcp-undo` from `prop041-p1`
files: `workers/conversational-bridge/src/operations/requests.js`; `src/mcp.js`; Worker tests;
  README.md; `docs/DECISIONS.md` (D-090 addendum only if a non-obvious choice is made);
  CHANGELOG.md; TEST_REPORT.md; TASKS.md status.
objective: Any chat write, including a removal, can be undone for 30 days without overwriting
  newer changes.
acceptance:
  - [ ] New write tool `undo_request({ requestId, undoRequestId, expectedRevision })`; it is itself
        recorded and replay-safe (TASK-093).
  - [ ] Restores the `before` snapshot of the original request: removed records come back with the
        same id, changed records return to their prior values, and tombstones the request wrote are
        cleared the same way the app's restore revives records (D-083: `updatedAt` restamped,
        tombstone deleted).
  - [ ] Refuses with zero writes when: the request record is missing or past `expireAt`; it was
        already undone (record `undoneBy`); any affected record changed since (its current value
        differs from the request's after-state), or a removed id is in use again; or the original was
        itself an undo (no undo-of-undo in Phase 1).
  - [ ] Ready-food `mealConsumptions` facts are never deleted by undo; undoing `consume_ready_food`
        restores portions and records a compensating fact only if the ledger contract allows it —
        otherwise refuse that tool's undo and document why (`npm run test:ledger-contract` must pass).
  - [ ] Tests: undo of each write tool, stale-after-edit refusal, expired, double undo, replay.
constraints: No bulk operation, no confirmation flow (Phase 2). No deploy. Stop at `status: review`.
verification: as TASK-092, plus `npm run test:ledger-contract`.

<!-- ═══════════════════════════════════════════════════════
     BQ-033 · Routine maintenance: refresh four outdated production smoke specs
     Risk: Low (test-only; no app, Worker or data change) · Execution: Solo
     Branch `task-096-prod-smoke-refresh` from `main`. Landing: `done` after independent review
     (D-032: reversible, tests only). Independent of BQ-032.
     ═══════════════════════════════════════════════════════ -->

### TASK-096 · Refresh four outdated production smoke specs (post FFS-V1)
status: done
owner: Codex (build) · independent review · Claude (verdict)
risk: Low
source: BQ-033; ROADMAP Known Issues "Stale production smoke specs (post FFS-V1)"
branch: `task-096-prod-smoke-refresh` from `main`
files: `tests/production-smoke-kitchen-truth.spec.js`; `tests/production-smoke-low-effort.spec.js`;
  `planning/ROADMAP.md` (delete the Known Issues entry); CHANGELOG.md; TEST_REPORT.md; TASKS.md status.
objective: Make the four failing `test:prod` specs describe the shipped behaviour (D-088, TASK-079).
acceptance:
  - [ ] `live: Home shows Needs Attention…`, `live: bulk cleanup crosses MASS_DELETE_GUARD…` and
        `live: Keep invents no date…`: fixtures that must be **Expired** use a printed expiry date
        (`dateMode: 'expiry'`) or a past-limit fridge-safety lot; estimated-window produce is asserted
        under **Check**. Keep every original guarantee: Keep invents no date and lapses next day; bulk
        cleanup crosses `MASS_DELETE_GUARD`, tombstones every id and spares use-soon; the expired count
        is exact. Do not weaken an assertion to make it pass.
  - [ ] `the deployed build serves the low-effort wave code`: vocabulary includes `air-fryer` in the
        app's order.
  - [ ] `npx playwright test tests/production-smoke-kitchen-truth.spec.js
        tests/production-smoke-low-effort.spec.js --project=prod` passes against the live site, and
        the full `npm run test:prod` has 0 failures. `npm test` (local) still passes
        (`suite-classification` included).
constraints: Test files only. Signed-out fresh contexts only — never sign in, never write to an
  account. No app/Worker change. Push only the task branch. Stop at `status: review`.
verification: the commands above; `git diff --check`; CHANGELOG/TEST_REPORT.

<!-- ═══════════════════════════════════════════════════════
     BQ-034 · PROP-041 Phase 2 (prioritised 2026-11-27) — separate track from the Phase 1 release
     Risk: High (bridge write paths) · Execution: Solo
     Integration branch `prop041-p2` from `prop041-p1`. Landing `approved` (held). No deploy.
     ═══════════════════════════════════════════════════════ -->

### TASK-097 · PROP-041 P2-0a Staple parity: the bridge uses the app's `isStaple`
status: done
note: reconciled 2026-12-25 (AP-MP-20261225-125): branch tip f1978ee is on origin/main; released with V2 (PR #9, 967242f; bridge 162d32de); production acceptance PASS (planning/MEAL-PREP-V2-PRODUCTION.md).
owner: Codex (build) · independent QA/review · Claude (verdict)
risk: High (changes which lots the quantity and stock-level write tools accept)
source: BQ-034 / PROP-041 Phase 2 priority 1 (stock-tracking ambiguity, 59 of 97 lots)
depends-on: Phase 1 on `prop041-p1` (TASK-091 shared core). Does not wait for the Phase 1 release.
branch: `task-097-staple-parity` from `prop041-p2` (Claude creates `prop041-p2` from `prop041-p1`)
files: `workers/conversational-bridge/src/operations/inventory.js`; `src/mcp.js` (output schema +
  descriptions); Worker tests; `workers/conversational-bridge/README.md`; CHANGELOG.md;
  TEST_REPORT.md; TASKS.md status.
objective: Chat classifies every lot as staple or non-staple exactly as the app does, so lots the
  app treats as ordinary quantity items are no longer refused as `ambiguous`, without changing any
  stored record.
acceptance:
  - [ ] `classifyStaple()` / `isStapleRecord()` delegate to `MealPrepFoodSafety.isStaple` (stored
        flag → exact-name `INGREDIENT_DB.isStaple` → category `Pantry` → non-staple). A record the
        shared function cannot read (non-object, throwing `name`/`category`) is refused as today
        (`invalid-record` in reads; no write), never guessed.
  - [ ] Every write tool that refused `ambiguous` for staple classification (`set_inventory_quantity`,
        `mark_out_of_stock`, `mark_in_stock`, `consume_stock`, `add_stock`) now follows the app's
        answer; all Phase 1 guards are unchanged (`requestId`, revision, P1-4 safety refusals, undo).
  - [ ] `get_inventory` items add `tracking`: `level` (staple), `quantity` (non-staple with a finite
        quantity and a unit), `presence` (non-staple without a usable quantity or unit). Quantity
        tools refuse a `presence` lot with a validation error telling chat to ask the user for an
        amount (no write, no request record). Descriptions explain the three kinds.
  - [ ] Parity test: for a fixture set covering flag true/false/missing, an `INGREDIENT_DB` staple by
        exact name (e.g. one with `isStaple: true`), a near-miss name, category `Pantry` in any case,
        and empty category, the bridge's classification equals `MealPrepFoodSafety.isStaple`.
  - [ ] Tests for each tool on a previously ambiguous quantity lot (accepted) and a presence-only lot
        (refused, zero writes). Existing tests that asserted `ambiguous` are updated only where the
        app's rule now gives an answer; say which in CHANGELOG.
  - [ ] README: replace the "ambiguous staple" section with the parity rule and `tracking`.
constraints: Bridge only — no app, shared-core or stored-data change. No new tool. Keep
  `consume_ready_food` / ledger untouched. No deploy. Stop at `status: review`.
verification: `npm run test:bridge`; `npm test`; `npm run test:ledger-contract`; `git diff --check`;
  `node --check` on changed files. Claude adds a private real-export count (read-only) at review.

### TASK-098 · PROP-041 P2-3 + P2-0b Staple stock levels and items with no amount
status: done
note: reconciled 2026-12-25 (AP-MP-20261225-125): branch tip aa6863f is on origin/main; released with V2 (PR #9, 967242f; bridge 162d32de); production acceptance PASS (planning/MEAL-PREP-V2-PRODUCTION.md).
owner: Codex (build) · independent QA/review · Claude (verdict)
risk: High (stock-level writes; converts how an item is tracked)
source: BQ-034 / PROP-041 Phase 2 priority 2-3; owner decision D1 (adopted 2026-11-27)
depends-on: TASK-097 (merged into `prop041-p2`)
branch: `task-098-stock-levels` from `prop041-p2`
files: `src/operations/inventory.js`; `src/mcp.js`; Worker tests; README.md; CHANGELOG.md;
  TEST_REPORT.md; TASKS.md status.
objective: Chat can set any staple's level and, on the user's explicit words, turn an item recorded
  without an amount into a staple with a level or a counted item — one item per request, undoable.
acceptance:
  - [ ] New write tool `set_stock_level({ requestId, expectedRevision, ingredientId, level })`,
        `level` in full/ok/low/empty, for `tracking: 'level'` items. Same level → no-op (record-only
        commit, TASK-093). `empty` keeps the record (staples are never removed). Result states back
        the item, its previous level and new level.
  - [ ] Optional `makeStaple: true` on `set_stock_level` converts a `tracking: 'presence'` item to a
        staple (`staple: true`, `stockLevel: level`); refused on `quantity` items (they keep counts)
        and when absent on a presence item (`presence_only`). Description: only when the user says
        so ("salt is a staple"); never on chat's own initiative.
  - [ ] `set_inventory_quantity` accepts a `presence` item when the call also gives `unit` (a
        supported inventory unit) and no `expectedUnit` mismatch applies: it records the quantity and
        unit (D1 "we have 200 g of paprika"). Quantity items keep the existing `expectedUnit` rule.
  - [ ] `mark_in_stock` / `mark_out_of_stock` keep working unchanged (compatible aliases).
  - [ ] `undo_request` restores each of these exactly (tests). Refusals: `invalid_record`,
        presence without `makeStaple`, quantity item with `makeStaple`, staple given `unit`.
  - [ ] Tool descriptions + README.
constraints: Bridge only (`workers/conversational-bridge`): no `app.js`, `shared/`, `index.html` or
  stored-shape change beyond the fields named here (every new pantry field is one the app already
  reads — DATA_MODEL "Pantry item"). Every write goes through `requestWriteTool()` (required
  `requestId`, `expectedRevision`, one atomic commit + request record with `before`/`after`/`added`
  so `undo_request` works). Ids only from reads; never fuzzy-match. Raw meat, poultry and fish never
  get an invented storage or date (D3). No deploy. Push only the task branch. Stop at `status: review`.
verification: `node --check` on changed files and `npm run test:bridge` before every commit; then
  `npm test`, `npm run test:ledger-contract`, `git diff --check`; CHANGELOG/TEST_REPORT.

### TASK-099 · PROP-041 P2-1 + P2-2 Register items (purchases, prepared ingredients) and edit storage/dates
status: done
note: reconciled 2026-12-25 (AP-MP-20261225-125): branch tip d98a7b0 is on origin/main; released with V2 (PR #9, 967242f; bridge 162d32de); production acceptance PASS (planning/MEAL-PREP-V2-PRODUCTION.md).
owner: Codex (build) · independent QA/review · Claude (verdict)
risk: High (creates pantry records; changes dates that drive food safety)
source: BQ-034 / PROP-041 P2-1, P2-2; owner decisions D2-D3 (adopted 2026-11-27)
depends-on: TASK-097 (merged into `prop041-p2`). Independent of TASK-098 (Claude merges both).
branch: `task-099-register-edit` from `prop041-p2`
files: `src/operations/inventory.js` (or a new `src/operations/pantryItems.js`); `src/mcp.js`; Worker
  tests; README.md; CHANGELOG.md; TEST_REPORT.md; TASKS.md status.
objective: Chat can register a new ingredient lot (a grocery purchase or a prepared ingredient such
  as a frozen paste or chopped vegetables) and correct an item's storage and dates, producing the
  same record shape the app's own Add path produces.
acceptance:
  - [ ] New write tool `add_pantry_item({ requestId, expectedRevision, name, quantity?, unit?,
        storage?, boughtDate?, printedDate?, printedDateKind?, staple?, level?, prepared? })`.
        Creates exactly one record shaped like the app's manual Add (`app.js` pantry add path): id
        `buy_<ms>_<rand5>`, `name`, `category` (exact-name `INGREDIENT_DB` category, else ''),
        `purchaseDate` (= `boughtDate`, default household today), `shelfLifeDays` (exact-name DB value,
        else `MealPrepFoodSafety.categoryShelfLife(category)`), `storage`, `quantity` (> 0 or null),
        `unit` (else the DB unit, else ''), `staple` (explicit, else DB `isStaple`, else unset),
        `stockLevel` (staples: `level` or 'full'), printed date → `expiryDate`, `dateMode: 'expiry'`,
        `printedDateKind` only when 'best-before'; `updatedAt` now.
  - [ ] Storage (D3): explicit value wins; otherwise `defaultInferStorage(name)` and the result says
        `storageSource: 'inferred'`. When the item's food class is raw meat, poultry or fish
        (`stockFoodClass` / fridge-safety rules) and no storage was given, refuse with
        `needs_storage:` (ask the user). A future `boughtDate` is refused; a raw meat/poultry/fish lot
        whose `boughtDate` is already past the fridge limit is refused for fridge storage.
  - [ ] Prepared ingredients (`prepared: true`): `storage` required (fridge or freezer); with no
        printed date, `shelfLifeDays` = the ready-food default life for that storage (the same
        `READY_FOOD_CONTRACT` defaults `record_ready_food` uses) — never longer than the raw item's
        life; the name is used as given. Raw lots are NOT deducted here (that is TASK-100; D2).
  - [ ] Duplicate guard: if an active same-name (case-insensitive, trimmed) lot with the same
        `purchaseDate` and storage exists, return `ambiguous` listing both choices (`add_stock` to
        that lot, or `add_pantry_item` with `confirmNewLot: true`). Different date or storage = a new
        lot without asking (food safety: never merge clocks).
  - [ ] New write tool `update_pantry_item({ requestId, expectedRevision, ingredientId, storage?,
        boughtDate?, printedDate? (null clears), printedDateKind?, thawedToday? })`. Moving raw
        meat/poultry/fish freezer → fridge requires `thawedToday: true` (sets `purchaseDate` to
        household today) or an explicit `boughtDate`, else refuses with the thaw reminder. Every
        result recomputes and returns `safety` (same as `get_inventory`). `invalid_record` lots refused.
  - [ ] Both tools: result states back every stored field that matters (name, quantity, unit,
        storage + source, bought date, printed date/kind, staple/level, safety). `undo_request` removes
        an added lot (tombstone) and restores an edited one (tests).
amendment (2026-11-28, owner decision D-093, after STRICT review 6):
  - `add_pantry_item` gains `foodType` (enum in D-093), REQUIRED when the name is not an exact or
    alias INGREDIENT_DB entry; missing → `needs_food_type`. Declared type drives storage, bought-date,
    counter and fridge-limit rules; name word lists can only tighten. Declared non-safety type whose
    name reads as raw meat/fish → `food_type_conflict`. Store `foodType` on the record and set
    `category`/`shelfLifeDays` from it. Reads (`pantrySafety`) take the strictest of shared, name and
    declared-type clocks. `update_pantry_item` may never change a lot to a looser type
    (`readsSaferThan`); the storage-only exception needs a known name or a stored `foodType`.
  - This supersedes the "no stored-shape change" constraint for the one field `foodType` only. Check
    that the app's pantry edit/save paths keep unknown fields; if any drops it, record that finding
    (the bridge then falls back to shared + name rules) — do not change the app.

constraints: Bridge only (`workers/conversational-bridge`): no `app.js`, `shared/`, `index.html` or
  stored-shape change beyond the fields named here (every new pantry field is one the app already
  reads — DATA_MODEL "Pantry item"). Every write goes through `requestWriteTool()` (required
  `requestId`, `expectedRevision`, one atomic commit + request record with `before`/`after`/`added`
  so `undo_request` works). Ids only from reads; never fuzzy-match. Raw meat, poultry and fish never
  get an invented storage or date (D3). No deploy. Push only the task branch. Stop at `status: review`.
verification: `node --check` on changed files and `npm run test:bridge` before every commit; then
  `npm test`, `npm run test:ledger-contract`, `git diff --check`; CHANGELOG/TEST_REPORT.

### TASK-100 · PROP-041 P2-4 Convert raw to prepared, and cook with deduction, without double counting
status: done
note: reconciled 2026-12-25 (AP-MP-20261225-125): accepted integration e457bd8 is on origin/main; released with V2 (PR #9, 967242f; bridge 162d32de); production acceptance PASS (planning/MEAL-PREP-V2-PRODUCTION.md).
owner: Codex (build) · independent QA/review · Claude (verdict)
risk: High (multi-record atomic write: consume + create)
source: BQ-034 / PROP-041 P2-4; owner decision D2 (adopted 2026-11-27)
depends-on: TASK-099 merged into `prop041-p2` (reuses its record builder); TASK-103 merged (history fields)
branch: `task-100-convert` from `prop041-p2`
files: `src/operations/*.js`; `src/mcp.js`; Worker tests; README.md; CHANGELOG.md; TEST_REPORT.md;
  TASKS.md status.
objective: Turning raw ingredients into a prepared ingredient (or a cooked dish) changes inventory in
  ONE write, so nothing is counted twice or lost if a call fails.
acceptance:
  - [ ] New write tool `convert_stock({ requestId, expectedRevision, consume: [{ ingredientId,
        quantity, expectedUnit }] (1..10, explicit, ids from reads; D2), produce: { ...the
        add_pantry_item fields, prepared: true } })`. Each consumed line follows `consume_stock`
        rules exactly (units, staples, presence, insufficient stock, removal + tombstone at zero);
        the produced lot follows TASK-099 rules. All-or-nothing: any refusal → zero writes.
  - [ ] `record_ready_food` gains optional `consume` (same shape) applied in the same write; without
        it, behaviour is unchanged. Ledger contract unchanged (`npm run test:ledger-contract`).
  - [ ] `undo_request` reverses the whole conversion (restores consumed lots, removes the produced
        lot) or refuses as a whole (`changed_since`) — never partially.
  - [ ] Result states back each consumed line (before → after) and the produced item with safety.
amendment (2026-11-29, owner rules D-094):
  - `produce` is a raw or prepared-raw lot only (`prepared: true`); `produce.foodType` is required and
    may not be `cooked`. Its safety class is the strictest of the declared type and every consumed
    input (shared, name and stored-type readings). Its `purchaseDate` is the conversion day for the
    record, but its fridge clock carries the inputs' history: `fridgeDaysUsed` = the largest days-used
    of any consumed safety input (D-094 clock), `fridgeSince` = today (fridge) or `frozenOn` = today
    (freezer). Preparing never restarts a clock. A consumed input that is expired → refused.
  - `add_pantry_item` with `foodType: 'cooked'` → refused `use_ready_food` (zero writes, requestId
    unspent; message: cooked ready-to-eat food goes to `record_ready_food`). Update tool descriptions.
  - `record_ready_food` + `consume` may move an existing cooked pantry lot to ready food: its
    `cookedDate` must be on or before that lot's `purchaseDate` (else `later_cooked_date`); the lot is
    consumed in the same write. Cooking raw ingredients into a dish uses the normal `cookedDate`.
  - Class-level tests: for every D-093 food type and every storage, produce is never looser than any
    input; an expired input is always refused; undo restores every consumed lot and its history.
constraints: Bridge only (`workers/conversational-bridge`): no `app.js`, `shared/`, `index.html` or
  stored-shape change beyond the fields named here (every new pantry field is one the app already
  reads — DATA_MODEL "Pantry item"). Every write goes through `requestWriteTool()` (required
  `requestId`, `expectedRevision`, one atomic commit + request record with `before`/`after`/`added`
  so `undo_request` works). Ids only from reads; never fuzzy-match. Raw meat, poultry and fish never
  get an invented storage or date (D3). No deploy. Push only the task branch. Stop at `status: review`.
verification: `node --check` on changed files and `npm run test:bridge` before every commit; then
  `npm test`, `npm run test:ledger-contract`, `git diff --check`; CHANGELOG/TEST_REPORT.

### TASK-101 · PROP-041 P2-6 Several routine updates in one request (`apply_changes`)
status: done
note: reconciled 2026-12-25 (AP-MP-20261225-125): branch tip 3e7f827 is on origin/main; released with V2 (PR #9, 967242f; bridge 162d32de); production acceptance PASS (planning/MEAL-PREP-V2-PRODUCTION.md).
owner: Codex (build) · independent QA/review · Claude (verdict)
risk: High (batch writes; bulk removal confirmation)
source: BQ-034 / PROP-041 P2-6; owner decision 6 (2026-11-26)
depends-on: TASK-098, TASK-099, TASK-100, TASK-103 merged into `prop041-p2`
branch: `task-101-apply-changes` from `prop041-p2`
files: `src/operations/*.js`; `src/mcp.js`; Worker tests; README.md; CHANGELOG.md; TEST_REPORT.md;
  TASKS.md status.
objective: A whole grocery haul or a round of kitchen updates goes through as one atomic, undoable
  request, and removing several items needs an explicit confirmation.
  owner continuation (2026-12-01): TASK-100 accepted and integrated into prop041-p2 at e457bd8.
    Codex builds and fresh independent Codex sessions review. Continue authorized Phase 2 tasks
    and integrate reviewed changes into prop041-p2; no main merge or deployment.
acceptance:
  - [ ] New write tool `apply_changes({ requestId, expectedRevision, operations: [1..10], dryRun?,
        confirmToken? })`; each operation is `{ tool, args }` for one of: add_pantry_item, add_stock,
        consume_stock, set_inventory_quantity, set_stock_level, mark_in_stock, mark_out_of_stock,
        update_pantry_item, convert_stock (no nested requestId/expectedRevision). Applied in order to
        one in-memory document with each tool's own rules; any refusal → zero writes and the result
        names the failing operation.
  - [ ] Removing 2+ distinct records (out-of-stock non-staples, consumption to zero) requires
        `dryRun: true` first, which writes nothing and returns the full preview plus a
        `confirmToken` = hash of (operations, expectedRevision); the real call must carry that token
        or is refused `confirmation_required`. One removal needs no confirmation (owner decision 6).
  - [ ] One request record for the batch; `undo_request` reverses the whole batch or refuses.
  - [ ] Result: per-operation readback in order, plus the final revision.
amendment (2026-11-29, D-094): operations may carry the TASK-103 thaw fields
  (`thawMethod`, `fridgeDaysBeforeFreeze`) and are checked with each tool's own rules; a batch whose
  operations move the same lot twice (e.g. freeze then thaw) is applied in order on the in-memory copy.
  Class-level test: for random valid batches (seeded), the batch result equals applying the same
  operations one by one, and undo returns the document exactly.
constraints: Bridge only (`workers/conversational-bridge`): no `app.js`, `shared/`, `index.html` or
  stored-shape change beyond the fields named here (every new pantry field is one the app already
  reads — DATA_MODEL "Pantry item"). Every write goes through `requestWriteTool()` (required
  `requestId`, `expectedRevision`, one atomic commit + request record with `before`/`after`/`added`
  so `undo_request` works). Ids only from reads; never fuzzy-match. Raw meat, poultry and fish never
  get an invented storage or date (D3). No deploy. Push only the task branch. Stop at `status: review`.
verification: `node --check` on changed files and `npm run test:bridge` before every commit; then
  `npm test`, `npm run test:ledger-contract`, `git diff --check`; CHANGELOG/TEST_REPORT.

### TASK-102 · Test-only: pin the clock in `tombstone-namespace.spec.js`
status: done
note: reconciled 2026-12-25 (AP-MP-20261225-125): tip cd1c095 is not an ancestor, but its test change is on origin/main (ae2dd40, via PR #7). Test-only, no deploy step.
owner: Claude (trivial test-fixture fix, autonomous run 2026-11-27) · independent review
risk: Low (test file only; no app, shared or Worker code)
source: gate failure found while verifying TASK-098 (911/912 on every branch, including `main`)
branch: `task-102-tombstone-fixture-date` from `main`
files: `tests/tombstone-namespace.spec.js`; TASKS.md; CHANGELOG.md; TEST_REPORT.md.
objective: `npm test` is green again without weakening any assertion. The spec's fixture tombstone
  (`TOMB` 2026-06-01) is older than the app's 180-day `purgeOldTombstones()` window once the real
  date passes 2026-11-28 UTC, so "Firestore payload and load round-trip namespaced tombstones"
  started failing on the calendar, not on a code change.
acceptance:
  - [x] `beforeEach` pins the page clock (`page.clock.setFixedTime('2026-08-15T12:00:00Z')`) inside
        the fixtures' window, before the init script; no assertion changed.
  - [x] `tests/tombstone-namespace.spec.js` 22/22 on `--project=local`.
constraints: Test file only. Do not change `purgeOldTombstones()` or its 180-day window.
verification: `npx playwright test tests/tombstone-namespace.spec.js --project=local`; `npm test`;
  `git diff --check`.

### TASK-103 · D-094 storage history and thaw rules (chat bridge + shared safety rules)
status: done
note: reconciled 2026-12-25 (AP-MP-20261225-125): branch tip 3361514 is on origin/main; released with V2 (PR #9, 967242f; bridge 162d32de); production acceptance PASS (planning/MEAL-PREP-V2-PRODUCTION.md).
owner: Claude builder (Codex as fallback) · independent QA/review · Claude (verdict)
risk: High (food-safety clock in the shared rules the app also loads; pantry writes)
source: owner decisions 2026-11-29 (D-094 items 1-5, 7)
depends-on: TASK-099 merged into `prop041-p2` (done 2026-11-29, `8f69f36`)
branch: `task-103-thaw-history` from `prop041-p2`
files: `shared/foodSafety.js` (additive: history-aware fridge clock); `tests/fixtures/food-safety-parity*`
  and `tests/food-safety-parity.spec.js` (new cases only); `workers/conversational-bridge/src/operations/
  pantryItems.js`, `inventory.js`, `src/mcp.js`; Worker tests; bridge README; CHANGELOG.md;
  TEST_REPORT.md; TASKS.md status.
objective: Freezing and thawing keep the lot's history: the bought date never moves, fridge days
  already used still count after a thaw, the thaw method sets how long it keeps, and unknown history
  is asked for or read conservatively. App and chat read the same answer.
acceptance:
  - [ ] Shared clock (D-094 item 3) in `shared/foodSafety.js`: complete history → days used =
        `fridgeDaysUsed` + days since `fridgeSince`; `cold-water`/`microwave` thaw usable on
        `fridgeSince` only; `fridgeDaysUsed` >= limit → expired with reason `unsafe-before-freeze`;
        incomplete/invalid history → today's purchase-date clock. Records without history fields give
        byte-identical results to before (existing parity fixture unchanged and passing).
  - [ ] Parity: new fixture cases with history (each method, used days 0..limit+1, invalid fields,
        freezer storage) evaluate identically in the browser (`index.html` load) and in Node.
  - [ ] `update_pantry_item` fridge → freezer: adds the current stint to `fridgeDaysUsed` (from
        `fridgeSince`, else `purchaseDate`), sets `frozenOn`, removes `fridgeSince`; refuses an expired
        safety lot (`expired_cannot_freeze`) and a raw lot last thawed by `cold-water`/`microwave`
        (`cook_before_refreezing`). `purchaseDate` unchanged.
  - [ ] `update_pantry_item` freezer → fridge: needs `thawMethod` for a safety lot (chat asks; missing →
        `needs_thaw_method`) and the thaw day (`thawedToday: true` or `thawedOn` YYYY-MM-DD, not in the
        future, not before `frozenOn`); sets `fridgeSince` and `thawMethod`; never changes
        `purchaseDate` (a `boughtDate` sent with a thaw → `bought_date_not_thaw`). A lot with no
        `frozenOn` needs `fridgeDaysBeforeFreeze` (whole number >= 0), else `needs_storage_history`.
        Same-day freeze then thaw is allowed. Result states the days left and why.
  - [ ] `add_pantry_item` into the freezer: `frozenOn` = today, `fridgeDaysUsed` = 0 when bought today;
        an earlier `boughtDate` needs `fridgeDaysBeforeFreeze` (else `needs_storage_history`).
  - [ ] Undo restores every history field exactly; replay and `expectedRevision` unchanged.
  - [ ] Class-level property test (seeded, >= 10,000 sequences): every D-093 safety type × random
        move sequences (fridge, freezer, thaw by each method, day gaps 0..10) — `purchaseDate` never
        changes; the lot is expired no later than when total fridge days reach its limit; a
        cold-water/microwave thaw is expired the next day; the bridge read equals the shared read.
  - [ ] README: replace the "thaw restart" text (and the old owner decision point) with D-094.
constraints: No `app.js`, `index.html` or app UI change; `shared/` change is additive and only takes
  effect on records carrying the history fields. Do not add ingredient-name words (D-094 item 7).
  Every write through `requestWriteTool()`. No deploy, no production access. Push only the task
  branch. Stop at `status: review`.
verification: `node --check`; `npm run test:bridge`; mutation per new guard (each disabled → ≥1
  failure); `npm test` (known failures only: `tombstone-namespace.spec.js:426` until TASK-102 merges,
  `release-hardening.spec.js:292` until TASK-105 merges); `npm run test:ledger-contract`;
  `git diff --check`; restore `feature-evidence/`.

### TASK-104 · Household scenario suite for chat (test-only)
status: done
note: reconciled 2026-12-25 (AP-MP-20261225-125): branch tip 9fbfb92 is on origin/main; test-only, no deploy step.
owner: Claude builder · independent QA/review · Claude (verdict)
risk: Medium (tests only; no product code)
source: owner verification rules 2026-11-29 (D-094)
depends-on: TASK-100, TASK-101, TASK-103 merged into `prop041-p2`
branch: `task-104-household-scenarios` from `prop041-p2`
files: `workers/conversational-bridge/test/household-scenarios.node.js` (new); TEST_REPORT.md;
  CHANGELOG.md; TASKS.md status.
objective: Realistic household days run end to end through the chat tools, and each step's answer
  matches what the app would show.
acceptance:
  - [ ] Scenarios (in-memory store, household day advanced explicitly): weekly grocery haul with
        `apply_changes` (dry run + confirm), staples and counted items; raw chicken bought, frozen the
        same day, thawed in the fridge days later, marinated (prepared-raw via `convert_stock`),
        cooked into a dish (`record_ready_food` + `consume`), portions eaten (`consume_ready_food`),
        leftovers expire on time; cold-water thaw then next-day read (expired) and refused refreeze;
        a cooked pantry lot moved to ready food; corrections (wrong bought date, wrong storage, wrong
        type) refused or applied per the rules; mistakes reversed with `undo_request`; a replayed
        `requestId` makes no second write; a stale `expectedRevision` writes nothing.
  - [ ] After every step the document's safety reading through `shared/foodSafety.js` equals the
        bridge's `get_inventory` / `get_ready_food` verdict (app/chat agreement).
  - [ ] ChronaSense compatibility: `npm run test:ledger-contract` passes and `mealConsumptions` /
        `cookedMeals` records written in the scenarios match the ledger contract shapes.
constraints: Test files only. A scenario that exposes a product bug is recorded (failing test kept
  as `test.todo` with the finding) and reported, not fixed in this task.
verification: `npm run test:bridge`; `npm run test:ledger-contract`; `git diff --check`.

### TASK-105 · Test-only: `release-hardening.spec.js` expiry-plan case fails on Sundays
status: done
note: reconciled 2026-12-25 (AP-MP-20261225-125): tip e1a4b3f is not an ancestor, but its test change is on origin/main (ae2dd40, via PR #7). Test-only, no deploy step.
owner: Claude (trivial test-fixture fix, 2026-11-29) · independent review
risk: Low (test file only)
source: ROADMAP Known Issue (2026-11-29); owner: resolve or document the failing tests before release
branch: `task-105-expiry-plan-weekday` from `main`
files: `tests/release-hardening.spec.js`; TASKS.md; CHANGELOG.md; TEST_REPORT.md; planning/ROADMAP.md.
objective: The "review expiry-plan imported handler arguments stay literal" case passes on every day of
  the week without weakening any assertion.
acceptance:
  - [ ] The fixture plans the recipe on a weekday that is never today (computed from the page's own
        date), or the page clock is pinned to a non-Sunday; no assertion changed.
  - [ ] The spec passes with the clock pinned to each of the seven weekdays.
constraints: Test file only; no app change.
verification: `npx playwright test tests/release-hardening.spec.js --project=local`; `git diff --check`.

<!-- Paste new tasks above this line. Oldest/done tasks sink to the bottom. -->

### TASK-076 · MCP conversational stock consumption — `consume_stock`
status: done
owner: owner-directed planning + implementation (Codex)
risk: STRICT (red-zone, D-032): new authenticated pantry quantity mutation and possible non-staple tombstone.
source: direct owner authorization, “PROGRAM CONTINUATION — CLOSE TASK-075 AND BUILD TASK-076” (2026-10-08).
depends-on: TASK-075 (done); TASK-072 and TASK-073 (done).
files: workers/conversational-bridge/src/mcp.js; workers/conversational-bridge/src/errors.js; workers/conversational-bridge/src/operations/inventory.js; workers/conversational-bridge/src/operations/quantity.js (new pure unit helper); workers/conversational-bridge/test/operations-consume-stock.node.js; workers/conversational-bridge/test/mcp-consume-stock.node.js; workers/conversational-bridge/test/mcp.node.js; workers/conversational-bridge/test/mcp-consume.node.js; workers/conversational-bridge/test/mcp-stock-state.node.js; workers/conversational-bridge/test/mcp-set-quantity.node.js; workers/conversational-bridge/README.md; docs/DECISIONS.md (D-082 addendum); CHANGELOG.md; TEST_REPORT.md; TASKS.md status field.
branch: task-076, fresh isolated worktree from the synchronized TASK-075 closeout main.

live findings (inspected on main at TASK-075 closeout SHA 3d18677):
  - `inventory.setQuantity()` is an absolute write and can relabel units; do not use it directly for conversational deltas.
  - `setCountedQuantity()` only permits explicitly non-staple rows with finite positive quantity and an exact stored-unit precondition. Staples are stock-level tracked; ambiguous classification is refused.
  - Canonical `inventory.markOutOfStock()` preserves a staple row and sets `stockLevel: 'empty'`; for non-staples it removes the row and writes `deletions.pantry[id]` tombstone. Ambiguous classification fails safely.
  - `inventory.markInStock()` is staple-only. Firestore writes use a whole-document revision check plus `currentDocument.updateTime`; pantry tombstones require field paths `pantry` and `deletions.pantry`.
  - App `deductIngredientsForRecipe()` excludes staples, then calls `toGrams()` and falls back to factor `1` for unknown pantry units. This client-only helper is unsafe for conversational consumption and must not be reused.
  - Canonical ingredient/recipe units observed include `g`, `kg`, `ml`, `pieces`, `pcs`, `can`, `pack`, `bunches`, `cloves`, `stalks`, `tbsp`, and `tsp`; `per 100g` also appears as a custom metadata unit and is not a consumable stock unit. No unit conversion is needed for the app's existing absolute-count contract.

objective:
  Add one strict, existing-item-only MCP delta command for “I used 300g chicken” and “I used 3 eggs.” Use stable `ingredientId`; never create an item or ask the model to calculate an absolute resulting quantity.

tool contract:
  - Add exactly one tool, `consume_stock`, keeping all existing tools. Input is strict `{ ingredientId, quantity, expectedUnit, expectedRevision }`: nonblank ingredientId and expectedUnit strings; finite quantity > 0; integer expectedRevision >= 0. Reject unknown keys (including uid/path/collection) before Firestore reads.
  - Use existing fixed-owner authorization and `mealprep:write`; require expectedRevision, compare after the one read, write once with Firestore update-time precondition, and never retry. Successful mutation increments revision exactly once. No OAuth, route, secret, dependency, or Firestore schema changes.
  - The pure helper explicitly classifies supported units and has no fallback conversion. Permit exact same-unit arithmetic for explicitly supported canonical stock units. Permit only exact metric scaling `g`↔`kg` and `ml`↔`L`; preserve case-sensitive canonical spelling, including keeping `pcs` distinct from `pieces`. Reject blank/unknown units (including metadata-only `per 100g`), mass-volume conversion, cups-to-grams, pieces-to-grams, cans/packages to other units, and unsupported aliases. Do not normalize unrelated units.
  - `expectedUnit` is a precondition describing the unit used by the caller; it is never persisted. Convert only the requested delta into the stored unit under the helper's exact rules, then subtract it directly from the current quantity.
  - Require an existing, explicitly non-staple row with finite current quantity and valid stored unit for partial numeric consumption. Missing/malformed quantity or ambiguous staple classification fails without write. Never call `setQuantity()` with a model-computed absolute result.
  - Over-consume fails as `insufficient_stock`, with zero write and no clamping. Partial consume preserves id and metadata and updates only quantity/update time.
  - Exact zero non-staple delegates to canonical `markOutOfStock()` removal/tombstone behavior and atomically writes `pantry` plus `deletions.pantry`; no zero-quantity row remains.
  - Staple quantities remain stock-level tracked: reject partial counted consumption. If a read proves a finite stored quantity and the requested delta exactly consumes that quantity, use canonical `markOutOfStock()` so the staple identity remains and `stockLevel` becomes `empty`; never set a numeric staple remainder. Unknown/ambiguous staple classification fails safely.
  - Writes may change only pantry state, `deletions.pantry` when exact-zero non-staple removal requires it, and normal revision/update-time metadata. Shopping, ready food, mealConsumptions, recipes, and unrelated inventory rows remain unchanged.
  - MCP annotations must reflect non-idempotent delta semantics. Description requires stable IDs from `get_inventory`, asks which item for duplicate name matches, requires a fresh read and exact delta for “all,” and warns against replaying with a fresh revision.

acceptance:
  - [x] MCP exposes exactly eight tools; `consume_stock` has the strict schema above and correct write-scope security metadata.
  - [x] The MCP quantity schema explicitly requires finite positive numbers; overflowed JSON `1e999` is rejected before any Firestore access, while direct operation calls still reject `Infinity` before mutation.
  - [x] Pure helper tests cover supported same-unit arithmetic and g/kg, ml/L scaling, plus unknown/blank units, unsupported aliases/conversions, dimension mismatch, and no fallback factor.
  - [x] Partial non-staple consumption preserves identity/metadata; exact zero removes non-staple with tombstone; exact zero staple uses stockLevel empty; ambiguous classification and partial staple consumption reject with zero mutation.
  - [x] Over-consume returns `insufficient_stock` without clamping or mutation. Unit mismatch, unsupported conversion, missing unit/quantity, stale revision, invalid input, and unknown identity all make zero writes.
  - [x] Same-revision races, exact-zero races, and over-consume races are adversarially covered: at most one competing write wins, others conflict/fail; no automatic retry.
  - [x] Duplicate-name rows act only on the supplied stable id; numeric/float ids round-trip. Unrelated pantry rows, shopping, cookedMeals, mealConsumptions, and recipe data remain byte-identical.
  - [x] Existing set_inventory_quantity, mark_out_of_stock, mark_in_stock, read tools, and REST routes retain behavior.
  - [x] Clarification cases are documented/tested: 300g chicken; 0.3kg chicken; 3 eggs; half an egg (same-unit arithmetic only, no unit invention); 1 cup chicken; 500ml milk; 0.5L milk; 900g from 500g; all chicken (must first read exact amount/unit/revision); last 3 eggs; 2 cans tomatoes.
  - [x] `mcp.js` remains a thin adapter with no unit conversion, staple classification, tombstone, or pantry-array logic.

constraints: Existing-item consumption only. Do not implement add_stock, create-item, inventory quantity set, new app deduction behavior, shopping/meal-planning/ready-food/recipe changes, OAuth changes, Worker routes, deployments, production Firestore access/writes, or data schema changes. Use no app client conversion/deduction helper. Preserve existing semantics outside the explicitly authorized consume_stock operation.

verification:
  - [x] Focused new consume-stock suites; full `npm run test:bridge`; root `npm test`; changed-JS syntax checks; `git diff --check`; delta secret scan; `npm audit --omit=dev`; `tools/Verify-Decisions.ps1`; `tools/Check-DocsConsistency.ps1` compared with baseline; Wrangler dry-run only; complete SELF_REVIEW.md and QA.md.

merge/deployment gate: Stop at `status: review`. Independent STRICT review is required under D-032. Do not integrate, deploy, run a production pilot, or perform a production write. Landing after review remains `approved` for owner merge, never `done`.

owner-authorized continuation (2026-10-08): independent STRICT PASS for candidate `11acb93080bfce6e8278f34ddba67605fc18c0c0`; fast-forwarded to main at the same SHA and verified on integration. Deployed Worker version `ea6b6d79-4097-4530-93f4-e50e18e8f7ca` at 100%. Read-only Cloudflare deployment history confirms the version immediately live before TASK-076 was `85767a48-23d6-4347-9647-d7dcdecbac3e`, which is the correct rollback target; `154b5f14-6f53-4265-b49b-6adf2b5362f2` was the deployment before that. Production acceptance PASS is based on owner-authoritative evidence supplied 2026-10-08: item `1782470280618.3713` Coconut cream, `600 ml -> consume 1 ml -> restore 600 ml`, revisions `29516 -> 29517 -> 29518`, exactly two writes (one `consume_stock`, one `set_inventory_quantity` restoration), zero retries/recovery writes, no tombstone, unrelated inventory and ready food unchanged. No OAuth configuration was changed. TASK-076 is done.

### TASK-077 · MCP conversational stock replenishment — `add_stock`
status: done
owner: owner-directed planning + implementation (Codex)
risk: STRICT (D-032): authenticated pantry quantity delta mutation.
source: direct owner authorization, “PROGRAM CONTINUATION — CLOSE TASK-076, THEN START TASK-077” (2026-10-08).
depends-on: TASK-076 (done); TASK-072 and TASK-073 (done).
files: workers/conversational-bridge/src/mcp.js; workers/conversational-bridge/src/operations/inventory.js; workers/conversational-bridge/test/operations-add-stock.node.js; workers/conversational-bridge/test/mcp-add-stock.node.js; workers/conversational-bridge/test/mcp.node.js; workers/conversational-bridge/test/mcp-consume-stock.node.js; workers/conversational-bridge/test/mcp-set-quantity.node.js; workers/conversational-bridge/test/mcp-stock-state.node.js; workers/conversational-bridge/README.md; CHANGELOG.md; TEST_REPORT.md; TASKS.md status field.
branch: task-077, fresh isolated worktree from synchronized TASK-076 closeout main `c66693b8d2765ef9317eaf47a8dab606098c544b`.

live findings (verified against canonical app and Worker code before implementation):
  - App purchase merge keeps the existing item id and metadata; it does not create/reconstruct rows.
  - Non-staple purchase merge leaves `purchaseDate` unchanged so the oldest stock governs freshness; it refuses printed-expiry and already-expired items. New input carries no date/expiry/storage override, so the bridge preserves those fields.
  - App purchase merge updates `updatedAt`; staple purchase merge sets `stockLevel: 'full'` and clears `suggestDismissed`. Its grocery reconciliation is app-only and is not part of this Worker operation.
  - `consume_stock` introduced the shared pure `convertQuantity` helper. Reuse it; do not add a second unit table.
  - Existing Worker stock-state semantics preserve staple rows, remove/tombstone non-staples on mark-out, and only mark staples in stock. A missing/tombstoned item cannot be safely reconstructed by this operation.
  - App `pantryDaysLeft()` compares against the browser's local calendar date; the stateless Worker has UTC and pantry rows store no timezone. Preserve the merge safety rule with a conservative date window: refuse rows whose expiry could differ by timezone, rather than guessing.

objective:
  Add one existing-item-only MCP delta command for “I bought 12 eggs” and “I bought another 500g chicken.” The Worker applies the converted increment to the live stored quantity; the model never computes an absolute resulting total.

tool contract:
  - Add exactly one tool, `add_stock`, keeping all prior tools. Input is strict `{ ingredientId, quantity, expectedUnit, expectedRevision }`: nonblank ingredientId and expectedUnit strings; finite quantity > 0; integer expectedRevision >= 0. Reject unknown keys (including uid/path/collection) before Firestore reads. Do not accept caller UID, paths, collections, storage, or date metadata.
  - Require the existing fixed-owner authorization and `mealprep:write`; require expectedRevision, compare after one read, write once with Firestore update-time precondition, and never retry. Successful mutation increments revision exactly once. No OAuth, route, secret, dependency, or Firestore schema changes.
  - Reuse `operations/quantity.js` `convertQuantity`: exact same-unit arithmetic and only `g`↔`kg`, `ml`↔`L`. Reject unknown/blank units, aliases not explicitly supported by the helper, mass-volume/count-mass conversions, package/can conversions, and any fallback factor. `expectedUnit` is a precondition for the incoming delta, not a persisted replacement.
  - Server reads current quantity and adds the converted delta. Reject non-finite result or a result that cannot represent an increase; never clamp, wrap, or silently discard the increment. Keep decimal arithmetic behavior consistent with the existing app purchase merge where safely representable.
  - Preserve existing row id, purchaseDate, expiry/dateMode, storage, category, and other metadata. Update `updatedAt`. Do not create/reconstruct absent rows or change Firestore schema.
  - Preserve canonical freshness boundaries: printed-expiry-mode rows cannot merge; refuse non-staple rows whose canonical purchase freshness is already expired; do not refresh/reset dates as an add-stock side effect. Since app freshness uses local calendar dates and no timezone is stored, fail with zero mutation when the Worker cannot unambiguously establish freshness around a UTC/local date boundary. If required metadata is malformed or cannot be merged safely, fail with zero mutation.
  - For a staple with safe numeric quantity and unit, apply the same reviewed delta rules, set `stockLevel: 'full'`, and clear `suggestDismissed`, consistent with app purchase merging. For a stock-level-only staple without numeric quantity/unit, refuse and direct the caller to existing `mark_in_stock`; do not invent quantity semantics.
  - For an existing live staple row marked `empty`, numeric replenishment may add to its stored quantity and restore `stockLevel: 'full'`. Absent/tombstoned rows and non-staple rows removed by canonical mark-out are not resurrected. Reject unsafe live out-of-stock states rather than guessing.
  - Writes may change only the target pantry row, normal update/revision metadata, and only fields already touched by canonical pantry writes. Shopping, cookedMeals, mealConsumptions, recipes, and unrelated inventory remain unchanged; no app-side grocery reconciliation is added.
  - MCP description requires stable ids from `get_inventory`, clarifies duplicate names, asks for exact amount/unit, and warns this non-idempotent delta must not be replayed with a fresh revision. Annotation reflects non-idempotent write semantics.

acceptance:
  - [x] MCP exposes exactly nine tools; `add_stock` uses the strict schema above and correct write-scope security metadata.
  - [x] Same-unit and supported metric deltas add to the live quantity and preserve item id and metadata; update time and revision change exactly once.
  - [x] Stale revision, same-revision add/add race, add/consume race, add/set-quantity race, and add/mark-out race are covered; at most one competing write wins, losers conflict/fail, and automatic retries are zero.
  - [x] Overflow, unit mismatch, unsupported conversion, blank/unknown units, staple ambiguity/stock-level-only staple, invalid freshness metadata, expired or timezone-ambiguous rows, absent rows, and tombstones all fail with zero writes.
  - [x] Numeric staples follow canonical add/restock semantics and become `full`; no numeric staple quantity is invented.
  - [x] Purchase/expiry/storage metadata follows canonical merge rules; no row identity/date/storage reconstruction occurs.
  - [x] Unrelated pantry, shopping, ready food, mealConsumptions, and recipe data remain unchanged. Existing consume_stock, set_inventory_quantity, mark_in_stock, and mark_out_of_stock tests/regressions pass.
  - [x] `mcp.js` remains a thin adapter; unit conversion, freshness/staple classification, and pantry-array logic remain in the operation/domain layer.

constraints: Existing-item replenishment only. Do not implement item creation, tombstone resurrection, package guessing, app manual leftovers, shopping automation, generic mutation, ready-food/inventory/shopping/meal-planning changes outside the authorized Worker operation, OAuth/auth changes, Worker routes, tool-count changes beyond the one new tool, or Firestore schema changes. Do not deploy or perform production Firestore reads/writes. Do not change TASK-075 shared freshness or TASK-076 consume semantics.

verification:
  - [x] Focused add-stock operation (5/5) and MCP tests (9/9); MCP schema/write tests; stale revision and all four races; existing stock-operation regressions.
  - [x] Full `npm run test:bridge` (250/250); root `npm test` (725/725); changed-JS `node --check`; `git diff --check`; delta secret scan; `npm audit --omit=dev` (0 vulnerabilities); `tools/Verify-Decisions.ps1` (110/110); `tools/Check-DocsConsistency.ps1` against baseline (55 unchanged); Wrangler dry-run only; SELF_REVIEW.md and AI-verifiable QA.md checks.

merge/deployment gate: Stop at `status: review` for independent STRICT review. Do not integrate, push, deploy, or run a production pilot/write.

owner-authorized closeout (2026-10-08): independent STRICT PASS for candidate `9561f6658babe4631f5d8abd7a1ceddc8a31817d`; fast-forwarded to main unchanged. Deployed Worker version `4e0200cc-7e4d-4559-b9fe-00a2e2ef299f` at 100% (previous `ea6b6d79-4097-4530-93f4-e50e18e8f7ca`; rollback target `85767a48-23d6-4347-9647-d7dcdecbac3e`). Deployment evidence commit `b0b944250bdff34fd0cd30fce157378b27fff177`. Production acceptance PASS on owner-authoritative live evidence: live tool count 9; `add_stock` schema verified; Chia Seeds `buy_1789969547020_2zpdy` `10 g -> add 1 g -> 11 g -> restore 10 g`; revisions `29518 -> 29519 -> 29520`; exactly two writes, zero retries, zero recovery writes; inventory count 97 and ready food 2 before/after; unrelated inventory unchanged; item id/unit/storage/stock status preserved; `updatedAt` changed as expected. Shopping preservation was NOT verified live because no shopping read tool exists; this is a documented verification gap, not a zero/false result. The shopping boundary is supported by code/review evidence only: `addStockTool` (`src/mcp.js`) writes `fieldPaths: ['pantry']`, `patchUserDocument` (`src/firestore.js`) sends only that mask plus `version` under an update-time precondition, and `test/mcp-add-stock.node.js` asserts shopping is unchanged. No further production writes or deployment were performed during closeout. TASK-077 is done.

### TASK-075 · Shared ready-food leftovers/takeout freshness contract
status: done
owner: owner-directed planning + implementation (Codex)
risk: STRICT (D-032): additive MCP ready-food write contract plus shared app/Worker domain semantics.
source: owner "TASK-075 — CONTINUE WITH SHARED READY-FOOD FRESHNESS CONTRACT" (2026-10-07)
depends-on: TASK-074 (done); TASK-073 (done)
files: shared/readyFoodContract.js (new shared source); index.html; app.js; docs/ARCHITECTURE.md; docs/DATA_MODEL.md; docs/DECISIONS.md (D-082 addendum); workers/conversational-bridge/src/operations/readyFood.js; workers/conversational-bridge/src/mcp.js; workers/conversational-bridge/test/operations.node.js; workers/conversational-bridge/test/mcp-write.node.js; workers/conversational-bridge/test/mcp.node.js; workers/conversational-bridge/test/ready-food-contract.node.js (new); tests/ready-food-contract.spec.js (new); workers/conversational-bridge/README.md; CHANGELOG.md; TEST_REPORT.md; TASKS.md status field.
objective:
  Extract one minimal canonical ready-food contract consumed by both the classic-script browser app
  and the conversational Worker. Extend existing record_ready_food with optional canonical source
  semantics for leftovers/takeout while preserving all auth, revision, one-write, and legacy-call
  behavior. No new MCP tool or standalone external-meal history.
live findings (verified on origin/main 05a168ce):
  - app.js openManualCookedModal() defaults source to leftovers, fridgeLife to 3, freezerLife to 90;
    saveManualCookedMeal() accepts only leftovers/takeout and stores both freshness values.
  - docs/DATA_MODEL.md defines cookedMeal.source as optional 'leftovers' | 'takeout'.
  - Worker recordCookedFood() currently omits source and stores fridgeLife/freezerLife as null.
  - record_ready_food writes only cookedMeals, requires expectedRevision, and already permits
    recipeId:null. D-082's mealConsumptions ledger records actual consumption only; recording food
    brought home must not append a mealConsumption or invent recipe/cooked ids.
  - App entry is classic-script index.html -> app.js; Worker is ESM. Use the smallest shared plain
    JS contract that both can consume without a build-system rewrite. If Wrangler cannot bundle it
    safely, stop with the exact runtime constraint.
contract:
  - One shared source defines allowed sources exactly ['leftovers','takeout'], fridgeLife 3,
    freezerLife 90. Replace active app literals with reads from this shared source.
  - record_ready_food accepts optional source, strictly limited to the shared enum. When present,
    persist source and derive both freshness values from the shared contract. Never accept
    caller-provided freshness values. When omitted, preserve existing record shape/behavior (source
    absent, freshness unknown) and recipeId null semantics.
  - Expose source in ready-food returned items as nullable so legacy unknown-source records remain
    distinguishable from takeout/leftovers. No changes to consume_ready_food semantics.
  - Keep cookedMeals as the only written Firestore field; preserve mealprep:write, fixed owner,
    expectedRevision guard, updateTime precondition, exactly one guarded write, and no retries.
  - No pantry/shopping/history/mealConsumptions side effects. Discard is not consumption.
acceptance:
  - [x] Browser app and Worker import/read the same shared contract; active app/Worker paths contain
        no duplicate source/default literals. App modal behavior remains source=leftovers, 3 fridge,
        90 freezer; takeout remains selectable and receives the same defaults.
  - [x] record_ready_food optional source enum is strict; leftovers and takeout each persist source
        and canonical 3/90 freshness; arbitrary/invalid source is rejected with zero write.
  - [x] Omitted source preserves the current record semantics; recipeId:null remains valid; returned
        ready-food items expose known source and nullable legacy source without fabricating ids.
  - [x] Correct revision produces exactly one cookedMeals write; stale revision produces zero writes;
        same-revision race yields exactly one success and one conflict; no automatic retry.
  - [x] Existing consume_ready_food behavior/contract and mealConsumptions ledger are unchanged;
        recording ready food appends no consumption fact. Pantry and shopping remain byte-identical.
  - [x] Chaos cases are documented/tested for the limits of this deterministic command: integer
        portions required; split fridge/freezer state uses separate records; outside-meal history is
        not fabricated; discard never calls consume_ready_food.
constraints:
  - No new MCP tool, generic mutation, item creation, OAuth/secrets/routes/TARGET_UID change, or
    caller-supplied freshness override. No deployment or production Firestore access/write in this
    task. Do not edit screenshots/ or unrelated TASK-065/TASK-066.
verification:
  - [x] Focused shared-contract, app behavior, MCP write, schema, invalid-source, legacy, revision,
        race, ledger, and untouched-pantry/shopping tests; record exact commands/counts.
  - [x] npm run test:bridge; root npm test (Playwright); node --check for changed JS; Wrangler
        deploy --dry-run only; dependency audit; Verify-Decisions.ps1; Check-DocsConsistency.ps1;
        git diff --check; delta secret scan; SELF_REVIEW.md and QA.md.
merge/deployment gate:
  Owner-relayed independent STRICT review returned PASS for candidate
  0d1059e02483a3f059bdcb93d587ca521c897c28. Integrated by fast-forward with the same SHA.
  Production Worker version 85767a48-23d6-4347-9647-d7dcdecbac3e is serving 100%; previous live
  version 154b5f14-6f53-4265-b49b-6adf2b5362f2 (also the immediate rollback version) and earlier
  deployment a7c7d71c-017a-4989-922c-671ab371b3e3 were captured. Auth recovered by refreshing only the child
  process token from the existing user-scope credential. Live connector acceptance passed: exactly
  seven tools are exposed; record_ready_food exposes optional source enum leftovers|takeout and
  servings integer 1..99. Invalid fractional servings (1.5) and invalid source were each rejected
  with zero mutation; the invalid-source check ended at revision 29516 and ready-food count 2, with
  no test record, retry, or production write. Production read evidence also confirmed inventory,
  shopping, and OAuth unchanged. The live connector's schema-validation rejection is not claimed as
  an independent exercise of backend domain validation; that remains supported by reviewed code and
  automated tests. No raw MCP tools/list response was retrieved. TASK-075 is closed; TASK-076 may
  begin after the closeout commit is pushed and main/origin are synchronized.

### TASK-078 · Reliability Recovery V1 — Phase 1 import and backup repairs
status: done
owner: codex
source: Explicit owner assignment, 2026-11-06; audit F5/F6/F7
depends-on: none
objective:
  Repair imported grocery markup execution, partial rejected imports, incomplete internal
  backups, and restore/tombstone conflicts. Preserve current merge and deletion contracts.
files:
  - app.js
  - tests/reliability-recovery-v1.spec.js
  - docs/FEATURES.md, docs/DATA_MODEL.md, docs/DECISIONS.md (Phase 1 notes only)
  - audit-evidence/2026-11-06/** (unaltered audit artifacts plus SHA-256 manifest)
  - audit-evidence/recovery-v1/** (plan, before/after verification and review evidence)
  - TASKS.md (this task only), CHANGELOG.md, TEST_REPORT.md
  - REVIEW.md (independent reviewer only)
acceptance:
  - [x] Preserve the complete November 6 audit and verify its artifact hashes.
  - [x] Reproduce all four defects before changing app code; record the failing checks.
  - [x] Grocery category and other untrusted values in the same row renderer remain inert text;
        existing numeric and string grocery ids still work without executable interpolation.
  - [x] Parse, validate and build imports on detached state before replacing any AppState field.
        Rejected imports leave runtime data, primary storage and deletion records unchanged.
        A failed local save restores the pre-import runtime; no cloud write occurs on rejection.
  - [x] Internal backups contain cookHistory and prepModeSession as well as existing fields;
        restore these through reload. Older backups missing them retain their existing defaults.
  - [x] Restore revives only ids actually present in each restored collection, with a fresh
        updatedAt, and clears only their matching collection tombstones. Preserve unrelated
        deletion evidence and append-only meal facts/conflicts. Do not rewrite historical ids,
        cooking dates or consumption facts, or fabricate consumption from restored portions.
  - [x] Restored items survive reload, cloud read, stale remote tombstones during a version
        conflict, and real-time reconciliation; a genuinely later deletion still wins.
  - [x] Failed safety-backup writes abort Clear/Import; malformed backups do not overwrite data.
  - [x] Relevant regressions, ledger contract, complete npm test, worker/bridge tests, self-review,
        QA and an independent read-only review pass; status becomes review, never done.
constraints:
  - Isolated branch task-078-reliability-recovery-v1 from origin/main at 144c7f5; leave the
    original checkout and its untracked screenshots untouched. Synthetic local/mock data only.
  - No merge, push to main, deployment, live cloud/connector writes, migrations, secrets changes, Phase 2,
    stock-math repair, shopping redesign, or new framework/dependency.
  - Keep JSON export 1.6 and legacy partial-import support. Missing fields remain optional;
    keep duplicate-id local precedence and fill-only plans; reject malformed provided structures.
  - Internal backup completeness is in scope; do not redesign exported-history semantics.
  - Resolve the transaction tombstone filter with the existing updatedAt LWW rule only as needed
    for restored records; preserve deletion namespaces and MASS_DELETE_GUARD behavior.
verification:
  - Run new focused browser checks before implementation, then focused related suites and the
    ledger compatibility gate; verify synthetic desktop/mobile markup and backup/reload flows.
  - npm test (full local project); npm run test:worker; npm run test:bridge; node --check;
    git diff --check; changed-handler/escaping/persistence review; artifact SHA-256 verification.
  - Independent reviewer inspects final diff, compatibility and actual test evidence; no production
    testing or automation runners with merge/push behavior.

evidence:
  - audit-evidence/recovery-v1/REPORT.md and application.patch; independent PASS in REVIEW.md.
  - Before: 40 targeted cases, 7 passed / 33 failed against original source. After: 40/40;
    focused recovery/deletion/ledger 98/98; complete npm test 776/776; Worker 9/9; bridge 254/254.
  - All 112 decision pointers pass. Docs-consistency has 55 existing warnings on both baseline
    and candidate, with zero new warnings. Original audit artifacts: 27/27 hashes unchanged.
  - No merge, push, deployment, migration, production access/write, or Phase 2 work. Broad unrelated
    import XSS and offline-restore/stale-cloud scalar sync risks remain explicitly documented.


release-hardening assignment (owner, 2026-11-06):
  Continue the completed Phase 1 candidate at 6f03531; preserve its implementation and evidence.
  Additional files: tests/release-hardening.spec.js, audit-evidence/release-hardening/**,
  scoped documentation/journals (including docs/ARCHITECTURE.md and STATUS.md) and a PR/deployment/rollback checklist. REVIEW.md remains
  independent-reviewer-owned. No Phase 2, production writes, merge or deployment.
release-hardening acceptance:
  - [x] Reproduce and escape import-controlled recipe, Storage Guide and Cooking Hacks output,
        including inline handlers and reachable Plan/Prep/Nutrition views. Preserve string/numeric ids.
  - [x] Restrict Restore to an online, signed-in account after its cloud read, checking again at
        confirmation. Preserve the backup and report unsuccessful cloud confirmation accurately.
        This deliberately avoids account-unsafe scalar sync precedence or a general sync redesign.
  - [x] New regressions fail on the preserved candidate and pass after repair; existing recovery,
        Shop/Prep/Fridge, ledger and MCP tests remain green. Full offline-isolated npm test passes.
  - [x] Final independent review, self-review and QA pass; record remaining limits and rollback.
  - [x] Commit verified changes on the existing task branch and prepare the PR/release handoff.
        Feature-branch publication for a draft PR is authorized by this assignment; never push main.
release-hardening evidence:
  - audit-evidence/release-hardening/REPORT.md, application.patch, RELEASE_CHECKLIST.md and PR_BODY.md.
  - New 37 cases: 2 pass/35 fail on preserved 6f03531; after 37/37. Focused 135/135;
    complete local npm 813/813 (zero skip/flaky); Worker 9/9; bridge 254/254.
  - Independent release-hardening review PASS appended to REVIEW.md; no must-fix remaining.
    All 47 prior evidence files unchanged; 115 decision pointers pass; 55 identical docs warnings.
verification addendum:
  - Preserve earlier evidence unchanged. Capture new red/green results, full suite, worker/bridge,
    syntax/whitespace, decision pointers, documentation warning delta and original audit integrity.


### TASK-079 · Home Favorites and Air Fryer cooking method
status: done
owner: codex (explicit owner implementation assignment, 2026-11-06)
source: Owner request: exactly two small feature improvements
objective:
  Show all strictly favorited recipes visibly on Home with existing details/planning/favorite
  actions, and add explicit air-fryer equipment/editor/quick-filter support without retagging ovens.
files:
  - app.js, style.css
  - tests/home-favorites-air-fryer.spec.js
  - tests/paste-import-metadata-and-ranges.spec.js (existing Air Fryer vocabulary expectation only)
  - docs/FEATURES.md, docs/DATA_MODEL.md, docs/DECISIONS.md (scoped notes)
  - feature-evidence/task-079/** (tests, screenshots, report, offline test config, PR body)
  - TASKS.md (this entry), CHANGELOG.md, TEST_REPORT.md, STATUS.md
  - REVIEW.md (independent reviewer only)
acceptance:
  - [x] Visible Home section titled "❤️ My Favorites" shows every recipe with favorite === true,
        without a cap or dependency on recipe-list filters; simple empty state and mobile layout.
  - [x] Reuse existing read-only recipe details, favorite state/toggle and Add to Plan batch action;
        favorite changes immediately refresh Home. Existing plan duplicate prevention is preserved.
  - [x] Imported names/ids remain inert text/literal handler arguments in the new surface.
  - [x] air-fryer is a recognized equipment slug with create/edit checkbox and visible primary
        Air Fryer chip, including a useful zero-match state. Match explicit tags only; no oven retagging.
  - [x] Normalization, edits, local reload, existing JSON imports/exports and combined filters retain
        air-fryer alongside other equipment; legacy recipes remain compatible.
  - [x] Focused browser tests, full local npm regression, syntax/whitespace, self-review, AI QA and
        separate independent review pass. Capture and visually inspect desktop/mobile screenshots.
  - [x] Commit on new task branch and prepare a draft PR; stop at review, never merge/deploy.
constraints:
  - Branch task-079-home-favorites-air-fryer from origin/main e497156. Original checkout/screenshots
    and earlier evidence untouched. Synthetic data only; no production writes or live MCP calls.
  - Exactly these two features. No inventory, shopping, sync or MCP code changes; planning reuses
    the existing Add to Plan flow and its existing derived shopping refresh, without altering it.
  - No new frameworks, dependencies, persisted collections, schema or export version. No sample or
    oven equipment inference/backfill. No merge, main push or deployment without owner approval.
verification:
  - New tests before implementation then green focused suite plus existing method/discovery,
    recipe preservation, details/favorite picker and plan-flow coverage; full npm test local only.
  - External browser requests blocked; node --check, git diff --check, decision pointers and docs
    warning delta; source review confirms prohibited domains unchanged. Independent review append.

evidence:
  - feature-evidence/task-079/REPORT.md, CANDIDATE_SHA256.json, four screenshots and PR_BODY.md.
  - New21: baseline20fail/1compatibilitypass; focused109/109, affectedpaste12/12,
    final full834/834 withzero skip/flaky/errors. Initialfull833/834 retained; existing obsolete
    Air-Fryer-is-unknown expectation updated without weakening unknown-equipment rejection.
  - 118 decision pointers; docs 55 identical baseline warnings; independent Scoped PASS in REVIEW.md.
    No remaining must-fix. Commit and draft PR handoff follow on this task branch only.

<!-- TASK TEMPLATE — copy and fill:

### TASK-001 · <short title>
status: todo → codex
source: BQ-<id>
depends-on: none
files: path/to/file.js, path/to/other.js
acceptance:
  - [x] criterion 1
  - [x] criterion 2
constraints: <any hard limits — deps to use/avoid, perf, backward compat>
notes: see ADR or PRD reference if applicable

-->

### TASK-121-SW-SCOPE-TESTS · Service worker scope tests: subpath, query string, offline after update
owner: autopilot
status: done
source: TASK-121 final review should-fix 2
depends-on: none
files: tests/app-shell-update.spec.js
acceptance:
  - [x] New cases for subpath (/Meal-Prep/), query-string and offline-after-update launches
  - [x] `npx playwright test tests/app-shell-update.spec.js --project=local` passes
  - [x] No change to app code, sw.js, playwright config or package files
constraints: test-only; a revealed bug is marked fixme and reported, not fixed.
verification: npx playwright test tests/app-shell-update.spec.js --project=local

### TASK-121-ROLLBACK-TEST · Automated rollback test from the released shell to 0679ca8
owner: autopilot
status: done
source: TASK-121 final review should-fix 3
depends-on: none
files: tests/task-121-rollback.spec.js
acceptance:
  - [x] Spec under tests/ serves both shells from local fixtures (released shell from the working tree, 0679ca8 from git objects) and drives the rollback in Playwright
  - [x] Passes locally; command and result in TEST_REPORT.md
  - [x] No change to app code, sw.js, playwright config or package files
  - [x] TASKS.md entry and CHANGELOG.md on the branch
constraints: test-only; if rollback is unsafe, record the finding and do not fix app code.
verification: npx playwright test tests/task-121-rollback.spec.js --project=local

### AP-MP-20261211-012 · Mobile Recipes header: make Add New Recipe visible at 390px
owner: autopilot
status: done
source: autopilot discovery (usability)
depends-on: none
files: style.css, tests/recipes-header-mobile.spec.js
acceptance:
  - [x] At 360/390px Add New Recipe is fully inside the container, no horizontal scroll (local Playwright)
  - [x] documentElement.scrollWidth <= viewport width
  - [x] Existing mobile specs pass; desktop single row unchanged
constraints: CSS only, no app code.
verification: npx playwright test tests/recipes-header-mobile.spec.js tests/mobile-layout.spec.js tests/final-daily-mobile.spec.js tests/mobile-home-polish.spec.js --project=local

### AP-MP-20261211-013 · Mobile: enlarge expiry banner View and dismiss controls to 44px
owner: autopilot
status: done
source: autopilot discovery (usability)
depends-on: none
files: style.css, tests/banner-tap-targets.spec.js
acceptance:
  - [x] At 390px the banner View and dismiss each have a >=44x44 bounding box, asserted in local Playwright
  - [x] Banner height grows by no more than ~8px (negative margins keep it unchanged)
  - [x] Dismiss and View behaviour unchanged
constraints: CSS-only; no app.js change.
verification: npx playwright test tests/banner-tap-targets.spec.js tests/food-attention-notifications.spec.js tests/mobile-layout.spec.js --project=local

### AP-MP-20261211-017 · Remove stale Known Issues entries from planning/ROADMAP.md
owner: autopilot
status: done
source: discovery (backlog) proposal
depends-on: none
files: planning/ROADMAP.md
acceptance:
  - [x] Sunday-test entry removed (fixed by TASK-105, which pinned the page clock to a Wednesday)
  - [x] Grocery tap-target entry updated with measured 33px row height and the current cause (not removed)
  - [x] Docs only; no code or test files modified
constraints: docs only.
verification: local Playwright measurement of .grocery-item height (temporary spec, not committed)

### AP-MP-20261211-020 · Recipes and Kitchen tab switch on mobile: findings note and ranked fix list
owner: autopilot
status: done
source: discovery (performance) proposal; planning/MEAL-PREP-PERF-RELEASE.md "< 100 ms — Recipes, Kitchen missed"
depends-on: none
files: docs/PERF_TAB_SWITCH.md
acceptance:
  - [x] Findings note lists per-tab self-time hotspots from `node tools/perf/profile.mjs --hotspots`, mobile and desktop, 3 runs
  - [x] Each recommended fix has an estimated gain, a risk rating and whether it touches a Hard Rule surface
  - [x] Follow-up implementation tasks are proposed, not built
constraints: research only; no app code changes; separate from TASK-122-ARCH startup work.
verification: node tools/perf/profile.mjs --runs 3 --idle-ms 20000 --hotspots

### P0-20261213-PANTRY-SYNC · Chat inventory change shows as a pantry sync conflict on the phone
owner: Codex builder in isolated worktree; fresh independent Codex reviewer
status: done
release: deployed via PR17 merge816c87b; production acceptance complete2026-12-18.
  Ten live assets match; CI local1158passed/27authorized skips, production155passed/4skips.
  Backup and compatible rollback verified; canonical stock unchanged; authenticated MCP and
  owner physical-phone acceptance passed. No unexpected pantry/ready-food conflicts reported.
  Feature development frozen; recipe/photo/nutrition-goal defects remain separately deferred.
owner decision 2026-12-18: explicitly defer existing nutrition-goal sync alongside recipe/photo defects.
  Preserve exact failing reproduction and production comparison; resume qualification. Conditional
  authorization to proceed with established merge/deploy protocol ONLY after qualification, secured
  backups and applicable real-data/mobile checks. No further scope expansion except introduced
  regressions or direct pantry/cooked compromise.
scope decision 2026-12-18 (owner Option A): resume strictly for pantry/cooked-meal synchronization.
  Restore recipe/photo synchronization to verified production behavior, including removing the
  branch's household-wide merge/photo machinery where separable. Preserve pantry/ready-food
  baselines, account scoping, cache pairing, tombstones, consumption facts, read-before-write and
  conflict parking/resolution. A shared defect that cannot be separated safely requires owner escalation.
  Preserve all round-24 findings and prior recipe/photo issues in a separate deferred task, with
  baseline-vs-branch classification; do not repair deferred issues in this incident fix.
  Verification seams: existing MCP-to-mobile incident and real app load/listener/save/cache/resolution
  paths, cold restart/offline/reconnect, two devices/tabs, pantry and cooked-meal field/fact readback;
  recipe/photo compatibility versus production through those same paths. Full regression suites and
  fresh independent Codex approval required. Today's actual MCP changes need read-only evidence;
  synthetic replay alone must never be called live/mobile acceptance. No production writes, merge,
  deployment or push; secure backups and obtain final approval after qualification.
deferred backlog: BACKLOG-RECIPE-SYNC (P1), BACKLOG-PHOTO-SYNC (P1),
  BACKLOG-NUTRITION-GOAL-SYNC (P2); severity/acceptance in planning/P0-DEFERRED-BACKLOG.md.
  No implementation authorized by the incident release; preserve production-baseline comparisons.
deferred work: DEFERRED-RECIPE-PHOTO-SYNC; full round-24 findings and original recipe/photo
  improvement assertions preserved in planning/P0-DEFERRED-RECIPE-PHOTO-ROUND24.md and
  planning/pantry-sync-recheck5.recipe-photo-original.js. Historical rounds 18–23 improvements below
  are withdrawn under Option A, not current acceptance claims.
source: owner P0 report 2026-12-13
risk: High (sync / storage red zone) — solo, owner-visible merge
depends-on: none
files: app.js, index.html, style.css, sw.js, tests/performance-rework.spec.js, tests/task-121-upgrade.spec.js, tests/pantry-sync-incident-20261213.spec.js, tests/pantry-sync-tabs-20261213.spec.js, tests/pantry-sync-coldopen-20261213.spec.js, tests/pantry-sync-recheck5-20261216.spec.js, tests/concurrent-pantry-save.spec.js, docs/DECISIONS.md (D-106)
acceptance:
  - [x] Root cause found and reproduced (cold start merges with no baseline; one conflict aborts the load)
  - [x] Today's incident reproduced as a failing test on main, passing with the fix
  - [x] Non-conflicting changes reconcile automatically (cloud changes, offline device edits, cooked meals)
  - [x] A genuine conflict parks the device copy, keeps the saved copy, and blocks nothing else
  - [x] Simple resolution UI: "Use this device" / "Keep saved"; survives reload
  - [x] Never silently overwrites a newer record; older device copy restorable on the upgrade path
  - [x] Device backup of sync data before any parking reconciliation
  - [x] Tests: MCP→mobile, mobile→MCP, two devices, offline recovery, bulk (40 lots), upgrade, account scoping
  - [ ] Independent review (rounds 1-5 returned rework, all fixed; round 5 rework 2026-12-16: durable
        "Keep saved", stale-copy rule, store-before-replace parking, listener-first cold start, banner
        revisions, offline baseline carry-forward — tests/pantry-sync-recheck5-20261216.spec.js;
        round 6 rework: per-item baseline pairing replaces timestamp rules, backup required before
        parking, refused parks never refresh rows, durable/clock-safe "Use this device";
        round 7 rework: pairing per item and field group (adopt / compose / none) incl. baseline-only
        changes, cooked-meal stale-copy detection by ledger, read-accept counter, tombstone rollback,
        deletions after a restore; round 8 rework: restore stamps survive restarts, effective cloud copy
        remembered as the baseline; round 9 rework: obsolete-read guards on the raw reply,
        account-scoped restore stamps that refuse an unstorable future stamp, banner reflow at 200% text,
        field-level detail for metadata-only conflicts; round 10 rework: unseen deletion of a changed lot
        parks the device copy on every path, signed-out stamp lookup, rollback keeps the earlier stamp,
        first offline deletion recorded, same-version obsolete reply detected by pantry content; round 11
        rework: cross-tab deletion revalidated before a choice, mid-commit edits vs unseen deletions,
        newer cold-open replies applied, pre-D-106 caches preserved, signed-out SDK start baseline; round 12
        rework: deletions imported from another tab are never re-stamped, newer replies with cooked-meal
        changes applied, drop-only reconciliation persisted, unreadable cache handled; round 13 rework:
        imported deletions never re-stamped (stamp-aware id baseline), cached edits parked not dropped
        by a deletion, rows added by another tab tracked for deletion; round 14 rework: listener-first
        sign-in keeps the device cache for the sign-in merge, refused realtime device write shows unsynced;
        round 15 rework: skip withdrawn — writes during a pending sign-in merge the cached household first;
        round 16 rework: both withdrawn — sign-in read races the first snapshot through one sign-in merge;
        round 17 rework: unsynced household fields survive a newer snapshot, no writes or deletion records
        while sign-in awaits photos, cached SDK snapshots never stand in for the sign-in read; round 18 rework:
        unsynced edits replayed three-way onto newer snapshots, photos load after the sign-in merge, cached
        getDoc replies never open writes, records cached by another tab kept; round 19 rework: newer copy
        wins per record on both paths, legacy inline photos kept until migrated, cross-tab records and
        deletions uploaded; round 20 rework: recipe form edits stamped, cross-tab records adopted during a
        save stay unsynced until uploaded, inline photos kept until the photo write is confirmed; round 21
        rework: snapshot deletions merged into the live map, pending photos tied to their recipe copy,
        favorites stamped; round 22 rework: field-level merge of records changed on both sides, unconfirmed
        photos stay inline until confirmed or settled by another device; round 23 rework: sign-in merge field
        by field against the cached household baseline, origin-aware pending photos, stale photo lists ignored;
        round 24 REWORK (7 findings: 4 new on the branch in recipe/photo sync, 3 also on main) — loop paused
        2026-12-17 for an owner decision on scope; see the round 24 Codex review)
  - [ ] Production verification after deploy
design brief (ui-design tier 2): goal — the owner sees which item differs and picks a copy in one tap.
  Global banner under the freshness banner, reusing `.freshness-banner` tokens; per item: name, "This device"
  vs "Saved" summary (quantity, stock, storage, use-by), two 44 px buttons; heading states that the saved copy
  is shown. States: hidden when empty; "choose" and "replaced" entries labelled. 360 px: no horizontal
  scroll; 200% text: wraps, no overflow. Copy has no jargon. Rendered: banner-light/zoom200 screenshots.
verification: npx playwright test tests/pantry-sync-incident-20261213.spec.js tests/pantry-sync-tabs-20261213.spec.js tests/pantry-sync-coldopen-20261213.spec.js tests/pantry-sync-recheck5-20261216.spec.js tests/concurrent-pantry-save.spec.js --project=local; npm test; npm run test:bridge

### HOME-20261218-COMMAND-CENTER · Approved Home command center
owner: Codex builder; fresh independent Codex reviewer
status: done
note: reconciled 2026-12-25 (AP-MP-20261225-125): merged as d158c96 (PR #18); planning/HOME-COMMAND-RELEASE.md records Pages verified, owner phone check passed, release complete.
objective: Implement owner-approved Home prototype for common household tasks, preserving existing safety and synchronization protections.
source: Owner approval2026-12-18; standalone sample prototype C:/Users/DevLabs-Test/Desktop/Meal-Prep-home-command-prototype.html (reference only; do not ship sample data or demo handlers).
files: app.js, style.css, index.html, sw.js, tests/home-command-center.spec.js; narrow existing UI assertion updates when justified; CHANGELOG.md, TEST_REPORT.md. Root owns task/release records.
acceptance:
  - Home Your food exposes all ready meals without silent three-item truncation; Ready meals / Ingredients & prep / Everything, All / Fridge / Freezer / Pantry filters with accurate counts, search and clear empty state. Include prepared flavors/ingredients from canonical existing records without duplication.
  - Row actions directly open existing amount/use/edit/storage workflows without requiring tab navigation. Preserve mandatory thaw/date/type prompts, expired-food restrictions, immutable facts, duplicate protection, undo, concurrent saves and account guards. No new mutation engine, schema or persistence model.
  - Compact routine Bought groceries / Made food / Used something entry points; retain existing logging and all Cook/Kitchen/Shop/library capabilities. Keep essential safety attention visible; cooking suggestions and shopping reuse existing logic and recorded metadata, never invented times or inferred availability that bypasses safety.
  - Desktop two-column food/supporting content; mobile single column, 360px no horizontal scroll, 200% text and keyboard accessible, 44px targets. Existing app tokens/visual simplicity. Secondary meal prep/favorites/history remain accessible.
  - Re-renders after local/cloud changes refresh counts/rows while preserving view filter/search where sensible; display-only state not synced.
  - Prototype links that were placeholders become actual existing workflows. Do not copy demo safety/date text, sample data, in-memory mutation or fake undo.
constraints: Home workflow scope. Necessary narrow browser amount/storage safety adapters are authorized supporting changes; this corrects the original overly restrictive root brief, not an owner scope rejection. Do not alter sync pipelines, shared safety, Worker/MCP, canonical schema, recipe/photo/goal sync defects or deployed data. If existing domain workflow cannot safely support an approved action, identify gap; do not silently bypass safeguards. Production merge/deployment held pending owner approval.
verification: Red/green browser workflow tests for Home discovery, storage/filter/count changes, use amount and undo, unsafe gating and thaw prompts, cloud-driven refresh, mobile/keyboard; full npm test at standard47813, bridge, ledger, import, shell hashes. Existing safety/sync regression suites must pass with no new skips. Render desktop/mobile and inspect. Self-review/QA then fresh independent Codex approval.
design: primary food visibility and routine actions; secondary safety/cooking/shopping; de-emphasized history/favorites/plan. States loading/sync problems use existing banners; empty/filter/no-match explicit; errors use existing domain errors and block unsafe commits. Screen/state tests are owner-approved existing application UI/safety/sync seams, not new architecture.
Root clarification2026-12-18: base280c782 runtime is byte-identical to deployed PR17; no missing runtime commit. Browser amount/thaw/undo flows were assumed, not established. Implement approved layout plus necessary safe browser adapters using existing shared safety rules, canonical fields and consumption-fact APIs. Inspect bridge domain implementations as authoritative compatibility references without changing Worker. Never loop separate saves for one amount, reset dates to extend safety, delete/rewrite immutable consumption facts for undo, or overwrite concurrent updates. Preserve existing undo where supported; do not invent unsupported compensating ledger schema. If general consumption undo cannot be supported without schema changes, do not add fake Undo; retain durable readback/confirmation and report that specific limitation. No broad mutation engine, sync rewrite, schema extension or deferred feature repair. Regressions must exercise domain outcomes via browser flows; no weakening tests. Root owns final independent review and acceptance of any remaining gap.

<!-- ═══════════════════════════════════════════════════════
     Day-to-day audit 2026-12-22 · owner approved items 2a and 3
     Risk: High (SAFETY task) · Execution: Solo (each task separate)
     ═══════════════════════════════════════════════════════ -->

### PERF-20261222-RENDER · Faster Recipes and Kitchen tab rendering on phones
owner: Codex builder; independent Claude reviewer
status: done
source: Owner approval 2026-12-22 of audit item 2a (rendering only). Baseline is the approved Home candidate 751accc (runtime 79d74e9).
objective: Switching to Recipes and Kitchen on the mobile profile is usable in under 100 ms (TASK-121 measured 357 ms and 175 ms). Rendering-only change; no data behaviour changes.
files: app.js (render path for Recipes: renderRecipes and helpers; Kitchen: renderPantry, renderFridgePreparedFlavors and helpers), style.css only if needed (e.g. content-visibility), tests under tests/ for regression; CHANGELOG.md, TEST_REPORT.md.
acceptance:
  - `node tools/perf/profile.mjs --ref working --runs 5 --profiles mobile,desktop` vs `--ref 751accc`: mobile Recipes and Kitchen tab switch medians < 100 ms; Home, Cook, Shop, recipe search keystroke and startup no worse than baseline (within run noise; report medians and spread for both refs).
  - Rendered output is equivalent: same recipes, order, filters, search results, badges, pantry rows, safety/date labels, counts and actions as baseline. Deferred or incremental rendering must still render everything reachable (scrolling, search, filters, Home row actions that open Kitchen items, deep links) with no missing or stale rows after local or cloud changes.
  - Recipe id handlers stay quoted (Hard Rule 3). No new framework, module or build step (Hard Rule 9).
  - 360 px and 200% text: no horizontal overflow, no layout regression; keyboard focus order preserved.
constraints: Do NOT touch saveData, saveToFirestore, cloudReady guard, sync/merge/tombstone code, storage keys, shared/, workers/, startup/auth order or service-worker caching strategy (local-first startup is out of scope, TASK-122). No change to safety or date calculations: memoising them is allowed only per render pass via existing withHouseholdRender. Do not weaken or delete existing tests.
verification: Red/green regression tests for render equivalence and post-change refresh; full `npm test` (report pass/skip counts vs 1189/27), bridge, ledger and import suites unchanged; perf profile JSON for both refs attached to TEST_REPORT.md; rendered screenshots Recipes/Kitchen at 390x844 and 1280x800, normal and 200% text.
gate: done-eligible (UI rendering, reversible), but the owner-held release process applies; root merges.

### SAFETY-20261222-MEAT · App fridge limits for mince, uncategorised and sauced raw meat
owner: Codex builder; independent Claude reviewer
status: approved
note: reconciled 2026-12-25 (AP-MP-20261225-125): code is on origin/main (893b5ac, via PR #21, a5091a6). Waits for the owner's phone check of the new labels (STATUS.md 2026-12-22 'Next'); no pass is recorded.
source: Owner approval 2026-12-22 of audit item 3; ROADMAP Known Issues (raw meat with no category; "mince"; marinated or sauced raw meat). Baseline 751accc.
objective: The app gives raw meat the same strict fridge limit the chat bridge already applies, so app and chat never disagree and a raw-meat lot never shows as having no fridge limit.
files: shared/foodSafety.js (FRIDGE_SAFETY_LIMITS ground rule, nameWordEvidence / pantryFridgeSafety unknown-name path), app.js only if a call site must pass data; tests (shared/app unit tests and a browser test); CHANGELOG.md, TEST_REPORT.md; ROADMAP Known Issues entries removed by root after review.
acceptance:
  - "Pork mince", "beef mince", "mince" (raw lot in fridge) get the ground 2-day limit. "Minced garlic", "mince pie" and other non-meat names do not become raw meat.
  - An unknown-name raw meat lot with no category in the fridge (fixtures at least: "Chicken wings", "Pork belly", "Beef short ribs", "Tilapia fillet", "Shrimp") gets the poultry/seafood/whole-cut limit the bridge's nameSafety.js classifier assigns, not quality-only.
  - Sauced or marinated raw meat ("Chicken wings in BBQ sauce", "Pork belly with seasoning", "Marinated chicken thighs") gets the raw-protein limit, while true condiments ("Chicken BBQ sauce", "Oyster sauce", "Chicken stock") keep today's result.
  - Fixture table compares app result with the bridge classifier for every case above; they agree, or the app is stricter.
  - Monotonic: for every existing test fixture and every INGREDIENT_DB entry, the new limit is never longer and never removed versus baseline. Cooked ready-food rules (cookedDateSignal) and printed-date handling unchanged.
constraints: Red zone (shared safety rules used by app and Worker). Reuse the bridge's existing word lists / logic where possible rather than inventing new rules; do not change Worker source unless a shared-module change forces it, and report any change to bridge outputs. No storage, schema, sync or saveData changes. Existing stored lots are not rewritten; only computed labels change. Do not weaken tests.
verification: Red-first unit tests for each fixture; full `npm test`, bridge (796), ledger, import suites; browser test that a new uncategorised "Chicken wings" fridge lot shows a use-by limit on Kitchen and Home; screenshot of the label.
gate: approved (held, red zone); root merges after independent review under the owner's 2026-12-22 approval.

### AP-MP-20261211-022 · Escape USDA results and ingredient-suggestion dropdown text before innerHTML
owner: autopilot
status: done
source: discovery (security) proposal
depends-on: none
files: app.js, tests/xss-nutrition-suggestions.spec.js
acceptance:
  - [x] renderUSDANutritionResults and renderLocalNutritionResults escape name, brandOwner and description with escapeHtml()
  - [x] Ingredient suggestion dropdown escapes name/unit/category/store in text and data-name/data-unit/data-cat; click handler still reads the original value
  - [x] Local Playwright test with synthetic payload asserts window.__xss undefined and literal text
  - [x] Full local suite passes
constraints: security surface; hold at `approved` per D-032 (reviewer decides).
verification: npx playwright test tests/xss-nutrition-suggestions.spec.js --project=local; npm test
### AP-MP-20261211-015 · CI: run the local suite on pull requests and on sw.js / shared/** changes
owner: autopilot
status: done
source: discovery (workflow) proposal; .github/workflows/test.yml has push-to-main only, while main only accepts PRs (D-100)
depends-on: none
files: .github/workflows/test.yml, TESTING.md
acceptance:
  - [x] test.yml has a pull_request trigger targeting main that runs npm run test:local
  - [x] paths filters include sw.js, shared/** and tools/update-shell-manifest.mjs
  - [x] prod project is not run on pull_request
  - [x] YAML validated locally; real trigger behaviour is verified only after merge
constraints: workflow file only; no app code; no push, PR or workflow run from the branch.
verification: parse test.yml with PyYAML (temp dir, no project dependency) and assert triggers, paths and step conditions.

### AP-MP-20261223-048 · CSV import: keep multi-line quoted cells intact, with first parser tests
owner: autopilot
status: done
source: discovery (test-gaps) proposal
depends-on: none
files: app.js, tests/csv-import.spec.js (sw.js regenerated manifest only)
acceptance:
  - [x] A quoted cell with LF or CRLF line breaks imports as one recipe with all lines; parseInstructionSteps() yields the same steps as for typed text
  - [x] Quoted commas, doubled quotes, blank lines between rows and the downloadCSVTemplate() file parse as before
  - [x] A leading UTF-8 byte-order mark does not stop the `name` header being recognised (fix only if reproduced)
  - [x] An unterminated quote is rejected with a visible error and nothing is added to AppState.recipes, including when a later quoted cell on the same or a following row would close it (rework 1)
  - [x] tests/csv-import.spec.js covers the above plus preview, confirm, reload persistence and cancel; multi-line case fails on the old code
  - [x] npm run test:local passes (1,252 passed, 27 skipped in one rework run)
constraints: branch only; no push, merge or deploy.
verification: npx playwright test tests/csv-import.spec.js --project=local; npm test

### AP-MP-20261224-056 · Escape imported pantry and cooked-meal ids and dates before innerHTML
owner: autopilot
status: done
source: discovery (security) proposal
depends-on: none
files: app.js, tests/xss-kitchen-import.spec.js (sw.js regenerated manifest only)
acceptance:
  - [x] A local Playwright test imports synthetic payloads in pantry id, purchaseDate, expiryDate and cooked-meal id, cookedDate, renders Kitchen before and after reload, and no payload executes; it fails on the old code
  - [x] Every pantry and cooked-meal row sink in renderPantry and renderCookedMeals is escaped, including handler arguments, quantity, fridgeLife/freezerLife and cookedPortionAction()
  - [x] Edit, remove, storage, staple, bulk-select and Used 1 actions work for numeric, string and quote-containing ids
  - [x] Stored records and ids are not rewritten; npm test passes
constraints: security surface; branch only; no push, merge or deploy.
verification: npx playwright test tests/xss-kitchen-import.spec.js --project=local; npm test

### AP-MP-20261224-053 · Match Home to Kitchen when a shelf estimate precedes the fridge use-by date
owner: autopilot
status: done
source: discovery (backlog) proposal; REVIEW.md follow-up under SAFETY-20261222-MEAT
depends-on: none
files: app.js, tests/home-command-center.spec.js (sw.js regenerated manifest only)
acceptance:
  - [x] Home pantry results apply Kitchen's existing "Use by" display condition; safety warnings, date calculations and stored data are unchanged
  - [x] With synthetic lots and a fixed clock, both views suppress Use by when the shelf estimate is earlier and keep it when the limit is earlier, equal, or the estimate is absent
  - [x] npx playwright test --project=local tests/home-command-center.spec.js tests/kitchen-truth.spec.js passes
constraints: branch only; no push, merge or deploy.
verification: the command above; npm test

## AP-MP-20261211-040 - Mobile recipe card tap targets
owner: autopilot
status: done
objective: Enlarge servings and Instructions controls on mobile.
files: style.css and generated shell manifest (sw.js)
constraints: CSS only, preserve desktop sizing.
acceptance: At 390x844 both targets are at least 44px high and scalers at least 44px wide. No grid overflow. Recipes specs pass. Includes the top servings buttons (.serving-btn), which are the 28x28 controls discovery measured.
verification: Measure rendered controls and grid, run local Recipes specs, regenerate manifest and run npm test.
### AP-MP-20261224-057 · Recipe-import Worker: block IPv4-mapped IPv6 literals that bypass the private-address guard
owner: autopilot
status: done
source: discovery (security) proposal
depends-on: none
files: workers/recipe-import/src/index.js, workers/recipe-import/test/recipe-import.node.js
acceptance:
  - [x] validateTargetUrl rejects [::ffff:127.0.0.1], [::ffff:169.254.169.254] and [::ffff:10.0.0.1] with BLOCKED_TARGET, including as redirect targets
  - [x] Public IPv4, IPv6 and hostname URLs are still allowed
  - [x] New tests in workers/recipe-import/test fail on current main and pass after the fix; no deploy
constraints: branch only; no push, merge or deploy; no Cloudflare contact. Security surface, so hold at `approved` per D-032 (reviewer decides).
verification: npm run test:worker

### AP-MP-20261224-069 · Operator docs: mark the /go, /merge and dispatcher path as not landing on main
status: done
owner: autopilot
source: discovery (workflow) proposal; .autopilot/TASK.md
depends-on: none
risk: Low (docs only)
files: OPERATOR.md, GUIDE.md
acceptance:
  - [x] Both files say near the top of the affected sections that /go, /merge and the scheduled dispatcher do not currently land on main (D-100)
  - [x] Both give the pull-request flow (gh pr create / gh pr merge)
  - [x] No uncaveated statement remains that /go or /merge yes deploys or fast-forwards main
  - [x] No change to tools/*.ps1, run-claude.ps1 or n8n JSON
constraints: branch only; no push, merge or deploy.
verification: text search of both files; git diff --name-only

### AP-MP-20261224-071 · Ticking Staple must not remove a lot's fridge safety limit
owner: autopilot
status: done
source: discovery (backlog) proposal; REVIEW.md TASK-098 follow-up; .autopilot/TASK.md
depends-on: none
risk: High (food safety, pantry write; hold for review, not auto-merge)
files: app.js, tests/staple-fridge-limit.spec.js, sw.js
acceptance:
  - [x] Ticking Staple on a fridge Leftovers, Soup, Curry or Ham lot never turns an unsafe or expired verdict into available, that day or later
  - [x] A refused tick shows the reason and the checkbox shows the saved state
  - [x] Genuine staples can still be ticked; unticking is unchanged
  - [x] New local spec with synthetic records fails on the old app.js and passes after the fix
  - [x] Already-saved staple=true records are described below and not rewritten
  - [x] Shell manifest regenerated
constraints: branch only; no push, merge or deploy. D-090 freeze: the owner must confirm this app-side safety fix is allowed before merge.
verification: npx playwright test --project=local tests/staple-fridge-limit.spec.js; npm test
notes:
  - Records already saved with staple=true: not counted (no access to household data) and not rewritten. Such a lot that would otherwise have a fridge limit still has none. Unticking Staple in the app restores the limit. The same applies to lots saved with category Pantry, which never had this limit (unchanged).
  - Ham loses the limit only under a category such as Other; with no category the ingredient list supplies Protein.
  - Frozen lots, and counter lots with storage history, are also refused. Counter lots without history can still be ticked; moving such a lot to the fridge afterwards gives no limit.
  - Not covered: other routes to the same result (changing storage or category of a lot already saved as a staple).
### AP-MP-20261224-072 · Escape imported recipe servings in the Cook confirmation
owner: autopilot
status: done
source: discovery (backlog) proposal; REVIEW.md TASK-036 follow-on; .autopilot/TASK.md
depends-on: none
files: app.js, tests/xss-cook-servings.spec.js, sw.js
acceptance:
  - [x] A recipe imported with markup in currentServings or baseServings creates no element and runs no script in the Cook confirmation, before and after reload
  - [x] Numeric servings display as before and the suggested portion count is unchanged
  - [x] A new local spec with synthetic data fails on the old app.js and passes after the fix
  - [x] No stored data, sync or food-safety behaviour changes; sw.js shell manifest regenerated
constraints: branch only; no push, merge or deploy. Security surface, so hold at `approved` per D-032 (reviewer decides).
verification: npx playwright test --project=local tests/xss-cook-servings.spec.js; npm test
### AP-MP-20261224-076 · Flavors: escape imported flavor and prepared-flavor ids in card handlers
owner: autopilot
status: done
source: discovery (security) proposal; .autopilot/TASK.md
depends-on: none
files: app.js, tests/xss-flavor-ids-import.spec.js, sw.js (generated shell manifest)
acceptance:
  - [x] A JSON import with a flavor id starting `flv-` and a prepared-flavor id carrying a double quote and an event handler runs no script on the Flavors tab or where prepared-flavor cards render, including after reload; the new test fails on the old code
  - [x] Details toggle, I made this / Replace batch, Edit, Delete and Used 1 still work, including for ids containing an apostrophe
  - [x] Stored ids are not rewritten
  - [x] npm test passes
constraints: escape at render time only; branch only; no push, merge or deploy. Security surface, so hold at `approved` per D-032 (reviewer decides).
verification: npx playwright test --project=local tests/xss-flavor-ids-import.spec.js; npm test
### AP-MP-20261224-078 · Test that sign-in keeps a device's weekly plan, stores and ingredient prices
owner: autopilot
status: done
source: discovery (test-gaps) proposal; .autopilot/TASK.md
depends-on: none
risk: Low (tests only)
objective: Guard the weeklyPlan, myStores and ingredientPrices merge lines in mergeCachedHouseholdEdits().
files: tests/signin-merge-household.spec.js
acceptance:
  - [x] A local spec with a synthetic account and fake Firestore seeds a device-only planned meal, store and ingredient price, signs in, and finds all three in AppState, localStorage and the written cloud document
  - [x] A meal already in a cloud slot is not overwritten, and a cloud price wins over a device price for the same ingredient
  - [x] Each of the three assertions fails when its merge line is removed (mutation run recorded in TEST_REPORT.md)
  - [x] No change to app.js; npx playwright test --project=local passes
constraints: tests and evidence only; branch only; no push, merge or deploy. Tests state current behaviour; TASK-122 (T2, T5, T6b) may change it.
verification: npx playwright test --project=local

### AP-MP-20261224-068 · CI: run the Worker test suites on pull requests
status: done
owner: autopilot
source: discovery (workflow) proposal; .autopilot/TASK.md
depends-on: none
files: .github/workflows/test.yml, TESTING.md
acceptance:
  - [x] A pull request that changes only files under workers/** triggers the workflow (pull_request and push path filters include workers/**)
  - [x] CI runs npm ci in workers/conversational-bridge, then npm run test:bridge and npm run test:worker, and a failing Worker test fails the job
  - [x] Both suites pass on the CI Node version
  - [x] No deploy step, wrangler command or secret is added; production smokes keep their current conditions
  - [x] TESTING.md says CI covers the Worker suites; AI-DEV-OS.md and SYSTEM-OVERVIEW.md are updated if Hard Rule 0 applies
constraints: branch only; no push, merge or deploy.
verification: run the workflow's test steps in a Linux container on the CI Node version; actionlint on test.yml.
### AP-MP-20261224-066 · Recipes cards: 44px quick-serving pills on phones
status: done
owner: autopilot
source: discovery (usability) proposal; .autopilot/TASK.md
depends-on: none
risk: Low (CSS only)
objective: A mis-tap on a 24x18px quick-serving pill silently rescales the recipe. Enlarge the 1/2/4/6/8 pills on phones.
files: style.css, tests/mobile-tap-targets.spec.js, sw.js (shell manifest)
acceptance:
  - [x] At 390x844 every .recipe-card .quick-serving-btn is at least 44x44
  - [x] All five pills stay on one row inside the card
  - [x] A spec measures the rendered controls at 390x844 with synthetic data on a local server
  - [x] Desktop (1280px) sizing is unchanged and there is no horizontal overflow at 390px
  - [x] The shell manifest in sw.js is regenerated and npm test passes
constraints: CSS only for the app; no push, merge or deploy.
verification: npx playwright test --project=local tests/mobile-tap-targets.spec.js; npm test

### AP-MP-20261225-125 · Task board: close out approved entries whose work is already on main
owner: autopilot
status: review
source: discovery (workflow) proposal
depends-on: none
files: TASKS.md, CHANGELOG.md, TEST_REPORT.md
acceptance:
  - [x] Each of the 27 approved entries carries a note line with its git evidence
  - [x] done only where the code is on origin/main and no owner step is recorded as outstanding (23 entries)
  - [x] Ambiguous, missing or waiting entries stay approved with what they wait for (TASK-035, TASK-038, TASK-120, SAFETY-20261222-MEAT)
  - [x] Only TASKS.md status and note lines change on existing entries; no branch, code or production change
constraints: docs only; no push, merge or deploy.
verification: diff check of TASKS.md and git ancestry checks.

### AP-MP-20261224-112 · Pin the Sentry browser bundle with Subresource Integrity
status: review
owner: autopilot
source: discovery (security) proposal; .autopilot/TASK.md; owner approved 2026-12-25 for build and review only
depends-on: none
risk: High (third-party script loading; solo)
objective: The Sentry 7.119.0 bundle runs with access to the signed-in session. Add its SRI hash so altered bytes do not execute.
files: index.html, sw.js, tests/sentry-integrity.spec.js
acceptance:
  - [x] The injected script sets integrity to the sha384 of the exact 7.119.0 bundle.min.js and keeps crossOrigin='anonymous'; hash checked against Sentry's published value, source in TEST_REPORT.md
  - [x] With the real bundle, window.Sentry is defined and Sentry.init runs, with no event sent to the DSN
  - [x] A local spec serves altered bytes (with Access-Control-Allow-Origin) and asserts the script does not execute and the app boots
  - [x] sw.js shell manifest regenerated; app-shell update tests and npm test pass
constraints: Firebase SDK imports and any CSP are out of scope. No release without a separate owner yes. Branch only; no push, merge or deploy.
verification: npx playwright test --project=local tests/sentry-integrity.spec.js tests/app-shell-update.spec.js; npm test
