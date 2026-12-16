BEGIN;

ALTER TABLE stock_settings
  ADD COLUMN IF NOT EXISTS cycle_start_weekday SMALLINT NOT NULL DEFAULT 1;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
      FROM pg_constraint
     WHERE conname = 'stock_settings_cycle_start_weekday_check'
       AND conrelid = 'stock_settings'::regclass
  ) THEN
    ALTER TABLE stock_settings
      ADD CONSTRAINT stock_settings_cycle_start_weekday_check
      CHECK (cycle_start_weekday BETWEEN 0 AND 6);
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_bills_bill_date_status
  ON bills (bill_date, status);

-- Journal dates live on journal_entries; this index supports the account-to-entry join.
CREATE INDEX IF NOT EXISTS idx_journal_lines_account_entry
  ON journal_lines (account_id, entry_id);

COMMIT;
