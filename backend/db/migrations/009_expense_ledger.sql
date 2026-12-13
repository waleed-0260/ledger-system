CREATE TABLE IF NOT EXISTS expense_categories (
  id          BIGSERIAL PRIMARY KEY,
  code        TEXT NOT NULL UNIQUE,
  name_en     TEXT NOT NULL,
  name_ur     TEXT NOT NULL,
  is_active   BOOLEAN NOT NULL DEFAULT TRUE,
  sort_order  INTEGER NOT NULL DEFAULT 0,
  created_by  BIGINT,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

INSERT INTO expense_categories (code, name_en, name_ur, is_active, sort_order)
VALUES
  ('commission', 'Commission', 'کمیشن', TRUE, 10),
  ('munshiana', 'Munshiana', 'منشیانہ', TRUE, 20),
  ('bastoori', 'Bastoori', 'بسٹری', TRUE, 30),
  ('mazdoori', 'Mazdoori', 'مزدوری', TRUE, 40),
  ('laaga', 'Laaga', 'لاگہ', TRUE, 50),
  ('local_kiraaya', 'Local Kiraaya', 'لوکل کرایہ', TRUE, 60),
  ('other', 'Other', 'دیگر', TRUE, 70)
ON CONFLICT (code) DO UPDATE SET
  name_en = EXCLUDED.name_en,
  name_ur = EXCLUDED.name_ur,
  is_active = EXCLUDED.is_active,
  sort_order = EXCLUDED.sort_order;

CREATE TABLE IF NOT EXISTS expense_entries (
  id                 BIGSERIAL PRIMARY KEY,
  entry_date         DATE NOT NULL,
  category_id        BIGINT NOT NULL REFERENCES expense_categories(id),
  amount             NUMERIC(14,2) NOT NULL DEFAULT 0 CHECK (amount >= 0),
  paid_to            TEXT,
  payment_method     TEXT NOT NULL DEFAULT 'cash'
                     CHECK (payment_method IN ('cash','bank')),
  bill_id            BIGINT REFERENCES bills(id),
  trader_id          BIGINT REFERENCES traders(id),
  vehicle_id         BIGINT,
  source_type        TEXT NOT NULL,
  source_id          BIGINT,
  entered_by         TEXT,
  notes              TEXT,
  is_reversal        BOOLEAN NOT NULL DEFAULT FALSE,
  reverses_entry_id  BIGINT REFERENCES expense_entries(id),
  opening_balance    NUMERIC(14,2) NOT NULL DEFAULT 0,
  closing_balance    NUMERIC(14,2) NOT NULL DEFAULT 0,
  created_by         BIGINT,
  created_at         TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (source_type, source_id, category_id)
);

CREATE INDEX IF NOT EXISTS idx_expense_entries_category_date_id
  ON expense_entries (category_id, entry_date, id);
CREATE INDEX IF NOT EXISTS idx_expense_entries_entry_date
  ON expense_entries (entry_date, id);
CREATE INDEX IF NOT EXISTS idx_expense_entries_source
  ON expense_entries (source_type, source_id);
CREATE INDEX IF NOT EXISTS idx_expense_entries_bill
  ON expense_entries (bill_id);

CREATE OR REPLACE FUNCTION expense_entries_append_only() RETURNS trigger AS $$
BEGIN
  IF COALESCE(current_setting('app.allow_expense_recalculate', TRUE), 'false') = 'true'
     AND TG_OP = 'UPDATE' THEN
    RETURN NEW;
  END IF;
  RAISE EXCEPTION 'expense_entries is append-only';
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_expense_entries_append_only ON expense_entries;
CREATE TRIGGER trg_expense_entries_append_only
  BEFORE UPDATE OR DELETE ON expense_entries
  FOR EACH ROW EXECUTE FUNCTION expense_entries_append_only();
