# TASK-122 feasibility study: when each performance target is achievable

Task: TASK-122-FEAS (research, branch `auto/TASK-122-FEAS`). Measured 2026-12-10 against the current shell in this
worktree (TASK-121 candidate; `app.js`, `sw.js`, `index.html`, `style.css` are unchanged on this branch).
Synthetic household and fake Firebase only; loopback server only; no production URL, no real data, no Firebase contact.

## 1. Answer in brief

| Target | Desktop | Emulated mid-range phone (4x CPU) | Verdict |
|---|---|---|---|
| Warm startup < 500 ms | Signed-out: no (724 ms). Signed-in: no (969 ms). Offline with device copy: **yes** (187 ms) | No in every cell, including offline (888 ms) | Only with architecture change, and on a phone the boot work itself must also shrink |
| Cold startup < 2 s | Yes in every cell (833 ms / 1058 ms) | 9 Mbps: signed-out first visit yes (1548 ms), returning signed-out borderline (1973 ms), **signed-in no (2698 ms)**. Slow 4G: no everywhere (3.9 s to 10.6 s) | Yes on desktop. Phone: signed-out only, on a fast link. Signed-in needs the architecture change |
| Navigation < 100 ms | Yes except Recipes (79 ms median, 165 ms max: yes at median) | Recipes 517 ms, Fridge 240 ms, Grocery 101 ms, staple tap 210 ms: **no** | Phone: needs render work on Recipes/Fridge/Pantry |
| Recipe search < 100 ms | Yes (24 ms median, 89 ms max) | Median 64 ms yes, but max 525 ms: **median yes, worst case no** | Phone: first keystroke after a tab switch is the slow one |
| Zero unnecessary idle saves | Yes (0 writes, 0 reads in 65 s) | Yes (0 writes, 0 reads in 65 s) | **Already met on main** |

The dominant finding: every signed-in launch renders nothing useful until Firebase auth restores and the household
document is read from Firestore. `startFirebaseHousehold` only calls `loadUserData()` inside `onAuthStateChanged`;
the device copy is not painted first. So signed-in "usable" time equals "cloud ready" time in every cell
(`usableMs == cloudMs` in all signed-in rows below), and it scales with network speed, not with how warm the cache is.
That is why warm barely beats cold for signed-in users.

## 2. Method and what is and is not modelled

Harness: `planning/perf-feasibility/feas.mjs` (derived from `tools/perf/profile.mjs`; uses `tools/perf/fake-firebase.mjs`
and `tools/perf/household-fixture.mjs` unchanged). Chromium via Playwright, a local HTTP server, the real `app.js` and
shell files, a fake in-page Firebase.

- Fixture: 77 recipes, 97 pantry lots, 54 grocery rows, 12 flavors, about 190 KB plain JSON. The fake Firestore models
  wire size as plain JSON x `WIRE_FACTOR` 5 (about 1 MB on the wire, from a 2026-12-05 size-only observation recorded in
  `fake-firebase.mjs`).
- Networks (server-side shaping, not browser throttling): **fast** 50 Mbps / 30 ms RTT; **9 Mbps** / 70 ms (TASK-121
  mobile profile); **slow 4G** 1.6 Mbps / 150 ms. Fake Firestore calls use the same link.
- CPU: Chrome DevTools CPU throttle, 1x (desktop 1280x800) or 4x (390x844 touch viewport, "mid-range phone"). 6x was
  run once as a sensitivity.
- Auth restore is a fixed 500 ms (`--auth-ms`, default); sensitivity at 0 and 1500 ms below.
- Launch kinds: **cold** = service worker and HTTP cache empty (first load of this shell; storage as the cell says);
  **warm** = service worker installed, ordinary reopen; **offline** = warm, network down.
- Storage: **primed** = device copy written by a previous session of the same auth mode; **empty** = first visit.
- "usable" = dashboard rendered with at least 90% of recipes and 50% of pantry present and no login modal; the poll runs
  in `requestAnimationFrame` so it adds a little overhead. For signed-in cells "cloud" = `AppState.cloudReady`.
