# OPERATOR — How You Run the System

> This is the document **you** follow — not Claude, not the automation. You operate an AI engineering
> team now. Your job isn't to write code; it's to keep work flowing: capture inputs, set priority,
> review outputs. Claude executes. You steer.

## Operating Principles
Habits, not commands.

1. **Capture immediately.** The moment an idea or bug appears, send it. An uncaptured thought is a lost one.
2. **Never solve while capturing.** Don't design in the message — that's triage's job. Just name it.
3. **One message = one task.** Two ideas → two messages.
4. **Tasks before ideas.** Draw the queue down before promoting new ideas in.
5. **Ideas stay parked.** `/idea` and `/research` don't build until you promote them. That's the safety valve.
6. **Never interrupt deep work** to "just fix one thing." Capture it, stay in flow.
7. **Review, don't micromanage.** Judge the outcome against the task; don't re-engineer how it was done.

## Daily — it runs from your phone

> ⚠ **RETIRED PATH (D-100): `/go`, `/merge` and the scheduled dispatcher do not currently land anything
> on `main`.** `main` accepts changes only through pull requests, and the scheduled tasks are not
> registered on the current PC. Do not wait on a phone command to ship. The phone steps below describe
> the old loop and are kept for reference.
>
> **To land approved work today,** at the PC, from the repo folder:
> ```powershell
> git push -u origin <branch>
> gh pr create --base main --head <branch> --fill
> gh pr merge <branch> --merge      # after review and checks; this deploys
> ```

You do not open the repo to run this system. You open Telegram.

**Morning · ~2 min · the only moment the system truly needs you**

The bot sends the **Morning Digest** (~3 AM, after the overnight run triaged whatever you captured
yesterday). It lists proposals awaiting your judgment. Reply to it:

```
Approve all      Approve 3      Park 5      Reject 2
```

**Nothing is built without this.** Silence means nothing happens — that is the safety valve, not a
bug. Approving is a product decision, and it is the one thing no agent is allowed to do for you.

**Through the day · 0 min**

Idea or bug appears → text the bot → keep going.

```
pantry search is slow on mobile
dark mode toggle in settings
```

Do not triage it. Do not design it in the message. That is what the overnight run is for. **Capture
and continue** — the whole point is that an idea never costs you your flow.

**When you want something shipped · one press** *(retired — does not land on `main`, D-100; use the pull request above)*

```
/go
```

Designed as one press = **one task, all the way through**: plan → Codex builds on a branch → Guardian Gauntlet
audits it → Claude reviews → merges → deploys (the last two no longer happen, D-100). Press `/go`
again for the next task.

When `/go` finishes a task cleanly, or when it finds nothing approved/build-ready, the dispatcher
updates `HANDOFF.md` and adds a **Thread reset checkpoint** to the Telegram reply. That is the safe
moment to start a fresh AI thread without manually summarizing the old conversation.

**Evening · ~1 min**

Look at the app. Good → leave it. Wrong → revert it through a pull request (see the last section). That is
the whole review.

**The one thing that is deliberately NOT automatic**

Red-zone work is **HELD**. If a task touches the data / sync / storage layer, auth, security, or the
AI Dev OS itself, the reviewer approves it but does **not** merge — it waits for your eyes
(`status: approved`). A broken UI change is reverted in a minute, but **lost user data cannot be
reverted at all**. See DECISIONS D-032.

Land it with a pull request (`gh pr create`, then `gh pr merge --merge`, as above).

> ⚠ **Retired (D-100):** the phone `/merge` below (D-036) no longer lands on `main`. Its description is
> kept for reference only.

The old two-step phone merge was:

```
/merge TASK-014        → shows what it TOUCHES and merges nothing
/merge TASK-014 yes    → ran every gate, then tried to fast-forward main (now rejected, D-100)
```

The first step replies with the files, the diff stat, a GitHub compare link, and — most usefully —
**the reviewer's own recorded reason for holding it**, quoted verbatim. Read that, open the link,
*then* answer.

The gate was never asking you to be at a desk. It was asking you to **look**. `/merge` removes the
desk and keeps the looking: the summary step cannot merge anything, so seeing what a change touches
is unavoidable, while ignoring it stays a deliberate act rather than a reflex.

