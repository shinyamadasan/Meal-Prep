# Meal Prep V2.1 — authoritative AI data access

Development only. No production merge/deployment approval. TASK120 is the execution contract.
Owner cancels the standalone V3 intelligent cooking/grocery assistant: ChatGPT performs reasoning
and personalization; Meal Prep supplies authoritative existing data and validated actions.

Recover from463a98c/main967242f runtime, retaining all17accepted V2 tools and deployed Worker
162d32de. Prior ready-food read recovery is accepted with unattributed cause; no reopen without
recurrence. D102 retains the legacy REST token because external usage clearance remains unverified.
Do not request extra permissions or retire it as part of this feature.

## Candidate gates

- [ ] Exactly3new bounded readonly tools; original17metadata/contracts retained.
- [ ] Existing records only; no invented author methods, time values, safety clocks or stock.
- [ ] Pure shared shopping projection parity, no generator/replenishment or data writes.
- [ ] Strict capability masks, no unrelated source/ledger leak, request-local argument-aware reuse.
- [ ] Revision/updateTime/day-aware pagination, byte budgets, malformed/oversize/duplicate handling.
- [ ] Early actual-SDK capacity and representative isolated Free evidence/cleanup if authorized
      access permits; no production credentials/data in diagnostic Workers, no paid services.
- [ ] Six owner acceptance questions supported by authoritative read transcripts with no server
      recommendation engine. Distinguish tool evidence from actual model conversation.
- [ ] Complete relevant tests/dry run and fresh independent reviews pass without weakened guards.
- [ ] Frozen source/artifact manifest and compatible deployment/rollback/owner consent checklist.
- [ ] Final owner approval before any production merge/deployment. No follow-on features.

Embedded Firestore arrays still require reading a selected whole field internally. Bounded MCP
pagination controls returned data/serialization, not server-side Firestore row pagination or
different billing semantics. Recipe contents remain private canonical data, never test fixtures.

Capacity reference checked2026-12-03: Cloudflare documents Free Workers at10ms CPU,128MB and
50external subrequests per invocation, with a separate30s default Durable Object CPU allowance.
These are platform limits, not measured headroom. The accepted front/DO placement remains;
local timings do not prove either budget. Sources:
[Workers limits](https://developers.cloudflare.com/workers/platform/limits/),
[Durable Object limits](https://developers.cloudflare.com/durable-objects/platform/limits/).

## Controlled release checklist (not release authorization)

Pre-development production baseline2026-12-03: read-only Wrangler deployment/version inspection
confirms162d32de at100%, existing BridgeCompute/OAuthKV, household timezone and seven secret names.
Normal existing CLI OAuth succeeds; no credential-file access or new login. The credential-free
release-readiness-smoke against immutable main967242f passes its six asset hashes, four denied
unauthenticated paths and two OAuth metadata checks. This is public boundary evidence only,
not authenticated household readback or a claim that all published assets were rechecked.

Dependency qualification: builder reports two high advisories on unchanged pinned MCP server2.2.0.
Do not call npm audit clean. The upstream
[shared transport advisory](https://github.com/advisories/GHSA-jm63-cq47-j5jp) explicitly excludes
createMcpHandler with a fresh-server factory; existing handleMcpRequest creates that factory inside
each exchange. The [validation-memory advisory](https://github.com/advisories/GHSA-46jr-4wx8-v453)
documents lowering maxRequestBodySize as the workaround without an upgrade; this bridge already
sets8192bytes and places OAuth before SDK dispatch. Independent review must verify those conditions
remain true. No dependency upgrade or claim of eliminating every denial-of-service risk is implied.

Engineering must complete and attach evidence before asking for final approval:

- [ ] Integrate the isolated TASK120 commit on the V2.1 development branch; preserve the exact
      original seventeen tool definitions and existing OAuth read/write boundaries.
- [ ] Record source SHA, package locks, shared browser asset hashes and Worker dry-run artifact
      hashes. Run complete app, bridge and ledger suites, then independent Standards/Spec review
      against the fixed base. Resolve findings and review the final integrated source.
- [ ] Record six synthetic tool transcripts, strict privacy masks, zero-write assertions, bounded
      pagination and worst supported response/fetch results. Hosting evidence must distinguish
      actual external HTTP from mocks and identify any synthetic OAuth-KV qualification.
- [ ] Remove every temporary diagnostic Worker/namespace and verify production version/bindings
      unchanged. Record cleanup, Free plan and no paid-service changes.
- [ ] Confirm compatible rollback source includes D101 ready-food synchronization safeguards,
      original seventeen tools, the same existing OAuthKV/secret bindings and DO lifecycle.
      Revert new shared app assets together with their script ordering and cache generation.
      Never roll back household data or use an old unsafe app reader.

Only during an explicitly approved production release:

- [ ] Check owner apps are closed and no independent release changed main/production. Rebase or
      integrate only if necessary, rerun affected gates and record the final candidate identity.
- [ ] Refresh and checksum a canonical backup using existing authorized access, outside the
      repository. Verify all root fields and preserve recipe/flavor counts, inventory, prepared
      stock, tombstones and request/consumption evidence. Do not overwrite current household
      data with a snapshot. If backup authentication is unavailable, explain that exact blocker.
- [ ] Inspect and retain a selectable same-lifecycle Worker rollback version, configuration,
      OAuth bindings and compatible app artifact. Do not delete DO/OAuth storage or reset grants.
- [ ] Merge only the approved source, publish coordinated shared browser assets if changed,
      deploy the inspected Worker and verify artifact/configuration identity before acceptance.
- [ ] Public discovery/protected-resource metadata, denied unauthenticated access and unchanged
      scope enforcement must pass. Existing read OAuth grants should work without reconnection.
- [ ] In the owner's existing ChatGPT connection discover twenty tools; read inventory and ready
      food, one recipe search/detail, flavor/prepared stock and shopping list. Check saved methods,
      missing-time labels and stock/classification readback. No inventory mutation is a smoke test.
- [ ] Verify existing write authority with an unchanged dry-run preview only, retaining requestId
      protections. Never create synthetic household meals or consumption facts in production.
- [ ] D102 remains conditional: existing repository checks do not prove absence of external REST
      callers. Retain the token unless available authorized evidence clears that gate; no broader
      permission, new token or repeat policy decision. If cleared, follow D102's inspected
      versioned retirement and same-lifecycle rollback procedure, then recheck OAuth and REST401.
- [ ] On failure, contain bridge traffic and restore the inspected compatible artifact/version;
      retain canonical data and report uncertain writes rather than retrying under new IDs.
- [ ] Consolidate production verification, access instructions and any qualified evidence; freeze
      feature development. No V3 implementation or UX changes follow this release.
