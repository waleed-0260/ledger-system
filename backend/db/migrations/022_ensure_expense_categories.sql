INSERT INTO expense_categories (code, name_en, name_ur, is_active, sort_order)
VALUES
  ('commission', 'Commission', 'Commission', TRUE, 10),
  ('munshiana', 'Munshiana', 'Munshiana', TRUE, 20),
  ('mazdoori', 'Mazdoori', 'Mazdoori', TRUE, 30),
  ('laaga', 'Laga', 'Laga', TRUE, 40),
  ('local_kiraaya', 'Local Kiraya', 'Local Kiraya', TRUE, 50)
ON CONFLICT (code) DO UPDATE
  SET name_en = EXCLUDED.name_en,
      name_ur = EXCLUDED.name_ur,
      is_active = TRUE,
      sort_order = EXCLUDED.sort_order;
