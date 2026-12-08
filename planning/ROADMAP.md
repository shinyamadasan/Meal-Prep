# Meal Prep Planner — Roadmap

**The approved product backlog** — work you've judged worth building, eventually. Vision/scope:
[../docs/PROJECT.md](../docs/PROJECT.md) · Active task: [TASK.md](TASK.md) · Completed: [DONE.md](DONE.md) ·
Lifecycle: [../WORKFLOW.md](../WORKFLOW.md).

## How work flows (gated pipeline)
**This file is protected — only the Human Approval gate writes to it.** The Sprint Planner *reads* it
but never modifies it; the Builder never touches it.

```
captures/inbox → Triage → PROPOSALS.md → (you approve) → ROADMAP.md (here)
   → AI Sprint Planner → (you approve the batch) → BUILD_QUEUE.md → Builder → staging → (you validate) → prod
```

**One job per stage:** Triage *routes*, the Planner *schedules*, the Builder *builds* — none cross
lanes. **Nothing is built without your approval.** See [../WORKFLOW.md](../WORKFLOW.md).

---

## 🎯 Current Objective
**Alpha stability** — a first-time user can complete the five core jobs (see [../docs/PROJECT.md](../docs/PROJECT.md))
without help. Triage evidence, goal-alignment scoring, and the Sprint Planner all optimize for **this**
objective. It changes by product phase (stability → growth → monetization); **when you change this one
line, every pending proposal is re-evaluated against the new objective** — the same idea can rank
differently. *(This is the single lever that re-points the whole pipeline.)*

---

## Product Direction (Sprints)
The **AI Dev OS is locked at v1.0** (see [../AI-DEV-OS.md](../AI-DEV-OS.md)) — stop refining the
workflow; build the product. North star for the next month: **10 real users > more features.**
- **Sprint 1 — Polish:** ✅ light-only fix · design-system pass · UI polish (per the UX audit).
- **Sprint 2 — User testing:** get **5–10 real users**; record where they stick / ignore / delight / confuse.
- **Sprint 3 — Fix what users found.**
- **Sprint 4 — Product intelligence:** smarter "what can I cook?", pantry, suggestions.
- **Sprint 5 — Public beta.**
Track progress with evidence, not intuition → [METRICS.md](../METRICS.md).

---

