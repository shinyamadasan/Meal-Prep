# TASK-122 architecture design: account-scoped device copies and local-first startup

Task: TASK-122-ARCH (design only, branch `auto/TASK-122-ARCH`). Date: 2026-12-10.
Inputs, both independently reviewed and approved:
- Feasibility study: `planning/TASK-122-FEASIBILITY.md` on `auto/TASK-122-FEAS` (cited as **FEAS §n**).
- ChronaSense study: `planning/TASK-122-CHRONASENSE-STUDY.md` on `auto/TASK-122-CHRONA` (cited as **CHRONA §n**).
- TASK-121 reviews in `REVIEW.md` (rounds 1-5, safe and final candidate), `docs/DECISIONS.md` D-010, D-018,
  D-020, D-032, D-090, D-104, and the `planning/ROADMAP.md` Known Issues.

Code is named by function, key and DOM anchor only (Hard Rule 8). Nothing in this document is implemented.
Implementation is gated on an independent architecture review and the owner's approval (TASK-122).

---

## 0. Decision summary

1. **P0 first, alone.** Make every device copy of the household belong to exactly one owner (`guest` or one
   account), and stop the sign-in merge from pulling a different owner's copy into an account. Ship it and let
   it soak **before** any startup-order change. P0 changes no startup timing.
2. **Local-first startup only after the owner is known.** The account's device copy is painted when Firebase
   auth reports the user (`onAuthStateChanged`), not before. It is **read-only** until that account's cloud
   read settles. There is **no** preview of account data before auth answers: that is the part D-104
   withdrew after five review rounds, and ChronaSense offers no precedent for it (CHRONA §2).
3. **No new persistence machinery.** No Cache Storage pending store, no command journal, no archive or
   primary/backup slot promotion, no household read timeout that changes editability. Offline replay stays
   "full device copy plus the existing transactional merge on the next confirmed read" (CHRONA §3).
4. **Legacy device copy is claimed once, with 0679ca8 semantics.** Until the first auth-confirmed start of
   the new code, the old `mealPrepAppData` key is used exactly as today. At that first confirmed start it is
   given to that owner only, and from then on it is never merged into anyone automatically.
