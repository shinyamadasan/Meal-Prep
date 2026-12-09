# Meal Prep performance release (TASK-121) — candidate and rollback

Status: **released to production 2026-12-09** (PR #11, merge `fb126bf`). Real-device acceptance
pending. Owner-approved for release subject to the release gates below. Final candidate
`91d3e5e` independently re-reviewed (APPROVE, no must-fix), including the service-worker scope fix.

## Candidate

- Branch `perf/task-121-safe` (local), base production `0679ca8`.
- Reviewed code `c5573a1`; head adds the service-worker scope fix `a8865f4` and docs.
- Decision record: D-104 (P4 local-first device cache withdrawn after five review rounds).
- Scope: app shell only (`app.js`, `index.html`, `sw.js`, `style.css`, `shared/shoppingRead.js`,
  `shared/foodSafety.js` memoization). No Worker/MCP, Firestore rules, schema or bridge contract
  change; the 20 V2.1 tools are untouched. No food-safety rule change. Device storage keys and
  shapes are identical to `0679ca8`, so there is no data migration.

## Measured result (synthetic household, 5 runs, medians; independent reviewer's runs)

| Measurement | `0679ca8` | candidate | target |
|---|---:|---:|---:|
| Mobile warm Home usable | 5,562 ms | 2,327 ms | < 500 ms — missed |
| Mobile cold Home usable | 5,577 ms | 2,546 ms | < 2 s — missed |
| Mobile long tasks, warm launch | 3,672 ms | 422 ms | — |
| Mobile tab: Home / Cook / Recipes / Kitchen | 3,119 / 991 / 1,369 / 249 ms | 46 / 31 / 357 / 175 ms | < 100 ms — Recipes, Kitchen missed |
| Mobile recipe search keystroke | 1,083 ms | 60 ms | < 200 ms — met |
| Desktop warm / cold Home usable | 1,626 / 1,626 ms | 911 / 1,012 ms | — |
| Desktop recipe search keystroke | 221 ms | 22 ms | met |
| Household writes in 65 s idle | 1–2 | 0 | 0 — met |

Mobile profile: 390×844, 4× CPU throttle, 9 Mbps / 70 ms. Signed-in launches still wait for the
cloud read (as in `0679ca8`); removing that wait was P4, withdrawn for data safety.

## Gates at release candidate

`npm test` 1042/1042 · `test:bridge` 796/796 · `test:worker` 9/9 · `test:ledger-contract` 13/13 ·
stale-save suites 106/106 · `node --check` · `git diff --check` · shell manifest without drift ·
upgrade spec (a `0679ca8` device upgrades with identical storage, live data and cloud writes).

## Not yet verified

- Real devices: iPhone Safari and Android Chrome (all runs were desktop Chromium with throttling).
- Production household data (only synthetic data was used).

## Release steps

1. Confirm no app instance is saving: sample the household `version` several times 30 s apart (an
   open `0679ca8` client saves every 30 s). Close the app on all devices if it moves.
2. Take a canonical household backup to the private release folder and verify checksums, root fields
   and record counts against the previous backup.
3. Merge `perf/task-121-safe` to `main` through a pull request **with a merge commit** (not
   fast-forward), so the rollback below has one commit to revert. GitHub Pages deploys in about a minute.
4. Verify the deployed shell (asset hashes match the manifest) and that the household `version` does
   not move while no app is open.
5. Owner: open the app twice on each device (the first launch installs the new verified shell, the
   second runs it), then follow the real-device checklist. Leave it idle for a minute and confirm no
   new household version is written.

## Rollback

Code rollback:
- `git revert -m 1 <merge commit>` on `main`, then push. No storage key or shape changed, so the
  reverted app reads the same device and cloud data.
- Devices: the first launch after the revert may still run the cached candidate while the old service
  worker installs and removes the new shell cache; the second launch runs `0679ca8`. Verified by both
  independent reviews, including offline launch and intact data. No user data lives in Cache Storage.
- The bridge Worker is not part of this release and needs no action.

Data rollback (not expected, but possible): reverting code does not undo a wrong save that already
reached the cloud and synced to other devices. Cases where data repair could be needed:
- a merge or tombstone defect in the new reconciliation code that saved a wrong household;
- an old `0679ca8` tab left open and saving during the switch;
- the pre-existing device-copy sign-in merge (Known Issue).
If one happens: pause all app instances, compare the live document against the pre-release backup
(`Meal-Prep-private/release/t121-prerelease-backup-20261209T112226Z/`), and repair only the affected
records with owner approval. Never overwrite the whole household with the snapshot: changes made
after the backup (including MCP changes) would be lost.

## Production release record (2026-12-09, claude2 coordinator under the owner's approval)

- Gate 1: fresh independent review of final candidate `91d3e5e` (owner's Claude account) — APPROVE,
  no must-fix; gates re-run (1042 / 796 / 9 / 13 / 106).
- Gate 2: no app instance saving — household `version` 38986 unchanged since 2026-12-08T14:58Z across
  eight samples 30 s apart (an open `0679ca8` client saves every 30 s). Canonical backup
  `Meal-Prep-private/release/t121-prerelease-backup-20261209T112226Z/`: checksums verified on write;
  25 root fields, same as the V2.1 backup; 78 recipes (+1 since V2.1, none removed), 12 flavors,
  1 prepared flavor, 97 pantry, 2 cooked meals, 54 grocery items.
- Gate 3: PR #11 merged with a merge commit, `fb126bf` (tree identical to reviewed head `e4d6875`).
- Gate 4 (automated, public site, signed-out browser, mobile and desktop):
  - all ten shell files served by GitHub Pages match `fb126bf` and the service-worker manifest;
  - service worker controls the second launch with only the new shell cache;
  - Firebase Auth initialises; all eight tabs switch in 7-86 ms; recipe search keystroke 16-22 ms;
  - zero Firestore write requests, including a 65 s idle window;
  - offline: two offline reloads launch the app and navigate tabs, recipe search works;
  - household documents re-read after deploy: content identical to the backup (sorted-key
    comparison; Firestore varies map key order), update times unchanged.
  - Not verified by the coordinator: signed-in use of the owner's account (no owner credentials are
    used by agents) — covered by the owner's real-device checklist.
- Gate 6: rollback re-checked — `git revert -m 1 fb126bf` applies cleanly and restores every app file
  to `0679ca8`. Data repair follows the "Data rollback" section above.

## Real-device acceptance checklist (owner) — NOT YET VERIFIED

On each device (iPhone Safari, Android Chrome, desktop), signed in:
1. Open the app, close it, open it again (the second launch runs the new version).
2. Home shows your household; counts look right (78 recipes, your pantry and ready food).
3. Switch Home, Cook, Kitchen, Shop and Recipes: each responds at once.
4. Recipes: type a search; results update while typing.
5. Kitchen: change one pantry item, then change it back. Open the app on a second device and
   confirm it shows the change.
6. Leave the app open and untouched for 2 minutes; tell the coordinator, who confirms the household
   version did not move.
7. Turn on airplane mode, reopen the app: it opens with your data. Turn airplane mode off.
8. Expiry badges look current (nothing past its date shown as fine).
Report pass/fail per device. Only then is real-device acceptance recorded as passed.
