# Changelog

> **Codex writes; Claude reads.** Append-only. One entry per completed task.
> Archive entries older than the current milestone to `docs/history/changelog-archive.md`.

---

### 2026-12-27 - Release check for PR 35
- `workers/conversational-bridge/test/mcp-undo.node.js`: one undo test mixed a fixed date with the machine clock and failed from 2026-12-27 on (`undo_expired`, 30 days). It now pins the clock. Test only; no Worker code changed.

### 2026-12-26 - Release check for AP-MP-20261225-127
- `style.css`: the Bulk Add text box is 96px (was 128px) on phones up to 700px high. On the Linux check runner the instructions wrap one line more and the box ended behind the new footer.
- `tests/ffs-release-blockers.spec.js`: wait for the add-item form to focus its name field before filling it.
- `sw.js`: shell manifest regenerated.

## AP-MP-20261225-129 · 2026-12-25 (autopilot)
- `style.css` (768px and below): `.dash-attn-review-btn` has an invisible 44px hit area (`::after`). The visible button, the header and the card height are unchanged. The area leans upward so it stops above the open list.
- `tests/mobile-home-review-target.spec.js` (new, 6 cases). `sw.js` shell manifest regenerated.
- A tap just above or below the small pill, which used to toggle the list, now opens the attention view.

## AP-MP-20261225-127 · 2026-12-25 (autopilot)
- `style.css` (768px and below): the footers of Edit/Add Recipe, Add meal and Bulk Add stick to the bottom of the dialog, with both buttons in one row. `scroll-padding-bottom` keeps a focused field above the bar. Recipe Details and desktop are unchanged.
- `style.css` (768px and below, height 700px or less): the Bulk Add box is 128px high so it ends above the footer.
- `tests/mobile-modal-footer.spec.js` (new, 7 cases). `sw.js` shell manifest regenerated.
- Seen, not changed: at 200% text Edit Recipe scrolls sideways (55px at 390px wide), the same as before this change. At 320x568 Bulk Add opens scrolled to its auto-focused box, with the title out of view.
-> status set to `review` in TASKS.md. No release without a separate owner yes.

## AP-MP-20261225-127 · 2026-12-25 · rework 1 (autopilot)
- Fixes the review finding: the Bulk Add reasons for rejected lines were hidden behind the sticky footer.
- `style.css` (768px and below): a non-empty `#bulk-add-warnings` sticks just above the footer, at most 96px high and scrollable. While it has content, the text box is 128px high and `scroll-padding-bottom` is 176px.
- `tests/mobile-modal-footer.spec.js`: 8 cases added (390x844, 390x701, 390x667, 360x640; 1 and 6 rejected lines). `sw.js` shell manifest regenerated.
- Known limit: on short phones the list can cover the lower part of the text box until the sheet is scrolled (about 62px at 390x667; at 360x640 the box opens below the list). It can always be scrolled clear.
-> status `review`.

## AP-MP-20261225-122 · 2026-12-25 (autopilot)
- `app.js` `renderIngredientBrowserContent`: a lot's quantity is labelled with the lot's stored unit, not the ingredient database's default (a 500 g lot read "500 kg"). A lot with no stored unit reads "no unit".
- Display only: no stored unit or quantity is rewritten or converted, and the save path is unchanged.
- `tests/ingredient-browser-units.spec.js` (new, 3 cases). `sw.js` shell manifest regenerated.
- Seen, not changed: at desktop width a four-digit quantity is slightly clipped by the narrow input.
- Quantities typed while the wrong unit was shown are not detected or corrected.

## AP-MP-20261224-103 · 2026-12-25 (autopilot)
- `style.css` (768px and below): `.slot-cooked-btn` is at least 44px high (was 21px). Filled By day slots grow to fit it. Text size and desktop are unchanged.
- `style.css` (768px tap-target rule): `.meal-slot::after` (the press shimmer) has `pointer-events: none`. Without it a 150ms press on the button opened the recipe picker instead of the portions dialog.
- `tests/mobile-tap-targets.spec.js` (6 new cases). `sw.js` shell manifest regenerated.
- Seen, not changed: the button text is still small (about 10px). The slot's meal label is white on a pale background in filled slots and hard to read.

## AP-MP-20261224-082 · 2026-12-24 (autopilot)
- `style.css`, `@media (max-width: 768px)` Price Book block: `.ingcat-store-remove` is at least 44x44px inside a taller `.ingcat-store-tag` chip; `.ingcat-price-input` and `.ingcat-unit-select` are at least 44px high with 16px text. Desktop rules unchanged.
- `tests/price-book-mobile-targets.spec.js` (new, 6 cases). `sw.js` shell manifest regenerated.
- Not changed: removing a store is still immediate, with no confirmation or undo. A larger button is also easier to hit, so a follow-up task for confirm or undo is worth deciding.
- Phones wider than 768px in landscape still get the desktop table and its small controls.

## AP-MP-20261224-081 · 2026-12-24 (autopilot)
- `style.css` (768px and below): `.cooked-storage-toggle` buttons are at least 44px high and may wrap their labels. No JS change; desktop is unchanged.
- `style.css` (same rule): `.cooked-card-main` wraps and the name takes the free space, to stop the freshness badge running off the screen at 200% text. The portions pill now sits next to the badge instead of mid-row.
- `tests/cooked-storage-toggle-tap-target.spec.js` (new, 4 cases). `sw.js` shell manifest regenerated.
- Seen, not changed: at 200% text the date input is slightly wider than the cooked card.

## AP-MP-20261224-083 · 2026-12-24 (autopilot)
- `index.html`: the viewport meta no longer has `maximum-scale=1.0` or `user-scalable=no`, so pinch-zoom is allowed.
- `style.css`: at 768px and below, and on any touch-only device (phones held sideways, tablets), every `input`, `select` and `textarea` is 16px. It uses `!important` because component classes were overriding the existing 16px rule.
- `style.css`, same widths: wider Qty/Unit, cooked protein and browse-quantity fields so the larger text is not cut off; the date-type caret no longer overlaps its text. Desktop is unchanged.
- `tests/mobile-zoom.spec.js` (new, 5 cases). `sw.js` shell manifest regenerated.

## AP-MP-20261224-092 — ready for review (branch: auto/AP-MP-20261224-092)
- `style.css`: a container query on `#pantry-list .pi-item` (`max-width: 17rem`, so it follows the text size) wraps `.pi-row` when text is large. The name, date and badges wrap, `.pi-badges` moves below the name, side padding is 12px, and `.pantry-fresh-badge` gets `--radius-md` corners so long safety labels are not drawn as circles.
- `tests/kitchen-large-text.spec.js` (new, 7 cases). `sw.js` shell manifest regenerated. `app.js` unchanged; label wording, date calculations and stored data untouched.
- Seen, not changed: at 320px and 200% text, long words in names and quantity units break mid-word.

## AP-MP-20261224-090 · 2026-12-24 (autopilot)
- `workers/recipe-import/src/index.js` `isBlockedIp()`: IPv6 prefix checks now apply to IPv6 literals only, so hostnames and CNAME names such as fda.gov are no longer blocked.
- Now blocked: all of fe80::/10, private or reserved IPv4 carried in IPv4-compatible (`::127.0.0.1`) and NAT64 (`64:ff9b::7f00:1`) forms, and 100.64.0.0/10. Public IPv4 in those two forms stays allowed, as with mapped addresses.
- `workers/recipe-import/test/recipe-import.node.js`: 5 new cases.
- Not deployed; deploying the Worker is an owner decision.
-> status set to `review` in TASKS.md

## OWN-MP-261224174522 · 2026-12-24 (autopilot)
- `workers/conversational-bridge/test/request-capacity.node.js`, test `duplicate IDs singleflight per create while every caller retains its hash check`: the winning payload is read from the one non-replayed ok response instead of assumed. Each caller is checked by id, and the Firestore writes are counted (exactly 1).
- No Worker code changed.
-> status set to `review` in TASKS.md

## AP-MP-20261224-099 · 2026-12-24 (autopilot)
- `tests/signin-merge-household.spec.js` (2 new cases): planned batches survive sign-in (device-only and cloud-only both kept in `AppState`, `mealPrepAppData` and the fake cloud; cloud wins a shared id) and JSON import (new batch added, existing id keeps its servings, device-only batch kept, all still there after reload). `openSignedIn` now takes optional cloud and device documents.
- Test only; no change to `app.js`. No defect found.
→ status set to `review` in TASKS.md

## AP-MP-20261224-100 · 2026-12-24 (autopilot)
- `tests/plan-copy-template.spec.js` (new, 4 cases): day Copy/Paste (`copyDay`, `pasteDayInto`, `cancelCopyDay`) and Save Week then Load Saved Week, through the Plan tab's buttons, checked after reload. No application code changed.

## AP-MP-20261224-085 · 2026-12-24 (autopilot)
- `package.json`: new `manifest` script (`node tools/update-shell-manifest.mjs`).
- `CLAUDE.md` Deploy: runs `npm run manifest` and stages `sw.js`.
- `AGENTS.md` (new "Shell Manifest" section) and `TESTING.md`: when to run it, including after merges.
- `tests/app-shell-update.spec.js`: the drift assertion message names `npm run manifest`.
- No app code, `sw.js` or shell asset changed. Hard Rule 0 judged not to apply: no agent, workflow event, pipeline or hard rule changed.
- Seen, not changed: `TESTING.md` "When to run them" still says the tests run against the live site.
-> status set to `review` in TASKS.md

## AP-MP-20261224-086 · 2026-12-24 (autopilot)
- `tools/update-shell-manifest.mjs`: the asset list is now exported as `SHELL_ASSETS`. The generated manifest is unchanged.
- `tools/release-readiness-smoke.mjs`: `ASSETS` is `SHELL_ASSETS` plus `sw.js` (10 assets, was 6). New `--app-only` flag (`appOnly` in `verifyRelease`) checks the assets without a Worker URL; its report has `scope: "app-only"` and lists the Worker/OAuth checks under `notRun`. Passing both `--app-only` and `--worker`, or neither, is refused before any request.
- `tests/release-readiness.spec.js`: 4 new cases. `RUNTIME_REF` moved to main commit `492f482`, because the old ref predates `shared/shoppingRead.js`.
- Limit: the smoke cannot check a commit that lacks a current shell asset (for example one older than `shared/shoppingRead.js`); use the tool from that release's own checkout.
→ status set to `review` in TASKS.md

## AP-MP-20261224-087 — ready for review (branch: auto/AP-MP-20261224-087)
changed:
  - STATUS.md (keeps header and the 12 entries dated 2026-12-03 to 2026-12-22; adds archive link and rotation rule)
  - docs/STATUS_ARCHIVE.md (new; 140 `## ` entries moved unchanged, including the blocks previously appended at the bottom of STATUS.md)
tests: none, docs only; see TEST_REPORT.md
blockers: merging needs owner approval, because this is a one-time move under the "never edit past entries" convention
deviations: STATUS.md is edited because the task names it, although the autopilot's general instructions say not to edit it. Other documents that cite older STATUS.md entries by date (for example workers/conversational-bridge/README.md) were not changed; follow the archive link.
note: an entry added to STATUS.md on main after f951807 may conflict on merge; keep it in STATUS.md.
→ status set to `review` in TASKS.md

## TASK-099 — STRICT review 8 rework: MF-A, MF-B, should-fixes 1-4 (branch: task-099-register-edit; on a560a46)
Builder: Claude sub-agent standing in for Codex. Bridge only (`workers/conversational-bridge`) plus
this file and TEST_REPORT.md: no `app.js`, `shared/`, ledger or `index.html` change; no deploy.
Word lists NOT extended beyond what review 8 listed (the tech lead stopped the word-list chase;
D-093 trusts the declared type). Commits: `de54bce` (implementation + pinned tests updated),
`631079a` + `306b73a` (new `test/mcp-review8.node.js`), `28b5a92` (README), then this entry.
- **MF-A (regression from review 7's single normalised spelling).** `nameSafety.js`
  `nameMatchVariants(name)`: the name words are read over (1) the name as typed, (2) `\p{Cf}` and
  `\p{M}` replaced by a space, (3) `\p{Cf}` deleted then NFKC, (4) NFKD with `\p{M}` stripped then
  NFKC — each with `_` as a space and with and without the camelCase split — and `nameWordRule`
  keeps the STRICTEST reading (shortest limit). Every path that reads a name goes through
  `nameWordRule` (`unrecognizedSafetyRule`, `knownNameMeatWords`, `foodTypeConflict`,
  `stricterNameClock` -> `pantrySafety` read, add, update, undo), so all agree.
  `normalizeNameForMatch` stays (spelling 3, split) for its existing callers/tests. Now read:
  "Chicken<ZWSP>thighs", "Pork<ZWSP>mince" (ground/2), "Ground<ZWSP>pork" (ground/2),
  "Beef<WJ>steak", "Chicken<BOM>breast", "Chicken<ZWNJ>wings", "Chicken<ZWJ>wings",
  "Shrimp<SHY>cocktail", "Chickeń" (precomposed and n + combining acute), "Chícken", "Póllo",
  "Camarón". To make the required "Camarón" test read, "camarones" became "camaron(?:es)?" (the
  one word-list touch, implied by the listed test).
- **MF-B (tech-lead design decision).** The name-based cooked yield is removed: `namedCooked`,
  `COOKED_WORDS`, `RAW_STATE_WORDS` deleted; `governingNameRule(record)` is now just the name-word
  rule (no `today`, no shared-rule check). Nothing remains that can lengthen a raw clock: a name
  that reads as raw poultry / fish / meat / ground / cured (any spelling) is always on that raw
  clock for writes and reads, whatever cooked / leftover words it has and whatever its `foodType`.
  The 4-day cooked clock applies only to names with no raw-protein word ("Leftover adobo",
  "Cooked rice"). `cookedTypeNote` (the cooked refusal note) now says cooked dishes containing meat
  or fish are held to the raw clock in the pantry and to use `record_ready_food` for ready-to-eat
  cooked food (the "or name it as cooked" advice is gone). `src/mcp.js` `add_pantry_item`
  description says the same, drops the "unless the name itself says cooked or leftover" exception,
  and says the declared type governs a name the bridge does not recognise (ask when unsure).
- **Pinned tests changed (intended behaviour change).** "Cooked chicken curry", "Cooked chicken
  adobo", "Leftovers chicken soup" are now 2-day poultry and "Leftover pork stew" a 3-day whole cut
  (typed cooked: stored `shelfLifeDays` 2/3, clock 2/3, refused one day past it; app-shaped
  untyped: the same clock) — `mcp-review7.node.js` (test renamed "MF-B: ...") and
  `mcp-food-type.node.js` ("MF-B read: ..."). Chat is stricter than the app here (D-091): the app
  still applies the shared 4-day cooked-leftover rule.
- **Should-fix 1.** `update_pantry_item` refuses (`food_type_conflict`, zero writes) a new
  `foodType` whose own fridge limit is longer than the stored type's, or than the type the name's
  raw class belongs to (`nameClassTypeDays`: poultry / seafood / fish-or-meat 2; ground, whole cut,
  variety, raw sausage, cured 3). The existing `readFridgeLimit` check stays. Interpretation:
  "longer than the name's raw class" is read as the class's *type* limit, not its clock days, so
  untyped "Pork mince" (ground, 2-day clock) may still be typed `raw-meat` (its natural type; the
  2-day name clock still applies) — refusing it would leave a ground-meat name no usable meat type.
  Pinned test changed: untyped "Chicken Curry" -> `cooked` is now refused (review 7 allowed it).
- **Should-fix 2.** `FIXED_NON_MEAT` "sabaw ng <word>" -> only `manok|baka|baboy|buto|gulay`.
  "Sabaw ng isda" / "Sabaw ng hipon" read seafood/2 again (typed produce / condiment refused).
- **Should-fix 3.** Cleared: "Buko meat", "Beyond meat" (meat `clearBefore`), "Meat pie crust"
  (meat `clearAfter`), "Siomai wrapper(s)" (`NAME_ONLY_GROUND.clearAfter` wrappers), "Drumsticks
  (moringa)" / "(malunggay)" and "Kidney beans" (`FIXED_NON_MEAT`; the rest of the name is still
  read, "Kidney beans with pork" is pork). Left as is, documented: "Jarred liver spread", "Liver
  spread", "Pork and beans", "Crab sticks".
- **Should-fix 4 (README).** New "Residual risk accepted under D-093" known-gap entry (other
  scripts / languages, joined compound words like "Chickenthighs", misspellings, long-tail regional
  names; for unknown names the declared `foodType` governs and chat must ask when unsure), a
  "Review 8 name rules" bullet, and the cooked-yield paragraph rewritten (no yield).
- **Behaviour changes (all stricter):**
  - Cooked- / leftover-named lots that name raw poultry, fish or meat are on the raw clock (2 or 3
    days, or 1 for liver / crab words) instead of 4 — chat- or app-created, typed `cooked` or not.
  - Names with invisible characters or accents now read as raw protein (above).
  - A format character or combining mark between a meat word and its false friend can keep the
    meat reading ("Chicken<ZWSP>stock" reads as poultry via the as-typed spelling).
  - `update_pantry_item` type changes bounded by the stored type and the name's class type.
  - "Sabaw ng isda" / "Sabaw ng hipon" read as fish again. Only SF3 clears loosen, for the listed
    non-meat names.
blockers: none for review.
→ status stays `review` in TASKS.md (not changed by this builder)

## TASK-099 — STRICT review 7 rework: MF-1, MF-2, should-fixes 1-5 (branch: task-099-register-edit; on 798e88e)
Builder: Claude sub-agent standing in for Codex. Bridge only (`workers/conversational-bridge`) plus
this file and TEST_REPORT.md: no `app.js`, `shared/`, ledger or `index.html` change; no deploy.
Commits: `0dd4dbd` (implementation + pinned tests updated), `82ea452` (new
`test/mcp-review7.node.js`), then README and this entry.
- **MF-1 (Claude's decision as tech lead, applying D-093 "name words only tighten").** A declared
  or stored `foodType: 'cooked'` never removes a raw clock the name gives. `nameSafety.js`:
  `namedOrTypedCooked` is replaced by `namedCooked(name)` — the name must say cooked / leftover(s)
  and must NOT also say raw, uncooked, marinated, marinade, fresh, cut(s), pack(s), bone(s), half- /
  par- / semi-cooked, partly / partially, or "for <dish>"; the `record.foodType === 'cooked'` branch
  is gone. New `governingNameRule(record, today)` is the one name rule after that yield, and
  `stricterNameClock` no longer takes `{ yieldToCooked }`: the read path (`inventory.js`
  `pantrySafety`), `readFridgeLimit`, the add path (`fridgeClock`, past-limit, printed-date checks,
  the shelf-life cap) and `fridgeLifeFor` all use the same yield, so **writes and reads agree**.
  Repros, each typed `cooked`, fridge, bought D0, and untyped app-shaped (category '' and Protein):
  "Raw chicken adobo cut", "Raw shrimp for curry", "Uncooked chicken adobo", "Marinated chicken
  adobo", "Chicken for curry", "Raw fish soup pack", "Chicken soup bones" read expired (not usable)
  on D+3; "Cooked chicken curry" / "Leftover pork stew" keep 4 days (stored shelf life 4, a bought
  date 3 days back accepted).
- **Pinned "Chicken Curry typed cooked" test changed (intended).** Typed `cooked` it is now the
  2-day poultry clock on the write (`shelfLifeDays` 2, bought 3 days back `past_safety_limit`) and
  on the read (expired / past-safety-limit on D+3; before: usable on the 4-day cooked rule, and a
  chat-registered one showed "estimated window passed" D+3-D+4). This resolves the review-6
  "write path does not yield" finding the other way: neither path yields to a declared type.
- **Tool description (`src/mcp.js`, `add_pantry_item`).** Besides routing ready-to-eat food to
  `record_ready_food`, it now says a cooked dish whose name names raw poultry, fish or meat is held
  to the raw clock even with `foodType: 'cooked'` unless the name says cooked or leftover (and not
  raw / uncooked / marinated / fresh / cut / pack / bones / "for <dish>"); that a known canned or
  shelf meat name in the fridge needs `foodType` (an opened can is `cooked`); `unreadable_name`
  (ask the user to retype); and that jarred clears only fish and a raw / uncooked / fresh word
  blocks the canned clear.
- **MF-2.** Bare `meat` / `meats` (whole cut, 3 days), cleared only by "coconut / imitation /
  plant-based meat" right before and "meat tenderizer / tenderiser / substitute / alternative /
  analogue", "meat-free" right after; "ground / minced / mince meat" are 2-day ground.
  `DB_DERIVED_RULES`: built once at module load from `INGREDIENT_DB` — every entry whose shared
  fridge class (`pantryFridgeSafety` on the entry as a fridge lot) is poultry, seafood, ground,
  whole-cut, raw-sausage, variety or cured-processed adds its name and aliases (lowercased,
  word-bounded, optional plural s, parenthesised parts split) with **that entry's class and fridge
  limit**. The hand-written lists stay. "Karne ng baka", "Karne ng baboy", "Raw meat", "Meat",
  "Ground meat", "Minced meat", "Mixed meat" typed `produce` -> `food_type_conflict`; "Coconut
  meat" typed produce accepted.
- **Should-fix 1.** `knownNameMeatWords(name, today)`: a known (exact or alias) name with no shared
  fridge rule whose words read as raw meat, fish or cured meat ("Tuna flakes", "Tuna in oil", "Tuna
  in water", "Corned beef", "Karne norte", "Palm corned beef", "Beef cubes") needs `foodType` in the
  fridge: `add_pantry_item` (given or inferred storage fridge) and `update_pantry_item` moving it
  into the fridge with no stored or sent type -> `needs_food_type` (message: ask the user; an opened
  can is `cooked`). `foodTypeConflict` takes the lot's storage: in the fridge a non-safety type on
  such a name conflicts; a safety type governs the clock. Counter / freezer unchanged (no type).
- **Should-fix 2.** `normalizeNameForMatch`: NFKC, `\p{Cf}` (zero-width space / joiner, word
  joiner, soft hyphen, BOM) and U+180E removed, camelCase and `_` as spaces, typographic
  apostrophes, lowercased — for matching only; the name is stored as given. The known-name check
  stays on the trimmed exact name (as the shared rules read it), so "Chicken_Breast" is read by the
  words, never treated as the known Chicken Breast that the shared read would not recognise.
  `isUnreadableName`: Latin mixed with Cyrillic or Greek letters -> new refusal `unreadable_name`
  on `add_pantry_item` (ask the user to retype).
- **Should-fix 3.** New words: whole cut spareribs, tenderloin, ribeye / rib eye, soup bones,
  trotters, cerdo; variety bone marrow, sisig; poultry drumstick(s), wing(s), thigh(s), pollo,
  poulet, "breast" alone or with cut words only; seafood frog legs, crabmeat, langoustine, abalone,
  uni, roe, ikura, sashimi, ceviche, lox, gravlax, surimi, tinapa, sapsap, tamban, dilis, dulong,
  espada, dalag, pampano, talakitok, bisugo, pescado(s), camarones; ground embutido, siomai /
  shumai, lumpia / shanghai filling, lumpiang shanghai; cured hamonado (2); fish-or-meat kikiam,
  tartare, carpaccio. Fixed non-meat forms: drumstick leaves / pods, moringa / malunggay
  drumsticks, Carabao mango(es), winged / wing beans, "sabaw ng ..."; bagoong / patis are false
  friends after a seafood word and "bagoong" / "fermented" before one clears it (these came up
  because should-fix 1 now reads known aliases such as "drumstick leaves", "Carabao mango",
  "shrimp bagoong", "sabaw ng baka").
- **Should-fix 4.** A raw / uncooked / fresh word anywhere blocks the canned clear; jarred / jar
  forms clear only seafood-class words; "style" / "styled" between never clears.
- **Should-fix 5.** `cookedTypeNote`: `past_safety_limit` (add and update) and
  `unsafe_printed_date` on a lot typed `cooked` whose clock comes from the name
  (`stricterNameClock(...).fromName`) say the name names raw poultry, fish or meat, ask the user
  whether it is cooked, and point cooked ready-to-eat food to `record_ready_food`.
- **Tests.** New `test/mcp-review7.node.js` (11 tests); `mcp-food-type.node.js` (Chicken Curry
  pin, "Chicken eggs and liver" now variety/1), `mcp-safety.node.js` (parity: "Smoked Sausage"
  gains a 7-day cured clock, verdict unchanged), `mcp-pantry-items.node.js` ("Jarred liver spread"
  -> "Canned liver spread" in the cleared list) updated for the intended changes.
- **Behaviour changes for names that previously needed no extra input (all stricter):**
  - Known canned / shelf meat names in the FRIDGE ("Tuna flakes", "Tuna in oil", "Tuna in water",
    "Corned beef", "Karne norte", "Palm corned beef", "Beef cubes") now need `foodType`.
  - Unknown names now read as raw protein that did not before (so they need a safety type, and a
    non-safety type is `food_type_conflict`): bare "meat"; INGREDIENT_DB-derived words ("karne",
    "baka", "baboy", "sugpo", "calamares", "alimasag", "tahong", "franks", "jamon", ...); the
    should-fix 3 words; "Jarred chicken / pork / liver spread"; "Canned-style ..."; "Canned raw
    ...". Workaround as before: say canned or tinned (jarred for fish).
  - Shorter limits: "liver" / "atay" read 1-day variety and crab / mussel / clam words 1-day
    seafood in unknown names (the DB limit; before 2). "Smoked Sausage" gains a 7-day cured clock
    (before none).
  - A lot typed `cooked` whose name names raw poultry / fish / meat and does not say cooked /
    leftover (e.g. "Chicken Curry") runs on the raw clock on read and write.
  - Names mixing Latin with Cyrillic / Greek letters are refused (`unreadable_name`).
  - None of these loosen anything: every change only adds a refusal, a question or a shorter clock.
- **Docs.** README: the cooked-leftover yield paragraph rewritten (MF-1, writes = reads, behaviour
  change, cooked-type wording), friction workaround (jarred fish only), and a new "Review 7 name
  rules" bullet (meat words, DB-derived words, known canned names in the fridge, normalisation,
  `unreadable_name`, new words, canned rules).
blockers: none for review.
→ status stays `review` in TASKS.md (not changed by this builder)

## TASK-099 — D-093 foodType + STRICT review 6 fixes, finished (branch: task-099-register-edit; on 13ccb91)
Builder: Claude sub-agent standing in for Codex. Bridge only (`workers/conversational-bridge`) plus
this file and TEST_REPORT.md: no `app.js`, `shared/`, ledger or `index.html` change; no deploy.
Commits: `13ccb91` (previous builder's WIP: D-093 `foodType` on `add_pantry_item` /
`update_pantry_item`, review-6 MF-1..MF-4 name fixes and should-fixes, existing tests adapted),
`ac15fcb` (new tests + one implementation fix), `4ab46b9` (README), and this entry.
- **D-093 (13ccb91).** `foodType` enum (`raw-meat`, `raw-poultry`, `raw-seafood`, `cured-meat`,
  `cooked`, `produce`, `dairy`, `eggs`, `bread-grain`, `pantry`, `condiment`) on both tools.
  Required on add when the name is not an exact or alias `INGREDIENT_DB` entry (`needs_food_type`).
  Stored as `foodType`; for an unknown name it sets `category` and `shelfLifeDays`; safety types
  (2/2/3/3/4 days) are safety lots (stated storage and bought date, never the counter, fridge limit).
  `food_type_conflict`: a non-safety type on a name that reads as meat or fish, or a type looser
  than a known name's shared class. Reads (`stricterNameClock`) take the strictest of shared, name
  and stored-type clocks. `update_pantry_item` only sets the same or a stricter type
  (`readFridgeLimit`); `unsafeRestoreReason` refuses an undo to a looser type; the storage-only
  exception needs a known name or a stored / sent `foodType`. The `add_pantry_item` tool
  description says to send the type only when the user's words make it plain, otherwise ask, never
  guess (checked, unchanged this round).
- **Review 6 (13ccb91).** MF-1: dish words (adobo, curry, stew, soup) no longer make the read yield
  to the shared cooked-leftover rule; only "cooked" / "leftover(s)" in the name or `foodType:
  'cooked'` do. MF-2: canned / tinned / jarred clears only the meat word next to it. MF-3: a veggie
  word clears only right before the meat word (ground / minced / burger / style between). MF-4:
  new words cream dory, dory, pangasius, basa, pompano, grouper, talaba, kani, hen, cornish hen,
  pato, kambing, luncheon meat, deli meat, bologna, fillet / filet. Should-fixes: butter, oil,
  cream, milk, eggs, mushroom clear only at the end of the name (oyster mushrooms anywhere);
  "dried" clears only fish / seafood words.
- **Implementation change this round (`nameSafety.js`, `clearedByPreserved`).** "(canned)" / "in
  can" AFTER the meat word now allows up to two plain words between, like the canned-BEFORE rule,
  so "Chicken thighs (canned)" clears as review 6 MF-2 specifies (13ccb91 cleared only "Tuna
  (canned)" with the marker directly after the word). A joining or sauce word between still blocks
  it ("Chicken and corn (canned)", "Chicken with rice (canned)", "Chicken thighs in BBQ sauce
  (canned)" stay raw poultry); "Raw chicken (jarred sauce)" and "Canned corn and chicken thighs"
  are unchanged (raw poultry). Shared helper `plainWords()` for both sides.
- **Tests.** New `test/mcp-food-type.node.js` (16 tests, see TEST_REPORT). Every refusal asserts
  the code, zero commits, an unchanged store and request map, and the requestId unspent.
- **Docs.** README TASK-099 section: `foodType` bullet (enum, when required, stored fields,
  conflicts, reads, app preservation), name rules (MF-2/MF-3/MF-4, vague friends, dried), friction,
  the cooked-leftover yield and the Chicken Curry change, update / storage-only / undo rules,
  results (`foodType`), Known gaps.
- **Behaviour changes (intended, D-093 / review 6):**
  - Every name the ingredient list does not know now needs `foodType` (`needs_food_type`).
  - A known name with a looser type is refused (`food_type_conflict`), e.g. "Chicken Breast" as
    `cooked`, `raw-meat` or `produce`.
  - An unknown meat or fish name with a safety type is now accepted in the fridge ("Cod fillet" as
    `raw-seafood`: 2 days; before D-093 it was `unrecognized_food`).
  - An unknown name typed `pantry` or `condiment` is stored with `staple: false` (category Pantry
    would read as a staple in the app).
  - "Beef jerky" / "Bacon bits" (and other shelf-stable meat named without canned / tinned /
    jarred) typed `pantry` is `food_type_conflict`; typed `cured-meat` it is refused on the counter
    — accepted friction, workaround documented.
  - **Chicken Curry parity change:** an untyped "Chicken Curry" (parity fixture
    `chicken-curry-past-cooked-limit`, bought @-5) now reads on the raw poultry clock: still
    expired / not usable, `daysLeft` -1 -> -3. Intended (MF-1); `test/mcp-safety.node.js` asserts
    it is the only fixture case the bridge clock changes.
- **Finding — app keeps `foodType` (no app change).** The app's pantry edits change the record in
  place (`applyPantryStorage()`, `updatePantryDate()`), `buildFirestorePayload()` saves the whole
  `pantry` array, and the sync merges (`unionById()` in `mergeCloudConflict()`, `unionByIdLWW()`)
  keep or replace whole records, never pick fields, so an unknown field such as `foodType`
  survives app edits and sync. (A concurrent edit that loses by last-write-wins loses its
  `foodType` change the same way it loses any other field; the bridge then falls back to the shared
  and name rules.) No app change.
- **Finding — write path does not yield for a typed-cooked meat name (recorded, not changed).**
  `add_pantry_item({ name: 'Chicken Curry', foodType: 'cooked', storage: 'fridge' })` stores
  `shelfLifeDays: 2` (the poultry name word caps it; the write paths never yield) and refuses a bought
  date 3 days back (`past_safety_limit`), while the read applies the 4-day cooked rule: the lot shows
  "use soon" to D+2, "estimated window passed" (check, usable) on D+3-D+4, expired on D+5. Stricter
  than the app-shaped lot only, never looser. Whether the write path should yield to a declared
  `cooked` type (D-093 "declared type drives") is a Claude/owner call; pinned in the test as found.
blockers: none for review.
→ status stays `review` in TASKS.md (not changed by this builder)

## TASK-099 — STRICT review 5 fixes (branch: task-099-register-edit; on da48ed2)
Builder: Claude sub-agent standing in for Codex. Bridge only: no `app.js`, `shared/`, ledger,
`index.html` or stored-shape change; no deploy. Every new refusal throws before the
`requestWriteTool()` commit (zero writes, no request record, `requestId` unspent) and tells chat to
ask the user to check the item in the app. WIP `02dd5ec` (MF-A, MF-B, MF-C, should-fix tests).
- **New module `src/operations/nameSafety.js`.** The name-only rules, `unrecognizedSafetyRule()`,
  `fridgeRuleFor()`, `stricterNameClock()` and `fridgeClock()` moved out of `pantryItems.js` so the
  write paths and the `inventory.js` read path use one clock (no import cycle: it imports only the
  shared rules).
- **MF-A (fail closed on names).** The connector split (`NAME_ONLY_CONNECTORS`) and per-part false
  friends are gone. For a name `INGREDIENT_DB` does not know, every meat or fish word occurrence is
  read; it is cleared only when a false-friend word follows it immediately as one phrase (spaces or
  hyphens only, optionally a sauce-style word: curry, bbq, barbecue, teriyaki, satay), "balls"
  follows fish/squid/shrimp/prawn/cuttlefish/lobster/crab, a veggie word comes just before it in the
  same phrase (at most two non-joining words between), "dried" comes right before it, or it is part
  of a fixed non-meat form (lamb's lettuce incl. typographic apostrophe, hearts of palm,
  artichoke/palm/celery/romaine/lettuce hearts, gooseberries). A name with canned/tinned/jarred is
  not a raw safety lot. The strictest uncleared occurrence wins. "Chicken wings w/ / + / / / - / ; /
  (...) / plain / on / plus ...", "Pork chops w/ rub", "Salmon fillet w/ butter", "Pork belly +
  seasoning", "Beef strips (oyster sauce)", "Chicken thighs marinade", "Chicken n gravy" are raw
  protein. "cubes" is no longer a false friend ("Beef cubes" is raw beef). No other shared exclusion
  word (beans, tofu, eggs, lentils) clears a meat word.
- **MF-B (printed date within the name clock).** `printedPastNameClock()`: on `update_pantry_item`,
  a NEW printed date (or kind change) on a safety lot ending up in the fridge that ends after
  `stricterNameClock()` (shared rule null or looser), or on a lot with no bought date, is refused
  `unsafe_printed_date`. Same check on `add_pantry_item` in the fridge. A shared-rule lot is
  unaffected (the shared read already caps it).
- **MF-C (read path).** `pantrySafety()` applies `stricterNameClock()` to fridge lots: past it ->
  `expired` / `past-safety-limit` (label "ground, 2-day limit"), usable false; no bought date ->
  `expired` / `no-bought-date`; otherwise `daysLeft` = the sooner clock (and use-soon). Stricter
  only. Parity exception: a lot the shared rules read as `cooked-leftover` ("Chicken Curry",
  fixture `chicken-curry-past-cooked-limit`) keeps the shared verdict on read
  (`yieldToCooked`); writes keep the stricter raw clock ("Chicken adobo cut" matches the shared
  cooked words). `pastStricterLimit()` now asks the shared rules alone
  (`FoodSafety.pantryLotAvailable`) whether the lot would read usable, so its existing refusals
  are unchanged now that the bridge read is stricter.
- **Should-fixes.** Stored storage that lower-cases to "fridge" ("Fridge", " FRIDGE ") is read as
  the fridge for the safety verdict only (`fridgeCased()`); the item reports the stored value,
  nothing is written; other storages are not normalised (would read looser). README documents the
  accepted friction ("Mackerel in tomato sauce", "Pork and beans", "Vienna sausage", "Liver spread"
  refused on the counter unless named canned/tinned/jarred; workaround) and that an unrecognised
  fish such as "Cod fillet" stays refused in the fridge by design. No allowlists added.
- **Docs.** README TASK-099 section: "Names fail closed", "Accepted friction", "The stricter fridge
  limit wins, on writes and reads", `unsafe_printed_date` bullet, Known gaps (canned anywhere
  clears a name). `add_pantry_item` tool description names `unsafe_printed_date` and the canned rule.
- **Classification changes vs da48ed2** (373 names from the bridge tests, the food-safety parity
  fixture and extra probes): newly raw protein — the 16 review-5 bypass forms, "Fish sauce
  chicken" (poultry/2), "Beef balls" and "Beef steak sauce" (whole-cut/3); stricter class —
  "Beef Tapa"/"Beef tapa" whole-cut/3 -> cured-processed/2; no longer a raw safety lot — "Jarred
  liver spread" (jarred). Every other name is unchanged.

## TASK-099 — STRICT review 4 fixes (branch: task-099-register-edit; on 4a17b64)
Builder: Claude sub-agent standing in for Codex. Bridge only: no `app.js`, `shared/`, ledger,
`index.html` or stored-shape change. Every new refusal throws before the `requestWriteTool()`
commit (zero writes, no request record, `requestId` unspent) and tells chat to ask the user to
check the item in the app. WIP `67e3cc7` (MF-1), `7647761` (MF-2, MF-3, should-fixes).
- **MF-1 (raw meat named with a sauce or seasoning word).** `unrecognizedSafetyRule()` splits a
  name the ingredient list does not know on `in`, `with`, `and`, `&` and commas
  (`NAME_ONLY_CONNECTORS`) and judges each part with `namePartSafetyRule()` (the old whole-name
  logic); the strictest part wins. A false friend or a shared exclusion ("beans") now clears only
  its own part, so "Chicken wings in BBQ sauce", "Pork chops with rub", "Chicken thighs in
  marinade", "Beef strips in oyster sauce", "Salmon fillet with butter", "Pork belly with
  seasoning" and "Chicken in black bean sauce" are raw protein (Protein, stated storage and bought
  date, never the counter), while "Steak sauce", "Fish balls in sauce", "Goat cheese and crackers",
  "Canned tuna in oil" stay non-meat. Four of the seven are condiments to the shared
  `stockFoodClass`, so the shared rules give them no fridge limit; like any such name they are
  refused in the fridge (`unrecognized_food`) and recorded in the freezer, rather than accepted
  in the fridge where the read could never show them past their limit. `shared/` unchanged.
- **MF-2 (stricter fridge limit).** `fridgeClock()` returns the shorter of the shared rule and the
  name-only rule (before: shared first). Used by the add past-limit check (was the shared rule
  only), the freeze guard, the printed-date guard, and a new check on `update_pantry_item` and
  undo (`pastStricterLimit()`): a fridge lot past the stricter limit that the shared read would
  still call usable is refused (`past_safety_limit` / `unsafe_restore`); a correction the shared
  read already shows as expired is still made. `fridgeLifeFor()` (thaw cap) is capped at the
  name-only limit too. "Pork mince", "Lamb mince", "Beef patties": 2 days, not the shared 3.
  `get_inventory` still reads only the shared rules (TASK-092; documented).
- **MF-3.** Tests for the `readsSaferThan` usable clause (edit and undo); see TEST_REPORT.
- **SF (meat words).** `NAME_ONLY_EXTRA`: mutton, venison, carabao (whole-cut, 3), goose/geese,
  pheasant (poultry, 2), crayfish, crawfish (seafood, 2).
- **SF (frozen printed date).** A frozen safety lot's printed date is not cleared
  (`frozen_printed_date`), so clear-then-thaw cannot get around the freezer -> fridge refusal. A
  frozen prepared non-safety lot may still clear it (MF-B unchanged). The review 3 test that
  expected the frozen chicken clear to be made now expects the refusal.
- **SF (point 4, narrow).** A storage-only change (`storage` and no `boughtDate`, `printedDate`,
  `printedDateKind`, `thawedToday`) on a lot whose only warning is `unknown-storage` is made when
  the read in the new place carries no warning (not expired / unknown / check). Every destination
  keeps its guard: counter `unsafe_storage` for safety lots; fridge applies the full fridge clock
  (`unrecognized_food`, the stricter-limit check; a raw lot with no bought date or past its limit
  is recorded but reads expired); freezer `unknown_bought_date` / `past_safety_limit` and
  `not_usable` judged as if in the fridge. Storage with any date field, and later or cleared
  printed dates on lots past their estimate or best-before, stay refused. The review 3
  unknown-storage test now uses a relish past its estimate (still refused) and adds a
  storage-plus-date refusal.
- `src/mcp.js` `update_pantry_item` description: the frozen printed-date clear and the
  storage-only placement. README TASK-099 section updated for all of the above.
- Files: `src/operations/pantryItems.js`, `src/mcp.js`, `test/mcp-pantry-items.node.js`,
  `README.md`.
blockers: none
deviations: the MF-1 names with no shared fridge limit are refused in the fridge rather than
  accepted with a bridge-only limit (the read could not enforce it); flagged for the reviewer.
→ status stays `review` in TASKS.md

## TASK-099 — STRICT review 3 fixes (branch: task-099-register-edit; on a45aded)
Builder: Claude sub-agents standing in for Codex. A first builder wrote `f9a1a7a` (WIP) and the
remainder saved as `66fd92d` before its usage limit; a second builder reviewed that diff
(`a45aded..66fd92d`), confirmed each finding, added one test and a README note (`7a7367e`), and
ran every gate. Bridge only: no `app.js`, `shared/`, ledger, `index.html` or stored-shape change.
Every new refusal throws before the commit (zero writes, no request record, `requestId` unspent)
and tells chat to ask the user to check the item in the app.
- **MF-A (printed dates and freezing on fridge-safety lots).** In `updatePantryItem()`, for a lot
  with a fridge safety rule (`needsStatedStorage`: the shared `pantryFridgeSafety` rule as if in
  the fridge, or the name-only meat/fish rule):
  - new `unsafe_printed_date`: clearing the printed date, moving it later, or turning a use-by into
    a best-before is refused when the current printed date has passed, or when the new governing
    date (the new printed date; when cleared, the bought-date estimate capped by the fridge clock in
    the fridge) would end after the fridge limit counted from the bought date. An earlier date, or
    a correction that stays within the fridge limit on an in-date lot, is still made.
  - new `not_usable`: fridge (or counter, or unknown place) -> freezer is refused whenever the
    current `pantrySafety` verdict is not usable for any reason, not only a run-out fridge clock.
    `unsafeRestoreReason()` (undo) applies the same rule.
  - new shared helper `readsSaferThan(current, next, today)`, used by both `updatePantryItem()`
    (new `unsafe_edit`, any lot) and `unsafeRestoreReason()` (`unsafe_restore`): a lot that is not
    usable, or carries an expired / unknown / check warning, is never changed into a usable or clean
    read. Only exception: the thaw restart of a frozen lot past only its quality estimate
    (`estimate-passed`) leaving the freezer with the thaw day.
- **MF-B (prepared signature).** The first builder chose to store
  `READY_FOOD_CONTRACT.defaultFreezerLife` (90) for every frozen prepared lot, with or without a
  printed date (`addPantryItem()`), rather than refusing to clear a frozen lot's printed date.
  Verified safe both ways: while the printed date is set it governs the read and a freezer -> fridge
  move is `frozen_printed_date`; once cleared, the freezer read is the same 90 days the add path
  gives an undated prepared lot, and the move to the fridge needs the thaw day and is capped at
  `min(defaultFridgeLife, raw life)` via `fridgeLifeFor()`. Documented in README.
- **SF-1 (docs).** README Known gaps: repeated freeze -> thaw cycles can extend the fridge clock
  (a chat thaw restarts it; no storage history); mirrors USDA guidance and relies on the user's
  report; the false "bounds the error" sentence is gone; owner decision point recorded (refuse a
  thaw restart on the same household day as a chat freeze).
- **SF-2 (name-only words).** `NAME_ONLY_EXTRA` adds tocino, tapa (cured-processed, 2 days),
  gizzard(s) (variety, 2), quail(s) (poultry, 2), pata, oxtail(s), rabbit(s) (whole-cut, 3), eel(s)
  and herring(s) (seafood, 2). Sardines and anchovies left out on purpose (commonly canned and kept
  on the counter); README notes it.
- **SF-3.** `needs_bought_date` text: "has a fridge safety limit (raw meat, poultry, fish or a
  cooked leftover)".
- Resume changes (second builder): added a test asserting that a lot whose storage is not
  recorded (`unknown`) is refused `unsafe_edit` when chat gives it a storage that would read it
  clean (zero writes, `requestId` unspent), and a README sentence saying so. This follows the
  generalised MF-A rule as written; it means storage for such a lot is set in the app, not from
  chat (flagged for the reviewer). No other change to the first builder's code.
- Tool description: `update_pantry_item` names `not_usable`, `unsafe_printed_date`, `unsafe_edit`.
- Files: `src/operations/pantryItems.js`, `src/mcp.js`, `test/mcp-pantry-items.node.js`,
  `README.md`.
blockers: none
deviations: none beyond the flagged `unknown`-storage consequence of the MF-A rule.
→ status stays `review` in TASKS.md

## TASK-099 — STRICT re-review round 2 fixes (branch: task-099-register-edit; on 9d0c28c)
Builder: Claude sub-agent standing in for Codex. Fixes MF1, MF2 and SF1-SF3 of the latest STRICT
re-review and documents SF4 and SF5. Bridge only: no `app.js`, `shared/`, ledger, `index.html` or
stored-shape change. Every new refusal throws before the commit (zero writes, no request record,
`requestId` / `undoRequestId` unspent).
- **MF1 (unsafe undo of `update_pantry_item`).** New `pantryItems.unsafeRestoreReason(current,
  restored, today)` treats the restore as an edit from the current lot (the request's after-state,
  which `planUndo` has just matched to the live record) to the restored `before` copy. It refuses
  when: a safety lot would go back onto the counter; a safety lot past its fridge limit, or with no
  known bought date, would go back into the freezer (a week-old thaw); a safety lot's bought date
  would move later; a meat or fish name with no shared limit would go back into the fridge; or a
  lot that is not usable, or carries a warning (expired / unknown / check), would come back usable
  or clean (general rule; catches a week-old thawed prepared lot regaining its 90-day freezer life).
  `mcp.js` `undoRequestTool()` fixes the household day once in `load` and calls the new
  `refuseUnsafeRestore()` after `planUndo()` for `update_pantry_item` records only, throwing
  `UndoRefusedError('unsafe_restore', ...)` (text `unsafe_restore: ...`, code `undo_refused`)
  whose message tells chat to ask the user to check the item in the app. A same-day undo of a
  mistaken thaw still works; undo of `add_pantry_item` (a removal) and of other tools is unchanged.
- **MF2 (frozen prepared detection).** `fridgeLifeFor()` reads `shelfLifeDays ===
  READY_FOOD_CONTRACT.defaultFreezerLife` as the prepared signature whatever the raw life, so
  prepared Rice, Peanut Butter and Pasta (raw life > 90) need the thaw day and are capped at
  `min(defaultFridgeLife, raw)`. New `frozen_printed_date`: a `dateMode: 'expiry'` lot leaving the
  freezer for the fridge first needs the thaw day (`needs_thaw_date`), then is refused; the printed
  date is never invented or cleared.
- **SF1 (duplicate guard).** Same name, day and storage is `ambiguous` unless both lots have
  printed dates and they differ; a printed date missing on either side is unknown. When either side
  has a printed date only `confirmNewLot` is offered.
- **SF2 (over-refusal).** `categoryFor()` stores `Protein` for any unknown name the name-only rules
  match (the loose `inferCategory()` path is removed), so the shared fridge limits place "Chicken
  wings", "Steak", "Turkey", "Sausages", "Lamb chops", "Chicken liver", "Rib eye", "Spare ribs",
  "Scallops", "Fish fillet", "Pork mince", "Chicken sausage". Names still unplaced (cod, bratwurst,
  meatballs, venison...) stay `unrecognized_food` in the fridge; that message no longer suggests
  renaming the food. A name-only match's `shelfLifeDays` is capped at its name-only limit, and
  ground words are checked first, so "Pork mince" is 2-day ground, not 3-day whole cut.
- **SF3 (more words).** `NAME_ONLY_GROUND` adds `mince`, `meatball(s)`, `patty` / `patties` /
  `burger patties`; new `NAME_ONLY_EXTRA` adds `bratwurst`, `kielbasa`, `ham` / `sliced ham` and
  fish and shellfish (cod, mackerel, trout, halibut, haddock, pollock, snapper, sea bass, catfish /
  hito, tanigue, lapu-lapu, maya-maya, milkfish, dalagang bukid, hasa-hasa, tulingan, swordfish,
  mahi-mahi, lobster, octopus, cuttlefish); salmon, tilapia, bangus, galunggong and tuna were already
  shared words. False friends add veggie, vegan, vegetarian, plant-based, meatless.
- **SF4 / SF5 (docs only).** README: `defaultInferStorage` returns empty for most groceries, so
  chat asks for storage (safe, owner-facing spec note); Known gaps now cover the name-only list
  limit (counter and the assumed bought date for names on no list), the 90-day prepared signature
  and the same-day freeze -> thaw clock restart (no storage history).
- Tool descriptions: `update_pantry_item` names `frozen_printed_date`; `undo_request` names
  `unsafe_restore`. `pantryItems.js` header comment updated for the duplicate rule and undo.
- Files: `src/operations/pantryItems.js`, `src/mcp.js`, `test/mcp-pantry-items.node.js`,
  `README.md`.

## TASK-099 — STRICT review fixes (branch: task-099-register-edit; on 42a2c19)
Builder: Claude sub-agent standing in for Codex. Fixes every must-fix (M1, M2a-d) and should-fix
(1-5) of the failed independent STRICT review. Bridge only: no `app.js`, `shared/`, ledger,
`index.html` or stored-shape change. Every new refusal throws before the commit (zero writes, no
request record, `requestId` unspent).
- **M1 (unknown protein into the fridge by an edit).** `updatePantryItem()` runs the add path's
  `unrecognized_food` check on every move INTO the fridge (freezer, counter or unknown place ->
  fridge), even with `thawedToday` / a thaw `boughtDate`. Lots stored the old way (category `''`,
  e.g. the reviewer's "Chicken Thighs") are refused; new adds of such names now get Protein (should-
  fix 4) and carry the 2-day poultry limit after thawing.
- **M2a.** `unsafe_storage`: a safety lot (`needsStatedStorage`: shared fridge-safety lot or unknown
  meat/fish name) is refused on the counter in `add_pantry_item` (before the date checks, so
  counter no longer skips `past_safety_limit`) and in `update_pantry_item` (moved to, or edited
  while left on, the counter).
- **M2b.** A safety lot leaving the fridge (or counter / unknown place) for the freezer is refused
  while past its fridge limit (`past_safety_limit`) or with no known bought date
  (`unknown_bought_date`), checked on both the stored and the corrected date. New `fridgeClock()`
  uses the name-matched rule for names the shared limits cannot place.
- **M2c.** `later_bought_date`: a safety lot's `boughtDate` may only move earlier (and is not set
  when the stored date is unknown -> `unknown_bought_date`); the one exception is leaving the
  freezer for the fridge with `thawedToday` or a thaw `boughtDate`.
- **M2d.** Every new refusal message tells chat to ask the user to check the item in the app.
- **SF1.** Prepared lots in the freezer with no printed date get `defaultFreezerLife` (no raw cap);
  fridge prepared lots and printed-date lots keep the `min()` cap. On freezer -> fridge, any lot
  whose `shelfLifeDays` exceeds its fridge life (`fridgeLifeFor()`: bridge-prepared signature ->
  `min(defaultFridgeLife, raw)`, else exact-name DB / category life) needs the thaw day
  (`needs_thaw_date`) and is capped; such a lot is not moved to the counter. `shelfLifeDays` added
  to `EDITED_FIELDS` (undo restores it). Test that expected `min(90, 7)` updated.
- **SF2.** Duplicate guard compares printed dates: different printed dates (incl. one missing) are
  different lots; same-date printed twins are `ambiguous` offering only `confirmNewLot`.
- **SF3.** `NAME_ONLY_FALSE_FRIENDS` (cheese, mushroom, sauce, lettuce, palm, mayo, balls,
  artichoke, dressing, paste, broth, stock, buns, bread, milk...) on the unknown-name path only;
  the eight reviewer examples pass in the fridge. `NAME_ONLY_GROUND` adds `giniling`, `hamburger`,
  `stew meat` (not "minced"). Neutral wording in `needs_storage` / `needs_bought_date`.
- **SF4.** `categoryFor()`: exact name -> exact alias (`stockIngredientEntry`) -> the app's loose
  `inferCategory()` match only when it yields Protein for a name that reads as raw meat/poultry/fish
  (stricter only) -> `''`.
- **SF5.** README TASK-099 section rewritten (incl. Known gaps: fish species and cured meats missing
  from the shared regex; "prepared" not stored); `add_pantry_item` / `update_pantry_item` tool
  descriptions name every new refusal code.
- Files: `src/operations/pantryItems.js`, `src/mcp.js`, `test/mcp-pantry-items.node.js`,
  `README.md`.

## TASK-099 — implementation complete (branch: task-099-register-edit; base: prop041-p2 99a4bce)
Builder: Claude sub-agent standing in for Codex. PROP-041 P2-1 + P2-2 (owner decisions D2-D3). Bridge only:
no `app.js`, `shared/`, `index.html` or stored-shape change.
changed:
  - New `workers/conversational-bridge/src/operations/pantryItems.js` (pure): `validateAddPantryItemArgs()`,
    `addPantryItem()`, `validateUpdatePantryItemArgs()`, `updatePantryItem()`, `readBackItem()`. Uses only
    `MealPrepFoodSafety` (`INGREDIENT_DB`, `categoryShelfLife`, `defaultInferStorage`, `stockIngredientEntry`,
    `pantryFridgeSafety`, `FRIDGE_SAFETY_LIMITS` / `FRIDGE_SAFETY_EXCLUSIONS`) and
    `MealPrepReadyFoodContract`; read-back goes through the existing `listInventoryWithSafety()`, so the
    `safety` is exactly `get_inventory`'s. No existing helper was refactored (only imported).
  - `src/mcp.js`: two tools registered after `add_stock`, both through `requestWriteTool()` with a
    precheck (household day from `HOUSEHOLD_TIME_ZONE` + argument rules) before any Firestore access:
    `add_pantry_item` (annotations: not destructive, not idempotent) and `update_pantry_item` (destructive,
    idempotent). Strict zod input schemas, output = `get_inventory` item + `shelfLifeDays`, `storageSource`,
    and `prepared` / `unchanged` + `thawed`. Both added to `TOOL_SECURITY_SCHEMES` (write scope). An
    optional `deps.random` (tests) feeds the id's random part, like `deps.now` feeds the clock.
  - Record built by `add_pantry_item` (the app's `addToPantry()` / grocery `buy_` path): `id`
    `buy_<now ms>_<Math.random base36 5>`; trimmed `name`; exact-name DB `category` else `''`;
    `purchaseDate` = `boughtDate` else household today; `shelfLifeDays` = exact-name DB value else
    `categoryShelfLife(category)`; `storage`; `quantity` > 0 else `null`; `unit` given else DB unit else `''`;
    `staple` given, else `!!db.isStaple` when the name is in the DB (as the app stores it), else unset;
    `stockLevel` (`level` or `full`) only for a stored staple; printed date -> `expiryDate` +
    `dateMode: 'expiry'` (+ `printedDateKind` only for best-before); `updatedAt`. Keys the app leaves
    `undefined` are omitted (Firestore drops them anyway); `expiryDate: null` is not written when there is
    no printed date (the `buy_` path's shape).
  - Docs: README "TASK-099 register and correct pantry items" section.
design choices where the spec left room:
  - Storage when not given: `defaultInferStorage(name)`; if that is null (name not in INGREDIENT_DB) the
    call is refused `needs_storage` rather than storing a lot `get_inventory` would call `unknown`. "Raw
    meat, poultry or fish" = the lot gets a shared fridge safety rule when evaluated as if in the fridge
    (`pantryFridgeSafety`), which also covers cured/processed and cooked food (stricter than the wording).
  - Those same lots also need an explicit `boughtDate` (`needs_bought_date`), per D3 / owner decision 4 ("a
    missing date on raw meat is never invented"); everything else defaults to household today.
  - `past_safety_limit`: a fridge lot whose shared fridge limit has already run out on the bought day is
    refused; the freezer is suggested.
  - `unrecognized_food` (extra guard): the spec's exact-name category leaves a name INGREDIENT_DB does not
    know (by name or alias) with category `''`, and the shared fridge limits only fire for category
    Protein, so "Venison Steak" in the fridge would get the 7-day default. In the fridge, such a name that
    matches a poultry / seafood / whole-cut / variety / raw-sausage rule is refused, asking for the app's
    name. The `ground` rule is left out of this name-only check because it matches "minced" (garlic).
    Residual: an unknown ground-meat name without another meat word is not caught.
  - Prepared shelf life: `min(ready-food default for the storage, ingredientShelfLife(name, category))`,
    also when a printed date is given. So an unknown prepared name in the freezer gets 7 days (category
    default), not 90; e.g. "Frozen Minced Garlic" -> 7. `prepared` is not stored.
  - Duplicate guard compares storage as stored, else `defaultInferStorage` (so an older lot without a stored
    storage is still compared); tombstoned ids are not active. Several matching lots are all listed.
  - update: `thawedToday` must be `true`, needs `storage: 'fridge'`, a lot recorded in the freezer, and no
    `boughtDate`. A new `printedDate` without a kind resets `printedDateKind` to use-by (stricter).
    `printedDate: null` deletes `expiryDate`, `dateMode` and `printedDateKind`. A past-limit result on update
    is NOT refused (it is a correction of the truth); `safety` states it. Freezer -> fridge thaw rule uses the
    same "fridge safety limit" test as add. `shelfLifeDays` is not changed by a storage move (as the app's
    `applyPantryStorage()`). No-op edit -> `unchanged: true`, no user-document write, request record kept.
  - Results are refusals as plain `code: message` text like the other tools; refused calls write nothing and
    do not spend the `requestId`.
existing tests changed (why): six tools/list tests (`mcp.node.js`, `mcp-add-stock`, `mcp-consume-stock`,
  `mcp-consume`, `mcp-set-quantity`, `mcp-stock-state`) assert the exact tool list; the list gains
  `add_pantry_item`, `update_pantry_item` before `undo_request`, and the titles say twelve tools / ten write.
  `test/support/requestIds.js` `WRITE_TOOL_NAMES` gains both tools (so the requestId contract test covers
  them), and `mcp-request-ids.node.js` gets one valid call and the expected field mask for each (its
  every-write-tool loops would otherwise send them empty arguments). No assertion was weakened.
  - New `test/mcp-pantry-items.node.js` (17 tests).
merge note: TASK-098 (`set_stock_level`) also edits the same tool-list assertions, `WRITE_TOOL_NAMES`,
  `VALID_CALLS` and `TOOL_SECURITY_SCHEMES`; expect trivial conflicts there only.

## TASK-098 — re-review fixes (Claude, 2026-11-27; branch task-098-stock-levels)
changed: `operations/inventory.js` `requireSafeConversion()` also refuses when `pantryFridgeSafety()` applies before the conversion and not after (MF-1b: a leftover whose own shelf life/best-before is under its fridge limit read the same today but stayed usable after the limit). `markInStock()` clears `suggestDismissed` when it raises a staple to full (same as `set_stock_level` full / app `syncStapleToGrocery`); the already-full no-op is unchanged. `set_stock_level` description names `unsafe_conversion`. README safety-gate paragraph updated.
correction to the earlier TASK-098 entry: the conversion gate compares status, reason, usable **and daysLeft**; the app paths that clear `suggestDismissed` are `syncStapleToGrocery` (called from `cycleStapleLevel`, `setBrowserItemLevel`, `applyPurchaseToStock`).
tests: 3 new in `test/mcp-stock-level.node.js` (5 MF-1b records refused; kimchi/baking soda/freezer leftover still convert; mark_in_stock dismissal + no-op). Disabling the new check fails 1 test.

## TASK-098 — review fixes (branch: task-098-stock-levels; commit abf7373)
Builder: Claude sub-agent standing in for Codex (run cut off by a usage limit after committing; this
evidence entry was added by Claude when resuming, 2026-11-27). Fixes for the independent STRICT review FAIL:
  - MF-1 food safety: `set_stock_level` `makeStaple` refuses (`unsafe_conversion:`, zero writes,
    requestId unspent) when the item is not usable today or the conversion would change its safety
    verdict (status, reason or usable); verdicts from the reads' `pantrySafety` for the household day.
  - MF-2 app parity: a new level of `full` / `ok` deletes `suggestDismissed` (the app's rule in
    `syncStapleToGrocery` / `cycleStapleLevel`); undo restores it.
  - Should-fix: README Shop timing (`checkAndReplenishLowStock`); stray non-staple `stockLevel:'empty'`
    removed on `set_inventory_quantity {unit}` when `pantryLotAvailable` then reads it available, else
    `stale_stock_level`; `makeStaple` drops a stray quantity <= 0; TRACKING_TEXT availability comes from
    `inStock` / `safety.usable`; `add_stock` staple refusal names `set_stock_level`.
  - Correction to the implementation entry below: 7 existing test files were updated plus
    `test/support/requestIds.js` (not 9 test files).

## TASK-098 — implementation complete (branch: task-098-stock-levels; base: prop041-p2 99a4bce)
Builder: Claude sub-agent standing in for Codex. PROP-041 Phase 2 priorities 2-3 (P2-3 + P2-0b), owner
decision D1. Bridge only; `app.js`, `shared/`, `index.html`, the ledger and every Phase 1 guard untouched.
changed:
  - `workers/conversational-bridge/src/operations/inventory.js`: new exported `STOCK_LEVELS` and
    `setStockLevel()` (staple level; `makeStaple: true` converts a presence item to `staple: true` +
    `stockLevel`; same level = `unchanged`; refusals `presence_only:`, `quantity_tracked:`, plus the
    existing `invalid_record:` / not_found; a converted record must classify as `staple` or it fails
    closed). `setCountedQuantity()` takes optional `unit`: on a presence item it goes to the new local
    `recordPresenceQuantity()` (unit in `INVENTORY_UNITS`, equal to `expectedUnit`, equal to any stored
    unit; then the unchanged `setQuantity()` records quantity + unit); `unit` on a counted item is
    `unit_not_allowed:`, on a staple the staple refusal. A presence item without `unit` keeps a
    `presence_only:` refusal whose text now tells chat how to send `unit`. The staple refusal text adds
    `set_stock_level`. `requireClassified` / `trackingOf` / `requireQuantityTracked` unchanged.
  - `src/operations/quantity.js`: one additive export, `INVENTORY_UNITS` (the keys of the existing unit
    table). No behaviour change.
  - `src/mcp.js`: new `set_stock_level` tool (strict input: `ingredientId`, `level` enum, `makeStaple`
    literal true optional, `requestId`, `expectedRevision`; output adds `previousLevel`, `level`,
    `converted`, `unchanged`; destructive + idempotent annotations; write scope; registered after
    `mark_in_stock`; `TOOL_SECURITY_SCHEMES` entry). It runs through `requestWriteTool()`; the same level
    commits a record-only request. `set_inventory_quantity` input adds optional `unit` (`z.enum
    (INVENTORY_UNITS)`) passed to the operation; its description explains the presence case. The
    get_inventory `TRACKING_TEXT` names `set_stock_level` and the two explicit conversions.
  - `README.md`: TASK-098 section; the TASK-097 tracking bullet and judgment call point to it.
tests:
  - New `test/mcp-stock-level.node.js` (26): schemas and descriptions; schema refusals with zero Firestore
    access; each level, `empty` kept with no tombstone, same-level no-op (record-only, replay,
    nothing_to_undo); INGREDIENT_DB staple and a staple with no level; makeStaple on a staple; aliases
    unchanged; makeStaple conversions (plain, stray quantity, stray unit, stored `staple:false` raw
    chicken: no storage or date added); every refusal with a byte-identical store and request set;
    `unit` on presence items (none / stray quantity / stored unit kept / mismatch / raw protein) and the
    refusals; operation guards; undo of each change restores the exact prior record (keys included),
    changed_since after a later chat or app change, already_undone.
  - Existing tests changed (reason: a new tool and a new optional key are now part of the public
    contract): the exact tool-list assertions in `mcp.node.js`, `mcp-add-stock`, `mcp-consume-stock`,
    `mcp-consume`, `mcp-set-quantity`, `mcp-stock-state` (add `set_stock_level`; titles "ten" →
    "eleven", "eight write" → "nine write"); `support/requestIds.js` `WRITE_TOOL_NAMES` and
    `mcp-request-ids.node.js` `VALID_CALLS` / commit-mask table gain `set_stock_level`, so the generic
    requestId suites cover it; `mcp-set-quantity.node.js`: the schema key list gains `unit` (not
    required), and test G, which asserted that any `unit` key is rejected, now asserts that an
    unsupported unit (`'kilos'`) is rejected before Firestore — the acceptance criteria require a
    supported `unit` to be accepted. The TASK-097 presence-only refusal test passes unchanged.
blockers: none for review. Deploy held.
design choices where the spec left room:
  - `makeStaple` is `true` or absent (`false` fails the schema) so it cannot be sent by habit.
  - `makeStaple: true` on an item that is already a staple is accepted (level only, `converted: false`)
    rather than refused: harmless, and avoids a pointless round trip.
  - A converted item's `previousLevel` is null even if a stale `stockLevel` was stored on the non-staple
    (it had no level as a non-staple). A conversion is never a no-op (the staple flag changes).
  - Conversion keeps every other stored field (a stray quantity or unit included), and overwrites a
    stored `staple: false`; undo restores it.
  - `set_stock_level` refuses a counted item with or without `makeStaple` (`quantity_tracked:`): it has
    no stock level, and the spec keeps counts on counted items.
  - `set_inventory_quantity` with `unit` keeps `expectedUnit` required and requires it to equal `unit`
    (no schema loosening; one rule for chat). The stored unit of a presence item that has one but no
    quantity is never relabelled.
  - `unit` is limited to the existing bridge unit table (`INVENTORY_UNITS`), the "supported inventory
    unit" vocabulary the quantity tools already use; it is advertised as a schema enum.
  - `set_stock_level` does not touch `suggestDismissed` or the grocery list: the app's `syncStapleToGrocery`
    does that on load, the same as for `mark_in_stock` / `mark_out_of_stock`.
  - No change was needed in `operations/requests.js`: undo is generic over `before` / `after`.

## TASK-097 — implementation complete (branch: task-097-staple-parity; base: prop041-p2 bb7e8dd)
Builder: Claude sub-agent standing in for Codex. PROP-041 Phase 2 priority 1 (P2-0a). Bridge only.
changed:
  - `workers/conversational-bridge/src/operations/inventory.js`: `classifyStaple()` (now exported) calls
    `MealPrepFoodSafety.isStaple` and returns `staple` / `non-staple` / `invalid` (not an object, or the
    shared rule throws: a name/category that is a number, map or array where the rule reads it).
    `isStapleRecord()` follows it. New `trackingOf()` (`level` / `quantity` / `presence` / null),
    `requireClassified()` (every write tool: `invalid_record:` ValidationError) and
    `requireQuantityTracked()` (set/consume/add: `presence_only:` ValidationError). All `AmbiguousError`
    throws are gone. `listInventoryWithSafety()` adds `tracking`; a lot whose classification is `invalid`
    takes the existing invalid-record branch (`tracking: null`), alongside the `readableLot` gate.
  - `src/mcp.js`: `get_inventory` item schema adds `tracking` (`level|quantity|presence`, nullable);
    `get_inventory` description gains the three-kind explanation (`TRACKING_TEXT`); mark_out_of_stock,
    set_inventory_quantity, consume_stock and add_stock descriptions replace "On ambiguous…" with the
    tracking / `presence_only` / `invalid_record` guidance. Write-result item schema unchanged.
  - Tests: new `test/mcp-staple-parity.node.js` (14): parity of `classifyStaple` and `get_inventory`
    `staple`/`tracking` against `MealPrepFoodSafety.isStaple` over 23 fixtures (flag true/false/null/missing/
    string, INGREDIENT_DB staple by exact and case-folded name, alias and near-miss names, DB entry without
    `isStaple`, category Pantry/pantry/PANTRY/" Pantry ", empty/null/missing category) plus 6 unreadable
    records; get_inventory tracking kinds; description/schema; per-tool accepted cases on a formerly
    ambiguous lot; presence-only refusals (zero writes, zero commits, no request record, requestId unspent);
    invalid_record on all five write tools; stale revision, requestId replay and undo on a formerly
    ambiguous lot.
  - README: "TASK-097 staple parity and `tracking`" section; the old ambiguous-staple judgment call, the
    reserved `ambiguous` code paragraph and three inline mentions now describe the parity rule.
existing tests that asserted `ambiguous` (or a refusal it implied), and why each changed:
  - `operations.node.js` "markOutOfStock refuses an ambiguous record" (`Garlic`, Vegetable): the app calls
    plain `Garlic` non-staple (alias, not exact name). Rewritten to the case the test protected:
    `Garlic (Bawang)` (INGREDIENT_DB staple, Vegetable) is now kept as `stockLevel: 'empty'`, never
    tombstoned; plus a new unreadable-category refusal test.
  - `security.node.js` REST mark-out-of-stock `422 ambiguous`: same reason; now `Garlic (Bawang)` → 200,
    kept empty; a new test keeps the 422 (`validation_failed`) refusal for an unreadable category.
  - `mcp-stock-state.node.js` "ambiguous and unknown out-of-stock ids": unflagged `Garlic`/Vegetable is now
    the app's non-staple; the refusal case uses an unreadable (map) category → `invalid_record`.
    Description test now checks `tracking "level"` and `invalid_record` instead of `ambiguous`.
  - `mcp-set-quantity.node.js` "staple, ambiguous and unknown rows": `Garlic`/Vegetable with no amount is
    now `presence_only`; added `Garlic (Bawang)` → staple refusal and an array category → `invalid_record`.
  - `mcp-consume-stock.node.js` and `operations-consume-stock.node.js`: `Custom`/Dairy 500 g is now a
    counted non-staple (accepted; covered in the parity file), so the refusal case uses a map category.
  - `operations-add-stock.node.js`: `custom`/Dairy 1 g is now accepted; the refusal cases are a
    presence-only row and a map-category row.
other existing assertions that changed (not `ambiguous`):
  - `mcp-set-quantity.node.js` F: non-staple rows with blank/null/missing/non-string stored unit now fail
    `presence_only` (they have no usable unit) instead of `unit_mismatch … no stored unit`; still zero writes.
  - `mcp-consume-stock.node.js`: blank stored unit / null stored quantity now fail `presence_only` instead
    of "stored unit/quantity is missing"; still zero writes.
  - `mcp-safety.node.js` D-091: the `category: 5` lot is now `invalid-record` ("Record could not be read")
    instead of `unreadable-record` ("could not be checked"), because the staple rule cannot read it either;
    still `unknown`, never usable. `mcp.node.js` / `mcp-safety.node.js` schema-key tests include `tracking`.
decisions / notes:
  - `tracking: 'quantity'` needs a finite quantity >= 0 and a non-blank unit; a negative stored quantity is
    `presence`. A zero-quantity counted lot stays `quantity`.
  - The shared rule does not trim category (`" Pantry "` is non-staple) — parity, not a bridge choice.
  - `mark_out_of_stock` on a presence-only or formerly ambiguous non-staple now removes it with a tombstone
    (the app's `correctKitchenStock` answer); it is undoable (TASK-095).
  - `AmbiguousError` and its REST/MCP mappings remain (reserved code) but nothing throws it now. The
    `errors.js` comment that still describes the old gap was left as is (file outside TASK-097's list).
  - No app, `shared/`, stored-data, ledger, or Phase 1 guard change. Nothing deployed.

## TASK-095 — implementation complete (branch: task-095-mcp-undo; base: prop041-p1 2c90d22)
Builder: Claude standing in for Codex (Codex at its usage limit). PROP-041 P1-5, owner decisions 3 and 5.
changed:
  - `workers/conversational-bridge/src/operations/requests.js`: `afterSnapshot()` (after-state of
    every changed/added pantry/cookedMeals record + the value left in each touched tombstone);
    `buildRequestRecord()` stores `after` on every NEW record (and `undoes` on an undo record);
    `hashableArgs()/argsHash()` take the unhashed-key set (`UNDO_UNHASHED_ARG_KEYS`); new pure
    `UndoRefusedError`, `checkUndoable()`, `planUndo()`.
  - `src/firestore.js`: `getRequestDocument()` (record + `updateTime`; `getRequestRecord()` now
    wraps it, same result); `commitRequestWrite()` optional `markRequest` third write — a masked
    `undoneBy` update of the original record under its `updateTime` precondition, same commit.
  - `src/mcp.js`: tool `undo_request({ requestId, undoRequestId, expectedRevision })` (strict schema,
    write scope, destructive/idempotent annotations); `requestWriteTool()` gains optional plan hooks
    (`idKey`, `unhashed`, `load`, `step.markRequest`/`step.undoes`, `onCommitConflict`) and
    writes `after` into every record. Other tools' validation, field paths and results unchanged.
  - Tests: new `test/mcp-undo.node.js` (28); fake Firestore models a guarded masked update of a
    request record; tool-list tests now expect ten tools; record-keys test includes `after`; the
    requestId-schema test checks `undo_request`'s `undoRequestId`.
  - Docs: Worker README TASK-095 section; `docs/DATA_MODEL.md` (`after`, `undoes`, `undoneBy`);
    `docs/DECISIONS.md` D-090 addendum (four choices). app.js unchanged.
decisions:
  - `consume_ready_food` undo is REFUSED (`undo_not_supported`): the ledger contract is append-only with
    a closed six-field schema and `portionsConsumed` 1..99, so no fact can be deleted and no
    compensating (negative) fact exists; restoring portions alone would leave a fact for food not
    eaten. Any record whose `added.mealConsumptions` is non-empty is refused the same way.
  - Refusals write nothing, not even the undo's record (the `undoRequestId` stays unspent; a retry
    re-evaluates). Every restored record gets `updatedAt` = undo time (not only revived ones), so a
    stale synced copy cannot win the D-020 merge. A revived record's tombstone is deleted (D-083);
    other touched tombstones return to their prior value exactly. A batch the request added is removed
    with a fresh tombstone only while untouched and no meal-consumption fact names it.
findings (recorded, not fixed):
  - F1: an app save that re-normalises an untouched record (adds/reorders a field, re-encodes a number)
    makes undo refuse as `changed_since` — fails safe, may refuse more often than a user expects.
  - F2: a request record now holds before + after + added copies; still far below Firestore's 1 MiB
    document limit for single-item tools, but Phase 2 `apply_changes` (10 operations) should check it.
  - F3: inventory operations stamp `updatedAt`/tombstones with the real clock, not the injected one
    (pre-existing); undo uses the injected clock.

## TASK-096 — refresh four outdated production smoke specs (branch: task-096-prod-smoke-refresh; base: 48c8ec2)
changed: `tests/production-smoke-kitchen-truth.spec.js` (3 tests), `tests/production-smoke-low-effort.spec.js` (1 test); `planning/ROADMAP.md` Known Issues entry "Stale production smoke specs (post FFS-V1)" removed; TASKS.md status. No app, HTML, CSS or Worker change.
- `live: Home shows Needs Attention…`: Expired fixtures are now a printed use-by (`dateMode: 'expiry'`, past `expiryDate`) and a past-limit fridge-safety lot (raw chicken bought 4 days ago, D-089); "Old Broccoli" (estimate) is asserted under Check with Still good / Toss; Keep / Remove asserted on both Expired rows; `Remove expired (1)` proves only the printed record is bulk-eligible; tap-target height kept.
- `live: bulk cleanup crosses MASS_DELETE_GUARD…`: the six bulk records now carry a past printed use-by (still 6 pantry + 1 cooked = 7 > guard). Added an estimated Check item and a safety lot; asserts the exact Expired id set (8), bulk-eligible 7, `Remove expired (7)`, 7 named rows in the confirm list, exactly 7 tombstones, and that use-soon, Check, safety and fresh records survive in memory and localStorage.
- `live: Keep invents no date…`: the kept record is a past printed use-by, asserted Expired and bulk-eligible before Keep; Keep leaves `expiryDate`/`dateMode` untouched and adds no `purchaseDate`; same-day suppression and next-day lapse (attention, bulk, banner = 1) unchanged.
- `the deployed build serves the low-effort wave code`: equipment vocabulary includes `air-fryer` after `oven`, matching `RECIPE_EQUIPMENT`.

## TASK-038 — release preparation; owner integration approval pending (2026-11-01)
reviewed application candidate: `43aa739a17dd9b49682b0b7ff5c21720fc663527` (base `032e600ffc0f3b6d9d8e6d7e6998ed5d126dc77d`; REVIEW_ONLY, **not integrated**).
changes in candidate: `app.js` updates `loadWeekTemplate()` to fill only empty meals/snacks, preserve already-planned slots, skip deleted recipe IDs, handle incomplete saved templates, update weekly statistics/grocery list, and report filled count or no-op; new `tests/week-template-fill.spec.js` adds nine local regression cases. Only these two application files changed.
review: AI Dev OS Builder COMPLETED; separate read-only Claude Reviewer PASS on the exact candidate SHA. This is code-review evidence, **not** an owner merge/deployment approval or a cross-provider Codex review.
validation: owner-relayed separate checkout of exact candidate (Node 24.19.0, npm 11.17.0, Playwright 1.61.0): `npm ci` PASS (0 vulnerabilities), `node --check app.js` PASS, focused 43/43, full local 736/736, new feature repeated five times 45/45. No tests ran inside the AI Dev OS Builder.
remaining gate: production `smoke.spec.js` and `button-smoke.spec.js` target the live site and were NOT RUN; owner release authorization, main fast-forward, GitHub Pages verification, and production acceptance remain pending. TASK-038 status stays `approved` until approved integration/production closeout.
known separate issue: malformed *persisted current* weekly plans can fail during app boot on both base and candidate; no normalizer was added in TASK-038. Abnormal in-memory slot values are outside valid persisted-data assumptions.
deployment: none. No push, merge, or production write in this preparation.

## TASK-077 — production acceptance passed; closed (done)
production acceptance: owner-authoritative live evidence on Worker `4e0200cc-7e4d-4559-b9fe-00a2e2ef299f` (100%): live tool count 9; `add_stock` schema verified; Chia Seeds `buy_1789969547020_2zpdy` 10 g -> add 1 g -> 11 g -> restore 10 g; revisions 29518 -> 29519 -> 29520; exactly 2 writes, 0 retries, 0 recovery writes; inventory 97 and ready food 2 before/after; unrelated inventory unchanged; id/unit/storage/stock status preserved; `updatedAt` changed as expected.
shopping: NOT verified live (no shopping read tool exists). This is a documented verification gap, not a zero/false result. The write boundary is supported by code/review evidence only: the `add_stock` patch mask is `pantry` + `version` under an update-time precondition, and the MCP add-stock test asserts shopping unchanged.
changed: TASKS.md (TASK-077 approved -> done, closeout evidence); CHANGELOG.md; TEST_REPORT.md; workers/conversational-bridge/README.md (deployed status). No code, deployment, or production write in closeout.
program status: complete. No TASK-078 or further planned development; use the system.

## TASK-077 — integrated and deployed; production pilot pending
reviewed candidate / integration SHA: `9561f6658babe4631f5d8abd7a1ceddc8a31817d` (STRICT PASS; fast-forwarded from `c66693b8d2765ef9317eaf47a8dab606098c544b` without changing the reviewed commit). Review-to-approved status commit: `e71c567b4f8cdbeee72c6ccc386fcb4ca80167f2`.
deployment: uploaded with Wrangler 4.148.0 `versions upload` and deployed with `versions deploy` to 100%. Worker version `4e0200cc-7e4d-4559-b9fe-00a2e2ef299f`. Previous live version `ea6b6d79-4097-4530-93f4-e50e18e8f7ca`; immediate rollback version `85767a48-23d6-4347-9647-d7dcdecbac3e`.
verification: integration focused stock/schema/concurrency tests 81/81; full Worker bridge suite 254/254; changed-JS syntax, `git diff --check`, all 110 decision pointers, Wrangler dry-run, and post-deployment 100% listing passed. Existing vars were preserved; OAuth, Access, routes, secrets, TARGET_UID, and service-account configuration were not changed.
production gate pending: no Meal Prep MCP tools or browser/app surfaces are exposed in this session. The required nine-tool live connector surface could not be verified, so no production inventory/ready-food reads, pilot writes, or restoration writes were made. Retries 0; recovery writes 0. TASK-077 remains `approved`, not `done`, pending connector verification and the authorized two-write pilot/restoration.
→ stop before declaring program completion or recommending live `add_stock` use.

## TASK-077 — second strict-review rework (branch: task-077; base: 0207608f)
changed:
  - `workers/conversational-bridge/src/operations/inventory.js` (replace fixed hundredth scaling with dynamic exact decimal addition and numeric round-trip validation)
  - `workers/conversational-bridge/test/operations-add-stock.node.js` (fine precision, scientific notation, forward/reverse metric, overflow, and loss-of-significance regressions)
  - `workers/conversational-bridge/test/mcp-add-stock.node.js` (precision loss/overflow prove unchanged document, zero writes, and no retry)
tests: focused add-stock operation/MCP tests 18/18; full Worker bridge suite 236/236; changed-JS syntax, `git diff --check`, Verify-Decisions 110/110, delta secret scan clean; docs-consistency output identical to base (55 existing candidates); Wrangler 4.148.0 `versions upload --dry-run` successful.
blockers: none.
deviations: none; no schema, conversion policy, tool surface, or previously reviewed add-stock semantics changed.
deployment: none.
→ status remains `review` in TASKS.md for targeted re-review.

## TASK-077 — strict-review rework (branch: task-077; base: 1c299066)
changed:
  - `workers/conversational-bridge/src/operations/inventory.js` (reject add-stock deltas not exactly representable at canonical two-decimal quantity precision; remove rounding of the combined total)
  - `workers/conversational-bridge/test/operations-add-stock.node.js` (overcount/undercount, exact and normal deltas, and small kg/L conversion regressions)
  - `workers/conversational-bridge/test/mcp-add-stock.node.js` (precision errors prove unchanged document/revision, zero writes, and no retry)
tests: focused add-stock operation/MCP tests 17/17; full Worker bridge suite 236/236; changed-JS syntax, `git diff --check`, Verify-Decisions 110/110, delta secret scan clean; docs-consistency output identical to base (55 existing candidates); Wrangler 4.148.0 `versions upload --dry-run` successful.
blockers: none.
deviations: none; no MCP schema, shared quantity helper, or previously reviewed add-stock semantics changed.
deployment: none.
→ status remains `review` in TASKS.md for targeted re-review.

## TASK-076 — done (main closeout)
reviewed candidate / integration SHA: `11acb93080bfce6e8278f34ddba67605fc18c0c0` (owner-relayed independent STRICT PASS; fast-forwarded without conflict resolution).
deployment: Worker version `ea6b6d79-4097-4530-93f4-e50e18e8f7ca` at 100%. Read-only deployment history confirms previous live / correct rollback version `85767a48-23d6-4347-9647-d7dcdecbac3e`; `154b5f14-6f53-4265-b49b-6adf2b5362f2` was the version before TASK-075.
production acceptance: owner-authoritative PASS evidence: stable item `1782470280618.3713` (Coconut cream), `600 ml → 599 ml → 600 ml`; `consume_stock` delta 1 ml then exact `set_inventory_quantity` restoration; revisions `29516 → 29517 → 29518`; exactly two writes, zero retries and recovery writes, no tombstone. Unrelated inventory, ready food, and shopping were unchanged. No OAuth configuration was changed.
verification: integration focused MCP/operation/tool-surface tests passed; full Worker suite 236/236; syntax, `git diff --check`, all 110 decision checks, Wrangler dry-run and post-deploy 100% listing passed.
→ status set to `done` in TASKS.md. Main closeout commit and normal push follow.

## TASK-076 — integrated and deployed; production acceptance pending
reviewed candidate / integration SHA: `11acb93080bfce6e8278f34ddba67605fc18c0c0` (STRICT PASS relayed by owner; clean fast-forward, identical SHA).
status: `approved`; separate administrative status commit `ae4f0511aa785e0db5c8c8dd426e9804e4c421ff`.
deployment: Wrangler 4.148.0 uploaded version `ea6b6d79-4097-4530-93f4-e50e18e8f7ca` and promoted it to 100%. Captured previous live version `85767a48-23d6-4347-9647-d7dcdecbac3e`; immediate rollback version `154b5f14-6f53-4265-b49b-6adf2b5362f2`.
verification: integration focused tests passed; full Worker suite 236/236; syntax, diff, decision checks and Wrangler dry-run passed. Post-deploy deployment listing confirmed 100%.
production acceptance pending: no Meal Prep MCP tools or browser/app session is available here, so live tool/schema verification and the reversible two-write pilot were not run. Production inventory reads/writes: 0. Do not mark done or begin TASK-077 until the connector gate passes.

## TASK-076 — strict-review rework (branch: task-076; base: 5b012480)
changed:
  - `workers/conversational-bridge/src/mcp.js` (`consume_stock.quantity` now uses Zod `.finite().positive()`)
  - `workers/conversational-bridge/test/mcp-consume-stock.node.js` (raw overflowed JSON `1e999` proves rejection before token/read/write and without retry)
  - `workers/conversational-bridge/test/operations-consume-stock.node.js` (direct `Infinity` rejects without pantry mutation)
tests: focused operation/MCP suites 25/25; full Worker suite 236/236; changed-JS syntax checks; `git diff --check`; Wrangler 4.148.0 dry-run successful.
blockers: none.
deviations: none; unit behavior, conversion, staple/tombstone, and tool semantics remain unchanged.
deployment: none.
→ status remains `review` in TASKS.md for targeted re-review.

## TASK-076 — review (branch: task-076; base: 3d18677)
changed:
  - `workers/conversational-bridge/src/operations/quantity.js` (new strict unit helper: exact same-unit arithmetic and g/kg, ml/L scaling only)
  - `workers/conversational-bridge/src/operations/inventory.js`, `src/errors.js`, and `src/mcp.js` (existing-item consumption, `insufficient_stock`, strict eighth MCP tool)
  - Worker tests (unit rules, partial/exact-zero behavior, staple policy, schema/auth, zero-write failures, races, write boundaries, and existing tool-surface checks)
  - Worker README and `docs/DECISIONS.md` D-082 addendum (document the limits and safety policy)
tests: focused consume-stock suites 23/23; `npm run test:bridge` 234/234; root `npm test` 725/725; changed-JS syntax checks; `npm audit --omit=dev` (0 vulnerabilities); `tools/Verify-Decisions.ps1` (110/110); `git diff --check`; delta secret scan clean; Wrangler 4.148.0 dry-run successful.
blockers: none.
deviations: partial staple consumption is refused because staples are stock-level tracked; exact depletion delegates to canonical `markOutOfStock()` and retains the staple as empty. Docs consistency reports 55 findings vs the 51-item baseline, with four expected Worker-only identifiers (`consume_stock`, `markOutOfStock()`, `set_inventory_quantity`, `setQuantity()`).
deployment: none; no production Firestore access or writes.
→ status set to `review` in TASKS.md.

## TASK-075 — done (main closeout)
reviewed / integrated candidate: `0d1059e02483a3f059bdcb93d587ca521c897c28` (independent STRICT review PASS; integrated SHA identical)
deployment: Worker version `85767a48-23d6-4347-9647-d7dcdecbac3e` serving 100%; rollback version `154b5f14-6f53-4265-b49b-6adf2b5362f2`.
contract: `shared/readyFoodContract.js` is consumed by app and Worker; source enum `leftovers | takeout`; freshness defaults fridge 3 days / freezer 90 days; omitted source remains legacy-compatible; ready-food servings are integers 1..99.
evidence: backend behavior is supported by reviewed code and automated tests. Live connector exposed exactly seven tools, including optional `record_ready_food.source` enum and integer servings schema. Live connector rejected 1.5 servings and invalid source with zero mutation. Invalid-source production read evidence: revision stayed 29516; ready-food count stayed 2; no record or retry; production writes 0. Inventory, shopping, and OAuth were unchanged. The connector schema rejection is not represented as an independent backend-domain-validation test; no raw MCP `tools/list` response was retrieved.
→ TASK-075 status set to `done` in `TASKS.md`.

## TASK-075 — Worker deployed; production MCP acceptance pending (main: 3fca894)
reviewed / integrated candidate: `0d1059e02483a3f059bdcb93d587ca521c897c28` (owner-relayed independent STRICT PASS; integrated SHA identical)
auth: stale process-scope token was shadowing a distinct existing user-scope token; refreshed only the child process from that existing user-scope source. Wrangler read-only identity/version/deployment queries succeeded.
deployment: uploaded reviewed Worker version `85767a48-23d6-4347-9647-d7dcdecbac3e` and promoted to 100%; post-deploy listing confirmed it. Previous live / immediate rollback version `154b5f14-6f53-4265-b49b-6adf2b5362f2`; preceding deployment `a7c7d71c-017a-4989-922c-671ab371b3e3`.
contract: shared `shared/readyFoodContract.js`; app and Worker consume it; sources `leftovers | takeout`; freshness defaults 3/90; record servings integer 1..99.
tests: focused Worker 50/50; bridge 211/211; browser contract 1/1; syntax/diff checks and Wrangler `versions upload --dry-run` passed.
blocker: production schema/invalid-fractional zero-mutation acceptance awaits a connected authenticated Meal Prep MCP client. No production MCP request or Firestore write occurred. Inventory/shopping/OAuth unchanged.
state: TASK-075 remains `approved`, not `done`; TASK-076 not started.

## TASK-075 — integrated / approved; Worker deployment pending (main: 0d1059e)
reviewed candidate: `0d1059e02483a3f059bdcb93d587ca521c897c28` (owner-relayed independent STRICT PASS)
integration: fast-forward on `main`; integration SHA equals reviewed candidate exactly.
contract: `shared/readyFoodContract.js` is consumed by browser app and Worker; source enum `leftovers | takeout`; fridge/freezer defaults `3/90`; ready-food servings require positive integers and fractional values reject before mutation.
tests: Worker operation/MCP/shared-contract suites 50/50; full bridge 211/211; shared-contract Playwright 1/1; syntax/diff checks clean; Wrangler 4.148.0 `versions upload --dry-run` passed.
blocker: Worker deployment/version capture and production acceptance pending. Wrangler remote inspection failed with invalid configured Cloudflare token (9109/10000; deployments list also rate limited 10429). No upload, deploy, or production MCP request was made.
state: TASK-075 `approved`, not `done`; TASK-076 not started because its start condition is TASK-075 `done`.

## TASK-074 — fix-first (branch: task-074; base: 85fcdda)
changed:
  - app.js (`setRecipeFormMode()` restores only controls it disabled for details mode and toggles the photo upload read-only class, 10 net loc)
  - tests/plan-persistence-and-picker.spec.js (Add/edit save restoration, retained business-disabled control, then-preview-again regressions, 59 loc)
tests: focused Plan/picker spec (28 passed); editor restoration (2 passed); recipe editor/modal specs (9 passed); `npm test` (724 passed)
blockers: none
deviations: no scope changes; TASKS.md remains `review`
deployment: none

## TASK-074 — done (branch: task-074)
changed:
  - app.js (`#recipe-modal`, `openRecipeDetailsModal()`, `renderBatchPickerResults()`,
    `plannedBatchRowHtml()`, and `setRecipeFormMode()` provide guarded read-only details from Plan,
    50 loc)
  - style.css (read-only controls remain legible; mutation controls and Save are hidden, 7 loc)
  - docs/FEATURES.md (documents title-button inspection from picker and Plan batches, 4 loc)
  - tests/plan-persistence-and-picker.spec.js (read-only, return state, action separation,
    keyboard, responsive and state-preservation coverage, 165 loc)
tests: focused Plan spec (26 cases, all pass); `npm test` (722 passed)
blockers: none
deviations: none
→ status set to `review` in TASKS.md

## TASK-073 — review (branch: task-073), fix-first round 1
fix (reviewer FIX FIRST, base 4c32dee, old candidate 1c4a9f3):
  - mcp.js + inventory.js setCountedQuantity(): mandatory expectedUnit precondition (non-empty string; exact equality with the stored unit; blank/null/non-string stored unit rejected; distinct unit_mismatch error; zero mutation). Never forwarded to setQuantity(), never persisted. No trimming, case folding or conversion helpers.
  - destructiveHint false -> true (overwrite is not additive). idempotentHint deliberately KEPT true: MCP defines it over identical arguments and expectedRevision is an argument, so an exact replay is a revision_conflict with zero mutation (asserted by test); owner/reviewer may overrule explicitly.
  - Tool description now states the 5-step flow and the g / 0.65kg example.
  - tests: +5 focused (exact-match matrix A-E + case/space + stale assumption H, blank/null F, I/J, schema G, idempotence replay); existing cases updated for the new required field.
original entry follows.

## TASK-073 — original round (branch: task-073)
changed:
  - workers/conversational-bridge/src/mcp.js (registered strict `set_inventory_quantity` tool: write-scope auth, revision guard, one guarded pantry write, sanitized errors via the shared stock-state mapper incl. `ambiguous`)
  - workers/conversational-bridge/src/operations/inventory.js (additive `setCountedQuantity()` wrapper: quantity > 0, existing row, non-staple only, no unit passed; delegates to the unchanged `setQuantity()`)
  - workers/conversational-bridge/test/mcp-set-quantity.node.js (17 focused auth, schema, over-posting, zero/staple/ambiguous, unit-preservation, revision, race, same-value, parity, persistence-failure and no-logic-in-mcp.js cases)
  - workers/conversational-bridge/test/mcp.node.js, test/mcp-stock-state.node.js, test/mcp-consume.node.js (tool-list assertions six -> seven only)
  - workers/conversational-bridge/README.md, docs/DECISIONS.md (D-082 absolute-count addendum)
decisions made here:
  - same-value set verified as a real write (updatedAt stamp + revision +1), so it is NOT collapsed into an unchanged no-op; this keeps REST parity.
  - annotations: readOnly false, destructive false (overwrite only; no delete/tombstone), idempotent true (absolute target converges; old-revision replay conflicts), openWorld false.
  - staple and ambiguous rows refused; zero refused (no silent translation to out-of-stock); no unit input.
not changed: setQuantity() body, REST routes, firestore.js, oauth.js, mcpAuth.js, scopes, app UI/CSS, dependencies, config, secrets.
not done by design: no merge, push, deploy, production access or production write.

## TASK-072 — done (branch: task-072)
changed:
  - workers/conversational-bridge/src/mcp.js (registered strict `mark_out_of_stock` and `mark_in_stock` tools; write-scope auth, revision guard, canonical operation delegation, guarded writes, no-op handling, sanitized errors, and explicit `ambiguous` mapping)
  - workers/conversational-bridge/test/mcp-stock-state.node.js (15 focused auth, schema, stock-state, tombstone, concurrency, replay, parity, isolation, and failure-sanitization cases)
  - workers/conversational-bridge/test/mcp.node.js and test/mcp-consume.node.js (exact six-tool surface assertions; four existing tools remain unchanged)
  - workers/conversational-bridge/README.md (six-tool contract, pantry-write scope, non-staple permanence, and next-open grocery reconciliation)
  - docs/DECISIONS.md D-082 (task-scoped scope addendum)
tests: workers/conversational-bridge/test/mcp-stock-state.node.js (15 cases, all pass); full bridge 184/184; root Playwright 711/711
blockers: none
deviations: none
deployment: none; production writes: 0
→ status set to `review` in TASKS.md

## TASK-071 — consume_ready_food mealConsumptions parity (branch: task-071, on top of d9fa050)
changed:
  - workers/conversational-bridge/src/operations/readyFood.js (new canonical `consumeReadyFood()` + `consumeWriteSpec()`; `consumePortions()` takes one shared instant and returns the consumed `amount`)
  - workers/conversational-bridge/src/firestore.js (read mask + `mealConsumptions` decode on read/patch/404 shell)
  - workers/conversational-bridge/src/index.js (REST consume route delegates to the canonical op)
  - workers/conversational-bridge/src/mcp.js (consume tool delegates to the canonical op; schema, annotations, scopes unchanged)
  - workers/conversational-bridge/test/consume-parity.node.js (new, 26 tests), test/firestore.node.js (+3)
  - workers/conversational-bridge/README.md (TASK-071 section)
- one guarded PATCH now writes cookedMeals + mealConsumptions (+ deletions.cookedMeals on the final serving); revision +1 once
- N servings = ONE fact (portionsConsumed = floored N); snapshots taken before removal; mc_<UUID> id; closed six-field schema
- REST parity: changed (same canonical op). MCP tool surface: unchanged (four tools). OAuth: unchanged. Not deployed.
- pre-fix production consume `cm_1791045734557_839` is NOT backfilled (no safe reconstruction)
blockers: none
→ status set to `review` in TASKS.md

## TASK-070 — strict-review fix-first corrections (branch: task-070, on top of e035b00)
changed:
  - workers/conversational-bridge/src/mcp.js (consume input schema now typed and required: `cookedMealId` non-empty string, `servings` plain number (not integer, so fractional >= 1 stays valid), `expectedRevision` non-negative integer; result shape is exactly `{ ok, revision, item, removed }` (top-level `cookedMealId` removed); redundant hand-rolled input checks deleted because the schema now enforces them)
  - workers/conversational-bridge/test/mcp-consume.node.js (result-shape updates; schema advertisement test; non-numeric vs out-of-range servings split; 2 deterministic barrier-based concurrent same-revision tests, partial and final-serving; now 26 tests)
  - workers/conversational-bridge/README.md (servings language corrected to the real `consumePortions()` semantics; result shape)
unchanged by design: oauth.js, mcpAuth.js, index.js, readyFood.js, firestore.js, package metadata, wrangler config, app/UI, Firestore rules.
notes: malformed `servings` type / `expectedRevision` / `cookedMealId` now fail with the MCP input-validation error instead of the REST validation text (accepted per the fix-first brief). A servings value whose floor is outside 1..99 (below 1, or 100 and above) still gets the domain message; 99.9 floors to 99 and is accepted. Local only; PRODUCTION_WRITE_COUNT 0.
→ status remains `review` in TASKS.md

## TASK-070 — MCP `consume_ready_food` write tool (branch: task-070)
changed:
  - workers/conversational-bridge/src/mcp.js (new `consume_ready_food` tool + `consumeReadyFoodTool` handler, own `CONSUME_ANNOTATIONS`, strict input schema, `TOOL_SECURITY_SCHEMES` entry; error mapping adds `NotFoundError`/`InsufficientServingsError`, ~115 loc)
  - workers/conversational-bridge/test/mcp-consume.node.js (new, 22 focused tests)
  - workers/conversational-bridge/test/mcp.node.js (tools/list assertion: three -> four tools, plus consume annotations/schema checks)
  - workers/conversational-bridge/README.md (TASK-070 section)
unchanged by design: src/oauth.js, src/mcpAuth.js, src/index.js, src/operations/readyFood.js, src/firestore.js, app/UI files, Firestore rules, Cloudflare config, dependency metadata.
notes: `consume_ready_food` calls `readyFood.consumePortions()` unchanged and writes the same fieldPaths split as REST (`cookedMeals`; plus `deletions.cookedMeals` on final serving). Local only: not deployed, no Firestore access, PRODUCTION_WRITE_COUNT 0.
→ status set to `review` in TASKS.md

## TASK-069 — final fix-first correction (branch: task-069)
base: reviewed candidate `832b1dc48a21659bd13a039f1bc3ba122e6685db`; correction committed
  separately, not amended. Builder note: built by Claude under the AI Dev OS's "Codex unavailable"
  exception (Codex usage quota exhausted; this correction follows the external reviewer's bounded
  instructions directly).

A second independent targeted re-review of `832b1dc` confirmed `record_ready_food`'s architecture,
revision/conflict handling, owner auth, stored-scope validation, tool surface, Firestore mapping,
and REST/MCP isolation all sound (none reopened here), and returned FIX FIRST on exactly 1 bounded
blocker: the previous correction's `scopesSupported`/`requiredScopes` fix widened BOTH fields to
`[mealprep:read, mealprep:write]`, but the installed `@cloudflare/workers-oauth-provider@1.2.1`
gives them two distinct discovery roles, not one — `requiredScopes` should have stayed at the
resource's own read-only baseline, with `mealprep:write` discoverable only via `scopesSupported`
(the full catalogue) and the write tool's own step-up challenge.

changed:
  - workers/conversational-bridge/src/oauth.js (`requiredScopes` narrowed back from
    `[mealprep:read, mealprep:write]` to `[mealprep:read]`; `scopesSupported` unchanged at
    `[mealprep:read, mealprep:write]`; comment rewritten to document the three-way split —
    authorization-server catalogue vs. protected-resource baseline vs. per-tool step-up — instead
    of the previous, incorrect "both fields must name every scope" claim; 13 added / 6 removed loc)
  - workers/conversational-bridge/test/mcp-auth.node.js (`OAUTH_PROVIDER_CONFIG.requiredScopes`
    assertion corrected to `[MCP_SCOPE]`; test name and comment updated to state the split
    explicitly; 6 added / 2 removed loc)
  - workers/conversational-bridge/test/oauth-provider-integration.node.js (the discovery-metadata
    test's protected-resource expectation corrected to `scopes_supported: [MCP_SCOPE]` only and
    its default-challenge expectation corrected to `scope="mealprep:read"` only, since both are now
    driven by the corrected `requiredScopes`; the authorization-server expectation is unchanged
    (still both scopes — driven by `scopesSupported`, untouched); the test added by the PRIOR
    correction (which incorrectly asserted protected-resource `scopes_supported` must also include
    `mealprep:write`) is replaced by a new end-to-end test proving the three-way split is real: the
    authorization-server catalogue includes write, the protected-resource baseline does not, and a
    read-only-scoped token calling `record_ready_food` gets ITS OWN `insufficient_scope` step-up
    challenge naming exactly `mealprep:write`; `mcpRequest()`'s test helper gained an optional
    `toolName`/`toolArgs` parameter (defaulting to its exact prior `get_inventory`/`{}` behavior,
    verified unchanged at every other of its 11 existing call sites) so this new test could target
    `record_ready_food` without duplicating the helper; 34 added / 27 removed loc)
  - workers/conversational-bridge/README.md (the architecture diagram's `ChatGPT connector` line
    corrected from `OAuth 2.1 + PKCE S256, mealprep:read` to `OAuth 2.1 + PKCE S256, scoped per
    tool`, since a single hardcoded scope no longer describes the connector accurately; no other
    prose changed — the existing "`requiredScopes` option advertises rather than enforces scopes"
    sentence was already accurate and needed no edit; 1 loc)

why this is correct (verified against the installed provider source, same method as the prior
correction — read `dist/oauth-provider.js` directly, not assumed): `options.scopesSupported` feeds
`scopes_supported` on `/.well-known/oauth-authorization-server` (the AS's full grant catalogue).
`options.requiredScopes` is resolved by `withRequiredScopes()`/`resolveRequiredScopes()` into the
resource's OWN `resourceMetadata.scopes_supported`, which becomes BOTH the
`/.well-known/oauth-protected-resource/mcp` `scopes_supported` field AND (via
`createBearerChallenge()`) the default `WWW-Authenticate` challenge scope for a request carrying
no token at all. Since `get_inventory`/`get_ready_food` never need write, the resource's genuine
baseline requirement is read-only; advertising write there as well would have told a client it
needs write just to reach `/mcp` at all, which is false and could prompt an unnecessarily broad
consent request. `mealprep:write` remains fully discoverable — via the authorization-server
catalogue for clients that read it up front, and via `record_ready_food`'s own `securitySchemes`
and real-time `insufficient_scope` step-up challenge for any client that doesn't. Neither field
gates token validation or `apiHandler` invocation in this provider (confirmed again, unchanged
from the prior correction's finding); all actual enforcement remains
`requireMcpScopeContext()`'s allow-list, untouched by either correction.

tests: full bridge suite 113/113 pass (same count as before this correction — one
  provider-integration test replaced by another, net 0 change; 0 regressions); provider suite
  10/10 pass (incl. both the corrected discovery-metadata test and the new step-up test); write-tool
  suite 15/15 pass, unaffected; `node --check` on all 3 changed JavaScript files passes; `git diff
  --check` clean; manual secret-pattern scan clean. Per the reviewer's explicit instruction, the
  already-passed Playwright 711/711, `npm audit`, `wrangler dry-run`, `Verify-Decisions`, and
  `Check-DocsConsistency` baseline evidence from the prior correction are not re-run for this
  single-field, test-and-comment-only change — none of those surfaces were touched.
blockers: none
deviations:
  - No new `docs/DECISIONS.md` entry: this corrects a metadata-semantics mistake made in the prior
    correction, not a new design decision.
  - SELF_REVIEW.md / QA.md gates completed by code-trace, same basis as the prior correction's
    entry: no duplicated logic, no magic numbers, no dead code, naming consistent, every changed
    line traces to the reviewer's single blocker; QA's `[app]` items not applicable (backend-only).
  - `PRODUCTION_WRITE_COUNT` remains 0; nothing deployed, merged, or written to production.
→ status remains `review` in TASKS.md for one final targeted re-review (reviewer asked for this
  scope only)

---

## TASK-069 — fix-first correction (branch: task-069)
base: reviewed candidate `4bfdc34891056cbce5c8c3a189647981a2bf06a4`; correction committed
  separately, not amended. Builder note: built by Claude under the AI Dev OS's "Codex unavailable"
  exception (Codex usage quota exhausted; owner-confirmed before this correction started).

An independent external STRICT review of `4bfdc348` confirmed the architecture, scope model,
revision/conflict contract, and tool surface sound, and returned FIX FIRST on 3 bounded blockers
(plus one optional cleanup). All 4 addressed here; nothing else touched.

changed:
  - workers/conversational-bridge/src/oauth.js (`OAUTH_PROVIDER_CONFIG.scopesSupported` and
    `.requiredScopes` widened from `[mealprep:read]` to `[mealprep:read, mealprep:write]`;
    `resourceMetadata.resource_name` corrected from "Meal Prep Planner private reads" to
    "Meal Prep Planner private data" now that the resource advertises write capability too;
    8 added / 2 removed loc)
  - workers/conversational-bridge/src/mcp.js (`recordReadyFoodTool()` now projects only the five
    canonical business fields `recordCookedFood()` destructures — `name`, `servings`, `storage`,
    `cookedDate`, `recipeId` — instead of passing the whole validated `args` object, so
    `expectedRevision` (already consumed above, not a business field) can never reach the domain
    function even incidentally; 7 added / 1 removed loc, no behavior change)
  - workers/conversational-bridge/test/mcp-auth.node.js (the TASK-068-era config-pinning test
    updated to the new scope/resource_name values, and its `doesNotMatch(/mealprep:write/)`
    assertion removed — that assertion encoded the OLD, now-corrected behavior; 8 added /
    4 removed loc)
  - workers/conversational-bridge/test/oauth-provider-integration.node.js (the discovery-metadata
    test updated to the new scope/resource_name values and the new combined WWW-Authenticate
    challenge scope string; one new test asserting both the protected-resource and
    authorization-server metadata's `scopes_supported` include `mealprep:write`, so a real OAuth
    client can actually discover it as requestable; 29 added / 6 removed loc)
  - workers/conversational-bridge/README.md (corrected TASK-068 live-state drift across 5
    locations: "Production status" now states TASK-068 is closed `done` and live — OAuth/Access/
    `OAUTH_KV` provisioned, owner-verified ChatGPT reads passed in production — rather than
    "source only"/"not connected"; the TASK-068 section header, "Public exposure" closing note,
    "Required secrets" `OAUTH_KV` note, and "Production enablement checklist" all updated to match;
    the "Future TASK-068 provisioning plan" section is relabeled "completed; kept verbatim as the
    audit trail" rather than rewritten, since the plan's own reasoning remains valid history;
    TASK-069 itself is unaffected — still explicitly local-only/not-deployed throughout; ~45 loc
    net)

why `scopesSupported`/`requiredScopes` were safe to widen (verified, not assumed): read the
installed `@cloudflare/workers-oauth-provider@1.2.1` source directly (`dist/oauth-provider.js`).
Neither field gates `validateAccessToken()` (it only checks audience/expiry/returns the token's
actual granted scope) nor `approveConsent()` (which only consults its `supportedScopes` parameter
when the caller passes an explicit `options.scope` override — this Worker's `finishAuthorization()`
never does, preserving TASK-068's `fe49a3b`/`b585569` no-silent-narrowing-or-widening fix exactly).
Both fields are pure discovery-metadata advertisement: `scopesSupported` feeds the authorization-
server metadata's `scopes_supported`; `requiredScopes` (via `withRequiredScopes()`/
`resolveRequiredScopes()`) feeds the protected-resource metadata's `scopes_supported` and the
default `WWW-Authenticate` challenge scope list for a request with no token at all. Leaving them at
`[mealprep:read]` after adding a write tool meant a real OAuth client reading discovery metadata
could never learn `mealprep:write` was requestable — a real functional gap, not cosmetic. All
actual enforcement remains exactly `requireMcpScopeContext()`'s allow-list, unchanged by this fix.

tests: full bridge suite 113/113 pass (was 112/112 before this correction; +1 new metadata test,
  0 regressions); root Playwright suite 711/711 pass (run directly this time — not sandbox-blocked);
  `node --check` on all 4 changed JavaScript files passes; `git diff --check` clean; manual
  secret-pattern scan clean; `npm audit --omit=dev` (bridge) 0 vulnerabilities; `wrangler deploy
  --dry-run` validates cleanly; `Verify-Decisions.ps1` 110/110; `Check-DocsConsistency.ps1` 51
  drift items, independently confirmed identical and pre-existing on `BASE_SHA` (unrelated to this
  task); complete evidence in TEST_REPORT.md.
blockers: none
deviations:
  - No new `docs/DECISIONS.md` entry: this corrects discovery-metadata to match an already-decided
    architecture (TASK-069's own write-scope decision), not a new design decision or convention.
  - SELF_REVIEW.md / QA.md gates completed by code-trace against this diff (both are generic
    process checklists, not per-task logs): no duplicated logic, no magic numbers, no unnecessary
    complexity/state, no dead code/TODOs, naming consistent with surrounding code, every changed
    line traces to one of the 3 reviewer blockers or the 1 optional cleanup. QA's `[app]` items
    (recipe-id handlers, `:root`, colors, AppState fields) are not applicable — this diff touches
    only the Worker's own backend code, never app.js/index.html/style.css. Git hygiene: code + docs
    committed together, conventional message, no secrets in the diff (verified above).
  - `PRODUCTION_WRITE_COUNT` remains 0 throughout; nothing deployed, merged, or written to
    production Firestore during this correction.
→ status remains `review` in TASKS.md for targeted re-review (reviewer asked for this scope only)

---

## TASK-069 — review (branch: task-069)
changed:
  - workers/conversational-bridge/src/mcpAuth.js (`MCP_WRITE_SCOPE`; TASK-068's single-scope
    `requireMcpReadContext()` generalized into a shared `requireMcpScopeContext()` plus a new
    `requireMcpWriteContext()`, both checked against a deliberate read/write/combined allow-list
    via the new exported `isSupportedMcpScopeSet()`; `mcpAuthChallenge()` takes the required scope
    instead of hardcoding `mealprep:read`; 36 added / 9 removed loc)
  - workers/conversational-bridge/src/oauth.js (`requireExactAuthorizationScope()` generalized to
    the same allow-list, returning the normalized requested set instead of always `[mealprep:read]`;
    the consent page now names exactly the requested scope(s) and the authority they grant instead
    of a hardcoded read-only claim; 25 added / 6 removed loc)
  - workers/conversational-bridge/src/mcp.js (new `record_ready_food` tool — the first real MCP
    write tool — registered alongside the two TASK-068 read tools; its handler mirrors `index.js`'s
    `POST /v1/ready-food/record` flow exactly: `requireMcpWriteContext()` -> an `expectedRevision`
    shape check mirroring `index.js`'s own -> `getUserDocument()` -> compare `expectedRevision` ->
    the existing `readyFood.recordCookedFood()` -> `patchUserDocument()`; no persistence or
    business validation reimplemented; `tools/list`'s security-scheme decorator generalized from a
    two-tool if-check to a name->scheme map; 121 added loc)
  - workers/conversational-bridge/README.md (new "TASK-069 authenticated MCP write pilot" section;
    corrected the now-stale TASK-068 exact-read-only scope/consent/"Not in v1" claims; a new judgment
    call entry on the input schema's deliberate `z.unknown()` typing; 104 loc net)
  - workers/conversational-bridge/test/mcp-auth.node.js (scope-normalization unit test updated to
    the allow-list contract; the stored-unsupported-scope regression test's example scope swapped
    from `mealprep:write` — now supported — to a genuinely unsupported one; two new tests: consent
    page names write/combined authority accurately, and `requireMcpWriteContext()`'s own
    fail-closed config check; 68 added loc)
  - workers/conversational-bridge/test/oauth-provider-integration.node.js (the real-provider exact-
    scope test extended to accept and display write/combined grants, with its unsupported-scope
    list keeping only genuinely-unsupported examples; the stale-stored-consent regression test's
    two `mealprep:write`-based examples swapped to genuinely-unsupported ones for the same reason;
    one new end-to-end test issuing a real write-scoped token and proving it authorizes
    `record_ready_food` but not the two read tools, and that a combined token authorizes both;
    84 added loc)
  - workers/conversational-bridge/test/mcp.node.js (the `tools/list` test updated for three tools
    total with per-tool scheme/annotation assertions, and its "no probe/write-scope leak" assertion
    narrowed to tool names only, since the write tool's own `mealprep:write` scheme and prose
    description's word "removes" are now legitimately present; 26 loc net)
  - workers/conversational-bridge/test/mcp-write.node.js (new; 15 focused tests: the read/write/
    combined auth matrix, the full revision/conflict contract against the real in-memory fake
    Firestore — success, stale revision, missing/malformed `expectedRevision`, a same-revision
    race/retry producing exactly one record, the resulting `cookedMealId` reusable by
    `get_ready_food` — the existing-validation-error-shape cases, and the over-posting/adversarial
    cases; 296 loc)
tests: full bridge suite (`npm run test:bridge` / `node --test test/*.node.js`) 112/112 pass (was
  95/95 immediately before this task; +2 tests added to existing files, +15 in the new
  test/mcp-write.node.js, 0 regressions); `node --check` on all 7 changed/new JavaScript files
  passes; `git diff --check` clean; manual secret-pattern scan over the full diff clean; complete
  evidence in TEST_REPORT.md
blockers: none
deviations:
  - `OAUTH_PROVIDER_CONFIG.scopesSupported`/`requiredScopes` in oauth.js were deliberately left
    unchanged (still advertise only `mealprep:read`). Per the installed `@cloudflare/
    workers-oauth-provider` 1.2.1's own typings, these fields are "advertised only in authorization
    server metadata" and are not used to validate or filter the scope this Worker's own
    `approveConsent(request, handle)` call (no scope override, preserving TASK-068's `fe49a3b` /
    `b585569` fix) actually grants — verified by reading `parseAuthRequest()`/`approveConsent()` in
    the installed provider source, not assumed. Enforcement is entirely this Worker's own
    `requireExactAuthorizationScope()`/`requireMcpScopeContext()` allow-list, exactly as TASK-068's
    own README already documented ("its `requiredScopes` option advertises rather than enforces
    scopes, so this Worker enforces the exact scope itself"). This also keeps the existing
    "OAuth provider configuration is read-only, resource-bound, and CIMD-first" regression test
    (which explicitly pins `mealprep:write` absent from that object) accurate without weakening it.
  - Could not run in this sandbox (autonomous session, no interactive approval available for any
    `npm`/`npx`/`.ps1` process spawn — confirmed categorically blocked, not specific to any one
    command): `npx wrangler deploy --dry-run`, `npm audit` (the bridge's own dependency audit — no
    new dependency was added; `zod`/`jose`/`@modelcontextprotocol/server`/
    `@cloudflare/workers-oauth-provider` are all already-installed, already-reviewed TASK-068
    dependencies, unchanged in `package.json`), `tools/Verify-Decisions.ps1`,
    `tools/Check-DocsConsistency.ps1`, and the root `npm test` (Playwright) suite. `git status`/
    `git diff` confirm no file under `app.js`, `index.html`, `style.css`, or `tests/` changed, which
    is the specific property the Playwright run would have confirmed. These are flagged here, not
    silently skipped, for the reviewer to run.
→ status set to `review` in TASKS.md

---

## TASK-068 — second fix-first correction (branch: task-068)
base: reviewed candidate `b585569c67fff81978c1a4fa1a2040d365d26e38`; correction committed
  separately, not amended
changed:
  - workers/conversational-bridge/src/oauth.js (`finishAuthorization()` resolves the stored consent
    request without a provider scope override, validates its original scope with the existing exact
    policy, and passes only normalized `[mealprep:read]` into grant creation; 6 added / 4 removed loc)
  - workers/conversational-bridge/test/oauth-provider-integration.node.js (real provider v1.2.1
    regression creates stored write-only and mixed-scope consent transactions through supported
    APIs, proves both reject without a code/grant/token, and proves exact read still succeeds;
    38 added / 2 removed loc)
  - workers/conversational-bridge/test/mcp-auth.node.js (asserts no scope override reaches
    `approveConsent()` and the completed request is normalized to exact read; 2 added / 1 removed loc)
tests: focused OAuth/provider 17/17 pass; explicit REST/auth/provider 24/24 pass; full bridge 95/95
  pass; full local Playwright 711/711 pass; 3 changed JavaScript syntax checks pass; Wrangler
  4.146.0 dry-run bundles successfully; npm audit reports 0 vulnerabilities; Verify-Decisions
  110/110; complete evidence in TEST_REPORT.md
blockers: none
deviations: none in implementation scope. README wording was not changed because its existing
  exact-scope/reject-not-replace description remains accurate. TASK-068 remains local-only: no
  deployment, live OAuth / Access / KV resource, private ChatGPT connection, production Firestore
  access, or production write occurred. Check-DocsConsistency retains the same 51 pre-existing
  candidates from unchanged app/docs inputs.
→ TASK-068 remains `review` in TASKS.md for targeted re-review

---

## TASK-068 — fix-first correction (branch: task-068)
base: reviewed candidate `4253d0a8775e517ff36f39598ce9bf10f621d77d`; correction committed separately, not amended
changed:
  - workers/conversational-bridge/src/oauth.js (exact deduplicated `mealprep:read` authorization
    policy before consent and grant creation, exact consent display, explicit canonical resource on
    authorization/token requests, and a real-provider construction seam; 78 added / 7 removed loc)
  - workers/conversational-bridge/test/oauth-provider-integration.node.js (actual installed-provider
    request-path coverage with fake local KV/CIMD/keys for scopes, client negotiation, PKCE/replay,
    resource binding, bearer denial, production discovery/challenge, and complete revocation;
    515 loc)
  - workers/conversational-bridge/test/mcp-auth.node.js (wrong-kid, missing-owner configuration,
    exact scope normalization, exact consent display, and stale unsupported-consent defense;
    76 added / 6 removed loc)
  - workers/conversational-bridge/README.md (exact scope/resource rules, production-faithful test
    coverage, and provider-supported `listUserGrants()` + `revokeGrant()` runbook; 33 added /
    15 removed loc)
tests: focused OAuth/provider 16/16 pass; full bridge 94/94 pass; REST auth 7/7 pass; full local
  Playwright 711/711 pass; 3 changed/new JavaScript syntax checks pass; Wrangler 4.145.0 dry-run
  bundles successfully; npm audit reports 0 vulnerabilities; Verify-Decisions 110/110; complete
  evidence in TEST_REPORT.md
blockers: none
deviations: none in implementation scope. TASK-068 remains local-only: no deployment, live OAuth /
  Access / KV resource, private ChatGPT connection, production Firestore access, or production
  write occurred. Check-DocsConsistency retains the same 51 pre-existing candidates from unchanged
  app/docs inputs.
→ TASK-068 remains `review` in TASKS.md for targeted re-review

---

## TASK-068 — done (branch: task-068)
changed:
  - workers/conversational-bridge/src/oauth.js (Cloudflare Workers OAuth Provider integration,
    CIMD-only read-scope configuration, Access-gated owner consent, and fixed owner/resource grant
    properties; 142 loc)
  - workers/conversational-bridge/src/mcpAuth.js (RS256 Access assertion validation plus exact
    issuer/audience/time/scope/resource/owner checks and sanitized MCP challenges; 117 loc)
  - workers/conversational-bridge/src/mcp.js (replaces feasibility probes with exactly
    `get_inventory` and `get_ready_food`, delegates to `getUserDocument()` plus the existing
    canonical list functions, declares read-only OAuth metadata, and contains no mutation path;
    141 added / 35 removed loc)
  - workers/conversational-bridge/src/index.js (keeps REST bearer routing separate from the exact
    OAuth-protected `/mcp` route and fails near paths closed; 14 added / 5 removed loc)
  - workers/conversational-bridge/test/mcp-auth.node.js and test/mcp.node.js (16 focused provider,
    assertion, owner, challenge, tool contract, zero-mutation, credential-crossing, and routing
    tests; 404 current loc)
  - workers/conversational-bridge/test/support/fixtures.js (fake Access issuer/audience/owner values
    only; 4 added / 1 removed loc)
  - workers/conversational-bridge/package.json and package-lock.json (pins only
    `@cloudflare/workers-oauth-provider@1.2.1` and `jose@6.2.12`; 19 added loc)
  - workers/conversational-bridge/wrangler.jsonc (enables CIMD's SSRF-safe
    `global_fetch_strictly_public` flag and records that `OAUTH_KV` is a later provisioning binding;
    4 added / 4 removed loc)
  - workers/conversational-bridge/README.md (provider/source evidence, OAuth/resource/redirect
    contract, deterministic owner mapping, credential separation, rollback, and exact future
    Access/KV/secrets/ChatGPT provisioning plan; 167 added / 64 removed loc)
tests: focused OAuth/MCP 16/16 pass; full bridge 84/84 pass; full local Playwright 711/711 pass;
  7 changed/new JavaScript syntax checks pass; Wrangler 4.145.0 dry-run bundles successfully;
  npm audit reports 0 vulnerabilities; Verify-Decisions 110/110; git diff and delta secret scan
  clean; complete evidence in TEST_REPORT.md
blockers: none
deviations: TASK-067 live feasibility passed and MCP is selected, but TASK-068 remains local-only:
  no production deployment, Access application, OAuth KV namespace/binding, private ChatGPT
  connection, production Firestore access, or production write occurred. The first production
  write and `mealprep:write` remain unapproved. Check-DocsConsistency still reports the same 51
  pre-existing candidates from unchanged app/docs inputs; TASK-068 introduces zero scanned-file
  drift.
→ status set to `review` in TASKS.md

---

## TASK-067 — done (branch: task-067)
changed:
  - workers/conversational-bridge/src/mcp.js (new stateless `/mcp` adapter using the official
    `@modelcontextprotocol/server` v2 Web-standard Streamable HTTP handler; exactly
    `probe_read` and `probe_write`, strict zero-input schemas, exact annotations, static results,
    and Host/Origin validation; 85 loc)
  - workers/conversational-bridge/src/index.js (`routeRequest()` dispatches only exact `/mcp`
    requests to the isolated adapter before the unchanged REST handler; 8 added / 1 changed loc)
  - workers/conversational-bridge/test/mcp.node.js (11 focused protocol, annotation, invocation,
    isolation, failure, Host/Origin, and REST-auth regression cases; 194 loc)
  - workers/conversational-bridge/package.json and package-lock.json (pin the only two direct
    runtime dependencies: `@modelcontextprotocol/server@2.2.0` for the official stateless
    Streamable HTTP/server implementation and `zod@4.6.5` for strict input/output schemas;
    transitive `@modelcontextprotocol/core@2.2.0` only; 52 added loc)
  - workers/conversational-bridge/README.md (local-only feasibility architecture, zero-mutation
    boundary, exact tool contract, dependency/transport choice, and the later live PASS/FAIL rule
    without claiming a result; 46 added / 3 changed loc)
tests: focused MCP 11/11 pass; full bridge 79/79 pass; explicit REST missing/wrong-bearer
  regression 1/1 pass; full local Playwright 711/711 pass; changed-JS syntax checks pass;
  Wrangler 4.145.0 deploy dry-run bundles successfully and exits without deployment; npm audit
  reports 0 vulnerabilities; Verify-Decisions 110/110; git/delta secret/QA checks recorded in
  TEST_REPORT.md
blockers: none
deviations: live deployment and the owner's actual ChatGPT Create MCP App invocation are
  deliberately untested and unclaimed; those are separately authorized only after independent
  review. `Check-DocsConsistency.ps1` still reports the 51 pre-existing drift candidates from
  unchanged docs/app inputs; TASK-067 adds zero scanned-file drift.
→ status set to `review` in TASKS.md

---

## TASK-065 / D-082 — Conversational Control Bridge v1: fixes from independent STRICT review (branch: task-065)
base: candidate `9961521` (previous entry below), NOT amended — this is a new commit on top.
Builder note unchanged: built by Claude under the AI Dev OS's "Codex unavailable" exception.

An independent STRICT review of `9961521` confirmed the architecture, auth model, concurrency
model, Firestore adapter, and every other mechanism sound, and returned FIX FIRST on 5 bounded
findings (2 must-fix, 3 low). All 5 fixed here; nothing else touched.

changes:
  - workers/conversational-bridge/src/operations/inventory.js: `isStapleRecord()` replaced by
    `classifyStaple()`, a three-way call (`staple` / `non-staple` / `ambiguous`) — explicit flag
    first, then the client's own category-only fallback (`staple !== false && category ===
    'pantry'`), matching app.js's `isStaple()` as far as possible without `INGREDIENT_DB`.
    `markOutOfStock()` now throws the new `AmbiguousError` for the residual `ambiguous` case
    (no explicit flag, non-`'pantry'` category — confirmed against live seed data: `Garlic
    (Bawang)`/`Evaporated Milk` are `isStaple: true` with category `Vegetable`/`Dairy`, and two
    active `app.js` pantry-creation call sites store `staple: undefined` for unmatched custom
    ingredients, so this is a real, common case) instead of guessing non-staple and risking a
    destructive tombstone on what might actually be a staple.
  - workers/conversational-bridge/src/errors.js: added `AmbiguousError` (uses the contract's
    already-reserved `ambiguous` code) and `MalformedBodyError` (distinct from `ValidationError`
    so malformed JSON can map to its own HTTP status).
  - workers/conversational-bridge/src/operations/readyFood.js: `recordCookedFood()` now requires
    an explicit `cookedDate` (`YYYY-MM-DD`, the caller's LOCAL calendar date) via a new
    `validateCookedDate()` — rejects wrong shape, free-form text, and impossible calendar dates
    (e.g. `2026-02-30`, which a regex alone would accept) by round-tripping through `Date.UTC()`
    and checking every component. The Worker's own `new Date().toISOString().slice(0,10)` UTC
    fallback is gone entirely — no silent guessing, since nothing is deployed yet and there is no
    client compatibility obligation to preserve it for.
  - workers/conversational-bridge/src/index.js: `readyFood.record`'s `BODY_SCHEMAS` entry now
    requires `cookedDate`. `readJsonBody()` throws the new `MalformedBodyError` on a JSON.parse
    failure (or empty body) instead of `ValidationError`, and `errorFromException()` maps
    `MalformedBodyError` -> `400` and `AmbiguousError` -> `422 ambiguous`, keeping "syntactically
    invalid JSON" (400) and "well-formed JSON, invalid domain value" (422) distinct per TASK-065's
    contract (the first candidate had conflated them at 422).
  - workers/conversational-bridge/openapi.yaml: `ready-food/record` requires `cookedDate`
    (pattern + format + description of the local-date contract); a `MalformedBody` (400) response
    added to all 6 POST endpoints; `mark-out-of-stock` gained a documented `422 ambiguous`
    response; `ReadyFoodItem.cookedDate` description clarified as caller-supplied, never derived.
  - workers/conversational-bridge/README.md: rewrote the two corrected judgment-call entries
    (staple classification, cookedDate) with the live-data evidence and the new contract; added
    explicit "malformed JSON vs. invalid content" and "`ambiguous` code" notes to the endpoint
    contract section; strengthened the production-checklist service-account step per the review's
    explicit instruction — Firestore IAM has no per-document restriction, so `TARGET_UID` is an
    application-level scope, not an IAM one, and a compromised service-account credential has a
    materially bigger blast radius than a compromised bearer token. Never claims the IAM role
    itself is confined to one document.
  - docs/DECISIONS.md: D-082 Status line updated (STRICT review verdict + fix summary); the
    Implementation-addendum's items #1 and #4 rewritten to the corrected behavior; new
    "Corrections after independent review" subsection explaining what changed and why, with 4 new
    `Verify:` pointers added alongside the original 7 (110 total across the file now, up from 106
    before this fix cycle — confirmed by `Verify-Decisions.ps1`'s own count, not hand arithmetic).
  - TASKS.md: TASK-065 status note updated with the review verdict and fix summary; still
    `status: review` (targeted re-review needed, not `done`).
  - test/operations.node.js: added 3 pantry-classification tests (undecorated `category:'pantry'`
    retains + empties, no tombstone; undecorated off-category `AmbiguousError` with nothing
    mutated; an off-category record with an explicit `staple:true` still resolves normally) and 1
    cookedDate test (missing/wrong-shape/free-form/impossible all rejected; a valid caller date is
    preserved verbatim). Fixed the 3 existing `recordCookedFood(...)` call sites across
    operations.node.js/security.node.js/consistency.node.js to pass `cookedDate` now that it's
    required.
  - test/security.node.js: added an HTTP-level `ambiguous` test (mark-out-of-stock on Garlic-like
    fixture -> 422, store untouched) and its undecorated-but-safe `category:'pantry'` counterpart;
    an HTTP-level cookedDate contract test (missing/impossible -> 422, valid preserved exactly,
    store untouched by rejected attempts); rewrote the malformed-JSON test to assert 400 and added
    an explicit companion assertion that a well-formed-but-invalid body is still 422 in the same
    test, so the distinction is proven, not just each half in isolation; added 2 new tests for
    Finding 5 (a genuinely oversized `Content-Length` request, and a chunked/streamed request with
    no declared `Content-Length` exercising the bounded-reader path directly) — both assert zero
    Firestore calls happened and the store is untouched, not just the HTTP status.
tests: `npm run test:bridge` — 68/68 pass (exact runner counts, corrected per finding 3: 8
  firestore.node.js, 7 auth.node.js, 20 operations.node.js, 28 security.node.js, 5
  consistency.node.js). `npm run test:worker` — 9/9 pass, unaffected. `./tools/Verify-Decisions.ps1`
  — 110/110 pointers hold. `./tools/Check-DocsConsistency.ps1` — output byte-identical to a clean
  `main` baseline (zero new drift). `git diff --check` (staged) — clean. `node --check` on every
  `.js` file under `workers/conversational-bridge/` — clean.
blockers: none.
deviations/gates not run (reported as SKIP, not PASS — same reasoning as the first candidate,
  unchanged by this fix cycle): the full local Playwright suite (`npm test`) — this worktree still
  has no `node_modules` installed, and this fix touches zero `app.js`/`index.html`/`style.css`
  lines. Worker lint/type/build tooling — still none exists in this repo for any Worker. A real
  `wrangler` deploy/dry-run — `wrangler` is still not an installed dependency here, and TASK-065
  forbids deployment regardless; a dry run was allowed per the re-review brief but was skipped for
  the same "not an installed dependency, would require a fresh network install" reason as the
  first candidate, and it would exercise nothing this fix cycle actually changed.
→ status remains `review` in `TASKS.md` (targeted re-review, not full re-review, since only the 5
  bounded findings changed).

---

## TASK-065 / D-082 — Conversational Control Bridge v1 candidate, built and locally tested (branch: task-065)
base: `main` @ `d550de0`. Builder note: `owner: codex` in `TASKS.md`, but Codex was unavailable
this cycle — built directly by Claude under the AI Dev OS's documented exception ("Codex is
unavailable"), confirmed explicitly by the human before any code was written. Not deployed; no
production secrets exist; not merged.
changes:
  - workers/conversational-bridge/src/index.js (new, 217 loc): HTTP routing, bearer-token gate
    (checked before anything else), an allow-listed request-body schema per route (rejects any
    unexpected field — the over-posting defense), and dispatch into the domain layer. A write's
    `expectedRevision` is checked against the live document BEFORE any Firestore call, so a stale
    request never even attempts a network write.
  - workers/conversational-bridge/src/auth.js (new, 138 loc): `requireBearerToken()` (constant-time
    compare) and `getFirestoreAccessToken()` — the service-account JWT-bearer OAuth2 exchange,
    signed with Web Crypto, cached in module scope and reused across requests in the isolate.
  - workers/conversational-bridge/src/firestore.js (new, 183 loc): typed-value codec (plain JS <->
    Firestore REST's wrapped value shapes) and a client scoped to exactly one document
    (`users/{TARGET_UID}`), read via a fixed field mask and written via `updateMask.fieldPaths`
    (supports dotted nested paths, e.g. `deletions.pantry`) plus a `currentDocument.updateTime`
    precondition — never a whole-document overwrite. A precondition failure
    (`FAILED_PRECONDITION`/`ABORTED`) re-reads and surfaces fresh state as a `RevisionConflictError`;
    any other failure is a sanitized `InfrastructureError`, never conflated with a conflict.
  - workers/conversational-bridge/src/operations/inventory.js (new, 112 loc) and
    src/operations/readyFood.js (new, 137 loc): pure domain functions reimplementing
    `correctKitchenStock()`, `_doMarkCooked()`'s record shape, `useCookedPortion()`/
    `removeCookedMeal()`'s exact-remainder removal, and `finishCookedMeal()` against decoded
    Firestore values. Four judgment calls recorded in `docs/DECISIONS.md` D-082's addendum: (1)
    `isStaple()` narrowed to the explicit `staple===true` flag (no `INGREDIENT_DB` access
    server-side); (2) `consume`/`finish` write the `cookedMeals` tombstone explicitly and
    immediately rather than relying on the client's baseline-diff mechanism, which has no bridge
    equivalent; (3) `ready-food/record` never deducts pantry (D-082 forbids one write touching two
    collections); (4) a bridge-created `cookedDate` uses the Worker's own UTC date, not a
    caller-local date the server has no way to know.
  - workers/conversational-bridge/src/errors.js (new, 26 loc): `NotFoundError`, `ValidationError`,
    `InsufficientServingsError` — the three response codes not already owned by auth.js/firestore.js.
  - workers/conversational-bridge/{package.json,wrangler.jsonc} (new): no `vars` block (unlike
    recipe-import) — every configuration value this Worker needs is a secret.
  - workers/conversational-bridge/openapi.yaml (new): full machine-readable contract for a future
    ChatGPT connector — not configured in this task.
  - workers/conversational-bridge/README.md (new): architecture, required secrets, the four
    judgment calls, and a 7-step "production enablement checklist" (service-account + bearer-token
    minting, real deploy, smoke test, THEN a ChatGPT connector — none of which happened here).
  - workers/conversational-bridge/test/*.node.js + test/support/{fakeFirestore,fixtures}.js (new,
    59 tests): an in-memory fake Firestore (honors field-mask + updateTime precondition semantics)
    and a throwaway RSA-2048 test keypair (never a real credential) stand in for every dependency —
    no network call anywhere in the suite. Covers the typed-value codec, the auth boundary, every
    domain operation's validation/idempotency rules, the full TASK-065 chaos/security matrix
    (auth, malformed JSON, wrong method/content-type, over-posting, stale revisions, insufficient
    servings, sanitized infra errors, no-partial-success), and an app<->bridge consistency suite
    proving bridge writes and simulated app-side writes share one canonical store.
  - package.json: added `test:bridge` script.
  - docs/ARCHITECTURE.md: new "Conversational Control Bridge" section.
  - docs/DECISIONS.md: D-082 status updated to "candidate built"; implementation addendum with the
    four judgment calls above and 7 new `Verify:` pointers.
tests: `npm run test:bridge` (59/59 pass); `npm run test:worker` (9/9 pass, unaffected);
  `./tools/Verify-Decisions.ps1` (106/106 pointers hold, including the 7 new ones);
  `./tools/Check-DocsConsistency.ps1` (51 pre-existing findings, byte-identical to a clean
  `main` baseline — this change introduced zero new drift); `git diff --check` (clean);
  `node --check` on all 13 new `.js` files (clean).
blockers: none for this candidate.
deviations/gates not run: Worker lint/type/build tooling — none exists in this repo for
  `workers/recipe-import` either, so there is nothing to run (not a gap introduced here). The
  full local Playwright suite (`npm test`) was **not** run: this worktree has no `node_modules`
  installed (a fresh `git worktree add`, not `npm install`ed), and the change touches zero
  `app.js`/`index.html`/`style.css` lines, so installing ~100+ packages and a browser download
  purely to re-verify an unrelated surface was judged not worth the time/network cost — reported
  here as SKIP, not PASS. A reviewer running from a checkout with dependencies already installed
  should run it before approving.
→ status set to `review` in `TASKS.md`.

---

## TASK-061 / D-077 + TASK-060 / D-076 — landed and released (main f58bfe5)
- Integration: `main` 207d262 -> f58bfe5 by `--ff-only`. The reviewed commit itself is `main`; tree
  identical, product files unchanged. Pushed normally (no force).
- Bookkeeping only (this entry): TASKS.md (TASK-060 and TASK-061 -> done; TASK-060's stale "awaiting
  push" wording corrected), STATUS.md, TEST_REPORT.md, REVIEW.md (relayed TASK-061 verdict),
  planning/DONE.md, docs/DECISIONS.md (D-077 landed line).

---

## TASK-061 / D-077 — local suite served over http; CI restore flake removed (branch: task-061-ci-restore-reliability)
base: `main` @ 207d262. Test harness and config only; no product file changed.
changes:
  - playwright.config.js: `webServer` runs `node tests/static-server.js` on 127.0.0.1:47813 with
    `reuseExistingServer: false`. The `local` project gets `baseURL` and `serviceWorkers: 'block'`.
    The header comment is updated to say why.
  - tests/static-server.js (new): a dependency-free static server for the repo root, with
    `Cache-Control: no-store` and paths outside the root refused.
  - 41 local specs: `pathToFileURL(path.resolve('index.html')).href` changed to `'/index.html'`
    (45 sites). The `url`/`path` imports that this orphaned are removed. Two comments that
    credited `file://` with blocking Firebase now credit the route abort, which is what does it.
  - tests/app-ready.js: header comment only.
  - tests/local-harness-origin.spec.js (new): 4 tests (see TASKS.md TASK-061).
  - docs/DECISIONS.md: D-077. TASKS.md: TASK-061 (review). STATUS.md: new top entry.

---

## TASK-060 / D-076 — follow-up: production smokes aligned with the meal-prep Home (branch: wave/meal-prep-first-prod-smokes)
base: deployed `main` @ e6f7650 (= `origin/main`). Test-only follow-up; no product file changed.
changes:
  - tests/production-smoke-cook-method.spec.js: "Home produces a meaningful Easiest
    recommendation…" opens "Need ideas?" (clicks `#dash-ideas > summary`) before asserting the
    Easiest row is visible. All chip/effort/"no competing card" assertions are unchanged.
  - tests/production-smoke-what-should-we-eat.spec.js:
    - "Used 1 still works…" opens "Need ideas?" first; the portions and chip assertions are unchanged.
    - "…surfaces remain intact…": `eatBeforeReady` replaced by `readyBeforeEat` +
      `eatInsideIdeas`, mirroring the reviewed local what-should-we-eat spec. The other 7
      assertions are unchanged.
    - "mobile Home has no horizontal overflow and no console errors" opens "Need ideas?" first, so
      its width, tap-size and console-error checks now actually run.
  - TASKS.md: TASK-060 corrected from a premature `done` to `review`, with a release checklist.

---

## TASK-060 / D-076 — landed locally, NOT pushed (branch: wave/meal-prep-first)
merged: owner-approved candidate 288fd58 landed via `--no-ff` merge 9ba4c25 into LOCAL `main`
  (parents e7c3777 + 288fd58). Pre-merge local `main` = `origin/main` = e7c3777; main was an
  ancestor of the candidate. `git diff 288fd58 9ba4c25` is empty.
procedure: followed the TASK-059 manual-landing precedent. Did NOT use `tools/Run-Merge.ps1`,
  because it pushes and pushing `main` deploys (not authorized).
push/deploy: NONE. `origin/main` still e7c3777.

---

## TASK-060 / D-076 — review fix 1 (branch: wave/meal-prep-first, on top of e1c9f1c)
review: FIX FIRST on candidate e1c9f1c (preserved; this is a new commit, not an amend).
changes:
  - `generateGroceryList()`: before rebuilding, index the previous non-custom rows by the
    generator's own identity (exact category + exact name) and carry over `checked`, `userSet`,
    and the `stocked` receipt. No fuzzy or positional matching; removed ingredients leave no row;
    new ingredients start unchecked; custom rows unchanged.
  - Home "What can I do?" empty state: "Add items to Inventory" -> "Add items to Fridge".
  - Built-in cooking hack #14 text: "add it under Inventory" -> "add it under Fridge" (seed
    constant only; users' already-stored copies are not rewritten).
  - docs: D-076 addendum (removes the now-false "resets checked state" limitation), ARCHITECTURE.
  - tests: 5 new cases in tests/meal-prep-first.spec.js.

---

## TASK-060 / D-076 — implemented, held for review (branch: wave/meal-prep-first)
base: `main` @ e7c3777 (= `origin/main`, 0/0 divergence at start). Uncommitted working tree on the
  branch at time of writing; implemented directly by Claude from an owner brief, not via Codex.
scope: `app.js`, `index.html`, `style.css`; docs `ARCHITECTURE.md`, `DATA_MODEL.md`, `FEATURES.md`,
  `DECISIONS.md` (D-076); `TASKS.md` (TASK-060, status review); new specs
  `tests/scroll-no-reload.spec.js`, `tests/meal-prep-first.spec.js`; allowlist/placement updates in
  seven existing specs (intended behavior changes only; see D-076 Consequences).
changes:
  - removed the custom pull-to-refresh in `setupMobileEnhancements()` (root cause of scroll reloads)
  - Shop: `pantryMatchesForShop()`, "Not anymore?" (`openNotInKitchenDialog()` /
    `correctKitchenStock()` / `fixNotInKitchen()`); empty staples no longer count as In stock;
    tapped rows no longer show the In-stock badge
  - `AppState.plannedBatches` (+ normalizer/merge) at every persistence site; export `1.6`
  - Plan: `#batch-plan` search + Low effort chip + batch list; Shop reads batches
  - Prep tab `#prep`: Prepped → Fridge (`completePlannedBatch()`), Prep checklist, Copy AI Prep Brief
    (`buildPrepBriefModel()` / `formatPrepBrief()` / `copyPrepBrief()`)
  - Home: `renderMealPrepFlowCard()` first; ideas cards in collapsed `#dash-ideas`; nav reordered,
    Inventory → Fridge, Cook → Recipes
reverted during build: making a tap on an auto-ticked row mean "don't have it" — it broke the
  D-057/D-069 top-up contract (6 tests); replaced by the explicit button.

---

## TASK-059 / D-075 — landed (branch: wave/fridge-prepared-flavors-and-inventory-check)
merged: reviewed candidate `089d097` landed via `--no-ff` merge `2259a4b` (parents `4b44ed9`
  + `089d097`). Pre-landing local `main` and `origin/main` both pointed at `4b44ed9`; merge-base
  was `4b44ed9a7d1970a5d3318f291acb2dce2aa40feb`.
scope: reviewed product/docs/test files from `089d097` entered unchanged: `app.js`, `index.html`,
  `style.css`, `docs/ARCHITECTURE.md`, `docs/DATA_MODEL.md`, `docs/DECISIONS.md`,
  `docs/FEATURES.md`, `tests/fridge-prepared-flavors.spec.js`,
  `tests/inventory-verification.spec.js`, `tests/kitchen-truth.spec.js`,
  `tests/meal-lego.spec.js`, `tests/prepared-flavors.spec.js`,
  `tests/ready-food-protein-hardening.spec.js`, and
  `tests/ready-food-protein-identity.spec.js`. `git diff 089d097 HEAD -- <reviewed files>` was
  empty immediately after the merge.
review: independent review PASS, no P0/P1/P2. D-032 was `approved`; owner later authorized landing.
  Accepted P3 remains deferred: in a genuine concurrent Firestore write collision,
  `inventoryVerifiedAt` follows the existing scalar-field local-wins merge behavior rather than a
  newer-timestamp comparison.
local gates before merge: focused D-075 specs 32/32; full local suite 606/606; `node --check app.js`
  OK; `Verify-Decisions.ps1` 61/61; `git diff --check` clean. `Check-DocsConsistency.ps1` reported
  the known 31-item baseline drift already present on `main`.
push/deploy: pushed product merge `2259a4b` to `origin/main`; local and remote matched immediately.
  Pages run `33365116743`, attempt 1, succeeded for SHA `2259a4b`.
first CI: Button tests run `33365117642`, attempt 1, SHA `2259a4b`, failed in
  `Run local suite (branch gate)`: 601 passed / 5 failed. Failures were unrelated
  `waitForRestored()` restore/seed-isolation paths; production-smoke steps were skipped by the
  workflow and the run was not re-run for green.
focused live smoke: isolated GitHub Pages profile passed D-075 checks against the deployed build:
  Prepared Flavors render in My Fridge from the same canonical `AppState.preparedFlavors` records,
  Fridge `Used 1` decrements the shared record and Flavor Library sees it, zero remaining writes the
  existing `preparedFlavors` tombstone, cooked-meal state is unchanged, `inventoryVerifiedAt` stores
  a valid ISO timestamp, persists through reload, replaces an older value, does not mutate inventory
  items, does not construct notifications, does not change flavor compatibility ranking, old data
  without the field loads as null, mobile controls remain visible, and no unexpected console/page
  errors occurred.
wave1-portion-truth: branch still contains `88b5598`; untouched.

## Owner-authorized landing - freezer chicken recipe repair
merged: reviewed candidate `df59336` from `data-repair/8-pasted-chicken-recipes` landed via
  `--no-ff` merge `1568cc7` (parents `71f4013` + `df59336`). Candidate branch HEAD was exactly
  `df59336`; `df59336..data-repair/8-pasted-chicken-recipes` was empty; `71f4013` was still both
  local `main` and `origin/main` before merge.
scope: only `app.js` and `tests/task-058-followup-8-recipe-repair.spec.js` entered `main`.
  Post-merge `git diff df59336 HEAD -- app.js tests/task-058-followup-8-recipe-repair.spec.js`
  was empty, proving the reviewed candidate landed unchanged.
review: reviewer PASS, owner-authorized landing released from hold; no P0/P1 findings; P1-A runtime
  derivation, P1-B general conflict protection, and P1-C null semantics confirmed closed.
local gates: `node --check app.js` OK; focused repair spec 18/18; paste-import metadata/range
  regression 12/12; `npm run test:local` 574/574; `npm test` 574/574; `Verify-Decisions.ps1`
  55/55; `git diff --check` clean. `Check-DocsConsistency.ps1` reported 31 pre-existing drift
  warnings; the same identifiers were already absent from the checked scopes at `71f4013`, so no
  new landing drift was introduced.
push/deploy: pushed `main` to `origin/main` at `1568cc7`; local and remote matched immediately
  after push. Pages run `33347783841` succeeded for SHA `1568cc7`; deployed `app.js`,
  `index.html`, `style.css`, `sw.js`, and `manifest.json` matched the Git `HEAD` blobs.
first CI: Button tests run `33347784678`, attempt 1, SHA `1568cc7`, failed only in
  `Run production smokes (post-deploy gate)`: 146 passed / 4 skipped / 1 failed. Local branch gate
  passed. Failure was `production-smoke-ready-food.spec.js` waiting for
  `#cooked-meals-list .cooked-use-one`; recorded as-is, not re-run for green.
focused live smoke: isolated GitHub Pages profile loaded the deployed app, seeded only throwaway
  localStorage data, executed `oneTimeRepairEightPastedChickenRecipes()`, and confirmed all five
  target recipe cards rendered, instructions were clean, metadata remained usable, null quantities
  stayed null/rendered blank, and no unexpected page/app errors occurred.
carried forward, NOT fixed: intentional unresolved ingredients remain Lemon Chicken Salt/Black
  pepper; Buffalo Ranch Chicken Salt/Black pepper/Green onion; Honey Mustard Chicken Salt/Black
  pepper/Parsley or thyme; Pineapple Teriyaki Chicken Pineapple chunks/Green onion/Sesame seeds;
  Honey Garlic Chicken none. P2 follow-up remains: `calculateRecipeCost()` can still produce `NaN`
  for a legitimately priced ingredient with `baseQuantity: 0`. P3 observations preserved:
  grocery aggregation internally collapses unresolved null to 0 though current UI does not show a
  fabricated quantity, and unrelated-recipe protection uses Sinangag as the sole non-target
  control.
wave1-portion-truth: branch still contains `88b5598`; untouched.

## TASK-057 / D-071 — landed (branch: d-071-tombstone-namespace)
merged: `--no-ff` into `main` at `bd89d5d` (parents `6e28903` owner-authorization record +
  `f73ce3c` reviewed branch HEAD). Reviewed commits `1f443ac` and `f73ce3c` landed unrebased,
  unsquashed and unamended. Pushed to `origin/main`.
gate: D-032 RED ZONE → `approved` (HELD) → explicitly released by the owner; authorization recorded
  on `main` in its own commit `6e28903` BEFORE the merge, per the D-040 convention.
shape: `AppState.deletions` flat `{ [rawId]: deletedAtISO }` → collection-keyed
  `{ recipes, pantry, customIngredients, customHacks, flavors, cookedMeals, userIngredients }`.
post-merge local: `node --check app.js` OK; `npm test` 404/404; `npm run test:local` 404/404;
  focused deletion/sync specs 154/154; suite-classification green; `Verify-Decisions.ps1` 41/41;
  `git diff --check` clean.
first push CI: **failed**, run `33000618114` attempt 1 — local gate 401 passed / 3 failed, all
  `waitForRestored()` 30s timeouts (`bulk-add-partial-retry:416`, `flavor-library:328`,
  `inventory-quantity-truth:81`); production gate skipped. Recorded as-is, NOT re-run for green.
  Pre-existing D-065 reload-race class: `bulk-add-partial-retry:416` already failed on `main` at
  run `32899800754` before D-071 existed, two of three specs are byte-untouched by this work, and
  `normalizeDeletions()` measures 0.0004–0.004 ms against a 30,000 ms timeout.
deployment: Pages run `33000615788` succeeded; `app.js`, `index.html`, `style.css`, `sw.js`,
  `manifest.json` all match landed `main` after line-ending normalization; deployed bundle contains
  every D-071 helper and the aggregate guard, with zero old per-vanish-guard or raw-id writes.
production smoke: `npm run test:prod` 137 passed / 4 skipped / 0 failed; targeted serial re-run of
  two specs that stalled under parallel navigation load 26/26; ten additional live D-071
  isolation / guard / migration / LWW proofs against the deployed URL, all passing.
docs: D-071 closed as landed in `docs/DECISIONS.md`; `docs/DATA_MODEL.md`, `docs/ARCHITECTURE.md`,
  `planning/ROADMAP.md`, `planning/DONE.md`, `STATUS.md`, `REVIEW.md` and `TASKS.md` updated.
carried forward, NOT fixed: >`MASS_DELETE_GUARD` genuine vanish-diff deletes can still be suppressed
  indefinitely (predates D-071); `restoreBackup()` still does not restore deletions and
  `exportData()` still omits them; old clients preserve but do not honor nested tombstones; the ten
  live proofs are not yet a committed production-smoke spec.
→ TASK-057 `status: done`; D-071 CLOSED as landed and production-verified.

## TASK-057 repair — done (branch: d-071-tombstone-namespace)
changed:
  - app.js (`recordLocalDeletions()` restores the original aggregate `MASS_DELETE_GUARD` safety invariant before writing any collection-specific vanish-diff tombstones; `loadFromLocalStorage()` no longer applies/purges tombstones as a signed-out load side effect; conflict payload tombstones are normalized before assignment, 28 loc)
  - tests/tombstone-namespace.spec.js (adds the real multi-collection transient-empty regression, legitimate below-guard deletion proof, real source-patched namespace mutation, real source-patched aggregate-guard mutation, and rewrites the localStorage test to prove nested shape persistence without requiring signed-out tombstone application, 91 loc net)
tests: `node --check app.js` (pass); `npx playwright test tests/tombstone-namespace.spec.js --project=local --reporter=list` (22 passed); `npx playwright test tests/flavor-library.spec.js tests/cook-depletion-tombstones.spec.js tests/kitchen-truth.spec.js tests/starter-pack.spec.js tests/what-should-we-eat.spec.js --project=local --reporter=list` (126 passed); `npm run test:local` (initial sandboxed run failed before tests with `spawn EPERM`; escalated rerun passed 404/404); `npm test` (404/404); `npx playwright test tests/suite-classification.spec.js --project=local --reporter=list` (6/6); `powershell -ExecutionPolicy Bypass -File tools/Verify-Decisions.ps1` (38/38 pointers valid); `git diff --check` (pass, LF/CRLF warnings only)
review repair:
  - Independent review found a P0 aggregate-guard regression: the first implementation evaluated `MASS_DELETE_GUARD` inside each collection, allowing small collections to write phantom tombstones when many records disappeared across the whole synced state.
  - Fixed behavior now computes vanished ids per collection, totals them across all `TOMBSTONE_KEYS`, writes zero tombstones when the aggregate count exceeds `MASS_DELETE_GUARD`, and preserves `_idBaseline` unchanged so a transient empty can re-align when state repopulates.
  - Base safety semantics are restored while keeping nested collection-aware tombstones, collection-specific explicit writers, LWW, the 180-day horizon, `saveData()`, `cloudReady`, and Firestore architecture intact.
transient-empty regression: fixture with 40 recipes, 30 pantry, 14 customHacks, 8 customIngredients, 3 flavors, 2 cookedMeals and 1 userIngredient transiently emptied all collections; result was zero tombstones in every namespace, including the small `flavors`, `cookedMeals`, and `userIngredients` buckets.
below-guard deletion: three legitimate disappearances across recipes, flavors and userIngredients wrote exactly those three collection-specific tombstones.
explicit >5 deletion: existing cook-depletion proof remains green; six explicit pantry depletions still bypass the vanish-diff guard and write six pantry tombstones.
P1 removal: removed the `purgeOldTombstones()` / `applyTombstones()` calls added to `loadFromLocalStorage()`. The localStorage test now proves nested deletion shape serialization/deserialization only; signed-out local load behavior stays at the base contract.
mutation evidence: namespace mutation source-patches production `applyTombstones()` to union every deletion bucket and proves collateral recipe/hack/pantry deletion returns. Aggregate-guard mutation source-patches production `recordLocalDeletions()` to bypass the aggregate guard and proves phantom small-collection tombstones appear.
`AppState.deletions` access audit: unchanged from the prior handoff except the conflict retry now assigns `normalizeDeletions(AppState.deletions)` instead of the live object. Remaining app hits are normalized persistence, loaders, helper normalization, sign-in tombstone counts, realtime adoption, or comments.
final diff audit: nested collection-aware tombstones remain; ambiguous legacy tombstones remain dropped; explicit writers remain collection-specific; aggregate `MASS_DELETE_GUARD` now matches base safety semantics; `loadFromLocalStorage()` no longer applies tombstones as a new side effect; no unrelated persistence behavior was added.
remaining risks: old-client interoperability remains unresolved by design: old clients treat nested deletion buckets as inert, preserve/round-trip them, and do not honor new-client deletions. Backup/export tombstone asymmetry remains a product-contract follow-up, unchanged here.
blockers: none
deviations: `npm run test:local` needed one escalated rerun after the sandboxed process failed with `spawn EPERM` before tests started; no test failure was rerun without a code/environment cause. No push, merge or rebase.
→ status remains `review` in TASKS.md

## TASK-057 — done (branch: d-071-tombstone-namespace)
changed:
  - app.js (`AppState.deletions` now normalizes to `{ collection: { id: deletedAtISO } }`; added `normalizeDeletions()`, `deletionBucket()`, `writeTombstone()`, `readTombstone()`, `clearTombstone()`, and `tombstoneCount()`; made baseline diff, apply, merge, purge, storage, Firestore, sign-in, realtime and import paths collection-aware; preserved `saveData()`, `cloudReady`, `MASS_DELETE_GUARD`, 180-day purge and LWW semantics, 232 loc net)
  - tests/tombstone-namespace.spec.js (new D-071 reproduction, namespace isolation, legacy migration, persistence/sync paths, import, backup/export asymmetry and mutation-check coverage, 19 cases)
  - tests/flavor-library.spec.js (kept the two D-071-pinned test names verbatim, inverted their assertions from known-bug flat collision to namespace isolation, and updated flavor tombstone checks to the nested shape, 28 loc)
  - tests/cook-depletion-tombstones.spec.js, tests/kitchen-truth.spec.js, tests/starter-pack.spec.js (updated existing local assertions/setup from flat tombstones to the relevant collection bucket, 41 loc)
  - tests/production-smoke-cook-method.spec.js, tests/production-smoke-cook-tombstones.spec.js, tests/production-smoke-kitchen-truth.spec.js (production-smoke audit found flat-shape assertions that would break after deploy; updated them to the nested shape, 19 loc; not run because production cannot pass until this branch is deployed)
tests: `npx playwright test tests/tombstone-namespace.spec.js --project=local --reporter=list` (19 passed); `npx playwright test tests/flavor-library.spec.js --project=local --reporter=list` (47 passed); `npx playwright test tests/kitchen-truth.spec.js tests/cook-depletion-tombstones.spec.js tests/starter-pack.spec.js tests/what-should-we-eat.spec.js --project=local --reporter=list` (79 passed); focused final run across all six touched local specs (145 passed); `npm test` (401 passed); `node --check app.js` (pass)
prefix validation:
  - Proven exclusive by repository inspection before implementation: `flv-` is minted only by Flavor Library/default flavors; `cm_` only by cooked-meal ids; `ui_` only by user ingredients; `buy_`, `ib_`, and `staple_` only by pantry/inventory purchase/staple flows.
  - Additional discovered product-created ids are bare numeric, timestamp-shaped, `p_` test-only, user/import supplied, or otherwise not collection-identifiable; they are ambiguous and are not inferred.
old deletion shape: flat `{ [rawId]: deletedAtISO }`, applied against every `TOMBSTONE_KEYS` collection.
new deletion shape: nested `{ recipes, pantry, customIngredients, customHacks, flavors, cookedMeals, userIngredients }`, each mapping its own ids to `deletedAtISO`.
legacy migration: no-key, legacy flat and already-namespaced payloads normalize safely and idempotently. Only exclusive-prefix legacy keys migrate (`flv-` → `flavors`, `cm_` → `cookedMeals`, `ui_` → `userIngredients`, `buy_`/`ib_`/`staple_` → `pantry`).
ambiguous tombstones: ambiguous legacy keys are dropped and counted with a one-time `console.warn`; no `_legacy` bucket is persisted, and numeric tombstones no longer apply globally. Some ambiguous historical deletes may become capable of resurrection from stale remote data after this migration, because their original collection identity was already lost before the migration ran. That is preferable to continuing deterministic cross-collection data loss.
explicit writers changed: `clearLocalStorage()`; `deleteSelectedPantryItems()`; `clearExpiredPantryItems()`; `unstockPurchasedGroceryItem()`; `deductIngredientsForRecipe()`; `removeAttentionItem(kind, id)`; `removeAllExpired()`.
generic vanish-diff: `collectSyncedIds()`, `snapshotIdBaseline()` and `recordLocalDeletions()` now preserve collection identity end to end; `MASS_DELETE_GUARD` still applies per collection and keeps the skipped baseline when a collection looks transiently empty.
apply/merge/purge: `mergeDeletions()` merges per collection with later timestamp winning; `applyTombstones()` filters each list only by its own bucket while preserving LWW; `purgeOldTombstones()` keeps the 180-day horizon per bucket.
`AppState.deletions` access accounting:
  - `saveToLocalStorage()` and `snapshotData()` write normalized nested maps.
  - `loadFromLocalStorage()`, `loadFromFirestore()` and the realtime listener normalize incoming maps before applying tombstones.
  - `buildFirestorePayload()` writes the normalized nested map.
  - `saveToFirestore()` conflict retry carries merged nested tombstones and filters payload records via `readTombstone(collection, id)`.
  - `loadUserData()` compares tombstone totals through `tombstoneCount()` during sign-in local/cloud reconciliation.
  - `ensureDeletions()` is the only direct normalizing assignment helper; all direct writers route through `writeTombstone()` and all collection reads route through `deletionBucket()` / `readTombstone()`.
  - Remaining mentions are comments documenting the nested shape and starter/flavor tombstone behavior.
localStorage result: save/load round-trip writes and reloads nested tombstones; recipe id `5` tombstone removes only recipe `5`.
Firestore result: `buildFirestorePayload()` and `loadFromFirestore()` round-trip nested tombstones; same-id records in other collections survive.
sign-in merge result: local recipe tombstone unions into cloud data without deleting same-id hack.
concurrent/cloud merge result: conflict retry merges remote tombstones and filters only the tombstoned collection.
realtime result: remote deletion adoption applies only the remote tombstone's collection.
import behavior: import clears tombstones only for ids imported into that same collection; `groceryList` is not tombstone-cleared because it is not in `TOMBSTONE_KEYS`.
backup/export asymmetry: `snapshotData()` still captures normalized deletions, but `restoreBackup()` intentionally still does not restore them; changing that would expand the restore product contract beyond D-071. `exportData()` still omits deletions while `importData()` clears tombstones for imported records; adding export tombstone support would also expand the product contract, so it remains unchanged and should be a Claude/owner follow-up if desired.
mutation-check: `tests/tombstone-namespace.spec.js` includes a mutant that collapses namespaces back to a flat map and confirms the collateral-damage signature returns: recipe id `5` deletion also removes pantry/customHacks/customIngredients/cookedMeals/userIngredients id `5`.
blockers: none
deviations: production-smoke specs with flat-shape assertions were updated under TASK-057 §G even though they were not listed in the initial `files:` list; they were not run because they target the deployed site and cannot pass until this branch is deployed. Pre-existing dirty `planning/CODEX_READY.md` and `planning/DIGEST.md` were not edited or staged.
→ status set to `review` in TASKS.md

## D-070 — landed (branch: wave-flavor-library)
changed:
  - app.js (Flavor Library model, CRUD, persistence registration, starter prompt, and UI render
    flow)
  - index.html (Flavor Library tab, controls, list mount, and edit modal)
  - style.css (Flavor Library tab/list/modal styling)
  - docs/ARCHITECTURE.md; docs/DATA_MODEL.md; docs/DECISIONS.md; docs/FEATURES.md;
    planning/ROADMAP.md (Flavor Library and D-071 records)
  - tests/flavor-library.spec.js; tests/kitchen-truth.spec.js (Flavor Library coverage and suite
    inventory)
tests: pre-merge local verification passed: `tests/flavor-library.spec.js` 47/47,
  `npm run test:local` 382/382, `npm test` 382/382, suite-classification 6/6,
  `tools/Verify-Decisions.ps1` passed
blockers: first push-triggered CI run `32983219373` failed as recorded: local suite 381 passed,
  one timeout in `tests/inventory-quantity-truth.spec.js` at `waitForRestored()`;
  `workflow_dispatch` skipped because the push-triggered run did not succeed
deviations: no TASKS.md status change; D-071 remains open; Ready Food → "Try with" and Meal Lego
  remain deferred; `wave1-portion-truth` remains untouched at `88b5598`
→ merged `--no-ff` to `main` at `b219e20` and pushed to `origin/main`

## TASK-040 — approved, held for /merge (branch: task-040)
changed:
  - tests/buttons-functional.spec.js (the "Clear All empties the list" test now clicks
    `.confirm-ok-btn` on the custom `showConfirmDialog` overlay instead of listening for a native
    browser `dialog` event that no longer fires since TASK-036, 2 loc)
tests: `npx playwright test tests/buttons-functional.spec.js -g "Clear All empties"` (1 passed,
  previously failing); full suite `npx playwright test --reporter=list --workers=1
  --timeout=60000 --global-timeout=300000` (21/21 passed)
blockers: none
deviations: none — discovered while investigating TASK-037's auto-merge gate failure; the
  regression was already flagged as a known gap in TASK-035's review nits
→ status set to `approved` in TASKS.md (held for human /merge, though test-fixture-only)

## TASK-039 — approved, held for /merge (branch: task-039)
changed:
  - app.js (`openPrepMode()` now passes `recipe.name`, `ing.name`, `qty`, `ing.unit`, and `step`
    through the existing `escapeHtml()` before interpolating into the `.innerHTML` template, 5 loc)
tests: `node --check app.js` (pass); `npx playwright test tests/smoke.spec.js
  tests/button-smoke.spec.js --reporter=list --workers=1 --timeout=60000` (2 passed, 467 buttons
  discovered, 200 clicked, 0 broken); deterministic payload check (`<img src=x onerror=alert(1)>`
  escapes to `&lt;img src=x onerror=alert(1)&gt;`, no raw `<img` survives)
blockers: none
deviations: none — a confirmed security-guardian finding from TASK-027's own review (see
  `REVIEW.md`) that was never actually acted on because TASK-028 never completed a real review;
  the vulnerability has been live on `main` since TASK-027/028 merged
→ status set to `approved` in TASKS.md (security fix, red-zone, held for human /merge per D-032)

## TASK-036 — done (branch: task-036)
changed:
  - app.js (`restoreBackup()`, `clearLocalStorage()`, `deleteRecipe()`, `clearDay()`, `clearWeeklyPlan()`, `clearGroceryList()`, `deleteIngredient()`, `deleteHack()`, `loadWeekTemplate()`, and `deleteUserIngredient()` now use `showConfirmDialog()` callbacks instead of native `confirm()` guards, 64 loc net)
tests: `node --check app.js` (pass); `rg -n "confirm\\(" app.js` (zero matches); `npx playwright test tests/smoke.spec.js tests/button-smoke.spec.js --reporter=list --workers=1 --timeout=60000` (2 passed; 467 buttons discovered, 200 clicked, 0 broken); `npm test` (21 passed)
blockers: none
deviations: none
→ status set to `review` in TASKS.md

## TASK-028 — done (branch: task-027)
changed:
  - app.js (`AppState.prepModeSession` now persists the active Prep Mode checklist through localStorage and Firestore; `openPrepMode()`, `togglePrepCheck()`, `closePrepMode()`, and startup restore paths maintain it, 49 loc)
tests: `node --check app.js` (pass); `npx playwright test tests/smoke.spec.js tests/button-smoke.spec.js` (2 passed; 467 buttons discovered, 200 clicked, 0 broken); `npm test` (21 passed)
blockers: none
deviations: no new localStorage key was added, but a new saved field inside `mealPrepAppData` / Firestore payload should be documented in `docs/DATA_MODEL.md` during Claude review; live close/reopen Prep Mode behavior remains human verification
→ status set to `review` in TASKS.md

## TASK-027 — done (branch: task-027)
changed:
  - app.js (`startVoiceInput()` appends each final bulk-add voice result as a trimmed line with a trailing newline, preserving manual textarea edits, 4 loc)
tests: `node --check app.js` (pass); `npx playwright test tests/smoke.spec.js tests/button-smoke.spec.js` (2 passed; 467 buttons discovered, 200 clicked, 0 broken); `npm test` (21 passed)
blockers: none
deviations: voice recognition behavior was verified by code trace and regression tests; live microphone/browser dictation remains human verification
→ status set to `review` in TASKS.md

## TASK-026 — done (branch: task-026)
changed:
  - index.html (`#pantry-clear-expired` button added near pantry Select/search controls, hidden by default, 1 loc)
  - app.js (`getExpiredPantryItems()` derives expired pantry rows, `renderPantryClearExpiredButton()` toggles visibility, `clearExpiredPantryItems()` confirms and writes explicit deletion tombstones before one `saveData()`, 46 loc)
tests: `node --check app.js` (pass); `npx playwright test tests/smoke.spec.js tests/button-smoke.spec.js --reporter=list` (2 passed, 467 buttons discovered, 200 clicked, 0 broken); `npm test -- --reporter=list` (21 passed)
blockers: none
deviations: bulk-delete 6+ expired items and real-device rendering remain human-verifiable; code trace confirms explicit tombstones are written before the single `saveData()` call
→ status set to `review` in TASKS.md

## TASK-034 — approved, held for /merge (branch: task-034)
changed:
  - tools/Run-Codex-Build.ps1 (new `Get-TaskBlockText`/`Get-TaskDeclaredFiles` helpers; after the
    existing deny-list guard, computes changed files not declared by any tracked task and not a
    standard evidence file; writes a task-ID-tagged note to gitignored `.scope-note.txt` on
    mismatch, soft — never blocks the build)
  - tools/Run-Claude-Review.ps1 (reads `.scope-note.txt`, uses it only if it names the task
    currently under review, always deletes it after reading; folds it into the Claude reviewer
    prompt as an explicit item to address in REVIEW.md)
  - .gitignore (added `.scope-note.txt`, same transient-handoff-file convention as
    `.last-phase-result.txt`)
tests: `[System.Management.Automation.Language.Parser]::ParseFile` on both changed files (pass);
  fixture harness against the file/scope-parsing helpers, extracted via brace-matching (8/8
  assertions pass); second fixture harness against the note read/match/consume logic (6/6
  assertions pass)
blockers: none
deviations: no live end-to-end run (would require a real build that genuinely touches an
  undeclared file) — disclosed as unverified-live in TEST_REPORT.md rather than claimed
→ status set to `approved` in TASKS.md

## TASK-033 — approved, held for /merge (branch: task-033)
changed:
  - tools/Generate-Digest.ps1 (builds the digest incrementally, stops before a safe char threshold,
    appends a "+N more" note instead of truncating the raw string)
  - tools/Dispatch-Commands.ps1 (stale-lock check verifies the recorded PID is actually still
    running; lowered the still-running staleness wait from 2 hours to 45 min; sends a Telegram
    notice via the existing OUTBOX relay when it clears a stale lock; /status now reports lock age)
tests: `[System.Management.Automation.Language.Parser]::ParseFile` on both files (pass); digest fix
  run against this app's own real planning/PROPOSALS.md (530 chars, unaffected at this size);
  stale-lock/status logic confirmed byte-identical to ChronaSense's already fixture-tested version
blockers: none
deviations: ported from the sibling ChronaSense app (its TASK-002), which hit both bugs live first
  in the same session as this app's own TASK-032 port in the opposite direction
→ status set to `approved` in TASKS.md (red-zone automation surface, held for human /merge)

## TASK-032 — approved, held for /merge (branch: task-032)
changed:
  - tools/Run-Codex-Build.ps1 (before auto-chaining a status:-review build into review, requires the
    build touched CHANGELOG.md or TEST_REPORT.md; blocks as a no-op with a clear note otherwise, 23 loc)
  - tools/Dispatch-Commands.ps1 (factored build/review classification into a shared
    Resolve-ReviewOutcome; added crashed-review-retry and no-op-retry cases; fixed a HELD-vs-APPROVED
    false-positive; added a pending-review-resume step to Invoke-Autopilot so plain /go resumes a
    stuck review; RETRYING vs NEEDS YOU summary wording, 95 loc net)
tests: `[System.Management.Automation.Language.Parser]::ParseFile` on both files (pass, no syntax
  errors); isolated fixture harness against Resolve-ReviewOutcome (7 cases / 16 assertions, all pass);
  5-case check of the no-op $hasEvidence guard logic (all pass, including the exact TASK-025 repro)
blockers: none
deviations: full live end-to-end verification (a real crashed review, a real no-op retry) not
  attempted -- not safely reproducible without spawning real codex/claude CLI processes against a
  live branch; flagged for human verification on the next real occurrence
→ status set to `approved` in TASKS.md (red-zone automation surface, held per D-032/Hard Rule 10)

## TASK-025 — done (re-applied on main; original branch task-025 not merged)
changed:
  - app.js (`parseRecipeText()` stops instruction capture at standalone Nutrition/Notes headers and returns parsed `nutritionPerServing` from pipe-delimited or newline nutrition blocks, 41 loc including the security fixes below)
re-apply: Codex built this on branch `task-025` (`03b6b7c`); Claude review (`e3c227e`) found 2 CONFIRMED security-guardian findings (no explicit key whitelist before the nutrient-key dispatch; unclamped numeric values) and required specific fixes. The rework-retry commit (`a24cdbc`) flipped `TASKS.md` status to `review` without applying either fix (`app.js` was byte-identical to the pre-review version), and the automated `claude -p` re-review then crashed (exit 1) before catching that — same crashed-auto-review class as TASK-007/TASK-014. Claude applied both must-fix patches directly (`RECOGNIZED` key whitelist with early return; `Math.min(Math.max(value, 0), 99999)` clamp), committed them to `task-025` (`663478b`, pushed for the record), then re-applied the isolated `app.js` hunk onto current main via `git apply --3way` (clean; branch NOT merged — it was ~30+ commits stale behind main).
tests: `node --check` (pass); deterministic `parseRecipeText`/`parseNutritionLines` harness (9 cases: original 4 from the first build plus 5 new — clamps a 99999999 value to 99999, drops `__proto__`/`constructor` keys with no own-property or global `Object.prototype` pollution, still parses a recognized key listed after unrecognized ones, Notes-header stop without nutrition scan; all pass); Playwright `smoke` + `button-smoke` (2 passed; 467 buttons discovered, 200 clicked, 0 broken) — run once on the fixed `task-025` branch and again after the `git apply --3way` onto main.
blockers: none — the prior `blocked` state was Codex's no-op retry plus a crashed auto-review, now resolved.
→ status set to `done` in TASKS.md (reviewed + approved this cycle).

## TASK-014 — done (branch: task-014)
changed:
  - tools/Dispatch-Commands.ps1 (`Get-UntriagedCaptureCount` counts fresh inbox captures; `Invoke-Autopilot` plans when either unconverted BUILD_QUEUE work or untriaged captures exist; idle triage-only runs reply with the next approval action, 19 loc)
tests: PowerShell parser check for `tools/Dispatch-Commands.ps1` (pass); isolated `/go -DryRun` fixture with one `captures/inbox` `status: new` file and no build-ready tasks (reported `TRIAGED 1 new idea(s) into proposals`); repo inbox count check found 11 untriaged captures; `git diff --check -- tools/Dispatch-Commands.ps1` (pass with Git LF-to-CRLF warning only); `npm test` timed out after 124s without reporter output
blockers: none
deviations: full Playwright suite completion remains unverified because `npm test` timed out under the tool limit
→ status set to `review` in TASKS.md

## TASK-013 — done (branch: task-013)
changed:
  - app.js (`importData()` stamps every imported-id survivor across recipes, pantry, custom ingredients, hacks, user ingredients, cooked meals, and grocery list with one import-time `updatedAt` before `saveData()`, 11 loc)
tests: `node --check app.js` (pass); temporary Playwright TASK-013 import spec (1 passed; not committed); `npx playwright test tests/smoke.spec.js tests/button-smoke.spec.js --reporter=list --workers=1 --timeout=60000` (2 passed, 466 buttons, 0 broken)
blockers: none
deviations: `npm test -- --reporter=list --workers=1` timed out after 304s without reporter output; live Firebase/emulator reload-after-2-min import verification remains human/emulator verification
→ status set to `review` in TASKS.md

## TASK-012 — done (branch: task-012)
changed:
  - app.js (`reportError()` comment now says the Sentry SDK bundle is loaded and initialized with the DSN in `index.html`, 2 loc)
tests: `node --check app.js` (pass); `rg -n "Loader Script" app.js` (no matches); `npx playwright test tests/smoke.spec.js tests/button-smoke.spec.js --reporter=list --workers=1 --timeout=60000` (2 passed, 466 buttons, 0 broken)
blockers: none
deviations: `npm test -- --reporter=list --workers=1` timed out after 304s without reporter output
→ status set to `review` in TASKS.md

## TASK-011 — done (branch: task-011)
changed:
  - app.js (`renderPantry()` adds transient select mode rows with checkboxes, `renderPantryBulkActions()` shows selected-count/move/delete/cancel controls, bulk move reuses the pantry storage mutation path, and bulk delete explicitly writes tombstones before `saveData()`, 121 loc)
  - index.html (`#pantry-select-toggle` and `#pantry-bulk-actions` added near the pantry controls, 2 loc)
  - style.css (`.pi-select-checkbox`, selected row state, and `.pantry-bulk-actions` styling, 35 loc)
tests: `node --check app.js` (pass); temporary Playwright TASK-011 behavior spec (1 passed; not committed); `npx playwright test tests/smoke.spec.js tests/button-smoke.spec.js --reporter=list --workers=1 --timeout=60000` (2 passed, 465 buttons, 0 broken); `npx playwright test tests/mobile-layout.spec.js --reporter=list --workers=1 --timeout=60000` (1 passed)
blockers: none
deviations: `npm test -- --reporter=list --workers=1` timed out after 304s without reporter output; real-device touch feel remains human verification
→ status set to `review` in TASKS.md

## TASK-010 — done (branch: task-010)
changed:
  - app.js (`renderRecipes()` keeps the detail scaler + `.recipe-ingredients` visible by default, moves recipe instructions into `.recipe-instructions hidden`, keeps `toggleRecipeDetails()` as the instructions toggle with `aria-expanded`, and updates `openRecipeFromHome()` so it no longer rewrites the instructions toggle, 32 loc)
  - style.css (`.recipe-instructions.hidden` shares the existing hidden detail rule and the recipe toggle comment now describes instructions-only collapse, 5 loc)
tests: `node --check app.js` (pass); `git diff --check -- app.js style.css` (pass); temporary Playwright TASK-010 behavior spec (1 passed; not committed); `npx playwright test tests/smoke.spec.js tests/button-smoke.spec.js --reporter=list --workers=1 --timeout=60000` (2 passed, 465 buttons, 0 broken)
blockers: none
deviations: `npm test -- --reporter=list --workers=1` timed out after 304s without reporter output; real-device recipe-card visual polish remains human verification
→ status set to `review` in TASKS.md

## TASK-009 — done (branch: task-009)
changed:
  - style.css (`.recipe-card-header`, `.recipe-title`, and `.recipe-category` use the existing smaller spacing/type tokens for a tighter recipe card header, 4 loc)
tests: `git diff --check` (pass); `npx playwright test tests/mobile-layout.spec.js --reporter=list --workers=1 --timeout=60000` (1 passed)
blockers: none
deviations: `npm test -- --reporter=list --workers=1` timed out after 604s without a pass/fail result; real-device visual polish remains human verification
→ status set to `review` in TASKS.md

## TASK-007 — done (re-applied on main; original branch task-007 not merged)
changed:
  - app.js (`markRecipeCooked()` opens a portion-multiplier prompt before the missing-check; `deductIngredientsForRecipe()`, `checkMissingIngredients()`, `_doMarkCooked()` take an optional `multiplier = 1` and scale deduction / missing-check / cookHistory servings, plus a `(×N)` toast suffix, 53 loc)
re-apply: Codex built this on branch `task-007` (`d8acde3`), but the auto-review crashed (`claude -p` exit 1) and the branch went ~12 commits stale after D-028/029/030. Re-applied the isolated app.js hunks onto current main via `git apply --3way` (clean); the stale branch was NOT merged.
tests: `node --check` (pass); Playwright `smoke` + `button-smoke` (2 passed; 460 buttons, 0 broken); 8/8 acceptance criteria code-traced (see TEST_REPORT / REVIEW).
blockers: none — the prior `blocked` state was the crashed auto-review, now resolved.
→ status set to `done` in TASKS.md (reviewed + approved this cycle).

## TASK-008 — done (branch: task-008)
changed:
  - index.html (`#bulk-add-modal` hint and `#bulk-add-textarea` placeholder document inline `exp:YYYY-MM-DD`, 2 loc)
  - app.js (`confirmBulkAdd()` strips exact inline expiry tokens, warns on invalid matching dates, and applies `perLineExpiry || bulkExpiry`, 17 loc)
tests: deterministic parser check (5 cases, all pass); `npx playwright test tests/mobile-layout.spec.js --reporter=list --workers=1 --timeout=30000` (1 passed); `npx playwright test tests/smoke.spec.js --reporter=list --workers=1 --timeout=30000` (1 passed); `npx playwright test tests/button-smoke.spec.js --reporter=list --workers=1 --timeout=240000` (1 passed)
blockers: none for TASK-008
deviations: `npm test` and full-suite Playwright runs timed out under tool limits; split runs show unrelated `tests/recipe-actions.spec.js` fixture failures where recipe-card controls are hidden, and `tests/buttons-functional.spec.js` timed out without reporter output
→ status set to `review` in TASKS.md

## TASK-006 — done (branch: task-006)
changed:
  - index.html (`#bulk-add-modal` adds the default storage selector above `.bulk-voice-row`, 9 loc)
  - app.js (`openBulkAddModal()` resets `#bulk-add-default-storage`; `confirmBulkAdd()` applies the non-empty selector as pantry `storage`, 5 loc)
tests: `npx playwright test tests/mobile-layout.spec.js --reporter=list --workers=1 --timeout=60000` (1 passed); `npx playwright test --reporter=list --workers=1 --timeout=60000 --global-timeout=300000` (button-smoke passed, then `buttons-functional.spec.js` hit unrelated fixture failures); `npm test -- --reporter=list` timed out after 244s without reporter output
blockers: none for TASK-006
deviations: full suite did not complete because `buttons-functional.spec.js` opens against fixture state where `#kitchen-setup-modal` intercepts nav clicks and `#add-recipe-btn` is hidden; focused selector behavior was verified by code trace because direct `chromium.launch` hit `spawn EPERM` and a temporary-spec command was sandbox-blocked
→ status set to `review` in TASKS.md

## TASK-004 — done (branch: task-001)
changed:
  - tests/mobile-layout.spec.js (seeds `pantryOnboardingDone`, closes open modals after load, and routes `nutrition` through the More menu, 6 loc)
tests: `npx playwright test tests/mobile-layout.spec.js --reporter=list` reaches overflow assertion and reports real `planner` overflow; `npm test -- --reporter=list` timed out
blockers: none for TASK-004
deviations: `mobile-layout.spec.js` now surfaces a real app overflow on `planner`; app fix is outside this task's test-fixture-only scope
→ status set to `review` in TASKS.md

## TASK-003 — done (branch: task-001)
changed:
  - index.html (`#custom-item-modal`, `#user-ingredient-modal`, `#bulk-add-modal`, and `#paste-recipe-modal` now use modal size classes, 4 loc)
tests: targeted local Playwright modal check (desktop widths, mobile stacking, and `#prep-mode-modal` unchanged, pass); `npx playwright test tests/mobile-layout.spec.js --reporter=list` blocked by TASK-004 fixture; `npm test -- --reporter=list` timed out
blockers: none for TASK-003
deviations: branch remained `task-001` because the workspace already had unrelated uncommitted work; no branch switch attempted
→ status set to `review` in TASKS.md

## TASK-002 — done (branch: task-001)
changed:
  - index.html (`#username-modal` uses `modal-content--sm`; button row uses `.modal-footer`, 2 loc)
tests: targeted local Playwright modal check (desktop/mobile computed layout and handlers, pass); `npx playwright test tests/mobile-layout.spec.js --reporter=list` blocked by TASK-004 fixture; `npm test -- --reporter=list` timed out
blockers: none for TASK-002
deviations: branch remained `task-001` because the workspace already had unrelated uncommitted work; no branch switch attempted
→ status set to `review` in TASKS.md

## TASK-075 — ready for review (branch: task-075)
changed:
  - shared/readyFoodContract.js (8 loc): shared source enum and default freshness
  - app.js, index.html (20 loc): app modal reads source and defaults from the shared contract
  - workers/conversational-bridge/src/operations/readyFood.js, src/mcp.js (19 loc): optional source validation/persistence and nullable read output
  - docs/ARCHITECTURE.md, docs/DATA_MODEL.md, docs/DECISIONS.md, workers/conversational-bridge/README.md (27 loc): document the shared contract and conversational limits
  - workers/conversational-bridge/test/*, tests/ready-food-contract.spec.js (114 loc): source, freshness, schema, revision/race, and app coverage
tests: `npm run test:bridge` (210 passed); `npm test` (725 passed); changed-JS `node --check`; Wrangler dry-run; `npm audit --omit=dev` (0 vulnerabilities); Verify-Decisions (110 pointers); delta secret scan; `git diff --check`. Docs-consistency reports 51 items, identical to the origin/main baseline.
blockers: none
deviations: no deployment or production access, as required for this task handoff
→ status set to `review` in TASKS.md

## TASK-075 — fix-first (branch: task-075; base: 259fcdc)
changed:
  - workers/conversational-bridge/src/operations/readyFood.js (record path now requires positive integer servings; consume path flooring unchanged)
  - workers/conversational-bridge/src/mcp.js (record_ready_food schema advertises integer servings, 1–99)
  - workers/conversational-bridge/test/operations.node.js, test/mcp-write.node.js, test/mcp.node.js (fractional rejection, zero mutation, schema and integer regressions)
tests: focused Worker tests (50 passed); full bridge suite (211 passed); Wrangler dry-run unavailable (Wrangler not installed/cached in this Builder environment); changed-JS `node --check`; `git diff --check`.
blockers: none
deviations: no deployment; fractional input is rejected before Firestore access by the MCP schema and by server-side domain validation; consume_ready_food semantics remain unchanged
→ status remains `review` in TASKS.md

<!-- Entries go here, newest first. -->

## TASK-077 — ready for review (branch: task-077)
changed:
  - workers/conversational-bridge/src/operations/inventory.js (server-owned `addStock` delta, reused `convertQuantity`, safe arithmetic, existing-row and canonical metadata guards)
  - workers/conversational-bridge/src/mcp.js (strict `add_stock` schema, `mealprep:write`, nine-tool surface, one update-time-guarded pantry write)
  - workers/conversational-bridge/test/operations-add-stock.node.js, test/mcp-add-stock.node.js (delta, conversion, freshness, staples, zero mutation, scope, stale revision and cross-operation races)
  - workers/conversational-bridge/test/mcp.node.js, test/mcp-consume-stock.node.js, test/mcp-set-quantity.node.js, test/mcp-stock-state.node.js, test/mcp-consume.node.js (nine-tool and existing-operation regressions)
  - workers/conversational-bridge/README.md (add_stock contract, metadata/freshness boundaries and no-deploy state)
  - TASKS.md (TASK-077 acceptance/evidence; status set to review)
tests: `npm run test:bridge` (250 passed); focused add-stock operation/MCP tests (14 passed); existing MCP stock/surface regressions (63 passed); `npm test` (725 passed); changed-JS syntax checks; `git diff --check`; Wrangler 4.148.0 `versions upload --dry-run`; `npm audit --omit=dev` (0 vulnerabilities); Verify-Decisions (110/110); delta secret scan (0 findings). Docs-consistency reports 55 potential drift items, identical on unchanged main and this candidate.
blockers: none
deviations: app freshness uses browser-local calendar time while the stateless Worker has no caller timezone; add_stock fails closed for the UTC/local boundary window instead of guessing. No deployment, production read, or production write.
→ status set to `review` in TASKS.md

## TASK-078 — ready for review (branch: task-078-reliability-recovery-v1)
changed:
  - app.js (206 added / 142 removed): snapshotData/createBackup/restoreBackup completeness and failure gates; validateSnapshotData/prepareSnapshotChange/commitSnapshotChange stage and persist imports without partial rejection; existing merge helpers accept detached targets; saveToFirestore conflict filtering follows updatedAt LWW; grocery List/Prices/Print/correction-dialog escaping and safe grouping.
  - tests/reliability-recovery-v1.spec.js (40 synthetic cases: import rejection, grocery text/ids, legacy exports, complete backups, failed saves, reload/cloud/realtime deletion semantics).
  - docs/FEATURES.md, docs/DATA_MODEL.md, docs/DECISIONS.md (scoped behavior/compatibility notes and D-083).
  - audit-evidence/2026-11-06 (27 original artifacts preserved with hashes and byte-preserving attributes); audit-evidence/recovery-v1 (before/after reports, exact application patch, final gate evidence and limitations).
  - TASKS.md (owner-assigned plan and status review); REVIEW.md (independent reviewer PASS).
tests: 40 new regressions pass (original baseline: 7 passed / 33 failed); focused recovery/tombstone/consumption/ledger suites 98 passed; complete npm test local project 776 passed; recipe-import Worker 9 passed; bridge 254 passed; syntax/diff checks; 112 decision pointers; audit hashes 27/27 unchanged.
blockers: none within Phase 1. Generic docs scan still reports 55 historical warnings (baseline=55, candidate=55, new=0). Production rollout is not authorized.
deviations: independent review extended the same grocery import security boundary to Print, Prices and Not anymore? handlers, plus malformed nested data. No unrelated feature work or Phase 2. Existing broader import XSS and stale-cloud overwriting offline-restored history/session remain disclosed limitations.
self-review: Code Health PASS; bounded repair is ready for owner review. Actual-device and live-cloud checks were not performed.
→ status set to `review` in TASKS.md; no merge, push, deployment, production writes or migrations.


## TASK-078 — Phase 1 release hardening (branch: task-078-reliability-recovery-v1)
changed:
  - app.js (100 insertions, 84 deletions): inert imported recipe/Storage Guide/Cooking Hacks
    output and related handlers; escJAttr; safe nested ingredient form and CSV preview; guarded
    same-account online restore via canRestoreBackup and honest local-only cloud-failure result.
  - tests/release-hardening.spec.js (37 synthetic cases); reliability-recovery-v1.spec.js
    (three cloud-ready setup additions, all existing assertions retained).
  - docs/FEATURES.md, DATA_MODEL.md, ARCHITECTURE.md, DECISIONS.md D-084: bounded Restore
    restriction and output escaping; no new persistence schema, export version or infrastructure.
  - audit-evidence/release-hardening/: preserved artifact hashes, red/green/full results, patch,
    independent-review handoff, PR description, deployment/rollback checklist and final report.
tests: 37 new cases: 2 pass/35 fail on preserved 6f03531, then 37/37 pass. Focused 135/135;
  complete npm local 813/813 (zero skips/flaky); Worker 9/9; conversational bridge 254/254.
blockers: none for bounded owner review. Production merge/deploy/writes remain unauthorized.
deviations: Offline/guest Restore is deliberately refused until online signed-in cloud readiness;
  failed cloud confirmation retains the backup for retry before sign-out/reload. Documentation
  consistency retains the exact 55 baseline warnings (zero new); 115 decision pointers pass.
  Earlier audit/recovery evidence remains byte-identical (47 files, including original 27 artifacts).
→ status set to `review` in TASKS.md; Phase 2 unstarted. See the final independent REVIEW.md entry.


## TASK-079 — Home Favorites and Air Fryer (branch: task-079-home-favorites-air-fryer)
changed:
  - app.js (+30 loc): renderHomeFavorites derives all strict favorites; existing details,
    toggleFavorite and addPlannedBatch actions; Home/recipe-render refresh; air-fryer vocabulary
    and explicit primary method filter. No oven inference or new persisted state.
  - style.css (+22 loc): scoped responsive Home favorite cards using existing tokens/styles.
  - tests/home-favorites-air-fryer.spec.js (21 new cases); existing paste-import equipment test
    now expects air-fryer while retaining the exact rejection of unknown Sous vide equipment.
  - docs/FEATURES.md, DATA_MODEL.md, DECISIONS.md D-085 and feature-evidence/task-079/: scoped
    behavior, compatibility, red/green/full results, four reviewed desktop/mobile screenshots.
tests: focused 109/109; affected paste 12/12; complete npm local 834/834, zero skips/flaky.
  Before new features: 20 failed / 1 existing empty-library compatibility pass across 21 cases.
blockers: none for owner review; no merge/deploy authorization. Real-device checks remain human.
deviations: Initial full run 833/834 exposed the obsolete Air-Fryer-is-unknown test expectation;
  updated only that expectation/comment, then reran affected and complete gates. Initial evidence
  retained. Inventory/shopping/sync/MCP implementations and historical evidence remain untouched.
→ status set to `review` in TASKS.md; independent verdict in REVIEW.md.

## TASK-080 — implementation blocked at verification (branch: task-080-ffs-truthful-availability)
changed:
  - app.js (+54 / −19) · `ingredientNamesMatch()` uses normalized whole words and direct
    `INGREDIENT_DB` aliases. `pantryLotAvailable()` checks stock level, quantity and freshness.
    `pantryMatchesForShop()` uses both. `groceryItemChecked()` still honors `userSet`.
  - tests/ffs-truthful-availability.spec.js (6 synthetic cases) · name and lot rules, Shop,
    use-soon boundaries, Cook tiers, expired visibility and render-state equality.
  - docs/ARCHITECTURE.md and docs/FEATURES.md · D-086 read paths and visible behavior.
Home and Cook availability audit:
  - `getCookableRecipes()` uses both helpers. `renderDashboard()` and `renderCookSuggestions()`
    use its tiers. Home's low-staple buy rows use `isStaple()` and `stockLevel === 'low'`.
  - `getExpirySuggestions()` uses both helpers and requires 0–3 days left via `pantryDaysLeft()`.
    Home Attention's recipe suggestions use that scan.
  - `getCookSuggestions()` uses the shared tiers and expiry suggestions, with effort and
    cook-history ranking. Its recipe-library fallback supplies ideas when the tiers are empty.
  - `getWhatShouldWeEatSuggestions()` uses `getReadyFoodSuggestions()` for cooked batches and
    `eatCookCandidates()` for recipes. The latter uses the shared tiers and expiry suggestions.
    It shows "Have everything" only for pantry-informed recipes in the zero-missing tier.
  - `getReadyFoodSuggestions()` checks cooked batch names, tracked portions and cooked shelf
    life. `getCompatibleFlavorsForCookedMeal()` compares cooked protein IDs to library pairings.
  - `collectAttentionItems()` uses `attentionDaysLeft()`, `isKeptToday()`, and low staple levels.
    Its notification helpers consume those buckets. `getFreshnessAlerts()` counts dates via
    `pantryDaysLeft()` and `cookedShelfLife()`. Past-date lots remain visible in Attention and Fridge.
  - `renderMealPrepFlowCard()` uses `groceryItemChecked()` for Shop and
    `getReadyFoodSuggestions()` for Fridge.
tests: focused 6 passed, 0 failed. Full local 839 passed, 1 failed. Ledger 13 passed, 0 failed.
blockers: the legacy loose-stock assertion in tests/meal-prep-first.spec.js requires Rice to
  count for Rice Vinegar. The task's file list excludes that spec.
deviations: status set to `blocked` in TASKS.md because the full local suite must pass for review.

## TASK-080 — Claude review rework (branch: task-080-ffs-truthful-availability)
changed:
  - `app.js` · `ingredientMatchWords()` strips prep clauses, leading descriptors, and trailing
    units before availability matching. D-086 may show fewer items as available when the pantry
    contains only a different ingredient with a similar name.
  - `tests/ffs-truthful-availability.spec.js` · added the review's positive and negative pairs,
    plus cases for a parenthetical comma, plural leaves, and a standalone unit word.
  - `tests/meal-prep-first.spec.js` · only `buy_vin` matches Rice Vinegar. Correcting that record
    preserves `buy_rice` and clears the Rice Vinegar stock claim.
tests: focused 25/25, full local 840/840, ledger contract 13/13. Syntax and diff checks passed.
blockers: none.
deviations: the remote branch was already checked out in another worktree. The rework used a
  local task branch from `6af568c` targeting the same remote branch.
→ status set to `review` in TASKS.md

## TASK-081 — done (branch: task-081-ffs-stock-health)
changed:
  - `app.js` (+188) · `stockFoodClass()` and `stockHealthReport()` derive food classes and
    independent findings. `renderStockHealth()` and `copyStockHealthReport()` expose the report.
  - `index.html` (+11) and `style.css` (+64) · collapsed `#stock-health` panel in Fridge.
  - `tests/ffs-stock-health.spec.js` · five synthetic cases for classification, report signals,
    consistency findings and read-only copy at two widths.
  - `docs/FEATURES.md` and `docs/ARCHITECTURE.md` · D-087 behavior and stable anchors.
  - `feature-evidence/task-081/` · opened panel at 1280px and 390px.
tests: focused 5/5, full local 845/845, ledger contract 13/13. Syntax and diff checks passed.
blockers: none.
deviations: none.
→ status set to `review` in TASKS.md

## TASK-082 — implemented (branch: task-082-ffs-no-plan-grocery)
changed:
  - `app.js` · `NO_PLAN_TEMPLATE`, `noPlanRole()`, `noPlanGaps()`, and `ingredientVersatility()`
    derive shopping options from available stock, unchecked rows, and recipe usage.
  - `index.html` and `style.css` · collapsed `#no-plan-grocery` card in Shop List.
    Each option adds one row through `buyMissingIngredient()`.
  - `tests/ffs-no-plan-grocery.spec.js` · seven synthetic cases for stock, rule ordering,
    versatility, one-tap add, plan-generated rows, and responsive rendering.
  - `docs/FEATURES.md` and `docs/ARCHITECTURE.md` · feature and data-flow notes.
  - `feature-evidence/task-082/` · expanded Shop card at 390px and 1280px.
tests: focused 7/7, full local 852/852, ledger contract 13/13. Syntax and diff checks passed.
blockers: none.
deviations: none.
→ status set to `review` in TASKS.md

## TASK-086 — implemented (branch: task-086-ffs-estimated-dates)
changed:
  - `app.js` · `pantryLotAvailable()` filters on valid past printed dates after applying the
    existing stock-level, staple, and quantity rules. Lots past an estimated date count as available.
  - `tests/ffs-truthful-availability.spec.js` · synthetic frozen chicken, canned tuna, spinach
    warnings and full-state equality, plus added printed-date cases.
  - `tests/ffs-no-plan-grocery.spec.js` · frozen chicken counts toward the Shop protein target
    and is omitted from Fill the gaps suggestions.
  - `docs/ARCHITECTURE.md` · availability and estimated freshness rules.
legacy expectation changes: none. The added February 31 case covers calendar validation because
  JavaScript otherwise normalizes that impossible printed date to a day in March.
tests: focused 22/22, full local 856/856 from both entry points, ledger contract 13/13.
blockers: none.
deviations: used the existing clean `qa080` checkout of the task branch.
→ status set to `review` in TASKS.md

## TASK-087 — implemented (branch: task-087-ffs-cook-now-matching)
changed:
  - `app.js` · `ingredientLineRole()` and `ingredientAlternatives()` classify recipe lines
    and resolve alternatives. `ingredientNamesMatch()` handles identity modifiers and generic
    rice descriptions. `ingredientSwapMatch()` identifies same-head variety swaps.
  - `app.js` · `getCookableRecipes()` reports required gaps, optional gaps, and swaps.
    The Home Cook this pane in `renderDashboard()` shows ready, swap, and buy tiers.
  - `tests/ffs-cook-now-matching.spec.js` · seven synthetic Playwright cases.
  - `docs/ARCHITECTURE.md` · updated the Cook Now matching and availability description.
  - `feature-evidence/task-087/` · Home Cook this pane at 1280px and 390px.
tests: seven expected failures on base, then seven passes. Both full local entry points
  passed 863 tests. Ledger contract passed 13 tests. Syntax and diff checks passed.
blockers: none.
deviations: none.
→ status set to `review` in TASKS.md

## TASK-087 — rework complete (branch: task-087-ffs-cook-now-matching)
changed:
  - `app.js` · `ingredientAlternatives()` strips trailing quantity notes before parsing
    choices. `ingredientSwapMatch()` excludes spices, condiments, and identity-changing
    varieties. Canola and olive oil are the explicit exception to the condiment rule.
  - `app.js` and `style.css` · `renderCookSuggestions()` shows a Swap badge, the eat picker
    names the swap ingredient, and `.dash-cook-note` handles wrapping on Home.
  - `docs/ARCHITECTURE.md` · updated the matching and tier descriptions.
  - `tests/ffs-cook-now-matching.spec.js` · expanded the synthetic matching matrix and
    covered quantity notes, Recipes tab badges, and the eat picker reasons.
  - `tests/release-hardening.spec.js` · the Cook Now mock now supplies `tier: 'ready'`
    so the existing literal search assertion exercises the tier-aware renderer.
  - `feature-evidence/task-087/` · recaptured the 1280px and 390px Home pane. Both PNGs
    matched the tracked screenshots byte for byte.
tests: 8 expected failures on `18642b7`, then 12/12 focused, 868/868 full local, and
  13/13 ledger contract. Syntax and diff checks passed.
blockers: none.
deviations: focused tests used a temporary alternate port while the default port was occupied.

## TASK-088 — implemented (branch: task-088-ffs-expiry-deletion-safety)
changed:
  - `app.js` and `style.css` · `pantryDateSignal()` and `cookedDateSignal()` feed Expired,
    Check and Use soon. Cook recommendations show a check note until a matching lot can
    be used. Home and Fridge bulk removal list and revalidate each record, take a backup,
    and use the existing explicit tombstone and save sequence.
  - `index.html` and `app.js` · Fridge add and edit controls capture `printedDateKind`.
    The optional field follows the existing pantry record through local and cloud storage.
  - `docs/DATA_MODEL.md` and `docs/ARCHITECTURE.md` · date kind, attention, and deletion behavior.
  - `tests/ffs-expiry-deletion-safety.spec.js` · synthetic signal, cook, deletion, persistence,
    and responsive coverage.
  - `tests/ffs-truthful-availability.spec.js`, `tests/food-attention-notifications.spec.js`,
    `tests/kitchen-truth.spec.js`, `tests/mobile-home-polish.spec.js`, and
    `tests/tombstone-namespace.spec.js` · aligned existing fixtures with printed expiry and
    estimate checks.
  - `feature-evidence/task-088/` · six desktop and 390px screenshots.
tests: focused 8/8, full local 864/864, ledger contract 13/13. Syntax and diff checks passed.
blockers: none.
deviations: the printed-date selector uses the existing inline Fridge add and edit controls.
→ status set to `review` in TASKS.md

## TASK-089 — implemented (branch: task-089-ffs-fill-gaps-polish)
changed:
  - `NO_PLAN_TEMPLATE` and `buyMissingIngredient()` supply a Shop category fallback for chips.
    `noPlanRole()` keeps the shared Pantry category out of food-role classification.
  - `noPlanGaps()` reuses the shared ingredient matchers to filter near-twins and ranks
    candidates for unmet rules. One whole grain satisfies the starch rule.
  - `#no-plan-grocery` keeps the card collapsed by default and offers Different ideas.
    `renderNoPlanGrocery()` wraps the ranked suggestions with an in-memory offset.
  - `tests/ffs-no-plan-grocery.spec.js` extends synthetic Shop coverage.
  - `feature-evidence/task-089/` captures the open card at 1280px and 390px.
tests: 13 focused passes, 883 full local passes per command, and 13 ledger contract passes.
  Syntax and diff checks passed.
blockers: none.
deviations: none. The supporting change in `noPlanRole()` preserves existing role counts
  when Pantry is used as a Shop fallback.

## TASK-083 — implementation complete (branch: task-083-ffs-balanced-plate-lite)
changed:
  - `10c6cfa` added optional, stock-based hints through `balancedPlateAdditions()`,
    `readyFoodBalanceHint()`, and `renderRecipeMetaFields()`, with single-line styling,
    synthetic tests, and desktop and 390px screenshots.
  - This handoff filters Main Dish and Breakfast recipes out of the quick-side fallback
    and adds regression coverage for eligible Sauce & Side and Salad recipes.
tests: 8 expected failures on `5c3e6bf`, then 8/8 focused, 886/886 in each full local
  run, and 13/13 ledger contract. Syntax and diff checks passed.
blockers: none.
deviations: none.
→ status set to `review` in TASKS.md

## TASK-083 — rework complete (branch: task-083-ffs-balanced-plate-rework)
changed:
  - `balancedPlateAdditions()` excludes aromatics, herbs, and citrus from veg fillers. It ranks
    stock by matching recipe count, including generic lines, then versatility, then name.
  - `renderRecipeMetaFields()` shows the muted, single-line hint directly below the recipe name
    in Recipe Details as well as by the balance tags.
  - `tests/ffs-balanced-plate.spec.js` adds three synthetic regressions and verifies both hint
    placements at desktop and 390px. Recaptured all four PNGs in `feature-evidence/task-083/`.
tests: 3 expected failures on `ddf4c71`. Final results were 11/11 focused, 894/894 full local,
  and 13/13 ledger contract. Syntax and diff checks passed.
blockers: none.
deviations: none.
→ status set to `review` in TASKS.md

## TASK-090 — implementation complete (branch: task-090-ffs-release-blockers)
changed:
  - `pantryDateSignal()` enforces food-specific fridge limits and requires a valid bought date.
    `pantryLotAvailable()` blocks both safety signals even after Keep or when marked as a staple.
    Fridge and Home show the reason, and bulk deletion excludes these lots.
  - `cookedShelfLife()` caps fridge batches at four days and supplies the same default when the
    shelf life is missing. Ready to eat, Attention and alerts use the shared calculation.
  - `generateGroceryList()` consolidates compatible planned and custom needs through `plannedNeed`.
    Shop shows each source and flags incompatible units. `toggleGroceryItem()` transfers the
    displayed amount once through the existing purchase path.
  - `syncStapleToGrocery()` restocks Low and Empty staples, reuses equivalent shopping rows,
    and reports whether anything changed so repeat Shop opens avoid a save.
tests: 11 new cases in `tests/ffs-release-blockers.spec.js`. The existing case in
  `tests/food-attention-notifications.spec.js` now expects an expired alert for an old fridge
  batch with no shelf life, reflecting the four-day default. The two recommendation tests
  that exposed a within-limit ranking regression passed after the fix with their original assertions.
blockers: none.
deviations: The single full local run passed 903/905. After fixing its two failures,
  all 83 tests in the affected suites passed, including both failures. Ledger passed 13/13.
→ status set to `review` in TASKS.md

## TASK-091 — implementation complete (branch: task-091-shared-food-safety)
changed:
  - `shared/foodSafety.js` (new classic script, frozen `globalThis.MealPrepFoodSafety`, the
    `shared/readyFoodContract.js` pattern, `'use strict'` so classic and ESM loads behave the
    same). Moved unchanged: `INGREDIENT_DB` (byte-identical), `STOCK_CLASS_RULES`,
    `FRIDGE_SAFETY_LIMITS`, `COOKED_FRIDGE_LIMIT`, `FRIDGE_SAFETY_EXCLUSIONS`,
    `FRESHNESS_WARN_DAYS`, `categoryShelfLife`, `stockIngredientEntry`, `stockFoodClass`,
    `stockCalendarDay`, `isStaple`, `cookedShelfLife` (all byte-identical bodies). Moved with
    `today` / `inferStorage` threaded through: `daysLeftFrom`, `pantryDaysLeft`,
    `pantryFridgeSafety`, `pantryDateSignal`, `pantryLotAvailable`, `cookedDateSignal`.
    No shared function reads the clock. `requireToday()` throws a `TypeError` for a missing or
    malformed `today`. The optional `inferStorage(name, category)` hook defaults to
    `defaultInferStorage()`, which returns INGREDIENT_DB's explicit storage for an exact name,
    else null. With no storage, `pantryDateSignal()` returns `kind: 'unknown'` and
    `safety: 'unknown-storage'`, so `pantryLotAvailable()` is false. Only the default (Worker)
    path can reach this, because the app's `inferStorage()` always returns a location.
  - `app.js`: each moved function is now a one-line wrapper with its old name and signature,
    passing `todayISO()` and the app's own `inferStorage`. Each moved data name is bound with
    `const|var X = MealPrepFoodSafety.X`, and `INGREDIENT_DB` stays at its original position
    so the TDZ is unchanged. `inferStorage`, `ingredientShelfLife`, `inferCategory`,
    `pantryExpiryInfo`, `THAWED_FOOD_DATE_HELP` and `STOCK_REVIEW_POLICY` stay in app.js
    (app-only or copy). `pantryDateSignal()` resolves storage once and reuses it for the
    counter check. The value is the same; the app hook is pure.
  - `index.html`: `<script src="shared/foodSafety.js">` loads after readyFoodContract and before
    app.js. `sw.js` `STATIC` adds `./shared/readyFoodContract.js` (it was missing) and
    `./shared/foodSafety.js`. `CACHE` is not bumped, because sw.js changed bytes and reinstalls.
  - `workers/conversational-bridge/src/operations/inventory.js`: side-effect import only, with a
    comment. No Worker behaviour change.
  - `docs/ARCHITECTURE.md` (new "Shared food-safety rules" subsection) and `docs/DATA_MODEL.md`
    (where INGREDIENT_DB now lives).
tests:
  - `tests/fixtures/food-safety-parity.json`: 76 cases × 3 todays (2026-11-26, month/year-end
    2026-12-31, leap day 2028-02-29). It covers every `FRIDGE_SAFETY_LIMITS` class, exclusions,
    freezer, counter, printed use-by vs best-before, malformed dates, a missing bought date,
    estimate windows, staples Low/Empty, cooked fridge/freezer, `keptOn` and the 3 default-path
    no-storage cases. `expected` was GENERATED FROM THE UNMODIFIED app.js (browser clock fixed
    per day) before any app change. `expectedDefault` covers only the 3 no-storage cases.
    `tests/fixtures/food-safety-parity-eval.js` is the one evaluator both sides load.
  - `tests/food-safety-parity.spec.js` (4 cases):
    - the old app globals reproduce the pre-move verdicts;
    - the shared module in the browser matches the fixture with app storage and with default
      storage;
    - app data bindings are the shared objects, and every wrapper is a one-line
      `return MealPrepFoodSafety.<name>(…)`;
    - the script order and the sw.js STATIC list are correct.
  - `workers/conversational-bridge/test/food-safety-parity.node.js` (8 cases):
    - the rules are absent until the Worker's `src/index.js` is imported, then present and
      frozen;
    - fixture coverage and the parity runs for all 3 todays;
    - the unknown-storage verdict;
    - `today` validation and the hook.
  - Mutation check (reverted, file restored byte-for-byte): changing `FRESHNESS_WARN_DAYS`, the
    cooked-leftover limit, or the staple rule fails both parity tests.
blockers: none.
deviations:
  - The task scope named no file for the shared evaluator, so it was added as
    `tests/fixtures/food-safety-parity-eval.js` to keep the browser and Node evaluation
    identical.
  - The app now binds `FRIDGE_SAFETY_LIMITS`, `COOKED_FRIDGE_LIMIT` and
    `FRIDGE_SAFETY_EXCLUSIONS`, and keeps the `pantryFridgeSafety` wrapper, but no other app.js
    code reads them. They are kept because the task requires every old name to keep working.
  - Ready-food usability rule NOT extracted. It is an inline anonymous filter inside
    `getReadyFoodSuggestions()`, not a named function. It reads portions through
    `cookedMealTracksPortions()`/`portionCountOrNull()`/`PORTION_COUNT_MAX` (app-wide UI
    helpers). Extracting it would rewrite that function rather than move it. Its freshness part
    is `daysLeftFrom(cookedDate, cookedShelfLife(m)) < 0`, and both of those are now shared.
  - No new `docs/DECISIONS.md` entry. D-090 covers the move. Claude may want to record the
    default-path `unknown-storage` verdict and the throw-on-bad-`today` rule there.
findings (recorded, NOT changed — behaviour identical):
  - F1: `daysLeftFrom()` accepts calendar-impossible dates, because V8 rolls `2026-02-30`
    over to 2026-03-02 (fixture `days-left-impossible-start`). `pantryDateSignal()` nulls this
    only for printed dates. A malformed bought date on a non-fridge-safety lot, or a malformed
    `cookedDate`, still yields a rolled-over countdown.
  - F2: a staple with a printed use-by in the past gets `kind: 'expired'` but stays
    `pantryLotAvailable() === true`, because `isStaple()` returns before the expired check
    (fixture `staple-printed-past`, Cooking Oil). This is relevant to TASK-092's
    `usable` field.
  - F3: when the category estimate is shorter than the food-specific fridge limit, the signal
    shows the estimate. Examples: Bacon or Hotdog bought 6/5 days ago show `check`, "3/2 days
    past", while the 7-day safety limit still has 1–2 days left. Leftover Adobo shows
    `daysLeft 0` with 1 safety day left. This is conservative, but the label and the safety
    clock disagree.
  - F4: the shared `pantryFridgeSafety()` returns null (no fridge limit) when storage is
    unknown on the default path. Callers must use `pantryDateSignal()`/`pantryLotAvailable()`,
    which return unknown/unusable for that lot, and not `pantryFridgeSafety()` alone.
→ status set to `review` in TASKS.md

## TASK-092 — implementation complete (branch: task-092-mcp-truthful-reads)
changed:
  - `workers/conversational-bridge/src/householdDay.js` (new, pure): `householdDay(timeZone, now)`
    returns the `YYYY-MM-DD` day in an IANA zone with `Intl.DateTimeFormat` (gregory, latn,
    `formatToParts`). `householdDayFromEnv(env, now)` reads `HOUSEHOLD_TIME_ZONE`. The clock is
    injected (`deps.now` in MCP). A missing, blank or invalid zone, or a non-finite clock,
    throws `InfrastructureError`. It never guesses a day.
  - `workers/conversational-bridge/wrangler.jsonc`: `vars.HOUSEHOLD_TIME_ZONE = "Asia/Manila"`.
  - `src/mcp.js`:
    - `readTool()` computes the household day after the auth check and BEFORE any token or
      Firestore call, then passes it to the selector. With an invalid zone the read fails
      closed with zero Firestore access.
    - `get_inventory` / `get_ready_food` return `listInventoryWithSafety()` /
      `listReadyFoodWithSafety()`. Their output schemas are the new strict
      `inventoryReadItemSchema()` / `readyFoodReadItemSchema()`, which extend the existing item
      schemas with `safetySchema()` (status enum
      `ok|use-soon|check|expired|unknown`, `reason`, `label`, integer-or-null `daysLeft`,
      `usable`).
    - Write tools keep `inventoryItemSchema()` / `readyFoodItemSchema()` and toInventoryItem /
      toReadyFoodItem unchanged.
    - Both read descriptions add `SAFETY_RULES_TEXT`: never suggest `usable:false`; `unknown` is
      NOT usable; `check` means look first; `expired` is never usable.
    - `record_ready_food`'s description is fixed for audit C3. With a source it stores 3/90 days
      (from the contract). Without a source the app still applies its 4-day fridge limit
      (`COOKED_FRIDGE_LIMIT` from the shared rules), and a freezer record has no quality date.
  - `src/operations/inventory.js`:
    - `pantrySafety(p, today)` uses only `pantryDateSignal` / `pantryLotAvailable` /
      `pantryFridgeSafety`, on the shared default storage path.
    - `usable` = `pantryLotAvailable` && status not `expired`/`unknown` (D-091, finding F2).
    - Labels reuse the app's wording (`pantrySafetyLabel`, check labels).
    - A record the shared rules throw on becomes `unknown`/`unreadable-record` instead of
      failing the read.
    - `listInventoryWithSafety()` adds `category`, `purchaseDate`, `expiryDate`, `dateMode` and
      `printedDateKind` (string or null).
    - Also new: `isCalendarDay()` and `requireHouseholdDay()`.
    - Header comment updated. `listInventory()` (REST and write paths) is unchanged.
  - `src/operations/readyFood.js`:
    - `readyFoodSafety(meal, today)` uses `cookedDateSignal` + `cookedMealAvailable` +
      `cookedShelfLife`.
    - A missing or invalid `cookedDate` (shared calendar rule, so the `2026-02-30` rollover
      counts as invalid) or an unreadable fridge shelf life is `unknown`.
    - A frozen batch with a valid date and no freezer window is `ok`/`no-quality-window`.
    - Not usable while the date still allows it ⇒ reason `no-portions-left` or `unnamed`.
    - `listReadyFoodWithSafety()`. Exports the contract's default lives for the description.
  - `shared/foodSafety.js`: moved from app.js unchanged:
    - `PORTION_COUNT_MAX`, `portionCountOrNull`, `cookedMealTracksPortions`;
    - the `getReadyFoodSuggestions()` filter, as `cookedMealAvailable(m, today)` (same body,
      plus `requireToday`).
  - `app.js`: `PORTION_COUNT_MAX` is bound to the shared value. `portionCountOrNull` /
    `cookedMealTracksPortions` are one-line wrappers. `getReadyFoodSuggestions()` filters with
    `MealPrepFoodSafety.cookedMealAvailable(m, todayISO())`. No other app change.
  - `workers/conversational-bridge/README.md`: TASK-092 section and the `HOUSEHOLD_TIME_ZONE`
    var.
tests:
  - `tests/fixtures/ready-food-parity.json` (new): 29 cases × 3 todays. It covers tracked,
    zero, negative, null, absent, string, fractional, over-max and empty-string portions; the
    fridge limit (at, past, life 3, life 7 capped, today, future); freezer (in window, past, no
    window, zero portions); missing, malformed, rollover and timestamp cookedDate; a garbage
    fridgeLife; missing storage; missing or empty name. `expected` was GENERATED FROM THE
    UNMODIFIED app.js before any app change. `available` = the batch is returned by
    `getReadyFoodSuggestions()`.
  - `tests/fixtures/food-safety-parity-eval.js`: adds case kind `readyFood`.
  - `tests/ready-food-parity.spec.js` (3 cases): the app gives the pre-move verdicts, the shared
    module matches in the browser, and the wrappers and binding are in place.
  - `test/ready-food-parity.node.js` (5): Node side of the same fixture.
  - `test/household-day.node.js` (5): the Manila 16:00 UTC boundary, month end, year end, leap
    day, Date or ms clock, fail closed, and the wrangler var.
  - `test/mcp-safety.node.js` (11):
    - for every pantry case in the TASK-091 parity fixture and every cooked/readyFood case,
      at all 3 todays (clock = Manila noon), the MCP response verdict equals the shared verdict,
      and the live shared verdict equals the frozen fixture;
    - the Manila midnight boundary end to end (chicken and adobo flip to expired at 16:00 UTC
      while the UTC date is unchanged);
    - an invalid or missing zone fails closed with 0 token, read or write;
    - D-091 cases (staple past use-by, unknown storage, no bought date, best-before check,
      empty staple, unreadable record);
    - ready-food unknown/frozen/no-portions;
    - descriptions; strict schemas; write-tool item schemas unchanged.
  - `test/mcp.node.js`: the two read-shape `deepEqual`s now include the new fields, with a
    fixed `deps.now`. `test/support/fixtures.js`: `testEnv()` sets `HOUSEHOLD_TIME_ZONE`.
blockers: none.
deviations:
  - `staple` keeps its existing meaning (the bridge's `classifyStaple`, always boolean), instead
    of a raw stored flag that is null when absent. Changing it would alter an existing read
    field. `storage` and `stockLevel` already were null when absent.
  - `daysLeft` is the sooner of the app's signal days and the shared `pantryFridgeSafety()`
    days. Example: raw chicken bought 2 days ago shows the 3-day protein estimate "1d left" in
    the app, but its 2-day poultry limit ends today, so chat gets 0 (same issue as TASK-091
    F3). This can only turn `ok` into `use-soon`; `usable` is unchanged.
  - Ready food is stricter than the app beyond D-091's expired/unknown rule. A missing or
    invalid `cookedDate`, or an unreadable fridge shelf life, is `unknown` (not usable), where
    the app keeps the batch because it has no date to judge.
  - Files beyond the task's list (needed by the binding planning notes): `app.js`,
    `shared/foodSafety.js`, the ready-food parity fixture, spec and evaluator kind.
  - Not done here (Claude-owned docs): `docs/ARCHITECTURE.md` "Shared food-safety rules" could
    list the moved portion helpers and `cookedMealAvailable`. `docs/DATA_MODEL.md` still names
    `cookedMealTracksPortions(meal)`, which remains correct as the app wrapper.
findings (recorded, NOT changed):
  - G1 (pre-existing): `get_ready_food` fails the WHOLE read when any batch has a string or
    fractional `portionsRemaining` (`servingsRemaining` is typed int; the Worker's
    `tracksPortions` passes the raw value through). It fails closed, but one odd record hides
    all ready food from chat. Covered in `mcp-safety.node.js` by checking those cases through
    `listReadyFoodWithSafety()`.
  - G2 (pre-existing, kept identical): the app treats `portionsRemaining: 0.5` as tracked and
    available (it is floored to 0 for the count but `0.5 <= 0` is false). The Worker's
    `trackedPortions` also differs from the app for negative counts (Worker: tracked; app: not).
  - G3: REST `/v1/inventory` and `/v1/ready-food` still return items without safety (out of
    scope: MCP reads only).
  - G4: `npx wrangler deploy --dry-run` not run. wrangler is not installed (not a dependency,
    not global), and fetching it was not authorised.
→ status set to `review` in TASKS.md

## TASK-093 — implementation complete (branch: task-093-mcp-request-ids)
Builder: Claude standing in for Codex (Codex at its usage limit).
changed:
  - `workers/conversational-bridge/src/operations/requests.js` (new, pure apart from Web Crypto
    SHA-256): `REQUEST_ID_PATTERN` (`^[A-Za-z0-9_-]{8,128}$`), `validateRequestId()`,
    `canonicalJson()` (keys sorted at every depth), `hashableArgs()` (drops `requestId` and
    `expectedRevision`), `argsHash()`, `beforeSnapshot()`, `buildRequestRecord()` (`expireAt` =
    `createdAt` + `REQUEST_RETENTION_DAYS` = 30), `replayResult()`, `RequestIdReusedError`
    (code `request_id_reused`).
  - `src/firestore.js`: `getRequestRecord()` (404 => null), `commitRequestWrite()` (ONE
    `documents:commit`: the same guarded user-document update as `patchUserDocument()` plus a
    create-only `users/{uid}/mcpRequests/{requestId}` record), `encodeRequestRecord()`
    (`createdAt`/`expireAt` as `timestampValue` for TTL), `RequestAlreadyRecordedError`. On
    FAILED_PRECONDITION / ABORTED / ALREADY_EXISTS it reads the request record: present =>
    RequestAlreadyRecordedError (answered as a replay), absent => RevisionConflictError with
    fresh state, as before. `patchUserDocument()` is unchanged and now used by REST only.
  - `src/mcp.js`: the seven write tools now share one adapter, `requestWriteTool()`: auth ->
    requestId -> tool prechecks -> argsHash -> request-record read (replay or reuse, zero writes,
    before any expectedRevision check) -> user-doc read -> expectedRevision -> the unchanged
    canonical operation -> one commit. Each tool supplies only `apply(doc)` (same operation, same
    field paths as before). A no-op (`unchanged: true`) still writes nothing and records nothing.
    `requestIdSchema()` is required in every write input schema; `replayed` (optional boolean) is
    in every write output schema; `REQUEST_ID_TEXT` is appended to every write description.
    Error mapping adds `request_id_reused: ...`. Read tools unchanged.
  - `src/operations/inventory.js` `findPantryIndex()` and `src/operations/readyFood.js`
    `findMealIndex()`: match only ids that pass `readableId()` (TASK-092 review carry-over), so a
    stored map id is skipped instead of being passed to `String()`.
  - `workers/conversational-bridge/README.md`: TASK-093 section, including the two one-time owner
    steps (IAM `datastore.entities.create`, TTL policy on collection group `mcpRequests` field
    `expireAt`). `docs/DATA_MODEL.md` Firestore layout: the `mcpRequests` subcollection.
    `docs/ARCHITECTURE.md`: "Chat write requests" subsection.
tests:
  - `test/mcp-request-ids.node.js` (new, 24 cases, all pass): schema + validation on all seven
    tools (13 bad ids each, zero Firestore calls), boundary ids, one-commit shape per tool
    (mask, updateTime precondition, version, create-only record, no PATCH), not-yet-created doc,
    record contents (hash, actor, timestamps, exact +30 days, revisions, result, before),
    `before` for removals / prior tombstones / ready food / created record, no-op not recorded,
    replay on all seven tools, stale-revision replay, request_id_reused (args and tool),
    timeout-landed replay, timeout-lost retry, concurrent same-id (one landed commit, one
    replay) on all seven tools, concurrent different ids (loser leaves no record), reused id
    losing the race, pure helpers, transport errors, hostile map-id lookups.
  - Existing write-tool tests: each call now gets a fresh requestId through
    `test/support/requestIds.js` `withRequestId()` (tests can still set or omit it); deps stubs
    renamed `patchUserDocument` -> `commitRequestWrite` (+ `getRequestRecord: async () => null`);
    schema assertions add `requestId` / `replayed`; the consume-parity and mcp-consume fetch
    instrumentation read the user write from a commit; the OAuth step-up test sends a requestId.
    No behavioural expectation was changed.
  - `test/support/fakeFirestore.js`: models `mcpRequests` (kept outside `store`) and an atomic
    `documents:commit` (all preconditions checked first, then all writes or none).
blockers: none for review. Deploy needs the owner steps above (not done; deploy is held).
deviations:
  - REST routes do not share the MCP write path, so they are unchanged and take no requestId
    (the `actor: rest` value is unused). The task said index.js changes only "if they share".
  - A missing requestId is rejected by the tool schema before the handler runs, so a read-only
    token calling a write tool WITHOUT a requestId gets a schema error, not the write step-up
    challenge. With a requestId the step-up is unchanged (oauth integration test).
  - No-op writes (already out / already full) create no record (nothing committed). Retrying one
    later with the same id and a stale revision is a revision_conflict, as before.
  - `RequestIdReusedError` lives in `operations/requests.js`, not `errors.js`.
findings (recorded, not fixed):
  - F1 IAM: the bridge role has only `datastore.entities.get`/`update`; creating the request
    record needs `datastore.entities.create`. Without it every MCP write fails closed after
    deploy. Owner step, documented in the README.
  - F2 `readyFood.consumeReadyFood()` still calls `String()` on every `mealConsumptions` id when
    picking a fresh id; a hostile map id there makes consume fail closed (fallback error, no
    write). Out of this task's pantry/cookedMeals scope.
  - F3 `npx wrangler deploy --dry-run` not run: wrangler is not installed locally.
→ status set to `review` in TASKS.md

## TASK-094 — implementation complete (branch: task-094-safe-add-stock)
Builder: Claude standing in for Codex (Codex at its usage limit).
changed:
  - `workers/conversational-bridge/src/operations/inventory.js`: removed `CATEGORY_SHELF_LIFE_DAYS`,
    `DEFAULT_CATEGORY_SHELF_LIFE_DAYS`, `UTC_LOCAL_DATE_SKEW_DAYS`, `MILLISECONDS_PER_DAY`,
    `dateStringToUtcDay()` and `validateMergeFreshness()`. New `validateBoughtDate(boughtDate, today)`
    (optional; a real `YYYY-MM-DD` day via `isCalendarDay()`, not after the household day) and
    `requireMergeableLot(record, boughtDate, today)`: refuses a printed-date lot (`dateMode:
    'expiry'`, staple or not) and any lot whose `pantrySafety()` verdict is not `ok`/`use-soon`
    (expired, unknown, check) with a ValidationError ending "record the new purchase separately in
    the app."; for a lot with a shared `pantryFridgeSafety()` class it requires `boughtDate`
    (missing ⇒ `needs_bought_date: …`, detail `{ field: 'boughtDate', code: 'needs_bought_date' }`)
    and refuses a different day than the lot's `purchaseDate`. `addStock()` takes the household day
    as a 4th argument, runs these gates for staples and non-staples alike, and returns
    `lot: { boughtDate, storage }` (stored `purchaseDate` or null; stored storage, else the shared
    `defaultInferStorage()`).
  - `src/mcp.js`: `add_stock` input gains optional `boughtDate` (string, `^\d{4}-\d{2}-\d{2}$`);
    output gains strict `lot: { boughtDate: string|null, storage: string|null }`; description says
    which lots are refused, when to send `boughtDate`, never to guess it (today only on "today" /
    "just bought"), and to state the lot back. `addStockTool()` computes the household day once in
    a `precheck` (`householdDayFromEnv(env, deps.now)`, before any Firestore access; an invalid
    zone fails closed) and validates `boughtDate` there. `boughtDate` is not in
    `UNHASHED_ARG_KEYS`, so it is part of `argsHash`. Other tools unchanged.
  - `workers/conversational-bridge/README.md`: TASK-094 section; the TASK-077 and TASK-092 notes
    about the old UTC guard now point to it.
tests:
  - `test/operations-add-stock.node.js`: fixtures use a fixed household day and a frozen lot for
    the arithmetic cases; old UTC-window/category cases replaced by: the refusal branches
    (printed use-by / best-before / printed staple, poultry past its limit, no or malformed bought
    date, unknown storage, check perishable, check staple, unreadable shelf life); each of the 7
    fridge safety classes (missing ⇒ needs_bought_date, different ⇒ refused, equal ⇒ merged and
    stated back); a poultry lot at its limit (merges on its last day, refused the next);
    boughtDate validation; non-safety/staple merges (frozen, eggs, undated, use-soon milk, empty
    staple refill) with `lot`; a source check that the removed constants/helpers are gone.
  - `test/mcp-add-stock.node.js`: the default row is frozen (no safety class), the schema lists
    `boughtDate`, the success result carries `lot`; refusals leave the store unchanged and commit
    no request record; needs_bought_date / different / same day; the Manila household-day boundary
    both ways (00:30 Manila = previous UTC day: "today" accepted; tomorrow rejected before
    Firestore; a poultry lot is "Use today" in get_inventory and merges at 23:30 Manila, and is
    refused at 01:00 Manila the next day while UTC is still the last day); malformed boughtDate
    and an invalid `HOUSEHOLD_TIME_ZONE` fail before Firestore; replay with the same boughtDate,
    `request_id_reused` with a different or missing one.
blockers: none for review. Deploy is held (BQ-032).
deviations / interpretations:
  - An out-of-stock lot whose dates pass the verdict (`reason: out-of-stock`, status ok/use-soon,
    e.g. an empty staple) is still a merge target. Refilling it is add_stock's purpose and the
    acceptance list names only not-usable-for-date reasons (unknown, check, expired, printed);
    the gate is an allow-list on status, so any other status fails closed.
  - `boughtDate` is ignored (validated and hashed only) for lots without a fridge safety class;
    their stored dates never change and the result states them back. The task requires it only for
    fridge safety lots and says other lots keep today's merge behaviour.
  - Staples are now date-gated too (a staple with a printed date or past its estimate is refused);
    before, staples skipped the freshness check. This follows the acceptance wording.
  - `needs_bought_date` is a ValidationError with a `needs_bought_date: ` message prefix (same
    pattern as `unit_mismatch:`), not a new error class; errors.js is not in the task's files.
findings (recorded, not fixed):
  - F1 A lot without `storage` whose name INGREDIENT_DB can place is merged with the inferred
    storage stated back; a lot it cannot place is unknown and refused (TASK-092 rule, unchanged).
→ status set to `review` in TASKS.md

## TASK-099 — STRICT review 9 must-fix (Claude, trivial fix, 2026-11-29)

- `nameSafety.js`: removed the `NAME_ONLY_GROUND.clearAfter` wrapper clear, which cleared every ground word
  ("Hamburger wrapper", "Mince wrapper", "Giniling wrapper", "Meatball wrappers", "Burger patty wrapper",
  "Ground meat wrapper" — looser than 798e88e and a560a46). Replaced with a `FIXED_NON_MEAT` form for
  siomai / shu mai / lumpia(ng) (shanghai) wrapper(s) only.
- Review 9 should-fix 1: the "kidney beans" clear no longer applies when a meat word sits right before it
  ("Pork kidney beans", "Beef kidney beans" keep the 2-day variety-meat clock).
- Tests: `test/mcp-review8.node.js` SF3 test extended (six ground-word wrappers read ground/2; pork/beef kidney
  beans read variety/2; shumai, lumpia and lumpiang shanghai wrappers clear).
- README: should-fix 3 bullet updated.

## TASK-103 — D-094 storage history and thaw rules (branch: task-103-thaw-history; base: prop041-p2 c2ddd28)
Builder: Claude sub-agent standing in for Codex. No `app.js`, `index.html` or app UI change; no
ingredient-name words added (D-094 item 7); no deploy, no production access. Commits: `f0531fc`
(shared clock), `1d7bece` (bridge rules + TASK-099 tests updated), `49e516b` (history parity
fixture, browser + Node), `23a94ad` (`test/storage-history.node.js`), `938730e` (README + last-day
freeze undo test), then this entry.
- **Shared clock (`shared/foodSafety.js`, additive).** `THAW_METHODS`, `QUICK_THAW_METHODS`,
  `pantryFridgeHistory(p, today)` (complete history or null: `fridgeDaysUsed` a safe integer >= 0, a
  real `fridgeSince` not after today and not before a real `purchaseDate`, `thawMethod` absent or
  valid) and `pantryFridgeClock(p, limitDays, today)` (history: limit - (`fridgeDaysUsed` + days since
  `fridgeSince`), cold-water/microwave capped at `fridgeSince`; else the D-089 purchase clock;
  `fridgeDaysUsed` >= limit sets `unsafeBeforeFreeze` and clamps `daysLeft` to <= -1).
  `pantryFridgeSafety` uses it and adds `unsafeBeforeFreeze: true` only when set;
  `pantryDateSignal` reads expired with safety `unsafe-before-freeze` (also out of the fridge, when
  the record carries `fridgeDaysUsed`); `pantryDaysLeft` counts a fridge history lot's estimate from
  `fridgeSince - fridgeDaysUsed` and ends a quick thaw on the thaw day. Records without history
  fields take the old code paths (original parity fixture unchanged and passing).
- **Bridge reads.** `stricterNameClock` (nameSafety.js) uses `pantryFridgeClock` for name and type
  clocks; new `hasFridgeDaysUsed`. `get_inventory` (`pantrySafety`): history-aware name/type clock,
  a frozen lot that used up its name/type limit before freezing reads expired, new reason
  `unsafe-before-freeze`, and the label states the history ("in the fridge since D after N fridge
  day(s) before freezing" / "thawed by cold water|microwave on D: cook it that day, never refreeze
  it raw"). Read-back items carry `storageHistory` (or `null`).
- **Bridge writes (pantryItems.js, mcp.js).** New args: `fridgeDaysBeforeFreeze` (add + update,
  0..3650), `thawedOn`, `thawMethod` (update). Freeze: `fridgeDaysUsed` += current stint,
  `frozenOn` = today, `fridgeSince` removed; refusals `expired_cannot_freeze` (past limit, used up
  before an earlier freeze, expired read) and `cook_before_refreezing`. Thaw: `needs_thaw_method` ->
  `needs_thaw_date` -> `frozen_printed_date` -> thaw-day range (`thawedOn` field error before
  `frozenOn` / purchase) -> `needs_storage_history` (no recorded freezing, or a count that cannot fit);
  writes `fridgeSince`, `thawMethod`, keeps max(recorded, given) `fridgeDaysUsed`, removes
  `frozenOn`; `purchaseDate` is never changed (the old `next.purchaseDate = today` and the
  `later_bought_date` thaw exception are removed); `boughtDate` with a thaw is `bought_date_not_thaw`.
  Add into the freezer: `frozenOn` = today, `fridgeDaysUsed` = `fridgeDaysBeforeFreeze` ?? 0;
  bought earlier with no count is `needs_storage_history`. Undo: restoring raw food last thawed by
  cold water / microwave into the freezer, or a lot unsafe before freezing, is `unsafe_restore`.
- **Changed TASK-099 expectations** (each annotated `TASK-103` in the test):
  - `mcp-pantry-items.node.js` schema test: add lists `fridgeDaysBeforeFreeze`; update lists
    `fridgeDaysBeforeFreeze`, `thawMethod`, `thawedOn`; descriptions name the new codes; read-back
    items include `storageHistory: null`. Malformed-args test: new thaw-field cases.
  - "a fridge lot already past its fridge safety limit is refused; the same lot in the freezer is
    recorded": the earlier-bought freezer add is now `needs_storage_history`, then made with
    `fridgeDaysBeforeFreeze: 1` (`frozenOn` today, bought date kept).
  - "moving raw poultry from the freezer to the fridge needs the thaw method, day and storage
    history" (was: needs the thaw day): `needs_thaw_method` -> `needs_thaw_date` ->
    `needs_storage_history` -> made; `purchaseDate` stays 2026-10-01 (was set to the thaw day).
  - M1: a thaw `boughtDate` is `bought_date_not_thaw` (was the thaw day); `thawedOn` reaches
    `unrecognized_food`; the typed thaw sends method and history.
  - M2b-c: freezing an expired lot is `expired_cannot_freeze` (was `past_safety_limit`); the "thaw
    exception" (a thaw may move the bought date later) is removed.
  - should-fix 1 (garlic, prepared): bought date stays 2026-09-01; `shelfLifeDays` = fridge life +
    days from purchase to thaw (was: bought date set to the thaw day, fridge life). Jam: thaw
    `boughtDate` -> `bought_date_not_thaw`, `thawedOn` 2026-11-25 -> shelf life + 116.
  - MF1 undo-of-thaw tests: thaw sends `thawMethod` / `fridgeDaysBeforeFreeze`; bought date stays;
    `fridgeSince` is the thaw day.
  - MF-A passed use-by frozen: `expired_cannot_freeze` (was `not_usable`); the MF-A thaw sends method
    and history.
  - R4 MF-2 minced: freeze `expired_cannot_freeze`; thaw `boughtDate` T-3 -> `bought_date_not_thaw`;
    `thawedOn` T-3 -> `past_safety_limit`; thaw today with method/history.
  - R4 SF printed thaw: adds `thawMethod` (still `frozen_printed_date`). R4 SF storage-only w-old /
    w-useby and R5 MF-A u-old: `expired_cannot_freeze` (was `past_safety_limit` / `not_usable`).
  - `mcp-food-type.node.js`: freezer add bought `DAY(-30)` is `needs_storage_history`, then made with
    `fridgeDaysBeforeFreeze: 1`.
  - `mcp-review7.node.js` "Chicken Curry" freeze: `expired_cannot_freeze` (was `past_safety_limit`),
    still with the cooked note.
- **Tests added.** `test/storage-history.node.js` (18 tests: hand-computed shared clock, every
  refusal through MCP with zero writes and `requestId` unspent, same-day freeze/thaw, cycles never
  extend fridge time, undo/replay/stale revision, cold-water undo refused, last-day freeze undo
  refused, bridge read = shared read with name/type clocks, and the seeded 10,000-sequence property
  test over every D-093 safety type by known and typed names). `tests/fixtures/food-safety-parity-
  history.json` (281 cases, generated by `food-safety-parity-history-gen.js`) checked in the browser
  (`tests/food-safety-parity.spec.js`) and in Node (`test/food-safety-parity.node.js`).
- **README** (bridge): TASK-099 thaw-restart text, `thawedToday` / thaw `boughtDate` wording and the
  old owner decision point replaced by a TASK-103 / D-094 section.
blockers: none for review. Deploy is held.
deviations / interpretations (for review):
  - `fridgeDaysUsed` >= limit is expired in any storage (freezer too), so it "stays expired" after
    any thaw. Freezing on the last usable day therefore records `fridgeDaysUsed` = limit and the lot
    reads `unsafe-before-freeze` at once; undoing that freeze is refused (`readsSaferThan`). Tested.
  - History fields are written only on fridge safety lots. A lot that is not one (eggs, garlic, jam)
    keeps its bought date on a thaw and gets `shelfLifeDays` extended by the days from purchase to
    the thaw, so its estimate still counts from the thaw day.
  - A recorded `fridgeDaysUsed` plus a user `fridgeDaysBeforeFreeze` takes the larger (stricter).
  - `cook_before_refreezing` applies to raw lots only; a cooked dish (`cooked-leftover` class) last
    thawed quickly may be refrozen. Undo of a quick thaw is refused.
  - A thaw day before `frozenOn` / purchase is a field error on `thawedOn` (no code prefix), like the
    other day-range errors; it writes nothing and says what to ask.
  - The quick-thaw estimate (`pantryDaysLeft`) also ends on the thaw day, so the app shows "use
    today" rather than days of estimate on a lot the limit says is gone tomorrow.
findings (recorded, not fixed; app files frozen):
  - F1 The app writes no history: a lot frozen in the app needs the user's count before a chat thaw
    (`needs_storage_history`), and a lot thawed in the app is read by its bought date.
  - F2 The app's thaw help (`THAWED_FOOD_DATE_HELP`) still tells the user to set the bought date to
    the thaw day; the bridge refuses that from chat (`bought_date_not_thaw`).
  - F3 The app has no label for safety `unsafe-before-freeze`; it shows its generic past-limit text.
  - F4 Four mutants are equivalent while the clamp holds (see TEST_REPORT): the extra
    `|| unsafeBeforeFreeze` checks are kept as defence in depth.
→ status set to `review` in TASKS.md

## TASK-103 rework 1 — STRICT review 1 (REWORK) fixes and the D-094 addendum (branch: task-103-thaw-history)
Builder: Claude sub-agent standing in for Codex. Merged `origin/prop041-p2` (docs only: D-094
addendum, TASK-105 review notes; TASKS.md TASK-103 stays `status: review`). Spec: D-094 "Addendum
(2026-11-29 ...)". No `app.js`, `index.html` or app UI change; no ingredient-name words; no deploy,
no production access. Commits: `586336c` (rules, fixture, tests, README), then a test commit and
this entry.
- **MF-1 (`pantryItems.js:unsafeRestoreReason`).** Undoing a thaw (restore into the freezer) is
  refused when `current.fridgeSince` is before today: the restore would drop the fridge days used
  since the thaw (Chicken Breast frozen D-20, thawed D0, undo D2, re-thaw D2 read usable to D4). The
  message tells chat to ask the user where the item is and to record a real refreeze with
  `update_pantry_item` (which counts those days). A same-day undo still restores exactly.
- **MF-2 (thaw block).** A lot with recorded `fridgeDaysUsed` and `fridgeSince` but no `frozenOn` (a
  chat-thawed lot the app refroze) is `needs_storage_history` with its own question (the fridge days
  after the thaw on `fridgeSince` before it went back in the freezer); the user's count is ADDED:
  `fridgeDaysUsed + max(1, given)`. With recorded days but neither date: `fridgeDaysUsed + given`.
  With a recorded freeze: `max(recorded, given)` as before. The user's count must fit between the
  start of the stint it describes (`fridgeSince`, else the bought date) and the thaw day; a thaw day
  before that earlier thaw is a `thawedOn` field error. A user count never lowers recorded days.
- **MF-3 (write + read).** Thaw of a raw lot whose `thawMethod` is cold-water/microwave is refused
  `refrozen_after_quick_thaw` before `needs_thaw_method` (shared helper `lastThawQuickRaw`, also
  used by `refreezesQuickThaw`; raw = any fridge safety class but cooked-leftover, read as if in the
  fridge). Shared: new `pantryRefrozenAfterQuickThaw(p)` (freezer, quick `thawMethod`, real
  `fridgeSince`, no `frozenOn` after it); `pantryDateSignal` reads such a raw lot expired with safety
  `refrozen-after-quick-thaw` (`daysLeft` <= -1). Bridge `pantrySafety`: the same for names only the
  name/type clock places; reason `refrozen-after-quick-thaw`, label "Refrozen raw after a cold-water
  or microwave thaw - do not use (...)". A cooked lot is not affected.
- **S1.** `fridgeDaysUsedNow`: a stint that began with a thaw counts at least 1 when refrozen (history
  branch: `max(daysUsed, fridgeDaysUsed + 1)` on the thaw day; fallback: at least 1 when the lot has
  `fridgeSince` or `frozenOn`). Bought and frozen the same day still adds 0.
- **S2.** `pantryFridgeClock`: `unsafeBeforeFreeze` when `fridgeDaysUsed > limit` (was `>=`).
  Freezing on the last usable day is allowed; the lot reads 0 left on its thaw day; that freeze can
  be undone. README "Known edge" replaced.
- **S3.** `pantryFridgeHistory` no longer returns null for `fridgeSince` before `purchaseDate`; a bought
  date later than `fridgeSince` or `frozenOn` sets `conflict: true` and reads the stricter clock
  (`daysUsed` = max of history and bought-date counts, `startDay` the earlier start; also the
  estimate). Label note on the bridge read.
- **Found by the S7 model (fixed, same rule family).** The incomplete-history fallback clock read only
  the bought date, so a chat-frozen lot the app moved back to the fridge (`fridgeDaysUsed`,
  `frozenOn`, no `fridgeSince`) could read fewer days than recorded after S1 same-day cycles. It now
  reads `max(days since bought, fridgeDaysUsed + days since frozenOn)` (only records carrying
  `fridgeDaysUsed` change); the chat freeze from that state counts from the earlier of bought date
  and `frozenOn`.
- **S5/S6/S4 README.** No chat path corrects a wrong `thawMethod` (the stricter state stays; same-day
  undo or the app); "never a smaller one" text replaced; undo after the thaw day refused; the app card
  shows bought date + shelf life (the stricter date); new Known gap: an app round trip (out and back
  into the freezer) over a chat freeze is invisible to the bridge (record identical), needs an app
  write path (D-090) - for Claude's decision.
- **S7 property test** rewritten (`test/storage-history.node.js`): adds undo steps
  (`unsafeRestoreReason` + restore), app-side storage flips keeping every history field, user counts
  below recorded, gap 0 about a third of the time; invariants: bought date fixed, counted days >=
  actual days (same-day thaw stints closed by chat = 1; app-invisible days tracked as `hidden`),
  never usable past the limit / after a quick-thaw day / refrozen raw in the freezer, bridge = shared,
  exact counts while only chat moved the lot.
- **Fixture.** `tests/fixtures/food-safety-parity-history.json` regenerated: 482 cases (was 281):
  conflicting history, app-moved lots, refrozen quick thaws per method, at-limit freezer lots; the
  original `food-safety-parity.json` unchanged.
- **mcp.js** descriptions: `refrozen_after_quick_thaw`, the two `needs_storage_history` questions,
  "a user count never lowers recorded days", undo after the thaw day.
→ TASK-103 stays `status: review`

## TASK-103 round 3 — detect app edits since a chat freeze (`historyAt`) (branch: task-103-thaw-history)
Builder: Claude sub-agent standing in for Codex. Tech-lead decision after round 2 (D-094 owner rule:
unknown or conflicting safety information fails conservatively): the app can move a chat-frozen lot
freezer -> fridge -> freezer without writing history (662 / 10,000 property sequences); the bridge
must detect that the app may have touched the lot and ask. Base `ee20444`; code commit `8e7c9d5`.
No `app.js`, `index.html`, `shared/` or fixture change; no deploy, no production access.
- **App timestamp finding (read from `app.js` on this branch).** Field: `updatedAt` (ISO string),
  set by `stampUpdated(item)`. The only app path that changes a pantry lot's `storage` is
  `applyPantryStorage(p, storage)`, which calls `stampUpdated(p)`; it is used by
  `setPantryStorage()` (per item) and `moveSelectedPantryItems()` (bulk). Every other pantry edit
  stamps too (`updatePantryDate`, `updatePantryPrintedDateKind`, `togglePantryDateMode`,
  `updatePantryShelf`, `updatePantryQty`, `togglePantryStaple`, the add-to-existing merge,
  suggestion dismiss). Import/restore re-stamps every revived record (`revivedAt`); the load-time
  backfill (`it.updatedAt == null` -> Firestore save time / now) only fills a missing value; the
  cloud/local merge (`unionByIdLWW`) keeps whole records. No storage-moving path that does not stamp
  was found, so no narrowed Known gap names an app path. Other pantry `storage` assignments create
  new records (no history) or belong to prepared flavors / cooked meals.
- **New `src/operations/historyStamp.js`.** `HISTORY_FIELDS` (moved here, re-exported by
  `pantryItems.js`), `hasStorageHistory`, `historyCurrent` (`historyAt` is a non-empty string equal
  to `updatedAt`), `historyMayBeIncomplete` (history fields and not current - also when `historyAt`
  is missing), `stampHistoryWrite(next, nowIso)` (both fields), `stampWrite(prior, next, nowIso)`
  (`updatedAt`; `historyAt` follows only when `prior` was current). Equality, not "later than", so a
  phone clock behind the Worker's is still caught.
- **Writes.** `add_pantry_item` into the freezer (safety lot) and `update_pantry_item` freeze /
  safety-lot thaw: `stampHistoryWrite`. Any other `update_pantry_item` that keeps the storage, and
  `set_inventory_quantity`, `set_stock_level`, `mark_out_of_stock` (staple), `mark_in_stock`,
  `consume_stock`, `add_stock` (`inventory.js`) and `undo_request`'s restore (`requests.js`):
  `stampWrite`. An `update_pantry_item` that changes storage without recording history leaves the
  marker behind. Records with no `historyAt` never gain one from these (existing exact-record tests
  unchanged).
- **Detection (`updatePantryItem` thaw).** A safety-lot thaw of a recorded freeze (`frozenOn` +
  `fridgeDaysUsed`) with `historyMayBeIncomplete` -> `needs_storage_history` (asked after
  `needs_thaw_method` / `needs_thaw_date` / `refrozen_after_quick_thaw`, as before): "was frozen on
  <frozenOn> (recorded from chat, N fridge days used before that), but it has been changed in the app
  since ... Ask the user how many days it was in the fridge since it was frozen on <frozenOn> -
  whether it left the freezer since then, and if so for how many days (0 if it never left the
  freezer; a day partly in the fridge counts as a whole day) - and send fridgeDaysBeforeFreeze".
  The count is ADDED (`used = fridgeDaysUsed + given`, never the max, never a replace), must fit
  `frozenOn + given <= thaw day`, then the normal rules apply. The stale-`fridgeSince` path (MF-2)
  and the no-history path are unchanged.
- **Freeze: no detection, by design.** A chat freeze counts every calendar day since `fridgeSince`
  (complete history) or since the earlier of the bought date and `frozenOn` (incomplete), at least
  1 after a thaw; an app round trip inside that span only removes fridge days from it, so the count
  is never short. **Read side unchanged:** a lot the app moved out of a chat freeze has no
  `fridgeSince`, so the shared read already uses the bought-date fallback (at least recorded days +
  every day since `frozenOn`); in the freezer a touched lot reads like an app-frozen lot (quality
  only, as in the app) until the thaw question is answered. Nothing looser was found.
- **Tests (`test/storage-history.node.js`).** `lot()` fixtures with history default to
  `historyAt = updatedAt` (as chat writes them); app-refrozen fixtures (MF-2, MF-3, the app-moved
  S1/S3 cases) carry `APP_TOUCHED`. Two undo assertions now expect `historyAt` to follow the
  restamped `updatedAt`. Five new tests: markers written by freeze / add-into-freezer / thaw and kept
  in step by `consume_stock` / `set_inventory_quantity` (normal thaw when untouched); app round trip
  -> refusal, message, fit check, count added; added-not-replaced (1 -> limit, 2 -> unsafe before
  freeze, 0 keeps recorded) after an app edit that is not a move; skewed phone clock, missing
  marker, chat write after the app edit (stays stale); undo unaffected (undone freeze / same-day
  thaw -> next move normal; undo of a touched thaw keeps it stale -> asked again). Property test:
  the app step stamps `updatedAt` like `stampUpdated()` (30% from a clock 1..5000 s behind, never
  equal to a chat stamp), 20% of app steps are edits that are not moves; `hidden` removed;
  `counted >= actual` over ALL fridge days; every chat thaw records >= every closed fridge day and
  marks its history current; a frozen lot the app touched has no count until asked.
- **README.** Thaw section: the `historyAt` rule and detection; undo note. Known gaps: "an app round
  trip over a chat freeze is invisible" replaced by "an app edit since a chat freeze is detected, not
  described" (any app edit asks; lots frozen before this rule are asked once; no non-stamping app
  path found).
→ TASK-103 stays `status: review`

## TASK-103 rework 2 — STRICT review 2 (REWORK) must-fix MF-A and should-fixes S-1..S-3 (branch: task-103-thaw-history)
Builder: Claude sub-agent standing in for Codex. Base `ec0018d`; commits `9c691ec` (MF-A), `ad23c95`
(S-2), `f3822df` (S-3), then this docs commit.
- **MF-A (`pantryItems.js:updatePantryItem`, `touchedFreeze`).** The count of fridge days since a chat
  freeze the app has changed since was capped at thaw day - `frozenOn`, so a same-day app trip (chat
  freeze D1, app out and back D1, chat thaw D1) could only be answered 0 and the lot read usable on D2
  (poultry). The range is now 0 .. (thaw day - `frozenOn` + 1): 0 = never left the freezer; a
  non-zero answer is added as given (same-day trip 1, overnight 2). The question states the range
  ("so from 0 to N between <frozenOn> and the thaw day <day>") and the refusal says the same ("can
  have been in the fridge on at most N days since then (from 0 to N), not M"). The same whole-day
  range now applies to the stale-thaw count (since a chat thaw the app refroze; added with
  `max(1, ..)`) and to the bought-day count (lot frozen in the app; S-3 found the same gap there:
  bought, frozen in the app, out and back and thawed on one day could only be answered 0, while the
  same moves from chat record 1). A larger answer is only ever stricter (added, or the larger kept).
  Tests: one physical same-day trip recorded all-chat, via `staleSince` (answers 0 and 1) and via
  `touchedFreeze` (answer 1) ends with `fridgeDaysUsed` 2 and the same read on D+1 (expired, bridge
  and shared); range test (same day 0..1, 2 refused with the range; 0 keeps the recorded day;
  overnight 2 accepted, 3 refused; the app route is never looser than all-chat).
- **S-2 (`shared/foodSafety.js`, additive; `inventory.js`).** New `pantryHasStorageHistory(p)` (a
  whole-number `fridgeDaysUsed` or a known `thawMethod`). In `pantryDateSignal`, a fridge-safety lot
  carrying it with storage `counter` reads expired, `safety: 'unsafe-storage'`, days left at most -1,
  not available. Applies to every fridge-safety class including cooked leftovers (chat's
  `unsafe_storage` refusal covers them too; the 2-hour rule applies to cooked food). Records without
  history and unreadable history read exactly as before. Bridge `pantrySafety`: the same for names only
  the name/type clock places; reason `unsafe-storage`, label "Kept on the counter after storage
  history was recorded - ... do not use (<class>, <N>-day limit)". The app shows its existing
  "Past safe fridge time - do not use" label for any `signal.safety` (no app change). Parity: 41
  history-fixture cases (5 classes x {thawed today, thawed with an old bought date, chat-frozen,
  used only, method only, unsafe before freeze} + 2 unreadable-history controls each, eggs control);
  regenerated fixture 523 cases, no existing verdict changed (diff is additions only).
- **S-3 (property test).** Two actual counts: CALENDAR (as before; binds every read) and TRIPS (a stint
  that began with a thaw and was ended by the app counts every calendar day it touched, at least 1,
  each day once; binds every count chat records, and reads while no unrecorded app trip exists). The
  user's answers at a chat thaw are the trip counts. New app steps: bought date moved later (with
  history every invariant still holds; without history excluded, counted), counter move (a history
  lot is not usable there today, +1, +5; sequence ends), save-merge overwrite (S-1; reads counted;
  sequence ends). Residual found and reported, not fixed: a chat FREEZE asks nothing, so when an app
  trip ended on the day the lot went out again (chat thaw D13, app freeze D15, app thaw D15, chat
  freeze D15) the calendar count is 1 day below what the same moves from chat would record; counted
  (`tripsLostAtChatFreeze` 1 of 10,000) and asserted at most 1 day, only after an unrecorded app move.
- **S-1 (README; known issue, needs app.js).** `mergeCloudConflict()` (via `unionById()`) keeps the
  app's own pantry copy over a newer cloud copy, so an app holding an older chat freeze can save it
  back over a later chat thaw; the record then reads as current freezer history while the lot is in
  the fridge, and the next chat thaw asks nothing. Pre-existing for any chat write; not fixable
  without app.js (fix: last-write-wins by `updatedAt`, as `unionByIdLWW()` does on load). README
  sentences "No app path was found that moves a lot without stamping updatedAt" / "the two fields
  travel together" replaced to name this exception. For the ROADMAP Known Issues (Claude).
- **README.** Thaw section: the whole-day range for every count; S-2 counter read; fixture count 523;
  the freeze-path residual; the S-1 exception.
→ TASK-103 stays `status: review`

## TASK-103 round 4 — chat freeze over stale history asks like the thaw (branch: task-103-thaw-history)
Builder: Claude sub-agent standing in for Codex. Base `374c91f`; code commit `5a1da8f`, then this docs
commit. Tech-lead decision on the review 2 residual (chat thaw D13, app freeze D15, app thaw D15,
chat freeze D15 recorded 1 fridge day fewer than the same moves made from chat). Owner rule: unknown
or conflicting information fails conservatively; freezing must not erase history.
- **`pantryItems.js` (`staleFreezeStint`, `staleFreezeDays`, called from `updatePantryItem`'s freeze).**
  A chat freeze of a safety lot whose history `historyMayBeIncomplete()` (`historyAt` != `updatedAt`,
  or missing) uses the thaw's stale-history rule. The stint is the one since the recorded chat thaw
  (`fridgeSince`) or, failing that, chat freeze (`frozenOn`), not after today. Refused
  `needs_storage_history` asking the fridge days since that day, counting today (0 .. today - that day
  + 1; a day partly in the fridge counts whole; a thawed stint at least 1), same wording style as the
  thaw. The answer (`fridgeDaysBeforeFreeze` with `storage: 'freezer'`) is ADDED to the recorded
  `fridgeDaysUsed`; the stricter of that and the calendar count (`fridgeDaysUsedNow`) is written, so a
  lower answer never lowers it. Out of range: `needs_storage_history` stating the range. Derived
  without asking when the calendar count already covers the largest possible answer (a stint begun
  today: same-day everything is 1 either way). An answer that puts the lot past its fridge limit is
  `expired_cannot_freeze` (nothing written). `fridgeDaysBeforeFreeze` with `storage: 'freezer'` is
  refused on every other change (current or no history, already frozen, non-safety lot). Validation:
  `thawKeysOf()` - `fridgeDaysBeforeFreeze` is a thaw key except with `storage: 'freezer'`. No
  `shared/`, app or read-path change.
- **`mcp.js`.** `update_pantry_item` description: a freeze may be refused `needs_storage_history` too;
  ask and resend with `fridgeDaysBeforeFreeze`.
- **Tests (`storage-history.node.js`).** Main property test: the chat-freeze "at most 1 trip day not
  visible" allowance is gone (`fridgeDaysUsed >= trips` and `>= calendar` at every chat freeze);
  stale freezes answered with the true whole-day count; counts `staleFreeze.*`. New short-gap property
  test (seed 0x5F2EE2E, 4,000 sequences, gaps 0..2, half the steps app moves) asserting the same at
  every chat freeze and thaw. Hand tests: the exact example (asks 0..3; 3 = all chat; 4 refused with
  the range; answers 0/1/2 keep the calendar 2; next thaw reads the same as all chat), the answer
  expiring a 2-day lot, three overnight variants (each = all chat), the same-day variant (not asked,
  1), and the field refused outside this question. S3 updated: its app-touched freeze now asks.
- **README.** Freeze: the stale-history rule; `historyAt` section: residual replaced; thaw-fields note.
- **Known limit (by design, stated in README).** Several app round trips on one day count that day once
  (the most fridge time a day can hold; the trip count the property tests use), while the same cycles
  made from chat add 1 each (S1). Same-day variant: chat thaw D15, app freeze D15, app thaw D15, chat
  freeze D15 records 1; all chat records 2. Chat cannot see how many trips the app made.
→ TASK-103 stays `status: review`
## TASK-103 rework 3 — STRICT review 3 (REWORK) MF-1 bought-date corrections and should-fixes 1-3 (branch: task-103-thaw-history)
Builder: Claude sub-agent standing in for Codex. Base `55c95b8`; code commit `19c2155`, then this docs
commit. Tech-lead design for MF-1 (D-094 "unknown -> conservative", counts never lowered): correcting a
history lot's bought date to an EARLIER day skipped the fridge-days question (add to the freezer
bought today, correct to 6 days ago: no question; next day's thaw read 2 days left).
- **Shared rule (`shared/foodSafety.js`, additive).** New `historyUncountedDays(p)`: when a record's
  `purchaseDate` is earlier than its `historyPurchaseDate` (the bought date the history counts from),
  the number of days between them, else 0. `pantryFridgeHistory` (complete history) adds them to the
  days used and reads the stricter of that and the bought-date clock (`uncountedDays` on the result);
  `pantryFridgeClock`'s incomplete-history floor adds them to the recorded days. Freezer reads are
  unchanged (quality only unless the recorded days pass the limit). Records without
  `historyPurchaseDate`, with an invalid one, or with a later `purchaseDate` read exactly as before.
- **`historyStamp.js`.** `stampHistoryWrite` (every chat freeze, safety-lot thaw and add into the
  freezer) also writes `historyPurchaseDate` = the record's `purchaseDate` (`HISTORY_PURCHASE_FIELD`).
- **Chat route (`pantryItems.js`, `uncountedSpan`, `updatePantryItem`).** An `update_pantry_item`
  `boughtDate` earlier than the counted-from day (`historyPurchaseDate`, else `purchaseDate`) on a
  safety lot with a recorded `fridgeDaysUsed` is refused `needs_storage_history`, asking the fridge
  days between the two dates (0 .. span + 1, a part day whole, 0 = in the freezer all that time). The
  answer (`fridgeDaysBeforeFreeze` on that same correction, no `storage`) is ADDED to
  `fridgeDaysUsed`; `historyPurchaseDate` becomes the new bought date. Out of range: refused with the
  range. Past the limit: expired in the fridge, `unsafe-before-freeze` in the freezer and after the
  thaw. With a storage change: `bought_date_with_move` (new code). The answer on a correction nothing
  asked about is refused. Validation: `thawKeysOf()` no longer counts `fridgeDaysBeforeFreeze` as a
  thaw key with `boughtDate` and no `storage` (`answersBoughtCorrection`); the freeze-only guard for
  the field now checks `args.storage === 'freezer'`. A lot without recorded `fridgeDaysUsed` is not
  asked (bought-date clock; a freezer lot frozen in the app is asked from the new bought date at its
  thaw). `historyPurchaseDate` added to `EDITED_FIELDS`.
- **App route.** A chat freeze or thaw of a lot whose `purchaseDate` is before `historyPurchaseDate`
  (`uncountedSpanError`) is refused `needs_storage_history` (whatever is sent with it), asking the same
  bounded question, answered by the correction above with the CURRENT bought date; then the move (and
  its own stale-history question) proceeds. Found by the new property test: in the fridge the
  assumption can make the lot read expired, so that answering correction is held to the read WITHOUT
  the assumption (`readsSaferThan` against the record with `historyPurchaseDate` = `purchaseDate`),
  only when nothing else changes; otherwise the truthful answer was refused `unsafe_edit`.
- **Should-fix 1.** `add_pantry_item` `fridgeDaysBeforeFreeze` range is 0 .. (today - bought + 1), and the
  `needs_storage_history` question states it (was 0 .. days since purchase).
- **Should-fix 2.** README known limitation: an app freeze of a chat-thawed lot counts its frozen days
  as fridge days until chat records a move (conservative).
- **Should-fix 3.** A non-safety long-life lot thawed in chat gets `shelfLifeDays` = its fridge life
  (no longer + the days from purchase to the thaw): the estimate is bought date + fridge life (a
  long-frozen lot reads `check`); undoing that thaw is refused (it would drop the warning).
- **`mcp.js`.** add/update descriptions: the add range, the correction question and
  `bought_date_with_move`, the app-route correction first, the thawed shelf life.
- **Tests.** New `test/storage-history-bought-date.node.js`: shared rule (2), chat route (4: the exact
  repro, added-not-replaced, fridge lot expiring, refusals), app route (3), and a seeded property test
  (seed 0xB0A6D7, 6,000 sequences; physical truth with an earlier true bought date, earlier/later
  corrections in chat and in the app, chat and app moves, truthful whole-day answers): never usable in
  the fridge past the true calendar fridge days since the earliest date the bridge was told (an app
  later date retracts only days the history never counted), daysLeft <= limit - those days,
  `fridgeDaysUsed` >= them after every chat freeze and thaw and in the freezer while chat's history is
  current, later chat dates refused, bridge = shared on every read. Updated: should-fix 1 ranges
  (`mcp-pantry-items` malformed-args case, `storage-history` add test), should-fix 3 expectations
  (`mcp-pantry-items` should-fix 1 test). Parity fixture: +80 `-uncounted-` cases (523 -> 603;
  generator additions only, existing lines unchanged; original fixture unchanged) with a Node test of
  their meaning.
- **README.** New "Bought-date corrections" bullet (both routes), add range, thawed shelf life, two
  known limitations (should-fix 2; the app-route assumption), field note on `fridgeDaysBeforeFreeze`.
  `docs/DATA_MODEL.md` (`historyPurchaseDate`) left to the tech lead on approval, as asked.
- **Untested guard.** The comparison against the read without the assumption (mutant M12) cannot fire
  in any reachable state today (the answer only adds days and moves the date earlier, and
  `historyPurchaseDate` is never after the history's own days); kept as a defensive guard.
→ TASK-103 stays `status: review`
## TASK-103 review 4 should-fixes — STRICT review 4 (APPROVE with should-fixes 1-6) (branch: task-103-thaw-history)
Builder: Claude sub-agent standing in for Codex. Base `37af407`; code commit `271f3ea`, then this docs
commit. Small, focused fixes before the merge; no shared-rule (`shared/foodSafety.js`), `app.js`,
`index.html` or `style.css` change.
- **Should-fix 1 (`pantryItems.js`, `unsafeRestoreReason`).** An undo never lowers a recorded count
  (D-094 addendum): `undo_request` of an `update_pantry_item` is refused `unsafe_restore` when a
  safety lot that stays in the same storage would go back to a lower `fridgeDaysUsed` than it has now.
  Repro: chat adds a freezer lot bought today; the app moves its bought date to yesterday; the next day
  chat answers the correction (`boughtDate` = yesterday, `fridgeDaysBeforeFreeze` 2): the undo used to
  succeed and restore 0, now it is refused and nothing is written. Restricted to restores that keep
  the lot where it is (only a bought-date correction changes the count of a lot that stays put):
  without that restriction (mutant M19) the same-day undo of a refreeze or of a thaw that added a
  stint answer is refused too, which the storage-history tests deliberately allow (the refreeze undo
  goes back to the fridge, where the days since `fridgeSince` keep counting; a restored stale copy
  asks again at its next move). An answer of 0 can still be undone: the restored copy reads the
  uncounted days as fridge days again and chat asks again before its next freeze or thaw.
- **Should-fix 2 (`historyStamp.js`, `stampHistoryWrite(next, nowIso, prior)`).** When the stored copy
  already has recorded `fridgeDaysUsed` and a valid `historyPurchaseDate`, the earlier of that and the
  current `purchaseDate` is kept: `historyPurchaseDate` never moves later. A lot with no recorded days
  (or no prior copy: an add into the freezer) takes the bought date as before. `updatePantryItem`
  passes the stored record. Reviewer's sequence: bought D-2 (1 day answered), the app moves the bought
  date to D0, chat thaw: `historyPurchaseDate` stays D-2 (was D0), so when the app moves it back to D-2
  nothing reads as uncounted and the next chat freeze is not asked about days already counted.
- **Should-fix 3 (`inventory.js`, `historyNote`).** A fridge read made stricter by uncounted days says
  so, like the `conflict` note: "; its bought date was moved N day(s) earlier than its storage history
  counts from, and those days are counted as fridge days until the user says how many were".
- **Should-fix 4 (`tests/fixtures/food-safety-parity-history-gen.js`).** The `bought < counted` note
  compared '@-N' strings; it now compares day numbers (`relDay`). Regenerated: 603 cases, 25 `note`
  fields corrected (5 lots x 5 tuples); ids, records and every `expected` value unchanged (checked
  case by case against the previous file).
- **Should-fix 5 (`pantryItems.js`, comment only).** The inner re-check of the answering correction
  (`readsSaferThan` against the record without the assumption) is kept, now commented as a defensive
  guard unreachable by construction (mutant M12, dropping it, survives). The relaxation itself is
  proven necessary by mutant **M11** (keeping only the first comparison): the review 3 property test
  then refuses a truthful answer `unsafe_edit`.
- **Should-fix 6 (README).** Known limitation: uncounted days do not make a freezer lot read
  `unsafe-before-freeze` until it is out of the freezer (the same as an app-frozen lot); they count in
  the fridge read and are asked about at chat's thaw or freeze.
- **README.** "A correction cannot be undone" made accurate (an earlier bought date: never; an
  answering correction that raised `fridgeDaysUsed`: refused; answered 0: allowed); the
  `historyPurchaseDate` never-later rule; the read label.
- **Tests.** `test/storage-history-bought-date.node.js` +3: should-fix 1 (repro refused, nothing
  written; answer-0 control undone and asked again), should-fix 2 (the D-2 -> D0 -> thaw -> back
  sequence end to end, plus direct `stampHistoryWrite` cases), should-fix 3 (label with and without
  uncounted days). Mutants M16 (no undo rule), M17 (`prior` ignored), M18 (no note) each fail exactly
  their new test; M19 (undo rule for every storage) fails two existing storage-history tests.
→ TASK-103 stays `status: review`

## TASK-100 — convert raw to prepared, and cook with deduction, without double counting (branch: task-100-convert)
Builder: Claude sub-agent standing in for Codex (a previous run hit a rate limit before committing;
started fresh). Base `origin/prop041-p2` `7805e11` (TASK-099 and TASK-103 merged). Bridge only: no
`app.js`, `shared/`, `index.html` or `style.css` change; no new stored pantry field.
- **`convert_stock` (new write tool; `src/operations/convert.js`, `src/mcp.js` `convertStockTool`).**
  `consume` 1..10 lines `{ ingredientId, quantity, expectedUnit }` (ids from reads; `duplicate_line`
  for the same lot twice), each through `inventory.consumeStock` on the evolving arrays (consume_stock's
  rules exactly, removal + tombstone at zero); `produce` built by `pantryItems.addPantryItem` (TASK-099
  rules) with `boughtDate` = today, `prepared: true`, always a new lot. One `requestWriteTool` commit
  (`pantry`, plus `deletions.pantry` when a lot is used up); any refusal throws before it (zero writes,
  requestId unspent). Result: `consumed[]` before -> after and `produced { item, prepared, carriedFrom }`.
- **Produce safety (D-094 item 6 + amendment).** `foodType` required and never `cooked`
  (`use_ready_food`). Any input with a fridge limit (shared, name or stored-type clock) makes the new
  lot a safety lot: a non-safety type is `food_type_conflict`. It carries the D-094 clock:
  `fridgeDaysUsed` = the largest days used of any consumed safety input (shared count incl. uncounted
  days; a freezer `produce` uses the count a chat freeze of that input would record, a thawed stint at
  least 1 day, `expired_cannot_freeze` past the limit), `fridgeSince`/`frozenOn` = today, `historyAt` /
  `historyPurchaseDate` via `stampHistoryWrite`. A quick-thawed input passes its `thawMethod` on
  (usable today only; `cook_before_refreezing` for a freezer `produce`). A fridge lot's
  `shelfLifeDays` is capped so its estimate never runs past any input's days left. Last check:
  `produce_not_usable`.
- **Input refusals.** `expired_input`, `input_not_usable` (not usable / unknown; for convert also a
  `check` warning), `cooked_input`, `thaw_first` (raw lot in the freezer), `unsafe_storage` (raw lot on
  the counter), `needs_storage_history` (TASK-103's uncounted-span question, and stale history the
  calendar count does not already cover).
- **`record_ready_food` + optional `consume`.** Same lines and rules, applied in the same write as the
  new batch (`pantry`, `cookedMeals`, `deletions.pantry`); result adds `consumed[]` only when sent.
  Inputs: `expired_input` / `input_not_usable`; `check` and frozen raw lots allowed (cooking). A cooked
  pantry lot (foodType `cooked` or the shared cooked-leftover rule) moves to ready food only with
  `cookedDate` <= its `purchaseDate` (`later_cooked_date`). `mealConsumptions` untouched; without
  `consume` the tool is byte-for-byte the old one. `readyFoodError` now maps `insufficient_stock`.
- **`add_pantry_item` foodType `cooked` -> `use_ready_food`** (`validateAddPantryItemArgs`, so before any
  Firestore access). Tool descriptions updated (add_pantry_item, record_ready_food, undo_request, new
  convert_stock). `pantryItems.js` exports helpers convert.js reuses (no behaviour change).
- **Undo.** No new code: `before`/`after`/`added` of the one commit let `planUndo` restore every
  consumed lot (with its history; `historyAt` kept current) and remove the new lot, or refuse whole.
- **Decisions made (for the reviewer; reversible, none changes the stored shape):**
  1. *Prepared representation.* D-094 item 6's `prepared: true` is the `add_pantry_item` argument; the
     TASK-099 representation (not stored; prepared shelf lives) is reused. No conflict found.
  2. *Days-left carry.* When the new lot's own limit is longer than an input's (1-day crab/mussels/
     clams/pork liver from the ingredient list, or a 2-day ground meat in a lot typed `raw-meat`), the
     literal "largest days used" would read looser than that input. `fridgeDaysUsed` = max(largest
     days used, new limit - fewest days left); it equals the largest days used whenever the new lot's
     limit is the same or shorter. Alternative considered: refusing those conversions.
  3. *No automatic retyping.* A non-safety `produce.foodType` with raw inputs is refused
     `food_type_conflict` (ask the user) rather than silently stored as a raw type.
  4. *Inputs that cannot carry a known clock are refused, not guessed:* cooked, frozen raw (thaw it
     first with `update_pantry_item`), counter raw, stale history (no answer field on convert_stock:
     the message asks the user to check the item in the app or record a freeze, which asks).
  5. *`produce` takes no `printedDate`, `boughtDate`, `fridgeDaysBeforeFreeze` or `confirmNewLot`*; it
     is always a new lot (a lot with carried history is never merged).
  6. *Cooking gate.* `record_ready_food` + `consume` refuses expired / not usable inputs (not in the
     amendment's text for cooking; the conservative reading) but allows `check` and frozen lots.
- **Tests.** New `test/mcp-convert.node.js` (19 tests). Changed: tool lists now 14 tools
  (`mcp*.node.js`, `support/requestIds.js` `WRITE_TOOL_NAMES`, `mcp-request-ids` valid call + mask);
  `mcp-set-quantity` forbidden-name regex allows `convert_stock` (it still rejects any other
  "convert"); tests that registered `foodType: 'cooked'` with `add_pantry_item` (`mcp-food-type`,
  `mcp-pantry-items`, `mcp-review7`, `mcp-review8`) now assert `use_ready_food` and read stored cooked
  lots for the clock; `storage-history.node.js` property tests build a cooked lot with `addLot()`,
  checked field for field against the earlier `addPantryItem` (40 cases, 0 mismatches).
→ TASK-100 `status: review`

## TASK-100 — review rework (branch: task-100-codex-rework)
changed:
  - workers/conversational-bridge/src/operations/convert.js (`convertStock` preserves the earliest hard use-by from every consumed lot in existing `expiryDate` / `dateMode` fields, for fridge and freezer output; best-before stays advisory).
  - workers/conversational-bridge/src/mcp.js (`WRITE_ANNOTATIONS` declares the destructive worst case of `record_ready_food` optional pantry consumption).
  - workers/conversational-bridge/test/mcp-convert.node.js (future-day use-by, multiple inputs, whole undo/refusal, raw chicken and subsequent freeze regressions); test/mcp-consume.node.js and test/mcp.node.js (annotation assertions); bridge README (inherited deadline and annotation behavior).
tests: regression-first targeted run reproduced both must-fix findings; final results in TEST_REPORT.md.
blockers: none
deviations: none; existing stored date fields and request atomicity reused, no shared/app change.
Self review: SELF_REVIEW.md Code Health checklist passes; smallest scoped change, existing calendar validation and readback reused; "Would I ship this?" yes.
QA: applicable AI checks pass by diff/code trace and verification; input validation precedes the single request commit, earliest hard date readback persists through later storage change, undo restores original dates whole. No UI, schema, secrets, app persistence or architecture change; documentation ownership limits respected.
→ TASK-100 remains `status: review`; independent review required, no merge or deployment.

## TASK-101 — done (branch: task-101-apply-changes)
changed:
  - workers/conversational-bridge/src/mcp.js (`applyChangesInputSchema`, `applyChangesTool`, shared `pantryOperationPlan`, preview branch of `requestWriteTool`, batch undo safety and write-scope metadata).
  - workers/conversational-bridge/src/operations/applyChanges.js (`planChanges` folds canonical plans without I/O and retains untouched references; `undoSafetyCurrent` preserves stock undo and refuses unsafe restoration of intervening edits).
  - workers/conversational-bridge/test/mcp-apply-changes.node.js (15 integration/property tests); existing exact tool-list expectations and shared request-id fixture/mask updated to include the fifteenth tool without weakening domain-layer checks.
  - workers/conversational-bridge/README.md (batch arguments, ordered preview/readback, confirmation, provisional preview ids, replay and conservative undo boundaries).
tests: new batch suite exercises all nine tools, 120 seeded differential batches, raw food types x thaw methods, whole rollback, distinct-removal confirmation including convert_stock, schema/auth refusal, request races/replay and exact business-field undo; full results follow in TEST_REPORT.md.
blockers: none
deviations: exact undo means exact business records/history under the existing canonical undo contract: fresh updatedAt/current historyAt, tombstones for removed added records, cleared revival tombstones and existing array-order/version/request metadata behavior. The owner confirmed preserving these stale-write protections; no undo-contract redesign. A lot edited then removed in the same batch is conservatively unsafe_restore, rather than reconstructing its intervening history from a lossy readback.
Self review: SELF_REVIEW.md Code Health checklist passes; canonical validation and result builders are shared by individual tools and batch plans, no duplicated business rules or new stored pantry fields; "Would I ship this?" yes.
QA: applicable AI checks pass by code trace and verification. One guarded atomic request commit, no preview/refusal writes; untouched records excluded from snapshots; raw-food/thaw rules unchanged; no app/shared/UI/import-export/production changes. Documentation scope is the authorized bridge README and task journals; no new human-device verification applies to this bridge-only change.
→ status set to `review` in TASKS.md; independent review remains required. No commit, push, integration or deployment performed by this builder.

## TASK-104 — done (branch: task-104-household-scenarios)
changed:
  - workers/conversational-bridge/test/household-scenarios.node.js (four synthetic household stories through routeRequest and the existing fake Firestore; test-only).
tests: weekly groceries with apply_changes preview/confirmation, staples and counted lots; same-day chicken freeze, later fridge thaw, prepared-raw conversion, cooking with deduction, partial portions and timed leftover expiry; cold-water same-day/next-day safety and refused refreeze; legacy cooked pantry transfer with cook-date guard; bought-date/storage/type corrections, stock undo, replay and stale revision.
blockers: none
deviations: none. No product bug established; no test.todo findings. Global Date and the injected household clock advance together because the canonical consumption writer uses Date for its immutable eaten-at fact.
Self review: SELF_REVIEW.md Code Health checklist passes; existing router, auth fixture and fake Firestore reused, no product safety implementation copied into the tests. Shared semantic verdicts (status, daysLeft, usability) are compared after every step and both read tools preserve the document/request ledger. Explicit expected counts, history and expiry days provide an independent oracle. "Would I ship this?" yes.
QA: applicable AI checks pass; full local app 913/913, bridge 612/612, ledger 13/13; syntax, whitespace and delta secret/debug checks clean. Scenario facts satisfy the closed six-field ledger shape with immutable name/recipe/time snapshots and append-only history. No UI/data-flow/schema changes require documentation or device checks; ownership limits respected.
→ status set to `review` in TASKS.md; independent review required. No commit, push, integration, deployment or production access performed by this builder.

## TASK-107 — operations documentation and historical reconciliation (branch: task-107-bridge-operations-evidence)
changed:
  - workers/conversational-bridge/README.md (operations guidance: cached credentials, qualified containment, explicit known-good version rollback and preserved legacy checklist context).
  - TASKS.md / REVIEW.md / STATUS.md (historical TASK-065 approved-held evidence; TASK-066 qualified evidence and genuine owner-only holds).
tests: no new tests for prose; reviewed runtime is identical to Phase 2 9fbfb92, with bridge 612, app 913 and ledger 13 passing there.
blockers: TASK-066's historical/current production confirmations require owner authorization; no production action attempted.
deviations: none; no source, configuration, dependency or data change. Self-review Code Health and applicable AI QA pass; "Would I ship this?" yes for documentation only.
→ TASK-107 status review; independent review required, no deployment or main merge.

## TASK-108 — release preparation complete, candidate blocked (branch: task-108-combined-release-readiness)
changed:
  - planning/PROP-041-RELEASE.md and planning/PROP-041-RELEASE-SOURCES.md (combined/split assessment, single checklist, Spark-only prerequisites, current vs historical evidence, compatibility/rollback and immutable Git-blob manifest).
  - planning/PROP-041-P1-RELEASE.md (superseded warning; old TTL/secret/smoke/rollback instructions not operative).
  - tests/release-readiness.spec.js (current/prior client field persistence, carried-clock rollback hazard, two retained failing release gates, mocked credential-free smoke).
  - tools/release-readiness-smoke.mjs (explicitly authorized GET-only future asset/auth-metadata verification pinned to immutable Git blobs).
tests: complete npm test 919 passed / 2 genuine release gates failed; bridge 612/612, ledger 13/13; Wrangler4.169.0 offline dry-run passes. No failures waived.
blockers: stale app save loses newer chat stock/history; app/bridge ground-meat safety mismatch. D-090 exception needed for bounded domain repairs; current candidate is NO-GO.
deviations: none. No production source/features, main merge, upload/deploy, inventory mutation, IAM/secrets/billing change. Historical TASK-066 evidence is qualified, not an unrelated redo requirement.
self-review: Code Health passes for preparation artifacts, current runtime is not shippable. AI QA honestly records failed release gates; independent preparation review next, not release approval.
→ TASK-108 status blocked; owner repair-scope decision required, Spark and all release holds preserved.

## TASK-109 — R1 repair ready for independent review (branch: task-109-concurrent-pantry-sync)
changed:
  - app.js (`pantryCloudBaseline`, `mergePantryCopies`, `mergePantryDeletions`, `saveToFirestore`, `loadUserData`, `setupRealtimeListeners`; 172 added / 19 removed lines).
  - tests/concurrent-pantry-save.spec.js (351 lines; 28 real save/load/transaction/realtime boundary regressions, synthetic SDK only).
  - docs/ARCHITECTURE.md and docs/DECISIONS.md (bounded sync flow and D-095 conflict/recovery policy).
  - Pantry now merges against confirmed account-scoped read content instead of choosing whole records by local precedence or timestamps. Coupled stock/classification/date/history fields stay together; disjoint metadata merges. Ambiguous changes stop visibly with both copies retained. Existing export/edit/import flows permit explicit comparison and recovery.
  - Transactions reread every attempt, preserve in-flight edits/deletions, retain explicit and timestamp-only restores, and cannot regress a newer accepted version. Sign-in/realtime cannot bypass reconciliation or apply a previous account's result. Stock/history keeps its coherent timestamp; bridge undo still checks the entire record.
tests: focused 28/28; complete npm test 948 passed / 1 genuine TASK-110 R2 gate failed; ledger 13/13. Original R1 assertion passes unchanged. No failure waived or marked expected in test code.
blockers: no remaining R1 failure; independent R1 review pending. Combined release remains NO-GO for R2 and existing production readiness gates.
deviations: none. Owner's bounded D-090 exception only; no production call, main/deploy push, paid service, schema/ledger change, word-list addition or Phase 3/UX work. Bridge suite/dry-run reserved for integrated TASK-110 candidate because its runtime is unchanged here.
self-review: SELF_REVIEW Code Health passes; "Would I ship this?" yes for the bounded R1 repair subject to fresh review, no for the combined runtime while R2 remains. Applicable R1 AI QA passes; overall release QA is not green. No new handlers/DOM/CSS/persisted fields; persistence guard, normalization, namespaces and MASS_DELETE_GUARD remain intact. Syntax/whitespace clean; only known test-generated screenshots restored.
→ TASK-109 status set to `review`; no commit/push by builder, fresh independent review and integrated verification remain required.

## TASK-109 — STRICT Spec review rework: cache race and offline deletions (branch: task-109-concurrent-pantry-sync)
changed:
  - app.js (`pantryCacheBaseline`, `rememberPantryCache`, `reconcilePantryCache`, `saveToLocalStorage`, `loadFromLocalStorage`, `loadFromFirestore`, `loadUserData`, `saveData`; 38 added / 4 removed lines).
  - tests/concurrent-pantry-save.spec.js (111 added lines; six additional public-boundary cases, 34 total).
  - docs/ARCHITECTURE.md and docs/DECISIONS.md D-095 (review findings, device-cache read baseline, conflict fallback and offline deletion capture).
  - The newest cache is reconciled after awaited cloud reads and before local overwrite. Independent edits merge; conflicting memory/cache copies remain separate with visible refusal. A conflict does not fall back to overwriting late memory edits from the cache. Identical-stock cache copies retain authored restore timestamps without choosing a timestamp winner for different stock/history.
  - saveData records disappearance tombstones before local persistence while offline or pre-cloud-ready; reconnect captures removals before reconciliation. Existing tombstones survive browser restart and MASS_DELETE_GUARD remains conservative.
tests: focused 34/34; full npm test 954 passed / 1 unchanged genuine R2 failure; ledger 13/13. Both independent review repros went red then green. A related-suite restore regression was fixed with its existing assertion unchanged, then passed alone and in the final complete suite.
blockers: no remaining reproduced R1 failure; fresh independent review required again. R2 and all production release holds remain in force.
deviations: none; no persisted schema/key, word list, framework, feature/UX expansion, production access, commit/push, main merge or deployment. Previous review/evidence entries remain historical, not claims that the rejected candidate passed.
self-review / AI QA: Code Health passes; helpers referenced, no dead/debug code or new handler/DOM/CSS, new state records actual read baselines only, cloud read-before-write and dual persistence retained. Syntax and whitespace pass. "Would I ship this?" yes for bounded R1 rework subject to fresh review; combined runtime remains NO-GO because R2 is still a real failing gate.
→ TASK-109 returned to `review`; parent owns the next pinned candidate commit and fresh review.

## TASK-109 — second STRICT Spec rework and coordinator probes (branch: task-109-concurrent-pantry-sync)
changed:
  - app.js (`loadFromFirestore`, `loadUserData`, `rememberPantryCloud`, `pantryReadVersion`, `ownTombstone`, deletion dictionaries and filters; 62 added / 25 removed lines against reviewed candidate 1e84913).
  - tests/concurrent-pantry-save.spec.js (173 added lines; 12 additional public-boundary cases, 46 total).
  - docs/ARCHITECTURE.md and docs/DECISIONS.md D-095 (common load acceptance, account cancellation, own-key dictionaries and causally obsolete reads).
  - Every cloud-read outcome passes pantry acceptance, including empty/error/conflict and unavailable SDK. Fallback preserves reconciled pending pantry; unresolved conflict cannot become an initial cloud seed. Compatible confirmed-empty additions persist through saveData before asynchronous seeding. Obsolete account continuations stop before fallback/readiness changes.
  - Prototype-free marker/ID dictionaries and ownTombstone reads preserve ordinary string IDs without inherited phantom deletion markers; JSON/namespaces/mass-delete semantics remain unchanged.
  - Confirmed account baselines now remember their actual existing root version in memory. A delayed older document cannot replace a newer accepted baseline; an old empty reply cannot seed after a causal advance during its await. Device cache versions are not authority for this decision.
tests: focused pantry/namespace 68/68 (46 pantry cases); complete npm test 966 passed / 1 unchanged genuine R2 failure; ledger 13/13. Empty/error overwrite, account-version reset, prototype IDs and stale existing/empty read probes were run red then green. Original release assertions remain unchanged.
blockers: fresh independent R1 review required again; R2 and all production release holds remain real blockers. Earlier reviewed candidates and intermediate runs remain historical evidence.
deviations: none. Coordinator's prototype-ID and asynchronous-ordering probes were confirmed reproductions within R1; no additional feature/protocol, durable schema/key, ingredient list, paid service, production operation, main/deploy change or builder commit/push.
self-review / AI QA: final Code Health and scoped AI QA pass; existing global architecture/helpers reused, no unused/debug code, no new handler/DOM/CSS or persisted field, dual persistence and actual-read guard retained. Syntax and whitespace pass. "Would I ship this?" yes for the bounded R1 candidate subject to fresh review; the combined runtime remains NO-GO for R2. Generated task-079 screenshots restored only after verification.
→ TASK-109 returned to `review`; parent owns the pinned candidate commit and fresh independent review.


## TASK-110 — done (branch: task-110-shared-ground-safety)
changed:
  - shared/foodSafety.js: moved the accepted bridge name classifier/normalization/context engine into the frozen shared source without new ingredient words. Ground evidence survives a stricter variety-meat match; pantryFridgeSafety takes the shortest accepted/default clock before dry-goods classification. Existing history/printed-date and ready-food rules remain in their respective paths.
  - workers/conversational-bridge/src/operations/nameSafety.js: ESM facade retains public name APIs; registration/move and stricterNameClock guards use the unchanged default baseline. DB_DERIVED_RULES initializes after INGREDIENT_DB through that baseline, avoiding a shared-engine initialization cycle.
  - shared/foodSafety.js and workers/conversational-bridge/src/operations/pantryItems.js: private signal/availability factoring reuses one algorithm for public governing reads and purpose-named write-guard baselines. pastStricterLimit preserves prior refusals and legitimate earlier-date corrections as the public ground read tightens.
  - tests/fixtures/food-safety-parity-ground.json, tests/ground-meat-safety.spec.js and workers/conversational-bridge/test/ground-safety.node.js: 78 literal matrix rows plus intersection, parser-boundary and ready-food controls; browser 9 tests and bridge 80 tests. Existing ground-related bridge setup expectations now assert the tighter common rule; actual write/refusal/undo/dedup expectations remain intact, with stronger complete-history conflicting-type refusal coverage.
  - docs/ARCHITECTURE.md and docs/DECISIONS.md: D-096 explains the bounded shared-ground repair, default write-guard baseline, initialization order and equivalent browser-safe occurrence context checks.
tests: full npm test 976/976; full npm run test:bridge 692/692; focused app/parity/release 22/22; focused write/type/normalization 81/81. Original release-readiness.spec.js R2 assertion unchanged. See TEST_REPORT.md for red/green and early failures.
blockers: none within implementation; parent retains final integrated Worker/ledger/dry-run/manifest and fresh independent review gates.
deviations: only owner-authorized necessary pantryItems write-guard support; no new word list, schema, app.js/R1, UX, production/cloud access, billing, commit, push, branch switch or deployment. Documentation checker reports 112 warnings versus 94 baseline; all 18 additions are proved shared/Worker identifier false positives outside its app-only scan scope, not a claimed checker pass.
self-review / AI QA: Code Health passes; would ship this bounded implementation: yes, subject to required independent and release gates. No duplicated algorithm, speculative config/state/dependency, dead/debug code, unescaped markup, persisted shape or new UI path. Actual ready-food defaults and ledger facts remain unchanged. Syntax/JSON, whitespace, delta secret patterns and decision pointers pass. Known generated task-079 screenshots restored. Runtime source froze before complete suites; subsequent source edits only corrected comments. Parent owns the final source pin.
→ status set to `review` in TASKS.md; independent review required, not self-approval.

## TASK-110 - descriptor intersection and resumed verification (branch: task-110-shared-ground-safety)
changed:
  - shared/foodSafety.js reuses its existing ground/minced descriptor as evidence only, preserving the stricter accepted variety-meat rule for Ground liver, Minced liver and cooked/leftover pantry variants without adding words or changing raw-name classification.
  - tests/fixtures/food-safety-parity-ground.json adds four literal 1-day intersection cases; D-096/architecture explain the common occurrence rule.
tests: resumed complete npm test 976/976; complete bridge 696/696; serialized ledger 13/13. Earlier 976/692 counts are intermediate, superseded by this source verification after the cancelled builder run. See TEST_REPORT.md.
blockers: independent review and final release gates remain; no implementation test failure.
deviations: none; no source edit during resumed complete tests, no commit/push, main merge, production/cloud operation, deployment or paid service. Only known generated screenshots restored.
self-review / AI QA: Code Health clean, common algorithms reused, no new persisted state/schema/UI/dependency or word list; original release assertions and R1 source unchanged. Syntax/whitespace and 117 decision pointers pass. Docs checker remains 112 warnings with verified scope limitations, not a claimed pass. Would ship this bounded repair subject to independent review; live/device checks unclaimed.
-> TASK-110 status review; parent pins source and obtains fresh independent review.


## TASK-109/110 — integrated release preparation, held
Both bounded repairs independently accepted at runtime895022f; exact asset/Worker manifests, rollback floor, compatibility/smoke procedures and remaining owner/operational gates consolidated in planning/PROP-041-RELEASE.md. Source/tests remain reviewed; smoke runtime reference pinned. Production verdict NO-GO pending actual access/config/capacity/permission/backup/rollback/policy/release gates. Spark remains mandatory, no paid service, production inventory mutation, main merge, deployment, Phase3 or UX implementation.


## TASK-108 — release execution preparation checkpoint (held)
Existing Wrangler account access restored through encrypted device OAuth; no API token created. Consolidated checklist now records live metadata capture, private canonical backup/offline round-trip, minimal IAM create/get/update readback, capacity concern, REST dependency limitations and explicit approved-only containment. TASK-108 blocker reconciled; both accepted repairs remain closed to development. Runtime unchanged from 895022f. No main merge, Worker upload/deploy, secret retirement, paid service or production inventory write.


## TASK-108 — Free-plan confirmation and isolated capacity preparation
Owner confirmed Workers Free. Prepared private synthetic-only edge cost-screen artifact, gated fixed100/1000-row inventory/heavy-preview scenarios, fake-only transport and denied fallback network; no production configuration/data/credentials included. Offline bundle and local Node/workerd smoke pass, zero mock writes. Fresh independent Codex isolation review PASS with overhead/coverage qualifications. Proposed temporary Worker name read-only GET404/10007; recheck before any approved creation. No cloud upload/deploy or production mutation.


## TASK-108 — approved temporary edge test completed and cleaned up
Executed owner-approved single synthetic Worker exception:81serialrequests,33scenario200,1ungated404,47resource-limit503. Temporary Worker disabled/read back, DELETE200 and settings404/10007 verified; production deployment metadata unchanged. No production writes/billing/IAM/main change. Synthetic overhead and missing tail connection prevent production CPU attribution; adaptive GraphQL79requests/47errors qualified against client81. Independent execution/cleanup review PASS. Local attribution and smaller core-only diagnostic prepared, independently reviewed; new cloud execution requires approval. Accepted runtime unchanged.


## TASK-108 — focused safety capacity diagnosis and proposal
Owner authorized second40-request test and additional bounded isolated Free diagnostics. Focused core completed40requests (39authorized200,1expected404); disabled/deleted and404/10007 verified; production deployment metadata unchanged. Delayed adaptive metrics account40requests with group CPU medians17.583–28.532ms, p99 30.526–34.936ms (schema-confirmed microseconds). Repeated per-lot safety evaluation identified and independently reviewed; smallest shared one-evaluation proposal recorded, no runtime implementation or feature work. Production remains NO-GO.


## TASK-111 — reviewed capacity repairs; production blocked (branch: prop041-release-repairs)
changed:
  - shared/foodSafety.js (combined evaluation and synchronous bounded primitive reuse)
  - bridge inventory/applyChanges (reuse scope without retained lot verdicts)
  - bridge mcp.js (static schemas with fresh authorization contexts; unchanged-body tool responses with SDK operation completion)
  - bridge householdDay.js (validated bounded formatter instances, no cached day/offset)
  - four Node regression suites and immutable safety/MCP baseline oracles; D-097 and architecture/retention documentation
verification: app976, finalbridge721, ledger13, recipeWorker9 pass; fresh independent safety/MCP/calendar/streaming reviews pass. Original streaming await-commit regression717/718 was fixed without weakening its existing assertion. Final Worker dry-run1859.19KiB/gzip347.63KiB;121 decision pointers pass. Docs scanner117 warnings vs112 baseline: five added references to four actual shared/Worker definitions outside scanner scope; not claimed PASS.
blocker: final bounded read-only Free test35requests reproduces HTTP503/Error1102 on the31st valid1000-lot read; independent architecture NO-GO. Stop individual tuning and choose compute placement or bounded workflow architecture.
safety: all temporary Workers removed; production settings/subdomain/deployments unchanged; no production inventory writes, main merge, deployment, paid service, new permission, Phase3 or UX implementation.

Supporting CI change: full checkout history for existing immutable compatibility references; no test assertion change or new production trigger.

## TASK-112 — diagnostic checkpoint (branch: prop041-release-repairs)
changed:
  - Private disposable SQLite Durable Object proof and tracked qualified results in planning/PROP-041-DO-PROOF.md. No application/runtime source changes.
tests: isolated cloud53/94 PASS; independent preflight/result review PASS for functionality and teardown.
blockers: DO CPU telemetry empty; architecture selection and integrated release capacity remain open.
deviations: none; no permanent resources, production writes, merge or production deployment.
→ status set to blocked in TASKS.md; no release acceptance inferred.

## TASK-113 — development checkpoint; MCP held (branch: prop041-release-repairs)
changed:
  - Bridge public entry delegates unchanged requests to SQLite BridgeCompute, fresh auth context, maxRetries0 and sanitized503 without fallback.
  - Six delegation regressions and deployment declaration; D-098 documents canonical Firestore and app independence.
tests: bridge727PASS; fresh independent source/subsetreviewPASS; boundedcloud70/94PASSwithcleanup.
blockers: validlegacybatch exceedsFreeexternalrequestbudget; DOCPU/memoryunproven.
deviations: none;MCPheldseparately,no productiondeploy/merge/datawrites/paidservices.
→ status set to blocked in TASKS.md.

## TASK-114 — app candidate checkpoint (branch: prop041-release-repairs)
changed:
  - Approved four primary destinations over existing section IDs/domainactions; directfood/cooking/logging and editableKitchenstock, libraries and mealprep retained.
  - Mandatoryexpiry cannotbeacknowledgedaway; liveInstant/Home stockrefresh, explicitswapnotes and directCookedconfirmation reuseexistingguards.
  - Cachev6 and realupdate/offline/repairedrollback regression; immutabletest-onlybridgehelper keepsMCP deploymentindependent.
tests: development985PASS beforefinalsmallaction/orderbundle; focused27PASS/daily12PASS/ledger13PASS; finalapp-onlyartifactgatepending.
blockers: productionapproval/writerwindow pending finalartifactverification; MCP heldseparately.
deviations: none; no productioninventorywrites/mainmerge/deploy/paidservices.

TASK114safetyextension: reject hard-expiredstaples beforestock-levelavailability/purchasemergeshortcuts; preservebestbeforequalitychecks, oldlotidentity/freshpurchase separationandundo. No dates/thresholds/words/schema changed. Historicaloraclefixesareexplicitnarrowexpectedavailabilitydeltas, notwholesaleregeneration. Rollback floor retainsnewguards.


## TASK-117 — V2 capacity stage (branch: v2/conversational-inventory; task remains open)
changed:
  - Recovered integrated8b32fd8 rather than older MCP on main; retained released app runtime and accepted five navigation smoke corrections.
  - requestIo request-local token/user/projection sharing, enrolled ledger batch reads and guarded mutation scheduling. Independent no-op records use per-write batch outcomes; user-data changes retain atomic CAS commits.
  - batchGetRequestDocuments and batchCreateRequestRecords reject malformed/ambiguous wire results following independent review.
  - Independently reviewed splitStock and setReadyFoodStorage pure plans; no MCP tool integration claim yet.
tests: independent bridge772pass; focused29pass; domain16pass plus adversarial conservation/safety probes.
blockers: real Free network proof and full workflow wiring/release verification remain open.
deviations: no production changes; root-task status stays codex until entire V2 acceptance is complete.
## TASK-117 — release evidence and consent correction (branch: v2/conversational-inventory)
changed:
  - workers/conversational-bridge/src/oauth.js: consentPage describes existing seventeen-tool write authority accurately; scope enforcement unchanged.
  - workers/conversational-bridge/test/mcp-auth.node.js: assert read-only, write-only and combined consent authority, rejecting obsolete append-only wording.
  - release records: independent source/cloud evidence, qualified resource limits, exact versioned REST-secret retirement order, TASK118 hold.
tests: bridge775/775; focused OAuth20/20; independent consent review PASS and existing cloud proof applicability confirmed.
blockers: TASK118 ready-food synchronization repair and final integrated release gates; production unchanged.
deviations: none; no new feature, permission, infrastructure or production action.

## TASK-118 — ready-food synchronization repair (branch: v2/conversational-inventory)
changed:
  - app.js: confirmed cloud/cache baselines preserve storage/count/fact updates across transactions, loads, listeners, retries and pending saves; ambiguous copies fail visibly.
  - app.js: validate combined final-serving facts before missing-row handling; reject unknown competing fact sets before writes; retain unrelated historical collision quarantine and confirmed-tombstone restore intent.
  - sw.js: meal-prep-v8-v2; tests verify exact repaired shell can be reinstalled with fresh cachev9 while preserving ready food/facts offline. Oldv7 is not the V2 sync rollback floor.
  - tests: twenty actual-app sync regressions, approved correction of two obsolete timestamp-choice assertions, original safety/pantry/ledger assertions unchanged.
tests: full app1013/1013,bridge775/775,ledger13/13; original actual-save probe and sealed canonical backup compatibility pass; fresh independent final Spec recheck pending.
blockers: final independent acceptance and release preparation; no production changes.
deviations: first review found three missing cases despite green suites; red/green evidence retained. Root fixed genuine restore regression and stabilized duplicate fixture rather than relaxing assertions.
→ status set to review in TASKS.md; owner production approval remains mandatory.

## V2 development reconciliation — main9921ff7 retained

Merged published app history into the V2 development branch only. Conflicts retain independently
reviewed repaired runtime and current V2 contracts; all runtime/test/config bytes match the
pre-merge candidate exactly. Accepted production screenshots/manifests and owner checklist/history
are preserved. TASK114/115 statuses now reflect completed approved publication rather than queued
work; no implementation or deployment repeated. Production/main refs and household data unchanged.

## V2 final release preparation — D-102

Permanent owner decision: retire legacy REST during controlled release only after dependency,
candidate OAuth and compatible rollback verification; retain if uncertain, never repeat policy
question. Verify OAuth before removal and preserve the same-lifecycle pre-retirement version.
Hosted workflow1013candidate/155published-app PASS,4existing skips. Documentation only; no main
merge, deployment, token revocation or inventory write.

## TASK-119 — bounded ready-food failure diagnostics
changed: readTool records only fixed tool/stage/category on non-auth read failure; response,
  authentication, safety and persistence unchanged. No error text, stack, credentials or food data.
tests: focused4/4,bridge779/779,app1013/1013PASS; fresh independent diagnostics reviewPASS.
blockers: original production failure not yet isolated; exact snapshot/source/bundle SDK replay
  reads both collections successfully. No OAuth reconnection or data repair proposed.
deviations: diagnostic support only, not claimed as a fix. REST token retained under D-102.

## TASK-119 — accepted live reads and removed temporary instrumentation
changed: restored the exact approved Worker runtime and removed its diagnostic-only tests;
  actual same-lifecycle production version restore verified with bindings/namespace retained.
tests: restored bridge775PASS; earlier app1013/ledger13PASS; independent rollback auditPASS;
  owner live post-rollback reads and zero-write previewPASS without reconnection.
blockers: none for current accepted workflows. Initial read failure cause remains unknown;
  D102 token retirement deferred because historical-usage403 prevents dependency clearance.
deviations: investigation did not identify a reproducible functional defect; no permanent fix
  claimed, no household data repair or fabricated consumption, no unrelated development/V3.

## TASK-120 — integrated read capabilities and review repairs (branch: v21/authoritative-data-access)
changed:
  - knowledge.js fixed masks/projections, stable-ID detail and bounded snapshot pages for recipes,
    flavors/prepared stock and shopping; requestIo reuses fixed readers only within one exchange.
  - shared/shoppingRead.js reuses existing matcher, grocery and statedMinutes behavior with app
    wrappers; index.html/sw.js coordinate script loading and a fresh cache generation.
  - Independent Spec/Standards findings repaired with unknown-time preservation, stored guidance,
    amount-field whitelist, adaptive whole-record pages and bounded derived pantry examples with
    exact counts/completeness. Existing17tools retained unchanged; ChatGPT owns reasoning.
tests: root app1013, bridge793, ledger13, recipe-import9PASS; five regression-first failures now
  pass; frozen app parity and six cross-tool question transcripts included. Syntax/diff/131decision
  checksPASS. Synthetic-only, no household writes or private cookbook fixtures.
blockers: fresh re-review and final isolated Free capacity/cleanup pending; no release GO yet.
deviations: none; no UI/engine/database, main merge, production deployment or token retirement.

## TASK-120 — approved development candidate (branch: v21/authoritative-data-access)
changed: final typed grocery projection rejects malformed source fields before arithmetic/output;
  release manifest/checklist and qualified capacity evidence freeze runtime f856999.
tests: app1013/bridge794/ledger13/import9PASS; independent source37PASS and artifactGO;
  actual isolated Free25casesPASS,39/40total diagnostic requests, complete responses consumed.
blockers: none for technical candidate. Production held for final approval, fresh backup,
  inspected compatible rollback and authenticated production acceptance.
deviations: memoryOAuthKV/numericCPU-memory and namespace cascade qualifications documented;
  all temporary Workers deleted, production unchanged, D102 REST retained. No further features.
→ status set to `approved` in TASKS.md after fresh independent reviews; release remains held.

## TASK-121 — safe release candidate without P4 (branch: perf/task-121-safe, from perf/task-121-baseline)
changed:
  - Ported from perf/task-121 (c518a6d..011657b) onto the 0679ca8 device layout:
    - **P1:** bounded, frozen shoppingRead memoization; Intl formatters keyed by options and the
      resolved time zone (G6).
    - **P2:** idle-write skip on a canonical household signature (recipe photos excluded); every
      retry, online and explicit saveData path is kept.
    - **P3:** write-free freshness clock (timer, visibility/focus, local midnight).
    - **P5:** lazily rendered secondary screens.
    - **P7:** cook-matching, pantry-evaluation and recipe-template reuse.
    - **P6:** async Firebase module with ready/unavailable events, on-demand chart.min.js,
      cache-first service worker with background revalidation, per-asset SHA-256 manifest verified
      at install (CRLF-normalised, tools/update-shell-manifest.mjs), font-display: swap.
  - **P6 boot:** startFirebaseHousehold wraps the unchanged 0679ca8 auth callback, and
    startLocalHousehold is the unchanged 0679ca8 no-SDK branch. Device writes before the first
    auth callback are refused ("Still loading your data"), because the async SDK widens that window.
  - **Sync fixes (no per-uid slots):**
    - **R1/F1:** dataVersion advances only after every post-commit merge succeeds, and
      transaction-merged remote fields reach live state.
    - **F5:** snapshots that arrive during a save are parked and delivered after it.
    - **G5:** a same-version confirmed pantry change is applied and retained.
    - **H6:** a conflicting pantry save refreshes unrelated committed lots.
    - **H6b:** a lot added by another device is shown during a pantry conflict.
  - **F3:** auth session counter. Confirmations are dismissed on account change, and the
    restore/clear/import/add-store/profile continuations are bound to the opening session.
  - **Account deletion:** session checked between each await before user.delete(). After delete
    the 0679ca8 tail is kept, and the signed-out session starts first.
  - **R6/F8:** the Cook search input stays mounted during a background refresh, and Cook renders
    once per refresh.
  - **tools/perf:** ported 011657b's harness fixes (SDK routed instead of an index.html rewrite,
    LF text, idle measured before input).
  - **Not ported (D-104):**
    - per-uid cache slots;
    - the uid-tagged saved-copy preview and its edit guard;
    - mealPrepLastAuthUid;
    - legacy migration and mealPrepUnverifiedLegacyData;
    - the Cache Storage pending store;
    - quota eviction;
    - H5/H5r guest-import changes;
    - the household read timeout;
    - storage-event cross-tab revocation;
    - listener metadata filtering;
    - the P4 #sync-status role/mobile rule.
tests: see TEST_REPORT "TASK-121 safe release candidate". New tests: tests/task-121-upgrade.spec.js
  and tests/performance-rework.spec.js; tests/performance-startup.spec.js was extended.
blockers: none for review. Warm-start target missed by design (P4 withdrawn).
deviations: whole-commit cherry-picks of the clean early commits keep their Codex author.
  No Worker/MCP/rules/schema/bridge-contract or food-safety rule change.
  No push, merge, deploy or production access.
→ status set to `review` in TASKS.md.

## TASK-121 — service worker serves only the app page (Claude coordinator, 2026-12-07)

- `sw.js`: the navigation handler served the cached app for every page in scope (`tests.html`,
  prototypes, evidence images opened directly). It now answers only the scope root and `index.html`
  from the shell cache; other pages load from the network, as in `0679ca8`. Found by the safe
  candidate's independent review (should-fix 1). The shell manifest is unchanged (`sw.js` is not in it).
- `tests/app-shell-update.spec.js`: new test — after install, `/other.html` loads its own page and `/`
  still loads the app.

## TASK-121-SW-SCOPE-TESTS — service worker scope tests (autopilot, 2026-12-09)

- `tests/app-shell-update.spec.js`: 5 new tests. Four cover {root, `/Meal-Prep/` subpath} x {plain URL, query string}:
  install v1, update to a synthetic v2, check the registration scope, that the new cache exists and nothing
  is left installing/waiting, that online and offline launches of the scope root and `index.html` (with
  and without a query, including a bogus `shell=` param) load `app.js?shell=<v2>`, that cached assets match
  v2, and that only the v1/v2 caches remain. One more checks a sibling page in the subpath scope is not
  replaced by the app shell. No bug found. No app code, sw.js, config or package changes.

## TASK-121-ROLLBACK-TEST — rollback test to 0679ca8 (autopilot, 2026-12-10)

- New `tests/task-121-rollback.spec.js`: a returning client on the released TASK-121 shell saves synthetic
  recipe and pantry data, the local server then serves `0679ca8` (read from git objects), and the worker
  is updated. Checks: only the `0679ca8` cache (`meal-prep-v10-v21`) remains, nothing is installing or
  waiting, the page loads plain `app.js` whose bytes and cached assets match `0679ca8`, every localStorage
  key written by the released shell survives, the recipe and pantry data read back unchanged in memory and
  in `mealPrepAppData`, and an offline reload on the rolled-back shell shows the same data. No bug found.
- No app code, sw.js, config or package changes.
## TASK-122-CHRONA — ChronaSense performance architecture study (autopilot, research only)

- Added `planning/TASK-122-CHRONASENSE-STUDY.md`: per area (account-scoped cache, startup from cache,
  write queue/offline replay, conflict handling, service worker, diagnostics) the ChronaSense mechanism
  (snapshot file and function names), a fit verdict for Meal Prep and the reason.
- Key findings: per-account key scheme with owner-checked writes and a bind generation fits; ChronaSense
  quarantines unscoped keys forever (loses unsynced legacy data in Meal Prep) and has no signed-in
  cache-first startup, so it does not validate TASK-121 P4; its journals, endpoint and RTDB
  transactions do not fit D-001/Spark.
- No app code, docs outside this task, or ChronaSense files changed.
## TASK-122-FEAS — feasibility study of the TASK-122 performance targets (branch: auto/TASK-122-FEAS, autopilot)

- Added `planning/TASK-122-FEASIBILITY.md`: target x condition matrix (auth state, first visit/cold/warm/offline,
  desktop vs 4x CPU phone, fast / 9 Mbps / slow 4G), dominant cost per failing cell, and the data-integrity limits.
- Added `planning/perf-feasibility/`: `feas.mjs` (condition-matrix harness over `tools/perf` fake Firebase and
  household fixture), `run-matrix.sh`, raw JSON/logs for every cell, profile and hotspot outputs, two reproduction runs.
- No change to `app.js`, `sw.js`, `index.html`, `style.css` or `tools/perf`. Synthetic data and loopback only.
- Headline: signed-in startup is gated on auth restore plus the cloud read (usable == cloud-ready in every signed-in
  cell), so warm < 500 ms and phone cold < 2 s need a local-first architecture change; zero idle saves and desktop
  cold < 2 s are already met.

## AP-MP-20261211-012 — Recipes header wraps on phones (branch: auto/AP-MP-20261211-012, autopilot)

- `style.css` (max-width: 768px `.header-actions`): replaced the non-wrapping hidden-scrollbar scroller with a wrapping row; `#add-recipe-btn` is ordered first and takes a full-width line, other buttons share the rest. Only the Recipes tab uses `.header-actions`. Desktop rules unchanged.
- Added `tests/recipes-header-mobile.spec.js` (360px, 390px, desktop 1280px).

### AP-MP-20261211-012 rework round 1
- Reverted `feature-evidence/task-114/*-390.png` to origin/main versions (they had been regenerated by running `tests/final-daily-mobile.spec.js`, unrelated to this task). Branch now touches only `style.css` and `tests/recipes-header-mobile.spec.js` plus evidence docs.
## AP-MP-20261211-013 — expiry banner tap targets (branch: auto/AP-MP-20261211-013, autopilot)

- `style.css`: `.freshness-banner-view` and `.freshness-banner-close` get `min-height/min-width: 44px` with negative
  margins so the banner's visual height stays the same. New `tests/banner-tap-targets.spec.js`. No app.js/index.html change.
## AP-MP-20261211-017 — ROADMAP Known Issues cleanup (branch: auto/AP-MP-20261211-017, autopilot)

- Removed the "release-hardening.spec.js ... fails on Sundays" Known Issue; fixed by TASK-105 (page clock pinned to a Wednesday in that test).
- Kept and reworded "Grocery row is a 33px tap target on phones": measured 33px rows, so it is still open. The task's premise was wrong: the `var(--space-16)` and 12px 10px padding rules are overridden by the later `padding: 5px 6px` dense rule.
- Docs only; no app or test code changed.
## AP-MP-20261211-020 — tab-switch cost findings (research; no app code change)

- Added `docs/PERF_TAB_SWITCH.md`: per-tab self-time hotspots (mobile and desktop, 3 runs), script vs style/layout split,
  ranked fix list with estimated gain, risk and Hard Rule surface, and proposed follow-up tasks (not built).
- Added `docs/perf-tab-switch/`: `tab-hotspots.mjs` (per-tab harness derived from `tools/perf/profile.mjs`; reuses its
  server, fake Firebase and household fixture), raw `tab-hotspots.json` / `.log`, and the stock `profile.mjs --hotspots` log.
- Headline: mobile Recipes about 85 ms script plus about 515 ms style/layout of 8,496 nodes; Fridge about 120 ms script
  plus about 95 ms layout.
- No change to `app.js`, `sw.js`, `index.html`, `style.css` or `tools/perf`. Synthetic data, loopback only.
## TASK-122-ARCH — TASK-122 architecture design (branch: auto/TASK-122-ARCH, autopilot)

- Added `planning/TASK-122-ARCHITECTURE.md` (design only; built on the reviewed `auto/TASK-122-FEAS` feasibility
  study and `auto/TASK-122-CHRONA` ChronaSense study). Covers: P0 cross-account contamination (one owner-tagged
  slot per account and for guest, owner-checked writes, single `bindOwner()` step with a generation token);
  household phases with read-only `account-reading`; one-time legacy claim with 0679ca8 semantics, transitional
  legacy mirror and roll-forward re-claim; explicit guest-data offer; offline replay without a new queue; account
  switching with saves in flight; MCP stale-save merge and tombstones; hanging-save deadline; food-safety labelling
  of cached data; service-worker interaction and rollback; Recipes/Kitchen render track; redacted diagnostics.
- Target verdicts per condition citing the feasibility study; finding map for R1-R6, C1-C3, F1-F8, G1-G7, H1-H6,
  H5r, H6b, U1-U6, T1 and the TASK-121 final-review should-fixes; D-104 conditions; release A/B/C plan with
  rollback; proposed task split T0-T15 (not queued); owner decisions O1-O5.
- No change to `app.js`, `sw.js`, `index.html`, `style.css`, tests, Worker or docs/.

## TASK-122-ARCH rework round 1 (branch: auto/TASK-122-ARCH, autopilot, review R20261210T165617Z-312f4d)

- `planning/TASK-122-ARCHITECTURE.md` §14.1 (new): item-by-item table for every entry on D-104's "Not ported"
  list, stating whether it returns (slots, read-only guard, device-owner hint, legacy claim, clean-only eviction,
  guest offer and `storage`-event trigger do, in changed form), how it differs, and which round 1-5 / U-series
  failure the difference prevents. §0 item 8 and new owner decision O6: superseding D-104 needs a new decision
  entry approved by the owner before T1. Replaced the inaccurate "withdrawn machinery is not reintroduced" claim.
- §8.3/§9: re-claim into a non-empty slot is a merge (`unionByIdLWW` with tombstones, pantry/ready three-way
  against the slot baseline, weekly plan not overwritten), never a replace; every mirror write first re-claims an
  unclaimed old-build write (`mealPrepAppData.lastSaved` > `mealPrepLegacyMirrorAt`). Both cases plus the
  interactive-sign-in case added to §8.4 and to T2/T9 scope.
- Should-fixes: claim/re-claim only to the page load's first auth callback (§8.2); P0 refusal during
  `account-reading` stated as an intended change from main (§4.2); stalled-SDK fallback moved to Release A/T2
  (§4.6, §15); §13 desktop estimate labelled as from FEAS §5 item 1; §6.3 `storage` event revokes, never grants.
- No change to app code, tests, Worker or docs/.


## P0-20261213-PANTRY-SYNC — Option A (branch: t3/narrow-pantry-sync)
changed:
  - app.js: restore production recipe timestamps, household replay/union and photo payload/IO policies; remove broad household adoption/baseline/pending-photo machinery (30 added, 323 removed versus fe64a03).
  - Preserve pantry/ready baselines, pairing, cache atomicity, account/read-before-write gates, immutable facts, tombstones and parking/resolution. Retain sign-in ordering and visible cache-write failures on both listener paths.
  - Photo IO stays after sign-in reconciliation: restoring production's await lost an offline pantry edit across two saves; regression reproduced first and now passes.
  - sw.js: regenerate shell manifest for app bytes. No index.html/style.css/Worker/shared changes.
  - tests: two new app-interface regressions (mobile viewport, repeated saves/reopen); restore recipe-edit-preservation exactly to production. Explicitly defer 21 recipe/photo test declarations (26 expanded cases); preserve complete original source and round-24 findings in planning/P0-DEFERRED-RECIPE-PHOTO-ROUND24.md and its adjacent source archive.
  - docs/DECISIONS.md D-106 and planning/P0-OPTION-A-COMPATIBILITY.md: source mapping and shared-invariant exceptions.
tests: npm test 1152 passed / 26 deferred / 0 failed; focused sync/compatibility within it 145 passed; bridge 796, ledger 13, import 9 passed. Node syntax and diff checks pass.
blockers: independent review, today's actual MCP/mobile readback, secured backups and final release approval remain root/owner gates; no production acceptance claimed.
deviations: no whole-commit revert; photo IO ordering and shared sign-in guards retained for pantry safety. No push, merge, deployment or production writes.
→ status set to `review` in TASKS.md


## HOME-20261218-COMMAND-CENTER — blocked before implementation
changed:
  - TASKS.md: assigned Home task status set to blocked. No application code changed.
blockers: Required existing browser amount/use/undo/thaw workflows are absent from prepared base 280c782 (which includes released PR17 runtime). `useCookedPortion` immediately records one immutable consumption fact without an amount prompt or undo; `setCookedStorage` directly assigns storage without a thaw prompt; `updateCookedDate` directly changes the date. Wiring these handlers into the proposed Home actions cannot satisfy the required safety behavior. The UI-only contract forbids implementing a replacement mutation engine or changing shared safety. Root notified; domain workflow scope or revised acceptance is required before implementation.
tests: none — stopped at Definition of Ready / domain-workflow constraint; no runtime changes to verify.
deviations: no Home implementation, screenshots or completion claim; independent review and production gates remain pending.

## HOME-20261218-COMMAND-CENTER - implementation ready for review (branch: t3/home-command-center-1)
changed:
  - app.js: Home Your food exposes complete ready-food results plus canonical pantry and prepared stock; retained ready-food ranking, balance hints, existing one-tap controls, safety attention, library/navigation and secondary content. Added view-only type/location/search controls and counts, routine logging entry points, native action dialogs, whole-portion amount use, pantry/prepared amount corrections and bounded storage adapters.
  - useCookedPortion: one confirmed amount appends one immutable consumption fact and persists stock plus fact through one existing saveData call, with existing durable-save rollback.
  - homePantryStorageCopy / openHomePantryStorage: preserve bought date and canonical history fields; ask for thaw day/method, missing or stale fridge days and unknown raw-food type; deny unsafe destination, printed freezer date, quick-thawed refreeze, invalid history, stale modal/account and unresolved history corrections. Ready-food moves retain their original cooked date and require usable source and destination.
  - Prepared stock moves preserve preparedAt and never extend expiresAt; a freezer-to-fridge move requires explicit fridge expiry confirmation.
  - style.css: token-based responsive two-column Home, mobile single column, 44px controls and improved retained Use 1 contrast. sw.js: regenerated coordinated shell hashes.
  - tests/home-command-center.spec.js: 18 workflow, durability, refusal, prepared-stock, keyboard and rendered-layout cases. Three existing specs updated only for approved complete-list count, nested layout and routine entry points.
tests: npm test 1170 passed / 27 unchanged existing skips; final focused Home suite 18 passed; bridge 796 passed; ledger contract 13 passed; recipe-import worker 9 passed. Syntax, shell manifest and diff whitespace checks pass.
blockers: no implementation blocker. General cooked-portion Undo is unavailable under the existing immutable ledger contract; confirmed amount use and durable readback are provided, with no deleted facts or invented compensation schema. Existing one-tap Use 1 behavior remains available.
deviations: storage and amount controls deliberately refuse unreadable/untracked stock and unresolved safety history instead of guessing; non-safety declared pantry types without a supported fridge bound require the existing inventory workflow. No Worker/shared/schema/sync changes, push, merge or deployment. Parent owns independent review and integration; human real-device checks remain pending.
-> status set to review in TASKS.md

## HOME-20261218-COMMAND-CENTER — rework complete (branch: t3/home-command-center-rework)
changed:
  - app.js: common useCookedPortion safety/readiness/unique-id/tombstone guards; rendered legacy handlers carry food/account snapshots to refuse stale/repeated callbacks. Existing fact generation, last-portion removal and durable rollback remain intact.
  - app.js: refuse blank/missing pantry units; guarded unit correction, cooked quantity correction and canonical full/low/empty staple editor. Corrections preserve immutable consumption facts and restore collection/deletions on quota failure; no consumption Undo invented.
  - app.js/style.css: routine logging above food, compact single Actions rows, full wrapping names/cooked dates, visible existing cooking/shopping support, grouped secondary plan/favorites/history; pantry storage replacement explicitly focuses its first field.
  - sw.js: regenerated nine-asset shell manifest.
  - tests: twelve new Home regressions; narrow entry-point/layout assertions updated for approved hierarchy. Fixed August consumption fixtures to run on their safe fixture days; reconciliation/fact/tombstone expectations retained. Protein UI comparison uses visible text because guarded handlers now include the record snapshot.
tests: full browser 1188 passed / 27 existing owner-deferred skips; bridge796, ledger13, import9 all pass sequentially. Home focused30 pass.
blockers: none for builder handoff; independent review and production approval remain root-owned.
deviations: no Worker/shared/schema/sync pipeline changes. General cooked consumption Undo remains unsupported by immutable schema. No push/merge/deploy or household access.
→ status set to `review` in TASKS.md

## HOME touch targets — scoped review repair
changed: style.css Home supporting/disclosure44px targets; regenerated sw.js manifest; browser geometry regression.
tests: Home31passed; red reproduced undersized control before CSS.
blockers: independent recheck and final Spec approval pending; no deployment.

## SAFETY-20261222-MEAT — ready for review (branch: task-SAFETY-20261222-MEAT-claude2)
Builder: Claude (claude2) standing in for Codex. The branch name carries a suffix because `task-SAFETY-20261222-MEAT` is still checked out, with no commits, in the stopped Codex run's worktree.
changed:
  - shared/foodSafety.js `pantryFridgeSafety`: when the app's `inferStorage` hook is passed, every name the ingredient list does not know uses the existing name engine (`nameWordEvidence`), not only ground meat. The shorter of that and the default rule wins. No meat words added. New `NAMED_RAW` only decides when a cooked-sounding name is raw ("Marinated pork adobo", "Chicken curry cut").
  - shared/foodSafety.js `pantryDateSignalWithRule`: a lot limited by its name counts down to that limit instead of the 7-day no-category estimate. Printed dates keep their countdown.
  - app.js `pantryUseByInfo` (new), `homeFoodRecords`, `buildPantryItem`: Home and Kitchen show "Use by <date>" for a fridge lot with a safety limit; the Kitchen badge follows the limit when it is sooner than the estimate. This also applies to known food such as Chicken Breast ("3d left" becomes "2d left").
  - sw.js: regenerated shell manifest.
  - tests/raw-meat-fridge-limits.spec.js + tests/fixtures/raw-meat-fridge-limits.json (29 cases); tests/support/hard-expiry-expected.js: two explicit, shorten-only corrections on the app path (Beef Tapa 3 -> 2 days, Smoked Sausage none -> 7). The frozen fixture is unchanged.
design: the Worker passes no hook, so it keeps the previous result. The bridge already applies the name clock itself, and its `cooked_input` and `unsafe_conversion` guards read this function's original class and limit; widening the rule for the Worker would have loosened both.
tests: see TEST_REPORT.md.
blockers: none.
deviations:
  - Cooked dishes kept as ingredients ("Chicken adobo", "Beef soup") stay at the app's 4 days while chat uses 2-3. Existing tests and D-091 pin this. With category Pantry, Vegetable, Fruit, Dairy or Grain, where the app had no limit, they now get chat's limit.
  - Ready-to-eat names chat reads as meat ("Tuna salad", "Chicken pasta", "Chicken nuggets", "Spam" in the fridge) now get chat's 2-3 day limit in the app too.
  - "Mince pie" stays over-strict at 2 days, unchanged as instructed.
  - A lot with a printed date still shows that date until the fridge limit passes, as before.
for the reviewer: D-096 and docs/ARCHITECTURE.md still say non-ground defaults are unchanged in the app; docs/ is not builder-owned.
## PERF-20261222-RENDER — ready for review (branch: task-PERF-20261222-RENDER-c2)
changed:
  - app.js: `replaceListIfChanged` leaves `#recipes-grid` and `#pantry-list` in place when a render produces the same templates/markup and nothing has touched the list since. A MutationObserver plus `input` events force the usual full rebuild after any DOM edit or typed value, so opened panels and uncommitted values still reset. Nothing is cached across changed state: the markup, including dates and safety labels, is recomputed on every render and compared.
  - app.js: `renderRecipeList` also reuses the template of a recipe with fallback nutrition when its freshly computed markup is identical.
  - app.js: `measureListRows` gives every row its real height, holding the visible row still, before a rebuild while scrolled into the list and before the `openRecipeFromHome` scroll. `showTab` ends that state on the next visit.
  - style.css: `content-visibility: auto` for off-screen `#recipes-grid > .recipe-card` and `#pantry-list .pi-item`.
  - style.css: removes the 29 px horizontal overflow that 751accc already had in Kitchen at 360 px with 200% text (name and printed-date fields, protein select, ready-food name). No geometry change at normal text size.
  - sw.js: regenerated shell manifest hashes only; no caching change.
tests: tests/render-perf-equivalence.spec.js (16 cases, all pass)
blockers: none
deviations:
  - Branch is `task-PERF-20261222-RENDER-c2`. `task-PERF-20261222-RENDER` is checked out, with no commits, in the worktree of the failed Codex attempt; it was left untouched.
  - First entry to each tab after a launch is faster but still over 100 ms on the mobile profile; see TEST_REPORT.md.
→ status set to `review` in TASKS.md

## AP-MP-20261211-022 (autopilot, 2026-12-11)

- `app.js`: `renderLocalNutritionResults` escapes `item.name`; `renderUSDANutritionResults` escapes `food.description` (after title-casing) and `food.brandOwner`; the ingredient autocomplete in `attachIngredientAutocomplete` escapes `item.name/unit/category` in text and in `data-name/data-unit/data-cat`, plus `price`, `store` and storage `location/lasts`. All use the existing `escapeHtml()`. `el.dataset` still returns the original unescaped values on click.
- `tests/xss-nutrition-suggestions.spec.js` (new): synthetic `<img onerror>` and double-quote payloads.
- `sw.js`: regenerated by `node tools/update-shell-manifest.mjs`.

## AP-MP-20261211-022 rework 1 (autopilot, 2026-12-11)

- `app.js` `renderUSDANutritionResults`: the third-party `servingSize` and `servingSizeUnit` are now escaped with `escapeHtml(String(...))` before going into `.nutrition-db-per`.
- `tests/xss-nutrition-suggestions.spec.js`: the USDA case sets `servingSize`/`servingSizeUnit` to the IMG payload and asserts the `.nutrition-db-per` text is literal and no `<img>` is created.
- `sw.js` regenerated by `node tools/update-shell-manifest.mjs`.

## AP-MP-20261211-022 moved onto current main (claude1, 2026-12-23)

- Cherry-picked the reviewed commit onto 106622b. `app.js` and the spec changes are identical to the reviewed diff; log entries were merged and `sw.js` was regenerated.
## AP-MP-20261211-015 — CI on pull requests and sw.js / shared/** changes (branch: auto/AP-MP-20261211-015, autopilot)

- `.github/workflows/test.yml`: new `pull_request` trigger on `main` with the same paths filter as `push`, so the
  local suite runs before a PR merges (main only accepts PRs, D-100).
- Both paths filters now also include `sw.js`, `shared/**` and `tools/update-shell-manifest.mjs`; a change to the
  service worker, shared modules or the shell-manifest generator previously triggered no CI at all.
- "Wait for GitHub Pages to deploy" and "Run production smokes" are guarded with
  `if: github.event_name != 'pull_request'`: PRs run `npm run test:local` only; push to main and manual runs are
  unchanged (local, then 90 s wait, then `test:prod`).
- `TESTING.md` CI section updated to describe the PR and merge triggers and the PR-only local gate.
- No app code, tests or other workflows changed.

## AP-MP-20261223-048 (autopilot, 2026-12-23)

- `app.js`: new `parseCSVRecords()` replaces the split-on-newline step and `parseCSVRow()`. A cell that opens with a quote keeps its line breaks (CRLF normalised to LF). A quote in the middle of a cell still never reaches past its line, as before.
- A quoted cell with no closing quote now rejects the whole file with an error naming the starting line. This includes any cell that opened with a quote and has text after its "closing" quote, on the same row or a later one, which means a later cell's quote closed it (rework 1: the check first covered only multi-line cells).
- As a result, a malformed cell that starts with a quoted word, such as `"best" pie`, is now rejected. Quotes in the middle of a cell (`The "best" pie`, `12" flatbread`) parse as before.
- `tests/csv-import.spec.js` (new, 14 cases). `sw.js` manifest regenerated.
- Byte-order mark: not reproduced (the old parser already trims it); no change, test added.
- Not changed: a stray quote in an unquoted cell (`12" pan`) still absorbs the commas after it on that line, as before.
- Known limit: a stray mid-cell quote followed by a multi-line cell on the same row (`12" pan,b,"line 1\nline 2"`) still cuts that cell at its first line and imports the rest as an extra row. Rejecting it would also reject ordinary rows such as `12" pan`.
- Known limit: a missing closing quote cannot be detected if the later quoted cell that closes it itself starts with a comma, because the result is then well-formed CSV.

- Rework 1 verified rejection before preview for missing closing quotes in name, category, storage notes and instructions, including a later multi-line cell. The full local run recorded 1,252 passes and 27 skips.

## AP-MP-20261223-048 rework 2 (branch auto/AP-MP-20261223-048)

Replaced the line number in TEST_REPORT.md with the exact quantity correction test title. Source comparison passed. Local browser reruns could not start due to port contention and spawn EPERM. Returned to review with no application or test changes.
## AP-MP-20261211-039 · 2026-12-23 (autopilot)
- style.css (max-width 768px): `.grocery-dismiss-btn` and `.grocery-not-have-btn` are at least 44x44; negative margins cancel the row padding so each hit area stays inside its own row. Glyphs, colors and type are unchanged; rows with a control are slightly taller.
- tests/grocery-tap-targets.spec.js: new.
- sw.js: regenerated shell manifest hashes only.

## AP-MP-20261224-056 (autopilot, 2026-12-23)

- `app.js`, `renderPantry()`: the item id in every row handler now goes through `escJAttr()`. The date input, quantity, stock level and use-by limit are escaped. Render-time only; stored records are unchanged.
- `app.js`, `renderCookedMeals()`: the id in every card handler goes through `escJAttr()`; `cookedDate` and the portions label are escaped. `fridgeLife`/`freezerLife` (`formatStorageLife()`) and `cookedPortionAction()` were already escaped.
- `app.js`, `mealLegoTryWithHtml()`: the flavor id on a cooked-meal card uses `escJAttr()`.
- `tests/xss-kitchen-import.spec.js` (new, 6 cases). `sw.js` manifest regenerated.
- Not fixed, outside this task: `renderIngredientsTab()` (Price Book) still puts a pantry id and unit into `innerHTML` unescaped. Reproduced with a synthetic value: both execute.

## AP-MP-20261224-053 · 2026-12-23 (autopilot)
- `app.js` `homeFoodRecords()`: Home now drops "Use by" when the fridge limit ends later than the shelf-life estimate, the same condition Kitchen's `buildPantryItem()` uses. Display only: safety warnings, date calculations and stored data are unchanged.
- `tests/home-command-center.spec.js`: one fixed-clock case comparing Home and Kitchen for estimate earlier, limit earlier, equal and absent.
- `sw.js`: regenerated shell manifest hashes only.

## AP-MP-20261211-040 - blocked
Added .recipe-details-toggle to the mobile 44px minimum rule already covering .detail-scaler-btn in style.css. Regenerated sw.js shell manifest. Browser verification blocked before tests started.

## AP-MP-20261211-040 - done (branch: auto/AP-MP-20261211-040; supersedes the blocked entry above)
changed:
  - style.css (added .serving-btn and .recipe-details-toggle to the max-width 768px 44px tap-target rule)
  - sw.js (regenerated shell manifest)
tests: full npm test, see TEST_REPORT.md; no new spec
blockers: none
deviations: .serving-btn is not named in the acceptance criteria. It is the 28x28 servings control discovery measured; .detail-scaler-btn already had the 44px minimum before this task. The .quick-serving-btn chips (1, 2, 4, 6, 8) are still below 44px and were left unchanged.
-> status set to `review` in TASKS.md
## OWN-MP-TESTPORT-20261224 — ready for review (branch: auto/OWN-MP-TESTPORT-20261224)
changed:
  - playwright.config.js (`LOCAL_PORT` reads `LOCAL_APP_PORT`, default 47813; reuseExistingServer stays false)
  - tests/home-favorites-air-fryer.spec.js, tests/release-hardening.spec.js, tests/reliability-recovery-v1.spec.js (`loadApp` request filter uses the configured baseURL)
tests: npm test, 1255 passed, 27 skipped; two-checkout concurrent run, 99 passed on each side
blockers: none
deviations: none
usage: set the variable per run, e.g. `LOCAL_APP_PORT=47823 npm test` (PowerShell: `$env:LOCAL_APP_PORT=47823; npm test`)
→ status set to `review` in TASKS.md
## AP-MP-20261224-057 · 2026-12-23 (autopilot)
- workers/recipe-import/src/index.js: `isBlockedIp` rewrites any IPv6 value to one canonical spelling (`canonicalIpv6`) and checks the IPv4 address inside `::ffff:hhhh:hhhh`. Before, mapped loopback, link-local and private literals were allowed because the URL parser turns the dotted form into hex. This covers URL literals, redirect targets and DNS answers.
- workers/recipe-import/test/recipe-import.node.js: four new tests. Not deployed; deployment is an owner step.
- Seen, not changed (outside this task): public hostnames starting with `fc` or `fd` (for example `fda.gov`) are rejected as BLOCKED_TARGET, because the IPv6 prefix check also runs on hostnames. `[::127.0.0.1]`, `[64:ff9b::7f00:1]` and `[fe90::1]` are still allowed.
## OWN-MP-261224035836 (branch auto/OWN-MP-261224035836)

- `renderIngredientsTab` (built-in and My Ingredients sections): store names, ingredient names and units, pantry ids and custom ingredient ids now go into inline handlers through `escJAttr`; the pantry quantity and unit text goes through `escapeHtml`.
- `showPantryAddRow`: same escaping for the unit text and handler arguments. Stored data is not rewritten.
- Also fixed, found by the new test: **+ Pantry -> Add** did nothing for My Ingredients, because the row index (`u0`) was passed to `confirmAddIngredientToPantry` unquoted.
- `tests/xss-price-book-import.spec.js` (new, 3 cases). `sw.js` shell manifest regenerated.
- Kitchen rendering is left to AP-MP-20261224-056, which is not in this branch's base. Until it merges, a hostile import can still run script through Kitchen.
- Not changed: Edit and Delete still do nothing for an imported custom ingredient whose id is a number, as before (the app creates string ids).

## AP-MP-20261224-069 · 2026-12-23 (autopilot)
- `OPERATOR.md`, `GUIDE.md`: marked the `/go`, `/merge` and scheduled-dispatcher path as not landing on `main` (D-100) and added the pull-request flow.
- `OPERATOR.md` review/revert section: replaced "runs commit straight to `main`" and "`git revert` then push" with a revert through a pull request.
- Docs only. No change to `tools/*.ps1`, `run-claude.ps1` or n8n JSON.

## AP-MP-20261224-071 · 2026-12-24 (autopilot)
- `app.js`: `togglePantryStaple` refuses a tick that would remove or lengthen the lot's fridge safety limit (new `fridgeLimitLostByStaple`), shows the reason and re-renders the unticked checkbox. Frozen lots and lots with storage history are checked as fridge lots. Unticking is unchanged. No stored record is rewritten; `shared/` unchanged.
- `tests/staple-fridge-limit.spec.js`: new, synthetic records, fixed clock.
- `sw.js`: shell manifest regenerated.
- App-side change under the D-090 freeze: needs owner confirmation before merge.
## AP-MP-20261224-072 · 2026-12-24 (autopilot)
- `markRecipeCooked`: `recipe.currentServings` now goes through `escapeHtml` before it reaches the Cook confirmation. Stored data, import validation and the suggested portion count are unchanged.
- `tests/xss-cook-servings.spec.js` (new, 2 cases). `sw.js` shell manifest regenerated.
## AP-MP-20261224-076 · 2026-12-24 (autopilot)
- `app.js`: `flavorCardHtml` and `preparedFlavorCardHtml` pass ids to inline handlers through `escJAttr` (was `escJ`, which leaves double quotes and HTML entities live). Render-time only; stored ids are unchanged.
- `tests/xss-flavor-ids-import.spec.js` (new, 3 cases). `sw.js` shell manifest regenerated.
- Seen, not changed (from reading the code, not tested): `openFlavorFromReadyFood` builds a CSS selector with `escJ`, so a "Try with" chip for a flavor id containing a double quote would throw instead of opening the card. No script runs.

## AP-MP-20261224-062 - done (branch: auto/AP-MP-20261224-062)
changed:
  - app.js (`clearGroceryList()` calls `saveData()` after emptying the list, 1 loc)
  - tests/grocery-clear-persistence.spec.js (new)
  - sw.js (regenerated shell manifest hashes only)
tests: tests/grocery-clear-persistence.spec.js (3 cases, all pass); full npm test, see TEST_REPORT.md
blockers: none
deviations: none
not changed (from reading the code, not tested): the grocery list still has no deletion record. `mergeCloudConflict()` and `mergeCachedHouseholdEdits()` union `groceryList` by id, so cleared rows can return if another device saved first, or if the clear never reached the cloud before a signed-in reload. Low-stock staple rows are still re-added by `checkAndReplenishLowStock()`.
-> status set to `review` in TASKS.md

## AP-MP-20261224-061 · 2026-12-24 (autopilot)
- `app.js` `deleteRecipe()`: ids are compared as strings, so recipes with numeric ids (add form, draft import, CSV import) are now removed. An id that matches no recipe changes nothing, and the photo is deleted only when a recipe is removed.
- Same function: weekly-plan slots, snacks and `plannedBatches` for the deleted recipe are cleared; if any were, the Shop list is regenerated.
- Left as they are: cook history, cooked meals and meal consumptions (records of food already made), and `recentRecipes`, Prep Mode sessions and saved week templates (readers already skip unknown ids).
- `tests/recipe-delete.spec.js` (new, 7 cases). `sw.js` manifest regenerated.
- Recipes whose Delete silently failed before are still in the list, possibly without their photo. This fix does not restore photos.
## AP-MP-20261224-078 · 2026-12-24 (autopilot)
- `tests/signin-merge-household.spec.js` (new, 1 case): with a synthetic account and fake Firestore, a device-only planned meal, store and ingredient price survive sign-in into `AppState`, `mealPrepAppData` and the cloud document; a filled cloud meal slot and a cloud price are not replaced. No app code changed.
- Seen, not changed: when the device differs from the cloud only in `weeklyPlan`, `myStores` or `ingredientPrices`, `loadUserData` merges into memory but does not call `saveData()`. `autosaveChangedHousehold` (30 s timer) writes them; the spec calls it directly.
→ status set to `review` in TASKS.md
## AP-MP-20261224-079 · 2026-12-24 (autopilot)
- `tests/user-edit-persistence.spec.js` (new, 11 cases): nutrition goals, cooking hacks, ingredients, My Ingredients, the custom grocery item, stores and store prices are each changed through their real control, then checked after an immediate reload. The 30 s autosave is switched off inside this spec so it cannot save on an action's behalf.
- Test only; no change to `app.js`.

## AP-MP-20261224-068 - done (branch: auto/AP-MP-20261224-068)
changed:
  - .github/workflows/test.yml (`workers/**` in both path filters; `node-version` 20 -> 22; bridge `npm ci`, `test:bridge` and `test:worker` steps after the production smokes)
  - TESTING.md (CI covers the Worker suites; Node 22)
tests: no new spec; CI steps rehearsed in a container, see TEST_REPORT.md
blockers: none
deviations: none
notes:
- Node 22 is needed because two bridge test files import `registerHooks` from `node:module`, which Node 20 lacks. The Playwright suite runs on 22 too.
- A push to `main` that changes only `workers/**` now also runs the existing production smokes; their `if:` conditions are unchanged.
- Hard Rule 0 judged not to apply: no agent, workflow event, OS pipeline or hard rule changed, and earlier test.yml changes did not touch AI-DEV-OS.md or SYSTEM-OVERVIEW.md. SYSTEM-OVERVIEW.md's "CI pipeline | Not yet" row was already stale and is left as is.
- Not covered by the path filters: `tools/perf/household-fixture.mjs`, which one bridge test imports.
-> status set to `review` in TASKS.md
## AP-MP-20261224-064 · 2026-12-24 (autopilot)
- `style.css`: at widths up to 768px, `button.pt-level` gets an invisible `::after` 44px-high hit area. The pill looks and behaves as before (`cycleStapleLevel`); desktop has no change.
## AP-MP-20261224-065 · 2026-12-24 (autopilot)
- `style.css`: at 768px and below, `.dash-cook-item` is at least 44px high (was 14px) and takes over the `.dash-cook-row` padding; `.dash-cook-note` keeps the bottom padding. Each row without a note or Buy link grows by about 19px. Desktop is unchanged.
- `tests/mobile-tap-targets.spec.js` (new, 3 cases). `sw.js` shell manifest regenerated.
## AP-MP-20261224-066 · 2026-12-24 (autopilot)
- `style.css` (768px tap-target rule): `.quick-serving-btn` is at least 44x44 and `.quick-servings` has an 8px gap. Desktop is unchanged.
- `tests/mobile-tap-targets.spec.js` (new, 4 cases). `sw.js` shell manifest regenerated.
- Seen, not changed: the Recipes tab overflows horizontally by 16px at 320px, with or without this change. The Reset button beside the pills is still small.
## AP-MP-20261224-102 · 2026-12-25 (autopilot)
- `app.js`, `openHomeFoodActions`: a pantry lot or prepared flavor that cannot be used hides Confirm use and the amount field and shows why (new `homeUseBlock`). Correct quantity no longer goes through the use-safety rules; it changes the amount and update stamps only.
- Unknown-quantity lots are covered: Confirm use is hidden and Correct quantity can record an amount. Empty (0) lots can be corrected too.
- Expired prepared flavors can also be corrected (0 removes them, as before for usable ones).
- A blank correction field is now refused; before, it saved 0.
- Unitless lots keep Confirm use (refused with "Correct unit" advice); their quantity can now be corrected.
- `sw.js` shell manifest regenerated. `tests/home-command-center.spec.js`: new cases at 390px.
- Not changed: cooked-meal dialogs, staple lots, and Move storage, which is still offered on expired food and on pantry-shelf lots and refuses there (existing tests tap it on expired food).

## AP-MP-20261224-096 · 2026-12-25 (autopilot)
- `workers/conversational-bridge`: `@modelcontextprotocol/server` 2.2.0 -> 2.6.0 and `zod` 4.6.5 -> 4.6.7 (`package.json`, `package-lock.json`).
- The new SDK release adds one transitive dependency, `@opentelemetry/api` 1.9.1, and `@modelcontextprotocol/core` moves to 2.6.0. Both MCP packages are now licensed Apache-2.0 (were MIT).
- `test/mcp-transport-limits.node.js` (new, 5 cases): every tool's `securitySchemes`, the 8 KiB body cap, Host and Origin validation. All 5 also passed on the old versions.
- `src/mcp.js`: comment in `addToolSecuritySchemes` only; no behaviour change.
- **Not deployed.** The live Worker keeps server 2.2.0 and zod 4.6.5 until the owner deploys it, which needs a separate yes.

## AP-MP-20261224-109 - done (branch: auto/AP-MP-20261224-109)
changed:
  - .github/workflows/test.yml (`tools/perf/**` added to the push and pull_request path filters, 2 loc)
tests: no new spec; see TEST_REPORT.md
blockers: none
deviations: none
-> status set to `review` in TASKS.md

## AP-MP-20261224-105 - done (branch: auto/AP-MP-20261224-105)
changed:
  - .github/workflows/test.yml (`chart.min.js`, `icon.svg` and `manifest.json` in both path filters)
  - tests/suite-classification.spec.js (1 case: every `SHELL_MANIFEST` key in `sw.js` is covered by the push and pull_request paths lists)
tests: tests/suite-classification.spec.js (7 cases, all pass)
blockers: none
deviations: none
notes:
- The guard understands exact entries and `dir/**` entries only, the two forms the shell assets use today. Any other glob form would be reported as uncovered.
- AI-DEV-OS.md and SYSTEM-OVERVIEW.md not updated: only path filters changed, no agent, workflow event, pipeline step or hard rule.
- Release needs a separate owner approval. Merging to `main` changes test.yml, so it starts the workflow, including the production smokes.
-> status set to `review` in TASKS.md

## AP-MP-20261224-107 · 2026-12-25 (autopilot)
- `planning/SHOP-DELETION-SYNC.md` (new): why cleared or dismissed Shop rows come back, the proposed fix, and the owner decision it needs.
- `planning/SHOP-DELETION-REPRODUCTION.js` (new): runs the cases against the current app and against two candidate fixes patched into the test page. It is not part of `npm test`, because it records current bugs. Not in the task's file list; added because the acceptance asks for a script.
- Also found: a list cleared on one device returns when another device that was closed at the time is opened.
- No change to `app.js`, `shared/**` or `workers/**`.
## AP-MP-20261224-107 rework 1 · 2026-12-25 (autopilot)
- `planning/SHOP-DELETION-REPRODUCTION.js`: cases 6a and 6b (app reopened with no signal, then clear), three more "keep" cases, and an optional case filter. The option A prototype now carries the Shop baseline together with the list the tab holds.
- `planning/SHOP-DELETION-SYNC.md`: when the saved Shop baseline is restored and may be reused, one rule covering failed cloud reads and two tabs. Results, option B and the build's test list updated. Counted items leaving the list on restock are now mentioned.
- No change to `app.js`, `shared/**` or `workers/**`.
## AP-MP-20261224-107 rework 2 · 2026-12-25 (autopilot)
- `planning/SHOP-DELETION-SYNC.md`: option A now keeps a row that was removed here but changed in the cloud since the baseline, so an edited row survives a clear whichever device saves first. Added: how this differs from `replayHouseholdEdit()` / `reconcileCommittedFields()` and the change that path needs, the cost of each choice in owner decision 2, and the missing mass-delete guard.
- `planning/SHOP-DELETION-REPRODUCTION.js`: new cases 1d, 7a to 7d and "cost". Results now show ticks and changed quantities. The prototype takes the conflict baseline when the save starts, as the design says.
- No change to `app.js`, `shared/**` or `workers/**`.

## AP-MP-20261225-125 · 2026-12-25 (autopilot)
- `TASKS.md`: reconciled the 27 `approved` entries. 23 are now `done`; TASK-035, TASK-038, TASK-120 and SAFETY-20261222-MEAT stay `approved`. Each has a `note:` line with its evidence or what it waits for.
- Docs only; no app, branch or production change.

## AP-MP-20261224-112 · 2026-12-24 (autopilot)
- `index.html`: the injected Sentry 7.119.0 `bundle.min.js` script now has a sha384 `integrity` value; `crossOrigin='anonymous'` is unchanged. The hash and the version in the URL must be changed together.
- `tests/sentry-integrity.spec.js` (new, 1 case). `sw.js` shell manifest regenerated.
- If the CDN ever serves different bytes, the app still boots but error reporting is off, with only a console error to show it.
- Firebase SDK imports and Content-Security-Policy are unchanged (out of scope).
-> status set to `review` in TASKS.md. No release without a separate owner yes.

## AP-MP-20261224-108 · 2026-12-25 (autopilot)
- `style.css` `.recipes-grid`: column minimum is `min(320px, 100%)` (was `320px`), so Recipes cards are 288px on a 320px phone and the page no longer scrolls sideways. 390, 768 and 1280px are unchanged.
- `tests/recipes-header-mobile.spec.js`: 4 width cases added. `sw.js` shell manifest regenerated.
- Side effect at 320px: on the narrower card the quick-serving pills wrap, with "8" on a second row. All stay 44px and inside the card.
## AP-MP-20261224-074 · 2026-12-24 (autopilot)
- `app.js`, `style.css`: at phone width (<=768px) the first Home render gives the cards below "Your food" `content-visibility: hidden`, and `revealHomeAfterFirstPaint` shows them one task after the first paint. This splits the first Home layout into two shorter tasks. Later renders and desktop are unchanged.
- `tests/home-first-paint.spec.js` (new, 2 cases). `sw.js` shell manifest regenerated.
- No Home content, data, sync, storage or food-safety rule change.
- Known limit: total long-task time is not at the task's 620 ms target (662 ms warm). The fix splits the work; it does not remove it.
- When the food list is short, a deferred card can be on screen and appear one frame after the rest.

## AP-MP-20261226-195 · 2026-12-26 (autopilot)
- `tests/bulk-add-date-truth.spec.js`: cases 1 and 13b pin the clock to `AFTER_AUG_8_2026`, so the chip stays `Expires Aug 8` after 2026.
- `tests/flavor-library.spec.js`: the tombstoned-flavor case pins the clock to 2026-08-25, inside the 180-day window of `purgeOldTombstones`.
- No assertion and no app code changed.
- Seen, not changed: the next case (flavor re-added after its tombstone) still runs on the real clock. It keeps passing once the marker is purged, but then no longer tests last-write-wins.
-> status set to `review` in TASKS.md

## AP-MP-20261225-117 · 2026-12-25 (autopilot)
- `app.js`: a signed-in JSON import now writes the photo documents for the recipes it adds, and Restore Backup writes those of the backup's recipes once the household restore reaches the cloud. New `uploadRecipePhotos()`; `savePhotoDoc()` now resolves true or false (other callers ignore it). No write before the cloud is read.
- A photo write that fails or is not confirmed within 30 seconds replaces the success message; an import names the affected recipes.
- `tests/import-photo-sync.spec.js` (new, 5 cases). `docs/FEATURES.md` updated. `sw.js` shell manifest regenerated.
- No change to merge, tombstone or transaction logic.
- Limit: a photo that failed on import is not retried. Saving the recipe again before a reload uploads it; after a reload the device takes the cloud's photo-less copy and the photo has to be added again. See the task entry for the other limits.
-> status set to `review` in TASKS.md. No release without a separate owner yes.

## OWN-MP-261225103852 · 2026-12-25 (autopilot)
- `app.js`: Shop rows are merged three-way against the last cloud copy the device saw (`mergeShopRows`), in the save conflict, the sign-in cache merge, the newer realtime snapshot and the after-commit reconcile. Cleared and dismissed rows stay gone; a row edited elsewhere is kept (D-109).
- The device cache saves that copy as `cloudBaseline.groceryList`. No cloud document or Worker change.
- A newer realtime snapshot no longer drops Shop rows added here and not yet synced.
- Restore Backup and Import forget the baseline for the rows they supply, so those rows stay.
- `tests/shop-deletion-sync.spec.js` (new, 45 cases). `sw.js` shell manifest regenerated.
- Rework 1: undoing a tap, or clearing, while this device's own save is late or its reply is lost now wins. Before, the row went back to ticked and reported `synced`. The device cache also saves the sent rows (`cloudBaseline.shopSent`). `tests/shop-deletion-sync.spec.js` now has 52 cases.
- Behaviour change from the first build: own tick saved, reply lost, then clear now clears the row (it used to stay).
- Limits (by reading, not tested): if a save never reached the cloud and another device then writes an identical row, it is read as this device's own; a save during a slow first cloud read can lose the saved comparison copy, so a clear still waiting to sync may come back; devices on the old version can still bring rows back; the first open after the update has no comparison copy.
- "Clear All Data" follows the same rule: a Shop row edited elsewhere survives it.

## AP-MP-20261225-120 · 2026-12-25 (autopilot)
- `app.js` `renderGroceryListContent`: `#grocery-list` is written through `replaceListIfChanged`, so an unchanged list keeps its rows. A checkbox whose `.checked` was set without a data change forces a rewrite.
- `app.js` `switchShopTab`: un-hiding the list uses `classList.toggle('hidden', false)`. `classList.remove` recorded a mutation on every entry and would have defeated the skip.
- `tests/shop-tab-render.spec.js` (new, 8 cases). `sw.js` shell manifest regenerated.
- The gain is modest (about 8 to 25 ms on the mobile profile). The HTML string is still built on each entry, and the tab still has to be laid out when it becomes visible.
-> status set to `review` in TASKS.md. No release without a separate owner yes.

## AP-MP-20261225-128 · 2026-12-25 (autopilot)
- `style.css` (768px rule): `.prepared-flavor-use` has `min-height: 44px`, so "Used 1" for prepared flavors is a full phone target on Kitchen and Flavors. Each card is slightly taller on phones. Desktop and `useOnePreparedFlavor()` are unchanged.
- `tests/mobile-prepared-flavor-target.spec.js` (new, 7 cases). `sw.js` shell manifest regenerated.
- Seen, not changed: the tap still has no confirm or undo.
-> status set to `review` in TASKS.md. No release without a separate owner yes.

## AP-MP-20261225-123 · 2026-12-25 (autopilot)
- `app.js`: in Browse Ingredients, × now opens a confirm (`confirmRemoveIngredientLot`) naming the lot, its quantity or stock level, storage and dates, and says when other lots share the name. Nothing changes or is tombstoned until Remove; the lot is looked up again by id at that point.
- `style.css`: at phone width and on touch devices `.ib-remove` is at least 44x44 and sits at the right of a wrapped chip. `.confirm-dialog` (shared by all confirms) now scrolls when taller than the screen; at 320x640 with 200% text its buttons were off-screen.
- `index.html`: hint is now "Tap to add · Tap × to remove". `sw.js` shell manifest regenerated.
- `tests/ingredient-browser-remove.spec.js` (new, 6 cases).
- Seen, not changed: the browser chip shows and removes the first lot of a name only; other lots appear after it is removed.
-> status set to `review` in TASKS.md. No release without a separate owner yes.

## AP-MP-20261226-181 · 2026-12-25 (autopilot)
- `tests/recipe-photo-sync.spec.js` (new, 1 case): with a synthetic Firebase stub, a photo held only in `users/{uid}/photos` reaches a photo-less recipe and its card on an empty device, stays after a newer realtime snapshot, and is not written into the household document by a later save.
- No product code change; no skipped test re-enabled.
-> status set to `review` in TASKS.md

## AP-MP-20261226-160 · 2026-12-25 (autopilot)
- `tests/concurrent-pantry-save.spec.js`: 1 case added. It holds the first cloud read open, calls `saveData()`, fires `online`, and expects no transaction or `setDoc` write and the edit kept in the local cache; after the read resolves, the edit and the cloud-only records are both in the synthetic cloud. No app code change.
- The `online` handler checks `cloudReady` itself and reloads instead of saving, so the guard in `saveToFirestore` is exercised through `saveData()`.

## AP-MP-20261226-159 · 2026-12-25 (autopilot)
- `tests/pantry-sync-incident-20261213.spec.js`: "two tabs never overwrite each other's parked copies" now waits for the other tab's `storage` event before reading, in both directions (`awaitParkedWriteFromOtherTab`). Assertions unchanged; no retries, polling or sleeps added.
- Same file: new `test.fixme` "two tabs parking at the same instant keep both parked copies" reproduces an app defect.
- **App defect, not fixed:** `updatePantryConflictStore` reads and rewrites `mealPrepPantryConflicts` with no cross-tab lock. Two tabs writing at the same instant lose one parked copy. The code comment above `pantryConflictStore` ("two tabs never overwrite each other's entries") is only true for writes far enough apart to have reached the other tab. Needs a separate task.
- No app change.

## AP-MP-20261225-150 · 2026-12-25 (autopilot)
- `OPERATOR.md` "At the keyboard (PC cheat sheet)": removed the `cd` into the other PC's folder from all five PowerShell blocks. One instruction now says to open PowerShell in the repo folder. No new machine-specific path; D-100 warnings unchanged.
-> status set to `review` in TASKS.md

## AP-MP-20261225-149 · 2026-12-25 (autopilot)
- `TESTING.md`: `npm test` (local) is now described as the pre-merge gate; `test:smoke`, `test:functional` and `test:prod` as checks of the deployed site. The "push first, then test" line is gone.
- The new-test template is now a self-contained local spec run with `--project=local`; tests added to `tests/buttons-functional.spec.js` are noted as running only after deploy.
- The local project is described as served from `http://127.0.0.1` (`tests/static-server.js`), not `file://`.
- Docs only; no test, config or app file changed.
-> status set to `review` in TASKS.md.

## AP-MP-20261225-144 · 2026-12-25 (autopilot)
- Test-only. No app, shell or manifest change.
- `tests/app-shell-update.spec.js`: service-worker polls wait up to 60 s (`SW_WAIT`); the per-test timeout for the file is 180 s. This replaces the 5 s, 10 s, 30 s and 60 s budgets. Assertions and expected values are unchanged; no retries or skips added.
- `tests/pantry-sync-recheck5-20261216.spec.js`: the three `round 6 #2` variants get a 120 s timeout.
- Trade-off: a real hang in these tests now takes up to 60 s per poll (180 s or 120 s per test) to show as a failure.
-> status set to `review` in TASKS.md.

## AP-MP-20261225-142 · 2026-12-25 (autopilot)
- `tests/food-safety-parity.spec.js`: the TASK-103 storage-history browser test is now one test per fixture date, and compares each date's verdicts with one label-keyed `toEqual` instead of 5,427 separate `expect` calls (603 cases, 3 dates, 3 paths). A key-count check stops a repeated case id from dropping a comparison.
- Same fixture, cases, dates and API paths. No app or `shared/foodSafety.js` change.
-> status set to `review` in TASKS.md.

## AP-MP-20261225-145 · 2026-12-25 (autopilot)
- Seven specs take screenshot paths from `evidencePath()` in `tests/support/evidence-path.js` (new). By default images go to the ignored `test-results/`; `UPDATE_EVIDENCE=1` rewrites the committed copies under `feature-evidence/`.
- `UPDATE_EVIDENCE=1` replaces `CAPTURE_STOCK_HEALTH`, `CAPTURE_NO_PLAN_GROCERY`, `CAPTURE_TASK_089` and `MEAL_PREP_TASK_087_EVIDENCE`.
- `TESTING.md` § Evidence screenshots documents the setting. No app files changed.
-> status set to `review` in TASKS.md

## AP-MP-20261225-126 · 2026-12-25 (autopilot)
- `TASKS.md`: the 131 `done` entries moved unchanged to `docs/TASKS_ARCHIVE.md` (new). 34 earlier entries stay (2 todo, 27 approved, 5 blocked) in their original order. Size 668 KB to 142 KB.
- Group headers: a header whose entries are all done moved with them; a header with open and done entries stays and is repeated in the archive.
- A note at the top of `TASKS.md` points to the archive (depends-on ids, task ids, `source:`). It also lists the archived `source: BQ-<id>` values, because `tools/Dispatch-Commands.ps1` `Get-UnconvertedBQCount` searches `TASKS.md` for them.
- Not done: no rule for archiving future `done` entries, and no change to `CLAUDE.md`, `AGENTS.md`, `AI-DEV-OS.md` or `SYSTEM-OVERVIEW.md`. Owner or reviewer decision.
-> status set to `review` in TASKS.md

## AP-MP-20261226-175 · 2026-12-26 (autopilot)
- `app.js` `findPantryMatch()`: replaced raw substring matching with `ingredientNamesMatch()`. Order of preference: exact name, same name in another form (plural, prep words), looser match. Records with a blank or non-string name are skipped. Used by `deductIngredientsForRecipe()` and `checkMissingIngredients()` only.
- `tests/cook-deduction-matching.spec.js` (new, synthetic data); `docs/DECISIONS.md` D-086 and `docs/ARCHITECTURE.md` updated; `sw.js` manifest regenerated.

**For the owner before merge.** Pairs are recipe ingredient: pantry name, over the ingredient lines of the 40 starter recipes, against every INGREDIENT_DB name and alias plus the starter ingredient names (staple names excluded). A user's own pantry names are not covered.

Stop matching (76 pairs). Cooking no longer deducts these; the pre-cook check lists the ingredient as missing. Some are arguably real matches (a lot named just "chicken", "pork" or "beef" for a specific cut; "sili"; "bagoong alamang" for Shrimp Paste):
  - Garlic (Bawang): garlic granules
  - Salt: unsalted butter, salted butter
  - Green Onion (Sibuyas Dahon): sibuyas
  - Chicken Thigh: chicken
  - Onion (Sibuyas): onion granules
  - Black Pepper: black peppercorn
  - Talong (Eggplant): egg
  - Corned Beef (Canned): corn
  - Tomato (Kamatis): tomato puree, tomato concentrate, del Monte tomato paste, del Monte tomato sauce, tomato ketchup
  - Pork Ribs: pork
  - Tamarind (Sampalok): tamarind paste, tamarind concentrate
  - Bangus (Milkfish): milk
  - Beef Sirloin: beef
  - Peppercorn: corn
  - Chili (Siling Labuyo): Siling Haba (Long Green Chili), chili sauce, sweet chili sauce, Korean chili paste
  - Bagoong: bagoong hipon, Shrimp Paste (Bagoong Alamang)
  - Coconut Milk: coconut, milk
  - Siling Haba (Long Green Chili): chili, sili
  - Glutinous Rice (Malagkit): rice
  - Evaporated Milk: milk
  - Beef Shank: beef
  - Corn (Mais): corned beef, cornbeef, palm corned beef, corn starch, cornflour, whole peppercorn, black peppercorn
  - Butter: butter fruit, butter spread, Peanut Butter, smooth peanut butter, crunchy peanut butter
  - Siling Haba: sili
  - Miki Noodles (Fresh): miki noodles dry
  - Cornstarch: corn
  - Tomato Sauce: tomato
  - Tomato Paste: tomato
  - Pork Shoulder (Kasim): pork
  - Coconut Milk (Gata): coconut, milk
  - Coconut Cream (Kakang Gata): coconut, cream, gata
  - Shrimp Paste (Bagoong Alamang): shrimp, Bagoong, bagoong alamang
  - Lemongrass (Tanglad): lemon
  - Water: water spinach
  - Pechay: pechay baguio
  - Chicken Leg: chicken
  - Garlic Powder: garlic
  - Chicken Broth / Stock: chicken
  - Beef Brisket: beef
  - Milk (Gatas): Bangus (Milkfish), milkfish, sweet condensed milk, thin coconut milk, canned coconut milk, thick coconut milk, Coconut Milk (Gata)
  - Peanut Butter: Butter
  - Banana (Saging): banana catsup, Jufran banana ketchup

Also new: the shared rule matches 172 pairs that substring matching did not, so cooking now deducts them. Check these in particular, because they look wrong and come from the shared rule in `shared/shoppingRead.js` (not changed here):
  - Chicken Leg deducts "drumstick leaves" (moringa): the trailing word "leaves" is dropped, leaving the chicken alias "drumstick".
  - Coconut Milk deducts "gatas" (the word for milk).
  - Bangus and Tuna deduct a lot named "isda" (any fish); Black Pepper, Peppercorn and Bell Pepper deduct "whole pepper"; Chicken Breast deducts "whole chicken".

All newly matching pairs:
  - White Rice (Bigas): kanin, regular rice, whole grain rice, sweet rice
  - Cooking Oil: vegetable oil, mantika, palm oil, canola oil, Baguio oil
  - Salt: asin
  - Green Onion (Sibuyas Dahon): onions, spring onion, scallion, dahon ng sibuyas, scallions
  - Chicken Thigh: manok, dark meat chicken
  - Ginger (Luya): gengibre
  - Fish Sauce (Patis): fish patis, nam pla
  - Black Pepper: paminta, ground pepper, freshly ground pepper, whole pepper
  - Talong (Eggplant): aubergine, brinjal
  - Eggs: itlog, chicken egg
  - Corned Beef (Canned): minced beef, cornbeef, karne norte
  - Soy Sauce (Toyo): toyomansi
  - Vinegar (Suka): sukang paombong
  - Bay Leaves: laurel, dahon ng laurel, bay leaf
  - Pork Ribs: baboy, baby back ribs
  - Tamarind (Sampalok): sambag
  - Kangkong: water spinach, swamp cabbage, morning glory
  - Sitaw (String Beans): green beans, habichuelas, yard long beans
  - Chayote (Sayote): vegetable pear, mirliton
  - Malunggay (Moringa): drumstick, drumstick leaves, malungay
  - Mung Beans: monggo, munggo, mung dal
  - Pork Belly (Liempo): baboy, minced pork
  - Ampalaya (Bitter Melon): bitter gourd, amplaya, amargoso
  - Ground Pork: minced pork, pork giniling, giniling na baboy
  - Oyster Sauce: oyster gravy
  - Bangus (Milkfish): isda
  - Beef Sirloin: baka, sirloin steak
  - Calamansi: calamondin, Philippine lime, kalamansi
  - Peppercorn: whole pepper, buo na paminta
  - Sardines (Canned): ligo, sardinas
  - Okra: ladyfinger, lady finger, ladies fingers
  - Kalabasa (Squash): pumpkin
  - Bagoong: fermented shrimp paste
  - Coconut Milk: gatas, gata, kakang gata
  - Siling Haba (Long Green Chili): long chili, sili haba, finger chili
  - Sugar: asukal
  - Longganisa: longanisa, Filipino sausage, sweet sausage
  - Glutinous Rice (Malagkit): sticky rice, sweet rice
  - Evaporated Milk: carnation, Alaska evap, evap milk
  - Corn (Mais): maize
  - Cabbage: repolyo
  - Chicken Breast: manok, raw chicken, chicken fillet, minced chicken, whole chicken
  - Celery: kintsay, kinchay
  - Butter: mantequilla, mantekilya
  - Siling Haba: long chili, long green chili, sili haba, finger chili
  - Miki Noodles (Fresh): egg noodles, fresh noodles, fresh egg noodles
  - Cornstarch: corn starch, gawgaw, maizena, cornflour
  - Bell Pepper (Kampanilya): capsicum, sweet pepper, whole pepper
  - Tomato Sauce: salsa de tomate, pasta sauce
  - Tomato Paste: tomato puree, tomato concentrate
  - Pork Shoulder (Kasim): baboy, pork kasim
  - Hotdog: hot dog, franks, sausage
  - Coconut Milk (Gata): gatas, kakang gata
  - Coconut Cream (Kakang Gata): thick coconut milk
  - Shrimp Paste (Bagoong Alamang): bagoong hipon, terasi, belacan
  - Lemongrass (Tanglad): salay, lemon grass
  - Water: tubig
  - Sesame Oil: sesame seed oil
  - Pechay: bok choy, Chinese cabbage, petsay
  - Mushroom: kabute, shiitake
  - Broccoli: brokoli, brocolli
  - Chicken Leg: manok, drumstick, chicken drumstick, drumstick leaves
  - Honey: pulot
  - Red Bell Pepper: red capsicum, red pepper, whole pepper, Bell Pepper (Kampanilya)
  - Garlic Powder: bawang powder, garlic granules
  - Chicken Broth / Stock: chicken stock, sabaw ng manok, chicken bouillon, Knorr cubes
  - Beef Brisket: baka
  - Cucumber: pipino
  - Tuna (Canned): isda
  - Lettuce: litsugas, romaine
  - Mayonnaise: Best Foods mayo, Lady's Choice
  - Rolled Oats: oatmeal, quick oats, old fashioned oats
  - Peanut Butter: peanut spread, mantikilyang mani
  - Banana (Saging): lakatan, latundan

- Also: a line such as "Pork or Chicken" now matches only its first choice.
- An exact-name lot is preferred even when it is empty, expired or has no quantity and a looser lot is in stock.
-> status set to `review` in TASKS.md

## AP-MP-20261225-136 · 2026-12-26 (autopilot)
- `index.html`: `Sentry.init()` now sets `beforeBreadcrumb: scrubBreadcrumb`. Console breadcrumbs are dropped. Click and keypress breadcrumbs keep only the target's tag name. `url`/`from`/`to` in breadcrumb data lose their query string and hash (the USDA lookup put the typed food name there). SDK version and integrity hash unchanged.
- `tests/sentry-breadcrumbs.spec.js` (new, 1 case) with the exact 7.119.0 bundle, gzipped, in `tests/fixtures/`. `sw.js` shell manifest regenerated.
- Trade-off: error reports no longer show console lines or element classes and ids in the click trail.
- Not covered: text inside an error's own message or in `extra`; only breadcrumbs are filtered.
-> status set to `review` in TASKS.md

## AP-MP-20261225-138 — done (branch: auto/AP-MP-20261225-138)
changed:
  - app.js (`renderDashboardContent` Cook History row escapes `entry.servings` with `escapeHtml`; `renderDailyNutritionBreakdown` coerces `nutritionGoals.calories` with `Number(...) || 2000`)
  - sw.js (shell manifest regenerated)
  - tests/xss-history-goal.spec.js (new)
tests: tests/xss-history-goal.spec.js (4 cases, all pass)
blockers: none
deviations: none. Stored data, saveData, sync and merge are unchanged.
→ status set to `review` in TASKS.md

## AP-MP-20261225-133 — done (branch: auto/AP-MP-20261225-133)
changed:
  - app.js (`buildCookedCard` in `renderCookedMeals()`: protein select gets `aria-label="Protein for <meal name>"`)
  - style.css (at <=768px `.cooked-protein-field select` has `min-height: 44px`)
  - sw.js (shell manifest refreshed)
  - tests/mobile-tap-targets.spec.js (4 cases)
tests: tests/mobile-tap-targets.spec.js (20 cases, all pass); npm test (1504 passed, 28 skipped)
blockers: none
deviations: none
## AP-MP-20261226-167 — done (branch: auto/AP-MP-20261226-167)
changed:
  - style.css (container query for pantry rows between 17rem and 24rem: name/date column at least 6.5rem, name up to 2 lines, date wraps, quantity and badge wrap; 12px row gap keeps the staple tap area off the badge)
  - sw.js (shell manifest)
tests: tests/kitchen-narrow-rows.spec.js (8 cases, all pass)
blockers: none
deviations: rows are taller where the badge is long; a name longer than 2 lines now ends in an ellipsis on these widths, including "check" rows that previously wrapped in full
→ status set to `review` in TASKS.md
## AP-MP-20261226-191 — done (branch: auto/AP-MP-20261226-191)
changed:
  - app.js (`renderDashboardContent`: expired items beyond the first 4 sit in `#dash-expired-more`, a native details control that stays open across re-renders; `openAttentionView` sets the card's scroll margin from the measured `.app-header` height)
  - style.css (`.dash-expired-more > summary`, 44px)
  - sw.js (shell manifest regenerated)
  - tests/mobile-attention-expired.spec.js (new; a new file instead of adding to mobile-home-polish.spec.js)
tests: tests/mobile-attention-expired.spec.js (4 cases, all pass)
blockers: none
deviations: none. Classification, labels, Remove and 'Remove expired (N)' logic are unchanged. The Use soon and Running low '+ N more' lines are still plain text.
-> status set to `review` in TASKS.md
## AP-MP-20261227-226 — done (branch: auto/AP-MP-20261227-226)
changed:
  - tests/pantry-sync-recheck5-20261216.spec.js: the shared `settle` sleep (1200 ms) and 22 inline sleeps that ran are now condition waits. `idle` waits for household boot, sign-in merge, held snapshot and in-flight saves. `settle` also waits for the app's delayed `setTimeout(saveToFirestore, 800)`, counted by a test-side `setTimeout` wrapper. `cachedDeletion` waits for another tab's deletion to appear in this tab's localStorage (round 11 #1, round 12 #1). One 50 ms timestamp-ordering sleep now waits for the clock to pass the other device's time.
tests: tests/pantry-sync-recheck5-20261216.spec.js (79 pass, 27 skipped)
blockers: none
deviations: 15 inline `waitForTimeout` calls remain, all inside `test.skip` bodies. They never run, so a replacement could not be verified.
## AP-MP-20261227-232 — done (branch: auto/AP-MP-20261227-232)
changed:
  - tests/pantry-sync-recheck5-20261216.spec.js (three cases re-enabled, 3 lines): round 19 #2 (snapshot first), round 20 #1 offline rename (snapshot first), round 20 #3b
tests: tests/pantry-sync-recheck5-20261216.spec.js; full npm test
blockers: none
deviations: none. No assertion or app code changed. The failing orders and other failing cases stay skipped.
→ status set to `review` in TASKS.md
## OWN-MP-261226151302 — design (branch auto/OWN-MP-261226151302)
changed: planning/AUTOMATIC_BACKUPS.md compares three free options and proposes device history with guarded recovery.
tests: static source checks and synthetic design walkthroughs only
blockers: none
deviations: none
Status set to review in TASKS.md.

## AP-MP-20261226-158 — done (branch: auto/AP-MP-20261226-158)
changed:
  - app.js (mergeUntrackedLists(), new: three-way merge of plannedBatches, cookHistory, myStores and ingredientPrices against the last cloud copy seen; mergeCloudConflict() takes it as an optional baseline; saveToFirestore() passes it, or the payload of this device's own overlapping save)
  - sw.js (shell manifest)
tests: tests/concurrent-pantry-save.spec.js (5 new cases, all pass)
blockers: none
deviations: none. weeklyPlan merge unchanged. Known limits are listed under the task in TASKS.md.
→ status set to `review` in TASKS.md; held for owner approval (sync code)

## AP-MP-20261226-158 — rework 1 (branch: auto/AP-MP-20261226-158)
changed:
  - app.js (reconcileCommittedFields() merges cookHistory and myStores entry by entry, so edits made while a stale save is in flight keep the other device's entries; normalizePlannedBatch() comment corrected)
  - docs/DATA_MODEL.md, docs/DECISIONS.md (D-110, amends the local-wins point of D-076)
  - TASKS.md (added the overlapping-saves limit and the customStores/recentRecipes follow-up)
  - sw.js (shell manifest)
tests: tests/concurrent-pantry-save.spec.js (1 new case)
blockers: none

## OWN-MP-261227-UPD158 — done (branch: auto/OWN-MP-261227-UPD158)
changed:
  - re-applied 3e217ff (AP-MP-20261226-158) on main at 30f52be; app.js, sw.js, tests/concurrent-pantry-save.spec.js, docs
  - app.js conflicts:
    1. mergeCloudConflict() signature: main added (shopBaseline, shopSent), the fix added (baseline). Kept main's order and added the fix's baseline as a fifth argument. Both merges run.
    2. saveToFirestore() setup: kept main's Shop baseline capture and unconfirmed-send record, added the fix's listBaseline, and gave inFlight main's count and snapshot plus the fix's sent list.
    3. saveToFirestore() newer-version branch: one mergeCloudConflict() call now passes shopRead, shopSentBefore and then this device's own overlapping payload or listBaseline.
  - reconcileCommittedFields() merged without a conflict: main's Shop-row rule and the fix's cookHistory/myStores branch are both present
  - the fix's decision is renumbered D-109 -> D-110 (main already uses D-109 for Shop rows), also in docs/DATA_MODEL.md and the AP-MP-20261226-158 entries
  - sw.js shell manifest regenerated
blockers: none
-> status set to `review` in TASKS.md; held for owner approval (sync code)
## AP-MP-20261225-118 · 2026-12-25 (autopilot)
- `app.js`: `exportData()` now writes `cookHistory`; export version 1.6 -> 1.7.
- Import unions history by `recipeId` + `date` (new `mergeCookHistory()`), newest-first, max 100. Existing entries are never dropped: when room is short, only the newest imported ones are added.
- Import and backup restore now reject a file whose history record has a type the app never writes (`recipeId`, `recipeName`, `date`, `servings`).
- Home Cook History now escapes `servings` (it was inserted as raw HTML).
- `tests/export-import-roundtrip.spec.js` (new, 6 cases). The export version assertion moved to 1.7 in two existing specs. `sw.js` shell manifest regenerated. `docs/FEATURES.md`, `docs/DATA_MODEL.md` updated.
- Not changed: `prepModeSession` is still not exported; cloud conflict handling of `cookHistory` is unchanged.

## OWN-MP-261227-UPD118 · 2026-12-27 (autopilot)
- Re-applied AP-MP-20261225-118 (34fe219) on current main (30f52be). Behaviour of the fix is unchanged.
- `app.js`, one conflict: the Home Cook History `servings` line. AP-MP-20261225-138 on main already escapes it; kept main's `escapeHtml(String(entry.servings || '?'))`, which covers the fix's escaping.
- `app.js`, merged without conflict: export 1.7, `mergeCookHistory()`, history validation and the import union sit beside main's photo upload, Shop-row and session checks.
- `docs/FEATURES.md`: kept main's JSON export/import line (with the photo upload) and added the 1.7 sentences.
- `sw.js`: shell manifest regenerated. Logs: main's text plus the fix's entries.
## OWN-MP-261227-RENAME — done (branch: auto/OWN-MP-261227-RENAME)
changed:
  - app.js: `saveRecipe()` calls `stampUpdated()` on the saved recipe (slice 1 only; favourites are not stamped)
  - sw.js: shell manifest regenerated
  - tests/recipe-offline-rename.spec.js: new; offline rename, close, reopen online
  - tests/pantry-sync-recheck5-20261216.spec.js: both round 20 #1 older-offline-removal cases re-enabled
  - tests/recipe-edit-preservation.spec.js: a form edit now expects a newer `updatedAt`, not the unchanged one
  - docs/DECISIONS.md: D-111 records the side effect
tests: new spec, sync spec, full npm test
blockers: held for the owner's yes before release
deviations: tests/recipe-edit-preservation.spec.js was not in the task's file list; one assertion there contradicted the requested stamp.
-> status set to `review` in TASKS.md
## AP-MP-20261227-245 — done (branch: auto/AP-MP-20261227-245)
changed:
  - app.js: new `pantryMoveBlocked` and `showPantryMoveRefusal`; `setPantryStorage` and `moveSelectedPantryItems` use them. A fridge or counter lot past its fridge safety limit is not moved to the freezer (or from fridge to counter); it stays where it is and a message names it. Bulk Move still moves and stamps the other selected lots.
  - tests/ffs-release-blockers.spec.js: 5 new tests, including the first behaviour test of bulk Move.
  - sw.js: shell manifest refreshed.
tests: ffs-release-blockers, staple-fridge-limit, food-safety-parity; full npm test
blockers: none
deviations: none
limits (not changed here):
  - A lot with no bought date still loses its "No bought date" warning when moved to the freezer or counter.
  - A counter lot is judged by its bought date. A frozen lot with no storage history that was moved to the counter cannot be moved back to the freezer if that date is past the limit.
  - A lot already moved to the freezer before this change keeps no warning; nothing records where it came from.
  - The owner exception to D-090 for this change has no docs/DECISIONS.md entry yet (builder does not edit docs/).
→ status set to `review` in TASKS.md
## Release 2026-12-28 — four data-safety fixes combined (branch: release/data-20261228)
changed:
  - combines OWN-MP-261227-UPD158, OWN-MP-261227-UPD118, OWN-MP-261227-RENAME and AP-MP-20261227-245
  - app.js: from the combined review, a stale save treats two cook entries as one when they match in everything except the recipe name, so one cook under two names is not kept twice and two different entries for one recipe and date both stay
  - docs/DECISIONS.md: the recipe-stamp decision is renumbered D-110 -> D-111 (two entries had D-110)
known, not new: cook history changed offline (a cook or an import) is still lost when the app signs in again before it synced. Import while online.
## Release 2026-12-28 follow-up — production smoke expected the old recipe stamp (branch: fix/smoke-updatedat)
changed:
  - tests/production-smoke-low-effort.spec.js: a recipe form save now expects a newer `updatedAt` (D-111), like the local spec. Test only, no app change.
