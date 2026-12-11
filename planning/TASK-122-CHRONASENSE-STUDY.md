# TASK-122 study: ChronaSense performance architecture, what fits Meal Prep

Task: TASK-122, "required before any implementation" item 2. Type: research. No app code changed.
Source studied: the read-only snapshot `chronasense-b0bbc6f` (code and docs only). No data files,
`.env` files or Life Ledger content were read. Names below are file and function names, never line
numbers (Hard Rule 8). This document cites code only and contains no personal data or credentials.

## Summary

ChronaSense solved the same cross-account contamination problem that TASK-122 P0 describes, and its
solution is the most reusable idea: **scope every device-local cache key by account, and quarantine
the old unscoped keys instead of merging them.** Its other mechanisms are mostly bound to a
different backend (Realtime Database, a server endpoint, an ES-module build of many small stores)
and do not transfer. Importantly, **ChronaSense does not do signed-in local-first startup**: its
account cache is bound only after auth answers. It therefore gives no precedent for showing cached
household data before the cloud read, which is the part of TASK-121 P4 that failed review five times.

| Area | Verdict for Meal Prep |
|---|---|
| Account-scoped local cache (key suffix, owner-checked write) | Fits (adapt the key scheme, not the quarantine-forever policy) |
| Startup from cache | Does not transfer as written; ChronaSense has no signed-in cache-first path |
| Write queue / offline replay | Partly: the idea of an owner-scoped journal with read-back fits; the machinery does not |
| Conflict handling | Fits in spirit (Meal Prep already has the stronger version: tombstones + `updatedAt` LWW) |
| Performance diagnostics | Fits (small, read-only, redacted diagnostics page; sync event log) |
| Service worker | Does not fit (ChronaSense's worker caches no app shell) |
| Server-side completion endpoint | Does not fit (needs a new backend; D-001 / Spark) |

## Constraints used to judge fit

- Plain HTML/CSS/JS, no build step, no framework, no module system (D-001, Hard Rule 9).
- Firebase Spark: no new backend or paid service. Meal Prep uses Firestore; ChronaSense uses the
  Realtime Database (`fbDb.ref(...)` in `storage.js`), so listener and transaction primitives differ.
- Hard Rule 5: persist through `saveData()` (local and cloud together).
- Hard Rule 6 / D-010: never write to Firestore before reading it (`AppState.cloudReady` guard).
- D-104: TASK-121 P4 was withdrawn after five review rounds of data-loss and cross-account cases in
  the per-account device cache, the saved-copy preview before the cloud answers, and the machinery
  added to defend them. TASK-122 must not reintroduce those without a design that closes them.
- Never show stale food-safety information as current; data integrity over speed.

## 1. Account-scoped local cache and cache ownership

**ChronaSense mechanism**
- `storage.js` `accountLocalKey(base, room)` builds `base:room` (for example `ta3-entries:uid_<uid>`),
  or returns `null` when no account owns local state.
- `setAccountLocal(base, value)` and `removeAccountLocal(base)` refuse to write or remove unless
  `_localStateOwner === roomCode`, so a stale callback from a previous account cannot write into the
  current account's slot.
- `bindAccountLocalState(room)` is the single place that swaps the in-memory state to an owner: it
  bumps `_syncGeneration` (older listeners and callbacks go inert), loads only that owner's slots,
  and detaches the previous owner's timer/away runtime. `rebindAccountLocalState()` then resets every
  UI and derived view (review modal, intelligence, plan authority) so nothing from the previous account
  lingers in the DOM.
- With no account, there is **no active slot**: memory holds default state and nothing is persisted.
- The old unscoped keys (`ta3-entries`, `ta3-settings`, `ta3-lv`, `ta3-last-sync`, ...) are
  **quarantined**: never read, merged, pushed, rewritten or deleted. Documented in the header comment
  of `storage.js`.
- Metadata that decides whether to push (`ta3-lv` set in `persist()`, `ta3-last-sync` in the sync
  callbacks) is scoped with the data, so one account's markers cannot cause or suppress another's push.
- Other stores repeat the pattern: `personal-day-boundary-repository.js` `boundaryCacheKeyForRoom` and
  `appRoomOwner()`, and the cache envelopes validated by `readEnvelope` (schema version, key/identity
  match, structural validation that throws rather than silently reinterpreting).
- Proof by test: `cross-store-account-isolation.test.js` states the invariant (no local fact is pushed
  into a room unless the cache it came from is provably that room's: active room equals cache owner
  equals push room) and reproduces the pre-fix cross-account push.

**Fit for Meal Prep: yes for the key scheme and the owner-checked write; adapt the rest.**
- Today Meal Prep has one untagged `STORAGE_KEY = 'mealPrepAppData'` and `loadUserData()` unions the
  device copy into whichever account signs in (ROADMAP Known Issue; D-104 context). A per-uid key
  suffix plus an owner check inside `saveToLocalStorage()` is a direct, small, build-free fix for the
  contamination, and `AppState.currentUser.uid` already exists as the owner source.
- Adapt: ChronaSense **quarantines forever and never reads** unscoped keys. That is acceptable there
  because every account re-hydrates from its own cloud room. Meal Prep cannot adopt that blindly: an
  unscoped device copy may hold **unsynced edits and guest data** that exist nowhere else (TASK-122 P0
  requires the upgrade path to never lose them). Quarantine is therefore the right *default* (do not
  union into the next account), but it needs a separate, explicit, owner-attributed claim step for the
  legacy copy. That step is exactly where TASK-121's last-confirmed-uid and `mealPrepUnverifiedLegacyData`
  machinery went wrong, so it needs its own design and review. ChronaSense offers no reusable answer
  here: it never had to preserve an unsynced legacy copy.
- Adopt the generation counter idea: a monotonically increasing sign-in/bind generation that makes
  in-flight loads and saves from a previous account inert. Meal Prep's `loadUserData()` already
  compares `loadingUserId`; a generation token generalises that to saves in flight during a switch.
- Do not adopt: the per-store ES-module repositories (`createPersonalDayBoundaryRepository` and
  siblings). Meal Prep is one `app.js` with global functions (D-001, Hard Rule 9).

## 2. Startup from cache

**ChronaSense mechanism**
- `storage.js` `load()` runs at boot and calls `bindAccountLocalState(roomCode || null)`. At boot no
  room is joined, so this binds the **empty default state**.
- The signed-in cache is bound only inside the `firebase.auth().onAuthStateChanged` callback created
  by `initAutoSync()`: it sets `roomCode = 'uid_' + user.uid`, calls `rebindAccountLocalState()`
  **before** `startSync()` can push or merge, and signed-out calls `rebindAccountLocalState()` to drop
  the previous account from memory (its slots stay stored).
- So the account cache is read after auth resolves, not before. There is no pre-auth preview of the
  last account's data.
- Release/version discipline: `index.html` `APP_BUILD`, and `personal-day-boundary-diagnostics.js`
  checking the running `pdb-release` meta against the deployed page, exist to detect a mixed or stale
  module graph.

**Fit for Meal Prep: the ordering rule fits; ChronaSense is not evidence that cache-first startup is safe.**
- Adopt the rule "bind the account's cache, then start sync, in that order, in one place". It maps to
  doing the account bind inside Meal Prep's auth-state handler before `loadUserData()`.
- ChronaSense gets its startup speed from small per-account payloads and Firebase's own local
  persistence, not from rendering a saved copy before knowing who the user is. The TASK-121 P4 preview
  (showing a saved copy before the cloud answered) is the pattern D-104 withdrew. Nothing in
  ChronaSense validates it, so TASK-122's feasibility study should treat "which account is this
  device copy" as unsolved by this reference. A safe version needs a verified owner for the copy
  (known only from a previous confirmed sign-in) and must label the data as unconfirmed until the
  cloud read completes (food-safety freshness rule).
- Does not fit: lazy ES-module loading (`personal-day-boundary-diagnostics.js` is imported only for
  `?pdbdiag=1`) as a startup technique, because there is no build step or module graph to split.
  A plain deferred `<script>` for rarely used code is the equivalent and is already within D-001.

## 3. Write queue and offline replay

**ChronaSense mechanism**
- Realtime Database layer: `storage.js` `startSync()` registers `fbDb.ref('.info/connected')`; on
  reconnect it re-runs `syncSettings()` and the per-store `pushAllLocal()` calls (coarse evidence,
  personal day boundary, calendar plan). `pushAllLocal()` diffs against the last remote snapshot, so
  replay is idempotent. `persist()` stamps `ta3-lv` (local version) so unsynced local change can be
  detected; `ta3-last-sync` records the last confirmed push.
- Sync failures do not block local save: `notifySyncWriteFailed()` toasts "Sync failed, saved
  locally" (rate limited to once per 30 s).
- Durable intent journals for riskier writes: `accounting-hazards/command-journal.js` `createJournal`
  (key `ta3-accounting-command:<owner>`; `save()` re-reads the value to verify the write; commands move
  to `history` when retired), and `browser-extension/pending-writes.js` `createPendingWrites`
  (per-uid slot `ta3-extension-writes-v1:<uid>`, `save()` read-back, `serial()` per-uid promise chain,
  owner and identity checks on load, `importCaptures` replays captured entries in dependency order).
- Server-acknowledged writes: `task-completion-sync.js` `createTaskCompletionSync` calls an
  authenticated endpoint and treats only `CONFIRMED`, `REJECTED` and `UNKNOWN` outcomes as
  acknowledgements; an `UNKNOWN` command is retained with the same id and resumed rather than
  re-created (see `TASK_018_PERFORMANCE_REPORT.md`).

**Fit for Meal Prep: a small subset.**
- Fits: (a) "local save always succeeds; cloud failure is reported, not fatal" (Meal Prep already does
  this through `saveData()` and the sync indicator); (b) scope every pending-write record by owner,
  so a queued save can never replay into a different account; (c) read-back verification after a
  durable write; (d) an idempotent replay (diff against the last known cloud state) instead of a
  blind re-send.
- Does not fit: the journals are built for immutable, individually identified commands that need
  exactly-once semantics (time accounting). Meal Prep persists whole household snapshots through
  `saveToFirestore()`; a command journal would be a new persisted collection and a new schema, which
  TASK-122 constraints and the Spark plan discourage, and D-104 shows this class of machinery (the
  Cache Storage pending store) was itself a source of review findings.
- Does not fit: the acknowledgement endpoint (`createTaskCompletionSync`) because it needs a new
  server component. Meal Prep has no backend beyond Firestore and the existing worker bridge.
- Practical consequence for the design: "offline write replay" for Meal Prep is best expressed as
  the existing local save plus a reconcile-on-reconnect through `loadUserData()` semantics, with the
  `cloudReady` guard intact (Hard Rule 6). A separate queue should only be added if the feasibility
  study shows a case the reconcile cannot cover.

## 4. Conflict handling and reconciliation

**ChronaSense mechanism**
- `storage.js` `resolveEntrySync(local, remote, nowTs)` returns `skip`, `add`, `replace` or
  `keep-local` per record: newer `updatedAt` wins, and a **deleted flag beats a live copy** unless a
  remote restore marker (`undoRestoredAt`) is newer. Records get a fallback `updatedAt` from `ts`.
- Stale remote protection for singleton state: `isStaleRemoteTimerState` / `isStaleRemoteAwayState`
  with `rememberTimerSyncStamp`, `remoteTimerSyncStamp`, so an older remote value does not replace a
  newer local decision.
- Collection invariants enforced by a transaction on the whole collection:
  `personal-day-boundary-sync.js` `createPersonalDayBoundarySyncBridge` (its header comment explains
  why a per-child transaction cannot see sibling conflicts). Record-level append/merge for immutable
  revisions, never whole-object last-write-wins.
- Cross-account guard: a callback from a room the device has left never touches the active cache
  (`isCurrentSync()` and `_syncGeneration`, proved by `cross-store-account-isolation.test.js`).

**Fit for Meal Prep: the principles fit and Meal Prep already has the stronger tool.**
- Meal Prep's `unionByIdLWW` and tombstone merge, with per-item `updatedAt` (D-004 union-merge, D-018
  tombstones and D-020 `updatedAt` LWW in `docs/DECISIONS.md`), already implement
  "newer `updatedAt` wins, deletion is sticky". `resolveEntrySync` adds nothing that is not there,
  except the explicit restore marker; that is only worth copying if undo-after-delete is added.
