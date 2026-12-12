# Ledger Boxes Audit

Date: 2026-12-11  
Scope: central accounting engine + 4 post-confirm outcomes (Trader Ledger, General Account Book, Credit/Payable Record, Transaction History)  
Mode: read-only code audit + static verification. No code changes. No production data touched. No DB/Neon-branch execution available in this workspace (no DB credentials / no running DB observed), so SQL scenarios R1-R13 are **not verified by execution**.

## 1. Verdict table

| Box | Status | Confidence | One-line reason |
|---|---|---|---|
| Central engine | ⚠️ Works but flawed | Medium | Posting is atomic/balanced/idempotent in code, but net<0 is not DB-constrained and confirm writes bill status before posting (rolled back on failure, still ordering smell). |
| A. Trader Ledger | ⚠️ Works but flawed | Medium | Derived from journal view with SQL running balance; deterministic ordering present, but no `EXPLAIN`/perf proof and no stored-balance drift risk only because it is a view. |
| B. General Account Book | ⚠️ Works but flawed | Medium | Journal lines exposed per account with trial balance; account-type normal-side messaging is sign-based only, not type-aware. |
| C. Credit / Payable Record | ⚠️ Works but flawed | Medium | One due per bill created in confirm tx with generated outstanding, but no DB constraint preventing negative-net bill state and no due-date/status workflow beyond derived overdue. |
| D. Transaction History | ⚠️ Works but flawed | Medium | Append-only audit_log with DB trigger and API/UI exists; captures key actions but actor is always null and history rows are not cryptographically tamper-evident beyond DB trigger. |

## 2. Phase 1: Locate

| Box | Present? (Yes / Partial / No) | DB objects (tables, views, functions, triggers) | Backend files and functions | API routes | Frontend pages and components |
|---|---|---|---|---|---|
| Central engine (the caller) | Yes | `journal_entries`, `journal_lines`, `bill_dues`, trigger `trg_entry_balanced` (`check_entry_balanced`), `trg_je_immutable`/`trg_jl_immutable` (`block_mutation`), `bills` freeze triggers; unique `(source_type,source_id,kind)` on `journal_entries` | `backend/src/services/bills.service.js` (`confirm`, `voidBill`, `recalculate`, `postingPreview`); `backend/src/accounting/engine.js` (`postBillConfirmation`, `reverseBillPosting`, `loadEntryWithLines`); `backend/src/accounting/postingRules.js` (`buildBillPostingLines`); `backend/src/services/recalculate.js` (`recalculateBill`); `backend/src/repositories/bills.repo.js` (`findForUpdate`, `setConfirmed`, `setVoided`, `insert*`) | `POST /api/bills/:id/confirm`, `POST /api/bills/:id/void`, `GET /api/bills/:id/posting-preview`, `POST /api/bills/:id/recalculate` (`backend/src/routes/bills.routes.js`) | `frontend/app/bills/[id]/page.tsx`, `frontend/components/bill-detail-view.tsx` (confirm/void/preview/journal) |
| A. Trader Ledger | Yes | VIEW `v_trader_ledger` (`002_deductions_net_engine.sql`), indexes `idx_jl_trader`, `idx_journal_entries_date` | `backend/src/services/accounting.service.js` (`traderLedger`, `balanceMessage`); `backend/src/repositories/accounting.repo.js` (`traderLedgerPage`, `traderOpeningBalance`, `traderClosingBalance`); `backend/src/controllers/accounting.controller.js` | `GET /api/traders/:id/ledger` (`backend/src/routes/accounting.routes.js`) | `frontend/app/accounting/trader-ledger/page.tsx`, `frontend/app/traders/[id]/ledger/page.tsx`, `frontend/components/trader-ledger-view.tsx`, `frontend/components/trader-ledger-book-view.tsx`, `frontend/lib/api/accounting.ts` |
| B. General Account Book | Yes | VIEW `v_general_ledger`, `accounts` table, indexes `idx_jl_account`, `idx_journal_entries_date` | `backend/src/services/accounting.service.js` (`accountLedger`, `trialBalance`); `backend/src/repositories/accounting.repo.js` (`generalLedgerPage`, `accountOpeningBalance`, `accountClosingBalance`, `trialBalanceRows`) | `GET /api/ledger/accounts/:accountId`, `GET /api/reports/trial-balance`, `GET /api/journal-entries/:entryId` (`backend/src/routes/accounting.routes.js`) | `frontend/app/accounting/general-ledger/page.tsx`, `frontend/app/accounting/trial-balance/page.tsx`, `frontend/components/general-ledger-view.tsx`, `frontend/components/trial-balance-view.tsx`, `frontend/components/journal-entry-modal.tsx` |
| C. Credit / Payable Record | Yes | TABLE `bill_dues` (unique `bill_id`, generated `outstanding_amount`, checks), VIEW `v_bill_dues`, indexes `idx_bill_dues_status`, `idx_bill_dues_due_date`, `idx_bill_dues_trader` | `backend/src/services/dues.service.js` (`listDues`, `duesSummary`); `backend/src/repositories/dues.repo.js` (`list`, `summary`); due creation in `backend/src/accounting/engine.js` (`postBillConfirmation`); void in `bills.service.js`/`bills.repo.js` (`voidDue`) | `GET /api/dues`, `GET /api/dues/summary` (`backend/src/routes/dues.routes.js`) | `frontend/app/accounting/dues/page.tsx`, `frontend/components/dues-view.tsx`, `frontend/lib/api/dues.ts` |
| D. Transaction History | Yes | TABLE `audit_log`, trigger `trg_audit_log_append_only` (`audit_log_block_mutation`), indexes `idx_audit_entity`, `idx_audit_created`, `idx_audit_action` | `backend/src/lib/audit.js` (`writeAudit`); writes in `bills.service.js` (create/update/cancel/item/deduction/recalc/confirm/void) and `accounting/engine.js` (post/reverse); `backend/src/services/history.service.js`; `backend/src/repositories/history.repo.js`; `backend/src/repositories/bills.repo.js` (`listHistory`) | `GET /api/history`, `GET /api/bills/:id/history` (`backend/src/routes/history.routes.js`, `bills.routes.js`) | `frontend/app/accounting/history/page.tsx`, `frontend/components/history-view.tsx`, `frontend/components/bill-detail-view.tsx` (`HistoryTab`), `frontend/lib/api/history.ts` |

