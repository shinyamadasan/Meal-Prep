# PROP-041 Phase 1 + Phase 2 — consolidated release plan

**2026-12-02: RELEASE PREPARATION / ARCHITECTURAL NO-GO. No production release approval,
main merge, production upload/deployment, secret/billing change or diagnostic production inventory mutation. The authorized
minimal IAM create permission was applied and verified by a separate fresh GET; details below.**
This supersedes `PROP-041-P1-RELEASE.md`. All gates below apply to the final named candidate,
not an older phase checklist. Pre-performance baseline: `895022ff5bcb77999f6258e7eadea0937399b667`;
comparison main: `0aaa27064dfa05039a77adf0f2574b62dfaf5a89`. Neither is proof of current live bytes.

**Current owner authority — GOAL Finish the Meal Prep Release:** routine implementation,
performance repair, diagnostics, regression fixes and independent reviews proceed autonomously.
Earlier task-level approval requirements and individual diagnostic approvals below are historical,
not current stop gates. TASK-111 owns the optimized candidate; its final immutable manifest replaces
the baseline manifest only after engineering verification. Firebase Spark/Workers Free, no paid
services, no production inventory mutation, no main merge or production deployment remain fixed.
No new login, token or permission grant is currently demonstrated necessary.

**Disposable architecture proof update:** TASK-112 passed53 representative and94 large Free
SQLite Durable Object requests, including90 repeated1,000-lot reads. Temporary namespace and
Worker removed; production metadata unchanged. Independent functional/cleanup review passed.
DO CPU datasets are empty, so headroom and C5 remain incomplete. Architecture selection and
integrated verification remain necessary; see [proof limitations](PROP-041-DO-PROOF.md).

