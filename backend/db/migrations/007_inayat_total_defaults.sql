-- Empty draft bills have no sales yet; initialize the parallel totals to zero.
ALTER TABLE bills
  ALTER COLUMN actual_sales_total SET DEFAULT 0,
  ALTER COLUMN displayed_sales_total SET DEFAULT 0;
