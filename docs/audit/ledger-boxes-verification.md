# Ledger Boxes Verification

Date: 2026-12-12  
Status: **VERIFIED (unit + integration + full ledger verification all green on the Neon test branch)**

## Gate summary
**Safe to build payments on this? Yes.**

Evidence: `npm test` 5/5, `npm run test:integration` 14/14, `npm run verify:ledger` 17/17 scenarios pass with reconciliation queries R1–R10 clean and the migration pre-check empty. The test branch passed the safety guard (dedicated `TEST_DATABASE_URL`, different from `DATABASE_URL`, not matching prod/main/primary).

Residual risk (not a blocker for payments, required before real data): the app still runs as the database owner `neondb_owner`, not a restricted role, and no opening cash/trader balances exist yet. The cash book will show a negative balance until opening balances are posted.

## 1. Environment confirmation (evidence)

- `TEST_DATABASE_URL present: true`
- `DATABASE_URL forced to TEST_DATABASE_URL for this process: true`
- Test host: `ep-soft-water-bdze1ejc.c-8.us-east-2.aws.neon.tech` (direct, `sslmode` + `channel_binding`; verification now appends `connect_timeout=30` because Neon auto-suspends idle computes).
- Migrations 001–004: `already applied`.
- 004 pre-check (`SELECT ... FROM bills WHERE ... net_amount < 0 OR net_amount <> gross - deductions`): `[]` (zero rows).

## 2. Defects found and fixed