- Medians of 3 runs per cell (5 for the `tools/perf/profile.mjs` runs). Ranges are min to max of usable.

**Not modelled** (so real phones will be worse or different): real Firebase SDK parse/compile (the SDK is replaced by
small stand-ins padded to roughly real byte size), App Check / reCAPTCHA, real auth token refresh, real Firestore
latency variance, real device thermals. CPU throttle is an emulation of a phone, not a phone. The owner's real-device
checklist (TASK-121 release doc) remains the only real-device evidence. Absolute values are good for ranking conditions
and finding dominant costs, not for promising a number on a specific phone.

## 3. Measured matrix (startup)

Source files are in `planning/perf-feasibility/<cell>.json` (summary plus raw runs) with `.log` beside them. Times in ms.

| Cell (auth / net / CPU) | Launch | FCP | Usable | Usable range | Requests | KB | Reads | Long tasks total |
|---|---|---:|---:|---|---:|---:|---:|---:|
| signed-in / fast / 1x | cold | 160 | 1058 | 1049-1076 | 20 | 822 | 3 | 60 |
| | warm | 60 | 969 | 932-991 | 6 | 160 | 3 | 70 |
| | offline | 64 | **187** | 144-214 | 2 | 0 | 0 | 53 |
| signed-in / 9 Mbps / 4x | cold | 384 | 2698 | 2605-2708 | 20 | 822 | 3 | 584 |
| | warm | 196 | 2493 | 2371-2528 | 6 | 160 | 3 | 592 |
| | offline | 236 | 888 | 774-1028 | 2 | 1 | 0 | 654 |
| signed-in / slow 4G / 4x | cold | 780 | 9005 | 8835-9071 | 20 | 822 | 3 | 815 |
| | warm | 256 | 7436 | 7308-7602 | 6 | 160 | 3 | 665 |
| signed-out / fast / 1x | cold | 144 | 833 | 803-861 | 20 | 822 | 0 | 112 |
| | warm | 76 | 724 | 709-760 | 6 | 160 | 0 | 65 |
| | offline | 88 | 209 | 208-210 | 2 | 0 | 0 | 68 |
| signed-out / 9 Mbps / 4x | cold | 428 | 1973 | 1841-2103 | 20 | 822 | 0 | 882 |
| | warm | 272 | 1725 | 1623-1782 | 6 | 160 | 0 | 760 |
| | offline | 284 | 1297 | 1120-1581 | 3 | 1 | 0 | 1002 |
| signed-out / slow 4G / 4x | cold | 784 | 3935 | 3919-3937 | 20 | 822 | 0 | 850 |
| | warm | 248 | 2517 | 2477-2550 | 6 | 160 | 0 | 841 |
| **first visit** (empty storage) | | | | | | | | |
| signed-out / fast / 1x | cold | 188 | 827 | 772-835 | 20 | 822 | 0 | 0 |
| signed-out / 9 Mbps / 4x | cold | 408 | 1548 | 1544-1764 | 20 | 822 | 0 | 494 |
| signed-out / slow 4G / 4x | cold | 808 | 3604 | 3508-3640 | 20 | 822 | 0 | 480 |
| signed-in (new device) / 9 Mbps / 4x | cold | 440 | 3126 | 2880-3204 | 20 | 822 | 3 | 1120 |
| signed-in (new device) / slow 4G / 4x | cold | 856 | 10640 | 9325-11021 | 20 | 822 | 3 | 2611 |

Notes:
- "Signed-out" with primed storage is the device-copy case (a returning guest with the full fixture). The signed-out
  first-visit row has only the 30 starter recipes, which is why it is lighter than the primed signed-out cold row.
- Offline was measured on desktop and 9 Mbps only: it does not depend on link speed, so slow 4G offline was not run.
- Offline signed-in is the only measured proxy for "render from the device copy before the cloud answers": it runs the
  app's local path with no network. It is a lower bound for a local-first redesign, not a prediction of one.

### Sensitivity: signed-in / 9 Mbps / 4x / warm (median usable)