**Latest verdict: architectural NO-GO.** Reviewed TASK-111 repairs pass app976/bridge721/ledger13/
recipe Worker9. The final synthetic-only steady test reproduced HTTP503/CloudflareError1102 on
the31st consecutive1,000-lot read (35 total requests including setup/auth). All diagnostic Workers
are removed and production settings/subdomain/deployments are unchanged. Stop minor performance
patches; the owner must choose compute placement or a bounded/paged MCP workflow before engineering
can complete release capacity verification. See [consolidated blocker](PROP-041-CAPACITY-BLOCKER.md).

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
| C2 | Name the final immutable candidate and runtime hashes; re-run combined app/Worker/ledger and compatibility gates after repairs. No unexplained failing tests. | **FUNCTIONAL GATES AND INDEPENDENT SOURCE REVIEW PASS**: app976, finalbridge721, ledger13, recipe Worker9; final dry-run1859.19KiB/gzip347.63KiB. Baseline manifest below is historical; TASK-111 pin replaces it at the held source checkpoint. Runtime reliability fails C5; no production approval. | Agent, local; no deployment permission needed. |
| C3 | Keep Firebase **Spark**, no Blaze, TTL, PITR, managed backup, scheduler or paid service. Keep logical 30-day undo expiry, retained request IDs and replay protection. | **SETTLED**, D-092 and current owner direction; no billing choice requested. | Agent must enforce. If free quotas fail, stop/optimize/reduce scope, never upgrade. |
| C4 | Verify actual current project/plan, effective service-account role/bindings, target UID mapping, active Worker/version, routes, Access policy, KV and secret **names**; capture metadata privately. | **PARTIAL**: Workers Free confirmed by owner dashboard; Firebase Spark/freeTier, role/direct binding, operator-to-backup UID mapping, active Worker/version/content, KV and secret names verified. Effective inherited access, sealed Worker identity/target and Access policy detail remain qualified. | Agent uses existing auth; dashboard checks only where current API access is insufficient. No secret values exposed. |
| C5 | Confirm free-tier capacity using representative cold/warm reads, maximum supported batch preview, serialization and OAuth flows; no production inventory writes. Check request/document/index sizes and current usage headroom. | **BLOCKED — ARCHITECTURE DECISION**. All reviewed structural repairs are complete. SAME53-case varied/steady diagnostics pass functionality but exceed CPU headroom; final read-only35-request diagnostic reproduces Error1102 within accepted1,000-lot input, with35requests/1exceededResources in metrics. Stop incremental tuning; see consolidated blocker. All five temporary names verified absent; production metadata unchanged. | Owner chooses architecture, not individual test/fix approvals. No paid fallback, silent inventory cap or weakened rules. |
| C6 | Operator access: GitHub repo/Pages, Cloudflare account/Worker, Google/Firebase IAM and backup access; correct accounts, no broad new roles. | **ACCESS RESTORED**. Existing Firebase/GitHub access reused. Wrangler device OAuth succeeded with encrypted Windows Credential Manager storage; correct Shinyamadasan account and Worker metadata/content reads verified. No API token created. Billing subscription and historical log APIs deny this grant; use existing dashboard where needed rather than expanding it. | Agent reuses saved access; no repeated login or generic broad-scope refresh. GitHub Pages metadata remains build evidence, not served-byte verification. |
| C7 | Retire legacy REST token after verifying dependencies (owner reaffirmed final-execution preparation). | **SETTLED / NO KNOWN CALLERS FOUND**. Repository/workflow/tool and indexed external-repository searches, account binding/route audit, and in-memory source-reference checks of all six other live Workers (including ChronaSense) found no caller. This is not universal proof about external clients; historical path logs unavailable to this grant. | Preserve this qualification; retirement remains selected. Stage only with the final approved release version; no ordinary secret deletion that would deploy early. |
| C8 | Apply the **only** IAM addition: `datastore.entities.create` alongside existing `.get` and `.update`. Verify binding and fixed-target paths; no delete/list/query/admin/predefined broad role. | **MINIMAL DELTA VERIFIED**. Etag-guarded role update reported HTTP500; fresh GET confirmed exactly create/get/update, so it was not repeated. One unconditional direct binding to the expected bridge SA. Inherited access and sealed live identity remain qualified; no production write used to test permission. | Authorized prerequisite work; no additional role/key/API enabled. Narrow impersonation check denied; no Token Creator granted to bypass it. |
| C9 | Validate unchanged OAuth issuer/resource/Access audience-owner mapping, pinned provider 1.2.1, `OAUTH_KV`, preview URLs disabled, and approved `HOUSEHOLD_TIME_ZONE=Asia/Manila`. Preserve grants. | **PARTIAL LIVE VERIFICATION**: issuer/resource metadata, Access redirect, matching KV and preview setting verified. Sealed audience/owner values remain qualified. Candidate adds approved timezone absent in old v18. | Agent; preserve all existing grants. Do not ask to re-decide timezone or rotate sealed secrets without evidence of drift. |
| C10 | Close/quiesce signed-in writers for a controlled window; take a fresh canonical private user-document backup (not an in-memory stale client copy), validate JSON and hashes offline with final candidate. Include pantry, ready food, plans, tombstones, immutable facts/conflicts and other root fields. Record photo/request-subcollection preservation boundaries. | **PREFLIGHT BACKUP / OFFLINE COMPATIBILITY PASS**. Server snapshot 2026-12-02T11:41:46.664234Z; all25 root fields, no immediate child collections at that readTime. Hash verified; isolated candidate round-trip changed/removed zero existing leaves, excluding operational timestamps/version. Refresh after household writer pause immediately before release. | Existing authorized Firebase access; private user-only storage outside Git. Owner coordinates clients at rollout; no managed backup/billing feature. |
| C11 | Capture current Worker version/config and exact app commit/assets. Qualify rollback against record semantics and prepare containment. | **CAPTURED / POST-WRITE ROLLBACK RESTRICTED**. Current 100% version `4e0200cc-7e4d-4559-b9fe-00a2e2ef299f` remains selectable; source/config captured privately. It lacks new history/ledger semantics. Prior app/Worker are not approved post-Phase2-write rollback targets; preserve repaired app floor and contain/forward-repair. | Agent; final release approval must name incident authority. Do not restore stale backup over legitimate writes or silently re-enable retired REST access. |
| C12 | Obtain explicit final approval naming candidate, app + Worker stages, IAM delta, REST policy, smoke boundaries and rollback/containment authority. | **NOT APPROVED**. This document is not approval. | Owner only. Approval of preparation/earlier development is not release approval. |
| C13 | Publish combined app first, verify build completion and exact served blobs; update/reload every participating client, including stale/offline tabs and service-worker cache. Then stage and verify one Worker candidate with all code/config/secret choices before one 100% activation. | **PREPARED ONLY**. No main merge, production version upload or production activation attempted. | Agent after C1–C12. Each stage stops on mismatch; Pages build/90-second delay alone is not byte verification. |
| C14 | Refresh ChatGPT tool discovery; verify exactly 15 reviewed tools, required requestId/expectedRevision and existing scopes. Reconnect/re-consent only if actually needed; do not delete KV or revoke all grants as a routine refresh. Run the smoke plan below before ordinary writes. | **PENDING**. | Agent for credential-free checks; owner only for personal ChatGPT UI/consent unavailable to the agent. |
| C15 | Record release/asset/version/permission evidence, source and client compatibility, smoke outcomes and explicit stop/rollback decision. Mark release tasks done only after acceptance, not now. | **PENDING**. | Agent; owner acceptance where specified. No additional development or Phase 3 until released. |

