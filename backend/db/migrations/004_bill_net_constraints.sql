-- Replaces 004. 004 was too broad: it enforced net identity for cancelled drafts,
-- which can hold stale net values from before totals were fully recalculated.
-- Only bills that were actually posted (confirmed/void) must have consistent net.
-- Drafts and cancelled drafts are exempt.
--
-- IMPORTANT: before applying this migration to any other database (including main),
-- run the pre-check below against that database and review any rows:
--   SELECT id, bill_no, status, gross_amount, total_deductions, net_amount
--   FROM bills
--   WHERE (status IN ('confirmed','void') AND net_amount < 0)
--      OR (status IN ('confirmed','void') AND net_amount <> gross_amount - total_deductions);

ALTER TABLE bills
  ADD CONSTRAINT chk_bills_net_nonneg_when_posted
    CHECK (status NOT IN ('confirmed', 'void') OR net_amount >= 0) NOT VALID,
  ADD CONSTRAINT chk_bills_net_identity_when_posted
    CHECK (status NOT IN ('confirmed', 'void')
           OR net_amount = gross_amount - total_deductions) NOT VALID;

ALTER TABLE bills VALIDATE CONSTRAINT chk_bills_net_nonneg_when_posted;
ALTER TABLE bills VALIDATE CONSTRAINT chk_bills_net_identity_when_posted;
