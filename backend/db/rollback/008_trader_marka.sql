DROP INDEX IF EXISTS idx_traders_marka_trgm;
ALTER TABLE traders DROP COLUMN IF EXISTS marka;
