# V2.1 production release — deployed, owner authenticated acceptance pending

Owner approval: 2026-12-04 ("Approve V2.1 release"), apps closed afterwards. Release executed
2026-12-05 UTC by claude1 under that approval only.

## Pre-release gate

- **Apps closed.** The first sample, taken 2026-12-03 22:06Z, showed an open client saving.
  - Source: the existing 30-second `setInterval(saveData)` in `app.js`, which saves whether or not
    anything changed. 2010 version increments over about 16.5 hours is roughly 2 per minute, so it
    was one open client.
  - Effect: comparing the backups, every value is identical; only map key order differs. Counts are
    unchanged. No V2.1 defect.
  - After the owner closed the apps, seven samples over 3.5 minutes held at version 37460
    (updateTime 2026-12-04T14:40:48Z).
- **Stale-save protection re-verified.**
  - Mechanism: `saveToFirestore()` writes through a transaction that re-reads the cloud document on
    every attempt. Pantry, ready food and meal-consumption facts are merged three ways against the
    read baseline, and the save merges on conflict when the remote version is newer. Bridge writes
    use an `updateTime` precondition and increment `version`.
  - Tests: the stale-save, concurrency and durability suites pass 106/106, including
    `RELEASE GATE: stale app save must preserve newer chat thaw, stock and ledger`.
  - Remaining effect: a repeating autosave from an open tab cannot overwrite a newer MCP change, but
    it does advance `version`. Bridge writes then hit a revision conflict and need a fresh read and
    retry; they are refused, not lost.
- **Production baseline.** `main` was at 967242f; Worker 162d32de was at 100%.
- **Fresh canonical backup.** Stored outside the repository in the private
  `Meal-Prep-private/release/v21-final-backup-20261205T003801Z/` folder.
  - Household document: 25 root fields, version 37460, sha256 `af313a1902ea…5b100`.
  - Counts: 77 recipes, 12 flavors, 1 prepared flavor, 97 pantry items, 2 cooked meals,
    54 grocery items, matching the 2026-12-03 backup.

## Release

- **App.** PR #10 merged as `47e97f125162380d4db3260f37fbc18e3208cd9d`.
  - The merge tree `2e83db3` is identical to frozen candidate 55b95c7 (runtime f856999).
  - GitHub Pages serves all 10 manifest assets with exact sha256 matches, including the new
    `shared/shoppingRead.js` and service-worker cache `meal-prep-v10-v21`.
- **Worker.** Version `249d1cc6-cca3-4814-9ebd-b51ad43d1be1` uploaded from merged main, inspected,
  then deployed at 100% (2026-12-05T00:41:39Z).
  - Bindings, the seven secret names, compatibility date and flags are identical to rollback version
    162d32de: BridgeCompute DO `ed1971b9…`, OAuthKV `04b3e16f…`, HOUSEHOLD_TIME_ZONE Asia/Manila.
  - No DO or OAuth storage was deleted and no grants were reset.
- **Public smoke** (`tools/release-readiness-smoke.mjs`, ref 47e97f1): PASS.
  - Six asset hashes match.
  - Unauthenticated `/mcp`, `/mcp/`, `/mcp-evil` and `/v1/inventory` all return 401.
  - OAuth and protected-resource metadata both return 200.
- **Household data.** No operator reads beyond the backup and no writes. The version is still 37460
  after deployment.

## Rollback (same lifecycle; never roll back household data)

- **Worker:**
  `npx wrangler versions deploy 162d32de-fc57-4916-8073-769b872ac0ac@100` from
  `workers/conversational-bridge`.
- **App:** `git revert -m 1 47e97f1` on main, then push. Shared assets, script ordering and the
  service-worker generation revert together.

## D-102

The legacy REST token is retained. No new authorized evidence of absent external REST callers
exists, so the gate is not cleared. No new permission or token was requested, and the policy
question was not reopened.

## Owner authenticated acceptance (existing ChatGPT connection) — PENDING

This session has no owner MCP grant. Following V2 precedent, the owner performs this step. Do not
reconnect unless a call fails with an authorization error.

1. Discovery: the connector shows 20 tools, including `get_recipes`, `get_flavors` and
   `get_shopping_list`.
2. `get_inventory` and `get_ready_food` succeed.
3. `get_recipes`: one search, then full detail by id. Saved methods are shown, and missing times are
   labeled missing rather than invented.
4. `get_flavors`: library plus prepared stock. Freezer-friendly is not reported as frozen stock.
5. `get_shopping_list`: stored list items, with role and stock classification shown as facts.
6. `apply_changes` with `dryRun: true` on an already-satisfied change: it previews, returns
   `removedCount` 0, and commits nothing.

No inventory mutation, synthetic meal or consumption fact is part of acceptance. Record pass/fail
per step. On failure, contain by deploying 162d32de and report any uncertain writes; do not retry
them under new request ids.

## After acceptance

Feature development freezes. The standalone V3 stays cancelled (D-103). Future work must be
justified by actual household usage.
