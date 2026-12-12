-- ============================================================
-- Step 3: Payments (cash only)
--
-- Locks down the money feature before any UI exists:
--   - payments are append-only records; mistakes are reversed, not edited
--   - a bill_dues row can never drift from the payments that hit it
--   - cash-only; no overpayment / advance credit
--
-- Preconditions:
--   - migrations 001..004 applied
--   - no historical partial payments (this feature is new; must fail
--     loudly rather than invent paid amounts)
--
-- Apply with the normal runner (backend/db/migrate.js).
-- ============================================================

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM bill_dues
    WHERE paid_amount <> 0
       OR status IN ('partial', 'settled')
  ) THEN
    RAISE EXCEPTION
      'payments pre-check failed: bill_dues already has paid/partial/settled rows. Resolve before applying 005.';
  END IF;
END $$;

-- ===== Dues: status must agree with the amounts =====
-- open=0 paid, partial=some but not all, settled=all paid, void=voided bill.
-- NOT VALID then VALIDATE keeps the lock short on large tables.
ALTER TABLE bill_dues
  ADD CONSTRAINT chk_dues_status_matches_amounts CHECK (
    (status = 'void')
    OR (status = 'open'     AND paid_amount = 0)
    OR (status = 'partial'  AND paid_amount > 0 AND paid_amount < original_amount)
    OR (status = 'settled'  AND paid_amount = original_amount)
  ) NOT VALID;

ALTER TABLE bill_dues VALIDATE CONSTRAINT chk_dues_status_matches_amounts;

-- ===== Payments ledger =====
CREATE SEQUENCE IF NOT EXISTS payment_no_seq START 1;

