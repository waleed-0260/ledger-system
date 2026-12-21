# Stocks, Stock-In, Traders, Vehicle Bill Products, and Bill Items — Current Flow

This document describes how the **current code** implements these concepts in this repository.

## Scope / stack

- Backend: Node.js + Express API (`backend/index.js`, `backend/src/routes/index.js`)
- DB: PostgreSQL with SQL migrations (`backend/db/migrations/*.sql`), accessed via Prisma raw SQL (`$queryRawUnsafe` / `$executeRawUnsafe`) in services/repos (`backend/src/services/*`, `backend/src/repositories/*`)
- Frontend: Next.js App Router + React + TS (`frontend/app/*`, `frontend/components/*`, `frontend/lib/api/*`)
- Validation: Zod (`backend/src/schemas/*.js`)

## Core concepts (as implemented)

- **Trader** (`traders`): supplier/party for a bill/receiving. Master data managed via `/api/traders`.
- **Product** (`products`): stock item master (name, code, default unit, active flag, low-stock threshold). Stock quantities are tracked through ledger/batches, not a mutable "stock on hand" column.
- **Stock in / Receiving** (`stock_receivings` + `stock_batches` + `stock_ledger_entries`): goods received (manual receiving API) or auto-created during vehicle-bill confirmation.
- **Vehicle** (`vehicles`): vehicle record (number/marka/arrival/trader/status). Used by vehicle-bill flow and stock receiving linkage.
- **Vehicle incoming items** (`vehicle_incoming_items`): incoming load lines attached to a vehicle bill (expected/received load). These are **not** the same as sale items.
- **Bill** (`bills`): invoice/transaction header (draft/confirmed/cancelled/void). Can be a regular trader bill or a vehicle bill (`vehicle_id` set).
- **Bill items** (`bill_items`): sale lines ("items in bill"). May be linked to a stock `product_id`; on vehicle bills each item also carries `payment_type` (`cash|credit`) and optional `purchaser_id` for credit sales.
- **Purchaser** (`purchasers`): buyer/customer ledger account. Credit sale bill items (vehicle bills) post purchaser ledger debit entries.
- **Stock ledger** (`stock_ledger_entries`): append-only movement log (`receive`, `sale`, `opening`, adjustments, reversals). Running balances are recalculated per product after inserts.

## Data model (key tables/migrations)

### Traders / bills / bill items
- `001_trader_billing_core.sql`: creates `traders`, `bills`, `bill_items`, `bill_deductions`, `audit_log` (append-only trigger for audit log).
- `008_trader_marka.sql`: trader `marka` support (used by trader search/create/update).
- `011_stock_ledger.sql`: adds `bill_items.product_id` (links bill sale line to stock product).

### Stock / receiving ("stock in")
- `011_stock_ledger.sql`: creates `units`, `products`, `vehicles` (base), `stock_receivings`, `stock_batches`, `stock_ledger_entries`, `stock_adjustments`, `stock_settings` (`allow_negative_stock` singleton), unit conversions table, stock sequences.
  - `stock_ledger_entries` is append-only via `stock_ledger_append_only()` trigger (updates allowed only when `app.allow_stock_recalculate=true`).
  - `entry_type` includes `opening`, `receive`, `sale`, `return_to_supplier`, `buyer_return`, `adjustment`.
- `014_vehicle_bill_support.sql`: evolves `vehicles` for vehicle-bill flow (adds `trader_id`, `vehicle_number`, `marka`, `arrival_date`, `status`, sync trigger with `registration_no`) and reinforces `stock_batches.vehicle_id` FK/index.

### Vehicle bill / purchasers / sale linkage
- `014_vehicle_bill_support.sql`:
  - creates `vehicle_incoming_items` (vehicle load lines)
  - extends `bills` with `purchaser_id`, `vehicle_id`, sales summary fields and Laaga fields
  - extends `bill_items` with `purchaser_id`, `payment_type` enum (`cash|credit`) and constraints/indexes
