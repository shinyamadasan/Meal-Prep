# Option A source compatibility audit

Production: dcb164a1e9664ab9b4842d4d26feda86d1033263. Builder base: fe64a03.

Exact production function bodies: `persistRecipe`, `toggleFavorite`, `buildFirestorePayload`, `savePhotoDoc`, `deletePhotoDoc`, `loadPhotoDocsIntoCache`, `reconcileCommittedFields`.

Changed function bodies versus builder base: `persistRecipe`, `toggleFavorite`, `buildFirestorePayload`, `rememberPantryCache`, `reconcilePantryCache`, `cloudBaselineForCache`, `reconcileCommittedFields`, `saveToFirestore`, `loadFromFirestore`, `mergeCachedHouseholdEdits`, `loadUserData`, `setupRealtimeListeners`, `savePhotoDoc`, `deletePhotoDoc`, `loadPhotoDocsIntoCache`.

Removed branch helpers: `pendingInlinePhoto`, `markPhotoRemoved`, `reconcilePendingPhotos`, `migratePendingPhoto`, `cacheRowStamps`, `adoptCachedRowsFromOtherTabs`, `replayHouseholdRow`, `replayHouseholdFields`, `cachedHouseholdBaseline`.

All other existing function bodies are unchanged from fe64a03. Shared load/listener/save functions retain pantry/cooked reconciliation and differ from production for the D-106 invariant work. Sign-in ordering and cached-read refusal are retained; photo IO completes after sign-in reconciliation so pantry cache saves are never held behind the photo network request. Recipe duplicate union, timestamp behavior, photo payload stripping and list/write/delete policy match production. No worker/shared code, MCP contract, CSS or HTML changes in this narrowing. sw.js manifest regenerated for changed app bytes.

`rememberPantryCache` stops recording household row stamps; `reconcilePantryCache` stops adopting
household records. Its pantry/ready merge, parking, deletion-baseline adjustment and `pairBaselineRows`
calls remain. `cloudBaselineForCache` removes only the household field. `saveToFirestore` removes
household held-version/replay/photo logic and retains its transaction read, pantry/ready reconciliation,
immutable fact union and post-commit guards. The household registries and serial counters are removed.

`setupRealtimeListeners` restores production household replacement while retaining shared sign-in gates
and both `saveSnapshotLocally` calls for visible cache failures. `loadFromFirestore` retains raw-reply,
SDK-cache and account guards, restores production photo policy and retains the photo-IO ordering
required by the new pantry regression. `mergeCachedHouseholdEdits` retains the production LWW union;
`loadUserData` retains the shared sign-in lifecycle without household held versions.

No commit was reverted wholesale. Function bodies and individual shared-path blocks were compared
against production; pantry-specific changes from mixed commits were retained.