5. **Guest data reaches an account only by an explicit user choice** ("Add this device's signed-out data to
   this account?"), which respects the account's deletions and never imports starter samples.
6. **Hard Rules 5 and 6 stay as they are.** `saveData()` still writes local then cloud; `saveToFirestore()`
   keeps the `AppState.cloudReady` read-before-write guard. The design adds owner and generation checks in
   front of both; it never relaxes either.
7. **Rendering is a separate, data-free track** (Recipes, Kitchen/Fridge, staple tap), measured with
   `tools/perf/profile.mjs`.
8. **This design brings back, in changed form, several items D-104 withdrew.** Per-account slots, a
   read-only edit guard, a device-owner hint that does part of the job of `mealPrepLastAuthUid`, a legacy
   claim, clean-only eviction, guest import (as an explicit offer) and a cross-tab `storage`-event trigger all
   return in some form. Section 14 lists every item on D-104's "Not ported" list, says whether it returns, how
   it differs from the withdrawn version, and which round 1-5 or U-series failure the difference prevents.
   Superseding D-104 for those items needs a **new decision entry approved by the owner before any
   implementation task starts** (O6); this document is the proposal for that entry, not the decision.

What the design can and cannot deliver against the targets is in section 13. In short: it cannot promise
warm < 500 ms for a signed-in user on a phone, nor cold < 2 s on a new device or on slow 4G; it can make a
returning signed-in launch stop waiting for the 1 MB household read.

---

## 1. Current behaviour (main, after the TASK-121 release) and the P0 defect

- One untagged key `STORAGE_KEY = 'mealPrepAppData'` holds the household for whoever uses the device:
  `saveToLocalStorage()` writes it signed in or signed out; `loadFromLocalStorage()` reads it.
- `startFirebaseHousehold()` waits for `onAuthStateChanged`. Signed in: `AppState.cloudReady = false`,
  `loadUserData()`, `setupRealtimeListeners()`. Signed out: `loadFromLocalStorage()` and render.
  The SDK-failure path is `startLocalHousehold()` (local only).
- `loadUserData()` reads the cloud (`loadFromFirestore(true)`), then **unions the whole device copy** into the
  account (`unionByIdLWW` per collection, `mergeWeeklyPlan` fill-empty, `mergePlannedBatches`, prices, stores,
  `reconcileMealConsumptions`, deletions), and saves the superset.
- `signOut()` reloads the same key, so after A signs out the "guest" view is A's copy.
- **P0 defect** (ROADMAP Known Issue, TASK-121 V3): A signs out (or switches with A's save in flight), B signs
  in, and A's recipes, pantry and plan are unioned into B's cloud household. Same for guest data on a shared
  device. Cross-account leakage is both a privacy and a data-integrity failure (north-star goal 2).
- Other unscoped household-bearing keys: `BACKUP_KEY = 'mealPrepBackup'` (Restore Backup could put A's backup
  into B), `WEEK_TEMPLATE_KEY = 'mealPrepWeekTemplate'`, `mealPrepDisplayName`. Device-level keys that carry
  no household content and may stay unscoped: `FIRST_RUN_KEY = 'mealPrepInitialized'` (rules tightened in
  §4.4), `mealPrepFoodAlerts` (notification preference), `mealPrepStartDone`, `mealPrepHelpSeen`,
  `pantryOnboardingDone`.

---

## 2. Design principles (each traceable to a past finding)

| # | Principle | Why (finding / decision) |
|---|---|---|
| P1 | Every household-bearing device record has exactly one owner, stored inside the record and in its key. | P0; CHRONA §1 (`accountLocalKey`, owner-checked write) |
| P2 | Ownership is established only from an auth-confirmed callback, never inferred from a cached hint, except the documented SDK-unavailable fallback (§4.6). | F2, G3, H1, H4, D-104 |
| P3 | One slot per owner. No archive, no promotion, no second copy of an account except the transitional legacy mirror (§8). | G1, C3, H3, round 3 tech-lead direction |
| P4 | Every async continuation (load, save, listener snapshot, photo load, confirmation callback) carries the bind generation it started under and becomes inert when the generation changes. | F3, CHRONA §1 (`_syncGeneration`) |
| P5 | Data shown before the cloud has confirmed it is read-only and labelled as unconfirmed. | R2, F4, food-safety rule |
| P6 | Every cloud reconciliation goes through the same transactional merge as a normal save (`saveToFirestore()` → `runTransaction`), with version advanced only after reconciliation. | R1, F1, G2, round 3 direction |
| P7 | Nothing data-bearing lives in Cache Storage or the service worker. | round 5 should-fix (rollback deleted pending store), CHRONA §5 |
| P8 | Starter samples are seeded only on a brand-new install or a cloud read confirmed empty, and never cross into an account by merge or import. | U2, U3 |
| P9 | Every phase has an upgrade-from-previous-release test and an automated rollback test as entry criteria. | D-104 consequence, final-review should-fix 3 |
| P10 | Prefer refusing an edit with a message over accepting an edit that may be undone. | R2, F4, D-104 "data integrity over speed" |

---

## 3. Cache ownership model

### 3.1 Owners and keys

| Owner | Household key | Written when | Read when |
|---|---|---|---|
| Account `uid` | `mealPrepAppData:u:<uid>` | That uid is the bound owner | Binding that uid (auth-confirmed), or SDK-unavailable fallback when the device-owner hint names it (§4.6) |
| Guest (signed out) | `mealPrepAppData:guest` | Bound owner is guest | Binding guest (auth-confirmed signed out, or SDK-unavailable fallback with hint `guest`) |
| Legacy (pre-TASK-122) | `mealPrepAppData` | Only as the transitional mirror (§8) | Only before the first confirmed bind on this device, and at a roll-forward re-claim (§8.3) |

Each slot value is an envelope: `{ schema: 2, owner: 'u:<uid>' | 'guest', writtenAt, baseline: { version,
signature }, data: <today's household object> }`. `loadOwnerSlot(owner)` rejects an envelope whose `owner`
field differs from the key it was read from (structural check, CHRONA §1 `readEnvelope`), treating it as
absent and reporting the mismatch, never reinterpreting it. `baseline` records the last cloud version and
`householdSignature()` this slot was confirmed against; it is what makes "this slot has unsynced edits"
(`dirty`) decidable without a separate queue.

The same owner suffix applies to `mealPrepBackup`, `mealPrepWeekTemplate` and `mealPrepDisplayName`
(`<key>:u:<uid>` / `<key>:guest`). Restore Backup only offers the bound owner's backup.

### 3.2 Device-owner hint

`mealPrepDeviceOwner` = `'u:<uid>'` or `'guest'`. It is written **only** by `bindOwner()` after an
auth-confirmed callback, and by `signOut()` (set to `guest` before anything else runs). It is not an
authority: it is used only by the SDK-unavailable fallback (§4.6) and the optional guest pre-paint (§5.5).
A `storage` event on it in another tab revokes that tab's binding; it never grants one (§6.3).

This is narrower than TASK-121's `mealPrepLastAuthUid`: it never decides which account's data is shown to an
online user whose SDK is working, and it never decides where a cloud write goes. Cloud writes always use
`AppState.currentUser.uid` from the live auth object, and must also equal the bound owner (§6.2).

### 3.3 Slot budget (quota, H3)

- A household is about 190 KB of JSON (FEAS §2). localStorage is about 5 MB per origin.
- Keep at most the bound owner, the guest slot, the legacy mirror and **two** other account slots.
- Evict an account slot only when it is **clean** (`householdSignature(data) === baseline.signature`, i.e. the
  cloud already holds everything in it), oldest `writtenAt` first. A dirty slot is never evicted.
- If a write still fails with a quota error, `saveToLocalStorage()` returns false and shows the existing
  storage error (no silent loss; `saveData()` already reports `syncStatus = 'local'`).

### 3.4 Failure modes and prevention

| Failure mode | Prevention | Test (proposed) |
|---|---|---|
| A stale callback from account A writes into B's slot | `saveToLocalStorage()` writes only `ownerSlotKey(boundOwner)` and refuses when the caller's generation is stale (§6) | switch A→B with a delayed A load/save; B's slot unchanged |
| Envelope copied/edited into the wrong key | owner field must equal key owner; mismatch = absent + report | corrupt-envelope unit test |
| Slot quota exhaustion loses a save | budget + clean-only eviction + existing error | fill storage, edit; no slot lost, error shown |
| Restore Backup crosses accounts | backup key scoped by owner | A backup, sign in B, Restore offers nothing |

---

## 4. Startup and binding

### 4.1 Single bind step

`bindOwner(owner)` is the only place that changes whose household is in memory (CHRONA §1
`bindAccountLocalState`). In order:
1. `ownerGeneration++`; `beginAuthSession()` (existing F3 binding, generalised).
2. Detach the previous owner's realtime listener (keep the unsubscribe returned by `onSnapshot`) and mark any
   in-flight load or save of the previous generation inert (§6).
3. `AppState.cloudReady = false`; reset `lastCloudHousehold`, pantry/ready baselines, `_idBaseline`.
4. Load the owner's slot into `AppState` (or empty defaults), `patchMissingNutrition(AppState.recipes)`
   (Hard Rule 4), and set `boundOwner`.
5. Write `mealPrepDeviceOwner` (only for auth-confirmed binds).
6. Re-render every household view and close owner-specific modals, so nothing from the previous owner stays in
   the DOM (CHRONA §1 `rebindAccountLocalState`).

`onAuthStateChanged(user)` calls `bindOwner(user ? 'u:' + user.uid : 'guest')` on **every** callback, including
the same uid after another tab's sign-out and sign-in (H4).

### 4.2 Household phases

One explicit `householdPhase` replaces the implicit combination of `householdBooted` and `cloudReady`:

| Phase | Entered | Shown | Device writes | Cloud writes |
|---|---|---|---|---|
| `booting` | page load | shell only | refused ("Still loading your data") — today's `householdBooted` guard | no |
| `guest` | bound to guest | guest slot | yes | no |
| `account-reading` | bound to uid, cloud read pending | P0: nothing new (as today). P1: the uid slot, read-only, labelled (§5) | **refused** with "Checking your account, try again in a moment" (F4) | no (`cloudReady` false) |
| `account-local` | cloud read settled `error` (offline, read failed, SDK broken mid-way) | the uid slot | yes (today's offline behaviour) | no until a later confirmed read (`cloudReady` false; today's 'online' retry and listener path) |
| `account-confirmed` | cloud read `loaded` or `empty`, or a confirmed listener snapshot | merged household | yes | yes (`saveToFirestore()` unchanged) |
| `local-only` | SDK unavailable (`startLocalHousehold()`) | hint owner's slot (§4.6) | yes | no |

**P0 behaviour change (stated explicitly).** On main, `startFirebaseHousehold()` sets `householdBooted` at the
auth callback, so an edit made while `loadUserData()` is still reading is accepted into the shared key and then
merged. Under P0 the same edit is refused with the `account-reading` message. This is deliberate (F4: such an
edit can be erased by the cloud reply), it is a visible change in Release A, and the upgrade spec (T0/T2)
records it as an intended difference from main with its own assertion, not as an identical-behaviour case.

`account-reading` → `account-local` is driven by the read result, as today. A read that never settles leaves the
phase at `account-reading`; under P0 that is today's behaviour, and under P1 it is strictly better than today
(cached data is visible, read-only, with a Retry). No timeout ever makes cached account data writable (D-104
withdrew the household read timeout; P10).

### 4.3 Sign-in merge (P0 change)

`loadUserData()` keeps its structure, its tombstone handling and its transactional save, with one change: the
"local" side of the union is **the bound uid's own slot**, not the shared key. Merging an account with its own
device copy is exactly the merge the stale-save suite (106 tests) already covers; what disappears is the merge
with somebody else's copy. Guest data is no longer unioned in; see §4.5.

### 4.4 First-run seeding (U2, U3)

`ensureStarterRecipes()` and `seedPantryIfEmpty()` run only when (a) the bound owner is guest on a brand-new
install (`isFirstRun()`), or (b) the account's cloud read returned `empty`. They never run on `error`,
`account-reading` or `local-only`. Starter recipes are recognised by their seed ids (`sampleRecipes`) and an
unmodified sample is never imported into an account (§4.5).

### 4.5 Guest data into an account: explicit offer

When an account binds and the guest slot holds household content not already in that account, show once per
(guest-slot `writtenAt`, uid) a confirm dialog (existing `showConfirmDialog`): *"This device has data saved
while signed out: N recipes, M pantry items. Add it to <display name>?"* [Add] [Not now].

- **Not now** (default, and the outcome if the dialog is dismissed): nothing moves. The guest slot stays on the
  device, visible when signed out, and the offer returns after the guest slot changes. Nothing is lost.
- **Add**: runs inside `account-confirmed` only (never before the cloud read), through `saveData()`. Rules:
  recipes, pantry, ready food (`cookedMeals`, `mealConsumptions` via the existing id-plus-content merge), flavors,
  prepared flavors, custom ingredients and hacks, grocery rows. Not the weekly plan, planned batches, prep
  session, cook history or recent recipes (week-specific; H5 showed fill-empty merges restore cleared slots).
  An item whose id carries an account tombstone is skipped and counted in the result message (H5r).
  Unmodified starter samples are skipped (U3). Import never overrides a newer account record (`unionByIdLWW`).
- The guest slot is left in place after Add (the user may still want it signed out); the offer is not shown
  again for that guest-slot version.

This is a small, user-visible safety prompt. Copy and placement are an owner decision (O1) under D-090.

### 4.6 SDK unavailable (R4, C2, G4, U2)

- **SDK throws or fails to load** (`startFirebaseHousehold()` catch → `startLocalHousehold()`): bind
  `local-only` to the hint owner's slot. Before the first confirmed bind on this device (no hint yet), use the
  legacy key exactly as 0679ca8 does ("legacy mode", §8.1). Edits are saved to that slot only; they reach the
  cloud only after a later auth-confirmed bind of the same uid, through §4.3.
- **SDK stalls** (no auth callback at all): today the shell stays at "still loading". Keep refusing writes. After
  10 s without a callback, show the hint owner's slot **read-only**, labelled "Couldn't confirm sign-in — showing
  this device's copy (read-only)". Read-only means no data risk; this closes the G4 "valid saved copy hidden"
  half without making unconfirmed data writable. It does not depend on the startup order, so it ships in
  **Release A** with the legacy-mode work (T2), not with T7.
- Failure mode accepted: on a shared device whose hint still names A (A never signed out), a stalled or blocked SDK
  shows A's device copy. That is today's behaviour too (the shared key holds A's copy); edits stay in A's slot.

---

## 5. Account-scoped local-first startup (P1, after P0 has soaked)

### 5.1 What changes

In `account-reading`, paint the bound uid's slot immediately after `bindOwner()` instead of waiting for
`loadUserData()`. The cloud read, merge and listener run behind it exactly as in P0. When the read settles:
`loaded`/`empty` → `account-confirmed` (re-render with the merged household; preserve focus and inputs, R6/F8);
`error` → `account-local`.

No account data is shown before auth answers. The feasibility study's offline signed-in run (187 ms desktop,
888 ms phone at 4x; FEAS §3) is the lower bound for the local render itself; the auth callback is added in front.

### 5.2 Edits during `account-reading` (R2, F4)

Refused with the message in §4.2. Buttons stay visible; the refusal is per action, like today's
`householdBooted` guard, so no new disabled-state UI is needed. Reasoning: TASK-121 R2 and F4 showed that an
edit accepted before the read and then reconciled against it can be undone; refusing it costs a short wait and
loses nothing. Feasibility shows the read window is about 0.35 s on desktop and 1.3 s on a 9 Mbps phone
(FEAS §5 items 1-2); on slow 4G it is about 5 s, and the label says so.

### 5.3 Food-safety freshness while cached

Food-safety verdicts are computed per render from the lot dates and today's date (TASK-121 P3 freshness clock,
`refreshFreshnessFromClock`), so the **rules** are never stale. The **data** may be: another device or a chat
(MCP) write may have thawed, eaten or discarded a lot since this copy was written. Rules while the household is
not `account-confirmed`:

- A banner on every household tab: "Showing this device's copy from <time>. Checking your account…" It must
  stay visible at 360 px wide and at 200% text (R5). Offline/`account-local`: "Offline — showing this device's
  copy from <time>. Changes save on this device."
- Food-safety summaries and the Needs Attention view carry "as of <time>" from `slot.writtenAt`.
- `maybeNotifyAttention()` is deferred until `account-confirmed` (no notification from unconfirmed data), and
  in `account-local` only fires for items already expired or unsafe by the device copy (warning in the safe
  direction).
- If the copy is older than the current local day or older than 24 h, the banner says "may be out of date".
- On the transition to `account-confirmed`, every food-safety view is re-rendered from committed state (F5).

### 5.4 Photos (F6, G7)

Reaching `account-confirmed` never waits for `loadPhotoDocsIntoCache()`; photos load after and only fill
images. A recipe's inline photo from a device copy never replaces a photo document from
`users/{uid}/photos/{recipeId}` (G7).

### 5.5 Optional: guest pre-paint (owner decision O2)

The signed-out warm gap (724 ms online vs 209 ms offline, FEAS §6) is SDK and auth start-up. If
`mealPrepDeviceOwner` is `guest`, the guest slot could be painted read-only before the auth callback and replaced
if auth then reports a user. Guest data never flows into an account automatically (§4.5), and writes stay refused
until the callback, so the risk is a brief display of guest data to someone whose session is actually signed in.
Recommended only after P1 has shipped, and only if the owner wants the signed-out warm target.

### 5.6 Rejected: account pre-paint before auth

Painting `u:<uid>` from the hint before `onAuthStateChanged` would reach the desktop warm target (offline proxy
187 ms) but is the D-104 area: an unverified owner, a hint that must be revoked correctly across tabs and
sign-outs (F2, G3, H4), and five rounds of findings. Not proposed. If the owner wants it later, it needs its own
decision record and must first show that P0 and P1 have been free of ownership findings in production use.

---

## 6. Account switching and saves in flight

### 6.1 Today

`saveToFirestore()` captures `savingUserId` and the document reference before its first await, so the
transaction writes A's captured payload into A's document even after a switch. `inFlightHouseholdSaves` is keyed
by uid. `loadUserData()` checks `loadingUserId`; the listener checks `listeningUserId`; confirmations use
`bindHouseholdSession()` (F3). The gaps: the commit continuation can still touch live `AppState` and the shared
local key after a switch; the old listener stays attached (inert but still reading); and the `online` handler calls
`setupRealtimeListeners()` again without detaching the earlier listener.

### 6.2 Design

- Every async path captures `{ generation, owner }` at start: `loadUserData()`, `loadFromFirestore()`,
  `saveToFirestore()` (including its transaction body's replay of late local edits), `receiveHouseholdSnapshot`,
  `loadPhotoDocsIntoCache()`, import (§4.5), Restore Backup, Clear All Data, and every
  `bindHouseholdSession()` caller. After each await, a stale generation returns without touching `AppState`,
  local storage or the DOM.
- The transaction body builds its write only from the payload captured at start plus the remote document it read
  — never from live `AppState` after a generation change. So B's edits cannot be replayed into A's document.
- `saveToFirestore()` refuses unless `AppState.currentUser.uid` equals the bound owner's uid (belt and braces on
  Hard Rule 6; `cloudReady` stays the primary guard).
- A's device slot already holds A's latest local state (written synchronously by `saveData()` before the cloud
  call), so dropping A's late continuation loses nothing; A's next bind reconciles it with the cloud.
- `bindOwner()` calls the stored `onSnapshot` unsubscribe for the previous owner.

### 6.3 Cross-tab (G3, H4)

Firebase auth persistence already propagates sign-in and sign-out across tabs to `onAuthStateChanged`, which
rebinds (§4.1). In addition, a `storage` event that changes `mealPrepDeviceOwner` to a different owner **revokes**
that tab's binding (phase back to `booting`, household views cleared, writes refused), which covers a tab whose
SDK is offline or blocked. A tab bound to A whose hint changes to B or guest stops showing and writing A's data
immediately. The event never binds the new owner itself: the tab binds from its own auth callback, or, if its SDK
is unavailable, through the §4.6 fallback.

### 6.4 Two tabs on one owner (H2)

`saveToLocalStorage()` already re-reads the device copy and merges pantry and ready food against a baseline
(`reconcilePantryCache()`), because another tab may have saved. The other collections are overwritten whole. The
first test task (T0) reproduces H2 on main; if it reproduces, the slot write is generalised to a
read-merge-write for the id collections against the slot's `baseline` using `replayHouseholdEdit()`, and a
`storage` event on the own slot refreshes the other tab's memory. If it does not reproduce on main, H2 stays a
candidate-only finding and is recorded as such.

---

## 7. Cloud reconciliation and offline replay

### 7.1 Offline writes and replay

No separate queue (CHRONA §3: command journals and acknowledgement endpoints need new collections or a backend).
The device slot is a full household snapshot plus `baseline`. Replay is: next confirmed read of the same owner
(`loadUserData()` on bind, the 'online' handler, or the listener) → merge → one transactional write via
`saveData()`. This is today's mechanism; the design only guarantees that the device copy being replayed belongs
to the account it is replayed into. Idempotency comes from id-keyed collections, `updatedAt` last-write-wins
(D-020), tombstones (D-018) and the id-plus-content merge of meal consumption facts.

### 7.2 Stale saves versus newer MCP (chat) changes

Chat writes go through the Worker's `requestWriteTool()` → one `documents:commit` against the user document
(docs/ARCHITECTURE.md, chat write requests). The app's save runs in `runTransaction`, so it always re-reads the
current document; the question is only how it merges. Current status:
- Pantry and ready food: three-way merge against the device's read baseline (`mergePantryCopies`,
  `mergeReadyCopies`), with the TASK-121 R1/F1/G5/H6 fixes.