**Locate answers (evidence):**
- Confirm route/order: `POST /api/bills/:id/confirm` -> `bills.controller.confirm` -> `bills.service.confirm` (`backend/src/services/bills.service.js:347-415`). Order inside one `prisma.$transaction`: `findForUpdate` (FOR UPDATE) -> status check -> `recalculateBill(tx,id)` -> reload bill/items/deductions -> validate -> `repo.setConfirmed(tx,id,actorId)` -> `postBillConfirmation(tx,id,actorId)` (builds lines, inserts journal entry+lines, inserts due when net>0, writes audit) -> reload bill -> `writeAudit(tx, bill confirm)` -> return.
- Four outcomes inside same tx? Journal entry/lines, due creation, journal post audit, bill confirm audit are inside the same `confirm` transaction (`bills.service.js:348-414`, `engine.js:106-185`). Trader/general ledgers are derived views over journal_lines (no separate write). History rows are written via `writeAudit` using same `tx`.
- Other write paths to ledgers/journal: journal writes only in `engine.js` `postBillConfirmation` and `reverseBillPosting` (`rg` shows no other INSERT INTO journal_entries/lines). `reverseBillPosting` called only by `bills.service.voidBill` (`bills.service.js:441`). Recalc endpoint updates bill totals only, not journal.

## 3. Phase 2: Code review

### Central engine (caller)
- [x] **Pass** - Uses caller tx, never opens/commits own. Evidence: `postBillConfirmation(client,...)` / `reverseBillPosting(client,...)` use passed client; no `$transaction` in engine (`backend/src/accounting/engine.js:106-244`).
- [x] **Pass** - Reads bill/items/deductions from DB after lock. Evidence: confirm locks with `repo.findForUpdate` (`SELECT ... FOR UPDATE`, `bills.repo.js:137-159`), then `recalculateBill(tx,id)`, then reloads `repo.findById/listItems/listDeductions` (`bills.service.js:349-360`).
- [x] **Pass** - Posting rules correct for both directions; gross/deductions/net mapped. Evidence: `postingRules.js:62-139` (payable: Dr GOODS_PURCHASED gross, Cr each deduction, Cr TRADER_PAYABLE net; receivable: Dr TRADER_RECEIVABLE net, Dr each deduction, Cr GOODS_SOLD gross). Unit tests pass (`backend/test/postingRules.test.js`, 5/5).
- [x] **Pass** - Zero-amount lines omitted; net zero handled. Evidence: `addLine` returns on zero (`postingRules.js:14-27`); zero-net test passes (`postingRules.test.js:117-134`).
- [x] **Pass** - Refuses <2 lines. Evidence: `postingRules.js:141-143`.
- [x] **Pass** - Account codes from one config/lookup. Evidence: `backend/src/accounting/accountCodes.js`; seeded same codes in `002_deductions_net_engine.sql:31-42`.

