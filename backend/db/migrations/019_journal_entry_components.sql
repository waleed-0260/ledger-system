BEGIN;

ALTER TABLE journal_lines DROP CONSTRAINT IF EXISTS chk_journal_lines_component;

ALTER TABLE journal_lines
  ADD CONSTRAINT chk_journal_lines_component
  CHECK (
    entry_component IS NULL
    OR entry_component IN (
      'ACTUAL_SALES',
      'CASH_SALES',
      'DEDUCTIONS',
      'INAYAT_SALE',
      'PURCHASER_CREDIT_SALES',
      'TOTAL_SALES_SHOWN',
      'TRADER_PAYABLE'
    )
  );

COMMIT;
