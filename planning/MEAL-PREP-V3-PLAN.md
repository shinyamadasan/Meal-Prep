# Meal Prep V3 — smallest useful plan

**CANCELLED by owner V2.1 decision (2026-12-03).** Do not implement this standalone cooking/
shopping assistant or recommendation engine. MCP supplies authoritative existing data and
validated actions; ChatGPT performs reasoning/planning/personalization. Superseded by TASK120
and planning/MEAL-PREP-V21-RELEASE.md. The text below is historical only.

Planning only, written after V2's independent technical/artifact GO. No implementation authorized
or started here. Release and use V2 first; use actual household friction to choose the next task.

## First increment: read-only meal assistance

Expose the existing cooking recommendations through one owner-authorized conversational read.
Reuse current recipes, Flavor Library, ready food, prepared ingredients, canonical inventory,
Balanced Plate and shared safety verdicts. Accept the existing mode, time and appliance filters;
return a short ranked list with hands-on effort, available ingredients and actionable missing items.
Planning remains optional. Never recommend expired/unusable food or invent a safe storage history.

| Need | Reuse | Acceptance |
| --- | --- | --- |
| Eat now or cook | Instant Food, Quick Cook, Meal Prep | Same eligible meals and safety exclusions as app |
| Available time/appliances | Existing cooking-method and time filters | State total versus hands-on time when known; unknown stays unknown |
| Expiration priority | Shared availability and attention signals | Prioritize safe use-soon stock; mandatory restrictions remain enforced |
| Ingredient versatility | Existing recipe/ingredient matching | Explain ingredients reusable across the returned meals without creating records |

## Second increment: conversational shopping readback

Expose the existing actionable shopping list and no-plan grocery framework using canonical stock.
Show recipe needs plus existing low/out signals; avoid duplicate lines and already-available stock.
Suggest common restocking ingredients only when existing recipes support the explanation. Unknown
quantities stay unknown. Purchases continue through V2's guarded write tools, with no separate
tracking system, automatic purchase, recipe duplication or new infrastructure.

## Verification and scope

Use synthetic meals/stock to compare app and conversational results for safety, matching,
expired stock, prepared ingredients, units, duplicates and all appliance modes. Cover cold/cache
reads and representative Free limits through V2's request-local I/O; no cached authorization or
cross-request food verdicts. Run relevant suites and fresh independent review for each increment.
Preserve Firebase Spark/Cloudflare Free,77recipes/12flavors, private cookbook content, data integrity
and ChronaSense. No paid inference service, learning system, scheduling engine or UI redesign.

Begin only after V2 release readiness is accepted and implementation is separately prioritized.
