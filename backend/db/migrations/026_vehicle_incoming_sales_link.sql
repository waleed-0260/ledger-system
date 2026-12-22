ALTER TABLE vehicle_incoming_items
  ADD COLUMN IF NOT EXISTS bill_item_id BIGINT REFERENCES bill_items(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_vehicle_incoming_items_bill_item
  ON vehicle_incoming_items (bill_item_id);
