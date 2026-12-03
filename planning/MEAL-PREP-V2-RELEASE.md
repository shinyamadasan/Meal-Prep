# Meal Prep V2 — conversational inventory release record

Status: independently verified technical GO; production held for owner confirmation/approval.
Runtime source d5ccca042f059c2c270a486f20121cc0c57fd2c4 is pinned in MEAL-PREP-V2-MANIFEST.json.
TASK118's confirmed stale-save defect and three independent review findings are repaired: full
app1013/1013, bridge775/775, ledger13/13; fresh independent recheck61/61 and Standards/fixture
recheck PASS. Earlier failing evidence remains preserved. Production app continues unchanged.
Owner authority: GOAL — Meal Prep V2: Effortless Conversational Inventory, 2026-12-03.

## Recovered baseline

V2 starts from integrated `origin/prop041-release-repairs`
`8b32fd89a518d1b45a3c9ad583923639098e1db7`, retaining completed PROP-041 Phase1/2,
TASK109/110 safety/synchronization repairs, TASK111 optimization and TASK113 Durable Object
integration. `origin/main` `9921ff792e5d89ed0abb29363621bad50483c9ee` has the released app but
older MCP code. Its app runtime matches the integrated baseline; do not recover MCP from main.
The five accepted navigation smoke corrections from `0580bbd` are retained separately.
Published main9921ff7 was fetched and merged into V2 development only. Conflict resolution keeps
all reviewed runtime/test/config bytes exactly identical to4da6838 and preserves production
manifests/screenshots/history. TASK114/115 are completed publication, not new queued development.
No unfinished historical alternative implementation or delayed reviewer report replaces this base.

Fresh independent recovery audit confirmed these source relationships and existing workflow
coverage. Existing app-only hosted verification run46984308313 attempt2 completed successfully;
its test/evidence PR8 remains unmerged under the current no-main-merge instruction.

## Required outcome

- Reuse purchases, out/low stock, preparation/freezing, consumption, corrections, CAS, request
  ledgers and undo already implemented. Preserve accepted safety rules and ChronaSense contracts.
- Add only missing support demonstrated by the owner examples: raw-lot equal portions with
  conserved quantity/history, and moving an existing cooked batch to freezer without losing
  initial/eaten/remaining counts. Do not represent repackaging as cooking or preparing.
- Keep source Firebase canonical on Spark and hosting on Cloudflare Free. Do not reduce valid
  SDK batches/body size or relax safety to fit hosting limits.
- No production writes, merge or deployment. No app redesign, permanent diagnostic infrastructure,
  paid services, new manual tracking burden, public cookbook content or V3 implementation.

## Capacity acceptance

Prior actual ordinary Worker1000-lot CPU failure remains preserved. DO integration passed bounded
functional diagnostics but failed coverage for a valid8191-byte100-read batch. The previous mock
transport did not enforce the external-network ceiling and is not capacity proof.

Request-scoped I/O coordination now passes source review and actual bounded Free execution:
coalesce token/user reads, batch request-ledger reads, avoid redundant result computation,
preserve guarded mutation commits and independent no-op request outcomes. Read state and
authorization cannot persist across requests; original safety checks remain authoritative.

Proof must cover cold100reads/1000lots,51no-op writes,49undos, mixed/discovery batches,
duplicates/reused IDs, malformed data, external CAS races, account/scope isolation and restart.
Local fetch counts establish bounds but not Free hosting capacity. Isolated cloud tests must
traverse real external HTTP to a synthetic backend; every original backend call must count as
an actual outgoing fetch. No production data or credentials in test Workers. Preserve denied
and failed tests, freeze manifests, cap requests and verify deletion/namespace cleanup.

Fresh independent cloud-evidence review PASS at source556c34b (unchanged Worker/shared through
b879fad): attempt6's completed cold/warm100-read batches returned1000lots per result, all100
results and99314390responsebytes, using2/1externalfetches respectively. Its later invalid write
arguments keep that run FAIL overall. Attempt7 PASS35operatorrequests covers competing writes,
49undos, lost-response/replay, split/undo, cook6/eat2/freeze4,51noops and51replays; functional
batches use at most4externalfetches. Both front and DO controls hit50completedexternalfetches.
Both temporary Workers are absent, original namespace sets restored and production metadata
unchanged. Private frozen source/artifact manifests match. This closes the measured external-I/O
capacity blocker; it does not claim sustained daily capacity, exact DOCPU/memory headroom or real
OAuthKV network quota (memory-backed in the fixture). No extra cloud test is required merely to
repeat completed assertions; runtime changes must be assessed against these source pins.

## Workflow evidence and limitations

Actual MCP tools against synthetic household state cover all seven owner examples. Distinguish
purchase delta from absolute correction and consumption. A low-stock statement must not invent
a quantity. Verify safe original storage history, atomic writes, replay, refused writes leaving
IDs unspent, legitimate concurrent app updates, undo and plain readback. Tool-level transcripts
are not evidence of an actual ChatGPT model conversation. Source17-tool workflows and guarded
MCP readback are verified; the owner's live ChatGPT client discovery/consent is a rollout step.

## Consolidated release gates

