# PROP-041 Phase 1 + Phase 2 — consolidated release plan

**2026-12-02: PREPARATION COMPLETE / CURRENT CANDIDATE NO-GO. No release approval, merge,
upload, deployment, permission/secret/billing change or production inventory mutation.**
This supersedes `PROP-041-P1-RELEASE.md`. All gates below apply to the final named candidate,
not an older phase checklist. Runtime assessed: `895022ff5bcb77999f6258e7eadea0937399b667`;
comparison main: `0aaa27064dfa05039a77adf0f2574b62dfaf5a89`. Neither is proof of current live bytes.

## Recommendation and current blockers

Prefer **one combined release train after integrated review and operational gates pass**:
one Pages app publication, followed by one bridge Worker traffic activation and one client schema
refresh. These are two deployment surfaces, not an atomic deployment. Phase 2 is built on Phase 1;
both use the same guarded request ledger, OAuth namespace and shared safety module. A separate
Phase 1 launch would add another intermediate app/Worker/tool-schema combination without removing
the previously reproduced sync defect. A split is a fallback only if a newly evidenced resource/compatibility
problem requires reducing scope, with a separately tested candidate and explicit approval.

**Do not release the current combined candidate, and do not infer that Phase 1 alone is safe.**
The original R1/R2 assertions now pass unchanged on the repaired candidate. Complete builder gates:
976 app tests, 696 bridge tests, 13 ledger checks and 9 recipe-import Worker tests pass; deployment
dry-run passes. Fresh independent integrated Standards/Spec review is **PASS**: app976, bridge696 and ledger13 independently rerun. These local
results do not prove live configuration, Free-plan CPU capacity, backup or rollback readiness.

| Gate | Local result | Consequence / current state |
|---|---|---|
| R1: stale app transaction vs newer chat pantry update | TASK-109 at 54d3d37 passed fresh independent Standards and Spec. Confirmed-read/cache baselines merge disjoint edits and visibly retain ambiguous conflicts; stock/history, retries, in-flight edits, offline deletes, restore/undo, string IDs and obsolete-read ordering have regressions. | Repaired in development; included in 895022f. Final integrated review PASS. Unknown-baseline conflicting offline copies require explicit comparison rather than a timestamp guess. |
| R2: strict meat safety in app vs bridge | TASK-110 shares the existing name/context engine and shortest ground clock, including stricter variety intersections, without new words. Original Pork mince gate and four ground/minced-liver variants pass. Existing write eligibility/refusal and ready-food rules remain separate and preserved. | Repaired in development; 976/696 full gates green. Fresh independent review of integrated 895022f PASS; no release authorization. |
| R3: rollback/old-client semantics | Both clients preserve new fields through local save/reload. However a carried two-day preparation clock is expired in the new app on the next day while prior main calls it usable. | Preserving JSON fields is not semantic compatibility. Do not run old clients against history-bearing records or blindly roll the app back after Phase 2 writes. |

R1/R2 fixes change app sync/safety paths beyond D-090's unchanged-rule extraction allowance.
The owner approved the bounded exception on 2026-12-02: TASK-109/110 implement only these repairs
and necessary support, with fresh independent Codex review and integrated verification. Additional
features, MCP Phase 3 and production redesign remain deferred. The UX prototype stays separately
available at `ux-consolidation-prototype` / reviewed head `c19a6ef`; it is not part of this release.

## One checklist — prerequisites through acceptance

Status meanings: **BLOCKED** proven failure; **PENDING** not performed/verified; **SETTLED** existing
owner decision; **PREPARED** local procedure/evidence only. An agent can execute authorized steps
with existing access; only missing interactive login/consent and owner decisions require the owner.

