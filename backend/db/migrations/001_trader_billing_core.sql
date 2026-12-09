CREATE EXTENSION IF NOT EXISTS pg_trgm;

CREATE SEQUENCE IF NOT EXISTS trader_code_seq START 1;
CREATE SEQUENCE IF NOT EXISTS bill_no_seq START 1;

-- Box 2
CREATE TABLE traders (
  id           BIGSERIAL PRIMARY KEY,
  trader_code  TEXT NOT NULL UNIQUE
               DEFAULT ('T-' || lpad(nextval('trader_code_seq')::text, 5, '0')),
  name         TEXT NOT NULL CHECK (length(btrim(name)) > 0),
  phone        TEXT,
  city         TEXT,
  address      TEXT,
  notes        TEXT,
  is_active    BOOLEAN NOT NULL DEFAULT TRUE,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_traders_name_trgm ON traders USING gin (name gin_trgm_ops);
CREATE INDEX idx_traders_phone ON traders (phone);

-- Box 3
CREATE TABLE bills (
  id            BIGSERIAL PRIMARY KEY,
  bill_no       TEXT NOT NULL UNIQUE
                DEFAULT ('B-' || lpad(nextval('bill_no_seq')::text, 6, '0')),
  trader_id     BIGINT NOT NULL REFERENCES traders(id),
  bill_date     DATE NOT NULL DEFAULT CURRENT_DATE,
  status        TEXT NOT NULL DEFAULT 'draft'
                CHECK (status IN ('draft', 'confirmed', 'cancelled')),
  gross_amount  NUMERIC(14,2) NOT NULL DEFAULT 0 CHECK (gross_amount >= 0),
  notes         TEXT,
  created_by    BIGINT,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_bills_trader ON bills (trader_id, bill_date DESC);
CREATE INDEX idx_bills_status ON bills (status, created_at DESC);

-- Box 4 (amount is computed by Postgres, so it can never disagree with qty x rate)
CREATE TABLE bill_items (
  id          BIGSERIAL PRIMARY KEY,
  bill_id     BIGINT NOT NULL REFERENCES bills(id) ON DELETE CASCADE,
  item_name   TEXT NOT NULL CHECK (length(btrim(item_name)) > 0),
  quantity    NUMERIC(14,3) NOT NULL CHECK (quantity > 0),
  unit        TEXT,
  rate        NUMERIC(14,2) NOT NULL CHECK (rate >= 0),
  amount      NUMERIC(14,2) GENERATED ALWAYS AS (round(quantity * rate, 2)) STORED,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_bill_items_bill ON bill_items (bill_id, id);

-- Cross-cutting: append-only audit trail
CREATE TABLE audit_log (
  id           BIGSERIAL PRIMARY KEY,
  entity_type  TEXT NOT NULL,
  entity_id    BIGINT NOT NULL,
  action       TEXT NOT NULL,          -- create | update | delete | recalculate | cancel
  old_data     JSONB,
  new_data     JSONB,
  actor_id     BIGINT,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_audit_entity ON audit_log (entity_type, entity_id, created_at DESC);

CREATE OR REPLACE FUNCTION audit_log_block_mutation() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'audit_log is append-only';
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_audit_log_append_only
  BEFORE UPDATE OR DELETE ON audit_log
  FOR EACH ROW EXECUTE FUNCTION audit_log_block_mutation();