- Fits: treat a record's deletion as a first-class value so a stale cache cannot resurrect it. This is
  the TASK-122 reconciliation requirement "stale saves vs newer MCP changes, tombstones", and the
  `updatedAt`/tombstone model is the right base.
- Fits: make stale-remote rejection explicit with a stamp, for singleton settings.
- Does not fit: whole-collection RTDB transactions. Firestore document writes in Meal Prep are
  guarded by `cloudReady` and a read-before-write; a transaction around the whole household doc is a
  different (and larger) change and risks Spark write limits.

## 5. Service worker

**ChronaSense mechanism:** `sw.js` handles notification pings and audio caching only
(`AUDIO_CACHE = 'chrona-audio-v1'`). It explicitly **retired its app-shell cache**
(`OLD_APP_SHELL_CACHE = 'ta3-sw'` is deleted in the `activate` handler) and does not intercept
navigations. Startup freshness is checked by `APP_BUILD` and the diagnostics page, not by a shell cache.

**Fit: does not fit.** Meal Prep's TASK-121 shell cache and its scope and rollback tests are a
separate, harder problem. The only transferable lesson is negative: ChronaSense chose to drop a shell
cache rather than keep an update/rollback surface, which supports keeping TASK-122's service-worker
changes minimal and covered by the scope/offline/rollback tests already listed in the task.