| ID | Gate / action | Current state | Who / authorization |
|---|---|---|---|
| C1 | Repair only R1/R2, preserving the feature/Phase 3/UX freeze. Then independent review and all gates green. | **PASS — IMPLEMENTED AND INDEPENDENTLY VERIFIED** at 895022f. R1 independently accepted; original R1/R2 assertions pass unchanged. | Owner exception approved 2026-12-02. Agent builds and fresh Codex sessions review without intermediate approval. Release approval remains separate. |
| C2 | Name the final immutable candidate and runtime hashes; re-run combined app/Worker/ledger and compatibility gates after repairs. No unexplained failing tests. | **LOCAL GATES AND INDEPENDENT REVIEW PASS**: app 976, bridge 696, ledger 13, recipe Worker 9; dry-run passes. Exact Git-blob manifest below. Overall release remains NO-GO for unresolved operational gates. | Agent, local; no deployment permission needed. |
| C3 | Keep Firebase **Spark**, no Blaze, TTL, PITR, managed backup, scheduler or paid service. Keep logical 30-day undo expiry, retained request IDs and replay protection. | **SETTLED**, D-092 and current owner direction; no billing choice requested. | Agent must enforce. If free quotas fail, stop/optimize/reduce scope, never upgrade. |
| C4 | Verify actual current project/plan, effective service-account role/bindings, target UID mapping, active Worker/version, routes, Access policy, KV and secret **names**; capture metadata privately. | **PARTIAL**: current Google billing and expected bridge-role/direct-binding metadata verified below. Effective inherited access, actual Worker secret identity/target and Cloudflare state remain pending. | Agent read-only with sufficient existing auth; no inventory read needed for these control-plane checks. |
| C5 | Confirm free-tier capacity using representative cold/warm reads, maximum supported batch preview, serialization and OAuth flows; no production inventory writes. Check request/document/index sizes and current usage headroom. | **PENDING**. Local bundle fits; dry-run does not prove 10 ms request CPU or startup. | Agent local/profiling; any isolated cloud upload/execution needs explicit approval. No paid fallback. |
| C6 | Operator access: GitHub repo/Pages, Cloudflare account/Worker, Google/Firebase IAM and backup access; correct accounts, no broad new roles. | GitHub CLI authenticated; Pages source verified `main:/`, legacy build, HTTPS, latest built commit `0aaa270`. This is build metadata, not live byte proof. Existing Firebase login successfully reads project/billing/role/direct-binding metadata; backup/permission-change authority remains unverified. `gcloud` absent. Wrangler reports unauthenticated. | Agent checks existing access first. Owner supplies only genuinely missing interactive login/consent, through secure UI; never credentials in chat. No `--temporary` preview account workaround. |
| C7 | Decide REST policy. Recommended: retire legacy REST bearer access if no client is needed. Otherwise explicitly accept its missing safety/requestId/undo protections or defer release; do not silently add REST features. | **OWNER DECISION PENDING**; no current log audit proves absence of REST clients. | Owner identifies any client / selects policy; agent can inspect authorized metadata/logs without bodies or tokens. |
| C8 | Plan the **only** IAM addition, if still absent: `datastore.entities.create` alongside existing `.get` and `.update`. Verify effective binding and fixed-target paths; no delete/list/query/admin/predefined broad role. | **PENDING APPROVAL / EFFECTIVE-ACCESS AUDIT**: current expected custom role has exactly get/update, no create; one unconditional direct project binding. Inherited access and actual Worker identity still need verification. | Agent can apply after explicit permission-change approval using existing authorized operator access; not inherently a manual owner chore. |
| C9 | Validate unchanged OAuth issuer/resource/Access audience-owner mapping, pinned provider 1.2.1, `OAUTH_KV`, preview URLs disabled, and approved `HOUSEHOLD_TIME_ZONE=Asia/Manila`. Preserve grants. | **PREPARED**, local config inspected; live state pending. Machine timezone is not the household setting. | Agent; do not ask to re-decide already approved timezone unless actual drift is found. |
| C10 | Close/quiesce signed-in writers for a controlled window; take a fresh canonical private user-document backup (not an in-memory stale client copy), validate JSON and hashes offline with final candidate. Include pantry, ready food, plans, tombstones, immutable facts/conflicts and other root fields. Record photo/request-subcollection preservation boundaries. | **PENDING**, no production data read in preparation. | Requires explicit read-only snapshot access authorization; agent can perform with access. Owner coordinates household clients only where necessary. No managed backup/billing feature. |
| C11 | Capture a currently selectable, compatible known-good Worker version/config and exact app commit/assets. Check bindings/secrets validity and rollback safety against current record shapes. Prepare containment contacts. | **PENDING**; do not assume October version `4e0200cc...` is still selectable. | Agent after authorized control-plane access; owner approves incident authority. |
| C12 | Obtain explicit final approval naming candidate, app + Worker stages, IAM delta, REST policy, smoke boundaries and rollback/containment authority. | **NOT APPROVED**. This document is not approval. | Owner only. Approval of preparation/earlier development is not release approval. |
| C13 | Publish combined app first, verify build completion and exact served blobs; update/reload every participating client, including stale/offline tabs and service-worker cache. Then stage and verify one Worker candidate with all code/config/secret choices before one 100% activation. | **PREPARED ONLY**. No main merge, version upload or activation attempted. | Agent after C1–C12. Each stage stops on mismatch; Pages build/90-second delay alone is not byte verification. |
| C14 | Refresh ChatGPT tool discovery; verify exactly 15 reviewed tools, required requestId/expectedRevision and existing scopes. Reconnect/re-consent only if actually needed; do not delete KV or revoke all grants as a routine refresh. Run the smoke plan below before ordinary writes. | **PENDING**. | Agent for credential-free checks; owner only for personal ChatGPT UI/consent unavailable to the agent. |
| C15 | Record release/asset/version/permission evidence, source and client compatibility, smoke outcomes and explicit stop/rollback decision. Mark release tasks done only after acceptance, not now. | **PENDING**. | Agent; owner acceptance where specified. No additional development or Phase 3 until released. |