### Spark and permission details

#### Access reuse audit and consolidated Cloudflare scope (2026-12-02)

Restoration complete: device OAuth with `account:read user:read workers_scripts:write
workers_tail:read` and automatic offline access succeeded. `whoami` confirms the correct
Shinyamadasan account; live Worker metadata/content reads succeeded. Credentials use encrypted
storage with the key in Windows Credential Manager; no API token was created. The earlier generic
`workers:write` grant was insufficient; the callback retry timed out, so device authorization
restored the same Wrangler access. Do not follow the generic missing-scopes warning by granting
billing write, KV, DNS, Pages or unrelated products. No Worker upload/deployment was performed
during that historical authentication audit; subsequent authorized temporary diagnostics are recorded below.

The premature read-only-token request is withdrawn; do not create credentials per release step.
Before restoration, Worker-directory `wrangler whoami` reported unauthenticated; `wrangler auth list` found no
profiles; keyring mode is disabled and its resolved config/default.toml does not exist. No Cloudflare
credential variables exist in process/user/machine environment, no alternate Wrangler/cf auth store
was found, and root/Worker credential-file key checks across131 registered project worktrees found
no Cloudflare entries. Values were never printed. The shared browser redirects to Cloudflare login.
This proves no reusable access was found here, not that a historical token expired or was revoked.
The October TASK-069 record separately reports an active session token denied this Worker's
versions/settings/deployments; it is absent now and cannot be reused or recovered from old chat.

The original recovery plan was to restore the existing account's sign-in and reuse appropriately
scoped access. That restoration is now complete; reuse the saved grant. Required
capabilities are existing-Worker metadata/content/observability now and Editor on **only**
`meal-prep-conversational-bridge` for later approved version activation, secret retirement and
rollback. Capability is not release authorization. Account Settings Read supports account checks;
Account Analytics Read supports usage/dependency evidence; Access Apps and Policies Read supports
the existing Access-policy audit; Billing Read is needed only for the subscription/Free-plan API
check. Prefer existing signed-in dashboard verification where that avoids unnecessary token grants.
No billing write, Access edit, Worker Admin/create/delete, direct KV-value access, DNS/route edit,
R2/Queues/D1/Pages permissions or API-token-management permission is required by this release.
The app is on GitHub Pages. Existing KV bindings do not themselves require KV permissions to
deploy the existing Worker. Generic Wrangler OAuth bundles broader product access and does not
provide the same per-Worker granular boundary; do not silently choose default broad scopes.

