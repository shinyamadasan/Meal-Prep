# Owner checklist — genuinely open items (2026-11-29)

Claude keeps this list. Everything not listed here is decided or is Claude's to do. Already decided
(not asked again): Phase 2 D1-D3 (adopted 2026-11-27, D-092); unknown names declare a food type
(D-093); same-day freeze then thaw, thaw history, food classification, word lists (D-094); where
prep-ahead items live (D-094 item 6: prepared-but-raw → Kitchen pantry lot, cooked → Ready food);
no Firestore TTL on Spark (D-092).

## Decisions (recommended default in bold — reply "defaults" to accept all)

1. **REST access at Phase 1 deploy:** **retire `BRIDGE_API_TOKEN` (set a random value nobody keeps)**,
   or keep it. ChatGPT uses only `/mcp`; the REST routes bypass three Phase 1 protections.
   (`planning/PROP-041-P1-RELEASE.md` §2.1)
2. **Shared safety rules read chat thaw history (D-094 item 5):** **yes** — the app then shows the same
   days-left as chat for a lot thawed through chat. Records without history read exactly as today and
   no app screen changes. If no: chat-thawed lots read "expired" in the app while chat counts thaw
   history (app stricter, not unsafe).
3. **Cooking with kept-expired food (app, after the D-090 freeze lifts):** **never deduct expired or
   kept-expired lots when cooking**; show them as excluded (the prototype already does this). Until
   the freeze lifts, the app keeps today's behaviour.

## Approvals only you can give (no decision needed)

- Phase 1 release: approve `planning/PROP-041-P1-RELEASE.md` (merge `prop041-p1` + both deploys),
  plus owner steps O2 (Cloudflare logs before retiring the token), O3 (IAM
  `datastore.entities.create`), O4 (`npx wrangler login` or run the deploy steps), O5 (ChatGPT smoke
  6.3 + 6.4).
- Test-only fixes to `main` so `npm test` is green: TASK-102 (`task-102-tombstone-fixture-date`) and
  TASK-105 (`task-105-expiry-plan-weekday`).
- Phase 2 release, later: `prop041-p2` (TASK-097..101, 103, 104) once all are approved.