## 6. Performance diagnostics

**ChronaSense mechanism**
- `personal-day-boundary-diagnostics.js` `collectDiagnostics()` / `showDiagnostics()`: read-only page
  opened only with `?pdbdiag=1`. It writes nothing, and prints no uid, token, email or revision
  contents. Identity is a short SHA-256 fingerprint (`fingerprint()`), everything else is a yes/no, a
  count, an HH:MM or a module file name. `loadedModules()` uses `performance.getEntriesByType
  ('resource')` to report which modules loaded and whether from cache (`transferSize === 0`), which is
  evidence of a stale or mixed module graph. It also fetches the deployed page with `cache: 'no-store'`
  to compare the running release against the deployed one.
- `storage.js` `recordSyncEvent` / `loadSyncEventLog` / `renderSyncEventLog`: a bounded,
  de-duplicated sync event log in local storage (`SYNC_EVENT_LOG_LIMIT`).
- `runTemplateSyncDoctor()`: an on-demand local-versus-remote comparison for one data area, showing
  build, room, device and per-side summaries.
- Measurement discipline in `TASK_018_PERFORMANCE_REPORT.md`: n per metric, median and nearest-rank
  p95, an explicit "small sequential samples, not an SLA" caveat, a separation of reused evidence from
  new local results, and a refusal to claim server-stage latency that was not instrumented.

