-- 014_vehicle_bill_support.sql
-- Vehicle-wise bill support (schema/migration only).
--
-- Forward migration applied by db/migrate.js. A reversible DOWN script is
-- provided as 014_vehicle_bill_support.down.sql.
--
-- Notes:
--   - The legacy `vehicles` table (011_stock_ledger.sql) is evolved in place
--     to keep stock receiving/batches and their FKs valid.
--   - All existing bills/bill_items remain valid: new columns are nullable or
--     defaulted, and constraints are written to accept legacy rows.

BEGIN;

-- ============================================================
-- 1) Vehicles
-- ============================================================
CREATE TABLE IF NOT EXISTS vehicles (
  id              BIGSERIAL PRIMARY KEY,
  trader_id       BIGINT REFERENCES traders(id),
  registration_no TEXT UNIQUE,
  vehicle_number  TEXT NOT NULL,
  marka           TEXT,
  arrival_date    DATE NOT NULL DEFAULT CURRENT_DATE,
  status          TEXT NOT NULL DEFAULT 'open',
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE vehicles
  ADD COLUMN IF NOT EXISTS trader_id BIGINT REFERENCES traders(id),
  ADD COLUMN IF NOT EXISTS vehicle_number TEXT,
  ADD COLUMN IF NOT EXISTS marka TEXT,
  ADD COLUMN IF NOT EXISTS arrival_date DATE NOT NULL DEFAULT CURRENT_DATE,
  ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'open',
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT now();

-- Backfill vehicle_number for legacy rows that only had registration_no.
UPDATE vehicles
   SET vehicle_number = registration_no
 WHERE vehicle_number IS NULL
   AND registration_no IS NOT NULL;

UPDATE vehicles
   SET vehicle_number = 'VH-' || id::text
 WHERE vehicle_number IS NULL;

ALTER TABLE vehicles
  ALTER COLUMN vehicle_number SET NOT NULL;

-- Old stock code inserts registration_no only. New bill code uses
-- vehicle_number. A trigger keeps both identifiers in sync so either path
-- creates a complete row.
CREATE OR REPLACE FUNCTION vehicles_sync_number() RETURNS trigger AS $$
BEGIN
  IF NEW.vehicle_number IS NULL AND NEW.registration_no IS NOT NULL THEN
    NEW.vehicle_number := NEW.registration_no;
  END IF;
  IF NEW.registration_no IS NULL AND NEW.vehicle_number IS NOT NULL THEN
    NEW.registration_no := NEW.vehicle_number;
  END IF;
  IF TG_OP = 'UPDATE' THEN
    NEW.updated_at := now();
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_vehicles_sync_number ON vehicles;
CREATE TRIGGER trg_vehicles_sync_number
  BEFORE INSERT OR UPDATE ON vehicles
  FOR EACH ROW EXECUTE FUNCTION vehicles_sync_number();

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'vehicles_status_check') THEN
    ALTER TABLE vehicles ADD CONSTRAINT vehicles_status_check
      CHECK (status IN ('open', 'billed', 'void'));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'vehicles_vehicle_number_not_blank') THEN
    ALTER TABLE vehicles ADD CONSTRAINT vehicles_vehicle_number_not_blank
      CHECK (length(btrim(vehicle_number)) > 0);
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_vehicles_trader        ON vehicles (trader_id);
CREATE INDEX IF NOT EXISTS idx_vehicles_status        ON vehicles (status);
CREATE INDEX IF NOT EXISTS idx_vehicles_arrival_date  ON vehicles (arrival_date DESC);
CREATE INDEX IF NOT EXISTS idx_vehicles_vehicle_number ON vehicles (vehicle_number);

