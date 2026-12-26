# Shop rows that come back after being cleared or removed

Task: AP-MP-20261224-107 · 2026-12-25 · Design only. No app, shared or Worker code is changed.
Evidence: `node planning/SHOP-DELETION-REPRODUCTION.js` (synthetic data, fake Firebase, 1 to 4 minutes depending on PC load).
Add case numbers to run only those, for example `6a 6b`.

## Summary

Both reported cases reproduce, for Clear List and for dismissing one row. A third, more ordinary case does too:
**if the list is cleared on one device while another is closed, opening the other device brings the whole list
back and saves it to the cloud.** No conflict or lost connection is needed.

**Recommendation:** compare Shop rows with the last cloud copy the device saw (option A). A row that was in that
copy and is gone now was removed; a row that was not in it is new. A row that someone else changed in the meantime
is kept. The cloud document does not change shape. The
fix changes sync code, so it needs your approval (see "Owner decision").

## Cause

The cloud holds one document with the whole list. When two copies meet, `unionById()` or `unionByIdLWW()` keeps
every row found in either, so a removed row looks like one the other side has not received yet. Other
collections avoid this with deletion records (`TOMBSTONE_KEYS`). D-018 left `groceryList` out because it
"regenerates from the plan", but manual and suggested rows do not, and Clear List does not change the plan.

## What reproduces

Start: a manual, a planned and a suggested row. "Back" means on the device and in the cloud.

| Case | Today | Option A | Option B (simple) |
|---|---|---|---|
| 1a Clear; another device saved first | all back | stays clear | stays clear |
| 1b Clear; a chat write saved first | all back | stays clear | stays clear |
| 1c Dismiss one row; another device saved first | row back | stays gone | stays gone |
| 1d As 1a, and the other save only restamped the rows (`updatedAt`) | all back | stays clear | stays clear |
| 2a Clear not yet in the cloud; signed-in reload | all back | stays clear | stays clear |
| 2b Dismiss not yet in the cloud; signed-in reload | row back | stays gone | stays gone |
| 2c As 2a, and another device saved after the clear | all back | stays clear | **all back** |
| 3a Clear waiting to sync; another device's update arrives | all back | stays clear | stays clear |
| 4a Cleared elsewhere while this device was closed; it opens | all back | stays clear | stays clear |
| 4b Cleared elsewhere; this device saves before it hears | all back | stays clear | stays clear |
| 4c As 4a, cleared by a device on the old app version | all back | stays clear | **all back** |
| 5 Clear of 6 rows; another device saved first | all back | stays clear | **all back** |
| 6a App reopened with no signal; clear; reload with signal | all back | stays clear | stays clear |
| 6b As 6a, but another device saves and its update arrives instead of a reload | all back | stays clear | **all back** |

Two controls (a clear with no other writer, with and without a reload) stay clear in all three variants.
6a and 6b pass with option A only because of change 2 below. The first prototype lacked it and failed both.

**Edited on one device, cleared on another.** Expected: the edited row stays, the untouched rows go.

| Case | Today | Option A | Option B (simple) |
|---|---|---|---|
| Cleared elsewhere first, then ticked here | all kept | edited row stays | **edit lost** |
| 7a Ticked elsewhere and saved first, then cleared here | all back | edited row stays | **edit lost** |
| 7b Clear pending; quantity changed elsewhere; signed-in reload | all back | edited row stays | **all back** |
| 7c As 7b, but the update arrives instead of a reload | all back | edited row stays | **edit lost** |
| 7d Ticked elsewhere; cleared here while an earlier save is finishing, and the clear itself fails to save | **edit lost** | edited row stays | **edit lost** |

The earlier version of option A lost the edit in 7a, 7b and 7c. 7d needs change 5 below.

Seven "keep" cases, including the first row above, check that nothing wanted is lost with option A:

- A row added on another device survives a clear here.
- A row added here offline survives a reload.
- With no saved comparison copy (first open after the update), every row is kept, as today.
- A row ticked here survives a clear made elsewhere. The rest of the list goes.
- App reopened with no signal: a row added here and a row added elsewhere both survive.
- App reopened with no signal, then another tab saves a new row: that row survives a clear here.
- A save made while the first cloud read is still waiting does not remove anything.

"Option A" was tested as a prototype patched into the test page. It is not finished code.

### Which rows can be removed one at a time

