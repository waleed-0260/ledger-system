-- ============================================================
-- Four accounting modules:
--   Box 1 Trader Ledger, Box 2 General Account Book,
--   Box 3 Credit / Payable Record, Box 4 Transaction History
--
-- Additive only: index the read paths used by the new report APIs and
-- expose a credit/payable projection. No existing table is rewritten.
-- ============================================================

-- Optional per-due date. Null means no due-date rule applies, so the
-- derived "overdue" status stays false for that row.
ALTER TABLE bill_dues
  ADD COLUMN IF NOT EXISTS due_date DATE;

-- Credit / Payable list + summary filters
CREATE INDEX IF NOT EXISTS idx_bill_dues_status
  ON bill_dues (status, direction, bill_id);
CREATE INDEX IF NOT EXISTS idx_bill_dues_due_date
  ON bill_dues (due_date) WHERE due_date IS NOT NULL;

-- Bill date ordering for ledger / dues / history joins
CREATE INDEX IF NOT EXISTS idx_bills_bill_date
  ON bills (bill_date DESC, id DESC);

-- General book + history joins
CREATE INDEX IF NOT EXISTS idx_journal_entries_date
  ON journal_entries (entry_date DESC, id DESC);
CREATE INDEX IF NOT EXISTS idx_journal_entries_source
  ON journal_entries (source_type, source_id);

-- Global transaction history sort / filter
CREATE INDEX IF NOT EXISTS idx_audit_created
  ON audit_log (created_at DESC, id DESC);
CREATE INDEX IF NOT EXISTS idx_audit_action
  ON audit_log (action, created_at DESC);

-- Credit / Payable read model: one row per confirmed bill's due.
CREATE OR REPLACE VIEW v_bill_dues AS
SELECT d.id,
       d.bill_id,
       b.bill_no,
       b.bill_date,
       b.status                     AS bill_status,
       d.trader_id,
       t.trader_code,
       t.name                       AS trader_name,
       d.direction,
       b.gross_amount,
       b.total_deductions,
       b.net_amount,
       d.original_amount,
       d.paid_amount,
       d.outstanding_amount,
       d.status,
       d.due_date,
       (d.due_date IS NOT NULL
        AND d.due_date < CURRENT_DATE
        AND d.outstanding_amount > 0
        AND d.status <> 'void')     AS is_overdue,
       d.created_at,
       d.updated_at
  FROM bill_dues d
  JOIN bills   b ON b.id = d.bill_id
  JOIN traders t ON t.id = d.trader_id;