| Variation | Usable ms | Range | Reading |
|---|---:|---|---|
| auth restore 0 ms | 2356 | 2282-2978 | Auth is not the main cost: removing it saves only about 140 ms |
| auth restore 500 ms (baseline) | 2493 | 2371-2528 | |
| auth restore 1500 ms | 3719 | 3656-3868 | Slow auth restores add roughly 1 ms per ms above baseline |
| CPU throttle 6x (baseline 4x) | 2929 | 2511-3366 | CPU is a secondary, real contributor |
| repeat of baseline (reproduction run) | 2635 | 2600-2705 | Within 5 percent of 2493 |

## 4. Measured matrix (interaction and idle)

From `tools/perf/profile.mjs --runs 5 --idle-ms 65000` (signed-in, primed; `profile-main-signedin.json/.txt`).
Median ms (max ms), n per row 15 for tabs, 55 for recipe-search keystrokes.

| Interaction | Desktop median (max) | Phone 4x median (max) | < 100 ms desktop | < 100 ms phone |
|---|---:|---:|---|---|
| tab Cook | 19 (23) | 39 (127) | yes | yes at median |
| tab Fridge | 39 (97) | **240 (510)** | yes | no |
| tab Grocery | 27 (67) | 101 (254) | yes | borderline, no |
| tab Recipes | 79 (165) | **517 (884)** | yes at median | no |
| tab Flavors | 19 (28) | 52 (100) | yes | yes |
| tab Planner | 21 (33) | 36 (205) | yes | yes at median |
| tab Prep | 20 (23) | 30 (59) | yes | yes |
| tab Dashboard | 20 (21) | 51 (82) | yes | yes |
| recipe search keystroke | 24 (89) | 64 (525) | yes | median yes, max no |
| pantry search keystroke | 21 (32) | 71 (198) | yes | median yes, max no |
| staple stock tap | 43 (93) | **210 (590)** | yes | no |

Idle 65 s, desktop and phone: **0 household writes, 0 reads, 0 long tasks.** The "zero unnecessary idle saves" target
is already satisfied on main for this fixture and run length. This does not cover idle behaviour after edits or
reconnects; those need their own test if TASK-122 wants a stronger claim.

## 5. Dominant cost per failing cell

Evidence: `decomp-*.json` (request/read timeline plus CPU self time; run with `--hotspots`, which adds profiler
overhead, so use only for attribution) and `profile-main-hotspots.txt`.

1. **Signed-in warm, desktop fast (969 ms, target 500).** Timeline (`decomp-signedin-desktop-fast.json`, one run):
   scripts and CSS done by about 45 ms, Firebase SDK stand-ins done by 231 ms, auth restored at 734 ms, then the
   three household reads end at 1084 ms where the app becomes usable. Roughly 730 ms is SDK load plus the 500 ms modelled
   auth restore; roughly 350 ms is the cloud read chain after it. CPU is not the problem (70 ms long tasks).
   Offline on the same cell is 187 ms, so the app's own boot and render fit well inside 500 ms on desktop.
   Cost: auth restore plus first Firestore snapshot, both ahead of first useful paint.