- Other id collections in the conflict path: `mergeCloudConflict()` uses `unionById` with the **local copy
  winning** on the same id. ROADMAP Known Issue: an app save can overwrite a newer chat change to a pantry item
  this way. That is the "stale save beats a newer MCP change" case.

Design: every id collection in `mergeCloudConflict()` uses the same rule as the sign-in merge — three-way against
the device's baseline where one exists (`replayHouseholdEdit()`), otherwise `unionByIdLWW` on `updatedAt`. The
Worker's write paths must stamp `updatedAt` on every record they change; the implementation task verifies this
for each of the 20 V2.1 tools and adds the stamp where missing (bridge tests must stay green). This is a
red-zone sync change and was blocked by the D-090 freeze; including it needs owner confirmation (O3).

### 7.3 Tombstones

Deletion is a timestamped record (D-018) and beats an older item (D-020). A stale device copy cannot resurrect a
deleted item, because the cloud tombstone is newer than the copy's item. The design adds two guarantees: the
guest import never overrides an account tombstone (§4.5, H5r), and the legacy claim (§8) uses the unchanged
sign-in merge, so its tombstone handling is the tested one. `purgeOldTombstones()` is unchanged.

### 7.4 Weekly plan (G2, H5)

`mergeWeeklyPlan()` fills empty slots only, so it cannot tell "cleared on another device" from "never set": a
stale device copy refills a cleared slot. With the slot `baseline`, the plan can be merged three-way per slot
(changed only remotely → remote, including a clear). Proposed as its own task (T6b); until then the behaviour is
main's (pre-existing), and the guest import excludes the plan so P0 cannot make it worse.

