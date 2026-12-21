INSERT INTO accounts (code, name, type, is_system, is_active)
VALUES
  ('1000', 'Cash in Hand', 'asset', TRUE, TRUE),
  ('1100', 'Trader Receivable', 'asset', TRUE, TRUE),
  ('1200', 'Purchaser Receivable', 'asset', TRUE, TRUE),
  ('2000', 'Trader Payable', 'liability', TRUE, TRUE),
  ('2100', 'Labor Charges Payable', 'liability', FALSE, TRUE),
  ('2200', 'Freight Payable', 'liability', FALSE, TRUE),
  ('2300', 'Market Fee Payable', 'liability', FALSE, TRUE),
  ('4000', 'Goods Sold', 'income', TRUE, TRUE),
  ('4100', 'Commission Income', 'income', FALSE, TRUE),
  ('5000', 'Goods Purchased', 'expense', TRUE, TRUE),
  ('5200', 'Inayat Sale', 'expense', FALSE, TRUE),
  ('6100', 'Discount Allowed', 'expense', FALSE, TRUE)
ON CONFLICT (code) DO UPDATE
  SET is_active = TRUE;
