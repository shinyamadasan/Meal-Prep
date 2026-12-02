# PROP-041 combined P1/P2 release: source checks

Checked **2026-12-02** against official public documentation and this checkout only. No cloud commands, production requests, credential files, merges or deployments were performed. Historical production statements below remain unverified.

## Recommendation

Keep Firebase **Spark**, no TTL, no paid services. The inspected P1/P2 transport adds request documents, not a new billed product. Release readiness still requires current IAM/binding/rollback evidence and free-plan CPU validation; a successful bundle build alone cannot establish those. If a prerequisite needs billing, stop and optimize or reduce scope rather than upgrade.

## Firestore: quotas, retention and permissions

Standard Firestore free quota: one database/project, 1 GiB stored, 50,000 reads/day, 20,000 writes/day, 20,000 deletes/day, 10 GiB outbound/month; daily quotas reset around midnight Pacific. TTL deletes require billing and **have no free usage**. The November checklist's suggestion that TTL deletes fit the free daily quota is wrong; remove its Blaze/TTL options and TTL rollback instruction under the owner's Spark constraint. [Firebase quotas](https://firebase.google.com/docs/firestore/quotas), [billing](https://firebase.google.com/docs/firestore/pricing).

Local `src/operations/requests.js` sets `expireAt` and refuses expired undo; `src/mcp.js` replays existing request records before applying an operation. `src/firestore.js` stores timestamp fields but performs no TTL setup or cleanup. Logical expiry does not remove documents: old request IDs remain spent, snapshots/results remain stored indefinitely, and storage/index growth continues. Deleting records later would also remove replay protection for their IDs; cleanup needs a separate design. No retention estimate is a measured cloud usage figure. Record-only no-ops still create a request document; ordinary changes add the user-document write, and undo can add a guarded request-record update.

`commitRequestWrite` uses atomic `documents:commit`: create-only requests (`exists:false`), guarded user updates (`updateTime`), and guarded undo metadata updates. Required data permissions are **`datastore.entities.get`, `.create`, `.update`**. No delete/list/query/admin permission follows from these paths. Official IAM maps create-only commits to create, document GET to get, existing-document commits to update; it does not separately enumerate updateTime guards, so confirm the exact combined flow in isolated verification rather than granting a broad role. IAM changes may take five minutes. [Firestore IAM](https://firebase.google.com/docs/firestore/security/iam).

IAM is not a collection/document sandbox: database access conditions can narrow a project grant to a database; the fixed `TARGET_UID` paths are application enforcement, not IAM isolation. Service-account REST uses IAM rather than client Security Rules. Re-read effective bindings after approval; the November assertion of exactly one custom role is historical. [Database access conditions](https://firebase.google.com/docs/firestore/manage-databases), [IAM](https://firebase.google.com/docs/firestore/security/iam).

## Worker release and rollback

`wrangler versions upload` creates a version without deploying traffic; `versions deploy VERSION@100` activates it. Treat upload as an authorized cloud mutation even though traffic stays unchanged. [Wrangler Workers commands](https://developers.cloudflare.com/workers/wrangler/commands/workers/).

Versions capture code, bindings and compatibility settings, **not KV contents**. Current docs retain versions for 30 days, with exceptions for the newest 100 and deployed versions; deployment/rollback selection is limited to the newest 100. Reconfirm that the recorded October rollback version is selectable and compatible, rather than trusting its old ID. Rollback does not undo OAuth KV grants, request records or inventory mutations. Resource deletion/modification can prevent rollback. [Versions](https://developers.cloudflare.com/workers/versions-and-deployments/), [rollback](https://developers.cloudflare.com/workers/versions-and-deployments/rollbacks/).

Secrets are bindings; omitted secrets are preserved when uploading with a secrets file. Ordinary `wrangler secret put/delete` immediately creates **and deploys** a version: the November token-retirement step is itself a deployment. Prefer a separately approved versioned-secret change; inspect secret names and bindings, never values. [Secrets](https://developers.cloudflare.com/workers/configuration/secrets/).

Local `wrangler.jsonc`: compatibility date `2026-08-01`, `global_fetch_strictly_public`, `OAUTH_KV`, `HOUSEHOLD_TIME_ZONE=Asia/Manila`, preview URLs disabled. Package and installed package both identify OAuth provider **1.2.1**. Its tagged README requires `OAUTH_KV` and that flag for CIMD; installed code imports `cloudflare:workers`, uses Web Crypto, and presents no evidence requiring `nodejs_compat`. Keep the existing compatibility settings and namespace; do not substitute upstream main's API for the pinned release. Existing Access/owner secrets remain required by local auth/OAuth code. [1.2.1 upstream README](https://raw.githubusercontent.com/cloudflare/workers-oauth-provider/v1.2.1/README.md).

Current Workers Free limits include 100,000 requests/day, **10 ms CPU/request**, 128 MB memory, 50 subrequests, 1-second startup and 64 MiB Worker size. CPU excludes network waiting. Current bundle limits differ from older 3 MiB advice; use current docs plus a fresh candidate dry run. Crypto/auth/serialization CPU still needs representative isolated verification. [Workers limits](https://developers.cloudflare.com/workers/platform/limits/).

KV Free: 100,000 reads/day, 1,000 writes/day, 1 GB storage; same-key writes limited to one/second. OAuth operations consume this separate budget; exceeding free quotas causes errors, not permission to buy capacity. [KV limits](https://developers.cloudflare.com/kv/platform/limits/), [pricing](https://developers.cloudflare.com/kv/platform/pricing/).

## Authorization and release sequence

After approval, an agent with existing access can check `wrangler whoami`, deployment/version lists, secret names, effective IAM, Pages deployment status and CLI auth status. Suggested readiness commands (not run): `gh auth status` (never `--show-token`), `gcloud auth list`, `firebase login:list`; stored login listings do not prove current permissions. [GitHub CLI](https://cli.github.com/manual/gh_auth_status), [gcloud](https://cloud.google.com/sdk/gcloud/reference/auth/list), [Firebase CLI](https://firebase.google.com/docs/cli), [Wrangler](https://developers.cloudflare.com/workers/wrangler/commands/).

Owner-only: release/scope decisions, any missing interactive account login/consent, and personal ChatGPT OAuth-session checks. IAM editing, log inspection, upload and deployment are agent-runnable with sufficient existing credentials **and explicit approval**; they are not inherently owner-only. No interactive login or cloud check is authorized by this research brief.

Publish the combined app first, verify its exact commit/assets and service-worker behavior, then activate the combined Worker. Pages can publish from a configured branch or Actions; merging alone does not prove a successful deployment. Local test workflow's 90-second delay is not deployment evidence. Fresh combined tests replace November candidate counts/SHAs. Even a no-op chat smoke writes `mcpRequests`: exclude it from a no-production-writes gate. [Pages publishing lifecycle](https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site).