### Spark and permission details

**Current verdict: NO-GO for production release.** The local repairs and complete builder suites
are green, but fresh integrated review and C4–C12 are not all satisfied. Missing Cloudflare access
prevents proving the live identity/configuration and selectable compatible rollback. Free-plan CPU,
current canonical backup and legacy REST policy are still unresolved. Do not treat release approval
alone as evidence that these gates passed.

Owner involvement is consolidated in the checklist above: C6 interactive Cloudflare access through
secure UI; C7 identify legacy REST clients and choose retirement/retention; C5 authorize any isolated
cloud profiling if needed; C10 authorize the private read-only snapshot and coordinate the household
write pause; C8/C12 approve only the audited minimal permission delta and final named rollout,
smoke and containment boundaries after missing evidence is collected. The agent performs the
remaining audit, backup validation and preparation with authorized access. No credentials in chat,
new paid service, production inventory mutation, main merge or deployment is authorized now.

Restart recovery: the cancelled builder's unproven final run was not reused as evidence. The corrupt
Git index was preserved and rebuilt from HEAD without changing working files; fresh full app/bridge
and ledger runs completed on the recovered source. No files or intended changes were discarded.

No TTL and no automatic cleanup. `expireAt` limits undo logically; old request records still
prevent duplicate replay. Physical retention grows indefinitely; deleting old IDs can re-enable
replay and is not authorized. Normal mutations commit user + request documents; no-ops still create
a request document; undo can update a second request record. Batch operations share one atomic
commit, not one network commit per operation. Monitor actual storage/index/read/write usage against
free quotas rather than relying on November's 1–3 KB estimate. [Quota/billing/IAM and free Worker/KV
sources](PROP-041-RELEASE-SOURCES.md) give current limits and exact qualification.

### Current read-only Google metadata evidence (2026-12-02)

The existing Firebase CLI login successfully listed the app project `meal-prep-f8907`. Using the
installed CLI's authenticated HTTP client (no credentials printed), direct read-only requests found:

- Cloud Billing `GET projects/meal-prep-f8907/billingInfo`: `billingEnabled:false`, no billing account
  linked. This confirms the no-billing/Spark boundary; no plan or service was changed.
- IAM `GET projects/meal-prep-f8907/roles/mealPrepBridgeFirestore`: active custom role, exactly
  `datastore.entities.get` and `datastore.entities.update`; `create` is absent.
- Resource Manager `getIamPolicy` (read-only POST): the documented bridge service account has one
  unconditional direct project binding, to that custom role. Other principals were not published.
- IAM service-account GET: the documented account exists and is not disabled. A separate project
  ancestry GET was not verified; inherited access remains unproven. Neither result identifies the
  secret actually bound to the live Worker.