### A. Trader Ledger
- [x] **Pass** - Source is journal view (derived), not separate stored ledger. Evidence: `CREATE VIEW v_trader_ledger` over `journal_lines/journal_entries/accounts` (`002_deductions_net_engine.sql:206-225`).
- [x] **Pass (with note)** - Sign convention consistent/documented: `SUM(jl.credit - jl.debit)` running balance; comment says `> 0 means the business OWES the trader; < 0 means the trader owes the business` (`002_deductions_net_engine.sql:205-225`). Payable posting credits Trader Payable (increases credit-debit). Receivable debits Trader Receivable (decreases). Message in service: `balanceMessage` returns "Business owes trader" / "Trader owes business" (`accounting.service.js:7-12`).
- [x] **Pass** - Running balance ordered deterministically in SQL (`ORDER BY je.entry_date, je.id, jl.id`) (`002_deductions_net_engine.sql:221-223`); not JS float sum.
- [ ] **N/A** - No stored balance column/table (view only).
- [~] **Partial** - Date range filter/pagination/index exist (`accounting.repo.js:5-86`, `idx_jl_trader` in migration). No `EXPLAIN` evidence / not verified for 50k rows (S13 not run).
- [x] **Pass** - Voids produce reversal entry (new journal entry, kind reversal) not deletion; immutable triggers prevent deletion (`engine.js:191-244`, `002_deductions_net_engine.sql:139-157`).

### B. General Account Book
- [x] **Pass** - Every journal line visible under account via `v_general_ledger` (`002_deductions_net_engine.sql:227-246`); per-account running balance `SUM(debit-credit)`.
- [x] **Pass** - Trial balance sums all account debits/credits and reports balanced (`accounting.repo.js:248-269`, `accounting.service.js:70-89`). DB also enforces per-entry balance via deferrable constraint trigger (`002_deductions_net_engine.sql:112-137`).
- [~] **Partial** - Account types exist in schema (`accounts.type` check). UI shows debit/credit balance sign message (`debitCreditMessage`) but does not render normal-side by account type; presentation is generic.
- [~] **Partial** - System accounts seeded and marked `is_system` (`002_deductions_net_engine.sql:31-42`), but no DB constraint/trigger prevents deleting/updating accounts; no API for account deletion observed.
- [x] **Pass** - Filtering by account/date/search and pagination implemented (`accounting.repo.js:112-189`, controller/schema validation).

### C. Credit / Payable Record
- [x] **Pass** - One record per confirmed bill, created in confirm tx (`engine.js:149-174`); `bill_dues.bill_id` is UNIQUE (`002_deductions_net_engine.sql:192`).
- [x] **Pass** - Original amount = bill net; paid starts 0; outstanding generated as `original_amount - paid_amount` (`002_deductions_net_engine.sql:198-200`).
- [x] **Pass** - Constraints: paid <= original, original > 0, paid >= 0, status enum, unique bill_id (`002_deductions_net_engine.sql:192-205`).
- [x] **Pass** - Carries trader and direction; list/summary filter by direction (`003_accounting_modules.sql:43-72`, `dues.repo.js`).
- [x] **Pass** - Statuses open/partial/settled/void exist; overdue derived when due_date passed and outstanding>0 and not void (`003...:63-67`); summary excludes void (`dues.repo.js:90-116`).
- [x] **Pass** - Net zero: no due record inserted (`engine.js:150`), so no broken zero record.