### 7.5 Hanging saves (TASK-121 should-fix 4)

Today a transaction that never settles keeps its `inFlightHouseholdSaves` entry, so `receiveHouseholdSnapshot`
parks every later snapshot for that account for the rest of the session.

Design: each in-flight entry has a 30 s deadline. Past it, the attempt is **abandoned**: the entry is removed,
the newest parked snapshot is delivered through the normal path, and the sync indicator shows `local` (pending
retry through the existing autosave/'online' paths). An abandoned attempt's continuation, if it ever resolves,
never touches `AppState`, local storage or `dataVersion` (it is treated like a stale generation). If it did
commit, that commit is an ordinary versioned document the listener delivers, and the normal version-advanced path
merges it (R1/F1 rule: version advances only after reconciliation). A retry after an abandoned attempt that did
commit is safe because every merged collection is idempotent (§7.1).

---

## 8. Migration of existing device copies

### 8.1 Legacy mode (before the first confirmed bind)

From first launch of the new code until the first `onAuthStateChanged` callback, and in `local-only` with no hint,
the app uses the legacy key exactly as main does. That keeps the TASK-121 upgrade cases identical: an offline
edit saved on the old build is visible and editable (U1); a blocked or throwing SDK shows the saved copy, not
samples or an empty household (U2, R4); guest households are shown (U4, U6).

### 8.2 The one-time claim (at the first confirmed bind)

| First confirmed callback | Claim | Why it is safe |
|---|---|---|
| A user X (the session persisted across the upgrade) | Legacy content → `mealPrepAppData:u:X`, then `loadUserData()` merges it with X's cloud exactly as main would | Under main, this device's copy was already unioned into X at X's sign-in, and any later writes by X's session went into the same key. Claiming it to X is equivalent to what main does for X; if the copy is a subset of X's cloud, the claim is a no-op. U1's unsynced edit reaches X's cloud as before. |
| Signed out | Legacy content → `mealPrepAppData:guest` | It is what the signed-out user sees today (U6). It now reaches an account only via the explicit offer (§4.5), which closes H1. |

"Persisted" is checked strictly: the legacy content is claimed to uid X only when X is the **first** auth
callback of this page load (the session survived the reload). If the first callback of the page load is null
and someone then signs in interactively, the legacy content has already gone to the guest slot at that null
callback, and reaches the new account only through the explicit offer (§4.5). The same rule applies to every
re-claim (§8.3). Otherwise, in a roll-forward where A signed out under the old build and B then signs in under
the new one, A's leftovers would be unioned into B.

Then write `mealPrepLegacyClaim = { owner, at, legacySavedAt }`. After the claim, the new code never reads the
legacy key for display or merge. Starter samples in the legacy copy are carried as data, never re-seeded (§4.4).

Residual risk (stated, not hidden): if the copy on a device whose session persisted for X actually contains
another account's leftovers, main has already merged them into X; the design does not make that worse and does
not undo it.

### 8.3 Legacy mirror and roll-forward re-claim (transition releases only)

So that a rollback finds current data where the previous release looks for it, the new code also writes the bound
owner's household to `mealPrepAppData` (the mirror) on every local save, for as long as the transition lasts.
It records `mealPrepLegacyMirrorAt` with each mirror write.

**Unclaimed old-build write.** If `mealPrepAppData.lastSaved` is newer than `mealPrepLegacyMirrorAt`, an old
build (rolled-back release, or an old tab still open after the deploy) wrote the legacy key after the last mirror
write. That content is unclaimed. It is detected in two places:
- at startup, before legacy mode or the slot is read; it is re-claimed at the next confirmed bind by the §8.2
  owner rule (first auth callback of the page load is uid X → X's slot; null → guest slot);
- **before every mirror write.** The mirror write first reads `mealPrepAppData.lastSaved` and compares it with
  `mealPrepLegacyMirrorAt`. If an unclaimed write is present, it is re-claimed into the bound owner's slot (only
  if that owner is the one the §8.2 rule would choose for this page load; otherwise it is parked in the guest
  slot by the same merge), and only then is the legacy key overwritten. Without this check, a new tab's mirror
  write after an old tab's offline edit would set `mealPrepLegacyMirrorAt` newer than the old write and the edit
  would be silently discarded.

