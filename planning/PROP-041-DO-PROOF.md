# TASK-112 — disposable Free Durable Object proof

Purpose: test the recommended compute placement without approving permanent architecture
integration. Firebase remains canonical. Production release is held.

The private proof wraps the frozen TASK-111 production entry and OAuth/MCP handlers in one
temporary SQLite-backed Durable Object. Backend records, signing identities, KV and Firestore
responses are synthetic. External fetch has no real-network fallback. Existing operator OAuth
credentials remain in the controller and are not uploaded.

Fresh independent Codex preflight review passed after pinning the two imported test-support
dependencies and bounding API/telemetry calls to20seconds. Ten diagnostic artifact hashes and
24 runtime/support hashes were checked. The controller refuses a preexisting Worker name and
deletes only its new namespace using the documented deleted-class tombstone before deleting
the Worker. Both live and retirement configurations passed offline validation.

Local results: representative53requests PASS; large94requests PASS. An earlier large local
run was interrupted at63requests when the operator stopped the server; it is not product
failure evidence. The completed rerun is retained separately.

Cloud results: representative53requests PASS; large94requests PASS, including90 successive
1,000-lot reads. No Error1102 or functional failure occurred. The class was confirmed SQLite.
Startup reported73ms. Both request budgets were enforced. Representative CAS/replay/undo and
restored-quantity assertions use100lots; the1,000-lot sequence primarily establishes reads.

Cleanup completed successfully: class retirement accepted, namespace set restored from zero
to zero, temporary Worker DELETE200 followed by404/code10007, and production settings,
deployments and subdomain metadata byte-identical before/after. No permanent resource remains.

Worker analytics returned158requests, zero errors and a maximum per-group CPU P99 of3.131ms.
That is not an overall percentile or Durable Object CPU measurement. The Durable Object
invocation dataset returned zero groups after40seconds of ingestion allowance. Subsequent
read-only account-wide historical queries without the namespace filter also returned empty
invocation and periodic CPU datasets. Empty telemetry is not proof of zero cost or errors.
Cloudflare documents ingestion delay and sampling; no permissions or billing were changed.

Fresh independent result review: functional/isolation/teardown evidence PASS; the class-specific
CPU/headroom acceptance remains INCOMPLETE. Production concurrency, restart behavior, maximum
writes at1,000lots and real KV/network performance remain integration verification requirements.
The proof supports the recommended architecture direction, not production GO or complete C5.
Permanent architecture integration remains an owner decision.

Primary telemetry documentation:
https://developers.cloudflare.com/durable-objects/observability/metrics-and-analytics/.

Evidence: cloud-result.json, cloud-metrics.json, metrics-followup.json,
metrics-followup-periodic.json, run-diverse-1796241428778.json and
run-diverse-1796241450131.json; reviewed-manifest.json and runtime-manifest.json.

Private evidence directory:
`C:/Users/DevLabs-Test/.mealprep-release-private/20261202/do-proof/`.

Limitations: in-memory KV and preencoded fake Firestore avoid production data and credentials;
they do not establish real KV/network latency, end-to-end subrequest behavior or production
concurrency. Any permanent candidate still needs integration review and release gates.
