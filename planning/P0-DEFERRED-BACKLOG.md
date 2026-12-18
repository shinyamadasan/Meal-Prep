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