**A re-claim into an existing non-empty slot is a merge, never a replace.** The old build's copy does not
contain edits the new code made only in the scoped slot (for example an offline edit in `u:<uid>` that has not
reached the cloud). Replacing the slot with the legacy content would erase them. The re-claim therefore merges
the legacy content into the slot with the sign-in merge rules: `unionByIdLWW` per id collection with tombstones
(D-018/D-020; a tombstone on either side beats an older item), pantry and ready food three-way against the slot's
`baseline` (`mergePantryCopies`, `mergeReadyCopies`, id-plus-content merge of `mealConsumptions`), and the weekly
plan, planned batches and prep session **not overwritten** from the legacy side (the slot's values stand; a
legacy plan entry only fills a slot that is empty in both the slot and its baseline). The merged slot keeps its
`baseline` and is `dirty` if anything changed, so the next confirmed read reconciles it with the cloud through
the normal transactional save. A first claim into an empty or absent slot (§8.2) is the same merge with nothing
on the slot side.

After a successful re-claim, `mealPrepLegacyMirrorAt` is set to the legacy `lastSaved` it absorbed, so the same
content is not re-claimed twice (re-claiming twice would be harmless because the merge is idempotent, but it
would make `dirty` noisy). This matches what the old build itself would do with that data.

The mirror costs one extra copy (about 190 KB) and is removed by a later task (T14) once the owner accepts that
rollback past P0 is no longer needed.

### 8.4 Failure modes

| Failure mode | Prevention | Test |
|---|---|---|
| Offline edit on old build lost at first new launch (U1) | legacy mode; claim to persisted user; same sign-in merge | upgrade spec: offline-edit case reaches cloud |
| Guest household empty after upgrade (U6, U4) | legacy → guest slot | upgrade spec: guest case shows same data |
| Failed read or blocked SDK shows empty/samples (U2) | legacy mode before claim; no seeding on `error`/`local-only` | upgrade spec: blocked, throwing, auth-offline |
| Samples reach account past deletions (U3) | seeding rules §4.4; import skips samples; tombstones | upgrade spec U3 variant |
| Legacy copy reaches a different account (H1) | only claimed to a persisted session; otherwise guest + explicit offer | A signed out at upgrade, B signs in: B's cloud unchanged |
| Duplicate legacy copy and warning every launch (U5) | single mirror by design, no warning; claim marker | relaunch 3x: no repeated message, one mirror |
| Old tab writes legacy key after deploy | re-claim rule §8.3 | old-build tab edits, new tab reload: edit present in the right slot |
| Old-build tab or rolled-back build writes `mealPrepAppData` without the new code's unsynced offline slot edits; a replace-style re-claim would erase them from `u:<uid>` | re-claim is a merge (`unionByIdLWW` with tombstones, pantry/ready three-way against the slot `baseline`, weekly plan not overwritten), never a replace (§8.3) | offline: new tab edits recipe R1 in `u:X`; old-build tab (or rollback then roll-forward) edits recipe R2 and writes the legacy key; reload new build: both R1 and R2 present in `u:X`, a plan slot cleared in `u:X` stays cleared, a tombstone in `u:X` is not resurrected; reconnect: both reach the cloud |
| New tab's mirror write overwrites an old tab's unclaimed edit (mirrorAt set newer, edit discarded) | every mirror write first checks `mealPrepAppData.lastSaved` > `mealPrepLegacyMirrorAt` and re-claims before overwriting (§8.3) | old-build tab and new tab open; old tab makes an offline edit; new tab then saves (mirror write); reload: old tab's edit present in the bound slot and in the mirror |
| Re-claim to the wrong account after an interactive sign-in | claim and re-claim only to the uid of the page load's first auth callback; otherwise guest slot + offer (§8.2) | old build: A signs out; new build: B signs in interactively; B's slot and cloud contain nothing of A's |
| Mirror write fails on quota | mirror is best-effort and written after the slot; a mirror failure never fails the slot save | quota test |

---

## 9. Service worker interaction and rollback

- `sw.js` caches only the verified shell (`SHELL_MANIFEST`, per-asset hashes; navigation answered only for the
  scope root and `index.html`). Household data never enters Cache Storage (P7), so a storage-layout change does
  not touch the worker, and a worker rollback cannot delete data.
- Warm P1 launch: shell from the worker cache → `app.js` boot → SDK (cross-origin, HTTP cache only) → auth callback
  → paint from slot. The worker does not change ownership logic.
- New-version activation (`skipWaiting`, `clients.claim`) leaves already-open pages running the old `app.js`.
  During the first P0 release such a tab keeps writing the legacy key; §8.3 re-claims it. The re-claim
  **merges** into the owner's slot and never replaces it, because the old tab's copy lacks any edit the new code
  made only in the scoped slot; and a new tab's mirror write re-claims an unclaimed old-tab write before it
  overwrites the legacy key, so the old tab's edit is not discarded either (§8.3, §8.4). The same two rules cover
  a rollback followed by a roll-forward. The window is bounded by the life of tabs opened before the deploy.
- Shell rollback: reverting `main` redeploys the previous shell; the next launch installs it with its own cache
  (verified for TASK-121 against `0679ca8`). Data rollback: the previous release reads `mealPrepAppData`, which the
  mirror keeps current for the bound owner; scoped keys are ignored by it and kept for roll-forward.
- Tests to add (TASK-122 "also" items): the service-worker scope test extended to a project subpath, query strings
  and offline; an automated rollback test that boots the candidate, makes guest and account edits, serves the
  previous release, and asserts the previous release shows the same household and writes nothing unexpected; then
  makes an offline edit under the previous release while the candidate's slot holds a different unsynced offline
  edit, rolls forward, and asserts both edits are present (merge, not replace) and that a candidate mirror write
  made after the old-build edit did not discard it (§8.3, §8.4).

---

## 10. Recipes and Kitchen rendering (P2, data-free track)

Measured on the emulated phone (FEAS §4-5): Recipes tab 517 ms (max 884), Fridge 240 ms, Grocery 101 ms, staple
tap 210 ms, recipe search max 525 ms. Hotspots: `renderPantryContent`, `renderRecipeList`, DOM
`cloneNode`/`replaceChildren`, `pantrySyncCopy`/`canonicalSyncJSON` on interaction, `exactIngredientEntry` (`shared/foodSafety.js`) and
food-safety matching. Desktop already meets every navigation target.

Design, plain global functions only (D-001, Hard Rule 9):
1. **Recipes list**: keep one card element per recipe id with a render signature (id, `updatedAt`, favourite, photo
   present, serving size). Re-render only cards whose signature changed; search toggles `hidden` on existing cards
   instead of rebuilding the list. First render paints the first screenful synchronously and the rest in
   `requestAnimationFrame` batches. Recipe id handlers stay quoted (Hard Rule 3).
2. **Kitchen/Fridge and staple tap**: same keyed-row approach in `renderPantryContent`; a staple tap updates its
   row and the affected summary, not the whole tab.