`/merge TASK-014 yes` was held to exactly the same standard as an auto-merge — clean tree, `npm test`
green, true fast-forward (never a merge commit) — and refuses anything that is not `status:
approved`.

## Weekly (~10 min)
- [ ] **Export your data.** This is the **only real undo for data loss** — `git revert` restores
      code, never deleted rows. Do it before you dogfood anything risky. Set a recurring phone
      reminder; nothing in this system can do it for you.
- [ ] **Merge the held red-zone branches.** Check `TASKS.md` for `status: approved`. Read what the
      branch touches, then at the PC: `gh pr create --base main --head task-<id> --fill` and
      `gh pr merge task-<id> --merge`. The phone `/merge` does not land (D-100).
- [ ] Clean `planning/ROADMAP.md` — reorder the queue, prune what you will never build.
- [ ] Skim `docs/DECISIONS.md` — still agree? Supersede anything that changed.

## Running two or more apps

This describes the dispatcher loop, which is retired for this app (D-100). Same rhythm, once per app: each has its own bot, its own digest, its own `/go`. They share a single
PC wake (the dispatchers are deliberately aligned on the same interval), so the second app costs you
no extra machine time — only the two minutes of judgment its digest asks for.

## At the keyboard (PC cheat sheet)

> ⚠ **D-100:** the runners below and the Telegram commands do not land on `main`, including the
> auto-merge after review. Land approved work with `gh pr create` / `gh pr merge` (block below).

Telegram works from the PC too (it just polls every ~30 min — D-033). These run the **same phase runners**
instantly. All are lock-protected (`automation.lock`) so they can never overlap each other or the
scheduled run, and **every one takes `-DryRun`** — show what it would do, change nothing.

Open PowerShell and copy-paste a block:

**Plan / triage** — captures → proposals, approved queue → tasks *(Telegram: `/run`)*
```powershell
cd "C:/Users/Admin/Desktop/Vibe code/Meal prep app"
.\run-claude.ps1
```

**Build the next `status: codex` task** — auto-chains into review; its merge to `main` is rejected (D-100) *(Telegram: `/build`)*
```powershell
cd "C:/Users/Admin/Desktop/Vibe code/Meal prep app"
.\tools\Run-Codex-Build.ps1
```

**Review the pending `status: review` task** — applies the D-032 risk gate *(Telegram: `/review`)*
```powershell
cd "C:/Users/Admin/Desktop/Vibe code/Meal prep app"
.\tools\Run-Claude-Review.ps1
```

**Merge a held red-zone branch** — a task the reviewer left at `status: approved` (D-032). Replace `<id>`:
```powershell
cd "C:/Users/Admin/Desktop/Vibe code/Meal prep app"
gh pr create --base main --head task-<id> --fill
gh pr merge task-<id> --merge
```
(D-100: direct pushes to `main` are rejected; merge through a pull request.)

**Process queued Telegram command files** (rarely needed by hand)
```powershell
cd "C:/Users/Admin/Desktop/Vibe code/Meal prep app"
.\tools\Dispatch-Commands.ps1
```

