# MCP held separately — final build day

Verdict: **NO-GO for MCP deployment. This does not block the app release.**

TASK-113 integrates the approved SQLite Durable Object compute placement with Firestore
canonical, per-request OAuth execution context and explicit zero automatic stub retries.
Fresh source review passed6 delegation tests plus128 security/safety/ledger/undo/household
checks. Builder full bridge suite727/727 and deployment dry-run passed.

Corrected isolated actual-entry cloud proof passed70 representative requests, including
1,000-lot maximum preview/write/replay/refusal/undo, and94 large requests including90
successive1,000-lot reads. Response markers verified the front entry and compute path.
Namespace retirement, Worker deletion, restored namespace set and byte-identical production
metadata were verified. DO CPU datasets remained empty;83 tail events were stateless only,
so neither DO CPU nor memory headroom is claimed.

## Decisive remaining coverage failure

The SDK accepts100 inventory calls in an8,191-byte legacy batch. A bounded local actual-entry
test returned all100 results (1,000lots each),99,314,390 response bytes and200 synthetic fetches.
The source independently confirms every read calls Firestore. Even a warm access token leaves
at least100 external reads in the same DO invocation. Synthetic fetch does not enforce this
real-network ceiling. This is not an observed production failure or proof of memory exhaustion.

Cloudflare applies Workers limits to Durable Objects. Free permits50 external subrequests per
invocation; the1,000 internal-service allowance and DO CPU window do not exempt Firestore reads.
Fresh independent final capacity review confirmed **HOLD**. Do not discard results, narrow valid
batches, weaken safeguards, buy capacity or continue architecture work at the app's expense today.

Primary sources:
- https://developers.cloudflare.com/durable-objects/platform/limits/
- https://developers.cloudflare.com/workers/platform/limits/
- https://developers.cloudflare.com/changelog/post/2026-02-11-subrequests-limit/

## Evidence and containment

Private evidence: `C:/Users/DevLabs-Test/.mealprep-release-private/20261202/task113-observed/`,
including capacity-coverage-audit.json, cloud-result.json, frozen manifests and local/cloud reports.
The preceding integrated attempt stopped at4requests with an unattributed platform-style404;
its logs lacked provenance and tail sampling argument was invalid. It was cleaned up. The
corrected attempt preserved that failure and passed with explicit front/compute provenance;
no production routing repair was inferred from the original404.

There is no production DO namespace to roll back: production was not deployed. For any future
approved rollout, preserve Firestore/OAuth KV and request ledgers. A pre-Phase2 Worker is not a
safe post-write rollback target. Contain bridge traffic and forward-repair if needed; do not
restore stale inventory or assume reverting Wrangler config deletes a provisioned namespace.
Class deletion requires an explicit approved tombstone after checking dependencies.
