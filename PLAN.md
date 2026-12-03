# Current Milestone

> Claude writes this. Codex reads it for context. Update when the milestone changes.

## Goal

**Meal Prep V2 — Effortless Conversational Inventory**, owner assignment2026-12-03, supersedes
the earlier MCP development freeze while protecting the already released app. Recover completed
Phase1/2, prove Free capacity, preserve immutable facts/safety/legitimate concurrent updates and
prepare a reviewed release candidate. Firebase stays Spark/canonical, Cloudflare Free. No main
merge, production deployment/inventory writes or V3 implementation without the applicable owner
authority. Current execution contract: TASK117/118; checklist planning/MEAL-PREP-V2-RELEASE.md.

The app-only release was approved and published as PR7/main9921ff7. Do not repeat TASK114/115 or
recover old MCP from main. V2 includes accepted17tool workflows, bounded actual-Free capacity,
and the independently repaired ready-food client. Source integration into this development branch
preserves main ancestry; main itself is untouched. Final artifacts/approval gates remain tracked.

## Previous release-readiness goal (historical)

**PROP-041 release readiness — Phase 1 + Phase 2**, owner assignment 2026-12-02. Prepare one
combined release train only when data/safety/compatibility gates pass. Firebase stays Spark; no
paid service, main merge, deployment or production inventory mutation. The single execution
checklist is planning/PROP-041-RELEASE.md; the older Phase 1 guide is historical/superseded.

## Release status and next action

Bounded R1/R2 repairs are implemented in runtime candidate `895022f` under the owner's D-090
exception. TASK-109 and TASK-110 passed fresh integrated Standards/Spec review; independently
rerun app976, bridge696 and ledger13 all pass. Complete local gates pass: app 976, bridge 696, ledger
13, recipe Worker 9, deployment dry-run. No further repair-scope approval is needed. Overall release
remains NO-GO for unresolved operational gates in the single checklist. Current production auth/
IAM/bindings/rollback/CPU checks are enumerated, not asserted passed. TASK-066's missing historical
artifacts alone do not veto a current evidence-based release. No redo of old provisioning.

UX prototype remains at its separate reviewed branch for owner usability review; redesign,
additional features and MCP Phase 3 are deferred until the present improvements are released.

## Completed development goal (reference)

**PROP-041 Phase 2 — chat records and changes household food safely** (owner-approved; autonomous
execution confirmed 2026-11-29). Chat can register purchases and prepared-but-raw ingredients, edit
storage and dates with full storage history (D-094), convert raw to prepared or cooked without double
counting, and apply several changes as one undoable request. Phase 1 is complete and held for the
owner's release approval (`planning/PROP-041-P1-RELEASE.md`). App feature scope stays frozen (D-090).

## Approach

- Sequential, solo, High risk (Hard Rule 10): TASK-103 (thaw history, D-094) → TASK-100 (convert,
  preparation state) → TASK-101 (`apply_changes`) → TASK-104 (household scenario suite, test-only).
  Each: Codex builder → fresh independent Codex STRICT review → verdict in REVIEW.md → integrate into `prop041-p2`
  as `approved` (held). Done: TASK-097, TASK-098, TASK-099.
- No new ingredient-name words (D-094 item 7); failures are fixed by declared type, preparation state,
  structured validation and class-level tests.
- Release gate hygiene: TASK-102 (tombstone fixture date) and TASK-105 (Sunday expiry-plan case) are
  test-only fixes from `main`, held for the owner's merge.
- **Owner holds:** no merge to `main`, no deploy, no production inventory change, Firebase stays on
  Spark, no paid service.

## Scope

**In:** TASK-100, TASK-101, TASK-103, TASK-104 (PROP-041 P2-1..P2-6 as tasked), TASK-105.
**Out:** app UI or features (D-090), new word lists, PROP-041 Phase 3, the UX consolidation prototype
(kept on its own branch), production changes.

## Source

