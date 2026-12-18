# Deferred recipe/photo synchronization evidence

Task: DEFERRED-RECIPE-PHOTO-SYNC
status: deferred (owner Option A; no implementation authorized by the pantry incident)
owner: future separately assigned builder and independent reviewer
objective: specify and qualify recipe/photo concurrency independently of pantry/cooked-meal incident release.
acceptance: reproduce the seven original findings below and retained earlier regressions; classify against
  the then-current production baseline; agree durable recipe/photo conflict semantics; verify symmetric
  delivery orders, offline restart, stale tabs, migration failures and repeated saves/reopens.
constraints: preserve pantry baselines, immutable facts, tombstones, account scoping and read-before-write;
  separate owner scope and independent approval required before implementation/release.

Owner Option A, 2026-12-18. Separate task: DEFERRED-RECIPE-PHOTO-SYNC (not implemented or qualified by the pantry incident). Production comparison: dcb164a1e9664ab9b4842d4d26feda86d1033263; reviewed candidate: 1d195b8.

Original round-24 reviewer output follows with Markdown trailing whitespace normalized. Historical line references belong to that review checkout. Findings classified NEW remain historical branch findings; restoring production behavior does not claim their broader scenarios fixed. The ALSO MAIN defects are intentionally deferred. Earlier recipe/photo regression assertions are preserved in pantry-sync-recheck5.recipe-photo-original.js; this is evidence outside the active Playwright test directory, not passing acceptance. Shared safety and pantry/cooked-meal assertions remain active.

VERDICT: REWORK

All five round 23 regression tests pass at `1d195b8` and fail on their intended assertions at `a337d0d`. I reproduced seven additional data-loss scenarios using local browser sessions and mocked Firestore.

## Must-fix

1. **An offline restart loses the household baseline. New on this branch.**
   [app.js:10433](C:/Users/DevLabs-Test/.t3/worktrees/Meal-Prep/t3-e5a525d6-4e94951702043c5c/app.js:10433) and `restoreCloudBaseline()`.
   - Start with a synced recipe named Sinangag. Restart with an SDK-cached sign-in response (`fromCache: true`).
   - Another device renames it Garlic rice. Favorite the original recipe offline, close, then reopen online.
   - The offline save replaces `cloudBaseline.household` with `null`. Sign-in subsequently overwrites Garlic rice with Sinangag. `main` preserves the rename.

2. **A favorite from another tab reverses a committed rename. New on this branch.**
   [app.js:10137](C:/Users/DevLabs-Test/.t3/worktrees/Meal-Prep/t3-e5a525d6-4e94951702043c5c/app.js:10137), `adoptCachedRowsFromOtherTabs()`.
   - Open two tabs sharing storage. Take A offline. Rename Sinangag to Garlic rice in B and let its save finish.
   - Favorite Sinangag in stale tab A, close A, then save a pantry quantity in B.
   - B adopts the entire newer cached recipe and writes Sinangag back to the cloud. `main` preserves Garlic rice.

3. **An editor-origin pending photo reverses a subsequent removal or replacement. New on this branch for removal.**
   [app.js:9864](C:/Users/DevLabs-Test/.t3/worktrees/Meal-Prep/t3-e5a525d6-4e94951702043c5c/app.js:9864) and [app.js:11263](C:/Users/DevLabs-Test/.t3/worktrees/Meal-Prep/t3-e5a525d6-4e94951702043c5c/app.js:11263).
   - Save photo B in the editor while photo-document writes are refused. The household save succeeds with B inline.
   - Another device removes the photo or replaces it with C. Save an unrelated pantry change on the first device.
   - The unconditional `origin === 'local'` exemption keeps B pending. B returns to the household document, overwriting the subsequent decision. Reproduced in both delivery orders. `main` keeps the removal, though it also mishandles inline replacements.