- `016_vehicle_bill_incoming_bill_id.sql`: adds `vehicle_incoming_items.bill_id`.
- `020_allow_multiple_bills_per_vehicle.sql`: removes `uq_bills_active_vehicle` so one vehicle can have multiple bills/loads.
- `010_purchaser_ledger.sql` + `015_purchaser_bill_idempotency.sql` + `018_purchaser_master.sql`: purchaser master + append-only purchaser ledger, bill posting idempotency/indexing, purchaser fields (`buyer_number`, `default_payment_type`, etc.).

## Main modules / files

### Traders
- Routes: `backend/src/routes/traders.routes.js` (`GET/POST /api/traders`, `GET/PATCH /api/traders/:id`)
- Controller: `backend/src/controllers/traders.controller.js`
- Service: `backend/src/services/traders.service.js`
  - `create()` normalizes phone, blocks duplicate active phone unless `allow_duplicate_phone`, writes audit.
  - `list()` supports search by name/marka/phone/code; `update()` rechecks duplicates.
- Repo: `backend/src/repositories/traders.repo.js`
- Schema: `backend/src/schemas/traders.js`

### Stock / Stock In
- Routes: `backend/src/routes/stock.routes.js`
  - `GET /api/stock/units`, `GET/PATCH /api/stock/settings`
  - `GET/POST /api/stock/products`, `GET /api/stock/products/:id/ledger`
  - `POST /api/stock/receivings` (manual stock in)
  - `POST /api/stock/adjustments`
- Controller: `backend/src/controllers/stock.controller.js`
- Service: `backend/src/services/stock.service.js` (core logic)
  - `createProduct()`; optional opening stock inserts `opening` ledger entry
  - `createReceiving()` (manual stock in)
  - `createAdjustment()` (increase/decrease, FIFO consumption on decrease)
  - `validateBillProduct()` (bill item product/unit validation)
  - `receiveVehicleBillItems()` (auto stock in on vehicle bill confirm)
  - `applyBillSale()` (stock deduction on confirm)
  - `reverseBillSale()` (stock reversal on void)
- Repo: `backend/src/repositories/stock.repo.js` (products, batches FIFO `FOR UPDATE`, ledger inserts/balance queries, receivings/adjustments)
- FIFO helper: `backend/src/services/stockRules.js` (`allocateFromBatches`)
- Schemas: `backend/src/schemas/stock.js`
- Frontend: `frontend/lib/api/stock.ts`, `frontend/components/stock-receiving-view.tsx`, `frontend/components/stock-ledger-view.tsx`, `frontend/components/stock-product-ledger-view.tsx`, `frontend/app/ledgers/stock/page.tsx`

### Bills / items in bill / vehicle bill products
- Routes: `backend/src/routes/bills.routes.js`
  - CRUD/lifecycle: create/get/list/update/cancel/confirm/void/print/history/posting-preview
  - Items: `POST /api/bills/:id/items`, `PATCH /api/bills/:id/items/:itemId`, `DELETE /api/bills/:id/items/:itemId`
  - Deductions: add/update/delete
  - `GET /api/bills/:id/purchaser-summary`
- Controller: `backend/src/controllers/bills.controller.js`
- Service: `backend/src/services/bills.service.js`
  - `create()` (draft bill; optional vehicle + incoming items)
  - `addItem()/updateItem()/deleteItem()` (draft-only)
  - `confirm()` / `voidBill()` (posting + stock/purchaser side effects)
  - `validateItemPurchaser()`, `validateVehicleBillConfirm()`, `purchaserSummary()`
- Repo: `backend/src/repositories/bills.repo.js` (bill/item/deduction queries, vehicle/incoming-item queries, oversell warnings, purchaser summary)
- Recalculation: `backend/src/services/recalculate.js` (`recalculateBill()` computes item/bill totals, Laaga, cash/credit split, nags sold, deductions)
- Schemas: `backend/src/schemas/bills.js`
- Frontend: `frontend/lib/api/bills.ts`, `frontend/app/bills/new/page.tsx`, `frontend/app/bills/[id]/page.tsx`, `frontend/components/new-transaction-wizard.tsx`, `frontend/components/vehicle-bill-sales-section.tsx`

