-- ============================================================
-- Inayat Sale / انایت فروخت
--
-- Additive only. Existing bills keep Rate 2 in `bill_items.rate` and
-- their existing gross/items/net values. On every pre-existing row:
--   Inayat = 0 and Displayed = Actual, so behaviour is unchanged.
--
-- Run with the normal runner: node db/migrate.js
-- ============================================================

-- ===== Chart of accounts: dedicated Inayat head =====
INSERT INTO accounts (code, name, type, is_system)
VALUES ('5200', 'Inayat Sale', 'expense', FALSE)
ON CONFLICT (code) DO NOTHING;

-- ===== Bill items: Rate 2 / Rate 1 / parallel amounts =====
ALTER TABLE bill_items
  ADD COLUMN IF NOT EXISTS actual_sales_rate    NUMERIC(18,4),
  ADD COLUMN IF NOT EXISTS inayat_sale_method   TEXT,
  ADD COLUMN IF NOT EXISTS inayat_sale_value    NUMERIC(18,4) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS inayat_sale_rate     NUMERIC(18,4) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS inayat_sale_amount   NUMERIC(18,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS rate_with_inayat     NUMERIC(18,4),
  ADD COLUMN IF NOT EXISTS actual_sales_amount  NUMERIC(18,2),
  ADD COLUMN IF NOT EXISTS displayed_sales_amount NUMERIC(18,2);

DO $$
BEGIN
  ALTER TABLE bill_items DISABLE TRIGGER trg_items_draft_only;
  UPDATE bill_items
     SET actual_sales_rate      = rate,
         rate_with_inayat       = rate,
         actual_sales_amount    = amount,
         displayed_sales_amount = amount
   WHERE actual_sales_rate IS NULL
      OR rate_with_inayat IS NULL
      OR actual_sales_amount IS NULL
      OR displayed_sales_amount IS NULL;
  ALTER TABLE bill_items ENABLE TRIGGER trg_items_draft_only;
EXCEPTION WHEN OTHERS THEN
  ALTER TABLE bill_items ENABLE TRIGGER trg_items_draft_only;
  RAISE;
END $$;

ALTER TABLE bill_items
  ALTER COLUMN actual_sales_rate      SET NOT NULL,
  ALTER COLUMN rate_with_inayat       SET NOT NULL,
  ALTER COLUMN actual_sales_amount    SET NOT NULL,
  ALTER COLUMN displayed_sales_amount SET NOT NULL;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_bill_items_inayat_nonneg') THEN
    ALTER TABLE bill_items ADD CONSTRAINT chk_bill_items_inayat_nonneg
      CHECK (inayat_sale_value >= 0 AND inayat_sale_rate >= 0 AND inayat_sale_amount >= 0)
      NOT VALID;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_bill_items_inayat_method') THEN
    ALTER TABLE bill_items ADD CONSTRAINT chk_bill_items_inayat_method
      CHECK (inayat_sale_method IS NULL
             OR inayat_sale_method IN ('per_unit','percent','fixed_total'))
      NOT VALID;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_bill_items_displayed_identity') THEN
    ALTER TABLE bill_items ADD CONSTRAINT chk_bill_items_displayed_identity
      CHECK (displayed_sales_amount = actual_sales_amount + inayat_sale_amount)
      NOT VALID;
  END IF;
END $$;

ALTER TABLE bill_items VALIDATE CONSTRAINT chk_bill_items_inayat_nonneg;
ALTER TABLE bill_items VALIDATE CONSTRAINT chk_bill_items_inayat_method;
ALTER TABLE bill_items VALIDATE CONSTRAINT chk_bill_items_displayed_identity;

-- ===== Bills: enable flag + parallel totals =====
ALTER TABLE bills
  ADD COLUMN IF NOT EXISTS inayat_sale_enabled  BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS actual_sales_total   NUMERIC(18,2),
  ADD COLUMN IF NOT EXISTS inayat_sale_total    NUMERIC(18,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS displayed_sales_total NUMERIC(18,2);

UPDATE bills
   SET actual_sales_total    = gross_amount,
       displayed_sales_total = gross_amount,
       inayat_sale_total     = 0
 WHERE actual_sales_total IS NULL
    OR displayed_sales_total IS NULL;

ALTER TABLE bills
  ALTER COLUMN actual_sales_total    SET NOT NULL,
  ALTER COLUMN displayed_sales_total SET NOT NULL,
  ALTER COLUMN actual_sales_total    SET DEFAULT 0,
  ALTER COLUMN displayed_sales_total SET DEFAULT 0;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_bills_inayat_nonneg') THEN
    ALTER TABLE bills ADD CONSTRAINT chk_bills_inayat_nonneg
      CHECK (inayat_sale_total >= 0) NOT VALID;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_bills_displayed_identity') THEN
    ALTER TABLE bills ADD CONSTRAINT chk_bills_displayed_identity
      CHECK (displayed_sales_total = actual_sales_total + inayat_sale_total)
      NOT VALID;
  END IF;
END $$;

ALTER TABLE bills VALIDATE CONSTRAINT chk_bills_inayat_nonneg;
ALTER TABLE bills VALIDATE CONSTRAINT chk_bills_displayed_identity;

-- ===== Journal lines: component tag + non-balancing memo row =====
ALTER TABLE journal_lines
  ADD COLUMN IF NOT EXISTS entry_component TEXT,
  ADD COLUMN IF NOT EXISTS is_memo         BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS memo_amount     NUMERIC(14,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS bill_id         BIGINT REFERENCES bills(id),
  ADD COLUMN IF NOT EXISTS bill_item_id    BIGINT REFERENCES bill_items(id);

DO $$
BEGIN
  ALTER TABLE journal_lines DISABLE TRIGGER trg_jl_immutable;
  UPDATE journal_lines jl
     SET bill_id = je.source_id
    FROM journal_entries je
   WHERE jl.entry_id = je.id
     AND je.source_type = 'bill'
     AND jl.bill_id IS NULL;
  ALTER TABLE journal_lines ENABLE TRIGGER trg_jl_immutable;
EXCEPTION WHEN OTHERS THEN
  ALTER TABLE journal_lines ENABLE TRIGGER trg_jl_immutable;
  RAISE;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_journal_lines_component') THEN
    ALTER TABLE journal_lines ADD CONSTRAINT chk_journal_lines_component
      CHECK (entry_component IS NULL
             OR entry_component IN ('ACTUAL_SALES','INAYAT_SALE','TOTAL_SALES_SHOWN','DEDUCTIONS'))
      NOT VALID;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_journal_lines_memo_amount') THEN
    ALTER TABLE journal_lines ADD CONSTRAINT chk_journal_lines_memo_amount
      CHECK (memo_amount >= 0) NOT VALID;
  END IF;
END $$;

ALTER TABLE journal_lines VALIDATE CONSTRAINT chk_journal_lines_component;
ALTER TABLE journal_lines VALIDATE CONSTRAINT chk_journal_lines_memo_amount;

-- Replace the one-sided amount check so a memo row can carry 0 debit/credit
-- plus a separate memo_amount that never touches double-entry or balances.
ALTER TABLE journal_lines DROP CONSTRAINT IF EXISTS journal_lines_check;
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_journal_lines_one_sided_or_memo') THEN
    ALTER TABLE journal_lines
      ADD CONSTRAINT chk_journal_lines_one_sided_or_memo CHECK (
        (is_memo = TRUE  AND debit = 0 AND credit = 0)
        OR
        (is_memo = FALSE AND ((debit > 0 AND credit = 0) OR (credit > 0 AND debit = 0)))
      ) NOT VALID;
  END IF;
END $$;
ALTER TABLE journal_lines VALIDATE CONSTRAINT chk_journal_lines_one_sided_or_memo;

-- Report / ledger speed
CREATE INDEX IF NOT EXISTS idx_jl_component
  ON journal_lines (entry_component, trader_id)
  WHERE entry_component IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_jl_bill
  ON journal_lines (bill_id)
  WHERE bill_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_bills_inayat
  ON bills (trader_id, bill_date DESC)
  WHERE inayat_sale_enabled = TRUE;

-- ===== Trader ledger view: expose component + memo columns =====
CREATE OR REPLACE VIEW v_trader_ledger AS
SELECT jl.trader_id,
       je.entry_date,
       je.id          AS entry_id,
       je.entry_no,
       jl.id          AS line_id,
       a.code         AS account_code,
       a.name         AS account_name,
       je.description,
       jl.debit,
       jl.credit,
       SUM(jl.credit - jl.debit) OVER (
         PARTITION BY jl.trader_id ORDER BY je.entry_date, je.id, jl.id
       ) AS running_balance,
       jl.entry_component,
       jl.is_memo,
       jl.memo_amount,
       jl.bill_id
FROM journal_lines jl
JOIN journal_entries je ON je.id = jl.entry_id
JOIN accounts a         ON a.id  = jl.account_id
WHERE jl.trader_id IS NOT NULL;

-- General account book: memo rows are informational only and never balance,
-- so keep them out of the posted general ledger entirely.
CREATE OR REPLACE VIEW v_general_ledger AS
SELECT jl.account_id,
       a.code AS account_code,
       a.name AS account_name,
       a.type AS account_type,
       je.entry_date,
       je.id  AS entry_id,
       je.entry_no,
       jl.id  AS line_id,
       je.description,
       jl.debit,
       jl.credit,
       SUM(jl.debit - jl.credit) OVER (
         PARTITION BY jl.account_id ORDER BY je.entry_date, je.id, jl.id
       ) AS running_debit_minus_credit,
       jl.entry_component,
       jl.is_memo,
       jl.memo_amount,
       jl.bill_id
FROM journal_lines jl
JOIN journal_entries je ON je.id = jl.entry_id
JOIN accounts a         ON a.id  = jl.account_id
WHERE jl.is_memo = FALSE;