## Approved Backlog
Work you've approved (via the Proposals gate) that we intend to build — eventually. The **Sprint
Planner** reads this to propose the next batch; it never edits it. Building happens only through
`BUILD_QUEUE.md`. *(Job #5 is now PROP-001 in `PROPOSALS.md`, awaiting your decision.)*

*(empty — approve a proposal in `PROPOSALS.md` to populate this)*

---

## Ideas (parked — never auto-built)

Low-commitment thoughts from `/idea` captures. Promote into the Task Queue when you want one built.

*(none)*

---

## Research (parked — investigate before building)

`/research` captures — open questions to explore, not yet actionable.

- **Immediate run on new capture (online), scheduled as fallback.** Trigger a Claude run as soon as a
  file lands in `captures/inbox/`, with the cron runs as backup when the PC is offline.
  Approach: self-hosted GitHub Actions runner on the PC, `on: push` to `captures/inbox/**` (offline →
  run queues until the runner reconnects); add a lockfile so it can't overlap a scheduled run.
  Simpler alt: Task Scheduler poller every ~5 min that `git pull`s and runs only if inbox is non-empty.
- **Self-maintaining PAT expiry alert via n8n/Telegram** (replace the calendar reminder).
  Reactive: capture workflow's error branch → if GitHub node returns 401/403, Telegram-alert to
  regenerate the PAT. Proactive: monthly n8n Schedule does a no-op GitHub call; on failure → Telegram.
  (Current PAT expires 2026-09-23.)
- **Process / flow-metrics report** (weekly, markdown-native — no metrics DB).
  Compute from data we already keep: throughput (DONE.md / `git log --since`), avg cycle time
  (`captures/processed/**` `captured:` → commit date), queued + blocked (ROADMAP counts), rollback
  count (`git log` reverts). Ship as a `/report` prompt → `planning/METRICS.md`, optionally a Sunday
  scheduled run. **Review time + merge rate need the PR approval gate first** (see OPERATOR.md) — that
  gate unlocks those two metrics *and* a review-before-live step; decide it separately.
- **Extract the AI Dev OS into its own repo** (`ai-dev-os/`) so new apps clone it.
  *(Manifest done: `AI-DEV-OS.md` defines generic vs app-specific + the bootstrap. Remaining = the actual repo lift.)*
  The reusable "System 2" is the *protocol* layer, NOT this app's content. Separate them first:
  GENERIC (move to ai-dev-os as templates) = `WORKFLOW.md`, `PROMPTS.md`, `OPERATOR.md`, the doc-router
  pattern, `run-claude.ps1`, the n8n capture workflow, and empty `TASK/ROADMAP/DONE/STATUS` + `captures/`
  scaffolds. APP-SPECIFIC (stays per app) = `CLAUDE.md`'s project section + hard rules, and all of
  `docs/` (PROJECT/ARCHITECTURE/DATA_MODEL/FEATURES/DECISIONS). A new app = clone ai-dev-os, fill in
  CLAUDE.md's project block + docs/. Open question: keep it in sync across apps via a template repo,
  git submodule, or a copy-on-init script.
- **Failure-recovery test** (run after the multi-task drain proves out).
  Queue 3 tasks where the middle one is likely to block. Expected per current policy: Task 1 ✅ →
  Task 2 blocked → record blocker in TASK.md + STATUS.md → move it to ROADMAP **Blocked** → **promote
  the next queue item and continue** (the workflow already parks-and-continues, not stop-on-blocker;
  WORKFLOW.md autonomous table). Tests resilience, not just throughput.

---

## Blocked

Tasks parked by an autonomous run because they hit a blocker. Each: task + the blocker + what's
needed to unblock. Resolve, then re-add to the top of the Task Queue.

*(none)*

---

## Known Issues & Debt

Bugs, gaps, and dead code. Fixing one = delete it here (note it in the git commit).

### Bugs / broken
- **Device copy is merged into whichever account signs in next (pre-existing; seen again in the
  TASK-121 reviews, 2026-12-07)** — the app keeps one household copy on the device and the sign-in
  merge unions it into the account that signs in. After signing out of A (or with A's save in flight
  during an account switch), A's recipes can reach B's cloud household. TASK-121 kept this behaviour
  on purpose (D-104); a fix needs its own task with an upgrade path for existing device copies.
- **App gives free-typed raw meat with no category no fridge limit (found in prototype re-review 6,
  2026-11-29)** — `pantryFridgeSafety()` applies the poultry, seafood and whole-cut rules only when the lot's
  category is `protein`. A name the ingredient list does not know (e.g. "Chicken wings") added in the app with
  no category gets no fridge safety limit and reads only a quality estimate. Chat requires a declared food type
  for such names (D-093), so the gap is app-only. Fixing it changes app safety behaviour (red zone, D-090 freeze).
- **App save-merge can overwrite a newer chat change to a pantry item (found in TASK-103 strict review 2,
  2026-11-29)** — `mergeCloudConflict()` keeps the app's own copy of every pantry record when it saves after
  another writer changed the cloud, even when the cloud copy is newer. A device holding an older copy can
  undo a later chat write (any chat write; for TASK-103, a chat thaw can be replaced by the older freezer
  record). Pre-existing; fixing it changes the app's sync write path (red zone, blocked by the D-090 freeze).
- **`release-hardening.spec.js` "review expiry-plan imported handler arguments stay literal" fails on Sundays
  (found in TASK-099 round 7 gates, 2026-11-29)** — the fixture plans its recipe for Sunday dinner; on a Sunday
  that slot is today, so the expiry-plan button the test clicks is not rendered. Test-date bug only, same
  class as TASK-102. Fix as routine test maintenance (pick a day relative to today).
- **Shared fridge-safety rule misses "mince" (found in TASK-099 review 5, 2026-11-28)** — the `ground`
  rule in `FRIDGE_SAFETY_LIMITS` (`shared/foodSafety.js` on `prop041-p1`) matches "minced" but not
  "mince", so "Pork mince" falls to the 3-day whole-cut rule in the app (FDA: 1-2 days for ground). The
  chat bridge applies the stricter 2-day limit itself. Fixing the shared rule changes app behaviour, so
  it waits for a lift of the D-090 scope freeze.
- **Shared rules read marinated or sauced raw meat as a condiment** — e.g. "Chicken wings in BBQ sauce",
  "Pork belly with seasoning": no fridge limit in the app. The chat bridge treats them as raw protein
  and only accepts them in the freezer. Same D-090 constraint.
- **Family sharing acceptance flow** — invitations write to `familyInvitations` but there's no UI to
  accept; `status` stays `pending` forever. (Feature is Hidden anyway.)
- **Sentry inactive** — code loads only when `SENTRY_DSN` is set; it's empty.

### Gaps
- **Vanish-diff deletes past `MASS_DELETE_GUARD` are suppressed indefinitely** — deleting more than
  5 items in one save window writes NO tombstones, and because `_idBaseline` is deliberately left
  unchanged the guard re-trips on the same set every subsequent save, so those deletes can be
  resurrected from a remote copy. Explicit writers (Clear All Data, cook depletion, bulk expired
  cleanup, grocery unstock, attention removal) are unaffected — they tombstone directly. Predates
  D-071 and was NOT introduced by it; confirmed and recorded while landing TASK-057. Needs its own
  decision. See DECISIONS **D-071** § Residual limitation.
- **USDA `DEMO_KEY` rate limit** — ~1000/hr/IP, no retry or user-facing message (DECISIONS D-007).
- **Snack serving scaling** — snacks use the recipe's global `currentServings`; no per-slot override.
- **Prep Mode** — no batch-cook ingredient aggregation across the week's recipes.
- `LOCAL_NUTRITION_DB` still missing some common Filipino ingredients.

- **FFS-V1 final verification backlog (2026-11-26, non-blocking).**
  - "Ground ginger" (dried spice) matches a Frozen Ginger lot, because "ground" is dropped as a
    prep word.
  - The local safety backup has one slot: the next Clear, Import or bulk removal replaces it.
    Restoring needs sign-in, as before.
  - "Kale or swiss chard" order sensitivity (TASK-087 follow-up).
  - Cabbage at quantity 0 still shows under Use soon.
  - Cookbook ingredient names reach the Shop list verbatim (TASK-084, deferred).
  - TASK-090 follow-ups: no thaw date is recorded (moved-from-freezer raw protein counts from
    purchase; user corrects the bought date); smoked fish uses the 2-day seafood limit (chart:
    14 d); eggs stay an estimate (chart 3-5 weeks); tocino/tapa are not on the chart (estimate only).
  - The "Keep" label on Expired rows reads like an override, though it only hides the row for
    today. Consider "Not now".

### Dead / orphaned code
- **`#storage` tab** — full UI + `renderStorageGuide()` but no nav button (superseded by Inventory).
- ~~**Orphaned pantry reads**~~ — fixed in D-057; `addToPantry()` no longer reads the removed
  `#pantry-qty-input` / `#pantry-add-where`.
- **Grocery row is a 33px tap target on phones** — `style.css` .grocery-item under the narrow
  breakpoint sets `padding: 5px 6px`, giving a ~33px row against the 44px guideline. Pre-existing,
  but D-057 made that row the primary inventory-write interaction, so it now carries more weight
  than it used to. Found by the D-057 mobile smoke; left unfixed to keep that wave scoped.
- **`colorScheme` localStorage key** — now fully unused (light-only release, D-013); harmless orphan in some users' storage.
- **`recipe.highlights`** — rendered as tag chips but no edit-form input to set it.
- Hidden features: Family Sharing modal, Community Feed / `sharedRecipes`.

---

## Do Not Work On

- Dark mode toggle (more problems than value — see DECISIONS "Do Not Work On" rationale).
- Community feed / family sharing features.
- PWA manifest or offline-mode changes (service worker is intentionally minimal).
- UI redesign beyond what a task specifies.
- New sample recipes.
- USDA API changes.
