BEGIN;

DROP INDEX IF EXISTS idx_vehicle_incoming_items_bill;
ALTER TABLE vehicle_incoming_items DROP COLUMN IF EXISTS bill_id;

COMMIT;
