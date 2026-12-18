# P0 Option A controlled app release

Owner2026-12-18 conditionally authorizes the established merge/deployment protocol after
qualification and secured backups. No additional feature scope. Worker/MCP/shared source is
identical to production dcb164a; this is an app-only release, retaining all twenty tools and D102.

## Qualification

- [x] Narrowed application source faa600f; recipe/photo compatibility and necessary photo-IO
      ordering exception independently reviewed. Candidate test/deferral record f8c5952.
- [x] Root full standard-port npm test:1158passed/27explicit owner-deferred cases/0failed.
      Prior alternate-port run is retained as invalid full-suite configuration, not a pass.
- [x] Bridge796/ledger13/import9 pass on unchanged applicable source; focused independent final
      review17passed/1authorizedskip plus4comparison/mutation checks; no in-scope must-fix.
- [x] Separate recipe(P1), photo(P1), nutrition-goal(P2) backlog tasks preserve original findings,
      severities, acceptance criteria and exact failing nutrition-goal reproduction.
- [x] Narrow canonical current-stock and recent MCP-record captures acquired through the existing
      authenticated Firebase CLI client, only relevant fields, zero production writes.
- [x] Full canonical root-document preflight backup saved privately and checksum verified. Stock
      fields compare equal semantically to narrow capture; revision stable between these reads.
      Wire object-key order differs and is not treated as changed data.
- [x] Private current-stock mobile replay passed: captured fields survive cold start, realtime,
      repeated saves, reopening and historical MCP recovery. Rendered390x844 checks pass.
      Mocked Firebase/auth; not physical-phone or MCP RPC. Bounded ledger has no December18 writes.
- [x] Ten canonical assets frozen in manifest; reverse code patch to dcb164a checks clean.
      Private legacy-source replay preserves stock/facts plus nonempty recovery backup/parked keys.
      Actual SW activation and conflict-choice UI not exercised in this probe; shell suites separate.
- [x] Existing owner ChatGPT connection: get_inventory and get_ready_food once each, confirm
      returned revisions/counts and intended latest values. Owner-only: root exposes no MCP tool.
      Owner reported both authenticated reads successful on2026-12-18 at the same revision; exactly one call each, no reconnection or stock mutation. Private counts/revision retained outside repository.

## Approved execution gates

- [x] Check main has not changed, existing release/CI state and sufficient provider window. Take
      immutable save-progress checkpoint before production rollout; usage unknown requires one.
- [x] Confirm writer pause via read-only samples, refresh private canonical backup immediately
      before merge, verify checksum and preserve existing photos/request ledgers. Never restore an
      older data snapshot over later MCP updates. Stop for owner action if clients keep writing.
- [x] Inspect rollback source dcb164a and upgraded cache/parked-copy preservation. Code-only rollback
      uses the reviewed merge commit or inspected previous shell; preserve canonical data and
      device backups. If unsafe, contain and forward-repair rather than lose parked edits.
- [x] Create linked PR, verify checks/source identity and merge with a merge commit under the
      owner's conditional release approval only after all prerequisites pass.
- [x] Verify GitHub Pages publication: ten shell assets match canonical Git bytes, new cache
      generation, initialization/mobile navigation, no new data-loss/safety errors.
- [x] Read current canonical stock after publication, compare against sealed preflight snapshot
      allowing only explained legitimate client activity. No synthetic production inventory writes.
- [x] Existing ChatGPT connection and physical-phone readback: open updated app twice and confirm
      actual pantry/cooked records. Distinguish owner physical acceptance from local mobile emulation.
- [x] Final consolidated production report, qualification limits and deferred tasks; stop feature work.

Private evidence stays outside the repository under the task-specific release folder. No real stock,
food names, household IDs, tokens, cookbook contents or raw request records belong in public logs.

## Production verification2026-12-18

PR17 merged as816c87be6c39e756bcbfef8b0ac71382caa6aaa5. All ten live asset hashes match the frozen manifest. GitHub Actions run50379896678 succeeded: local1158passed/27authorized skips; production155passed/4skips. Canonical pantry, cooked meals, immutable consumption facts, deletion records and revision compare unchanged against the sealed immediate premerge backup. No production data writes were performed. Owner physical-phone acceptance passed: pantry and ready food correct, no unexpected conflicts. Release acceptance complete; feature development frozen.
