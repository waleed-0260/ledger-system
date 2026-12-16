-- Allow one bill sale posting per purchaser while retaining idempotency
-- across each purchaser's bill ledger entry.
ALTER TABLE purchaser_ledger_entries
  DROP CONSTRAINT IF EXISTS purchaser_ledger_entries_source_type_source_id_entry_type_key;

CREATE UNIQUE INDEX IF NOT EXISTS uq_purchaser_ledger_source_purchaser_entry
  ON purchaser_ledger_entries
    (source_type, source_id, purchaser_id, entry_type);
