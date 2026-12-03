# Conversational Control Bridge Worker

## Current release boundary — V2 live, V2.1 in development

Accepted production V2 exposes seventeen tools with the existing OAuth connection. See
`planning/MEAL-PREP-V2-PRODUCTION.md` for actual deployment/acceptance; older checkpoints below
describe their original historical state and do not override that production report.

TASK120 develops exactly three additional read-only capabilities: `get_recipes`, `get_flavors`
and `get_shopping_list`. They use the existing `mealprep:read` scope and household identity.
Meal Prep supplies authoritative records and validated actions; ChatGPT reasons and plans.
The standalone V3 assistant/recommendation engine is cancelled (D103). No production V2.1
merge/deployment or household mutation is authorized. Candidate gates, capacity qualifications
and the consolidated deployment/rollback checklist: `planning/MEAL-PREP-V21-RELEASE.md`.

Recipes retain saved methods and adaptation labels; unstated times remain unknown. Flavor
library styles do not establish actual prepared stock or food safety. Shopping access reads
the saved list with shared pure presentation/availability rules; it never generates a list,
replenishes staples or saves data. Pagination bounds returned content, not embedded Firestore
field reads. Private cookbook content belongs only in the canonical private store, never here.

Recipe `activeTime` is the declared value, with `prepMinutes`, `cookMinutes` and `totalMinutes`
null when the corresponding recorded information is missing. `appActiveMinutesEstimate` is a
separate fallback, never substituted for declared hands-on time. Detail retains full saved
instructions and storage/adaptation notes. Pages return a fitting whole-record prefix and a
snapshot-bound cursor; an individually oversized record refuses explicitly without being skipped.

Shopping `amount` and `plannedNeed` contain only quantity/unit. Derived pantry-evidence arrays
contain at most five examples, with exact count and completeness fields and a restock summary;
they are not the complete pantry when completeness is false. Use existing `get_inventory` for
full lot records. Stored grocery rows are not silently dropped or clipped to bound this enrichment.

## V2 development checkpoint (TASK-117, 2026-12-03)

Production deployment is held. Current source includes the completed Phase1/2 implementation
and adds only two missing owner workflows: `split_stock` repackages an existing measured raw
lot into equal quantities without resetting safety history; `set_ready_food_storage` moves an
existing cooked batch while preserving its original cooked date, initial/remaining portions
and immutable consumption facts. Both use the existing guarded request/CAS/replay/undo adapter.
Unknown amounts, unsafe history or unsafe restoration fail closed. No new persisted schema,
recipe/flavor records, app UI or canonical database is introduced.

Request-local I/O coordination shares initial canonical reads and projections, bulk-reads
enrolled request ledgers and batches only independent no-op ledger creates. User-data writes
retain atomic Firestore commits. See D-100 and `planning/MEAL-PREP-V2-RELEASE.md` for the current
contract and gates. Local tests do not establish actual Free capacity.

Historical v1 deployment/checkpoint notes below remain evidence of their original scope; they
are not a claim that the current development Worker is deployed or that September provisioning
must be repeated. Existing `apply_changes` handles multiple pantry updates. Purchase deltas,
absolute quantity corrections and reported consumption remain separate operations. A recorded
eating event is immutable; supported inventory/request undo must not erase consumption facts.

Single-account Cloudflare Worker that lets an authenticated external caller (eventually ChatGPT)
read and write the SAME canonical `pantry` (raw inventory) and `cookedMeals` (ready-to-eat food)
state the app itself uses — never a competing model, never raw Firestore CRUD. Full design
rationale: `docs/DECISIONS.md` D-082. Operation contract: `TASKS.md` TASK-065.

**Production status (TASK-066 checkpoint A, 2026-09-28): REST deployed and provisioned,
READ-ONLY verified only.** The Worker exists at the workers.dev URL below with its four REST
secrets installed. No bridge write has ever been performed through either the REST or MCP surface.
The write path (`update` permission sufficiency, first controlled write) remains checkpoint B and
needs a separate owner decision. See `TASKS.md` TASK-066 for the detailed checkpoint A evidence.

**Production status (TASK-068, closed `done` 2026-10-01): authenticated real-data MCP reads are
LIVE in production.** TASK-067's live ChatGPT feasibility check passed, so MCP is the selected
conversational adapter; OAuth/Access/`OAUTH_KV` are provisioned (see "Required secrets" and
`wrangler.jsonc`), and the owner completed the real ChatGPT OAuth link and confirmed both
`get_inventory` and `get_ready_food` succeeded against production (see `STATUS.md` 2026-10-01).
No write tool exists in deployed production code; that remains exactly the TASK-069 candidate
below, which is local-only.

**Local candidate status (TASK-069, Phase B2A): one authenticated MCP write tool
(`record_ready_food`) now exists in source only — NOT deployed.** This is the first real MCP write
candidate. Nothing in this phase has been deployed; `PRODUCTION_WRITE_COUNT` remains 0. The first
controlled production write requires a separate owner decision after an independent STRICT review
PASS of this local candidate.

## Architecture

```
REST client                         ChatGPT connector
Authorization: BRIDGE_API_TOKEN     OAuth 2.1 + PKCE S256, scoped per tool
        |                                      |
        +------------------+-------------------+
                           v
   src/index.js        — exact-path routing and separate REST/MCP auth domains
        |                       |
        |                       +-- src/oauth.js / src/mcpAuth.js
        |                           provider protocol + owner/scope/resource checks
        |                       +-- src/mcp.js
        |                           thin get_inventory/get_ready_food adapter
        |
   src/operations/*.js — pure domain functions: reimplement the exact invariants
        |                 correctKitchenStock() / _doMarkCooked() / useCookedPortion() /
        |                 finishCookedMeal() enforce client-side, against decoded Firestore
        |                 values instead of AppState.
        v
   src/firestore.js    — typed-value codec + a narrow REST client scoped to exactly one
        |                 document (users/{TARGET_UID}), one field mask at a time.
        v
   Firestore REST API  — PATCH with updateMask.fieldPaths + currentDocument.updateTime,
                          never a whole-document overwrite.
```

The authentication domains are deliberately separate:

1. REST caller -> Worker: `BRIDGE_API_TOKEN`, compared in constant time by `src/auth.js`.
2. MCP caller -> Worker: provider-issued OAuth bearer, validated by
   `@cloudflare/workers-oauth-provider`, then independently checked for the exact resource,
   expiry, an allow-listed `mealprep:read`/`mealprep:write`/combined scope, and configured owner
   subject by `src/mcpAuth.js`.
3. Browser owner -> `/authorize`: a Cloudflare Access application assertion, whose RS256
   signature, issuer, audience, `exp`, `nbf`, token type, and stable `sub` are validated by the
   Worker before consent can be completed.
4. Worker -> Firestore: the service account's JWT-bearer OAuth2 exchange, signed with Web Crypto.

