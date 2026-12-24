// v_bill_sales_lines falls back to the incoming item when it has no splits.
// Keep that fallback for older bills only when cash was actually booked
// beyond the explicit Naqad rows. Both aliases come from the calling query.
const soldLine = `(
  b.vehicle_id IS NULL
  OR bi.sale_rate IS NOT NULL
  OR bi.payment_type = 'credit'
  OR (b.status <> 'draft' AND b.cash_sales_total > COALESCE((
    SELECT SUM(s.amount)
    FROM vehicle_sale_splits s
    JOIN bill_items original ON original.id = s.bill_item_id
    WHERE original.bill_id = b.id AND s.purchaser_id IS NULL
  ), 0))
)`;

module.exports = { soldLine };
