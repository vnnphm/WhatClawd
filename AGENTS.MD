# Whatnot Fulfillment QC — Agent Guide

This file is the canonical project brief for coding agents working in this repository. Read it before planning or changing code. Preserve these product rules unless the user explicitly changes them.

## 1. Product purpose

Build an internal **order-fulfillment quality-control system** for a Whatnot shop that sells dust bags, purses, and other luxury goods.

The system sits between the live sale and final shipping. Its job is to help employees prove that:

- every individual Whatnot order was captured;
- the physical item matches the item shown during the sale;
- all orders for the buyer's live/day are accounted for;
- multi-item orders are placed in the correct internal bag;
- package contents match the packing slip;
- package count, item count, weight, and shipping labels are consistent; and
- an incomplete or mismatched fulfillment group cannot be marked ready to ship.

This is not primarily an inventory or analytics product. Its central value is preventing wrong, missing, duplicated, or mis-grouped items from being shipped.

## 2. Real-world workflow

The current shop workflow is:

1. The shop runs one Whatnot live per calendar day.
2. A buyer can place multiple separate orders during that live.
3. Whatnot's seller Orders view shows, for each order, the buyer username, order ID/number, item cost, and order date/time.
4. Clicking an order opens a right-side order-details panel.
5. The panel has a **Video Receipt** action near the bottom.
6. Opening the receipt takes the browser to the relevant livestream context, starting roughly 30 seconds before the purchase.
7. The system captures two or three useful still frames in which the sold item is visible.
8. A human uses those frames to identify/confirm the physical item. The system does not make the final item-identification decision in the MVP.
9. The backend groups the buyer's separate orders into one fulfillment group for that buyer and local calendar day.
10. When the group contains at least two items, the system flags that a physical bag is required; an employee assigns the actual bag.
11. The 5 lb shipping cutoff can cause one fulfillment group to be split across multiple packages. Each package has its own label and packing slip.
12. The packing slip is the source of truth for that package's weight and item count.
13. Employees reconcile verified items and package assignments against the packing slip before marking the group ready to ship.

Expected high-level flow:

```text
Whatnot sale
  -> read-only order extraction
  -> order and still-frame evidence stored
  -> same buyer + same local day grouped
  -> human confirms each item
  -> physical bag assigned when required
  -> packing-slip packages recorded
  -> counts, labels, and assignments reconciled
  -> QC passes
  -> ready to ship
```

## 3. Settled terminology

Use these terms consistently in code, schema, API responses, tests, and UI copy.

- **Buyer**: the customer, primarily identified by normalized Whatnot username.
- **Order**: one individual Whatnot order row. Never treat all of a buyer's purchases as one order.
- **Order evidence**: still screenshots that show the item associated with one order.
- **Fulfillment group**: all orders for one buyer on one local calendar day.
- **Physical bag**: the shop's internal container used to keep a buyer's items together during fulfillment.
- **Package**: one actual shippable unit with one shipping label and one packing slip.
- **Packing slip**: the authoritative record for a package's weight and item count.
- **QC**: human-assisted checks that must pass before a fulfillment group is ready to ship.

Do not call a fulfillment group a Whatnot order. Do not equate a physical bag with a shipping package.

## 4. Core business assumptions and rules

### Same-day grouping

The shop currently runs one live per day, so the MVP grouping key is:

```text
normalized buyer username + shop-local order date
```

Therefore:

- same buyer + same local date -> same fulfillment group;
- same buyer + different local date -> different fulfillment group;
- different buyers + same date -> different fulfillment groups;
- a later order for the same buyer/date joins the existing open group; and
- there is no `live_sessions` model in the MVP.

Call this **same-day grouping**, not same-livestream grouping. If the shop later runs multiple lives in one day, add a stable session identifier and migrate the grouping key; do not silently change today's rule.

The shop timezone must be explicit configuration (for example, `SHOP_TIMEZONE`). Do not derive `orderDate` from the server's local timezone. The actual production timezone is not yet confirmed, so do not hard-code one. Store instants in UTC and the grouping date as a date-only value derived in the configured shop timezone.