- [x] Complete relevant suites: app1013,bridge775,ledger13; no original R1/R2 guard weakened.
      Worker/public-config dry-run1888.10KiB/gzip353.80; disabled-config1895.36KiB/gzip354.44,
      no upload. The two bundles differ only in138source comments and1module-path label.
- [x] Fresh independent integrated review after TASK118 rework: Spec61/61 and Standards PASS.
      Initial three findings plus deterministic duplicate-fixture correction independently closed.
- [x] Real-network representative Free capacity proof, qualified telemetry, cleanup independently verified.
- [x] Repaired-client sealed-backup compatibility:25rootfields,0existing leaves changed/removed,
      zero writes; canonical library77recipes/12flavors. Actual stale-save probe4freezer+fact1PASS.
      Real SW reinstallation/offline test preserves ready-food facts/counts and repaired code.
- [x] Existing Wrangler account/permissions reused; active3-permission IAM role/direct binding
      and live binding names verified. Sealed values stay sealed; authenticated rollout smoke
      must confirm the live canonical target before household writes.
- [x] Firebase Spark and Cloudflare Free retained; no TTL or paid service enabled.
- [x] OAuth owner/client/scope requirements consolidated; existing secrets/KV preserved, expanded
      write consent requires owner confirmation at rollout. No new Cloudflare token/role needed.
- [x] Repository REST dependencies checked; no app/automation caller found. External-client absence
      remains an agent verification gate under D-102. If inconclusive retain the token; no repeat
      policy question and no token changed during preparation.
- [x] Sealed private backup/checksum and full-field compatibility pass; refresh at writer pause.
      Compatible repaired client floor and bridge containment preserve data/ledgers/namespace.
- [x] Production smoke is signed-out or authenticated read-only. Production write/undo smoke
      remains excluded unless separately explicitly authorized, even for no-op ledger writes.
- [x] Independent final artifact audit GO: canonical Git hashes, compatible floor, dry-run bundles,
      sealed-backup fields/counts and unchanged runtime/test/config across main-history merge.
- [x] After V2 technical readiness, smallest useful V3 plan prepared in MEAL-PREP-V3-PLAN.md.
- [ ] Owner explicitly approves production merge/deployment; no approval inferred from development.

## Current operational evidence and exact rollout hold

Live IAM readback2026-12-03 confirms the existing custom role is active with exactly
datastore.entities.get/create/update, one service-account binding and no permission expansion.
The bulk methods reuse these permissions; no paid plan, TTL or additional role is needed.
Existing Wrangler credentials successfully deployed/retired only isolated test resources.
Firebase Spark and Cloudflare Free remain fixed. Owner already confirmed Free in the dashboard;
do not request billing permissions or another token merely to repeat that check.

The production app and repository automation contain no legacy bridge REST-token dependency
in app.js/index.html/.github/scripts/shared. This does not prove an external client does not
exist. Before retirement, establish current external REST usage from metadata where available;
if that cannot resolve it, retain the token pending evidence; do not ask the owner to choose the
retirement policy again (D-102). Do not rotate/delete it during preparation: ordinary secret
changes can deploy immediately. Stage retirement in the approved release version and verify
read-only REST refusal while OAuth/MCP reads remain available after approval.

Wrangler4.169.0 versioned secret deletion uses versions/latest without a selectable base version.
The first SQLite class must also be provisioned by deployment: versions upload alone does not
apply that lifecycle change and the new BRIDGE_COMPUTE binding can fail100406 before provision.
Therefore do not use the earlier upload-only staging sequence for this first release.

After approval, disable Workers.dev/previews and verify disabled readback plus absence of other
routes/custom domains. Deploy the pinned reviewed candidate using a private otherwise-identical
configuration with workers_dev:false and preview_urls:false. This applies the approved lifecycle
change while the endpoint remains unavailable; ordinary deployment must not reenable it. Inspect
the new SQLite namespace, code, bindings and disabled readback. Preserve its version ID as the
same-lifecycle pre-retirement checkpoint, including the existing encrypted secret binding. Enable
Workers.dev temporarily with previews:false and verify actual authenticated OAuth/MCP reads,
owner/canonical target and scopes BEFORE token removal. Confirm no active REST dependency using
available integration/route-usage evidence; missing evidence does not prove absence. If uncertain,
retain the token. After successful OAuth/dependency checks, disable endpoints again and verify
readback. Prevent intervening uploads, then run `wrangler versions secret delete BRIDGE_API_TOKEN`.
Inspect the returned undeployed version
and activate THAT version with `wrangler versions deploy <returned-version>@100` while disabled.
Verify code/bindings/token absence, then explicitly enable Workers.dev with previews:false and
smoke. If retirement breaks OAuth, disable traffic and restore the verified same-lifecycle
pre-retirement version with its retained secret binding, inspect/readback, then reenable. If that
version cannot be selected safely, do not retire; use containment/forward repair. No inventory
restoration or pre-DO rollback. The app continues directly against Firebase during bridge outages.

Deleting first can derive from old code; omitting a secrets-file entry preserves the secret.
Never use ordinary secret delete for staging. No lifecycle-crossing rollback to the pre-DO version
is promised. This sequence is preparation only, not authorization to execute it.

