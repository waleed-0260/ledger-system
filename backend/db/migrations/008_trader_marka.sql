ALTER TABLE traders
  ADD COLUMN IF NOT EXISTS marka TEXT;

CREATE INDEX IF NOT EXISTS idx_traders_marka_trgm
  ON traders USING gin (marka gin_trgm_ops);
