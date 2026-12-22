ALTER TABLE vehicle_incoming_items
  ADD COLUMN IF NOT EXISTS rate NUMERIC(12,2);
