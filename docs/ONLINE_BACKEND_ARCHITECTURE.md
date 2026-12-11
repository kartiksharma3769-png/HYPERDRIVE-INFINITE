# HYPERDRIVE INFINITE — Online leaderboard & cloud-save implementation contract

> **Status: design only. No online server, user accounts, cloud-save deployment or trusted leaderboard is implemented yet.**
> Local JSON backups and client-side high scores are NOT a replacement for these services.

## 1. Identity, consent and account lifecycle
- Browser / Android / iOS sign-in via standards-based OAuth/OIDC with PKCE, short-lived access tokens, server-side issuer/audience/signature verification, rotating signing keys and replay protection.
- Do not accept client-supplied user IDs, device identifiers or e-mail addresses as authentication.
- Users must be able to access/export/delete their account data; provide published retention rules, privacy notice and child-safety/age review before deployment.
- All mutation routes require authenticated user context, CSRF-conscious browser token handling, input validation and per-user rate limits.

## 2. Currency and unlock ledger (server authoritative)
- Schema: users(id), wallet_ledger(id, user_id, operation_key UNIQUE, delta, created_at), purchases(id, user_id, sku, ledger_id), unlocks(user_id, item_id).
- Every grant/purchase is an atomic SQL transaction; enforce a unique idempotency key for daily grants, achievements and purchases.
- Never allow PUT /save to update credit balances, unlocked items or claimed reward markers authoritatively.
- Imported local profiles contain untrusted progress. Migrate cosmetic preferences optionally; **do not grant server credits or public scores** merely because local JSON says so.

## 3. Reliable cloud saves
- GET /v1/me/save returns {schemaVersion, revision, updatedAt, preferences, nonEconomicProgress}.
- PUT /v1/me/save requires If-Match: <revision>, Idempotency-Key and size limit; reject conflict with HTTP 409/412.
- Persist revision history, backups, integrity checks and migration from previous supported client schema versions.
- On conflict, keep the server as authority for economy/progression. Show explicit conflict UI; no silent addition of credits, grants, or score.
- Offline writes are queued with bounded retries/backoff, then reconciled under the account's authenticated revision.

## 4. Trustworthy leaderboards
- POST /v1/run-sessions creates {id, serverSeed, challenge, expiresAt, rulesetVersion}.
- Clients send timestamped input events and a final result to POST /v1/run-sessions/{id}/finish using one-use challenge and idempotent submission.
- **Prerequisite:** move gameplay to deterministic fixed-timestep simulation and implement replay verification against the issued seed. The current per-run seeded spawns alone are insufficient, as frame-dependent physics and client-controlled clocks still exist.
- Server independently computes/validates score, distance, pickups, speed, duration, deaths and wallet rewards. Do not trust numeric scores or timestamps sent by the browser.
- Store accepted runs with verified flag, device/client build version, mode, sector and season; quarantine suspicious records.
- GET /v1/leaderboards?mode=ENDLESS&season=current&cursor=... returns paginated verified scores, with alias-only public identity.
- Anti-abuse: account/IP/session rate limits, device attestation where supported, anomaly analysis, replay ledger and moderator controls.

## 5. Operational readiness
- Configure hosted relational database, secrets manager, TLS domain, identity provider, region and backup/restore plan.
- Run migrations and integration tests against staging; load-test concurrency, API quotas and data restore.
- Establish error tracing, uptime alerts, cost guardrails, log scrubbing, incident response and rollback procedures.
- Production gate: independently deployed server + valid HTTPS endpoint + multi-account E2E tests + demonstrably verified leaderboard + synced saves across physical devices.

## Current implementation boundaries
- Done: gameplay's local spawn seed, one-time local reward idempotency, local backup import/export, and local save normalization.
- Done in code only: PostgreSQL atomic starter/daily grant wallet ledger and authenticated wallet balance endpoints, not yet integrated into the game.
- Not done: trusted fixed-timestep replay, hosted authentication, verified leaderboards, full progression cloud sync, native-store testing and production operation.

## Client-side integration foundation (not connected to login yet)
`src/cloud/cloudPreferences.ts` contains typed GET/PUT methods with bearer token supplied by a future OIDC login flow, HTTPS enforcement, explicit If-Match CAS, idempotency and strict preference-only mapping. It does not store tokens, never silently retry 412 conflicts, and cannot grant local credits or public scores. No provider credentials are configured and this client is **not wired to the game Settings UI**. Production login, server wallet and server-verified leaderboard remain outstanding.
