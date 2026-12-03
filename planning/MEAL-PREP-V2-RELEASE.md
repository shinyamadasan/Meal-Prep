# Meal Prep V2 — conversational inventory release record

Status: development, no release approval requested. Production app continues independently.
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

- [ ] Complete relevant bridge/app/ledger suites and deployment dry run on pinned candidate.
- [ ] Fresh independent Codex review; all must-fixes repaired and independently rechecked.
- [ ] Real-network representative Free capacity proof, qualified telemetry, cleanup verified.
- [ ] Compatibility with current app and ChronaSense; existing77recipes/12flavors unaffected.
- [ ] Existing Wrangler account/permissions reused; actual deployment IAM/bindings verified.
- [ ] Firebase Spark and Cloudflare Free retained; no TTL or paid service enabled.
- [ ] OAuth owner/client/scope/authentication requirements consolidated; secrets remain private.
- [ ] Legacy REST dependencies checked before approved token retirement; no premature rotation.
- [ ] Fresh private backup procedure and post-write-compatible rollback/containment verified.
- [ ] Final production smoke checklist uses synthetic or explicitly approved data only.
- [ ] Only after V2 is independently release-ready, smallest useful V3 plan prepared.
- [ ] Owner explicitly approves production merge/deployment; no approval inferred from development.

The current household library is preserved. Cookbook PDFs, extracted recipes, private snapshots,
tokens and diagnostic secrets must remain outside this repository.