### Order identity and idempotency

- `whatnotOrderId` is unique and is the external idempotency key.
- Re-importing the same order must not create a duplicate order, group membership, evidence record, or package assignment.
- Conflicting data for an existing ID must produce an explicit conflict/review result; do not silently overwrite trusted values.
- Preserve individual orders even when several belong to one buyer/group/package.

### Physical bags

- A fulfillment group with fewer than two items does not require a bag.
- At two or more items, mark the group `BAG_NEEDED` until an employee assigns a bag.
- Bag assignment is human-controlled; do not automatically choose a physical bag.
- A bag label must be unique.
- The same bag must not be assigned to two active fulfillment groups at the same time.
- A later same-day order can increase the group count and cause the group to transition to `BAG_NEEDED`.

For the MVP, an order may default to quantity `1`, but code and reconciliation should use item quantities rather than assuming that order count always equals item count.

### Packages and the 5 lb cutoff

- One fulfillment group has one or more packages.
- One package represents one shipping label/packing-slip unit.
- A group may have multiple packages because shipping is cut off at 5 lb and a new label is created.
- The group remains one buyer/day group even when it has multiple packages.
- Package splits are entered from packing slips in the MVP. Do not invent weights or automatically optimize splits without reliable item weights.
- Store the packing-slip weight and item count exactly as provided.
- A package weight above 5 lb should be surfaced for review; it must not be silently corrected.
- Each assigned order belongs to the same fulfillment group as its package.
- Each order should be assigned to at most one package in the MVP unless a future explicit requirement allows splitting quantities.
- Before `READY_TO_SHIP`, every verified item must be assigned to a package and the total package packing-slip item count must reconcile with the group's verified item quantity.

### QC behavior

Useful statuses include:

```text
Order/evidence: PENDING_EVIDENCE, NEEDS_ITEM_REVIEW, VERIFIED, MISSING_ITEM, ITEM_MISMATCH
Fulfillment: OPEN, BAG_NEEDED, PACKING, COUNT_MISMATCH, PACKAGE_MISMATCH, QC_FAILED, READY_TO_SHIP, SHIPPED
Bag: AVAILABLE, IN_USE, PACKED
Package: DRAFT, READY, LABELLED, SHIPPED
```

Use only the subset needed by the current phase, but do not collapse failures into a generic success boolean.

At minimum, `READY_TO_SHIP` must be impossible unless:

- every order has been human-verified against its evidence;
- no order is missing or mismatched;
- the required bag is assigned;
- all orders/items are assigned to packages exactly once;
- every package has its packing-slip number, authoritative weight, authoritative item count, and shipping-label ID; and
- the packing-slip item totals reconcile with verified quantities.

Shipping itself is outside this application's automation boundary. A human or existing Whatnot workflow performs the actual shipping action.

## 5. OpenClaw worker boundary

OpenClaw is a **read-only browser ingestion worker**—effectively the system's eyes. The backend owns validation and business rules; employees own ambiguous decisions.

OpenClaw may:

- open the seller Orders page;
- read order rows;
- extract username, Whatnot order ID, item cost, and order timestamp;
- click an order to open its details;
- navigate to Video Receipt;
- briefly play or scrub the receipt;
- capture two or three candidate still frames;
- submit extracted data and evidence to the backend; and
- report structured failures such as missing fields, unavailable receipt, or changed page structure.

OpenClaw must not:

- refund or cancel orders;
- mark orders shipped or change Whatnot order status;
- buy, bid, list, or edit products;
- message customers;
- change addresses, labels, or fulfillment details in Whatnot;
- assign physical bags or packages;
- decide that an item is authentic;
- make final item-identification or QC decisions; or
- contain fulfillment rules such as same-day grouping, bag thresholds, or package reconciliation.

Clicking to navigate the read-only order/receipt UI is permitted. Any UI action that mutates Whatnot data is prohibited.

The production extraction sequence should be deterministic:

```text
read row
  -> validate required fields
  -> check/import by whatnotOrderId
  -> open order details
  -> open Video Receipt
  -> capture candidate frames
  -> attach evidence to that exact order
  -> return to the orders list
```

