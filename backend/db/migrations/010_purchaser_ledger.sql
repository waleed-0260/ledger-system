CREATE TABLE IF NOT EXISTS purchasers (
  id           BIGSERIAL PRIMARY KEY,
  code         TEXT NOT NULL UNIQUE,
  name         TEXT NOT NULL CHECK (length(btrim(name)) > 0),
  phone        TEXT,
  address      TEXT,
  is_active    BOOLEAN NOT NULL DEFAULT TRUE,
  credit_limit NUMERIC(14,2),
  created_by   BIGINT,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE SEQUENCE IF NOT EXISTS purchaser_code_seq START 1;
CREATE SEQUENCE IF NOT EXISTS purchaser_receipt_seq START 1;

ALTER TABLE purchasers
  ALTER COLUMN code SET DEFAULT ('P-' || lpad(nextval('purchaser_code_seq')::text, 6, '0'));

CREATE TABLE IF NOT EXISTS purchaser_ledger_entries (
  id                BIGSERIAL PRIMARY KEY,
  entry_date        DATE NOT NULL,
  purchaser_id      BIGINT NOT NULL REFERENCES purchasers(id),
  bill_id           BIGINT REFERENCES bills(id),
  bill_no           TEXT,
  entry_type        TEXT NOT NULL CHECK (entry_type IN
                    ('sale','cash_received','partial_payment','credit_sale','adjustment','return_refund')),
  description       TEXT,
  debit             NUMERIC(14,2) NOT NULL DEFAULT 0 CHECK (debit >= 0),
  credit            NUMERIC(14,2) NOT NULL DEFAULT 0 CHECK (credit >= 0),
  opening_balance   NUMERIC(14,2) NOT NULL DEFAULT 0,
  closing_balance   NUMERIC(14,2) NOT NULL DEFAULT 0,
  payment_status    TEXT NOT NULL CHECK (payment_status IN ('paid','partial','credit')),
  source_type       TEXT NOT NULL,
  source_id         BIGINT,
  is_reversal       BOOLEAN NOT NULL DEFAULT FALSE,
  reverses_entry_id BIGINT REFERENCES purchaser_ledger_entries(id),
  notes             TEXT,
  created_by        BIGINT,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (source_type, source_id, entry_type),
  CHECK ((debit > 0 AND credit = 0) OR (credit > 0 AND debit = 0))
);

ALTER TABLE bills
  ADD COLUMN IF NOT EXISTS purchaser_id BIGINT REFERENCES purchasers(id);

CREATE INDEX IF NOT EXISTS idx_purchasers_name
  ON purchasers (name);
CREATE INDEX IF NOT EXISTS idx_purchaser_entries_account_date_id
  ON purchaser_ledger_entries (purchaser_id, entry_date, id);
CREATE INDEX IF NOT EXISTS idx_purchaser_entries_entry_date
  ON purchaser_ledger_entries (entry_date, id);
CREATE INDEX IF NOT EXISTS idx_purchaser_entries_source
  ON purchaser_ledger_entries (source_type, source_id);

CREATE OR REPLACE FUNCTION purchaser_ledger_append_only() RETURNS trigger AS $$
BEGIN
  IF COALESCE(current_setting('app.allow_purchaser_recalculate', TRUE), 'false') = 'true'
     AND TG_OP = 'UPDATE' THEN
    RETURN NEW;
  END IF;
  RAISE EXCEPTION 'purchaser_ledger_entries is append-only';
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_purchaser_ledger_append_only ON purchaser_ledger_entries;
CREATE TRIGGER trg_purchaser_ledger_append_only
  BEFORE UPDATE OR DELETE ON purchaser_ledger_entries
  FOR EACH ROW EXECUTE FUNCTION purchaser_ledger_append_only();

CREATE OR REPLACE VIEW v_cash_book_lines AS
SELECT jl.id                        AS line_id,
       je.id                        AS entry_id,
       je.entry_no,
       je.entry_date,
       je.source_type,
       p.id                         AS payment_id,
       p.payment_no,
       p.bill_id,
       p.direction,
       p.trader_id,
       t.name                       AS trader_name,
       p.reference,
       je.description,
       CASE WHEN jl.debit  > 0 THEN jl.debit  ELSE 0 END::numeric(14,2) AS cash_in,
       CASE WHEN jl.credit > 0 THEN jl.credit ELSE 0 END::numeric(14,2) AS cash_out,
       SUM(jl.debit - jl.credit) OVER (
         ORDER BY je.entry_date, je.id, jl.id
         ROWS BETWEEN UNBOUNDED PRECEDING AND CURRENT ROW
       )::numeric(14,2)            AS running_balance
FROM journal_lines jl
JOIN journal_entries je ON je.id = jl.entry_id
JOIN accounts a         ON a.id = jl.account_id
LEFT JOIN payments p    ON je.source_type = 'payment' AND p.id = je.source_id
LEFT JOIN traders t     ON t.id = p.trader_id
WHERE a.code = '1000';