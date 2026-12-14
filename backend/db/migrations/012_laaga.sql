ALTER TABLE bills
  ADD COLUMN IF NOT EXISTS laaga_enabled BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS laaga_rate NUMERIC(10,2) NOT NULL DEFAULT 10 CHECK (laaga_rate >= 0),
  ADD COLUMN IF NOT EXISTS laaga_amount NUMERIC(14,2) NOT NULL DEFAULT 0 CHECK (laaga_amount >= 0);

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
      FROM pg_constraint
     WHERE conname = 'laaga_zero_when_disabled'
       AND conrelid = 'bills'::regclass
  ) THEN
    ALTER TABLE bills
      ADD CONSTRAINT laaga_zero_when_disabled
      CHECK (laaga_enabled OR laaga_amount = 0);
  END IF;
END
$$;

INSERT INTO expense_categories (code, name_en, name_ur, is_active, sort_order)
VALUES ('laaga', 'Laaga', 'لاگا', TRUE, 50)
ON CONFLICT (code) DO UPDATE SET
  name_en = EXCLUDED.name_en,
  name_ur = EXCLUDED.name_ur,
  is_active = EXCLUDED.is_active,
  sort_order = EXCLUDED.sort_order;
