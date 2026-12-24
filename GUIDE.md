# 📱 AI Dev System

> ⚠ **D-100: `/go`, `/merge` and the scheduled dispatcher do not currently land anything on `main`**
> (retired path; the scheduled tasks are not registered on this PC). Phone commands below are reference only.
> **Land approved work at the PC:** `git push -u origin <branch>` →
> `gh pr create --base main --head <branch> --fill` → `gh pr merge <branch> --merge`

**CAPTURE anytime** — just text the bot. A tag is optional (untagged = Claude infers type at triage):
- `/feature` or `/todo` → build queue
- `/bug` → known issues
- `/idea` / `/research` → parked (never auto-builds)

**APPROVE anytime** — no need to wait for the morning digest, no need to look up a number:
- `Accept` → applies each pending proposal's own recommended verdict, no number needed — **default to this**
- `Approve all` → approves literally everything pending, ignoring recommendations
- `Approve 3` · `Park 5` · `Reject 2` → target one specific proposal number (from the digest or a `/go` reply)

**THE FAST LOOP** *(retired, does not ship: D-100)* — was capture → shipped, no digest-waiting:
```
capture  →  /go (triages, tells you it's done)  →  Accept  →  /go (builds + reviews; merge rejected)
```
⚠ Until TASK-014 ships: the first `/go` won't triage a brand-new idle capture yet (known gap, already
queued for Codex) — use `/run` instead for that first step only. Once TASK-014 merges, `/go` covers
all three presses and this note goes away.

**BUILD** — `/go` was plan → build → review → merge → deploy. ⚠ It no longer lands on `main` (D-100); ship with the pull request above.

**AT THE PC — skip the ~30 min wait** *(retired: the dispatcher task is not registered on this PC, D-100)* —
commands waited for the Command Dispatcher's next tick (~30 min, D-033). To fire it instantly:
```powershell
cd "C:/Users/Admin/Desktop/Vibe code/Meal prep app"
Start-ScheduledTask -TaskName "Meal Prep Command Dispatcher"
```
Run this once after each phone message (capture, `/go`, `Accept`, `/go`) to drain the queue right
now instead of waiting for the timer. Doesn't change the standing 30 min interval — just fires this
one check immediately.

**OTHER COMMANDS**
- read-only: `/status` `/next` `/log`
- manual step: `/run` `/build` `/review`
- held red-zone task: merge by pull request (top of this card). `/merge TASK-014 yes` no longer lands (D-100)
- kill switch: `/stop` `/enable` `/disable`

**STEER** — `ROADMAP.md` top = next build · promote ideas when ready

> **Capture. Don't think.**

_Full playbook → `OPERATOR.md`._