3. **Food-safety verdict memo** keyed by (lot render signature, local day from `todayISO()`, resolved time zone),
   cleared by the freshness clock at day rollover. The key includes the day, so a memoised verdict cannot outlive
   the day it was computed for; parity tests compare memoised and fresh verdicts for every fixture lot.
4. **No sync copies on the interaction path**: `pantrySyncCopy`/`canonicalSyncJSON` run at save time only. This
   item touches the save path and is therefore red zone; it is split from 1-3 (T12b).

Failure modes: a stale card after an edit (prevented by signature including `updatedAt`; test edits every
recipe field and checks the card); a stale safety badge (memo key includes day and zone; test across midnight and a
zone change, G6); a lost search query or focus (R6/F8 tests kept).

---

## 11. Diagnostics for real-device checks (CHRONA §6)

A read-only `?diag=1` view: build id, shell cache name, whether the shell came from the worker cache, household
phase, signed in yes/no, bound-owner fingerprint (short hash, never the uid) and whether it equals the hint,
slot count and sizes, slot age, dirty yes/no, cloudReady, in-flight save age. No uid, email, token or household
content. It lets the owner report a phone's state with a screenshot. Writes nothing.

---

## 12. Hard rules and constraints check

| Constraint | How the design respects it |
|---|---|
| D-001 / Hard Rule 9 | All changes are global functions in `app.js`; no framework, build step or module system |
| Firebase Spark, no new backend | No new collection, function or paid service; startup read count unchanged (3); import is one normal transactional write |
| Hard Rule 4 | `patchMissingNutrition()` runs in `bindOwner()` after every slot load |
| Hard Rule 5 | `saveData()` remains the only persistence entry; it writes the owner slot (and the transitional mirror) then the cloud |
| Hard Rule 6 / D-010 | `cloudReady` reset on every bind; set only by a settled read or confirmed snapshot of that owner; plus an owner check in `saveToFirestore()` |
| Hard Rule 7 | Banner styling uses existing tokens; no second `:root` |
| Hard Rule 3 | Keyed card rendering keeps quoted string ids |
| Food-safety truth | §5.3; rules unchanged, only labelling and deferral of notifications |
| D-032 | Every storage/sync/boot task is red zone → `approved` (held); render tasks 1-3 may be `done` |
| D-090 | Feature scope frozen: §4.5 prompt (O1) and §7.2 MCP merge change (O3) need owner confirmation |

---

## 13. Targets: what this design can meet, and when

Measured numbers are FEAS §3, §4 and §6 (synthetic fixture, modelled network, CPU throttle as the phone; real
devices may differ). "Expected" values are estimates from the measured components and must be measured by the
prototype task before anything is promised.

