CREATE SEQUENCE IF NOT EXISTS product_code_seq START 1;
CREATE SEQUENCE IF NOT EXISTS stock_receiving_no_seq START 1;

CREATE TABLE IF NOT EXISTS units (
  id         BIGSERIAL PRIMARY KEY,
  code       TEXT NOT NULL UNIQUE,
  name       TEXT NOT NULL
);

INSERT INTO units (code, name)
VALUES ('nag', 'Nags'), ('kg', 'Kilograms'), ('crate', 'Crates'), ('bag', 'Bags')
ON CONFLICT (code) DO UPDATE SET name = EXCLUDED.name;

CREATE TABLE IF NOT EXISTS products (
  id                 BIGSERIAL PRIMARY KEY,
  code               TEXT NOT NULL UNIQUE
                     DEFAULT ('PR-' || lpad(nextval('product_code_seq')::text, 6, '0')),
  name_en            TEXT NOT NULL CHECK (length(btrim(name_en)) > 0),
  name_ur            TEXT,
  category           TEXT,
  default_unit_id    BIGINT NOT NULL REFERENCES units(id),
  low_stock_threshold NUMERIC(14,3) CHECK (low_stock_threshold IS NULL OR low_stock_threshold >= 0),
  is_active          BOOLEAN NOT NULL DEFAULT TRUE,
  created_by         BIGINT,
  created_at         TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at         TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS vehicles (
  id              BIGSERIAL PRIMARY KEY,
  registration_no TEXT NOT NULL UNIQUE,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS stock_receivings (
  id           BIGSERIAL PRIMARY KEY,
  receiving_no TEXT NOT NULL UNIQUE,
  trader_id    BIGINT NOT NULL REFERENCES traders(id),
  vehicle_id   BIGINT REFERENCES vehicles(id),
  received_date DATE NOT NULL,
  notes        TEXT,
  created_by   BIGINT,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS stock_batches (
  id            BIGSERIAL PRIMARY KEY,
  product_id    BIGINT NOT NULL REFERENCES products(id),
  trader_id     BIGINT NOT NULL REFERENCES traders(id),
  vehicle_id    BIGINT REFERENCES vehicles(id),
  receiving_id  BIGINT NOT NULL REFERENCES stock_receivings(id),
  receiving_no  TEXT NOT NULL,
  received_date DATE NOT NULL,
  unit_id       BIGINT NOT NULL REFERENCES units(id),
  qty_received  NUMERIC(14,3) NOT NULL CHECK (qty_received > 0),
  qty_remaining NUMERIC(14,3) NOT NULL CHECK (qty_remaining >= 0),
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS stock_adjustments (
  id         BIGSERIAL PRIMARY KEY,
  product_id BIGINT NOT NULL REFERENCES products(id),
  entry_date DATE NOT NULL,
  direction  TEXT NOT NULL CHECK (direction IN ('increase','decrease')),
  quantity   NUMERIC(14,3) NOT NULL CHECK (quantity > 0),
  reason     TEXT NOT NULL CHECK (length(btrim(reason)) >= 5),
  created_by BIGINT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS stock_ledger_entries (
  id                BIGSERIAL PRIMARY KEY,
  entry_date        DATE NOT NULL,
  product_id        BIGINT NOT NULL REFERENCES products(id),
  batch_id          BIGINT REFERENCES stock_batches(id),
  trader_id         BIGINT REFERENCES traders(id),
  vehicle_id        BIGINT REFERENCES vehicles(id),
  receiving_no      TEXT,
  unit_id           BIGINT NOT NULL REFERENCES units(id),
  entry_type        TEXT NOT NULL CHECK (entry_type IN
                    ('opening','receive','sale','return_to_supplier','buyer_return','adjustment')),
  stock_in          NUMERIC(14,3) NOT NULL DEFAULT 0 CHECK (stock_in >= 0),
  stock_out         NUMERIC(14,3) NOT NULL DEFAULT 0 CHECK (stock_out >= 0),
  returned          NUMERIC(14,3) NOT NULL DEFAULT 0 CHECK (returned >= 0),
  opening_stock     NUMERIC(14,3) NOT NULL DEFAULT 0,
  closing_stock     NUMERIC(14,3) NOT NULL DEFAULT 0,
  bill_id           BIGINT REFERENCES bills(id),
  bill_item_id      BIGINT REFERENCES bill_items(id),
  source_type       TEXT NOT NULL,
  source_id         BIGINT,
  is_reversal       BOOLEAN NOT NULL DEFAULT FALSE,
  reverses_entry_id BIGINT REFERENCES stock_ledger_entries(id),
  notes             TEXT,
  created_by        BIGINT,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (
    (stock_in > 0 AND stock_out = 0 AND returned = 0) OR
    (stock_out > 0 AND stock_in = 0 AND returned = 0) OR
    (returned > 0 AND stock_in = 0 AND stock_out = 0)
  ),
  CHECK (
    (entry_type IN ('opening','receive') AND stock_in > 0) OR
    (entry_type = 'sale' AND stock_out > 0) OR
    (entry_type IN ('return_to_supplier','buyer_return') AND returned > 0) OR
    (entry_type = 'adjustment' AND (stock_in > 0 OR stock_out > 0))
  )
);

ALTER TABLE bill_items
  ADD COLUMN IF NOT EXISTS product_id BIGINT REFERENCES products(id);

CREATE TABLE IF NOT EXISTS unit_conversions (
  id           BIGSERIAL PRIMARY KEY,
  product_id   BIGINT NOT NULL REFERENCES products(id),
  from_unit_id BIGINT NOT NULL REFERENCES units(id),
  to_unit_id   BIGINT NOT NULL REFERENCES units(id),
  factor       NUMERIC(14,6) NOT NULL CHECK (factor > 0),
  UNIQUE (product_id, from_unit_id, to_unit_id),
  CHECK (from_unit_id <> to_unit_id)
);

CREATE TABLE IF NOT EXISTS stock_settings (
  id                  BOOLEAN PRIMARY KEY DEFAULT TRUE CHECK (id),
  allow_negative_stock BOOLEAN NOT NULL DEFAULT FALSE,
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT now()
);

INSERT INTO stock_settings (id, allow_negative_stock)
VALUES (TRUE, FALSE)
ON CONFLICT (id) DO NOTHING;

CREATE INDEX IF NOT EXISTS idx_products_active_name
  ON products (is_active, name_en);
CREATE INDEX IF NOT EXISTS idx_stock_batches_product_fifo
  ON stock_batches (product_id, received_date, id);
CREATE INDEX IF NOT EXISTS idx_stock_batches_trader
  ON stock_batches (trader_id, product_id);
CREATE INDEX IF NOT EXISTS idx_stock_ledger_product_date_id
  ON stock_ledger_entries (product_id, entry_date, id);
CREATE INDEX IF NOT EXISTS idx_stock_ledger_batch_date_id
  ON stock_ledger_entries (batch_id, entry_date, id);
CREATE INDEX IF NOT EXISTS idx_stock_ledger_source
  ON stock_ledger_entries (source_type, source_id);
CREATE INDEX IF NOT EXISTS idx_stock_ledger_bill
  ON stock_ledger_entries (bill_id);
CREATE UNIQUE INDEX IF NOT EXISTS idx_stock_ledger_single_reversal
  ON stock_ledger_entries (reverses_entry_id)
  WHERE reverses_entry_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_bill_items_product
  ON bill_items (product_id)
  WHERE product_id IS NOT NULL;

CREATE OR REPLACE FUNCTION stock_ledger_append_only() RETURNS trigger AS $$
BEGIN
  IF TG_OP = 'UPDATE'
     AND COALESCE(current_setting('app.allow_stock_recalculate', TRUE), 'false') = 'true' THEN
    RETURN NEW;
  END IF;
  RAISE EXCEPTION 'stock_ledger_entries is append-only';
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_stock_ledger_append_only ON stock_ledger_entries;
CREATE TRIGGER trg_stock_ledger_append_only
  BEFORE UPDATE OR DELETE ON stock_ledger_entries
  FOR EACH ROW EXECUTE FUNCTION stock_ledger_append_only();