Whatnot resolves the receipt to the correct live when the order is opened; the worker does not infer or persist a live session in the MVP.

## 6. Item-evidence policy

The goal is to capture the item in frame, not to archive the full video receipt.

- Store two or three useful still images per order for the MVP.
- Sample multiple moments because the first frame may show motion, the seller, or an obscured product. Initial fixture behavior can model offsets such as `+5`, `+12`, and `+20` seconds from the receipt start; keep the strategy configurable.
- Store capture time/offset and provenance with each image.
- Store image objects in object storage and only their references/metadata in PostgreSQL.
- Do not download, retain, or process the full video unless a later requirement explicitly authorizes it.
- A human chooses the clearest frame and confirms the item.
- Vision-assisted ranking or suggested identification is a later enhancement and must remain human-confirmed.

## 7. Target technology stack

Use this stack unless the repository already contains a consistent implementation or the user explicitly changes it:

| Layer | Choice |
| --- | --- |
| Language | TypeScript |
| Backend API | Node.js + Express |
| Frontend | Next.js |
| UI | Tailwind CSS |
| Database | PostgreSQL |
| ORM/migrations | Prisma |
| Browser ingestion | OpenClaw |
| Browser/extractor tests | Playwright |
| Unit/API tests | Vitest or Jest, plus Supertest |
| Image storage | Supabase Storage or equivalent object storage |
| Managed database | Supabase or Neon |
| Source control / CI | GitHub + GitHub Actions |
| Frontend hosting | Vercel |
| Backend hosting | Railway or Render |

Prefer one package manager and commit its lockfile. Use the repository's existing choice if one exists.

Follow the repository's container workflow. If none exists when implementation begins, add a minimal Docker/Compose development workflow for the API and PostgreSQL rather than installing database/system tooling directly on the host.

## 8. Target codebase structure

The intended long-term layout is a TypeScript monorepo:

```text
.
├── apps/
│   ├── api/
│   │   ├── prisma/
│   │   │   └── schema.prisma
│   │   └── src/
│   │       ├── controllers/
│   │       ├── db/
│   │       ├── middleware/
│   │       ├── repositories/
│   │       ├── routes/
│   │       ├── schemas/
│   │       ├── services/
│   │       └── server.ts
│   ├── web/
│   └── worker/
├── packages/
│   └── shared/
├── tests/
│   └── fixtures/
│       ├── seller-dashboard/
│       └── evidence/
├── .github/
│   └── workflows/
├── docker-compose.yml
├── package.json
└── AGENTS.md
```

Do not scaffold the entire monorepo before it is needed. Phase 1 can start with only the API, Prisma schema, tests, and a health route. Add `web` and `worker` in their later phases.

Keep layers purposeful:

- routes/controllers handle HTTP;
- schemas validate external input;
- services enforce transactions and business rules;
- repositories isolate persistence where that improves testability;
- the worker emits validated ingestion payloads but contains no fulfillment decisions;
- shared types are generated from or kept aligned with the API contract, not copied ad hoc.

## 9. Target data model

The exact Prisma syntax may evolve, but preserve these entities and relationships.

### `Buyer`

```text
id
username              unique, normalized for matching
displayUsername       optional original display form
createdAt
updatedAt
```

One buyer has many orders and many fulfillment groups over time.

### `Order`

```text
id
whatnotOrderId        unique external idempotency key
buyerId
fulfillmentGroupId
itemCost              Decimal; never floating point
quantity              positive integer, default 1
orderedAt             UTC timestamp
orderDate             date-only grouping value in shop timezone
confirmedItemName     nullable; human-entered/confirmed
evidenceStatus
qcStatus
createdAt
updatedAt
```

Each Whatnot purchase remains a separate order. In Phase 1, `fulfillmentGroupId` can be a required direct foreign key because an order belongs to exactly one buyer/day group.

### `FulfillmentGroup`

```text
id
buyerId
orderDate
bagId                 nullable
status
createdAt
updatedAt
unique(buyerId, orderDate)
```

This is everything one buyer bought that day. It has many orders and one or more packages. `bagId` is optional until the bag rule requires assignment.

