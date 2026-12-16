BEGIN;

ALTER TABLE vehicle_incoming_items
  ADD COLUMN IF NOT EXISTS bill_id BIGINT REFERENCES bills(id);

CREATE INDEX IF NOT EXISTS idx_vehicle_incoming_items_bill
  ON vehicle_incoming_items (bill_id);

WITH single_bill_vehicles AS (
  SELECT vehicle_id, MIN(id) AS bill_id
    FROM bills
   WHERE vehicle_id IS NOT NULL
   GROUP BY vehicle_id
  HAVING COUNT(*) = 1
)
UPDATE vehicle_incoming_items vii
   SET bill_id = single_bill_vehicles.bill_id
  FROM single_bill_vehicles
 WHERE vii.vehicle_id = single_bill_vehicles.vehicle_id
   AND vii.bill_id IS NULL;

COMMIT;
