INSERT INTO accounts (code, name, type, is_system, is_active)
VALUES
  ('1000', 'Cash in Hand', 'asset', TRUE, TRUE),
  ('1100', 'Trader Receivable', 'asset', TRUE, TRUE),
  ('1200', 'Purchaser Receivable', 'asset', TRUE, TRUE),
  ('2000', 'Trader Payable', 'liability', TRUE, TRUE),
  ('2100', 'Labor Charges Payable', 'liability', FALSE, TRUE),
  ('2200', 'Freight Payable', 'liability', FALSE, TRUE),
  ('2300', 'Market Fee Payable', 'liability', FALSE, TRUE),
  ('3000', 'Opening Balance Equity', 'equity', TRUE, TRUE),
  ('4000', 'Goods Sold', 'income', TRUE, TRUE),
  ('4100', 'Commission Income', 'income', FALSE, TRUE),
  ('5000', 'Goods Purchased', 'expense', TRUE, TRUE),
  ('5200', 'Inayat Sale', 'expense', FALSE, TRUE),
  ('6100', 'Discount Allowed', 'expense', FALSE, TRUE)
ON CONFLICT (code) DO UPDATE
  SET is_active = TRUE WHERE NOT accounts.is_active;

INSERT INTO deduction_types (name, direction, account_id, default_calc_method)
SELECT v.name, v.direction, a.id, v.method
FROM (VALUES
  ('Commission','payable_to_trader','4100','percent'),
  ('Labor','payable_to_trader','2100','fixed'),
  ('Freight','payable_to_trader','2200','fixed'),
  ('Market Fee','payable_to_trader','2300','percent'),
  ('Discount','receivable_from_trader','6100','fixed'),
  ('Mazdoori','payable_to_trader','2100','fixed'),
  ('Kiraya','payable_to_trader','2200','fixed'),
  ('Local Kiraya','payable_to_trader','2200','fixed'),
  ('Munshiana','payable_to_trader','2300','fixed')
) AS v(name, direction, code, method)
JOIN accounts a ON a.code = v.code
ON CONFLICT (name, direction) DO UPDATE
  SET is_active = TRUE WHERE NOT deduction_types.is_active;

INSERT INTO expense_categories (code, name_en, name_ur, is_active, sort_order)
VALUES
  ('commission', 'Commission', 'کمیشن', TRUE, 10),
  ('munshiana', 'Munshiana', 'منشیانہ', TRUE, 20),
  ('mazdoori', 'Mazdoori', 'مزدوری', TRUE, 30),
  ('laaga', 'Laga', 'لگا', TRUE, 40),
  ('local_kiraaya', 'Local Kiraya', 'لوکل کرایہ', TRUE, 50)
ON CONFLICT (code) DO UPDATE
  SET is_active = TRUE WHERE NOT expense_categories.is_active;