-- Reverses 014_vehicle_bill_support.sql.
-- Drops only objects introduced by 014. The legacy `vehicles.registration_no`
-- column and its unique index are retained because they predate this migration.
--
-- Apply manually (the bundled runner is forward-only):
--   psql "$DATABASE_URL" -f db/down/014_vehicle_bill_support.down.sql

BEGIN;

DROP INDEX IF EXISTS idx_stock_batches_vehicle;
DROP INDEX IF EXISTS idx_bill_items_purchaser;
DROP INDEX IF EXISTS idx_bill_items_bill_purchaser;
DROP INDEX IF EXISTS uq_bills_active_vehicle;
DROP INDEX IF EXISTS idx_bills_vehicle;
DROP INDEX IF EXISTS idx_vehicles_vehicle_number;
DROP INDEX IF EXISTS idx_vehicles_arrival_date;
DROP INDEX IF EXISTS idx_vehicles_status;
DROP INDEX IF EXISTS idx_vehicles_trader;

ALTER TABLE bill_items DROP CONSTRAINT IF EXISTS bill_items_credit_requires_purchaser;
ALTER TABLE bill_items DROP COLUMN IF EXISTS payment_type;
ALTER TABLE bill_items DROP COLUMN IF EXISTS purchaser_id;

ALTER TABLE bills DROP CONSTRAINT IF EXISTS chk_bills_nags_sold_total_nonneg;
ALTER TABLE bills DROP CONSTRAINT IF EXISTS chk_bills_credit_sales_total_nonneg;
ALTER TABLE bills DROP CONSTRAINT IF EXISTS chk_bills_cash_sales_total_nonneg;
ALTER TABLE bills DROP COLUMN IF EXISTS nags_sold_total;
ALTER TABLE bills DROP COLUMN IF EXISTS credit_sales_total;
ALTER TABLE bills DROP COLUMN IF EXISTS cash_sales_total;
ALTER TABLE bills DROP COLUMN IF EXISTS vehicle_id;

DROP INDEX IF EXISTS idx_vehicle_incoming_items_product;
DROP INDEX IF EXISTS idx_vehicle_incoming_items_vehicle;
DROP TABLE IF EXISTS vehicle_incoming_items;

DROP TRIGGER IF EXISTS trg_vehicles_sync_number ON vehicles;
DROP FUNCTION IF EXISTS vehicles_sync_number();

ALTER TABLE vehicles DROP CONSTRAINT IF EXISTS vehicles_vehicle_number_not_blank;
ALTER TABLE vehicles DROP CONSTRAINT IF EXISTS vehicles_status_check;
ALTER TABLE vehicles DROP COLUMN IF EXISTS updated_at;
ALTER TABLE vehicles DROP COLUMN IF EXISTS status;
ALTER TABLE vehicles DROP COLUMN IF EXISTS arrival_date;
ALTER TABLE vehicles DROP COLUMN IF EXISTS marka;
ALTER TABLE vehicles DROP COLUMN IF EXISTS vehicle_number;
ALTER TABLE vehicles DROP COLUMN IF EXISTS trader_id;

DELETE FROM deduction_types d
 USING vehicle_bill_seed_rows s
 WHERE s.entity = 'deduction_type'
   AND s.entity_id = d.id;

DELETE FROM accounts a
 USING vehicle_bill_seed_rows s
 WHERE s.entity = 'account'
   AND s.entity_id = a.id;

DROP TABLE IF EXISTS vehicle_bill_seed_rows;

DROP TYPE IF EXISTS bill_payment_type;

COMMIT;