4. **A reconnect-first replacement disappears on the second save. Also present on `main`.**
   [app.js:11332](C:/Users/DevLabs-Test/.t3/worktrees/Meal-Prep/t3-e5a525d6-4e94951702043c5c/app.js:11332), `reconcileCommittedFields()` and `reconcilePendingPhotos()`.
   - Start with A inline and migration refused. Another device replaces it with C inline. Withhold the snapshot.
   - Save a pantry change, then save again.
   - The first transaction retains C, but live state, cache and pending state still contain A. The second save strips C, losing its only cloud copy. `main` loses C on the first save.

5. **A delayed household transaction overwrites a newer confirmed photo. New on this branch.**
   [app.js:9874](C:/Users/DevLabs-Test/.t3/worktrees/Meal-Prep/t3-e5a525d6-4e94951702043c5c/app.js:9874), `migratePendingPhoto()` and post-commit reconciliation.
   - Begin with a recipe without a photo. Device A saves B. Confirm its photo-document write but delay its household transactions.
   - Device B saves C successfully and finishes removing its confirmed inline copy. Release A’s delayed transactions.
   - A treats its captured inline B as another pending migration and writes B over confirmed C. The final photo document contains B. `main` retains C.

6. **An offline editor replacement is lost across restart. Also present on `main`.**
   [app.js:11545](C:/Users/DevLabs-Test/.t3/worktrees/Meal-Prep/t3-e5a525d6-4e94951702043c5c/app.js:11545) and `mergeCachedHouseholdEdits()`.
   - Start with A inline, go offline, replace it with B and rename the recipe. Confirm the local cache contains B.
   - Close and reopen online against the unchanged cloud copy.
   - The rename survives on this branch, but A replaces B in memory, cache and cloud. The pending editor photo has no durable origin information.

7. **A stale photo-list response restores a removed, previously migrated photo. Also present on `main`.**
   [app.js:12339](C:/Users/DevLabs-Test/.t3/worktrees/Meal-Prep/t3-e5a525d6-4e94951702043c5c/app.js:12339), `loadPhotoDocsIntoCache()`.
   - Start with a photo stored only in the photos collection. Hold a photo-list response containing that image.
   - Remove the photo elsewhere, deliver the newer household snapshot and empty photo list, then release the older response.
   - Rename the recipe without choosing a photo. The editor uploads the removed image again. No pending inline entry existed to advance `photoRemovedAt`.

## Verification

| Suite | Passed | Failed |
|---|---:|---:|
| `npm test` | 1,176 | 0 |
| `npm run test:bridge` | 796 | 0 |

The [round 23 tests](C:/Users/DevLabs-Test/.t3/worktrees/Meal-Prep/t3-e5a525d6-4e94951702043c5c/tests/pantry-sync-recheck5-20261216.spec.js:1602) exercise genuine regressions, but their fixtures miss the symmetric cases above. The original connector-to-phone pantry incident tests remain green.

The bridge suite ran from the clean checkout at the identical commit because the review worktree lacked its dependencies. No live cloud services were contacted. Test-generated screenshot changes were restored, and the review worktree is clean.


## Explicitly withdrawn improvement assertions

### Shared-goal qualification requiring scope decision (2026-12-18)

Owner decision received: explicitly defer nutrition-goal synchronization alongside recipes/photos.
The original failing counterpart is preserved unchanged in P0-NUTRITION-GOAL-REPRODUCTION.js;
the same active-suite declaration is now visibly skipped with that authorization. It is not a
passing data-integrity check. Other shared-goal and all restored pantry counterparts remain active.
Separate backlog severities and acceptance criteria: P0-DEFERRED-BACKLOG.md.

Spec requested active nutrition-goal assertions from rounds18#1,19#5,20#2. Separate active tests
retain those setups without deferred recipe expectations. Rounds18#1 and20#2 pass. Round19#5
fails: begin at calorie goal2000; save an offline recipe; another device sets2101; reconnect before
the realtime snapshot. The household transaction restores2000. An isolated comparison loading
production dcb164a app.js through the same test fails identically (expected2101/actual2000).
This is a pre-existing shared-field defect, not an established pantry/ready-food regression.
At that initial check the assertion remained active pending the owner's decision. The explicit
deferral recorded above now applies; the exact failing source remains archived. No general
household baseline/replay machinery has been reintroduced.

