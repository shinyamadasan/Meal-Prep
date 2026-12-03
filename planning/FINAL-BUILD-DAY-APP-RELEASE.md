# Final build day — independent application release

The app is the priority. MCP/DO capacity, Worker IAM, REST retirement and ChatGPT discovery
belong to the separate MCP release and do not block static app publication.

## Current gates

- Reviewed UX prototype recovered from c19a6ef, shown interactively; Home direction accepted.
  Minor required refinements: compact Home, direct inventory logging and no action overriding
  mandatory safety restrictions. Cook/Kitchen/Shop are shown together for final acceptance;
  owner accepted all three and authorized implementation, with no additional design cycle.
  Original prototype bytes and recorded304checks preserved; only presentation.html replaces
  frame-incompatible viewport sizing/background. This is not a new product design.
- Implement only the approved presentation over existing behavior; preserve all eight daily workflows.
- Complete app/mobile regressions, ledger contract, separate service-worker-enabled update/offline
  verification, self-review/QA and fresh independent review.
- Name immutable app-only artifact; retain repaired sync/safety baseline and exclude unreleased
  bridge changes. Existing static GitHub Pages publication route; no new hosting or paid service.
- Obtain final deployment approval, coordinate brief writer/reload window and refresh canonical
  private backup immediately before release. No new login or permission is currently demonstrated necessary.
- After authorized release, compare served asset bytes; smoke only in isolated signed-out context
  or through credential-free asset reads. Opening Shop can save data and is not read-only.

## Compatibility and rollback

Accepted TASK-109 sync reconciliation and TASK-110 shared safety remain the minimum baseline.
The older main can preserve JSON while interpreting carried-clock food as available; do not
blindly revert app code to that version or restore historical data to undo a UI release.

The nine repaired pre-UI static assets based on9de34e37723fbebcfa73fe9e5c2b20a473156a60 are archived
with SHA256 evidence privately under
`C:/Users/DevLabs-Test/.mealprep-release-private/20261202/app-only/rollback/`.
This is source rollback preparation, not a current production inventory backup. The finalized
rollback must use a fresh service-worker cache version and exact-byte verification.

The rollback additionally retains the final shared mandatory-date rule and acknowledgement/
purchase guards (isKeptToday, collectAttentionItems, keepAttentionItem, canMergePurchase).
Do not use bare9de34e3 as the final rollback: the signed manifest includes these safety overrides.
The prepared rollback uses cache meal-prep-v7-rollback. An independent real-service-worker
test passed oldv5→candidatev6→repairedv7 rollback, exact cached asset SHA256s, offline reload,
unchanged pantry history and the same unsafe-food refusal. No production data restore is involved.
The final extension also tests hard-expired staple refusal, retained warnings and refused purchase
merging; final artifact gate verifies this stricter rollback floor.

Fresh canonical preflight backup:2026-12-02T20:30:16.958723Z,25rootfields,0 immediate child
collections. SHA256/JSON verified in user-only private storage. Current app performed an isolated
mock-cloud load and serialization with zero existing leaves changed/removed, zero mock writes
and zero production writes. External browser requests were denied. Refresh after the approved
writer pause immediately before deployment; this preflight is not a quiesced release-window backup.

App-only CI keeps the original R1/R2/concurrency assertions but imports accepted pure bridge
operations from immutable9de34e3 through an allowlisted temporary test fixture. Held MCP entry,
OAuth/DO configuration and routes are excluded from the app release. Full-history checkout and
the separately pushed development evidence branch preserve immutable Git fixtures.

No schema migration, ChronaSense change, MCP deployment, production write, main merge or
production deployment has been performed for this track.

Credential-free production asset preflight confirms index/app/style/sw/readyFoodContract/manifest
exactly match recorded origin/main0aaa270. shared/foodSafety.js is absent there (404), as expected
before the accepted safety repair is released. Private production-assets-before.json records
hashes/statuses. Local main still points to3c82258; it was not moved or used as the release base.