### D. Transaction History
- [~] **Partial** - Rows written for bill create/update/cancel/confirm/void/recalculate, item create/update/delete, deduction create/update/delete, journal post/reverse (`bills.service.js`, `engine.js`). No payment events (payments not implemented). No explicit "draft created item changed" beyond those actions.
- [~] **Partial** - Each row has entity type/id, action, actor (nullable), timestamp, old/new JSON (`audit_log` schema + `writeAudit`). Actor is always null because `getActor()` returns null (`backend/src/db.js:6-9`).
- [x] **Pass** - History/audit writes use same `tx` as business write (`writeAudit(tx,...)` throughout services/engine).
- [x] **Pass** - audit_log protected against UPDATE/DELETE by trigger (`001_trader_billing_core.sql:88-97`).
- [x] **Pass** - API routes and UI exist: `/api/history`, `/api/bills/:id/history`; pages `/accounting/history`, bill detail History tab.

### Cross-cutting
- [x] **Pass** - Money types are NUMERIC/decimal strings. No float/real/double precision/money in migrations (`rg` equivalent scan: no matches). API returns money as `::text`. Frontend formats with string ops (`frontend/lib/format.ts`). Engine uses `Decimal.js`.
- [x] **Pass** - Idempotency: unique `(source_type, source_id, kind)` on `journal_entries` (`002...:98`); confirm also checks draft status under row lock.
- [x] **Pass** - Journal immutability enforced by DB triggers (`002...:149-157`).
- [x] **Pass** - Confirmed bills/items/deductions frozen by DB triggers (`002...:161-217`) and service checks.
- [~] **Partial** - Errors roll back (tx). Messages are clear for known cases; unexpected errors return generic 500 (`backend/index.js:97-104`). No partial-save path observed.
- [~] **Partial** - Key indexes exist (`idx_jl_*`, `idx_bill_dues_*`, audit indexes, bills/journal date indexes). No evidence of missing FK indexes beyond present ones; not perf-tested.
- [~] **Partial** - Automated tests exist only for posting rules (`backend/test/postingRules.test.js`, 5 tests) covering payable/receivable/zero-net/rounding/unbalanced. No integration tests for engine tx/void/reversal/concurrency/repo.
- [~] **Partial** - Frontend has the 4 screens with loading/empty/error states and pagination. Plain-language balance messages exist ("Business owes trader" / "Trader owes business"). Large result sets use paged API calls. Some labels are English-only; no i18n/Urdu.

## 4. Phase 3: Run it

**Not executed (DB unavailable in this environment; no dev DB/Neon branch credentials).** No production data used.

| # | Scenario | Expected | Actual | Status |
|---|---|---|---|---|
| S1 | Payable 100000, deductions 2500, confirm | Net 97500; balanced JE; trader ledger +97500; due 97500/paid 0; history rows | Not run (no DB) | Not verified by execution |
| S2 | Second payable bill 50000, deductions 0 | Running balance 147500; two records | Not run | Not verified by execution |
| S3 | Opposite direction bill | Opposite sign; both posted | Not run | Not verified by execution |
| S4 | Confirm same bill twice | Second rejected; one JE/one due | Not run; code path indicates reject by status lock/unique constraint | Not verified by execution |
| S5 | Two concurrent confirms | Exactly one succeeds | Not run | Not verified by execution |
| S6 | Engine fails mid-way | No partial writes | Not run; tx structure supports rollback | Not verified by execution |
| S7 | Deductions == gross (net 0) | Confirms cleanly; no broken due | Not run; code skips due when net <=0 | Not verified by execution |
| S8 | Deductions > gross | Blocked clearly | Not run; code checks and throws badRequest | Not verified by execution |
| S9 | Rounding 3 * 33.335, 2.5% | 2dp consistent, balanced | Partially evidenced by unit test rounding/Decimal half-up; DB calc not executed | Partially verified (unit only) |
| S10 | Void confirmed bill | Reversal entries, originals untouched, balance restored, due void | Not run; code path present | Not verified by execution |
| S11 | Edit item/deduction on confirmed bill (API + SQL) | Blocked | Not run; DB triggers + service checks present | Not verified by execution |
| S12 | UPDATE/DELETE journal line/history row | Blocked | Not run; immutability triggers present | Not verified by execution |
| S13 | 50k lines perf + EXPLAIN | Fast with date filter | Not run | Not verified by execution |

