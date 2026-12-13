const { PrismaClient } = require("@prisma/client");
require("dotenv").config();

function normalizeUrl(url) {
  if (!url) return url;
  const trimmed = url.trim();
  return trimmed.replace(/^['"]|['"]$/g, "");
}

function getTestDatabaseUrl() {
  const testUrl = normalizeUrl(process.env.TEST_DATABASE_URL);
  const configuredDbUrl = normalizeUrl(process.env.DATABASE_URL);
  if (!testUrl) {
    throw new Error(
      "TEST_DATABASE_URL is required. Refusing to run integration tests without a dedicated test database."
    );
  }
  if (configuredDbUrl && testUrl === configuredDbUrl) {
    throw new Error("TEST_DATABASE_URL must not equal DATABASE_URL.");
  }
  const lower = testUrl.toLowerCase();
  const looksProd = /(^|[^a-z])(prod|production|main|primary)([^a-z]|$)/.test(lower);
  if (looksProd) {
    throw new Error(
      "TEST_DATABASE_URL looks unsafe (contains prod/production/main/primary). Refusing to run."
    );
  }
  // keep normalized values in process env for downstream Prisma clients
  process.env.TEST_DATABASE_URL = testUrl;
  return testUrl;
}

function createTestPrisma() {
  const url = getTestDatabaseUrl();
  // Point Prisma at the guarded test DB for this process.
  process.env.DATABASE_URL = url;
  return new PrismaClient({ datasources: { db: { url } } });
}

async function resetTransactionalTables(prisma) {
  // Integration tests run only against a guarded TEST_DATABASE_URL.
  // TRUNCATE is used for speed; immutability triggers do not block TRUNCATE.
  await prisma.$executeRawUnsafe(`
    TRUNCATE TABLE
      purchaser_ledger_entries,
      purchasers,
      expense_entries,
      payments,
      bill_dues,
      journal_lines,
      journal_entries,
      bill_deductions,
      bill_items,
      bills,
      audit_log,
      traders
    RESTART IDENTITY CASCADE
  `);
}

async function assertInvariants(prisma) {
  const q = async (sql) => prisma.$queryRawUnsafe(sql);
  const r1 = await q(`SELECT entry_id, SUM(debit) AS d, SUM(credit) AS c FROM journal_lines GROUP BY entry_id HAVING SUM(debit) <> SUM(credit)`);
  const r2 = await q(`SELECT (SUM(debit) = SUM(credit)) AS balanced FROM journal_lines`);
  const r3 = await q(`SELECT b.id FROM bills b WHERE b.status = 'confirmed' AND NOT EXISTS (SELECT 1 FROM journal_entries je WHERE je.source_type='bill' AND je.source_id=b.id)`);
  const r4 = await q(`SELECT b.id FROM bills b WHERE b.status = 'confirmed' AND b.net_amount > 0 AND NOT EXISTS (SELECT 1 FROM bill_dues d WHERE d.bill_id=b.id)`);
  const r5 = await q(`SELECT source_id, COUNT(*) FROM journal_entries WHERE source_type='bill' AND kind='post' GROUP BY source_id HAVING COUNT(*) > 1`);
  const r7 = await q(`SELECT d.bill_id FROM bill_dues d JOIN bills b ON b.id=d.bill_id WHERE d.original_amount <> b.net_amount`);
  const r8 = await q(`
    WITH ledger AS (
      SELECT trader_id, SUM(credit - debit) AS bal FROM journal_lines WHERE trader_id IS NOT NULL GROUP BY trader_id
    ), dues AS (
      SELECT trader_id,
             SUM(CASE WHEN direction='payable_to_trader' THEN outstanding_amount ELSE -outstanding_amount END) AS bal
      FROM bill_dues WHERE status <> 'void' GROUP BY trader_id
    )
    SELECT COALESCE(l.trader_id,d.trader_id) AS trader_id, l.bal AS ledger_bal, d.bal AS dues_bal
    FROM ledger l FULL JOIN dues d ON d.trader_id=l.trader_id
    WHERE COALESCE(l.bal,0) <> COALESCE(d.bal,0)
  `);
  const r10 = await q(`SELECT b.id FROM bills b WHERE b.status = 'void' AND NOT EXISTS (SELECT 1 FROM journal_entries je WHERE je.source_type='bill' AND je.source_id=b.id AND je.kind='reversal')`);

  // Payments invariants
  const pr1 = await q(`SELECT p.id FROM payments p WHERE p.status = 'reversed' AND NOT EXISTS (SELECT 1 FROM journal_entries je WHERE je.source_type='payment' AND je.source_id=p.id AND je.kind='reversal')`);
  const pr2 = await q(`
    WITH paid AS (
      SELECT bill_id, SUM(amount) AS paid FROM payments WHERE status = 'posted' GROUP BY bill_id
    )
    SELECT COALESCE(p.bill_id, d.bill_id) AS bill_id,
           COALESCE(p.paid, 0) AS payments_paid,
           COALESCE(d.paid_amount, 0) AS dues_paid
    FROM paid p FULL JOIN bill_dues d ON d.bill_id = p.bill_id
    WHERE COALESCE(p.paid, 0) <> COALESCE(d.paid_amount, 0)
  `);
  const pr3 = await q(`SELECT p.id FROM payments p JOIN bills b ON b.id=p.bill_id WHERE p.status='posted' AND (b.status <> 'confirmed' OR p.direction <> b.direction)`);
  const pr4 = await q(`SELECT d.bill_id FROM bill_dues d WHERE d.paid_amount > d.original_amount OR d.paid_amount < 0`);

  const problems = [];
  if (r1.length) problems.push(`R1 unbalanced entries: ${JSON.stringify(r1)}`);
  if (r2.length && r2[0].balanced === false) problems.push(`R2 trial balance false: ${JSON.stringify(r2)}`);
  if (r3.length) problems.push(`R3 confirmed bills missing journal: ${JSON.stringify(r3)}`);
  if (r4.length) problems.push(`R4 confirmed net>0 missing due: ${JSON.stringify(r4)}`);
  if (r5.length) problems.push(`R5 duplicate postings: ${JSON.stringify(r5)}`);
  if (r7.length) problems.push(`R7 due/net mismatch: ${JSON.stringify(r7)}`);
  if (r8.length) problems.push(`R8 ledger/dues mismatch: ${JSON.stringify(r8)}`);
  if (r10.length) problems.push(`R10 void missing reversal: ${JSON.stringify(r10)}`);
  if (pr1.length) problems.push(`PR1 reversed payment missing reversal entry: ${JSON.stringify(pr1)}`);
  if (pr2.length) problems.push(`PR2 dues/payments mismatch: ${JSON.stringify(pr2)}`);
  if (pr3.length) problems.push(`PR3 posted payment on non-confirmed bill: ${JSON.stringify(pr3)}`);
  if (pr4.length) problems.push(`PR4 due overpaid/negative: ${JSON.stringify(pr4)}`);
  if (problems.length) throw new Error(`Invariant violations:\n${problems.join('\n')}`);
}

module.exports = { getTestDatabaseUrl, createTestPrisma, resetTransactionalTables, assertInvariants };