| # | Defect type | Evidence (one line) |
|---|---|---|
| S2 | **Script defect** — balance read used `ORDER BY ... ASC LIMIT 1`, returning the oldest line (S1's 97,500) instead of the newest | Before: `bal=97500` expected 147500. After: `[PASS] S2 ... bal=147500.00 dueCount=2`, matching independent `SUM(credit-debit)=147500.00` for trader 1 |
| S10/X2 | **Test defect** — paid state was simulated inside an uncommitted `prisma.$transaction`, invisible to `voidBill`'s own transaction | After committing the simulated paid update: `[PASS] S10/X2 ... blockedStatus=409 blockedMsg={"error":"Reverse payments first"} billAfterPaid=confirmed reversalAfterPaid=0 dueUnchanged=true restoreStatus=200 bill=void due=void reversal=1 beforeBill=0.00 afterConfirm=5000.00 afterVoid=0.00` |
| X1 | **Test weakness** — earlier check could pass for the wrong reason | `[PASS] X1 ... opening=97500.00 sqlOpening=97500.00 firstRowRun=147500.00 firstExpected=147500.00 inRange=50197.52 closing=147697.52 sqlClosing=147697.52 closingAll=147697.52 hasFrom=true hasTo=true` |
| Ops | **Flaky verify** — an orphaned `test:integration` process was truncating/reseeding the shared test DB while verify ran | Killed the stray process; verify now runs exclusively. Added `connect_timeout=30` and a GET-only retry for transient Neon `P1001` (writes are never retried) |

The product void guard already existed and is correct: `voidBill` rejects when a due has `paid_amount > 0` with 409 "Reverse payments first". No money logic changed.

## 3. Scenario results (`npm run verify:ledger`)

| Scenario | Expected | Actual | Result |
|---|---|---|---|
| S1 confirm payable | net 97500, 1 JE, due 97500/0/open, balance 97500 | matches | PASS |
| S2 second bill | balance 147500, 2 dues | bal=147500.00, dueCount=2, per-trader sum=147500.00 | PASS |
| S3 receivable | net 9000, balance -9000 | matches | PASS |
| S4 confirm twice | second 409, one JE | 409 "Bill is not a draft", je=1 | PASS |
| S5 concurrent confirm | one wins, one JE | statuses 200,409, je=1 | PASS |
| S6 forced failure | bill draft, no JE/dues/audit | status 500, draft, je=0, due=0, audit=0 | PASS |
| S7 net zero | confirm ok, no due row | net=0.00, dueCount=0 | PASS |
| S8 deductions > gross | 400 | 400 "Deductions exceed gross amount" | PASS |
| S9 rounding | balanced | lines 100.02 / 2.50 / 97.52 | PASS |
| S10/X2 void + block while paid | blocked 409; after restore void returns to pre-bill | before 0.00 → 5000.00 → 0.00, reversal=1 | PASS |
| X1 date filter independent | opening/closing from SQL, inclusive both ends | see above, hasFrom=hasTo=true | PASS |
| X3/X4 negative draft | visible, confirm 400, cancel ok | draftNet=-50.00, 400, cancelled | PASS |
| X5 DB constraint | rejected by `chk_bills_net_nonneg_when_posted` | 23514 constraint violation | PASS |
| X6 role/truncate | report only | `neondb_owner`, not superuser, owns tables, TRUNCATE allowed (rolled back) | PASS |
| S11 edit confirmed blocked | API 409 + SQL blocked | 409 + "bill_items is read-only" | PASS |
| S12 immutable journal/audit | UPDATE/DELETE blocked | "journal_lines is immutable" / "audit_log is append-only" | PASS |
| S13 synthetic load + EXPLAIN | plans after ANALYZE | 50,000 lines loaded; plans captured | PASS |

Scenario summary: `{ "passed": 17, "failed": 0, "total": 17 }`.

## 4. Reconciliation queries (after scenarios incl. void)

| Query | Result |
|---|---|
| R1 unbalanced journal entries | `[]` |
| R2 entries balance | `[{ "balanced": true }]` |
| R3 dues vs journal | `[]` |
| R4 negative posted net | `[]` |
| R5 dues paid/outstanding mismatch | `[]` |
| R6 duplicate postings | `[]` |
| R7 trader control line missing/mismatched | `[]` |
| R8 orphan journal lines | `[]` |
| R9 void without reversal | `[]` |
| R10 reversal not mirroring original | `[]` |

All reconciliation queries return zero rows (R2 returns a single `balanced: true`).

## 5. EXPLAIN (ANALYZE, BUFFERS) after 50,000 lines + `ANALYZE`

Plans captured for: trader ledger (no filter), trader ledger (date filter), general ledger (account).

- Trader ledger (no filter): execution ~57 ms; `Limit → WindowAgg → Sort (external merge, 4.4 MB) → Hash Join (journal_lines × journal_entries × accounts)`, buffers shared hit ~1602.
- Trader ledger (date filter): execution ~73 ms; filter applied above the window (correct: running balance is computed over full history, then filtered), rows removed by filter 20,687.
- General ledger (account): execution ~57 ms; nested loop over the selected account + hash join, external-merge sort 4.9 MB.

Notes: the synthetic rows are homogeneous (one trader/account), so the planner chooses sequential scans; this is expected. Index tuning (e.g., `(trader_id, entry_date)`, `(account_id, entry_date)`) is a later performance task, not a correctness blocker.

## 6. Test runs (actual)

### `npm test` — PASS
```
tests 5 / pass 5 / fail 0 / duration_ms 562
```

### `npm run test:integration` — PASS
```
tests 14 / pass 14 / fail 0 / duration_ms 189968
✔ S1/S7, S2, S3, S4, S5, S6, S8, S9, S10/X2, X1, S11, S12, X3/X4/X5
```

### `npm run verify:ledger` — PASS
```
{ "passed": 17, "failed": 0, "total": 17 }
```

## 7. X6 pre-launch facts

- `current_user`: `neondb_owner` (`rolsuper = false`).
- Tables `audit_log`, `journal_entries`, `journal_lines` owned by `neondb_owner`.
- `TRUNCATE journal_lines` **allowed** (probe rolled back).
- Therefore immutability/append-only relies on triggers, which the owner can technically bypass. A restricted application role is still required before real data; it is a separate, planned task.

## 8. Files changed in this verification pass

- `backend/scripts/verify-ledger.js` — S2 balance read ordered newest-first; S2 diagnostics; S10/X2 rewritten (committed paid simulation, restore, void); X1 independent SQL incl. inclusive range; X5 dynamic constraint name; S11/S12 real-message assertions; S13 50k synthetic lines + ANALYZE; `connect_timeout=30`; GET-only transient-error retry.
- `backend/test/integration/ledger.integration.test.js` — S2 strengthened; S10/X2 rewritten (real committed paid state, blocked, restore, void); X1 rewritten (independent opening/closing, inclusive both ends); S11/S12/X5 use `expectDbError`; `createDraftBill` accepts `billDate`.
- `backend/test/db-error.js` — new shared `expectDbError` helper (surfaces Prisma `meta.message`).
- `backend/src/repositories/bills.repo.js` — added `findDueForUpdate` (`FOR UPDATE`).
- `backend/src/services/bills.service.js` — `voidBill` locks bill then dues (`findDueForUpdate`).
- `backend/index.js` — logs expected injected test failures as one line instead of a full stack.
- `docs/audit/ledger-boxes-verification.md` — this report.