### Reconciliation queries (R1-R10)
Not executed. No DB connection. SQL templates in prompt are applicable with minor name adaptation (`journal_lines.entry_id`/`journal_entries.source_*`/`bill_dues`/`bills` match this schema). R8 is compatible with current sign convention (credit-debit on trader lines; payable minus receivable due balances).

## 5. Invariant scorecard

| Invariant | Status | Evidence |
|---|---|---|
| I1. Single source of truth | Pass | Journal tables are authoritative; trader/general ledgers are views over journal (`002...:206-246`). Due is a projection created from confirmed bill in same tx but reconciliable (R7/R8 designed). |
| I2. Balanced | Pass | App-level check in `buildBillPostingLines` (`postingRules.js:145-157`); DB deferrable constraint trigger `trg_entry_balanced` checks per entry on commit (`002...:112-137`). |
| I3. Atomic | Pass | `bills.service.confirm/void` use one `prisma.$transaction`; engine/audit use passed tx (`bills.service.js:347-468`, `engine.js`). |
| I4. Exactly once | Pass | Row lock + draft-status check (`bills.repo.js:137-159`, `bills.service.js:349-352`); unique `(source_type,source_id,kind)` on `journal_entries` (`002...:98`); reversal also unique by kind. |
| I5. Immutable | Pass | Triggers block UPDATE/DELETE on `journal_entries`, `journal_lines`, `audit_log` (`002...:149-157`, `001...:88-97`). |
| I6. Exact money | Pass | NUMERIC columns only; Decimal.js in JS; SQL `round(...,2)`; API returns strings; frontend string formatting (`format.ts`). |
| I7. Reconciles | Partial (not executed) | Structures align with R1-R10/R8; no runtime reconciliation evidence. |

## 6. Findings

### P0
- **P0-1 (C/Central, money integrity edge)** - `bills.net_amount` has no DB CHECK >= 0 (only `gross_amount`/`total_deductions` have non-negative checks). Evidence: `002_deductions_net_engine.sql:5-9` defines `net_amount NUMERIC(14,2) NOT NULL DEFAULT 0` with no CHECK; service/engine block negative (`bills.service.js:376-378`, `postingRules.js:86-88`). Why it matters: a direct SQL write or future code path could persist a negative net on a draft/confirmed record, breaking accounting meaning; DB would not stop it. Smallest fix: add `CHECK (net_amount >= 0)` and `CHECK (net_amount = gross_amount - total_deductions)` (or enforce via trigger) in a migration after validating existing rows.

### P1
- **P1-1 (Central, atomicity clarity)** - Confirm marks bill confirmed before posting insert. Evidence: `bills.service.js:391-394` calls `repo.setConfirmed` then `postBillConfirmation`. Same tx means rollback prevents partial commit, but ordering is fragile if code is later refactored outside tx. Smallest fix: post journal first, then mark bill confirmed (or keep but add comment/test enforcing tx boundary).
- **P1-2 (D, audit completeness)** - Actor is always null. Evidence: `backend/src/db.js:6-9` returns null; all writes pass `getActor(req)`. Why it matters: cannot attribute who confirmed/voided/edited money records. Smallest fix: wire real auth context into `getActor` before production use; keep nullable for system actions.
- **P1-3 (A/B, performance unproven)** - No EXPLAIN/index proof for ledger queries at scale. Evidence: ledger views/order by date,id,line_id (`002...:221-246`), repo filters/paginates (`accounting.repo.js`) but S13 not run. Smallest fix: run EXPLAIN ANALYZE on trader/account ledger queries with 50k rows; add composite/supporting index if planner sorts.
- **P1-4 (C, overdue semantics)** - Overdue depends on `due_date` but no API/service sets due_date. Evidence: `bill_dues.due_date` added (`003...:9-10`), view computes `is_overdue` (`003...:63-67`), but no create/update path sets it. Why it matters: "overdue" filter exists but can never become true through app flow. Smallest fix: define due-date rule and expose set/update path, or remove overdue filter until supported.