**Fit for Meal Prep: yes, mostly.**
- Adopt: a read-only, redacted diagnostics view (build id, signed-in yes/no, cache owner fingerprint
  matches yes/no, cache age, cloudReady state, service-worker version and cache names, whether the
  shell came from the cache) behind a URL flag. It lets the owner check a real phone from a screenshot
  without DevTools, which TASK-122 needs for the owner's real-device checks. It must follow
  ChronaSense's redaction rules: no uid, email, token or household content.
- Adopt: the reporting style (n, median, range, caveats). Meal Prep's `tools/perf/profile.mjs` already
  measures; the discipline is to keep claiming only what was measured.
- Adopt carefully: a bounded sync event log. In Meal Prep it must be scoped by account like any cache
  and must never carry household data.
- Does not fit as written: it depends on ES-module `import` and multiple module files. Meal Prep would
  need a plain-script version, in `app.js` or a deferred script.

## What fits, ordered by value for TASK-122

1. Per-account device cache keys with an owner-checked write (P0 contamination fix). Needs a separate
   design for the legacy unsynced/guest copy; ChronaSense does not supply one.
2. A single bind step, with a generation token, that runs before cloud load and makes stale in-flight
   loads and saves inert on account switch.
3. Owner-scoped pending-write records with read-back, only if the feasibility study finds a case the
   existing local-save-plus-reconcile cannot cover.
4. A read-only, redacted diagnostics view for real-device checks.
5. Tombstone and `updatedAt` handling: keep Meal Prep's existing model; copy only the explicit
   stale-stamp idea for singleton settings.

## What does not fit, and why

- Cache-first rendering of the last account's data before auth: not evidenced in ChronaSense and
  withdrawn in D-104; needs its own verified-owner design.
- Forever-quarantine of unscoped keys as the only policy: loses unsynced edits and guest data.
- Command journals and acknowledgement endpoints: new persisted collections or a new backend.
- Whole-collection RTDB transactions: wrong backend and write-limit risk on Spark.
- ES-module repositories and lazy module imports: contradict D-001 and Hard Rule 9.
- Service-worker approach: ChronaSense dropped its shell cache, so there is nothing to copy.

## Open points for the architecture design (not decided here)

- How a legacy unscoped copy is attributed to an account without a union into the wrong one, and what
  happens to guest data (the P0 upgrade path).
- Whether any cache-first view is acceptable, and under which "unconfirmed until cloud read" labelling
  for food-safety data.
- Whether Hard Rule 6 needs a documented exception or can stay unchanged with a per-account cache.

## Verification

Every ChronaSense file and function named above was read in the snapshot while writing this study.
Files: `storage.js`, `sw.js`, `personal-day-boundary-repository.js`, `personal-day-boundary-sync.js`,
`personal-day-boundary-diagnostics.js`, `accounting-hazards/command-journal.js`,
`browser-extension/pending-writes.js`, `task-completion-sync.js`, `cross-store-account-isolation.test.js`,
`TASK_018_PERFORMANCE_REPORT.md`, `index.html` (`APP_BUILD`). Nothing in the snapshot was modified.