The first and fourth hops predate TASK-068. Never give an MCP caller `BRIDGE_API_TOKEN` or any
Firestore credential. `src/auth.js` still owns these two unrelated REST/Firestore hops:
1. Caller -> Worker: a static bearer token (`BRIDGE_API_TOKEN`), compared in constant time.
2. Worker -> Firestore: the service account's own JWT-bearer OAuth2 exchange, signed with Web
   Crypto (no `firebase-admin` — it isn't Workers-compatible) and cached in module scope for the
   life of the isolate.

The Worker is hardcoded to exactly one Firestore document (`TARGET_UID`, a secret). No route
accepts a caller-supplied uid, collection name, or document path.

## TASK-068 authenticated MCP read layer (live in production)

`/mcp` retains the official `@modelcontextprotocol/server` v2 Web-standard Streamable HTTP
transport. The public TASK-067 probes have been removed from the model-visible surface. Exactly two
zero-input tools remain:

| Tool | Existing canonical mapping | Result |
|---|---|---|
| `get_inventory` | `getUserDocument()` -> `inventory.listInventory(doc.pantry)` | `{ ok, revision, items }`, including stable `ingredientId` values. |
| `get_ready_food` | `getUserDocument()` -> `readyFood.listReadyFood(doc.cookedMeals)` | `{ ok, revision, items }`, including stable `cookedMealId` values. |

Both declare OAuth `mealprep:read` security schemes and `readOnlyHint: true`,
`destructiveHint: false`, `openWorldHint: false`. Their strict empty input schemas reject alternate
UIDs, owners, collections, documents, and paths. The existing Firestore adapter still selects only
the server-side `TARGET_UID`. Neither MCP tool imports or invokes `patchUserDocument`, increments a
revision, creates a tombstone, or exposes a write operation.

### Selected OAuth design and evidence

The selected design is `@cloudflare/workers-oauth-provider` 1.2.1 in the same Worker, with
Cloudflare Access used only as the upstream owner sign-in gate on `/authorize`. Access Managed
OAuth was not selected as the MCP authorization server because its current contract did not
provide a clean project-controlled `mealprep:read` grant/resource model. No OAuth protocol,
cryptography, token persistence, PKCE validation, or client-registration protocol is implemented
by application code.

Source facts verified against current upstream contracts on 2026-10-01:

- OpenAI requires OAuth 2.1 authorization code + PKCE S256, RFC 9728 protected-resource metadata,
  authorization-server discovery, `resource` propagation/audience binding, per-tool
  `securitySchemes`, and runtime challenges. It prefers CIMD where supported:
  https://developers.openai.com/plugins/build/auth
- Cloudflare's provider publishes RFC 9728 metadata and Bearer challenges, persists grants/tokens
  in `OAUTH_KV`, binds tokens to the canonical resource, supports PKCE S256 and CIMD, and passes
  `ctx.auth`/`ctx.props` to the protected handler. Its `requiredScopes` option advertises rather
  than enforces scopes, so this Worker enforces the exact scope itself:
  https://github.com/cloudflare/workers-oauth-provider
- Cloudflare Access application tokens use RS256 and carry `iss`, `aud`, `sub`, `exp`, `nbf`, and
  `type`; Cloudflare says origins must validate the JWT signature and claims:
  https://developers.cloudflare.com/cloudflare-one/access-controls/applications/http-apps/authorization-cookie/application-token/
- Cloudflare supports hostname/path-specific Access on a `workers.dev` URL, so only `/authorize`
  needs to be behind Access; discovery, `/oauth/token`, and `/mcp` stay reachable by ChatGPT:
  https://developers.cloudflare.com/workers/configuration/cloudflare-access/

Project decisions:

- Canonical issuer: `https://meal-prep-conversational-bridge.shinyamadasan.workers.dev`.
- Canonical protected resource: the same origin plus `/mcp`; metadata is at
  `/.well-known/oauth-protected-resource/mcp` and authorization-server metadata is at
  `/.well-known/oauth-authorization-server`.
- Authorization requests must contain a scope set equal to exactly `{ mealprep:read }`,
  `{ mealprep:write }`, or `{ mealprep:read, mealprep:write }` (TASK-069) before a consent
  transaction is created and again before a grant is written. OAuth's ASCII-space delimiters are
  normalized and exact duplicate tokens are deduplicated; missing, empty, unknown, or any other
  combination is rejected rather than replaced with a supported set. The consent page names
  exactly the requested scope(s) and the authority they grant — a write-capable request is never
  described to the owner as read-only.
- Client registration is CIMD only; DCR is not enabled. The provider accepts the public-client
  `none` token-endpoint method with PKCE. Because the provider advertises RFC 9207 issuer
  identification, the expected current ChatGPT values are client id
  `https://chatgpt.com/oauth/client.json` and redirect URI
  `https://chatgpt.com/connector_platform_oauth_redirect`. At provisioning time, copy the exact
  client document and redirect URI shown in ChatGPT's management page; do not assume a stale value.
- The provider issues short-lived (15-minute) opaque access tokens and fixed-lifetime 14-day
  refresh grants. It validates token existence, expiry, and exact audience from KV before invoking
  MCP. The MCP handler then rechecks expiry, exact resource, an allow-listed scope set containing
  the scope the called tool requires, issuer/resource properties fixed at authorization, and both
  copies of the configured owner subject.
- The canonical `resource` is required explicitly on both authorization-code authorization and
  token/refresh requests; missing, alternate-host, and other-resource values fail closed.
- Owner sign-in is independently gated by a path-specific Access policy and by Worker validation
  of `Cf-Access-Jwt-Assertion`. Authorization uses only the exact configured stable Access `sub`;
  email, display fields, field order, and caller form values cannot select the owner.
- REST `/v1/*` remains on `BRIDGE_API_TOKEN`. OAuth bearer tokens do not authorize REST, and the
  REST bearer does not authorize MCP.

## TASK-070 authenticated MCP ready-food consumption (Phase B2B, local only — NOT deployed)

One new model-visible tool, `consume_ready_food`, bringing the surface to exactly four:
`get_inventory`, `get_ready_food`, `record_ready_food`, `consume_ready_food`. No `finish`, inventory
write, or generic mutation tool exists.

| Tool | Existing canonical mapping | Result |
|---|---|---|
| `consume_ready_food` | `readyFood.consumeReadyFood()` (TASK-071) -> the same `patchUserDocument()` path and `consumeWriteSpec()` field paths `POST /v1/ready-food/consume` uses | `{ ok, revision, item, removed }` |

- Input: exactly three required keys — `cookedMealId` (non-empty string), `servings` (a number),
  and `expectedRevision` (non-negative integer). The schema is a strict object, so a `uid`, path,
  collection, document, operation selector, or caller-supplied deletion map is rejected before any
  Firestore access, and a non-numeric `servings` or a malformed `expectedRevision` is rejected by
  the tool schema (an "input validation error") before any Firestore access.
- `servings` semantics come from `consumePortions()` and are unchanged: the value must be a finite
  number, the domain floors it first, and the floored value must be between 1 and 99 inclusive.
  So for positive input, 1 <= servings < 100 is accepted (2.9 consumes 2; 99.9 consumes 99), while
  anything below 1 or 100 and above is rejected with the domain validation error. `servings` is
  therefore advertised as a plain number, not an integer.
- Result: `item` is the resulting canonical ready-food item (including its stable `cookedMealId`)
  after a partial consume, and `null` when the final serving removed the record (`removed: true`).
- Auth: unchanged. Requires `mealprep:write` via `requireMcpWriteContext`; the OAuth layer was not
  touched.
- Partial consume: same `cookedMealId`, `portionsRemaining` reduced, `cookedMeals` and the new
  `mealConsumptions` fact written (TASK-071), `removed: false`, `item` is the updated record.
- Final serving: the record is removed from `cookedMeals` and `deletions.cookedMeals[<id>]` gets an
  ISO timestamp tombstone (plus the `mealConsumptions` fact, all in one write); `removed: true`, `item: null`. The id is
  retired — a later `get_ready_food` no longer lists it and a later consume returns `not_found`.
- Errors surface as tool errors with `isError: true`: `revision_conflict`, `insufficient_servings`
  (with the remaining count), `not_found`, and the domain validation message (including untracked
  batches). Anything else gets the tool-specific "could not be consumed" fallback.
- Annotations: `readOnlyHint: false`, `destructiveHint: true`, `idempotentHint: false`,
  `openWorldHint: false`. They are a separate constant from `record_ready_food`'s. **Replay is
  unsafe.** Re-sending a request with the same `expectedRevision` fails `revision_conflict` only
  because the first success advanced the revision; a replay with a freshly re-read revision
  consumes again. There is no automatic retry or reread-and-reapply inside the tool.

## TASK-071 consume parity with `mealConsumptions` (local only — NOT deployed)

Before TASK-071, `consume_ready_food` and `POST /v1/ready-food/consume` decremented / removed the
cooked meal but wrote no consumption fact, so those consumes never reached the Life Ledger. They now
match the app's "I ate / Used 1" path (`useCookedPortion()` + `recordMealConsumption()`).

- ONE canonical operation, `readyFood.consumeReadyFood()`, owns validation, the serving count, the
  pre-mutation snapshot, the fact, the decrement/removal and the tombstone. REST and MCP both call
  it and `consumeWriteSpec()`; there is no second path. No new MCP tool, no input/result change,
  no OAuth change (still `mealprep:write`).
- Fact: the app's closed six-field schema `{ id, cookedMealId, recipeId, mealName,
  portionsConsumed, consumedAt }` — no provenance field. `id` is `mc_<crypto.randomUUID()>`
  (collision-checked against existing ids, 10 attempts, then fails loud). `consumedAt` is one ISO
  instant generated once per command (the same instant is used for the tombstone).
  `cookedMealId`, `recipeId` and `mealName` come from the batch BEFORE removal.
- N servings in one command is ONE fact with `portionsConsumed = N` (the floored count: 2.9 -> 2),
  never N facts (MEAL_LEDGER_SOURCE_CONTRACT_V1 allows 1..99 per fact -> `portionCount`).
- Atomic write, one update-time-guarded PATCH and one revision +1. Partial: `cookedMeals`,
  `mealConsumptions`. Final serving: `cookedMeals`, `deletions.cookedMeals`, `mealConsumptions`.
  Any failure (conflict, validation, not found, insufficient servings, untracked batch, persistence)
  leaves zero change — no fact, no tombstone — and nothing is retried.
- Append-only: the bridge reads the whole `mealConsumptions` array (the read mask gained exactly
  `mealConsumptions`), passes every existing record through untouched (no canonicalising, deduping
  or reordering) and appends one. A present-but-non-array value is never overwritten; the consume
  fails instead. A batch without a string `name` cannot be described by the closed schema, so (like
  the app) it is refused rather than consumed without its fact.
- **Known gap, not backfilled:** the one pre-fix production consume, the disposable TASK-070
  acceptance record `cm_1791045734557_839`, has no matching fact. Current ready-food state is
  correct; no safe historical reconstruction was attempted. Repo evidence does not prove it was the
  only production consume.

## TASK-072 authenticated MCP pantry stock state (local only — NOT deployed)

Two model-visible tools expose the existing canonical pantry stock-state operations, bringing the
surface to exactly six: `get_inventory`, `get_ready_food`, `record_ready_food`,
`consume_ready_food`, `mark_out_of_stock`, and `mark_in_stock`.

| Tool | Existing canonical mapping | Result |
|---|---|---|
| `mark_out_of_stock` | `inventory.markOutOfStock()` -> the same guarded pantry / deletion-field write used by `POST /v1/inventory/mark-out-of-stock` | `{ ok, revision, item, unchanged, removed }` |
| `mark_in_stock` | `inventory.markInStock()` -> the same guarded pantry write used by `POST /v1/inventory/mark-in-stock` | `{ ok, revision, item, unchanged }` |

- Both accept exactly `ingredientId` (a non-empty string copied from `get_inventory`) and
  `expectedRevision` (a non-negative integer). Their strict schemas reject caller-selected uid,
  path, collection, document, staple flag, fields, operation, quantity, unit, and other extras
  before Firestore access.
- Both require the existing `mealprep:write` scope. That scope now covers cooked-meal writes and
  pantry stock-state writes; OAuth scope names, discovery, consent, and grant behavior are
  unchanged.
- `mark_out_of_stock` keeps a staple row and sets its stock state to empty. A non-staple row is
  permanently removed from the ChatGPT tool surface and receives a pantry tombstone; no MCP tool
  can recreate it. Staple or not is the app's own rule (TASK-097, see "Staple parity" below); a
  record that rule cannot read is refused as `invalid_record` without writing.
- `mark_in_stock` applies only to an existing staple and sets its stock state to full. It does not
  create items, restore removed non-staples, change quantities, or remove tombstones.
- Already-empty, already-tombstoned, and already-full requests preserve the canonical unchanged
  result: no patch and no revision bump. Mutations use one update-time-guarded patch and one
  revision increment; stale requests return `revision_conflict` and are never retried.
- The app's `correctKitchenStock()` also clears matching grocery purchase receipts and runs staple
  grocery reconciliation. MCP deliberately touches only the canonical pantry/deletion fields;
  `checkAndReplenishLowStock()` plus `saveData()` reconciles the grocery list when the app next
  opens. This eventual reconciliation is the accepted D-082 one-collection boundary.
- Both tools declare `idempotentHint: true`: replay with a freshly read revision converges to the
  canonical unchanged state; replay with the old revision conflicts. `mark_out_of_stock` is
  destructive because its non-staple path removes and tombstones the row; `mark_in_stock` is not.

## TASK-073 authenticated MCP absolute inventory count (local only — NOT deployed)

One more model-visible tool brings the surface to exactly seven: `get_inventory`,
`get_ready_food`, `record_ready_food`, `consume_ready_food`, `mark_out_of_stock`,
`mark_in_stock`, and `set_inventory_quantity`.

| Tool | Existing canonical mapping | Result |
|---|---|---|
| `set_inventory_quantity` | `inventory.setCountedQuantity()` -> `inventory.setQuantity()` -> the same guarded pantry-only write used by `POST /v1/inventory/set-quantity` | `{ ok, revision, item }` |

- Input is exactly `ingredientId` (non-empty string from `get_inventory`), `quantity` (finite number
  strictly > 0), `expectedUnit` (non-empty string) and `expectedRevision` (non-negative integer).
  There is NO replacement `unit` input; uid, path, collection, staple, delta, `unit` and any other
  extra key are rejected before Firestore access.
- `expectedUnit` is a PRECONDITION only: the model asserts the unit it read from `get_inventory`.
  It must equal the stored unit exactly (no trimming, case folding or conversion): `g` vs `kg`,
  `ml` vs `L`, `pieces` vs `cans` all fail with `unit_mismatch` and zero mutation. A row with a
  blank, null or missing stored unit also fails `unit_mismatch`. It is never forwarded to
  `setQuantity()`, never persisted and cannot relabel the row. "I have 0.65kg" against a stored
  `g` row must be resolved or clarified before the call, never sent as 0.65 with `g`.
- It is an ABSOLUTE count: "I have 7 eggs", "chicken is 650g", "only 2 cans left". It is not
  "bought 7" or "add 500g". For a supported "used 3" delta, use `consume_stock` instead.
- Zero and negative quantities are rejected with a pointer to `mark_out_of_stock`. The tool never
  translates zero into an out-of-stock call, and never creates a zero-quantity row.
- The row's stored unit is preserved and nothing is converted.
- Explicit staple rows are refused (staples are tracked by stock level: use `mark_in_stock` /
  `mark_out_of_stock`). Since TASK-097 staple-ness is the app's own rule, and a presence-only row
  (no usable quantity and unit) is refused as `presence_only` before the unit precondition. Unknown
  or tombstoned ids return `not_found`.
- A same-value set is NOT a no-op: canonical `setQuantity()` always stamps `updatedAt`, so it is a
  normal guarded write with one revision increment. Replay with the old revision conflicts.
  `destructiveHint: true` because the tool overwrites an existing quantity (false means additive
  updates only). `idempotentHint: true` by the MCP definition (same arguments, no additional
  effect): `expectedRevision` is one of the arguments, so an exact replay is a `revision_conflict`
  with zero mutation; a call with the new revision is a different call.
- One update-time-guarded pantry patch; stale `expectedRevision` returns `revision_conflict` with no
  mutation and is never retried. Requires the existing `mealprep:write` scope; OAuth is unchanged.

## TASK-076 authenticated MCP stock consumption (integrated and deployed)

`consume_stock` adds a semantic quantity delta for one existing pantry row; the current local MCP
surface at TASK-076 had exactly eight tools. That reviewed candidate was integrated and deployed;
TASK-077 later added one more tool.

- Input is exactly `ingredientId`, `quantity`, `expectedUnit`, and `expectedRevision` (TASK-093
  adds `requestId`, TASK-094 the optional `boughtDate`). The id must
  come from `get_inventory`; duplicate-name matches require asking which row. The amount is the
  delta used, never an absolute resulting quantity. Extra uid/path/collection fields fail before
  Firestore access.
- The pure `operations/quantity.js` helper accepts exact same-unit arithmetic and exact metric
  scaling only between `g`/`kg` and `ml`/`L`. It does not infer cups, density, aliases, or
  count-to-mass conversions. Unknown or blank stored units fail safely.
- Partial quantity consumption is limited to explicitly non-staple rows. Over-consume returns
  `insufficient_stock` and writes nothing. Exact-zero non-staple consumption uses the canonical
  removal plus pantry tombstone path. Partial staple consumption is unsupported; exact depletion
  uses `markOutOfStock()` to retain the staple id and set `stockLevel: 'empty'`. A presence-only
  row is refused as `presence_only` and an unreadable one as `invalid_record` (TASK-097), without a
  write.
- The tool uses `mealprep:write`, one observed revision, and one update-time-guarded patch. It never
  retries and is non-idempotent: replaying with a fresh revision consumes again. Its write boundary
  is pantry, `deletions.pantry` only for exact-zero non-staple removal, and the normal version field.
  Shopping, ready food, `mealConsumptions`, and recipe data are untouched.
- “All” is only an exact delta after reading the current quantity, unit, and revision. “Half an
  egg” is supported only when the row is explicitly in `pieces` or `pcs` and the user’s amount is
  exactly represented in that same unit; those spellings remain distinct and the Worker invents
  no conversion.

## TASK-077 authenticated MCP stock replenishment (integrated and deployed)

`add_stock` adds an exact purchase delta to one active existing pantry row. The MCP surface has
exactly nine tools. Reviewed candidate `9561f665` is deployed as Worker version
`4e0200cc-7e4d-4559-b9fe-00a2e2ef299f` (100%); the production pilot passed (see TEST_REPORT.md).
Shopping preservation is supported by code/review evidence only (the write mask is `pantry` plus
`version`); it was not verified live because no shopping read tool exists.

- Input is exactly `ingredientId`, `quantity`, `expectedUnit`, and `expectedRevision` (TASK-093
  adds `requestId`, TASK-094 the optional `boughtDate`). The stable id
  must come from `get_inventory`; duplicate-name matches require asking which row. Quantity is the
  amount bought, never an absolute total. The Worker adds it to the live stored quantity. Extra
  uid/path/collection, date, storage, or other metadata keys fail before Firestore access.
- `operations/quantity.js` is reused: exact same-unit arithmetic and only `g`/`kg` or `ml`/`L`
  metric scaling. No density, cups, pieces-to-mass, package/can conversion, alias, or fallback.
  `expectedUnit` asserts the unit used for the delta and is never persisted.
- The existing row id and purchase, expiry, storage, category, and other metadata are preserved;
  only quantity/update time change for a non-staple. Numeric staples add the delta and become
  `stockLevel: 'full'`. Stock-level-only staples are refused with a direction to `mark_in_stock`.
- Printed-expiry rows cannot merge, matching app purchase-merge behavior. It never resets purchase
  dates to make old stock look fresh. (Superseded by TASK-094: mergeability now comes only from the
  shared safety verdict for the household day, and fridge safety lots need `boughtDate`.)
- Absent and tombstoned ids are refused; `add_stock` never creates or resurrects a row. A removed
  non-staple must be re-added through the app.
- One `mealprep:write` authorization, one observed revision, one update-time-guarded pantry patch,
  and no retry. Overflow, precision loss, stale revisions, unsupported units, and unsafe metadata
  fail without mutation. The delta is non-idempotent and must not be replayed with a fresh revision.
- Shopping, ready food, meal-consumption history, recipes, and unrelated inventory remain untouched.
  The app may perform its existing grocery reconciliation on a later open; this Worker does not.

## TASK-092 truthful reads: a safety verdict on every item (PROP-041 P1-2, local only — NOT deployed)

Closes audit C1 (chat could call unsafe or unknown food available) and C3 (`record_ready_food`
description drift). Read tools and descriptions only: no write behaviour, tool, OAuth, route,
secret or Firestore change. Deploy is held for the owner (BQ-032).

- **Household calendar day.** `src/householdDay.js` turns the injected clock into a `YYYY-MM-DD`
  day in `HOUSEHOLD_TIME_ZONE` (`wrangler.jsonc` `vars`, `"Asia/Manila"`) with
  `Intl.DateTimeFormat`. One setting for the household, not per person. A missing or invalid zone
  throws `InfrastructureError` and the read fails before any Firestore access; the Worker never
  guesses a day. (TASK-094 replaced the UTC ±1-day guard inside `add_stock` with this day.)
- **`get_inventory`** items add `category`, `purchaseDate`, `expiryDate`, `dateMode`,
  `printedDateKind` (string or null) next to the existing fields, plus
  `safety: { status, reason, label, daysLeft, usable }` from `pantrySafety()` in
  `operations/inventory.js`. It uses only the shared rules (`shared/foodSafety.js`, D-091) on the
  default storage path (no `PANTRY_KNOWLEDGE`): a lot with no `storage` whose exact name has no
  INGREDIENT_DB storage is `unknown`.
  - `status` is `ok | use-soon | check | expired | unknown` from `pantryDateSignal()`.
  - `usable` is `pantryLotAvailable()`, except that `expired` or `unknown` is never usable (D-091:
    stricter than the app for a staple past its printed use-by).
  - `daysLeft` is the sooner of the app's date estimate and the fridge safety limit
    (`pantryFridgeSafety()`), so chat is never told "1d left" for raw chicken whose 2-day limit
    ends today. This can only turn `ok` into `use-soon`; it never changes `usable`.
  - A record the shared rules cannot read (for example a non-string `category`) is
    `unknown`/`unreadable-record` instead of failing the whole read.
- **`get_ready_food`** items add the same `safety` object from `readyFoodSafety()` in
  `operations/readyFood.js`: `cookedDateSignal()` plus `cookedMealAvailable()`, the app's own
  `getReadyFoodSuggestions()` rule (moved to `shared/foodSafety.js` with `portionCountOrNull()` and
  `cookedMealTracksPortions()`; app wrappers keep the old names). A missing or invalid
  `cookedDate`, or an unreadable fridge shelf life, is `unknown` (not usable). A frozen batch with
  a valid `cookedDate` and no freezer quality window is `ok` (freezing is a quality limit).
- **Descriptions.** Both read tools say: never suggest `usable:false`; `unknown` is not usable;
  `check` means look at it first; `expired` is never usable. `record_ready_food` now says that
  without a `source` the app still applies its 4-day fridge limit from `cookedDate`.
- **Schemas.** Read items use strict `inventoryReadItemSchema()` / `readyFoodReadItemSchema()`.
  Write results keep `inventoryItemSchema()` / `readyFoodItemSchema()` unchanged. REST `/v1/*`
  reads are unchanged.
- Tests: `test/household-day.node.js` (Manila midnight, month end, leap day, fail closed),
  `test/mcp-safety.node.js` (response verdict = shared verdict for every case in both parity
  fixtures and three `today`s, the boundary end to end, D-091, descriptions, schemas) and
  `test/ready-food-parity.node.js` (Node side of `tests/fixtures/ready-food-parity.json`).

## TASK-093 no duplicate writes: required `requestId` + atomic request record (PROP-041 P1-3, local only — NOT deployed)

A retried or replayed chat write can never apply twice. MCP write tools only; REST `/v1/*` routes
and the read tools are unchanged. Deploy is held for the owner (BQ-032).

- **Required `requestId`** on all seven MCP write tools (`record_ready_food`,
  `consume_ready_food`, `mark_out_of_stock`, `mark_in_stock`, `set_inventory_quantity`,
  `consume_stock`, `add_stock`): a string of 8-128 characters from `[A-Za-z0-9_-]`. The public
  schema enforces it and `requests.validateRequestId()` repeats the rule inside the adapter, so a
  missing or malformed id is a validation error before any Firestore access. Each description
  tells chat to generate a new id per change and to resend the SAME id when retrying that change.
- **One atomic commit.** `firestore.js` `commitRequestWrite()` sends ONE `documents:commit` with
  two writes: (a) the same guarded user-document update as before (same field paths plus
  `version`, version + 1, `currentDocument.updateTime` precondition, or `exists:false` for a
  not-yet-created document) and (b) a create-only `users/{uid}/mcpRequests/{requestId}` document
  (`currentDocument.exists:false`). Both apply or neither does. `patchUserDocument()` is now used
  by REST only.
- **The request record** (`operations/requests.js` `buildRequestRecord()`): `tool`, `argsHash`
  (SHA-256 hex of the canonical, key-sorted JSON of the arguments without `requestId` and
  `expectedRevision`), `actor` (the OAuth owner subject), `createdAt` and `expireAt` (Firestore
  timestamps; `expireAt` = `createdAt` + 30 days), `revisionBefore`, `revisionAfter`, `result`
  (the exact tool result), and `before`: a full copy of every pantry / cookedMeals record the write
  changed or removed, plus `before.deletions.{pantry|cookedMeals}[id]` = the prior tombstone value
  of every tombstone entry the write touched (`null` = there was none). A record the write only
  creates (`record_ready_food`) has no `before`. `added` = `{ pantry?, cookedMeals?,
  mealConsumptions? }`: full copies of the records the write added (a new id), e.g. the new batch
  from `record_ready_food` or the ledger fact `consume_ready_food` appends. `before` + `added` are
  TASK-095's undo input.
- **Replay.** The adapter reads the request record first (after auth and validation, before the
  user document). Same `requestId` + same tool + same `argsHash` returns the stored result with
  `replayed: true` and writes nothing, even if `expectedRevision` is now stale. Same `requestId`
  with different arguments or a different tool is `request_id_reused`, zero writes. If the commit
  fails its precondition and the request record now exists (a concurrent call with the same id
  won), the record is read back and answered the same way; otherwise it is `revision_conflict` as
  before. `replayed` is optional in every write output schema and present only on a replay.
- **No-ops spend their id.** `mark_out_of_stock` / `mark_in_stock` on an already-out / already-
  full item return `unchanged: true` and leave the user document (and `version`) untouched, but
  still commit the request record alone. A lost-response retry with the same id gets the same
  answer instead of applying a change nobody confirmed (e.g. after the item was restocked in the
  app); the id cannot be reused for a different change.
- **Safe id lookups.** Write lookups (`findPantryIndex()`, `findMealIndex()`) now use the reads'
  `readableId()` rule: a stored id that is not text or a finite number is skipped instead of being
  passed to `String()`, which can throw (TASK-092 review carry-over). REST uses the same lookups.
- Tests: `test/mcp-request-ids.node.js` (schema and validation on every tool, commit shape, record
  contents and 30-day `expireAt`, `before` snapshots, replay after success / stale revision /
  timeout that landed, concurrent identical and different requests, reuse, no-op, transport, the
  hostile-id lookups). Existing write-tool tests send a fresh `requestId` per call
  (`test/support/requestIds.js`); the fake Firestore models `documents:commit` and the
  `mcpRequests` subcollection.

**One-time owner steps before this can be deployed (NOT performed by TASK-093):**

1. **IAM.** The bridge's custom Firestore role holds only `datastore.entities.get` and
   `datastore.entities.update` (see "Production enablement checklist"). A request record is a NEW
   document, so the role also needs `datastore.entities.create`. Without it every MCP write fails
   closed (a permission error, nothing written). Grant it, then verify with one controlled write.
2. **TTL policy.** In the Firebase / Google Cloud console, add a Firestore TTL policy on
   collection group `mcpRequests`, field `expireAt`. Firestore then deletes each record some time
   after its `expireAt` (typically within a day or so; deletion is not instant). No code or
   pruning job depends on it; until it exists, records simply stay.

## TASK-094 safe purchase handling in `add_stock` (PROP-041 P1-4, local only — NOT deployed)

Closes audit C2: new food never inherits an older or unsafe lot's clock, and no bought date is
invented (owner decision 4). No new tool and no lot creation (Phase 2). Read tools and the other
write tools are unchanged; `requestId` / `expectedRevision` guards are unchanged.

- **One gate: the shared verdict.** `requireMergeableLot()` in `operations/inventory.js` decides
  with `pantrySafety()` (TASK-092, built on `shared/foodSafety.js`) for the household day
  (`HOUSEHOLD_TIME_ZONE`, same `householdDayFromEnv()` and injectable clock as the reads). The
  bridge-only `CATEGORY_SHELF_LIFE_DAYS` defaults and the UTC ±1-day skew window are removed.
- **Refused, zero writes, no request record** (validation error; the message says to "record the
  new purchase separately in the app"): a lot `get_inventory` would call `invalid-record`
  (`readableLot`), a lot whose stored `storage` is not exactly `fridge`, `freezer` or `counter`
  (`''`/null fall back to the shared inference; `'Fridge'` or `{}` would skip the fridge limits), a
  lot with a printed date (use-by or best-before, staple or not), or a lot whose verdict is
  `expired`, `unknown` or `check`. A lot whose only problem is
  being out of stock (`reason: out-of-stock`, e.g. an empty staple with in-date or no dates) can
  still be refilled: that is not a date problem.
- **Fridge safety lots** (shared `pantryFridgeSafety()` non-null: raw meat, poultry, seafood, ground
  and variety meat, sausage, cooked food) need the new optional input `boughtDate` (`YYYY-MM-DD`,
  the day the NEW stock was bought). Missing ⇒ `needs_bought_date: …` (chat asks the user; it may
  use today only if they said "today" or "just bought"). A different day than the lot's
  `purchaseDate` ⇒ refused as a separate lot. The same day ⇒ merge.
- `boughtDate` must be a real calendar day not after the household day; a malformed or future date
  (and an invalid `HOUSEHOLD_TIME_ZONE`) fails before any Firestore access. Other lots keep their
  stored dates; a supplied `boughtDate` EARLIER than the lot's bought date is refused (older stock
  must not take a newer clock), a later or equal one merges.
- `boughtDate` is a business argument, so it is in the request's `argsHash`: the same `requestId`
  with a different (or missing) `boughtDate` is `request_id_reused`.
- **Stated back.** The success result adds `lot: { boughtDate, storage, storageSource }`: the
  lot's stored `purchaseDate` when it is a real calendar day (else null), its storage, and
  `storageSource` = `recorded` (stored on the lot) or `inferred` (no storage recorded; guessed from
  the ingredient, and chat says so) or null.
- Tests: `test/operations-add-stock.node.js` (every refusal branch, each fridge safety class,
  the lot at its limit: "Use today" merges, the next day is refused; boughtDate validation;
  staple/non-safety merges and the stated-back lot) and `test/mcp-add-stock.node.js` (zero writes
  and no request record on refusal, the Manila/UTC household-day boundary both ways, schema
  and time-zone failures before Firestore, replay and `request_id_reused` on a changed
  `boughtDate`).

## TASK-095 recoverable chat changes: `undo_request` (PROP-041 P1-5, local only — NOT deployed)

One new write tool, `undo_request({ requestId, undoRequestId, expectedRevision })` (ten tools in
all). `requestId` names the earlier chat change to undo; `undoRequestId` is the undo's OWN id
(same 8-128 `[A-Za-z0-9_-]` rule), so the undo is itself recorded and replay-safe through the
shared TASK-093 adapter: the same `undoRequestId` + same `requestId` replays, a different
`requestId` is `request_id_reused`. Logic lives in `operations/requests.js`
(`checkUndoable()`, `planUndo()`, pure); `mcp.js` stays a thin adapter.

- **Input it needs.** Every new request record also stores `after` (the after-state of each
  record the write changed or added, and the value it left in each tombstone entry it touched).
  Records without it (none are deployed) are refused as `undo_record_incomplete`.
- **What it restores.** Changed records get their `before` copy back; removed records come back
  with the same id and their tombstone is deleted (the app's restore, D-083); every restored record
  gets `updatedAt` = the undo time. A ready-food batch the request created is removed again with a
  fresh tombstone (D-071). Other tombstone entries the request touched return to their prior value.
- **ONE commit, three writes:** the guarded user-document update, the undo's create-only record
  (with `undoes`), and `undoneBy` on the original record under that record's `updateTime`
  precondition — two undos of one request can never both apply.
- **Refused with zero writes** (reason is the text prefix): `request_not_found` (no record, or
  removed by the TTL policy), `undo_expired` (now >= `expireAt`, injected clock), `undo_of_undo`,
  `already_undone`, `nothing_to_undo` (a no-op original), `undo_not_supported`
  (`consume_ready_food`, see below), `undo_record_incomplete`, `changed_since` (an affected record
  or tombstone differs from the request's after-state, or the batch to remove was eaten from) and
  `id_in_use` (a removed id is back). `revision_conflict` as for every write. A refusal does NOT
  record the `undoRequestId`: it stays unspent and a retry re-evaluates.
- **Known limits (accepted).** Two chat changes to the same record: only the LATER one can be
  undone; after undoing it, the earlier one is still refused as `changed_since` (the record now
  holds the earlier change's `before`, not its `after`, and has a new `updatedAt`). A revived record
  is appended at the end of its array, not at its old position (order carries no meaning in the
  app). A batch `record_ready_food` added had no `updatedAt`; the app stamps one on load and saves
  it, so for an added record whose written copy had no `updatedAt`, a live `updatedAt` alone is not
  a change (every other field must still match).
- **Eaten food is never undone.** `mealConsumptions` facts are append-only with a closed schema and
  `portionsConsumed` 1..99 (ledger contract), so there is no way to delete or offset one. Undoing
  `consume_ready_food` is refused (`undo_not_supported`); the user corrects portions in the app.
  No undo ever writes `mealConsumptions`.
- **IAM:** marking `undoneBy` is an update of an `mcpRequests` document; the role's existing
  `datastore.entities.update` covers it (plus TASK-093's `create`).
- Tests: `test/mcp-undo.node.js` (undo of each write tool, stale-after-edit, removed id reused,
  tombstone changed, expired, missing, incomplete record, no-op original, double undo sequential and
  concurrent, the original-record precondition alone, undo-of-undo, replay, reused id).

## TASK-097 staple parity and `tracking` (PROP-041 P2-0a, local only — NOT deployed)

Before TASK-097 the bridge had no `INGREDIENT_DB`, so a pantry record with no `staple` flag and a
category other than `Pantry` was refused as `ambiguous` by every stock write (59 of 97 real lots).
The bridge now uses the app's own rule from the shared core.

- **Parity rule.** `classifyStaple()` / `isStapleRecord()` (`operations/inventory.js`) call
  `MealPrepFoodSafety.isStaple` (`shared/foodSafety.js`), the same function `app.js` uses: stored
  `staple === true` / `false` -> exact-name (case-insensitive, untrimmed) `INGREDIENT_DB.isStaple` ->
  category `Pantry` in any case -> otherwise non-staple. Aliases and near-miss names do not match.
  `test/mcp-staple-parity.node.js` checks the bridge against `isStaple` for every fixture.
- **Unreadable records are never guessed.** A record the shared rule throws on (not an object; a
  name or category that is a number, map or array where the rule reads it), or one the read gate
  (`readableLot`) rejects (a non-text unit/storage/name, a non-number quantity, an unknown
  `stockLevel`), is `invalid`: `get_inventory` flags it `safety.reason: 'invalid-record'`, `usable: false`, `tracking: null`, and
  every write tool refuses it as `invalid_record` with zero writes and no request record.
- **`tracking` on `get_inventory` items.** `level` = a staple (tracked by `stockLevel`; use
  `set_stock_level` (TASK-098) or `mark_in_stock` / `mark_out_of_stock`; `add_stock` / `consume_stock` also accept a staple with a
  recorded quantity, in its exact unit). `quantity` = a non-staple with a finite `quantity` (any
  sign; the app treats <= 0 as not available) and a non-blank `unit` (the quantity tools apply). `presence` = a non-staple without a
  usable quantity or unit: no amount is known. `tracking` never says whether an item is available:
  use `inStock` and `safety.usable` (a presence item can read out of stock or unsafe; TASK-098
  review). `null` only for an invalid record. Write-result items keep their existing shape (no `tracking`).
- **Quantity tools refuse presence lots.** `set_inventory_quantity`, `consume_stock` and `add_stock`
  return a `presence_only` validation error telling chat to ask the user for the amount (never
  invent one): zero writes, no request record, so the `requestId` is not spent.
- **What changes in practice.** A formerly `ambiguous` lot now gets the app's answer: a counted
  non-staple works with the quantity tools (still behind the P1-4 `add_stock` safety refusals);
  `mark_out_of_stock` removes a non-staple with a tombstone (undoable, TASK-095) and keeps an
  `INGREDIENT_DB` staple such as `Garlic (Bawang)` as `stockLevel: 'empty'`. `requestId`,
  `expectedRevision`, undo and every other Phase 1 guard are unchanged. No stored record changes.
- The `ambiguous` error code is still mapped by the REST and MCP layers but is no longer produced
  for staple classification. Over REST, `mark-out-of-stock` and `mark-in-stock` refuse an
  unreadable record as `422 validation_failed` whose message starts `invalid_record:` (accepted,
  TASK-097 review S4). REST `set-quantity` is the raw absolute write (D-082/TASK-065) and is NOT
  classified: it still writes such records (pre-existing; REST has no known client and is slated
  for retirement or parity, release checklist 2.1).

## TASK-099 register and correct pantry items: `add_pantry_item`, `update_pantry_item` (PROP-041 P2-1 + P2-2, local only — NOT deployed)

Two MCP write tools, both through `requestWriteTool()` (required `requestId` + `expectedRevision`,
one atomic commit with the request record, undoable). Logic lives in `operations/pantryItems.js`
and uses only the shared rules (`MealPrepFoodSafety`) and `MealPrepReadyFoodContract`; no app-only
table (`PANTRY_KNOWLEDGE`) is copied. Every refusal below happens before the commit: zero writes, and
the `requestId` stays unspent (the same id can carry a corrected call).

"Safety lot" below = a lot with a fridge safety limit (`pantryFridgeSafety` on the lot as if in the
fridge: raw meat, poultry, seafood, ground, variety, sausage, cured or cooked food), a lot whose
stored or declared `foodType` is a safety type (D-093, below), or a meat or fish name
`INGREDIENT_DB` does not know (see `unrecognized_food`). Messages call it "raw meat, poultry or
fish, or a food the bridge cannot classify".

- **`foodType` (D-093, owner decision after STRICT review 6).** One of `raw-meat`, `raw-poultry`,
  `raw-seafood`, `cured-meat`, `cooked`, `produce`, `dairy`, `eggs`, `bread-grain`, `pantry`,
  `condiment`. There is no "other" and no default. It is **required on `add_pantry_item` when the
  name is not an exact or alias `INGREDIENT_DB` entry**: missing -> `needs_food_type` (zero writes,
  `requestId` unspent). Chat sends it only when the user's own words make the type plain ("raw
  chicken thighs" -> `raw-poultry`, "leftover adobo" -> `cooked`); otherwise it asks, and never
  guesses (the tool description says the same). A known name needs no type. Ready-to-eat food the
  user cooked belongs in `record_ready_food`, not here.
  - The five **safety types** and their fridge limits: `raw-poultry` and `raw-seafood` 2 days,
    `raw-meat` and `cured-meat` 3, `cooked` 4. A lot with one is a safety lot: storage and bought
    date are stated (`needs_storage` / `needs_bought_date`), never the counter (`unsafe_storage`),
    and refused in the fridge when already past the limit (`past_safety_limit`). In the fridge
    `shelfLifeDays` is capped at the limit.
  - The type is **stored on the record** as `foodType` (the one stored-shape change D-093 allows;
    the app ignores it). For an unknown name it also sets `category` (`raw-*` / `cured-meat` /
    `eggs` -> `Protein`, `cooked` -> `''`, `produce` -> `Vegetable`, `dairy` -> `Dairy`,
    `bread-grain` -> `Grain`, `pantry` / `condiment` -> `Pantry`) and so `shelfLifeDays`
    (`categoryShelfLife`), so the app's own read is as close to the type as the D-090 freeze allows.
    An unknown name typed `pantry` or `condiment` is stored with `staple: false` (category Pantry
    would otherwise read as a staple in the app). A known name keeps its DB category unless a safety
    type is declared.
  - **Names can only make it stricter.** `food_type_conflict` (zero writes, ask the user): a
    non-safety type on an unknown name that the name words below read as raw meat, poultry, fish or
    cured meat ("Pork mince" as `pantry`); or, on a known name, a type with a longer fridge limit than
    the shared class ("Chicken Breast" as `cooked`, `raw-meat` or `produce`). A safety type on a
    meat name is accepted, and the shorter of the type's and the name's limit applies ("Pork mince"
    as `raw-meat` is 2-day ground).
  - **Reads** (`get_inventory`, `pantrySafety`) take the strictest of the shared clock, the name clock
    and the stored type's clock in the fridge, so a lot typed `raw-poultry` with a 30-day shelf life
    and no category is expired on day 3.
  - App edits keep the field: the app's pantry edits change the record in place
    (`applyPantryStorage`, `updatePantryDate`) and `buildFirestorePayload()` saves the whole
    `pantry` array, so unknown fields survive app saves and the whole-record sync merge. If the app
    ever drops it, the bridge falls back to the shared and name rules.

- **`add_pantry_item`** creates ONE lot shaped like the app's manual Add / grocery `buy_` path:
  `id` `buy_<ms>_<rand5>`; `name` (trimmed, used as given); `category` = the `INGREDIENT_DB` entry
  for the exact name, else for an exact alias (`stockIngredientEntry`, so "chicken fillet" is stored
  as Protein and the app's Kitchen card applies the poultry limit), else the app's loose
  `inferCategory()` substring match **only when it gives Protein to a name that already reads as raw
  meat, poultry or fish** — any name the name-only rules below match is stored as `Protein`
  (review SF2), so the shared fridge limits apply to it in the app and here — else `''`; `purchaseDate` = `boughtDate`, default the household day
  (`HOUSEHOLD_TIME_ZONE`), never in the future; `shelfLifeDays` = exact-name `INGREDIENT_DB` value,
  else `categoryShelfLife(category)` (the app's `ingredientShelfLife()`), and for a name-only
  meat or fish match never longer than its name-only limit ("Pork mince": 2 days, not the 3-day
  Protein default); `storage`; `quantity`
  (> 0, else `null`); `unit` (given, else the DB unit, else `''`); `staple` (given, else
  `!!INGREDIENT_DB.isStaple` when the name is in the DB, else left unset — the app's own rule);
  `stockLevel` for a stored staple (`level`, default `full`; `level` on a non-staple is refused);
  a printed date -> `expiryDate` + `dateMode: 'expiry'`, `printedDateKind` only for `best-before`;
  `updatedAt` now. Keys the app would leave `undefined` are omitted.
- **Storage (D3).** A given storage wins (`storageSource: 'given'`). Otherwise
  `defaultInferStorage(name)` (`storageSource: 'inferred'`, stated back). Refused with
  `needs_storage` when the shared rules give no storage or for a safety lot. Owner-facing spec
  note (review SF4): `defaultInferStorage` returns empty for most groceries (every name not in
  `INGREDIENT_DB`, and DB entries with no storage), so chat usually asks where an item is kept.
  That is the safe outcome, not a bug. Safety lots also need an explicit `boughtDate` (`needs_bought_date`; never assumed
  to be today) and are never stored on the counter (`unsafe_storage`). A fridge lot already past its
  fridge safety limit is refused (`past_safety_limit`). **Name-only rules** (only for a name
  `INGREDIENT_DB` does not know by name or alias): the shared raw poultry / seafood / whole-cut /
  variety / sausage words; the ground-meat words `giniling`, `hamburger`, `stew meat`, `mince`,
  `meatball(s)`, `patty` / `patties` / `burger patties` (not "minced", which also names prepared
  vegetables; ground is checked first, so "Pork mince" is 2-day ground, not 3-day whole cut); and
  words the shared regex does not list (review SF3): `bratwurst`, `kielbasa`, `ham` / `sliced ham`,
  and fish and shellfish such as cod, mackerel, trout, halibut, haddock, pollock, snapper, sea bass,
  catfish / hito, tanigue, lapu-lapu, maya-maya, milkfish, dalagang bukid, tulingan, swordfish,
  lobster, octopus, eel, herring; and (review 3 SF-2) tocino, tapa, pata, gizzard(s), oxtail,
  rabbit, quail; and (review 4) mutton, venison, carabao (whole cut, 3 days), goose, pheasant
  (poultry, 2 days), crayfish, crawfish (seafood, 2 days); and (review 6 MF-4) cream dory, dory,
  pangasius, basa, pompano, grouper, talaba, kani (seafood, 2 days), hen / cornish hen, pato
  (poultry, 2 days), kambing (whole cut, 3 days), luncheon meat, deli meat, bologna (cured, 3 days),
  and fillet / filet (fish or meat, the stricter 2 days). Sardines and anchovies are left out on purpose: they are commonly canned and kept
  on the counter, so a name-only match would refuse a shelf-stable tin there. A match needs a stated
  storage and bought date, is never on the counter, needs a safety `foodType` (D-093: no type is
  `needs_food_type`, a non-safety type is `food_type_conflict`) and is stored with that type's
  category (`Protein`). With a safety type every such name has a fridge limit, so since D-093 cod,
  mackerel, bratwurst, meatballs, venison and the like **are recorded in the fridge** on the stricter
  of the type's and the name's limit ("Cod fillet" as `raw-seafood`: 2 days). `unrecognized_food`
  remains only for a lot with no type and no shared limit (an app-created lot) being moved into the
  fridge by `update_pantry_item` or an undo.
- **Names fail closed (review 5 MF-A, `src/operations/nameSafety.js`).** For a name `INGREDIENT_DB`
  does not know, ANY of the meat or fish words above anywhere in the name makes it a safety lot,
  whatever joins it to the rest ("w/", "+", "/", "-", ";", "(...)", "plus", "on", "n", or nothing):
  "Chicken wings w/ BBQ sauce", "Chicken wings/BBQ sauce", "Chicken wings (BBQ sauce)", "BBQ sauce
  chicken wings", "Chicken thighs marinade", "Pork chops w/ rub", "Salmon fillet w/ butter", "Pork
  belly + seasoning", "Beef strips (oyster sauce)", "Chicken n gravy" are all raw protein. When
  several meat words match, the shortest limit wins ("Beef tapa" is 2-day cured, not 3-day beef). A
  meat word is cleared ONLY when:
  - a false-friend word comes **immediately after it as one phrase** (only spaces or hyphens
    between, optionally a sauce-style word: curry, bbq, barbecue, teriyaki, satay): sauce, stock,
    broth, bouillon, powder, granules, gravy, cheese, mayo/mayonnaise, flavored/flavoring, bun,
    seasoning, rub, marinade, dressing, paste, ketchup, chips, crackers, crisps, noodles, ramen,
    yogurt; and "balls" only after fish, squid, shrimp, prawn, cuttlefish, lobster or crab ("Fish
    balls"; "Beef balls" stays raw beef). The vague false friends **butter, oil, cream, milk, eggs,
    mushroom clear only when they END the name** (review 6 should-fix): "Fish oil", "Quail eggs",
    "Chicken eggs" pass; "Chicken butter masala", "Fish oil marinated tilapia", "Chicken mushroom
    rice" do not. "Oyster mushroom(s)" clears wherever it stands. So "Steak sauce", "Fish sauce",
    "Chicken stock", "Beef broth", "Goat cheese", "Oyster sauce", "Tuna mayo", "Chicken-flavored
    ramen", "Hamburger buns", "Eel sauce", "Shrimp paste", "Mutton curry paste" pass; "Beef steak
    sauce", "Pork rib, oyster sauce", "Fish sauce chicken" do not (another meat word, or a meat word
    with nothing after it, is still standing);
  - a veggie word (veggie, vegan, vegetarian, meatless, meat-free, plant-based) comes RIGHT before
    it, with only ground / minced / burger / style allowed between (review 6 MF-3): "Vegan chicken
    nuggets", "Plant-based ground beef", "Veggie burger patties", "Meatless meatballs" pass;
    "Vegetarian-fed chicken thighs" and "Chicken wings with vegan dip" do not;
  - "dried" / "dehydrated" comes right before a **fish or seafood** word (review 6 should-fix):
    "Dried Fish (Tuyo)", "Dried squid" pass; "Dried pork", "Dried chicken", "Dried beef strips" and
    "Chicken wings with dried herbs" do not;
  - canned / tinned / jarred stands right next to it (review 6 MF-2): right before it with at most
    two plain words between ("Canned corned beef", "Canned pork and beans", "Canned tuna flakes"), or
    right after it as "(canned)" / "in can" with at most two plain words between ("Tuna (canned)",
    "Chicken thighs (canned)", "Chicken thighs in a can"). A joining word (and, with, in, on, plus,
    ...) or a sauce word between blocks it, and a preserved word elsewhere in the name clears
    nothing: "Canned corn and chicken thighs", "Raw chicken (jarred sauce)", "Chicken with rice
    (canned)" are raw poultry;
  - it is part of a fixed non-meat form: "lamb's lettuce" (straight or typographic apostrophe),
    "hearts of palm", "artichoke / palm / celery / romaine / lettuce hearts", "gooseberries". The
    rest of the name is still read ("Artichoke hearts with chicken" is raw poultry).
  No shared exclusion word (canned anywhere, beans, tofu, eggs, lentils) clears a meat word on its
  own any more.
  Several of these names ("... BBQ sauce", "... oyster sauce", "... seasoning") are condiments to the
  shared `stockFoodClass`, so the shared rules give them no fridge limit: they are refused in the
  fridge (`unrecognized_food`) and can be recorded in the freezer.
- **Accepted friction (review 5 should-fix, D-093, by design, no allowlist).** Shelf-stable meat or
  fish named without saying so, such as "Mackerel in tomato sauce", "Pork and beans", "Vienna
  sausage", "Liver spread", "Beef jerky" or "Bacon bits", reads as meat: typed `pantry` it is
  `food_type_conflict`, typed `cured-meat` it is refused on the counter (`unsafe_storage`).
  **Workaround:** have the user say canned or tinned next to the meat word ("Canned pork and beans",
  "Canned liver spread"; jarred works for fish only since review 7), which records it on the
  counter, or record it in the app.
- **Review 7 name rules (STRICT review 7, `nameSafety.js`).**
  - **Bare meat words (MF-2):** `meat` / `meats` read as raw meat (whole cut, 3 days): "Raw meat",
    "Meat", "Mixed meat", "Meat for sinigang"; "Ground meat", "Minced meat", "Mince meat" are 2-day
    ground. Cleared only by "coconut meat", "imitation meat", "plant-based meat" (right before) and
    "meat tenderizer / tenderiser / substitute / alternative", "meat-free" (right after); the veggie
    words still clear what follows them ("Meat-free sausages"). "Luncheon meat" stays 3-day cured.
  - **INGREDIENT_DB-derived words (MF-2):** at module load, every `INGREDIENT_DB` entry whose shared
    fridge class is a raw-protein class (poultry, seafood, ground, whole cut, raw sausage, variety,
    cured) adds its name and aliases (lowercased, word-bounded, optional plural s; "Pork Belly
    (Liempo)" gives "pork belly" and "liempo") as name words with **that entry's class and fridge
    limit** (`DB_DERIVED_RULES`). So "Karne ng baka", "Karne ng baboy", "Baka strips", "Sugpo heads",
    "Calamares rings" read as raw protein. The hand-written lists stay. **Behaviour change:** words
    from entries with a 1-day limit now read 1 day in unknown names ("liver", "atay" 1-day variety;
    "crab", "alimasag", "tahong", "mussels", "clams", "halaan" 1-day seafood; before 2), and "Smoked
    Sausage" (which the shared rules exclude from raw sausage and give no limit) gets the 7-day cured
    clock of the Hotdog alias "sausage" (stricter only; the parity fixture verdict is unchanged).
  - **Known canned / shelf names in the fridge (should-fix 1):** a name `INGREDIENT_DB` knows whose
    entry has no shared fridge rule but whose words read as raw meat, fish or cured meat ("Tuna
    flakes", "Tuna in oil", "Tuna in water", "Corned beef", "Karne norte", "Beef cubes") needs
    `foodType` in the fridge (`needs_food_type`; an opened can is `cooked`), on `add_pantry_item`
    and when `update_pantry_item` moves it into the fridge. The declared type then governs: a
    non-safety type in the fridge is `food_type_conflict`, a safety type sets the clock. On the
    counter or in the freezer these names need no type, as before. **Behaviour change:** these
    names used to be accepted in the fridge with no type and no limit.
  - **Names are normalised before matching (should-fix 2):** NFKC (full-width letters), invisible
    format characters removed (zero-width space / joiner, word joiner, soft hyphen: `\p{Cf}`), `_`
    and camelCase boundaries as spaces. "Chicken_thighs", "ChickenThighs", "Chic<zero-width
    space>ken" and full-width "ｃｈｉｃｋｅｎ" read as poultry. The name is stored exactly as given.
    The known-name check stays on the exact trimmed name (as the shared rules read it), so
    "Chicken_Breast" is an unknown name read by these words, not the known Chicken Breast.
  - **`unreadable_name` (new refusal code, should-fix 2):** `add_pantry_item` refuses a name that
    mixes Latin letters with Cyrillic or Greek letters ("Сhicken" with a Cyrillic С), zero writes,
    `requestId` unspent; chat asks the user to retype the name. All-Cyrillic or all-Greek names
    and accented Latin ("Crème fraîche") are not refused for this.
  - **New words (should-fix 3):** whole cut (3 days): spareribs, tenderloin, ribeye / rib eye, soup
    bones, trotters, cerdo; variety (2): bone marrow, sisig; poultry (2): drumstick(s), wing(s),
    thigh(s), pollo, poulet, and "breast" alone or with cut words only ("Boneless skinless
    breasts", "Breast fillets"; not "Breast milk"); seafood (2): frog legs, crabmeat, langoustine,
    abalone, uni, roe, ikura, sashimi, ceviche, lox, gravlax, surimi, tinapa, sapsap, tamban,
    dilis, dulong, espada, dalag, pampano, talakitok, bisugo, pescado, camarones; ground (2):
    embutido, siomai, lumpia / shanghai filling, lumpiang shanghai; cured (2): hamonado; fish or
    meat (2): kikiam, tartare, carpaccio. Fixed non-meat forms added: drumstick leaves / pods,
    moringa / malunggay drumsticks, Carabao mango(es), winged / wing beans, "sabaw ng ..." (broth);
    bagoong and patis are false friends after a seafood word, and "bagoong" / "fermented" right
    before one clears it ("Shrimp bagoong", "Bagoong hipon").
  - **Canned rules (should-fix 4):** a raw / uncooked / fresh word anywhere in the name blocks the
    canned / tinned / jarred clear ("Canned raw chicken", "Fresh tuna (canned)"); "jarred" / "in a
    jar" / "(jarred)" clears only fish and seafood words ("Jarred tuna" passes; "Jarred chicken",
    "Jarred pork", "Jarred liver spread" do not); "-style" never clears ("Canned-style chicken").
- **Review 8 name rules (STRICT review 8, `nameSafety.js`).**
  - **Several spellings, strictest wins (MF-A):** one normalised spelling was not enough: deleting a
    zero-width space joined "Chicken<ZWSP>thighs" into "chickenthighs", and NFKC composed "Chicken" +
    a combining accent into "chickeń", so neither read. The name words are now read over every
    spelling `nameMatchVariants` gives - (1) as typed, (2) format characters (`\p{Cf}`) and combining
    marks (`\p{M}`) as a space, (3) format characters deleted then NFKC, (4) NFKD with combining
    marks removed then NFKC - each with `_` as a space and with and without the camelCase split, and
    the **strictest** reading wins. `nameWordRule` does this, so every path that reads a name uses
    it: `add_pantry_item`, `update_pantry_item`, undo, the `get_inventory` read (`pantrySafety`) and
    the `food_type_conflict` checks. "Chicken<ZWSP>thighs", "Pork<ZWSP>mince" (2-day ground),
    "Ground<ZWSP>pork", "Beef<word joiner>steak", "Chicken<BOM>breast", "Chicken<ZWNJ / ZWJ>wings",
    "Shrimp<soft hyphen>cocktail", "Chickeń", "Chícken", "Póllo" and "Camarón" read as raw protein.
    "camaron" joins "camarones" in the seafood words so the accent-stripped "Camarón" reads.
    **Stricter only:** a format character or mark between a meat word and its false friend can now
    keep the meat reading ("Chicken<ZWSP>stock" reads as poultry, the as-typed spelling).
  - **No cooked yield (MF-B, tech-lead decision):** the review 7 rule that let a name saying cooked /
    leftover yield to the shared 4-day cooked-leftover rule (`namedCooked`, `RAW_STATE_WORDS`) is
    removed, and nothing remains that can lengthen a raw clock. A lot whose name reads as raw
    poultry, fish, meat, ground or cured meat (any spelling) is **always** on that raw clock, on
    writes and reads, whatever cooked / leftover words the name has ("Not cooked chicken", "Leftover
    salmon sashimi", "Leftover kinilaw na tanigue", "Leftover beef tartare") and whatever its
    `foodType` (including `cooked`). The 4-day cooked clock applies only to names with no raw-protein
    word ("Leftover adobo", "Cooked rice"); "Chicken Curry" names chicken, so it is 2 days.
    **Behaviour change (intended):** "Cooked chicken curry", "Cooked chicken adobo" and "Leftovers
    chicken soup" are now 2-day poultry lots and "Leftover pork stew" a 3-day whole cut - chat- or
    app-created, typed `cooked` or untyped (review 7 pinned them at 4 days). **Chat is stricter than
    the app here** (D-091): the app still shows the shared 4-day cooked rule. Ready-to-eat cooked
    dishes belong in `record_ready_food`; the `add_pantry_item` description and the cooked refusal
    note say that cooked dishes containing meat or fish are held to the raw clock in the pantry.
  - **Type changes never loosen (should-fix 1):** `update_pantry_item` refuses (`food_type_conflict`)
    a new `foodType` whose own fridge limit is longer than the stored type's, or than the type the
    name's raw class belongs to (poultry, seafood and fish-or-meat words: 2 days; ground, whole cut,
    variety, raw sausage and cured: 3). So stored `raw-poultry` -> `cooked` / `raw-meat` is refused
    even on "Chicken thighs" (the name would still hold it to 2 days), an untyped "Chicken Curry"
    cannot become `cooked` or `raw-meat`, and "Pork mince" may become `raw-meat` (its 2-day ground
    clock still applies) but not `cooked`.
  - **"sabaw ng" (should-fix 2):** clears only the broths `manok`, `baka`, `baboy`, `buto`, `gulay`.
    "Sabaw ng isda" and "Sabaw ng hipon" read as fish again (typed produce or condiment is
    `food_type_conflict`, as at 798e88e).
  - **False positives fixed (should-fix 3):** "Buko meat" and "Beyond meat" (right before "meat"),
    "Meat pie crust" (right after), "Siomai / shumai / lumpia wrapper(s)" (review 9: only those; "Mince wrapper" stays ground),
    "Drumsticks (moringa)" / "Drumsticks (malunggay)" and "Kidney beans" (fixed non-meat forms; the
    rest of the name is still read: "Kidney beans with pork" is pork; review 9: "Pork kidney beans" keeps
    the kidney). Left as they are (stricter
    only, accepted): "Jarred liver spread", "Liver spread", "Pork and beans", "Crab sticks".
- **The stricter fridge limit wins, on writes and reads (review 4 MF-2, review 5 MF-B/MF-C).** Where
  the shared rule is missing or looser than the bridge's name-only rule, the bridge uses the
  name-only clock (`stricterNameClock` / `fridgeClock` in `nameSafety.js`): "Pork mince", "Lamb
  mince" and "Beef patties" are 3-day whole cuts to the shared rule ("pork", "lamb", "beef") but
  2-day ground meat to the bridge, and "Chicken wings in BBQ sauce" gets the 2-day poultry clock
  where the shared rules give it none. Writes use it for the add past-limit check, the freeze guard,
  the printed-date guards, the thaw cap (`fridgeLifeFor`: a thawed lot's `shelfLifeDays` is never
  longer than its name-only limit) and a fridge check on `update_pantry_item` and undo (a fridge lot
  past the stricter limit that the shared rules alone would still call usable is refused,
  `past_safety_limit` / `unsafe_restore`). **A new printed date never runs past it (review 5 MF-B):**
  `add_pantry_item` or `update_pantry_item` setting a printed date (or its kind) on a safety lot in
  the fridge that ends later than the name-only clock allows from the bought date, or on a lot with
  no bought date, is refused with `unsafe_printed_date` (zero writes, `requestId` unspent). A printed
  date within the clock is recorded. **`get_inventory` applies it too (review 5 MF-C):** in the
  fridge, past the name-only clock the lot reads `expired` / `past-safety-limit`, not usable; with no
  bought date `expired` / `no-bought-date`; otherwise `daysLeft` is the sooner of the two clocks (a
  printed date never outruns it). This only ever makes the read stricter. There is **no cooked
  yield** (review 8 MF-B, above; review 7's `namedCooked` exception is removed): a name that reads
  as raw protein is on that raw clock even when the shared rules read it as a cooked leftover, and
  a declared or stored `foodType: 'cooked'` never removes it. So "Raw chicken adobo cut", "Chicken
  for curry", "Cooked chicken curry" and "Leftover salmon sashimi" bought on D0 read expired on D+3 -
  typed `cooked`, untyped, chat- or app-created. **Writes and reads agree** (one clock,
  `stricterNameClock` / `governingNameRule`): the add path's shelf-life cap, past-limit check,
  printed-date guards and the thaw cap use the same clock, so "Chicken Curry" or "Cooked chicken
  curry" typed `cooked` is stored with 2 days, reads expired on D+3 and is refused when bought 3
  days back. A refusal on a lot typed `cooked` whose name sets the clock (`past_safety_limit`,
  `unsafe_printed_date`) says that the name names raw poultry, fish or meat, that cooked dishes
  containing meat or fish are held to the raw clock in the pantry, that chat should ask the user
  whether it is cooked, and that ready-to-eat cooked food goes to
  `record_ready_food` (review 7 should-fix 5). A stored storage of
  "Fridge" in any case (e.g. "Fridge", " FRIDGE ") is read as the fridge for the safety verdict only
  (stricter: the shared rules would skip the fridge limits); the item still reports the stored value
  and nothing is written. "Freezer" or "Counter" in another case is not normalised (that could only
  read looser).
- **Prepared ingredients (`prepared: true`).** `storage` fridge or freezer is required. In the
  freezer, `shelfLifeDays` = `READY_FOOD_CONTRACT.defaultFreezerLife` (not capped at the raw fridge
  life; freezing is what makes it last), with or without a printed date (review 3 MF-B). While a
  printed date is set it governs the read (`dateMode: 'expiry'`); the stored 90 stays the prepared
  signature, so clearing the printed date and then moving the lot to the fridge still needs the
  thaw day and is capped at `min(defaultFridgeLife, raw life)`. (The alternative, refusing to clear
  a frozen lot's printed date, was not chosen for these lots: storing 90 is safe in both directions,
  because the freezer read of a prepared lot without a printed date is the same 90 days the add path
  gives it. A frozen SAFETY lot's printed date is never cleared: see `frozen_printed_date`.)
  In the fridge, `shelfLifeDays` = `min(READY_FOOD_CONTRACT.defaultFridgeLife, the raw shelf life
  above)`. Not stored on the record. Raw lots are NOT deducted (D2, TASK-100).
- **Duplicate guard.** An active (not tombstoned) lot with the same name (case-insensitive,
  trimmed), the same `purchaseDate` and the same storage (stored, else `defaultInferStorage`) is
  `ambiguous`, naming its `ingredientId`(s), unless both lots have a printed date and the two dates
  differ. A printed date missing on either side is unknown, not different (review SF1). With no
  printed date on either side the choices are `add_stock` to it or `confirmNewLot: true`; when
  either side has a printed date only `confirmNewLot: true` is offered (`add_stock` has no
  printed-date input). A different day or storage, or two different printed dates, is a new lot.
- **`update_pantry_item`** changes only `storage`, `purchaseDate` (`boughtDate`; never on a thaw,
  D-094), the storage history (`fridgeDaysUsed`, `fridgeSince`, `frozenOn`, `thawMethod`; below),
  `expiryDate` / `dateMode` (`printedDate`; `null` clears both and the kind),
  `printedDateKind` (a new printed date is use-by unless `best-before` is sent), `foodType` (D-093)
  and, when a lot leaves the freezer for the fridge or gets a safety type in the fridge,
  `shelfLifeDays` (capped at the fridge life / the type's limit). **`foodType` only ever gets the
  same or stricter:** a type that conflicts with the name, or that would raise the fridge limit the
  bridge read applies (`readFridgeLimit`; e.g. `raw-poultry` -> `raw-meat` / `cooked` / `pantry`, or
  any non-safety type on an untyped meat name), is `food_type_conflict` (zero writes, `requestId`
  unspent); `raw-meat` -> `cured-meat` (equal) and `raw-meat` -> `raw-poultry` (stricter) are made,
  and an untyped name with no limit may gain a safety type. The thaw fields (`thawedToday`,
  `thawedOn`, `thawMethod`, `fridgeDaysBeforeFreeze`) are only valid with `storage: 'fridge'` on a
  lot recorded in the freezer, except that `fridgeDaysBeforeFreeze` also answers a freeze's
  `needs_storage_history` over stale history (with `storage: 'freezer'`; see **Freeze**) and a
  bought-date correction's (with `boughtDate` and no `storage`; see **Bought-date corrections**
  under TASK-103). Unknown / tombstoned ids are
  `not_found`; lots `get_inventory` flags `invalid-record` are `invalid_record`. Values already as
  asked -> `unchanged: true`, no user document write (the request record is still kept, like
  `mark_in_stock`).
- **Edits never make a safety lot read safer than it is** (STRICT review fixes). Freezing does not
  make past-limit food safe again. Each refusal asks chat to have the user check the item in the app.
  - `unrecognized_food`: a move INTO the fridge (from the freezer, the counter or an unknown place)
    runs the same check as the add path, so an unknown protein name never enters the fridge without
    its limit, even with a thaw date.
  - `unsafe_storage`: a safety lot is never moved to, or edited while left on, the counter.
  - `expired_cannot_freeze` / `unknown_bought_date` (TASK-103, D-094; was `past_safety_limit`): a
    safety lot is not moved out of the fridge (or the counter) into the freezer while it is past its
    fridge limit (counted with its storage history), used up its limit before an earlier freeze, past
    a use-by or otherwise read expired, or when its bought date is unknown — checked on both the
    current and the corrected date. For a name the shared limits cannot place, the clock uses the
    rule its name or type matches. `cook_before_refreezing`: raw food last thawed in cold water or
    the microwave is never refrozen raw.
  - `later_bought_date` / `unknown_bought_date`: a safety lot's `boughtDate` may only move EARLIER,
    and is not set at all when the stored date is unknown. There is no thaw exception any more
    (D-094): a `boughtDate` sent with a thaw is `bought_date_not_thaw`.
  - `needs_thaw_date`: a safety lot leaving the freezer for the fridge, or ANY lot leaving the
    freezer for the fridge whose `shelfLifeDays` is longer than its fridge life, needs `thawedToday`
    or `thawedOn` (the thaw reminder; a safety lot first needs `thawMethod`, `needs_thaw_method`).
    The bought date never moves. A lot that is not a fridge safety lot gets the fridge life as its
    `shelfLifeDays`, never stretched by the days it spent frozen (TASK-103 review 3, should-fix 3),
    so its quality estimate is the bought date + the fridge life: a lot frozen longer than that
    reads past its estimate (`check`) once thawed, and undoing that thaw is refused (it would drop
    the warning). The fridge `shelfLifeDays` is:
    for a bridge-prepared frozen lot (`shelfLifeDays` = the ready-food freezer life, longer than the
    raw life) `min(READY_FOOD_CONTRACT.defaultFridgeLife, raw life)`; otherwise the raw life (exact-
    name DB value, else the category default). A frozen lot whose `shelfLifeDays` equals
    `READY_FOOD_CONTRACT.defaultFreezerLife` (90) is read as prepared whatever its raw life (review
    MF2: prepared rice, pasta or peanut butter has a raw life above 90), so it too needs the thaw day
    and gets `min(defaultFridgeLife, raw life)`. Such a long-life frozen lot is not moved to the
    counter (`unsafe_storage`).
  - `frozen_printed_date`: a lot with a printed date (`dateMode: 'expiry'`) leaving the freezer for
    the fridge first needs the thaw day (`needs_thaw_date`), then is refused: the printed date no
    longer says how long it keeps once thawed, and the bridge never invents or silently clears it.
    A frozen safety lot's printed date is not cleared from chat either (review 4), so clearing it
    first and thawing second cannot get around this refusal. (A frozen prepared lot that is not a
    safety lot may clear it; its 90-day signature keeps the thaw rule.)
  - `not_usable` (review 3 MF-A): a safety lot is not moved into the freezer while its current
    verdict is not usable for ANY reason (a passed use-by, an unknown storage), not only when its
    bought-date clock has run out: the freezer read has no fridge limit and would hide it. A lot
    with no recorded storage being placed by a storage-only change (below) is judged as if it were
    in the fridge, the strictest place it could have been.
  - `unsafe_printed_date` (review 3 MF-A): a safety lot's printed date is never loosened — cleared,
    moved later, or turned from a use-by into a best-before — once it has passed, nor so that the
    lot's governing date ends after its fridge limit counted from the bought date. Moving it
    earlier, or a correction within the fridge limit on an in-date lot, is still made. (Clearing it
    on an in-date fridge lot is made: the fridge limit then governs.) And (review 5 MF-B) a NEW
    printed date on a safety lot in the fridge never ends after the bridge's stricter name-only
    clock where the shared rule is missing or looser.
  - `unsafe_edit` (review 3 MF-A): any lot (safety lot or not) that is not usable, or carries a
    warning (expired, unknown, past its estimate or best-before), is never edited into a usable or
    clean read. This is the same helper (`readsSaferThan`) undo uses for `unsafe_restore`. So a lot
    whose storage is not recorded (`unknown`), or a lot past its estimate or best-before (`check`),
    is not given a storage or a printed date from chat that would read it clean; the user sets it in
    the app. Two exceptions. The thaw: a frozen lot past only its quality estimate
    (`estimate-passed`; frozen food stays safe) leaving the freezer with the thaw day gets its fridge
    estimate from the thaw day (a safety lot's fridge limit still counts its storage history). And (review 4, narrow) placing a lot whose ONLY warning is its unknown storage: a
    call that sends `storage` and no date or thaw field (`boughtDate`, `printedDate`,
    `printedDateKind`, `thawedToday`, `thawedOn`, `thawMethod`, `fridgeDaysBeforeFreeze`) may set it when the read in the new place carries no warning of its own (not
    expired, unknown, or past its estimate or best-before). Every destination keeps its guard: the
    counter refuses a safety lot (`unsafe_storage`); the fridge applies the full fridge clock (a raw
    lot with no bought date or past its limit is recorded but reads expired, an unplaceable meat name
    is `unrecognized_food`, the stricter name-only limit is `past_safety_limit`); the freezer refuses
    a safety lot with no bought date, past its limit, or not usable as if in the fridge
    (`unknown_bought_date` / `past_safety_limit` / `not_usable`). A storage sent with any date field,
    and a later or cleared printed date on a lot already past its estimate or best-before, are still
    refused. **D-093:** the exception applies only to a name `INGREDIENT_DB` knows, or a lot with a
    stored `foodType` (or one sent in the same call, which still counts as storage-only); an untyped
    unknown name is never placed this way (`unsafe_edit`).
- **Results** state back `item` = the `get_inventory` item for the stored record (same `safety`
  computation) plus `shelfLifeDays` and `foodType` (or `null`), and `storageSource`; `add_pantry_item` adds `prepared`,
  `update_pantry_item` adds `unchanged` and `thawed`.
- **Undo.** `undo_request` removes an added lot with a fresh tombstone and restores an edited lot's
  earlier values, `shelfLifeDays` included (TASK-095 planner, unchanged), refusing `changed_since`
  after a later edit. Undoing an `update_pantry_item` is itself a storage/date edit (review MF1):
  `unsafe_restore` (reason, under `undo_refused`) refuses it, with zero writes and both ids left
  unspent, when putting the lot back would make it read safer than it is — checked as the move from
  the current lot (the request's after-state, matched to the live record) to the restored one, on
  the household day fixed once per call: a safety lot past its fridge limit or with no known bought
  date going back into the freezer (a week-old thaw), a safety lot's bought date moving later, a
  safety lot going back onto the counter, a meat or fish name with no shared limit going back into
  the fridge, a safety lot left in the fridge past the stricter name-only limit while the shared
  read calls it usable (review 4), a safety lot that is not usable for any reason going back into the freezer, or a lot
  that is not usable, or carries a warning (expired, unknown, past its estimate), coming back
  usable or clean (the `readsSaferThan` rule `update_pantry_item` also applies), or (D-093) a lot
  going back to a food type with a longer fridge limit, or none ("raw-poultry" back to "cooked", or
  a newly typed lot back to no type), or (D-094) raw food thawed in cold water or the microwave going
  back into the freezer, or a lot that used up its fridge limit before an earlier freeze going back
  into the freezer, or (D-094 addendum) a thawed lot going back into the freezer once fridge days
  have passed since its thaw day (`fridgeSince` before today: the undo would drop those days; chat
  asks the user where it is and records a real refreeze with `update_pantry_item`, which counts
  them). An undo to an equal limit is made. Chat tells the user to check the item in the
  app. A same-day undo of a mistaken fridge thaw still works and restores the storage history fields
  exactly (`frozenOn` back, `fridgeSince` / `thawMethod` removed). Undo of `add_pantry_item` (a removal) is unchanged.

### Known gaps (TASK-099)

- **Fish species and cured meats are missing from the shared regex.** `FRIDGE_SAFETY_LIMITS` in
  `shared/foodSafety.js` does not list many fish and shellfish names (cod, lobster, mackerel,
  sardine, anchovy, halibut, trout, octopus...) or cured meats (salami, prosciutto, pepperoni,
  tocino, tapa...). The bridge's name-only words now cover many fish and shellfish (cod, mackerel,
  trout, halibut, lobster, octopus, eel, herring...), ham, tocino and tapa, so those need a stated storage and bought date, stay
  off the counter, and are refused in the fridge for want of a shared limit. Names using only words
  on neither list (sardine, anchovy, salami, prosciutto, pepperoni...) are still not caught and get the category default. Fixing it properly is a shared-rule change (app + bridge
  parity), outside this bridge-only task.
- **"Prepared" is not stored on the record** (no new pantry field; `convert_stock`, TASK-100, keeps
  this: its prepared lot is this shape plus the D-094 storage-history fields). A frozen prepared lot is
  recognised on the way out of the freezer by its ready-food freezer `shelfLifeDays` (90), whatever
  the raw item's life; any lot whose shelf life is 90 for another reason is treated the same way
  (the fridge cap only shortens its life, the stricter outcome).
- **Name-only meat and fish words are a list, not a classifier** (closed for chat writes by D-093).
  Every name the ingredient list does not know must now carry a `foodType`, so a raw meat or fish
  name the word lists miss is asked about (`needs_food_type`) and, typed by the user's words, follows
  its type's rules. The word lists only tighten that (and guard app-created lots, which have no
  type): an app-created raw meat name using none of the words is still read by the shared rules
  alone.
- **Residual risk accepted under D-093** (tech-lead decision at STRICT review 8: the word-list chase
  stops here). The name word lists will never catch every name. Known forms they do not catch:
  names in other scripts and languages (all-Cyrillic "Курица", Greek, Chinese, Japanese, Korean,
  Thai...; only Latin mixed with Cyrillic / Greek look-alikes is refused, as `unreadable_name`),
  joined compound words with no separator ("Chickenthighs", "Porkmince", "Beefsteak" typed as one
  word), misspellings ("chiken", "chikin"), and long-tail regional or brand names no list holds.
  For a name the bridge does not recognise, **the declared `foodType` governs** (D-093): its type
  sets the storage, bought-date, counter and fridge-limit rules, so a correctly typed raw meat or
  fish name is still on its raw clock. Chat must send `foodType` only when the user's words make it
  plain and **must ask the user when unsure**; it never guesses. App-created lots carry no type, so
  an app-created raw meat name the lists miss is read by the shared rules alone.
- **Storage history needs the user's count for lots frozen in the app** (D-094). The app writes no
  storage history (TASK-103 changes no app file), so a lot frozen in the app is thawed from chat
  only with `fridgeDaysBeforeFreeze` from the user (`needs_storage_history` otherwise), and the app
  still reads a thawed lot by its bought date until it is edited there. The app's thaw help text
  still says to set the bought date to the thaw day; the bridge refuses that (`bought_date_not_thaw`).
- **An app edit since a chat freeze is detected, not described** (TASK-103 round 3; replaces the
  review-1 gap "an app round trip over a chat freeze is invisible"). The bridge sees only that the
  app changed the lot (`updatedAt` no longer equals `historyAt`), not what it changed, so every app
  edit to a chat-frozen lot - a quantity, the staple flag, a date, not only a move - makes the next
  chat thaw ask (`needs_storage_history`), and the fridge days come from the user's answer. While
  such a lot is in the freezer it reads like a lot the app froze (quality only, as in the app) until
  that question is answered. Lots chat froze before this rule carry no `historyAt` and are asked
  about once. Every app edit path found stamps `updatedAt`: `applyPantryStorage()` (used by
  `setPantryStorage()` and `moveSelectedPantryItems()`) calls `stampUpdated()`, an import/restore
  re-stamps every revived record, and the load-time backfill only fills an `updatedAt` that is
  missing (chat always writes one). The merges keep whole records, so `updatedAt` and `historyAt`
  stay together on one copy. **Known exception (TASK-103 review 2, S-1; needs app.js, not fixed
  here):** on a save conflict `mergeCloudConflict()` (app.js, via `unionById()`) keeps the app's own
  copy of every pantry lot over the cloud copy even when the cloud copy is newer. So a lot the app
  last loaded as a chat freeze, then thawed from chat, can be saved back as that older chat freeze:
  the record moves the lot without a new stamp, and it reads as current freezer history
  (`historyAt === updatedAt`, `frozenOn` set) while the lot is in the fridge. The next chat thaw
  then asks nothing and the fridge days since the chat thaw are lost. This is not specific to
  storage history: any chat write can be undone this way. The property test simulates it and counts
  it (`merge.*`) instead of asserting the true days; a fix belongs in the app's merge
  (last-write-wins by `updatedAt`, as `unionByIdLWW()` already does on load).
- **An app freeze of a chat-thawed lot counts its frozen days as fridge days** (TASK-103 review 3,
  should-fix 2; conservative). The app writes no `frozenOn`, so a lot chat thawed and the app put
  back in the freezer keeps its `fridgeSince`; if the app later moves it to the fridge again, the
  shared read (complete history) counts every day since that `fridgeSince` - the days it spent in
  the freezer included - until chat records a thaw or freeze, which asks the user. The lot can read
  expired sooner than it is; it never reads usable longer.
- **A bought date moved earlier in the app is read as fridge time until chat asks** (TASK-103 review
  3, MF-1). The bridge cannot tell whether the added days were in the fridge or the freezer, so the
  shared read assumes the fridge (stricter), and the app shows that until the user answers in chat.
  Chat's read says so in its label (`get_inventory`: "its bought date was moved N days earlier than
  its storage history counts from, and those days are counted as fridge days until the user says how
  many were"; review 4 should-fix 3).
- **Uncounted days do not make a freezer lot read `unsafe-before-freeze` until it is thawed**
  (TASK-103 review 4, should-fix 6). In the freezer the shared read stays quality only unless the
  RECORDED `fridgeDaysUsed` already passes the limit, exactly as for a lot the app froze: the days a
  bought date moved earlier in the app added are not in `fridgeDaysUsed` yet. They count as soon as
  the lot is out of the freezer (the fridge read adds them), and chat's thaw or freeze asks about them
  first, so a lot they put past the limit reads expired / `unsafe-before-freeze` from then on.
- **No chat path corrects a wrong `thawMethod`.** A thaw recorded with the wrong method stays as
  recorded (a fridge-thawed lot recorded as cold-water stays the stricter, use-today one); a same-day
  undo removes it, after that the user corrects it in the app. A thaw is never re-sent to change it
  (the lot is no longer in the freezer).
- **The app's Kitchen card shows the bought date plus shelf life as its date** for a chat-thawed lot
  (no app change in TASK-103), while its days left, expiry state and availability come from the
  shared clock (the same as chat). For a thawed lot that date is usually earlier than the days left
  say: the card shows the stricter of the two, and never a later one.

## TASK-103 storage history and thaw rules (D-094, PROP-041 P2, local only — NOT deployed)

The bought date (`purchaseDate`) never changes on a freeze or a thaw. Fridge days used before
freezing still count after a thaw; how it was thawed sets how long it keeps; unknown history is
asked for, never guessed. This replaces the TASK-099 "thaw restart" (a chat thaw reset the fridge
clock, so repeated freeze -> thaw cycles extended fridge time without limit) and closes its owner
decision point.

- **Fields (chat writes them on fridge safety lots only; the app keeps unknown fields).**
  `fridgeDaysUsed` (whole fridge days used before the current fridge stint), `fridgeSince` (start of
  the current fridge stint, `YYYY-MM-DD`), `frozenOn` (start of the current freezer stint),
  `thawMethod` (`fridge` | `cold-water` | `microwave`, the latest thaw). Results report them as
  `item.storageHistory` (`null` when the record has none).
- **Shared clock** (`pantryFridgeHistory` / `pantryFridgeClock` in `shared/foodSafety.js`, used by
  `pantryFridgeSafety`, `pantryDateSignal`, `pantryDaysLeft`, and by the bridge's
  `stricterNameClock` for name and type clocks). Complete history (a valid `fridgeDaysUsed`, a real
  `fridgeSince` not after today and not before a real bought date, `thawMethod` absent or valid):
  days used = `fridgeDaysUsed` + days since `fridgeSince`, against the D-089 limit with the same day
  convention (day `limit` is the last usable day). After a `cold-water` or `microwave` thaw the lot
  is usable on `fridgeSince` only. `fridgeDaysUsed` greater than the limit is expired, safety
  `unsafe-before-freeze` (in the fridge, in the freezer and after any thaw; `get_inventory` reason
  `unsafe-before-freeze`); exactly the limit is not past it (frozen on its last usable day, the lot
  reads 0 days left - use today - on its thaw day). Incomplete or invalid history falls back to the
  bought-date clock, which never reads fewer days than a recorded `fridgeDaysUsed` plus every day
  since a recorded `frozenOn` (a chat-frozen lot the app moved back to the fridge). Conflicting
  history is read strictly: a bought date later than `fridgeSince` or `frozenOn` reads the stricter
  of the history and bought-date clocks. A raw lot in the freezer whose latest thaw was cold-water or
  microwave (`fridgeSince` set, no later `frozenOn`: the app refroze it) is expired, safety
  `refrozen-after-quick-thaw` (`get_inventory` reason the same). A fridge-safety lot with storage
  history (a whole-number `fridgeDaysUsed`, or a known `thawMethod`) that the app put on the counter
  is expired, safety `unsafe-storage` (`get_inventory` reason the same; review 2 S-2): chat never
  makes that move (`unsafe_storage`) and raw meat, poultry, fish or cooked food is not kept there.
  A record without history fields reads exactly as before (the TASK-089 parity fixture is unchanged;
  `tests/fixtures/food-safety-parity-history.json` adds 523 history cases checked in the browser and
  the Worker). `get_inventory` combines it with the name and type clocks; the strictest wins.
- **Freeze** (`update_pantry_item` `storage: 'freezer'` from the fridge): `fridgeDaysUsed` +=
  the current fridge stint, `frozenOn` = today, `fridgeSince` removed. A stint that began with a
  thaw counts at least 1 day, so a same-day thaw -> refreeze adds 1 (freeze-thaw cycles on one day
  never leave fridge time unbounded); a lot bought and frozen the same day still adds 0. Refused with
  `expired_cannot_freeze` when expired (past the limit, used up before an earlier freeze, past a
  use-by), `cook_before_refreezing` for raw food last thawed in cold water or the microwave (a
  cooked dish may be refrozen).
  **Over stale history** (the app changed the lot since chat recorded its history: `historyAt` !=
  `updatedAt`, or missing; tech-lead decision after TASK-103 review 2) the freeze applies the thaw's
  rule: the app may have frozen and thawed the lot in between, which leaves one stint on the record
  (chat thaw D13, app freeze D15, app thaw D15, chat freeze D15 reads as D13-D15, 2 days; the same
  moves from chat record 3). So it is refused `needs_storage_history`, asking the fridge days since
  the chat thaw (`fridgeSince`) or chat freeze (`frozenOn`) the record names, counting today: from 0
  to (today - that day + 1), a day partly in the fridge counting as a whole day. The answer is sent as
  `fridgeDaysBeforeFreeze` with `storage: 'freezer'`, ADDED to the recorded `fridgeDaysUsed`, and
  the stricter of that and the calendar count is kept (a lower answer never lowers it; 0 still
  counts the thawed stint 1). Not asked when the calendar count already covers the largest answer
  (a stint begun today: everything on one day is 1 either way). An answer that puts the lot past its
  limit is `expired_cannot_freeze` (nothing written). `fridgeDaysBeforeFreeze` with
  `storage: 'freezer'` on any other change is refused.
- **Thaw** (`storage: 'fridge'` from the freezer): a safety lot needs `thawMethod`
  (`needs_thaw_method`), then the day (`thawedToday: true` or `thawedOn`, not after today, not before
  `frozenOn` or the bought date; `needs_thaw_date`). With no recorded freezing (frozen in the app or
  before TASK-103) it needs `fridgeDaysBeforeFreeze` (`needs_storage_history`; also when that count
  cannot fit between the bought day and the thaw). Every such count - since the bought day, since a
  chat thaw the app refroze, or since a chat freeze the app has changed - is from 0 to (thaw day -
  first day + 1): a day partly in the fridge counts as a whole day, so the first day and the thaw
  day both can (review 2 MF-A / S-3). A larger answer is only ever stricter (added, or the larger
  kept). A user count never lowers a recorded one: with a
  recorded freeze (`frozenOn` and `fridgeDaysUsed`) the larger of the two is kept; a lot thawed from
  chat and then refrozen in the app (`fridgeDaysUsed` and `fridgeSince`, no `frozenOn`) needs the
  user's count of the fridge days after that thaw, which is ADDED to the recorded days (at least 1:
  that stint began with a thaw), and the new thaw cannot be before that earlier thaw. A raw lot whose
  latest thaw was cold-water or microwave is refused `refrozen_after_quick_thaw` (it was refrozen
  raw in the app; asked before the method). Writes `fridgeSince` = the thaw day, `thawMethod`,
  removes `frozenOn`. Same-day freeze then thaw is allowed and changes nothing about the days used.
  `boughtDate` with a thaw is `bought_date_not_thaw`.
- **Has the app changed the lot since chat recorded its history? (`historyAt`, TASK-103 round 3,
  D-094 owner rule: unknown or conflicting safety information fails conservatively).** The app writes
  no storage history, but every app edit of a pantry lot stamps `updatedAt` (`stampUpdated()`, also
  in `applyPantryStorage()`). Every chat write that records history (a freeze, a safety-lot thaw, a
  safety lot added into the freezer) also writes `historyAt` = the `updatedAt` it stamps. Chat writes
  that do not move the lot (`consume_stock`, `add_stock`, `set_inventory_quantity`,
  `set_stock_level`, `mark_in_stock`, `mark_out_of_stock`, an `update_pantry_item` that keeps the
  storage, and `undo_request`'s restore of the request's own copy) move `historyAt` with the new
  `updatedAt` only when the two were equal before; an `update_pantry_item` that changes the storage
  without recording history leaves it behind. So `historyAt === updatedAt` means nothing but chat has
  written the lot since chat last recorded its history. **Detection rule:** a thaw of a lot with a
  recorded freeze (`frozenOn` and `fridgeDaysUsed`) whose `updatedAt` differs from `historyAt`, or
  that has history fields and no `historyAt`, is refused `needs_storage_history`: chat asks whether
  the item left the freezer since `frozenOn` and for how many fridge days (0 if it never left; a day
  partly in the fridge counts as a whole day). That count is ADDED to the recorded `fridgeDaysUsed`
  (never replaces or lowers it), is from 0 to (thaw day - `frozenOn` + 1) - both days can count, so a
  trip out and back on the freeze day is 1 and an overnight trip 2 (review 2 MF-A) - and then the
  normal rules apply; the thaw writes a fresh `historyAt`. The question and the refusal both state
  the range. The test is equality, not "later than": a phone
  clock behind the Worker's stamps an app edit EARLIER than `historyAt`, and it is still caught. A
  chat freeze over such history asks the same way (see **Freeze** above; this replaces the review 2
  residual, where that freeze counted only the calendar days and could record 1 day fewer than the
  same moves made from chat). Both property tests now assert that every chat freeze records at
  least the trip count (the same moves made from chat, each calendar day counted once however many
  trips touched it), with no allowance. One limit stays by design: several app round trips on one
  day count that day once (the most fridge time a day can hold), while the same cycles made from
  chat add 1 each (S1, which stops chat cycles from being free); chat cannot see how many the app
  made. The shared read is unchanged: a lot the app moved out of a chat freeze has no `fridgeSince`,
  so it is already read by the bought-date clock (recorded days plus every day since `frozenOn` at
  least).
- **Add into the freezer** (`add_pantry_item` `storage: 'freezer'`, safety lot): `frozenOn` = today,
  `fridgeDaysUsed` = `fridgeDaysBeforeFreeze` (0 when bought today). Bought earlier with no count is
  `needs_storage_history`. `fridgeDaysBeforeFreeze` goes only with the freezer and is from 0 to
  (today - bought day + 1), a day partly in the fridge counting whole - the same range as every
  other storage-history question (TASK-103 review 3, should-fix 1; it was 0 to the days since
  purchase).
- **Every refusal** writes nothing, leaves the `requestId` unspent, and tells chat what to ask the
  user. Undo restores the history fields exactly (`historyAt` follows the restamped `updatedAt` only
  when the restored copy had them equal); undoing a cold-water or microwave thaw is refused
  (`unsafe_restore`: it would refreeze raw food), and so is undoing any thaw after its thaw day
  (`unsafe_restore`: the fridge days since then would be dropped). Only a same-day undo of a
  mistaken thaw is made.
- **Freezing on the last usable fridge day** (D-094 addendum) records `fridgeDaysUsed` = the limit.
  That is not past the limit: the lot stays usable in the freezer, reads 0 days left (use today) on
  its thaw day and is expired the day after; that freeze can be undone the same way as any other.
  (TASK-103 review 1 replaced the earlier "Known edge", where `>=` made it expired at once.)
- **Bought-date corrections (TASK-103 STRICT review 3, MF-1; D-094: unknown history is asked for or
  read conservatively, a recorded count is never lowered).** The history counts fridge days from the
  bought date it was recorded with, so a bought date corrected to an EARLIER day adds days it never
  counted (a lot added to the freezer "bought today", then corrected to six days ago, used to read as
  if it had never been in the fridge). Every chat write that records history (`stampHistoryWrite`:
  a freeze, a safety-lot thaw, a safety lot added into the freezer) also writes
  `historyPurchaseDate` = the bought date the history counts from. It never moves later (review 4
  should-fix 2): when the lot already had recorded `fridgeDaysUsed`, the earlier of its existing
  `historyPurchaseDate` and the current bought date is kept (the app may have moved the bought date
  later; the recorded days still count from the earlier day, so they are never asked about or
  counted twice if the bought date goes back). A lot with no recorded days takes the bought date.
  - *Chat route.* `update_pantry_item` with an earlier `boughtDate` on a safety lot with a recorded
    `fridgeDaysUsed` (in the fridge or the freezer) is refused `needs_storage_history`, asking how
    many days it was in the fridge between the new bought date and the counted-from day
    (`historyPurchaseDate`, else the stored bought date): from 0 to (span + 1), a day partly in the
    fridge counting whole, 0 if it was in the freezer all that time. The answer goes in
    `fridgeDaysBeforeFreeze` on that same correction (no `storage`); it is ADDED to `fridgeDaysUsed`
    and `historyPurchaseDate` becomes the new bought date. An answer outside the range is refused
    (`needs_storage_history`, stating it again). A result past the limit reads expired in the fridge
    as usual and `unsafe-before-freeze` in the freezer (and after its thaw). With a move in the same
    call it is `bought_date_with_move` (correct the date first); `fridgeDaysBeforeFreeze` with a
    correction nothing asked about is refused. A lot with no recorded `fridgeDaysUsed` is not asked:
    its fridge clock is the bought-date clock, which the earlier date already makes stricter, and if
    it is in the freezer (frozen in the app) its chat thaw asks for the fridge days since the new
    bought date. A correction that moved the bought date earlier cannot be undone (it would move
    the bought date later). One that answered a bought date the app moved (same `boughtDate`, so
    the bought date does not change) cannot be undone when it raised `fridgeDaysUsed` either
    (`unsafe_restore`: a recorded count is never lowered, D-094 addendum; review 4 should-fix 1).
    Answered 0, it can: the restored copy reads the uncounted days as fridge days again (stricter)
    and chat asks about them again before its next freeze or thaw. The undo rule applies to every
    restore that keeps a safety lot in the same storage; undoing a freeze or thaw has its own rules
    above.
  - *App route.* The app may move `purchaseDate` earlier after chat recorded the history. The shared
    read (`historyUncountedDays`) then counts the days between `purchaseDate` and
    `historyPurchaseDate` as fridge days: with complete history days used = the larger of
    (`fridgeDaysUsed` + those days + days since `fridgeSince`) and the bought-date clock; with
    incomplete history they are added to the recorded floor. In the freezer the read stays quality
    only (unless the recorded days already pass the limit), as for any lot the app froze. Chat's next
    freeze or thaw of that lot is refused `needs_storage_history` until those days are answered, by
    the correction above with the CURRENT bought date as `boughtDate` (so the answer can never be
    taken for the move's own question, which may follow because the app edit also made the history
    stale). That correction is held to the read without the assumption (never safer than the
    record's own history and bought date), so a lot the assumption alone made expired can be read
    usable again by a truthful answer. A record without `historyPurchaseDate` (written before this
    round) or with a later `purchaseDate` reads exactly as before; the app writes nothing new.
  - *Tests.* `test/storage-history-bought-date.node.js`: the repro, both routes, the refusals, and a
    seeded property test (6,000 sequences; earlier and later bought dates in chat and in the app,
    chat and app moves, truthful answers) asserting no usable read past the true calendar fridge
    days since the earliest bought date the bridge was told, `fridgeDaysUsed` >= those days after
    every chat freeze and thaw, and bridge read = shared read. A later bought date set in the app
    retracts the uncounted days before it (from `historyPurchaseDate` on they stay counted).

## TASK-100 convert and cook with deduction: `convert_stock`, `record_ready_food` + `consume` (PROP-041 P2-4, D2, D-094 item 6, local only — NOT deployed)

Turning raw ingredients into a prepared ingredient, or cooking them into a dish, changes inventory in
ONE write (`requestWriteTool`: one atomic commit of the guarded user-document update and the request
record with `before` / `after` / `added`), so nothing is counted twice or lost if a call fails. Code:
`src/operations/convert.js`; the wiring is in `src/mcp.js` (`convertStockTool`, `recordReadyFoodTool`).

- **`convert_stock({ requestId, expectedRevision, consume, produce })`** (new write tool, 14 tools in
  all). `consume` is 1..10 explicit lines `{ ingredientId, quantity, expectedUnit }`, ids from reads
  only (D2: only what the user named; never fuzzy-matched), one line per lot (`duplicate_line`).
  Each line runs through `consume_stock`'s own operation (`inventory.consumeStock`, on the evolving
  arrays): units, staples (exact depletion only), `presence_only`, `insufficient_stock`, removal +
  tombstone at zero. `produce` is the new lot: `name`, `foodType` (required; never `cooked` -
  `use_ready_food`), `storage` (`fridge` | `freezer`, required), `prepared: true`, optional
  `quantity`, `unit`, `staple`, `level`. It is built by `add_pantry_item`'s record builder
  (`pantryItems.addPantryItem`, TASK-099 rules, including the prepared shelf lives) with
  `boughtDate` = today and always as a new lot (a lot with carried history is never merged). A
  printed date cannot be supplied: the earliest hard use-by among all consumed lots is inherited
  automatically, in either storage, alongside the carried clock. `boughtDate`,
  `fridgeDaysBeforeFreeze` and `confirmNewLot` cannot be supplied either.
  Result: `consumed[]` (each line `quantityBefore -> quantityAfter`, `stockLevelBefore ->
  stockLevelAfter`, `removed`, the amount and unit used) and `produced { item, prepared: true,
  carriedFrom }` (`item` is the `add_pantry_item` read-back with its safety and storage history;
  `carriedFrom` the consumed lot whose fridge days it carries, or null).
- **All or nothing.** Every refusal throws before the commit: zero writes, the requestId unspent
  (so a corrected retry with the same id is a new change). A retried requestId replays the stored
  result; a stale `expectedRevision` is `revision_conflict`.
- **"Prepared" is not stored** (no new pantry field; TASK-099): a prepared lot is the
  `add_pantry_item` prepared shape plus the D-094 storage-history fields the app already keeps.
- **Food safety of the inputs.** A line that is expired is `expired_input`; one that is not usable or
  is unknown is `input_not_usable`. `convert_stock` also refuses an input with a warning (`check`:
  past its estimate or best-before), since the new lot would read clean. It refuses a cooked input
  (`cooked_input`: foodType `cooked` or the shared cooked-leftover rule; cooked food goes to ready
  food), a raw input in the freezer (`thaw_first`: record the thaw with `update_pantry_item`, so the
  method and day set its clock), a raw input on the counter (`unsafe_storage`), and one whose
  storage history needs a question (`needs_storage_history`, TASK-103's rules: the app moved its
  bought date earlier since chat recorded the history, or changed the lot since and the calendar
  count does not already cover the largest answer). Nothing is guessed.
- **Food safety of the new lot (D-094 item 6).** If any input has a fridge safety limit (shared,
  name or stored-type clock), the new lot must be typed a raw safety type (`food_type_conflict`
  otherwise). It carries the inputs' fridge history from today: `fridgeDaysUsed` = the largest days
  used of any consumed safety input under the shared clock (complete history incl. uncounted days,
  else the bought-date clock), `fridgeSince` = today (fridge) or `frozenOn` = today (freezer; the
  count a chat freeze of that input would record, a thawed stint at least 1 day;
  `expired_cannot_freeze` past the limit), stamped with `historyAt` / `historyPurchaseDate`
  (`stampHistoryWrite`). Preparing never restarts a clock. When the new lot's own limit is longer
  than an input's (an ingredient-list limit shorter than any food type, such as 1-day crab, or a
  2-day ground meat in a lot typed `raw-meat`), the days that input had LEFT are kept instead
  (`fridgeDaysUsed` = limit - fewest days left); this equals the largest days used whenever the new
  lot's limit is the same or shorter. So the new lot never has more fridge time left than any input
  on any later day, in the fridge or after a freeze and thaw. A raw input last thawed in cold water
  or the microwave passes its `thawMethod` on (usable today only; never refrozen raw:
  `cook_before_refreezing`, also for a freezer `produce`). A fridge lot's own estimate
  (`shelfLifeDays`) never runs past any input's days left. The earliest input hard use-by is kept
  in `expiryDate` + `dateMode: 'expiry'` in both fridge and freezer, so passing it still means
  expired rather than an advisory estimate warning. Best-before dates never become hard use-by
  dates. A new lot that would not read usable is
  `produce_not_usable` (a defensive last check).
- **`record_ready_food` + optional `consume`** (same line shape and rules). Without `consume` the
  tool is unchanged (one `cookedMeals` write, same result). Its `destructiveHint` is true because
  optional consumption can remove a pantry lot. With it, the named lots are used up in
  the same write as the new batch (`pantry`, `cookedMeals`, and `deletions.pantry` when a lot is used
  up) and the result adds `consumed[]`. Inputs: `expired_input` / `input_not_usable` as above; a
  `check` warning and a frozen raw lot are allowed (cooking from frozen is normal, and frozen meat
  reads "estimate passed"). A cooked pantry lot (foodType `cooked` or the shared cooked-leftover
  rule) is moved to ready food this way: `cookedDate` must be on or before that lot's `purchaseDate`
  (`later_cooked_date`), so the ready-food clock never starts later than the pantry clock did; after
  the move the ready-food cooked rule applies. Cooking raw ingredients uses the normal `cookedDate`.
  The ledger (`mealConsumptions`) is not touched; `npm run test:ledger-contract` is unchanged.
- **`add_pantry_item` with `foodType: 'cooked'`** is refused `use_ready_food` (before any Firestore
  access; zero writes, requestId unspent), pointing to `record_ready_food`. Cooked lots already in
  the pantry (the app's, or chat's from before) keep today's conservative clock until moved.
- **Undo.** `undo_request` reverses the whole conversion or cook (every consumed lot restored with
  its id, values and storage history - its `historyAt` marker kept current - and its tombstone
  removed; the new lot or batch removed with a tombstone) or refuses as a whole (`changed_since`,
  `id_in_use`, ...). No new undo code: the request record's `before` / `after` / `added` cover it.
- **Tests.** `test/mcp-convert.node.js`: the basic conversion (one commit, before -> after, carried
  history, day-by-day read against the input), removal + tombstone, every refusal with zero writes
  and the requestId unspent, an expired input on any line, duplicate requestId, stale
  `expectedRevision`, whole undo and `changed_since`, carried history (thawed, quick thaw, 1-day
  crab, a shorter-limit input in a longer-typed lot, freezer `produce`), the uncounted-span question,
  class-level matrices (every D-093 food type x input storage fridge/freezer/counter x days used 0-5
  x produce storage x produce type, and known names with shared, name and 1-day clocks: never looser
  on any of the next 8 days, an expired input always refused, a refusal never touches the input),
  `record_ready_food` + `consume` (frozen input, cooked-lot move, `later_cooked_date`, refusals, undo),
  and a seeded property test (400 random pantries and conversions through MCP: all or nothing,
  amounts conserved line by line, never looser, and undo restores the pantry exactly). Older tests
  that registered cooked lots with `add_pantry_item` now assert `use_ready_food` and read stored
  cooked lots instead; the storage-history property tests build a cooked lot exactly as the earlier
  `add_pantry_item` did (checked field for field).

## TASK-098 staple stock levels and items with no amount (PROP-041 P2-3 + P2-0b, local only — NOT deployed)

Owner decision D1 (D-092): an item recorded without an amount becomes a staple with a level, or a
counted item, only on the user's explicit words, one item per request, undoable. Chat never
converts one on its own.

- **`set_stock_level({ ingredientId, level, requestId, expectedRevision, makeStaple? })`.** `level` is
  `full` / `ok` / `low` / `empty`, for items with `tracking: 'level'`. It writes only `stockLevel`
  (and `updatedAt`), and clears `suggestDismissed` when the new level is `full` or `ok`, as the app
  does (`syncStapleToGrocery`, `cycleStapleLevel`, `setBrowserItemLevel`, the restock path; review
  MF-2). `empty` keeps the record (staples are never removed, no tombstone). The same
  level is a no-op: `unchanged: true`, the user document is untouched, and a record-only commit spends
  the `requestId` (TASK-093). The result states back `item`, `previousLevel` (null when there was
  none) and `level`, plus `converted` and `unchanged`. Annotations: destructive, idempotent (same
  arguments, same revision = no further effect). `low` / `empty` reach Shop through the app's own
  staple sync (`checkAndReplenishLowStock`, TASK-090), which runs when the Shop tab opens or after an
  in-app edit, cooking or a grocery check — not on app load. The bridge never writes the grocery
  list; `low` / `empty` keep `suggestDismissed` as stored.
- **`makeStaple: true`** (true or absent; `false` fails the schema) on a `tracking: 'presence'` item
  sets `staple: true` and `stockLevel: level`. Every other stored field is kept: a stray unit or a
  stray positive quantity stays, and no storage or date is ever added (raw meat, poultry and fish
  included, D3). A stray numeric `quantity` <= 0 is removed, so the app's stock health does not read
  "full with zero quantity" (undo restores it; review should-fix 3).
- **Safety gate on `makeStaple` (review MF-1).** The shared `stockFoodClass()` reads a staple as
  `pantry-staple`, which switches off `pantryFridgeSafety()`. So a conversion is allowed only when the
  item's `pantrySafety()` verdict for the household day (the same one `get_inventory` returns) is
  usable before the conversion AND the converted record gets the same `status`, `reason`, `usable`
  and `daysLeft` AND keeps any fridge safety limit that applied (`pantryFridgeSafety()` is not
  switched off — otherwise a leftover whose own shelf life is under its limit would read the same
  today but stay usable after the limit passes). Otherwise it is refused as `unsafe_conversion:` (zero writes, `requestId` not
  spent): chat keeps the item as it is and asks the user to check it in the app. Examples: a fridge
  leftover with no bought date or past its fridge limit, raw protein with no bought date, and an
  in-date leftover whose 4-day fridge limit would stop applying. The "before" verdict is read
  without the fields the conversion replaces (`stockLevel`, a stray count <= 0); they only say "out
  of stock", which the user has just corrected, and never change a date or safety rule. A
  stored `staple: false` is overwritten, because the user has just said otherwise. On an item that is
  already a staple it is accepted and changes only the level (`converted: false`).
- **Refusals (zero writes, no request record, `requestId` not spent).** A presence item without
  `makeStaple` → `presence_only:` (ask whether it is a staple, or how much there is). A counted item
  (`tracking: 'quantity'`), with or without `makeStaple` → `quantity_tracked:` (it keeps its count;
  use the quantity tools or `mark_out_of_stock`). An unreadable record → `invalid_record:`; an
  unknown id → `not_found:`; a stale revision → `revision_conflict:`.
- **`set_inventory_quantity` with `unit`.** Optional `unit`, one of the inventory units of
  `operations/quantity.js` (`INVENTORY_UNITS`: g, kg, ml, L, pcs, pieces, can, pack, bunches,
  cloves, stalks, tbsp, tsp). Accepted only on a presence item ("we have 200 g of paprika" →
  `quantity: 200, unit: 'g', expectedUnit: 'g'`): `unit` must equal `expectedUnit`, and if the item
  already has a stored unit, that unit (never a relabel, `unit_mismatch:`). It records quantity and
  unit; the item then reads `tracking: 'quantity'` and follows the ordinary `expectedUnit` rule.
  `unit` on a counted item → `unit_not_allowed:`; on a staple → the staple refusal ("no unit can be
  recorded"). A presence item without `unit` is still `presence_only:`. A non-staple presence item
  left at `stockLevel: 'empty'` would still read "Out of stock" with a quantity, so the stray level is
  removed, but only when the shared `pantryLotAvailable()` then reads the lot as available for the
  household day; otherwise the call is refused as `stale_stock_level:` (zero writes; review
  should-fix 2). Other stray levels change no read and are kept.
- **`mark_in_stock` / `mark_out_of_stock` are unchanged** (compatible aliases for `full` and, for a
  staple, `empty`).
- **Undo.** Both tools write through `requestWriteTool()`, so the request record carries `before` /
  `after` and `undo_request` (TASK-095) restores the exact prior record with no code change: the
  previous level, or, for a conversion, the record without `staple` / `stockLevel` (a stored
  `staple: false` comes back), or without the new quantity and unit (and with a removed stray
  `stockLevel`, `quantity` <= 0 or `suggestDismissed` back). `updatedAt` is restamped (D-090
  addendum 2). A later change to the item makes the earlier undo `changed_since`.

## TASK-069 authenticated MCP write pilot (Phase B2A, local only)

Exactly one write tool exists, on top of the two TASK-068 read tools (three total; no other
write/delete/patch/execute tool exists anywhere in the diff):

| Tool | Existing canonical mapping | Result |
|---|---|---|
| `record_ready_food` | `readyFood.recordCookedFood()` -> the same `patchUserDocument()` path `POST /v1/ready-food/record` uses | `{ ok, revision, item }`, including the new stable `cookedMealId`. |

`record_ready_food` requires the new `mealprep:write` scope (a read-only grant is denied with
`insufficient_scope`, matching the existing missing-scope challenge shape). It declares OAuth
`mealprep:write` security schemes and `readOnlyHint: false`, `destructiveHint: false`,
`idempotentHint: false`, `openWorldHint: false`. `idempotentHint` is `false` because
`recordCookedFood()` mints a fresh random `cookedMealId` on every call — conflict-safety under
`expectedRevision` is not the same property as idempotence.

Optional `source` is restricted to the shared `leftovers` / `takeout` contract in
`shared/readyFoodContract.js`. Supplying it stores that source and the contract's fridge/freezer
freshness defaults; omitting it keeps the legacy unknown-source/unknown-freshness behavior. The
browser's manual leftovers/takeout form reads the same contract. `servings` means whole meal
portions: ask for a count when “half” or another amount is unclear. A per-record storage choice
means split fridge/freezer food needs separate records. Record only the food brought home; this
tool does not log restaurant meals or consumption. Throwing food away is not consumption and must
not call `consume_ready_food`.

The tool is a thin adapter, not a second implementation: it reuses `recordCookedFood()`'s existing
validation and record shape and the same read -> compare `expectedRevision` -> write path
`index.js`'s REST route already uses, including the exact `409`-equivalent `revision_conflict`
semantics (surfaced as a tool error, never silently retried) and the exact REST validation error
text for a malformed `name`/`servings`/`storage`/`cookedDate`. Its input schema is a strict
allow-list of exactly `name`, `servings`, `storage`, `cookedDate`, `recipeId` (optional), `source`
(optional enum), and `expectedRevision` — no UID, Firestore path, collection name, or existing record id of any kind is
accepted, so the tool cannot be used to reach `consume`, `finish`, or any inventory mutation.
`consume` and `finish` were considered and rejected for this pilot (see `TASKS.md` TASK-069):
both operate on an *existing* record and are strictly more destructive than a pure append.

`PRODUCTION_WRITE_COUNT` remains 0 through this candidate's entire lifecycle, including review.
Nothing here is deployed; see "Production enablement checklist" below.

## Public exposure (workers.dev)

`wrangler.jsonc` sets `workers_dev: true` and `preview_urls: false`, both explicitly rather than
relying on Wrangler defaults. Once deployed, the production workers.dev hostname is the ONLY public
hostname: `https://meal-prep-conversational-bridge.shinyamadasan.workers.dev` (the account's
existing workers.dev subdomain; the sibling `meal-prep-recipe-import` Worker lives on the same
subdomain). Version/Preview URLs (`<version>-<name>.shinyamadasan.workers.dev`) are explicitly
disabled. There is no custom domain, no route, and no DNS change. Being publicly reachable means
each surface must enforce its own gate: `/v1/*` rejects anything except the exact
`BRIDGE_API_TOKEN`; `/mcp` rejects anything except a provider-issued OAuth token bound to the owner,
resource, expiry, and the scope the called tool requires (`mealprep:read` or `mealprep:write`);
`/authorize` additionally requires the signed owner-only
Access assertion. `/mcp/` and `/mcp-evil` do not enter the protected MCP handler. The well-known
metadata and token endpoint must remain public so ChatGPT can discover and complete account
linking. This describes the current live TASK-068 configuration: reads only in production;
the TASK-069 write pilot below remains a local candidate, not deployed.

## Required secrets

Set with `wrangler secret put <NAME>` before any real deploy — never committed, never in
`wrangler.jsonc`'s `vars`:

| Secret | Purpose |
|---|---|
| `BRIDGE_API_TOKEN` | Static bearer token existing REST clients present; never used for MCP. |
| `FIREBASE_SERVICE_ACCOUNT_JSON` | Full service-account JSON (`client_email`, `private_key`, ...). |
| `FIRESTORE_PROJECT_ID` | The Firebase project id (same project the app already uses). |
| `TARGET_UID` | The single Firebase Auth uid this Worker is scoped to. |
| `ACCESS_TEAM_DOMAIN` | Exact HTTPS Access issuer origin, such as `https://<team>.cloudflareaccess.com`. |
| `ACCESS_POLICY_AUD` | Audience tag of the path-specific `/authorize` Access application. |
| `MCP_AUTHORIZED_OWNER_SUBJECT` | Exact stable Access `sub` for the one authorized owner. |

One non-secret setting lives in `wrangler.jsonc` `vars`: `HOUSEHOLD_TIME_ZONE` (`"Asia/Manila"`),
the IANA zone of the household calendar day used for food-safety verdicts (TASK-092). Missing or
invalid fails reads closed.

The OAuth provider also requires a KV namespace binding named `OAUTH_KV`. A KV binding is not a
secret; its namespace id is committed in `wrangler.jsonc` (TASK-068's independently reviewed,
separately authorized provisioning step) and the namespace is live in production.

## Local tests

From the repository root:

```powershell
node --test workers/conversational-bridge/test/mcp-auth.node.js workers/conversational-bridge/test/oauth-provider-integration.node.js workers/conversational-bridge/test/mcp.node.js
npm run test:bridge
```

Or directly:

```powershell
cd workers/conversational-bridge
npm test
```

Every test runs against in-memory fake Firestore/KV bindings and throwaway RSA test keys — no real
credential, production data, or production Firestore call. The provider integration suite loads
the installed `@cloudflare/workers-oauth-provider` implementation and exercises its real request
path for production-origin discovery/challenges, CIMD negotiation, redirect validation, exact
scope/resource policy, authorization-code + PKCE exchange, code replay, opaque bearer validation,
and complete `revokeGrant()` behavior, now including the TASK-069 write-scoped token round trip
against the real provider. The remaining TASK-068 coverage includes signed Access assertion edge
cases, owner/scope checks, per-tool metadata, canonical read results/revisions/stable ids,
zero-mutation assertions, REST/OAuth credential crossing, and exact/near-path routing.
`test/mcp-write.node.js` adds the focused TASK-069 coverage: the read/write/combined scope matrix
for `record_ready_food`, the full revision/conflict contract against the real in-memory fake
Firestore (success, stale revision, missing/malformed `expectedRevision`, a same-revision
race/retry producing exactly one record), the existing-field validation error shapes, and the
over-posting/adversarial cases. The existing bridge codec, domain, chaos/security, and
app<->bridge consistency suites still run unchanged.

Worker deployment dry run (does not require secrets to be set, since `--dry-run` doesn't execute):

```powershell
npx wrangler deploy --dry-run --config workers/conversational-bridge/wrangler.jsonc
```

## REST endpoint contract

Every `/v1/*` REST request requires `Authorization: Bearer <BRIDGE_API_TOKEN>`. Missing/wrong ->
`401`. The exact `/mcp` endpoint uses OAuth instead and never accepts the REST bearer.

| Method | Path | Notes |
|---|---|---|
| GET | `/v1/inventory` | Returns `{ ok, revision, items }`. |
| GET | `/v1/ready-food` | Returns `{ ok, revision, items }`. |
| POST | `/v1/inventory/set-quantity` | `{ ingredientId, quantity, unit?, expectedRevision }` |
| POST | `/v1/inventory/mark-out-of-stock` | `{ ingredientId, expectedRevision }` |
| POST | `/v1/inventory/mark-in-stock` | `{ ingredientId, expectedRevision }` (staples only) |
| POST | `/v1/ready-food/record` | `{ name, recipeId?, servings, storage, cookedDate, expectedRevision }` |
| POST | `/v1/ready-food/consume` | `{ cookedMealId, servings, expectedRevision }` |
| POST | `/v1/ready-food/finish` | `{ cookedMealId, expectedRevision }` |

`expectedRevision` is required on every write, no exceptions. A mismatch (or a Firestore
`currentDocument.updateTime` race) returns `409 revision_conflict` with the current state
attached, and applies nothing. Full machine-readable contract: `openapi.yaml`.

An unlisted/extra field in any request body (an attempt to smuggle a `uid`, `path`, or
`collection`) is rejected as `422 validation_failed` — the schema is an allow-list, not a
best-effort shape check.

`cookedDate` on `ready-food/record` is **required** and must be an exact `YYYY-MM-DD` real
calendar date — the user's intended LOCAL date, matching app.js's `todayISO()`. A stateless
Worker has no timezone of its own, so it never derives "today" itself; the calling client (the
one resolving what "today"/"yesterday" meant) supplies it. Malformed shape, an impossible date
(e.g. `2026-02-30`), or a missing value are all `422 validation_failed`.

**Malformed JSON vs. invalid content.** A body that isn't even syntactically valid JSON (or is
empty) is `400`. A syntactically valid JSON body that fails a domain/schema rule (wrong type,
missing/extra field, out-of-range value) is `422 validation_failed`. The two are never conflated.

**The reserved `ambiguous` code** is no longer produced for staple classification (TASK-097): the
bridge uses the app's own `isStaple`. On `mark-out-of-stock` / `mark-in-stock`, a pantry record
that rule or the read gate cannot read is refused as `422 validation_failed` with an
`invalid_record:` message instead of being guessed; `set-quantity` is not classified (see above).

## Known, recorded judgment calls (not gaps — see CHANGELOG.md for the full reasoning)

- **Pantry staple classification (TASK-097 staple parity).** The bridge calls the app's own
  `MealPrepFoodSafety.isStaple` from `shared/foodSafety.js`: stored flag -> exact-name
  `INGREDIENT_DB.isStaple` -> category `Pantry` (any case) -> non-staple. Before TASK-097 it had no
  `INGREDIENT_DB` and refused every unflagged, non-`Pantry` record as `ambiguous`, because guessing
  "non-staple" could tombstone a real staple such as `Garlic (Bawang)` (category `Vegetable`). With
  the shared rule the bridge gives the app's exact answer, so that refusal is gone; only a record the
  rule cannot read is refused (`invalid_record`). Reads report `tracking` (`level` / `quantity` /
  `presence`); see the TASK-097 section above. A presence item changes kind only through an explicit
  `set_stock_level` with `makeStaple: true` or `set_inventory_quantity` with `unit` (TASK-098).
- **`cookedDate` is a required, caller-supplied field (corrected after independent review).** An
  earlier draft had the Worker stamp its own UTC "today," which could silently disagree with
  app.js's LOCAL-calendar-date `todayISO()` by a day near midnight. Since nothing is deployed yet
  and no client exists to have a compatibility obligation to, the contract was corrected outright
  instead of preserving the divergence — see "REST endpoint contract" above.
- **`consume`'s exact-remainder path and `finish` write an explicit `cookedMeals` tombstone
  directly**, rather than relying on `removeCookedMeal()`'s client-side behavior (which is
  actually just an array filter — the tombstone is written later by `recordLocalDeletions()`'s
  baseline diff, a mechanism that only exists across sequential client saves). The bridge has no
  such baseline, so it writes the tombstone itself at removal time, preserving D-071's real
  invariant (a removed record can't be resurrected by a stale synced copy).
- **`ready-food/record` never deducts pantry ingredients** the way `_doMarkCooked()` does
  client-side — D-082 forbids a single write from touching both `pantry` and `cookedMeals`.
  Recording cooked food through the bridge intentionally does not shrink pantry stock.
- **`record_ready_food`'s business-field input schema is deliberately untyped (`z.unknown()`),
  not `z.string()`/`z.number()` (TASK-069).** The object shape itself — exactly `name`,
  `servings`, `storage`, `cookedDate`, `recipeId`, `expectedRevision`, no more — is still a strict
  allow-list. But typing the *values* would make the MCP SDK reject a malformed one with a generic
  schema error before `recordCookedFood()` ever runs, producing a different error message than the
  REST route gives for the exact same mistake. Leaving them untyped lets every malformed value
  reach `recordCookedFood()`'s own validation, so MCP and REST fail identically. `expectedRevision`
  is checked the same way, by a small helper mirroring `index.js`'s own shape check, so both
  surfaces reject it with the same message before any Firestore read.

## Not in v1 (by design — see D-082)

No `create_inventory_item` (no authoritative id-minting authority exists outside the app's own
UI). No Plan/Shop/Prep tools. No recipe generation. There is no natural-language parsing inside
the Worker. TASK-076 added `consume_stock`; TASK-077 adds `add_stock`. Finish, create-item,
shopping, and generic inventory-mutation tools remain absent. No generic
"execute"/"patch"/"update document" tool exists or is planned; no caller-selected Firestore field
or path is accepted under any name.

## Operations: rotation, revocation, emergency stop

These are procedures for a separately owner-authorized operation, not authorization to execute
them. No cloud operation was performed for the 2026-12-01 documentation correction. Names below
are non-secret identifiers recorded in checkpoint A: GCP project `meal-prep-f8907`; service account
`meal-prep-bridge@meal-prep-f8907.iam.gserviceaccount.com`; custom role
`projects/meal-prep-f8907/roles/mealPrepBridgeFirestore` (exactly `datastore.entities.get` and
`datastore.entities.update`). Never paste a secret value into chat, docs or a command line: feed
it to `wrangler secret put` through stdin. `wrangler secret delete` and per-Worker Editor's
ability to run it were not exercised in checkpoint A (only `secret put` was).

- **Rotate `BRIDGE_API_TOKEN`:** generate a new random value from the OS CSPRNG, then
  `wrangler secret put BRIDGE_API_TOKEN --config workers/conversational-bridge/wrangler.jsonc`
  with the value on stdin. Verify that the updated deployment has propagated before treating the
  old value as rejected. Update the caller's copy last. This REST token does not revoke MCP grants.
- **Replace the service-account key:** create a new key, store it with
  `wrangler secret put FIREBASE_SERVICE_ACCOUNT_JSON` (stdin), confirm a GET works, THEN delete
  the old key: `gcloud iam service-accounts keys delete <KEY_ID> --iam-account=<service account>`.
  Delete any temporary key file the moment the secret is stored.
- **Remove a Worker secret:** `wrangler secret delete <NAME> --config ...` (untested here). A
  Worker missing `BRIDGE_API_TOKEN` rejects every `/v1/*` REST request with `401`; missing
  Firestore secrets produce a sanitized `infrastructure_error`, never data. Missing MCP owner
  configuration makes authorization and protected tool calls fail closed.
- **Disable or delete the Worker:** an authorized account operator can contain traffic through
  the Cloudflare dashboard. Account for every applicable route/domain. Check the operator's
  permissions first; checkpoint A did not exercise deletion or prove the Editor's delete capability.
- **Revoke Firestore access:** `gcloud projects remove-iam-policy-binding meal-prep-f8907
  --member=serviceAccount:<service account> --role=projects/meal-prep-f8907/roles/mealPrepBridgeFirestore`,
  then, if retiring the bridge, delete the service account and the custom role.
- **Emergency containment:** deleting or disabling a service-account key prevents future use of
  that key but does not revoke credentials already issued from it. `getFirestoreAccessToken()` in
  [auth.js](src/auth.js) reuses an OAuth access token until its refresh threshold. A warm Worker
  may therefore still reach Firestore after key deletion. In an authorized incident response,
  contain Worker traffic, disable the service account or remove its Firestore access as appropriate,
  revoke caller access for both REST and MCP, and replace compromised keys. Allow for propagation;
  verify containment with separately authorized non-mutating checks before declaring access stopped.
  See Google's [key-deletion guidance](https://docs.cloud.google.com/iam/docs/keys-create-delete)
  and [credential-revocation guidance](https://docs.cloud.google.com/iam/docs/keys-disable-enable).
- **Revoke MCP access after TASK-068 is provisioned:** from a separately authorized, non-public
  operator path using the same `OAUTH_KV` binding, call the provider's
  `listUserGrants(configuredOwnerSubject)` (following pagination) and then
  `revokeGrant(grant.id, configuredOwnerSubject)` for every returned grant, using the same exact
  owner-subject value used when the grant was created. Do not manually delete a
  `grant:*` key: provider 1.2.1's supported operation first enumerates and deletes every associated
  `token:<user>:<grant>:*` access-token record, then deletes the grant record that contains the
  refresh-token identifiers/wrapped key. Local provider-path coverage proves the old access token
  then returns `invalid_token`, the old refresh token returns `invalid_grant`, and grant/token state
  is gone. No public admin/revocation endpoint exists or should be added for this operation. After
  provider revocation, remove or deny the Access policy and disconnect the ChatGPT app; deleting
  the dedicated namespace is an all-grants retirement option. Removing the owner subject secret
  makes authorization and protected tool calls fail closed. Do not treat 15-minute access-token
  expiry alone as incident response.

Accepted limits, stated plainly: the IAM role is not document-scoped, so a stolen service-account
key can get and update any existing Firestore document in this project, not only
`users/{TARGET_UID}`; the fixed `TARGET_UID` in the Worker is the application-level boundary.

### Version rollback (owner-authorized operation only)

Before a release, record the active deployment and an explicit reviewed known-good version ID.
Check that the selected code is compatible with current Firestore records, request/undo records,
OAuth KV, bindings, configuration and secrets; do not select an arbitrary earlier version.
From `workers/conversational-bridge`, an authorized operator can run
`npx wrangler rollback ROLLBACK_VERSION_ID` after replacing that placeholder with the recorded ID.
Cloudflare creates a deployment sending all traffic to that version; propagation is not instant.
Confirm the resulting deployment and perform only the separately approved smoke checks.
Connected resources and persisted data are not rolled back. Rollback can be unavailable when
versions/resources are no longer compatible. A code rollback does not undo inventory or ledger
writes; never restore data or rewrite consumption facts automatically. See
[Cloudflare rollback guidance](https://developers.cloudflare.com/workers/versions-and-deployments/rollbacks/)
and the separately gated [Phase 1 release checklist](../../planning/PROP-041-P1-RELEASE.md).
No version, secret, permission or data was changed while documenting this procedure.

The following production checklist preserves the original enablement snapshot. Later tool
releases have their own approval records; they do not retroactively prove every TASK-066 gate.
The historical Phase-A evidence remains qualified (TASKS.md / REVIEW.md), and current Phase 1/2
development still requires owner approval before main integration or deployment.

## Production enablement checklist

Checkpoint A (REST, read-only) and TASK-068 (OAuth MCP reads) are both complete and live:

- [x] Worker deployed to the production workers.dev endpoint.
- [x] Production workers.dev endpoint is live; Version/Preview URLs are disabled.
- [x] All four REST Worker secrets are installed: `BRIDGE_API_TOKEN`,
  `FIREBASE_SERVICE_ACCOUNT_JSON`, `FIRESTORE_PROJECT_ID`, and `TARGET_UID`.
- [x] A dedicated GCP service account and custom Firestore role were provisioned. The role contains
  only `datastore.entities.get` and `datastore.entities.update`; it is not Owner or Editor.
- [x] Authenticated read-only smoke completed against the real account's inventory and ready food
  (both REST and, after TASK-068, MCP).
- [x] Zero bridge production writes were performed.
- [x] TASK-067 live feasibility passed and MCP was selected as the preferred adapter.
- [x] TASK-068 is deployed; the Access application, `OAUTH_KV` namespace/binding, and the owner's
  real ChatGPT OAuth link all exist in production (see `STATUS.md` 2026-10-01 entries).
- [x] The owner connected the real ChatGPT account and confirmed `get_inventory` and
  `get_ready_food` both succeeded against production.
- [ ] Checkpoint B / any MCP write capability in production remains unapproved. The first
  controlled write, write-permission proof, and any write-scoped ChatGPT grant require a separate
  explicit owner decision.
- [ ] TASK-069 (Phase B2A) has not been deployed; `record_ready_food` and the `mealprep:write`
  scope exist in source only. `PRODUCTION_WRITE_COUNT` remains 0.
- [ ] The first real production write requires an independent STRICT review PASS of TASK-069
  followed by a separate owner decision — implementation review alone authorizes neither
  deployment nor a production write.

Firestore IAM has no per-document restriction: the service-account credential can reach every
document its role permits in the database. The fixed `TARGET_UID` is an application-level boundary,
not an IAM boundary. `TASKS.md` TASK-066 contains the detailed checkpoint A evidence.

## Atomic pantry batches (`apply_changes`, TASK-101)

`apply_changes({ requestId, expectedRevision, operations, dryRun?, confirmToken? })` accepts
1–10 ordered `{ tool, args }` entries. The allowlist is `add_pantry_item`, `add_stock`,
`consume_stock`, `set_inventory_quantity`, `set_stock_level`, `mark_in_stock`,
`mark_out_of_stock`, `update_pantry_item`, and `convert_stock`. Each entry uses its individual
tool's strict argument schema and canonical rules, including food type, storage history and
thaw fields. Nested `requestId` and `expectedRevision` are forbidden. Use only ids obtained
from reads; ids for newly created lots cannot be guessed or referenced within the batch.

Operations run on one detached document in order. A refusal identifies its one-based operation
index and tool, writes nothing and leaves the request id unspent. Success commits one revision
and one request record atomically through `requestWriteTool`; `operations` contains each ordered
readback, and the outer `revision` is the final revision. Exact retries return the stored result
with `replayed: true`. An all-no-op batch keeps the current revision and records only the request.

`dryRun: true` requires the same owner write authorization but writes nothing, including no
request record. It returns the current revision, complete operation readbacks, `removedCount`,
and a SHA-256 `confirmToken` over canonical `{ operations, expectedRevision }`. Removing two or
more distinct pantry records requires that preview token with unchanged operations and revision;
otherwise the actual call refuses `confirmation_required`. Consumption inside `convert_stock`
counts too. Emptying a staple leaves its record and does not count; repeating removal of an
already removed id counts once. One removal requires no confirmation. Preview-generated new
lot ids are provisional; use the actual successful result and a subsequent read for future ids.
The token binds the proposed changes, not the provisional ids or request id. A revision conflict
requires a fresh read and preview. Preview/confirmation controls are excluded from retry identity.

`undo_request` restores the whole batch or refuses it without writes. Ordinary stock undo keeps
the existing semantics; storage/date/type/history edits also retain the existing safety checks.
A recorded fridge-day count cannot be lowered. A lot edited with `update_pantry_item` and then
removed within the batch cannot be restored safely from its final snapshot: undo conservatively
refuses the whole batch with `unsafe_restore`, including on the same day. Check that lot in the
app. Unrelated later edits do not block undo; edits to any affected record do. As with individual
tools, restored business fields are exact, with fresh `updatedAt`/current `historyAt`, revived
record tombstones cleared and removed newly added records tombstoned for stale-write safety.
Restored array order and request/version metadata follow the existing undo contract.

## TASK-068 provisioning plan (completed; kept verbatim as the audit trail)

**Status: executed.** This was written as a forward plan before TASK-068 deployed; every step
below was independently reviewed and then actually carried out — see `STATUS.md` 2026-10-01
entries for the live, independently-verified evidence. Left unedited below so the plan and its
reasoning remain readable as history, not rewritten into a past-tense summary.

1. **Source fact — provider storage:** `@cloudflare/workers-oauth-provider` requires a Cloudflare KV
   namespace bound as `OAUTH_KV`. **Project decision:** create one namespace dedicated to this
   Worker's OAuth clients, grants, authorization codes, and opaque tokens; then add its id to
   `wrangler.jsonc`. Do not reuse an application-data namespace.
2. **Source fact — owner authentication:** a path-specific Access application can protect a
   `workers.dev` path and emits a signed application JWT. **Project decision:** create a
   self-hosted Access application for exactly
   `meal-prep-conversational-bridge.shinyamadasan.workers.dev/authorize`, with an owner-only Allow
   policy. Do not protect the whole Worker: ChatGPT must reach discovery, `/oauth/token`, and
   `/mcp`. Do not enable Access Managed OAuth for this application.
3. **Project decision — owner configuration:** after the owner signs into that Access application,
   validate its application token and obtain the stable `sub` without logging or committing the
   full token. Store the Access issuer origin, application AUD tag, and exact owner subject as
   Worker secrets `ACCESS_TEAM_DOMAIN`, `ACCESS_POLICY_AUD`, and
   `MCP_AUTHORIZED_OWNER_SUBJECT`. No email or display name is an authorization key.
4. **Source fact — OAuth endpoints/client:** deployment publishes the RFC 9728 document at
   `/.well-known/oauth-protected-resource/mcp`, RFC 8414 metadata at
   `/.well-known/oauth-authorization-server`, authorization at `/authorize`, and token/revocation
   at `/oauth/token`. CIMD needs the committed `global_fetch_strictly_public` compatibility flag.
   **Project decision:** use CIMD and public-client `none`; create no DCR endpoint, predefined
   client id, client secret, or separate OAuth application.
5. **Source fact — ChatGPT redirect:** an issuer-identifying server uses the stable current redirect
   `https://chatgpt.com/connector_platform_oauth_redirect` and stable CIMD client
   `https://chatgpt.com/oauth/client.json`; ChatGPT's management page is authoritative for the
   connection. **Project decision:** verify and record the exact values shown there before linking.
6. Deploy only the independently reviewed commit. Confirm both discovery documents advertise the
   exact production issuer/resource, only `mealprep:read`, PKCE `S256`, CIMD support, and a
   token-endpoint method intersecting ChatGPT's CIMD (`none`). Confirm an unauthenticated `/mcp`
   response has `WWW-Authenticate` with the production `resource_metadata` URL.
7. Connect the owner's ChatGPT account and perform only `get_inventory` and `get_ready_food`.
   Record the Firestore revision before and after and require it to remain unchanged. Do not expose
   or request a write scope/tool. The first production write remains a separate owner decision
   after this read-only live verification succeeds.
