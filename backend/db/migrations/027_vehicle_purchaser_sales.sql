-- A split replaces a sale in reports only. The original item remains the
-- single source for stock movements, Inayat, deductions and trader documents.
CREATE TABLE IF NOT EXISTS vehicle_sale_splits (
  id BIGSERIAL PRIMARY KEY,
  bill_item_id BIGINT NOT NULL REFERENCES bill_items(id) ON DELETE CASCADE,
  purchaser_id BIGINT REFERENCES purchasers(id),
  quantity NUMERIC(14,3) NOT NULL CHECK (quantity > 0),
  rate NUMERIC(14,2) NOT NULL CHECK (rate >= 0),
  amount NUMERIC(14,2) NOT NULL CHECK (amount >= 0),
  CHECK (purchaser_id IS NULL OR amount > 0)
);

CREATE INDEX IF NOT EXISTS vehicle_sale_splits_item_idx ON vehicle_sale_splits(bill_item_id);

CREATE OR REPLACE VIEW v_bill_sales_lines AS
SELECT bi.bill_id, bi.id AS bill_item_id,
       CASE WHEN s.id IS NULL THEN bi.id ELSE -s.id END AS id,
       bi.product_id, bi.item_name, bi.unit,
       COALESCE(s.quantity, bi.quantity) AS quantity,
       s.rate AS sale_rate,
       COALESCE(s.amount, bi.displayed_sales_amount) AS displayed_sales_amount,
       CASE WHEN s.id IS NULL THEN bi.payment_type::text
            WHEN s.purchaser_id IS NULL THEN 'cash' ELSE 'credit' END AS payment_type,
       CASE WHEN s.id IS NULL THEN bi.purchaser_id ELSE s.purchaser_id END AS purchaser_id
  FROM bill_items bi
  LEFT JOIN vehicle_sale_splits s ON s.bill_item_id = bi.id;