### Purchasers (credit buyer accounts)
- Routes: `backend/src/routes/purchasers.routes.js` mounted as `/api/ledgers/purchasers` and `/api/purchasers` (`backend/src/routes/index.js`)
- Service: `backend/src/services/purchaserLedger.service.js`
  - `postBill()` on bill confirm (vehicle bills: per credit purchaser from bill items; non-vehicle: single bill purchaser)
  - `reverseBill()` on void
  - also handles purchaser master/statement/receipt/adjustment flows
- Frontend: `frontend/lib/api/purchasers.ts` (and purchaser views/pages under `frontend/app/purchasers*`, `frontend/app/ledgers/purchasers*`)

## End-to-end flows

## 1) Trader setup

1. UI/API creates trader (`POST /api/traders`).
2. `traders.service.create()` normalizes fields (phone/name) and checks active duplicate phone (`repo.findActiveByPhone`) unless override is requested.
3. Inserts trader and writes audit log (`entityType='trader'`).

**Effect:** trader becomes selectable for stock receivings and bills.

## 2) Product setup (stock master)

1. API creates product (`POST /api/stock/products`, `stock.service.createProduct()`).
2. Validates default unit exists; inserts `products` row.
3. If `current_stock > 0`, inserts an `opening` stock ledger entry (`entry_type='opening'`, `source_type='opening_stock'`) and recalculates product balances.
4. Writes audit log.

**Effect:** product can be used in manual receivings and bill items (stock-linked lines).

## 3) Manual stock in (receiving from trader)

**Entry point:** `POST /api/stock/receivings` (`stock.routes.js` -> `stock.controller.createReceiving` -> `stock.service.createReceiving`)

1. Validate payload (`receivingSchema`): trader + one or more lines (`product_id`, `unit_id`, positive qty).
2. Transaction starts.
3. Trader must exist and be active.
4. Lock product rows (`FOR UPDATE`) and validate each line:
   - product active
   - unit matches product default unit (`ensureProductUnit`; cross-unit conversions are not enabled)
5. If `vehicle_no` provided, find/create `vehicles` record and use `vehicle_id`.
6. Generate receiving number (`GR-...` via `stock_receiving_no_seq`) and insert `stock_receivings`.
7. For each line:
   - insert `stock_batches` row with `qty_received = qty_remaining = quantity`
   - insert `stock_ledger_entries` row (`entry_type='receive'`, `stock_in=qty`, `source_type='receiving'`, links to trader/vehicle/receiving/batch/product)
   - `insertEntry()` recalculates per-product ledger running balances (uses `set_config('app.allow_stock_recalculate', 'true', true)` for balance update path)
8. Write audit (`stock_receiving` create) with receiving + batches.

**Effect:** inventory increases (receive entries) and FIFO batches are available for later sales/adjustments.

## 4) Create a bill (draft) and attach vehicle incoming items

**Entry point:** `POST /api/bills` (`bills.service.create()`)

1. Validate payload (`createBillSchema`): requires `trader_id`; optional purchaser, direction, dates, notes, Inayat/Laaga fields, and optional `vehicle` payload.
2. Verify trader exists and is active (and purchaser if provided).
3. If vehicle payload is present:
   - lock/find vehicle by normalized vehicle number; create if missing
   - reuse an existing vehicle for another bill/load with its own incoming stock
   - insert bill with `vehicle_id`
   - for each `vehicle.incoming_items[]`:
     - validate product/unit via `stock.service.validateBillProduct()`
     - insert `vehicle_incoming_items` row (linked to bill + vehicle; product may be null/linked depending on payload)
     - audit `vehicle_incoming_item` create