**Options:** all runners take `-DryRun`. The review runner also takes `-NoAutoMerge` (review but never
touch `main` — inspect first) and `-NoPush` (merge locally, don't push).

> ⚠ **Never run `.\run-claude.ps1 -Scheduled` by hand.** `-Scheduled` is the Task Scheduler's signal to
> **shut the PC down** when the run ends. Plain `.\run-claude.ps1` is safe and will not power off.

## Sleep the PC and still dev remotely (D-033)

> ⚠ **Retired (D-100):** the remote `/go` → merge → deploy loop does not currently land on `main`, and
> the scheduled tasks described in this section are not registered on the current PC. Nothing drains
> queued commands. If the tasks come back, the runners must first be changed to merge through
> `gh pr create` / `gh pr merge`. Everything below is reference for that case, not current behavior.

The machine was set up to **sleep and still work for you**:

| Piece | Setting | Why |
|---|---|---|
| **Command Dispatcher** | Enabled · **WakeToRun = True** · wakes every **30 min** | Wakes the sleeping PC to drain queued Telegram commands (build → review → merge → deploy; merge now rejected, D-100) |
| **Sleep-after-idle (AC)** | **15 min** *(was: never)* | The PC actually sleeps when you walk away |
| **Claude Overnight** (9 PM / 2 AM) | Wakes PC, then **sleeps** it *(was: `shutdown /s`)* | A powered-**OFF** PC cannot be woken by a timer. Sleep/hibernate can. |
| **Dispatcher keep-awake** | Asserts `ES_SYSTEM_REQUIRED` while working | So a 10–15 min Codex build is never cut in half by the sleep timer |

**The remote loop:** send `/go` from anywhere → n8n writes it into the repo → within **≤30 min** the PC
wakes, builds, reviews, and (before D-100) merged and deployed if the D-032 gate said `done` → goes idle
→ sleeps again. Today that merge is rejected.

**Nothing is lost while asleep.** Commands queue in the repo via GitHub, and `StartWhenAvailable = True`
means the dispatcher drains the whole backlog on the next wake.

**Trade-off:** up to ~30 min latency on a remote command. Irrelevant for work you aren't watching.
Want it snappier? Shorten the interval (more wakes). Want fewer wakes? Lengthen it.

### What runs when — and what the master flag actually gates

Every app installed by the AI Dev OS registers **two** scheduled tasks. Not one each — two, both.
They do different jobs and are easy to confuse:

| Task | Fires | Job |
|---|---|---|
| **Meal Prep Command Dispatcher** | every **30 min** | Drains Telegram commands (`/status`, `/go`, `/build`, `/review`, `/merge`…) |
| **Meal Prep Claude Overnight** | **9 PM & 2 AM** | Autonomous run: triage captures → proposals → morning digest |

Both wake the PC. **Neither is "the automation" on its own** — they are just alarm clocks.

The thing that decides whether anything actually *happens* is one line in `run-claude.ps1`:

```powershell
$AUTOMATION_ENABLED = $false   # flip to $true once validated
```

That is **the single master flag for everything that mutates the repo unattended** — the overnight
run *and* the dispatcher's build/review/merge commands. It is deliberately not a schedule setting,
because scheduling and permission are different questions:

| | `$AUTOMATION_ENABLED = $false` | `= $true` |
|---|---|---|
| Tasks still fire on schedule | yes | yes |
| `/status`, `/next`, `/log` (read-only) | **work** | work |
| `/go`, `/build`, `/review` (mutating) | **blocked** | run |
| Overnight run does real work | **no — no-ops** | yes |

So a freshly installed app is **fully wired but deliberately inert**. Every alarm is set; nothing is
allowed to touch the repo yet. Turn it on only after you have watched one run:

- `/enable` from Telegram (flips the flag, commits, pushes), or edit `run-claude.ps1` by hand.
- `/disable` is the kill switch — it stops mutation without unregistering anything.

**Validate in this order.** `/status` first: it exercises the whole loop — n8n writes the command
into the repo, the dispatcher wakes and drains it, writes a reply to `captures/replies/OUTBOX.md`,
n8n relays it back to Telegram — while changing nothing. If `/status` replies, the machinery works.
*Then* `/enable`, then `/go`. (None of this lands on `main` until the runners use pull requests, D-100.)

### Importing the n8n workflows (read this before you touch n8n)

**Import the JSON files. Never hand-edit the nodes.** Every n8n failure this system has had came from
hand-editing: once it left one app's bot POSTing into another app's repo (both apps fed one repo,
the other went silent, nothing errored), and once it set an HTTP node to `Basic Auth` with empty
headers. The files in the repo are correct by construction — the right repo URL, the right auth
type, the right headers. Editing is how they stop being correct.

Use **Workflows -> ... -> Import from File**, not paste-into-canvas. If you see nodes named
`GitHub: create file1` (note the trailing `1`), you pasted into an existing canvas and now have a
half-old hybrid. Delete it and import properly.

Credentials, created once, named EXACTLY:

| Name | Type | Value |
|---|---|---|
| `Telegram Bot - Meal Prep` | Telegram | that app's bot token |
| `GitHub PAT - Meal Prep` | **Header Auth** | Name: `Authorization` · Value: `Bearer github_pat_...` |
| `X API - Meal Prep` | **Twitter OAuth1 API** | Consumer Key/Secret + Access Token/Secret from developer.x.com (OAuth 1.0 section — app permissions must be Read and Write before generating the Access Token). Used only by `n8n-x-content-poster.json`, a separate build-in-public posting pipeline — not part of the app's own AI Dev OS loop. |

Suffix **every** credential name with the app name — not just Telegram. A generic `GitHub PAT` looks
harmless with one app, but the moment a second app's workflow also wants a credential named exactly
`GitHub PAT`, you can no longer tell them apart in the picker, and the same silent by-ID mis-binding
described below applies to it too.

**THE TRAP: n8n binds credentials by ID, not by name.** The per-app credential names make a
mis-binding *visible*, but they do not *prevent* it — on import, n8n silently attaches the first
Telegram credential of the right type, which is usually the wrong app's bot. **After every import,
open the Telegram nodes and confirm the credential names the app you actually meant.**

That mis-binding has a second, nastier effect: **a Telegram bot can only have ONE webhook.**
Publishing a workflow bound to the wrong bot STEALS that bot's webhook. Fixing the credential later
re-points the *new* bot's webhook but leaves the *robbed* bot orphaned — its messages then vanish
silently. If a bot goes quiet after you fixed a credential elsewhere, **unpublish and re-publish its
inbox workflow** to re-register the webhook.

**Verify by routing, not by reading.** Send each bot a distinct plain message and confirm it lands
in that app's `captures/inbox/` and nowhere else. A workflow can look perfect and still be writing
into the wrong repo — GitHub answers `200 OK` either way.

**Import the fourth file too: `n8n-telegram-error-alert.json`.** It's not a workflow you trigger —
it's the target you point the other three at. After importing it, open each of Inbox/Digest/Replies
→ 3-dot menu → **Settings** → **Error Workflow** → select `[Meal Prep] Error Alert -> Telegram`.
Without this, a broken credential or wrong repo fails silently inside n8n forever — Telegram never
sees it (see the "verify by routing" trap above; a 401 in n8n still shows GitHub answering the
*webhook* delivery fine, since the failure happens one step later). This is what would have caught
the 2026-07 GitHub PAT outage (D-049) on the first failed message instead of three days of silence.

### Running more than one app

Each app gets its own pair of tasks, its own repo, and its own `automation.lock`, so two apps can
never collide. Their dispatchers deliberately share the **same 30-minute interval** rather than being
staggered: aligned triggers mean **one wake of the PC serves every app**. Staggering would wake the
machine once per app for no benefit.

Each app's `$AUTOMATION_ENABLED` is independent — a validated app can be live while a new one stays
inert.

### Dispatcher controls — these need an **elevated** PowerShell (Run as Administrator)
```powershell
Get-ScheduledTask -TaskName "Meal Prep Command Dispatcher" |
  Select-Object State, @{n='Wake';e={$_.Settings.WakeToRun}}, @{n='Every';e={$_.Triggers[0].Repetition.Interval}}

Enable-ScheduledTask  -TaskName "Meal Prep Command Dispatcher"   # Telegram polling ON
Disable-ScheduledTask -TaskName "Meal Prep Command Dispatcher"   # OFF
```

### Change how often it wakes (elevated)
```powershell
$t = Get-ScheduledTask -TaskName "Meal Prep Command Dispatcher"
$t.Settings.WakeToRun = $true
$t.Triggers[0].Repetition.Interval = "PT30M"   # PT15M | PT30M | PT1H
Set-ScheduledTask -InputObject $t
```

### Sleep timing (no elevation needed)
```powershell
powercfg /change standby-timeout-ac 15    # minutes idle before sleeping on AC (0 = never)
powercfg /query SCHEME_CURRENT SUB_SLEEP STANDBYIDLE | Select-String "Current AC"
```

## The mindset
> Old: *"How do I code this?"* → New: *"How do I keep the system flowing?"*

Inputs in (capture) → priority set (roadmap) → outputs reviewed (morning/evening). Everything between
runs itself. The three things you actually touch: **GUIDE** (how to capture), this file (how you work),
**ROADMAP** (what matters). Nothing else needs to be on your phone.

## How to "review" and revert (current reality)
`main` accepts changes only through pull requests (D-100), and merging one deploys live. So review
**before** `gh pr merge`; `/go` and `/merge` are not a way around this, since neither lands.

To undo a merged pull request (keeps history), from the repo folder:
```powershell
git fetch origin
git switch -c revert-<name> origin/main
git revert -m 1 <merge-commit>
git push -u origin revert-<name>
gh pr create --base main --head revert-<name> --fill
gh pr merge revert-<name> --merge      # the site redeploys
```
