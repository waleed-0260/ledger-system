ALTER TABLE purchaser_ledger_entries ADD COLUMN IF NOT EXISTS slip_no TEXT;

CREATE INDEX IF NOT EXISTS idx_purchaser_entries_slip_no
  ON purchaser_ledger_entries (purchaser_id, slip_no)
  WHERE slip_no IS NOT NULL;
