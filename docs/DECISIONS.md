# Decisions (ADR-lite)

> Why the important architectural choices were made — so they don't get silently reversed.
> Append-only. Never rewrite an entry; to reverse one, add a new entry and mark the old
> `Status: Superseded by D-0NN`. Read before replacing any existing approach.
>
> Optional `Verify:` line(s) on any entry are a machine-checkable pointer (D-046):
> `Verify: <file> contains "<literal text>"` or `Verify: <file> does not contain "<literal text>"`.
> Run `tools/Verify-Decisions.ps1` to check every one against the current code. Add one when a
> decision's correctness depends on something specific enough to name (a guard clause, a call site) —
> not every entry needs one.

---

## D-001 — Plain HTML/CSS/JS, no framework, no build step
Date: (pre-2026) · Status: Active
Context: Solo dev, GitHub Pages hosting, wants to edit and ship instantly.
Decision: Three static files (`index.html`, `app.js`, `style.css`). No React/bundler/transpile.
Why: Zero build means push-to-deploy in ~1 min; no toolchain rot; trivial to host on Pages.
Trade-off: One large `app.js`; global functions; manual imperative re-render. Accepted.
Supersedes: —

## D-002 — Single global `AppState` + imperative `render*()` re-render
Date: (pre-2026) · Status: Active
Context: No framework means no reactive data binding.
Decision: All state in one `AppState` object; each tab has a `render*()` that reads state and writes `innerHTML`.
Why: Simple, predictable, debuggable without tooling; matches the no-framework choice (D-001).
Trade-off: Manual "mutate state → call the right render fn → saveData()". Forget a step = stale UI.
Supersedes: —

## D-003 — Offline-first dual-write (localStorage + Firestore)
Date: (pre-2026) · Status: Active
Context: App must work with no account and offline (flaky mobile); cloud sync is a bonus, not a requirement.
Decision: `saveData()` always writes `localStorage`; also writes Firestore when signed-in + online.
Why: localStorage is the always-available source of truth; cloud is additive.
Trade-off: Two write paths and a reconciliation problem — solved by D-004.
Verify: app.js contains "saveToLocalStorage()"
Verify: app.js contains "saveToFirestore()"
Supersedes: —

## D-004 — Optimistic concurrency with union-merge on conflict
Date: (pre-2026) · Status: Active
Context: Same account on two devices can edit offline and sync later.
Decision: Firestore writes go through `runTransaction` with a `version` field; on version mismatch, merge both changesets by union-of-id rather than last-write-wins.
Why: No device silently loses data.
Trade-off: Merge is union-by-id, not field-level; simultaneous edits to the same recipe favor one side.
Supersedes: —

## D-005 — Backward-compat via `patchMissingNutrition()` instead of schema migrations
Date: (pre-2026) · Status: Active
Context: Recipes saved before a field existed load as plain JSON missing that field.
Decision: After loading recipes, call `patchMissingNutrition(AppState.recipes)`; use `|| []` / `|| {}` defaults elsewhere. No versioned migration system.
Why: Cheap, good enough for a single-file app; avoids a migration framework.
Trade-off: Every new recipe field needs a defensive default or a patch step. Easy to forget.
Verify: app.js contains "patchMissingNutrition("
Supersedes: —

## D-006 — Recipe photos in a Firestore subcollection
Date: (pre-2026) · Status: Active
Context: Firestore documents are capped at 1 MiB; base64 photos blow past that quickly.
Decision: Store each photo as its own doc at `users/{uid}/photos/{recipeId}`; compress to max 1000px JPEG ~0.7; cache in `recipePhotoCache` at render. Auto-migrate legacy inline photos on load.
Why: Keeps the main user doc small and under the limit.
Trade-off: Extra reads/writes and a migration path. Accepted.
Supersedes: —

## D-007 — USDA `DEMO_KEY` with local-DB-first nutrition lookup
Date: (pre-2026) · Status: Active
Context: Need nutrition data offline and without managing API-key secrets in a static site.
Decision: `searchNutritionDB()` checks `LOCAL_NUTRITION_DB` first; only falls back to USDA FoodData Central with the public `DEMO_KEY`.
Why: Most lookups resolve instantly/offline; no secret to store in a public repo.
Trade-off: `DEMO_KEY` is rate-limited (~1000/hr/IP); no retry/limit messaging. Accepted for now.
Supersedes: —

## D-008 — AI-first docs: stable anchors only, no line numbers
Date: 2026-06-24 · Status: Active
Context: `app.js` is one ~8,800-line file under active development; line-number refs in docs drifted constantly (caught during the feature-inventory audit).
Decision: Docs reference function/object names, DOM ids, Firestore paths, localStorage keys — never line numbers. `feature-inventory.md` was split into `/docs` (PROJECT, ARCHITECTURE, DATA_MODEL, FEATURES, DECISIONS) + root ROADMAP/STATUS; CLAUDE.md is the router.
Why: A reference that needs re-grepping after every commit is worse than none.
Trade-off: Slightly less precise navigation (search by name vs jump to line). Worth it.
Supersedes: the monolithic `feature-inventory.md`.

## D-009 — Task-driven lifecycle; no "session end"
Date: 2026-06-24 · Status: Active
Context: Interactive AI sessions have no reliable end event (you stop typing, context compacts, the tab closes). Anchoring doc updates to "session end" meant they happened inconsistently. Autonomous runs also stop mid-task on token/time budget.
Decision: Replace the session-based workflow with a task-driven lifecycle of six explicit events (Planning, Execution, Checkpoint, Task Completion, Commit, Next Task Selection), documented in `WORKFLOW.md`. Stopping mid-work = a **Checkpoint** (persist `TASK.md` Current Step + `STATUS.md`). Code and docs commit together. STATUS updates only at Checkpoint/Task Completion; ROADMAP advances only at Next Task Selection.
Why: Tasks have clean, observable boundaries; sessions don't. Checkpoints make unfinished work resumable with zero context loss across scheduled runs.
Trade-off: More explicit ceremony per task; the agent must judge completed-vs-partial-vs-blocked. Accepted — it's what makes 5–6h autonomous runs safe.
Supersedes: the session-based update protocol previously in `CLAUDE.md`.

## D-010 — Firestore write guard: never write before reading the cloud
Date: 2026-06-25 · Status: Active
Context: Signed-in users lost ALL cloud data around deploys/reloads. Root cause: `loadUserData()` is not awaited, `loadFromFirestore()` loads nothing if `navigator.onLine` flickers false, and writes (30s auto-save, the `online` event, renders) fire during that window. `saveToFirestore()` uses `tx.set` (full-document overwrite), so a save with a default/empty `AppState` wiped the cloud doc.
Decision: Add `AppState.cloudReady` (transient). `saveToFirestore()` refuses to write while it's false. It flips true only once the cloud baseline is known — `loadFromFirestore()` returned `loaded`/`empty`, an `onSnapshot` arrived, or a new account is being seeded (`initializeUserData`). It resets to false on each sign-in. The `online` handler loads (not pushes) when not ready.
Why: Makes overwriting un-read cloud data structurally impossible. localStorage still saves, so nothing is lost locally — the cloud write just waits until it's safe.
Trade-off: A cloud write can be briefly deferred until the baseline loads (seconds). Worth it to never wipe cloud data. Does NOT fix the deeper `tx.set` full-overwrite design (still merge-only-on-version-conflict) — left as debt in ROADMAP.
Verify: app.js contains "AppState.cloudReady"
Supersedes: —

## D-011 — Mobile capture pipeline: Telegram → n8n → captures/inbox → Triage
Date: 2026-06-25 · Status: Active
Context: Want to capture ideas from a phone while away and have the autonomous pipeline act on them, without GitHub Issues and without n8n needing to understand the planning files.
Decision: n8n (dumb capture) writes **one immutable markdown file per Telegram message** to `captures/inbox/` via the GitHub Contents API — no AI, no parsing of planning files. A Claude run's **Triage** event (new, runs first) categorizes, dedupes, enriches, routes into `planning/ROADMAP.md`, and **archives** the processed capture to `captures/processed/YYYY/MM/` for provenance. Repo reorganized: `planning/` holds ROADMAP/TASK/DONE; `captures/` holds inbox/processed; `STATUS.md` + `CLAUDE.md` stay at root (auto-loaded / automation-appended). `DONE.md` split out of ROADMAP.
Why: Capture must be reliable and dumb; judgment (dedupe, file hints, scoring) needs full repo context, which only the Claude run has. One-file-per-capture avoids the append/merge race of a single INBOX.md and gives an immutable event log.
Trade-off: A folder of capture files + an archive tree to keep tidy; `run-claude.ps1` and all doc paths updated to the new layout. Accepted.
Supersedes: the unused root `n8n-telegram-github.json` (GitHub-Issue approach).

## D-012 — Triage scores captures against PROJECT.md North-star goals
Date: 2026-06-25 · Status: Active
Context: Captures arrive unprioritized; a cosmetic idea shouldn't outrank a friction-reducing one just because it was sent later.
Decision: At Triage, score each item's alignment with the ranked **North-star goals** in `docs/PROJECT.md` (strong/some/weak). Priority = goal-alignment first, complexity (S/M/L) as tiebreaker. This sets the item's order in the Task Queue. `/idea` and `/research` are parked (never auto-built) regardless of score.
Why: Keeps the autonomous queue pointed at what actually moves the product, not at whatever was captured most recently. Scoring stays a documented heuristic (LLM judgment), not a rigid formula.
Trade-off: Triage ranking influences queue order, which is normally the human's lever — but it's intake ranking against goals the human defined, not the agent overriding an explicit human ordering. Accepted.
Supersedes: —

## D-013 — Light-only release: force light, remove dark mode
Date: 2026-06-25 · Status: Active
Context: Phones in dark mode auto-applied the app's dark theme (and the browser/WebView darkened native controls), making the UI look broken and eroding trust. Dark mode had been patched component-by-component, so it was inconsistent. Product decision: ship one polished light theme this release.
Decision: Force light regardless of the device setting, via web standards only — `<meta name="color-scheme" content="light">`, `color-scheme: light` on `:root`, and a static `data-color-scheme="light"` on `<html>`. Removed the theme-applying inline script, both `@media (prefers-color-scheme: dark)` blocks, the `[data-color-scheme="dark"]` token block, and every `[data-color-scheme="dark"] .x` component override. The existing `[data-color-scheme="light"]` block remains the single light theme, so the light appearance is byte-for-byte unchanged.
Why: Consistency and trust matter now; a quality dark theme is a redesign, not a quick fix. Forcing light is a few lines of standards — no hacks, no duplicate CSS.
Trade-off: No dark mode this release. Unused dark *primitive* tokens (`--color-dark-bg`, `--color-dark-surface`, `--select-caret-dark`, etc.) remain inert in `:root` — optional to delete. A future warm dark theme would be a deliberate design-system project (see the UX audit notes).
Supersedes: the previous auto/system dark mode behavior.

## D-014 — Self Review (code health) as a distinct gate before QA (correctness)
Date: 2026-06-25 · Status: Active
Context: `QA.md` verifies "does it work?" but not "is it good code?". An agent can pass QA while shipping overengineered, duplicated, or debt-laden code. Senior engineers self-review and simplify before verifying.
Decision: Add a distinct **Self Review** event between Execution and Task Completion (WORKFLOW.md), driven by `SELF_REVIEW.md` — a Code Health checklist (duplication, magic numbers, complexity, dead code, TODOs, reuse, naming, unnecessary state/DOM queries, extract-to-helper) plus the one-question gate **"Would I ship this?"**. Self Review = quality; QA = correctness; Self Review runs first so QA verifies the cleaned-up version. Wired into CLAUDE.md, PROMPTS.md (P10), and run-claude.ps1.
Why: Separating quality from correctness catches debt before it ships and keeps the codebase maintainable for long-term solo dev. Code-health checks are AI-verifiable (read the diff), so they fit autonomous runs.
Trade-off: One more gate per task. The honesty rule is preserved — if a "would I ship this?" hesitation is a human-verified aspect (feel/polish/device), the agent marks it `ship-pending-human-review`, never claims verification.
Supersedes: —

## D-015 — Gated pipeline: capture ≠ build; human approves, AI executes
Date: 2026-06-26 · Status: Active (migrating incrementally; Phase 0 done)
Context: Captures were auto-triaged straight into the build queue and built unattended to live — a stray `/feature` became a production change with no human decision. Capture (cheap, noisy, low-commitment) must not auto-convert into a shipped commitment.
Decision: Insert human gates and separate the stages, each with ONE responsibility:
`captures/inbox → Triage → PROPOSALS.md (pending) → [human approval] → ROADMAP.md (protected approved backlog) → AI Sprint Planner → [human sprint approval] → BUILD_QUEUE.md → Builder → staging → [human validation] → prod`.
The Builder reads **only** `BUILD_QUEUE.md`. `ROADMAP.md` is written only by the approval gate (the Sprint Planner reads it, never edits; the Builder never touches it). Phone = product management (approve via natural-language replies to digests — no new commands); PC = engineering + validation.
Why: Puts scarce human judgment on the two decisions that matter (what to build, whether to ship), removes the human from mechanical work, and stops unreviewed auto-builds from reaching real users. Single-responsibility per stage keeps each simple and debuggable.
Trade-off: Two extra approval gates (more deliberate, less "instant") — accepted; this optimizes for leverage, not automation. Migrated incrementally: **Phase 0 = the firewall** (Builder reads only BUILD_QUEUE; triage → Proposals; Task Queue retired). Later phases add enrichment/evidence, the approval digest, the optimizing Sprint Planner, and staging.
Supersedes: the D-009-era auto-promote-from-Task-Queue-and-build flow; the ROADMAP "Task Queue" is retired.

## D-016 — Goal-driven enrichment + modular stage contracts
Date: 2026-06-26 · Status: Active (extends D-015)
Context: Priority alone is context-free — the same proposal is worth building, or not, depending on the product's current phase. And a multi-stage pipeline (triage → approval → planner → builder) is brittle if stages share implicit assumptions instead of a defined interface.
Decision: (1) A single **Current Objective** lives in `ROADMAP.md` (e.g. "alpha stability"); every proposal is scored for **goal alignment** against it, plus **expected user value** and **why-now-vs-later**, and its AI-recommended priority is goal-*adjusted*, not raw. Changing that one line re-points the whole pipeline — the same idea can rank differently. (2) Every stage reads/writes a **documented structured contract** co-located with its artifact (`PROPOSALS.md` = the proposal contract; `BUILD_QUEUE.md` = the sprint/task contract; …), so any single agent can be improved or replaced without redesigning the others.
Why: Optimizes the batch for the current phase of the product, not just the loudest ticket; keeps the pipeline modular and debuggable (swap the Sprint Planner without touching triage). Makes human approval *evidence-based* rather than a guess.
Trade-off: Triage does more work per capture (richer proposals), and contracts must be kept in sync with the agents that read them. Accepted — the enrichment is what makes approval defensible, and the contracts are what keep the system maintainable.
Supersedes: — (extends D-015)

## D-017 — Messaging lives in n8n; Claude/PC emits structured output; reply gate is deterministic code
Date: 2026-06-26 · Status: Active (Phase 2; extends D-015/D-016)
Context: Phase 2 adds two-way Telegram — digest out, approval reply in. An earlier `Generate-Digest -Send` put message-sending on the PC, splitting messaging across two systems and duplicating what n8n already does.
Decision: **n8n owns all Telegram messaging** (it already manages the bot). **Claude/PC produces only structured output:** `tools/Generate-Digest.ps1` writes `planning/DIGEST.md`; n8n reads it from GitHub on a morning schedule and sends it. For replies, n8n drops the raw reply as `captures/decisions/<id>.md` (dumb transport, mirroring `captures/inbox/`); the deterministic `tools/Apply-Decisions.ps1` (no LLM) parses it and updates `PROPOSALS.md` status + appends approved items to `BUILD_QUEUE.md`. Both scripts are wired into `run-claude.ps1` (apply before build; refresh digest after). **Approve goes straight to BUILD_QUEUE**, collapsing D-015's two approval gates (roadmap-approve, then sprint-approve) into the single digest reply for now; Sprint-Planner batching becomes an optional later refinement.
Why: One system per concern — n8n = messaging, code = deterministic transforms, LLM = judgment only. The reply parser is a deterministic transform, so it is code, not the LLM (global rule). Validating the full read+write loop in real use beats simulating the read-only half.
Trade-off: The single-gate shortcut means an approved proposal skips a separate sprint-batching review — acceptable while the backlog is small; revisit if batches grow. `DIGEST.md` is a generated artifact committed to the repo so n8n can fetch it.
Supersedes: the `Generate-Digest -Send` (PC-side messaging) approach from earlier in Phase 2.

## D-020 — Last-Write-Wins tombstone resolution via per-item `updatedAt`
Date: 2026-07-03 · Status: Active
Context: `loadUserData()` merges localStorage tombstones into AppState via `mergeDeletions()`. When a second device signs in after having previously run Clear All Data, its localStorage contains tombstones for every recipe ID. Those stale tombstones wiped all Firestore data — the reconciliation `saveData()` wrote the tombstoned state back, and the PC's `onSnapshot` picked it up, deleting everything. An earlier workaround (D-020 v1) dropped `mergeDeletions()` entirely, which fixed the data-loss bug but meant offline deletions never propagated. That trade-off is unnecessary.
Decision: Implement Last-Write-Wins (LWW) tombstone resolution. Every item carries an `updatedAt` ISO timestamp. `applyTombstones()` removes an item only if its tombstone is **newer** than the item's `updatedAt`. Items without `updatedAt` (legacy) fall back to old behaviour (tombstone wins). Migration: `loadFromFirestore()` stamps legacy items with `data.lastSaved` (the document's last-save time) so stale tombstones from before that save lose. Local-only items are stamped with `localNow` before the union so fresh local additions survive any pre-existing stale tombstones. `mergeDeletions(local.deletions)` is restored — safe because LWW prevents stale tombstones from winning.
Why: LWW is the correct CRDT approach. A stale tombstone (created before the item was last confirmed in Firestore) loses because its timestamp predates the item's `updatedAt`. A legitimate offline deletion (created after the item was last saved) wins because its timestamp is newer. No trade-off needed.
Invariant: Whenever an item is created or modified, set `updatedAt = new Date().toISOString()` on it. Items that pass through `buildFirestorePayload()` pick up `firestoreSavedAt` on the next load if they somehow still lack it.

## D-019 — Explicit import overrides tombstone (import intent wins over prior deletion)
Date: 2026-07-02 · Status: Active
Context: `applyTombstones()` runs on every signed-in load and removes any item whose ID is in `AppState.deletions`. If a user imports a file containing IDs that were previously tombstoned (e.g. via Clear All Data), `buildFirestorePayload()` writes those tombstones back to Firestore alongside the re-imported items. On the next signed-in refresh, `applyTombstones()` silently removes the re-imported items — the user sees empty data after what appeared to be a successful import. The signed-out path never calls `applyTombstones()`, so the same import survives on a signed-out device, hiding the bug.
Decision: In `importData()`, before any `unionById()` call, delete `AppState.deletions` entries for every ID present in the import file. The rule: **explicit re-import overrides a prior deletion**. The alternative — requiring the user to manually clear tombstones or use a fresh ID — is invisible and unrecoverable, making it a data-loss bug, not a feature.
Why: An import is an explicit user intent to restore or add data. Silently discarding it because of a tombstone from a previous Clear All Data violates that intent. The cost is minimal: a deliberate re-import that wins over a prior deletion is correct behaviour.
Trade-off: If the user deleted an item intentionally, then imports a file that includes that same ID, the item reappears. This is the correct trade-off — a file-based import is a stronger signal than a prior interactive deletion. Tombstone semantics (delete propagates across devices) are unchanged for all other operations.

## D-018 — Delete-aware sync via tombstones (removes the union "resurrection" trade-off)
Date: 2026-06-29 · Status: Active
Context: Whole-document sync makes a *missing* item ambiguous — deleted, or not-yet-synced? An earlier fix (union local into cloud on sign-in) stopped data loss but could **resurrect** a deleted item, and a near-empty session could still clobber a populated cloud. A user (dogfooding) rightly pushed back: real apps don't have this trade-off.
Decision: Record deletions **explicitly** as tombstones — `AppState.deletions` = `{ id: deletedAtISO }` — synced as a normal payload field and honoured in **every** merge (sign-in union, concurrent-conflict merge, realtime listener). Deletions are detected by **diffing the curated lists against a per-session baseline** refreshed after each load/merge (`recordLocalDeletions`), so **no delete handler is instrumented** (avoids missing a call-site). `applyTombstones()` drops tombstoned ids after every union; a re-add gets a fresh id so it isn't suppressed. `groceryList` is excluded (it regenerates from the plan). Tombstones >180 days are purged to bound growth. Tombstoned keys: recipes, pantry, customIngredients, customHacks, cookedMeals, userIngredients.
Why: Removes the trade-off entirely — deletes propagate and **stick**, data is never lost, and a near-empty session adopts the cloud instead of overwriting it. Baseline-diff keeps the change contained to the sync functions.
Trade-off: the deletions map grows (bounded by the 180-day purge); a re-add after delete creates a new id (acceptable). Verified in isolation (delete propagates · no resurrection · re-add works · union never loses data) but **not** against live Firestore — needs real multi-device verification.
Supersedes: the union-on-sign-in resurrection trade-off from the prior sync fix.

## D-021 — `Next` command: read-only state recommendation as the default entry point
Date: 2026-07-03 · Status: Active
Context: The human had to manually inspect `PLAN.md`/`TASKS.md`/`REVIEW.md` and decide whether Claude should Plan/Review or Codex should Continue every time a session started, after an interruption, or when a task went `blocked`/`review`. That decision is mechanical — the task's `status` field already determines whose turn it is — so making a human recompute it every time was pure overhead.
Decision: Add a single read-only command, `Next`, callable from either a Claude or a Codex session. It reads `STATUS.md`, `PLAN.md`, `TASKS.md`, `REVIEW.md`, and `planning/BUILD_QUEUE.md`, applies a fixed status-priority table (`blocked` > `review` > `approved` > `codex` > `in-progress` > `todo`, falling through to `BUILD_QUEUE.md` when nothing is active) to find the single current task, and outputs a 5-line report ending in exactly one recommended command: `Continue`, `Plan`, `Review`, or `Status`. `Next` is now the documented default entry point in both `CLAUDE.md` and `AGENTS.md` — the thing to type when context is unclear, after an interruption, or at the start of a session.
Why: `Next` is read-only for Claude because Claude's roles (Plan/Review/Architect) require judgment calls (scope, acceptance criteria, architecture fit) that must not happen implicitly as a side effect of "just checking state" — a diagnostic command that quietly started planning or approving work would blur Hard Rule 1 (nothing builds without human approval) and the Reviewer's "never rubber-stamp" discipline. Codex may act (proceed as `Continue`) only when `Next` resolves to `Codex → Continue`, because that is the one case where "whose turn is it" and "what should happen" are the same fact — the task is already `status: codex`/`in-progress` and Definition-of-Ready-complete, so proceeding just resumes an already-approved decision rather than making a new one. In every other case (`blocked`, `review`, `todo`, or nothing active) the right action requires Claude's judgment, so Codex reports and stops rather than guessing or escalating on Claude's behalf.
Trade-off: One more command to document in two files; `Next` duplicates (rather than replaces) `Status`/`Plan`/`Review`/`Continue` — accepted, since it's a router in front of existing commands, not a new capability, and staying strictly read-only means it can never itself introduce the class of bug it was built to prevent (an unreviewed build).
Supersedes: —

## D-022 — Overnight automation gated behind `$AUTOMATION_ENABLED`; commit-scope guard replaces Claude-builds-directly
Date: 2026-07-03 · Status: Active
Context: `run-claude.ps1` (Windows Task Scheduler, 9PM/2AM) still had Claude read `planning/TASK.md`, implement directly in `app.js`/`index.html`/`style.css`, and commit + push to `main` unattended — a behavior that predates D-021's Claude/Codex split and directly contradicts it (only Codex should ever touch app code; see `CLAUDE.md`'s Delegation Policy). The scheduled task was found still enabled and would have fired under the old behavior. Separately, converting an approved `planning/BUILD_QUEUE.md` item into `PLAN.md`/`TASKS.md` was interactive-only (the "Plan" command) — there was no automated link from an approved item to a Codex-ready task, and no notification when one existed.
Decision: (1) `run-claude.ps1` gains a master flag, `$AUTOMATION_ENABLED` (default `$false`) — while false, the script logs one line and exits before touching git or calling Claude. (2) The Claude session's job is now Triage + converting `planning/BUILD_QUEUE.md` items into `PLAN.md`/`TASKS.md` entries (`status: codex`) — never building. Its `--allowedTools` excludes `Bash(git commit *)`/`Bash(git push *)` entirely; it cannot ship anything itself. (3) After the session returns, the script (not the LLM) checks every changed file against an explicit allow-list of planning/doc paths; anything outside it (e.g. `app.js`) halts the run with no commit/push and a loud `STATUS.md` alert, rather than auto-discarding the change. (4) A new deterministic script, `tools/Generate-Codex-Notice.ps1`, reads `TASKS.md` for `status: codex` entries and writes `planning/CODEX_READY.md`; `n8n-telegram-digest.json` fetches it alongside `DIGEST.md` each morning and sends it only when it isn't the empty placeholder.
Why: The commit boundary is a deterministic transform (which files changed), not a judgment call — so code should enforce it, not a prompt. This makes "Claude never builds unattended" structurally true (two independent enforcement points: no commit tool, then a path-scope guard) rather than a hope. Codex remains something a human always triggers by hand ("Continue"); nothing in this pipeline invokes it.
Trade-off: Two extra moving parts (the flag, the guard) to reason about, and the overnight run is inert by default until manually re-enabled — accepted, since the alternative (an old unattended-build script now contradicting the new role split) was actively unsafe.
Supersedes: the "Claude builds directly overnight" behavior described in the pre-this-decision `run-claude.ps1` and `docs/09-automation.md`.

## D-023 — Sprint Execution Mode: risk-gated chaining with semantic checkpoints
Date: 2026-07-03 · Status: Active
Context: `Continue` builds exactly one `TASKS.md` task per invocation, and Review happens once per task — correct for anything risky, but pure overhead for a run of already-vetted, mechanical tasks sharing one `source:` (e.g. a multi-modal CSS sweep), where the human says "Continue" and Claude opens a review for each near-identical change. An earlier draft of this design used a separate `BATCH-xxx` entity (its own header, id-space, lifecycle) and a numeric task-count cap; both were rejected during review — a cap is arbitrary (a 20-task mechanical sweep is safer than a 2-task Firestore change), and `PLAN.md`/`TASKS.md`'s existing `source:`-grouping already represents "the sprint"; a parallel entity would just duplicate it.
Decision: Extend the existing `TASKS.md` group-divider comment (already grouping tasks by `source:`) with `Risk: Low|Medium|High` and `Execution: Chained|Solo`. Risk is classified by the group's single highest-risk task: **Low** = mechanical/repetitive/single-concern; **Medium** = real logic change but no Hard Rule surface touched; **High** = any task touches a Hard Rule surface (Firestore guard, `saveData()`, recipe-id handlers, `:root` block) or touches architecture/auth/security/database/the AI Dev OS itself. High is never eligible for `Execution: Chained`, full stop, re-verified fresh at every task boundary (Hard Rule 10). No task-count cap exists at any risk tier. Within a Chained group, tasks may carry a `checkpoint:` label — a short semantic name for a real engineering boundary ("Modal CSS migration complete"), never a count or a timer. Codex chains through same-`source:`, same-`checkpoint:` ready tasks and hands off for Review once a checkpoint's tasks are exhausted, even if later checkpoints in the group still have work queued. If a task inside a chained group fails, Codex marks it `blocked`, records the blocker, always appends `TEST_REPORT.md` regardless of outcome, and — instead of halting the whole group — skips only tasks that depend on the blocked one (leaving them `status: codex`, noting the skip in `CHANGELOG.md`), continuing to implement genuinely independent ready tasks. Codex halts the entire group only if the blocked task gates most/all of what's left, the blocker looks architecture/scope-level, a test failure could invalidate later assumptions, or the next task overlaps the blocked task's files/regions. Claude's review of a checkpoint is bucketed — Approved / Blocked / Rework / Skipped (dependency) — never a single bulk stamp; Rework tasks permanently exit chained execution (no re-entry).
Why: Reuses `PLAN.md`/`TASKS.md`'s existing sprint concept instead of inventing a parallel `BATCH-xxx` lifecycle — the smallest change that gets the behavior. Risk-gating instead of a count cap means a large low-risk sweep isn't artificially throttled while a small high-risk change still gets full individual scrutiny — size was never the right proxy for danger. Semantic checkpoints (vs. a numeric window) put the review boundary where an engineer would actually want to look, not at an arbitrary interval. Not halting the group on every blocker keeps one unrelated ambiguity from stalling work that doesn't depend on it, while the halt conditions stay conservative enough that a real cross-task risk still stops everything.
Trade-off: `TASKS.md`'s group header now carries more state (`Risk`/`Execution`/optional per-task `checkpoint:`) than a plain divider comment; Claude must classify risk correctly since it's the only real gate — a Low-risk group later found to touch a Hard Rule surface would need correcting (or splitting) rather than being caught by a structural check. Accepted: the header is still a plain comment/field, not a new file or id-space, and correctness is already Claude's job everywhere else in this system.
Supersedes: —

## D-024 — Telegram remote control: git-as-message-bus command dispatch, no inbound network path
Date: 2026-07-04 · Status: Active
Context: The gated overnight automation (D-022) only ever runs Claude's planning step, twice daily; Codex still requires physically sitting at the PC and typing "Continue." The goal was to let Telegram approve ideas, trigger planning, trigger a Codex build, trigger Claude's review, and report results, all remotely — while preserving every existing safety property (Preflight, fail-fast, no unattended app-code writes by Claude, no unattended merges). Two blocking facts shaped the design: (1) there is no confirmed headless/scriptable Codex CLI on this machine — `AGENTS.md` documents Codex as strictly interactive; (2) n8n (cloud-hosted) has no path to execute anything on the PC directly — it can only read/write files via the GitHub API. True instant push (a webhook hitting a local listener) was considered and explicitly rejected for this iteration: it would open the PC's first-ever inbound network path, needing its own auth and monitoring, to shave a couple of minutes off a poll-based design that has no attack surface at all.
Decision: Extend the existing capture/decision file-drop pattern with two new folders: `captures/commands/` (n8n writes one file per recognized Telegram command: `/status /next /go /run /build /review /stop /enable /disable`) and `captures/replies/OUTBOX.md` (an append-only outbox, same idiom as `DIGEST.md`/`CODEX_READY.md`, that `tools/Dispatch-Commands.ps1` writes to and a new short-interval n8n workflow — `n8n-telegram-replies.json`, ~2 min — reads, sends, and clears via a GitHub PUT). A new Scheduled Task ("Meal Prep Command Dispatcher," ~2 min, deliberately **no** `-WakeToRun`) runs `tools/Dispatch-Commands.ps1`, which routes each command to a phase runner: `/run` reuses `run-claude.ps1` unmodified (invoked without `-Scheduled`, so it never shuts the PC down); `/build` (new `tools/Run-Codex-Build.ps1`) creates/checks out a `task-<id>` branch from a clean `main` and either invokes Codex headlessly — only if `$env:CODEX_CLI_COMMAND` is explicitly set by the operator, never guessed at — or falls back to staging the branch and notifying the human to run Codex themselves; `/review` (new `tools/Run-Claude-Review.ps1`) checks out that branch and runs a restricted `claude -p` session. `/go` is a convenience command that computes the same priority table as `/next` (the `D-021` logic) and dispatches to whichever of run/build/review it recommends — `/run`/`/build`/`/review` remain available as manual overrides. Every phase runner keeps its own commit-scope guard mirroring its documented ownership exactly (planning: `PLAN.md`/`TASKS.md`/`STATUS.md`/`planning/`/`captures/`; build: everything except the named process docs + `docs/`/`planning/`/`captures/`/`library/`/`config/`/`.claude/`/`tools/`; review: only `REVIEW.md`/`TASKS.md`). D-027 later extends `/review` so an approved review can fast-forward and push `main` after test/merge gates pass; other phase runners still do not merge task branches. A single `automation.lock` file (gitignored, PID + timestamp, stale after 2 hours) is shared by the dispatcher, the phase runners, and `run-claude.ps1` so nothing here can ever overlap the twice-daily scheduled run or another dispatcher tick.
Why: Reuses every pattern already proven safe this session (allow/deny-list commit-scope guards, fail-fast halting, append-only outboxes, the branch-per-task convention already used interactively) instead of inventing new mechanisms — the only genuinely new pieces are the command/reply folders and the phase-runner routing. Not guessing at a Codex CLI invocation avoids the far worse failure mode of a wrong flag doing something unintended to a real repository. Rejecting the inbound-webhook option keeps the system's total attack surface at zero inbound paths, which was true before this feature and stays true after it — a couple of minutes of poll latency is judged worth that.
Trade-off: Command latency is bounded by the poll interval (~2 min typical, worse if the PC is asleep — the existing twice-daily `-WakeToRun` task is the backup path for anything sent while asleep), not instant. `/build`'s "prepared, notify" fallback mode (today's actual live behavior, since no headless Codex is configured) still requires physically running Codex — it stages the branch and shortens the trip, but doesn't remove the human step. A rare race exists where the reply-relay's clear-PUT can lose a same-moment new append (mitigated by GitHub rejecting the stale-sha PUT with a 409, so the content merely survives uncleared until the next poll rather than being silently lost).
Supersedes: — (extends D-022's gated-automation model to the build/review phases)

## D-025 — Codex CLI headless execution confirmed; `/build` runs `codex exec` unattended, superseding D-024's manual fallback
Date: 2026-07-04 · Status: Active
Context: D-024 built `/build` around the (then-true) assumption that Codex had no headless invocation — `AGENTS.md` documented it as strictly interactive, and nothing on the machine's `PATH` proved otherwise, so the design deliberately never guessed at flags and fell back to staging a branch and asking a human to open Codex themselves. That assumption is now verified false: `codex exec -C . --sandbox workspace-write "Continue"` runs unattended, correctly reads `AGENTS.md`/`TASKS.md`, follows the AI Dev OS, and refuses to act when no `status: codex` task exists — the same contract a human typing "Continue" gets.
Decision: `tools/Run-Codex-Build.ps1` now invokes `codex exec -C <repo root> --sandbox workspace-write "Continue"` directly (via `Start-Process` with redirected stdout/stderr, timed for duration) instead of the `$env:CODEX_CLI_COMMAND`-gated fallback. A new Preflight check confirms `codex` resolves on `PATH` before anything else, mirroring `run-claude.ps1`'s existing `claude`-CLI check. Before invoking, the script snapshots every `TASK-<id>` currently `status: codex` (the "tracked set" — plural, because a Sprint Execution Mode/D-023 chained group can legitimately advance more than one task in one invocation; the chaining logic itself lives in `AGENTS.md`, which Codex reads on its own — the wrapper only classifies outcomes across the tracked set afterward). Results classify into: no codex work available (tracked set empty, Codex never invoked), success→review (commits/pushes, then **automatically invokes `tools/Run-Claude-Review.ps1`** and folds both results into one reply — no separate manual `/review` step needed after a clean build), blocked (Codex's own blocker note is committed/pushed, no auto-chain), or failure (either `codex exec` exited non-zero, or exited 0 but advanced no tracked task) — either failure mode marks the affected task(s) `blocked` with the specific reason rather than leaving them silently re-triable. The existing deny-list commit-scope guard runs unchanged, applying regardless of `codex exec`'s exit code, before any commit happens. The "Meal Prep Command Dispatcher" Scheduled Task's `ExecutionTimeLimit` is raised from 10 minutes to 2 hours (matching "Meal Prep Claude Overnight") since a real Codex build can legitimately take longer than a quick poll cycle.
Why: The whole point of D-024's fallback was refusing to guess at an unverified invocation; now that the invocation is verified, keeping the fallback would just be manual toil the system no longer needs. Reusing the existing deny-list guard, Preflight pattern, and fail-fast contract means this is exactly what it was framed as — one implementation detail replaced, not an architecture change. Auto-chaining into Review (rather than requiring a separate `/build` then `/review` round-trip) collapses the two remaining manual steps in the loop into one Telegram interaction while still never skipping the review gate itself.
Trade-off: A real Codex build can take meaningfully longer than the dispatcher's normal ~2-minute cadence, hence the timeout bump — during that time the shared `automation.lock` blocks any other phase from running, which is intentional (no overlapping builds) but means `/status`/`/next` while a build is in progress will report "busy" rather than fresh state. Whether `--sandbox workspace-write` permits Codex to `git commit` on its own is unconfirmed either way — doesn't matter, since the wrapper's own post-invocation commit step picks up whatever Codex left in the working tree regardless.
Supersedes: D-024's `/build` fallback design (the rest of D-024 — the command set, the file-drop dispatch, the polling architecture, the outbox — is unaffected and remains active).

## D-026 — `/go` is a mission-based autopilot: one command drives plan→build→review to a verdict
Date: 2026-07-05 · Status: Active
Context: After D-025 the loop still exposed its internals to the Telegram user — `/go` executed exactly one `Get-NextAction` result (one of plan/build/review) and stopped, so shipping one feature meant several `/go` round-trips (plan, then build+review, then merge) and the user had to track "whose turn is it" between presses. The goal: one Telegram command = one unit of user-meaningful progress, with the Claude/Codex split kept fully intact internally but invisible from Telegram. Framed as *missions* (drive one approved item through review; D-027 later extends that to merge) rather than *phases*; ownership flips (Claude plan → Codex build → Claude review) are internal mechanics and must never, by themselves, stop the run — only a real external condition (needs human input, safety, or budget) does.
Decision: `/go` now runs `Invoke-Autopilot` in `tools/Dispatch-Commands.ps1`, a thin orchestration layer over the phase runners (`run-claude.ps1`, `Run-Codex-Build.ps1`, `Run-Claude-Review.ps1`) — so every preflight, fail-fast halt, and commit-scope guard is preserved by construction, since those live inside the runners the loop only sequences. One `/go` = **one mission**: (1) release autopilot's own retryable auto-blocks; (2) run planning once if approved work exists but nothing is build-ready; (3) build exactly one dependency-satisfied task; (4) auto-review it; (5) D-027 auto-merges it if approved; (6) report an aggregate summary. Key mechanisms: **Priority** is enforced by planning keeping pending `status: codex` tasks in P1→P2→P3 file order (Codex self-selects the first `status: codex` task per AGENTS.md, so file order == build order — no change to the build runner). **Outcome reflection** is now defensive only for approved tasks because D-027 carries the reviewed branch's `done` status onto main during the fast-forward. **Skip-and-continue / rework / dependencies** all share ONE mechanism: autopilot sets a task `blocked` with an `auto:`-prefixed note to pull it out of Codex's candidate set, and at the start of each `/go` re-evaluates only its own `auto:` blocks (retry rework strikes < 3; release merge-waiters once the dependency branch is merged) — human-set blocks are never touched, and the note itself carries persistent state (strike count, merge-wait reason), so no separate state file is needed. A rework escalates a strike (1/3, 2/3, 3/3) across separate `/go`s and auto-blocks permanently at 3. A dependency is satisfied only if its task branch is already merged into main (`git branch --merged`), never merely `done`-on-a-branch. Budget: 30 minutes OR 10 AI actions (plan/build/review each = 1), whichever trips first — a safety cap a single mission rarely approaches. Standalone `/status /next /run /build /review /stop /enable /disable` are unchanged for power-user/debug use; a `/log` command tails the session log.
Why: One command producing a real, reviewed, merged result — with a scannable summary and detail only on failure — is the friction reduction the remote-control feature was for, without weakening any guard (they remain inside the phase runners). "One mission per `/go`" (rather than draining the whole queue in one press) keeps each press bounded and idempotent. Encoding strike/merge-wait state in the task's own `auto:` blocker note (vs a side file) makes it committed, reboot-durable, and human-visible in TASKS.md.
Trade-off: Superseded in part by D-027. Originally, `done` on main meant "approved, ready to merge — code still on its branch" for the window between build and the human's merge. D-027 removes that stop point by auto-merging approved reviews after test and fast-forward gates pass. The remaining D-026 trade-off is priority ordering: priority is only as deterministic as planning's file ordering; the planning prompt is instructed to keep pending codex tasks in priority order and to reorder only pending codex blocks (never done/review/blocked).
Supersedes: nothing — extends D-024/D-025 (`/go` was previously the one-shot dispatcher; the command set, dispatch, guards, and `/build`'s own auto-chain into review are all reused unchanged).

## D-027 — Approved review auto-merges with test and fast-forward gates
Date: 2026-07-06 · Status: Active
Context: D-026 intentionally stopped at "approved, ready to merge" because merge-to-main was still treated as a human shipping decision. In practice, Claude review already is the approval gate for a `TASKS.md` task, and the remaining manual merge step became pure friction: the user had to come back to the PC just to run the same deterministic fast-forward after every passed review. That friction also weakened the automation loop because dependency checks key off actual merge state, so a task could be approved but still block its dependents until the user performed a mechanical merge.
Decision: `tools/Run-Claude-Review.ps1` now owns the post-review merge. After Claude writes `REVIEW.md`, updates only the reviewed task's `TASKS.md` status, and the review commit is pushed to the `task-<id>` branch, the runner checks the final status. If and only if the status is `done`, it runs `npm test` on the reviewed branch with a 10-minute timeout, verifies `main` is an ancestor of the task branch (`git merge-base --is-ancestor main task-<id>`), checks out `main`, fast-forwards with `git merge --ff-only task-<id>`, and pushes `origin/main`. If review returns `codex`, if tests fail or time out, if the branch is dirty, or if `main` cannot fast-forward, the runner reports the blocker and leaves `main` unchanged. `/build` and `/go` inherit this through their existing auto-review chain; no extra Telegram command is required. `-NoAutoMerge` and `-NoPush` remain available for manual/debug runs.
Why: This keeps the human judgment boundary exactly where it already was — Claude's review verdict — while removing the mechanical merge step after that verdict. Testing before the fast-forward gives the same tree confidence without moving `main` first. Fast-forward-only avoids merge commits, conflict resolution, or hidden reconciliation logic. Dependency gating becomes simpler and truer: a successful mission ends with the task branch actually merged, so later tasks can build from the reviewed code.
Trade-off: A passed review now pushes `main`, so GitHub Pages can deploy without a separate human action. That is intentional for the automation path, but it raises the importance of Claude's review and the branch test gate. If a user wants to inspect a passed review before shipping, they can run `tools/Run-Claude-Review.ps1 -NoAutoMerge` or `-NoPush` and merge manually.
Supersedes: D-026's "ready to merge" stop point. D-026's mission structure, retry/blocker state, and phase-runner reuse remain active.

## D-028 — Sign-in merge resolves a duplicate by last-write-wins, not cloud-always-wins
Date: 2026-07-08 · Status: Active
Context: The sign-in / reload merge in `loadUserData()` unions this device's `localStorage` into the freshly-read cloud copy so data built while signed out is never shadowed (the union added by D-018's neighbours). But it resolved a true duplicate id by *cloud always wins* (`unionById` argument order). That silently discarded a **local edit to an existing item** whenever that edit reached `localStorage` but not the cloud — e.g. an inventory storage-location change (`setPantryStorage`) made while signed out, offline, or during the post-load window when `saveToFirestore()` is gated by `!cloudReady` (Hard Rule 6 / D-010). On the next reload the older cloud copy overwrote the edit, so a pantry item moved to "counter" reverted to its inferred default ("fridge" via `inferStorage`). Additions survived (they are not duplicates); edits did not. A per-item timestamp already existed (`updatedAt`, added for tombstone LWW in D-020) but nothing bumped it on edit, and the union ignored it.
Decision: Two coordinated changes. (1) New `unionByIdLWW(cloudArr, localArr, stats)` resolves a duplicate id by newer `updatedAt`; a tie or a missing timestamp keeps the **cloud** copy — the pre-existing default — so a stale local session still never clobbers good cloud data. The load-merge now unions with it *before* the fallback stamp that fills untimestamped items with load-time `now`, so that synthetic stamp can no longer masquerade as a fresh edit and win. `stats.localWins` forces the merged-superset re-sync (`saveData()`) even when list lengths are unchanged. (2) New `stampUpdated(item)` sets `item.updatedAt` to now; it is called in every in-place mutator of a synced inventory item — the pantry editors (`setPantryStorage`, `togglePantryStaple`, `cycleStapleLevel`, `updatePantryDate`, `togglePantryDateMode`, `updatePantryShelf`, `updatePantryQty`, `updateBrowserItemQty`, `setBrowserItemLevel`, `dismissSuggestedGroceryItem`) and the cooked-meal editors (`setCookedStorage`, `updateCookedDate`) — right before `saveData()`.
Why: A local-only edit that never synced and an older cloud copy can only be ordered by a reliable per-item timestamp; document-level `version` cannot detect it (a gated save never bumps the version). Stamping only the item actually edited — never blanket-stamping on save — is essential: a coarse "stamp everything now" would make an offline device's untouched items look freshly edited and clobber another device's real edits. Cloud-wins-on-tie means keys whose edits are *not* stamped (recipes, custom ingredients/hacks, user ingredients, grocery list) keep byte-for-byte identical behaviour, so the change is scoped to the inventory surface that reported the bug.
Trade-off: Only the inventory mutators are stamped, so the same edit-loss class still exists latently for other entity types (recipes, etc.); extending `stampUpdated` to those is a clean follow-up. Verified with a merge-logic unit test covering the offline-edit case, the stale-local-vs-newer-cloud regression guard, tie→cloud, local-only additions, and cloud-only survival.
Supersedes: nothing. Extends D-018's union and D-020's `updatedAt` LWW; the D-010 write guard and Hard Rules 5–6 are unchanged.

## D-029 — Delete-sync ignores a mass simultaneous vanish as a load-race artifact
Date: 2026-07-08 · Status: Active
Context: The tombstone delete-sync (D-018/D-020) infers a deletion in `recordLocalDeletions()`: any id present in `_idBaseline` (the id set snapshotted right after the last load/merge) but absent from `collectSyncedIds()` at save time is tombstoned with `now`. This assumes anything that vanished was deliberately removed by the user. But during a startup/sync race, `AppState.pantry` (or any synced list) can be momentarily empty while `_idBaseline` still holds every item — e.g. a default/empty `AppState` between page load and the awaited `loadFromFirestore()`/merge, or the concurrent `onSnapshot` path in `setupRealtimeListeners()`. A single `saveToFirestore()` in that window tombstoned the entire pantry, and the delete-sync then propagated that phantom wipe to every device (`mergeDeletions` → `applyTombstones`), leaving only the inventory empty because that was the list mid-edit. Reported after a deploy: edit pantry on PC → reload into the new build → PC pantry empties → the empty syncs across devices.
Decision: `recordLocalDeletions()` now refuses to record a *mass* simultaneous disappearance. It computes the vanished-id set and, if it is larger than `MASS_DELETE_GUARD` (5), logs a warning and returns **without** tombstoning and **without** advancing `_idBaseline` — so a genuine delete is still caught once the state settles. Real deletes are incremental (every edit calls `saveData()`), so 1–2 ids vanish per call; a whole category vanishing at once is a load-race signature, never a real user action. The intentional "Clear All Data" (`clearLocalStorage()`) is unaffected because it tombstones every id **explicitly** before emptying the arrays, so it never relied on this inference.
Why: The exact race is timing/data-dependent and not reliably reproducible in static analysis, so the guard is defence-in-depth at the correct layer — the delete-*inference* logic — making the catastrophic "whole list wiped and propagated" outcome impossible regardless of which race triggered the transient empty. An empty list written to the cloud *without* tombstones is self-healing (the D-028 union-merge restores it from `localStorage`/another device on the next load); the tombstone is the only un-healable part, so guarding its creation is the high-value fix.
Trade-off: A legitimate bulk delete of more than five items in a single sync interval (e.g. many items deleted while offline, then reconnecting) is ignored, so those items reappear on other devices and must be re-deleted — an annoyance, not data loss, and far preferable to a phantom mass-wipe. Does not retroactively clear phantom tombstones already in a user's cloud doc; those are cleared by an explicit Export → Import (D-019 import-overrides-tombstone). Verified with `node --check`, a five-case unit test (single/small-batch delete still tombstone, whole-pantry vanish does not, post-recovery real delete works, Clear All still wipes), and Playwright smoke.
Supersedes: nothing. Hardens D-018's `recordLocalDeletions` and complements D-028's union-merge (which heals a tombstone-free empty write).

## D-030 — Field-level Firestore merge replaces the full-document overwrite
Date: 2026-07-08 · Status: Superseded by D-031
Context: `saveToFirestore()`'s transaction wrote the whole document with `tx.set(ref, payload)` — a full-document overwrite where `buildFirestorePayload()` is the single source of what's written. Any `AppState` field omitted from that payload (a new field a developer forgot to add) was therefore silently dropped from the cloud on every save, and the write replaced rather than merged the cloud doc. The non-transaction fallback path already used `setDoc(ref, payload, { merge: true })`, so the two write paths were inconsistent. Flagged as debt in D-010's trade-off ("does NOT fix the deeper `tx.set` full-overwrite design") and in ROADMAP Known Issues. Serves north-star goal #2 (never lose user data).
Decision: The transaction write now uses `tx.set(ref, payload, { merge: true })`, matching the fallback. Firestore merges top-level fields — those present in the payload are written (arrays still replaced wholesale, as before), those absent are preserved instead of wiped. The version-conflict union (`mergeCloudConflict`) and tombstone handling are unchanged. Separately, a `reportError()` helper forwards handled failures at the three data-integrity catches (failed save, failed load, sign-in merge) to Sentry, which was activated via the Loader Script in `index.html` (public-key URL, safe to commit).
Why: `merge:true` is a strict safety improvement — it can only ever preserve more, never wipe an unlisted field — so it removes the silent forgotten-field data-loss class at near-zero complexity by reusing the already-working fallback pattern. Error signals matter because both recent data-loss bugs (D-028, D-029) were found reactively; with real users arriving, a swallowed sync failure must surface instead of dying in a console line.
Trade-off: `merge:true` does not deep-merge arrays (a version conflict still resolves element-level via the union path) and does not stop a transiently-empty array from overwriting a populated cloud array — that residual is self-healing via D-028's union-merge on the next load and was deliberately deferred (the "don't shrink a cloud list to empty" write guard). Real Firestore write behaviour can't be unit-tested locally; confidence rests on mirroring the fallback path already running in production, plus `node --check` and Playwright smoke.
Supersedes: resolves the "full-document overwrite" gap in ROADMAP Known Issues and D-010's deferred trade-off. Hard Rules 5–6 and the D-010 `cloudReady` write guard are unchanged.

## D-031 — Revert to full-document Firestore write; `merge:true` broke tombstone clearing (reverses D-030)
Date: 2026-07-08 · Status: Active
Context: D-030 switched `saveToFirestore()`'s transaction write to `tx.set(ref, payload, { merge: true })` to stop a forgotten `buildFirestorePayload()` field being wiped. But Firestore's `merge:true` deep-merges MAP fields and never removes keys absent from the payload. The `deletions` tombstone map is a map field, so clearing a tombstone (`delete AppState.deletions[id]`, which import does per D-019) stopped propagating to the cloud — the stale key survived the write. On the next sync/reload, `applyTombstones()` read that surviving tombstone and re-deleted the freshly-imported item. Symptom: "imported data disappears after ~a minute" (a realtime-sync tick, or another device's auto-save, re-reading the un-cleared cloud `deletions`). D-030's premise that `merge:true` "only ever preserves more, never wipes" was wrong for map key-removal.
Decision: Revert both write paths (the transaction `tx.set` and the non-transaction `setDoc` fallback) to a full-document write (no `merge:true`), which REPLACES the whole document — so the `deletions` map is replaced and a cleared tombstone is actually removed. Restores the pre-D-030 behaviour under which import was durable (D-019, verified 2026-07-02). The `profiles/{uid}` displayName write keeps `merge:true` (a different doc with no `deletions` map — correct there). D-030's Sentry / `reportError()` half is unaffected and stays.
Why: The bug is active data loss (re-imported items vanish); D-030's benefit was a theoretical forgotten-field wipe that has never actually occurred. Correctness of tombstone clearing outweighs speculative forgotten-field protection. Keeping `merge:true` but force-replacing `deletions` via `FieldValue.delete()` per removed key was rejected as unjustified complexity for a non-problem.
Trade-off: The forgotten-field gap D-030 addressed is back — a field omitted from `buildFirestorePayload()` won't sync to the cloud (it still persists in localStorage). Accepted as a minor, developer-visible risk; a build-time assertion that the payload covers all synced `AppState` keys is the right guard if it ever matters, not a runtime merge. Real Firestore write behaviour isn't unit-testable locally; confidence rests on this being the known-good pre-D-030 behaviour plus `node --check` and Playwright smoke.
Supersedes: D-030. Re-frames the ROADMAP "full-document overwrite" note as an accepted design choice rather than a gap to close.

## D-032 — Risk-gated auto-merge: reversible work auto-ships, red-zone work is held for a human
Date: 2026-07-11 · Status: Active
Context: D-027 made an approved review auto-merge and deploy, which is the right default — hand-reviewing every CSS tweak is pure friction, and the human wants continuous, low-friction shipping ("revert if something breaks"). But "just revert it" is only true for **code**. This week proved the exception the hard way: the `merge:true` change (D-030) passed a careful review, auto-shipped, and silently made imported data vanish. Reverting the code (D-031) fixed *future* imports — it could not un-delete data already lost. The same week, a load-race tombstoned an entire pantry (D-029). Data loss is the one failure class that a revert cannot undo, and "never lose user data" is north-star goal #2. Meanwhile the automated reviewer is the same reviewer (Claude) either way, so "we already have review" does not make the data surface safe to auto-ship unwatched.
Decision: Split the approved verdict into two landing states, chosen by **blast radius, not confidence**. `done` = approved AND reversible (UI, CSS, copy, additive non-data features) → auto-merges and deploys, exactly as D-027 does today. `approved` = approved BUT red-zone (Firestore / sync / storage, the tombstone-merge-deletion machinery, `saveData()` / the `cloudReady` write-guard, auth, security, or the AI Dev OS / automation itself) → **held**: `main` is not merged, the branch is reported, and the human merges after a glance. Rework stays `codex`. When torn, choose `approved`. The reviewer states which gate it picked, and why, in `REVIEW.md`.
Why: This needs almost no new machinery — `Run-Claude-Review.ps1` already gates auto-merge on exactly one condition (`if ($newStatus -eq 'done')`), and `approved` was already an unused state in the status legend. So the gate is a reviewer *rule*, not new pipeline: the only code change is the review prompt (teach it which status to pick) plus an explicit `approved` branch that reports "HELD for your merge" instead of falling through to a generic message. Keeps ~80% of work auto-shipping at zero friction while putting a 30-second human glance on the ~20% that can cause irreversible harm.
Trade-off: Red-zone tasks no longer ship hands-off — they wait on the human, so a walk-away `/go` can end with an un-merged branch. That is the point. Mis-classification is possible (the reviewer decides), which is why the tie-break is biased to `approved`. Enforcement lives in the review prompt, so a reviewer that ignores the rule can still set `done` on a data change; the guard is a convention, not a hard interlock.
Supersedes: nothing. Refines D-027 (auto-merge stays, but only for `done`) and complements D-023's risk tiers. Pairs with the operator habit of periodic data Export — the only real undo for the red zone.

## D-033 — Sleep by default, wake to work: the dispatcher wakes the PC instead of requiring it to stay on
Date: 2026-07-11 · Status: Active
Context: The remote-control design (D-024/D-026) quietly assumed *the PC is always on*: the Command Dispatcher polled every 2 minutes with `WakeToRun` deliberately **off**, and the overnight planning run ended in `shutdown /s`. Verifying the live machine config (rather than the docs) surfaced three faults that together made remote development **impossible whenever the machine slept**: (1) the Dispatcher scheduled task was **DISABLED** (last run 2026-07-08) — Telegram commands were not being polled at all; (2) even enabled it could not wake the machine (`WakeToRun = False`); (3) the AC power plan had sleep-after-idle set to **never** — the "always on" assumption baked into hardware settings — while the overnight run could power the PC **fully OFF (S5)**, a state no Task Scheduler wake timer can recover from. Net: the human could send `/go` from their phone and nothing would ever build.
Decision: Re-wire for **sleep by default, wake to work**. (a) Command Dispatcher: enabled, `WakeToRun = True`, repetition relaxed from 2 min to **30 min** — waking every 2 minutes would defeat sleeping entirely. (b) AC sleep-after-idle: **15 min** (was never). (c) `run-claude.ps1`: the overnight `-Scheduled` end-of-run now **sleeps** the PC (`SetSuspendState`) instead of `shutdown /s` — sleep (S3) and hibernate (S4) are wakeable, a full power-off (S5) is not. (d) `Dispatch-Commands.ps1`: asserts `ES_SYSTEM_REQUIRED | ES_CONTINUOUS` for the life of the process, so a 10–15 minute Codex build dispatched from a timer-wake cannot be suspended mid-flight by the unattended-sleep timer; Windows releases it on process exit, so the PC idles back to sleep on its own.
Why: This is the only configuration that delivers what the operator actually asked for — a PC that **sleeps** (power) **and** supports **remote continuous development** (send `/go` from anywhere; work lands without them). Nothing is lost while asleep: n8n writes commands into the repo via GitHub, and `StartWhenAvailable = True` drains the whole backlog on the next wake. Wake timers were already permitted in the power plan, so no BIOS/hardware change was needed.
Trade-off: Up to ~30 minutes of latency on a remote command (the wake interval) versus ~2 minutes on an always-on PC — judged irrelevant for autonomous work nobody is watching, and the interval is a one-line change. The PC now wakes ~48×/day even with an empty queue; each wake is seconds of work before it re-sleeps on the unattended timer. Changing a scheduled task requires an **elevated** shell, so the task half of this decision must be applied by the human (command documented in `OPERATOR.md`); the power-plan and script halves are already in place.
Supersedes: nothing. Corrects D-024's "deliberately no `-WakeToRun`" choice — right under its own assumption (the PC is on anyway), wrong the moment the operator wanted the machine to sleep.

## D-034 — The AI Dev OS is a separate installable repo, and installs are verified by execution

Task: OS extraction (`ai-dev-os`) · 2026-07-13

Decision: Lift the generic OS out of this app into its own **`ai-dev-os`** repo. Apps consume it via `Install-AiDevOs.ps1 -Config apps/<app>.json`, which renders four values (`appName`, `appSlug`, `repoSlug`, `localPath`) into every machine-readable file. Re-running the installer **is** the upgrade path: it overwrites the generic set and never touches what the app wrote. Ship a **`Doctor.ps1`** alongside it that verifies an install by *executing* against reality, and wire the **Guardian Gauntlet** (`security-guardian` + `quality-guardian`) into the review gate for real.

Why: Porting this OS to a second app (ChronaSense) produced **six bugs, none of which threw an error**. n8n workflows pointed at the wrong repo — GitHub returned **200 OK** and cheerfully wrote into *this* repo. Both apps shipped workflow files with identical names, so the wrong ones were imported invisibly. The digest's source files were missing — a 404 that surfaced days later on first fire. A commit landed on a feature branch while `git push origin main` reported **success**. The fine-grained PAT was not scoped to the new repo — a 403 that only appeared on the first *write*. And this app's name was left scattered through the new app's docs, where nothing complained because docs do not execute.

The common thread is that **every failure was silent**, and a checklist cannot catch a silent failure — only execution can. So the doctor resolves the git remote, parses the workflow JSON, calls the GitHub API, and performs a **real write with the real token**, then deletes it. Anything it cannot check is reported **SKIPPED, never passed**: a gate that claims "pass" without running is worse than no gate, because it launders unverified work as verified. Verified by re-introducing all seven failures into a scratch install — the doctor catches every one, and a clean install produces zero false positives.

## D-035 — An idle `/go` triages instead of dead-ending

Task: autopilot idle behavior · 2026-07-13

Decision: `/go`'s planning phase now fires when there is **either** approved work to convert **or** new captures to triage — previously only the former (`no codex tasks AND unconverted BUILD_QUEUE > 0`). Since the planning phase already does both jobs (STEP A triages `captures/inbox` → `planning/PROPOSALS.md`; STEP B converts approved BUILD_QUEUE items → tasks), widening the trigger costs one condition and no new machinery. The summary now reports `TRIAGED n new idea(s) into proposals` and points at the next real action (`reply Approve <n>, then /go`).

Why: The old condition made `/go` a **dead end exactly when it was most needed**. With the build queue empty and ideas sitting in the inbox, `/go` replied "nothing to do" and did nothing — the captures could only be triaged by the overnight run, so an idea sent in the morning was invisible until the next day's digest. Caught live: all 13 tasks `done`, **six captures untriaged**, and `/go` idle. For a phone-first operator the whole value of one command is that it always does the next useful thing; "nothing to do" while six of your ideas rot in a queue is a broken promise, not a safe default. Approval is still the human's (Hard Rule 1) — triage only produces *proposals*, it never queues or builds anything.

Extraction itself was overdue for a structural reason: while the OS lived only here, this repo was the de facto master and every other app held a *copy* that began rotting immediately. Not hypothetical — this app's own `setup-command-dispatcher-scheduler.ps1` had silently drifted from the live D-033 config and was sitting ready to undo it the moment anyone re-ran it.

The Guardian Gauntlet was the sharpest case of the same disease: `AI-DEV-OS.md` has advertised "Build → **Guardian Gauntlet** → Document" since v1.1, but `Task` was never in the reviewer's `--allowedTools`. The reviewer had no tool with which to spawn a guardian, so it reviewed alone — for months — while the documentation asserted otherwise. Documentation that describes machinery nobody built is not aspiration; it is a false claim that stops anyone from looking.

Trade-off: Two files the manifest called "generic — per-app change: none" (`SYSTEM-OVERVIEW.md`, `AI-DEV-OS.md`) turned out to carry real app state, so the installer protects them and warns about drift rather than overwriting; OS improvements to those two must be merged by hand. The installer also **preserves `$AUTOMATION_ENABLED`** across upgrades — writing the template's value blind would either switch a validated app's overnight automation off, or switch a brand-new app's on, both silently. (This is not theoretical: it happened to ChronaSense during this very change, and the doctor is what surfaced it.) Guardians add latency and tokens to every review; a confirmed security finding now blocks approval outright, which is the point.

Supersedes: `AI-DEV-OS.md` "Not yet done — true extraction (parked)".

## D-036 — Held red-zone branches can be merged from the phone, in two steps

Task: `/merge` command · 2026-07-14

Decision: Add a `/merge` Telegram command, implemented as a phase runner (`tools/Run-Merge.ps1`) in two deliberate steps. `/merge TASK-014` replies with what the branch **touches** — the file list, the diff stat, a GitHub compare link, and the reviewer's own recorded reason for holding it, quoted verbatim — and merges **nothing**. `/merge TASK-014 yes` then runs the gates and fast-forwards `main`.

Why: D-032 holds red-zone work (data/sync/storage, auth, security, the OS itself) because a human should see what it touches before something irreversible lands. But look closely at what that gate was actually enforcing: **"be at a PC."** That was never the safety property. The safety property is **"you looked."** Being at a keyboard was incidental — and the incidental part had a real cost: a held branch could sit unmerged for days simply because the operator was away, which is precisely the friction this whole system exists to remove.

A diff reads perfectly well on a phone. So `/merge` removes the desk and keeps the looking.

The genuine risk was never the phone — it is that typing `/merge` is so cheap it becomes a **reflex**, and red-zone work gets rubber-stamped from a bus stop. That would quietly destroy the one gate protecting against unrecoverable data loss. Hence the two-step: the summary step **cannot merge anything**, so seeing what a change touches is unavoidable, while ignoring it remains a deliberate act rather than a reflex. Showing the reviewer's *own* stated reason for holding it ("Reversible in code, NOT reversible in data") is the single most useful sentence at that moment, so it is surfaced rather than re-derived.

`/merge <id> yes` is held to **exactly** the auto-merge's standard — never a lower one just because it arrived by text message: the task must be `status: approved` (never `codex`/`review`/`done`), `main` and the branch must be clean, `npm test` must pass on the branch and leave the tree clean, and `main` must be a true ancestor (fast-forward only — never a merge commit nobody reviewed).

Trade-off: one more surface that can mutate `main`. Mitigated by making the destructive step opt-in, keeping the gates identical to the proven path, and verifying every refusal (not-held task, missing branch, garbage input, dirty `main`) as well as the success path.

Found while building it: two latent bugs the OS already had. `.last-phase-result.txt` and `automation.lock` were **not gitignored in one installed app** — untracked, they permanently dirty the tree, and every merge gate in the system would then refuse to act while blaming "uncommitted changes" on a file the OS itself created. The installer now guarantees those entries and the doctor asserts them.

## D-037 — The implementer is pluggable: `builder: "codex" | "claude"`

Task: Claude-only build path · 2026-07-14

Decision: Make the build step's engine a config value. `builder: "codex"` runs `codex exec` (the default, unchanged). `builder: "claude"` runs a headless `claude -p` implementer instead. Everything else in `Run-Codex-Build.ps1` — branch isolation, the clean-main preflight, the tracked-task snapshot, the commit-scope guard, the 20-minute timeout kill, the blocked-task classification, the auto-chain into review — is engine-agnostic and untouched. Only the process that gets started changes.

Why: Codex was the *only* thing in this OS that a Claude-only user could not run. Planning, triage, review, the Guardian Gauntlet, the dispatcher, `/merge`, the digest — all Claude or plain PowerShell. One invocation, in one file, was the entire barrier between this system and anyone who has Claude Code but not Codex.

And what that barrier costs is not a nice-to-have: without a headless implementer, `/build` and `/go` cannot run at all, which means no remote loop. The point of this system is that you can suggest an improvement on a commute, or while waiting for an order, and it is live before you get home. A pipeline that requires you to be at the keyboard to build is a different, much smaller product.

The honest trade, stated plainly: with `codex`, the model that **writes** the code is not the model that **reviews** it, so their blind spots do not line up. With `claude`, they do — if the builder misreads a task, the reviewer is more likely to misread it the same way. That is a real weakening of the review gate and it should not be hand-waved.

What survives is the part that carries most of the weight. The builder and reviewer are **separate processes**, with separate prompts and **zero shared context** — the reviewer never sees the builder's reasoning, only the diff, so it cannot inherit the builder's rationalisations for a shortcut. And crucially they have **different tool grants**: the builder gets *no git tools whatsoever*. It cannot commit, cannot push, cannot merge, and cannot set its own task to a status the reviewer never granted. The runner commits; the reviewer (which has no Edit/Write on app code) judges; two guardians audit; the D-032 risk gate still refuses to auto-merge anything irreversible. That is a far stronger gate than the realistic alternative for a Claude-only user, which is one session doing everything and grading its own homework.

Found while building it: `codex` is a real `.exe`, but `claude` is an npm shim (`claude.ps1`). `System.Diagnostics.Process` with `UseShellExecute = false` **cannot start a script by bare name** — it throws `Win32Exception`. A Claude-only user would have hit that on their very first `/go`, with a stack trace and no explanation. Launching via `cmd.exe /c` resolves the shim exactly as a human typing `claude` in a terminal does. The doctor now also asserts that the *configured* builder is on PATH, because installing a pipeline whose build step can never run is precisely the failure this OS keeps producing: capability that is documented, believed, and impossible.

Verified end-to-end: a headless Claude builder took a real failing task (a missing `shout()` export that `npm test` demanded), implemented it on an isolated `task-001` branch, made the tests pass, appended `CHANGELOG.md` and `TEST_REPORT.md` evidence, set `status: review`, and handed off — in 46 seconds, with no human present.

## D-038 — macOS support: launchd, and the Mac deliberately does NOT sleep

Task: macOS port · 2026-07-14

Decision: Run the OS on macOS via PowerShell 7 (`pwsh`) and **launchd**, and on macOS the machine **stays awake** rather than sleeping between runs.

Why the machine stays awake — this is the whole decision, and it is not a translation of the Windows behaviour: **macOS has no `WakeToRun`.** Windows sleeps deeply and is woken every 30 minutes by a Task Scheduler wake timer (D-033), which is what makes remote `/go` work while the PC is off. macOS offers only `pmset repeat wakeorpoweron`, which supports **exactly one repeating wake per day** — a 30-minute wake cadence is simply not expressible.

So a sleeping Mac would sit on a queued `/go` until somebody physically touched it. **Silently.** No error, no reply, the command just never runs — which is precisely the class of failure this OS exists to make impossible, and precisely why D-033 stopped using `shutdown /s`.

Given that, the Mac stays awake (`sudo pmset -a sleep 0 displaysleep 10`) and launchd's 30-minute `StartInterval` fires reliably. On a Mac mini — a desktop that sits there anyway, idling around 7W — that is the right trade: a few watts for a remote loop that actually works. The display still sleeps. The doctor **fails** if `pmset` reports a non-zero sleep timer, because a Mac configured to sleep has a dispatcher that will never fire and no way to know it.

What changed, and nothing more: `cmd.exe` → `/bin/sh` (3 sites), `taskkill /T` → `pkill -P` (1 site), `SetThreadExecutionState` → `caffeinate -i -w $PID` (which is tied to the process lifetime exactly as `ES_CONTINUOUS` is, so the Mac idles back on its own), `rundll32 powrprof` → no-op, and `Register-ScheduledTask` → launchd plists in `~/Library/LaunchAgents`. Every guard, gate, guardian and workflow is untouched — they never knew what OS they were on.

Platform detection is `$OnWindows = if ($null -eq $IsWindows) { $true } else { $IsWindows }`, and the null check is load-bearing: **Windows PowerShell 5.1 does not define `$IsWindows`**, so it is `$null`, which is *falsy*. A naive `if ($IsWindows)` would take the macOS branch on every existing 5.1 install and break all of them — a one-character bug that would have shipped silently.

Trade-off, stated honestly: **this is the first thing in this OS that has not been verified by execution.** There is no Mac on the machine it was written on. What *was* verified: every script parses, both generated plists are well-formed XML (a malformed plist does not error — launchd just silently declines to load the job), the detection expression returns `True` on PS 5.1, and both existing Windows apps still pass 24/24 with zero changes. What was **not** verified: that `launchctl bootstrap`, `pmset`, `caffeinate`, and `/bin/sh -c claude` actually behave as intended on real hardware. The doctor is the safety net — it is platform-aware and will fail loudly rather than let a Mac user believe a dead install is working. First Mac user reports back; we fix what breaks.

## D-039 — The overnight run notifies on failure instead of failing silently

Task: silent Preflight/halt failures · 2026-07-15

Context: Preflight aborts and mid-run halts in `run-claude.ps1` only ever wrote to `claude-session.log` (and, for halts, `STATUS.md`) — there was no Telegram notification path, since this script has no Telegram command/reply to attach one to. That silence let the overnight run abort on a dirty working tree for at least three consecutive runs (2026-07-14 02:00 and 21:00, 2026-07-15 02:00) before a human noticed — and it was only noticed because `planning/DIGEST.md`'s date was stuck on 2026-07-05, ten days stale.

Decision: Add `Send-Notification` to `run-claude.ps1` — on any Preflight abort or mid-run halt, append an entry to `captures/replies/OUTBOX.md` (the exact outbox `n8n-telegram-replies.json` already polls every ~2 min) and, only if already on a clean `main`, commit + push just that one file. Best-effort and wrapped so it can never itself fail the abort/halt path it's called from; deliberately does **not** try to fix a wrong-branch failure by switching branches — that would be the same auto-remediation Preflight already refuses to do everywhere else.

Why: A safety gate that fails silently is only half a safety gate. Preflight and the commit-scope guard were working exactly as designed the whole time — refusing to proceed rather than guessing — but "refuse and say nothing" let a real failure compound, unnoticed, for over a week.

Trade-off: None of the existing safety behavior changes; this only adds a notification on top of failures that already happen. Reuses the existing outbox/relay infrastructure rather than inventing a second delivery path.

Supersedes: nothing.

## D-040 — Automation-surface tasks are Claude's to build directly, never Codex's

Task: `tools/` deny-list vs. self-modifying tasks · 2026-07-15

Context: TASK-014 (a correctly-scoped fix to `tools/Dispatch-Commands.ps1`) was authored with `owner: codex`, built correctly by Codex, tested by Codex — and then permanently blocked from ever being committed, because Codex's own commit-scope guard (see `docs/09-automation.md`) explicitly deny-lists `tools/` and "this repo's own automation scripts" as outside Codex's legitimate write surface. This is not a transient failure: every future attempt at a `tools/`-touching task hits the identical wall, confirmed live while building TASK-014, 015, and 016 in the same session.

Decision: Any task whose `files:` touch `tools/`, `run-claude.ps1`, `.claude/`, `AGENTS.md`, `CLAUDE.md`, `docs/`, `planning/`, `captures/`, `library/`, or `config/` is never assigned `owner: codex` / `status: codex`. Claude implements it directly instead — still landing at `status: approved`, held for a human `/merge` (D-032), never auto-merged, same review discipline as any other red-zone change. Enforced two ways: (1) Claude's own task-authoring practice, documented here; (2) a deterministic check added to `run-claude.ps1` right after Phase 2 (Plan Conversion) that scans any newly-written `status: codex` task for a denied file path and automatically flips it to `status: blocked` with an explanatory note — covering the unattended overnight path, where no human or interactive Claude session is present to catch the mistake before it's made.

Why: The guard itself is correct and should not be loosened — letting an autonomous, unattended agent freely rewrite the safety code that constrains it is a real risk, not a hypothetical one. The actual gap was routing: nothing stopped a task like this from being written with `owner: codex` in the first place. A documented convention alone only protects the interactive path (a human/Claude conversation); the deterministic check also protects the autonomous overnight Plan-Conversion step, where the planning LLM session has no guarantee it applies this rule on its own — matching the "code for deterministic transforms, not LLM judgment" principle already used everywhere else in this pipeline.

Trade-off: When Claude implements one of these directly, the same session that writes the code also reviews it — the "different model builds vs. reviews" safety property (see D-037's own honest framing of the identical trade-off) does not hold for this class of change. Mitigated by still holding it at `approved` for a human `/merge` rather than auto-shipping, and by stating this explicitly in each task's own review note (see TASK-014, TASK-017).

Supersedes: nothing. Extends D-023 (risk tiers) and D-032 (red-zone hold) to a case neither anticipated: work that is both correctly-scoped red-zone material *and* structurally undoable by the normal Codex build path.

Addendum (TASK-019, found while landing it): when Claude implements one of these directly, the
task's `TASKS.md` entry (and any `docs/DECISIONS.md` record) must be committed to `main` directly, in
its own commit — never bundled into the task branch's own commit alongside the code. `/merge` reads
`TASKS.md` from whatever is currently on `main` at invocation time; if the task entry only exists on
the held branch, `/merge TASK-X` fails outright with "TASK-X is not in TASKS.md" even though the code
is fully ready. Cost ~15 minutes to diagnose the first time (TASK-019's own landing) before the
pattern was recognized and corrected. See docs/AI_OS_NOTES.md's 2026-07-16 entry.

## D-041 — Splat phase-runner args as a hashtable, never an array

Task: `/merge` crash + silent `-DryRun` failure · 2026-07-15

Context: `Dispatch-Commands.ps1`'s `Invoke-MergePhase`, `Invoke-BuildPhase`, and `Invoke-ReviewPhase` all built an array (e.g. `@('-TaskId', $taskId)`) and passed it to a phase-runner script via `@a` splatting, assuming this would bind named parameters the same way a hashtable splat does. It does not: PowerShell array splatting is purely positional, confirmed empirically across a plain function, a builtin cmdlet, and script files with both switch-only and mandatory-positional parameter sets. For `Invoke-MergePhase`, `'-TaskId'` itself got bound to `Run-Merge.ps1`'s mandatory `$TaskId` parameter, leaving the real task id nowhere to go — every `/merge` command crashed the entire dispatcher (confirmed live: `/merge` has never worked over Telegram since D-036 shipped it the day before). For `Invoke-BuildPhase`/`Invoke-ReviewPhase`, there was no competing mandatory parameter, so it didn't crash — it just silently never activated `-DryRun` at all, with no error.

Decision: All three now build a hashtable (`$a = @{ TaskId = $taskId }`, `if ($confirmed) { $a['Confirm'] = $true }`, etc.) and splat that instead. Verified directly against the real target scripts (not just isolated repros): `/merge TASK-014` (summary), `/merge TASK-014 yes` (Confirm, with a forced `-DryRun` for safety during verification), and `Run-Codex-Build.ps1 -DryRun` / `Run-Claude-Review.ps1 -DryRun` via the fixed pattern all bind correctly now.

Why: A crash is at least loud. The `-DryRun` case is the one that should worry more: a safety-preview flag that silently no-ops, with zero error, is exactly the kind of failure this whole system is built to avoid elsewhere (see D-039's identical "silent failure" framing for the overnight run). Nobody had hit it yet only because `-DryRun` had never been exercised through the live Telegram path before tonight — every prior test of it was a direct manual invocation, which bypasses this code entirely.

Trade-off: Same bootstrapping problem as `/merge` itself needing to exist before it can be used to land its own fix — this could not be held for `/merge` the way TASK-014/015/016/017 were, since `/merge` was the thing broken. Written directly by Claude for the same `tools/` reasoning as D-040, landed directly rather than held, with the reasoning disclosed in the commit and here rather than silently skipping the usual gate.

Supersedes: nothing. A general PowerShell-correctness fix; any future phase-runner call added to this file should use hashtable splatting from the start, not array splatting with embedded `-Name` strings.

## D-042 — Decision:Approve + Risk:Low auto-promotes with no human reply needed

Task: less-babysitting redesign · 2026-07-15/16

Context: Hard Rule 1 ("nothing builds without human approval") applied uniformly to every capture, regardless of how trivial or clearly-good Triage judged it. The human explicitly asked for less role in the loop, "as much as possible." Pushed on directly (chaos-tested): the real risk isn't that Triage's code-safety judgment is untrustworthy — the reviewer already re-checks the actual diff independently, before anything merges, regardless of this decision — it's that (a) a musing sent to "capture, don't think" could get built without the sender ever confirming they meant it, and (b) D-032's red-zone list (data/sync/storage/auth/security/the OS) was built for "is this safe to revert," not "is this something you'd want asked about" (pricing, tone, tracking, a new dependency are all reversible yet arguably worth a say). Both were named explicitly; the human chose to accept them as the cost of less friction rather than have either resolved first.

Decision: Every proposal now carries a second lead field, `▶ Risk` (Low | High), using the exact D-032 criteria, filled by Triage at idea time instead of only at merge time. `Decision: Approve` + `Risk: Low` auto-promotes straight into `BUILD_QUEUE.md` — `tools/Invoke-AutoPromote.ps1`, deterministic, no LLM judgment at the promotion step itself. Anything else (any other Decision, `Risk: High`, or a proposal with no Risk field — e.g. one written before this existed) is completely untouched and still needs a human Approve/Park/Reject/Clarify reply, exactly as before. The build → review → merge pipeline downstream is entirely unchanged: Codex still builds it, Claude still reviews the actual code, and D-027/D-032 still decide auto-merge vs. held-for-`/merge` purely on the reviewer's own read of the diff — auto-promotion only ever removes the idea-approval step, never the code-review step.

Why: The two Claude checkpoints (Triage judging the idea, Reviewer judging the code) are structurally identical whether or not a human also approves the idea in between — what changes is only whether the human is asked, and when. Given that, and given the human's explicit, informed preference for less role, extending D-027's already-accepted "Claude-judged non-risky → ship it, revert if wrong" logic one step earlier (from build→merge to capture→build) is a coherent extension of a principle already in production, not a new one.

Trade-off: Accepted knowingly, not resolved — (1) capturing something can no longer be trusted as risk-free from ever becoming a shipped feature; "just naming it" and "asking for it" are no longer reliably different acts for Low-risk ideas. (2) D-032's red-zone list, reused here, does not cover every category a human might want a say in beyond data-loss risk (pricing, branding, third-party tracking, new dependencies). (3) Auto-merged work landing more frequently, unattended, makes an evening "does this look right" review noisier to attribute if something feels off. All three were raised before this landed; none blocked it.

Supersedes: nothing. Extends D-027 (non-risky auto-merges after review) one stage earlier, using the identical risk criteria D-032 already established.

## D-043 — `/audit`: on-demand, cost-gated by diff not by time, feeds the same auto-promote gate

Task: less-babysitting redesign, "no idea" case · 2026-07-15/16

Context: The human wanted `/go` to do something useful even with nothing to suggest — not just reply "nothing to do." A naive design (scan the app on every idle `/go`) was rejected live: a week of brain fog with no ideas could mean dozens of full-app scans for zero new information. A time-based cooldown (once a day/week) was considered and also rejected — the human's own counter-proposal was better: gate by whether the app actually changed, not by a calendar.

Decision: `/audit` triggers two ways — a human sends it directly, or `/go`'s autopilot falls back to it automatically, but only when genuinely nothing else is queued (no `status: codex` task, nothing unconverted in `BUILD_QUEUE.md`). Before any LLM call, `tools/Run-Audit.ps1` runs a plain `git diff <last-audited-commit>..HEAD -- app.js index.html style.css`. Empty diff → reply "nothing changed" and exit, zero tokens spent, however many times `/go` is pressed. Non-empty diff → a real Claude session, but handed only the diff plus `planning/AUDIT_SUMMARY.md`'s persisted notes, never the whole app again — except one full re-scan every 30 days flat (a single rule, not a count-or-time combination), so the incrementally-maintained summary's drift can't compound forever uncorrected. Findings are written using the identical Proposal contract a human capture produces (`▶ Decision` + `▶ Risk`), so they flow through the exact same D-042 auto-promote gate — `Run-Audit.ps1` calls `Invoke-AutoPromote.ps1` itself immediately after writing findings, so a Low-risk finding is queue-ready in the same run, and `Invoke-Autopilot`'s idle path plans it into a real task right away too, so the same `/go` press that triggered the audit can also build it: find-and-build, not find-then-wait.

Why: Gating by actual change is a more honest answer than picking an arbitrary interval — cost tracks what there actually is to look at, not elapsed time or number of button presses. This is also why `TASK-015` (`/suggest`, a cheap "what's pending" recommender) was dropped entirely rather than built: once nothing routine sits pending waiting for approval, there's nothing left for it to recommend in the common case.

Trade-off: The 30-day full-refresh boundary is a judgment call, not a derived number — chosen for a predictable, low cost ceiling (at most one full-price scan a month) over a more complex adaptive rule. The `git diff`-based gate is a reasonable proxy for "anything worth looking at changed," not a precise one (e.g. a pure comment-only diff still triggers a real session).

Supersedes: nothing. Builds on D-042 (the auto-promote gate this feeds) and reuses `run-claude.ps1`'s Preflight/commit-scope-guard shapes rather than inventing new ones.

## D-044 — `/merge`'s fast-forward gate auto-rebases the branch instead of just refusing

Task: TASK-019, found while landing TASK-014/TASK-016 · 2026-07-16

Context: `/merge TASK-X yes` blocked repeatedly with "main is not an ancestor of task-X (it moved on). Rebase the branch, then /merge again" — even immediately after the branch had been freshly rebased onto main by hand. Root cause, confirmed live by reading `claude-session.log` and the exact commit sequence on `main`: `Dispatch-Commands.ps1` commits an administrative "command received" marker to `main` immediately before dispatching to any handler, including `/merge` — its own Preflight requires a clean tree, and the freshly-arrived command file is itself an uncommitted change the moment n8n writes it. That marker commit advances `main` by exactly one commit every single time, so by the moment `Run-Merge.ps1` checks whether `main` is an ancestor of the branch, `main` has already moved past whatever it was when the branch was last rebased — regardless of how current the branch actually was seconds earlier. This is structural, not incidental: no `/merge` could ever succeed through the normal dispatch path for this reason alone, independent of the branch's real content.

Decision: `Run-Merge.ps1` now auto-rebases the branch onto `main` when the ancestor check fails, before running `npm test`: checkout the branch (already done for the dirty-tree check), `git rebase main`, and on a clean result `git push --force-with-lease origin <branch>` and continue the merge as normal. A real conflict aborts the rebase, checks out `main`, and blocks with the same "resolve by hand" message as before — the auto-rebase only removes the self-inflicted, no-real-content-changed case; it does not weaken the gate for an actually-stale or actually-conflicting branch. The later ancestor check right before the real fast-forward (line ~224) is left in place as a final safety net for the rare case where something else lands on `main` during the `npm test` window.

Why: The fast-forward-only design's whole point is "never a merge commit main didn't earn cleanly" — but the dispatcher's own bookkeeping was defeating that design's only escape hatch (a human rebasing by hand) by re-breaking it before the human's fix could ever be observed as sufficient. Automating the rebase for the conflict-free case is exactly the "less babysitting" principle already applied to auto-promote (D-042) and `/audit` (D-043): a human should only be asked to look at a *real* conflict, never at bookkeeping noise the system created itself.

Trade-off: `git push --force-with-lease` to the task branch (never to `main`) is required for this to work — `main` itself is never rewritten, preserving the property every other decision here depends on (main is append-only, safe for any clone to pull). Verified the two new code paths (clean rebase, conflicting rebase) in an isolated scratch repo before landing, since this touches the merge gate itself and a bug here is unusually expensive to discover.

Supersedes: nothing. Tightens the mechanics of D-032/D-036's fast-forward-only gate; does not change what `/merge` requires or when it holds vs. auto-merges.

Addendum (TASK-020, same day): the auto-rebase step's first real run crashed the whole dispatcher. `Run-Merge.ps1` sets `$ErrorActionPreference = 'Stop'` at the top; under that setting, PowerShell promotes ANY stderr text from a native command into a terminating exception, even a fully-successful `git rebase` printing its ordinary "Rebasing (1/1)" progress line. `Run-Merge.ps1`'s own `Invoke-Git` was a bare `git @args` passthrough with none of the EAP-lowering protection `Dispatch-Commands.ps1`'s sibling helper already had — every other git call in the file had simply never happened to write to stderr, so the gap stayed invisible until `git rebase` (which always writes progress there) exercised it. Fixed by lowering `$ErrorActionPreference` to `'Continue'` for the duration of each git call, matching `Dispatch-Commands.ps1`'s pattern, without swallowing stderr at the source so the auto-rebase conflict message can still capture it via its own `2>&1`. Verified under the exact `$ErrorActionPreference = 'Stop'` context (the earlier isolated-repo test for D-044 itself had NOT reproduced this, since it ran outside that context — the gap in that first verification is itself worth remembering: match the real script's preference context, not just its commands, when testing PowerShell error-handling changes).

## D-045 — Docs-vs-code consistency checker: deterministic grep, not another LLM pass

Task: TASK-021, first of three "treat prose knowledge as infra" follow-ups · 2026-07-16

Context: Discussed as part of the same session's "less babysitting" push — prose-encoded knowledge (`CLAUDE.md`, `docs/DECISIONS.md`, architecture docs) has no self-checking mechanism analogous to lint or type-checking for code, so it silently rots exactly the way tribal knowledge used to. First real proof this isn't hypothetical: `docs/ARCHITECTURE.md`'s "Safety / cross-cutting" section still said "shared content passes `stripTagsDeep()`" — that function (and the entire "shared recipes" import feature it protected against stored XSS) was removed together in an earlier "remove dead code" commit. Not a live security hole (the vulnerable import path is gone too), but a doc confidently describing a safety mechanism that no longer exists is exactly the failure mode this whole discussion was about.

Decision: `tools/Check-DocsConsistency.ps1` — a plain, deterministic script, no LLM call (CLAUDE.md's own rule: "if code can answer, code answers"). It extracts backtick-quoted spans from `docs/ARCHITECTURE.md`, `docs/DATA_MODEL.md`, `docs/DECISIONS.md`, and `CLAUDE.md`, filters out wildcards/multi-word prose/file references/decision-and-task cross-references, and checks whether each remaining bare identifier still appears somewhere in the code files that doc actually describes. `docs/ARCHITECTURE.md`/`DATA_MODEL.md` check against `app.js`/`index.html`/`style.css` only; `docs/DECISIONS.md`/`CLAUDE.md` check against those PLUS `run-claude.ps1`, `AGENTS.md`, and every `tools/*.ps1`, since those two docs describe the automation layer as much as the app. Standalone script for now, not wired into `/audit` or any Telegram command — deliberately, to keep this addition's blast radius to zero until it's proven useful over a few real runs.

Why: A grep-based check can't judge whether documented BEHAVIOR still matches code (that needs real understanding), but it can cheaply catch the much narrower, much more common failure of a doc naming something that flatly no longer exists — which is exactly what caught `stripTagsDeep()`. Deliberately permissive (skip on any doubt) rather than a full parser: false negatives are acceptable, false positives train people to stop reading the output, the same lesson D-043 already learned about `/audit`'s diff-stat filtering.

Trade-off: First real run also surfaced ~8 items that are NOT drift — references to a separate `ai-dev-os` repo's config schema (`appName`, `appSlug`, `repoSlug`, `localPath`) and one illustrative example (`shout()`) inside `docs/DECISIONS.md` prose. Filtering those out reliably would need either cross-repo awareness or example-vs-real-code judgment — both are LLM territory, which defeats the "deterministic, free" point of building this at all. Left as-is: a human skimming ~9 lines once in a while to dismiss obvious non-issues is a fair trade against the alternative (an LLM call every run, or missing the real finding entirely).

Supersedes: nothing. New, standalone capability alongside `/audit` (D-043) and auto-promote (D-042), not a replacement for either.

## D-046 — `DECISIONS.md` gets an optional, non-executable `Verify:` pointer per entry

Task: TASK-022, second of three "treat prose knowledge as infra" follow-ups · 2026-07-16

Context: D-045's checker catches "this identifier doesn't exist anywhere anymore" for free, with no per-entry authoring — but that's a narrow net. Some decisions are wrong in a way pure existence-checking can't see: D-010's write guard is only actually honored if `saveToFirestore()` still checks `AppState.cloudReady` specifically, not just if the word appears somewhere in the file; D-003's dual-write is only real if `saveData()` still calls both `saveToLocalStorage()` and `saveToFirestore()`. A decision record that describes a guarantee should be able to say, in one line, how a machine would confirm that guarantee still holds — the same instinct as a test asserting a specific behavior, not just that a module imports without crashing.

Decision: Any `docs/DECISIONS.md` entry may carry one or more `Verify:` lines, in a small, deliberately non-executable DSL: `Verify: <file> contains "<literal text>"` or `Verify: <file> does not contain "<literal text>"`. No shell commands, no regex, no `eval` — a decision record is prose that people and models read and trust, and the check itself has to stay exactly as inspectable as the prose around it. `tools/Verify-Decisions.ps1` parses every `Verify:` line across the file, runs each one, and reports any that fail. Added three real pointers as the first working examples: D-003 (both write paths still present), D-005 (`patchMissingNutrition(` still exists), D-010 (`AppState.cloudReady` still referenced).

Why: This is optional and additive by design (CLAUDE.md's Simplicity First: "no features beyond what was asked, no configurability that wasn't requested") — retrofitting all ~45 existing entries would be a large, low-value effort for decisions unlikely to silently regress. A `Verify:` line earns its keep only on a decision whose correctness genuinely depends on something specific enough to name.

Trade-off: The DSL is deliberately weak (literal substring only, no regex, no "check this function's body does X") — it can confirm a guard clause's KEY PHRASE still exists, not that the guard's logic is still correct. That's the same trade D-045 made: a narrow, always-safe check beats a powerful one that needs an LLM (or worse, `eval`) to run.

Supersedes: nothing. Sibling to D-045, not a replacement — D-045 catches broad identifier drift automatically; this catches specific, human-flagged correctness claims.

## D-047 — Retry the OUTBOX/command-file push instead of silently dropping it on rejection

Task: TASK-024, fixing the recurring friction logged in `docs/AI_OS_NOTES.md` · 2026-07-16

Context: `Dispatch-Commands.ps1`'s two per-command commit+push sites — the "received" status marker on `captures/commands/*.md`, and the reply append to `captures/replies/OUTBOX.md` — never checked whether the push actually succeeded. n8n's independent reply-clearing step (`n8n-telegram-replies.json`) polls and pushes to the same `OUTBOX.md` on its own schedule, uncoordinated with this script. Whenever the two land close together, the dispatcher's push is rejected (non-fast-forward) and, since the result was never checked, the commit sits orphaned in the local clone — later surfacing as a confusing, unrelated-looking rebase conflict on whatever task branch happens to be rebased next. Hit five separate times in one session (see `docs/AI_OS_NOTES.md`'s 2026-07-16 entry), each time requiring a human/Claude to manually diagnose "is this orphaned commit's content already delivered, safe to discard?" before proceeding.

Decision: A shared `Invoke-CommitPushWithRetry` helper wraps both commit sites. On push rejection, it fetches origin, `git reset --hard origin/main` (discarding the just-created local commit), then re-runs a `Reapply` scriptblock that re-derives the SAME change from values already in scope (never from the stale pre-reset file) and retries — up to 5 attempts with a short increasing backoff. This is always safe because the discarded commit only ever touched a file this script alone owns the write path for, and was never seen or acted on by anyone else (it never reached origin).

Why: The two commits this touches only ever change a status field or append a reply — there is no meaningful content to reconcile, only a fast-forward race to win. Retrying with a fresh re-derivation is strictly better than either the old silent-drop behavior or a git-level conflict resolution (which nearly always hit an unresolvable content conflict, since one side's "append" and the other's "clear" touch the exact same lines).

Trade-off: Verified against a real simulated race (two git clones plus a bare "origin," one racing a conflicting push ahead of the other) rather than trusting the logic on inspection alone — D-044's own addendum (TASK-020) already showed that skipping this step misses real bugs. `MaxAttempts = 5` is a judgment call, not a derived number, chosen to comfortably exceed the race window actually observed (a few seconds) without risking a long hang if something is more persistently wrong.

Supersedes: nothing. Closes the gap the D-040 addendum and `docs/AI_OS_NOTES.md` both flagged as not-yet-fixed-at-the-root.

Addendum (TASK-030, 2026-07-17): this decision's own reset-based retry destroyed a real, already-completed merge the first time a `/merge` happened to race the same OUTBOX-clearing window it was built to survive. Sequence: `Run-Merge.ps1` fast-forwarded `main` to a held branch and committed the status-flip, but its own `git push origin main` (never retried — no `Invoke-CommitPushWithRetry`-equivalent existed there) was rejected by an unrelated commit landing first. `Run-Merge.ps1` reported the honest "MERGED into local main, but PUSH FAILED, push it yourself" message and exited. Control returned to `Dispatch-Commands.ps1`, which then wrote the Telegram reply via `Invoke-CommitPushWithRetry` — that push was *also* rejected (same race, still open), so its retry did `git reset --hard origin/main` per this decision's own design. That reset silently discarded the still-unpushed merge sitting underneath, because this decision's safety argument ("the discarded commit only ever touched a file this script alone owns... never seen by anyone else") holds for `Invoke-CommitPushWithRetry`'s own two commit sites, but was never true for `Run-Merge.ps1`'s separate, unprotected push — nothing here checked whether *other* real work was sitting unpushed on the branch before nuking it back to origin's tip.

Fix (in `Run-Merge.ps1`, not this file's own retry logic): give the final `push origin main` its own bounded retry loop (`MaxAttempts = 5`, matching this decision's convention) — but rebase onto the fresh `origin/main` tip on rejection, never reset. A rebase is safe here specifically because these two commits (the ff-only merge, the status-flip) are real, self-contained content, not a message this script can cheaply regenerate from live values the way `Invoke-CommitPushWithRetry`'s callers can — discarding them isn't an option, so preserving them via rebase-and-retry instead of reset-and-regenerate is the correct trade for this specific call site. Verified against a simulated version of the exact failure (a bare origin plus two clones; one pushes an unrelated commit first, the other holds the "merge" commit and runs the same retry-with-rebase loop): the retry correctly recovered on its second attempt, and BOTH commits — the racing one and the one this decision's original reset would have destroyed — survived to origin.

This addendum does not change `Invoke-CommitPushWithRetry` itself; its two existing call sites (the received-marker, the OUTBOX reply) are still correctly scoped to messages they can freely regenerate. The gap was specifically that `Run-Merge.ps1`'s push was the one commit site touching `main` with real, non-regenerable content and no retry of its own — closing that removes the window in which this decision's reset could ever find something else unpushed to destroy.

Addendum (TASK-031, 2026-07-17): `Run-Merge.ps1` was never the only site with this shape — it was just the one that happened to get hit first. A full audit of every `push origin main` call site across the automation surface (`grep -rn "push origin main" tools/*.ps1 run-claude.ps1`) turned up six more, all equally exposed, none yet caught live:

- `Run-Claude-Review.ps1`'s `Invoke-AutoMerge` — the auto-merge path for every reversible (`status: done`) task, the highest-traffic push-to-main site in the whole system, since it fires far more often than the red-zone `/merge` path `Run-Merge.ps1` guards.
- `Run-Audit.ps1` — every `/audit` run or idle `/go` fallback.
- `Dispatch-Commands.ps1`'s `Publish-TasksChange` and `Set-AutomationFlag` — the two most exposed of all, since both run earlier in the *same* `Dispatch-Commands.ps1` invocation that later calls `Invoke-CommitPushWithRetry` for the OUTBOX reply; an unretried failure here sat one push-race away from that later call's reset destroying it, exactly like `Run-Merge.ps1`'s merge was. `Set-AutomationFlag` had a second, independent bug found in the same pass: it unconditionally returned "Automation enabled/disabled" regardless of whether the push actually succeeded, so a lost push wasn't just unretried, it was reported as a success.
- `run-claude.ps1` — three sites (the Apply-Decisions commit, the plan-conversion commit, the digest/Codex-ready-notice refresh). Lower collision risk than the others (this script runs twice daily against n8n's ~2-minute OUTBOX poll, versus the dispatcher's much tighter windows), and a failure here at least halts loudly via `Halt-Automation` rather than vanishing silently — but still unretried, and still capable of leaving a real commit stranded on local main.

Fix: the identical rebase-based retry pattern from this decision's TASK-030 addendum, applied at all six sites — duplicated per file (matching this repo's existing convention for self-contained phase-runner scripts), except within `run-claude.ps1` itself, where its three sites share one local `Push-MainWithRetry` helper since they live in a single script rather than being spread across files. Every `push origin main` call site in the automation surface is now inside a retry loop; confirmed by re-running the same grep and checking each remaining hit resolves to either a retry loop's own internal call or a human-facing message string, not a bare unretried push.

## D-048 — Symmetric builder/reviewer engine fallback on quota exhaustion, always disclosed, never silently self-reviewed

Task: TASK-029, prompted by "if codex doesn't have enough tokens, then this workflow won't work?" · 2026-07-16/17

Context: The pipeline had exactly one engine wired into each role — `codex exec` as builder (D-037's pluggable `$BUILDER` existed, but nothing ever switched it automatically), Claude as reviewer (no pluggable path at all). Either engine running out of tokens/quota mid-pipeline, or being briefly unavailable, stalled that role until a human noticed and intervened — the opposite of the "less babysitting" direction D-042/D-043 already pushed. First design pass proposed forbidding Codex from ever reviewing its own build while implicitly allowing Claude to (since Claude already builds-and-reviews in Claude-only installs) — correctly challenged live ("so you are telling me claude can review and build its own, but codex can't do that?"): an inconsistent rule that treated an already-accepted trade-off (self-review) as forbidden for one engine and invisible for the other.

Decision: Both `tools/Run-Codex-Build.ps1` and `tools/Run-Claude-Review.ps1` now detect a quota/capacity signal (`rate limit`, `quota`, `429`, `usage limit`, `insufficient credits/quota/balance`, `too many requests`, `resource exhausted` — matched against captured stdout+stderr) or an outright-missing CLI, and — only in that case, never on a normal failure — retry the SAME task on the SAME branch with the other engine, discarding whatever partial state the failed attempt left first. Builder identity is recorded in the landing commit message (`"<id>: built via codex"` / `"built via claude (fallback after ...)"`) rather than a new `TASKS.md` field, so the reviewer can check it via `git log`. Codex-as-reviewer uses a new committed contract, `tools/CODEX_REVIEW_INSTRUCTIONS.md` (invoked via the short, parameterized `codex exec ... "Review TASK-<id>"`, mirroring the already-verified `"Continue"` contract rather than risking a large inline prompt argument the way `claude -p` originally needed stdin piping to avoid) — it has no `Task` tool, so it cannot run the Guardian Gauntlet, and must say so explicitly and never choose `done`, reusing the exact "gauntlet didn't run → `approved` at most" degradation clause Claude's own reviewer prompt already had, rather than inventing new verdict logic. After any reviewer run (fallback or not), the runner checks whether the same engine both built and reviewed the task and, if so, appends a plain disclosure to the result — self-review is never blocked, only disclosed; it is the same trade-off Claude-only installs already accept every task, just now named out loud whenever it occurs via fallback too.

Why: Symmetry was the load-bearing correction here, not an afterthought — either engine can fail either role, and the response is identical in shape both directions: retry once with the other engine, disclose what happened, never silently degrade coverage without saying so. Self-healing on the build side reuses the EXISTING blocked-task mechanism (a double-engine quota failure is just a normal build failure, tagged `auto:` so `Invoke-Autopilot`'s existing rework-strike auto-release logic — already capped at 3 attempts — retries it once quota clears, rather than inventing a second retry system). Self-healing on the review side needed nothing new at all: a bare review-process failure has always left the task at `status: review` rather than marking it blocked, which is already a valid "try again next `/review` or `/go`" state — deliberately left as-is rather than forcing artificial symmetry with the build side's `blocked`+`auto:` mechanism where the existing behavior already serves the same purpose.

Trade-off: The quota-signal regex is a heuristic, not a certainty — a real bug that happens to print a phrase like "rate limit" in an unrelated error would incorrectly trigger a fallback retry instead of surfacing as a blocked task. Judged acceptable: the phrases matched are specific enough that this is unlikely, and the cost of a wrong guess is bounded (one wasted retry with the other engine, still gated by every existing safety check — commit-scope guard, verdict rules, risk-gated merge — before anything lands). Codex-as-reviewer is a strictly weaker fallback than Claude's own review (no Guardian Gauntlet), which is why `$PREFERRED_REVIEWER` stays `'claude'` and Codex is only ever reached via detected failure, never a free peer choice. Verified: the quota-detection regex and the builder-identity extraction regex both tested in isolation against representative pass/fail strings (11/11 and 5/5 correct); both changed `.ps1` files parse clean.

Supersedes: nothing directly, but is the reason D-037's pluggable `$BUILDER` (previously configured once, never auto-switched) and Claude's previously-hardcoded reviewer path both became genuinely dynamic.

## D-049 — GitHub PAT n8n credential is now app-suffixed, same as the Telegram credential

Prompted by a live Telegram outage (no captures landing since ~2026-07-16) surfacing during a chaos-test audit of the AI Dev OS, run once this app started sharing one n8n account with a second app (ChronaSense).

Context: OPERATOR.md's own credential-setup table told users to name the Telegram credential per-app (`Telegram Bot - Meal Prep`) but the GitHub PAT credential generically (`GitHub PAT`), with no app suffix — in both this app's committed `n8n-telegram-*.json` workflow exports and the `ai-dev-os` template's `{{APP_NAME}}`-parameterized versions. OPERATOR.md's own trap warning ("n8n binds credentials by ID, not by name... on import, n8n silently attaches the first credential of the right type") already documented why this matters for the Telegram credential, but the same risk was left unaddressed for GitHub PAT — the moment a second app's workflow also wants a credential literally titled `GitHub PAT`, nothing in the credential picker distinguishes which app's repo-scoped token it is.

Decision: Renamed the credential reference to `GitHub PAT - Meal Prep` in all five occurrences across this app's three committed n8n workflow files, and to `GitHub PAT - {{APP_NAME}}` in the matching five occurrences in the `ai-dev-os` template. Updated OPERATOR.md's credential table and trap-warning prose in both repos to instruct the same app-suffixed naming for both credentials, not just Telegram.

Why: A generic shared name doesn't just look confusing — it's the same silent by-ID mis-binding OPERATOR.md already calls out for Telegram, just previously left unfixed for the credential most likely to write into the wrong app's repo entirely (GitHub answers `200 OK` either way, per OPERATOR.md's own "verify by routing, not by reading" guidance).

Trade-off: This is a naming-convention fix in the committed template/export files only — it does not, by itself, repair a credential binding already made incorrectly inside a live n8n instance. Existing installs (including this one) still need the credential's actual title changed by hand inside n8n, and per OPERATOR.md's documented webhook-theft behavior, a robbed bot's inbox workflow needs to be unpublished and re-published to re-register its webhook. The live Telegram outage that prompted this entry has NOT been independently confirmed fixed — it needs verification inside n8n itself (see STATUS.md).

Supersedes: nothing directly; extends D-032/multi-app guidance to a credential type it hadn't previously covered.

## D-050 — Two "make failures visible" fixes: n8n Error Workflow + Check-DocsConsistency wired into every automation cycle

Prompted directly by the D-049 outage's own lesson, from the same chaos-test audit: the 401 sat silent for 3 days not because nothing caught it (n8n's own execution log had it the whole time) but because nothing surfaced it anywhere a human would actually look.

Context: Two separate "silent gap" findings from the chaos-test audit shared the same root cause — real information already existed somewhere in the system but nothing pushed it into view. (1) n8n's per-node failures (bad credential, wrong repo) never reached Telegram; OPERATOR.md's own "verify by routing, not by reading" warning already named this, but nothing acted on it. (2) `tools/Check-DocsConsistency.ps1` (D-045) was fully built and correct, but standalone by design — it only ran if a human remembered to invoke it by hand.

Decision: Added a fourth n8n workflow, `n8n-telegram-error-alert.json` — an Error Trigger node feeding a plain-text (not Markdown — see trade-off) Telegram send, imported once and set as the **Error Workflow** (a per-workflow n8n Settings field) on Inbox, Digest, and Replies. It is not itself triggered by anything in this repo; it is a target other workflows point at. Also added a Phase 3b to `run-claude.ps1`, immediately after `Generate-Codex-Notice.ps1`: run `Check-DocsConsistency.ps1` every cycle, log its output unconditionally, and — only on a nonzero exit (drift found) — append a one-line warning to `planning/DIGEST.md` before it's committed. Both changes were mirrored into the `ai-dev-os` template (`OPERATOR.md`, `AI-DEV-OS.md`, `SYSTEM-OVERVIEW.md`, `run-claude.ps1`) so new installs get both by default rather than inheriting the same blind spot.

Why: Docs drift is a hygiene finding, not a safety issue, so it deliberately does not halt automation the way a commit-scope violation does (Hard Rule / Phase 2b) — it rides along in a channel that's *already* sent unconditionally every morning (`DIGEST.md`) rather than earning a new proactive-alert mechanism of its own. The n8n side chose n8n's native Error Workflow feature over a per-node retry-and-alert pattern inside each workflow, because it's a single setting per workflow rather than duplicated failure-handling logic in three separate JSON files that would each need to stay in sync.

Trade-off: The error-alert Telegram message is deliberately plain text, not Markdown — a raw stack trace or error message can contain `_`/`*`/`[` that breaks Telegram's Markdown parser, which would make the alert about a failure itself silently fail to send. Verified live: `Check-DocsConsistency.ps1` currently reports 11 findings against `docs/DECISIONS.md`, and a spot-check of one (`` `pwsh` ``) confirmed it's prose mentioning a tool name, not real code drift — so the very first digest after this ships carries a drift warning that is very likely noise, not a regression this change introduced. The false-positive rate itself is unchanged, pre-existing D-045 behavior; this decision only changes whether anyone sees the output, not its accuracy. The n8n error-alert workflow's own activation (import + pointing the other three at it) could not be verified from this environment — no n8n access — so it should be treated as shipped-but-unconfirmed until manually wired and tested with a deliberate failure.

Supersedes: nothing directly; closes the "Observability when something breaks" and "Docs-code consistency" gaps named in the chaos-test audit that produced D-049.

## D-051 — Rework retries must prove they changed something; a crashed review must resume as a review, not a rebuild

TASK-025 (2026-07-19/20) surfaced two compounding automation gaps in one incident: a rework retry that silently applied neither must-fix patch, and a crashed re-review that then left the task stuck in a state neither `/review` nor `/go` could actually pick back up — despite its own note claiming both would work.

Context: `/go`'s rework-strike release logic (D-023/D-026) sets a blocked task back to `status: codex` on the assumption that the next build attempt will genuinely retry the fix. `Run-Codex-Build.ps1` only checked whether `TASKS.md`'s `status:` field advanced off `codex` — not whether any actual evidence of work existed — so an attempt that flips the status without touching `app.js`, `CHANGELOG.md`, or `TEST_REPORT.md` looked identical to a real fix. Separately, when the auto-chained `Run-Claude-Review.ps1` crashes (the same flaky `claude -p` exit-1 class already known from TASK-007/014), it deliberately leaves the branch at `status: review` (a documented, intentional "try me again" state) — but `Invoke-Autopilot`'s classifier had no case for that signal, so it fell into the generic `else` branch and force-set `status: blocked` on `main` with a note ("build stopped -- ...") that matches neither of its own auto-release patterns (`waiting on merge of` / `strike N/3`). The task was, in effect, permanently stuck the moment the crash happened, with messaging that said otherwise.

Decision: Two independent fixes, landed together (TASK-032) because both were found investigating the same incident and both touch the same classification code path:
1. **`Run-Codex-Build.ps1`** now requires a build that reaches `status: review` to have touched `CHANGELOG.md` or `TEST_REPORT.md` — AGENTS.md's own mandated evidence steps — before it is allowed to auto-chain into review. A build that advances status without evidence is caught immediately and marked `blocked` as a "no-op", never reaching review at all.
2. **`Dispatch-Commands.ps1`**'s build-loop classification was factored into one shared `Resolve-ReviewOutcome` function (avoiding two independently-drifting copies), which gained two new cases: a crash-signal case that mirrors `status: review` onto `main` with no strike cap (transient engine flakiness is not a task defect, so it must not be bounded like a real failure is), and a no-op-signal case that reuses the existing `strike N/3` idiom REWORK already has (a no-op retry, unlike a crash, *can* be a genuinely stuck task, so it must be bounded). A third, previously-undetected bug was caught while consolidating this: the old inline classifier matched the bare word "APPROVED" against Run-Claude-Review.ps1's red-zone "APPROVED but HELD" message and would have marked that task `done` on `main` even though it was never merged — now checked and excluded first. Finally, `Invoke-Autopilot` gained a pending-review-resume step so a plain `/go` (not just an explicit `/review`) resumes a `status: review` task, since that was the actual gap: the crash note's own promise ("automatic retry on the next /review or /go") was only half-true before this.

Why: The user's framing of the fix request — "be my junior dev: investigate, build, verify, then give me a yes/no" — is itself worth recording as the operating mode for this class of finding going forward (see `feedback-junior-dev-mode` in Claude's cross-session memory): a gap found in the OS's own automation should be diagnosed and fixed proactively, not just logged and left for a future ask.

Trade-off: This task's own verification is a fixture harness (`Resolve-ReviewOutcome` run in isolation against 7 constructed cases, `Publish-TasksChange` stubbed to avoid touching git), not a live end-to-end run — reproducing a real `claude -p` crash or a real Codex no-op retry on demand isn't safely possible without spawning genuine CLI processes against a live branch. Honestly disclosed as unverified-live in TEST_REPORT.md and REVIEW.md rather than claimed. Same same-session build+review caveat as TASK-014/016/031 (Hard Rule 10 / D-032): held at `approved`, not auto-merged, for a human `/merge`.

## D-052 — Digest length capped; stale-lock wait cut from 2 hours to 45 minutes with a visible notice (ported from ChronaSense)

Found live on the sibling ChronaSense app (same developer, same AI Dev OS template) in the same session as D-051, then ported back here as TASK-033 since both apps share the identical `tools/Generate-Digest.ps1` / `tools/Dispatch-Commands.ps1` template.

Context: Two bugs, same root cause — an automation failure that was silent until a human happened to notice. (1) `Generate-Digest.ps1` had no cap on the digest's length; ChronaSense's digest hit ~5000 characters with 12 pending proposals and Telegram rejected the send outright ("Bad Request: message is too long") — total silence that morning, not even a partial digest. This app's own digest is currently small (530 chars, one proposal), so the bug hadn't fired here yet, but proposals accumulate over time and the same unbounded growth is latent. (2) `Dispatch-Commands.ps1`'s `automation.lock` staleness check waited a flat 2 hours — inherited from "this repo's Task Scheduler execution-time limit," a completely different constraint from "how long a legitimate run could plausibly take" — and cleared silently even then. On ChronaSense, a genuinely hung process (confirmed by hand: 0% CPU, no log output since before the run even started, no working child process) held the lock for 48+ minutes with two `/merge` commands queued uselessly behind it, discovered only because a human happened to open Task Manager.

Decision: Ported ChronaSense's fix directly. (1) `Generate-Digest.ps1` now builds the digest incrementally and stops adding proposal items once the message would approach Telegram's 4096-character limit, appending a "+N more waiting, see planning/PROPOSALS.md" note instead of letting the raw message grow unbounded — verified against this app's own real `PROPOSALS.md` to confirm it's a no-op at the current small size (530 chars, unchanged), not just a synthetic pass. (2) The stale-lock check now verifies whether the lock's recorded PID is actually still running (a crashed process clears immediately, no wait) and, for a PID still alive, waits 45 minutes instead of 2 hours — a number derived from this app's own documented ceilings (`Run-Codex-Build.ps1`'s 20-min build cap, `Run-Claude-Review.ps1`'s 10-min npm-test cap), not picked arbitrarily. Clearing a stale lock now sends a Telegram notice through the existing `Write-Reply`/`Invoke-CommitPushWithRetry` relay instead of clearing silently. `/status` was also extended to report the lock's age in minutes rather than just "BUSY", so a human checking by hand during a real hang sees the number that says something is wrong.

Why: Same rationale as D-051's own port in the opposite direction (see docs/AI_OS_NOTES.md and the user's explicit ask to keep both apps' AI Dev OS setups in parity) — a bug confirmed live in one sibling app is latent in the other by construction, since they share the exact file. Porting immediately closes the gap before this app independently hits the same incident.

Trade-off: Verification here leans on the fact that this is a straight, byte-identical port (confirmed via direct `diff` against ChronaSense's already-tested branch) rather than re-deriving a fresh fixture harness for logic that doesn't reference anything app-specific. Live end-to-end verification (a real oversized digest send, a real hung process actually self-clearing) remains outstanding in both apps, disclosed in both apps' TEST_REPORT.md rather than claimed. Deliberately does not auto-kill a lingering process in either app — `/stop` remains the explicit, human-triggered path for that.

Supersedes: nothing directly; closes a stuck-state gap that D-026 (mission-based `/go`)'s original design didn't anticipate — a build could reach review and then have the review step itself fail, as opposed to reach a real verdict.

## D-053 — Per-task scope note: soft-gate builds that touch files their own task never declared (ported to ChronaSense)

Prompted by comparing this OS against `github.com/cathrynlavery/codex-build`, a similar
Claude-orchestrates/Codex-builds skill, at the user's request.

Context: `Run-Codex-Build.ps1` already has `$deniedPatterns`, a repo-wide deny-list that blocks Codex/Claude from ever touching `tools/`, `docs/`, `CLAUDE.md`, and the rest of the OS surface, regardless of which task is running. `codex-build` does something narrower and complementary: `check_scope.py` mechanically fails a run if a task touches a file outside an allowlist declared for THAT specific task. This repo had no equivalent — a task declaring `files: app.js` that also edited `style.css` would pass the deny-list untouched (CSS is legitimate app-code surface), with nothing prompting the reviewer to notice the extra file was never requested. The reviewer sees the raw diff, but nothing cross-checks it against the task's own declared scope.

Decision: Added `Get-TaskBlockText`/`Get-TaskDeclaredFiles` to `Run-Codex-Build.ps1`, parsing a task's `files:` field (single-line and the multi-line-continuation form real entries in this file use) into a flat path list, stripping `(new)` annotations. After the existing deny-list guard passes, the script computes the union of declared files across every tracked task in the invocation (not just the first — Sprint Execution Mode can chain several) and flags any changed file that's neither declared nor a standard evidence file (`CHANGELOG.md`/`TEST_REPORT.md`/`TASKS.md`). Deliberately a **soft gate**: a mismatch never blocks the build, never marks anything blocked, never touches the exit code — it only writes a note to a new gitignored `.scope-note.txt`, prefixed with the covered task ID(s), when the tracked set reaches `status: review`. `Run-Claude-Review.ps1` reads that file, uses it only if the task currently under review is one of the named IDs (discarding — and always deleting — anything else, so a stale note from an unrelated run can never attach to the wrong task), and folds it into the Claude reviewer's prompt as an explicit item: state in `REVIEW.md` whether the extra file is a legitimate dependency or unrequested scope creep. Ported identically to the sibling ChronaSense app (its TASK-0XX/DECISIONS #XX), same reasoning as D-051/D-052's cross-app ports — both apps share the identical template file.

Why: The soft-gate choice was explicit and deliberate, not a compromise — the user, when asked, specifically flagged that a hard-block version of `codex-build`'s allowlist enforcer would "occasionally block a legitimate small necessary touch outside the declared scope... and trade silent scope creep for false-positive blocks that need you to intervene." That's the same class of problem this session already spent significant effort removing elsewhere (D-051's no-op-retry and crashed-review fixes both exist because automation was *silently* wrong, not because it was too permissive) — recreating it as a rigid hard gate here, on a purely heuristic signal, would have been a step backward dressed as a safety improvement. Matches CLAUDE.md's "if code can answer, code answers" for the *detection* half (a deterministic file-list diff) while deliberately leaving the *judgment* half (legitimate dependency vs. scope creep) to the model reviewer, exactly the same code/judgment split D-048's Guardian Gauntlet already uses.

Trade-off: Purely heuristic — a task with an out-of-date or incompletely-declared `files:` field will generate false-positive notes the reviewer has to dismiss, and a task with no `files:` field at all (or one that doesn't parse) skips the check entirely rather than defaulting to "flag everything," which means a genuinely undeclared task gets no scope signal at all. The Codex-as-reviewer fallback path (D-048) does not receive this signal — only the Claude reviewer's inline prompt was wired up, consistent with that path's existing documented degraded-capability status (no Guardian Gauntlet either). Verified via two isolated fixture harnesses (14 assertions total, all pass) covering the parsing, the union-across-chained-tasks logic, and the cross-task-ID leak prevention specifically; no live end-to-end run (a real build touching a real undeclared file, verified to surface in a real `REVIEW.md`) — disclosed as unverified-live in `TEST_REPORT.md` rather than claimed. Same same-session build+review caveat as TASK-014/016/031/032/033 (Hard Rule 10 / D-032): held at `approved`, not auto-merged, for a human `/merge`.

Supersedes: nothing directly; extends the existing deny-list scope guard (undated, predates this decision log) with a narrower, task-specific, advisory-only companion check.

## D-055 — Low-effort cooking metadata: optional recipe fields, deterministic Home suggestions, and the zero-minute fix

Context: The app could tell you what you *could* cook from your pantry, but nothing about what it would *cost you in effort*. Every recipe looked equally expensive to make, so "what should we cook tonight" stayed a decision the user had to make unaided — and the answer they actually wanted ("the rice cooker one", "the one where I just shred a bought chicken") wasn't representable at all. Separately, `recipe.baseCookTime || recipe.cookTime` (10 call sites) turned a legitimate `0` into `undefined`, so a genuinely no-cook recipe rendered "NaN min" on its card, in the planner slot, and in the week stats.

Decision: Five OPTIONAL, additive fields on the existing recipe object — `equipment[]`, `effort`, `activeTime`, `mealBalance{}`, `tags[]` — filled by `normalizeRecipes()` → `normalizeRecipeMeta()` on every load. **No new top-level `AppState` key was introduced**, so the sync registries (`saveToLocalStorage`, `buildFirestorePayload`, `snapshotData`, the import `KNOWN` list, the union-merge key lists) are untouched: recipes already round-trip generically, so the new fields sync for free. The one piece of new state, the active quick-filter chip, is a module-level `var` because it is view state that should not be persisted or synced.

On top of that data: a short row of quick-filter chips on the recipe list (lowest effort / rice cooker / rice + steamer / Instant Pot / oven / pan / no-cook / batch-friendly), a compact metadata strip on each recipe card, a compact "How you cook it" block in the recipe editor, and a Home card offering up to three deterministic suggestions — ⚡ Easiest, 🥬 Use soon, 🍽️ Something different — ranked from `recipeEffortScore()`, the existing pantry/freshness scan, and `AppState.cookHistory`. Seven new default cooking hacks were added to `defaultCookingHacks`, with `seedNewDefaultHacks()` backfilling them onto devices seeded before they existed.

The zero-minute bug is fixed at all 10 call sites through `recipePrepMinutes()` / `recipeCookMinutes()` / `recipeTotalMinutes()`, which fall back to the legacy `prepTime`/`cookTime` field only when the base field is genuinely ABSENT. A `0` now displays as `0m`, the smallest change consistent with the existing "Cook: 25m" format.

Why: The product goal for this wave was to reduce the friction around *what to cook, what to buy, and how to cook with least effort* — explicitly NOT to become a macro-tracking or logging app. Every design choice follows from the constraint "do not add daily chores": the metadata is entered ONCE per recipe and is optional; `mealBalance` is three checkboxes rather than grams, and is informational only — it never blocks, warns, or sets a target; the Home suggestions read data the app already collects rather than asking for new input; and the variety nudge reuses `cookHistory` instead of introducing an eaten-log. Effort is a four-value enum rather than a computed score because a user can answer "is this assembly or normal?" instantly, and a scoring formula would have been both harder to explain and easier to get wrong.

Two deliberate refusals to guess: a suggestion category with no supporting data is **omitted** rather than filled — "Something different" needs a cook history to be different from, and "Easiest" is dropped entirely when the easiest available recipe is still a normal-effort cook. And `activeTime` distinguishes "not stated" (null) from "zero", so an unlabelled recipe falls back to its total time and is never mistaken for an effortless one.

Trade-off: `recipeEffortScore()` infers a rank from active time when `effort` is unset, so a recipe nobody has labelled still sorts — but a long recipe with a short hands-on phase looks harder than it is until someone fills the field in. Accepted: the alternative was excluding unlabelled recipes from discovery entirely, which would make the feature useless until the whole book is annotated. `seedNewDefaultHacks()` writes to `customHacks`, an existing synced list — it is additive-by-id, never overwrites an edited copy, leaves a deliberately-emptied list alone, and runs before `applyTombstones()`/`snapshotIdBaseline()` so a deleted hack stays deleted and no phantom tombstone is recorded; the residual risk is that a hack deleted more than 180 days ago can reappear once its tombstone is purged. Suggestion *claim* order is use-soon → easiest → different while *display* order is fixed at easiest → use-soon → different: food about to spoil should win a contested recipe, but the card must not reshuffle itself between visits.

Explicitly deferred, not built: household/person entities, per-person portions, planned-vs-eaten logging, freezer portion tracking, thaw workflows, sauce composition, recipe-to-recipe composition, appliance timers, and any AI/model-driven recommendation. The weekly-plan slot shape is unchanged — slots still hold bare recipe ids.

Also in this wave, a narrow fix to an older bug the work surfaced: `saveRecipe()` rebuilt the whole recipe object from the edit form and copied across only `sourceUrl`/`sourceSite`/`importedAt`, so any property without a form input was silently destroyed by an unrelated edit — `favorite`, `highlights`, `updatedAt` (which the tombstone last-write-wins in `applyTombstones()` depends on), the `fiber` and `sodium` nutrition values that have no inputs, and every field this wave added. An edit now starts from the existing recipe and overlays only the fields the form owns, so preservation is the DEFAULT and a future field cannot be forgotten here again. Deliberately unchanged: the form is still authoritative for what it owns (clearing an input still clears the value), emptying all four nutrition inputs still clears the recipe's nutrition, and adding a new recipe inherits nothing. The recipe model itself was not refactored.

Supersedes: nothing. Numbering note: `main` ends at D-053 and the unmerged `wave1-portion-truth` branch claims D-054, so this branch takes D-055 to stay collision-free whichever lands first.

## D-056 — Ready-food first: portion counts on cookedMeals, one-tap consumption, and a Home card that offers cooked food before suggesting a cook

Context: The app could tell you what to cook, and after D-055 it could tell you what was *easiest* to cook — but it had no answer to the question people actually ask at 6pm: "do we already have something we can eat?" `cookedMeals[]` tracked that a batch existed and when it would spoil, but not how much of it was left, so a fridge holding six portions of roast chicken looked exactly like an empty one. The consequence is the specific waste this app exists to prevent: cooking something new while ready food quietly expires.

Decision: Two OPTIONAL additive fields on the EXISTING `cookedMeals[]` objects — `initialPortions` and `portionsRemaining`. **No new top-level `AppState` key**, so no sync registry was edited; `cookedMeals` already round-trips through localStorage, the Firestore payload, backup/restore, export/import and the union merge, so portions ride along for free. Both fields null means an untracked batch, which behaves exactly as it did before this existed.

`normalizeCookedMeal()` / `normalizeCookedMeals()` is the first normalizer this collection has ever had; it runs at all six points where `cookedMeals` is assigned from stored data (localStorage load, backup restore, Firestore load, the live cloud listener, the import union, and the sign-in merge). It is idempotent and only ever *repairs* an incoherent pair — it never invents portions for a batch that has none.

Consumption is one tap. `useCookedPortion()` decrements by one and re-renders; the last portion routes into the existing `removeCookedMeal()` so there is exactly one deletion path and one tombstone behaviour, not a second "archive" concept to keep in sync. A tap on an untracked batch finishes it, which is what the pre-existing "Done" button already meant for those. Nothing opens a modal.

`getReadyFoodSuggestions()` answers "what should we use first?" deterministically from data the app already holds: bucket 0 = fridge food inside the freshness warning window, bucket 1 = fridge food generally, bucket 2 = freezer food; then soonest-to-spoil, then the smallest remainder (so odd single portions clear out), then name. Home renders the top 3 in a "Ready to eat" card placed ABOVE the D-055 cook suggestions, making the priority explicit: ready food → easiest thing to cook → everything else. Both cards coexist; neither replaces the other.

Why: Every choice here is subordinate to one UX rule from the brief — *using stored food should usually require one tap*, and the feature must reduce decisions rather than create inventory chores. So portions are whole meals (never grams, never per-person), the count is optional everywhere, the recipe-cooked dialog pre-fills it from `recipe.currentServings` and follows the batch multiplier until the user types their own number, and consuming is a single button with no confirmation. Fractional inputs are floored deliberately: half a meal portion is not a concept this app has, and honouring it would invite exactly the weighing behaviour the wave is meant to avoid.

Two deliberate refusals. **Expired batches are excluded from ready-food suggestions entirely** — the freshness banner and the Home attention card already flag those for disposal, and recommending that someone eat food past its date would be actively harmful, not merely untidy. And `readyFoodBalanceHint()` reuses the D-055 `mealBalance` only as a short nudge ("add veg + rice") when a batch's source recipe declares protein without veg or carb; it does no composition, understands no assembled meal, and returns nothing for manually added food.

Trade-off: `portionsRemaining` counts meals, not mass, so two people eating one batch at different rates will drift from the number on the card — accepted, because the alternative is per-person servings, which is exactly what the parked `wave1-portion-truth` branch does and what this brief explicitly excluded. When remaining exceeds initial (a hand-edited record or a partial import), the normalizer *raises* `initialPortions` rather than clamping `portionsRemaining` down: clamping would silently delete food the user says they still have. `_doMarkCooked()` still does not call `stampUpdated()` on the batch it creates — a pre-existing gap that leaves recipe-cooked batches without an `updatedAt` for tombstone last-write-wins. It is unchanged here rather than quietly fixed, because touching tombstone LWW is sync-adjacent and this wave was scoped away from it; it is recorded as a follow-up instead.

Explicitly deferred, not built: household/person model, per-person servings, planned-vs-eaten diary, gram portions, raw-to-cooked yield, freezer bin/location management, thaw state and thaw reminders, sauce composition, meal-component architecture, AI recommendations, and the full "what should we eat?" engine. `getReadyFoodSuggestions()` is the deterministic groundwork for that engine, not the engine.

The Landers lechon manok workflow — buy two, eat some, portion the rest, store 6 in the fridge, use two, move the remainder to the freezer, and have Home offer it before suggesting another chicken recipe — works entirely through the general manual-cooked-food and portions flow. There is **no Landers-specific code**; a cooking hack explains the strategy. An end-to-end test asserts the final object's key set to prove nothing special-cased leaked into the data model.

Supersedes: nothing. Builds on D-055's `mealBalance` for the side-dish hint only.

## D-057 — Kitchen Truth: grocery check-off IS the inventory update, merges that never make old food look fresh, and one attention list over two data models

Context: The app had a grocery list and a pantry, and no connection between them. `toggleGroceryItem()` flipped `item.checked` and re-rendered — it did not write to `AppState.pantry`, and it did not even call `saveData()`, so the tick vanished on the next reload. Every route into inventory was manual (`addToPantry()`, `confirmBulkAdd()`, the ingredient browser, the kitchen-setup wizard), each with its own duplicate policy: warn-and-allow, skip, and replace respectively. The result is the failure mode the product cannot survive — inventory drifts away from reality, and the fix costs more effort than remembering the kitchen mentally.

Two smaller defects fell out of the same audit. `getExpiredPantryItems()` matched on `item.expiryDate` alone, but the badges and banners compute freshness through `pantryDaysLeft()`, which for most items derives from `purchaseDate + shelfLifeDays`. Items in the common bought-date mode therefore never matched, so the Inventory tab's "Clear expired" button stayed hidden while the banner right above it said "2 expired" — a bulk cleanup that existed but could not fire. And `addToPantry()` still read `#pantry-add-where` and `#pantry-qty-input`, two elements that no longer exist in `index.html`; both reads were null-guarded, so the effect was dead code rather than a crash.

Decision: **Bought ✓ is the whole interaction.** Checking a grocery item calls `stockPurchasedGroceryItem()`, which produces a useful inventory record from what the list already knows plus the same inference manual adds use — `inferCategory()`, `inferStorage()`, `ingredientShelfLife()`, `purchaseDate = todayISO()`. No modal, no quantity prompt, no date entry, no per-item confirmation. Unchecking calls `unstockPurchasedGroceryItem()` and reverses exactly what checking did, using a `stocked` receipt recorded on the grocery item; a mis-tap therefore costs one tap to correct instead of leaving a phantom record behind.

Merging is deliberately conservative. `findPantryByExactName()` is an exact case-insensitive match, **not** the fuzzy `findPantryMatch()` used for recipe deduction — buying "Chicken" must never fold into a "Chicken Breast" record the user maintains separately. `canMergePurchase()` then refuses two cases: a record in `dateMode: 'expiry'` (the printed date belongs to one pack) and a record that is already expired. On an accepted merge, `purchaseDate` is left alone so the **oldest** portion keeps governing freshness, and `quantity` sums only when both sides are known — otherwise it becomes `null`.

Fast states reuse `stockLevel`; no parallel status system was added. Buying a staple sets it to `'full'`, clears `suggestDismissed`, and lets the existing `syncStapleToGrocery()` drop the auto "Running low" row. The Have/Low/Gone cycle is the pre-existing `cycleStapleLevel()` tap-cycle, unchanged.

Home's "What needs attention?" card now reads from `collectAttentionItems()`, which scans pantry items and cooked meals in one pass and returns three buckets: **Expired**, **Use soon**, and **Low**. Expired is split out from Use soon (they were previously one "Expiring soon" list) because only Expired carries actions: per-row `Keep` / `Remove`, plus a bulk `Remove expired (N)`. The two record types keep their own shapes and their own shelf-life rules — this unifies the attention *experience*, not the data model.

Why: the wave's governing rule is that inventory maintenance must cost less effort than remembering the inventory mentally, so every decision resolves toward fewer taps and fewer invented facts. The two are in tension exactly once — when the app must choose between guessing a number and admitting it does not know one — and it consistently chooses to admit ignorance. An unknown purchase quantity stays `null` rather than becoming `1`; a merge where either side is untracked stays untracked rather than adopting the known half as the total. `deductIngredientsForRecipe()` already skips null-quantity items, so an approximate record degrades to "we have some of this, and here is when it goes bad" — still useful, never wrong.

The merge date rule is the sharpest instance of the same principle. Stamping today's date on a merged record is the obvious implementation and is quietly destructive: six-day-old chicken silently becomes fresh chicken the moment you buy more, and the freshness system stops being trustworthy. Keeping the older date under-claims freshness for the new stock, which is visible and self-correcting; over-claiming it is invisible. Refusing to merge into an already-expired record follows from the same reasoning taken one step further — there is no date to keep that would be honest.

`Keep` was the hardest thing to implement honestly. The brief permitted omitting it if it could not be built without asking for a new date, and it cannot: the app has no way to know the real remaining life of food a user has just eyeballed. So `Keep` does not touch dates at all — it writes `keptOn: todayISO()` and suppresses the record from the attention surfaces for the rest of that day. `getExpiredPantryItems()` and `getFreshnessAlerts()` honour it too, so "Keep" has one meaning everywhere: *stop offering to remove this today*. Nothing is hidden — the Inventory tab still shows the item's own "Expired 4d ago" badge, because that is where the food is actually listed and the truth belongs there.

Bulk removal was verified safe before it was built, not after. `removeAllExpired()` deletes only records `collectAttentionItems()` classified as expired — `daysLeft < 0` under the same `pantryDaysLeft()` / `cookedShelfLife()` rules the badges use — so "use soon" is structurally excluded rather than filtered out by a second, drift-prone predicate; an item with exactly 0 days left is "Use today", not expired. Every removed id gets an **explicit** tombstone in `AppState.deletions` before the record is dropped, then `snapshotIdBaseline()` is called. This matters because `recordLocalDeletions()` ignores more than `MASS_DELETE_GUARD` (5) simultaneous disappearances as a suspected load race; a nine-item cleanup relying on the vanish-diff would record no tombstones at all and another device would resurrect the food on the next merge. The existing `clearExpiredPantryItems()` and `deleteSelectedPantryItems()` already used this pattern; it was followed, not changed. **No tombstone-architecture, `cloudReady`, `saveData()`, Firestore-merge or conflict-resolution code was modified.**

No new top-level `AppState` collection was added. `keptOn` rides on existing pantry and cooked-meal objects, and `userSet` / `stocked` ride on existing grocery items, so all three flow through localStorage, `buildFirestorePayload()`, export/import and the union merges unchanged. Old saved data loads unmodified: absent `keptOn` reads as "not kept", and absent `userSet` preserves the pre-existing behaviour where an untouched row auto-ticks when the item is already at home.

Trade-off: a grocery item that has been transferred and then regenerated by `generateGroceryList()` loses its `stocked` receipt, so re-checking it adds stock a second time. That is treated as a genuine second shopping trip rather than a bug, and the alternative — persisting receipts across list regeneration — would need a purchase ledger, which is the lot-tracking architecture this wave excludes. Merged records are also still single records with a single date, so a genuinely mixed-age pile reads as the age of its oldest member; that is the deliberate cost of not building FIFO lots.

Explicitly deferred, not built: receipt/photo OCR, AI grocery extraction, barcode scanning, retailer integrations, lot/batch inventory, FIFO stock, thaw tracking, notifications, household/person model, gram-level requirements, and a "possibly stale" bucket — that last one was scoped in the brief only "if there is a reliable deterministic signal already available", and there is not: every signal the app holds is already expressed by `pantryDaysLeft()`, so a fourth bucket would have restated the first two with a vaguer label.

Follow-up recorded, deliberately not fixed here: `deductIngredientsForRecipe()` removes depleted pantry items **without** writing explicit tombstones, relying on the `recordLocalDeletions()` vanish-diff. Cooking a recipe that depletes more than five tracked items would therefore record no tombstones and let another device resurrect them. The fix is the same explicit-tombstone pattern used above, but it sits on the cook path rather than the inventory path and was left out of this wave rather than silently expanded into.

Supersedes: nothing. Builds on D-056's cooked-meal model for the attention list's second record type, and on the existing `stockLevel` staple states rather than replacing them.

Addendum (TASK-045, 2026-08-22): the follow-up recorded above is now closed. `deductIngredientsForRecipe()` writes an **explicit** tombstone for every pantry id it depletes, then removes the records, then calls `snapshotIdBaseline()` — the same explicit-tombstone → delete → re-baseline sequence this decision established for `removeAllExpired()`, and that `clearExpiredPantryItems()` / `deleteSelectedPantryItems()` already used. The cook path is therefore no longer dependent on the `recordLocalDeletions()` vanish-diff, which refuses to record more than `MASS_DELETE_GUARD` (5) simultaneous disappearances; a cook that empties six or more tracked items now syncs as six or more real deletions instead of vanishing locally and being resurrected by the next merge. The change is confined to the existing `if (depleted.length)` block inside that one function — the tombstone architecture, `MASS_DELETE_GUARD`, `cloudReady`, `saveData()` semantics and the Firestore merge/conflict code are all untouched, and no second deletion mechanism was introduced. Partially depleted items are unaffected: only a record the cook actually empties is tombstoned. Regression-locked by `tests/cook-depletion-tombstones.spec.js`, whose 6- and 8-item cases deliberately cross the guard and whose control arm proves the vanish-diff alone records nothing at that size; mutation-checked by reverting the tombstone write, which fails all nine tests — including an end-to-end case where a stale remote copy resurrects all six items. Landed as an owner-approved D-032 red-zone merge, not an auto-merge.


## D-058 — Food attention notifications are foreground-only, because this architecture cannot honestly deliver anything else

Date: 2026-08-22 · Task: Food Attention Notifications wave · Branch: `wave-food-attention-notifications`

Context: Home already tells the truth about food — `collectAttentionItems()` (D-057) produces Expired / Use soon / Low over both pantry items and cooked meals, and the Keep / Remove actions live on that card. But the user has to *open the app* to find out. The obvious next feature is "tell me when food goes off", and the obvious implementation is a push notification. Before writing any of it, the platform was characterised.

The finding: **this app cannot deliver a notification while it is closed, and nothing short of new backend infrastructure would change that.**

- Hosting is GitHub Pages — static files, no server-side compute of any kind. The only backend that exists is `workers/recipe-import`, a stateless request/response Cloudflare Worker with no scheduler and no state.
- `sw.js` was cache-only: `install` / `activate` / `fetch`. No `push`, no `notificationclick`, no `periodicsync`.
- The Firebase project is Auth + Firestore. There is no FCM registration, no VAPID key, no `firebase-messaging-sw.js`. Adding Web Push would mean a VAPID keypair, a per-device subscription store, and — the part that actually matters — **a server that wakes on a schedule and decides who to push**. On Firebase that is Cloud Functions + Cloud Scheduler on the Blaze plan; anywhere else it is a new always-on service. Either way it is a scheduled backend that reads every user's inventory, which is a materially larger security and privacy surface than the app has today.
- Periodic Background Sync (`periodicsync`) is not a way around this: Chromium-only, installed-PWA-only, gated on the browser's site-engagement score, and `minInterval` is a hint the browser is free to ignore indefinitely. Absent entirely on Safari/iOS and Firefox. A feature that "usually might fire, roughly, on one browser" is not a food-safety alert.
- The Notification Triggers API (`TimestampTrigger`), which would have allowed locally scheduled notifications with no server at all, never shipped past origin trial in any browser.
- On iOS Safari in a normal tab, `window.Notification` does not exist at all; it appears only for a home-screen-installed PWA (16.4+), and even there delivery still requires a push server.

Decision: **build the honest version and say plainly what it is.** Notifications are raised from the running page — at app open (all three load paths in `initApp()` / `loadUserData()`) and on `visibilitychange` → visible. Nothing fires while the app is closed, and the Settings row says so in as many words. No push server, no FCM, no VAPID, no periodic sync, no scheduler.

The notification layer **consumes** Kitchen Truth and defines no freshness of its own. `maybeNotifyAttention()` calls `collectAttentionItems()` and reads its Expired / Use soon buckets; `pantryDaysLeft()`, `cookedShelfLife()`, `daysLeftFrom()` and `FRESHNESS_WARN_DAYS` are untouched. A regression test proves this structurally by stubbing `collectAttentionItems()` to return a fabricated item and asserting the notification follows the stub — if a second expiry rule were ever introduced, that test fails. `isKeptToday()` suppression (D-057) is inherited for free, because Keep removes the record from the Expired bucket before the notification layer ever sees it.

Copy is grouped and conservative: one notification for the whole kitchen, never one per ingredient, with `tag: 'meal-prep-attention'` so a later alert replaces rather than stacks. Three shapes only — `"<name> expired"`, `"N foods expired"`, `"Food needs attention"` — and the body for any expired food says **"Open Meal Prep to review"**, never "use", "eat" or "cook". Expired food is never suggested for consumption; that is asserted by a test that scans the rendered copy for consumption verbs. Use-soon names are listed, capped at two plus "and N more".

Deduplication uses the smallest state that works: a ledger of `"<kind>:<id>" -> "expired" | "use-soon"`, rewritten from the current world on every pass. A record announces only when its state *changes*, so unchanged food is silent forever, food that crosses use-soon → expired announces once more (genuinely new information), and food that is removed drops out of the ledger so a later re-add can announce again. Keys are namespaced by kind so a pantry id can never mask a cooked-meal id.

That ledger lives in its **own device-local `localStorage` key, `mealPrepFoodAlerts`** — not in `AppState`. No new top-level synced state key was introduced, and a test asserts that neither `AppState` nor the persisted `mealPrepAppData` payload grows an alert/notification field. This is deliberate on two counts. Bookkeeping is per-device by nature: syncing "already told you" would let a phone silence a laptop. And `AppState` is the synced surface — every key added there flows through `buildFirestorePayload()`, the union merges and the tombstone machinery, which is the red-zone code this wave was scoped to stay out of. Precedent already exists: `mealPrepHelpSeen`, `pantryOnboardingDone`, `mealPrepStartDone`, `mealPrepDisplayName` and `mealPrepWeekTemplate` are all device-local keys of exactly this kind.

Permission is requested from exactly one place: `toggleFoodAlerts()`, reached only by tapping **Settings → Notifications → Food expiry alerts**. Nothing on page load calls `requestPermission()`, and a test asserts the request count is zero after a cold load. A denial sets nothing, disables the row, relabels it "Blocked in browser settings", and changes nothing else — the in-app banner, badge and Needs Attention card carry on exactly as before. A browser with no `Notification` object at all (iOS Safari in a tab) reads "Not supported on this browser" and is likewise inert.

Two smaller platform details drove implementation choices. Android Chrome **forbids** the page-side `new Notification()` constructor and throws — so notifications go through `registration.showNotification()` when a service-worker registration exists, falling back to the constructor only where there is none. That in turn required a `notificationclick` handler in `sw.js`, which focuses an existing window and posts `{ type: 'show-attention' }` back to the page. The worker schedules and sends nothing of its own; it only routes the tap. And the tap always lands on the Home Needs Attention card via `openAttentionView()` — a notification never acts on food, it only takes the user to where Keep / Remove / Use already are.

The outstanding-work indicator was mostly already built. `updateFreshnessBadges()` already puts a live count on the Inventory tab, so no second in-app badge was added. What was missing was any signal once the app is closed, so `updateAppAttentionBadge()` calls `navigator.setAppBadge()` with the same expired+expiring count — feature-detected, try/catch'd, and silently absent where unsupported. It needs no permission of its own on most platforms and no server, which makes it the only "while you're away" signal this architecture can honestly provide.

Why: the alternative was to build the push stack so the feature could be described as "real notifications". That would have added a scheduled backend reading every user's inventory, a device-subscription store, and a new failure mode where the app confidently promises alerts that a browser then silently declines to deliver — all to serve a use case where the user opens the app most days anyway and the freshness data is already correct when they do. A foreground alert plus an app-icon badge covers the actual need (find out about the food without hunting for it) at roughly two hundred lines and no new infrastructure. Claiming more than the platform delivers would be worse than claiming less: a user who trusts a notification that never arrives throws away food they would otherwise have eaten.

Explicitly not built, and out of scope by instruction: any reminder scheduler, user-created reminders, meal/calorie/protein/water/shopping reminders, recipe recommendations, grocery-sale alerts, SMS/email/Telegram delivery, AI, a household/person model, and any change to sync, tombstones, `saveData()`, the `cloudReady` write-guard or auth. `wave1-portion-truth` was not touched.

Trade-off, stated plainly: food that expires on Tuesday while the app is never opened is announced on Wednesday when it is. The alert is late by exactly the gap between openings. The app-icon badge narrows that gap on an installed PWA but does not close it. Closing it needs a push server — see the recommendation in the wave report, which argues this is worth revisiting only if usage shows multi-day gaps between opens.

Supersedes: nothing. Builds on D-057's `collectAttentionItems()` and its `keptOn` suppression, and on D-056's cooked-meal shelf-life model, without modifying either.

## D-059 — "What should we eat?": one deterministic ranking composed from the helpers that already existed, with shopping as a tier rather than a weight

Date: 2026-08-22 · Task: What-should-we-eat wave · Branch: `wave-what-should-we-eat`

Context: Home already knew everything needed to answer "what should we eat?" — `getReadyFoodSuggestions()` ranked cooked food (D-056), `getCookableRecipes()` knew what the pantry could support, `getExpirySuggestions()` knew what was about to spoil, `recipeEffortScore()` / `recipeActiveMinutes()` / `varietyPenalty()` knew how much work a recipe is and whether we just ate it (D-055), and `normalizeMealBalance()` knew whether a recipe is protein + veg + carb. What it did not do was **combine** them. The user had two overlapping cards ("Ready to eat", "What should I cook?") and 40 recipes, and still had to do the deciding.

Decision: add **one** helper, `getWhatShouldWeEatSuggestions()`, that composes the existing helpers into at most three picks — Eat this first / Easiest / Something different — plus `renderWhatShouldWeEatCard()` to draw them. **No parallel recommendation system was introduced.** Ready food is `getReadyFoodSuggestions(1)[0]` verbatim; pantry availability is `getCookableRecipes()`; expiry pressure is `getExpirySuggestions()`, the same scan the dashboard's own "Use before they expire" block runs. No freshness boundary is recomputed anywhere in this wave, and a regression test asserts the expiry signal comes from that shared scan rather than a private copy.

Ranking is a plain additive cost, **lower is better**, matching the existing `recipeEffortScore()` / `varietyPenalty()` convention. No model, no learning, no stored weights, no preference screen. Every term is a named field on `parts`, so a test can assert one signal at a time and a human can read why a recipe won.

**Shopping is a tier, not a weight.** This is the one structural decision worth recording. The first implementation made "missing ingredients" a cost of 2 per item, and it was wrong in a way that only showed up under test: a no-cook, assembly-effort, minimal-cleanup recipe missing two ingredients scored 5 while a perfectly ordinary pan recipe you could actually cook scored 12 — so the app recommended a shopping trip over dinner. Needing to shop is not a slightly-worse kind of effort; it is a different kind of cost, because it happens *before* you can start and often means not eating tonight. So candidates now sort on `missing` first and on score only within a tier. Anything cookable right now beats anything that isn't, regardless of how pleasant the alternative looks. It is also the more explainable shape: "you have everything for this one" is the first reason a person wants to hear.

The remaining weights follow the briefed priority order, and were tuned against tests rather than guessed: expiry −8 (strongest single signal — food about to be thrown away is the most time-sensitive reason to cook something), balance 0/2/4, effort ×2 giving 0/2/4/6, active-time buckets 0–4, minimal-cleanup −2, appliance 0–4 with +1 for juggling two devices, variety −1/0/+1/+2 last as a tie-breaker. The initial expiry weight of −3 was also too weak — it lost to an easier rival's effort-plus-appliance edge, contradicting the stated priority order — and was raised until a test proving the intended outcome passed.

Effort deliberately reads **hands-on** time, not total time. A 40-minute pressure-cooker recipe you walk away from after 5 minutes outranks a 20-minute pan recipe you stand over for all 20, and there is a test that asserts exactly that inversion (total 40 vs 20, active-time cost 0 vs 2). `recipeActiveMinutes()` already falls back to total time for recipes that never declared `activeTime`, which is the safe direction: an unlabelled recipe is never mistaken for an effortless one.

Appliance friction is a small ordered table — no-cook 0, microwave/egg-boiler 1, rice cooker / steamer / Instant Pot / pressure cooker 2, oven 3, pan 4 — with a +1 for two distinct appliances. A rice-cooker-steamer is one device doing two jobs and never counts as two. An undeclared appliance scores 2, the middle: not rewarded for being unknown, not condemned for it. That matters more than it sounds, because **none of the 26 seeded sample recipes carry any of the D-055 metadata** — no equipment, effort, activeTime, mealBalance or tags. Every default in this wave was chosen so that a pre-D-055 recipe ranks sensibly instead of being buried, and there is a test that loads a legacy save and asserts the neutral defaults land.

Honesty rules are enforced by omission, and each has a test. A category is dropped rather than filled with a guess: no ready food → no "Eat this first"; no genuinely low-effort candidate (`recipeEffortScore > 2`) → no "Easiest", because labelling a normal-effort cook "Easiest" is a lie the user will notice once; empty `cookHistory` → no "Something different", because with no history everything is equally new and the reason would be invented. Returning one or two picks is a valid answer, and returning zero hides the card entirely.

Completion hints are deterministic sentences, not a composition engine: protein with no veg and no carb → "Add rice + steamed veg"; protein and carb but no veg on a rice-cooker-steamer → "Steam veg above the rice" (otherwise "Add steamed veg"); protein and veg but no carb → "Add rice or bread". They read the same `normalizeMealBalance()` everything else reads, and — crucially — a hint is only offered when there **is** a declared protein to build around. A batch with no source recipe, or a legacy recipe with no balance data, gets no hint rather than a guessed one. Nothing is composed, saved, or asked to be confirmed.

**Zero new persisted state.** No new `AppState` key, no new localStorage key, nothing written to `mealPrepAppData`. The answer is derived fresh on every render and a test asserts that neither `AppState` nor the persisted payload grows a recommendation-shaped field. A separate test hammers the read path — rank, build candidates, render the card, render the dashboard twice — and asserts pantry, cooked meals, grocery list, deletions, cook history and the `mealPrepFoodAlerts` notification ledger are all byte-identical afterwards. **Displaying a recommendation consumes nothing**; only the existing `useCookedPortion()` / `finishCookedMeal()` / cook actions mutate anything, and those were not modified.

The card is additive, not a redesign. It renders above the existing "Ready to eat" and "What should I cook?" cards, both of which are untouched — their tests assert their presence, their contents and their relative order, and all still pass. The recipe quick-filters (rice cooker, rice + steamer, Instant Pot, oven, pan, no-cook, lowest effort, batch-friendly) are likewise untouched and covered by a new test that exercises every chip: recommendations shorten the path when you have no opinion, filters remain the escape hatch when you do.

Labels use the inline Lucide icons (`soup` / `timer` / `salad`) rather than the 🍱 ⚡ 🍽️ emoji the brief sketched. Not a style preference: 🍱 and 🍽️ rendered as tofu boxes in the review screenshots, and this repo already migrated off emoji for exactly that reason (see the `ICON_PATHS` comment). The card shows reasons as chips and never a number — `score` and `parts` ride on the returned object for tests and debugging only, and a test asserts no rendered chip looks like a score.

Why: the alternative was a preference screen — weights, dietary targets, appetite, a questionnaire — which is how recommendation features usually die. Every signal used here is something the app already collects as a side effect of being used, so the ranking works on day one with no configuration, and it degrades to "here are one or two things" rather than to nonsense when the data is thin. Keeping ranking in a pure function with no DOM access is what made the weights testable one at a time; two of the three weighting bugs above were found by a test rather than by looking at the card.

Trade-off, stated plainly: Home now carries three suggestion cards — the new answer plus the two detail cards it summarises. That is redundancy, and it is deliberate for this wave, because the existing cards' tests assert their presence and order and the brief said not to redesign Home. If the new card proves itself in use, the honest follow-up is to fold "Ready to eat" and "What should I cook?" into it and delete both, which is a UI decision with its own test churn and belongs in its own wave.

Also deferred, not built: any use of `missing === 1` recipes as a shopping nudge (the tier makes them last-resort only, and turning them into grocery planning was explicitly out of scope), portion-aware serving maths (`wave1-portion-truth`, untouched), and any notion of meals as composed objects.

Risk gate: **outside D-032 red zone.** This wave reads existing state and adds derived ranking plus one card. No change to sync, tombstones, `saveData()`, the `cloudReady` write-guard, auth, the service worker, or the notification machinery from D-058 — the ranking reads the same freshness state but writes none of it.

Supersedes: nothing. Composes D-055's recipe metadata and variety helpers, D-056's ready-food ranking, and D-057's `collectAttentionItems()` freshness model without modifying any of them.

## D-060 — Cooking-method discovery: the filters were never broken, the recipe book was empty

Task: `wave-cook-method-discovery`. Supersedes the discovery half of D-055 and the "quick filters are untouched and covered" claim in D-059.

The owner opened production Home and Cook and could not find low-effort cooking, rice-cooker recipes, or oven recipes. The instinct is to assume the filters were never built. They were — D-055 shipped `RECIPE_QUICK_FILTERS` with working `rice-cooker` / `oven` / `no-cook` / `lowest-effort` matchers, and D-059 added a test exercising every chip. Both were green the whole time.

What was actually true on `main @ 52f33ce`: **`#recipe-quick-filters` rendered as `display: none` with `innerHTML: ""` and zero chips.** `renderRecipeQuickFilters()` hid any chip matching no recipes, and every one of the eight chips matched zero, because **all 26 seeded sample recipes carried no `equipment`, `effort`, `activeTime`, `mealBalance` or `tags` at all**. D-059 recorded this fact in writing and designed neutral fallbacks *around* it instead of fixing it. The tests passed because every discovery test injected its own fully-tagged fixture recipes; nothing asserted anything about the data the app actually ships. That is the lesson worth keeping: **a feature test that supplies its own data proves the code works, not that the product does.**

Three changes, in the order they matter:

**1. Backfill the seeded recipes (the actual fix).** All 26 now declare `equipment`, `effort`, `activeTime`, `mealBalance` and `tags`, read off their own instructions. `activeTime` is hands-on minutes with unattended simmering excluded, so Laing (50 min total, 15 hands-on) is `low` while Pinakbet (35 total, 25 hands-on) is `normal`. Every value is verifiable against the recipe text, and a test asserts `activeTime <= prep + cook` for all 26.

**Nothing was invented, and this has a cost worth stating plainly: all 26 seeded recipes are stovetop Filipino dishes, so all 26 are `pan`. The book contains zero rice-cooker, oven, Instant Pot, or no-cook recipes.** Tortang Talong says "grill or roast" the eggplant and then pan-fries it; tagging it `oven` to populate a chip would be inventing a claim the recipe does not make, so it is `pan`. A guard test greps the instructions and fails if any recipe ever claims an oven without saying "oven/bake/roast", a rice cooker without saying "rice cooker", or `no-cook` while telling you to fry something. **The remaining gap is content, not code**: the Rice cooker and Oven chips work and are proven by tests against tagged fixtures, but they stay empty until rice-cooker and oven recipes exist.

**2. A primary cooking-method chip never hides.** Hiding zero-count chips is what made the capability invisible, and hiding it hardest exactly when the user most needs to know it exists. The row now always renders `All | Lowest effort | Rice cooker | Oven | Instant Pot | No-cook | Pan`, with empty primaries muted and dashed rather than absent. Tapping an empty one is not a dead end: it says "No rice cooker recipes yet — open a recipe, tick Rice cooker under Cooking method, and it will show up here", which is the on-ramp that populates it. Refinement chips (`Rice + steamer`, `Batch-friendly`) still hide when empty — they are narrower than a method and nobody goes hunting for them. The editor's `Equipment` label is renamed `Cooking method` so the chip and the field that fills it use one word; the `equipment[]` slugs are unchanged.

**Cooking method is presentation, not schema.** `Rice cooker` matches `rice-cooker` **and** `rice-cooker-steamer`; `Instant Pot` matches `instant-pot` **and** `pressure-cooker`. No `cookingMethod` field, no migration, no data touched — the user should never have to know the app distinguishes a rice cooker from a rice cooker with a steamer tray to find dinner. The finer slugs survive in the data and stay reachable through the refinement chip.

**3. One definition of "easy".** `Lowest effort` used `recipeEffortScore(r) <= 1` (assembly + very-low) while the Home "Easiest" pick used `<= 2`. Two thresholds for one word, which meant a recipe could be "Easiest" on Home and excluded from "Lowest effort" on Cook. The chip now uses `<= 2`, matching Home, and a test asserts the two agree rather than merely both existing.

The chip also **sorts**, not just filters — a "lowest effort" list is useless if the easiest thing is fifth. Ordering reuses the D-059 ranking helpers (`recipeEffortScore`, `activeTimeFriction`, `cleanupFriction`, `applianceFriction`) with raw `recipeActiveMinutes()` as a finer tie-break inside a friction bucket, because bucketing alone let the list fall to alphabetical and stop looking sorted. No second scoring system was introduced. The result is ordered by work, not clock: Nilaga (60 min total, 15 hands-on) outranks Chicken Adobo (45 min total, 18 hands-on), and a test asserts hands-on minutes never decrease down the list *while* total minutes do.

Mobile: the chip row scrolls on its own axis and is pinned with `min-width: 0` / `max-width: 100%` so a flex item cannot refuse to shrink and push the **page** into horizontal scroll. Chips were 23px tall on a phone — technically tappable, practically fiddly — and now have `min-height: 36px`. Tests assert no page-level overflow at 390px and a ≥32px tap target on every chip.

Home was **not** redesigned and no card was added, per the brief. The existing D-059 "What should we eat?" card simply got useful: before the backfill it rendered `Easiest → Corned Beef Guisado` with an **empty reasons array** — a recommendation that could not say why. It now renders `Easiest → Arroz Caldo · Pan · 15 min active · Minimal cleanup · Batch-friendly`. Same engine, same weights, same code path; only the data underneath changed. A test asserts the pick now carries at least one reason, names a cooking method, and states hands-on minutes.

Zero new persisted state. No new `AppState` key, no new localStorage key. `recipeQuickFilter` stays a module-scoped view variable that a reload forgets, and a test asserts the persisted payload's key set is byte-identical before and after filtering.

Two existing tests were updated rather than deleted, and both now assert the *new* contract at equal strictness: `low-effort-discovery.spec.js` asserted `Pan` was absent when nothing used one (now asserts it is present, muted, and reports 0) and `what-should-we-eat.spec.js` asserted `lowest-effort` counted 3 (now 5, under the aligned `<= 2` gate).

Risk gate: **outside D-032 red zone.** Recipe metadata, filtering, and presentation only. No change to sync, tombstones, `saveData()`, the `cloudReady` write-guard, auth, the service worker, or notifications.

## D-061 — A curated low-effort starter set, because D-060 proved the gap was content

Task: `wave-cook-method-discovery`, second commit. Closes the gap D-060 identified and could not honestly close on its own.

D-060 made the cooking-method filters visible and correct, then had to report that Rice cooker, Oven, Instant Pot and No-cook were all still empty: every one of the 26 seeded recipes is an explicitly stovetop Filipino dish, and tagging any of them `oven` to populate a chip would have been inventing a claim the recipe does not make. The filters worked; there was nothing to find.

Decision: add **14 new seeded recipes** (ids 27–40) written *for* the appliances the filters expose, rather than retag anything. Method counts went 0/0/0/0 → **Rice cooker 4** (2 `rice-cooker`, 2 `rice-cooker-steamer`), **Oven 4**, **Instant Pot 3** (2 `instant-pot`, 1 `pressure-cooker`), **No-cook 3**. Pan stays at 26. **All 26 original recipes are byte-identical** — the commit is a pure addition (+396 lines, zero deletions), and a test asserts ids 1–26 still carry exactly `['pan']` so no future edit can quietly relabel them to make a chip look busier.

**Written for the appliance, not merely compatible with it.** Every recipe's instructions describe how it is cooked in the appliance it declares: the rice-cooker recipes say what goes in the pot, when to press Cook, and what happens at Keep Warm; the two `rice-cooker-steamer` ones say what sits in the steamer basket and when. A test greps each recipe's own instructions and fails if an `oven` recipe never says oven/bake/roast, a rice-cooker recipe never says "rice cooker", an `instant-pot` one never says "Instant Pot", a `pressure-cooker` one never says "pressure cooker", or a `no-cook` one tells you to fry, boil, simmer or sauté. That guard is the thing standing between this set and padding.

**One appliance per recipe, deliberately.** `applianceFriction()` adds +1 for juggling two distinct appliances, so declaring `['instant-pot', 'pressure-cooker']` on a recipe that needs only one device would score it as *harder* than it is. Each recipe therefore names the single device it was written for; the chip's grouping (D-060) is what makes both slugs findable under one label. A test asserts no seeded recipe declares more than one appliance. Note the latent consequence, unfixed here because it affects nothing shipped: a **user** who ticks both Instant Pot and Pressure cooker on their own recipe in the editor still takes that spurious +1. The same class of bug is already exempted for `rice-cooker-steamer`; extending the exemption to the instant-pot/pressure-cooker pair is a one-line ranking change and was left out of this commit because the brief scoped it to content.

Low-friction is enforced, not just intended: no recipe in the set is `normal` effort (3 `assembly`, 4 `very-low`, 7 `low`), maximum hands-on time is 15 minutes, maximum ingredient count is 10, and 8 of the 14 are protein + vegetables + carb in one dish. A test asserts all of those bounds, plus that any `mealBalance` claim is backed by an ingredient of that category — a recipe cannot claim vegetables without listing one.

Effort ranking behaves correctly across tiers now that more than one tier exists in the shipped data: declared effort is the primary key, so an `assembly` bowl at 12 minutes hands-on outranks a `very-low` rice-cooker meal at 6. Two tests were tightened to assert the real contract — effort rank never decreases down the list, and hands-on minutes never decrease *within* a tier — rather than the global monotonicity that happened to hold when every low-effort recipe was `low`.

Home was not touched. Its existing "Easiest" pick now lands on **Tuna Vegetable Rice Bowl · No cook · 8 min active · Balanced · Minimal cleanup** on a fresh install, and on **Rice Cooker Chicken Mushroom Rice** once the pantry is stocked for it — the pantry-informed path reaching a new recipe through the normal cook-now tier, which a test asserts.

**Known limitation, stated because it decides how the owner actually gets these.** `ensureStarterRecipes()` is gated on `isFirstRun()` — sample recipes are injected into a brand-new install only, and never re-injected over an existing one (the R2 gate that exists so an empty recipe list stays the user's deliberate choice). **The owner's existing production install will not receive these 14 recipes automatically.** That gate is correct and was not weakened: re-injecting seeds into a live install is exactly the "write over the user's data" failure D-010 and the D-032 red zone exist to prevent. Getting the set onto an existing install needs a separate, additive, opt-in mechanism — an "add the starter low-effort recipes" action that merges by id and skips anything already present — which is its own decision and its own wave.

Judgement calls worth naming: potatoes are counted as the carb in Sheet-Pan Chicken & Vegetables and Pressure Cooker Nilagang Baka, so both claim `carb: true` without a grain; Overnight Oats is the one recipe in the set that is not protein-forward and honestly declares `protein: false`; and "Lechon Manok (Ready-Roasted)" is a free-typed ingredient with no INGREDIENT_DB entry, which is supported but means it contributes no price or pantry alias until one is added.

Risk gate: **outside D-032 red zone.** Seed content and tests only. No change to sync, tombstones, `saveData()`, the `cloudReady` write-guard, auth, the service worker, or notifications — and no change to any code path, only to the data `sampleRecipes` holds.

## D-062 — Appliance FAMILIES, not appliance labels, decide the juggling penalty

Task: `wave-cook-method-discovery`, third commit. Amends the `applianceFriction()` rule from D-059.

`applianceFriction()` adds +1 when a recipe uses two appliances, because two devices means two things to run and two things to wash. D-059 already knew one slug pair was not really two devices and special-cased it inline: `eq.filter(id => id !== 'rice-cooker-steamer')`, on the grounds that a rice cooker with a steamer tray is one machine doing two jobs.

The same is true of `instant-pot` and `pressure-cooker` — they are the same pot under two names — and that pair was never exempted. A user who ticks both in the editor (entirely reasonable: "either works") had their recipe scored as *harder* than one that ticked only one. No shipped recipe hits this, because the D-061 starter set deliberately declares a single appliance each, but every user recipe could.

Decision: replace the one-off label filter with an explicit family map.

```js
var APPLIANCE_FAMILY = {
  'rice-cooker-steamer': 'rice-cooker',
  'pressure-cooker': 'instant-pot'
};
```

The penalty now counts distinct *families*, not distinct slugs. Friction COST is untouched — a steamer combo still costs 2, an oven still costs 3 — only the "how many appliances is this really" question changed.

Why a map rather than extending the filter, which would have been the smaller diff: the filter approach drops a label out of the count entirely, and that is wrong in the other direction. Filtering out `pressure-cooker` would mean `['pressure-cooker', 'oven']` — a genuine two-appliance recipe — counts as one appliance and loses a penalty it should pay. The family map keeps that case at +1 while fixing the equivalent-label case, so it is the only version of this change that does not trade one wrong answer for another.

One case beyond the brief's ask changed as a consequence, and it is worth naming rather than burying: `['rice-cooker-steamer', 'oven']` previously escaped the penalty (the old filter removed the steamer slug, leaving a count of one) and now pays +1. That is a recipe using a rice cooker *and* an oven — genuinely two appliances — so the new answer is the correct one, but it is a ranking change nobody requested. No test asserted the old value; a test asserts the new one. Revert by dropping `'rice-cooker-steamer'` from the map if the old leniency was intentional.

A focused regression test pins all of it: both Instant Pot labels tie with one, both rice-cooker labels tie with one, and `pan`+`oven`, `pressure-cooker`+`oven`, `rice-cooker-steamer`+`oven` all still pay the juggling +1. A second test asserts the ranking-level consequence — two recipes identical except that one declares both Instant Pot labels now score the same `parts.appliance`.

Risk gate: **outside D-032 red zone.** Pure ranking arithmetic, no persisted state, no sync surface.


## D-063 — The starter pack is opt-in and additive, because the first-run gate is right

Task: `wave-cook-method-discovery`, third commit. Closes the delivery gap D-061 reported.

D-061 added 14 low-effort recipes to `sampleRecipes` and had to end with a limitation: `ensureStarterRecipes()` is gated on `isFirstRun()`, so only a brand-new install ever receives seed content. Every existing install — including the owner's — would keep four visible, correct, empty cooking-method filters forever.

The tempting fix is to loosen the gate: "only re-seed if the recipe is missing". That gate exists because an empty recipe list is a legitimate user choice, and re-injecting seeds over live data is the exact failure mode D-010 and the R2 rule were written to prevent. **The gate was not touched.** Instead, delivery became an explicit user action.

**The surface.** One compact card on Cook, rendered from `renderRecipes()` into `#starter-pack-prompt`, sitting directly above the quick-filter row — so the offer is adjacent to the four chips reading `0` that it fills. Title "Low-effort starter recipes", one line of subtext, one `Add recipes` button. Not a modal, not fixed-position, nothing auto-added, and a test asserts both of those. The subtext states the count when the install is only partly missing the set ("10 low-effort starter recipes available") and names the methods when it is missing all of it.

**What counts as missing.** `starterPackCandidates()` disqualifies an id for exactly two reasons, and the second is the one that matters:

- **Already present.** Presence is a permanent skip. No comparison, no merge, no "the seed is newer" — the user may have renamed, rescaled or rewritten that recipe, and their copy wins unconditionally. A test edits recipe 31 beyond recognition, adds the pack, and asserts every edited field survives and no duplicate appears.
- **Tombstoned.** `AppState.deletions` is the existing synced `id -> deletedAtISO` map and `recipes` is already one of the `TOMBSTONE_KEYS`, so deletion intent was fully detectable with **no change to sync or tombstone architecture** — which is what the brief asked to be verified before implementing. Re-offering a deleted recipe would undo a decision the user made; worse, adding it back with a fresh `updatedAt` would beat its tombstone under `applyTombstones()`' LWW comparison and resurrect it on *every* device. The pack reads that map and never writes it, and a test asserts the map is byte-identical after an add.

The honest limit: `purgeOldTombstones()` forgets markers older than 180 days, so a starter recipe deleted longer ago than that becomes offerable again. That bound is deliberate in the sync design — defeating it would need a new persisted field, which this feature does not justify.

**Duplicate protection is in the function, not the button.** `addStarterPackRecipes()` re-derives candidates on every call, so calling it three times in a row after a successful add is a no-op; a test drives the handler directly rather than clicking, because a guard that only exists in the UI is not a guard. Reload safety falls out of persistence: the added recipes are in storage, so they are present, so they are not candidates.

**Persistence uses the existing path and nothing else.** Added recipes are deep copies (`JSON.parse(JSON.stringify(...))`) so `AppState` never holds a reference into the `sampleRecipes` constant — a test mutates an added recipe and asserts the seed is unchanged. Each copy is stamped with `updatedAt`, which is what tombstone LWW and the local-vs-cloud merge both read. Then `saveData()` — Hard Rule 5, localStorage and Firestore through the one save path.

`patchMissingNutrition()` (Hard Rule 4) is called on **the new copies only**, not the whole list. Running it over `AppState.recipes` also stamps empty metadata defaults onto the user's own recipes, and a caught test failure is what surfaced that: adding a starter pack has no business rewriting anything the user made, even harmlessly.

**Zero new state.** No new `AppState` key, no new localStorage key, no "pack seen" or "dismissed" flag — there is nothing to remember, because the prompt's visibility is derived entirely from whether anything is eligible. It retires itself. A test snapshots `Object.keys(AppState)`, the persisted payload's key set, and every localStorage key before and after, and asserts all three are unchanged.

Deliberately not built, per the brief: no pack registry, no remote content, no downloadable packs, no versioning, no update/overwrite path, no automatic reseed. Adding a *second* pack later would need a real design; this is one list of ids and a presence check.

Risk gate: **outside D-032 red zone** — but closer to it than the previous two commits, so worth stating precisely why. The feature reads `AppState.deletions` and writes only to `AppState.recipes` via the normal `saveData()` path. It does not modify `ensureStarterRecipes()`, `isFirstRun()`, the tombstone functions, the `cloudReady` write-guard, or any merge code. The one genuinely dangerous version of this feature — re-seeding automatically — is the version that was not built.

## D-064 — Seeding hands AppState its own recipe objects, not the constant's

Task: `wave-cook-method-discovery`, fourth commit. Pre-merge data-isolation check.

Both seed entry points did `AppState.recipes = [...sampleRecipes]`. Spread copies the **array**; every recipe object inside stayed shared with the module constant. This was flagged as suspicious in the D-063 report and was checked before being changed, because "shallow copy looks wrong" is not by itself a reason to touch production code.

It was reachable, and proven so rather than argued:

- **All 40 objects shared.** `AppState.recipes[n] === sampleRecipes[n]` for every entry after a seeded boot.
- **Ordinary interactions rewrite the constant.** `toggleFavorite()` (`recipe.favorite = !recipe.favorite`), `updateServingSize()` (`recipe.currentServings = n`), and `normalizeRecipes()` (which reassigns `equipment`, `tags`, `mealBalance` to fresh objects) all mutate in place. A probe confirmed `sampleRecipes` entry 27 came out with `currentServings: 8` and `favorite: true` after nothing more than scaling and favouriting in the UI.
- **And it leaked into user data.** The exploit path: seeded session → user scales and favourites a starter recipe → something replaces `AppState.recipes` with a set lacking 27–40 (a sign-in merge from an older device does exactly this) → the D-063 starter pack sources those ids from `sampleRecipes` → the recipes are added **pre-scaled to 8 servings and already favourited**, then persisted and synced. Reproduced end to end before the fix.

The blast radius was one session, since the constant is re-evaluated on every page load — which is why this never showed up as a permanent corruption and why it survived this long.

Fix, using the deep-copy pattern `addStarterPackRecipes()` already established:

```js
function cloneSeedRecipes() { return JSON.parse(JSON.stringify(sampleRecipes)); }
```

Applied at both seed entry points (`ensureStarterRecipes()` and the Firebase-unavailable fallback). A third aliasing site was fixed in the same class: `patchMissingNutrition()` assigned `source.nutritionPerServing` — a reference **into** the constant — onto the recovered recipe, so a later nutrition edit would rewrite the seed. It now copies.

Explicitly NOT changed: `isFirstRun()`, the first-run gate itself, when seeding happens, tombstone logic, or ranking. Only *what objects* seeding hands over.

A correction to the D-063 report, which called the Firebase-unavailable fallback a latent bug for checking `hasLoadedData` instead of `isFirstRun()`: it is not a bug. `loadFromLocalStorage()` returns true whenever a saved record exists — including one whose `recipes` array is deliberately empty — so a saved empty list is never re-seeded over. A test now pins that behaviour.

Also fixed: two Playwright harnesses cleared `localStorage` from `addInitScript`, which re-runs on **every** navigation including `page.reload()`. Their reload assertions were therefore starting from a blank slate and proving nothing — the starter-pack "survives a reload" test passed only because a fresh re-seed also yields 40 recipes. Both now guard the clear behind a one-time flag, so reload exercises the real restore path. This is why the seed-isolation reload test failed on first run: it was the first test to actually reload into saved state.

Out of scope and left alone: `[...defaultStorageData]` and `[...defaultCookingHacks]` in the same fallback share objects the same way. No mutation path was audited for them and the brief scoped this to recipe objects; they are recorded here as known, unaudited, same-class candidates.

Risk gate: **outside D-032 red zone.** No sync, tombstone, save-path, auth or service-worker change. The three touched lines make copies where references were being handed out.

## D-065 — A hygiene check may not halt the run, and one test number may not answer two questions

Task: TASK-049. Test-infrastructure only; no product behaviour changed.

### The automation halt was not a bad path

The brief for this wave stated that the overnight run halted because it invoked
`Check-DocsConsistency.ps1` instead of `.\tools\Check-DocsConsistency.ps1`. **That is not what the
code does, and it is worth recording that the premise was checked rather than acted on.**
`run-claude.ps1` has always used a full path (`& "$projectPath\tools\Check-DocsConsistency.ps1"`),
the line is byte-identical to what was present at the halting commit, and it runs correctly under
both Windows PowerShell 5.1 — which is what the scheduled task actually uses — and pwsh 7. No
bare-name invocation exists anywhere in the repo.

The observed message (`The term 'Check-DocsConsistency.ps1' is not recognized…`) is only ever
produced by a bare-name call: with a path, PowerShell names the *whole path* in the error. That was
established experimentally rather than assumed — an empty `$projectPath` yields
`'\tools\Check-DocsConsistency.ps1'`, a missing file yields the full path, and only a bare name
yields the bare name. **The halt is therefore not reproducible from HEAD and its trigger remains
unexplained.** Nothing was "fixed" to make an unreproducible error go away.

What *is* certain, and is the real defect: Phase 3b's own comment promised
"Non-fatal: drift is a hygiene finding, not a safety issue, so it never halts automation" — and the
next lines read `} catch { Halt-Automation ... }`. Whatever made the checker throw that night, a
**docs-drift report killed the entire overnight run** and skipped every downstream phase. A check
that cannot fail safely is worse than no check, because it converts a cosmetic finding into an
outage.

Decision: Phase 3b now matches its documented contract. The script path is resolved once into
`$docsCheckScript` via `Join-Path`, its existence is tested explicitly (so a genuinely missing file
reports *that*, instead of a `CommandNotFoundException` whose message can only echo the string it
was handed — precisely why the original failure was hard to read), and both the missing-file and
throwing branches log a warning, append it to `DIGEST.md`, and **let the run continue**.
`Halt-Automation` is gone from the block. Verified under PowerShell 5.1: script-present, script-
missing, and script-throws all reach the end of the block without halting.

`tests/suite-classification.spec.js` pins it: one test asserts the Phase 3b window still contains
the `Test-Path` preflight and contains no `Halt-Automation`, and another asserts every `tools/*.ps1`
path referenced by `run-claude.ps1` resolves to a file that exists — which catches the whole class
of bad-invocation regressions, not just this one script.

### One number answering two questions

`npm test` ran every spec together, but the 31 spec files answer two unrelated questions. Twenty-one
load `index.html` from the checkout over `file://`; ten fetch
`https://shinyamadasan.github.io/Meal-Prep/`. Mixing them meant a branch's "full suite" result partly
measured whatever was already **deployed** — so it could not validate unmerged code — and network
latency produced failures that read as regressions. During the previous wave one production smoke
took 5.0 minutes and failed, then passed 8/8 in 41 seconds; three separate CI investigations were
spent on that class of noise.

Decision: two Playwright **projects** in a new `playwright.config.js`, and scripts to match:

| command | project | what it is for |
|---|---|---|
| `npm test` → `npm run test:local` | `local` | the deterministic pre-merge branch gate |
| `npm run test:prod` | `prod` | post-deploy verification of the live site |
| `npm run test:all` | both | escape hatch; not a gate |

`npm test` means the local gate because that is the question a developer and a pre-merge check are
actually asking. Nothing stops being verified: CI now runs `test:local` **first** (fast, offline, and
it reports a real regression in about a minute instead of after a 90-second Pages sleep), then keeps
the existing sleep and runs `test:prod`.

The prod set is an explicit list rather than a filename pattern, because three live-site specs
predate the `production-smoke-*` convention (`button-smoke`, `buttons-functional`, `smoke`) and
renaming them is not this wave's business. An explicit list can rot, so
`tests/suite-classification.spec.js` runs in the local project and fails if any spec containing the
deployed URL is missing from the list, if any listed spec no longer touches the network, or if a
listed file does not exist. Misclassification cannot be silent.

Everything else in the config is left at Playwright's defaults on purpose. Introducing a config file
must not quietly re-tune timeouts, retries, workers or reporters.

### Fixed waits: 16 replaced, 0 retained

All 16 fixed 2500 ms Playwright waits across the 9 remaining local specs were classified before any
edit. Every one sits immediately after a `page.goto` or `page.reload` — category **A**, waiting for
application initialisation. None waits on network or Firebase (every local spec aborts
`**/firebasejs/**`), and none is intentional user-visible timing. There was no category-C wait to
preserve, so none was preserved; had there been one it would have been left with a comment.

They are replaced by one shared readiness helper in `tests/app-ready.js` waiting on what
"initialised" actually means here: `AppState.recipes` present, `saveData` defined, and `#dashboard`
rendered — which `initApp()` does last via `showTab('dashboard')`. Deliberately **not**
`recipes.length > 0`: several specs boot a saved document with zero recipes on purpose and that is a
legitimate ready state. Verified against both a first-run boot (seeds 40) and a saved-doc-with-no-
recipes boot; both satisfy the condition in under ~100 ms.

The diff across those 9 files is exactly 16 wait replacements plus 9 `require` lines — no assertion
was touched, no tolerance widened. The local suite went from ~2.4 minutes to ~59 seconds and passed
230/230 on repeated runs.

Not converted, deliberately: the three specs hardened during D-064 already wait on conditions and
carry their own local helper; re-pointing them at the shared helper is churn with no behavioural
gain. The production smokes keep their own longer waits — they are waiting on a real network and a
CDN, which is category **B**, and no local readiness condition applies.

Risk gate: **outside D-032 red zone.** No product source file (`app.js`, `index.html`, `style.css`,
`sw.js`, `manifest.json`) is touched — verified by diff against `main`.

Addendum (TASK-055, 2026-08-25): **`waitForAppReady()` proves the app painted, not that a saved
document was restored** — and three CI failures came from tests reading it as the latter.

On 2026-08-25 the local branch gate went red twice on `56d8da7` with the product source
byte-identical to a run that had passed: `kitchen-truth` (`pantryHas: false`),
`low-effort-metadata` (recipe `undefined`), then `cook-depletion-tombstones` (`pantryIds: []`).
Different specs each run, all three asserting immediately after `page.reload()` +
`waitForAppReady()`, all three passing locally on repeat. A `workflow_dispatch` re-run of the
identical commit was green.

The mechanism is in this decision's own helper. `initApp()` ends with `showTab('dashboard')` →
`renderDashboard()` **unconditionally**, on whatever `AppState` holds at that moment. When
`window.firebase` is present the restore happens later, inside the async `onAuthStateChanged`
callback, so the dashboard can paint — and this decision's condition go true — against a
still-default `AppState`. Measured on this app: readiness at 346 ms, the saved pantry landing at
406 ms. The only thing covering that 60 ms gap was the helper's trailing `waitForTimeout(150)`:
**elapsed time standing in for a state check**, which is the very substitution this decision
replaced 2500 ms waits to avoid. It survived because 150 ms is plenty on a developer machine and
is not on a loaded two-worker runner.

Reproduced rather than assumed. Under 20× CPU throttling with 8-way parallelism the pantry read
back **empty** after reload — the exact CI symptom. An A/B harness running both strategies against
the same throttled page, ten times: the old pattern failed **2/10**, waiting for the state itself
failed **0/10**.

Honest limit on the diagnosis: that reproduction needed the async-init path. The three specs abort
Firebase, and in that path `initApp()` is fully synchronous, so readiness genuinely implies restore
— locally it never showed the gap even at 20×. **The failure class is reproduced; the specific
condition that opened the gap past 150 ms on the runner is inferred.** The fix does not depend on
which it was: if the state truly never arrives, the wait now times out naming that state instead of
producing an assertion diff against an empty `AppState`.

### The rule

> Never let elapsed time stand in as evidence that restoration finished when a state condition is
> available. After a reload, wait for the state the test is about to assert — the narrowest
> truthful one, not a convenient global.

`tests/app-ready.js` gains `waitForRestored(page, predicate)` — `waitForAppReady()` plus the
caller's own condition — applied at the three proven sites. `waitForAppReady()` itself is
**unchanged**: "booted and painted" is still the right contract for the ~300 tests that only need
that, and narrowing it to "a saved document is loaded" would break the specs that deliberately boot
an empty or seeded one.

Deliberately not done, and the residual risk (**the count here is corrected by Addendum 2 below,
which audited them: 16 reload sites across 13 specs, not eleven across ten**): **other
`page.reload()` sites still use the bare helper** (`bulk-add-date-truth` ×2, `inventory-quantity-truth` ×2,
`seed-isolation` ×2, `bulk-add-partial-retry`, `cook-method-discovery`,
`food-attention-notifications`, `inventory-expiry-display`, `ready-food-portions`,
`recipe-edit-preservation`, `starter-pack`). They carry the same latent exposure and were left
alone because none has yet been observed failing and the wave was scoped to the proven three; a
repo-wide migration is its own task. The short 200–400 ms interaction waits this decision
deliberately kept are likewise untouched — none was implicated.

No retries were added. The preferred state for a deterministic branch gate is `retries = 0` with
tests that do not depend on timing, and adding a retry here would have hidden the defect rather
than fixed it.

Landed as an operator-approved D-032 `done` merge: `--no-ff` at `1cee2d9` (parents `56d8da7` +
`4f1b9d9`), the reviewed commit unchanged. Recorded as TASK-055 — an addendum to this entry, not a
new decision, because it corrects this decision's own helper rather than establishing a new one.

The first push-triggered run after the merge went red on `bulk-add-partial-retry.spec.js:426` with
`AppState.pantry` reading back `[]` — the identical signature, in one of the eleven un-migrated
sites listed above; all three fixed specs passed, and `workflow_dispatch` on the same SHA was green
(local 335, production 137, no retries). Recorded rather than re-run for green. That is
corroboration, not falsification: the class is real, the fixed sites hold, and the next flake landed
exactly where this addendum said it would — which promotes the remaining-reload migration from a
theory to an evidenced follow-up task.

Addendum 2 (TASK-056, 2026-08-25): **the remaining reload sites, audited and migrated.** The
addendum above left them alone on the grounds that none had been observed failing. That held for
one CI run. The very next push-triggered gate went red on
`bulk-add-partial-retry.spec.js:426` — `Expected ["Chicken","Eggs","Milk"], Received []` — the
identical signature in one of the sites named as residual risk, so the migration stopped being
speculative cleanup.

**The inventory in that paragraph was wrong, and the corrected count is worth recording.** A recount
from source finds **16 `page.reload()` call sites across 13 local specs**, not eleven across ten:
three were the ones TASK-055 had already fixed, and two more (`ready-food-portions`,
`recipe-edit-preservation`) already carried correct inline restore-waits and had simply not been
recognised as such. Every site was classified before anything was edited:

| class | meaning | count |
|---|---|---|
| **A** | assertion depends on restored state → migrate | **14** (3 done in Addendum 1, **11 migrated here**) |
| **B** | reload tests boot/view behaviour only → keep `settled()` | **1** |
| **C** | harness defect: init setup re-runs on reload | **1** (the same site as the B one) |
| **D** | asserts ABSENCE; no positive predicate exists | **1** |

14 of the 16 sites now use `waitForRestored()`; two are deliberately retained (the B/C site and the
D site). No reload site anywhere in the local suite still reads persisted state after a bare
`waitForAppReady()`.

**Class B/C — `cook-method-discovery`.** Its reload asserts `recipeQuickFilter === ''`, i.e. that a
module-scoped variable is view state and not a preference. A reload clears JS variables
unconditionally, so no restored state is involved and `settled()` is the right wait; left unchanged.
But its `addInitScript` was the **only one of the thirteen with no bootstrap sentinel** —
`localStorage.clear()` ran on every navigation, reloads included. That is not currently a false
positive (the assertion holds either way, because the variable is not persisted anywhere), but it
primes the file: any future reload-persistence test added there would have passed from re-seeding
rather than from restoration. Guard added to match all twelve siblings. No assertion changed.

**Class D — `seed-isolation`'s "deliberately empty recipe list stays empty".** Its claim is that the
first-run gate does *not* re-seed, so the state to wait for is an absence, and no predicate can
prove it has arrived. It already documents this and waits on init completion plus a fixed 1500 ms.
That fixed wait is a genuine residual risk — if init were slow enough, the test could assert before
a re-seed would have happened and pass for the wrong reason — but closing it needs a signal the
product does not currently expose, and inventing one is a product change. Left as-is and recorded.

**Predicate discipline.** The default is to wait on the record's IDENTITY and let the assertions own
its fields: a pantry row or recipe restores atomically out of one `JSON.parse`, so "the row is back"
proves restoration, and keeping the field checks in `expect()` means a real persistence bug stays a
readable diff instead of becoming a timeout. Two sites are deliberate exceptions, because identity
alone cannot distinguish restored from re-seeded there — `seed-isolation`'s edited-recipe test (a
fresh seed also has ids 27 and 5, so the predicate has to name `favorite === true` and
`currentServings === 6`) and `starter-pack` (a fresh seed also yields 40 ids, so the predicate
requires every saved id to be back).

**Reproduced, not inferred, this time at the exact failing site.** An A/B harness replayed
`bulk-add-partial-retry`'s reload against the same 20×-throttled page, ten runs: bare
`waitForAppReady()` failed **4/10**, and what it read was `[]` — the CI symptom exactly.
`waitForRestored()` failed **0/10**. In the spec's own abort-Firebase mode both were 0/10, which
remains the honest control: the gap needs the async-init path, so the class is reproduced while the
specific runner condition stays inferred.

Negative-proofed as one sweep: sabotaging every restored collection makes **all eleven** migrated
waits time out naming their missing state, across every predicate shape used (pantry-by-name,
pantry-by-id, recipe-by-id, cookedMeal-by-id, alert ledger, edit-witness, id-set).

Still no retries, for the same reason as before. `waitForAppReady()` is still unchanged and still
means "booted and painted".

Landed as an operator-approved D-032 `done` merge: `--no-ff` at `92dbdea` (parents `8b13ddf` +
`ac64da8`), the reviewed commit unchanged. Recorded as TASK-056, an addendum to this entry rather
than a new decision, because it completes this decision's own testing rule instead of establishing
another.

The first push-triggered CI run after the merge was **green on attempt 1 with no retries** — local
gate 335 passed at 2 workers, production gate 137 passed, `bulk-add-partial-retry` passed, the three
TASK-055 specs passed, and the production gate followed the local gate normally for the first time
in three landings. One green run is not proof that an intermittent class is gone; the next several
ordinary push-triggered runs are the evidence, and no commits are being manufactured to produce
them.

### The finalized rule

> After `page.reload()`, a test that depends on persisted application state must wait for that
> specific restored state. `waitForAppReady()` proves only boot and render completion. A rendered
> application is not proof that anything was restored.


Verify: tests/app-ready.js contains "async function waitForRestored(page, predicate"

Verify: run-claude.ps1 contains "Test-Path -LiteralPath $docsCheckScript"
Verify: package.json contains "playwright test --project=local"
Verify: package.json contains "playwright test --project=prod"


## D-066 — The item name is not a notes field: quantity, unit and expiry get their own inputs, and the card shows the date it is counting to

Dogfooding find, 2026-08-24. UI + data-entry only; no storage, sync, tombstone, `saveData()`,
`cloudReady` or auth code was touched.

### What was actually wrong

A user with a carton of eggs typed everything they knew into the one field the Inventory add row
offered and got a card reading `eggs 12pcs august 10 2026` · `3d left`. The reported symptom was
that the date looked embedded in the name and only the relative freshness was exposed.

Characterising it before fixing it showed the symptom was the smaller half. `addToPantry()` took
`#pantry-input` verbatim as `name`, so the whole string **was** the name — `quantity` stayed `null`,
`unit` stayed `''`, and `expiryDate` was never set. `inferCategory()` still loose-matched "eggs"
inside the string and returned `Protein`, whose `categoryShelfLife()` default is **3 days**. That,
not the typed date, is where `3d left` came from. Replaying the exact input against the shipped code
confirms it: the same item entered with its real date is `Expired 14d ago`.

So the badge was not ambiguous, it was **wrong** — it asserted three days of remaining life for food
whose printed date had already passed. Invented freshness is worse than absent freshness, and it
lands directly on north-star goal #2. The screenshot was a data-entry defect wearing a rendering
defect's clothes.

### Decision

**Two fields the user can fill, one date the card can show.**

The add row keeps its single name box and gains an optional detail line — `#pantry-qty`,
`#pantry-unit`, `#pantry-expiry`. `addToPantry()` reads them into `quantity`, `unit`, `expiryDate`
and `dateMode`, producing the **same record shape `confirmBulkAdd()` already produced**, so the two
manual entry points stop disagreeing about what an inventory record looks like.

Cards render the three concepts as three elements: `.pi-name`, `.pi-qty`, and a new `.pi-date` line
beneath the name. The relative badge is untouched — it was never the problem.

`pantryExpiryInfo()` supplies the date and deliberately branches on `dateMode` **exactly as
`pantryDaysLeft()` does**, rather than computing an expiry boundary of its own. The date on a card
and the "3d left" beside it are therefore two renderings of one number and cannot drift apart. A
spec sweeps ±400 days across both modes asserting they always name the same day.

### Why "Best by" and "Expires" are different words

A printed date off a pack is the user's own fact; a bought-date-plus-shelf-life date is the app's
estimate from a coarse table. Labelling both "Expires" would launder an estimate into a claim the
app cannot support, which is the same failure the `3d left` badge was already committing. So a
`dateMode: 'expiry'` record says **Expires ‹date›** and everything else says **Best by ‹date›**, set
in a quieter style, with a `title` spelling out the derivation. `dateMode` already encoded this
distinction in the data; the UI simply stopped hiding it.

### Relationship to D-057 — checked, not assumed

D-057 removed `addToPantry()`'s reads of `#pantry-qty-input` / `#pantry-add-where`, and
`docs/FEATURES.md` recorded that `addToPantry()` "leaves quantity unknown". That reads at first
glance like this change reverses a decision, so the boundary is worth stating precisely.

D-057's "no modal, no quantity prompt, no date entry" is scoped to **grocery check-off** — Bought ✓
being the whole interaction — and that path is untouched here. The elements it stopped reading had
already been deleted from `index.html`; what D-057 removed was dead null-guarded code, not a
product capability.

What D-057 does assert globally is that the app admits ignorance rather than inventing a number.
That rule is preserved literally: every new field is optional, and blank means unknown. No quantity
still stores `quantity: null` rather than `1`, and no date still leaves the item in bought-date mode.
A user who ignores the detail line gets byte-identical behaviour to before. The change adds a place
to put a fact the user already has; it never asks for one they do not.

The stale half of the FEATURES line was corrected rather than left to disagree with the code.

### Deliberately not done

- **No natural-language date parsing.** "august 10 2026" is not parsed, and neither is
  "eggs 12pcs …". Guessing a date from prose is ambiguous across locales, and a mis-parse feeds the
  freshness system a wrong number silently — the exact failure mode this entry exists to close.
  An explicit `type="date"` input cannot be misread.
- **The quick-add box does not adopt the bulk parser's `Name, Qty, Unit` grammar.** The two entry
  points now agree on the record they produce, which was the real inconsistency; making the name box
  also swallow trailing numbers would break legitimately numeric ingredient names.
- **No warning when a name still looks like it contains a quantity or a date.** Speculative, and the
  fields now make the right place obvious.

### The pre-existing squeeze that made the new fields unusable on a phone

`.pantry-add-row` was `display: flex` with no `flex-wrap`. `.ing-name-wrap` carries a global
`min-width: 0` and its input is `width: 100%`, so the name field's min-content contribution was
**zero** and five buttons on one unwrapped line crushed `#pantry-input` to **26px** at both 320px
and 390px. Measured against unmodified `main`, so it predates this change.

It was found while shipping the fields above and was initially left alone under the surgical-changes
rule. That was the wrong call once the consequence was clear: the structured fields this entry adds
are worth nothing if the row carrying them cannot be typed into on the phone the app is dogfooded
on, so the defect is in scope after all and is fixed here.

Two properties, no redesign: `flex-wrap: wrap` on the row, and `min-width: 12rem` on
`.pantry-add-row .ing-name-wrap`. The floor stops the name field collapsing and the wrap sends the
surplus buttons to a second line instead of squeezing it. The override is **scoped to this row**
because the same `.ing-name-wrap` is reused by the custom-item modal, which must not change.

Measured `#pantry-input` width, before → after: 320px **26 → 188**, 390px **26 → 179**,
414px **45 → 203**. 768px (399) and 1280px (943) are byte-identical and the desktop row still
renders on one line, so compact desktop behaviour is preserved rather than traded away. No
horizontal page overflow at any of the five widths, before or after.

A free-text parser was again rejected as the alternative, for the reasons under "Deliberately not
done" — the problem was that the fields had no room, not that they were the wrong shape.

Supersedes: nothing. Corrects a stale behaviour description in `docs/FEATURES.md` left by D-057.
Regression-locked by `tests/inventory-expiry-display.spec.js` (14 cases, 6 of them mobile);
mutation-checked twice — the 8 data/display cases fail 7-of-8 against unmodified `main`, and the two
width cases fail against the pre-wrap CSS. The other four mobile cases (overflow, reachability,
persistence, not-one-column) pass both before and after by design: they guard adjacent failure modes
this particular bug did not exhibit.

Verify: app.js contains "function pantryExpiryInfo(p)"
Verify: app.js contains "Best by "
Verify: index.html contains "pantry-expiry"
Verify: style.css contains ".pi-date"
Verify: style.css contains "flex-wrap: wrap"

## D-067 — Bulk Add reads a trailing date, but only three shapes of one, and never guesses

Dogfooding find, 2026-08-25. Parsing and input copy only; the D-066 expiry model, its renderer
and every freshness boundary are untouched.

### The same defect, through the other door

D-066 gave the quick-add path structured quantity/unit/expiry inputs. Bulk Add kept its older text
parser, so the failure it fixed simply moved:

```
input : eggs 12 pcs aug 8 2026
stored: name="eggs 12 pcs aug 8 2026", quantity=null, unit="", no expiry
shown : Best by Aug 28 · 3d left
```

The whole string became the `name`. `inferCategory()` then loose-matched "eggs", returned `Protein`,
and `categoryShelfLife('Protein')` supplied **3 days** from today. The Aug 8 the user typed was never
read. Same invented freshness, same north-star-goal-#2 exposure, different entry point.

Characterisation found a second case that is arguably worse because it is silent in a different way:

```
input : eggs, 12, pcs, aug 8 2026
stored: name="eggs", quantity=12, unit="pcs", no expiry
```

Name, quantity and unit parsed correctly and the **fourth comma field was discarded entirely** — no
warning, no trace. The user typed a date and it evaporated.

Bulk Add had **no parser test coverage at all** before this. Every existing spec matching "bulk"
tests bulk *cleanup* (`removeAllExpired`), an unrelated feature.

### Decision

**Recognise a trailing date; never infer one.** `parseTrailingDate()` accepts exactly three shapes,
and only as a trailing segment preceded by whitespace or a comma:

| shape | example |
|---|---|
| `<month> <day> <year>` | `aug 8 2026`, `August 8th, 2026`, `Sept. 8 2026` |
| `<day> <month> <year>` | `8 aug 2026` |
| `<year>-<mm>-<dd>` | `2026-08-08` |

(The two month-word shapes also take a two-digit year — `aug 8 26` — mapped 00-99 to 2000-2099.
See the TASK-054 addendum at the end of this entry, which supersedes the "No two-digit years"
bullet below.)

On a match the date is removed and **the remaining text goes through the pre-existing quantity/unit
parser unchanged** — the comma path and `NO_COMMA_RE` are not touched, so `Eggs, 12, pcs` and
`Coconut cream 200ml` behave exactly as before. On no match the text is left completely alone.

This is not an NLP layer and must not become one. The whole safety argument rests on requiring a
**month word (or a full ISO date) plus a four-digit year**, which is why every name in the regression
list survives: `7 Up`, `Heinz 57 Sauce`, `Formula 1 Protein`, `Vitamin B12`, `12 Grain Bread`,
`Omega 3 6 9`, `Vitamin 2000`, `Sauce 12 2026`. None of them ends in a month followed by a year, so
none of them can be mistaken for one. Loosening that requirement — accepting a bare trailing number,
say — would break them all at once.

### Why 8/8/2026 is refused rather than parsed

It is day-first in half the world and month-first in the other half. Guessing wrong moves an expiry
by up to eleven months, which is precisely the invented-freshness failure this entry exists to close;
a silent wrong date is worse than an unparsed one. So an all-numeric separated trailing date is
recognised **only in order to say it is ambiguous**, and the line is added with its text intact plus
a warning naming the two unambiguous ways to write it. `looksLikeAmbiguousDate()` exists for that
message and for nothing else — it never produces a date.

The same reasoning drives the invalid-date rule: `feb 31 2026` is not nudged to March 3, it simply
is not a date, and the text is left alone.

### Expiry precedence

One rule, strongest first, with a weaker source never overwriting a stronger one:

1. explicit `exp:YYYY-MM-DD` on the line
2. a recognised trailing date on the line
3. the shared Bulk Add expiry field
4. otherwise `purchaseDate` + `shelfLifeDays` (bought-date mode)

A recognised trailing date is **always stripped even when `exp:` also appears**, so a date the user
typed can never survive inside the item name; it is stripped for hygiene and used only per the order
above. Existing `exp:` behaviour, including beating the shared field, is unchanged.

### A pre-existing date bug fixed in passing, deliberately

`exp:2026-02-31` used to pass the old `!isNaN(new Date(...))` check and store `2026-02-31`, which the
D-066 renderer then displayed as **"Expires Mar 3"** — a date the user never typed. `new Date()` rolls
over silently rather than erroring, so shape validation is not date validation. `isRealCalendarDate()`
round-trips through `Date` and is now used by **both** bulk-add date paths.

This is adjacent to the reported defect rather than part of it, and was fixed anyway because it is
the same class of error in the same function, and because leaving one date path able to invent a day
while hardening the other would have been incoherent.

### Deliberately not done

- **No migration of existing records.** A pantry item already named `eggs 12 pcs aug 8 2026` keeps
  that name. Back-parsing stored data would apply a guess to records the user has since edited or
  merged, and a wrong guess writes a wrong expiry into food safety. New submissions only.
- **No slash-date support**, per the ambiguity argument above.
- ~~**No two-digit years.** `aug 8 26` is refused; a century guess is a guess.~~ **Superseded by the TASK-054 addendum below** — two-digit years are accepted in the month-word shapes, under a fixed 2000-2099 map rather than a guess.
- **No change to the quantity/unit parser.** The date is removed and the existing parser runs on
  what is left — one parser, not two.
- **No second expiry model.** Everything lands in `expiryDate` / `dateMode` and renders through the
  D-066 path; `pantryDaysLeft()`, `pantryExpiryInfo()` and `FRESHNESS_WARN_DAYS` are unmodified.

### Known ambiguity, accepted

A product whose name genuinely ends in a month and a year — `Special Edition May 5 2026` typed with
no quantity — is read as `Special Edition` plus an expiry. Adding a quantity or unit after it
(`Special Edition May 5 2026, 1, box`) moves the date out of trailing position and the name survives
whole. Judged an acceptable trade for reading the date people actually type; the alternative is
ignoring every trailing date, which is the defect.

Supersedes: nothing. Extends D-066's model to the second manual entry point; corrects no earlier
decision.

Regression-locked by `tests/bulk-add-date-truth.spec.js` (21 cases, the first parser coverage Bulk
Add has ever had); mutation-checked against unmodified `main`, where **14 of 21 fail** — the 7 that
pass are the backward-compatibility guards, which are supposed to hold on both sides.

Verify: app.js contains "function parseTrailingDate(text)"
Verify: app.js contains "function isRealCalendarDate(y, m, d)"
Verify: app.js contains "looksLikeAmbiguousDate"
Verify: app.js contains "perLineExpiry || naturalExpiry || bulkExpiry"

Addendum (TASK-054, 2026-08-25): **the trailing month-word shapes now accept a two-digit year as
well as a four-digit one**, expanded `00`-`99` to `2000`-`2099` and then believed only inside a
food-inventory plausibility window of `[currentYear - 1, currentYear + 10]`. The "No two-digit years"
bullet above is superseded by this addendum; everything else in this decision stands unchanged.

Dogfooding produced the same complaint one door further along. `Eggs 12 pcs Aug 8 26` — how a carton
is actually printed and how a person actually types it — reproduced this entry's original symptom
exactly:

```
input : Eggs 12 pcs Aug 8 26
stored: name="Eggs 12 pcs Aug 8 26", quantity=null, unit="", no expiry
shown : Best by Aug 28 · 3d left        (inferCategory → Protein → 3-day category shelf life)
```

and the comma spelling reproduced the quieter one — `Eggs, 12, pcs, Aug 8 26` parsed name, quantity
and unit correctly and dropped the date field on the floor with no warning. The only thing separating
these from the already-fixed four-digit forms was the width of the year. Requiring `2026` every time
is a tax the user pays for the parser's convenience, and the tax was being collected in the currency
this entry exists to protect: an invented freshness date on real food.

**Expansion is deterministic; belief is bounded.** The expansion has no sliding window: `26` is
`2026`, `12` is `2012`, `99` is `2099`, never `1926`. A sliding century rule (nn < current+N ⇒ 20nn,
else 19nn) would be exactly the guess this entry refuses to make. What *is* bounded is whether the
result is believed at all: a two-digit year is accepted only inside a **food-inventory plausibility
window** of `[currentYear - 1, currentYear + 10]`, inclusive (`SHORT_YEAR_BACK = 1`,
`SHORT_YEAR_AHEAD = 10`, read through `shortYearPlausible()`).

Review caught why the window is needed. Under the first version of this addendum, which believed the
full `00`-`99` range:

```
input : Juice May 5 12
stored: name="Juice", expiryDate=2012-05-05
```

Juice that expired fourteen years ago is not a thing anyone types into a pantry. `May 5 12` is far
better explained as part of a product name, or as a typo, than as a date — and D-066's whole premise
is that a confidently wrong expiry is worse than no expiry. Standing in 2026 the window therefore
reads:

| short year | verdict |
|---|---|
| `25` (currentYear - 1) | ✅ last year's stock can still be in the freezer |
| `26` (currentYear) | ✅ |
| `30` | ✅ |
| `36` (currentYear + 10) | ✅ tinned goods and long-life staples, with room to spare |
| `24`, `12`, `99`, `00` | ✗ rejected as a short year |

The window is **relative to the clock, not a hard-coded range**: in 2030 the identical string
`Aug 8 26` stops parsing and `Aug 8 40` starts. That is asserted from one input across two pinned
clocks rather than assumed.

**The window gates the two-digit SPELLING only. It is not an expiry-age restriction.** A typed
four-digit year is a statement, not a shorthand, so `May 5 2012` is still stored honestly as
`2012-05-05`, and `May 5 1999` and `May 5 2099` likewise. Four-digit years remain governed solely by
`isRealCalendarDate()`, exactly as before this addendum. Nothing anywhere refuses to store an old
expiry — the app has to be able to describe food that has already gone off.

### A rejected short year is actionable, never silent

This is the half that matters more than the bound itself. When the grammar matched and the calendar
agreed but the year is outside the window, the date text is **not** swallowed back into the item
name — that would be the original D-067 defect wearing a new hat. `parseTrailingDate()` gained a
third verdict for exactly this:

| return | meaning |
|---|---|
| `{ iso, rest }` | a date, removed from the text |
| `{ shortYear: 'nn' }` | a real date whose short year is not plausible — hold the line back |
| `null` | not a date; leave the text completely alone |

On `{ shortYear }` the line becomes a D-068 **attention** row: not added to the pantry, exact
original text preserved in the textarea, modal stays open, and the note names both the problem and
the fix — *year "12" is outside the expected food-expiry range. Use a four-digit year if you mean
2012.* Correcting it to `May 5 2012` then succeeds and stores 2012. This is the same treatment an
ambiguous slash date already gets, for the same reason: an actionable line is never committed,
because a line cannot both be kept for correction and already exist.

### The one thing that outranks it: an explicit `exp:`

A short-year rejection is only actionable when the line offers **no other deliberate expiry**. A
valid `exp:YYYY-MM-DD` is the strongest and least ambiguous signal the format has, and this entry
already puts it at the top of the precedence ladder; a plausibility check on a *different* part of
the line must not quietly demote it. `exp:` is the documented escape hatch from parser ambiguity, and
an escape hatch that closes under the one condition you need it for is not an escape hatch.

So the rejection is raised only when `perLineExpiry` is empty:

| line | verdict |
|---|---|
| `Juice May 5 12` | **attention** — not added, exact text kept, asks for a four-digit year |
| `Juice May 5 12 exp:2026-08-08` | **added** — name stays `Juice May 5 12`, expiry `2026-08-08`, `dateMode: 'expiry'` |
| `Eggs 12 pcs Aug 8 26 exp:2026-09-01` | **added** — plausible date IS stripped, `exp:` still wins: `Eggs`, expiry `2026-09-01` |

Note what the middle row does *not* do: `May 5 12` is **not** stripped out of the name. It was never
accepted as a date, so removing it would be deleting text on the strength of a reading the parser
just refused. The record says exactly what the user typed plus the expiry they explicitly gave, and
nothing is invented in either field. The third row is unchanged from before this addendum — a
*recognised* date is still always stripped, and `exp:` still outranks it.

**Authority stops at `exp:`.** Neither the shared Bulk Add expiry field nor bought-date + shelf-life
inference rescues an implausible short-year line, and that asymmetry is the point. `exp:` is a date
the user typed *for this line*; the shared field and the shelf-life table are defaults that know
nothing about it. Letting either through would stamp a date unrelated to the one the user actually
wrote — invented freshness by a quieter door, and the exact class of failure D-066 and D-067 exist
to close. An **invalid** `exp:` rescues nothing either: it is rejected on its own terms first, and
the line stays actionable with the expiry error named, since that is the thing to fix.

Left deliberately unchanged: an ambiguous **slash** date is still held back even when the line
carries a valid `exp:`. That case differs in kind — `8/8/26` cannot be read at all, day-first and
month-first being equally defensible, whereas `May 5 12` is perfectly readable and merely
implausible. Extending the escape hatch there is a separate judgement call and was not made here.

**Order of judgement is deliberate.** Calendar validity is decided first: a day the calendar does not
have is not a date *at all*, whatever its year, so `Feb 31 12` keeps this entry's original
leave-the-text-alone behaviour rather than becoming an actionable short-year line. Only an
otherwise-valid date can be rejected for its year.

**What keeps product names intact was never the year's width — it is the complete grammar.**
Recognition still requires a month WORD *and* a day *and* a year, all in trailing position. That is
what the original regression list was really testing, and every name in it still survives untouched:
`7 Up`, `Heinz 57 Sauce`, `Formula 1 Protein`, `Vitamin B12`, `12 Grain Bread`, `Omega 3 6 9`,
`Vitamin 2000`, `Sauce 12 2026`, `Blend 2026`. The adversarial two-digit cases this addendum adds
survive for the same structural reason, not by luck:

| input | why it is not a date |
|---|---|
| `Formula 26` | no month word |
| `Protein 8 26` | two numbers, still no month word |
| `Sauce Aug 26` | month word, but only one number where the grammar needs day *and* year |
| `Vitamin May 26` | same, with the month word that is also an ordinary English word |
| `Eggs 8 26` | no month word |

**A two-digit number is never a year on its own** — only as the last token of a complete trailing
date, and only then if the window believes it. The expansion lives in one three-line helper,
`expandYear()`, and the bound in one more, `shortYearPlausible()`; both are called only from inside
`parseTrailingDate()`'s own `trailingDateVerdict()`, so nothing else in the app's text handling can
start reading years into numbers.

Everything else about this decision is deliberately untouched:

- **Numeric slash dates remain refused at every year width.** `8/8/26`, `08/08/26`, `8/8/2026` and
  `08/08/2026` all still go through `looksLikeAmbiguousDate()` to the D-068 attention flow with the
  original line preserved verbatim. Day-first-vs-month-first is not made less ambiguous by a shorter
  year, and a two-digit year would arguably make it worse. Supporting them was never a near-miss
  worth revisiting — it is a permanent refusal.
- **Calendar validation is unchanged and applies before nothing.** The year is expanded *first*, then
  `isRealCalendarDate()` round-trips it, so `Feb 31 26`, `31 Feb 26` and `Feb 29 26` (2026 is not a
  leap year) are rejected exactly as their four-digit twins are, and `Feb 29 28` parses exactly as
  `feb 29 2028` does. Nothing rolls over into March. The `exp:2026-02-31` fix recorded above is
  untouched.
- **Expiry precedence is unchanged**: `exp:` → recognised trailing date → shared field → bought-date
  + shelf life. A two-digit trailing date is stripped even when `exp:` also appears, same as a
  four-digit one — and, per the section above, a valid `exp:` also outranks a short-year rejection,
  which is what keeps that ladder intact rather than putting a new rung above its top.
- **The ISO shape keeps its four-digit year.** `2026-08-08` is the app's own storage format; a
  two-digit ISO year would be a new format rather than a spelling people already use.
- **D-068 and D-069 are untouched.** A two-digit-dated line is a resolved line (it leaves the
  textarea); a two-digit slash date is still actionable and keeps its exact original text. The
  parser's only job is turning text into the canonical `expiryDate` the merge path already reads, so
  `Eggs 12 pcs Aug 8 26` and `Eggs 12 pcs Aug 8 2026` produce byte-identical records and identical
  merge verdicts — proven by paired assertions in `tests/inventory-quantity-truth.spec.js` rather
  than asserted here.

Known ambiguity, widened slightly and accepted: a product name genuinely ending in a month, a day and
a two-digit number — `Trail Mix May 5 26` — is now read as `Trail Mix` plus an expiry. This is the
same trade already accepted above for the four-digit case, and the same escape applies: adding a
quantity or unit after the name moves the date out of trailing position.

Regression-locked by the extended `tests/bulk-add-date-truth.spec.js` (two-digit parsing, the
plausibility window at both bounds and one step past each, the window moving with the clock,
rejection UX, correction-to-four-digit, calendar rejection, slash refusal at both widths, precedence,
adversarial two-digit names, persistence, mobile, console-clean), plus paired D-068 and D-069 cases
in `tests/bulk-add-partial-retry.spec.js` and `tests/inventory-quantity-truth.spec.js`. Because the
expansion is now clock-relative, every case asserting a literal expanded year pins the clock with
`page.clock.setFixedTime()` (2026 for the era the literals are written in, 2030 to prove the window
moves) rather than inheriting whatever year the suite happens to run in; one case derives the bounds
from the app's own clock so it states the rule and cannot rot.

Mutation-checked nine ways, each caught: restoring the four-digit-only year requirement
(`(\d{4}|\d{2})` → `(\d{4})`) fails 12; removing the window (`shortYearPlausible` → `true`) fails 3;
moving either bound by one in either direction (`SHORT_YEAR_BACK` 1→0 or 1→2, `SHORT_YEAR_AHEAD`
10→9 or 10→11) fails 3 each; burying a rejected short year back in the item name
(`{ shortYear }` → `null`) fails 7; removing the `exp:` rescue (`if (!perLineExpiry)` → `if (true)`)
fails 4; extending the rescue to the shared expiry field fails 1; and stripping the implausible date
out of a rescued line's name fails 4. Every pre-existing case passes under all nine.

Landed as an operator-approved D-032 `done` merge: `--no-ff` at `7ce77cc` (parents `6692e2a` +
`f2aaca8`), the four reviewed commits unchanged, with the production-smoke follow-up at `88d6357`
written only after Pages had actually served `7ce77cc`. Final main `88d6357`; served `app.js`,
`index.html` and `style.css` verified SHA-256-identical to it. Recorded as TASK-054 — an extension
of this entry, not a new decision, because the expiry model, the precedence ladder, the refusal to
guess slash dates and the calendar validation are all the ones written above.

Verify: app.js contains "function expandYear(raw)"
Verify: app.js contains "function shortYearPlausible(y)"
Verify: app.js contains "return { shortYear: yearRaw }"

## D-068 — Bulk Add finishes what it can and keeps only what you can fix

Dogfooding find, 2026-08-25. Control flow and feedback inside `confirmBulkAdd()`. The D-067
parser is untouched; this decision begins after each line has been classified.

### The retry loop was unusable

Bulk Add already persisted valid lines and then held the modal open when any line warned — but it
left the textarea **completely untouched**. Pressing Add Items again resubmitted the lines that had
already succeeded, which then reported "already in pantry — skipped". Nothing told the user which
items had landed and which still needed fixing, and the only warning they could see was about items
that were already safely in the kitchen.

### The finding that forced a behaviour change, not just a UX one

Characterising all eight cases through the real modal turned up something the brief's model did not
allow for: **two warning paths warned and then added the item anyway.** Neither `return`ed.

```
"Milk 2 L 8/8/2026"            -> warned, AND added as name="Milk 2 L 8/8/2026",
                                  quantity null, with the shared expiry substituted
"Eggs, 12, pcs exp:2026-02-31" -> warned, AND added as "Eggs", with the shared expiry
                                  standing in for the date the user actually typed
```

Both are "actionable" — the user is supposed to correct the line and resubmit. But the record
already existed, so correcting and resubmitting produced either a junk record plus a clean second
copy (Milk, different names, duplicate guard never fires) or a confusing "already in pantry" bounce
(Eggs). **A line cannot both be kept for correction and already be committed.**

So an actionable warning now holds the line back entirely. This is the one change here beyond
control flow, it is deliberate, and it is what makes the retry pass sound. The parser's verdicts are
unchanged: the invalid date is still rejected and the ambiguous one is still never guessed.

### Decision

**Three states, decided by the code rather than by reading warning text.** One result per submitted
line, in submission order:

| status | meaning | textarea |
|---|---|---|
| `added` | a pantry record was created | drops out — finished |
| `skipped` | deliberately not added, and **not fixable by editing the line** (already in pantry) | drops out — finished |
| `attention` | not added, and the user can fix it | **stays**, original text, original order |

`skipped` exists as its own state precisely so a duplicate does not sit in the textarea generating
the same message forever. It is still reported — "1 already in pantry" in the summary and its own
note — just not offered back for a retry that cannot change anything.

Classification is by explicit `status`, never by matching message wording, so rephrasing a warning
can never silently move a line between "finished" and "keep".

### Partial success stays tolerant, not transactional

Valid lines are still persisted even when a sibling line needs work. That was the pre-existing
behaviour, it is the right one for a bulk paste, and it is the entire reason the textarea must be
pruned: the alternative is asking the user to remember which of their own lines already went in.

### Feedback

One line, built from the three counts, joined with `·`:

```
4 items added.
3 items added · 1 line needs attention.
2 items added · 1 already in pantry · 1 line needs attention.
3 already in pantry.
```

It goes to the existing toast when the modal closes, and inline above the per-line notes when the
modal stays open — a toast behind an open modal is the wrong surface for something the user has to
act on. No results screen, no second modal, no extra confirmation step.

Per-line notes dropped their `Line N:` prefix. Once the textarea is pruned, "Line 2" refers to text
that is no longer on screen; quoting the offending line instead stays true.

### What deliberately did not change

- Shared **Storage** and **Expiry** are left alone across a partial submit — the user almost
  certainly still wants them for the remaining line. The existing `openBulkAddModal()` reset remains
  the only thing that clears the form.
- All-valid still closes the modal and toasts, exactly as before.
- All-duplicate now **closes** rather than holding the user in a retry that cannot progress.
- The duplicate policy itself, quantity merging, storage inference, expiry precedence,
  `pantryDaysLeft()`, `pantryExpiryInfo()`, Kitchen Truth, grocery → pantry, tombstones,
  `saveData()`, Firestore merge, Food Attention and recommendations are all untouched. No new
  top-level `AppState` key — `results` is a local array.

### Tests changed rather than added, and why

Two assertions shipped under D-067 encoded the old warn-and-add-anyway behaviour
(`bulk-add-date-truth.spec.js` cases 9 and 9b). They are updated here, with the reason recorded
inline in the spec, because the behaviour they described is the behaviour this entry deliberately
changes. Their parser-level halves — the date is rejected, the ambiguous one is never guessed — are
asserted exactly as before.

`tests/production-smoke-bulk-add-dates.spec.js` still asserts the deployed behaviour and is
**knowingly left stale**: it measures what is live, and updating it before this deploys would make
the prod gate red for a reason that is not a defect. It must be updated in the same landing sequence
as the merge, the way TASK-050 and TASK-051 added their prod smokes after Pages finished.

### Known limitation, accepted

A line that produces no result at all cannot exist — every path now pushes exactly one result — but
a line whose *name* is junk for reasons the parser cannot see (a typo, say) is classified `added`
and drops out of the textarea. That is correct: it is in inventory and the Inventory card is where
it gets edited. Bulk Add is an input surface, not an editor.

Supersedes: nothing. Adjusts two behaviours introduced by D-067, recorded above.

Regression-locked by `tests/bulk-add-partial-retry.spec.js` (18 cases). Mutation-checked by
restoring the old "every submitted line stays" behaviour, which fails 7 of 18 including the central
retry case.

Verify: app.js contains "status: 'attention'"
Verify: app.js contains "function buildBulkAddSummary"
Verify: app.js contains "attentionRows.map"
Verify: style.css contains ".bulk-add-summary"

## D-069 — A purchase tops up stock when the sum is honest, and otherwise gets its own record

Dogfooding find, 2026-08-25. Two complaints that turn out to be the same idea from opposite
sides: quantity truth was being traded away for convenience.

### A. "Changing the quantity doesn't take effect"

Characterisation first, because the report named a symptom, not a cause. The pantry card's own
editor was driven through every gesture and record shape available — typed value then Tab, then
Enter, then a row tap, then a tab switch; touch and keyboard; float / `buy_` / `ib_` / `staple_`
ids; string, null and zero quantities; duplicate names; a twenty-item list scrolled to the middle;
390px and 1280px; and against the **deployed** site as well as this checkout. `updatePantryQty()`
persisted correctly every time, re-rendered the collapsed card immediately and survived reload.
It is not the bug.

The writer that actually lost data was `confirmAddIngredientToPantry()` — the Price Book's
"Add to pantry" button. It did this:

```
AppState.pantry = AppState.pantry.filter(p => p.name.toLowerCase() !== name.toLowerCase());
AppState.pantry.push({ id: Date.now() + Math.random(), name, quantity, unit, ... });
```

Setting a quantity **deleted every same-name record and rebuilt one from scratch**. On a record
reading "Eggs 6 pcs · Expires Aug 28" the result was a new id, no `expiryDate`, no `dateMode`,
no `staple`, no `stockLevel`, `purchaseDate` reset to today and `shelfLifeDays` recomputed from a
blank category (20 → 3). The printed expiry disappeared, freshness restarted, and with two
same-name rows both were destroyed. It now edits the record in place and `stampUpdated()`s it;
only the no-existing-record branch still creates one.

Decision: **a quantity edit changes the quantity.** No pantry writer may rebuild a record to
change one field.

### B. "Eggs already in pantry — skipped"

Buying twelve more eggs and bulk-adding them reported `"Eggs" already in pantry — skipped`, so
the twelve eggs were not in inventory in any form. The purchase was simply dropped.

Grocery check-off had already solved this in D-057, and its boundary is right: merge unless the
merge would lie. Bulk Add reuses that boundary instead of inventing a second policy.

`canMergePurchase(existing)` judges the existing record alone — it refuses a printed-expiry
record (that date belongs to one pack) and an already-expired one (merging would revive old
food). `canMergePurchaseInto(existing, purchase)` adds the three facts only the **incoming**
purchase knows, each of which would make a merge lie:

| The purchase carries | Why it blocks a merge |
|---|---|
| its own printed expiry | one record cannot hold two expiry dates, and picking either one is false |
| a different unit | this app cannot convert pantry quantities (see below) |
| an explicit different storage | a "put these in the freezer" bulk add must not relocate fridge stock |

`findMergeableStock()` then picks the copy a purchase can honestly join rather than whichever
sorts first, so a printed-expiry Eggs row sitting in front no longer pushes every future purchase
into yet another record. `applyPurchaseToStock()` folds the purchase in **in place** and
deliberately leaves `purchaseDate` alone, so the oldest portion still governs freshness — D-057's
rule, unchanged.

Bulk Add's duplicate branch is now three-way:

| The line | Outcome | Why |
|---|---|---|
| safely mergeable, **both** quantities known | top up existing stock → `merged` | the sum is honest |
| no quantity on the line | `skipped`, record untouched | nothing to add, and folding "unknown" into a known 6 would replace a real number with `null` |
| a real quantity that cannot fold in honestly | its **own** record → `added` | two honest rows beat one averaged row, and beat losing the purchase |

That third row is why Scenario C works: "Eggs 6 pcs · Expires Aug 28" plus a bulk line
"Eggs 12 pcs Sep 10 2026" stays two records with their own dates. It never becomes 18 pieces
under either date.

### Units are added, never converted

`unitsMergeable()` accepts the same unit, or a blank on either side. It does **not** convert.
This app has no canonical unit-conversion helper for pantry quantities: `unitConvertFactor()`
belongs to the price path and `getUnitConversion()` silently returns `1` for anything it does not
recognise. Guessing is exactly the failure mode this decision exists to stop, so `500 g + 1 kg`
stays two records rather than becoming `501`.

That gate also closes the same latent lie in grocery check-off, which previously added raw numbers
across units. This is the one behaviour change outside Bulk Add, and it is a bug fix.

### Reporting

`buildBulkAddSummary()` gains a `merged` count, reported as its own outcome — "1 stock item
updated", never folded into "added" and never called a skip. Calling a successful stock increment
"already in pantry — skipped" is what made the purchase look lost. A merged line is **resolved**,
so it drops out of the D-068 retry textarea exactly like an added one; only `attention` lines stay.

### Deliberately not done

- **No lot / FIFO architecture.** Separate records already hold two expiry dates truthfully. No
  `AppState` collection was added and the Firestore payload keys are unchanged.
- **No unit-conversion table.** See above.
- **`updateBrowserItemQty()` left as is.** It edits in place already; its only divergences from
  `updatePantryQty()` are that it treats an explicit `0` as unknown and matches names without
  trimming. Neither loses data, and neither is what was reported.
- **`toggleIngredientFromBrowser()` left as is.** It is a presence toggle, not an add — removing
  on second tap is its documented behaviour, not a duplicate policy.
- **No red-zone change.** Tombstones, `cloudReady`, `saveData()` semantics, the Firestore
  transaction/merge, auth and the service worker are all untouched.

### Known tradeoff

An existing record whose own quantity is untracked (what `confirmKitchenSetup()` and
`toggleIngredientFromBrowser()` create) cannot be topped up, so bulk-adding "Eggs 12 pcs" over it
produces a second row rather than one. That is deliberate: writing `12` would claim a total that
excludes the untracked stock, and writing `null` would throw away the one number in the
transaction. Two rows is the honest answer and the twelve eggs are visible, which is the whole
point. It does mean a kitchen seeded from the setup modal can accumulate paired rows.
`stockPurchasedGroceryItem()` keeps D-057's merge-to-unknown for the same case, because there the
*grocery row* is what lacks a number and there is nothing to preserve.

Verify: app.js contains "function canMergePurchaseInto"
Verify: app.js contains "function findMergeableStock"
Verify: app.js contains "function applyPurchaseToStock"
Verify: app.js contains "function unitsMergeable"
Verify: app.js contains "status: 'merged'"
Verify: app.js contains "stock item"

---

## D-070 — The Flavor Library is a real top-level collection, because the alternatives were worse

**Task:** Prep Leverage Wave 1 — Flavor Library (branch `wave-flavor-library`)

### Context

The app answers "which full recipe should we cook?". It does not answer "we already have cooked
chicken — how do we make it taste different tonight?". Expressing that today means creating a
separate Chicken Teriyaki, Chicken Soy-Calamansi and Chicken Spicy Mayo recipe, which is three
recipes for one protein and two tablespoons of sauce.

The app already *gives* this advice as prose. Three of the fourteen seeded Cooking Hacks say it
outright — #7 "a different sauce each time", #9 "Oven Chicken, Three Sauces", #13 "Make Sauces
Separately: the same batch becomes a different meal each day". There was simply no structure
behind the advice.

### Decision

A flavor is a new top-level synced collection, `AppState.flavors`, holding a small structured
object: `id, name, ingredients, instructions, activeTime, preparationStyle, worksWith, tags,
updatedAt`.

Three representations were characterised before coding. Two were rejected:

- **Flavors as recipes** (`kind: 'flavor'`) — zero registry changes, but it puts a permanent filter
  obligation on every consumer of `AppState.recipes`: What Should We Eat, cook suggestions, the
  planner, the recipe grid and quick filters, grocery generation, nutrition totals, cook history,
  the starter pack, `patchMissingNutrition()`. Dozens of call sites, and every one missed is a
  visible bug — spicy mayo offered as tonight's dinner, or mayonnaise on the grocery list. This
  trades 17 deliberate edits in one well-understood subsystem for an unbounded tax across the app.
  It is **higher** risk than the schema change it avoids, not lower.
- **Flavors inside `customHacks`** — also zero registry changes, and genuinely viable: `customHacks`
  is already a `TOMBSTONE_KEY`, already synced, already has CRUD, and only about six consumers would
  need a `kind` filter. Rejected because the sync layer stops noticing while the model starts lying.
  A hack is five prose fields; a flavor carries ingredients, instructions, a time, a preparation
  style and a compatibility list. The collection would hold two unrelated shapes forever, and a
  future Meal Lego would read flavors out of a collection named for something else.

The new collection was taken with explicit owner approval, and lands as `approved` (held) under
D-032 — never `done`, never auto-merged.

### Why the fields are these fields, and no others

`prepared`, `portionsRemaining`, `batchSize`, freezer quantity, expiry, thaw state and nutrition are
all deliberately absent. Every one of them turns the library into a daily logging job, and the
feature's whole value is that it is knowledge you read, not stock you maintain. Whether
prepared-flavor inventory deserves to exist is a question dogfooding answers, not one the schema
should pre-empt. All of them remain additive later, exactly as D-055 and D-056 were.

`preparationStyle` is a **label**, not a state: `freezer-friendly` says a flavor freezes well, never
that any is currently frozen. `activeTime` follows D-055's rule — blank means `null` ("not stated"),
never `0`, so a flavor nobody filled in does not claim to be instant. `normalizeFlavor()` never
invents `updatedAt`; stamping one there would let a normalize pass hand a flavor a fresh timestamp
that beats its own tombstone under `applyTombstones()`' LWW rule and resurrect it on every device.

### Every flavor id is string-prefixed `flv-`

`AppState.deletions` is a single **flat** `id -> deletedAt` map shared by every key in
`TOMBSTONE_KEYS`. A bare numeric flavor id would be matched by a tombstone written for a recipe, a
hack or a pantry item that happened to share the number. The prefix removes flavors from that shared
numeric space entirely. See D-071 for the underlying defect, which this wave does not fix.

Inbound data missing the prefix is **re-prefixed** rather than dropped: an unprefixed id is exactly
the hazard, and no legitimate tombstone can refer to an id that was never a valid flavor id. The
rewrite is idempotent, so normalizing twice can never rewrite a live id and orphan its tombstone.

### Persistence — all 17 sites, no partial implementation

`AppState` default, `saveToLocalStorage()`, `loadFromLocalStorage()`, `snapshotData()`,
`restoreBackup()`, `exportData()`, `importData()` (x4: `KNOWN`, tombstone-clear, union, re-stamp),
`TOMBSTONE_KEYS`, `buildFirestorePayload()`, `mergeCloudConflict()`, `loadFromFirestore()`,
`loadUserData()` (x2: `UKEYS` union, post-merge normalize), `setupRealtimeListeners()`.

`clearLocalStorage()` and `collectSyncedIds()` needed **no** edit: both iterate `TOMBSTONE_KEYS`, so
adding the key enrols flavors in Clear All Data and in local-deletion detection automatically.
`deleteFlavor()` writes no tombstone by hand for the same reason — `recordLocalDeletions()` diffs the
curated lists against the per-session baseline at save time, which is the one deletion concept the
whole app shares.

No existing persistence semantics changed. The export version moved `1.1` to `1.2`; import accepts
both, because a `1.1` file simply has no `flavors` key.

### Starter flavors use the D-063 opt-in pattern, never first-run auto-seeding

Ten flavors, offered by a prompt, added on tap. An id already present is a permanent skip (the user
may have edited it); an id in `AppState.deletions` is a permanent skip (deleting it was a decision).
Auto-seeding on load would give every flavor back to an account that deliberately deleted them all.
The pack is derived from `defaultFlavors` rather than a hand-listed id array — unlike
`STARTER_PACK_IDS` — because `defaultFlavors` *is* the pack, so a future addition should become
offerable through the same opt-in prompt.

### Ready Food "Try with" was cut to Wave 2

The bridge needs to know what protein a cooked batch is, and `cookedMeals` has no protein field.
Batches created by `_doMarkCooked()` carry a `recipeId` and could be resolved through the source
recipe's `baseIngredients`. Batches created by the manual add-cooked-meal path carry
`recipeId: null` and nothing but a free-text name — and those are the common case for exactly the
food this feature is about (takeout, leftovers). Matching those means guessing protein from an
arbitrary string. That is a separate subsystem with its own vocabulary bridge and its own tests, and
guessing would produce confident wrong answers, so it is deferred rather than half-built.

**Prerequisite for Wave 2:** a protein classifier for `cookedMeals` — either a real field captured at
cook/add time, or a resolver over `recipeId` to `baseIngredients` to a `FLAVOR_PROTEINS` slug, with
an explicit "unknown" result rather than a fallback guess.

Verify: app.js contains "var FLAVOR_ID_PREFIX = 'flv-'"
Verify: app.js contains "function normalizeFlavor("
Verify: app.js contains "function flavorStarterCandidates"
Verify: app.js contains "const defaultFlavors"
Verify: app.js contains "'customHacks', 'flavors', 'preparedFlavors', 'cookedMeals'"
Verify: tests/flavor-library.spec.js contains "MUTATION: removing flavors from TOMBSTONE_KEYS"

### Landing addendum — 2026-08-26

Reviewed independently at `wave-flavor-library` @ `54099ce` and landed by no-ff merge to
`main` @ `b219e20`, then pushed to `origin/main`. The review did not change the feature scope.

Landing evidence: pre-merge local verification passed (`tests/flavor-library.spec.js` 47/47,
local suite 382/382, full `npm test` 382/382, suite-classification 6/6, decision verification
passed). The first push-triggered CI run was recorded as-is and failed in the local branch gate
after 381 passed tests, with one timeout in `tests/inventory-quantity-truth.spec.js` at
`waitForRestored()`; therefore no `workflow_dispatch` verification was run. GitHub Pages deployed
the pushed SHA successfully, and served `index.html`, `app.js`, and `style.css` match landed `main`
after line-ending normalization.

D-071 remains open. Ready Food → "Try with", Meal Lego, and free-text protein inference remain
deferred.

---

## D-071 — `AppState.deletions` is now collection-keyed (was a flat cross-collection id map)

**Status:** **CLOSED — LANDED and verified in production, 2026-08-26** (TASK-057). Originally
recorded as an open red-zone bug during Prep Leverage Wave 1 characterization, where it was
**deliberately not fixed** because it is unrelated to flavors and is its own red-zone change.
Landed on `main` at merge `bd89d5d` (reviewed commits `1f443ac` + `f73ce3c`), owner-authorized
under D-032 after the authorization record in `6e28903`. The resolution is at the end of this
entry; the defect write-up below is kept verbatim as the historical record of what was wrong.

### The defect

`AppState.deletions` is one flat `id -> deletedAt` map. `applyTombstones()` walks **all** of
`TOMBSTONE_KEYS` — `recipes`, `pantry`, `customIngredients`, `customHacks`, `flavors`,
`cookedMeals`, `userIngredients` — against that single map. A tombstone is therefore matched by id
alone, with no idea which collection the id belonged to.

Any two collections that share an id space can destroy each other's records. The seeded data already
does: **recipe ids 1-40 and default cooking-hack ids 1-14 overlap completely on 1-14.**

### Reproduction (verified on `main @ c6ccc1e`, before this wave)

    AppState.recipes     = [{ id: 5, name: 'Recipe Five',  updatedAt: '2026-01-01...' }];
    AppState.customHacks = [{ id: 5, title: 'Hack Five',   updatedAt: '2026-01-01...' }];
    AppState.pantry      = [{ id: 5, name: 'Pantry Five',  updatedAt: '2026-01-01...' }];
    AppState.deletions   = { '5': '2026-06-01...' };   // only the RECIPE was deleted
    applyTombstones();
    // recipes: []   expected
    // hacks:   []   COLLATERAL
    // pantry:  []   COLLATERAL

`loadFromFirestore()` backfills `updatedAt` on untimestamped items with the document's save time,
and a tombstone written after that save is newer — so LWW does not save the bystanders.

### Why it is not fixed here

The fix is to namespace `deletions` by collection (`{ recipes: {...}, pantry: {...} }`) plus a
migration that reads the legacy flat map. That changes the tombstone wire format, the merge, the
sign-in union, the import tombstone-clear and the realtime apply — a red-zone sync migration with a
blast radius of its own, and nothing to do with the Flavor Library. Bundling it would have made a
feature wave unreviewable.

### What Wave 1 did instead

Kept flavors out of the shared numeric space entirely via the `flv-` id prefix (D-070). That
protects the new collection; it does **not** protect recipes, hacks, pantry, custom ingredients,
cooked meals or user ingredients from each other. `tests/flavor-library.spec.js` asserts the
collateral damage among those collections as current, known behaviour, so this record and the code
cannot silently drift apart.

### Follow-up scope when it is picked up

- Namespace `AppState.deletions` per collection, with a read-migration for the flat legacy map.
- Update `applyTombstones()`, `collectSyncedIds()`, `recordLocalDeletions()`, `mergeDeletions()`,
  `purgeOldTombstones()`, the `importData()` tombstone-clear, and `clearLocalStorage()`.
- Red zone, so `approved` (held) under D-032. Never chained (Hard Rule 10).

---

## The resolution (TASK-057, landed 2026-08-26)

### The shape change

OLD — one flat map consulted against every collection:

    deletions = {
      [rawId]: timestamp
    }

NEW — one namespace per tombstoned collection:

    deletions = {
      recipes:           {...},
      pantry:            {...},
      customIngredients: {...},
      customHacks:       {...},
      flavors:           {...},
      cookedMeals:       {...},
      userIngredients:   {...}
    }

The invariant this buys: **a tombstone may affect records only inside the collection that created
it.** Deleting recipe `5` no longer touches hack `5`, pantry item `5`, custom ingredient `5`,
cooked meal `5` or user ingredient `5`.

Access is centralized so a raw-id write cannot easily reappear: `normalizeDeletions()`,
`ensureDeletions()`, `deletionBucket()`, `writeTombstone()`, `readTombstone()`, `clearTombstone()`
and `tombstoneCount()`. Every writer routes through them; every persistence path normalizes.

### The legacy migration rule — knowingly lossy, deliberately so

A legacy flat key carries no collection identity, and nothing persisted can recover it
(`_idBaseline` is in-memory only). A fully lossless automatic migration is impossible, so:

- **Collection-exclusive prefixes migrate** to their collection: `flv-` to `flavors`, `cm_` to
  `cookedMeals`, `ui_` to `userIngredients`, `buy_` / `ib_` / `staple_` to `pantry`. Each prefix
  was re-proven exclusive by inspecting every id-minting site in `app.js`, not by pattern-matching
  the name.
- **Ambiguous flat keys are DROPPED** — bare numerics, timestamps, imported ids. Counted, and
  `console.warn`ed once at migration time so the loss is observable rather than silent.
- **No `_legacy` bucket.** Quarantining them would add a persisted shape every round-trip path
  must then carry, for no behavioural gain.
- **No global fallback.** An ambiguous tombstone is never applied across every collection — that
  is precisely the defect this record exists to end.

**The accepted tradeoff, stated plainly: some historical ambiguous deletes may resurrect from
stale remote copies.** A device still holding such a record can sync it back once its tombstone is
dropped. That is preferable to continuing deterministic cross-collection data loss — a resurrected
item is visible and user-correctable; the silent destruction of five unrelated records is neither.

### `MASS_DELETE_GUARD` stays AGGREGATE — the repair that review forced

The first implementation candidate (`1f443ac`) namespaced the tombstone map and, in doing so, also
split the mass-delete guard **per collection**. That reopened the phantom-mass-delete class the
guard exists to stop: in a transient-empty startup/sync race the large collections correctly
suppressed, while every collection holding `<= MASS_DELETE_GUARD` records fell through and was
tombstoned for real. Measured against `98cf393` on an otherwise identical fixture, the pre-repair
candidate wrote phantom tombstones for all three flavors, both cooked meals and the user
ingredient; base wrote none.

`f73ce3c` restores aggregate semantics: `recordLocalDeletions()` computes vanished ids per
collection, sums them into `totalVanished`, and compares that **single total** against
`MASS_DELETE_GUARD` before writing anything. On a trip it warns and returns with `_idBaseline`
wholly unchanged, exactly as the flat implementation did. The constant is still `5`.

One deliberate nuance: the aggregate is a **sum of per-collection counts**, so an id vanishing from
two collections counts twice where the old flat map counted one distinct id. That is *stricter*
than base — it suppresses marginally more, never less, which is the correct direction for a
data-loss guard.

Explicit writers are unaffected by the guard, by design — `clearLocalStorage()`,
`deleteSelectedPantryItems()`, `clearExpiredPantryItems()`, `unstockPurchasedGroceryItem()`,
`deductIngredientsForRecipe()`, `removeAttentionItem()` and `removeAllExpired()` all still
tombstone every id they remove, including well past 5.

### Residual limitation, carried forward and NOT fixed here

> **More than `MASS_DELETE_GUARD` genuine vanish-diff deletions can still be suppressed
> indefinitely.** A user deleting six or more items in one save window gets no tombstones, and
> because `_idBaseline` is deliberately left unchanged, every subsequent save re-trips the guard on
> the same set. Those deletes can therefore be resurrected from a remote copy.

This predates D-071 and is unchanged by it — the guard and its threshold were never in scope. It is
recorded here because D-071 is the moment the behaviour was re-derived and confirmed, not because
this work introduced it. Worth a future decision on its own terms.

### What was NOT changed

`snapshotData()` still captures deletions and `restoreBackup()` still does not restore them;
`exportData()` still omits them while `importData()` clears tombstones for imported records — now
only within the imported record's own collection. Both asymmetries were investigated and
deliberately left alone: correcting either would expand product behaviour beyond deletion identity.
`cloudReady`, `saveData()` semantics, the Firestore read-before-write guard, auth and `sw.js` are
untouched.

### Verification

Deterministic local suite 404/404 on merged `main`. Namespace isolation and the aggregate guard
were both negative-proofed by mutating **production** code, not by test simulation: collapsing
`applyTombstones()` to a flat map turns 11 tests red; reverting the guard to per-collection turns 3
red with the exact phantom signature. Verified live against the deployed build after landing —
cross-collection isolation in both directions, flavor isolation, prefix normalization, ambiguous
drop, the aggregate transient-empty guard, explicit >5 cook depletion and bulk expired cleanup, and
LWW.

Verify: app.js contains "var TOMBSTONE_KEYS ="
Verify: tests/flavor-library.spec.js contains "prefixed flavor ids survive a numeric tombstone"
Verify: app.js contains "totalVanished > MASS_DELETE_GUARD"
Verify: app.js contains "function legacyDeletionCollectionForId"
Verify: tests/tombstone-namespace.spec.js contains "MUTATION: bypassing the aggregate MASS_DELETE_GUARD writes phantom small-collection tombstones"

## D-072 — A cooked batch's protein identity is user-correctable, and clearing it DELETES the field

**Status:** **CLOSED — LANDED and verified in production, 2026-08-27.** Landed on `main` at merge
`9021a90` (reviewed commit `c742f17`), owner-authorized under D-032 after the authorization record in
`928943b`. Extends the identity contract shipped at `8711a9c`.

### Context

`8711a9c` gave a cooked batch a truthful protein identity with a fixed precedence — explicit
`cookedMeal.proteinType`, then deterministic recipe-derived identity, then `unknown` — and one hard
rule: **the meal's `name` is never read.** It shipped the selector on the manual-add form only.

That left three states unreachable. A batch saved as Unknown could never become Chicken. A mis-tap on
the add form could not be corrected. And a recipe-backed batch could not be frozen against a later
recipe edit, because derived identity is read live and never copied onto the record — editing a recipe
retroactively changes what last week's leftovers report. In all three cases the only remedy was delete
and recreate, which loses the `id`, the `cookedDate` and the portion counts.

### Decision

**1. Correction is an in-place edit of the existing record, on the card.** `setCookedProteinType(id,
value)` mutates `cookedMeal.proteinType` and nothing else, then `stampUpdated()` → `saveData()` →
`renderCookedMeals()` — the same path `setCookedStorage()` and `updateCookedDate()` already use. The
control is a compact `<select>` in the cooked card's meta row beside the date input and the storage
toggle. No modal, no new screen, no new AppState key.

Rejected: a dedicated edit modal. Protein correction is occasional setup, not a per-meal decision;
giving it a modal would imply it deserves one and invite the recurring-classification-chore UX this
feature exists to avoid. The control is **never prompted for** and Unknown stays an acceptable
resting state.

**2. Clearing the selection DELETES `proteinType`; it does not store `'unknown'`.**

Absence already *is* the representation of "we do not know" — that is what `8711a9c` established.
Storing the string would create a second representation of the same non-answer, and worse, would
**freeze a recipe-backed batch at a non-answer** instead of returning it to derivation. Deleting keeps
the precedence contract literal: an absent field means "ask the recipe."

A value that is neither a vocabulary id nor the blank option is **ignored outright**, not treated as a
clear — a rejected input must never silently wipe a pin the user made.

**3. The empty option is labelled with the derived answer, not left blank.** `cookedProteinAutoLabel()`
returns `Auto · Chicken`, `Auto · Mixed`, `Auto · No protein`, or plain `Unknown` when there is
genuinely nothing to derive. Calling a recipe-backed batch's empty option "Unknown" would be a lie, and
naming the derived answer is also what makes **pinning** discoverable: the user can see that
Chicken-by-derivation and Chicken-by-choice are two different selections.

**4. Recipe-edit temporal truth is left exactly as it was, and characterized by test.** An unpinned
recipe-backed batch still follows a later recipe edit. Nothing is auto-snapshotted.

Rejected: snapshotting derived identity at cook time, a `derivedAt` cache, or a recipe-version pointer.
Every one of them duplicates a truth that already exists and then lets the copy rot — the same reason
`readyFoodBalanceHint()` reads `recipe.mealBalance` live — or adds a migration for the batches already
on `main`. The pinning control is the remedy, and it is what precedence step 1 was for.

**5. The selector vocabulary lives in code only.** `index.html` had been a second, hand-written copy of
the nine ids **and** their labels. It now ships the selector empty and
`populateManualCookedProteinSelect()` fills it from `COOKED_PROTEIN_CHOICES` at boot, the way
`hydrateIcons()` fills static icons. `cookedProteinOptionsHtml()` is shared by the add form and the
card control, so the two surfaces cannot diverge.

The exact cooked id set is **additionally** pinned by test. The pre-existing subset invariant
(`COOKED_PROTEIN_IDS ⊆ FLAVOR_PROTEINS`) cannot catch a new id that is *already legal* Flavor Library
vocabulary — `vegetables` and `rice` are exactly that hazard, and answering "what protein is this?"
with "rice" is a category error. Mutating `COOKED_PROTEIN_IDS` to include `'rice'` fails only the new
exact pin; 67 other protein tests pass.

**6. A stored `proteinType` must be a primitive string in the vocabulary.** `isCookedProteinChoice()`
no longer coerces with `String()`. The old form accepted `['chicken']` and any object with a matching
`toString()`, because both stringify to a legal id — so a hand-edited record or a malformed import
could persist a non-string into the one field Meal Lego is going to trust.

**7. Ingredient CATEGORY is trimmed as well as lowercased.** An imported `' Protein '`, `'PROTEIN'` or
`'\tProtein\n'` now reads as the canonical category. Category text that merely resembles it —
`'Proteins'`, `'Protein-rich'` — does **not**, because that would be inference from category text.
Ingredient **names** are untouched and still matched by exact case-insensitive equality against
`PROTEIN_FAMILY_BY_INGREDIENT`; this decision changes nothing about what counts as a protein name.

### Consequences

- A user can correct or pin any batch without recreating it, from the card, in one interaction.
- A historical batch can be frozen against future recipe edits — but only if the user pins it
  **before** the edit. An unpinned batch still changes retroactively. That is a known, deliberate
  trade, not a defect.
- `unknown` and `mixed` are never persisted. `none` is persisted and is a real answer, but joins to no
  flavor.
- Adding a cooked protein id now requires a test change, by design.
- Fish hierarchy (`salmon`/`tuna` vs `fish`) and `mixed` matching remain **deferred to Meal Lego**.
  This wave only keeps identity stable.

### Blast radius — outside the D-032 red zone

One optional field on an existing `cookedMeals[]` record, which already round-trips through
localStorage, Firestore, the sign-in union, realtime and export/import. **No new top-level `AppState`
key. No `TOMBSTONE_KEYS` change.** Tombstone architecture, `mergeCloudConflict()`, `cloudReady` / the
write guard, `saveData()` semantics, auth and the service worker are all untouched. Held under D-032
and merged by hand anyway, at the owner's direction, because it is the foundation Meal Lego will build
on.

Verify: app.js contains "function setCookedProteinType(id, value)"
Verify: app.js contains "typeof value === 'string' && COOKED_PROTEIN_CHOICE_IDS.indexOf(value) >= 0"
Verify: app.js contains "else if (value === '') delete meal.proteinType;"
Verify: app.js contains ".trim().toLowerCase() === 'protein'"
Verify: index.html does not contain "<option value=\"chicken\">Chicken</option>"

### Open follow-ups (recorded at landing, NOT fixed here)

- **P2-1** — `cookedProteinAutoLabel()` ends in an unguarded `FLAVOR_PROTEIN_BY_ID[derived].label`.
  Safe only while the vocabulary invariant holds; if `PROTEIN_FAMILY_BY_INGREDIENT` ever gains a family
  that is not a `FLAVOR_PROTEINS` id, this throws inside `renderCookedMeals()` and blanks the Fridge
  list rather than showing a wrong label.
- **P2-2** — `docs/ARCHITECTURE.md` and `docs/DATA_MODEL.md` still say `cookedMeals` have no protein
  identity and that Ready Food "Try with" is blocked on a classifier that now exists. Neither
  `8711a9c` nor this wave wrote those records.
- **P3-1** — an externally-authored `proteinType: null` survives `normalizeCookedMeal()` untouched (the
  guard is `!= null`) and behaves correctly as "no pin", but leaves a null-valued key where every other
  path represents no-pin as an absent key.
- **P3-2** — no committed regression test for newer-local-**unpin** versus stale-cloud-**pin**.
- **P3-3** — the card protein `<select>` has no accessible name of its own and its tap target is below
  the 44px guideline at `font-size: 0.8rem`.

### P2 finalization addendum — 2026-08-27

`fix/protein-identity-p2-finalization` @ `da75a7d`, reviewed against base `main @ 8e2a541`, PASS with
no P0/P1/P2 open, merged `--no-ff` to `main` @ `0c19c58` and pushed. Review record on `main` at
`4534404`, written **before** the merge per D-040. The reviewed commit landed unrebased, unsquashed
and unamended.

**P2-1 — CLOSED.** The unguarded tail of `cookedProteinAutoLabel()` is gone. Characterization
established the failure was not "a wrong label on one card": `renderCookedMeals()` assigns
`list.innerHTML` last, so a throw inside `buildCookedCard()` wrote nothing and left the Fridge list
displaying its previous content — the empty state — while real batches sat in `AppState`; and
`showTab('fridge')` calls `renderCookedMeals()` directly, so the throw escaped the tab switch too.

The decision the fix encodes: **a family we cannot NAME is answered with the non-answer we already
have.** Falling back to `'Unknown'` reuses the vocabulary's existing "we do not know, and will not
pretend" rather than inventing a label from the slug (which would be the name-parsing this feature
exists to avoid, one level down) or widening `FLAVOR_PROTEINS` to fit whatever a future ingredient
table happens to say (which would make the flavor vocabulary a dumping ground for protein families
no flavor targets). Derivation itself is deliberately left alone — the batch still *resolves* to the
unlabelled family, so `getCookedMealProteinType()` keeps telling the truth and only the display
degrades. The guard is `Object.prototype.hasOwnProperty.call`, not truthiness, because truthiness
alone still renders `'Auto · undefined'` for an id colliding with an `Object.prototype` key; it also
matches the idiom already used in `proteinFamilyForIngredientName()` two functions away.

**P2-2 — CLOSED.** `docs/ARCHITECTURE.md` gained "Protein identity for cooked food (D-072)" and
`docs/DATA_MODEL.md` gained `cookedMeals[].proteinType` plus "Cooked-meal protein identity (D-072)".
`docs/FEATURES.md`'s claim that Ready Food "Try with" is blocked on a classifier "which has no
protein field" was corrected in the same commit. Verified by `Check-DocsConsistency.ps1` reporting
**31 items on the branch and 31 on clean `main`** — every new anchor resolves in code and no new
drift was introduced.

**P3-2 is reclassified, not closed.** The whole-object last-write-wins invariant was traced through
the real `loadFromFirestore()` → `unionByIdLWW()` path and the **product logic is correct**: a newer
local record that deleted `proteinType` beats a stale cloud record still carrying an explicit pin,
because the newer object replaces the older wholesale rather than being field-merged. P3-2 is
therefore a **missing committed regression test for a currently-correct invariant**, not a defect.
It is the recommended next task, before Meal Lego. P3-1 and P3-3 stay open and untouched.

Verify: app.js contains "Object.prototype.hasOwnProperty.call(FLAVOR_PROTEIN_BY_ID, derived)"
Verify: tests/ready-food-protein-hardening.spec.js contains "lambIsDerivable"

Landing evidence: deterministic suite 473/473 on merged `main` (`npm run test:local` and `npm test`
independently), focused protein/ready-food/flavor 134/134, `Verify-Decisions.ps1` 46/46,
`git diff --check` clean, `node --check app.js` clean. Pages run `33096607300` succeeded and
deployment `6127361319` (`state=success`) carries SHA `0c19c58`; the served `app.js`, `index.html`
and `style.css` are byte-identical to landed `main` after line-ending normalization, the served
bundle carries the guard, and the old unguarded lookup appears **zero** times in production. The
Ready Food production smoke passed **18/18** against the live build. CI run `33096608662` failed and
is recorded as-is: its local branch gate **passed** (the first of three landings to do so), and its
post-deploy production gate failed on one pre-existing D-056 portions test
(`production-smoke-ready-food.spec.js:212`) with a `locator.click` timeout — a spec `da75a7d` does
not touch, which had passed 18/18 against the same deployed SHA locally. Known live-site contention
class; **not re-run to manufacture green**.

## D-073 — Meal Lego v1 pairs ready food with flavors through one derived helper, and the fish supertype is one-way

**Status:** OPEN — implemented on branch `wave-meal-lego-v1` (from `main` @ `3197391`), returned for
review, not merged. Builds directly on the protein-identity contract of D-072 / `8711a9c` without
changing it.

### Context

D-072 gave a cooked batch a truthful, name-blind protein identity and left a groundwork join
(`flavorsForProteinType()`) that nothing rendered. The product goal for Meal Lego v1: *"I already
cooked protein — show me a few flavors that truthfully work with it, so I can turn the same ready
food into a different meal without cooking another full recipe."* Not a component inventory, not a
sauce-stock system — the Flavor Library stays **knowledge, not prepared inventory**.

### Decision

**1. One compatibility layer, `getCompatibleFlavorsForCookedMeal(meal)`.** Every "Try with" surface
(the Fridge Ready Food card, the Home "Eat this first" pick) reads this helper and nothing else, so
the matching rule exists in exactly one place. It resolves identity via `getCookedMealProteinType()`
(unchanged, name-blind) and returns `{ protein, matchable, flavors: [{ flavor, specificity }] }`. It
**never mutates AppState and never persists** — rendering a suggestion writes nothing. Rejected:
scattering `worksWith` checks through the render functions; forking a second matching vocabulary.
`flavorsForProteinType()` stays as the D-072 groundwork join; the new helper is the product layer.

**2. The fish supertype is one-way.** A flavor authored for generic `fish` is reasonably applicable
to salmon and tuna, so cooked `salmon` matches `worksWith` `salmon` (exact) OR `fish` (supertype);
cooked `tuna` matches `tuna` (exact) OR `fish` (supertype); cooked generic `fish` matches `fish`
ONLY — never widened up to `salmon`/`tuna`. A flavor authored specifically for salmon is not
automatically proven compatible with every fish, so the widening never runs in reverse.

**3. `mixed` / `none` / `unknown` get no automatic pairing.** `mixed` does NOT union its constituent
families (`getCookedMealProteinType()` returns only `mixed`, not the parts). `none` does NOT map to
`vegetables` (a meatless recipe is not proof the ready food is a vegetable component). `unknown` does
NOT parse the name. Each returns `matchable: false, flavors: []`.

**4. Ranking is deterministic Flavor Library metadata only**: exact family match before
generic-supertype match; then lower `activeTime` (null last); then `make-fresh` preparationStyle
before others; then a stable `name`-then-`id` tie-break. No availability, stock, popularity,
nutrition, or model. Capped at 3 per ready-food item; Home shows at most 1.

**5. UI stays small and honest.** The Fridge card gets a secondary `Try with:` chip row BELOW the
controls row, so it never competes with `[Used 1]`. An `unknown` batch gets one visually-secondary
"Set protein to see flavor ideas" line — never a modal, error, or blocker on `[Used 1]`.
`mixed`/`none` show nothing. Home's "Eat this first" pick gains one `Try <flavor>` line.
`openFlavorFromReadyFood()` navigates to the existing Flavor Library entry and does NOT mutate the
user's flavor filters — a chip for a filtered-out flavor shows a one-line notice instead of silently
resetting preferences.

**6. Zero persisted-state delta.** No new `AppState` key, no new `cookedMeal`/`flavor` field, no
recommendation cache, no `saveData()` / Firestore / tombstone change. Pinned by test.

**7. No sauce inventory.** Prepared flavor batches, sauce portions, `preparedAt`, expiration, freezer
cubes, thaw state, stock decrement — all deferred to a later Flavor Bomb wave, after Meal Lego is
dogfooded. The UI says "Try with", never "Available".

### D-032 gate

Derived helpers + rendering + tests. No sync, Firestore merge, tombstone, `cloudReady`, `saveData`
semantics, auth, service-worker, or persistence-contract change. **Outside the red zone -> `done`
gate** (reversible UI).

Verify: app.js contains "function getCompatibleFlavorsForCookedMeal"
Verify: tests/meal-lego.spec.js contains "cooked GENERIC fish never matches a salmon-only or tuna-only flavor"

---

## D-074 — Flavor Bomb v1: prepared physical stock is a new top-level collection, sibling to (never inside) the Flavor Library

**Status:** Implemented on branch `design/flavor-bomb-v1` (from `main` @ `5199e44`). **Held for
review under D-032 — NOT merged, NOT `done`.** `wave1-portion-truth` remains parked at `88b5598`,
untouched.

### Context

D-070 deliberately kept the Flavor Library as knowledge only: "`prepared`, `portionsRemaining`,
`batchSize`, freezer quantity, expiry, thaw state and nutrition are all deliberately absent... Flavor
Bomb inventory comes after Meal Lego is dogfooded" (D-070, FEATURES.md). D-073 landed Meal Lego v1 —
"Try with" — as a purely derived, non-persisting layer over that knowledge. The product gap this
wave closes: the app can now suggest a flavor that *goes with* a cooked protein, but has no way to
know whether a batch of that flavor has actually been made and is sitting in the freezer right now.
The product goal, verbatim from the owner brief: "Let the app know which Flavor Library flavors I
have ACTUALLY prepared... so ready protein can be paired with flavors that are genuinely ready to
use." A full architecture characterization pass preceded this implementation (see the
characterization record in session history; not duplicated here) and concluded, before any code was
written, that a new top-level collection was the smallest coherent model. That conclusion is
restated and finalized below because DECISIONS.md is the durable record; the characterization pass
itself was scratch work.

### Decision

`AppState.preparedFlavors[]` is a new top-level synced collection: `id, flavorId, portionsInitial,
portionsRemaining, storage, preparedAt, expiresAt, updatedAt`. It records physical stock — what has
actually been batched and is currently available — as a record **separate from and never inside**
either the Flavor Library (`AppState.flavors`, knowledge) or `cookedMeals` (ready protein). All three
stay distinct truths: a flavor is a technique, a cooked meal is protein, a prepared flavor is a
sauce/finish batch physically on hand.

**Two alternatives were re-examined and rejected, same as D-070's own characterization of Flavor
Library itself:**

- **`flavor.preparedPortions`** — conflates "the Soy-Calamansi technique" (a knowledge edit: fixing a
  typo in `instructions`) with "the 6 cubes in my freezer" (a stock edit: tapping Used 1). Both would
  be the same record with the same `updatedAt`, so under this app's existing whole-object
  `unionById`/tombstone LWW (D-004, D-020), a knowledge edit on one device and a stock decrement on
  another would race as if they were the same kind of change. Rejected.
- **A `cookedMeal` entry** (e.g. `{ name: "Soy-Calamansi cubes" }`) — `cookedMeals` is
  protein-identity load-bearing: `getCookedMealProteinType()` → `getCompatibleFlavorsForCookedMeal()`
  (D-073) treats every entry as ready-to-eat protein, ranked by `getReadyFoodSuggestions()` and shown
  on Home's "Eat this first". A flavor cube injected here would appear as fake ready food and corrupt
  that ranking. Rejected.

**One active batch per `flavorId` in v1.** `findPreparedFlavorByFlavorId()` is the lookup every
creation path goes through. Making a new batch of a flavor that already has an active record
**replaces it in place** — same `id`, fresh `preparedAt`/counts — rather than creating a second
record or silently discarding one. This is a deliberate v1 restriction, not an accident: `cookedMeals`
portions (D-056) and pantry lot-tracking (D-057) both scoped multi-batch/FIFO tracking out for the
same reason — "batch once, use many times" does not need warehouse-grade lot management, and
replace-in-place keeps the record count trivially bounded (one row per flavor, never growing). The
lookup is factored into its own function specifically so a later wave can widen it to "all active
batches for a flavorId" without touching call sites — no schema migration, just a different query.

**Portions are generic, not cube-specific.** `portionsInitial`/`portionsRemaining` mirror D-056's
naming exactly (`cookedMeal.initialPortions`/`portionsRemaining`) and count whole units — never
grams, never ml. The UI is free to say "cubes" in copy (freezer-friendly flavors) without a separate
persisted unit field, the same way `preparationStyle` is a label and the UI composes sentences around
it.

**Storage reuses `cookedMeal.storage`'s `'fridge' | 'freezer'` vocabulary verbatim.** No new
vocabulary was invented. Unknown/garbage storage on load defaults to `'fridge'` — the same neutral
default this app already uses everywhere a storage location is missing.

**`expiresAt` is optional, user-entered only, and never inferred.** The Flavor Library carries no
shelf-life knowledge at all (no `fridgeLife`/`freezerLife` fields on a flavor, unlike a recipe or a
cooked meal), so there is nothing truthful to compute an expiry from. `preparedAt` is always the
local date the batch was recorded, which is truthful by construction (it is when the user tapped
Save). Both rules match D-057's core discipline: an unknown fact stays unknown rather than becoming
an invented number.

**Deleting a Flavor Library flavor does NOT cascade-delete its prepared stock.** `deleteFlavor()` is
unchanged in what it touches — it still only removes the flavor. A `preparedFlavors` record whose
`flavorId` later stops resolving becomes an orphan and is displayed as "Unknown flavor (deleted)"
rather than removed, following the same graceful-degradation precedent `getCookedMealProteinType()`
already sets for a deleted recipe (D-072: "editing a recipe therefore changes what its existing
batches report, and deleting a recipe drops them to `unknown`" — the record survives, only the label
degrades). Physical food a person actually has does not disappear because a recipe card was deleted;
the two are separate truths and this wave keeps them separate on purpose.

### Persistence — every site D-070's own registry named, re-verified against current code rather
### than assumed from the prior wave's list

`AppState` default, `saveToLocalStorage()`, `loadFromLocalStorage()`, `snapshotData()`,
`restoreBackup()`, `exportData()` (version bumped `1.2` → `1.3`), `importData()` (×4: `KNOWN`,
tombstone-clear via `TOMBSTONE_KEYS`, union merge, re-stamp array), `TOMBSTONE_KEYS`,
`buildFirestorePayload()`, `mergeCloudConflict()`, `loadFromFirestore()`, `loadUserData()` (×2: UKEYS
union, post-merge normalize), `setupRealtimeListeners()`. `clearLocalStorage()` and
`collectSyncedIds()` needed **no** edit — both iterate `TOMBSTONE_KEYS`, exactly as D-070 found for
`flavors`. `render*()` refresh calls were added alongside every one of the above so the Prepared
Flavors card never shows stale data after a load/merge/import/restore.

### Deletion at zero uses an EXPLICIT tombstone, unlike `removeCookedMeal()`

`useOnePreparedFlavor()` mirrors `useCookedPortion()` (D-056) exactly for the decrement path. But the
last-portion removal path deliberately diverges from `removeCookedMeal()`: `removePreparedFlavor()`
calls `writeTombstone('preparedFlavors', id)` **before** dropping the record and re-baselining —
the same explicit-tombstone → delete → re-baseline sequence D-057 established for
`removeAllExpired()` — rather than relying solely on `recordLocalDeletions()`'s vanish-diff the way
cookedMeals' "Done" button does. This was an explicit owner requirement for this collection, not
a default: a batch reaching zero from a single "Used 1" tap must not depend on the
`MASS_DELETE_GUARD`-gated vanish-diff to sync the deletion. A partial decrement (not reaching zero)
writes no tombstone — only the terminal removal does.

### Concurrent decrement — the whole-object LWW limitation is INHERITED, not new, and is knowingly accepted for v1

Traced through the real merge code (not assumed): `saveToFirestore()`'s transaction-conflict branch
calls `mergeCloudConflict()`, which unions `preparedFlavors` via `unionById()` — a flat
local-overwrites-remote-on-matching-id merge with **no timestamp comparison at all** on that path
(distinct from `unionByIdLWW()`, which IS timestamp-aware and is used only at sign-in). Two devices
both starting from `portionsRemaining: 3` and both tapping Used 1 near-simultaneously can each
compute `2` locally; whichever write loses the version race adopts the OTHER side's already-committed
`portionsRemaining: 2` wholesale via `mergeCloudConflict()`, so the merged result is `2`, not the
correct `1` — one decrement is silently lost. This is the exact mechanism `cookedMeals.portionsRemaining`
already has under D-056, unfixed and unremarked there. **Owner decision: accepted for v1.** No
`FieldValue.increment`, no CRDT, no per-field merge semantics, and no transactional inventory
architecture were introduced. Fixing it would require Firestore document-level field increments,
which conflicts with the whole-document-transaction/tombstone architecture this app uses everywhere
else, and is out of scope for a personal/household app's v1. Recorded here as a known, accepted
limitation rather than silently carried — the concurrent-decrement mutation risk was traced through
real code before this decision was made, not assumed away.

### Meal Lego is unchanged

`getCompatibleFlavorsForCookedMeal()` (D-073) was not touched — verified both by inspection (the
function body is untouched) and by test (`tests/prepared-flavors.spec.js` asserts its output is
byte-identical before and after a `preparedFlavors` mutation). Ranking prepared stock ahead of
knowledge-only flavors on the "Try with" chip row is the explicitly deferred next wave, not this one.

### D-032 gate

**RED ZONE — held, `approved` not `done`.** This wave touches every persistence/deletion/sync surface
D-070 itself classified as red zone: `TOMBSTONE_KEYS`, `buildFirestorePayload()`,
`mergeCloudConflict()`, `loadFromFirestore()`, the sign-in union, and `setupRealtimeListeners()`. Per
D-032's own rule ("when torn, choose `approved`"), this lands `approved` and awaits an explicit human
merge — never auto-shipped.

Verify: app.js contains "var PREPARED_FLAVOR_ID_PREFIX = 'pfl-';"
Verify: app.js contains "function normalizePreparedFlavor("
Verify: app.js contains "function findPreparedFlavorByFlavorId("
Verify: app.js contains "'flavors', 'preparedFlavors', 'cookedMeals', 'userIngredients'"
Verify: tests/prepared-flavors.spec.js contains "MUTATION: bypassing the existing-batch lookup in savePreparedFlavor() duplicates instead of replacing"

## D-075 — Prepared Flavors mirrored into My Fridge (derived UI only); a manual "last inventory check" timestamp joins nutritionGoals' scalar-field template

**Status:** Implemented on branch `wave/fridge-prepared-flavors-and-inventory-check` (from `main` @
`4b44ed9`). **Held for review — NOT merged.** A characterization pass (Phase 1 of the owner brief)
preceded any code change and is restated here, not duplicated as scratch work.

### Context

Two small, unrelated UX gaps, deliberately bundled as one small wave (owner brief): (1) prepared
Flavor Bomb stock (D-074) is only visible from the Flavor Library tab, so seeing "what ready food do
I physically have" required a tab switch even though My Fridge already answers that question for
`cookedMeals`; (2) multiple people use the physical fridge/freezer, and the app has no way to record
"I physically reconciled everything I can see in the app against what's actually there right now."
Explicitly out of scope, per the brief: household member accounts, shelf/bin location architecture,
Flavor Bomb inventory redesign, Meal Lego "Ready now" ranking, reminders/schedules, and confidence
scoring.

### Decision — Part A: Prepared Flavors in Fridge is derived UI, zero new state

`renderPreparedFlavors()` (the Flavor Library's existing renderer) gained one more line:
`renderFridgePreparedFlavors()`, a second render target for the exact same
`AppState.preparedFlavors` array. It reuses `preparedFlavorCardHtml()` verbatim — so a Fridge "Used 1"
tap is the same `useOnePreparedFlavor()` onclick the Flavor Library card already had, never a second
implementation — and only changes the container (`#fridge-prepared-flavors-list`, a new block in the
Fridge tab reusing the existing `.cooked-meals-section`/`.cooked-meals-header`/`.prepared-flavor-card`
CSS classes verbatim — no new CSS for the list itself) and the sort (fridge before freezer, then
earlier truthful `expiresAt` first with nulls last, then flavor name — a simple comparator, not a new
ranking architecture). Because `renderPreparedFlavors()` is already called at every mutation site
(save/use/remove) and every full-render boot path, both surfaces update from one call with no new
render wiring needed — except `showTab('fridge')` itself, which only called `renderCookedMeals()` and
`renderPantry()` on tab entry; `renderPreparedFlavors()` was added there too (mirroring the `'flavors'`
branch immediately below it) so switching into My Fridge after an out-of-band mutation (e.g. deleting
the underlying flavor while on another tab) shows current data rather than a stale render.

**No new AppState key, no new collection, no duplicated record.** Confirmed both by inspection (the
Fridge renderer never writes to `AppState`, only reads `AppState.preparedFlavors` and calls the
existing `findFlavor()`) and by test (`tests/fridge-prepared-flavors.spec.js` asserts the array length
and id set are unchanged across repeated renders of both surfaces, and that a Fridge "Used 1" is
visible from the Flavor Library card immediately after). Zero portions still routes through
`useOnePreparedFlavor()` → `finishPreparedFlavor()` → `removePreparedFlavor()`, so the explicit
tombstone write (D-074) is unchanged. Empty state omits the whole section (`classList.add('hidden')`),
matching the Flavor Library's own empty behavior — no giant empty card.

### Decision — Part B: `inventoryVerifiedAt` is a scalar field on the existing top-level-scalar template, not a new collection

Characterization found no existing settings/meta/preferences bag, but found the exact right
precedent already living in `AppState`: `nutritionGoals` is a top-level plain object (not a
collection, no per-record deletion, absent from `TOMBSTONE_KEYS`) that already persists through eight
sites — `saveToLocalStorage()`, `loadFromLocalStorage()`, `snapshotData()`, `restoreBackup()`,
`exportData()`, `buildFirestorePayload()`, `loadFromFirestore()`, `setupRealtimeListeners()` — and is
silently *not* re-merged during the `loadUserData()` sign-in union (the freshly-loaded cloud copy
simply wins). `AppState.inventoryVerifiedAt` (a single ISO string or `null`) was added at the exact
same eight sites, following that template line for line, specifically so this stays additive
data-shape work rather than new sync/tombstone architecture. `mergeCloudConflict()` needed **no**
edit: it already keeps every field of its `local` argument (via `Object.assign({}, local)`) that
isn't in its explicit list-union loop, which is precisely how `nutritionGoals` already survives a
concurrent-write merge — `inventoryVerifiedAt` gets the same treatment for free.

**One deliberate divergence from the `nutritionGoals` precedent:** `importData()` never re-merges
`nutritionGoals` at all (it exports the field but the import path has no corresponding assignment —
a pre-existing asymmetry, not introduced here). For `inventoryVerifiedAt`, import instead adopts the
imported value only if it is textually newer than the current one (`importedAt > current`) — a
manual confidence stamp should never silently regress from importing an older file, but a genuinely
newer verification from another export should not be lost either. `exportData()`'s version string
bumped `1.3` → `1.4` for the same reason `1.2` → `1.3` was bumped for `preparedFlavors` — the payload
gained a field; every prior version still imports exactly as it always did (no key = "never
verified").

`verifyInventoryChecked()` does exactly one thing: stamp `new Date().toISOString()` and call
`saveData()` + a render. No item in `pantry`, `cookedMeals`, or `preparedFlavors` is read or written.
No schedule, reminder, notification, or confidence score was introduced — confirmed by test
(`tests/inventory-verification.spec.js` asserts pantry/cookedMeals are byte-identical before and
after, that `Notification` is never constructed, and that `getCompatibleFlavorsForCookedMeal()`'s
ranking is unchanged). The UI copy is deliberately "Inventory checked" / "Inventory not yet verified"
— never "accurate" or "guaranteed" — because household changes after the tap are expected and the
timestamp is honest about being a point-in-time confidence stamp, not a live guarantee.

### D-032 gate

**Held, `approved` not `done` — recommended, not `done`.** Part A (the Fridge rendering surface) is,
by itself, purely derived UI with no persistence change and would clear `done` on its own. But Part B
adds a field to `buildFirestorePayload()`, `loadFromFirestore()`, and `setupRealtimeListeners()` —
Firestore/sync surfaces CLAUDE.md's own red-zone list names by topic, even though the change at each
site is a single additive line mirroring an existing scalar field, touches no tombstone/mergeCloudConflict/
cloudReady-guard logic, and needed zero edits to `TOMBSTONE_KEYS` or `mergeCloudConflict()`. Per
D-032's own tie-break rule ("when torn, choose `approved`"), this whole wave lands `approved` and
awaits an explicit human merge decision — never auto-shipped, and this branch was deliberately not
merged or pushed as part of implementing it.

Verify: app.js contains "function renderFridgePreparedFlavors("
Verify: app.js contains "inventoryVerifiedAt: null,  // ISO timestamp of the last"
Verify: app.js contains "function verifyInventoryChecked("
Verify: app.js contains "renderPreparedFlavors(); // keeps the Prepared Flavors mirror fresh on tab entry, same as 'flavors' below"
Verify: tests/fridge-prepared-flavors.spec.js contains "3+4. Fridge reads the SAME preparedFlavors record — rendering creates no duplicate"
Verify: tests/inventory-verification.spec.js contains "MUTATION: removing inventoryVerifiedAt from buildFirestorePayload() loses it on save"

## D-076 — Meal-prep first: unscheduled batches, Prep → Fridge as the only way food becomes "ready", explicit "Not anymore?" stock corrections, and no custom pull-to-refresh

**Status:** Implemented on branch `wave/meal-prep-first` (from `main` @ e7c3777). **Held for
review — NOT merged.** Built directly by Claude from an owner brief ("You are the BUILDER"),
outside the Claude→Codex handoff, like TASK-058/059; recorded as TASK-060 with `status: review`.

### Context

The app's primary surfaces pushed daily "what should I cook?" decisions and day-by-day slot
scheduling. The owner's workflow is weekly meal prep: **Plan → Shop → Prep → Fridge**. The owner
reported four concrete problems: (1) the app reloads while scrolling; (2) Shop claims an
ingredient is in stock when it isn't, with no obvious correction; (3) buying must never put
"meals" in the Fridge; (4) planning requires assigning days.

Characterization before any change, from the code rather than the docs:
- **Purchased ≠ prepared already held at the data level.** `toggleGroceryItem()` →
  `stockPurchasedGroceryItem()` writes only `AppState.pantry`; `cookedMeals` is created only by
  `_doMarkCooked()` and the manual leftovers modal. The confusion was presentation: the tab was
  called "Inventory", it mixed raw pantry and cooked food, and it grouped pantry items under a
  "Fridge" storage heading. **No migration was needed or done.**
- **The reload was a hand-rolled pull-to-refresh** in `setupMobileEnhancements()` (mobile user agents
  only): any touch that began while `window.scrollY === 0` and moved 100px down called
  `location.reload()`. `window.scrollY` says nothing about what the finger scrolls. Modals scroll
  internally (`.modal-content { overflow-y: auto }`) with no body scroll-lock, so scrolling a modal
  list back up (or any downward drag at the top of a page) reloaded the app and discarded unsaved
  input. Reproduced first: 3 failing tests in `tests/scroll-no-reload.spec.js`.
- **"In stock" is a loose two-way substring match** (`isInPantry()`, used ONLY by the Shop list):
  pantry "Rice" makes "Rice Vinegar" read In stock, and a staple at `stockLevel: 'empty'` still
  counted.

### Decision

1. **Remove the custom pull-to-refresh entirely.** Sync already refreshes live. No replacement
   handler, no `overscroll-behavior` change (the proven trigger was the app's own code).
2. **"Not anymore?" acts on one named record, never on "whatever matched".** `pantryMatchesForShop()`
   returns the records behind the claim; `openNotInKitchenDialog()` lists them;
   `correctKitchenStock()` changes only the tapped one. A staple → `stockLevel: 'empty'` (it stays a
   staple). Anything else → explicit `writeTombstone('pantry', id, now)` + removal, so a synced
   copy cannot resurrect it. A grocery row whose `stocked` receipt pointed at that record is reset
   to unbought. `pantryMatchesForShop()` excludes empty staples, which is the only change to what
   "In stock" means. The loose match itself was **not** tightened: `findPantryMatch()` (used by the
   cook deduction path) shares that style, and changing it silently would hide legitimate stock.
   **Conflict surfaced and resolved:** I first made tapping an auto-ticked row mean "I don't have
   it". That contradicts D-057/D-069, where that tap means "I bought more" (top-up merge), and 6
   kitchen-truth / inventory-quantity-truth tests pin it. I reverted to the tested D-069 behavior
   and made the explicit button the unambiguous correction.
3. **`AppState.plannedBatches` is a new top-level field, NOT a `weeklyPlan` pseudo-day.** At least
   eight sites iterate `Object.keys(weeklyPlan)` as days (nutrition averages, planned-meal counts,
   Prep Mode), so an "Unscheduled" key would have been counted as an eighth day. It is persisted
   whole, like `weeklyPlan`: not in `TOMBSTONE_KEYS` (a union without tombstones would resurrect
   removed batches), local-wins in `mergeCloudConflict()`, fill-only on import/sign-in
   (`mergePlannedBatches()`). The listener and `loadFromFirestore()` adopt the remote value only when
   the key is **present**, so an older cached app version saving without the key cannot wipe the
   plan (the same concern `inventoryVerifiedAt`'s listener line handles).
4. **Prep is the only path from plan to Fridge.** `completePlannedBatchNow()` reuses
   `_doMarkCooked()` (portions = servings, raw ingredients deducted, cook history logged) and then
   removes the batch. No second cooked-food model.
5. **The AI Prep Brief is facts → normalized model → deterministic text, with no AI inside the app.**
   `buildPrepBriefModel()` keeps missing values as `null`, rendered "not stated". It deliberately
   avoids `recipePrepMinutes()`, which returns 0 for a missing time. Temperatures are not a
   recipe field, so the brief says so and quotes the instructions as written instead of
   extracting or guessing. The text contains no dates, so identical plans copy identically.
6. **Home demotes rather than deletes.** `renderMealPrepFlowCard()` leads; "What should we eat?",
   "What should I cook?" and "What can I do?" move into the collapsed `#dash-ideas`. Nav reorders to
   the flow and relabels Inventory → Fridge and Cook → Recipes; `data-tab` ids are unchanged.

### Consequences

- Existing data needs no migration: an absent `plannedBatches` key loads as `[]`, and export
  becomes `1.6` (all older versions still import).
- Tests updated for intended behavior changes only: five AppState/payload key allowlists gained
  `plannedBatches` with a comment (the established "listed rather than loosening the check"
  convention); the export version assertion moved to `1.6`; four "What should we eat?" placement
  assertions now open `#dash-ideas` first. Their content assertions are unchanged.
- Accepted limitations: whole-field last-save-wins for concurrent offline plan edits (same as
  `weeklyPlan`).

### Addendum — review fix: regenerating the Shop list keeps checkmarks

Independent review of candidate e1c9f1c found that `generateGroceryList()` rebuilt every
plan-generated row with `checked: false`. That was pre-existing, but this wave's batch servings
+/- control calls it on every tap, so one tap silently un-bought unrelated items. Fix:
before rebuilding, `generateGroceryList()` indexes the previous non-custom rows by the identity it
already builds rows with (exact `category` + exact `name`) and carries over `checked`, `userSet` and
the `stocked` receipt, so unchecking still undoes the purchase exactly. Not fuzzy, not positional:
"Rice" and "Rice Vinegar" never share state. An ingredient that left the plan leaves no ghost row,
a genuinely new one starts unchecked, and custom rows are untouched, as before. The same review
fix also relabels the leftover "Inventory" user-facing text to "Fridge".

### D-032 gate

**`approved` (held), not `done`.** `plannedBatches` touches `buildFirestorePayload()`,
`loadFromFirestore()`, `setupRealtimeListeners()`; `correctKitchenStock()` writes tombstones. Both
are red-zone by topic.

Verify: app.js contains "function correctKitchenStock("
Verify: app.js contains "function normalizePlannedBatches("
Verify: app.js contains "function buildPrepBriefModel("
Verify: app.js contains "if (Array.isArray(data.plannedBatches)) AppState.plannedBatches = normalizePlannedBatches(data.plannedBatches);"
Verify: app.js does not contain "Add pull-to-refresh functionality"
Verify: tests/scroll-no-reload.spec.js contains "scrolling back up inside an open modal does not reload the app"
Verify: tests/meal-prep-first.spec.js contains "a loose match never deletes unrelated stock: only the tapped record changes"
Verify: tests/meal-prep-first.spec.js contains "a checked batch ingredient stays checked when that batch"
(Anchor updated 2026-11-26: TASK-090 B2 replaced the `rowKey` helper with one Shop row per ingredient; the regression test is the stable anchor.)
Verify: tests/meal-prep-first.spec.js contains "REGRESSION: changing an unrelated batch"

---

## D-077 — The local Playwright suite is served over http://127.0.0.1, never file://

**Status:** Implemented on branch `task-061-ci-restore-reliability` (from `main` @ 207d262). Test
harness only. Held for independent review (TASK-061). Product source byte-unchanged.
**Landed 2026-09-26:** independent STRICT review PASS. `main` was fast-forwarded to the reviewed SHA f58bfe5 and
pushed. CI run 36236203757 was green: local gate 679/679 with no restore timeout, production
smokes 147 passed / 4 skipped.

### Context

Since 2026-08-25 the local CI gate has failed intermittently in a different spec almost every time
(`kitchen-truth`, `seed-isolation`, `flavor-library`, `inventory-quantity-truth`,
`bulk-add-partial-retry`, `recipe-edit-preservation`, `cook-depletion-tombstones`,
`meal-consumption-events`, …), always the same way: after `page.reload()` the restored state never
appears and `waitForRestored()` times out. TASK-055/056 attributed this to the Firebase async-init
gap, but every one of these specs aborts `**/firebasejs/**`, and TASK-056 recorded the runner
condition as "inferred". The CI logs also show that `waitForAppReady()` passed. The app booted
fine, but the saved document was simply not there. `seed-isolation` read the saved empty list back
from `localStorage` *before* reloading and then got 40 re-seeded recipes *after* it.

Measured (Chromium via Playwright 1.61, real app, Firebase aborted, 16 workers). In a fresh
context, save the document and reload about 0.4s after the first navigation.
- `file://`: the new document starts with an **empty localStorage** in 8 of 2200 runs. Every key is
  gone, including ones written by the init script at the very first navigation. sessionStorage in
  the same tab survives, and a second reload does not bring the data back.
- The identical probe over `http://127.0.0.1`: **0 of 2300.**
- On `file://`, the same save→reload repeated 25 times inside one already-warm context: 0 of 1200.
  The loss is specific to a fresh context's first reload, which is exactly the shape of every
  failing spec.
- The renderer process does not change across the reload (checked via CDP), so this is not a
  process swap. The engine-internal cause is not identified and does not need to be: the repo
  cannot fix Chromium, only stop depending on the behaviour.

Waiting longer after the reload could never have fixed this, because the state is not late. It is
gone.

### Decision

1. `playwright.config.js` starts `tests/static-server.js` (dependency-free, serves only the repo
   root, `Cache-Control: no-store`) through Playwright's webServer option. The `local` project uses
   `baseURL: http://127.0.0.1:47813` and `serviceWorkers: 'block'`. The `block` setting keeps the
   http origin as service-worker-free as `file://` was. Otherwise `sw.js` could serve cached files
   underneath a test.
2. `reuseExistingServer: false`. A server left running by a sibling worktree would otherwise make
   the gate validate the wrong checkout.
3. All 45 local navigations (41 specs) are now `page.goto('/index.html')`. No assertion, predicate,
   timeout or retry changed. `waitForRestored()` is unchanged; it waits for the right condition,
   and that condition can now become true.
4. `tests/local-harness-origin.spec.js` guards the contract. No local spec may navigate to
   `file://` (negative-proofed: the check flags all 41 pre-fix specs). The local page is on
   127.0.0.1 with no SW controller. A fresh test starts with empty storage. The last of several
   rapid saves is exactly what the first reload restores.

### Consequences

- The local gate needs a free port 47813 on 127.0.0.1. It still needs no internet access.
- A ~0.3% browser race cannot be forced to fail inside one test. The static guard is the
  deterministic protection; the behavioural test documents the contract.
- `production` (`prod` project) specs are untouched. They already use https.
- `seed-isolation`'s absence test (the TASK-056 "Class D" fixed 1500ms wait) also failed through
  this mechanism (40 recipes re-seeded), not through its wait. Its wait is left as it was.

Verify: playwright.config.js contains "command: 'node tests/static-server.js'"
Verify: playwright.config.js contains "serviceWorkers: 'block'"
Verify: tests/local-harness-origin.spec.js contains "no local spec loads the app from file://"
Verify: tests/seed-isolation.spec.js does not contain "pathToFileURL"

## D-078 — Plan + Home simplification: one recipe picker, a collapsed by-day scheduler, and a compact Home

**Status:** Implemented on branch `wave/plan-home-simplification` (from `main` @ a64d186). Held
for independent review. No `plannedBatches`/`weeklyPlan` persistence semantics changed; no
Firestore/storage/auth surface touched.

### Context

D-076 made planned batches the Plan tab's primary content and gave Home a Plan → Shop → Prep →
Fridge flow card, but left both screens showing every capability at once: an inline batch search
that only showed anything with a typed query or a Low-effort default that hid the rest of the
recipe box, a Prep Mode button duplicated verbatim between the Plan header and the Prep tab, an
always-expanded 7-day scheduler competing with the batch list for the top of the screen, and a
Home page where the "What needs attention?" detail, a "Planning" strip duplicating the flow card's
own Plan step, and a Cook History log were all rendered open by default alongside the flow and
Ready-to-eat cards. The owner asked for the Plan and Home simplifications to land as one bounded
UX phase rather than freezing Plan first.

### Decision

**Plan tab:**
1. The inline `#batch-search` row is replaced by a **"+ Add meals"** button
   (`openBatchPickerModal()`) opening `#batch-picker-modal` — a full recipe picker. All recipes are
   listed with no query needed; **Low effort** (`batchSearchLowEffort`) now defaults to **off** and
   is an optional filter, never the default universe (`getBatchSearchResults()` no longer returns
   `[]` for an empty, non-low-effort query).
2. `addPlannedBatch()` checks for an existing batch with the same `recipeId` first. Adding an
   already-planned recipe again does not push a second `plannedBatches` entry — it points at the
   existing one (`existing.id`) with a message to adjust servings below. The stored shape and every
   other `plannedBatches` call site are unchanged.
3. The Monday–Sunday grid, mobile day nav, weekly nutrition totals and week stats are now inside
   `<details id="plan-by-day-details">`, closed by default — optional and out of the way, not
   deleted.
4. The Plan header's own "Prep Mode" button is removed. It called the exact same
   `openPrepMode()` the Prep tab's "Prep checklist" button already calls — a literal duplicate, not
   a distinct feature — so this is a removal, not a demotion.

**Home:**
1. Card order changes to: greeting → meal-prep flow (now with one **factual next action** line,
   derived from the same batch/toBuy counts the flow steps already show — add meals → buy → prep →
   "nothing left", never a new signal) → **Ready to eat** → **What needs attention?** → Record
   leftovers/takeout → Need ideas? (collapsed, unchanged) → Cook History (now collapsed).
2. `#dash-attention` becomes a `<details>`: a compact one-line count summary in the `<summary>`,
   full per-item Keep/Remove detail in the body. It opens automatically whenever `hasExpired` is
   true — a same-day destructive action is never hidden behind an extra tap — and otherwise
   preserves whatever the user last set it to across re-renders, the same pattern `#dash-ideas`
   already uses. `openAttentionView()` (the notification-click path) force-opens it regardless.
3. `#dash-history` (Cook History) becomes a `<details>`, closed by default, same open-state
   preservation pattern.
4. The standalone Level-3 "Planning" card (7-day dot strip + Weekly plan/Nutrition/Goals links) is
   removed outright, not demoted: it duplicated the flow card's own Plan step and the Plan tab
   itself, and Nutrition/Goals are already reachable from the top nav's "More" menu. Its
   now-unused helpers (`dayMealCounts`, `daysPlanned`, `weekStrip`, `planLabel`) and CSS
   (`.dash-card--planning`, `.dash-week-strip`, `.dash-day-dot*`, `.dash-l3-*`) are removed with it.

### Consequences

- `tests/meal-prep-first.spec.js`'s Plan-tab search test was rewritten for the modal flow, and a
  new test pins the duplicate-batch guard. Every other spec touching `.dash-card--warn`,
  `.dash-card--ready`, `.dash-ideas`, or `openAttentionView()` passed unmodified — all seed at
  least one expired item, so the attention card's auto-open-on-expired rule keeps them green
  without a test rewrite.
- `docs/ARCHITECTURE.md`'s Plan-tab entry-render-fn row and `docs/FEATURES.md`'s Plan/Home sections
  were updated in this same change; `Check-DocsConsistency.ps1` drift moved from the pre-existing
  31-item baseline to **35**. The 4 new items are this very decision record naming the identifiers
  it removed (`dayMealCounts`, `daysPlanned`, `weekStrip`, `planLabel`) — historical references to
  code that no longer exists, the same pattern already used elsewhere in this file for old commit
  SHAs, not a stale claim about current architecture.
- Deferred, not addressed here: a picker entry that shows *why* a recipe is low-effort beyond the
  existing meta line; grouping multiple same-recipe batches visually rather than preventing a
  second one outright (out of scope — no product need for a second batch of the same recipe was
  named).

Verify: index.html contains "openBatchPickerModal()"
Verify: index.html contains "plan-by-day-details"
Verify: app.js contains "existing.id"
Verify: app.js contains "dash-attention"
Verify: app.js does not contain "dash-card--planning"

## D-079 — Mobile Home polish: attention is compact ALWAYS (not just until expired), Recipes moves behind "More" on phone, and two other secondary surfaces shrink

**Status:** Implemented on branch `wave/mobile-home-polish` (from `main` @ 416c0be). Held for
independent review. No expiration calculation, pantry truth, deletion/tombstone semantics,
`cookedMeals`/Fridge truth, `plannedBatches`, `weeklyPlan`, Shop, Prep, or Firestore/sync surface
touched — UI presentation and responsive navigation only.

### Context

Real-usage screenshots after D-078 landed surfaced four remaining phone-width frictions: (1)
D-078's own `#dash-attention` auto-opened whenever `hasExpired` was true, so a real pantry with
many expired items rendered the full per-row Keep/Remove/Remove-expired list open on every single
Home visit — the "compact summary" was compact only when nothing needed attention, the opposite of
the point. (2) That auto-opened detail restated, at length, the same expired/expiring counts the
global `#freshness-alert-banner` already shows above every tab. (3) The primary phone nav
(`Home · Plan · Shop · Prep · Fridge · Recipes` plus a "⋯ More" button) overflowed at 390px and
showed a visible horizontal scrollbar to reach the meal-prep tabs. (4) `renderDashboard()`'s
greeting ('Good morning, Name 👋') could break between the name and the emoji at phone width,
leaving 👋 alone on its own line.

### Decision

1. **`#dash-attention` is compact by default, unconditionally** — `hasExpired` no longer forces it
   open (`app.js` `renderDashboard()`: `attnOpen` now reads only the element's own prior `.open`
   state, same pattern `#dash-ideas`/`#dash-history` already used). A new `.dash-attn-review-btn`
   ("Review") sits in the `<summary>`, `event.preventDefault()`+`stopPropagation()`'d so a tap
   always **forces** it open through `openAttentionView()` rather than toggling — a second tap
   cannot close it back. Nothing inside the card (Keep/Remove/Remove-expired/View-in-Fridge/Plan-it/
   use-soon rows) was removed; only the default open/closed state changed.
2. **The global banner's "View" action now opens the same Home detail instead of the raw Fridge
   tab**, so it stops duplicating the banner with a second always-visible summary. This needed a
   **new** function, `viewFreshnessDetails()` (`dismissFreshnessBanner()` +
   `openAttentionView()`), rather than repointing the existing `goToFreshnessTab()` — that function
   is also the click target for the Ready-to-eat and What-should-we-eat cards' own row buttons
   ("jump to Fridge for this item"), an unrelated call site that must keep going to Fridge.
   Conflating the two would have silently broken that navigation.
3. **"Have leftovers or takeout?" collapses from a 3-line card to one row**,
   `.dash-leftover-compact` (icon + "+ Record leftovers / takeout"), same
   `onclick="openManualCookedModal()"`. The old `.dash-card--leftovers`/`.dash-leftover-*` CSS this
   orphaned was removed with it, not left as dead weight.
4. **Recipes moves into the "⋯ More" menu, unconditionally** — the simplest option the wave brief
   allowed, and the one with the smallest blast radius: **13** existing Playwright call sites across
   6 spec files click `.tab-btn[data-tab="recipes"]` directly (assuming the primary desktop-width
   nav), so the primary button keeps its `data-tab="recipes"` and is only `display:none`-d at
   `max-width:768px`; a **second**, phone-only entry (`.tab-more-recipes-link`, no `data-tab`, wired
   via `onclick="showTab('recipes')"` like the existing Settings entry) appears in the More menu
   only at that same breakpoint. Two elements, never two with `data-tab="recipes"` — that would have
   made every existing `page.locator('.tab-btn[data-tab="recipes"]')` call ambiguous (Playwright
   strict-mode violation) regardless of viewport. `.tab-nav > .tab-btn`'s mobile padding also
   tightened (`--space-16` → `--space-8` horizontal) so Home/Plan/Shop/Prep/Fridge + More fit at
   390px without the nav's own `overflow-x: auto` ever needing to scroll.
5. **The greeting glues its last word to the emoji with `&nbsp;`** (`'...'+(name?', '+name:'')+'&nbsp;👋'`)
   instead of truncating anything — the browser can still wrap an unusually long name, it just can
   never leave 👋 orphaned on its own line.

### Consequences

- Reverses part of D-078: any spec seeding an expired item and then immediately asserting on
  `.dash-card--warn`'s content (`kitchen-truth.spec.js`, `production-smoke-kitchen-truth.spec.js`) now
  calls `openAttentionView()` right after `renderDashboard()` to reach the same detail through the
  real explicit-open path, instead of relying on the removed auto-open. Coverage is the same;
  only how the test reaches an open card changed.
- `tests/mobile-layout.spec.js` routes `recipes` through the More menu (`inMore` list), and gained a
  second test asserting `.tab-nav`'s own `scrollWidth`/`clientWidth` — page-level "no overflow" alone
  would not have caught an internally-scrolling nav.
- New `tests/mobile-home-polish.spec.js` (12 tests) pins: closed-by-default with expired items
  present; truthful compact counts; Review force-opens (and a second tap does not close it); the
  banner's View and `openAttentionView()` both open it; Keep/Remove/Remove-expired stay reachable
  once open; the open state survives a subsequent re-render; Ready-to-eat still renders above the
  attention card; the leftover row is compact and still reachable; Need-ideas/Cook-History stay
  collapsed; the greeting's nbsp+emoji mechanism.
- `Check-DocsConsistency.ps1` drift moves from the pre-existing **35-item baseline to 38** (see the
  fix-first addendum below for the final, verified count — the number changed twice across this
  record's own revisions and is only trustworthy read from the addendum, not this bullet in
  isolation). The checker only scans `app.js`/`index.html`/`style.css` (plus automation files, for
  `DECISIONS.md` specifically) and matches by substring, not word boundary. Every product-code
  identifier this record names (`viewFreshnessDetails`, `dash-attn-review-btn`,
  `tab-more-recipes-link`, `dash-leftover-compact`, `recipesInMore`) does exist in the current code.
- Deferred, not addressed here: a "meal ideas" count in the compact summary line still shares the
  same `<details>` as "running low" staples, which the wave's target mockup did not call out
  separately — left as-is since the brief said existing counts should not be recomputed or hidden,
  only made optional to view.

Verify: app.js contains "viewFreshnessDetails"
Verify: app.js contains "dash-attn-review-btn"
Verify: app.js does not contain "dash-card--leftovers"
Historical verification (navigation superseded by D-099): index.html contained "tab-more-recipes-link".
Verify: tests/mobile-home-polish.spec.js contains "attention details are CLOSED by default even when expired items exist"

### Addendum — review fix-first: mobile "More" showed no active state when Recipes was open

Independent review of candidate `d47387d` found a real regression: at phone width, tapping Recipes
through the "⋯ More" menu opened the right content, but `showTab()`'s two active-state checks
disagreed about who was "active." Line one (`btn.dataset.tab === tabId`) still marked the
**hidden** primary `data-tab="recipes"` button active, because it never considered visibility. Line
two (the `moreBtn` active condition) only listed `'ingredients' | 'hacks' | 'flavors'` — it had no
idea Recipes could ever be "inside More," because at the time that condition was written, Recipes
was not. Net effect: nothing **visible** showed the current tab at all.

Fix, in `showTab()`: a new `recipesInMore` check —
`tabId === 'recipes' && window.matchMedia('(max-width: 768px)').matches` — added as an `||` clause
to the existing `moreBtn` active condition. `768px` matches the exact breakpoint `style.css` already
uses to hide the primary Recipes tab and reveal `.tab-more-recipes-link`, rather than inventing a
second constant. Desktop is untouched: above that width the primary Recipes tab stays visible and
already got `.active` from the pre-existing per-button `dataset.tab === tabId` check; `recipesInMore`
evaluates false there, so `moreBtn` never claims Recipes on desktop.

**Also fixed while already in the nav test file:** the tab-nav-fit pin only ran at 390px; 360px
(reviewer-verified manually as already working) had no automated coverage and, once measured, was
actually **2px over** `clientWidth` — imperceptible (`.tab-nav` already hides its own scrollbar via
`scrollbar-width: none`), but a real, closeable margin, not a rounding artifact worth tolerating in
the assertion. `.tab-nav > .tab-btn`/`.tab-more-btn` mobile horizontal padding tightened once more
(`--space-8` → `--space-4`) rather than loosening the test's tolerance, so 360px now genuinely fits
rather than merely reading as "close enough."

**Test-count correction:** the original D-079 text and TASK-063/STATUS.md bookkeeping claimed
`tests/mobile-home-polish.spec.js` had 13 tests; it has **12**. The 693 local-suite total was correct
at the time (680 baseline + 12 there + 1 in `tests/mobile-layout.spec.js` = +13) — only the per-file
attribution was wrong. Corrected in all three places; no test was added or removed to make a number
match. This fix-first pass adds 3 more tests to `tests/mobile-layout.spec.js` (the mobile/desktop
active-state pair, plus splitting the nav-fit pin into a 390px+360px loop), bringing the full local
suite to **696/696**.

**Final drift count, verified after this addendum's own text existed (the count changed twice while
writing it — read this line, not the bullet above):** `tools/Check-DocsConsistency.ps1` reports
**38**, composed of the pre-existing 35-item baseline plus `scrollWidth`/`clientWidth` (test-only,
already-tolerated) and this addendum's own `d47387d` citation — a commit SHA, the exact same
already-tolerated historical-reference category as `ac64da8`/`bd89d5d`/`f73ce3c`/etc. elsewhere in
this file. `inMore` does NOT appear: the checker matches by substring, and `recipesInMore` (the real
fix, added to `app.js`) happens to contain that substring — coincidence, not a real connection
between the two, but it does mean `inMore` cannot be cited here as a drift example without being
wrong the moment this fix landed.

**Not touched, per the review's explicit scope:** `viewFreshnessDetails()`, `openAttentionView()`,
`goToFreshnessTab()`, the attention card's default-collapsed behavior, the leftover-row compaction,
the greeting, Home's card order, where Recipes lives, desktop nav layout, and anything
persistence/sync/storage-shaped. The `.dash-attn-review-btn`-inside-`<summary>` accessibility
observation the reviewer raised is recorded here as deferred technical debt, not fixed — it did not
break in live inspection and was explicitly out of scope for this pass.

Historical verification (navigation superseded by D-099): app.js contained "recipesInMore".
Historical verification (D-099): the mobile test formerly checked Recipes via More.

## D-080 — weeklyPlan clear/remove must call saveData(); it never wrote to storage on its own

**Status:** Implemented on branch `task-064` (from `main` @ 27618b1). Independent review PASSED — see
addendum below. Held for human merge (D-032 `approved`, not `done`) — touches `saveData()` call
sites, a Hard Rule/red-zone surface by topic, even though every change is additive (one call added
per site) and no schema, tombstone, or merge-precedence logic changed.

### Context

Reported in real production use: a cleared weekly/day plan came back after closing and reopening
the app, and the freshness warning above "This week's batches" named recipes that were not in the
visible batch list. Reproduced from the code, not guessed: `AppState.weeklyPlan` and
`AppState.plannedBatches` are already-documented as two intentionally independent stores (D-076) —
the warning (`renderStorageAlerts()`) reads only `weeklyPlan` (the optional, collapsed "By day"
scheduler, D-078), while "This week's batches" reads only `plannedBatches`. That divergence is by
design, not a bug.

The actual bug: `removeRecipeFromSlot()`, `clearDay()`'s confirm callback, and
`clearWeeklyPlan()`'s confirm callback each mutated `AppState.weeklyPlan` and called
`renderWeeklyPlanner()`/`updateWeeklyStats()`/`generateGroceryList()`, but never `saveData()`. Every
other `weeklyPlan` mutator already did — `selectRecipeForPlanning()`, `pasteDayInto()`,
`deleteRecipe()`'s slot-cleanup, `planRecipeForToday()`, and `loadWeekTemplate()` all call
`saveData()`. So a clear looked correct for the rest of that session (in-memory state and every
render reflected it), but `localStorage`'s `mealPrepAppData` — and a signed-in user's Firestore doc
— still held the pre-clear plan, because nothing had told them otherwise. The next load (a real
app close/reopen, not just a re-render) restored the stale plan. No autosave-on-background/close
path exists in this app (confirmed: no beforeunload/pagehide/save-interval listener) to paper
over the gap. `plannedBatches` was never affected — its own mutators all funnel through
`afterPlannedBatchesChange()`, which always calls `saveData()`.

### Decision

Add the missing `saveData()` call to `removeRecipeFromSlot()`, `clearDay()`, and
`clearWeeklyPlan()`, in the same position the already-correct mutators use (after
`renderWeeklyPlanner()`/`updateWeeklyStats()`, before `generateGroceryList()`). No new mechanism:
`weeklyPlan` keeps its documented whole-field, local-wins, non-tombstoned persistence model
(DATA_MODEL.md, D-076) — the model was correct; three call sites simply skipped it. Confirmed by a
temporarily-reverted-and-restored run of the new regression suite: with the three `saveData()`
calls removed, `tests/plan-persistence-and-picker.spec.js`'s three persistence tests fail (the
post-reload wait times out because the clear never restores); with them present, all pass.

While tracing the same code, two small additive fixes landed alongside it:
- `renderStorageAlerts()` now carries the source recipe's own stable `id` into each warning line
  (it already had `recipe` in scope; no name-based lookup introduced) so the warning text can link
  to the real recipe.
- A planned batch's recipe title (`plannedBatchRowHtml()`, "This week's batches" only — the Prep
  tab and the picker's own rows keep their original non-interactive presentation except where noted
  below) and the picker's own row title (`renderBatchPickerResults()`) became a `<button
  class="batch-name-btn">` that calls `openEditRecipeModal(recipeId)` — the same recipe edit/detail
  modal every other "click to inspect a recipe" surface in the app already uses. No second recipe
  detail view was built. Neither addition touches `plannedBatches` or `weeklyPlan` state; both are
  read-only navigation.

### Consequences

- `weeklyPlan`'s persistence contract is now honestly what DATA_MODEL.md already claimed: any
  mutator persists through `saveData()`. No known remaining call site skips it (checked every
  direct `AppState.weeklyPlan` write in `app.js`).
- No migration: existing saved plans are untouched by this change; only the three previously-buggy
  clear paths behave differently (and now match every add/paste/template-load path that already
  worked).
- Deferred, not addressed here: the Prep tab's own batch rows and the "Also on your day plan"
  scheduled-meal rows still show plain recipe names, not links — out of scope; only "This week's
  batches" and the Add-meals picker were reported as needing inspection.

### D-032 gate

**`approved` (held), not `done`.** All three fixed functions are `saveData()` call sites — CLAUDE.md
names that surface by topic in its red-zone list — even though each change is additive (one line)
and touches no tombstone, merge-precedence, or Firestore-shape logic.

Verify: tests/plan-persistence-and-picker.spec.js contains "removeRecipeFromSlot() persists across reload"
Verify: tests/plan-persistence-and-picker.spec.js contains "clearWeeklyPlan() persists across reload"
(Anchors updated 2026-11-26: TASK-090 removed the `// TASK-064` comments; the `saveData()` calls remain and the persistence tests are the stable anchors.)
Verify: app.js contains "batch-name batch-name-btn"
Verify: app.js contains "storage-alert-recipe-link"
Verify: tests/plan-persistence-and-picker.spec.js contains "clearDay() persists"

### Addendum — independent review (PASS), covers D-081 too (same branch, reviewed as one unit)

Reviewed independently from a separate context than the implementation, against `main..task-064` —
not a re-statement of the builder's own report. Read the full diff directly rather than trusting the
summary: confirmed `openEditRecipeModal()`, `toggleFavorite()`, `saveData()`, and `escJ()` all exist
at their claimed definitions and are invoked correctly; confirmed the three added `saveData()` calls
sit in the exact position `selectRecipeForPlanning()` already uses (read side by side, not assumed
from the report); confirmed exactly one `:root` block remains in `style.css` (Hard Rule 7 — this
diff does not touch it).

Re-ran evidence from a clean state rather than accepting the builder's numbers: `node --check app.js`
clean; `tests/plan-persistence-and-picker.spec.js` alone — **15/15 pass**; full local suite
(`npx playwright test --project=local`) — **711/711 pass**, 0 failed, 0 skipped. Read the three
persistence tests' mechanism directly: each uses a genuine `page.reload()` against
localStorage-backed state (not an in-memory re-invocation of a load function), so a pass on those
three specifically rules out the reported resurrection bug rather than merely exercising adjacent
code.

No corrections required — nothing in this pass was returned to `status: codex`. **Verdict:
`approved` (held), per the D-032 gate above.** This addendum changes the verdict from "held pending
review" to "held pending merge" — it does not authorize a merge. The human still performs the actual
merge to `main`.

### Addendum — owner-approved integration, push, and live production verification

Owner reviewed the branch and the addendum above and directed integration. Fast-forwarded `main`
from `27618b1` to `task-064`'s tip (no merge commit; `task-064` was already a direct linear
descendant). Re-ran every gate on the integrated `main` tip fresh — not reused from the branch
review above — before pushing: `node --check app.js` clean; focused suite 15/15; full local suite
711/711; `Verify-Decisions.ps1` 96/96; `Check-DocsConsistency.ps1` 38 drift items (same pre-existing
baseline, zero new); `git diff --check` clean. `git push origin main` (no force) after re-confirming
`origin/main` had not moved from `27618b1`. CI (`Button tests`, run `36322333785`) and GitHub Pages
(`pages-build-deployment`, run `36322333025`) both went green; fetched the deployed `app.js` directly
and confirmed it serves this branch's `saveData()`/`batch-name-btn` markers, not a stale Pages/CDN
copy.

Added `tests/production-smoke-plan-persistence.spec.js` (8 tests, registered in `PROD_SPECS`) to
verify the actual reported bug against the DEPLOYED build, not just the local suite — the existing
`production-smoke-*.spec.js` files cover other features, none of them touch `weeklyPlan`/
`plannedBatches`/the picker. First run: 2 of 8 failed. Traced with a standalone diagnostic script
before concluding anything either way — **not a regression, a test-authoring bug in the new spec
itself.** The live (unstubbed) Firebase page takes measurably longer to run its real
`loadFromLocalStorage()` restore than the local suite does (local either stubs `firebasejs` out
entirely or never touches the network); a reload-completion predicate that only checks
`weeklyPlan.X.field === null` cannot tell "not yet restored, still at its freshly-initialized
default" apart from "restored, and genuinely cleared" — both read `null`. The diagnostic script
proved `plannedBatches` was correctly sitting in `localStorage` throughout; the test read
`AppState.plannedBatches` in the narrow window before the async restore had actually applied it to
memory. Fixed by waiting for unambiguous post-restore evidence instead — the seeded test recipe id
appearing in `AppState.recipes`, which cannot be true before the real snapshot loads — in all three
reload-based tests in that file (including the one that happened to pass by coincidence the first
time, `clearDay()`, for the same latent reason). Re-ran twice after the fix: 8/8 both times. This is
a test-infrastructure lesson, not a product-code change — recorded here because the failure mode
(a reload-predicate that is trivially true in the pre-restore default state) is a real trap for any
future live/prod spec that asserts a field returned to `null`/falsy after a clear, not specific to
this fix.

Also ran the existing `test:prod` suite against the now-live build: **147 passed, 4 skipped**
(`production-smoke-attention-notifications.spec.js`'s notification-permission tests — a pre-existing,
unrelated skip condition, not caused by this change).

**TASK-064 / D-080 / D-081 → DONE.** Pushed SHA `38b23a8`. Reviewed implementation (`943a0a9`)
verified byte-identical inside it, unmodified. `screenshots/` and the sibling
`release/recipe-url-import-clean` worktree were never touched.

Verify: playwright.config.js contains "production-smoke-plan-persistence.spec.js"
Verify: tests/production-smoke-plan-persistence.spec.js contains "live: clearWeeklyPlan() persists across reload and does not touch plannedBatches"
Verify: tests/production-smoke-plan-persistence.spec.js contains "AppState.recipes.some((r) => r.id ==="

## D-081 — Add-meals picker: inset spacing and a reused favorite toggle

**Status:** Implemented on branch `task-064` (from `main` @ 27618b1), same branch as D-080. Reviewed
alongside it — PASSED (see D-080's addendum). Purely additive UI (spacing + reusing an existing
toggle) — would be `done`-eligible on its own, but ships on the same branch as the red-zone D-080
fix, so the whole branch is held for human merge as one unit.

### Context

Two more real-usage findings on the mobile "+ Add meals" picker (`#batch-picker-modal`): its search
row and results list sat flush against the modal's edges, and recipes had no favorite control in
the picker even though `docs/DATA_MODEL.md` already documents a `Recipe.favorite` field.

Traced before changing anything: `.modal-content` (both definitions in `style.css`) carries no
padding of its own — every other modal's content is wrapped in a `.modal-body` (`padding:
var(--space-16)`), but `#batch-picker-modal`'s `.batch-search-row` and `#batch-picker-results` sit
directly inside `.modal-content--lg` with no such wrapper, so they rendered edge-to-edge. Separately,
`favorite` is a fully-wired, authoritative mechanism, not display-only: `toggleFavorite(recipeId)`
sets `recipe.favorite = !recipe.favorite` on the actual `AppState.recipes` record, calls
`saveData()`, and the Recipes tab already renders it as a heart toggle (`.recipe-fav-btn`,
`recipe-card` header) filterable via `#favorites-filter`. It syncs and tombstones exactly like any
other recipe field, because it lives on the recipe document itself.

### Decision

1. Give `.batch-search-row` and `#batch-picker-results` the same 16px (`var(--space-16)`)
   horizontal inset `.modal-header` already uses, plus a matching inset on this modal's own
   `.modal-footer` (scoped to `#batch-picker-modal` only — no other modal's footer changed). No new
   wrapper element; existing design tokens, not a hardcoded pixel value tuned to one screenshot.
2. Reuse `toggleFavorite()`/`.recipe-fav-btn` exactly in `renderBatchPickerResults()` — same
   function, same class, same ♥ glyph and active-state color — rather than a new star icon or a new
   persistence path. Widened its hit target and re-centered it only inside
   `#batch-picker-results` (`.recipe-fav-btn`'s `align-self: flex-start` is tuned for the Recipes
   card header, not this row).
3. Added an optional "★ Favorites" chip next to "Low effort", off by default, composing with Low
   effort by simple AND (`getBatchSearchResults()` gained a `favoritesOnly` parameter, appended
   *after* the existing `(query, lowEffort, limit)` signature rather than inserted before it, so
   the existing positional test call in `tests/meal-prep-first.spec.js` needed no change).
4. Recipe title, favorite star, and +Add/Added are three separate `<button>`s in the row (no row-
   level `onclick`), so none of the three taps can be ambiguous with another.

### Consequences

- No new persisted field, no new AppState collection, no import/export change: `favorite` already
  round-trips through the recipe object exactly as before.
- Verified no horizontal overflow and a 12–16px inset at 360px, 390px, and 1280px
  (`tests/plan-persistence-and-picker.spec.js`).

Verify: app.js contains "var batchSearchFavoritesOnly = false;"
Verify: app.js contains "function getBatchSearchResults(query, lowEffort, limit, favoritesOnly)"
Verify: index.html contains "batch-picker-favorites-chip"
Verify: style.css contains "#batch-picker-modal .modal-footer"

## D-082 — Conversational Control Bridge v1: a single-account Cloudflare Worker, not Cloud Functions, not raw Firestore CRUD

**Status:** Architecture approved by the human (2026-09-27). A local, tested candidate landed the
same day on branch `task-065` (built by Claude directly, under the AI Dev OS's documented
"Codex unavailable" exception to its usual Codex-builds default — see `TASKS.md` TASK-065 and
`CHANGELOG.md` for the full implementation record). Not deployed; no production secrets exist. An
independent STRICT review of that first candidate (`9961521`) confirmed the architecture and
returned FIX FIRST on 5 bounded findings (2 must-fix, 3 low); all 5 are fixed in the current
candidate — see "Implementation addendum" and "Corrections after independent review" below.
Pending a targeted re-review of just those fixes.

### Context

Product goal, stated by the human: "App for looking. ChatGPT for telling the system what
happened." The app stays deterministic and authoritative; an external ChatGPT integration should
be able to read and update the same canonical pantry/ready-food state the app uses, without a
second AI layer inside Meal Prep and without becoming an unauthenticated production write endpoint.

Phase 0 discovery (recorded in full in the TASK-065 chat transcript, summarized here) established:

- **No authenticated, stateful backend exists anywhere in this repo.** Hosting is GitHub Pages
  (static only). The one existing backend, `workers/recipe-import` (a Cloudflare Worker), is
  deliberately stateless, holds no secrets, and never touches Firestore — it is the only
  server-side precedent this repo has, and it does not solve this problem, but it does establish
  Cloudflare Workers as an already-adopted platform.
- **This exact question came up before, for push notifications, and was explicitly declined.**
  D-058 characterized the platform and concluded that a scheduled Cloud Functions + Cloud
  Scheduler backend on the Blaze plan would be "a scheduled backend that reads every user's
  inventory... a materially larger security and privacy surface than the app has today," and
  TASK-046's acceptance criteria forbid adding one. This bridge is a different shape — a
  per-request, explicitly user/operator-invoked command surface, not an always-on scheduler
  reading every account — but the underlying caution (don't casually expand the security surface,
  don't reach for Cloud Functions/Blaze reflexively) carries forward.
- **A usable optimistic-concurrency token already exists and needs no migration**: the whole
  `users/{uid}` Firestore document carries a `version` integer (`AppState.dataVersion` client-side),
  bumped on every save and checked inside `saveToFirestore()`'s `runTransaction` (D-004). There is
  no per-item (per-pantry-item / per-cooked-meal) revision field — this token is
  whole-document-grained, not row-grained.
- **No operation/idempotency ledger exists**, and none is needed for v1: reusing the same
  document-level `version` field as the idempotency guard (client always submits the revision it
  last read; a lost-response retry that resends the identical `(operation, expectedRevision)` pair
  either applies cleanly or is rejected as stale because the first attempt already bumped the
  version) covers the retry-safety case without inventing new persisted state.
- Pantry item ids are `Date.now() + Math.random()` — client-generated, not looked up against any
  canonical registry (`INGREDIENT_DB` matching happens by name, not id). There is no authoritative
  mechanism to mint a new stable id for a not-yet-existing ingredient outside the app's own UI, so
  the bridge cannot safely support "create a new pantry item" in v1 without inventing a second,
  competing identity scheme — exactly what the brief and this project's own tombstone/identity
  discipline (D-071) warn against.

### Decision

Build TASK-065 as a **new, single-account Cloudflare Worker** (`workers/conversational-bridge/`),
not Firebase Cloud Functions, and not a passthrough that lets the caller supply their own Firebase
credential.

1. **Runtime: Cloudflare Workers.** Reuses the platform this repo already has one live Worker on.
   Requires no Firebase billing-plan change (Cloud Functions needs Blaze; a Worker calling
   Firestore's REST API via a service account does not) and introduces no new cloud provider.
2. **Auth, caller → Worker: a static bearer token**, minted once by the operator and stored only as
   a Cloudflare Worker secret (`wrangler secret put BRIDGE_API_TOKEN`) and in ChatGPT's own
   connector config — never in this repo, never in GitHub Pages JS. Checked with a constant-time
   comparison; missing or wrong → `401 unauthorized`.
3. **Auth, Worker → Firestore: a scoped service-account key**, also a Worker secret
   (`FIREBASE_SERVICE_ACCOUNT_JSON` or its split fields), exchanged for a short-lived OAuth2 access
   token via the standard JWT-bearer flow (signed with Web Crypto, no Node-only Admin SDK — Workers
   can't run it). The Worker is hardcoded to exactly **one** target `uid` (also a secret,
   `TARGET_UID`) — this is a single-owner account in practice (`sharedRecipes` is an orphaned
   feature and family-invitation accept-flow is incomplete per `docs/ARCHITECTURE.md`), so scoping
   the bridge to one account by construction is strictly narrower and more defensible than
   accepting "any Firebase user," and sidesteps the alternative design (passing through the
   caller's own Firebase ID token) entirely — that alternative was rejected specifically because it
   would require ChatGPT to hold a Firebase refresh token, a long-lived, account-equivalent
   credential, to keep minting fresh ID tokens. A static, rotatable, narrowly-scoped bearer token is
   a smaller and more inspectable secret to hand to a third party.
4. **The Worker speaks domain operations, never raw CRUD.** No endpoint accepts an arbitrary
   Firestore path or collection name. Every write:
   - targets one of the two in-scope collections only — `pantry` (raw inventory) or `cookedMeals`
     (prepared/ready-to-eat food) — never both, and never any other field on the user document;
   - is applied via a Firestore REST `PATCH` scoped by `updateMask.fieldPaths` to exactly the
     touched top-level field(s) plus `version` — never a whole-document overwrite, even though the
     service account has admin-equivalent access;
   - requires `expectedRevision` (no optional/omittable form, including on creates — this is what
     gives creates their retry-safety, per the idempotency finding above);
   - is checked against the live document's `version` field *and* Firestore's own
     `currentDocument.updateTime` precondition on the same read, so the conflict check is atomic at
     the Firestore protocol level, not a read-then-hope race;
   - on a revision mismatch, returns `409 revision_conflict` with the current state attached, and
     applies nothing — never a partial write.
5. **Raw ingredient vs. prepared food stays the app's existing distinction, not a new one.** Write
   operations reuse the exact semantics of the existing functions they stand in for
   (`correctKitchenStock()` for mark-out-of-stock, `_doMarkCooked()`'s record shape for
   ready-food creation, `useCookedPortion()`'s last-portion-removes-the-record behavior for
   consumption) — the Worker reimplements these against Firestore's REST API (it cannot call
   client-side `app.js` functions directly), so it is a second implementation of the same rules and
   must be kept honest against `docs/DATA_MODEL.md`, not a new parallel model.
6. **V1 scope, exactly:** `inventory_get`, `inventory_set_quantity`, `inventory_mark_out_of_stock`,
   `inventory_mark_in_stock` (staples only), `ready_food_get`, `ready_food_record`,
   `ready_food_consume`, `ready_food_finish`. No `create_inventory_item` (no authoritative id
   authority to safely assign one — see Context). No Plan/Shop/Prep writes. No recipe generation.
   No MCP. No natural-language parsing inside the Worker — it receives resolved typed operations
   only.
7. **MCP later, without moving logic into it.** If an MCP server is ever added, it should be a thin
   transport adapter in front of this same Worker's operations (translating MCP tool calls into the
   same authenticated HTTP requests this Worker already accepts) — the domain validation,
   concurrency and idempotency logic stays in the Worker, not duplicated into MCP.

### Consequences

- No Firebase billing-plan change, no new cloud provider, no secret ever committed or shipped to
  the browser.
- The concurrency guarantee is coarser than per-item: any change anywhere in the user's document
  (an unrelated recipe edit from the phone, say) invalidates a bridge write's `expectedRevision`,
  even though the two changes don't actually conflict. This is a false-positive-safe trade-off
  (over-cautious, never data-losing) consistent with D-004's own union-merge philosophy, not a
  correctness gap — accepted rather than building a new per-item revision scheme this task has no
  mandate to introduce.
- The bridge is a second implementation of pantry/cooked-meal write rules (it cannot reuse `app.js`
  functions directly, since those run in the browser). Drift between the Worker and `app.js` is a
  real risk this task must guard against with tests that assert on `docs/DATA_MODEL.md`'s documented
  shapes, not just on the Worker's own idea of them.
- `create_inventory_item` is explicitly out of v1. "I bought milk" (a genuinely new item) is not
  yet expressible through the bridge — recorded as a known gap, not an oversight.
- Even fully built and tested locally, this Worker must not be deployed with real secrets or
  connected to ChatGPT without a separate, explicit production-enablement approval (see TASK-065's
  acceptance criteria) — this decision authorizes building and locally testing a candidate, not
  exposing it.

### MCP stock-state scope addendum (2026-10-03, TASK-072)

The existing mealprep:write OAuth scope now authorizes both cooked-meal mutations and the two
reviewed pantry stock-state mutations (mark out of stock and mark in stock). A separate pantry
scope was rejected for this single-account Worker because it would force a new OAuth link while
adding no owner boundary. This does not widen the domain contract: MCP remains a thin adapter over
the canonical operations, accepts stable ids only from the inventory read tool, and exposes no
quantity, add/consume-stock, item-creation, or generic mutation tool. The pantry mutation stays
within D-082's one-collection rule; the app reconciles grocery-list receipts and staple rows on its
next open rather than MCP writing shopping state.

### MCP absolute-count addendum (2026-10-04, TASK-073)

set_inventory_quantity is the one counted-quantity MCP tool and extends the TASK-072 statement
above that MCP exposes no quantity tool. It stays under the existing mealprep:write scope. Its
contract is deliberately narrower than REST inventory.setQuantity: an ABSOLUTE count ("I have 7")
for an existing, non-staple row, quantity strictly > 0, with a mandatory expectedUnit precondition
(exact match to the stored unit, never persisted, never a replacement) and no replacement unit. The narrowing
lives in one additive wrapper, setCountedQuantity() in operations/inventory.js, which delegates
to the unchanged setQuantity(); mcp.js holds no classification. Zero is refused, not translated:
"none left" is mark_out_of_stock. Staples (tracked by stock level) and unclassifiable rows
(ambiguous) are refused rather than given invented counted semantics. The row's stored unit is
preserved and asserted because setQuantity() can relabel a unit without conversion (500 g -> 500 kg) and the
bridge's unit helpers make unsafe chat assumptions (cup = 240 g, pieces = 100 g); no conversion
engine is added. Delta semantics (bought / used / add N) remain future, separate tools.

### Ready-food source/freshness addendum (2026-10-07, TASK-075)

shared/readyFoodContract.js is the single source for the optional ready-food source enum
(leftovers, takeout) and the app's existing default shelf lives (3 fridge days, 90 freezer
days). The classic-script app and the Worker consume that same file. record_ready_food may carry
the optional source; when supplied, the Worker stores it and the canonical freshness defaults.
When omitted, source and freshness remain unknown as before. The operation still writes only
cookedMeals; it records neither a restaurant meal nor a consumption fact. No OAuth scope or
revision/write semantics change.

### Conversational stock-consumption addendum (2026-10-08, TASK-076)

`consume_stock` is the explicit existing-item pantry delta tool. It accepts a stable id, a positive
delta, the unit used for that delta, and the observed document revision. It does not ask the model
to compute an absolute remainder or call `setQuantity()`. The pure unit helper permits exact
same-unit arithmetic and only unambiguous metric scaling (`g`/`kg`, `ml`/`L`); it rejects unknown
units, aliases, mass/volume and count/mass conversions, and all fallback factors. It is separate
from TASK-073's absolute `set_inventory_quantity` contract.

Partial numeric consumption remains limited to explicitly non-staple rows because the existing
canonical model tracks staples by stock level and excludes them from counted quantity updates.
Exact staple depletion follows the existing `markOutOfStock()` policy and marks the staple empty;
non-staple exact depletion follows canonical removal/tombstone behavior. Partial or ambiguous
staple consumption fails safely. The single existing `mealprep:write` scope covers this pantry
command without an OAuth change; the write remains limited to pantry, the required pantry deletion
tombstone, and revision metadata. No add-stock, item creation, shopping, ready-food, or history
behavior is introduced. This addendum supersedes only the TASK-073 note that delta consumption
remained future work; its absolute-count rules remain unchanged.

Supersedes: nothing. Extends the platform choice `workers/recipe-import` already established;
does not revisit or reverse D-058's caution about scheduled/always-on backends, because this
bridge is not one.

### Implementation addendum (2026-09-27, TASK-065 candidate)

Four mechanical-detail judgment calls the original decision didn't specify, recorded here per
TASK-065's "use judgment consistent with its stated reasoning and note the choice" instruction —
none of them change the architecture above. Two (#1 and #4) were corrected the same day after an
independent STRICT review found the initial version of each too permissive/too divergent — see
"Corrections after independent review" immediately below for what changed and why; none required
a STOP, and none reopened the architecture itself.

1. **Pantry staple classification is a three-way call: `staple`, `non-staple`, or `ambiguous`.**
   The bridge reproduces app.js's `isStaple()` as far as it can without `INGREDIENT_DB`: explicit
   `staple === true`/`staple === false` first, then the same category-only fallback the client
   uses (`staple !== false && category === 'pantry'`). What it cannot reproduce is the client's
   middle step — an `INGREDIENT_DB` name lookup that can mark a record staple regardless of
   category. A record with no explicit flag and a non-`'pantry'` category is genuinely unprovable
   server-side, so it classifies as `ambiguous`; the destructive `mark-out-of-stock` operation
   refuses an ambiguous record (`422 ambiguous`) rather than risking a tombstone on what might
   actually be a staple. (Corrected from an earlier, narrower version — see below.)
2. **`consume`'s exact-remainder path and `finish` write the `cookedMeals` tombstone explicitly
   and immediately**, rather than relying on `removeCookedMeal()`'s own behavior (which is just an
   array filter — the client's tombstone is written later, by `recordLocalDeletions()`'s baseline
   diff across the NEXT `saveToFirestore()` call, a mechanism with no bridge equivalent since each
   Worker request is stateless). This preserves D-071's actual cross-device invariant rather than
   the specific code path that happens to produce it client-side — the same treatment TASK-065
   already specifies explicitly for pantry's mark-out-of-stock.
3. **`ready-food/record` never deducts pantry ingredients**, unlike `_doMarkCooked()` client-side.
   Deducting would require one write to touch both `pantry` and `cookedMeals`, which decision
   point 4 above forbids. Recorded as an intentional scope narrowing.
4. **`cookedDate` on `ready-food/record` is a REQUIRED, caller-supplied `YYYY-MM-DD` local
   calendar date** — never derived by the Worker. A stateless server has no caller-timezone
   concept to borrow, so instead of guessing (the earlier version used the Worker's own UTC date),
   the contract makes the calling client responsible for resolving what the human meant by
   "today"/"yesterday" before issuing the command. (Corrected from an earlier, UTC-guessing
   version — see below.)

Full reasoning for each: `workers/conversational-bridge/README.md` "Known, recorded judgment
calls."

#### Corrections after independent review (2026-09-27, same day)

An independent STRICT review of candidate `9961521` confirmed the architecture, auth model,
concurrency model, and every other mechanism sound, and found two of the four judgment calls
above needed correction before approval — both fixed in the immediate next candidate, on top of
`9961521`, without touching anything the review had already confirmed:

- **Staple classification was too narrow.** The first candidate used `staple === true` only,
  meaning ANY record without the explicit flag — including ones the real app treats as staples via
  its category fallback, or via an `INGREDIENT_DB` entry — would take the destructive
  mark-out-of-stock path. Live seed-data evidence made the risk concrete: `Garlic (Bawang)` and
  `Evaporated Milk` in `INGREDIENT_DB` are `isStaple: true` with category `Vegetable`/`Dairy`, and
  at least two active `app.js` pantry-creation call sites store `staple: undefined` outright for
  an unmatched custom ingredient — this is common, not a rare edge case. Fixed by adding the
  category-only fallback (matching the client) plus the new `ambiguous` classification (using the
  contract's already-reserved `ambiguous` error code) for the residual gap that only
  `INGREDIENT_DB` could resolve, which the bridge refuses rather than guesses on.
- **`cookedDate` used the Worker's own UTC date.** Since nothing is deployed and no client exists
  yet to have a compatibility obligation to, the review directed an outright contract correction
  rather than preserving the divergence: `cookedDate` is now required on `ready-food/record`,
  caller-supplied, and validated as an exact, real `YYYY-MM-DD` date.
- Two low-severity findings were also corrected: malformed (syntactically invalid) JSON now
  returns `400` per TASK-065's contract (previously conflated with `422` domain-validation
  failures), and the 8 KB body-size limit — implemented since the first candidate but untested —
  now has dedicated regression coverage (both a truthful oversized `Content-Length` and an
  unbounded streamed body with no declared length).
- A test-count reporting error in the first candidate's `TEST_REPORT.md`/`CHANGELOG.md` (claimed
  9/7/18/21/5 = 60; the runner actually produced 8/7/16/23/5 = 59) was corrected to the runner's
  own numbers rather than hand arithmetic — see `TEST_REPORT.md` for the current, fresh count.

Verify: workers/conversational-bridge/src/index.js contains "requireBearerToken(request, env);"
Verify: workers/conversational-bridge/src/auth.js contains "export function constantTimeEqual"
Verify: workers/conversational-bridge/src/firestore.js contains "currentDocument.updateTime"
Verify: workers/conversational-bridge/src/operations/inventory.js contains "isStapleRecord(p) {"
Verify: workers/conversational-bridge/src/operations/inventory.js contains "function classifyStaple(p) {"
Verify: workers/conversational-bridge/src/operations/readyFood.js contains "TOMBSTONE NOTE (D-071)"
Verify: workers/conversational-bridge/src/operations/readyFood.js contains "function validateCookedDate(value) {"
Verify: workers/conversational-bridge/src/errors.js contains "export class AmbiguousError"
Verify: workers/conversational-bridge/src/errors.js contains "export class MalformedBodyError"
Verify: workers/conversational-bridge/README.md contains "Production enablement checklist"
Verify: package.json contains "test:bridge"

## D-083 — Reliability Recovery V1 Phase 1: stage imports and explicitly revive backup records
Date: 2026-11-06 · Status: Candidate; independent review PASS, owner integration pending
Context: The November 6 audit reproduced executable imported grocery categories, imports which
mutated state before rejecting a malformed plan, backups missing cooking history/prep state, and
restored records deleted again by retained tombstones. Owner explicitly assigned these repairs.
Decision: Validate provided JSON structures, prepare a detached snapshot, require the safety backup,
then commit through saveData(). A local-save failure restores pre-import runtime data. Render imported
grocery text with escapeHtml() and ids with JSON serialization plus HTML escaping. Include cookHistory
and prepModeSession in internal backups, without changing export 1.6. Restore explicitly revives only
records present in each restored collection, keeps their identity/history, and clears only matching
tombstones. Preserve all other deletion evidence and canonical append-only consumption unions.
The transaction conflict filter uses the existing D-020 updatedAt comparison, so an older remote
marker cannot undo explicit restore intent; a later deletion still applies. MASS_DELETE_GUARD,
ordinary cooked-meal deletion behavior and the Life Ledger schema remain unchanged.
Trade-off: Malformed provided structures are rejected rather than partly applied. Legacy missing
fields remain optional. This does not repair general concurrent decrements, the single backup slot,
exported-history coverage, stock math, account isolation or any Phase 2 work. No production writes,
merge or deployment are authorized by this decision.
Verify: app.js contains "function prepareSnapshotChange(data, restoring)"
Verify: tests/reliability-recovery-v1.spec.js contains "stale conflict markers lose while later deletions win"


## D-084 — Phase 1 release hardening: inert imported output and cloud-ready Restore
Date: 2026-11-06 · Status: Candidate; independent review PASS, owner integration pending
Context: The Phase 1 reviewer documented raw imported recipe/storage/hack HTML and handler
surfaces, and offline restoration losing history/session when a stale cloud document loads.
Decision: Escape imported text and attribute output without rewriting stored values. `escJAttr()`
combines JavaScript string escaping and HTML escaping, including line terminators, only at HTML
handler sinks; the separate CSS-selector use of `escJ()` remains unchanged. Storage/hack CRUD
retains strict numeric/string id types through JSON literals plus HTML escaping. Hack grouping
uses a null-prototype map. Existing arithmetic serving controls coerce the plus operand to a
number, preventing imported string concatenation into executable handlers.

Local backups have no account owner; automatically preferring their scalar fields at future
sign-in would risk account contamination. `canRestoreBackup()` instead requires an online,
signed-in account with its cloud read completed and a transaction-capable client. The same uid
and eligibility are checked again immediately before restore mutation. Refusal changes neither
runtime data, primary storage nor backup. An unconfirmed cloud save is explicitly local-only,
retains the backup and directs retry before sign-out/reload. Clear confirmation discloses the
online/signed-in Restore restriction.

Trade-off: Guest/offline users must sign in and reconnect to Restore. Network failure after the
eligibility check can still leave a local-only result; the retained backup is the retry source,
not an account-bound automatic sync guarantee. No new persisted field, schema, dependency,
framework, account-isolation redesign, export change or Phase 2 is introduced.
Verify: app.js contains "function escJAttr(str)"
Verify: app.js contains "function canRestoreBackup(userId)"
Verify: tests/release-hardening.spec.js contains "offline backup survives stale-cloud sign-in"


## D-085 — Home Favorites and explicit Air Fryer equipment
Date: 2026-11-06 · Status: Candidate; independent review PASS, owner integration pending
Context: Owner requested exactly two small improvements: direct access to favorite recipes on
Home and a real Air Fryer cooking-method option, without inventory/shopping/sync/MCP changes.
Decision: `renderHomeFavorites()` derives every strict favorite from AppState.recipes and uses
existing picker card styles, read-only recipe details, favorite toggle and Add to Plan action.
Home contains a visible section outside the collapsed ideas panel. `renderRecipes()` refreshes
that section after recipe/favorite changes; `renderDashboard()` populates it on Home entry and
existing plan refresh. No favorite registry, synced state or collection is added. Names/categories
and handler ids use existing escaping. Already-planned favorites retain duplicate prevention.

Add only the explicit air-fryer slug to the existing equipment vocabulary and a primary method
chip. Existing form generation, normalizers and generic recipe persistence/import/export retain
it without a schema/export-version change. Pasted Equipment metadata uses the same vocabulary.
No oven inference, sample backfill, inventory/shopping/sync/MCP behavior or recommendation ranking
is changed. Zero-match guidance and empty-library chip hiding follow the existing method policy.

Trade-off: Favorites are all visible as requested, so a large favorite library makes Home longer.
Air Fryer is opt-in; users must tag existing recipes. Older clients with the previous equipment
vocabulary cannot recognize the new slug until refreshed. Real-device checks remain a human gate.
Verify: app.js contains "function renderHomeFavorites()"
Verify: app.js contains "{ id: 'air-fryer', label: 'Air Fryer', icon: '🍟' }"
Verify: tests/home-favorites-air-fryer.spec.js contains "review Air Fryer respects favorites and category conjunction"

## D-086 — Flexible Food System V1: availability truth is a read-path concern first
Date: 2026-11-25 · Status: Accepted (owner approval of FFS-V1 wave 1); implementation TASK-080
Context: Every FFS-V1 feature (Cook Now, no-plan grocery, Balanced Plate hints) answers "do we
have it?". The 2026-11-06 audit (F1/F2) showed that answer is wrong: 0-qty, empty and expired lots
count as stock, and raw substring matching lets "Rice" satisfy "Rice Vinegar".
Decision: Introduce two pure helpers, `ingredientNamesMatch()` (normalized equality, whole-word
token subset with a shared head noun, or an INGREDIENT_DB alias — never raw substring) and
`pantryLotAvailable()` (empty / qty ≤ 0 / past-date non-staples are not available; null quantity
stays "unknown = available"). Route display/suggestion read paths through them. Stock WRITE
paths (`findPantryMatch` used by `deductIngredientsForRecipe`, quantity merge, staple replenish,
the conversational-bridge worker) are deliberately untouched: they are red-zone and get their
own solo High-risk task later (audit F3/F4/F9). No stored record is modified.
Consequence: the app may show slightly FEWER items as available than before; that is the intended
correction. Deduction and display can briefly disagree on fuzzy matches until the deferred write
task aligns them — documented, accepted.
Update 2026-12-26 (AP-MP-20261226-175): cook deduction and the pre-cook missing check are now
aligned. `findPantryMatch()` uses `ingredientNamesMatch()`, preferring the exact name, then the same
name in another form, then a looser match. Quantity merge, staple replenish and the
conversational-bridge worker keep their own rules. Because writes now share the read rule, its alias
and trailing-unit-word matches also deduct stock (see the task's CHANGELOG entry).
Owner gate: all FFS-V1 tasks land at `approved` (held). Nothing merges to `main` or deploys
without explicit owner approval (owner instruction 2026-11-25).

Addendum (2026-11-26, TASK-086): "past-date" in `pantryLotAvailable()` means a PRINTED date only.
Estimated windows (purchase date + shelf life, which ignore freezer/canned storage) are a food-
safety "check it" signal per D-087 and never remove a lot from availability. Found in the TASK-085
preview: frozen chicken and canned goods were reported missing, so Fill the gaps suggested
rebuying them. Display of estimates (Fridge badges, Home Attention, Stock Health) is unchanged.

Addendum 2 (2026-11-26, TASK-087, owner approval of finding A): Cook Now counts REQUIRED lines
only. A line is optional / serving / water by its own wording ("(optional)", "for serving",
"for garnish", plain water) and never blocks, but missing optional lines are still shown. Salt,
pepper and spices stay required: no assumed pantry, so a missing essential is never hidden.
"A or B" lines are satisfied by any alternative. A third tier, "Cook with a swap", covers lines
met only by a same-head-noun variety ("Brown rice" ↔ "Jasmine Rice"); a swap never counts as
"have". `ingredientNamesMatch` gains an identity-modifier guard (evaporated / condensed / coconut
/ almond / oat / soy / peanut / sour …) so "Milk" no longer matches "Evaporated Milk", and a rice
family rule so white / steamed / cooked / short-grain rice match any rice in stock.

## D-087 — Inventory staleness is per food class and split into three independent signals
Date: 2026-11-25 · Status: Accepted (owner decision); implementation TASK-081
Context: The first FFS-V1 proposal suggested a universal 60-day "stale" cutoff. The owner rejected
it: a 60-day-old jar of soy sauce and a 60-day-old bag of spinach are not the same problem, and
"record is old", "food may be unsafe" and "printed date has passed" are different facts.
Decision: Classify each record as perishable, frozen, pantry-staple, condiment or cooked-meal
(`STOCK_CLASS_RULES`) and evaluate three signals separately, never merged into one verdict:
(1) expiration — only an ACTUAL printed date in the past; (2) food safety — an ESTIMATE from age
vs class guidance, worded as "check it", never "unsafe"; (3) data staleness — record confidence,
days since update vs a per-class review interval (`STOCK_REVIEW_POLICY`). Consistency problems
(0/negative/null quantities, mixed units, duplicates, empty staples) are reported separately.
Rules: the report is read-only. Records are NEVER deleted or changed automatically. Any future
cleanup requires (a) an explicit owner request, (b) a full backup preserved first (app JSON export
or a bridge read snapshot stored outside the public repo), (c) its own reviewed task.
Cooked meals are read, never written, by this feature (ChronaSense ledger contract).

## D-088 — Expired, Check and Stale are separate; only Expired can be bulk-removed
Date: 2026-11-26 · Status: Accepted (owner approval of finding B); implementation TASK-088
Context: The TASK-085 preview showed Home Attention offering "Remove expired (9)" for frozen
chicken and canned tuna whose only "expiry" was an estimate (purchase date + category shelf
life). The confirm dialog did not name the records. Owner: never delete records solely because of
estimated shelf life or staleness; food of uncertain safety needs confirmation before it is
recommended; bulk deletion needs explicit confirmation naming the records; distinguish best-before
from safety expiry where possible.
Decision: One pure classifier, `pantryDateSignal()`, yields Expired (printed use-by/expiry past,
or a cooked meal past its fridge safety window), Check (perishable estimate past, printed
best-before past, frozen cooked meal past its quality window) or Use soon. Stale stays a Stock
Health signal only (D-087). Only Expired records can be bulk-removed, and the confirmation lists
every record by name. Check items get per-row "Still good" (existing keptOn, today only) or
"Toss" (single explicit removal). A perishable in Check is flagged "check first" in Cook Now until
the user says Still good. Frozen, pantry-staple and condiment estimates never reach Home at all.
New optional pantry field `printedDateKind` ('use-by' | 'best-before'), user-set only; absent
means use-by, so existing records behave exactly as before. No migration, no automatic writes.
Rules: tombstone / snapshotIdBaseline / saveData sequences and the MASS_DELETE_GUARD are not
changed. Red zone (D-032): lands `approved`, held for the owner.

## D-089 — Fridge safety limits for animal protein cannot be overridden by "Still good"
**Date:** 2026-11-26 · **Task:** TASK-090 (B1, B2, B3) · **Status:** accepted, held for owner acceptance

**Context.** The final verification round found raw fridge meat, poultry and seafood past their
window in the Check bucket, where one "Still good" tap (a look/smell judgement) made them
cookable. The owner's rule: visual inspection or smell alone must not override an established
food-safety limit.

**Decision.** `FRIDGE_SAFETY_LIMITS` holds food-specific refrigerator limits taken from the FDA
Refrigerator & Freezer Storage Chart / FoodSafety.gov cold storage chart, at the conservative end
of each range: poultry, ground meat, raw sausage, variety meats and seafood 2 days; whole cuts
3 days; cured/processed 3–7 days; cooked leftovers 4 days. A lot past its limit, or with no bought
date, is Expired with a `safety` reason: unusable, not restored by Keep/Still good, and never in a
bulk-removal set (per-row Remove only). The clock is `purchaseDate`, never `updatedAt`. There is no
thaw date in the data, so a lot moved from the freezer counts from purchase (conservative) and the
user is told to set the bought date to the day it went in the fridge. Eggs stay an estimate.
Shop rows consolidate equivalent needs (same identity guards as matching) only when units are
compatible; incompatible ones stay separate with a visible note. Empty staples restock like Low.

**Why.** Lost safety is not reversible; a conservative false "do not use" costs one edit. Bulk
deletion stays limited to printed and actual-cook dates (D-088) so no record is removed on an
estimate.

## D-090 — After FFS-V1: application feature scope frozen; PROP-041 Phase 1 only

**Date:** 2026-11-26 · **Tasks:** TASK-091..096 · **Decided by:** owner (chat)

**Decision.** FFS-V1 is accepted. The application's feature scope is frozen while the household
establishes its food system through everyday use: no new app features, screens or rules. Only
PROP-041 Phase 1 is approved (safety and reliability of chat writes), plus routine test
maintenance. The one app-side change allowed is moving the pure food-safety rules into
`shared/foodSafety.js` unchanged, so the app and the Worker share one rule set.

**Why.** Real use should drive the next changes, not more features. Chat already writes to the
household inventory, so its safety gaps (audit C1-C3, duplicate writes, unrecoverable removals) are
fixed first. A second copy of the safety rules in the Worker would drift; a shared classic script
(the `shared/readyFoodContract.js` pattern) keeps one source without a build step (D-001).

**Consequences.** BQ-030/031 (TASK-083 follow-ups, TASK-084) are frozen. PROP-041 Phases 2-3 need a
new owner approval. Phase 1 lands `approved` (held); nothing deploys without the owner.

**Addendum (TASK-095, `undo_request`, 2026-11-27 — Claude standing in for Codex).** Four
non-obvious choices:
1. **Eaten food cannot be undone from chat.** A `consume_ready_food` request appends a
   `mealConsumptions` fact. The ledger contract (LEDGER_CONTRACT.md, MEAL_LEDGER_SOURCE_CONTRACT_V1)
   makes facts append-only with a closed six-field schema and `portionsConsumed` 1..99, so a fact can
   neither be deleted nor offset by a negative/compensating fact. Restoring the portions alone would
   leave a fact for food that was never eaten. Its undo is refused (`undo_not_supported`); the user
   corrects portions in the app.
2. **Every restored record gets `updatedAt` = the undo time,** not only revived ones (D-083 restamps
   revived records). Otherwise a stale synced copy carrying the request's newer `updatedAt` would win
   the app's D-020 merge and silently redo the change.
3. **A revived record's tombstone is deleted** even if `before.deletions` recorded an older value for
   it (the app's restore clears matching tombstones, D-083); every other tombstone entry the request
   touched returns to its prior value exactly. A record the request ADDED (a ready-food batch) is
   removed with a fresh tombstone (D-071), and only while no meal-consumption fact names it.
4. **A refused undo writes nothing, not even its own record**, so `undoRequestId` is not spent and a
   retry re-evaluates. Only an applied undo is recorded (replay-safe like every chat write); a second
   undo is refused through `undoneBy` on the original record, written in the same commit under that
   record's `updateTime` precondition.

## D-091 — Shared food-safety core: default-path rules for the Worker

**Date:** 2026-11-27 · **Tasks:** TASK-091, TASK-092 · **Decided by:** Claude (owner-approved Phase 1 scope)

**Decision.** `shared/foodSafety.js` (globalThis `MealPrepFoodSafety`) is the only definition of the
food-safety rules. The app passes its own `todayISO()` and `inferStorage` (with `PANTRY_KNOWLEDGE`)
through thin wrappers, so its verdicts are unchanged. Without a storage hook (the Worker), a lot
with no `storage` whose exact name has no INGREDIENT_DB storage is `unknown` and never usable. A
missing or malformed `today` throws instead of guessing a day. For chat, `usable` is stricter than
the app in one case: an item whose status is `expired` or `unknown` is never usable, even when the
app keeps it available (a staple past its printed use-by, TASK-091 finding F2). `app.js` now
depends on `shared/foodSafety.js` at load time; the file is in the service-worker cache list.

**Why.** One rule set cannot drift. Unknown safety must never read as safe (PROP-041 principle).
The app's behaviour is frozen (D-090), so the stricter chat rule lives only in the Worker.

## D-092 — PROP-041 on the free Spark plan: logical 30-day expiry, no TTL deletion; Phase 2 D1-D3

**Date:** 2026-11-27 · **Tasks:** TASK-093, TASK-095 (no code change), TASK-098..101 · **Decided by:**
owner (Spark plan, no paid services) + Claude (implementation, owner-delegated)

**Decision 1 — no TTL.** Firestore TTL requires billing; the owner keeps the Spark plan. The
`mcpRequests` records are kept, not deleted. The 30-day rule is enforced logically by the code that
already exists: `undo_request` refuses at or after `expireAt` (`undo_expired`); a retried
`requestId` older than 30 days still replays its stored answer (never re-applies), which is stricter
than TTL. Nothing deletes records automatically (owner rule). Size: about 1-3 KB per chat write, so
years of household use stay far inside the free 1 GiB. If cleanup is ever wanted it is a manual,
owner-approved step after a backup, never a scheduled job. `expireAt` stays on every record so a TTL
policy can be switched on later without a migration.

**Decision 2 — Phase 2 D1-D3** (owner-delegated, reversible):
D1 an item recorded without an amount becomes a staple with a level, or a counted item, only on the
user's explicit words, one item per request, undoable; D2 preparing or cooking deducts raw
ingredients only when the user names them; D3 storage is inferred like the app and stated back,
except raw meat, poultry and fish, where chat asks.

**Why.** No paid service, no deletion job, no loss of the 30-day guarantees. D1-D3 keep every change
explicit, visible and undoable.

## D-093 — Chat-registered food the ingredient list doesn't know must declare its food type

**Date:** 2026-11-28 · **Task:** TASK-099 · **Decided by:** owner (chat: "Ask what it is"), after six
STRICT review rounds each found new raw-meat names that word lists missed ("Cream dory", "Luncheon
meat", "Vegetarian-fed chicken thighs", "Raw chicken (jarred sauce)").

**Decision.** When `add_pantry_item` gets a name that is not an exact or alias `INGREDIENT_DB` entry,
the call must carry `foodType`, one of: `raw-meat`, `raw-poultry`, `raw-seafood`, `cured-meat`,
`cooked`, `produce`, `dairy`, `eggs`, `bread-grain`, `pantry`, `condiment`. There is no "other" and
no default: chat states the type when the user's words make it plain, and otherwise asks the user.
Missing `foodType` → `needs_food_type` refusal (zero writes, requestId unspent). Safety rules follow
the declared type; the bridge's name word lists may only make a lot STRICTER, never looser. A
declared non-safety type whose name still reads as raw meat/fish to the bridge is refused
(`food_type_conflict`, ask the user). The type is stored on the record as `foodType` (the app ignores
it; its category and shelf life are set from the type so the app's own read is as close as it can be
under the D-090 freeze). Reads apply the declared type's fridge clock together with the shared and
name clocks, taking the strictest.

**Why.** Free text cannot be classified safely by enumeration; one question for an unfamiliar item
is cheaper than raw meat on the counter. Known names keep working with no extra question.

## D-094 — Storage history, thawing and preparation state; word lists frozen

**Date:** 2026-11-29 · **Tasks:** TASK-103 (history + thaw), TASK-100 (preparation state), TASK-104
(household scenarios) · **Decided by:** owner (chat, "Continue Autonomous Execution", 2026-11-29); the
field design below is Claude's (tech lead), reversible.

**Owner rules.** Do not automatically refuse food frozen and thawed on the same day. Apply safety
rules from food type, storage history, thawing method and the relevant dates. Freezing must not erase
earlier unsafe storage history or reset purchase dates. Unknown or conflicting safety information
fails conservatively. Classify by explicit food type and preparation state: raw ingredients,
prepared-but-raw ingredients and cooked ready-to-eat food. Guide cooked dishes into ready food; do not
permanently hold confirmed cooked leftovers to raw-meat limits, but keep today's conservative
behaviour until a safer, consistent path is independently verified. Stop growing ingredient-name word
lists; prefer confirmed classifications, structured validation and class-level regression tests.

**Decision (design).**
1. `purchaseDate` never changes on a freeze, thaw or preparation. This replaces the TASK-099 thaw
   restart (`thawedToday` set `purchaseDate` to today).
2. A pantry lot may carry storage history, written by the bridge only (the app keeps unknown fields):
   `fridgeDaysUsed` (whole fridge days already used before the current fridge stint, summed over all
   earlier stints), `fridgeSince` (YYYY-MM-DD, start of the current fridge stint), `frozenOn`
   (YYYY-MM-DD, start of the current freezer stint) and `thawMethod` (`fridge` | `cold-water` |
   `microwave`, set on the latest thaw).
3. Fridge clock with complete history (`fridgeDaysUsed` a whole number >= 0 and a valid `fridgeSince`):
   days used = `fridgeDaysUsed` + days since `fridgeSince`, against the same D-089 limit. A
   `cold-water` or `microwave` thaw must be cooked that day: usable on `fridgeSince` only, expired from
   the next day, and never refrozen raw. A lot whose `fridgeDaysUsed` already reaches its limit is
   expired ("unsafe before freezing") and stays so. Incomplete or invalid history falls back to the
   purchase-date clock (conservative). A printed use-by still applies.
4. Freezing: fridge -> freezer adds the current stint to `fridgeDaysUsed`, sets `frozenOn`, clears
   `fridgeSince`; an expired safety lot cannot be frozen; a lot registered straight into the freezer
   with an earlier bought date needs `fridgeDaysBeforeFreeze` from the user. Thawing: freezer ->
   fridge sets `fridgeSince` to the thaw day and `thawMethod`; a lot with no recorded `frozenOn`
   (frozen in the app, or before this change) needs the user's `fridgeDaysBeforeFreeze`
   (0 = frozen the day it was bought), else `needs_storage_history`. Same-day freeze then thaw is
   allowed.
5. `shared/foodSafety.js` reads the history fields when present, so the app and chat give the same
   answer for a chat-thawed lot. Records without these fields behave exactly as before (parity
   fixture unchanged). No app UI or app write path changes (D-090): a freezer -> fridge move made in
   the app still counts from purchase.
6. Preparation state. The pantry holds raw and prepared-but-raw lots (`prepared: true`: marinated
   chicken, minced garlic). A prepared-raw lot takes the strictest class and the most-used fridge
   history of its raw inputs (preparing never restarts a clock). Cooked ready-to-eat food (cooked
   dishes, cooked rice, leftovers) belongs in ready food: `add_pantry_item` with `foodType: 'cooked'`
   is refused `use_ready_food`, pointing to `record_ready_food`. An existing cooked pantry lot keeps
   today's conservative clock until it is moved with `record_ready_food` + `consume` (TASK-100), with
   a cook date no later than the lot's own date; after the move the ready-food cooked rule applies.
7. The bridge's ingredient-name word lists are frozen. New failures are fixed with declared type,
   preparation state and structured validation, and covered by class-level tests (every food type x
   storage x transition), not by adding names.

**Why.** Each thaw used to restart the clock, so freeze-thaw cycles could extend fridge time without
limit and hide days already used. Counting used days keeps the history; a missing history is asked
for, never assumed. Reading the same fields in the shared rules keeps one answer for app and chat.
Ready food already has a cooked-leftover clock, so routing cooked food there removes the raw-clock
friction without loosening any raw lot.

**Addendum (2026-11-29, Claude as tech lead, after TASK-103 STRICT review 1).** Three clarifications
inside the owner rules ("freezing must not erase history"; "unknown or conflicting information fails
conservatively"):
- A fridge stint that began with a thaw counts at least 1 day when the lot is refrozen, even if it is
  refrozen the same day. Otherwise thaw-then-refreeze cycles on one day add nothing and fridge time is
  unbounded again. A lot bought and frozen the same day still adds 0.
- `unsafe-before-freeze` applies when `fridgeDaysUsed` is greater than the limit (`>`), matching the main
  clock, where a lot with exactly `limit` days used is still usable that day with 0 left. ("Reaches" in
  item 3 above means "goes past".)
- Conflicting history is read strictly: a recorded `fridgeDaysUsed` is never lowered by a user's
  count (the user's count for an unrecorded stint is added to it); a lot whose `purchaseDate` is later
  than its `fridgeSince` or `frozenOn` reads the stricter of the history and purchase-date clocks; an
  undo that would put a thawed lot back in the freezer after fridge days have passed since the thaw is
  refused; a raw lot whose last thaw was `cold-water` or `microwave` is never thawed again raw, even if
  the app refroze it.

## D-095 — Pantry concurrency uses confirmed read baselines, never whole-record timestamp winners

Date: 2026-12-02 · Status: Active for TASK-109 development candidate; production remains held.
Owner authority: bounded D-090 exception for release blocker R1 only.

Context: `mergeCloudConflict()` preferred the whole local pantry record when a transaction read
newer chat stock/thaw state. An unrelated app save could restore consumed quantity and erase thaw
history. Whole-record timestamp precedence would still discard legitimate concurrent edits to
different fields. Realtime replacement and cached sign-in LWW could bypass a transaction-only fix.

Decision: Pantry alone uses `mergePantryCopies()` against the last actual account-scoped cloud read
(`pantryCloudBaseline`). Stock quantity, tracking level/staple, identity/classification, shelf/printed
dates, storage and history fields form one group. Every other field is its own group. If one side
matches the baseline, use the changed side; identical changes dedupe; disjoint groups merge. Different
changes within a group fail closed with the existing visible error path. There is no automatic winner
for different duplicate lots without a baseline, including after an offline restart. Timestamp-only
differences do not conflict. No persisted field, collection or migration was introduced.

The selected stock/history source retains `updatedAt` so merging other metadata cannot invalidate
accepted `historyAt`. D-020 tombstones retain their strict item-newer-than-marker rule, including
timestamp-only restores of identical content. A confirmed explicit marker clear on either side is
retained, preserving import/restore intent; an ambiguous restore with competing stock/history fails
visibly. Root-version equality does not bypass pantry reads or deletion reconciliation. Transaction
attempts use detached snapshots, reread cloud every retry, and never mutate live state speculatively.
Completion replays pending local edits against the submitted snapshot; conflicting late edits remain
local and retain the previous baseline for retry. Older completions cannot regress accepted versions.
Sign-in and realtime use this same policy before replacement; old-account reads/listeners/completions
cannot apply pantry to another account. Local persistence retains successful reconciliation.

Trade-off/recovery: an old cache has no durable edit baseline. Legitimate ambiguous offline changes
require comparison rather than an invented timestamp winner. The error tells the user to export a
backup, compare the named lot on the other device, make both copies agree and retry. Existing pantry
editing resolves ordinary quantity differences; existing export/import can retain and reconcile
complete history-bearing records when those fields need comparison. The regression suite proves
ordinary cached sign-in/additions, same-session offline edits and explicit comparison/edit recovery.
No conflict automatically deletes either side, creates a new inventory identity or rewrites safety
history to manufacture agreement.

Scope: pantry supersedes the whole-record precedence parts of D-004 and the sign-in LWW policy only.
Recipes, cooked meals and unrelated fields keep their existing merge contracts. Immutable
`mealConsumptions`, full-record bridge undo checks, deletion namespaces, `MASS_DELETE_GUARD`,
read-before-write and `saveData()` dual persistence remain in force. A merged app notes edit still
causes bridge undo's full-record comparison to refuse overwriting it.

Verification: `tests/concurrent-pantry-save.spec.js` exercises real save/load/transaction/realtime
boundaries with synthetic SDK mocks and literal expectations; the original R1 release assertion is
unchanged. R2 is a separate outstanding release gate until TASK-110 is verified and reviewed.

Rework addendum (STRICT Spec review of candidate `100ab2d`, 2026-12-02): the original candidate
missed a cache write made by another tab during an awaited cloud read, and recorded disappearance
tombstones only after the online/cloud-ready save guards. Both could silently lose legitimate edits.
`pantryCacheBaseline` now separately tracks actual device-local cache reads/writes in memory, and
`reconcilePantryCache()` uses the same content/group rules against the newest cache before writes
and after cloud-read awaits. An unchanged stale cache cannot override memory; changed cache and
late memory edits merge only when their groups are compatible. Competing edits return a visible
`conflict` load outcome without falling back to replacing pending memory from that cache. Local
save also refuses to overwrite the other tab's conflicting copy. Cache reconciliation preserves
newer authored timestamps for identical stock (explicit restore evidence); the cloud merge retains
its coherent stock/history source policy. This is not a timestamp winner for different content.
`saveData()` records deletion intent before local persistence, including offline/pre-cloud-ready
saves, and reconnect records removals before reconciliation. The existing namespaced markers survive
reload; `MASS_DELETE_GUARD` remains conservative. No new durable field/key/collection was added.

Second rework addendum (STRICT Spec re-review of `1e84913`, 2026-12-02): guarding only the existing-
document branch left the common empty/error fallback able to erase a previously refused late
memory edit. Cache reconciliation now precedes branching on a completed cloud read, including
empty and thrown-read outcomes. `loadUserData()` adds a final common acceptance gate for every
status and unavailable-SDK paths; fallback keeps that accepted pantry/deletion bucket while other
collections retain their existing behavior. A conflict cannot become an empty-document seed.
Confirmed-empty compatible additions persist through `saveData()` locally before asynchronous
initial seeding; read errors cannot enable cloud writes. The outer load also checks its initiating
UID after awaits so an obsolete load cannot replace a new account's pending state/version or set
its readiness. This remains pantry synchronization and load cancellation, not a change to unrelated
collection merge policies.

Coordinator's concrete probe also found inherited object properties being treated as deletion
markers by the new always-on cache filter. Tombstone buckets, pantry marker unions and ID baselines
now use prototype-free dictionaries, and `ownTombstone()` reads only own keys even after JSON
round-tripping. Prototype-named string IDs therefore survive normal save and retain explicit
delete/restore evidence (including `__proto__`). Persisted JSON, namespaces and the aggregate
mass-delete guard are unchanged; this is a dictionary lookup correction, not a name exception.

The coordinator's asynchronous-ordering repro confirmed another obsolete-read boundary: a pending
version-10 getDoc could replace already accepted realtime version 12, or an old empty reply could
trigger a spurious seed. The account-scoped confirmed baseline now remembers the existing root
version it actually read/committed. Older document replies retain that newer accepted baseline.
An empty reply is suppressed only when this confirmed version advanced during its read; an old
device cache's version cannot establish that authority. Genuine initial empty reads still seed,
and the same two public-boundary cases verify subsequent unrelated saves retain the accepted thaw.


## D-096 — Ground pantry safety shares the accepted name clock; write guards retain their baseline

Date: 2026-12-02 · Status: TASK-110 development candidate; production remains held.
Owner authority: bounded D-090 exception for release blocker R2 and necessary support only.

Context: the app read unknown ground-meat names as whole cuts, cooked leftovers or dry goods,
while the bridge already applied its accepted two-day ground clock. A lot bought November 29
was therefore offered as usable by the app on December 2 although the bridge refused it. A name
containing both ground and variety meat can have a still shorter accepted limit (one day).

Decision: move the existing name classifier, normalization variants, contextual false-friend clears
and ingredient-derived rules into `shared/foodSafety.js`, with unchanged vocabulary. The bridge's
ESM exports remain a facade. The occurrence scan retains ground evidence separately from the
strictest accepted class. Existing broad ground/minced descriptors contribute contextual evidence
only when the engine also finds a raw rule; they never classify minced vegetables by themselves.
This includes ground variety meat without a meat-specific DB phrase, even with cooked wording.
For an unknown pantry name with an uncleared ground occurrence, the
public `pantryFridgeSafety` uses the shorter of that accepted rule and the original default rule,
with the existing `pantryFridgeClock`. This precedes dry-goods classification, so raw minced pork
for pasta cannot bypass its limit. Exact ingredient names/aliases retain their existing rules;
non-ground defaults remain unchanged. Cooked wording/type does not remove a raw ground pantry
clock. Actual ready food still uses `cookedDateSignal` and its separate cooked limit.

The original default rule is retained as `pantryRegistrationFridgeSafety` for ingredient-rule
initialization and bridge registration/move guards. DB-derived rules initialize after
`INGREDIENT_DB` and use that default function, never the new governing engine. The public read
always uses the governing clock. `pantryRegistrationGuardAvailable` is a write-guard baseline,
never an edible/read recommendation: it evaluates the original default rule through the same
private signal/availability algorithm. `noFridgeLimit`, `stricterNameClock` and `pastStricterLimit`
retain their prior registration, printed-date and edit refusal boundaries, including legitimate
earlier-date corrections. Tightening the public read must not implicitly authorize an old refused
write or a thaw of a raw-named lot stored with a conflicting non-safety type.

Necessary browser support: replace only the moved engine's two regex-lookbehind dependencies
with equivalent captured occurrence boundaries and original-text kidney-bean context checks.
This adds no words and avoids introducing lookbehind syntax into the browser classic script.
The frozen global export/classic script and Worker ESM loading remain unchanged.

Verification uses literal public app/shared/bridge safety expectations across ground names,
aliases/normalization, date boundaries, printed dates, storage/thaw history, stricter-class
intersections and false friends. Original release-readiness assertions and actual write/refusal,
undo, deduplication and ledger expectations remain in force. No new persisted field, migration,
feature, UX, framework, dependency, production access, billing or deployment is authorized.


## D-097 — Reuse static and synchronous work without retaining safety or authorization verdicts

Date: 2026-12-02 · Status: TASK-111 development; production held pending capacity acceptance.
Owner authority: GOAL Finish the Meal Prep Release authorizes necessary repairs, performance work,
independent review and bounded isolated Free diagnostics. Spark/Free and production holds remain.

Measured problem: the shared safety path recomputed date signals, availability, fridge clocks,
name classification and ingredient lookups for the same lot. Each MCP request also rebuilt all15
static tool definitions and JSON schemas. Batch prechecks repeatedly constructed identical Intl
formatters. Successful responses under CPU rollover did not establish10ms Free headroom.

Decision: `evaluatePantryLot` reuses the existing signal/availability algorithms. The bridge consumes
one per-lot result. `withPantryEvaluation` shares only primitive date/name/ingredient computations
within a synchronous call/fold; `finally` always releases it. Each map is bounded128 entries and
may evict, never truncate inventory. Timestamp calendar conversion remains uncached. Returned
name-rule objects are independent. No lot verdict, quantity, history, authorization or day is
retained between evaluations. Registration/write guards keep their separate accepted rules.

`TOOL_DEFINITIONS` and supported StandardJSONSchema representations initialize at module startup.
Original Zod validation remains authoritative; alternate targets retain original conversion.
Every request creates a fresh server, callbacks, dependencies/environment and authorization
context. Static schema reuse must never become a cached server, owner grant or scope decision.

Tool-only HTTP exchanges return their original streaming response. Request-local dispatch markers
distinguish actual SDK tool and discovery handlers; valid mixed legacy batches keep discovery
decoration. Pending SDK tool-handler results settle before return to preserve the existing
await-completion contract. No request preparse or SDK8KiB/classification/auth bypass is introduced.

`formatterFor` retains at most8 validated exact-zone Intl instances. It formats each supplied
instant anew; cached offsets, calendar days, invalid zones and clock results are forbidden. The
bound limits memory, not supported zones; an evicted zone is validated and constructed again.

Equivalence uses complete accepted-baseline results, malformed/history/date cases, mutation and
undo between evaluations, cache eviction, distinct registration guards, full15-tool wire/validation
oracles and concurrent authorization-context isolation. App/bridge/ledger/recipe gates and fresh
independent review are necessary but do not replace representative edge CPU/startup verification.
No persisted fields, safety vocabulary/thresholds, framework, dependency or paid service changed.

Verify: shared/foodSafety.js contains "function withPantryEvaluation"
Verify: workers/conversational-bridge/src/mcp.js contains "const TOOL_DEFINITIONS"
Verify: workers/conversational-bridge/src/mcp.js contains "await Promise.allSettled(pendingTools)"
Verify: workers/conversational-bridge/src/householdDay.js contains "const FORMATTER_CACHE_LIMIT = 8"

## D-098 — Durable Object compute, Firestore canonical; app release independent

Date: 2026-12-02 · Status: approved for development by owner FINAL BUILD DAY; production held.

The ordinary Free Worker reproducibly failed a supported1000-lot read with Error1102 after
reviewed optimizations. The owner selects SQLite-backed Durable Object compute, keeping
Firestore canonical and all safety, CAS, request ledger, replay and undo semantics.

The public entry forwards the unchanged Request to one internal single-account BridgeCompute
object. Its stub explicitly sets retry.maxRetries0. A transport failure returns sanitized503;
there is no automatic retry or local-compute fallback because a write may already have committed.
The object receives deployment bindings directly, not credentials or user identity in forwarding
headers. Each invocation gets a fresh execution adapter; provider auth/props must never persist
on shared object context. There are no object-storage writes or canonical-data migration.

The class is declared SQLite in Wrangler exports. A production rollback must account for its
namespace: restoring an older script/config alone is not namespace deletion. Preserve Firestore
and OAuth KV; retire a class only through an explicit approved deleted-class declaration after
checking dependencies. Free capacity, operational compatibility and production approval remain
release gates. The frontend does not depend on this compute path and can release independently.

Verify: workers/conversational-bridge/src/index.js contains "retry: { maxRetries: 0 }"
Verify: workers/conversational-bridge/src/index.js contains "export class BridgeCompute"

## D-100 — Request-local canonical I/O sharing for conversational inventory batches

Date: 2026-12-03 · Status: independently reviewed V2 source and bounded actual-Free capacity PASS;
production held for client synchronization repair and final release approval.
Owner authority: Meal Prep V2 explicitly authorizes request batching, reuse, necessary repairs
and architecture simplification while preserving Firebase Spark, Cloudflare Free and production.

The SDK accepts a valid100-read batch within8192bytes. Repeating token exchanges, user-document
reads and identical projections per call exceeds the Free external-fetch budget. Even shared
reads do not solve51 independent no-op request records fitting in one valid envelope.

Each handleMcpRequest owns a fresh requestIo broker. Authorization and input validation still
run for every tool. The broker waits for validated callbacks to enroll or finish, coalesces
one token exchange and initial canonical user read, batch-reads only enrolled request IDs,
and reuses read projections only for that same document, tool and household day. No owner,
authorization, canonical inventory or safety result survives the HTTP exchange. Invalid-only
and unauthorized-only exchanges perform no database work. There is no alternate canonical store.

Tools in one SDK exchange use its initial document snapshot. A successful mutation never makes
a guessed future expectedRevision eligible in another call from that exchange. User-changing
operations retain the original atomic Firestore commit: canonical patch plus create-only request
record, and the guarded original-record update for undo. The mutation queue avoids sending plans
already defeated by an authoritative successful commit or external CAS conflict. It does not
retry uncertain writes. Concurrent ledger races retain replay/hash classification; pathological
continued contention ends with explicit retryable non-success rather than spending uncommitted IDs.

Only independent recordOnly no-ops use Firestore batchWrite, with create-only preconditions and
separate per-write outcomes. These contain no user-data mutations and do not combine requests
into a new atomic household transaction. Successful siblings remain recorded when another fails.
Malformed statuses or ambiguous/missing/duplicate/unexpected batchGet results fail closed;
uncertain replies cannot be reported as durable success. Fresh conflict ledger/user reads and
their failures are shared to prevent an external error from causing an unbounded request storm.

This extends D-097's reuse boundary within a single canonical snapshot while preserving fresh
per-tool authorization/day checks. D-098 compute placement is retained; it is not a capacity PASS.
Local fetch counts and mocks do not establish real Free CPU, subrequest or memory headroom.
Actual-entry synthetic cloud proof must traverse real outgoing HTTP and verify cleanup.

Verify: workers/conversational-bridge/src/requestIo.js contains "export function requestIo"
Verify: workers/conversational-bridge/src/firestore.js contains "export async function batchGetRequestDocuments"
Verify: workers/conversational-bridge/src/firestore.js contains "export async function batchCreateRequestRecords"

## D-099 — Approved four-area household app, independently releasable

Date:2026-12-02 · Owner FINAL BUILD DAY accepted recovered Home/Cook/Kitchen/Shop prototype
and authorized implementation; production deployment remains separately gated. Supersedes
D-076/D-079 navigation and meal-prep-first ordering, retaining their applicable safety/attention rules.

Home leads with ready food and Instant Food/Quick Cook/Meal Prep choices, direct inventory
logging and compact attention. Cook defaults to Quick Cook and retains search, recipe/flavor
libraries, Plan and Prep. Kitchen uses existing ready food, prepared flavors and canonical pantry;
no prototype sample-data engine or new persisted preparation model is copied. Four primary
phone destinations use bottom safe-area spacing; section IDs and domain handlers stay stable.

Quality acknowledgements apply only to non-safety check signals. Neither a new Keep action nor
legacy keptOn may hide mandatory fridge/cooked or printed use-by expiry; direct handler calls
are guarded too. Instant view refreshes after stock changes, preserving view mode/search.

The static app releases independently of held MCP compute. App tests import the accepted bridge
pure operations from immutable9de34e3 in a temporary allowlisted fixture, not the held Worker
entry/config. Assertions remain unchanged. Preserve full Git fixture history in CI.

Rollback uses repaired pre-UI source, fresh cache generation and existing data; never restore
old unsafe readers or stale inventory. Real service-worker tests cover exact cached bytes,
offline loading, preserved pantry history and unsafe verdicts across update/rollback.

Verify: app.js contains "function renderCookHub"
Verify: app.js contains "function openKitchenSection"
Verify: app.js contains "function refreshActiveCookHub"
Verify: index.html contains "cook-navigation"
Verify: tests/app-shell-update.spec.js contains "meal-prep-v7-rollback"

## D-101 — Ready-food counts reconcile from confirmed reads and immutable facts

Date:2026-12-03 · Status: TASK118 development repair; fresh integrated review required.
Owner V2 synchronization/data-integrity goal authorizes this necessary supporting client repair.

Local-preferred whole-row merging can overwrite newer conversation counts/storage, even during
an unrelated app save. Reuse pantry's confirmed-read and cache reconciliation boundary for ready
food. Keep batch metadata coupled; do not use timestamp order as evidence of stock. Merge distinct
consumption decrements only when each copy's canonical new immutable facts exactly explain its
change from a confirmed baseline. Validate aggregate consumption before handling missing rows:
two final-serving removals cannot consume more than existed. Matching fact identities dedupe.

Unknown baselines require visible retention rather than inferred counts from initialPortions.
Even identical remaining counters cannot be accepted with different relevant fact sets when both
copies make a claim. Pure new local batches remain addable. Unrelated historical collisions retain
accepted canonical facts and exact conflict evidence through the existing ledger protocol; they
must not block a different unchanged batch or be used to manufacture a decrement.

Transactions, load, same-version realtime, in-flight edits, restart/cache and tombstones share this
rule. Preserve original authored stamps, existing import/export shape and canonical fact schema.
Old app/rollback readers lack this safeguard and are not post-V2 fallback targets. Stop bridge
traffic on a release mismatch, retain canonical data and repair from the reviewed client floor.

Verify: app.js contains "function mergeReadyCopies"
Verify: app.js contains "var readyCloudBaseline = null"
Verify: tests/concurrent-ready-food-save.spec.js contains "final-serving-overdraw"

## D-102 — Permanently retire legacy REST after dependency and OAuth verification

Date:2026-12-03 · Status: owner-approved standing decision; production execution held.
The owner approves retiring BRIDGE_API_TOKEN during the controlled release, provided no active
external integration depends on it. Do not ask the owner to decide this policy again.

Repository inspection finds no app/automation caller; this alone cannot establish absence of
external callers. Record known integration/configuration and available recent route-usage evidence.
Any known dependency must be migrated and verified first. Inconclusive evidence is not permission
to revoke: retain the token and report the unresolved dependency gate without repeating the policy
question. No new credential, broader permission or paid logging service to manufacture proof.

Before retirement verify authenticated OAuth/MCP reads on the new deployed candidate, correct
owner/canonical target, scope enforcement and client discovery. Preserve the candidate version
with its existing REST secret as the same-lifecycle rollback checkpoint. Only after those checks
and dependency clearance disable public endpoints again, derive the versioned secret deletion
from that inspected latest candidate, inspect and activate the returned version, then reenable
and verify OAuth reads plus REST401 refusal. No production inventory-writing smoke is authorized.

If retirement verification fails, contain traffic and restore the verified same-lifecycle version
with its retained encrypted secret binding; verify code/bindings before reenabling. Never roll
back across initial DO provisioning, delete its namespace, rewind inventory or replay uncertain
writes under new IDs. If the safe checkpoint cannot be selected, retain the token and forward-repair.

This decision is not approval to merge main, deploy, change production inventory or revoke now.

## D-103 — ChatGPT reasons over authoritative Meal Prep data

Date:2026-12-03 · Status: owner-approved V2.1 architecture; production release held.

Cancel the standalone V3 intelligent cooking/grocery assistant. Meal Prep owns canonical records,
food-safety verdicts and validated actions. ChatGPT supplies recommendations, planning and
personalization using those records. Do not add a recommendation engine, database or interface.

TASK120 adds exactly three read-only MCP tools for recipes, flavors/prepared stock and the stored
shopping list. Keep the seventeen accepted V2 tools and existing OAuth scopes. Fetch fixed,
capability-specific Firestore projections; never broaden the existing inventory read mask to
include private cookbook text. Shopping reads share pure existing app calculations, never list
generation or replenishment handlers that mutate household state.

Use bounded list pages and individual stable-ID detail reads. Cursors must bind the query and
canonical snapshot, including updateTime as well as revision; household day also matters when
availability is projected. Never silently truncate instructions, invent missing metadata or infer
declared active time from total time. Embedded Firestore arrays remain whole-field database
reads: returned pagination is not database row pagination or a billing reduction claim.

Existing storage styles are library facts, not physical stock or safety verdicts. Preserve original
methods and adaptation labels as recorded. Missing quantities, dates and provenance remain
unknown. Cookbook data stays in the private canonical store, outside public source and fixtures.

Firebase remains canonical on Spark; Cloudflare stays Free with the accepted compute placement.
Verify actual SDK response/fetch bounds early and representative isolated hosting capacity before
release. No production data writes, main merge or deployment are authorized by this decision.
After the verified V2.1 candidate, stop feature development pending actual household usage.

## D-104 — TASK-121 P4 withdrawn: keep the 0679ca8 device storage and sign-in behaviour

Date: 2026-12-07 · Status: tech-lead decision (REVIEW round 5); release held pending review. Task: TASK-121.

TASK-121 P4 (local-first startup) is withdrawn. The release candidate keeps the `0679ca8`
device-storage layout and the `0679ca8` sign-in, offline-fallback and guest behaviour exactly.
That means one untagged `mealPrepAppData` key, the sign-in union merge, and the existing
`cloudReady` write guard.

Why: five review rounds each found new data-loss or cross-account cases in one area:
- the per-account device cache;
- the saved-copy preview shown before the cloud answers;
- the machinery added to defend them: last-confirmed uid (the mealPrepLastAuthUid key), legacy migration
  (the mealPrepUnverifiedLegacyData key), and the Cache Storage pending store.

Round 5 found that this area also caused upgrade data loss from `0679ca8`:
- **U6:** guest households appeared empty.
- **U1:** an offline edit was lost at first launch.
- **U2:** a failed read or blocked SDK showed an empty household or the samples.
- **U3:** samples returned past deletions.
- **H5r:** an account-deleted recipe came back after a guest edit.

Further special cases were judged riskier than the warm-start gain they protect. North-star goal
#2 (no data loss) outranks startup time.

Not ported from `perf/task-121`:
- per-uid cache slots;
- the uid-tagged saved-copy preview and its read-only edit guard;
- the mealPrepLastAuthUid key;
- legacy migration and the mealPrepUnverifiedLegacyData key;
- the Cache Storage pending store;
- quota eviction of account copies;
- the guest-import changes (H5/H5r);
- the household read timeout;
- cross-tab revocation through the `storage` event;
- listener filtering on snapshot cache and pending-write metadata.

Kept, each independently verified:
- **P1:** bounded, frozen memoization and formatters keyed by resolved time zone.
- **P2:** idle-write skip, with the R1/F1/F5/G5/H6/H6b reconciliation fixes on the `0679ca8`
  layout.
- **P3:** freshness clock.
- **P5:** lazy secondary screens.
- **P6:** shell ahead of Firebase and Chart.js, with the manifest-verified service worker
  (including CRLF).
- **P7:** render-cost work.
- **Safety fixes:** F3 auth-session binding (confirmations and account deletion) and R6/F8 Cook
  search preservation.

Because the async SDK widens the window before the first auth callback, device writes before that
callback are refused with a "still loading" message. The household data and boot path are
unchanged. `tests/task-121-upgrade.spec.js` boots recorded `0679ca8` devices under both builds and
requires identical storage, live data and cloud writes.

Consequence: a signed-in launch still waits for the cloud read, as on `0679ca8`. The warm-start
target from P4 is reported as missed. Any future local-first startup needs its own task and
decision, with an upgrade-from-previous-release test as an entry criterion.

## D-100 — `main` accepts changes only through pull requests

Date: 2026-12-10. Owner instruction ("Require pull requests where supported and verify unauthorized
production access is actually blocked"), part of the autopilot isolation work.

GitHub ruleset 29189428 "Protect main (autopilot isolation)" on the default branch now has three rules:
no deletion, no force push (`non_fast_forward`), and `pull_request` with 0 required approvals (the owner
cannot approve their own PRs on a personal repo). There are no bypass actors. Verified on 2026-12-10 by
pushing an empty commit straight to `main` with the owner's credentials: GitHub rejected it with
"Changes must be made through a pull request"; `main` stayed at `fe82818`.

Consequences:
- Every change to production goes through a PR, which leaves a reviewable record and a merge commit
  that `git revert -m 1` can undo.
- The D-027 auto-merge path (`tools/Run-Merge.ps1`, `tools/Run-Claude-Review.ps1`,
  `tools/Dispatch-Commands.ps1`, `run-claude.ps1`), which fast-forwards and pushes `main`, no longer
  lands. Those scheduled tasks are not registered on the current PC, so nothing running breaks. If they
  come back, they must merge through `gh pr create` / `gh pr merge`.
- This rule stops accidental and scripted pushes. It does not stop someone holding the owner's GitHub
  credentials from opening and merging a PR. Autopilot agents are kept away from production by having
  no GitHub credentials at all (separate restricted Windows user, see the autopilot's DECISIONS), not
  by this rule.
- Rollback: remove the `pull_request` rule from the ruleset (the previous definition is saved in the
  autopilot's `state/ruleset-29189428-before-pr-rule.json`).

## D-105 — TASK-122 design approved; supersedes D-104 for the reintroduced items

Date: 2026-12-11 · Status: owner decision (A-005). Task: TASK-122. Design: `planning/TASK-122-ARCHITECTURE.md`.

The owner approved the TASK-122 architecture and its six decisions:
- **O6:** this entry supersedes D-104 **only** for the items section 14.1 of the design marks as returning:
  per-account device slots, the read-only `account-reading` guard, the device-owner hint
  (`mealPrepDeviceOwner`), the one-time legacy claim and mirror, clean-only slot eviction, the explicit
  guest-data offer, the `storage`-event revocation trigger and the single `fromCache` check. D-104 stays in
  force for everything else, in particular: no account preview before auth, no Cache Storage pending store,
  no household read timeout that makes cached data writable.
- **O1:** guest data reaches an account only through a one-time confirm offer. Wording and placement are
  delegated to the implementing task under the ui-design rendered QA. This lifts D-090 for that prompt only.
- **O2:** no guest pre-paint (T8 is not built).
- **O3:** the stale-save-versus-chat merge fix (T6a: `mergeCloudConflict()` three-way/LWW and Worker
  `updatedAt` stamps) is part of Release A. This lifts D-090 for that change only.
- **O4:** the target verdicts in section 13 are accepted: phone warm start < 500 ms and every slow-4G target are
  not promised; desktop signed-in warm < 500 ms depends on the measured auth-restore time.
- **O5:** the legacy mirror stays at least 4 weeks after Release A and at least 2 weeks after Release B.
  Removing it (Release C, T14) needs a separate owner approval.

Also approved: render track T11, T12 (absorbs AP-MP-20261211-019, the staple-tap row update) and T13. T12b
(sync copies off the interaction path) is deferred until after Release A.

Why: the P0 defect (one account's device copy unioned into another account at sign-in) is a privacy and
data-integrity failure; the design fixes it without the machinery D-104 withdrew, and every reintroduced item
names the failure its changed form prevents.

Constraints that still apply: Hard Rules 5 and 6 unchanged; every implementation task High risk is reviewed
solo (Hard Rule 10); Release A and Release B are owner-gated releases with upgrade and rollback specs.

## D-106 — Pantry sync baseline survives app restarts; one conflicting lot never blocks a sync (P0 2026-12-13)

Owner Option A implementation, 2026-12-18 (supersedes the recipe/photo improvements described in
rounds 18–23 below; those paragraphs remain historical evidence): recipe editing/favorites no longer
receive new timestamps; household payloads strip photos; photo writes, deletes and list loading use
production dcb164a behavior. Production `reconcileCommittedFields` and duplicate-record sign-in LWW
replace the branch's field-level recipe replay. Cross-tab household adoption, held household versions,
persisted household baselines and pending-photo migration/origin machinery are removed.

Shared pantry safeguards remain: one sign-in reconciliation races the server read and first server
snapshot, defers subsequent snapshots, refuses SDK-cached sign-in reads, scopes continuations by account,
and prevents partial sign-in state from replacing the cache. Photo IO remains outside sign-in
reconciliation. Restoring production's await at that point was tested and lost a pantry quantity edit
across two saves/reopen; the retained ordering is a shared pantry invariant, not a recipe/photo merge
improvement. Pantry/cooked-meal baseline pairing, atomic cache writes, parking, deletion stamps and
immutable consumption merging remain unchanged. Deferred evidence and original reviewer classifications:
`planning/P0-DEFERRED-RECIPE-PHOTO-ROUND24.md`. This is local qualification only; actual MCP/mobile
readback, independent review and production authorization remain outstanding.

Incident: after inventory changes made through ChatGPT (MCP bridge, cloud revision 39011), the phone
showed stale stock and "Pantry sync conflict for 1784006524102.678. Local and cloud copies retained."

Root cause: the pantry/ready-food three-way merge (TASK-109) compares cloud, device and the last copy
this device agreed with the cloud (`pantryCloudBaseline`, `readyCloudBaseline`). That baseline lived only
in memory. On every cold start (a phone closes PWAs constantly) `loadFromFirestore(true)` merged with no
baseline, so any lot changed elsewhere since the last open — by chat, or by another device — differed
from the cache with nothing to tell "changed in the cloud" from "edited here" and was refused as a
conflict. `mergePantryCopies()` threw, which aborted the whole load: no lot, cooked meal or other change
from the cloud was applied. The bridge itself is correct (stamped `updatedAt`, tombstones, `version + 1`).

Decision:
- `cloudBaselineForCache()` puts the baseline (account uid, pantry rows and tombstones, ready-food data) in
  the cache blob itself (`mealPrepAppData.cloudBaseline`), so cache and baseline are one atomic write. `restoreCloudBaseline()` adopts it at the
  start of `loadFromFirestore()` for the same uid only; its version is not restored (version 0), so a
  confirmed cloud read is never treated as stale. The saved baseline carries the cloud version it was
  confirmed at.
- Per-item pairing (re-checks 6 and 7): every cached row is saved with the baseline row it was compared
  with, or with none. `reconcilePantryCache()` finds the items another writer changed in the cache since
  this tab last read it (`cacheChangedIds`: pantry lots, cooked meals, their tombstones and consumption
  facts, and changes to the cached baseline itself, such as another tab's confirmed save). For each such item,
  `pairBaselineRows` acts as follows:
  - If the merged item equals the cached item, it takes the cached baseline row.
  - If a pantry lot was merged from field groups of both sides, the baseline is composed per field group:
    the cached baseline's group where the cache changed that group, and this tab's own group elsewhere.
  - Otherwise (a cooked meal merged from both sides), the item keeps no baseline. A later difference from
    the cloud is then parked or refused, never merged as an edit, and the next confirmed cloud read
    restores the baseline.
  - The first read of the cache in a tab, and a cache without a baseline for this account (pre-D-106), are
    left unchanged.

  Baselines are changed in place. The "newer read accepted while this read was in flight" guard uses a
  counter (`cloudAcceptSerial`), not object identity. No timestamp or version decides what counts as an edit.
  Rounds 3-6 tried several whole-blob or heuristic rules, and each failed on stale reads, clock skew,
  recreated documents or mixed merges. All were withdrawn:
  - adopting a newer baseline;
  - keeping the newer-version cached baseline;
  - a document epoch;
  - a timestamp stale-copy rule;
  - substituting stale replies.
- Cooked meals: consumption facts are append-only, so a copy that lacks a fact the baseline already holds
  for a meal is an older copy of that meal. `readyWithoutStaleMeals` reads it as unchanged for that meal,
  so a delayed snapshot can neither restore an eaten serving nor separate the count from the ledger.
  Every path accepts the cloud copy through `effectiveCloudData`, so the baseline it then remembers is
  exactly the copy it compared (re-check round 8). The obsolete-read guards (read serial, version)
  check the raw reply before `effectiveCloudData` runs, so a rewritten copy is never mistaken for a
  current one (re-check round 9).
- Restore stamps (`mealPrepExplicitStamps`) are scoped by account and merged into memory, never replaced
  by what storage holds. A "Use this device" restore that must be stamped ahead of the clock is refused
  when its stamp cannot be stored, because an unstored stamp would let a later deletion lose (re-check
  round 9).
- The banner wraps at 200% text without horizontal overflow, and when both copies have the same stock
  summary it lists up to three differing fields, so a metadata-only conflict is still readable (re-check
  round 9).
- A deletion made elsewhere after this device's baseline (`unseenPantryDeletions`) of a lot this device
  changed (an edit or an explicit "Use this device") is a conflict, not a clock race: the device copy is
  parked with the saved copy shown as "removed", and it leaves live state on every path (save
  transaction and post-commit, load, both realtime branches, the cross-tab cache merge). Choosing it again
  restores it after the deletion it now shows (re-check round 10).
- Signed out (offline restart without the SDK), restore stamps are read for the account whose baseline
  is saved with the cache. A refused restore puts back the stamp of an earlier successful restore.
- A local (no-SDK) start takes the id baseline after seeding, so the first deletion is recorded; if the
  mass-delete guard trips against that boot baseline, it re-baselines as before.
- A cold-open reply is obsolete when a snapshot was accepted while it was awaited and the reply's pantry
  rows or deletions differ from it at the same or a lower document version; a higher version is applied
  (re-checks 10 and 11).
- Round 11: "Use this device" first takes in other tabs' cached changes and treats a saved copy deleted
  since it was shown as changed (ask again). Edits made while a save transaction ran are checked against
  that transaction's unseen deletions. A device copy with no baseline row (a cache from before D-106)
  that was deleted elsewhere unseen is parked when it is newer than the deletion, otherwise dropped but
  kept in the recovery backup (`mealPrepSyncBackup`); it is never restored automatically. A signed-out
  start with the SDK present also takes the id baseline after seeding.
- Round 12: a row that leaves memory during `reconcilePantryCache` was removed by another tab, so it is
  taken out of the id baseline and never re-stamped as a new local deletion (which could delete a copy
  restored elsewhere since). The content-based obsolete check on a cold-open reply, ready food
  included, applies only at the same or a lower version. A reconciliation that only drops rows still
  writes the cache. An unreadable cache aborts "Use this device" with a message and changes nothing.
- Round 13: the id baseline remembers each row's last-known `updatedAt`. A vanished id already covered by
  a deletion at or after that stamp was removed by that deletion (cloud load, realtime, another tab) and
  is never re-stamped by `recordLocalDeletions`. Rows another tab added join the baseline, so their first
  deletion here is recorded. In `reconcilePantryCache`, a cached copy another writer changed is parked
  (with a backup) rather than dropped silently when a deletion supersedes it.
- Rounds 14-16 (sign-in vs realtime): one path reconciles a sign-in. During `loadUserData`
  (`signInMergePending`) the household read races the first realtime snapshot; whichever arrives first is
  the sign-in reply, merged once with this device's cache (`mergeCachedHouseholdEdits`, shared with the
  regular sign-in merge). A later snapshot during the merge is held (`deferredSignInSnapshot`) and
  delivered after it; a read reply that loses the race is delivered afterwards only if strictly newer. A
  snapshot arriving after a failed sign-in read (`cloudReady` false) re-runs sign-in with that snapshot as
  the reply. Banner choices wait until sign-in finishes. Withdrawn: round 14's skipped cache write and
  round 15's merge-on-every-write (they left a parked copy cached, consumed the evidence of local
  additions, and re-filled cleared plans). A refused device write during a realtime update shows the
  device as unsynced. Known limit, as on main: the weekly plan and planned batches have no deletion
  record, so the sign-in merge fills slots another device cleared.
- Round 17: a snapshot served from the SDK's local cache (`metadata.fromCache`) never stands in for the
  sign-in read. While the sign-in loader has replaced state with the cloud copy but not yet merged this
  device's cache back (it awaits photos; `signInStateReplaced`), device writes keep the cache as it is and
  missing rows are not recorded as deletions; real removals are captured before sign-in starts. A newer
  realtime snapshot while this device is unsynced (`syncStatus` 'local', e.g. a failed upload) applies
  pantry and cooked meals but keeps the device's other household fields; their accepted version is held
  (`heldHouseholdVersion`) so the next save merges them with the cloud instead of replacing them. The
  sign-in waiter and held snapshot are scoped to their own account's sign-in.
- Round 18: the newer-snapshot hold above now replays this device's unsynced edits three-way onto the
  snapshot against the copy it last accepted (`reconcileCommittedFields`, as the same-version path does),
  so another device's edits apply and the offline edits survive; the held version remains only as a
  fallback without an accepted copy. Sign-in photos load after the reply is reconciled (no await between
  replacing state and merging the cache back). A `getDoc` reply from the SDK's local cache counts as a
  failed read (writes stay closed until the server copy arrives). Before any cache write, records another
  tab added or changed in the cache since this tab last read it (recipes, custom ingredients, hacks,
  flavors, prepared flavors, user ingredients; `adoptCachedRowsFromOtherTabs`) are taken into memory,
  never over a deletion or a removal made here, never over a newer copy.
- Round 19: a record changed on both sides since the accepted copy keeps the newer copy (`updatedAt`,
  `replayHouseholdRow`); a record removed here but edited elsewhere returns and its tombstone decides by
  time, so an older removal or rename never overwrites a newer edit. A save that finds a newer cloud copy
  (e.g. reconnecting before the realtime update) replays this device's edits the same way
  (`replayHouseholdFields`) before the usual union. Legacy inline photos stay in the household doc until
  their migration to the photos collection has run (`pendingInlinePhotos`). Records and deletions another
  tab cached are taken in and the device marked unsynced, so they are uploaded rather than replaced by a
  later snapshot.
- Round 20: a recipe saved from the editor or an import is stamped as a real user edit (`persistRecipe`
  calls `stampUpdated`); before, an edit kept its old `updatedAt`, so newest-copy-wins and tombstone LWW
  could not see it (the recipe-edit-preservation test now expects the stamp to move forward, not stay).
  Records another tab cached that are taken in while a save is in flight keep the device unsynced and
  are uploaded next (`cacheAdoptSerial`). A legacy inline photo leaves the household doc only after its
  photo doc write is confirmed (`savePhotoDoc` resolves true/false).
- Round 21: deletions merged during a snapshot are assigned into the live deletion map
  (`ensureDeletions()` normalizes into a new object, so it is taken once before the merge); a newer removal
  elsewhere now beats an older offline rename in both delivery orders. A pending inline photo is tied to
  the recipe copy it belongs to (`pendingInlinePhoto`): a copy changed on another device decides the photo
  itself; a local edit that keeps the photo (editor rename, favorite) keeps it pending under the new stamp,
  and the editor drops it only once the photo doc write is confirmed. Toggling a favorite is stamped as a
  real user edit.
- Round 22: a record changed on both sides merges field by field (`replayHouseholdRow`); only a field
  changed on both sides goes to the newer copy, so an offline favorite never takes back a rename made
  elsewhere. Pending inline photos are no longer tied to a stamp: any photo whose photo-doc write is not
  confirmed (a legacy photo awaiting migration, or one just saved in the editor) stays inline in the
  household doc, and is dropped only when confirmed, replaced or removed here, or when another device's
  copy of the recipe arrives without that inline photo (`reconcilePendingPhotos`, which also clears the
  stale cached image so a delayed migration or a later edit never writes it back).
- Round 23: the cache's cloud baseline also carries the household rows this device last accepted
  (`cloudBaseline.household`), so the sign-in merge of a record changed both offline here and elsewhere
  merges field by field (`cachedHouseholdBaseline`) instead of the whole newer record winning. Pending
  photos record their origin: one from the cloud is written back by any transaction only while the cloud
  still holds it inline; an inline photo another device holds (its upload was refused too) becomes
  pending here and is migrated when possible (`migratePendingPhoto`). A photo list read that started
  before a removal is stale for that recipe (`photoRemovedAt`), and an existing photo doc confirms a
  pending inline photo only when it is the same image (an unconfirmed inline photo is newer).
- A cold-open reply that is older than rows another tab cached while the read was in flight may be shown
  until the current snapshot arrives. It is never written over the cloud (those rows differ from the
  baseline on both sides, so they are parked, never merged as edits).
- `mergePantryCopies(..., onConflict)`: on the cloud paths (load, both realtime branches, save transaction
  and post-commit), a lot that cannot be merged is settled alone instead of failing the merge. The saved
  (cloud) copy stays in use; the device copy is parked in `mealPrepPantryConflicts` (device-only,
  account-scoped) and shown in `#sync-conflict-banner` with "Use this device" / "Keep saved". Neither copy
  is overwritten without an explicit choice; every other change syncs.
- The banner's "In use" line is the live row. "Use this device" applies only if the saved copy is unchanged
  since parking; otherwise the entry is refreshed and the owner is asked again (a newer chat change is never
  overwritten unseen). The parked list is re-read from storage and merged by (uid, id) on every change, so
  tabs never overwrite each other's entries. Entries clear only through an explicit choice (another tab's
  live row is no evidence that a parked copy is no longer needed).
- Parking the same lot again on the same device replaces its earlier parked entry with the newer device copy;
  the earlier copy remains in `mealPrepSyncBackup`.
- A device restore that is newer than both a cloud deletion and the deleted (older) cloud copy is the newest
  record and is kept, not parked.
- No baseline at all (a cache saved before this fix, or another account's baseline): a strictly newer cloud
  copy is used without asking and the older device copy is kept restorable ("Restore" / "OK"); anything
  else is a normal choice.
- Before the first reconciliation that parks anything, the device stores a copy of the sync data (device
  cache, memory pantry, cloud pantry/ready food/tombstones) in `mealPrepSyncBackup` (the first backup is kept, later ones rotate).
- Re-check round 5 (2026-12-16):
  - Parked copies and the recovery backup are stored before the merged rows replace anything
    (`pantryConflictParker().commit(cloudData)` runs first and throws a pantry conflict marked `parkFailed`
    if storage refuses either; error paths then never refresh those rows), so a full disk keeps every copy.
  - A cold open that parks anything writes the cache at once (`parkedOnLoad`), so the parked device copy no
    longer sits in the cache against the new baseline. Both banner choices write the cache before the parked
    entry is cleared. If that fails, the entry stays and the live row and its tombstone are put back.
  - "Use this device" clears this device's tombstone for the lot (explicit restore, D-020).
    `afterKnownStamps` stamps the chosen row after the saved copy and any deletion, so a device clock that
    is behind theirs cannot lose it. Stamps more than a day ahead are ignored as a broken clock.
  - The stamp is remembered (`explicitStamps`, also stored device-only in `mealPrepExplicitStamps` so it
    survives a restart; entries already in the past are dropped). `writeTombstone` stamps a later deletion
    of the same lot on this device after it, so the deletion still wins.
  - Every banner entry carries a revision (`rev`); a choice made on a banner drawn before another tab parked a
    newer copy is refused and the owner is asked again.
  - `loadFromFirestore(true)` takes the device cache into memory before awaiting the read, so a realtime
    snapshot arriving first (listener-first cold start) merges against the cached rows, not empty defaults.
  - A tab with no baseline of its own (offline start, SDK unavailable, signed out) keeps the baseline saved
    with the cache instead of dropping it; never another account's.
- The former known limit (a frozen tab keeping its older in-memory baseline after taking another tab's
  rows) is fixed by per-item pairing; its test is now a normal test.
- Unchanged (known limits, follow-up candidates): the tab-to-tab cache reconcile (`reconcilePantryCache`,
  two tabs on one device editing the same lot) and a genuine ready-food conflict still fail closed and hold
  the whole sync until resolved; with the durable baseline neither sees the false conflicts of this incident.

Interaction with TASK-122 (unmerged T1/T2): their owner-slot storage must carry the blob's `cloudBaseline`
and `mealPrepPantryConflicts` per account slot when rebased.

## D-107 — App applies the bridge name clock to all unknown raw meat names (SAFETY-20261222-MEAT, 2026-12-22)

**Decision.** On the app's storage path, `pantryFridgeSafety` uses the existing bridge name engine for every
unknown raw meat, poultry, fish or cured-meat name, not only ground meat (D-096). Uncategorised "Chicken wings",
"Beef short ribs" and sauced/marinated raw meat now get the same fridge limit as chat, and a name-only limit
shortens the displayed countdown. Cooked dishes keep the D-091 cooked limit unless the name says raw (`NAMED_RAW`).
The Worker (no `inferStorage` hook) path is unchanged, so bridge `cooked_input` / `unsafe_conversion` guards and
all bridge outputs stay identical.

**Why.** A raw-meat lot showing no fridge limit, or a different limit from chat, undermines trust in safety labels
(owner audit 2026-12-22, item 3). Limits only become stricter or appear where none existed; monotonicity was
checked across every `INGREDIENT_DB` name and alias and all existing fixtures.

**Accepted residuals.** Some ready-to-eat names kept as pantry lots ("Chicken nuggets", "Tuna salad", "Chicken pasta")
get chat's 2-day limit (over-strict, matches chat). "Mince pie" stays classified as ground (over-strict, pre-existing).
Cooked dishes kept as ingredients stay at 4 days in the app vs 2-3 in chat (D-091).

## D-108 — Bounded D-090 exception: Staple cannot remove a fridge safety limit (AP-MP-20261224-071, 2026-12-24)

**Decision.** The app refuses a Staple tick that would remove or lengthen a pantry lot's fridge safety limit, and says
why. Owner authority: the owner approved this fix, and its release, by name in the orchestrator chat on 2026-12-24.
The exception to the D-090 freeze covers this fix only.

**Why.** Old Leftovers, Soup, Curry and Ham became usable again after a Staple tick.

**Accepted residuals.** Lots already saved as staples keep showing no limit until unticked. A counter lot with no
storage history can be ticked and then moved to the fridge without a limit, and changing the category or storage of an
existing staple has the same effect.

## D-109 — Shop rows merge three-way against the last cloud copy (OWN-MP-261225103852, 2026-12-25)

**Decision.** A Shop row that was in the cloud copy this device last saw and is gone now was removed; one that was not
in it is new. A row removed on one side but ticked or edited on the other is kept. `updatedAt` is ignored. The cloud
document is unchanged; the device cache gains `cloudBaseline.groceryList`. Without a baseline every row is kept.
Owner decision 2026-12-25: option A of `planning/SHOP-DELETION-SYNC.md`; this extends past D-105 O3 for Shop rows only.

**Invariant.** The baseline in memory is set only together with the list it belongs to, and is never re-read from the
cache at save time. A mismatched pair would delete rows for the whole household.

**Own unconfirmed saves.** A cloud row that is exactly what this device sent in a save it has no reply for is not an
edit made elsewhere: it counts as last seen here, so what the device did next wins (undo, or a clear). The sent rows
are kept beside the baseline (`cloudBaseline.shopSent`) and dropped once a cloud copy is accepted and that save is no
longer in flight. This replaces the design's accepted limit that a lost reply leaves one row after a clear. If such a
save never reached the cloud and another device then writes an identical row, it is also read as this device's own.

**Why not tombstones.** Older app versions strip them, `MASS_DELETE_GUARD` ignores large clears, and Shop rows carry no
edit time.

## D-110 — A stale save merges batches, cook history, stores and prices against the last cloud copy (AP-MP-20261226-158, 2026-12-26)

**Decision.** `plannedBatches`, `cookHistory`, `myStores` and `ingredientPrices` are merged three ways against the last
cloud copy this device saw (`mergeUntrackedLists()`), both when `saveToFirestore()` finds a newer cloud version and,
for `cookHistory` and `myStores`, when `reconcileCommittedFields()` applies a committed copy over edits made during the
save. This amends the "local-wins in `mergeCloudConflict()`" point of D-076 for `plannedBatches`. `weeklyPlan` is
unchanged.

**Why.** A stale save erased the other device's additions to all four lists and reported success. They have no
tombstones, so a union would bring back removed entries; comparing with the common copy keeps both.

**Accepted residuals.** Listed under the task in `TASKS.md`.

Verify: app.js contains "function mergeUntrackedLists(out, remote, local, baseline)"
## D-110 — A recipe form save stamps updatedAt (OWN-MP-261227-RENAME, 2026-12-27)

**Decision.** `saveRecipe()` calls `stampUpdated()` on the recipe it saves. This is slice 1 of
`planning/DEFERRED-RECIPE-PHOTO-TRIAGE.md` (branch `ready/AP-MP-20261227-231`). `toggleFavorite()` and the other
recipe writers are unchanged.

**Why.** Sign-in keeps the cloud copy of a recipe on a tied `updatedAt` (`unionByIdLWW()`), so a recipe renamed
offline went back to its old name if the app closed before it synced.

**Side effect.** A recipe form save made after another device's edit or deletion of that recipe now wins over it. This
includes a save on a device that had not yet received that edit or deletion, and a save that changes nothing. The whole
recipe is replaced, not single fields.

**Not fixed.** Offline favourites are still lost on reopen, and an offline rename that is older than a rename made
elsewhere can still overwrite it on reconnect. Favourites must not be stamped without the field-by-field merge
(slice 2): a stale offline favourite would then overwrite a newer rename.
