# Tasks

### OWN-MP-261227-RENAME · A recipe renamed offline keeps its new name after the app reopens
status: review
owner: autopilot
source: owner request 2026-12-27; .autopilot/TASK.md; slice 1 of planning/DEFERRED-RECIPE-PHOTO-TRIAGE.md (branch ready/AP-MP-20261227-231)
depends-on: none
risk: Medium (sync ordering); held for the owner's yes before release
objective: A recipe form save is stamped with updatedAt, so sign-in no longer keeps the older cloud copy on a tie.
files: app.js, sw.js, tests/recipe-offline-rename.spec.js, tests/pantry-sync-recheck5-20261216.spec.js, tests/recipe-edit-preservation.spec.js, docs/DECISIONS.md, TASKS.md, CHANGELOG.md, TEST_REPORT.md
acceptance:
  - [x] A local test renames offline, closes before sync, reopens online: new name stays and reaches the fake cloud; it fails without the fix
  - [x] The two round 20 #1 older-offline-removal cases pass
  - [x] The side effect (a later form save wins over another device's edit or deletion) is recorded in docs/DECISIONS.md
  - [x] sw.js shell manifest regenerated; full npm test passes
constraints: synthetic data only; do not stamp favourites; no slices 2-5; branch only; no push, merge or deploy.
verification: npx playwright test --project=local tests/recipe-offline-rename.spec.js tests/pantry-sync-recheck5-20261216.spec.js; npm test
### AP-MP-20261227-245 · Kitchen move must not clear a past-limit food-safety warning
status: review
owner: autopilot
source: discovery (test-gaps) proposal; .autopilot/TASK.md; owner approved 2026-12-27 ("yes to all", item 11), build only (release needs another yes)
depends-on: none
risk: High (food safety, app write path; solo)
objective: A fridge lot past its safety limit cannot be made usable by moving it to the freezer (or counter) in Kitchen.
files: app.js, sw.js, tests/ffs-release-blockers.spec.js, TASKS.md, CHANGELOG.md, TEST_REPORT.md
constraints: no change to shared/foodSafety.js verdicts; no new stored fields; D-090 app change allowed by the owner for this task only
acceptance:
  - [x] A past-limit raw fridge lot moved to freezer with the per-item control stays in the fridge, stays unavailable and shows why
  - [x] The same for bulk Move; other eligible selected lots move, are stamped and keep the new storage after reload
  - [x] Lots within their fridge limit, and lots with no safety limit, move to freezer or counter as before
  - [x] A past-limit lot cannot get round the check through counter
  - [x] ffs-release-blockers, staple-fridge-limit and food-safety-parity pass; shared/foodSafety.js unchanged
verification: tests/ffs-release-blockers.spec.js, tests/staple-fridge-limit.spec.js, tests/food-safety-parity.spec.js, npm test

### AP-MP-20261225-133 · Ready Food card: name the protein selector and make it 44px on phones
status: review
owner: autopilot
source: discovery (backlog) proposal; .autopilot/TASK.md; owner approved 2026-12-26 for build only (release needs another yes); REVIEW.md P3-3
depends-on: none
risk: Low (markup attribute and phone CSS; no data path change)
objective: The protein select on a Ready Food card has an accessible name and a 44px tap target on phones.
files: app.js, style.css, sw.js, tests/mobile-tap-targets.spec.js
acceptance:
  - [x] The select on each Ready Food card has an accessible name that includes "Protein"
  - [x] At 320px and 390px its tap target is at least 44px high, with no horizontal overflow
  - [x] Stored proteinType behaviour is unchanged; a local Playwright spec covers name and height
constraints: branch only; no push, merge or deploy.
verification: npx playwright test --project=local tests/mobile-tap-targets.spec.js; npm test
### AP-MP-20261227-232 · Re-enable the three skipped recipe-sync tests that now pass
status: review
owner: autopilot
source: discovery (backlog) proposal; .autopilot/TASK.md
depends-on: none
risk: Low (test-only)
objective: Make round 19 #2 (snapshot first), round 20 #1 offline rename (snapshot first) and round 20 #3b active; keep the failing orders skipped.
files: tests/pantry-sync-recheck5-20261216.spec.js, TASKS.md, CHANGELOG.md, TEST_REPORT.md
acceptance:
  - [x] The three named cases run as normal tests; every failing case stays skipped
  - [x] Each passes with --repeat-each=3
  - [x] No assertion is weakened and no app code changes; full local suite passes
constraints: no app code changes; branch only; no push, merge or deploy.
verification: npx playwright test --project=local tests/pantry-sync-recheck5-20261216.spec.js --repeat-each=3; npm test

### AP-MP-20261226-175 · Cook deduction matches ingredients by identity, not substring
status: review
owner: autopilot
source: discovery (backlog) proposal; .autopilot/TASK.md; owner approved 2026-12-26 for build only
depends-on: none
risk: High (stock write path, tombstones, sync; solo)
objective: Cooking a recipe must not deduct or delete a different pantry item whose name is a substring of the ingredient.
files: app.js, sw.js, tests/cook-deduction-matching.spec.js, docs/DECISIONS.md, docs/ARCHITECTURE.md
acceptance:
  - [x] Rice Vinegar/Rice, Egg/Eggplant, Rice/Rice Noodles, Butter/Peanut Butter, Milk/Coconut Milk: the other lot is unchanged, no tombstone, ingredient listed as missing before cooking
  - [x] Same name, plural/singular, Jasmine Rice for Rice and INGREDIENT_DB aliases are still deducted
  - [x] An exact-name lot is deducted over a looser match regardless of pantry order
  - [x] A blank or missing pantry name is never matched and does not throw
  - [x] Staples and lots with no quantity are never deducted; depletion tombstones unchanged
  - [x] Starter-recipe name pairs that stop matching are reported
  - [x] Local suite passes; D-086 consequence note updated
constraints: Held (red zone): release needs another owner yes. Branch only; no push, merge or deploy.
verification: npx playwright test --project=local tests/cook-deduction-matching.spec.js tests/cook-depletion-tombstones.spec.js; npm test

### AP-MP-20261225-136 · Keep household names out of Sentry breadcrumbs
status: review
owner: autopilot
source: discovery (security) proposal; .autopilot/TASK.md; owner approved 2026-12-26 for build only (release needs another yes)
depends-on: AP-MP-20261224-112
risk: High (error reporting in the live app shell; solo)
objective: Sentry's default breadcrumbs must not send item or recipe names, console arguments or typed search text.
files: index.html, sw.js, tests/sentry-breadcrumbs.spec.js, tests/fixtures/sentry-browser-7.119.0.bundle.min.js.gz
acceptance:
  - [x] A local test serves the pinned 7.119.0 bundle, clicks a Shop row with a synthetic name, raises a synthetic error and inspects the outgoing envelope; no event reaches sentry.io
  - [x] The unchanged configuration is first recorded as putting the synthetic name in the envelope
  - [x] After the change the envelope has the error and stack but no synthetic item name, recipe name or console argument text
  - [x] reportError() context strings still arrive
  - [x] sw.js shell manifest refreshed
constraints: branch only; no push, merge or deploy. SDK version and integrity hash unchanged.
verification: npx playwright test --project=local tests/sentry-breadcrumbs.spec.js tests/sentry-integrity.spec.js tests/app-shell-update.spec.js; npm test

### AP-MP-20261226-195 · Tests: pin the clock in three date-dependent local tests
status: review
owner: autopilot
source: discovery (backlog) proposal; .autopilot/TASK.md
depends-on: none
risk: Low (test files only)
objective: Keep the local suite from going red because the calendar moved (two bulk-add tests from 2027-01-01, one flavor tombstone test from February 2027).
files: tests/bulk-add-date-truth.spec.js, tests/flavor-library.spec.js, TASKS.md, CHANGELOG.md, TEST_REPORT.md
acceptance:
  - [x] The three named tests pass with the browser date set to today, 2027-01-01 and 2027-03-01
  - [x] Assertions are unchanged in strength: chip text, stored expiryDate and empty-flavor-list expectations stay exact
  - [x] Each touched test pins its own clock
  - [x] Only test files and the task evidence entries change; npm test passes
constraints: no app change; branch only; no push, merge or deploy.
verification: the three tests under a shifted browser date; npm test

### AP-MP-20261225-117 · JSON import and Restore Backup upload recipe photos to the photo documents
status: review
owner: autopilot
source: discovery (test-gaps) proposal; .autopilot/TASK.md; owner approved 2026-12-25 for build and review only
depends-on: none
risk: High (sync/storage, Firestore writes; solo, red zone)
objective: A signed-in import or restore keeps a recipe photo only on that device, because the household document strips it and no photo document is written. Write the photo documents for the recipes the import or restore supplies.
files: app.js, tests/import-photo-sync.spec.js, sw.js, docs/FEATURES.md
acceptance:
  - [x] A stubbed-Firebase spec imports a recipe with a photo while signed in; a fresh second browser shows the photo (fails before the fix)
  - [x] A spec deletes a recipe with a photo, restores a backup that holds it, and the second browser shows the photo
  - [x] Import keeps local-wins: a file photo for an existing recipe id never overwrites that recipe's photo document
  - [x] The household document contains no inline photos after import or restore
  - [x] A failed photo write is not reported as a fully synced import
  - [x] No change to merge, tombstone or transaction logic
constraints: DEFERRED-RECIPE-PHOTO-SYNC concurrency cases are out of scope. No release without a separate owner yes. Branch only; no push, merge or deploy.
verification: npx playwright test --project=local tests/import-photo-sync.spec.js; npm test
known limitations:
  - A photo that failed to upload on import is not retried automatically. The message names the recipes; saving one again before a reload uploads it. After a reload, sign-in takes the cloud's photo-less copy of the recipe, so that device no longer shows the photo and it has to be added again (existing merge behaviour, unchanged).
  - Importing the same file again does not retry: the recipes already exist, and existing recipes never get a file photo.
  - A signed-out import writes no photo documents, and a later sign-in does not upload them (not changed by this task).
  - A restore whose household save does not reach the cloud writes no photo documents; restoring again does.

### OWN-MP-261225103852 · Shop: cleared and removed rows stay gone after a sync conflict or reload
status: review
owner: autopilot
source: owner request (orchestrator chat); design option A, planning/SHOP-DELETION-SYNC.md on ready/AP-MP-20261224-107; owner decision 2026-12-25: approve option A, a row edited elsewhere during a clear is kept
depends-on: none
risk: High (sync; solo, held for the owner's release)
objective: Merge Shop rows three-way against the last cloud copy this device saw, so removed rows stay removed and edited rows stay.
files: app.js, tests/shop-deletion-sync.spec.js, sw.js (shell manifest)
acceptance:
  - [x] Every bug case in the design's table is a Playwright spec that fails before the change and passes after, with the tests under 'Tests the build should include'
  - [x] Clearing the list on one device, then opening the app on a second device, does not bring the rows back
  - [x] A row edited elsewhere during a clear is kept, whichever device saves first
  - [x] npm test passes
constraints: no TASK-122 work; no cloud document or Worker change; branch only; no push, merge, deploy or release.
verification: npx playwright test --project=local tests/shop-deletion-sync.spec.js; npm test

### AP-MP-20261225-120 · Mobile Shop tab: keep an unchanged grocery list on a repeat visit
status: review
owner: autopilot
source: discovery (performance) proposal; .autopilot/TASK.md; owner approved 2026-12-25 for build and review only
depends-on: none
risk: Medium (render path only; no data, storage or sync change)
objective: Bring a repeat visit to Shop toward the <100 ms mobile navigation target by skipping the #grocery-list DOM write when nothing changed, with the existing replaceListIfChanged helper.
files: app.js, sw.js, tests/shop-tab-render.spec.js
acceptance:
  - [x] Mobile 'tab grocery' median and the renderGroceryList share recorded before changing code
  - [x] A second visit with no data change keeps the same row nodes (local Playwright test)
  - [x] Check/uncheck, add, dismiss, pantry stock flip, price change, Clear List, empty state and a DOM-only checkbox change all show on the next render
  - [x] Cost summary and budget still update on each entry; switching tabs writes nothing
  - [x] Median is lower after the change; <100 ms is load-dependent (see TEST_REPORT.md)
  - [x] npm test passes and the sw.js shell manifest is refreshed
constraints: branch only; no push, merge or deploy. No release without a separate owner yes.
verification: npx playwright test --project=local tests/shop-tab-render.spec.js; npm test; node tools/perf/profile.mjs --profiles mobile

### AP-MP-20261225-129 · Mobile Home: 44px hit area for the attention header "Review" button
status: review
owner: autopilot
source: discovery (usability) proposal; .autopilot/TASK.md; owner approved 2026-12-25 (build and review only, no release without a separate yes)
depends-on: none
risk: Low (CSS only; the sw.js change is the generated shell manifest)
objective: The Review button on Home is 54x20px inside a tappable summary row, so a near miss toggles the list. Give it a hit area of at least 44px on phones.
files: style.css, tests/mobile-home-review-target.spec.js, sw.js (shell manifest), TASKS.md, CHANGELOG.md, TEST_REPORT.md
acceptance:
  - [x] At 390px and 320px the effective hit height of .dash-attn-review-btn is at least 44px
  - [x] Tapping Review opens the attention view without toggling the list; tapping the rest of the header still toggles it
  - [x] The enlarged area does not cover rows below the header when the list is open
  - [x] A local Playwright spec covers both taps
constraints: branch only; no push, merge, deploy or release.
verification: npx playwright test --project=local tests/mobile-home-review-target.spec.js; npm test

### AP-MP-20261225-128 · Mobile: make the "Used 1" prepared-flavor button a 44px target
status: review
owner: autopilot
source: discovery (usability) proposal; .autopilot/TASK.md; owner approved 2026-12-25 for build and review only
depends-on: none
risk: Low (CSS only; the button changes stored data, but its handler is not touched)
objective: "Used 1" on Kitchen and Flavors is 72x29px and changes stored data on one tap with no undo. Enlarge its phone tap target to at least 44px.
files: style.css, sw.js, tests/mobile-prepared-flavor-target.spec.js
acceptance:
  - [x] At 390px and 320px the effective hit height of .prepared-flavor-use is at least 44px on both tabs
  - [x] The enlarged area does not overlap another control
  - [x] Desktop appearance and useOnePreparedFlavor() behaviour are unchanged
  - [x] A local Playwright spec asserts the hit height
constraints: no release without a separate owner yes. Branch only; no push, merge or deploy.
verification: npx playwright test --project=local tests/mobile-prepared-flavor-target.spec.js; npm test

### AP-MP-20261225-127 · Mobile: keep Save / Add buttons visible in three dialogs
status: review
owner: autopilot
source: discovery (usability) proposal; .autopilot/TASK.md; owner approved 2026-12-25 (build and review only, no release without a separate yes)
depends-on: none
risk: Low (CSS only; the sw.js change is the generated shell manifest)
objective: On phones the Edit Recipe, Add meal and Bulk Add dialog footers sit at the end of the scrolled content. Keep the primary action reachable without scrolling.
files: style.css, tests/mobile-modal-footer.spec.js, sw.js (shell manifest), TASKS.md, CHANGELOG.md, TEST_REPORT.md
acceptance:
  - [x] At 390x844 and 390x667, on open and without scrolling, "Save Recipe", "Add meal" and "Add Items" are fully inside the viewport and are the element hit at their centre
  - [x] The last form field in each dialog can still be scrolled fully above the footer
  - [x] A focused input is not hidden behind the footer
  - [x] Other dialogs and desktop width are unchanged
  - [x] A local Playwright spec covers the three dialogs
constraints: branch only; no push, merge or deploy.
verification: npx playwright test --project=local tests/mobile-modal-footer.spec.js; npm test

### AP-MP-20261224-102 · Home food Actions: no dead-end use button, and the amount can be corrected
status: review
owner: autopilot
source: discovery (usability) proposal; .autopilot/TASK.md; owner approved 2026-12-25 (build and review only, no release)
depends-on: none
risk: High (red zone: pantry/prepared-flavor writes through saveData()); hold for owner, never auto-merge
objective: In the Home food Actions dialog, hide Confirm use for food that cannot be used, say why, and let its amount be corrected without loosening the use rules.
files: app.js, sw.js (shell manifest), tests/home-command-center.spec.js
acceptance:
  - [x] Unusable pantry lot or prepared flavor: no active Confirm use; a reason matching its state
  - [x] Correct quantity succeeds for frozen and past-safe-time non-staple lots, changing only quantity and update stamps
  - [x] Use stays refused in every case refused before; usable lots behave as before
  - [x] Correction keeps the existing guards and records no consumption fact
  - [x] Unknown-quantity coverage is stated
  - [x] Local Playwright tests at 390px; tests/home-command-center.spec.js passes
constraints: branch only; no push, merge or deploy.
verification: npx playwright test --project=local tests/home-command-center.spec.js; npm test

### AP-MP-20261225-123 · Ingredient browser: confirm before × removes a pantry lot
status: review
owner: autopilot
source: discovery (usability) proposal; .autopilot/TASK.md; owner approved 2026-12-25 for build and review only
depends-on: none
risk: High (pantry removal and deletion tombstones; solo)
objective: In Browse Ingredients one tap on the small × deletes a pantry lot and tombstones it. Make removal deliberate, give the control a phone-sized hit area, and fix the hint text.
files: app.js, style.css, index.html, tests/ingredient-browser-remove.spec.js, sw.js (shell manifest)
acceptance:
  - [x] At 390x844 and 320px each .ib-remove is at least 44x44, overlaps neither the quantity input nor level buttons, and nothing overflows horizontally
  - [x] A confirm naming the item precedes removal
  - [x] Cancel leaves the lot unchanged with no tombstone; a confirmed removal still tombstones
  - [x] With several lots of one name the dialog says which one is removed
  - [x] Hint text describes the real gesture; a local synthetic-data spec covers cancel and confirm
constraints: branch only; no push, merge or deploy. No release without a separate owner yes.
verification: npx playwright test --project=local tests/ingredient-browser-remove.spec.js tests/mobile-zoom.spec.js; npm test

### AP-MP-20261225-122 · Ingredient browser: show each pantry lot's own unit
status: review
owner: autopilot
source: discovery (usability) proposal; .autopilot/TASK.md; owner approved 2026-12-25 (build and review only, no release without a separate yes)
depends-on: none
risk: Medium (display of synced pantry data; no stored data, sync or storage code changes)
objective: Browse Ingredients labels a lot's quantity with the database's default unit but saves the number against the stored unit, so a 500 g lot reads "500 kg". Show the stored unit.
files: app.js, tests/ingredient-browser-units.spec.js, sw.js (shell manifest), TASKS.md, CHANGELOG.md, TEST_REPORT.md
acceptance:
  - [x] A lot stored as 500 g shows 500 with unit g in the ingredient browser, at 390px and desktop
  - [x] Editing the quantity changes only the quantity, and the label matches the stored unit before and after
  - [x] A lot with no stored unit reads "no unit"; no stored unit is rewritten or converted on open
  - [x] A local Playwright spec with synthetic data fails on the old code and passes after; shell manifest refreshed
constraints: branch only; no push, merge, deploy or release.
verification: npx playwright test --project=local tests/ingredient-browser-units.spec.js; npm test

### AP-MP-20261224-096 · Conversational bridge: update MCP SDK and zod past high-severity advisories
status: review
owner: autopilot
source: discovery (security) proposal; .autopilot/TASK.md
depends-on: none
risk: High (security dependency of the Worker that reads and writes household data; solo, never chained)
objective: Update @modelcontextprotocol/server and zod in workers/conversational-bridge to patched releases.
files: workers/conversational-bridge/package.json, workers/conversational-bridge/package-lock.json, workers/conversational-bridge/src/mcp.js, workers/conversational-bridge/test, TASKS.md, CHANGELOG.md, TEST_REPORT.md
acceptance:
  - [x] @modelcontextprotocol/server is 2.3.0 or later and zod 4.6.6 or later; package-lock.json matches and npm ci succeeds
  - [x] npm audit --omit=dev reports 0 high or critical; output recorded in TEST_REPORT.md
  - [x] npm run test:bridge passes with no fewer passing tests than before
  - [x] A passing test shows every tools/list tool still carries securitySchemes
  - [x] Passing tests show maxRequestBodySize and Host/Origin validation still reject what they rejected before
  - [x] No deploy, wrangler publish or secret access
constraints: branch only; no push, merge or deploy. **The live Worker keeps the old versions until the owner deploys it, which needs a separate yes.**
verification: npm ci and npm audit --omit=dev in workers/conversational-bridge; npm run test:bridge

### AP-MP-20261226-181 · Test that a cloud photo document's photo appears on another device
status: review
owner: autopilot
source: discovery (test-gaps) proposal; .autopilot/TASK.md
depends-on: none
risk: Low (test only)
objective: No active test covers loadPhotoDocsIntoCache(), the only way a recipe photo reaches a second or reinstalled device. Add one, testing current behaviour.
files: tests/recipe-photo-sync.spec.js, TASKS.md, CHANGELOG.md, TEST_REPORT.md
acceptance:
  - [x] Sign-in on an empty device puts the photo document's data URL on the photo-less recipe and renders it on the recipe card
  - [x] After a newer realtime household snapshot (photo-less recipes) the photo is still shown
  - [x] A subsequent save writes no photo data into the household document
  - [x] The test fails without the line in loadPhotoDocsIntoCache() that fills recipePhotoCache, and passes on unchanged code
  - [x] No product code changes; no skipped test re-enabled
constraints: deferred recipe/photo sync items (DEFERRED-RECIPE-PHOTO-SYNC) stay deferred; branch only; no push, merge or deploy.
verification: npx playwright test --project=local tests/recipe-photo-sync.spec.js

### AP-MP-20261226-160 · Direct test: no save writes to the cloud while the first cloud read is pending
status: review
owner: autopilot
source: discovery (test-gaps) proposal; .autopilot/TASK.md
depends-on: none
risk: Low (test only)
objective: Hard Rule 6 / D-010 lacked a direct test. Call saveData() while the first cloud read is still unresolved.
files: tests/concurrent-pantry-save.spec.js
acceptance:
  - [x] With getDoc held unresolved, saveData() and the 'online' event path make zero transaction or setDoc writes and the local cache still holds the edit
  - [x] After the read resolves, the edit reaches the synthetic cloud without losing cloud records
  - [x] The new test fails when the cloudReady guard is removed (recorded in TEST_REPORT.md, then reverted)
constraints: branch only; no push, merge or deploy.
verification: npx playwright test --project=local tests/concurrent-pantry-save.spec.js

### AP-MP-20261226-159 · Intermittent failure: "two tabs never overwrite each other's parked copies"
status: review
owner: autopilot
source: discovery (test-gaps) proposal; .autopilot/TASK.md
depends-on: none
risk: Low (test-only)
objective: Find whether the intermittent failure is cross-tab localStorage delay in the test or a lost/late parked copy in the app, then make the test reliable or report the defect.
files: tests/pantry-sync-incident-20261213.spec.js
acceptance:
  - [x] Root cause recorded: test timing versus app defect, with evidence
  - [x] If test timing: the test passes 100 consecutive --repeat-each runs without weakening assertions or adding retries
  - [x] If an app defect: reported with a reproduction and not hidden by the test change
constraints: test-only; no app change. Branch only; no push, merge or deploy.
verification: npx playwright test --project=local tests/pantry-sync-incident-20261213.spec.js -g "two tabs never overwrite" --repeat-each=100; the whole spec file

### AP-MP-20261225-150 · OPERATOR.md: remove the other-PC folder path from the copy-paste commands
status: review
owner: autopilot
source: discovery (workflow) proposal; .autopilot/TASK.md
depends-on: none
risk: Low (docs only)
objective: The PC cheat sheet's PowerShell blocks start with a cd into a folder that does not exist on the current PC. Replace it with one instruction to open PowerShell in the repo folder.
files: OPERATOR.md, TASKS.md, CHANGELOG.md, TEST_REPORT.md
acceptance:
  - [x] No command block in OPERATOR.md contains C:/Users/Admin
  - [x] The held-branch merge block (gh pr create / gh pr merge) can be pasted from the repo folder with only the task id replaced
  - [x] The retired-path warnings (D-100) are unchanged
  - [x] Only OPERATOR.md and the required task and evidence files change
constraints: docs only; branch only; no push, merge or deploy.
verification: text checks on OPERATOR.md and the diff

### AP-MP-20261225-149 · TESTING.md: test a change locally before merge, not after deploy
status: review
owner: autopilot
source: discovery (workflow) proposal; .autopilot/TASK.md
depends-on: none
risk: Low (docs only)
objective: TESTING.md tells the reader to push and deploy before testing, and verifies new tests with a production spec. Make it say that npm test (local) is the pre-merge gate and that test:smoke, test:functional and test:prod only check what is deployed. Correct the file:// description of the local project.
files: TESTING.md
acceptance:
  - [x] No part of TESTING.md says to push or deploy before testing an unmerged change
  - [x] test:smoke and test:functional are labelled as checks of the deployed site, consistent with PROD_SPECS in playwright.config.js
  - [x] The new-test instructions give a local-project way to run a new test before merge, and say that tests added to buttons-functional.spec.js only run after deploy
  - [x] The local project is described as served from http://127.0.0.1 (tests/static-server.js), not file://
  - [x] Only documentation changes; no test, config or app files are modified
constraints: docs only; no push, merge or deploy.
verification: run the new-test template as a temporary local spec; npx playwright test --project=local tests/suite-classification.spec.js

### AP-MP-20261225-144 · De-flake service-worker and sync tests that fail only under the full parallel suite
status: review
owner: autopilot
source: discovery (test-gaps) proposal; .autopilot/TASK.md
depends-on: none
risk: Low (test-only)
objective: Four tests (three in app-shell-update, one in pantry-sync-recheck5 round 6 #2) failed with timeouts or 5 s polls in one full local run but pass alone. Make them wait reliably under load.
files: tests/app-shell-update.spec.js, tests/pantry-sync-recheck5-20261216.spec.js, TASKS.md, CHANGELOG.md, TEST_REPORT.md
acceptance:
  - [x] Root cause recorded for each of the four tests (slow under load versus ordering race); a real app defect is reported, not hidden
  - [x] Three consecutive full local runs show none of the four failing
  - [x] No assertion is weakened or skipped, and no global retries are added
  - [x] Full-run duration does not grow materially (measured baseline 17.2 minutes)
constraints: test files and evidence only; branch only; no push, merge or deploy.
verification: npx playwright test --project=local (three consecutive full runs)

### AP-MP-20261225-142 · Food-safety storage-history parity test nearly times out
status: review
owner: autopilot
source: discovery (test-gaps) proposal; .autopilot/TASK.md
depends-on: none
risk: Low (test only)
objective: The TASK-103 browser parity test ran close to the 30s default timeout even alone and timed out under load. Make it reliably fast without reducing cases, dates or assertions.
files: tests/food-safety-parity.spec.js
acceptance:
  - [x] The same fixture cases, dates and three API paths are still asserted
  - [x] Each split part finishes under 15s alone
  - [x] Passes in 3 consecutive runs of tests/food-safety-parity.spec.js together with other specs at 6 workers
  - [x] No app or shared/foodSafety.js behaviour changes
constraints: test file only; no push, merge or deploy.
verification: npx playwright test --project=local tests/food-safety-parity.spec.js; npx playwright test --project=local --workers=6 (3 times)

### AP-MP-20261224-109 · CI: run the tests when tools/perf/** changes
status: review
owner: autopilot
source: discovery (backlog) proposal; .autopilot/TASK.md
depends-on: none
risk: High (AI Dev OS / CI workflow file); owner approved build and review only, no release without a separate yes
objective: tests/render-perf-equivalence.spec.js imports tools/perf/household-fixture.mjs, but a change to that file alone does not start CI. Add the path to both workflow filters.
files: .github/workflows/test.yml, TASKS.md, CHANGELOG.md, TEST_REPORT.md
acceptance:
  - [x] tools/perf/** is listed under both the push and pull_request paths in .github/workflows/test.yml
  - [x] No other workflow behaviour changes
constraints: branch only; no push, merge or deploy.
verification: parse the workflow YAML and compare it with the base; npx playwright test --project=local tests/render-perf-equivalence.spec.js

### AP-MP-20261224-105 · CI: run the tests when chart.min.js, icon.svg or manifest.json change
status: review
owner: autopilot
source: discovery (workflow) proposal; .autopilot/TASK.md
depends-on: none
risk: High (CI workflow; release is gated on owner approval)
objective: A change to chart.min.js, icon.svg or manifest.json alone gets no CI run, so a stale sw.js shell manifest can merge and block app updates. Add the three files to both path filters and guard it with a local test.
files: .github/workflows/test.yml, tests/suite-classification.spec.js
acceptance:
  - [x] Both the push and pull_request paths lists in .github/workflows/test.yml include chart.min.js, icon.svg and manifest.json
  - [x] A local-project test reads the asset keys from the SHELL_MANIFEST block in sw.js and fails if any is not covered by both paths lists
  - [x] The new test fails against the current workflow file and passes after the change
  - [x] No change to sw.js, app files, CI job steps or branch rules
constraints: branch only; no push, merge or deploy; release needs a separate owner approval.
verification: npx playwright test --project=local tests/suite-classification.spec.js tests/app-shell-update.spec.js

### AP-MP-20261224-107 · Design: keep cleared and removed Shop rows from coming back
status: review
owner: autopilot
source: discovery (backlog) proposal; .autopilot/TASK.md; owner approved 2026-12-25 (build and review only)
depends-on: none
risk: Low (docs and a reproduction script; the fix it proposes is High / red zone)
objective: Reproduce, with synthetic data and fake Firebase, how cleared or removed Shop rows return after another device saved first or after a signed-in reload, then propose the smallest fix for owner approval.
files: planning/SHOP-DELETION-SYNC.md, planning/SHOP-DELETION-REPRODUCTION.js, TASKS.md, CHANGELOG.md, TEST_REPORT.md
acceptance:
  - [x] A local script reproduces both cases (other device saved first; clear not yet in the cloud at a signed-in reload), or records that one does not reproduce
  - [x] Covers Clear List and single-row removal/dismissal, and how checkAndReplenishLowStock() re-adding low staples differs from resurrection
  - [x] Design states the data-shape change, behaviour with older clients and the bridge Worker, rollback, and the owner decision required
  - [x] No app.js, shared/** or workers/** change
constraints: branch only; no sync-path code change (red zone, D-090 freeze); no push, merge or deploy.
verification: node planning/SHOP-DELETION-REPRODUCTION.js; git diff --stat against the base shows no app.js, shared/** or workers/** change

### AP-MP-20261225-126 · Archive completed task entries so TASKS.md holds only open work
status: review
owner: autopilot
source: discovery (workflow) proposal; .autopilot/TASK.md
depends-on: none
risk: Low (docs only)
objective: Move done entries verbatim to docs/TASKS_ARCHIVE.md so finding open work no longer means paging through history.
files: TASKS.md, docs/TASKS_ARCHIVE.md
acceptance:
  - [x] Entries with status done move unchanged to the archive; every other entry stays in TASKS.md in its original order, with the group headers (Risk/Execution) it depends on
  - [x] A check shows that the entry count and each entry's text across the two files equal the original
  - [x] TASKS.md states where the archive is, and notes that a depends-on id not found there is looked up in the archive
  - [x] Any script or test that reads TASKS.md is checked and its result recorded; tools/*.ps1 are not run
  - [x] No application code changes; npm test passes
constraints: branch only; no push, merge or deploy.
verification: python -I .autopilot/runs/check-archive.py; npm test

<!-- ═══════════════════════════════════════════════════════
     TASK-121 · Performance optimization (owner GOAL 2026-12-07)
     Risk: High (touches saveData autosave, realtime listener, startup load order, sw.js) · Execution: solo
     ═══════════════════════════════════════════════════════ -->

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

### AP-MP-20261225-145 · Stop the local test suite from rewriting committed screenshot files
status: review
owner: autopilot
source: discovery (test-gaps) proposal; .autopilot/TASK.md
depends-on: none
risk: Low (test-only)
objective: A full local run overwrites tracked PNGs under feature-evidence/. Write screenshots to the ignored test output directory by default; update committed evidence only on explicit request.
files: tests/support/evidence-path.js, tests/ffs-balanced-plate.spec.js, tests/ffs-cook-now-matching.spec.js, tests/ffs-expiry-deletion-safety.spec.js, tests/ffs-no-plan-grocery.spec.js, tests/ffs-stock-health.spec.js, tests/final-daily-mobile.spec.js, tests/home-favorites-air-fryer.spec.js, TESTING.md
acceptance:
  - [x] After a full local run, git status shows no modified tracked files
  - [x] Committed evidence screenshots can still be regenerated through one documented opt-in setting
  - [x] Test assertions and test count are unchanged
constraints: no app code changes; branch only; no push, merge or deploy.
verification: npm test then git status --porcelain

### AP-MP-20261225-138 · Escape cook-history servings and the calorie goal before innerHTML
status: review
owner: autopilot
source: discovery (security) proposal; .autopilot/TASK.md; owner approved 2026-12-26 for build only (release needs a separate yes)
depends-on: none
risk: High (stored XSS; renders synced/restored data; solo)
objective: Stop stored cookHistory[].servings and nutritionGoals.calories from reaching innerHTML as markup.
files: app.js, tests/xss-history-goal.spec.js, sw.js
acceptance:
  - [x] A hostile string in cookHistory[].servings renders as inert text or the '?' fallback on Home, before and after reload
  - [x] A hostile string in nutritionGoals.calories runs no script on the Nutrition tab, before and after reload; a non-numeric goal falls back to 2000
  - [x] Valid numeric servings and calorie goals display as before
  - [x] A local Playwright spec covers both sinks with synthetic data and fails on the current code
  - [x] No change to stored data shapes, saveData, sync or merge behaviour; sw.js shell manifest refreshed
constraints: branch only; no push, merge or deploy.
verification: npx playwright test --project=local tests/xss-history-goal.spec.js tests/app-shell-update.spec.js; npm test

### AP-MP-20261226-167 · Keep Kitchen rows readable on 320-390px phones
### AP-MP-20261226-191 · Home attention list: reach every expired item, keep its summary below the header
status: review
owner: autopilot
source: discovery (usability) proposal; .autopilot/TASK.md; owner approved 2026-12-26 for build only (release needs a separate yes)
depends-on: none
risk: Low (CSS only; sw.js manifest hash)
objective: At normal text size on narrow phones, a quantity or staple control plus a long freshness badge must not squeeze the ingredient name and date column.
files: style.css, tests/kitchen-narrow-rows.spec.js, sw.js
acceptance:
  - [x] With synthetic data at 320x844 and 360x844, no #pantry-list .pi-name is narrower than 60px or spans 3 or more lines
  - [x] At 320, 360, 375 and 390px no #pantry-list .pi-date is truncated
  - [x] No horizontal page overflow at those widths; 200% text behaviour unchanged
  - [x] The pt-level tap area stays at least 44x44px; food-safety badge wording unchanged
  - [x] A local Playwright spec covers name width and date truncation at 320 and 360px
constraints: branch only; no push, merge or deploy.
verification: npx playwright test --project=local tests/kitchen-narrow-rows.spec.js tests/kitchen-large-text.spec.js; npm test
risk: High (red zone by proposal; the change is display and scroll only; solo)
objective: Let the hidden expired items be expanded with their Remove action, and land View / Review below the sticky header.
files: app.js, style.css, sw.js, tests/mobile-attention-expired.spec.js
acceptance:
  - [x] With more than 4 expired items, a control of at least 44px replaces the plain '+ N more' text and reveals every remaining expired item with its Remove action
  - [x] With 4 or fewer expired items the section looks as it does today
  - [x] After View or Review at 390x844, the card's summary line is fully visible below the sticky header
  - [x] Food-safety classification, labels and which items 'Remove expired (N)' deletes are unchanged
  - [x] A local Playwright spec with synthetic data covers both behaviours
constraints: branch only; no push, merge or deploy.
verification: npx playwright test --project=local tests/mobile-attention-expired.spec.js tests/mobile-home-polish.spec.js; npm test
### AP-MP-20261227-226 · Replace fixed sleeps in the slowest sync spec with condition waits
status: review
owner: autopilot
source: discovery (workflow) proposal; .autopilot/TASK.md
depends-on: none
risk: Low (test-only)
objective: tests/pantry-sync-recheck5-20261216.spec.js spends most of its time in fixed sleeps. Wait on the awaited condition instead, so the local gate is shorter and less dependent on machine speed.
files: tests/pantry-sync-recheck5-20261216.spec.js
acceptance:
  - [x] Summed test time of the spec falls by at least 30%, before and after on the same machine, both recorded in TEST_REPORT.md
  - [x] Each removed sleep is replaced by a wait on an observable state, not a shorter sleep
  - [x] Sleeps that assert nothing happens are replaced by a completion signal that comes after the window of the unwanted write
  - [x] Same pass and skip counts (79 / 27); no assertion weakened or removed
  - [x] A sample of data-safety tests still fails when the guarded behaviour is temporarily broken
  - [x] The spec passes 3 consecutive runs; no app code changes
constraints: no app code changes; branch only; no push, merge or deploy.
verification: npx playwright test --project=local tests/pantry-sync-recheck5-20261216.spec.js (3 times); npm test
### OWN-MP-261226151302 · Compare free automatic household backups
status: review
owner: autopilot
source: owner request in .autopilot/TASK.md
objective: Recommend a dated recovery option that protects newer household edits.
files: planning/AUTOMATIC_BACKUPS.md, TASKS.md, CHANGELOG.md, TEST_REPORT.md
acceptance:
  - [x] Compare device, cloud and combined options including trigger, retention, photos, Cook History, failure modes and rules.
  - [x] Show yesterday recovery across devices and separate build steps with owner and live gates.
  - [x] Design only, synthetic examples only.
constraints: No app, rules, live data or service changes. No paid plan or new account.
verification: Check against repository sync, backup and rules sources, walk synthetic recovery scenarios and run git diff --check.

### AP-MP-20261226-158 · Stale save erases another device's planned batches, cook history, stores and prices
status: review
owner: autopilot
source: discovery (test-gaps) proposal; .autopilot/TASK.md; owner approved 2026-12-26 for build only, release needs another yes
depends-on: none
risk: High (sync code, red zone; solo)
objective: When saveToFirestore() finds a newer cloud version, keep the other device's changes to plannedBatches, cookHistory, myStores and ingredientPrices.
files: app.js, sw.js, tests/concurrent-pantry-save.spec.js, docs/DATA_MODEL.md, docs/DECISIONS.md
acceptance:
  - [x] Rework 1: cook history and stores edited during a stale save keep the other device's entries; docs match (D-110)
  - [x] A stale save keeps a remote planned batch, cook entry, store and price in the cloud and in AppState beside the local edits; fails without the fix
  - [x] A planned batch or store removed on either device is not resurrected by the save, with a test for each direction; other paths are written down as limits
  - [x] weeklyPlan behaviour is unchanged (TASK-122 T6b)
  - [x] Full local suite passes; held for owner approval
constraints: no release without a separate owner yes. Branch only; no push, merge or deploy.
verification: npx playwright test --project=local tests/concurrent-pantry-save.spec.js; npm test
known limits (not changed by this task, found by reading the code):
  - Sign-in merge (mergeCachedHouseholdEdits()) can restore a planned batch or store removed elsewhere from this device's cache, and takes the cloud cook history over the cached one.
  - A newer realtime snapshot replaces these four lists, so an edit to them that has not reached the cloud yet is lost there.
  - If a save commits but its reconciliation fails, the next save compares against the older copy, so an entry removed in between can return.
  - If another device writes between two overlapping saves from this device, a batch added in the first save and removed before the second comes back.
possible follow-up (not probed): customStores and recentRecipes are not merged on a stale save either.

### OWN-MP-261227-UPD158 · Re-apply the AP-MP-20261226-158 stale-save fix on current main
status: review
owner: autopilot
source: owner request (orchestrator chat), 2026-12-27; .autopilot/TASK.md
depends-on: none
risk: High (sync code, red zone; solo)
objective: Apply the reviewed commit on `ready/AP-MP-20261226-158` to current main without losing behaviour merged since.
files: app.js, sw.js, tests/concurrent-pantry-save.spec.js, docs/DECISIONS.md, docs/DATA_MODEL.md
acceptance:
  - [x] Every regression test from `ready/AP-MP-20261226-158` is kept and passes
  - [x] No behaviour merged to main since that branch was made is lost; each app.js conflict is recorded
  - [x] The sw.js shell manifest is regenerated and the full npm test passes
constraints: no redesign; synthetic data only; branch only; held for the owner's yes before release.
verification: npm test
### AP-MP-20261225-118 · JSON export and import keep Cook History
status: review
owner: autopilot
source: discovery (test-gaps) proposal; .autopilot/TASK.md; owner approved 2026-12-25 for build and review only
depends-on: none
risk: High (data import/export; red zone; solo)
objective: exportData() omits cookHistory and the import merge never reads it, so moving a household by JSON file silently loses it.
files: app.js, tests/export-import-roundtrip.spec.js, sw.js, docs/FEATURES.md, docs/DATA_MODEL.md, plus the export version assertion in tests/home-favorites-air-fryer.spec.js and tests/meal-consumption-events.spec.js
acceptance:
  - [x] A local spec exports a seeded household, imports the file into an empty one, and finds the same cookHistory entries (fails before the fix)
  - [x] Import unions history without duplicates (same recipeId and date), newest-first, capped at 100, and removes no existing entry
  - [x] Importing the same file twice adds nothing the second time
  - [x] Files from versions 1.1-1.6 without cookHistory import as before
  - [x] Imported history text stays escaped where rendered; malformed cookHistory is rejected before any state changes
  - [x] docs/FEATURES.md and docs/DATA_MODEL.md state the export format change
constraints: prepModeSession stays out. No push, merge or deploy; no release without a separate owner yes.
verification: npx playwright test --project=local tests/export-import-roundtrip.spec.js; npm test

### OWN-MP-261227-UPD118 · Update the Cook History export/import fix to current main
status: review
owner: autopilot
source: owner request (orchestrator chat), 2026-12-27; .autopilot/TASK.md
depends-on: none (re-applies AP-MP-20261225-118, whose entry is above)
risk: High (data import/export; red zone; solo)
objective: The reviewed fix on ready/AP-MP-20261225-118 (34fe219) no longer applies to main. Re-apply it and keep both it and the newer main behaviour. No redesign.
files: app.js, sw.js, tests/export-import-roundtrip.spec.js, tests/home-favorites-air-fryer.spec.js, tests/meal-consumption-events.spec.js, docs/DATA_MODEL.md, docs/FEATURES.md, TASKS.md, CHANGELOG.md, TEST_REPORT.md
acceptance:
  - [x] Every regression test from ready/AP-MP-20261225-118 is kept and passes
  - [x] No behaviour merged to main since that branch was made is lost; each app.js conflict and its resolution is named
  - [x] sw.js shell manifest regenerated and the full npm test passes
constraints: Build only; held for the owner's yes before release. Synthetic data only. No push, merge or deploy.
verification: npx playwright test --project=local tests/export-import-roundtrip.spec.js; npm test
