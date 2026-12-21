const test = require("node:test");
const assert = require("node:assert/strict");

function load() {
  const dbUrl = process.env.TEST_DATABASE_URL;
  if (!dbUrl) return null;
  process.env.DATABASE_URL = dbUrl;
  process.env.DIRECT_URL = process.env.TEST_DIRECT_URL || dbUrl;
  const { prisma } = require("../src/db");
  const service = require("../src/services/purchaserLedger.service");
  const { randomUUID } = require("node:crypto");
  return { prisma, service, randomUUID };
}

test("purchaser master integration (requires TEST_DATABASE_URL)", async (t) => {
  const loaded = load();
  if (!loaded) {
    t.skip("TEST_DATABASE_URL not set");
    return;
  }
  const { prisma, service } = loaded;

  async function reset() {
    await prisma.$executeRawUnsafe(`
      TRUNCATE TABLE
        purchaser_ledger_entries, journal_lines, journal_entries,
        bill_dues, bill_deductions, bill_items, bills,
        purchasers, audit_log
      RESTART IDENTITY CASCADE
    `);
  }

  await t.test("create with opening balance posts ledger+balanced journal and reconciles control", async () => {
    await reset();
    const created = await service.create({
      name: "  Ali   Buyer  ",
      phone: "+92 300-1112222",
      address: "Market",
      default_payment_type: "credit",
      notes: "test",
      is_active: true,
      opening_balance: "1500.50",
      opening_date: "2026-01-01",
      confirm_duplicate: false,
    }, null);
    assert.equal(created.duplicate_warning, undefined);
    assert.equal(created.name, "Ali Buyer");
    assert.match(created.buyer_number, /^B-\d{6}$/);
    assert.equal(created.opening_balance, "1500.50");
    assert.ok(created.opening_entry);

    const entries = await prisma.$queryRawUnsafe(
      `SELECT entry_type, debit::text AS debit, credit::text AS credit, source_type
         FROM purchaser_ledger_entries WHERE purchaser_id=$1::bigint`,
      created.id
    );
    assert.equal(entries.length, 1);
    assert.deepEqual(entries[0], { entry_type: "opening", debit: "1500.50", credit: "0.00", source_type: "purchaser_opening" });

    const je = await prisma.$queryRawUnsafe(
      `SELECT je.id::text AS id FROM journal_entries je WHERE je.source_type='purchaser_opening' AND je.source_id=$1::bigint`, created.id
    );
    assert.equal(je.length, 1);
    const lines = await prisma.$queryRawUnsafe(
      `SELECT a.code, jl.debit::text AS debit, jl.credit::text AS credit
         FROM journal_lines jl JOIN accounts a ON a.id=jl.account_id
        WHERE jl.entry_id=$1::bigint ORDER BY a.code`, je[0].id
    );
    assert.deepEqual(lines, [
      { code: "1200", debit: "1500.50", credit: "0.00" },
      { code: "3000", debit: "0.00", credit: "1500.50" },
    ]);

    const sum = await prisma.$queryRawUnsafe(`SELECT COALESCE(SUM(debit-credit),0)::text AS bal FROM (
      SELECT closing_balance AS debit, 0::numeric AS credit FROM (
        SELECT DISTINCT ON (purchaser_id) closing_balance FROM purchaser_ledger_entries ORDER BY purchaser_id, entry_date DESC, id DESC
      ) x
    ) s`);
    const control = await prisma.$queryRawUnsafe(
      `SELECT COALESCE(SUM(jl.debit-jl.credit),0)::text AS bal
         FROM journal_lines jl JOIN accounts a ON a.id=jl.account_id WHERE a.code='1200'`
    );
    assert.equal(control[0].bal, sum[0].bal);
  });

  await t.test("create without opening balance creates no ledger/journal", async () => {
    await reset();
    const created = await service.create({ name: "No Opening", phone: null, default_payment_type: "cash", opening_balance: "0", confirm_duplicate: false }, null);
    const entries = await prisma.$queryRawUnsafe(`SELECT count(*)::int AS c FROM purchaser_ledger_entries WHERE purchaser_id=$1::bigint`, created.id);
    assert.equal(entries[0].c, 0);
  });

  await t.test("create with opening credit and edit with a debit adjustment", async () => {
    await reset();
    const created = await service.create({
      name: "Credit Opening",
      opening_balance: "0",
      opening_credit: "300.00",
      opening_date: "2026-01-01",
      confirm_duplicate: false,
    }, null);
    const opening = await prisma.$queryRawUnsafe(
      `SELECT bill_id::text AS bill_id, debit::text AS debit, credit::text AS credit, closing_balance::text AS closing_balance
         FROM purchaser_ledger_entries WHERE purchaser_id=$1::bigint`,
      created.id
    );
    assert.deepEqual(opening[0], { bill_id: null, debit: "0.00", credit: "300.00", closing_balance: "-300.00" });
    const journal = await prisma.$queryRawUnsafe(
      `SELECT id::text AS id FROM journal_entries WHERE source_type='purchaser_opening' AND source_id=$1::bigint`,
      created.id
    );
    const journalLines = await prisma.$queryRawUnsafe(
      `SELECT a.code, jl.debit::text AS debit, jl.credit::text AS credit
         FROM journal_lines jl JOIN accounts a ON a.id=jl.account_id
        WHERE jl.entry_id=$1::bigint ORDER BY a.code`,
      journal[0].id
    );
    assert.deepEqual(journalLines, [
      { code: "1200", debit: "0.00", credit: "300.00" },
      { code: "3000", debit: "300.00", credit: "0.00" },
    ]);

    await service.update(created.id, { debit: "50.00", credit: "0" }, null);
    const entries = await prisma.$queryRawUnsafe(
      `SELECT bill_id::text AS bill_id, debit::text AS debit, credit::text AS credit, closing_balance::text AS closing_balance
         FROM purchaser_ledger_entries WHERE purchaser_id=$1::bigint ORDER BY id`,
      created.id
    );
    assert.deepEqual(entries[1], { bill_id: null, debit: "50.00", credit: "0.00", closing_balance: "-250.00" });
  });

  await t.test("duplicate warning then confirm_duplicate proceeds", async () => {
    await reset();
    await service.create({ name: "Same Name", phone: "03001234567", opening_balance: "0", confirm_duplicate: false }, null);
    const dup = await service.create({ name: "same   name", phone: "+92 300 1234567", opening_balance: "0", confirm_duplicate: false }, null);
    assert.equal(dup.duplicate_warning, true);
    assert.equal(dup.matches.length, 1);
    const ok = await service.create({ name: "same   name", phone: "+92 300 1234567", opening_balance: "0", confirm_duplicate: true }, null);
    assert.ok(ok.id);
    assert.equal(ok.duplicate_warning, undefined);
  });

  await t.test("deactivate blocked with non-zero balance", async () => {
    await reset();
    const created = await service.create({ name: "Has Balance", phone: null, opening_balance: "100", opening_date: "2026-01-01", confirm_duplicate: false }, null);
    await assert.rejects(() => service.setActive(created.id, false, null), (e) => e.status === 409 && /non-zero balance/.test(e.message));
    // settle by receipt then deactivate
    await service.receipt(created.id, { receipt_date: "2026-01-02", amount: "100" }, null);
    const deactivated = await service.setActive(created.id, false, null);
    assert.equal(deactivated.is_active, false);
  });

  await t.test("receipt stores slip number and updates balance", async () => {
    await reset();
    const created = await service.create({
      name: "Slip Buyer",
      phone: null,
      opening_balance: "100",
      opening_date: "2026-01-01",
      confirm_duplicate: false,
    }, null);
    const receipt = await service.receipt(created.id, {
      receipt_date: "2026-01-02",
      amount: "60",
      slip_no: "SLIP-60",
      idempotency_key: "slip-receipt-1",
    }, null);
    assert.equal(receipt.entry.slip_no, "SLIP-60");

    const statement = await service.statement(created.id, { page: 1, limit: 20 });
    const row = statement.rows.find((entry) => entry.source_type === "receipt");
    assert.equal(row.slip_no, "SLIP-60");
    assert.equal(statement.balance, "40.00");

    const listed = await service.list({ page: 1, limit: 20 });
    const purchaserRow = listed.rows.find((entry) => entry.id === created.id);
    assert.equal(purchaserRow.total_received, "60.00");
  });
});
