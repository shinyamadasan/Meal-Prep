# Session Log

Newest entry at top. Append after every session — never edit past entries.
The top entry is the current **working memory** (where we are / next task / blockers).

**Older entries:** [docs/STATUS_ARCHIVE.md](docs/STATUS_ARCHIVE.md).

**Rotation:** when this file reaches 30 KB, move the oldest entries to the archive until it is under
20 KB. Move whole entries (heading through closing `---`), unchanged, to the top of the archive's entry
list, so the archive stays newest first. Choose by date, not position: automation halt notes are
appended at the bottom of this file, and an unresolved one stays here. Moving is not editing. Rotate on
a reviewed branch, never during a `run-claude.ps1` run (its commit guard does not allow the archive path).

---

## 2026-12-22 — Home command center released and accepted; audit fixes approved and combined

Owner day-to-day audit (top-5). Approved: Home release, PERF-20261222-RENDER, SAFETY-20261222-MEAT. Home released
(PR #18, plus test-only PRs #19 and #20); live assets match the manifest, household data unchanged, final CI local
1191/27 skip and production 155/4 skip; owner phone check passed. Both fixes were built by claude2 while Codex was at
its limit, independently reviewed by claude1 (REVIEW.md) and combined on integrate/safety-20261222: local 1236/27
skip, bridge 796, import 9, ledger 13. Deferred: recipe/photo/nutrition-goal sync, consumption undo, local-first
startup (TASK-122). Next: controlled release of the combined fixes, then owner phone check of labels and tab speed.

---

## 2026-12-09 — TASK-121 performance release deployed; real-device acceptance pending

Owner approved release subject to gates. Final candidate independently re-reviewed (APPROVE, no
must-fix). No app saving (version 38986 stable); fresh verified canonical backup in the private release
folder. PR #11 merged as `fb126bf`; GitHub Pages serves the exact shell. Live signed-out smoke on mobile
and desktop: auth initialises, tabs 7-86 ms, recipe keystroke 16-22 ms, zero cloud writes (65 s idle),
offline launch and navigation pass. Household content identical to the backup after deploy. Rollback
`git revert -m 1 fb126bf` verified clean. Owner real-device checklist pending
(planning/MEAL-PREP-PERF-RELEASE.md). Performance initiative continues as TASK-122 (todo;
architecture review before any implementation).

---

## 2026-12-07 — TASK-121 performance candidate approved (held); owner release approval pending

Safe candidate `perf/task-121-safe` (local) approved by a fresh independent reviewer after P4 (local-first
device cache) was withdrawn (D-104). Device storage and sign-in/offline behaviour identical to `0679ca8`.
Mobile warm usable 5.6 s -> 2.3 s, recipe keystroke 1,083 -> 60 ms, idle writes 2 -> 0. Gates: 1042 local,
796 bridge, 13 ledger, 9 Worker, 106 stale-save. Missed: warm < 500 ms, mobile cold < 2 s, mobile Recipes
and Kitchen tabs. Real-device checks pending. Codex at usage limit until 2026-12-13; reviews ran on the
owner's Claude account.

Next: owner reads planning/MEAL-PREP-PERF-RELEASE.md and approves (or not) the merge and deploy.
---

## 2026-12-05 — V2.1 deployed to production; owner acceptance pending

Owner approved V2.1 and closed the apps. Saves stopped at version 37460. The earlier open-client
saves were the existing unconditional 30s autosave (same values, key order only). Stale-save suites
106/106 PASS, including the release gate. Fresh canonical backup saved to the private release folder.
PR #10 merged as main 47e97f1 (tree identical to frozen candidate). Pages serves all 10 manifest
assets exactly. Worker 249d1cc6 at 100% with bindings identical to rollback 162d32de. Public smoke
PASS. No household writes. D-102 REST token retained.

Next: the owner runs the authenticated ChatGPT acceptance in planning/MEAL-PREP-V21-PRODUCTION.md.
On pass, the feature freeze applies and future work must be justified by actual household usage.
On failure, deploy 162d32de@100; never roll back household data.
---

## 2026-12-03 — V2.1 independently verified release candidate GO

TASK120approved; runtimef856999 on v21/authoritative-data-access. Three new bounded read tools,
original17contracts exact,20total; original app behavior/safety/OAuth/data integrity retained.
Rootapp1013/bridge794/ledger13/import9PASS; final fresh source37PASS and separate artifactGO.
Actual isolated Free25casesPASS including8192B/1000lot/near1MiB representative workloads.
39/40requests including failure history/cleanup. Both temporary Workers DELETED, endpoints404;
owned namespace cascade qualification recorded. Production remains accepted V2, no household
access/writes or V2.1 merge/deploy. D102 REST retained; standalone V3 cancelled; feature work stops.

Next: final owner release approval/apps closed, then controlled fresh backup/compatible checkpoint,
coordinated publication and existing-connection authenticated acceptance. No OAuth reconnection
preemptively requested. Source/artifact/capacity/checklist: planning/MEAL-PREP-V21-RELEASE.md,
MEAL-PREP-V21-MANIFEST.json and MEAL-PREP-V21-CAPACITY.json. No technical candidate blocker.

---

## 2026-12-03 — V2.1 review repairs and isolated capacity execution

Integrated candidate0218045 passes root app1013/bridge793/ledger13/import9 and decision131 checks.
Fresh SpecPASS; fresh Standards found one residual malformed quantity projection, repair pending.
Original17complete tool contracts remain identical;20tools total. No production release approval.

Temporary synthetic Workers mealprep-v21-capacity-data and mealprep-v21-capacity-front are ACTIVE
for the authorized Free diagnostic. Harness/evidence/counter/resources are outside the repository
at AppData/Local/Temp/mealprep-v21-capacity-20261203. Hard40client-request bound persists. First
bootstrap failed because managed /cdn-cgi/access/certs returned unrelated Cloudflare keys; a
counted probe confirmed this. Harness-only test JWKS path repair is pending; do not weaken OAuth.
After the final bounded test DELETE BOTH temporary Workers and verify namespace/production state.
Production remains accepted V2; no household reads/writes, credentials or cookbook data used.

---

## 2026-12-03 — V2.1 authoritative data access in development

Owner assigns TASK120: exactly three bounded read-only MCP capabilities for recipes, flavors/
prepared stock and the stored shopping list. ChatGPT reasons; the standalone V3 assistant plan
is cancelled under D103. Isolated Codex builder starts from committed7d8b11a; root branch
v21/authoritative-data-access owns integration/evidence and separate fresh independent reviews.

Production remains accepted V2: read-only Wrangler inspection confirms162d32de at100%, existing
OAuthKV, BridgeCompute, timezone and seven secret names unchanged. Existing administrative OAuth
works without a new token or sign-in. No production household access/write or V2.1 deployment.
Early synthetic actual-SDK and isolated Free capacity checks are pending, not claimed passed.
See TASKS.md and planning/MEAL-PREP-V21-RELEASE.md for scope, gates and the controlled checklist.

---

## 2026-12-03 — V2 authenticated production acceptance PASS

Existing connection exposes17tools. Owner post-rollback reads and zero-write apply_changes
previewPASS without OAuth reconnection. Approved version162d32de restored at100%, temporary
diagnostics removed,775bridgePASS; independent rollback auditPASS. Original read failure
unattributed and not claimed permanently fixed. Reopen only for demonstrated recurrence.
REST retained underD102: external-usage query403, absence of dependencies unverified. Final
Firebase backup refresh unavailable; prior sealed snapshots retained/verified, no final fresh
full-field comparison claimed. Zero operator stock writes, no V3. Full production report:
planning/MEAL-PREP-V2-PRODUCTION.md.

---

## 2026-12-03 — V2 deployed; owner OAuth verification pending

Explicit approval/apps closed received. PR9 merged967242f, Pages deployed, all9served assets
verified. Bridge162d32de deployed inspected/enabled with SQLite namespace, same OAuthKV and7secrets;
live discovery200/unauthenticatedMCP401 checks pass. Sealed backup/current business data preserved,
77recipes/12flavors. REST token retained under D-102 pending owner OAuth/dependency verification.
Operator ChatGPT browser is signed out: genuine owner reconnect/consent needed. No bypass/newtoken,
inventory write or V3 work. See planning/MEAL-PREP-V2-PRODUCTION.md; final production GO not claimed.

---

## 2026-12-03 — Final hosted PASS; permanent conditional REST retirement

Run47177545388 at6e59412 passed1013candidate/155published-app checks,4existingnotification skips.
D-102 records owner approval permanently: verify no active dependency, candidate OAuth and
same-lifecycle rollback before retirement; retain token if evidence is inconclusive. No repeat
policy question. This is not deployment approval; PR9 remains draft and production unchanged.

---

## 2026-12-03 — V2 independently verified; awaiting release approval

Runtime d5ccca0 is independently accepted after actual-ready-food sync rework. Full app1013,
bridge775,ledger13PASS; fresh rework61case Spec/Standards and final artifact auditGO. Free
capacity proof passes measured workloads with documented DOCPU/memory/KV qualifications; all
temporary resources removed. Canonical Git asset hashes and compatible repaired cachev9floor
verified; sealed snapshot25fields/77recipes/12flavors preserves all existing leaves with0writes.
Production main9921ff7 remains untouched. Historical TASK114/115 publication reconciled rather
than repeated; accepted old main smoke fixes retained. V3 plan only, no implementation.

Remaining owner steps: confirm legacyRESTexternaldependencies absent, close app clients and
approve V2 app/main publication plus bounded bridge rollout; after deployment confirm expanded
OAuthwrite consent. Existingcredentials/leastprivilegeIAMreused, Spark/Free unchanged. No
production inventory write, new paid service or premature merge/deployment. Release checklist:
planning/MEAL-PREP-V2-RELEASE.md. Current production app remains usable at existing URL.

---

## 2026-12-03 — V2 capacity verified; ready-food sync repair in progress

Development branch v2/conversational-inventory recovers8b32fd8 rather than main's older MCP.
Seventeen-tool Worker integration independently passes775bridge/992app/13ledger. Fresh actual
Free-cloud evidence review closes the measured external-fetch blocker:100-read batches use2/1
fetches cold/warm, tested mutation/mixed batches at most4, platform controls enforce50. Synthetic
Workers/namespace cleaned up; production metadata unchanged. Exact DOCPU/memory headroom and real
OAuthKV transport remain qualified. Consent wording corrected/reviewed; fullbridge775PASS.

Root actual-app probe then exposed stale cookedMeals overwriting4freezer as6fridge while retaining
consumption2. TASK118 isolated builder has original probe green and regression work underway;
final integrated independent review/full gates remain mandatory. Current production remains
unchanged; owner advised one active app session until repair release. No main merge, deployment,
production inventory write, paid service or V3 implementation. Release remains NO-GO.

---