Independent Standards qualification found four mixed original declarations also contained pantry
assertions. Their recipe/photo expectations remain deferred, but matching active `Option A pantry`
cases now replay the complete original setup and assert stock independently: round17#1 (failed
upload/new snapshot/retry: rice6,kimchi0), round19#3 (held photo list: rice5), round19#4 (two tabs
and successive snapshots: rice7), round20#3 (refused photo migration: rice5). Deferred recipe
expectations cannot prevent these active pantry assertions from executing.

These tests request recipe/photo behavior beyond the production baseline. They remain visibly skipped, with their original complete source preserved in the adjacent evidence file. No pantry/safety test is skipped: rounds 14–16 (including mixed pantry assertions), round 17 #3 and round 18 #3 read-before-write guards stay active.

- test('round 17 #1: a newer snapshot after a failed upload never replaces an unsynced offline recipe', async ({ context }) => {
- test('round 18 #1: a newer snapshot after a failed upload keeps both sides: edits from the other device and the offline recipe', async ({ context }) => {
- test('round 18 #4: a realtime update in another tab never erases an offline recipe this device cached', async ({ context }) => {
- test(`round 19 #2: an older offline rename never overwrites a newer rename made elsewhere (${reconnectFirst ? 'reconnect first' : 'snapshot first'})`, async ({ context }) => {
- test('round 19 #3: a save while sign-in photos load keeps a legacy inline photo in the cloud', async ({ context }) => {
- test('round 19 #4: records another tab cached survive several later snapshots, and its removals stay removed', async ({ context }) => {
- test('round 19 #5: reconnecting before the realtime update keeps edits made elsewhere and the offline recipe', async ({ context }) => {
- test(`round 20 #1: a rename saved in the recipe form on another device beats an older offline ${removal ? 'removal' : 'rename'} (${reconnectFirst ? 'reconnect first' : 'snapshot first'})`, async ({ context, browser }) => {
- test('round 20 #2: a recipe another tab added offline during this tab\'s save in flight still reaches the cloud', async ({ context }) => {
- test('round 20 #3: a refused photo migration keeps the legacy inline photo in the cloud', async ({ context }) => {
- test('round 20 #3b: a confirmed photo migration takes the inline photo out of the household doc', async ({ context }) => {
- test('round 21 #3: renaming a recipe in the form while its photo migration is refused keeps the cloud photo', async ({ context }) => {
- test('round 21 #4: a favorite set offline in another tab during this tab\'s save in flight reaches the cloud', async ({ context }) => {
- test(`round 22 #1: an offline favorite never takes back a rename made on another device (${reconnectFirst ? 'reconnect first' : 'snapshot first'})`, async ({ context, browser }) => {
- test('round 22 #2: a favorite set on another device never strips the only cloud copy of a pending photo', async ({ context }) => {
- test('round 22 #3: a photo removed elsewhere while the photo list loads is never written back', async ({ context }) => {
- test('round 22 #4: replacing a photo while photo writes are refused keeps a photo in the cloud', async ({ context }) => {
- test('round 23 #1: an offline favorite never takes back a rename made elsewhere after reopening', async ({ context, browser }) => {
- test('round 23 #3: a replacement photo another device holds inline is never stripped here', async ({ context }) => {
- test('round 23 #4: a photo list read before a removal never restores the removed image', async ({ context }) => {
- test('round 23 #5: an older photo doc never replaces a newer inline photo awaiting its upload', async ({ context }) => {


The recipe-edit-preservation test is restored exactly to production: `expect(after.updatedAt).toBe('2026-08-02T00:00:00.000Z')`. The withdrawn round-20 expectation was `expect(after.updatedAt > '2026-08-02T00:00:00.000Z').toBe(true)`. All metadata, favorite, provenance, nutrition, form and reload assertions remain active. The original expectation retains the tombstone-related timestamp instead of dropping it.


Additional retained compatibility checks: round 17 #2, round 18 #2, round 19 #1, round 21 #1/#2 and round 23 #2 remain active because their expectations are supported by production policy or retained shared sign-in ordering.