4. If not a vehicle bill, insert bill header only.
5. Recalculate bill totals (`recalculateBill`) and audit bill creation.
6. Return bill + `vehicle_incoming_items` + warnings.

**Important distinction:**
- `vehicle_incoming_items` = incoming/load lines for the vehicle/bill (stock source context).
- `bill_items` = actual sale lines added to the bill.

## 5) Add/update/delete "items in bill" (sale lines)

**Entry points:** `POST/PATCH/DELETE /api/bills/:id/items...` (`bills.service.addItem/updateItem/deleteItem`)

### Common rules
- Bill must be in **draft** (`lockDraft()`).
- Item product/unit (if provided) is validated by `stock.service.validateBillProduct()`:
  - product must exist and be active
  - provided unit must match product default unit (no unit conversion support in service)
- After each mutation, bill totals are recalculated (`writeResult()` -> `recalculateBill()`).

### Vehicle-bill-specific purchaser/payment rules (`validateItemPurchaser()`)
- For **non-vehicle bills**: item `payment_type` / `purchaser_id` are rejected.
- For **vehicle bills**:
  - `payment_type` is required (`cash` or `credit`)
  - `cash` => `purchaser_id` must be null
  - `credit` => `purchaser_id` is required and purchaser must exist + be active

### What gets stored in `bill_items`
- item name, quantity, unit, rate
- optional `product_id` (stock-linked "vehicle bill product"/sale item)
- optional purchaser/payment fields (vehicle bills)
- computed sales/inayat display fields are updated by recalculation

## 6) Recalculation (totals, Laaga, cash/credit split)

`backend/src/services/recalculate.js#recalculateBill()` runs inside bill mutations/confirm and:
- recomputes per-item sales values (actual/inayat/displayed) via `inayatCalculator.computeItem()`
- updates each `bill_items` computed sales columns
- computes bill totals (`actual_sales_total`, `inayat_sale_total`, `displayed_sales_total`, `gross_amount`)
- computes Laaga amount via `laagaCalculator` (stored on bill) but **does not include Laaga in financial totals**
- computes `cash_sales_total`, `credit_sales_total`, `nags_sold_total` from `bill_items`
  - credit if `payment_type='credit'`, else cash bucket
  - `nags_sold_total` counts quantity only for units `nag`/`nags`
- recomputes deduction amounts and updates bill `total_deductions` / `net_amount`

## 7) Confirm bill (stock in + stock out + postings)

**Entry point:** `POST /api/bills/:id/confirm` (`bills.service.confirm()`)

### Pre-checks
- Bill must exist and be draft.
- Recalculate totals, load items/deductions.
- Must have >= 1 item, gross > 0, net >= 0.
- Trader must be active.
- Deduction types must be active and direction-compatible.
- Vehicle bill validation (`validateVehicleBillConfirm()`):
  - vehicle bills must be `payable_to_trader`
  - each item must be valid cash/credit+purchaser assignment
  - purchaser (for credit lines) must be active
  - oversell check uses `repo.listVehicleWarnings()` (sold nags vs incoming nags by product); **confirmation is blocked** if sold exceeds incoming

### Stock side effects (order matters)
1. **Auto stock-in for vehicle bills** (if `bill.vehicle_id` exists):
   - `stock.service.receiveVehicleBillItems(tx, { bill, actorId })`
   - reads vehicle incoming items (`product_id IS NOT NULL`) for that bill
   - creates a `stock_receivings` row (`GR-...`) linked to trader/vehicle
   - creates `stock_batches` and `receive` ledger entries (`source_type='vehicle_bill_receive'`, bill-linked)
2. **Stock deduction for sold items**:
   - `stock.service.applyBillSale(tx, { bill, items, actorId, receivingId })`
   - filters items with `product_id`
   - locks products, validates active + unit match
   - for vehicle bills, consumption is restricted to batches from the receiving created in step 1
   - allocates FIFO batches (`stockRules.allocateFromBatches`) and decrements `stock_batches.qty_remaining`
   - inserts `sale` ledger entries (`stock_out`) linked to bill/bill_item/batch
   - recalculates product running balances after inserts