### P2
- **P2-1 (Schema drift)** - Prisma schema models only `Item`; real domain tables are managed by raw SQL migrations. Evidence: `backend/prisma/schema.prisma` vs `backend/db/migrations/*.sql`. Risk: tooling/migrations confusion. Fix: align Prisma schema or document raw-SQL-only migration strategy.
- **P2-2 (Tests)** - Only posting-rule unit tests exist (5 passing). No DB/integration tests for confirm atomicity, idempotency, void reversal, freeze triggers, dues reconciliation. Evidence: `backend/test/postingRules.test.js` only.
- **P2-3 (B presentation)** - General ledger message is sign-based, not account-type normal-side aware. Evidence: `accounting.service.js:14-18`. Fix: compute normal balance by account type.
- **P2-4 (Validation)** - `recalc`/manual recalculation endpoint exists for drafts (`POST /bills/:id/recalculate`) but is not needed for correctness; could be misused operationally. Low risk since draft-only + locked.
- **P2-5 (History detail)** - Bill history returns raw old/new JSON blobs; useful but not human-friendly/auditable summary. Evidence: `frontend/components/bill-detail-view.tsx:748-793`.

## 7. Not verified

- S1-S13 and R1-R10: not executed (no DB connection/credentials in environment; cannot create Neon branch). 
- Concurrency (S5) and mid-failure rollback (S6): not executed; inferred from transaction/lock/constraint structure.
- DB trigger behavior (freeze/immutability/balanced trigger) against live Postgres: not executed; SQL present in migrations.
- Performance/EXPLAIN (S13): not executed.
- Frontend runtime/manual UI behavior: not executed (no running app/DB). Static review only.
- `npm` lint/typecheck not run (not requested; audit was read-only and no code changed).

## 8. Payments readiness gate

**Yes after P0 fixes.**

Blockers before payments:
- P0-1: add DB-level invariant for non-negative/balanced `bills.net_amount` (and backfill check).
- Must run R1-R10 on a real dev/Neon branch after fix (especially R1,R2,R3,R4,R5,R7,R8,R10) and execute S1-S12.
- Confirm S6/S5/S11/S12 on real DB (transaction + trigger + concurrency behavior).

Reasoning: core posting model is structurally sound (single journal source, balanced trigger, immutable journal/audit, unique posting, atomic tx, reversal path). Payments would add cash movement and due settlement; that is safe only after DB invariants and runtime reconciliation are proven.

## 9. Current implementation facts (handoff snapshot)

### Tables/views/columns (from migrations/code)

