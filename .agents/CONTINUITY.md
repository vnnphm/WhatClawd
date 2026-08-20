# Workspace Continuity

## [PLANS]

- 2026-08-20T14:58:51-07:00 [USER] Establish project-level agent guidance for the Whatnot fulfillment QC project before implementation begins.

## [DECISIONS]

- 2026-08-20T14:58:51-07:00 [USER] The product is a fulfillment QC layer: individual Whatnot orders are grouped by normalized buyer plus shop-local calendar day, with separate physical bags and shipping packages.
- 2026-08-20T14:58:51-07:00 [USER] OpenClaw is read-only and captures order fields plus 2–3 item-evidence screenshots; it does not archive full receipts or make fulfillment decisions.
- 2026-08-20T14:58:51-07:00 [USER] A physical bag is required at 2+ items; a 5 lb cutoff can create multiple labeled packages; packing slips are authoritative for package item count and weight.
- 2026-08-20T14:58:51-07:00 [USER] Phase 1 is backend-first using TypeScript, Express, PostgreSQL, and Prisma with fake/manual data before UI or browser automation.
- 2026-08-20T14:58:51-07:00 [ASSUMPTION] Production shop timezone is UNCONFIRMED and must be configuration rather than hard-coded.

## [PROGRESS]

- 2026-08-20T14:58:51-07:00 [CODE] Added root `AGENTS.md` containing product context, architecture, data model, API, business rules, testing, CI/CD, constraints, non-goals, and phased implementation guidance.

## [DISCOVERIES]

- 2026-08-20T14:58:51-07:00 [TOOL] The workspace contained no prior project files or continuity note; implementation has not started.

## [OUTCOMES]

- 2026-08-20T14:58:51-07:00 [CODE] Project brief is ready to guide future coding agents; no application code was created.
