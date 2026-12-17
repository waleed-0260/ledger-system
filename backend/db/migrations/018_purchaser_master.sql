-- 018_purchaser_master.sql
-- Add missing purchaser master fields.

CREATE SEQUENCE IF NOT EXISTS purchaser_buyer_number_seq START 1;

ALTER TABLE purchasers
  ADD COLUMN IF NOT EXISTS buyer_number TEXT,
  ADD COLUMN IF NOT EXISTS default_payment_type TEXT NOT NULL DEFAULT 'credit',
  ADD COLUMN IF NOT EXISTS notes TEXT,
  ADD COLUMN IF NOT EXISTS opening_balance NUMERIC(14,2) NOT NULL DEFAULT 0;

UPDATE purchasers SET buyer_number = code
 WHERE buyer_number IS NULL OR buyer_number = '';

ALTER TABLE purchasers ALTER COLUMN buyer_number SET DEFAULT '';

CREATE UNIQUE INDEX IF NOT EXISTS uq_purchasers_buyer_number
  ON purchasers (buyer_number) WHERE buyer_number <> '';

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'purchasers_default_payment_type_check'
  ) THEN
    ALTER TABLE purchasers ADD CONSTRAINT purchasers_default_payment_type_check
      CHECK (default_payment_type IN ('cash','credit'));
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'purchasers_opening_balance_check'
  ) THEN
    ALTER TABLE purchasers ADD CONSTRAINT purchasers_opening_balance_check
      CHECK (opening_balance >= 0);
  END IF;
END $$;

-- Allow opening ledger entries.
ALTER TABLE purchaser_ledger_entries DROP CONSTRAINT IF EXISTS purchaser_ledger_entries_entry_type_check;
ALTER TABLE purchaser_ledger_entries
  ADD CONSTRAINT purchaser_ledger_entries_entry_type_check
  CHECK (entry_type IN ('sale','cash_received','partial_payment','credit_sale','adjustment','return_refund','opening'));

-- Seed Opening Balance Equity account if missing.
INSERT INTO accounts (code, name, type, is_system, is_active)
VALUES ('3000', 'Opening Balance Equity', 'equity', TRUE, TRUE)
ON CONFLICT (code) DO NOTHING;

CREATE INDEX IF NOT EXISTS idx_purchasers_phone ON purchasers (phone);
CREATE INDEX IF NOT EXISTS idx_purchasers_active ON purchasers (is_active);
