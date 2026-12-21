DROP TRIGGER IF EXISTS trg_expense_entries_append_only ON expense_entries;

DELETE FROM expense_entries
 WHERE category_id IN (
   SELECT id
     FROM expense_categories
    WHERE code IN ('bastoori', 'other')
 );

DELETE FROM expense_categories
 WHERE code IN ('bastoori', 'other');

UPDATE expense_categories
   SET name_en = CASE code
         WHEN 'commission' THEN 'Commission'
         WHEN 'munshiana' THEN 'Munshiana'
         WHEN 'mazdoori' THEN 'Mazdoori'
         WHEN 'laaga' THEN 'Laga'
         WHEN 'local_kiraaya' THEN 'Local Kiraya'
       END,
       name_ur = CASE code
         WHEN 'commission' THEN 'کمیشن'
         WHEN 'munshiana' THEN 'منشیانہ'
         WHEN 'mazdoori' THEN 'مزدوری'
         WHEN 'laaga' THEN 'لگا'
         WHEN 'local_kiraaya' THEN 'لوکل کرایہ'
       END,
       is_active = TRUE,
       sort_order = CASE code
         WHEN 'commission' THEN 10
         WHEN 'munshiana' THEN 20
         WHEN 'mazdoori' THEN 30
         WHEN 'laaga' THEN 40
         WHEN 'local_kiraaya' THEN 50
       END
 WHERE code IN ('commission', 'munshiana', 'mazdoori', 'laaga', 'local_kiraaya');

CREATE TRIGGER trg_expense_entries_append_only
  BEFORE UPDATE OR DELETE ON expense_entries
  FOR EACH ROW EXECUTE FUNCTION expense_entries_append_only();
