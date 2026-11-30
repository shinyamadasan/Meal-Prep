// D-094 (TASK-103, tech-lead decision after review 2): can chat trust the storage history it wrote?
//
// The app writes no storage history: moving a lot between the fridge and the freezer in the app
// (applyPantryStorage) only changes `storage` and stamps `updatedAt` (stampUpdated). So a lot chat
// froze, that the app then took out and put back, looks exactly like one that stayed frozen - except
// for `updatedAt`. Every chat write that records storage history therefore also writes `historyAt` =
// the `updatedAt` it stamps. While the two are equal, nothing but chat has written the record since
// chat last recorded its history. Once they differ (the app stamped a newer `updatedAt` - any edit,
// not only a move), or `historyAt` is missing while history fields exist, the history may be
// incomplete and chat asks the user before relying on it (needs_storage_history; D-094 owner rule:
// unknown or conflicting safety information fails conservatively).
//
// Equality, not "later than", is the test on purpose: a phone clock behind the Worker clock would
// stamp an app edit EARLIER than historyAt, and an ordering test would miss it.
//
// Chat writes that do not move the lot (amounts, levels, stock, an undo restoring the request's own
// copy) keep the marker in step only when it was in step before; one that was already stale stays
// stale, so a chat write never hides an app edit.

import '../../../../shared/foodSafety.js';

const FoodSafety = globalThis.MealPrepFoodSafety;

export const HISTORY_FIELDS = Object.freeze(['fridgeDaysUsed', 'fridgeSince', 'frozenOn', 'thawMethod']);
// Written with them (stampHistoryWrite): the bought date the history was counted from.
export const HISTORY_PURCHASE_FIELD = 'historyPurchaseDate';

function isRecord(value) {
  return value != null && typeof value === 'object' && !Array.isArray(value);
}

// The record carries storage history (any of the fields, well-formed or not).
export function hasStorageHistory(record) {
  return isRecord(record) && HISTORY_FIELDS.some((key) => Object.hasOwn(record, key));
}

// Nothing but chat has written the record since chat last recorded its storage history.
export function historyCurrent(record) {
  return isRecord(record) && typeof record.historyAt === 'string' && record.historyAt.length > 0 && record.historyAt === record.updatedAt;
}

// History fields exist, but the app (or an older bridge that wrote no marker) may have changed the
// lot since: its history may be missing fridge stints.
export function historyMayBeIncomplete(record) {
  return hasStorageHistory(record) && !historyCurrent(record);
}

// A chat write that records storage history (freeze, thaw, a lot added into the freezer): the history
// is complete as of this write, counted from the lot's bought date as it is now.
//
// TASK-103 review 3 (MF-1): historyPurchaseDate is that bought date. The app may later move
// purchaseDate EARLIER (a correction made in the app); the days between the two were never counted by
// the history. The shared read counts them as fridge days (MealPrepFoodSafety.historyUncountedDays)
// and chat asks about them before its next freeze or thaw (pantryItems.js, uncountedSpanError).
//
// TASK-103 review 4 (should-fix 2): `prior` is the stored copy the write starts from (none for a lot
// added into the freezer). When it already has recorded fridge days, those were counted from its
// historyPurchaseDate, so that day is kept when it is EARLIER than the bought date now (the app moved
// the bought date later since): historyPurchaseDate never moves later, or days the history already
// counted would be asked about, and counted, again if the bought date later went back. A purchaseDate
// earlier than it never reaches this write (the freeze or thaw asks about those days first).
export function stampHistoryWrite(next, nowIso, prior) {
  next.updatedAt = nowIso;
  next.historyAt = nowIso;
  const kept = isRecord(prior) && hasRecordedDays(prior) && isCalendarDay(prior.historyPurchaseDate) ? prior.historyPurchaseDate : null;
  if (isCalendarDay(next.purchaseDate)) {
    next.historyPurchaseDate = kept != null && kept < next.purchaseDate ? kept : next.purchaseDate;
  } else {
    delete next.historyPurchaseDate;
  }
  return next;
}

function hasRecordedDays(record) {
  const used = record.fridgeDaysUsed;
  return typeof used === 'number' && Number.isSafeInteger(used) && used >= 0;
}

function isCalendarDay(value) {
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) && FoodSafety.stockCalendarDay(value) != null;
}

// Any other chat write to an existing lot (`prior` = the stored copy it starts from): the marker
// follows the new updatedAt only if it was in step before.
export function stampWrite(prior, next, nowIso) {
  next.updatedAt = nowIso;
  if (historyCurrent(prior)) next.historyAt = nowIso;
  return next;
}
