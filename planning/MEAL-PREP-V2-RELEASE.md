# Meal Prep V2 — conversational inventory release record

Status: development, no release approval requested. Production app continues independently.
Release blocker TASK-118: actual stale app transaction reproduced ready-food4freezer becoming
6fridge while retaining its consumption fact. This is a confirmed synchronization defect, not a
capacity/test-only issue. V2 release is held for the necessary client repair and fresh review.
Source556c34b's earlier green suites do not cover this newly exposed requirement.
Owner authority: GOAL — Meal Prep V2: Effortless Conversational Inventory, 2026-12-03.

## Recovered baseline

V2 starts from integrated `origin/prop041-release-repairs`
`8b32fd89a518d1b45a3c9ad583923639098e1db7`, retaining completed PROP-041 Phase1/2,
TASK109/110 safety/synchronization repairs, TASK111 optimization and TASK113 Durable Object
integration. `origin/main` `9921ff792e5d89ed0abb29363621bad50483c9ee` has the released app but
older MCP code. Its app runtime matches the integrated baseline; do not recover MCP from main.
The five accepted navigation smoke corrections from `0580bbd` are retained separately.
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

Request-scoped I/O coordination is being evaluated before additional production infrastructure:
coalesce token/user reads, batch request-ledger reads, avoid redundant result computation,
preserve guarded mutation commits and independent no-op request outcomes. Read state and
authorization cannot persist across requests; original safety checks remain authoritative.

Proof must cover cold100reads/1000lots,51no-op writes,49undos, mixed/discovery batches,
duplicates/reused IDs, malformed data, external CAS races, account/scope isolation and restart.
Local fetch counts establish bounds but not Free hosting capacity. Isolated cloud tests must
traverse real external HTTP to a synthetic backend; every original backend call must count as
an actual outgoing fetch. No production data or credentials in test Workers. Preserve denied
and failed tests, freeze manifests, cap requests and verify deletion/namespace cleanup.

## Workflow evidence still required

Use actual MCP tools against synthetic household state for all seven owner examples. Distinguish
purchase delta from absolute correction and consumption. A low-stock statement must not invent
a quantity. Verify safe original storage history, atomic writes, replay, refused writes leaving
IDs unspent, legitimate concurrent app updates, undo and plain readback. Tool-level transcripts
are not evidence of an actual ChatGPT model conversation; qualify what was tested.

## Consolidated release gates

- [ ] Complete relevant bridge/app/ledger suites and deployment dry run after TASK-118. Prior source556c34b:
      independent775bridge,992app,13ledger; production-config dry run compiled without upload.
- [ ] Fresh independent integrated review after TASK-118. Prior source review both axes passed. Earlier malformed-wire defects
      fixed and independently rechecked. Final cloud/evidence review remains required.
- [ ] Real-network representative Free capacity proof, qualified telemetry, cleanup verified.
- [ ] Verify repaired app compatibility after TASK-118. Prior app/shared runtime byte-identical to main; ChronaSense ledger13pass and SDK
      scenarios retain77recipe/12flavor sentinels plus unrelated household fields.
- [ ] Existing Wrangler account/permissions reused; actual deployment IAM/bindings verified.
- [ ] Firebase Spark and Cloudflare Free retained; no TTL or paid service enabled.
- [ ] OAuth owner/client/scope/authentication requirements consolidated; secrets remain private.
- [ ] Legacy REST dependencies checked before approved token retirement; no premature rotation.
- [ ] Fresh private backup procedure and post-write-compatible rollback/containment verified.
- [ ] Final production smoke checklist uses synthetic or explicitly approved data only.
- [ ] Only after V2 is independently release-ready, smallest useful V3 plan prepared.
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
if that cannot resolve it, consolidate the single owner dependency confirmation with release
approval. Do not rotate/delete the production REST secret during preparation: ordinary secret
changes can deploy immediately. Stage retirement in the approved release version and verify
read-only REST refusal while OAuth/MCP reads remain available after approval.

TASK-066's historical incomplete provisioning evidence is retained, not reconstructed or marked
passed retroactively. It does not alone veto a newly audited release. Current IAM, identity,
bindings, canonical backup, review, capacity and rollout evidence are the relevant gates.

## Data-safe containment and rollback

The already published app keeps operating directly against Firebase. Its verified code-only
rollback tag remains app-rollback-final-build-day; never restore a stale inventory snapshot to
undo a release. Refresh a sealed canonical backup only at the approved rollout window and
retain checksums/field-complete compatibility evidence privately.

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
tool discovery, and obtain write-scope owner consent if the existing grant is read-only.
After approval, begin with unauthenticated refusal/discovery and authenticated read-only
checks. Even a no-op write creates a ledger record, so a controlled write/undo smoke needs
explicit production-write authorization or must remain in the isolated synthetic environment.

The current household library is preserved. Cookbook PDFs, extracted recipes, private snapshots,
tokens and diagnostic secrets must remain outside this repository.