### `OrderEvidence`

```text
id
orderId
imageUrl / objectKey
capturedAt
frameOffsetSeconds
isSelected            default false
createdAt
```

Do not add a separate full-video table for the MVP.

### `Bag`

```text
id
label                 unique
status
createdAt
updatedAt
```

Enforce active assignment conflicts in a transaction. If bag reuse/history becomes important, add a dedicated assignment-history model instead of weakening the invariant.

### `Package`

```text
id
fulfillmentGroupId
packingSlipNumber     unique when provided
packingSlipItemCount  non-negative integer
weightLbs             positive Decimal from packing slip
shippingLabelId       unique when provided
status
createdAt
updatedAt
```

### `PackageOrder`

```text
packageId
orderId               unique in MVP so one order is assigned once
createdAt
unique(packageId, orderId)
```

The service must reject cross-group assignments.

### Data integrity notes

- Use database constraints for uniqueness and basic valid ranges, plus service validation for cross-record invariants.
- Use transactions for find-or-create buyer/group plus order creation, bag assignment, package assignment, and QC status transitions.
- Handle concurrent duplicate imports safely; a pre-check alone is insufficient.
- Normalize usernames consistently while retaining the original display value if useful.
- Never use binary floating point for money or authoritative package weight.
- Avoid hard deletion of operational records. Prefer status/history where auditability matters.

## 10. API surface

### Phase 1 required endpoints

```http
GET  /health
POST /orders
GET  /orders
GET  /fulfillment-groups
GET  /fulfillment-groups/:id
```

Example manual/fake order input:

```json
{
  "whatnotOrderId": "W1001",
  "username": "alice123",
  "itemCost": "45.00",
  "quantity": 1,
  "orderedAt": "2026-08-20T20:41:00-07:00"
}
```

`POST /orders` must atomically:

1. validate the payload;
2. find or create the normalized buyer;
3. derive `orderDate` in `SHOP_TIMEZONE`;
4. find or create the unique buyer/date fulfillment group;
5. create the order in that group; and
6. return whether resources were created, reused, or conflicted.

### Phase 2 fulfillment endpoints

```http
PATCH /fulfillment-groups/:id/bag
POST  /fulfillment-groups/:id/packages
POST  /packages/:id/orders
GET   /packages/:id
```

Package creation accepts packing-slip data, including slip number, authoritative item count, authoritative weight, and label ID. Do not accept a package assignment containing an order from another group.

### Later evidence/QC endpoints

```http
POST  /orders/:id/evidence
PATCH /orders/:id/verification
PATCH /fulfillment-groups/:id/status
```

Exact route naming can follow existing repository conventions. Keep actions idempotent where ingestion retries are expected, return structured validation errors, and never let a client bypass server-side QC transition checks.

## 11. Backend-first Phase 1

Phase 1 exists to prove the data model and same-day grouping rule with fake/manual data. It does **not** include the dashboard, OpenClaw, real Whatnot login, or evidence capture.

Build in this order:

1. Create the containerized TypeScript/Express API and PostgreSQL/Prisma setup.
2. Add `GET /health`.
3. Add only the initial `Buyer`, `Order`, and `FulfillmentGroup` models.
4. Add migrations and test database setup.
5. Implement request validation and `POST /orders` as one transaction.
6. Implement `GET /orders` and `GET /fulfillment-groups/:id`; add the list endpoint when useful.
7. Prove same-buyer/same-day reuse and next-day separation.
8. Only then add bags, packages, and packing-slip reconciliation.

Phase 1 acceptance example:

```text
POST W1001 for @alice on Aug 20 -> creates buyer and group A
POST W1002 for @alice on Aug 20 -> reuses group A
POST W1003 for @alice on Aug 21 -> creates group B
POST W1001 again                 -> no duplicate; idempotent/conflict response
```

The first meaningful milestone is: two fake Whatnot orders for the same username and shop-local date are visible in the same fulfillment group through the API.

## 12. Phased implementation guidance

### Phase 1 — Backend foundation

