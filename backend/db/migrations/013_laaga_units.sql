ALTER TABLE bills
  ADD COLUMN IF NOT EXISTS laaga_unit TEXT NOT NULL DEFAULT 'nag'
  CHECK (laaga_unit IN ('nag', 'kg', 'gram', 'crate', 'bag'));

INSERT INTO units (code, name)
VALUES ('gram', 'Grams')
ON CONFLICT (code) DO UPDATE SET name = EXCLUDED.name;
