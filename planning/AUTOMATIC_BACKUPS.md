# Automatic household backups

**Start with seven dated copies on each signed-in device.** Use IndexedDB in the existing browser, separate from the single safety copy. A phone that saw good data yesterday can recover it even after a bad sync today. Use that phone for recovery. A replacement phone cannot see its history. No new account, billing, backend or Firestore rules change is needed.

## Choosing where to keep copies

| Option | Automatic schedule and retention | Trade-off |
| --- | --- | --- |
| Device only (recommended) | First verified state on each active local date, last seven distinct dates per account | No additional cloud writes. Browser eviction, clearing site data or losing the device can take every local copy. |
| Household cloud only | First online server read each UTC day, one create per UID and date, prune after seven days on next use | Works from a replacement phone. Every device depends on the same account and cloud. Requires new rules and consumes shared quotas. |
| Both | Run both schedules independently | Best device-loss coverage. Adds the same rules rollout plus two histories with potentially different contents and failure states. Defer until cross-device access justifies it. |

For either cloud variant, use separate users/{uid}/backups/{date} documents. Neither checked-in rules file grants that path. Require matching authenticated UID, server-validated date and creation time, no updates, deletion only after seven days by server time. Test forged dates and cross-account access before any owner-approved live rules change. A broken client could still create today's bad copy first or stop taking copies.

[Firestore limits](https://firebase.google.com/docs/firestore/quotas) include 1 MiB per document and 1 GiB free storage shared across the database. Seven 800 KiB payloads cost about 5.5 MiB before indexes and metadata. Reject larger cloud payloads with a visible warning. Ten 150 KiB photos already exceed one document. Separate photo copies would need their own permissions, retention and quota budget.

## What a device keeps

On open or resume, preserve the last validated, server-confirmed state for its actual date before applying incoming changes. Also check after confirmed reads and saves while open. Insert once per UID and date across tabs. Never capture defaults, pending edits or another account's cache. No background guarantee while closed. Show actual timestamps and gaps. Yesterday means the first captured state that day, so later edits may be missing.

Use the snapshotData field list including Cook History, prep session, linked records and deletion markers, with schema, UID, capture time and source version. Today createBackup already includes Cook History and buildFirestorePayload syncs it. Export Data v1.6 omits both history and prep session. Older files cannot supply them.

Exclude image bytes including pending inline photos. The live photos collection is separate and mutable. Preserve current images on recovery, flag missing ones and never treat an omitted image as a removal. Cap each local payload at 2 MiB encoded, up to 14 MiB plus overhead per account. Browser space varies. Insert and prune atomically. On failure keep old copies, show last success and retry next use. Keep history through Clear and Import, hide it on sign-out and offer explicit removal on shared devices. Browser storage offers no protection against someone with local access or faulty same-origin code that clears it. A sustained bug can also rotate out good dates. Keep occasional independent exports for extra protection.

## Recover yesterday

1. On the original phone open Settings → Backups → Yesterday. If absent, show available dates or suggest another previously synced device.
2. Tap Preview while online. Validate ownership, schema and references. Wait for confirmed sync and no pending local writes. Compare with a fresh server read. Show missing items separately from edits and deletions. For example, recover yesterday's missing soup and keep today's new salad. Default to keeping current values. Require explicit selection to reverse a deletion or replace a changed item. Group dependent rows together and block unresolved conflicts.
3. Tap Restore selected and confirm the counts. First pin a separate undo copy of current data, replacing the previous undo only on success. Abort if it cannot be saved. Pause ordinary saves and use the saveData path with a dedicated transaction that rereads the account document. If UID, version or contents differ from preview, cancel and refresh the comparison, including on transaction retries. Apply only approved changes to current data with fresh stamps, reconcile affected deletion markers and increment the current version. Never replay yesterday's version or replace the whole document blindly.

Show success only after server confirmation. On uncertain results reread before retrying. Undo uses the same preview. Online devices receive the new version through normal sync. Offline edits are invisible to preview. Ask household members to sync first. On reconnect, preserve pending work and require reconciliation before any stale write across a restore version. Older clients cannot enforce that safeguard and could undo recovery. Update all devices before enabling restore.

## Separate build steps

1. Define the versioned photo-free format and test round trips, history, malformed input and account isolation.
2. Add local capture and retention. Test two tabs, missed days, storage failure and account switching.
3. Add date list and read-only preview. Test deletion conflicts, linked rows and missing photos.
4. Add restore-version detection and pending-edit reconciliation on every save path. Test offline reconnect with two synthetic clients.
5. Add guarded restore and undo. Test concurrent changes, transaction retries and lost acknowledgments.
6. **Owner action before enabling restore** — update and sync every household device. **Live rules** — none for this design. Any future cloud history requires separate owner approval and live rules deployment first.