- `traders` (`001`): `id BIGSERIAL PK`, `trader_code TEXT UNIQUE`, `name TEXT NOT NULL`, `phone TEXT`, `city TEXT`, `address TEXT`, `notes TEXT`, `is_active BOOLEAN NOT NULL DEFAULT TRUE`, `created_at TIMESTAMPTZ`, `updated_at TIMESTAMPTZ`.
- `bills` (`001` + `002`): `id BIGSERIAL PK`, `bill_no TEXT UNIQUE`, `trader_id BIGINT FK traders(id) NOT NULL`, `bill_date DATE NOT NULL DEFAULT CURRENT_DATE`, `status TEXT NOT NULL DEFAULT 'draft' CHECK in ('draft','confirmed','cancelled','void')`, `gross_amount NUMERIC(14,2) NOT NULL DEFAULT 0 CHECK >=0`, `notes TEXT`, `created_by BIGINT`, `created_at TIMESTAMPTZ`, `updated_at TIMESTAMPTZ`, `direction TEXT NOT NULL DEFAULT 'payable_to_trader' CHECK in ('payable_to_trader','receivable_from_trader')`, `total_deductions NUMERIC(14,2) NOT NULL DEFAULT 0 CHECK >=0`, `net_amount NUMERIC(14,2) NOT NULL DEFAULT 0` (no non-negative/check-balance constraint), `confirmed_at TIMESTAMPTZ`, `confirmed_by BIGINT`, `voided_at TIMESTAMPTZ`, `void_reason TEXT`.
- `bill_items` (`001`): `id BIGSERIAL PK`, `bill_id BIGINT FK bills(id) ON DELETE CASCADE`, `item_name TEXT NOT NULL`, `quantity NUMERIC(14,3) NOT NULL CHECK >0`, `unit TEXT`, `rate NUMERIC(14,2) NOT NULL CHECK >=0`, `amount NUMERIC(14,2) GENERATED ALWAYS AS (round(quantity*rate,2)) STORED`, `created_at`, `updated_at`.
- `accounts` (`002`): `id BIGSERIAL PK`, `code TEXT UNIQUE NOT NULL`, `name TEXT NOT NULL`, `type TEXT CHECK in ('asset','liability','equity','income','expense')`, `is_system BOOLEAN DEFAULT FALSE`, `is_active BOOLEAN DEFAULT TRUE`, `created_at TIMESTAMPTZ`.
- `deduction_types` (`002`): `id BIGSERIAL PK`, `name TEXT NOT NULL`, `direction TEXT CHECK payable/receivable`, `account_id BIGINT FK accounts(id)`, `default_calc_method TEXT CHECK fixed/percent DEFAULT fixed`, `default_value NUMERIC(14,4) NULL CHECK null or >=0`, `is_active BOOLEAN DEFAULT TRUE`, `created_at`; UNIQUE `(name,direction)`.
- `bill_deductions` (`002`): `id BIGSERIAL PK`, `bill_id BIGINT FK bills(id) CASCADE`, `deduction_type_id BIGINT FK deduction_types(id)`, `calc_method TEXT CHECK fixed/percent`, `value NUMERIC(14,4) NOT NULL CHECK >=0`, `amount NUMERIC(14,2) NOT NULL DEFAULT 0 CHECK >=0`, `note TEXT`, `created_at`, `updated_at`; CHECK percent => value <=100.
- `journal_entries` (`002`): `id BIGSERIAL PK`, `entry_no TEXT UNIQUE DEFAULT J-0000001 sequence`, `entry_date DATE NOT NULL`, `source_type TEXT NOT NULL`, `source_id BIGINT NOT NULL`, `kind TEXT CHECK ('post','reversal')`, `reverses_entry_id BIGINT FK journal_entries(id) NULL`, `description TEXT`, `created_by BIGINT`, `created_at TIMESTAMPTZ`; UNIQUE `(source_type,source_id,kind)`; CHECK `(kind='reversal') = (reverses_entry_id IS NOT NULL)`.
- `journal_lines` (`002`): `id BIGSERIAL PK`, `entry_id BIGINT FK journal_entries(id)`, `account_id BIGINT FK accounts(id)`, `trader_id BIGINT FK traders(id) NULL`, `debit NUMERIC(14,2) NOT NULL DEFAULT 0 CHECK >=0`, `credit NUMERIC(14,2) NOT NULL DEFAULT 0 CHECK >=0`, `line_note TEXT`; CHECK exactly one side >0.
- `bill_dues` (`002`+`003`): `id BIGSERIAL PK`, `bill_id BIGINT UNIQUE FK bills(id)`, `trader_id BIGINT FK traders(id)`, `direction TEXT CHECK payable/receivable`, `original_amount NUMERIC(14,2) NOT NULL CHECK >0`, `paid_amount NUMERIC(14,2) NOT NULL DEFAULT 0 CHECK >=0`, `outstanding_amount NUMERIC(14,2) GENERATED ALWAYS AS (original_amount-paid_amount) STORED`, `status TEXT NOT NULL DEFAULT 'open' CHECK ('open','partial','settled','void')`, `created_at`, `updated_at`, `due_date DATE NULL`; CHECK `paid_amount <= original_amount`.
- `audit_log` (`001`): `id BIGSERIAL PK`, `entity_type TEXT NOT NULL`, `entity_id BIGINT NOT NULL`, `action TEXT NOT NULL`, `old_data JSONB`, `new_data JSONB`, `actor_id BIGINT`, `created_at TIMESTAMPTZ NOT NULL DEFAULT now()`.
- Views: `v_trader_ledger` (`002`) columns `trader_id, entry_date, entry_id, entry_no, line_id, account_code, account_name, description, debit, credit, running_balance`; `v_general_ledger` (`002`) adds `account_id, account_type, running_debit_minus_credit`; `v_bill_dues` (`003`) projection with bill/trader fields + `is_overdue`.

### Engine signatures / locations
- `backend/src/accounting/engine.js`
  - `postBillConfirmation(client, billId, actorId)` -> `{ entry, lines: entry.lines, due }`
  - `reverseBillPosting(client, billId, reason, actorId)` -> `entry`
  - `loadEntryWithLines(client, entryId)` / `loadAccountsByCode(client)`
- `backend/src/accounting/postingRules.js`
  - `buildBillPostingLines(bill, deductions, accountsByCode)` -> `lines[]`
  - `toMoney(value)`
- `backend/src/services/recalculate.js`
  - `recalculateBill(client, billId)` -> `{ gross_amount, total_deductions, net_amount }` (text)