- Express/TypeScript service and health check.
- PostgreSQL/Prisma migrations.
- Buyer, order, and same-day fulfillment-group creation.
- Fake/manual inputs only.
- Unit and API integration tests.

Exit condition: the grouping and idempotency rules are demonstrably correct.

### Phase 2 — Physical fulfillment model

- Add quantities, bags, packages, packing-slip fields, and package-order assignments.
- Flag `BAG_NEEDED` at two or more items.
- Support multiple packages/labels per group.
- Reconcile packing-slip counts and weights.
- Add explicit QC failure states and guarded transitions.

Exit condition: a fake buyer/day can be manually taken from several orders through bag assignment, two packing-slip packages, and a correct QC result.

### Phase 3 — Internal dashboard

- Build the Next.js/Tailwind UI on top of the API.
- Prioritize fulfillment-group detail over analytics.
- Show buyer/date, individual orders, evidence placeholders, verification state, bag, packages, slip counts/weights, labels, mismatches, and readiness.
- Add human item confirmation and clear exception queues.

Exit condition: an employee can complete the fake workflow without using raw API calls.

### Phase 4 — Evidence ingestion worker

- Build the read-only OpenClaw workflow.
- Start against local sanitized HTML fixtures, then perform a controlled manual production validation.
- Capture two or three still frames and attach them to the correct order.
- Make retries idempotent and page-change failures observable.
- Keep worker activation/deployment separate from the API deployment.

Exit condition: the worker reliably imports a controlled order and its still evidence without any mutating Whatnot action.

### Phase 5 — CI/CD and deployment hardening

- CI should already exist earlier; this phase completes deployment automation, protected environments, smoke checks, observability, rollback documentation, and migration safety.
- Automatically deploy to staging after main passes.
- Begin production as continuous delivery with a human approval gate.
- Consider full continuous deployment only after the workflow is stable and reversible.

### Later enhancements

- Vision ranking of the clearest evidence frame.
- AI-suggested item identification with mandatory human confirmation.
- Stable live/session IDs if the shop begins running multiple lives per day.
- QR codes for physical bags.
- Inventory and operational analytics.
- Suggested package splitting only after reliable item weights exist.

Do not pull later-phase features into an earlier phase unless they are needed to prove that phase's acceptance criteria.

## 13. Testing strategy

Use deterministic fake or sanitized fixtures. Never make live Whatnot access a requirement for local tests or CI.

### Backend tests

At minimum cover:

- first buyer/order creates one group;
- same buyer + same local day reuses the group;
- same buyer + next local day creates a group;
- different buyer + same day creates a group;
- timezone-boundary grouping is correct;
- duplicate Whatnot order ID is idempotent or produces a defined conflict;
- concurrent duplicate submissions create one order;
- invalid username, timestamp, cost, or quantity is rejected;
- two-item group becomes `BAG_NEEDED`;
- a bag cannot be assigned to two active groups;
- one group can have multiple packages;
- cross-group package assignment is rejected;
- duplicate package assignment is rejected;
- authoritative packing-slip count/weight is stored without calculation;
- packing-slip count mismatch fails QC;
- missing evidence, item mismatch, missing label, or unassigned item prevents `READY_TO_SHIP`; and
- a complete reconciled group may become `READY_TO_SHIP`.

Use an isolated PostgreSQL test database and apply real migrations. Do not substitute an in-memory database if it hides PostgreSQL constraints or transaction behavior.

### Extractor/browser fixtures

Create local fake equivalents of the seller UI, for example:

```text
tests/fixtures/seller-dashboard/
├── orders-page.html
├── order-details.html
├── video-receipt.html
├── order-missing-username.html
├── order-no-receipt.html
├── order-cancelled.html
└── order-duplicate.html
```

Generate fixture screenshots from fake HTML/product assets where practical. Preserve only the structure needed by the extractor; use fake usernames, fake order IDs, fake prices, and non-customer product imagery.

Extractor tests should prove that it:

- reads required order fields;
- opens the details panel and Video Receipt flow;
- captures multiple candidate frames;
- attaches evidence to the correct order;
- safely reports missing fields or unavailable receipts;
- ignores/reconciles duplicates; and
- fails closed when the fixture structure changes unexpectedly.