-- ============================================================
-- 2) Vehicle incoming items
-- ============================================================
CREATE TABLE IF NOT EXISTS vehicle_incoming_items (
  id         BIGSERIAL PRIMARY KEY,
  vehicle_id BIGINT NOT NULL REFERENCES vehicles(id) ON DELETE CASCADE,
  product_id BIGINT REFERENCES products(id),
  item_name  TEXT NOT NULL CHECK (length(btrim(item_name)) > 0),
  unit       TEXT NOT NULL,
  quantity   NUMERIC(14,3) NOT NULL CHECK (quantity > 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_vehicle_incoming_items_vehicle
  ON vehicle_incoming_items (vehicle_id);
CREATE INDEX IF NOT EXISTS idx_vehicle_incoming_items_product
  ON vehicle_incoming_items (product_id);

-- ============================================================
-- 3) Bills: vehicle link + sales totals
-- ============================================================
ALTER TABLE bills
  ADD COLUMN IF NOT EXISTS vehicle_id BIGINT REFERENCES vehicles(id),
  ADD COLUMN IF NOT EXISTS cash_sales_total NUMERIC(14,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS credit_sales_total NUMERIC(14,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS nags_sold_total NUMERIC(14,2) NOT NULL DEFAULT 0;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_bills_cash_sales_total_nonneg') THEN
    ALTER TABLE bills ADD CONSTRAINT chk_bills_cash_sales_total_nonneg
      CHECK (cash_sales_total >= 0);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_bills_credit_sales_total_nonneg') THEN
    ALTER TABLE bills ADD CONSTRAINT chk_bills_credit_sales_total_nonneg
      CHECK (credit_sales_total >= 0);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_bills_nags_sold_total_nonneg') THEN
    ALTER TABLE bills ADD CONSTRAINT chk_bills_nags_sold_total_nonneg
      CHECK (nags_sold_total >= 0);
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_bills_vehicle ON bills (vehicle_id);

-- One active bill per vehicle. Cancelled/void bills are excluded so a vehicle
-- can be re-billed after voiding.
CREATE UNIQUE INDEX IF NOT EXISTS uq_bills_active_vehicle
  ON bills (vehicle_id)
  WHERE vehicle_id IS NOT NULL
    AND status NOT IN ('void', 'cancelled');

-- ============================================================
-- 4) Bill items: purchaser + payment type
-- ============================================================
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'bill_payment_type') THEN
    CREATE TYPE bill_payment_type AS ENUM ('cash', 'credit');
  END IF;
END $$;

ALTER TABLE bill_items
  ADD COLUMN IF NOT EXISTS purchaser_id BIGINT REFERENCES purchasers(id),
  ADD COLUMN IF NOT EXISTS payment_type bill_payment_type;

-- Legacy rows have payment_type NULL; NULL is valid. A credit line requires a
-- purchaser, cash lines may omit one.
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'bill_items_credit_requires_purchaser') THEN
    ALTER TABLE bill_items ADD CONSTRAINT bill_items_credit_requires_purchaser
      CHECK (payment_type IS NULL
             OR payment_type <> 'credit'
             OR purchaser_id IS NOT NULL);
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_bill_items_bill_purchaser
  ON bill_items (bill_id, purchaser_id);
CREATE INDEX IF NOT EXISTS idx_bill_items_purchaser
  ON bill_items (purchaser_id);

-- ============================================================
-- 5) Stock batch vehicle link
-- ============================================================
-- 011 already created stock_batches.vehicle_id; ADD IF NOT EXISTS keeps this
-- migration standalone for partially migrated databases.
ALTER TABLE stock_batches
  ADD COLUMN IF NOT EXISTS vehicle_id BIGINT REFERENCES vehicles(id);

CREATE INDEX IF NOT EXISTS idx_stock_batches_vehicle
  ON stock_batches (vehicle_id);

-- ============================================================
-- 6) Seed deduction types + Purchaser Receivable account
-- ============================================================
-- Track rows inserted here so the down migration removes only what it added.
CREATE TABLE IF NOT EXISTS vehicle_bill_seed_rows (
  entity    TEXT NOT NULL,
  entity_id BIGINT NOT NULL,
  PRIMARY KEY (entity, entity_id)
);

-- All seeded deduction types use direction payable_to_trader. Commission is
-- already seeded by 002; it is verified here without changing its settings.
WITH inserted AS (
  INSERT INTO deduction_types (name, direction, account_id, default_calc_method, default_value, is_active)
  SELECT v.name, 'payable_to_trader', a.id, 'fixed', NULL, TRUE
    FROM (VALUES
          ('Mazdoori',     '2100'),
          ('Kiraya',       '2200'),
          ('Local Kiraya', '2200'),
          ('Munshiana',    '2300')
         ) AS v(name, account_code)
    JOIN accounts a ON a.code = v.account_code
  ON CONFLICT (name, direction) DO NOTHING
  RETURNING id
)
INSERT INTO vehicle_bill_seed_rows (entity, entity_id)
SELECT 'deduction_type', id FROM inserted;

WITH inserted AS (
  INSERT INTO deduction_types (name, direction, account_id, default_calc_method, default_value, is_active)
  SELECT 'Commission', 'payable_to_trader', a.id, 'percent', NULL, TRUE
    FROM accounts a
   WHERE a.code = '4100'
  ON CONFLICT (name, direction) DO NOTHING
  RETURNING id
)
INSERT INTO vehicle_bill_seed_rows (entity, entity_id)
SELECT 'deduction_type', id FROM inserted;

WITH inserted AS (
  INSERT INTO accounts (code, name, type, is_system, is_active)
  VALUES ('1200', 'Purchaser Receivable', 'asset', TRUE, TRUE)
  ON CONFLICT (code) DO NOTHING
  RETURNING id
)
INSERT INTO vehicle_bill_seed_rows (entity, entity_id)
SELECT 'account', id FROM inserted;

UPDATE accounts
   SET name = EXCLUDED.name,
       type = EXCLUDED.type,
       is_active = TRUE
  FROM (SELECT 'Purchaser Receivable'::text AS name, 'asset'::text AS type) AS EXCLUDED
 WHERE code = '1200';

COMMIT;
