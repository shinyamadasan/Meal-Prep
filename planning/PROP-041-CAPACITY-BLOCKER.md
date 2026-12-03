# PROP-041 historical capacity failure — resolved for measured V2 workload

2026-12-03 update: retain the evidence below as the failed ordinary-Worker architecture record.
V2's approved Durable Object placement and request-local I/O repair now pass fresh independent
actual-Free evidence review: valid100-read batches/1000lots use2/1externalfetches cold/warm;
write/mixed batches use at most4, and front/DO controls reproduce50externalfetch enforcement.
See planning/MEAL-PREP-V2-RELEASE.md for qualifications and exact source attribution. This closes
the measured hosting blocker, not production approval. TASK118 client sync repair and final
integrated verification/operational gates still hold release. No historical failure is erased.

## Original ordinary-Worker verdict

The current full-inventory, single-request Worker architecture does not reliably satisfy Workers
Free for its accepted inventory contract. This is the owner's architectural stop condition, not
a request for another routine optimization approval. Production merge/deployment remain held.

## Decisive evidence

The final fixture used1,000 synthetic lots, actual provider OAuth/PKCE/JWT and MCP handlers, and
preencoded fake Firestore reads. It contained no production data, credentials, KV or service
bindings. The measured read path performed no fake commits or fixture-generation work.

After four setup/authentication requests, thirty identical full-inventory reads succeeded. The
31st read (`large-read-steady-30`) returned HTTP503 with Cloudflare's explicit **Error1102:
Worker exceeded resource limits**. The runner stopped immediately:35 total requests, within its
100-request bound. Authenticated adaptive GraphQL metrics account for35 requests and one
`exceededResources` error. Successful-read CPU groups were roughly62–97ms, well above the
documented10ms Free request budget. The generic resource error is not represented as a precise
per-helper CPU trace. [Workers limits](https://developers.cloudflare.com/workers/platform/limits/).

The fixture is inside the current uncapped inventory model:1,000 names,247 history-bearing lots,
248251 plain-JSON bytes,458953 REST-wire bytes and993143 MCP-response bytes. Applying Google's
published storage-size formula to these exact synthetic fields gives251423 document bytes,
below1MiB; index storage is separate. This is a source-derived calculation, not a production write
or managed-backup test. [Firestore storage sizing](https://firebase.google.com/docs/firestore/storage-size).

This proves failure for an accepted larger inventory workload. It does **not** claim that the
household's present inventory failed. Successful smaller or intermittent requests can use CPU
rollover; they are insufficient evidence of reliable headroom for the accepted contract.

## Completed engineering

- Shared one-evaluation safety results and synchronous bounded primitive reuse; no retained lot
  verdicts, altered safety thresholds or changed registration/write guards.
- Startup reuse of static MCP definitions/JSON schemas; fresh server/callback/auth context for
  every request, with original Zod validation.
- Validated timezone formatter-instance reuse; no cached dates, offsets or verdicts.
- Tool responses stream without redundant clone/parse, while preserving discovery metadata,
  valid mixed legacy batches, SDK8KiB validation and the original await-commit contract.

Final relevant suites: app976/976, bridge721/721, ledger13/13 and recipe Worker9/9. Independent
safety229, MCP116, calendar13 plus3031 output/error comparisons, and corrected streaming130
targeted checks passed. Complete baseline safety and15-tool oracles were independently reproduced.
An initial streaming timing regression (717/718) was repaired; the existing failing assertion was
not weakened. All source changes remain on held development; no feature/Phase3/UX work was added.

The production Worker offline dry-run passes1859.19KiB/gzip347.63KiB. The final diagnostic full
bundle startup was168ms, below1second; this is not an exact production cold-entry measurement.
The fixture directly initializes the provider, whereas the production default entry loads it
lazily. That qualification does not explain away the later repeated warm-read failure, and no
production cold-path acceptance is claimed. Functional45-case and varied/steady53-case OAuth/MCP diagnostics passed,
but their CPU samples still lacked headroom; the final steady read test reproduced enforcement.
Stop additional helper/cache patches: full decoding, safety evaluation and MCP result serialization
still scale with the entire inventory. Valid legacy HTTP batches can multiply this work.

## Smallest architectural choices

1. **Recommended route to validate: SQLite-backed Durable Object computation.** Keep Firestore
   canonical and preserve the MCP surface, atomic CAS/request ledger, undo and owner authorization.
   This adds one class/binding/namespace. SQLite Durable Objects are available on Workers Free;
   their limits page documents a larger CPU window. A bounded isolated Free proof is required
   before claiming it solves this workload; no paid plan or new production resource is approved.
   [Free availability](https://developers.cloudflare.com/durable-objects/platform/pricing/),
   [limits](https://developers.cloudflare.com/durable-objects/platform/limits/).
2. **Retain the ordinary Worker with pagination and bounded continuation planning.** Preserve
   complete inventory access and one final guarded atomic commit. This changes the MCP workflow
   and requires explicit snapshot/revision, replay and continuation semantics. Pagination must also
   prove the remaining document-decode cost fits. Do not silently cap/drop lots or reduce safety.

Ordinary Worker-to-Worker service bindings are not a documented escape from the CPU budget.
Neither alternative is a paid upgrade or permission to deploy. The decision is compute placement
versus a changed MCP workflow; routine implementation/diagnostics remain authorized afterward.

## Cleanup and production hold

The final temporary Worker was disabled/read back, deleted (HTTP200), then verified absent
(HTTP404/code10007). A final audit verified all five diagnostic Worker names absent. Production
settings, workers.dev/preview configuration and deployment metadata match the captured originals.
Diagnostics did not modify production inventory, secrets, billing, namespace contents or source
deployment. This is not a claim that normal household use made no changes during the same window.
Existing authorized minimal IAM preparation is documented separately in the release
checklist; diagnostics added no permissions. No diagnostic infrastructure remains.

Sanitized manifests/results and synthetic fixtures are retained privately under
`C:/Users/DevLabs-Test/.mealprep-release-private/20261202`: `large-request-budget.json`,
`large-graphql-metrics.json`, `large-cleanup-result.json`, `final-isolation-cleanup-audit.json`,
`synthetic-firestore-size.json`, and `e2e/stream-final-runtime-raw-manifest.json`. Operator tokens
were never included in the test Worker or public evidence. Runtime pin/manifests are recorded in
the consolidated release checklist after the held source checkpoint.

Independent architecture audit confirms **NO-GO for the current architecture** and recommends
the two choices above. No further performance patch or production release is inferred approved.

Held runtime pin: `9de34e37723fbebcfa73fe9e5c2b20a473156a60`; Worker manifest `a352a50ae97d46b6a23bc33ae6404119e3d89f25e63a67d4b63d39e63f391e51`.
This records the failed-capacity candidate for reproducibility, not release authorization.

## Disposable Durable Object follow-up

TASK-112 tests the recommended direction without permanent integration. Free SQLite class
creation succeeded;53 representative requests and94 large requests passed, including90
successive1,000-lot reads. Namespace/Worker removal and unchanged production metadata were
independently verified. The DO CPU datasets remain empty, so class-specific headroom and the
full release capacity gate are not proven. See [qualified proof results](PROP-041-DO-PROOF.md).
The recommendation remains Durable Object compute with Firestore canonical; architecture
selection and subsequent integrated verification remain necessary. Production stays NO-GO.
