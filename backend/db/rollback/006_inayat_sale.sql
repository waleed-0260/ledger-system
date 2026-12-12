-- Rollback for 006_inayat_sale. NOT run automatically by db/migrate.js.
-- Apply manually only after taking a backup.

DROP VIEW IF EXISTS v_trader_ledger;
DROP VIEW IF EXISTS v_general_ledger;

CREATE VIEW v_general_ledger AS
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
       ) AS running_debit_minus_credit
FROM journal_lines jl
JOIN journal_entries je ON je.id = jl.entry_id
JOIN accounts a         ON a.id  = jl.account_id;

CREATE VIEW v_trader_ledger AS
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
       ) AS running_balance
FROM journal_lines jl
JOIN journal_entries je ON je.id = jl.entry_id
JOIN accounts a         ON a.id  = jl.account_id
WHERE jl.trader_id IS NOT NULL;

DROP INDEX IF EXISTS idx_bills_inayat;
DROP INDEX IF EXISTS idx_jl_bill;
DROP INDEX IF EXISTS idx_jl_component;

ALTER TABLE journal_lines DROP CONSTRAINT IF EXISTS chk_journal_lines_one_sided_or_memo;
ALTER TABLE journal_lines DROP CONSTRAINT IF EXISTS chk_journal_lines_memo_amount;
ALTER TABLE journal_lines DROP CONSTRAINT IF EXISTS chk_journal_lines_component;

-- Restore the original one-sided amount check.
ALTER TABLE journal_lines
  ADD CONSTRAINT journal_lines_check CHECK (
    (debit > 0 AND credit = 0) OR (credit > 0 AND debit = 0)
  );

ALTER TABLE journal_lines
  DROP COLUMN IF EXISTS bill_item_id,
  DROP COLUMN IF EXISTS bill_id,
  DROP COLUMN IF EXISTS memo_amount,
  DROP COLUMN IF EXISTS is_memo,
  DROP COLUMN IF EXISTS entry_component;

ALTER TABLE bills DROP CONSTRAINT IF EXISTS chk_bills_displayed_identity;
ALTER TABLE bills DROP CONSTRAINT IF EXISTS chk_bills_inayat_nonneg;

ALTER TABLE bills
  DROP COLUMN IF EXISTS displayed_sales_total,
  DROP COLUMN IF EXISTS inayat_sale_total,
  DROP COLUMN IF EXISTS actual_sales_total,
  DROP COLUMN IF EXISTS inayat_sale_enabled;

ALTER TABLE bill_items DROP CONSTRAINT IF EXISTS chk_bill_items_displayed_identity;
ALTER TABLE bill_items DROP CONSTRAINT IF EXISTS chk_bill_items_inayat_method;
ALTER TABLE bill_items DROP CONSTRAINT IF EXISTS chk_bill_items_inayat_nonneg;

ALTER TABLE bill_items
  DROP COLUMN IF EXISTS displayed_sales_amount,
  DROP COLUMN IF EXISTS actual_sales_amount,
  DROP COLUMN IF EXISTS rate_with_inayat,
  DROP COLUMN IF EXISTS inayat_sale_amount,
  DROP COLUMN IF EXISTS inayat_sale_rate,
  DROP COLUMN IF EXISTS inayat_sale_value,
  DROP COLUMN IF EXISTS inayat_sale_method,
  DROP COLUMN IF EXISTS actual_sales_rate;

DELETE FROM accounts
 WHERE code = '5200'
   AND NOT EXISTS (
     SELECT 1 FROM journal_lines jl WHERE jl.account_id = accounts.id
   );