Owner messages 2026-11-27 (Phase 2 D1-D3, D-092), 2026-11-28 (D-093), 2026-11-29 ("Continue
Autonomous Execution": thaw, classification, verification and boundary rules → D-094).

## Status

complete (development; release held) — TASK-097/098/099/100/103 `approved` (held, integrated into `prop041-p2`);
TASK-101/104 also `approved` and integrated. TASK-106 prototype is independently approved on its
separate development branch; TASK-107 documentation is approved and integrated here. TASK-102/105 approved fixture repairs are included
on the development track. Owner continuation (2026-12-01) authorizes planning, implementation,
independent Codex review and development integration across remaining Phase 2, followed by the
separate UX consolidation prototype and other unblocked authorized work. Main/deployment holds
remain. No stop between authorized tasks; record real blockers rather than bypassing failures.

## Previous milestone — PROP-041 Phase 1 (complete; release held for owner approval)

### Goal

**PROP-041 Phase 1 — conversational food safety and reliability** (owner-approved 2026-11-26).
Chat (ChatGPT via the MCP bridge) must give the same "safe to eat" answers as the app, never apply a
write twice, never merge new food into an old or unsafe lot, and make every chat removal recoverable.
Flexible Food System V1 is released and accepted (PR #6, 2026-11-26); application feature scope is
frozen (D-090).

### Approach

- TASK-091 moves the app's pure safety rules into `shared/foodSafety.js` with identical behaviour
  (parity-tested in browser and Node). TASK-092..095 build the Worker side on that one source.
- Strictly sequential, solo, one task per run (High risk, Hard Rule 10). Each task: Codex builds →
  independent QA + STRICT review → Claude re-runs gates, writes REVIEW.md, merges into `prop041-p1`.
- Exit gate: Worker suite, ledger contract, full app suite, parity test, then an owner-approved
  read-only live check in ChatGPT after deployment.
- **Owner deploy hold:** max landing state `approved`. No `main` merge, `wrangler deploy` or
  Firestore TTL setting until the owner approves.
- Separately: TASK-096 refreshes four outdated production smoke specs (tests only).

### Scope

**In:** TASK-091..095 (PROP-041 P1-1..P1-5), TASK-096 (smoke maintenance).
**Out:** PROP-041 Phases 2-3, any new app feature or UI (scope freeze, D-090), TASK-084/BQ-030/031,
changes to the owner's production inventory, Firestore rules, OAuth/second member.

### Source

Owner message 2026-11-26: "Accept the V1 release. Keep the application feature scope frozen.
Approve PROP-041 Phase 1 only … Use independent QA and review. Hold deployment until approval.
Correct the four outdated smoke tests separately as routine maintenance." · BQ-032, BQ-033 · D-090.

### Status

in-progress — TASK-091 and TASK-096 at `codex`; TASK-092..095 `todo` (sequential).

## Previous milestone (archived)

### Goal

Close four real user-reported gaps from alpha use (PROP-030/031/033/034), all auto-promoted
Low-risk P2 items via D-042. The previous milestone (TASK-014..016: automation gap fixes +
/audit redesign) is complete — all TASK-014..024 are `status: done` or `status: approved`
(the approved tasks are held at the `/merge` gate, not outstanding implementation work).

### Approach

- File order = build order: TASK-025 (P2) → TASK-026 (P2) → TASK-027 (P2) → TASK-028 (P2).
- All four are app-feature/bug tasks touching `app.js` and `index.html` only — no automation
  scripts, no Firestore/sync/auth paths (per D-042 auto-promote gate, Risk: Low). Reviews should
  land at `status: done` (auto-merge eligible) unless a specific diff unexpectedly touches a
  Hard Rule surface.
- Each task is independently testable; no cross-task dependencies.
- TASK-026/027/028 (2026-07-20: TASK-025 already done) are grouped under Sprint Execution Mode
  (`Risk: Low · Execution: Chained`, shared `source: BQ-024/025/026 (alpha-stability batch)`) so
  one `/go` press builds through all three in sequence instead of needing a separate press per
  task — requested directly by the human, who found repeatedly pressing `/go` for an
  already-fully-approved batch to be pure friction. No task in the group carries a `checkpoint:`,
  so it's one implicit checkpoint: Codex stops only once it runs out of ready tasks in the group,
  or hits a blocker/rework.

### Scope

**In:**
- TASK-025 (P2) — BQ-023: recipe paste nutrition parse + stop instructions at Nutrition header
- TASK-026 (P2) — BQ-024: one-tap "Clear expired" pantry action with explicit tombstoning
- TASK-027 (P2) — BQ-025: voice bulk-add auto-newline per spoken ingredient (no manual Enter)
- TASK-028 (P2) — BQ-026: Prep Mode active session persisted to localStorage (survive close)

**Out:**
- PROP-032 (cloud sync failure, Risk: High) — awaiting human review before any BUILD_QUEUE entry
- BQ-013/014/015 — still deferred; no change to their status

### Source

- BQ-023..026: auto-promoted 2026-07-16 via D-042 (Decision: Approve + Risk: Low in PROPOSALS.md)
- No BUILD_QUEUE item existed for TASK-014..016; those were authored directly from live chat.

### Status

complete — TASK-025..028 all shipped and are `status: done`; TASK-017/021/022/024 have since landed
as `done` too. **No task in `TASKS.md` is at `status: codex`**, so there is no active Codex queue.

Held at the `/merge` gate rather than outstanding implementation work: TASK-035 and TASK-038 (both
`status: approved`). TASK-037 is `status: blocked` on branch `task-037` (`7c4785d`); its original
blocker — the TASK-036 test regression — was fixed by TASK-040 and is now stale, so it needs a fresh
rebase onto `main` and a re-run before it can land.

Note (2026-08-23, autonomous plan run): every wave since TASK-042 — D-055 low-effort cooking, D-056
ready-food-first, D-057 kitchen truth, D-058 food-attention notifications, D-059 "what should we
eat?", D-060..D-064 cooking-method discovery — came from a **direct operator brief**, not from
`planning/BUILD_QUEUE.md`. PLAN.md has therefore not governed the recent milestones. The queue holds
nothing unconverted: BQ-016..BQ-026 are all reflected in `TASKS.md`, and BQ-013/014/015 remain
deferred by their own build notes. A new milestone here needs either a fresh human-approved
BUILD_QUEUE batch or an operator brief recorded as one — this run authored neither, by design.
