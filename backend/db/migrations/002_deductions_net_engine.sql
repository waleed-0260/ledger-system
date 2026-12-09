-- ===== Bills: direction, totals, confirm/void metadata =====
ALTER TABLE bills
  ADD COLUMN direction        TEXT NOT NULL DEFAULT 'payable_to_trader'
        CHECK (direction IN ('payable_to_trader', 'receivable_from_trader')),
  ADD COLUMN total_deductions NUMERIC(14,2) NOT NULL DEFAULT 0 CHECK (total_deductions >= 0),
  ADD COLUMN net_amount       NUMERIC(14,2) NOT NULL DEFAULT 0,
  ADD COLUMN confirmed_at     TIMESTAMPTZ,
  ADD COLUMN confirmed_by     BIGINT,
  ADD COLUMN voided_at        TIMESTAMPTZ,
  ADD COLUMN void_reason      TEXT;

-- Voided bills stay in the books as void (the reversal entry carries the change).
ALTER TABLE bills DROP CONSTRAINT IF EXISTS bills_status_check;
ALTER TABLE bills
  ADD CONSTRAINT bills_status_check
  CHECK (status IN ('draft', 'confirmed', 'cancelled', 'void'));

-- ===== Chart of accounts =====
CREATE TABLE accounts (
  id         BIGSERIAL PRIMARY KEY,
  code       TEXT NOT NULL UNIQUE,
  name       TEXT NOT NULL,
  type       TEXT NOT NULL CHECK (type IN ('asset','liability','equity','income','expense')),
  is_system  BOOLEAN NOT NULL DEFAULT FALSE,
  is_active  BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

INSERT INTO accounts (code, name, type, is_system) VALUES
  ('1000', 'Cash in Hand',          'asset',     TRUE),   -- used by the payments step
  ('1100', 'Trader Receivable',     'asset',     TRUE),
  ('2000', 'Trader Payable',        'liability', TRUE),
  ('2100', 'Labor Charges Payable', 'liability', FALSE),
  ('2200', 'Freight Payable',       'liability', FALSE),
  ('2300', 'Market Fee Payable',    'liability', FALSE),
  ('4000', 'Goods Sold',            'income',    TRUE),
  ('4100', 'Commission Income',     'income',    FALSE),
  ('5000', 'Goods Purchased',       'expense',   TRUE),
  ('6100', 'Discount Allowed',      'expense',   FALSE);

-- ===== Deduction types (Box 6) =====
CREATE TABLE deduction_types (
  id                  BIGSERIAL PRIMARY KEY,
  name                TEXT NOT NULL,
  direction           TEXT NOT NULL CHECK (direction IN ('payable_to_trader','receivable_from_trader')),
  account_id          BIGINT NOT NULL REFERENCES accounts(id),
  default_calc_method TEXT NOT NULL DEFAULT 'fixed' CHECK (default_calc_method IN ('fixed','percent')),
  default_value       NUMERIC(14,4) CHECK (default_value IS NULL OR default_value >= 0),
  is_active           BOOLEAN NOT NULL DEFAULT TRUE,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (name, direction)
);

INSERT INTO deduction_types (name, direction, account_id, default_calc_method)
SELECT v.name, v.direction, a.id, v.method
FROM (VALUES
  ('Commission', 'payable_to_trader',     '4100', 'percent'),
  ('Labor',      'payable_to_trader',     '2100', 'fixed'),
  ('Freight',    'payable_to_trader',     '2200', 'fixed'),
  ('Market Fee', 'payable_to_trader',     '2300', 'percent'),
  ('Discount',   'receivable_from_trader','6100', 'fixed')
) AS v(name, direction, code, method)
JOIN accounts a ON a.code = v.code;

CREATE TABLE bill_deductions (
  id                BIGSERIAL PRIMARY KEY,
  bill_id           BIGINT NOT NULL REFERENCES bills(id) ON DELETE CASCADE,
  deduction_type_id BIGINT NOT NULL REFERENCES deduction_types(id),
  calc_method       TEXT NOT NULL CHECK (calc_method IN ('fixed','percent')),
  value             NUMERIC(14,4) NOT NULL CHECK (value >= 0),
  amount            NUMERIC(14,2) NOT NULL DEFAULT 0 CHECK (amount >= 0),  -- always set by recalculateBill()
  note              TEXT,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (calc_method <> 'percent' OR value <= 100)
);
CREATE INDEX idx_bill_deductions_bill ON bill_deductions (bill_id, id);

-- ===== Journal (Box 9) =====
CREATE SEQUENCE journal_no_seq START 1;

CREATE TABLE journal_entries (
  id                BIGSERIAL PRIMARY KEY,
  entry_no          TEXT NOT NULL UNIQUE
                    DEFAULT ('J-' || lpad(nextval('journal_no_seq')::text, 7, '0')),
  entry_date        DATE NOT NULL,
  source_type       TEXT NOT NULL,                 -- 'bill' now; 'payment' in the next step
  source_id         BIGINT NOT NULL,
  kind              TEXT NOT NULL CHECK (kind IN ('post','reversal')),
  reverses_entry_id BIGINT REFERENCES journal_entries(id),
  description       TEXT,
  created_by        BIGINT,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (source_type, source_id, kind),           -- a source can be posted only once
  CHECK ((kind = 'reversal') = (reverses_entry_id IS NOT NULL))
);

CREATE TABLE journal_lines (
  id          BIGSERIAL PRIMARY KEY,
  entry_id    BIGINT NOT NULL REFERENCES journal_entries(id),
  account_id  BIGINT NOT NULL REFERENCES accounts(id),
  trader_id   BIGINT REFERENCES traders(id),       -- set only on Trader Payable / Receivable lines
  debit       NUMERIC(14,2) NOT NULL DEFAULT 0 CHECK (debit >= 0),
  credit      NUMERIC(14,2) NOT NULL DEFAULT 0 CHECK (credit >= 0),
  line_note   TEXT,
  CHECK ((debit > 0 AND credit = 0) OR (credit > 0 AND debit = 0))
);
CREATE INDEX idx_jl_entry   ON journal_lines (entry_id);
CREATE INDEX idx_jl_account ON journal_lines (account_id, id);
CREATE INDEX idx_jl_trader  ON journal_lines (trader_id, id) WHERE trader_id IS NOT NULL;

-- Every entry must balance, checked at COMMIT
CREATE OR REPLACE FUNCTION check_entry_balanced() RETURNS trigger AS $$
DECLARE d NUMERIC; c NUMERIC;
BEGIN
  SELECT COALESCE(SUM(debit),0), COALESCE(SUM(credit),0) INTO d, c
  FROM journal_lines WHERE entry_id = NEW.entry_id;
  IF d <> c THEN
    RAISE EXCEPTION 'Journal entry % is unbalanced: debit % <> credit %', NEW.entry_id, d, c;
  END IF;
  RETURN NULL;
END;
$$ LANGUAGE plpgsql;

CREATE CONSTRAINT TRIGGER trg_entry_balanced
  AFTER INSERT ON journal_lines
  DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW EXECUTE FUNCTION check_entry_balanced();

-- Journal is immutable: corrections are made by reversal entries only
CREATE OR REPLACE FUNCTION block_mutation() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION '% is immutable', TG_TABLE_NAME;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_je_immutable BEFORE UPDATE OR DELETE ON journal_entries
  FOR EACH ROW EXECUTE FUNCTION block_mutation();
CREATE TRIGGER trg_jl_immutable BEFORE UPDATE OR DELETE ON journal_lines
  FOR EACH ROW EXECUTE FUNCTION block_mutation();

-- ===== Freeze bills after confirmation =====
CREATE OR REPLACE FUNCTION block_edit_unless_draft() RETURNS trigger AS $$
DECLARE bid BIGINT; s TEXT;
BEGIN
  IF TG_OP = 'DELETE' THEN bid := OLD.bill_id; ELSE bid := NEW.bill_id; END IF;
  SELECT status INTO s FROM bills WHERE id = bid;
  IF s IS DISTINCT FROM 'draft' THEN
    RAISE EXCEPTION 'Bill % is not a draft; % is read-only', bid, TG_TABLE_NAME;
  END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; ELSE RETURN NEW; END IF;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_items_draft_only BEFORE INSERT OR UPDATE OR DELETE ON bill_items
  FOR EACH ROW EXECUTE FUNCTION block_edit_unless_draft();
CREATE TRIGGER trg_deductions_draft_only BEFORE INSERT OR UPDATE OR DELETE ON bill_deductions
  FOR EACH ROW EXECUTE FUNCTION block_edit_unless_draft();

CREATE OR REPLACE FUNCTION bills_freeze_after_confirm() RETURNS trigger AS $$
BEGIN
  IF OLD.status <> 'draft' AND (
       NEW.trader_id        IS DISTINCT FROM OLD.trader_id OR
       NEW.direction        IS DISTINCT FROM OLD.direction OR
       NEW.bill_date        IS DISTINCT FROM OLD.bill_date OR
       NEW.gross_amount     IS DISTINCT FROM OLD.gross_amount OR
       NEW.total_deductions IS DISTINCT FROM OLD.total_deductions OR
       NEW.net_amount       IS DISTINCT FROM OLD.net_amount) THEN
    RAISE EXCEPTION 'Bill % is % and its figures cannot change', OLD.id, OLD.status;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_bills_freeze BEFORE UPDATE ON bills
  FOR EACH ROW EXECUTE FUNCTION bills_freeze_after_confirm();

-- ===== Credit / Payable record: one row per confirmed bill =====
CREATE TABLE bill_dues (
  id                 BIGSERIAL PRIMARY KEY,
  bill_id            BIGINT NOT NULL UNIQUE REFERENCES bills(id),
  trader_id          BIGINT NOT NULL REFERENCES traders(id),
  direction          TEXT NOT NULL CHECK (direction IN ('payable_to_trader','receivable_from_trader')),
  original_amount    NUMERIC(14,2) NOT NULL CHECK (original_amount > 0),
  paid_amount        NUMERIC(14,2) NOT NULL DEFAULT 0 CHECK (paid_amount >= 0),  -- maintained by the payments step
  outstanding_amount NUMERIC(14,2) GENERATED ALWAYS AS (original_amount - paid_amount) STORED,
  status             TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open','partial','settled','void')),
  created_at         TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at         TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (paid_amount <= original_amount)
);
CREATE INDEX idx_bill_dues_trader ON bill_dues (trader_id, status);

-- ===== Derived books (Trader Ledger + General Account Book) =====
-- running_balance > 0 means the business OWES the trader; < 0 means the trader owes the business
CREATE VIEW v_trader_ledger AS
SELECT jl.trader_id,
       je.entry_date,
       je.id          AS entry_id,
       je.entry_no,
       jl.id          AS line_id,
       a.code         AS account_code,
       a.name         AS account_name,
       je.description,
       jl.debit,
       jl.credit,
       SUM(jl.credit - jl.debit) OVER (
         PARTITION BY jl.trader_id ORDER BY je.entry_date, je.id, jl.id
       ) AS running_balance
FROM journal_lines jl
JOIN journal_entries je ON je.id = jl.entry_id
JOIN accounts a         ON a.id  = jl.account_id
WHERE jl.trader_id IS NOT NULL;

CREATE VIEW v_general_ledger AS
SELECT jl.account_id,
       a.code AS account_code,
       a.name AS account_name,
       a.type AS account_type,
       je.entry_date,
       je.id  AS entry_id,
       je.entry_no,
       jl.id  AS line_id,
       je.description,
       jl.debit,
       jl.credit,
       SUM(jl.debit - jl.credit) OVER (
         PARTITION BY jl.account_id ORDER BY je.entry_date, je.id, jl.id
       ) AS running_debit_minus_credit
FROM journal_lines jl
JOIN journal_entries je ON je.id = jl.entry_id
JOIN accounts a         ON a.id  = jl.account_id;