Only suggested rows have a remove button (`dismissSuggestedGroceryItem()`). Rows also leave when the plan changes
(`generateGroceryList()`), when a staple is restocked (`syncStapleToGrocery()`), or when a counted item rises above its
minimum (removed directly in `checkAndReplenishLowStock()`). Those can return the same way, by reading the code. Option A covers them because it does not depend on which action removed the row.

### Low staples coming back is different

`checkAndReplenishLowStock()` adds a suggestion whenever stock is low. It is meant to return after a clear.

| | Resurrection (the bug) | Replenishment (intended) |
|---|---|---|
| Row id | the same old id | a new id |
| Rows affected | any, including manual ones | only low or empty stock |
| Trigger | two copies being merged | the next stock check after the clear |
| After dismissing it | can come back | stays away while the stock is low (`suggestDismissed` on the pantry item) |

Checked with one staple and one counted item. Option A must leave this alone, and does: a new id is a new row.
Changing the plan after a clear also rebuilds planned rows, with new ids. That is intended too.

## Option A (recommended): compare with the last cloud copy

For each row id, using the copy the device last saw as the baseline:

- Unchanged here since the baseline: take the cloud's version, including "gone".
- Changed or added here: keep this device's version, even if the row is gone from the cloud.
- Removed here, and the cloud's row is the same as in the baseline: it stays removed.
- Removed here, but the cloud's row was changed since the baseline: keep the cloud's row. The edit wins.
- No baseline: keep every row from both sides, as today.

`updatedAt` is ignored in the comparison, because sign-in stamps rows that nobody edited.
So an edited row survives a clear whichever device saves first.

**Difference from the existing code.** `reconcileCommittedFields()` already compares Shop rows with a baseline, through
`replayHouseholdEdit()`. It runs after a save and on a same-version update. It differs in two ways:

- **Removed here, changed elsewhere:** it returns the local removal, so the edit is lost. That path must change too
  (change 5), or the result would depend on timing (7d).
- **Changed on both devices:** it combines the two edits field by field. Option A keeps this device's whole row, as
  save conflicts do today, so the other device's change to that row can be lost. The row itself stays. This is not changed here.

**Where it changes `app.js`**

1. `mergeCloudConflict()`: use the rule for `groceryList`, with the baseline captured when `saveToFirestore()` starts.
2. Keep a Shop baseline that always belongs to the list the tab holds, and save the two together:
   - `rememberPantryCloud()` sets it from every accepted cloud copy.
   - `loadFromLocalStorage()` sets it from the saved `cloudBaseline`, at the moment the tab takes the cached list. This
     is the path used when the cloud read fails on open.
   - `cloudBaselineForCache()` writes it for the same account only, or leaves it out if the tab has none. Today
     `restoreCloudBaseline()` restores only pantry and ready food, so the first save after a failed read would
     overwrite the saved Shop baseline with nothing. That is what broke 6a and 6b.
   - `saveToLocalStorage()` keeps the whole saved baseline when signed out. Its Shop part must be this tab's too.
3. `mergeCachedHouseholdEdits()`: use the rule with the baseline from the same
   saved cache as the list, for the same account only. The save check
   in `loadUserDataMerge()` compares row counts, so one row out and one in looks unchanged; compare content instead.
4. `receiveHouseholdSnapshot()`, newer-version branch: use the rule instead of replacing the list. By reading the
   code, this branch also drops Shop rows added here that have not synced yet; the same change fixes that.
5. `reconcileCommittedFields()`: for `groceryList` only, a row removed here but changed in the committed copy is kept.
   Leave `replayHouseholdEdit()` itself alone: recipes, plans and other fields share it.

**When a saved baseline may be reused (including two open tabs).** Only together with the list it was saved with:
the tab takes both from the cache at once, then carries its own copy. It must not re-read the baseline when it saves,
or restore it before it has the list (as `restoreCloudBaseline()` would). Otherwise:

- Another tab may have saved a newer baseline. Its new rows would look removed here.
- During a slow first read the tab still holds an empty list. Every row would look removed, and the whole list would
  be deleted from the cloud.

Re-reading at save time was tried in a scratch copy. It passes 6a and 6b but lost rows in both of these situations. With
no baseline, every row is kept. The prototype follows this rule. The second tab is imitated by writing its saved
cache; the build needs a test with two real tabs.