2. **Signed-in warm, phone 9 Mbps (2493 ms).** Auth restored at about 1222 ms (500 ms modelled, the rest is SDK
   download and boot CPU under 4x). The big document read starts at 1225 ms and its list read lands at 2190 ms; the
   last read at 2471 ms, usable at 2820 ms in the decomposition run. About 1 MB on the wire over 9 Mbps is roughly
   0.9 s; that transfer is the largest single block, followed by auth plus SDK start (about 1.2 s). Offline (no network)
   is 888 ms, so CPU and render alone already exceed 500 ms at 4x: 654 ms of long tasks, with `formatLocalDate`,
   `variantWordRule`, `stockFoodClass` and the dashboard render in the hotspot list (the `shown` entry in those hotspot
   files is the harness's own visibility poll, not app code).
3. **Signed-in, slow 4G (warm 7436, cold 9005, first visit on new device 10640).** First user read starts at about
   6658 ms and the last at 7012 ms in `decomp-signedin-mobile-slow4g.json`: roughly 5 s passes between auth and the
   big read completing, which is the 1 MB household document at 1.6 Mbps (about 5 s of transfer by itself). Dominant
   cost: Firestore document payload size on a slow link. No local-first change in the startup order removes that cost
   for a new device (it has nothing local); for a returning device it moves the cost off the critical path.
4. **Signed-out, phone 9 Mbps cold (1973 ms, range 1841-2103) and warm (1725 ms).** No cloud work at all.
   CPU-bound: 882 ms long tasks cold, 760 ms warm, plus network for 20 cold requests (822 KB). Cold is borderline at
   the 2 s line and cannot be called "yes" given the range. Offline is 1297 ms, so boot and render CPU (not network) is
   the floor on this emulated phone.
5. **Signed-out slow 4G cold (3935 ms).** Network: 822 KB over 20 requests at 1.6 Mbps with 150 ms RTT; the
   service worker removes most of it (warm 2517 ms, 160 KB).
6. **Navigation on phone (Recipes 517, Fridge 240, Grocery 101, staple tap 210).** `profile-main-hotspots.txt`
   (interaction self time, 1 run): `renderPantryContent` 1022 ms across the run's pantry-affecting interactions,
   `renderRecipeList` 155 ms, DOM `cloneNode`/`replaceChildren`/`appendChild` 464 ms,
   `pantrySyncCopy`/`canonicalSyncJSON` 167 ms, `exactIngredientEntry` and food-safety matching about 175 ms. This is
   whole-list imperative re-render of 77 recipes and 97 pantry lots under 4x CPU; no network is involved.
   Mitigations are render-side (incremental or virtualized lists), not data-layer.

## 6. Target by target: achievable?

| Target and condition | Measured | Achievable today | Achievable how |
|---|---|---|---|
| Warm < 500 ms, desktop, signed-in | 969 ms | **No** | **Only with architecture change**: paint from the account-scoped device copy before auth/Firestore (offline run proves 187 ms) |
| Warm < 500 ms, desktop, signed-out | 724 ms | **No** | Signed-out is local-only already. Warm online is 724 ms against 209 ms offline with the same device copy, so about 500 ms is spent on network and SDK work (6 requests, 160 KB online vs 2 offline). Cause not isolated here; a prototype that does not block first paint on those requests is the thing to test. No data is involved. |
| Warm < 500 ms, desktop, offline | 187 ms | **Yes** | Already |
| Warm < 500 ms, phone, any online | 1725 to 7436 ms | **No** | Needs both the local-first order and a smaller boot/render cost; offline floor is 888 ms |
| Warm < 500 ms, phone, offline | 888 ms | **No** | Needs boot/render work: about 650 ms of long tasks at 4x, unproven how far it can shrink. Do not promise this target on a mid-range phone until a prototype measures it |
| Cold < 2 s, desktop | 833 / 1058 ms | **Yes** | Already |
| Cold < 2 s, phone, 9 Mbps, signed-out first visit | 1548 ms | **Yes** | Already |
| Cold < 2 s, phone, 9 Mbps, signed-out returning | 1973 ms (1841-2103) | **Borderline, not reliable** | Reduce shell bytes or boot CPU |
| Cold < 2 s, phone, 9 Mbps, signed-in | 2698 / 3126 ms | **No** | **Only with architecture change** for returning devices (paint from device copy, load cloud behind it). A new device must read the cloud before it has any data to show: 3126 ms, not achievable |
| Cold < 2 s, phone, slow 4G | 3.6 to 10.6 s | **No** | Not achievable under any option studied: signed-out is 3.6 s, dominated by shell transfer; signed-in new device is 10.6 s on the 1 MB document |
| Navigation < 100 ms, desktop | 19 to 79 ms median | **Yes** | Already (Recipes max 165 ms) |
| Navigation < 100 ms, phone | Fridge 240, Recipes 517 | **No** for Recipes, Fridge, Grocery, staple tap | Render-side optimization; no data-integrity risk |
| Recipe search < 100 ms, desktop | 24 ms median, 89 max | **Yes** | Already |
| Recipe search < 100 ms, phone | 64 median, 525 max | **Median yes, worst case no** | Max is the keystroke that rebuilds the list; render-side |
| Zero unnecessary idle saves | 0 writes in 65 s | **Yes** | Already; keep as a regression test |

## 7. Where a target is not achievable without unacceptable data-integrity risk

The only way to meet the signed-in warm and cold targets is to paint household data before auth and the first Firestore
read complete. That moves the app next to the project's two hardest rules (CLAUDE.md Hard Rules 5 and 6, D-010):

- Painting from the device copy is acceptable **only** if it is strictly read-only until `AppState.cloudReady` for that
  same account, and the device copy is bound to the account that wrote it. Without account binding, a copy left by
  another sign-in (or the known device-copy sign-in merge issue from the TASK-121 review) could be shown, and then
  edited and saved into the wrong account's document. That is unrecoverable data loss or cross-account leakage and is
  not acceptable.
- Any variant that lifts the `cloudReady` write guard to make early edits "feel instant", or that merges the cloud
  document into the device copy as if the device copy were authoritative, is **not acceptable** even if it hits every
  timing target. Edits made during the window before the cloud read lands must be queued and merged through the existing
  tombstone-merge machinery, not written directly.
- Treat "cold < 2 s, signed-in, new device on 9 Mbps or slower" and "anything on slow 4G" as **not achievable** at all
  rather than risking a workaround: there is no local copy to show, and the document is about 1 MB on the wire.
- A shell-first start for signed-out users carries no data-integrity risk (no cloud, no write guard) and is the
  cheapest large win.

These are all red-zone surfaces under D-032, so any implementation would be `approved` (held) rather than `done`
(auto-merge) at review.

## 8. Recommendation for TASK-122 scoping (owner decision, not made here)

1. Reset expectations: keep "zero idle saves" and "desktop cold < 2 s" as already met (add regression tests); do not
   promise "warm < 500 ms" or "cold < 2 s" on a phone for signed-in users on measurement alone.
2. If the owner wants signed-in warm < 500 ms on desktop, the architecture change is: account-scoped device copy painted
   first, write-guarded until `cloudReady`. The offline run (187 ms) is the evidence it fits; the risk section above is
   the gate.
3. Phone work is a different, independent track: reduce boot CPU (650 ms of long tasks offline at 4x) and the
   whole-list re-renders behind Recipes/Fridge/Grocery. No data risk, measurable with `tools/perf/profile.mjs`.
4. Real-device numbers are required before promising anything on a phone; this study used a CPU throttle and a modelled
   network.

## 9. Reproduce

All commands run from the repo root; machines vary, so expect the same ordering and about 5-10 percent noise, not
identical numbers. Raw outputs are in `planning/perf-feasibility/`.

```
# whole matrix (about 30-40 minutes, sequential; skips cells whose json exists)
bash planning/perf-feasibility/run-matrix.sh

# one cell, for example signed-in warm on desktop (saved: signedin-desktop-fast.json)
node planning/perf-feasibility/feas.mjs --auth signedin --net fast --cpu 1 --kinds warm --runs 3 --out /tmp/x.json

# interaction and idle table
node tools/perf/profile.mjs --runs 5 --idle-ms 65000 --out planning/perf-feasibility/profile-main-signedin.json

# CPU attribution (adds profiler overhead)
node tools/perf/profile.mjs --runs 1 --idle-ms 0 --hotspots --out planning/perf-feasibility/profile-main-hotspots.json
```

Reproduction check (done 2026-12-10, after the matrix): `repro-signedin-desktop-fast-warm.json` re-ran the first
signed-in warm desktop cell: **933 ms (922-972)** against the matrix **969 ms (932-991)**, 4 percent apart.
`repro-signedin-mobile-9mbps-warm.json` re-ran signed-in warm phone 9 Mbps: **2635 ms (2600-2705)** against **2493 ms
(2371-2528)**, 6 percent apart. Both are inside run-to-run noise and neither crosses a target line.

Harness limitations worth knowing: single machine; one Chromium build; the CPU throttle does not slow network or GPU;
hotspot runs are profiler-inflated (the decomposition `usable` values are 5 to 12 percent above the plain runs).