### Non-stock/accounting side effects
- Marks bill confirmed and vehicle status `billed`.
- Posts accounting/journal/expense/laaga entries.
- Posts purchaser ledger entries via `purchaserLedger.postBill()`:
  - vehicle bill: groups **credit** items by purchaser and posts sale debit entries per purchaser
  - non-vehicle bill with `bill.purchaser_id`: posts one sale debit entry
- Writes audit and returns composite confirmation result (bill, journal/due, expense entries, purchaser entries, stock receiving/entries).

## 8) Void confirmed bill (reversals)

**Entry point:** `POST /api/bills/:id/void` (`bills.service.voidBill()`)

1. Lock bill; only confirmed bills can be voided.
2. Block if due has any payments (`Reverse payments first`).
3. Reverse side effects:
   - accounting posting reversal
   - expense reversal
   - purchaser ledger reversal (`purchaserLedger.reverseBill()`)
   - stock sale reversal (`stock.service.reverseBillSale()`)
     - finds non-reversed sale entries for bill
     - restores batch `qty_remaining` for batch-linked sales
     - inserts reversal ledger entries (`entry_type='buyer_return'`, `returned=stock_out`, `is_reversal=true`, `reverses_entry_id=...`)
4. Mark bill voided, vehicle status `void`, void due (if present), audit.

## 9) Purchaser summary for a vehicle bill ("who bought what")

**Entry point:** `GET /api/bills/:id/purchaser-summary` (`bills.service.purchaserSummary()` -> `repo.purchaserSummary()`)

- Groups `bill_items` by `payment_type` and purchaser.
- Returns `nags` (sum of quantity only where unit is nag/nags), `displayed_amount`, purchaser identity/payment type.
- Frontend vehicle bill UI uses this (see `frontend/components/vehicle-bill-sales-section.tsx` / API `frontend/lib/api/bills.ts`).

## Practical tracing map (UI -> API -> service)

- **Trader create/list**: `frontend/components/traders-view.tsx` / `frontend/lib/api/traders.ts` -> `/api/traders` -> `traders.controller/service/repo`
- **Manual stock in**: `frontend/components/stock-receiving-view.tsx` (`createStockReceiving`) -> `POST /api/stock/receivings` -> `stock.service.createReceiving()`
- **Bill create (vehicle + incoming items)**: `frontend/app/bills/new/page.tsx` + `frontend/components/new-transaction-wizard.tsx` (`createBill`) -> `POST /api/bills` -> `bills.service.create()`
- **Add/edit/delete sale items**: `frontend/components/vehicle-bill-sales-section.tsx` -> `/api/bills/:id/items` -> `bills.service.addItem/updateItem/deleteItem()`
- **Confirm bill**: bill detail UI (`frontend/app/bills/[id]/page.tsx` / related components) -> `POST /api/bills/:id/confirm` -> `bills.service.confirm()` -> stock + purchaser + accounting services
- **Void bill**: `POST /api/bills/:id/void` -> `bills.service.voidBill()` -> reversal paths

## Notable implementation details / constraints

- Stock unit consistency is strict: `stock.service.ensureProductUnit()` / `validateBillProduct()` require the product's default unit (comments/state indicate unit conversions are not enabled).
- Stock ledger is append-only; balance recalculation is a controlled update path (`app.allow_stock_recalculate` session flag).
- FIFO stock deduction uses locked product rows and batch rows (`stock.repo.listAvailableBatches(... FOR UPDATE)`), with optional `receivingId` scoping for vehicle-bill sales.
- Vehicle bill confirmation blocks overselling by comparing sold nags vs incoming nags per product (`bills.repo.listVehicleWarnings()`).
- "Vehicle incoming items" and "bill items" are different entities and serve different roles (load vs sold lines).
- Purchaser posting for vehicle bills is based on **credit bill items** (`payment_type='credit'`), grouped per purchaser.