CREATE TABLE payments (
  id              BIGSERIAL PRIMARY KEY,
  payment_no      TEXT NOT NULL UNIQUE
                  DEFAULT ('PAY-' || lpad(nextval('payment_no_seq')::text, 7, '0')),
  idempotency_key TEXT NOT NULL UNIQUE,
  bill_id         BIGINT NOT NULL REFERENCES bills(id),
  trader_id       BIGINT NOT NULL REFERENCES traders(id),
  direction       TEXT NOT NULL CHECK (direction IN ('payable_to_trader', 'receivable_from_trader')),
  payment_date    DATE NOT NULL,
  amount          NUMERIC(14,2) NOT NULL CHECK (amount > 0),
  method          TEXT NOT NULL DEFAULT 'cash' CHECK (method = 'cash'),
  reference       TEXT,
  note            TEXT,
  status          TEXT NOT NULL DEFAULT 'posted' CHECK (status IN ('posted', 'reversed')),
  reversed_at     TIMESTAMPTZ,
  reverse_reason  TEXT,
  created_by      BIGINT,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_payments_bill   ON payments (bill_id, created_at DESC, id DESC);
CREATE INDEX IF NOT EXISTS idx_payments_trader ON payments (trader_id, payment_date DESC, id DESC);
CREATE INDEX IF NOT EXISTS idx_payments_date   ON payments (payment_date DESC, id DESC);

-- Append-only guard. The only permitted UPDATE is posting -> reversed
-- (status, reversed_at, reverse_reason, updated_at). Financial fields never move.
CREATE OR REPLACE FUNCTION payments_guard() RETURNS trigger AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'payments are append-only; reverse instead of deleting';
  END IF;

  IF OLD.status = 'reversed' THEN
    RAISE EXCEPTION 'payment % is already reversed', OLD.id;
  END IF;

  IF NEW.idempotency_key IS DISTINCT FROM OLD.idempotency_key
     OR NEW.bill_id         IS DISTINCT FROM OLD.bill_id
     OR NEW.trader_id       IS DISTINCT FROM OLD.trader_id
     OR NEW.direction       IS DISTINCT FROM OLD.direction
     OR NEW.payment_date    IS DISTINCT FROM OLD.payment_date
     OR NEW.amount          IS DISTINCT FROM OLD.amount
     OR NEW.method          IS DISTINCT FROM OLD.method
     OR NEW.reference       IS DISTINCT FROM OLD.reference
     OR NEW.note            IS DISTINCT FROM OLD.note
     OR NEW.created_by      IS DISTINCT FROM OLD.created_by THEN
    RAISE EXCEPTION 'payment figures are immutable; reverse and re-enter';
  END IF;

  NEW.updated_at := now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_payments_guard
  BEFORE UPDATE OR DELETE ON payments
  FOR EACH ROW EXECUTE FUNCTION payments_guard();

-- ===== Dues <-> payments reconciliation (checked at COMMIT) =====
CREATE OR REPLACE FUNCTION check_dues_match_payments() RETURNS trigger AS $$
DECLARE
  bid      BIGINT;
  paid     NUMERIC;
  expected NUMERIC;
BEGIN
  IF TG_OP = 'DELETE' THEN
    bid := OLD.bill_id;
  ELSE
    bid := NEW.bill_id;
  END IF;

  SELECT paid_amount INTO paid FROM bill_dues WHERE bill_id = bid;

  SELECT COALESCE(SUM(amount), 0) INTO expected
  FROM payments
  WHERE bill_id = bid AND status = 'posted';

  IF paid IS DISTINCT FROM expected THEN
    RAISE EXCEPTION
      'dues/payments mismatch for bill %: dues.paid=% payments.posted=%',
      bid, paid, expected;
  END IF;

  RETURN NULL;
END;
$$ LANGUAGE plpgsql;

CREATE CONSTRAINT TRIGGER trg_dues_match_payments_dues
  AFTER INSERT OR UPDATE ON bill_dues
  DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW EXECUTE FUNCTION check_dues_match_payments();

CREATE CONSTRAINT TRIGGER trg_dues_match_payments_pay
  AFTER INSERT OR UPDATE ON payments
  DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW EXECUTE FUNCTION check_dues_match_payments();

-- ===== Cash book read models =====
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
JOIN accounts a         ON a.id  = jl.account_id
LEFT JOIN payments p    ON je.source_type = 'payment' AND p.id = je.source_id
LEFT JOIN traders t     ON t.id = p.trader_id
WHERE a.code = '1000';

CREATE OR REPLACE VIEW v_daily_cash_book AS
SELECT entry_date,
       SUM(cash_in)::numeric(14,2)  AS cash_in,
       SUM(cash_out)::numeric(14,2) AS cash_out,
       SUM(cash_in - cash_out)::numeric(14,2) AS net_movement,
       SUM(SUM(cash_in - cash_out)) OVER (ORDER BY entry_date
         ROWS BETWEEN UNBOUNDED PRECEDING AND CURRENT ROW)::numeric(14,2)
         AS closing_balance
FROM v_cash_book_lines
GROUP BY entry_date;

-- ===== Keep the overdue label on the business date =====
-- 003 computed is_overdue against UTC CURRENT_DATE; align it with the
-- business timezone so a bill does not flip overdue at the wrong hour.
CREATE OR REPLACE VIEW v_bill_dues AS
SELECT d.id,
       d.bill_id,
       b.bill_no,
       b.bill_date,
       b.status                     AS bill_status,
       d.trader_id,
       t.trader_code,
       t.name                       AS trader_name,
       d.direction,
       b.gross_amount,
       b.total_deductions,
       b.net_amount,
       d.original_amount,
       d.paid_amount,
       d.outstanding_amount,
       d.status,
       d.due_date,
       (d.due_date IS NOT NULL
        AND d.due_date < (now() AT TIME ZONE 'Asia/Karachi')::date
        AND d.outstanding_amount > 0
        AND d.status <> 'void')     AS is_overdue,
       d.created_at,
       d.updated_at
  FROM bill_dues d
  JOIN bills   b ON b.id = d.bill_id
  JOIN traders t ON t.id = d.trader_id;
