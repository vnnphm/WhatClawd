# Workspace Continuity

## [PLANS]

- 2026-08-20T14:58:51-07:00 [USER] Establish project-level agent guidance for the Whatnot fulfillment QC project before implementation begins.
- 2026-08-20T15:29:39-07:00 [USER] Implement the initial Docker foundation as `Dockerfile`, `compose.yaml`, and `.dockerignore`; record all material changes in this continuity file.
- 2026-08-20T15:38:51-07:00 [USER] Implement the Phase 1 Express server foundation with a health endpoint, tests, build scripts, and continuity updates.
- 2026-08-20T15:52:04-07:00 [USER] Implement and show the Phase 1 Prisma data model first; do not generate a client or create a migration yet.
- 2026-08-20T16:02:54-07:00 [USER] Repair the incomplete Dockerfile.

## [DECISIONS]

- 2026-08-20T14:58:51-07:00 [USER] The product is a fulfillment QC layer: individual Whatnot orders are grouped by normalized buyer plus shop-local calendar day, with separate physical bags and shipping packages.
- 2026-08-20T14:58:51-07:00 [USER] OpenClaw is read-only and captures order fields plus 2–3 item-evidence screenshots; it does not archive full receipts or make fulfillment decisions.
- 2026-08-20T14:58:51-07:00 [USER] A physical bag is required at 2+ items; a 5 lb cutoff can create multiple labeled packages; packing slips are authoritative for package item count and weight.
- 2026-08-20T14:58:51-07:00 [USER] Phase 1 is backend-first using TypeScript, Express, PostgreSQL, and Prisma with fake/manual data before UI or browser automation.
- 2026-08-20T14:58:51-07:00 [ASSUMPTION] Production shop timezone is UNCONFIRMED and must be configuration rather than hard-coded.
- 2026-08-20T15:29:39-07:00 [CODE] Local development uses a Node 22 API image and PostgreSQL 17 Compose service; Compose injects the internal `db` connection hostname and leaves `SHOP_TIMEZONE` configurable.
- 2026-08-20T15:38:51-07:00 [CODE] `src/server.ts` owns only process startup and graceful shutdown; `src/app.ts` owns HTTP middleware and routes. `GET /health` is a liveness check and intentionally does not query PostgreSQL.
- 2026-08-20T15:52:04-07:00 [CODE] The initial schema uses CUID identifiers, PostgreSQL date-only grouping dates, timezone-aware timestamps, `Decimal(12,2)` item cost, and only `Buyer`, `FulfillmentGroup`, and `Order`; later-phase status/evidence/bag/package fields remain deferred.
- 2026-08-20T16:02:54-07:00 [CODE] The API image uses the full `node:22` base to provide Prisma's OpenSSL runtime while retaining non-root dependency installation and direct `tsx` signal handling.

## [PROGRESS]

- 2026-08-20T14:58:51-07:00 [CODE] Added root `AGENTS.md` containing product context, architecture, data model, API, business rules, testing, CI/CD, constraints, non-goals, and phased implementation guidance.
- 2026-08-20T15:29:39-07:00 [CODE] Added the Dockerfile, two-service Compose configuration, PostgreSQL persistence/health check, source/config development mounts, and build-context exclusions for secrets and generated artifacts.
- 2026-08-20T15:38:51-07:00 [CODE] Added the Express app/server, structured health/404/error responses, port validation, graceful signal handling, ESM TypeScript build configuration, development/build/test scripts, and API tests.
- 2026-08-20T15:52:04-07:00 [CODE] Replaced the Prisma schema stub with the three related Phase 1 models, required uniqueness constraints and query indexes, and an ESM client output path under `src/generated/prisma`.
- 2026-08-20T16:02:54-07:00 [CODE] Restored Docker workdir ownership, locked dependency installation, non-root user, source copy, port exposure, and the API watch command after the Dockerfile had been truncated.

## [DISCOVERIES]

- 2026-08-20T14:58:51-07:00 [TOOL] The workspace contained no prior project files or continuity note; implementation has not started.
- 2026-08-20T15:29:39-07:00 [TOOL] The initial non-root image build could not create `/app/node_modules`; assigning `/app` to the `node` user before `npm ci` fixed the build. The existing package has no `dev` script and `src/server.ts` does not exist, so the API service is configured but not yet startable.
- 2026-08-20T15:38:51-07:00 [TOOL] Supersedes the prior API-startability note: the server and `dev` script now exist. Docker's `npx tsx watch` entrypoint absorbed `SIGTERM`; invoking the local `tsx` binary directly with Compose init enabled produced `SIGTERM received` and `API server closed` logs.
- 2026-08-20T15:52:04-07:00 [TOOL] Prisma validation passed but warned that the Node slim container could not detect OpenSSL and defaulted to OpenSSL 1.1.x; address the image runtime before Prisma client generation/migrations.
- 2026-08-20T15:59:41-07:00 [TOOL] Docker diagnostics found that `Dockerfile` was replaced with only `FROM node:22`, removing its workdir, dependency install, source copy, non-root runtime, port, and command. Compose parsing is also blocked because `.env` line 14 (`DIRECT_URL`) ends with two consecutive quotes, producing three quotes total on that assignment.
- 2026-08-20T16:02:54-07:00 [TOOL] The workspace schema was independently modified at 15:58 to rename `FulfillmentGroup` to `OrderGroup` and add Prisma 6-style datasource `url`/`directUrl`; Prisma 7.9.1 now rejects those properties with P1012. This is UNCONFIRMED as intentional and was not changed during the Dockerfile repair.

## [OUTCOMES]

- 2026-08-20T14:58:51-07:00 [CODE] Project brief is ready to guide future coding agents; no application code was created.
- 2026-08-20T15:29:39-07:00 [TOOL] `docker compose config --quiet` passed, the `whatclawd-api` image built successfully, and `whatclawd-db-1` reached `running (healthy)` on host port 5432.
- 2026-08-20T15:38:51-07:00 [TOOL] Containerized typecheck, two API tests, and the production TypeScript build passed; Compose served `{"status":"ok"}` from port 3000 and completed graceful SIGTERM shutdown. The API and healthy database were restarted afterward.
- 2026-08-20T15:52:04-07:00 [TOOL] `npx prisma validate` reported `prisma/schema.prisma` valid; no generated client, migration, or database schema change was created.
- 2026-08-20T15:59:41-07:00 [TOOL] Current Docker/Compose configuration is not runnable until the Dockerfile instructions are restored and the extra trailing quote is removed from `DIRECT_URL`; no corrective edit was made during diagnosis.
- 2026-08-20T16:02:54-07:00 [TOOL] Direct Docker build of `whatclawd-api-check:local` passed and a temporary container served `{"status":"ok"}` on port 3001; the full Node image emitted no OpenSSL warning. Compose remains blocked by the separate malformed `.env` assignment.