Sources: [Workers roles and scope](https://developers.cloudflare.com/workers/authorization/workers/),
[Wrangler authentication](https://developers.cloudflare.com/workers/wrangler/commands/general/),
[subscription read permission](https://developers.cloudflare.com/api/resources/accounts/subresources/subscriptions/methods/get/).
GitHub indexed dependency searches found only documentation references outside this repository
(`ai-dev-os` README); this is not proof of absence of external callers. Live REST use remains to
verify before retirement. No secrets, roles, deployments or production data were changed in this audit.

**Current verdict: NO-GO for production release.** Development and independent review remain green.
Access, preflight backup and the minimal IAM delta are now verified. Candidate edge capacity,
external REST dependency confirmation, sealed live identity/Access-policy qualification and final
controlled rollout remain open. Release approval is not a substitute for these checks.

Remaining personal steps are handled one at a time: view the actual Workers plan in the existing
dashboard (subscription API403); confirm any external legacy REST clients if logs cannot resolve
them; authorize any concrete isolated edge preflight separately from production release; coordinate
the household writer pause and final rollout approval. REST retirement is already the settled
decision, subject to dependency verification. Login and backup authorization are not requested again.
No credentials in chat, paid service, production inventory mutation, main merge or deployment.

The preceding personal-step list is historical: plan verification, login and diagnostic authority
are now resolved. Independent operational review found no need to disclose/reprovision sealed
values or broaden permissions solely to close metadata limitations. Preserve the exact historically
accepted v18 bindings/KV/Access configuration, verify no drift and perform planned read-only
authenticated acceptance after approved rollout. Missing ancestry visibility is a qualification,
not a demonstrated requirement for Token Creator or a production-writing test. Final personal
actions are the household client pause/update and production/containment approval at a ready gate;
personal ChatGPT consent is needed only if the existing connection actually fails to refresh.

### Operational evidence checkpoint (2026-12-02)

Private evidence is outside Git at `C:/Users/DevLabs-Test/.mealprep-release-private/20261202`,
with inheritance removed and access restricted to the current Windows user. It contains no copied
OAuth token or secret values. Backup manifest SHA256:
`2313168b1e9af425c38b9244a16a603f780c5e13a29340eb80103d6959e8b305` (255618 bytes).
The live Worker source capture SHA256 is
`ee57a05a472e5796e819a581d5abc80f8e7ea81222941bc7d455de79235a47ad` (1627553 bytes).
Do not publish the backup, decoded root or source capture.

Live metadata confirms the existing KV binding, seven secret names, preview URLs disabled,
workers.dev enabled and matching compatibility date/flag. No custom routes/domains or service
binding callers were found among7 account Workers. Access login redirect and public OAuth issuer
remain present. Sealed secret values/actual bound UID/SA cannot be inferred from secret names;
an empty Access-app list under this OAuth grant is not proof of absent policies. Old v18 lacks the
candidate timezone variable; the approved deployment adds Asia/Manila. No current setting changed.

Historical log query403 and subscription403 are preserved as limitations, not bypassed with new
scopes. Existing Worker24h metrics (8 requests,0 errors) describe old v18 only and do not close C5.
Local synthetic capacity evidence excludes full edge OAuth/KV/JWKS and is not edge CPU proof.

Owner dashboard confirmation: **Workers Free**, supplied 2026-12-02 after viewing the existing
correct-account dashboard. No upgrade or plan change. This resolves the subscription-name question,
not the candidate's10ms CPU gate. Firebase Spark remains independently mandatory.

#### Bounded capacity preflight prepared — execution requires a separate exception

Private `edge-capacity.mjs` imports unchanged approved route/domain/SDK modules and existing
synthetic test fixtures, replaces global fetch with a refusal and injects only in-memory fake
Firestore. It accepts only inventory/max-cardinality preview at100/1000 synthetic rows, behind a
throwaway gate. No actual UID, SA credential, OAuth grant, inventory, KV or production binding is
included. Local four-scenario validation passed with zero mock commits/request records; ungated
request404. Wrangler4.169.0 offline bundle dry-run passed1579.70KiB/gzip287.69KiB. Artifact/hashes
and local report are in the private evidence directory. Runtime source remains895022f.
Fresh independent Codex isolation review PASS; reviewer qualification about fake-adapter overhead
is reflected below. Local workerd smoke also passed all four scenarios with zero mock writes and
ungated404; process stopped afterward. Neither Node nor local workerd is an edge CPU gate.

Proposed narrow cloud authorization: create only temporary Worker
`meal-prep-capacity-preflight-20261202` in the confirmed Free account, no KV/secret/service/route
bindings; perform at most100 serial gated synthetic requests; capture edge invocation CPU/errors
and available startup evidence through existing access; then disable/delete only that temporary
Worker. No production traffic/configuration, paid service, IAM or existing Worker changes. Stop on
unexpected bindings, account/plan mismatch, extra permission demand or any real network attempt.
At preparation this was NOT APPROVED: the no-upload/deploy hold covered isolated test Workers.
The subsequent bounded authorization and execution are recorded below; production remains held.

This is a synthetic cost screen with harness/fake-adapter overhead, not the byte-identical
production bundle or complete OAuth/KV/Access profiling. A failure requires attribution; it is not
automatically a measured production failure. A pass cannot alone close C5. Full authenticated
edge coverage and justified headroom still need an isolated reviewed plan; do not silently expand
this authorization to real identity/data or further infrastructure.

**Execution checkpoint:** owner approved this bounded exception with “yes”. Temporary Worker
version `84819785-fe8c-4241-b381-be33be249c62` was uploaded with only the synthetic gate binding.
Exactly81 serial requests: one ungated404,33 successful scenario responses and47 HTTP503 resource-
limit responses. Authenticated adaptive GraphQL metrics captured79 estimated/observed requests
at query time (47 exceededResources, zero
external subrequests). Wrangler tail produced no events/connection confirmation; it is not claimed
as per-invocation CPU evidence. Raw CPU quantiles are retained without unverified unit conversion.
This is a failed synthetic cost screen, not proof of production-candidate failure. C5 remains open;
no new production repair or optimization is implicitly authorized.

Cleanup completed: temporary workers.dev/preview availability disabled and read back; DELETE200,
then settings404/code10007. Production bridge deployment metadata is identical before/after.
No real inventory/bindings, billing, IAM, production uploads or main merge changed in this test.
The one-test exception is consumed; further cloud preflight needs a newly reviewed bounded plan.

Independent Codex execution/cleanup review PASS; no production acceptance. Local Node sampling
subsequently identified `stockCalendarDay`, `pantryRegistrationFridgeSafety`, `pantryFridgeSafety`
and `stockFoodClass` as substantial sampled costs. Sampling is not actual edge attribution.
Scenario ordering and isolate CPU rollover also prevent treating the first test's groups as clean
independent production benchmarks.

Prepared second diagnostic `edge-core-capacity.mjs`:100 static synthetic protein rows initialized
outside the request; only unchanged `listInventoryWithSafety` plus response serialization measured.
No fake Firestore, SDK, OAuth, production data/bindings or external fetch. Local check100items and
unauthorized404 pass; offline bundle102.29KiB/gzip21.64KiB. Source SHA256
`48745bfe9e88fb2dfea544977cacfa60c7460d98db54572da839e1f49d4f5f74`.
Proposed new bounded exception: temporary Free Worker `meal-prep-capacity-core-20261202`, at most40
serial synthetic requests, GraphQL metric capture, verified disable/delete immediately afterward.
No production change. This was prepared before authorization; execution is recorded below.

#### Focused safety result and smallest optimization proposal

Owner authorized the focused test and further bounded isolated Free diagnostics with no production
data/credentials, paid services or permanent infrastructure. That diagnostic authority is not
production release authority or permission to weaken rules. Focused version
`41edc06d-bf39-4015-a3e6-bb69ff6592ce`: exactly40 requests,39 authorized200 plus one expected404.
Temporary availability disabled/read back, DELETE200, subsequent settings404/code10007; production
deployment metadata unchanged. No infrastructure remains from either cloud test.

Delayed adaptive metrics now account for40 requests, zero errors/external subrequests. Authenticated
GraphQL schema explicitly describes CPU quantiles in microseconds: per-second group medians
17.583–28.532ms, p99 30.526–34.936ms. These are grouped sampled quantiles, not a combined percentile
or individual-request profile. Success under CPU rollover is not proof of sustained10ms headroom.
Even without SDK/OAuth/fake-database/per-request fixture setup, safety processing is a demonstrated
capacity contributor. This does not establish the complete production request cost or isolate every
internal helper's edge cost. Fresh independent Codex root-cause review agrees with that conclusion
and verifies cleanup; no runtime edits were made.

Root cause: bridge `pantrySafety` calls `pantryDateSignal`, then `pantryLotAvailable` (which builds
that signal again), then `pantryFridgeSafety`, then `stricterNameClock` (registration safety again).
Nested calls repeatedly parse/validate the same today/purchase/history dates, normalize names,
scan ingredient entries and classify the same lot. Local sampling supports these call-path findings.

**Proposed smallest change:** one shared per-lot evaluation computes the signal, governing fridge
result and availability together. Extract the existing availability-from-signal conditions verbatim;
keep existing public wrappers and let the bridge consume the combined result. Reuse the registration
calculation only within the same evaluation where applicable; retain its distinct write-guard
semantics. No changed safety thresholds, words, date interpretation, unknown/refusal behavior,
history rules or registration/read substitution. No persisted fields or cross-request verdict cache.
This is a proposal, not an implemented change to the accepted candidate.

Only if measurements show the first change insufficient, consider request-local primitive date/name
memoization or immutable ingredient indexes. Preserve canonical-name-before-alias and first-match
precedence; do not add a global mutable lot cache that can survive quantity/history/undo/day changes.
Avoid starting with a wider refactor or removing functionality.

Validation for an optimized candidate: complete old/new result equivalence over existing app/bridge
parity, ground/variety/preserved/cooked wording, malformed dates/records, printed dates, storage
history, quick thaw and day-boundary cases plus randomized synthetic records; protect the independent
registration guard. Full app/bridge/ledger/recipe suites, unchanged original R1/R2 assertions and
dry-run; fresh independent review and replacement immutable manifest. Then bounded cold/warm
core and full MCP/OAuth tests with synthetic data, existing provider code and isolated fake-only
storage, including maximum preview, refusals, replay/undo and token refresh. Capture startup,
CPU/headroom/errors, subrequests and size limits. A fast core alone does not close C5. No paid
fallback or production changes; all diagnostic infrastructure must be removed after each run.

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

### Google metadata and authorized IAM follow-up (2026-12-02)

The existing Firebase CLI login successfully listed the app project `meal-prep-f8907`. Using the
installed CLI's authenticated HTTP client (no credentials printed), direct read-only requests found:

- Cloud Billing `GET projects/meal-prep-f8907/billingInfo`: `billingEnabled:false`, no billing account
  linked. This confirms the no-billing/Spark boundary; no plan or service was changed.
- IAM `GET projects/meal-prep-f8907/roles/mealPrepBridgeFirestore`: active custom role, exactly
  `datastore.entities.get` and `datastore.entities.update` initially; the authorized follow-up added
  only `datastore.entities.create`, confirmed by a separate fresh GET after the update reported500.
- Resource Manager `getIamPolicy` (read-only POST): the documented bridge service account has one
  unconditional direct project binding, to that custom role. Other principals were not published.
- IAM service-account GET: the documented account exists and is not disabled. A separate project
  ancestry GET was not verified; inherited access remains unproven. Neither result identifies the
  secret actually bound to the live Worker.

The read-only snapshot subsequently succeeded using existing Firebase authentication. Firestore
reports freeTier true, PITR disabled and no backup schedules. No API was enabled, key created,
billing changed or production inventory written. A narrow SA impersonation check returned403;
no permissions were added to bypass it. The custom-role delta is the only IAM change. Expected
identity metadata does not independently prove the sealed identity bound to the live Worker.
Project ancestry reads failed, so inherited access is not claimed verified. Billing interpretation follows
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

Pinned Wrangler4.169.0 source confirms `versions secret delete` patches the server endpoint
`versions/latest`; it has no explicit base-version argument. After approval, upload the pinned
candidate first, verify it is the latest version, exclude concurrent uploads, then stage
`versions secret delete BRIDGE_API_TOKEN --name meal-prep-conversational-bridge`. Inspect the
resulting version's code/config and secret names against that exact candidate before deploying its
explicit returned ID at100%. Stop on any unexpected head or mismatch; never assume latest means
currently deployed or select by unverified API array order. These commands are preparation only.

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

**Prepared fail-closed operation — NOT authorized for execution yet.** Under C12 incident
authority, first recheck there are still no alternate custom routes/domains or service-binding
callers. In the correct account, use the existing in-memory Wrangler authorization with
`POST https://api.cloudflare.com/client/v4/accounts/cfe71b380f1da708c0517e375804c619/workers/scripts/meal-prep-conversational-bridge/subdomain`
and JSON `{"enabled":false,"previews_enabled":false}`. This changes availability only; it does
not upload old code, delete KV/grants, rotate credentials or restore Firestore. Never put the
authorization value into shell arguments/output. Alternatively, the same authorized operator can
disable workers.dev under this Worker's Settings > Domains & Routes, preserving preview disabled.
[Cloudflare subdomain operation](https://developers.cloudflare.com/api/resources/workers/subresources/scripts/subresources/subdomain/methods/create/).

Read back the same endpoint with GET and require both booleans false. Check unauthenticated GETs
to the public OAuth metadata and MCP URLs no longer reach the application; do not accept a lone
HTTP error as proof without the control-plane readback. Confirm every discovered ingress is closed;
if drift added another ingress, escalate rather than editing DNS/Access permissions ad hoc.
Containment may not cancel already-running requests or stop signed-in app writers: coordinate the
household pause, preserve the repaired app floor, inspect current state privately and assess
in-flight effects before recovery. Re-enable only after reviewed compatibility/capacity/safety
checks and explicit incident/release authority; verify both metadata and public read-only behavior.
Before any new-history writes, leaving the repaired app published and keeping the bridge disabled
is the conservative fallback if no eligible replacement Worker exists. Old v18 is not presumed safe.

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


## TASK-111 held source checkpoint — replaces baseline manifest

Runtime commit: `9de34e37723fbebcfa73fe9e5c2b20a473156a60`. This is independently reviewed functional source, **not** a
production-ready release: C5 is blocked by reproduced Free resource enforcement.

| Asset | Git-blob SHA-256 |
|---|---|
| index.html | 7f33f037a372cb30410dcf42363d142d57f408abe1335ff319be5b8284b978af |
| app.js | 86ca0078f769522cac0d50af864dde71632d3f41a9cd02e0c4a8a06bbfbacf9a |
| style.css | 007d39747f78e9ae4ff36157a15fb5763529f01bc5b9a941736a532c1eb63076 |
| sw.js | c5fdd29182ad721969e1f9ab360b07184f64ac157f6ea7a24503c4c12c35a4c7 |
| shared/foodSafety.js | 451478637a34af807a3db01ec46f1ecdbbe055087154fbce0047cd7d7621ac44 |
| shared/readyFoodContract.js | 832706a6e70da71e43e137eb43ab0f93a307384abd5d620caed9a9c0a1461226 |

Worker manifest: **a352a50ae97d46b6a23bc33ae6404119e3d89f25e63a67d4b63d39e63f391e51** over22 sorted tracked runtime paths,
using the same `path SPACE lowercase_blob_sha256 LF` algorithm as the baseline. The full entries
are retained in the private immutable manifest. Final dry-run1859.19KiB/gzip347.63KiB.
No production upload, merge or deployment; source preserves the independently tested behavior.