TASK-066's historical incomplete provisioning evidence is retained, not reconstructed or marked
passed retroactively. It does not alone veto a newly audited release. Current IAM, identity,
bindings, canonical backup, review, capacity and rollout evidence are the relevant gates.

## Data-safe containment and rollback

The already published app keeps operating directly against Firebase. Historical rollback tag
app-rollback-final-build-day lacks TASK118 and is NOT a V2-compatible fallback. The private frozen
compatible-floor-d5ccca0-git package retains the exact repaired client and changes only SW cache to
meal-prep-v9-v2-floor; real update/cache-hash/offline preservation tests pass. It is a known repaired
floor for reinstallation/forward repair, not a claim that an older unsafe reader becomes safe.
Its nine hashes are pinned in MEAL-PREP-V2-MANIFEST.json. Never restore a stale inventory snapshot
to undo a release. Refresh the sealed canonical backup only at the approved rollout window and
retain checksums/field-complete compatibility evidence privately.

Manifest release hashes use canonical Git blob bytes, matching Pages publication. Windows
worktree CRLF hashes are recorded separately as tested-checkout evidence; do not compare those
against served LF assets or silently normalize a failed production hash comparison.

After V2 writes, the old two-tool production bridge and pre-workflow source are not approved
post-write rollback targets: they do not include every new safe-undo guard. On a serious bridge
mismatch, stop new bridge traffic using the verified Workers.dev availability-disable sequence,
retain Firestore, request ledgers, OAuth KV and the DO namespace, and forward-repair from the
pinned reviewed source. In-flight uncertain writes may have committed; never retry with a new
request ID or rewind household data. Resume only after the same request IDs replay safely and
readback matches canonical state. Isolated controllers verify disable/readback and resource
cleanup; no production containment or namespace deletion is authorized now.

An actual rollout must preserve owner/Access identity, existing OAuth KV, all secrets and
HOUSEHOLD_TIME_ZONE, provision only the approved SQLite BridgeCompute class, refresh client
tool discovery, and have the owner confirm expanded write authority through the corrected
consent flow. A read-only grant needs write-scope consent; an older write grant whose consent
described append-only ready food must not be treated as evidence of informed V2 consent.
After approval, begin with unauthenticated refusal/discovery and authenticated read-only
checks. Even a no-op write creates a ledger record, so a controlled write/undo smoke needs
explicit production-write authorization or must remain in the isolated synthetic environment.

The current household library is preserved. Cookbook PDFs, extracted recipes, private snapshots,
tokens and diagnostic secrets must remain outside this repository.

## Approval-window execution order

1. Pause household writers, refresh the sealed canonical backup and verify checksums. Preserve
   request subcollections and photos in place; a user-document snapshot is not their full backup.
2. Publish the independently repaired client first, verify served asset hashes and service-worker
   update, and reload participating clients. Old active clients retain the reproduced stale-save
   defect; bridge activation must wait for their refresh. No inventory snapshot restoration.
3. Disable/verify all public bridge entrypoints, provision/inspect the candidate with endpoints
   disabled, verify OAuth on the candidate while its legacy token remains, preserve a selectable
   same-lifecycle checkpoint, then disable again and stage conditional token retirement. Activate only the inspected returned version
   before reenabling Workers.dev as above. Preserve OAuthKV contents, identity secrets and
   canonical UID; add only the reviewed SQLite binding and Asia/Manila setting. No paid plan/TTL.
4. Verify unauthenticated refusal/discovery and authenticated read-only inventory/ready-food state.
   Refresh client discovery and confirm the expanded write authority through corrected consent.
   Reuse existing owner sign-in; no new Cloudflare credential or permission is needed.
   Even no-op writes create ledger records: any production write/undo smoke requires explicit
   production-write authority, otherwise retain the isolated synthetic workflow evidence.
5. On mismatch stop bridge traffic, preserve all canonical data/ledgers and forward-repair from
   the pinned reviewed source. Keep the client safety/sync repair as the compatible rollback floor.

## Remaining owner actions

- Legacy REST retirement policy is permanently approved under D-102; no repeat decision request.
  Agent must establish no active dependency and verify candidate OAuth/rollback first. If evidence
  is inconclusive, retain the token rather than infer clearance or revoke prematurely.
- Close household app tabs/PWAs and explicitly approve the app/main publication plus the bounded
  bridge rollout/outage. Approval must be current; old app-only approval does not authorize V2.
- After deployment, reuse the existing owner sign-in to refresh ChatGPT discovery and confirm
  expanded write consent. No new Cloudflare token or billing permission is required.

The agent performs backup refresh, merge/publication, disabled-endpoint provisioning, inspected
versioned token retirement, availability restoration and read-only smoke only after that approval.
No authenticated production inventory mutation is part of this prepared smoke procedure.

## Final hosted verification

Workflow47177545388 succeeded at6e59412: fresh Linux candidate1013passed; published-app155passed,
4existingnotification-permission skips. It did not deploy V2. Later D-102 edits are documentation
only and leave reviewed runtime/tests/config unchanged.