- `backend/src/services/bills.service.js`
  - `confirm(id, actorId)`, `voidBill(id, reason, actorId)`, `postingPreview(id)`, `recalculate(id, actorId)`

### Cash in hand / chart of accounts
- Cash in hand exists as seeded system account: code `1000`, name `Cash in Hand`, type `asset`, `is_system TRUE` (`002...:31-42`, also in `accountCodes.js` as `CASH: "1000"`).
- Not used by any posting rule currently (only goods purchased/sold, trader payable/receivable, deduction accounts). No payment flow references it.

### Existing API routes (method + path)
- `GET /api/health`
- `GET /api/items`, `POST /api/items`, `PATCH /api/items/:id`, `DELETE /api/items/:id` (legacy sample)
- Traders: `GET /api/traders`, `POST /api/traders`, `GET /api/traders/:id`, `PATCH /api/traders/:id`
- Bills: `GET /api/bills`, `POST /api/bills`, `GET /api/bills/:id`, `PATCH /api/bills/:id`, `POST /api/bills/:id/cancel`, `POST /api/bills/:id/recalculate`, `GET /api/bills/:id/posting-preview`, `GET /api/bills/:id/history`, `POST /api/bills/:id/confirm`, `POST /api/bills/:id/void`, `POST /api/bills/:id/items`, `PATCH /api/bills/:id/items/:itemId`, `DELETE /api/bills/:id/items/:itemId`, `POST /api/bills/:id/deductions`, `PATCH /api/bills/:id/deductions/:deductionId`, `DELETE /api/bills/:id/deductions/:deductionId`
- Dues: `GET /api/dues`, `GET /api/dues/summary`
- History: `GET /api/history`
- Deductions/accounts: `GET/POST/PATCH /api/deduction-types...`, `GET /api/accounts` (see `routes/deductions.routes.js`)
- Accounting: `GET /api/traders/:id/ledger`, `GET /api/ledger/accounts/:accountId`, `GET /api/journal-entries/:entryId`, `GET /api/reports/trial-balance`

### Frontend routes / API client files
- Pages: `frontend/app/page.tsx`, `frontend/app/traders/page.tsx`, `frontend/app/traders/[id]/ledger/page.tsx`, `frontend/app/transactions/new/page.tsx`, `frontend/app/bills/[id]/page.tsx`, `frontend/app/accounting/layout.tsx`, `frontend/app/accounting/page.tsx`, `frontend/app/accounting/trader-ledger/page.tsx`, `frontend/app/accounting/general-ledger/page.tsx`, `frontend/app/accounting/dues/page.tsx`, `frontend/app/accounting/history/page.tsx`, `frontend/app/accounting/trial-balance/page.tsx`, `frontend/app/settings/deduction-types/page.tsx`.
- API clients: `frontend/lib/api/client.ts`, `traders.ts`, `bills.ts`, `deductions.ts`, `dues.ts`, `history.ts`, `accounting.ts`, `types.ts`. Helper: `frontend/lib/format.ts`.

### Migration tool / latest migration
- Raw SQL migrations in `backend/db/migrations/` (`001_trader_billing_core.sql`, `002_deductions_net_engine.sql`, `003_accounting_modules.sql`). No Prisma migrations for domain tables; `backend/prisma/schema.prisma` only defines `Item`. `package.json` has `prisma:*` scripts but schema is not aligned with domain.

### Conventions in use
- Error shape: JSON `{ error: string, ...extra }` (e.g. `details`, `fields`, `existing`); thrown via `AppError`/`badRequest/notFound/conflict` (`backend/src/lib/errors.js`, `index.js` error handler).
- Validation: Zod schemas in `backend/src/schemas/*`, parsed by `parse()` (`backend/src/lib/validate.js`).
- Actor: `getActor(req)` in `backend/src/db.js` currently returns `null` (auth not wired); passed as `actor_id/created_by`.
- Transactions: services use `prisma.$transaction(async (tx) => { ... }, { maxWait: 5000, timeout: 15000 })`; repo functions accept `db` client (`tx` or `prisma`); engine/recalc/audit take client and never open their own transaction.
- Money: `NUMERIC` in DB, decimal strings in API, `Decimal.js` for JS money math, SQL for recalculation/aggregates.