No API-enable helper, IAM mutation, service-account impersonation, inventory/document read or write,
new login, deployment or billing change was performed. These checks prove expected-project metadata,
not that the unaudited live Worker currently uses that identity, nor inherited/effective access or
backup permission. Actual resource access remains an explicit gate. Billing interpretation follows
[Google's billing-status guidance](https://docs.cloud.google.com/billing/docs/how-to/verify-billing-enabled)
and [Firebase's plan definition](https://firebase.google.com/docs/projects/billing/firebase-pricing-plans).

IAM is not a per-user collection sandbox; fixed `TARGET_UID`
and validated paths are application enforcement. No new delete/list permission is needed by the
release code. Free limits must remain acceptable without purchasing capacity.

Seven existing secrets: `BRIDGE_API_TOKEN`, `FIREBASE_SERVICE_ACCOUNT_JSON`, `FIRESTORE_PROJECT_ID`,
`TARGET_UID`, `ACCESS_TEAM_DOMAIN`, `ACCESS_POLICY_AUD`, `MCP_AUTHORIZED_OWNER_SUBJECT`. Never print
their values. Normal `wrangler secret put/delete` deploys immediately: **do not use it as an
innocent pre-deploy setup step**. If REST retirement is approved, stage the change with the approved
versioned-secret workflow and final code/config version, inspect binding names, then activate that
verified version once. Check rollback does not re-enable an old REST token or require a revoked
service-account key. Retiring REST is not MCP grant revocation.

## TASK-066: historical issue versus current release gates

The original A evidence contains builder observations, not a replayable independent proof of every
field or of targeted provisioning review. Keep those qualifications; do not mark old gates passed
retroactively or redo September provisioning. Later successful releases do not repair historical
evidence, but the mere absence of that old artifact is **not an independent blanket veto** on a
new candidate. A current scoped config/auth/IAM audit, fresh canonical snapshot/offline full-field
compatibility and current release acceptance provide the evidence this release needs.

What genuinely matters now: current effective access and unneeded bootstrap credentials, valid
bindings/keys/target owner, free-plan suitability, and completion of independent integrated repair review. If an old broad
bootstrap token's revocation/expiry cannot be established from current account metadata, the owner
must resolve that security uncertainty before activation. `secret delete` need not be re-exercised
just to recreate history; the selected retirement method must be verified. Original checkpoint B
is not implicitly approved; C12 supplies explicit current release authority, not historical fiction.

## Smoke plan — no production inventory mutation

Default live checks are credential-free GETs, then explicitly authorized authenticated **reads**
and `apply_changes(dryRun:true)` only. No real record/add/consume/set/finish/undo call, even to a
disposable inventory row. No production fixture seeding/import/restore. No ordinary `npm run
test:prod` invocation is authorized by this preparation; its suite is separate and must be audited
for isolated signed-out contexts before use. The existing main CI automatically runs it after a
future main push: account for that in the approved rollout, never treat it as the release approval.

Prepared runner, **not executed live**:

```text
node tools/release-readiness-smoke.mjs --root RELEASE_CHECKOUT --ref FINAL_FULL_RUNTIME_SHA --app APPROVED_HTTPS_APP_BASE/ --worker APPROVED_HTTPS_WORKER_ORIGIN/ --approve-read-only
```

It compares six served assets with immutable Git blobs (not Windows checkout newline variants),
checks shared-script/cache loading, unauthenticated boundaries and OAuth/resource metadata. Every
request is GET, credentials omitted, redirects manual, no body/auth token. Mocked tests prove the
authorization gate, request methods and mismatch failure. This does not validate authenticated
inventory safety or exercise a production write permission.

Using the owner's existing personal ChatGPT grant, after approval: read inventory/ready food and
compare IDs, quantities, units, history, safety and revision with the authorized canonical snapshot
and offline candidate; request the 15-tool schema. Optional existing-item dry-run preview must leave
both user document/version and request records unchanged. Do not use provisional preview IDs.
Authentication may update session metadata; no claim of globally zero OAuth/KV writes is made.

Optional **separately approved request-record-only smoke**, if the owner wants empirical create/
replay evidence: a verified full staple `mark_in_stock` no-op with a new requestId creates one
`mcpRequests` record, not an inventory change; exact replay must not add another. This is a real
Firestore write retained on Spark, not a read-only check. It is excluded by default and has not
been authorized/run. Metadata IAM checks plus local atomic tests are not represented as a live
create-permission test. Full undo and consumption flows remain synthetic until ordinary approved use.

## Rollback and containment

1. **Before new history-bearing writes:** if private before/after evidence proves no user-document
   mutation, a separately approved app/Worker rollback to captured compatible artifacts is possible.
   "Captured" alone does not mean safe: an artifact that reintroduces R1 or R2 is ineligible,
   even before a new Phase 2 write. Keep the repaired sync/safety reader as the minimum app baseline;
   capture the old production artifact for evidence without blessing it as a rollback target.
   No automatic data restore. Keep the deployment window quiescent and do not declare acceptance
   until exact bytes, 15-tool discovery and read-only smoke pass.
2. **After any new-history writes:** prefer containment and the new history-aware app reader.
   Do **not** blindly deploy prior main or P1-only shared rules: the local rollback fixture proves
   they can call expired prepared raw food usable. Disable/contain bridge access and quiesce app
   writers under incident authority; assess actual state privately before choosing a compatible
   Worker rollback or forward repair. Re-enabling the old Worker requires its own compatibility/
   safety decision; no automatic assumption of safe old write access.
3. **Worker operation, only after approval:** select the recorded, currently available version;
   from its verified checkout use `npx wrangler rollback ROLLBACK_VERSION_ID` (explicit ID), then
   inspect the resulting deployment and approved read-only checks. Connected KV/Firestore data and
   permissions do not roll back. Bindings/secret validity can make an old version unusable. Account
   for propagation and all routes; deleting a key alone does not invalidate cached credentials.
4. **App operation:** only when condition 1 or a reviewed post-write compatibility decision permits,
   prepare a scoped revert of the approved release merge; review the resulting runtime/assets,
   obtain/use incident authority, publish and byte-check. Never reset main or blindly use a revert
   that removes history-aware reads after Phase 2 data exists.
5. **Data:** backup is reference/contingency evidence, not permission to overwrite live facts.
   Restoring an older root document can erase eaten facts or disagree with retained request replay
   records. Preserve append-only `mealConsumptions`, conflicts and request history; reconciliation/
   restore requires a separate owner-approved plan. No inventory or fact reversal in these smokes.

Stop triggers: any gating test or asset/schema mismatch, unexpected target/config/access, wrong
safety/quantity/history, CPU/quota failure, unexpected mutation, or inability to prove rollback
compatibility. Contain first; do not retry an ambiguous write with a new requestId.

## Immutable assessed runtime manifest (not an approved release)

Git blobs at `895022ff5bcb77999f6258e7eadea0937399b667`, SHA-256:

| Asset | SHA-256 |
|---|---|
| index.html | 7f33f037a372cb30410dcf42363d142d57f408abe1335ff319be5b8284b978af |
| app.js | 86ca0078f769522cac0d50af864dde71632d3f41a9cd02e0c4a8a06bbfbacf9a |
| style.css | 007d39747f78e9ae4ff36157a15fb5763529f01bc5b9a941736a532c1eb63076 |
| sw.js | c5fdd29182ad721969e1f9ab360b07184f64ac157f6ea7a24503c4c12c35a4c7 |
| shared/foodSafety.js | f94b628a43e87a19b2e150b29e0c072cbf2b72870d6d4061c5535b6d18d3df0e |
| shared/readyFoodContract.js | 832706a6e70da71e43e137eb43ab0f93a307384abd5d620caed9a9c0a1461226 |

Worker manifest: **854823fb732f910dd251d46889d6139f1d7723aa7494ea979ac3b411ab10f673**.
Definition: 22 Git-tracked files under bridge `src/`, shared food/ready contracts, bridge package/
lock and wrangler.jsonc; sorted paths, each `path SPACE lowercase_blob_sha256 LF`, hashed together.
Local Wrangler 4.169.0 dry-run: 1853.53 KiB uncompressed / 346.27 KiB gzip; expected KV/timezone
bindings; no upload/deploy. This is build evidence, not free CPU/startup/live configuration proof.
Any runtime repair invalidates these hashes and requires a replacement manifest and green gates.