| Target and condition | Measured today | After P0 | After P1 (paint at auth callback) | Verdict |
|---|---|---|---|---|
| Warm < 500 ms, desktop, signed in | 969 ms | unchanged | SDK ready ~231 ms + auth restore + local render (offline run 187 ms). With the 500 ms modelled auth, ~750-800 ms (derived from FEAS §5 item 1's single decomposition run, auth restored at 734 ms, not from the §3 matrix): **miss**. Meets only if real auth restore is about 150 ms or less | **Conditional**: measure with `--auth-ms 0/150/500` and on the owner's desktop |
| Warm < 500 ms, desktop, signed out | 724 ms (offline 209) | unchanged | unchanged; optional guest pre-paint (O2) approaches the 209 ms offline figure | **Only with O2** |
| Warm < 500 ms, phone, any | 1725-7436 ms; offline floor 888 ms | unchanged | expected ~1.5-2 s at 9 Mbps (auth ~1.2 s + render) | **Not achievable** by this design; the 888 ms offline floor needs boot-CPU work first (FEAS §6) |
| Cold < 2 s, desktop | 833 / 1058 ms | met | met | **Met** (keep a regression test) |
| Cold < 2 s, phone 9 Mbps, signed out | 1548 first visit; 1973 returning | unchanged | unchanged | First visit met; returning **borderline** (render track may help) |
| Cold < 2 s, phone 9 Mbps, signed in, returning device | 2698 ms | unchanged | the 1 MB read leaves the critical path; expected below 2 s, unmeasured | **Conditional** on prototype measurement |
| Cold < 2 s, phone, signed in, new device | 3126 ms | — | no local copy exists | **Not achievable** |
| Any startup target on slow 4G | 3.6-10.6 s | — | returning signed-in devices improve most (the ~5 s document transfer moves off the critical path) but the shell and SDK still cost seconds | **Not achievable**; improvement only |
| Navigation < 100 ms, desktop | 19-79 ms median | met | met | **Met** |
| Navigation < 100 ms, phone | Recipes 517, Fridge 240, Grocery 101, staple 210 | — | — | **Render track (§10)**; median plausible, worst case unproven |
| Recipe search < 100 ms, phone | 64 median, 525 max | — | — | Median met; worst case via §10 item 1 |
| Zero unnecessary idle saves | 0 writes / 65 s | must stay 0 | must stay 0 | **Met**; add idle-after-edit and idle-after-reconnect tests |

---

## 14. TASK-121 finding map

"Shipped" means the fix is on main (D-104 "Kept") and this design must not regress it (its tests stay in every
gate). REVIEW.md round 5 lists no U4; U4 is the reviewer repro spec recorded with U5 and U6 in `TEST_REPORT.md`
(guest household shown) and is treated with them.

| ID | Finding (short) | Status in this design |
|---|---|---|
| R1 | Transaction-merged remote recipe not applied; erased by next save | Shipped; P6 keeps the rule; stale-save suite in every gate |
| R2 | Edit on cached copy before cloud read undone | Addressed: `account-reading` is read-only (§4.2, §5.2) |
| R3 / C1 | Mixed old/new shell; no forced generation bump | Shipped (manifest); unchanged by design (§9) |
| R4 / C2 | Offline, SDK unavailable shows guest/empty | Addressed: legacy mode and hint-owner fallback (§4.6, §8.1) |
| R5 | "Saved copy" label hidden at 360 px | Addressed: banner requirement at 360 px and 200% text (§5.3); rendered UI QA |
| R6 | Background refresh clears Cook search | Shipped; §5.1 preserves inputs on the confirm re-render |
| C3 | Archived per-uid copy never removed (quota) | Addressed: no archives; slot budget (§3.3); mirror removed by T14 |
| F1 | Version advanced before reconciliation | Shipped; §7.5 keeps it for abandoned saves |
| F2 | Offline fallback reopens signed-out account's cache | Addressed: hint set to guest by `signOut()` and every null callback; hint only used without a working SDK (§3.2, §4.6) |
| F3 | Confirmation from A applied to B | Shipped; generalised to all async paths (§6.2) |
| F4 | Edit during initial read erased | Addressed: refused in `account-reading` (§4.2) |
| F5 | Stale food-safety after early echo | Shipped; re-render on confirm (§5.3) |
| F6 | Stalled photo read keeps household read-only | Addressed: confirmation never waits for photos (§5.4) |
| F7 | Listener without `includeMetadataChanges` | Addressed by not depending on metadata-only confirmation: confirmation comes from the read result or a server snapshot; test "read fails, listener later confirms" (T3) |
| F8 | Background refresh drops Cook focus | Shipped; kept (§5.1, §10) |
| G1 | Archive promoted over guest slot; guest recipe lost | Addressed: no promotion; guest slot independent (§3, P3) |
| G2 | Recovery uses fill-only plan merge; restores a clear | Pre-existing on main; three-way plan merge proposed (§7.4, T6b); import excludes the plan |
| G3 | Sign-out in one tab leaves A writable in an offline tab | Addressed: rebind on every auth callback; hint `storage` event revokes (§6.3) |
| G4 | SDK loads then throws; SDK blocked while online hides saved copy | Addressed: throw → `local-only` on hint slot; stall → read-only copy after 10 s (§4.6) |
| G5 | Same-version snapshot leaves stale pantry baseline | Shipped |
| G6 | Formatters keep launch time zone | Shipped; §10 memo keyed by zone |
| G7 | Legacy inline photo overwrites confirmed replacement | Addressed: photo docs win; legacy not re-read after claim (§5.4, §8.2) |
| H1 | Untagged legacy treated as guest reaches another account | Addressed: claim only to a persisted session; otherwise guest + explicit offer (§8.2, §4.5) |
| H2 | Two offline tabs: acknowledged edit lost | T0 reproduces on main first; then slot read-merge-write (§6.4) |
| H3 | Per-account copies exceed quota | Addressed: slot budget, clean-only eviction (§3.3) |
| H4 | Signing back in after another tab signed out stays guest | Addressed: bind on every auth callback (§4.1) |
| H5 | Guest edit restores a cleared planner slot | Addressed: no automatic guest union; import excludes the plan (§4.5) |
| H5r | Deleted recipe returns after a guest edit | Addressed: import never overrides an account tombstone (§4.5, §7.3) |
| H6 / H6b | Pantry conflict hides or mislabels expired lots | Shipped (H6b intended difference kept) |
| U1 | Offline edit lost at first launch after upgrade | Addressed: legacy mode + claim to persisted session (§8) |
| U2 | Failed read / blocked SDK shows empty or samples | Addressed: legacy mode; no seeding on `error`/`local-only` (§4.4, §8.1) |
| U3 | Samples reach account past deletions | Addressed: §4.4 seeding rule; import skips samples |
| U4 | Reviewer repro: guest household shown after upgrade | Addressed with U6 (§8.2) |
| U5 | Legacy duplicate and warning every launch | Addressed: single documented mirror, claim marker, no warning loop (§8.3) |
| U6 | Guest households empty after upgrade | Addressed: legacy → guest slot (§8.2) |
| T1 | Assertion removed without a TEST_REPORT note | Process: every task's TEST_REPORT lists changed and removed assertions |
| Round-5 should-fix | Rollback deleted the pending Cache Storage store | Addressed: no data in Cache Storage (P7) |
| Final should-fix 2 | Worker scope test: subpath, query, offline | Task T9 |
| Final should-fix 3 | Automated rollback test | Task T9 (§9) |
| Final should-fix 4a | Never-settling save holds realtime updates | Addressed: §7.5 deadline and abandonment (T4) |
| Final should-fix 4b | Bridge name caches live per Worker instance vs TASK-120 per-request rule | **Out of this design's data scope**: the caches hold pure ingredient-name normalisation (no household data, bounded, frozen). Proposed: a decision record amending TASK-120's rule for pure, data-free memoisation, or clearing them per request in the Worker entry (T15). Owner/tech-lead choice |

### 14.1 D-104 conditions and the withdrawn items

D-104's conditions for any future local-first startup: (1) "its own task and decision" — this design is the
task; the decision is a **new decision entry superseding D-104 for the reintroduced items below, approved by the
owner before T1 starts** (O6). Writing a D-entry at implementation time is not enough. (2) "an
upgrade-from-previous-release test as an entry criterion" — P9, every phase (T0, T2, T9).

The design does **not** keep all of D-104's withdrawn machinery out. Every entry on D-104's "Not ported from
`perf/task-121`" list:

| D-104 withdrawn item | Returns? | How this design differs from the withdrawn version | Failure the difference prevents |
|---|---|---|---|
| Per-uid cache slots | **Yes** (`mealPrepAppData:u:<uid>`, `:guest`) | One slot per owner; no archive, no primary/backup promotion (P3). Owner stored in the envelope and key, checked structurally on read (§3.1). Written only for the bound owner under the current generation (§6.2). Never read for an account before that account's auth callback (no pre-auth preview, §5.6). | G1 (archive promoted over the guest slot), C3 (archived copy never removed), F3-style stale writes into the wrong slot |
| Uid-tagged saved-copy preview | **No** (pre-auth preview rejected, §5.6) | P1 paints only after `onAuthStateChanged` names the uid. | F2, G3, H4 (an unverified or revoked owner's data shown) |
| Its read-only edit guard | **Yes, changed** (`account-reading` refusal, §4.2/§5.2; stalled-SDK read-only view, §4.6) | Refusal per action with a message, on a phase entered only after auth confirms. It also applies under P0. No timeout ever lifts it (§4.2); confirmation never waits for photos (§5.4) and does not depend on a metadata-only snapshot (row below). The stalled-SDK view is read-only and never becomes writable. | R2, F4 (edit on cached copy undone), F6 (photo stall keeps read-only), F7 (metadata-only confirmation never arrives) |
| `mealPrepLastAuthUid` | **Partly** — `mealPrepDeviceOwner` does part of its job | Set to `guest` by `signOut()` and by every null callback before anything else (F2). Used only when the SDK is unavailable (`local-only`, stalled-SDK read-only view) and by optional O2 guest pre-paint. Never chooses the data shown to an online user with a working SDK, never routes a cloud write (cloud writes use the live `AppState.currentUser.uid` and must equal the bound owner, §6.2). | F2 (offline fallback reopens a signed-out account), H4 (stale identity after another tab's sign-in), cross-account cloud writes |
| Legacy migration and `mealPrepUnverifiedLegacyData` | **Yes, changed** (legacy mode, one-time claim, mirror, re-claim; §8) | No quarantine key. The legacy key is used exactly as `0679ca8` until the first auth callback (legacy mode), so the upgrade cases behave as on main. Claim to a uid only when it is the page load's first auth callback; otherwise guest slot + explicit offer. Claim and re-claim are merges, never replaces; mirror writes re-claim any unclaimed old-build write first. One mirror, no repeated warning. | U1 (offline edit lost at first launch), U2 (empty/samples on failed read or blocked SDK), U4/U6 (guest household empty), U5 (duplicate and warning loop), H1 (legacy copy reaching another account), loss of unsynced slot edits or old-tab edits at re-claim (rework round 1) |
| Cache Storage pending store | **No** (P7) | Nothing data-bearing in Cache Storage or the worker; offline replay is the full device copy plus the existing transactional merge (§7.1). | Round-5 should-fix: rollback deleted the pending store |
| Quota eviction of account copies | **Yes, changed** (§3.3) | Fixed budget (bound owner, guest, mirror, two other accounts). Only a **clean** slot (`householdSignature(data) === baseline.signature`, i.e. the cloud holds all of it) is evicted; a dirty slot never is, and the guest slot and bound slot never are. A remaining quota error fails the save visibly. No archives exist to accumulate. | H3 (copies exceed quota and fail the save), C3, loss of an unsynced copy by eviction |
| Guest-import changes (H5/H5r) | **Yes, changed** (explicit offer, §4.5) | No automatic guest union at sign-in at all. Import only on the user's Add, only in `account-confirmed`, through `saveData()`. Excludes weekly plan, planned batches, prep session, cook history. Skips items with an account tombstone and unmodified samples; never overrides a newer account record. | H5 (cleared plan slot restored), H5r (deleted recipe returns), U3 (samples past deletions), H1 |
| Household read timeout | **No** (§4.2) | No timer makes cached account data writable. The two timers in the design do other things: the 10 s stalled-SDK view is read-only (§4.6), and the 30 s hanging-save deadline only stops parking snapshots and never applies the abandoned attempt (§7.5). | R2/F4 (edits accepted on unconfirmed data then undone) |
| Cross-tab revocation through the `storage` event | **Yes, changed** (§6.3) | Secondary trigger only; the primary is `bindOwner()` on every auth callback, including the same uid (H4). A `storage` event changing `mealPrepDeviceOwner` away from the tab's owner **revokes** (back to `booting`: DOM cleared, writes refused); the tab binds the new owner only from its own auth callback, or via §4.6 if its SDK is unavailable. The event never grants an owner. | G3 (A stays writable in an offline tab after sign-out), H4 |
| Listener filtering on snapshot cache and pending-write metadata | **Mostly no** | Delivered snapshots are applied as on main (main reads no snapshot metadata: no `hasPendingWrites`, `fromCache` or `includeMetadataChanges` in `app.js`). One check only: the `account-local` → `account-confirmed` transition from a listener snapshot requires `metadata.fromCache === false`. Because a metadata-only change is not delivered without `includeMetadataChanges` (F7), confirmation also comes from the 'online' handler's re-read; T3 tests "read fails, listener later confirms". | F7 (writes never re-enabled), applying a cache-only snapshot as confirmed |

---

## 15. Migration, release and rollback plan

**Release A (P0)**: tasks T0-T5, T9, T10 (and T6a if O3 is approved), after the owner approves O6 (the decision
entry superseding D-104 for the reintroduced items, §14.1). Release A includes the stalled-SDK read-only fallback
(T2). Before release: checkpoint; upgrade spec
from the current release (record devices on `main` at the TASK-121 release, boot them under the candidate:
guest, signed in, offline edit, offline pantry edit, blocked/throwing SDK, auth offline, two accounts on one
device); rollback spec (§9); `npm test`, `test:bridge`, `test:worker`, `test:ledger-contract`, stale-save suites;
independent review (gate `approved`, held); owner real-device check of: guest → sign in (offer shown), A sign out
→ B sign in (no A data in B), offline edit → reconnect. No server-side data migration exists; the device migration
runs per device at first confirmed start. Rollback: revert the merge on `main`; the previous release reads the
mirror; slot keys stay for roll-forward (§8.3).

**Soak**: at least one week of household use, with `?diag=1` screenshots from each household device, before
Release B.

**Release B (P1)**: T7 (and T8 only with O2). Entry criteria: Release A soaked with no ownership or data-loss
report; upgrade spec from Release A; measurement on desktop and phone profile (≥ 5 runs, median and range) per
§13. Rollback: revert; Release A behaviour returns with the same storage layout (P1 adds no key).

**Release C (cleanup)**: T14 removes the legacy mirror and deletes the legacy key once the owner accepts that
rollback past Release A is no longer needed. Before deleting, the claim marker must exist and the bound owner's
slot must be present.

Render track (T11-T13) is independent of A/B and may ship before, between or after them, one agent per file at a
time (`app.js` is shared, so not concurrently with a storage task).

---

## 16. Proposed implementation split (not queued)

Each task is small, has its own acceptance criteria and failing-first tests, and is reviewed solo (High risk is
never chained, Hard Rule 10).

| Task | Scope | Risk / gate | Depends on |
|---|---|---|---|
| T0 | Characterisation tests on main, no app change: contamination repro (A sign-out → B sign-in), H2 two-tab, hanging-save parking, upgrade-spec device recordings from the current release | Low / done | — |
| T1 | (needs O6) Owner slots, envelope, `bindOwner()`, `ownerGeneration`, owner-checked `saveToLocalStorage()`/`loadOwnerSlot()`, device-owner hint, scoped backup/template/display name, `householdPhase` with `account-reading` refusal | High / approved | T0 |
| T2 | Legacy mode, one-time claim (first-auth-callback rule), mirror with pre-write unclaimed-write check, roll-forward re-claim as a merge into a non-empty slot, seeding rules (§4.4), stalled-SDK read-only fallback (§4.6). Tests: every §8.4 row, including re-claim-merge (offline slot edit + old-build legacy edit both survive; cleared plan slot and tombstone hold) and mirror-after-old-tab-edit | High / approved | T1, O6 |
| T3 | Generation checks across every async path, listener unsubscribe, cross-tab rebind, F7 recovery test | High / approved | T1 |
| T4 | Hanging-save deadline and abandonment | High / approved | T3 |
| T5 | Guest-data offer and import rules (§4.5); released with T1-T2 | High / approved | T1, O1 |
| T5b | Slot budget and clean-only eviction; two-tab read-merge-write if T0 reproduces H2 | High / approved | T1 |
| T6a | `mergeCloudConflict()` LWW/three-way; Worker `updatedAt` stamps | High / approved | O3 |
| T6b | Three-way weekly-plan merge using slot baseline | High / approved | T1 |
| T7 | P1: paint bound slot at auth callback, read-only `account-reading`, banners, food-safety labels and notification deferral (the stalled-SDK fallback moved to T2, Release A) | High / approved | Release A soaked |
| T8 | Optional guest pre-paint | Medium-High / approved | T7, O2 |
| T9 | Worker scope test (subpath, query, offline) and automated rollback/roll-forward test, including: offline edit under the previous release while the candidate slot holds a different unsynced edit → roll forward → both present; candidate mirror write after an old-build edit does not discard it | Low (tests only) / done | T2 for the storage assertions |
| T10 | `?diag=1` redacted diagnostics view | Low-Medium / done | T1 |
| T11 | Recipes keyed incremental render and hide-based search | Medium / done | — |
| T12 | Kitchen/Fridge keyed rows, staple tap row update | Medium / done | — |
| T12b | Remove sync copies from the interaction path | High / approved | T12 |
| T13 | Food-safety verdict memo keyed by day and zone, with parity tests | Medium-High / approved (food-safety surface) | — |
| T14 | Remove legacy mirror and key (Release C) | High / approved | owner |
| T15 | Bridge cache rule: decision record or per-request clearing | Low / done | owner/tech lead |

---

## 17. Owner decisions needed before implementation

- **O1** Guest-data offer (§4.5): accept a one-time confirm dialog as the only way guest data reaches an account
  (a small user-visible safety change under the D-090 freeze), and its wording.
- **O2** Optional guest pre-paint (§5.5): wanted or not.
- **O3** Include the stale-save-versus-chat merge fix (§7.2, ROADMAP Known Issue) in TASK-122, lifting the D-090
  block for that red-zone sync change.
- **O4** Accept the stated target verdicts (§13): in particular that warm < 500 ms on a phone and any target on
  slow 4G are not promised, and that desktop signed-in warm < 500 ms depends on measured auth-restore time.
- **O5** Transition length for the legacy mirror (Release C timing).
- **O6** Approve a new decision entry (D-1xx) that supersedes D-104 for the items section 14 marks as
  reintroduced (per-account slots, read-only guard, device-owner hint, legacy claim/mirror, clean-only eviction,
  guest-data offer, `storage`-event trigger, the single `fromCache` check). D-104 stays in force for everything
  else. No implementation task (T1 onward, except the test-only T0) starts before this approval.
