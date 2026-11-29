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

export const HISTORY_FIELDS = Object.freeze(['fridgeDaysUsed', 'fridgeSince', 'frozenOn', 'thawMethod']);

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
// is complete as of this write.
export function stampHistoryWrite(next, nowIso) {
  next.updatedAt = nowIso;
  next.historyAt = nowIso;
  return next;
}

// Any other chat write to an existing lot (`prior` = the stored copy it starts from): the marker
// follows the new updatedAt only if it was in step before.
export function stampWrite(prior, next, nowIso) {
  next.updatedAt = nowIso;
  if (historyCurrent(prior)) next.historyAt = nowIso;
  return next;
}