Do not commit real dashboard screenshots merely blurred or partially redacted. Do not put customer data, authenticated HTML, session storage, cookies, or credentials in fixtures.

## 14. CI/CD plan

Use GitHub Actions. Deterministic checks are the hard gate; an AI review step may supplement them later but must not replace them.

### Pull requests and pushes

Run, using the committed lockfile and the project's container workflow:

1. dependency install;
2. formatting/lint checks;
3. TypeScript typecheck;
4. unit tests;
5. API integration tests against ephemeral PostgreSQL with migrations applied;
6. Playwright extractor tests against sanitized local fixtures, once the worker exists;
7. API and frontend production builds, for apps that exist; and
8. migration/schema validation.

Require these checks before merging to `main`. Cache only safe dependency/build artifacts; never cache credentials, browser profiles, or customer data.

### Deployment

After a merge to `main` and a fully green CI run:

- deploy the frontend to Vercel and backend to Railway/Render (or the selected equivalents);
- run database migrations as an explicit, observable deployment step;
- run smoke tests such as `/health` and a read-only application check;
- deploy to staging automatically first;
- require human approval for production initially; and
- keep the OpenClaw worker disabled unless it is separately and explicitly enabled for that environment.

Use environment-scoped secrets. Never expose production database credentials or Whatnot browser credentials to pull-request jobs, fixture tests, or untrusted branches. Prefer backwards-compatible migrations and document rollback/recovery before automating production migrations.

### CI must never

- log in to real Whatnot;
- open or mutate real customer orders;
- capture real customer evidence;
- contact customers;
- trigger shipping or label changes; or
- depend on production services to pass.

## 15. Security, privacy, and operational constraints

- Whatnot is treated as a closed third-party UI with no dependable public API/webhook for this project.
- Browser automation is inherently fragile; use structured snapshots/accessible elements where possible, explicit waits, validation, retries with limits, and observable failure states.
- Fail closed. Missing or ambiguous data goes to review and must not be guessed.
- Keep browser credentials and sessions outside source control and logs.
- Never log screenshot contents, cookies, authorization headers, tokens, or unnecessary customer data.
- Store the minimum customer data required for fulfillment. The username is the main buyer identity in the MVP.
- Use least-privilege storage/database credentials and separate development, test, staging, and production data.
- Use fake/sanitized fixtures in Git and CI.
- Do not perform destructive remote API/UI actions. Any future write integration requires a separately approved design and dry-run strategy.
- Do not make the UI imply authenticity verification; the system verifies fulfillment consistency, not luxury-goods authenticity.

## 16. Non-goals for the MVP

Do not build or imply:

- a Whatnot clone;
- automated refunds, cancellation, customer messaging, shipping, or address changes;
- full video-receipt archival;
- autonomous luxury-item identification or authentication;
- automatic physical-bag selection;
- automatic package optimization from guessed item weights;
- inventory forecasting, sales analytics, or marketplace features;
- multiple-livestream-per-day grouping before the real workflow requires it;
- production browser access from CI; or
- microservices, Kubernetes, Terraform, or other infrastructure complexity without a demonstrated need.

## 17. Working agreement for coding agents

Before implementing a change:

1. identify the current phase and its acceptance criterion;
2. inspect existing code, migrations, tests, container workflow, and repository-local instructions;
3. state any assumption that is not settled here, especially shop timezone, hosting choice, retention, or exact Whatnot UI structure;
4. make the smallest change that completes the current behavior; and
5. preserve read-only automation and human QC boundaries.

For every code change:

- add or update tests for affected business rules;
- run formatting/lint, typecheck, tests, and builds that apply;
- apply and validate migrations in an isolated environment;
- update API/schema documentation when contracts change;
- avoid unrelated refactors;
- never commit secrets or real customer fixtures; and
- update `.agent/CONTINUITY.md` when plans, decisions, discoveries, progress, or outcomes materially change.

When a requirement conflicts with this file, stop and surface the conflict unless the user's newer explicit instruction clearly supersedes it. Record superseded decisions rather than silently erasing them.