**No mass-delete guard.** Option A has nothing like `MASS_DELETE_GUARD`. If the list were ever empty by mistake while
the tab holds a baseline, the next merge would remove every unedited Shop row for the household. Keeping the list and its
baseline paired is the only protection, so the build must treat that as an invariant with its own test.

**When a cleared row can still stay.** The rule cannot tell who made a change, only that the row differs from the baseline:

- A plan change on another device can alter a planned row's quantity or sources (`generateGroceryList()` keeps the row's
  id). That counts as an edit.
- If this device's own tick reached the cloud but the reply was lost, a clear straight after leaves that one row
  (tested, case "cost"). Clearing again removes it.

### Data shape

- Cloud document: no change.
- Device cache (`mealPrepAppData`): one new optional field, `cloudBaseline.groceryList`, a copy of the Shop rows.

### Older app versions

- They ignore the new field and keep today's behaviour.
- A device still on the old version can bring rows back for everyone, by opening with an old list. Updated devices
  will treat those rows as new. The fix is complete only when every household device has updated.
- The first open after the update has no baseline, so a clear pending at that moment can still come back once.

### Bridge Worker

No Worker change or deploy. By reading the code, it reads `groceryList` for `get_shopping_list` and never writes it.
Its writes name only the fields they change, plus `version`. That version bump is what triggers case 1b.

### Rollback

Revert the commit, regenerate the shell manifest and release. There is no cloud data to undo. The old version
ignores the extra field, and today's behaviour returns. If the fix is released again later, a leftover baseline is
older than the list saved with it: rows added since are kept, and rows removed since still count as removed.

## Option B: deletion records for Shop rows

Adding `groceryList` to `TOMBSTONE_KEYS` is the obvious fix, but on its own it fails four of the 14 bug cases. It also loses
the edited row in most edit-and-clear cases, because a deletion beats a row with no edit time. It passes 6a without any
baseline work, because the deletion record is saved with the cache.

- **2c and 6b:** Shop rows carry no edit time. Sign-in gives them the document's last save time, so a row can look newer than its deletion.
- **4c:** an older app version writes no record. By reading `normalizeDeletions()`, it also strips Shop records written by others.
- **5:** `MASS_DELETE_GUARD` ignores more than 5 removals at once. Because the guard counts all collections together,
  a plan change that drops many Shop rows could also stop a pantry deletion in the same save from being recorded.

Fixing those needs explicit records in every removal path, different edit-time rules for Shop rows, and new ids
for restored rows. It also adds cloud data kept for 180 days. Its advantage: updated devices remember a deletion,
so they can remove rows an old device brings back. That matters only until every device has updated.

## Option C: leave it

No risk, and the list can be cleared again. Case 4a means a household with two devices should expect to see it often.

## Owner decision

1. **Approve option A as its own small task?** Recommended: yes. It is High risk (sync), built and reviewed alone, and
   held for your release. D-105 (O3) already lifts the D-090 freeze for the save-conflict part (change 1), as task T6a
   of TASK-122. Changes 2 to 5 go further than that and need your yes. The alternative is to wait and build it with
   TASK-122 Release A, which plans the same comparison copy per account.
2. **A row is ticked or edited on one device while the list is cleared on another: keep that row?** Either answer
   gives the same result whichever device saves first.
   - **Keep it (recommended; option A as written and tested).** A row someone just changed does not vanish without
     warning. Cost: after a clear, a few rows can remain, including ones already ticked or changed by a new plan. Clear
     again to remove them.
   - **The clear wins.** The list is always empty after a clear. Cost: a tick or new quantity from the other device
     disappears with no message. This needs a different rule from the one tested here: a row missing from the cloud
     would go even if it was edited here.

## Tests the build should include

- Every case above as a Playwright spec, failing before the change.
- Edit against clear, in both orders and through every path: 7a to 7d, and the same with one dismissed row.
- The list-and-baseline invariant: no path leaves an empty or default list in memory with a baseline set.
- App reopened with no signal: 6a, 6b, and the same with one dismissed row.
- A save while the first cloud read is still waiting: no row is lost.
- Two real tabs, one opened with no signal while the other saves; two accounts on one device; signed out, clear, then sign in.
- Restore Backup and Import after a clear: the restored rows stay.
- Existing sync specs and the full `npm test`; then an owner check on two real devices (case 4a).

## Not tested here

Real Firestore, real devices, two real tabs (imitated only), two accounts, signed-out use, Restore and Import, and a real
older app build (4c only imitates its cloud write).
