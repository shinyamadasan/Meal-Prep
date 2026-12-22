# Owner-deferred synchronization backlog — 2026-12-18

No implementation in the pantry/cooked-meal incident release. Evidence and historical
NEW/ALSO MAIN classifications remain in P0-DEFERRED-RECIPE-PHOTO-ROUND24.md. Historical NEW
findings describe withdrawn broad-merge code; they are not claims of defects in today's production.

## BACKLOG-RECIPE-SYNC — recipe edits across offline devices and tabs

Status: deferred by owner. Severity: P1, high data-integrity risk (recipe edits may be lost or
overwritten); no pantry/cooked-meal or food-safety compromise established by these findings.
Evidence: archived recipe assertions, round24#1/#2 and earlier editor/favorite/deletion findings.
Acceptance:
- Reproduce and classify each retained scenario against the then-current production baseline.
- Define conflict semantics separately from pantry counts; preserve independent changed fields,
  offline additions, favorites and deliberate deletions through restart/reconnect and repeated saves.
- Test both snapshot-first/reconnect-first paths, stale tabs and account changes; prove no pantry,
  cooked-meal, safety, tombstone or immutable-consumption regression.
- Full suites and independent review before a separately authorized release.

## BACKLOG-PHOTO-SYNC — inline migration, replacement and removal

Status: deferred by owner. Severity: P1, high content-loss risk (the only photo copy may disappear
or an obsolete photo may replace a newer decision). No food-safety defect established.
Evidence: round24#3–#7 with original classifications and archived earlier photo regressions.
Acceptance:
- Preserve the sole image until replacement/migration is confirmed; retries and delayed transactions
  cannot overwrite a newer confirmed image or restore a deliberate removal.
- Offline replacements survive restart; stale photo lists and failed migration cannot resurrect
  removed images. Reproduce both delivery orders and repeated saves across devices/tabs.
- Keep sign-in and pantry/cooked synchronization independent of slow/failed photo IO.
- Classify production versus historical branch findings; full suites and independent approval.

## BACKLOG-NUTRITION-GOAL-SYNC — reconnect overwrites a newer preference

Status: explicitly deferred by owner. Severity: P2, preference data-integrity loss; current
reproduction affects calorie-goal metadata, not pantry quantities or cooked-meal records.
Evidence: P0-NUTRITION-GOAL-REPRODUCTION.js; candidate and production dcb164a both reproduce
expected2101/actual2000 after an offline recipe save reconnects before the realtime snapshot.
Original failure remains recorded; it is not reported as passing or repaired.
Acceptance:
- A stale device with no deliberate goal edit preserves the newer cloud goal2101 on reconnect.
- Preserve a deliberate offline goal edit with explicit conflict semantics when both copies changed.
- Cover snapshot-first/reconnect-first, restart, two tabs/devices, failed upload and repeated saves.
- Do not reintroduce unqualified whole-household replay or alter pantry/cooked safety/fact invariants.
- Regression-first proof, full suites and fresh independent review before separate release approval.

## Late historical round20 evidence received2026-12-19
Reviewed source34bc9da..7fde126 against historical maindcb164a, not the released narrowed
Option A or Home79d74e9. Preserve original verdict REWORK and classifications:
1. Older offline recipe removal erases newer form edit — ALSO MAIN; BACKLOG-RECIPE-SYNC(P1).
2. Older offline recipe rename wins — historical NEW snapshot-first/ALSO MAIN reconnect-first;
   BACKLOG-RECIPE-SYNC(P1). The broad historical machinery was subsequently withdrawn.
3. Failed legacy inline-photo migration loses sole cloud image — ALSO MAIN;
   BACKLOG-PHOTO-SYNC(P1).
4. In-flight transaction loses another tab's offline addition — ALSO MAIN; the lost object is
   a RECIPE, not pantry stock or cooked food. Exact archived round20#2 uses formSaveRecipe and
   asserts cloud.recipes, with a pantry snapshot acting as trigger; BACKLOG-RECIPE-SYNC(P1).
5. First nutrition goal defaults overwrite2101 — historical NEW snapshot-first/ALSO MAIN
   reconnect-first; BACKLOG-NUTRITION-GOAL-SYNC(P2), explicitly owner-deferred.
Original historical reported suites1154app/796bridge/7round19 passed did not cover these exact
scenarios; do not reinterpret passing historical counts as evidence these defects were fixed.
Original reproduction source remains in pantry-sync-recheck5.recipe-photo-original.js and active
suite's explicit deferred cases. No current-production reproduction, new pantry/cooked incident,
current regression or authority to expand scope established by this delayed report. Existing
backlog acceptance/severity and Home deployment hold remain unchanged.