const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const { expectDbError } = require("../db-error");

require("dotenv").config();
const normUrl = (u) => (u ? u.trim().replace(/^['"]|['"]$/g, "") : u);
// Snapshot the configured DB before any test forces DATABASE_URL to the test DB,
// so a second top-level test can still run the prod/test equality guard.
const CONFIGURED_DATABASE_URL = normUrl(process.env.DATABASE_URL);

function loadTestModules() {
  require("dotenv").config();
  const norm = (u) => (u ? u.trim().replace(/^['"]|['"]$/g, "") : u);
  const testUrl = norm(process.env.TEST_DATABASE_URL);
  const dbUrl = CONFIGURED_DATABASE_URL;
  if (!testUrl) throw new Error("TEST_DATABASE_URL is required.");
  if (dbUrl && testUrl === dbUrl) throw new Error("TEST_DATABASE_URL must not equal DATABASE_URL.");
  const lower = testUrl.toLowerCase();
  if (/(^|[^a-z])(prod|production|main|primary)([^a-z]|$)/.test(lower)) {
    throw new Error("TEST_DATABASE_URL looks unsafe (prod/production/main/primary).");
  }
  // Force app modules to use the guarded test DB.
  process.env.TEST_DATABASE_URL = testUrl;
  process.env.DATABASE_URL = testUrl;
  // Clear cached app modules so prisma/db binds to TEST_DATABASE_URL.
  for (const k of Object.keys(require.cache)) {
    if (k.includes(`${path.sep}backend${path.sep}src${path.sep}`)) delete require.cache[k];
  }
  const { prisma } = require("../../src/db");
  const bills = require("../../src/services/bills.service");
  const accounting = require("../../src/services/accounting.service");
  const traders = require("../../src/services/traders.service");
  const payments = require("../../src/services/payments.service");
  const { businessToday } = require("../../src/lib/businessDate");
  const { resetTransactionalTables, assertInvariants } = require("./helpers");
  return {
    prisma,
    bills,
    accounting,
    traders,
    payments,
    businessToday,
    resetTransactionalTables,
    assertInvariants,
  };
}

async function seed(prisma) {
  const [t1] = await prisma.$queryRawUnsafe(`INSERT INTO traders (name, phone) VALUES ('Trader One','0300-1') RETURNING id::text AS id`);
  const [t2] = await prisma.$queryRawUnsafe(`INSERT INTO traders (name, phone) VALUES ('Trader Two','0300-2') RETURNING id::text AS id`);
  const [t3] = await prisma.$queryRawUnsafe(`INSERT INTO traders (name, phone) VALUES ('Trader Three','0300-3') RETURNING id::text AS id`);
  const accounts = await prisma.$queryRawUnsafe(`SELECT id::text AS id, code FROM accounts`);
  const byCode = Object.fromEntries(accounts.map(a => [a.code, a.id]));
  const types = await prisma.$queryRawUnsafe(`SELECT id::text AS id, name, direction FROM deduction_types`);
  const type = (name, direction) => types.find(t => t.name === name && t.direction === direction).id;
  return { t1: t1.id, t2: t2.id, t3: t3.id, byCode, type };
}

async function createDraftBill(prisma, { traderId, direction, gross, billDate = "2026-01-01", deductions = [] }) {
  const [bill] = await prisma.$queryRawUnsafe(
    `INSERT INTO bills (trader_id, direction, bill_date, status, gross_amount, total_deductions, net_amount)
     VALUES ($1::bigint,$2,$3::date,'draft',0,0,0) RETURNING id::text AS id`,
    traderId, direction, billDate
  );
  // insert one item to produce gross
  await prisma.$queryRawUnsafe(
    `INSERT INTO bill_items
       (bill_id, item_name, quantity, unit, rate,
        actual_sales_rate, rate_with_inayat, actual_sales_amount,
        displayed_sales_amount)
     VALUES ($1::bigint,'Wheat', $2::numeric, 'kg', $3::numeric,
             $3::numeric, $3::numeric, round($2::numeric * $3::numeric, 2),
             round($2::numeric * $3::numeric, 2))`,
    bill.id, "1.000", String(gross)
  );
  for (const d of deductions) {
    await prisma.$queryRawUnsafe(
      `INSERT INTO bill_deductions (bill_id, deduction_type_id, calc_method, value, amount)
       VALUES ($1::bigint,$2::bigint,$3,$4::numeric,0)`,
      bill.id, d.typeId, d.method, String(d.value)
    );
  }
  // recalc via SQL same as service
  const { recalculateBill } = require("../../src/services/recalculate");
  await recalculateBill(prisma, bill.id);
  return bill.id;
}

test("integration: ledger invariants (requires TEST_DATABASE_URL)", async (t) => {
  const {
    prisma,
    bills,
    accounting,
    traders,
    payments,
    businessToday,
    resetTransactionalTables,
    assertInvariants,
  } = loadTestModules();
  t.after(async () => { await prisma.$disconnect(); });

  await resetTransactionalTables(prisma);
  const fx = await seed(prisma);

  await t.test("PUR1 purchaser bill wiring and receipt idempotency through API", async () => {
    const app = require("../../index");
    const server = app.listen(0);
    await new Promise((resolve) => server.once("listening", resolve));
    const baseUrl = `http://127.0.0.1:${server.address().port}`;
    const request = async (method, path, body) => {
      const response = await fetch(`${baseUrl}${path}`, {
        method,
        headers: body === undefined ? undefined : { "content-type": "application/json" },
        body: body === undefined ? undefined : JSON.stringify(body),
      });

      const text = await response.text();
      return {
        status: response.status,
        body: text ? JSON.parse(text) : null,
      };
    };
    const expectStatus = (response, status) => {
      assert.equal(response.status, status, JSON.stringify(response.body));
      return response.body;
    };

    try {
      const purchaser = expectStatus(await request("POST", "/api/ledgers/purchasers", {
        name: "Buyer One",
        phone: "0300-100",
        address: "Market",
        is_active: true,
        credit_limit: "50000.00",
      }), 201);
      const secondPurchaser = expectStatus(await request("POST", "/api/ledgers/purchasers", {
        name: "Buyer Two",
        is_active: true,
      }), 201);
      const inactivePurchaser = expectStatus(await request("POST", "/api/ledgers/purchasers", {
        name: "Inactive Buyer",
        is_active: false,
      }), 201);

      const bill = expectStatus(await request("POST", "/api/bills", {
        trader_id: fx.t1,
        purchaser_id: purchaser.id,
        direction: "receivable_from_trader",
        bill_date: "2026-01-10",
      }), 201);
      assert.equal(bill.purchaser_id, purchaser.id);
      assert.equal(bill.purchaser_name, purchaser.name);
      assert.equal(bill.purchaser_code, purchaser.code);

      expectStatus(await request("POST", `/api/bills/${bill.id}/items`, {
        item_name: "Wheat",
        quantity: "1",
        unit: "kg",
        rate: "1000.00",
      }), 201);

      const listed = expectStatus(await request("GET", "/api/bills?page=1&limit=20"), 200);
      const listBill = listed.data.find((row) => row.id === bill.id);
      assert.equal(listBill.purchaser_name, purchaser.name);
      assert.equal(listBill.purchaser_code, purchaser.code);
      const fetched = expectStatus(await request("GET", `/api/bills/${bill.id}`), 200);
      assert.equal(fetched.purchaser_id, purchaser.id);
      assert.equal(fetched.purchaser_name, purchaser.name);
      assert.equal(fetched.purchaser_code, purchaser.code);

      const confirmed = expectStatus(await request("POST", `/api/bills/${bill.id}/confirm`), 200);
      assert.equal(confirmed.purchaser_entry.entry_type, "sale");
      assert.equal(confirmed.purchaser_entry.debit, "1000.00");
      const postedRows = await prisma.$queryRawUnsafe(
        `SELECT entry_type,debit::text AS debit,credit::text AS credit
           FROM purchaser_ledger_entries
          WHERE purchaser_id=$1::bigint AND source_type='bill' AND source_id=$2::bigint`,
        purchaser.id,
        bill.id
      );
      assert.equal(postedRows.length, 1);
      assert.equal(postedRows[0].entry_type, "sale");
      assert.equal(postedRows[0].debit, "1000.00");
      const afterConfirm = expectStatus(await request(
        "GET",
        `/api/ledgers/purchasers/${purchaser.id}/statement?page=1&limit=20`
      ), 200);
      assert.equal(afterConfirm.balance, "1000.00");

      const voided = expectStatus(await request("POST", `/api/bills/${bill.id}/void`, {
        reason: "integration reversal",
      }), 200);
      assert.equal(voided.purchaser_reversal.entry_type, "return_refund");
      assert.equal(voided.purchaser_reversal.credit, "1000.00");
      const afterVoid = expectStatus(await request(
        "GET",
        `/api/ledgers/purchasers/${purchaser.id}/statement?page=1&limit=20`
      ), 200);
      assert.equal(afterVoid.balance, "0.00");
      const reversedRows = await prisma.$queryRawUnsafe(
        `SELECT entry_type,debit::text AS debit,credit::text AS credit,is_reversal
           FROM purchaser_ledger_entries
          WHERE purchaser_id=$1::bigint AND source_id=$2::bigint
            AND source_type IN ('bill','bill_reversal')
          ORDER BY id`,
        purchaser.id,
        bill.id
      );
      assert.deepEqual(reversedRows.map((row) => row.entry_type), ["sale", "return_refund"]);
      assert.equal(reversedRows[1].credit, "1000.00");
      assert.equal(reversedRows[1].is_reversal, true);

      const collectionBill = expectStatus(await request("POST", "/api/bills", {
        trader_id: fx.t1,
        purchaser_id: secondPurchaser.id,
        direction: "receivable_from_trader",
        bill_date: "2026-01-11",
      }), 201);
      expectStatus(await request("POST", `/api/bills/${collectionBill.id}/items`, {
        item_name: "Rice",
        quantity: "1",
        unit: "kg",
        rate: "7000.00",
      }), 201);
      const collectionConfirm = expectStatus(await request(
        "POST",
        `/api/bills/${collectionBill.id}/confirm`
      ), 200);
      assert.equal(collectionConfirm.purchaser_entry.debit, "7000.00");

      const receiptKey = "PUR-API-RECEIPT-1";
      const receiptPayload = {
        receipt_date: "2026-01-11",
        amount: "2000.00",
        idempotency_key: receiptKey,
        notes: "test receipt",
      };
      const receipt = expectStatus(await request(
        "POST",
        `/api/ledgers/purchasers/${secondPurchaser.id}/receipt`,
        receiptPayload
      ), 200);
      assert.equal(receipt.idempotent_replay, false);
      const replay = expectStatus(await request(
        "POST",
        `/api/ledgers/purchasers/${secondPurchaser.id}/receipt`,
        receiptPayload
      ), 200);
      assert.equal(replay.idempotent_replay, true);
      const collectionView = expectStatus(await request(
        "GET",
        `/api/bills/${collectionBill.id}`
      ), 200);
      assert.deepEqual(collectionView.purchaser_collection, {
        billed_amount: "7000.00",
        paid_amount: "2000.00",
        outstanding_amount: "5000.00",
      });
      const purchaserStatement = expectStatus(await request(
        "GET",
        `/api/ledgers/purchasers/${secondPurchaser.id}/statement?page=1&limit=20`
      ), 200);
      const saleRow = purchaserStatement.rows.find(
        (row) => row.bill_id === collectionBill.id && row.entry_type === "sale"
      );
      assert.deepEqual(saleRow.bill_collection, {
        billed_amount: "7000.00",
        paid_amount: "2000.00",
        outstanding_amount: "5000.00",
      });
      const receiptEntries = await prisma.$queryRawUnsafe(
        `SELECT id::text AS id,source_id::text AS source_id,credit::text AS credit
           FROM purchaser_ledger_entries
          WHERE purchaser_id=$1::bigint AND source_type='receipt'
            AND notes=$2`,
        secondPurchaser.id,
        `idempotency:${receiptKey}`
      );
      assert.equal(receiptEntries.length, 1);
      assert.equal(receiptEntries[0].credit, "2000.00");
      const receiptJournals = await prisma.$queryRawUnsafe(
        `SELECT id::text AS id
           FROM journal_entries
          WHERE source_type='purchaser_receipt' AND source_id=$1::bigint`,
        receiptEntries[0].source_id
      );
      assert.equal(receiptJournals.length, 1);

      const noPurchaserBill = expectStatus(await request("POST", "/api/bills", {
        trader_id: fx.t1,
        direction: "receivable_from_trader",
        bill_date: "2026-01-12",
      }), 201);
      expectStatus(await request("POST", `/api/bills/${noPurchaserBill.id}/items`, {
        item_name: "Corn",
        quantity: "1",
        unit: "kg",
        rate: "250.00",
      }), 201);
      const noPurchaserConfirm = expectStatus(await request(
        "POST",
        `/api/bills/${noPurchaserBill.id}/confirm`
      ), 200);
      assert.equal(noPurchaserConfirm.purchaser_entry, null);
      const noPurchaserRows = await prisma.$queryRawUnsafe(
        `SELECT COUNT(*)::int AS count
           FROM purchaser_ledger_entries
          WHERE source_type='bill' AND source_id=$1::bigint`,
        noPurchaserBill.id
      );
      assert.equal(noPurchaserRows[0].count, 0);
      const noPurchaserVoid = expectStatus(await request(
        "POST",
        `/api/bills/${noPurchaserBill.id}/void`,
        { reason: "no purchaser reversal" }
      ), 200);
      assert.equal(noPurchaserVoid.purchaser_reversal, null);

      const changedPurchaser = await request("PATCH", `/api/bills/${bill.id}`, {
        purchaser_id: secondPurchaser.id,
      });
      expectStatus(changedPurchaser, 409);
      assert.match(changedPurchaser.body.error, /Purchaser can only be changed while the bill is a draft/i);
      const clearedPurchaser = await request("PATCH", `/api/bills/${bill.id}`, {
        purchaser_id: null,
      });
      expectStatus(clearedPurchaser, 409);
      assert.match(clearedPurchaser.body.error, /Purchaser can only be changed while the bill is a draft/i);

      const draftForUpdate = expectStatus(await request("POST", "/api/bills", {
        trader_id: fx.t1,
        direction: "receivable_from_trader",
        bill_date: "2026-01-13",
      }), 201);
      const attached = expectStatus(await request("PATCH", `/api/bills/${draftForUpdate.id}`, {
        purchaser_id: purchaser.id,
      }), 200);
      assert.equal(attached.purchaser_id, purchaser.id);
      const cleared = expectStatus(await request("PATCH", `/api/bills/${draftForUpdate.id}`, {
        purchaser_id: null,
      }), 200);
      assert.equal(cleared.purchaser_id, null);
      const inactiveUpdate = await request("PATCH", `/api/bills/${draftForUpdate.id}`, {
        purchaser_id: inactivePurchaser.id,
      });
      expectStatus(inactiveUpdate, 400);
      assert.equal(inactiveUpdate.body.error, "Purchaser not found or inactive");
      const missingUpdate = await request("PATCH", `/api/bills/${draftForUpdate.id}`, {
        purchaser_id: "999999999",
      });
      expectStatus(missingUpdate, 400);
      assert.equal(missingUpdate.body.error, "Purchaser not found or inactive");

      const inactiveBill = await request("POST", "/api/bills", {
        trader_id: fx.t1,
        purchaser_id: inactivePurchaser.id,
      });
      expectStatus(inactiveBill, 400);
      assert.equal(inactiveBill.body.error, "Purchaser not found or inactive");
      const missingBill = await request("POST", "/api/bills", {
        trader_id: fx.t1,
        purchaser_id: "999999999",
      });
      expectStatus(missingBill, 400);
      assert.equal(missingBill.body.error, "Purchaser not found or inactive");
    } finally {
      await new Promise((resolve, reject) =>
        server.close((error) => (error ? reject(error) : resolve()))
      );
    }
  });

  await t.test("trader register balance updates after bills and payments", async () => {
    const [trader] = await prisma.$queryRawUnsafe(
      `INSERT INTO traders (name, phone)
       VALUES ('Balance Auto Update Trader', '0300-balance')
       RETURNING id::text AS id`
    );
    const today = businessToday();
    const billId = await createDraftBill(prisma, {
      traderId: trader.id,
      direction: "payable_to_trader",
      gross: "1200.00",
      billDate: today,
    });

    const listBalance = async () => {
      const result = await traders.list({ page: 1, limit: 100 });
      return result.data.find((item) => item.id === trader.id);
    };

    assert.equal((await listBalance()).current_balance, "0.00");
    const confirmed = await bills.confirm(billId, null);
    assert.equal(confirmed.bill.status, "confirmed");
    const afterBill = await listBalance();
    assert.equal(afterBill.current_balance, "1200.00");
    assert.equal(afterBill.credit_amount, "1200.00");

    await payments.record(
      billId,
      {
        amount: "450.00",
        payment_date: today,
        idempotency_key: "TRADER-BALANCE-PAYMENT-1",
      },
      null
    );
    const afterPayment = await listBalance();
    assert.equal(afterPayment.current_balance, "750.00");
    assert.equal(afterPayment.credit_amount, "1200.00");

    const receivableBillId = await createDraftBill(prisma, {
      traderId: trader.id,
      direction: "receivable_from_trader",
      gross: "500.00",
      billDate: today,
    });
    await bills.confirm(receivableBillId, null);
    const afterReceivableBill = await listBalance();
    assert.equal(afterReceivableBill.current_balance, "250.00");
    assert.equal(afterReceivableBill.credit_amount, "1200.00");

    await payments.record(
      receivableBillId,
      {
        amount: "100.00",
        payment_date: today,
        idempotency_key: "TRADER-BALANCE-RECEIPT-1",
      },
      null
    );
    const afterReceipt = await listBalance();
    assert.equal(afterReceipt.current_balance, "350.00");
    assert.equal(afterReceipt.credit_amount, "1300.00");
    await assertInvariants(prisma);
  });

  await t.test("S1/S7 confirm payable + zero-net behavior", async () => {
    const billId = await createDraftBill(prisma, {
      traderId: fx.t1, direction: "payable_to_trader", gross: "100000.00",
      deductions: [
        { typeId: fx.type("Commission", "payable_to_trader"), method: "fixed", value: "2000.00" },
        { typeId: fx.type("Labor", "payable_to_trader"), method: "fixed", value: "500.00" },
      ],
    });
    const out = await bills.confirm(billId, null);
    assert.equal(out.bill.status, "confirmed");
    assert.equal(out.bill.net_amount, "97500.00");
    assert.ok(out.journal_entry);
    assert.equal(out.due.original_amount, "97500.00");
    const expenseRows = await prisma.$queryRawUnsafe(
      `SELECT ec.code, ee.amount::text AS amount, ee.source_type
         FROM expense_entries ee
         JOIN expense_categories ec ON ec.id = ee.category_id
        WHERE ee.bill_id = $1::bigint
        ORDER BY ec.sort_order`,
      billId
    );
    assert.equal(expenseRows.find((row) => row.code === "commission")?.amount, "2000.00");
    assert.equal(expenseRows.find((row) => row.code === "mazdoori")?.amount, "500.00");
    await assertInvariants(prisma);
  });

  await t.test("S2 second bill running balance / two dues", async () => {
    const billId = await createDraftBill(prisma, { traderId: fx.t1, direction: "payable_to_trader", gross: "50000.00" });
    await bills.confirm(billId, null);
    const confirmed = await prisma.$queryRawUnsafe(
      `SELECT id::text AS id, trader_id::text AS trader_id, net_amount::text AS net
         FROM bills WHERE trader_id=$1::bigint AND status='confirmed' ORDER BY id`, fx.t1);
    assert.equal(confirmed.length, 2);
    assert.ok(confirmed.every((b) => b.trader_id === fx.t1), "both bills belong to the same trader");
    assert.equal(confirmed[1].id, billId, "the new bill is the trader's second bill");
    const rows = await prisma.$queryRawUnsafe(`SELECT running_balance::text AS bal FROM v_trader_ledger WHERE trader_id=$1::bigint ORDER BY entry_date DESC, entry_id DESC, line_id DESC LIMIT 1`, fx.t1);
    assert.equal(rows[0].bal, "147500.00");
    const dues = await prisma.$queryRawUnsafe(`SELECT COUNT(*)::int AS c, round(SUM(original_amount),2)::text AS total FROM bill_dues WHERE trader_id=$1::bigint`, fx.t1);
    assert.equal(dues[0].c, 2);
    assert.equal(dues[0].total, "147500.00");
    await assertInvariants(prisma);
  });

  await t.test("S3 receivable opposite sign", async () => {
    const billId = await createDraftBill(prisma, {
      traderId: fx.t2, direction: "receivable_from_trader", gross: "10000.00",
      deductions: [{ typeId: fx.type("Discount", "receivable_from_trader"), method: "fixed", value: "1000.00" }],
    });
    const out = await bills.confirm(billId, null);
    assert.equal(out.bill.net_amount, "9000.00");
    const rows = await prisma.$queryRawUnsafe(`SELECT running_balance::text AS bal FROM v_trader_ledger WHERE trader_id=$1::bigint ORDER BY entry_date, entry_id, line_id DESC LIMIT 1`, fx.t2);
    assert.equal(rows[0].bal, "-9000.00");
    await assertInvariants(prisma);
  });

  await t.test("S4 confirm twice rejected, single posting", async () => {
    const billId = await createDraftBill(prisma, { traderId: fx.t3, direction: "payable_to_trader", gross: "100.00" });
    await bills.confirm(billId, null);
    await assert.rejects(() => bills.confirm(billId, null));
    const rows = await prisma.$queryRawUnsafe(`SELECT COUNT(*)::int AS c FROM journal_entries WHERE source_type='bill' AND source_id=$1::bigint`, billId);
    assert.equal(rows[0].c, 1);
    await assertInvariants(prisma);
  });

  await t.test("S5 concurrent confirm: exactly one succeeds (uses Prisma client pool, same connection mode as app)", async () => {
    const billId = await createDraftBill(prisma, { traderId: fx.t3, direction: "payable_to_trader", gross: "100.00" });
    const [a, b] = await Promise.allSettled([bills.confirm(billId, null), bills.confirm(billId, null)]);
    const ok = [a, b].filter((r) => r.status === "fulfilled").length;
    const fail = [a, b].filter((r) => r.status === "rejected").length;
    assert.equal(ok, 1);
    assert.equal(fail, 1);
    const jes = await prisma.$queryRawUnsafe(`SELECT COUNT(*)::int AS c FROM journal_entries WHERE source_type='bill' AND source_id=$1::bigint AND kind='post'`, billId);
    const dues = await prisma.$queryRawUnsafe(`SELECT COUNT(*)::int AS c FROM bill_dues WHERE bill_id=$1::bigint`, billId);
    assert.equal(jes[0].c, 1);
    assert.equal(dues[0].c, 1);
    await assertInvariants(prisma);
  });

  await t.test("S6 forced failure after journal insert rolls back everything", async () => {
    const { setTestHookAfterJournalInsert } = require("../../src/accounting/engine");
    const billId = await createDraftBill(prisma, { traderId: fx.t3, direction: "payable_to_trader", gross: "200.00" });
    setTestHookAfterJournalInsert(async () => { throw new Error("TEST_HOOK_FAIL_AFTER_JOURNAL_INSERT"); });
    try {
      await assert.rejects(() => bills.confirm(billId, null), /TEST_HOOK_FAIL_AFTER_JOURNAL_INSERT/);
    } finally {
      setTestHookAfterJournalInsert(null);
    }
    const bill = await prisma.$queryRawUnsafe(`SELECT status FROM bills WHERE id=$1::bigint`, billId);
    const jes = await prisma.$queryRawUnsafe(`SELECT COUNT(*)::int AS c FROM journal_entries WHERE source_type='bill' AND source_id=$1::bigint`, billId);
    const lines = await prisma.$queryRawUnsafe(`SELECT COUNT(*)::int AS c FROM journal_lines jl JOIN journal_entries je ON je.id=jl.entry_id WHERE je.source_type='bill' AND je.source_id=$1::bigint`, billId);
    const dues = await prisma.$queryRawUnsafe(`SELECT COUNT(*)::int AS c FROM bill_dues WHERE bill_id=$1::bigint`, billId);
    const audit = await prisma.$queryRawUnsafe(`SELECT COUNT(*)::int AS c FROM audit_log WHERE entity_type='bill' AND entity_id=$1::bigint AND action='confirm'`, billId);
    assert.equal(bill[0].status, "draft");
    assert.equal(jes[0].c, 0);
    assert.equal(lines[0].c, 0);
    assert.equal(dues[0].c, 0);
    assert.equal(audit[0].c, 0);
    await assertInvariants(prisma);
  });

  await t.test("S8 deductions > gross blocked", async () => {
    const billId = await createDraftBill(prisma, {
      traderId: fx.t3, direction: "payable_to_trader", gross: "100.00",
      deductions: [{ typeId: fx.type("Labor", "payable_to_trader"), method: "fixed", value: "150.00" }],
    });
    await assert.rejects(() => bills.confirm(billId, null), /Deductions exceed gross amount|negative/);
    const st = await prisma.$queryRawUnsafe(`SELECT status, net_amount::text FROM bills WHERE id=$1::bigint`, billId);
    assert.equal(st[0].status, "draft");
    await assertInvariants(prisma);
  });

  await t.test("S9 rounding stays balanced", async () => {
    const billId = await createDraftBill(prisma, { traderId: fx.t3, direction: "payable_to_trader", gross: "100.00" });
    // adjust item to 3 * 33.335 via direct update then recalc
    await prisma.$executeRawUnsafe(`UPDATE bill_items SET quantity=3, rate=33.335 WHERE bill_id=$1::bigint`, billId);
    await prisma.$executeRawUnsafe(`UPDATE bills SET gross_amount=0,total_deductions=0,net_amount=0 WHERE id=$1::bigint`, billId); // force recalc path
    const { recalculateBill } = require("../../src/services/recalculate");
    await recalculateBill(prisma, billId);
    await prisma.$executeRawUnsafe(`INSERT INTO bill_deductions (bill_id,deduction_type_id,calc_method,value,amount) VALUES ($1::bigint,$2::bigint,'percent',2.5,0)`, billId, fx.type("Commission","payable_to_trader"));
    await recalculateBill(prisma, billId);
    const out = await bills.confirm(billId, null);
    assert.equal(out.bill.status, "confirmed");
    await assertInvariants(prisma);
  });

  await t.test("S10/X2 void creates reversal and blocks when paid", async () => {
    const bal = async () => {
      const r = await prisma.$queryRawUnsafe(`SELECT running_balance::text AS bal FROM v_trader_ledger WHERE trader_id=$1::bigint ORDER BY entry_date DESC, entry_id DESC, line_id DESC LIMIT 1`, fx.t3);
      return r[0]?.bal ?? "0.00";
    };

    const beforeFirstBill = await bal();
    const billId = await createDraftBill(prisma, { traderId: fx.t3, direction: "payable_to_trader", gross: "500.00" });
    await bills.confirm(billId, null);
    assert.equal(await bal(), (Number(beforeFirstBill) + 500).toFixed(2));
    const out = await bills.voidBill(billId, "test void reason", null);
    assert.equal(out.bill.status, "void");
    // Voiding the bill restores the balance to what it was before the bill existed.
    assert.equal(await bal(), beforeFirstBill);
    const due = await prisma.$queryRawUnsafe(`SELECT status FROM bill_dues WHERE bill_id=$1::bigint`, billId);
    assert.equal(due[0].status, "void");
    const rev = await prisma.$queryRawUnsafe(`SELECT COUNT(*)::int AS c FROM journal_entries WHERE source_type='bill' AND source_id=$1::bigint AND kind='reversal'`, billId);
    const post = await prisma.$queryRawUnsafe(`SELECT COUNT(*)::int AS c FROM journal_entries WHERE source_type='bill' AND source_id=$1::bigint AND kind='post'`, billId);
    assert.equal(post[0].c, 1);
    assert.equal(rev[0].c, 1);
    await assertInvariants(prisma);

    // paid_amount > 0 blocks void. Record a real payment (committed) so
    // voidBill's own transaction (on another connection) can see it.
    const bill2 = await createDraftBill(prisma, { traderId: fx.t3, direction: "payable_to_trader", gross: "5000.00" });
    const beforeSecondBill = await bal(); // == beforeFirstBill, since bill1 was voided
    await bills.confirm(bill2, null);

    const payments = require("../../src/services/payments.service");
    const { randomUUID } = require("node:crypto");
    const paid = await payments.record(
      bill2,
      { amount: "1000", payment_date: "2026-01-01", idempotency_key: randomUUID() },
      null
    );
    const dueBefore = await prisma.$queryRawUnsafe(`SELECT paid_amount::text AS paid, outstanding_amount::text AS outstanding, status FROM bill_dues WHERE bill_id=$1::bigint`, bill2);

    await assert.rejects(() => bills.voidBill(bill2, "should block", null), /Reverse payments first/);

    const still = await prisma.$queryRawUnsafe(`SELECT status FROM bills WHERE id=$1::bigint`, bill2);
    const revAfterPaid = await prisma.$queryRawUnsafe(`SELECT COUNT(*)::int AS c FROM journal_entries WHERE source_type='bill' AND source_id=$1::bigint AND kind='reversal'`, bill2);
    const dueAfterPaid = await prisma.$queryRawUnsafe(`SELECT paid_amount::text AS paid, outstanding_amount::text AS outstanding, status FROM bill_dues WHERE bill_id=$1::bigint`, bill2);
    assert.equal(still[0].status, "confirmed");
    assert.equal(revAfterPaid[0].c, 0);
    assert.deepEqual(dueAfterPaid[0], dueBefore[0], "dues row must be unchanged after a blocked void");

    // Reverse the payment, then the void succeeds.
    await payments.reverse(paid.payment.id, "restore for void", null);
    const out2 = await bills.voidBill(bill2, "void after restore", null);
    assert.equal(out2.bill.status, "void");
    const dueVoid = await prisma.$queryRawUnsafe(`SELECT status FROM bill_dues WHERE bill_id=$1::bigint`, bill2);
    assert.equal(dueVoid[0].status, "void");
    const rev2 = await prisma.$queryRawUnsafe(`SELECT COUNT(*)::int AS c FROM journal_entries WHERE source_type='bill' AND source_id=$1::bigint AND kind='reversal'`, bill2);
    const post2 = await prisma.$queryRawUnsafe(`SELECT COUNT(*)::int AS c FROM journal_entries WHERE source_type='bill' AND source_id=$1::bigint AND kind='post'`, bill2);
    assert.equal(rev2[0].c, 1);
    assert.equal(post2[0].c, 1);
    assert.equal(await bal(), beforeSecondBill, "balance returns to what it was before the second bill existed");
    await assertInvariants(prisma);
  });

  await t.test("X1 date filter: independent opening/closing, inclusive at both ends", async () => {
    // Fresh trader so the range has known data: one bill before `from`, one
    // exactly on `from`, one exactly on `to`.
    const [t4] = await prisma.$queryRawUnsafe(`INSERT INTO traders (name, phone) VALUES ('Trader Four','0300-4') RETURNING id::text AS id`);
    const from = "2026-03-01";
    const to = "2026-03-31";
    const beforeId = await createDraftBill(prisma, { traderId: t4.id, direction: "payable_to_trader", gross: "500.00", billDate: "2026-02-15" });
    const onFromId = await createDraftBill(prisma, { traderId: t4.id, direction: "payable_to_trader", gross: "1000.00", billDate: from });
    const onToId = await createDraftBill(prisma, { traderId: t4.id, direction: "payable_to_trader", gross: "2500.00", billDate: to });
    for (const id of [beforeId, onFromId, onToId]) await bills.confirm(id, null);

    const out = await accounting.traderLedger(t4.id, { from, to, page: 1, limit: 50 });

    // Expected balances computed independently from journal_lines, bypassing
    // the view's own opening/closing helpers.
    const sumSql = async (sql, ...params) => (await prisma.$queryRawUnsafe(sql, ...params))[0].bal;
    const openingSql = await sumSql(
      `SELECT round(COALESCE(SUM(jl.credit - jl.debit),0),2)::text AS bal
         FROM journal_lines jl JOIN journal_entries je ON je.id=jl.entry_id
        WHERE jl.trader_id=$1::bigint AND je.entry_date < $2::date`, t4.id, from);
    const inRangeSql = await sumSql(
      `SELECT round(COALESCE(SUM(jl.credit - jl.debit),0),2)::text AS bal
         FROM journal_lines jl JOIN journal_entries je ON je.id=jl.entry_id
        WHERE jl.trader_id=$1::bigint AND je.entry_date >= $2::date AND je.entry_date <= $3::date`, t4.id, from, to);
    const closingSql = await sumSql(
      `SELECT round(COALESCE(SUM(jl.credit - jl.debit),0),2)::text AS bal
         FROM journal_lines jl JOIN journal_entries je ON je.id=jl.entry_id
        WHERE jl.trader_id=$1::bigint AND je.entry_date <= $2::date`, t4.id, to);

    assert.equal(out.opening_balance, openingSql, "endpoint opening equals independent SQL opening");
    assert.equal(out.closing_balance, closingSql, "endpoint closing equals independent SQL closing");
    assert.equal((Number(openingSql) + Number(inRangeSql)).toFixed(2), closingSql, "opening + in-range movement = closing");

    const first = out.rows[0];
    assert.equal(first.entry_date, from, "first visible row is dated exactly on `from` (inclusive)");
    assert.equal(first.running_balance, (Number(openingSql) + Number(first.credit) - Number(first.debit)).toFixed(2), "first running balance = opening + movement");
    assert.ok(out.rows.some((r) => r.entry_date === from), "range includes a line dated exactly on `from`");
    assert.ok(out.rows.some((r) => r.entry_date === to), "range includes a line dated exactly on `to`");
    await assertInvariants(prisma);
  });

  await t.test("S11 edit confirmed bill blocked (service/API-equivalent) and direct SQL blocked", async () => {
    const billId = await createDraftBill(prisma, {
      traderId: fx.t1, direction: "payable_to_trader", gross: "300.00",
      deductions: [{ typeId: fx.type("Commission", "payable_to_trader"), method: "fixed", value: "10.00" }],
    });
    await bills.confirm(billId, null);
    // service-level/API-equivalent blocked
    await assert.rejects(() => bills.addItem(billId, { item_name: "late", quantity: "1.000", unit: "kg", rate: "1.00" }, null), /not editable|confirmed|not a draft/i);
    const ded = await prisma.$queryRawUnsafe(`SELECT id::text AS id FROM bill_deductions WHERE bill_id=$1::bigint LIMIT 1`, billId);
    assert.ok(ded[0], "expected a deduction to exist for S11");
    await assert.rejects(() => bills.updateDeduction(billId, ded[0].id, { value: "1.00" }, null), /not editable|confirmed|not a draft/i);
    // direct SQL blocked by trigger (rolled back)
    await expectDbError(
      prisma.$transaction(async (tx) => {
        await tx.$executeRawUnsafe(`UPDATE bill_items SET rate=999 WHERE bill_id=$1::bigint`, billId);
        throw new Error("rollback");
      }),
      /not a draft|read-only/i,
      "S11 bill_items UPDATE"
    );
    await expectDbError(
      prisma.$transaction(async (tx) => {
        await tx.$executeRawUnsafe(`UPDATE bill_deductions SET amount=999 WHERE bill_id=$1::bigint`, billId);
        throw new Error("rollback");
      }),
      /not a draft|read-only/i,
      "S11 bill_deductions UPDATE"
    );
    await assertInvariants(prisma);
  });

  await t.test("S12 journal/audit immutable: UPDATE and DELETE blocked", async () => {
    const je = await prisma.$queryRawUnsafe(`SELECT id::text AS id FROM journal_entries LIMIT 1`);
    assert.ok(je[0]);
    await expectDbError(prisma.$transaction(async (tx) => { await tx.$executeRawUnsafe(`UPDATE journal_lines SET debit=0 WHERE entry_id=$1::bigint`, je[0].id); }), /immutable/i, "S12 journal_lines UPDATE");
    await expectDbError(prisma.$transaction(async (tx) => { await tx.$executeRawUnsafe(`DELETE FROM journal_lines WHERE entry_id=$1::bigint`, je[0].id); }), /immutable/i, "S12 journal_lines DELETE");
    await expectDbError(prisma.$transaction(async (tx) => { await tx.$executeRawUnsafe(`UPDATE journal_entries SET description='x' WHERE id=$1::bigint`, je[0].id); }), /immutable/i, "S12 journal_entries UPDATE");
    await expectDbError(prisma.$transaction(async (tx) => { await tx.$executeRawUnsafe(`DELETE FROM journal_entries WHERE id=$1::bigint`, je[0].id); }), /immutable/i, "S12 journal_entries DELETE");
    const al = await prisma.$queryRawUnsafe(`SELECT id::text AS id FROM audit_log LIMIT 1`);
    assert.ok(al[0]);
    await expectDbError(prisma.$transaction(async (tx) => { await tx.$executeRawUnsafe(`UPDATE audit_log SET action='x' WHERE id=$1::bigint`, al[0].id); }), /append-only/i, "S12 audit_log UPDATE");
    await expectDbError(prisma.$transaction(async (tx) => { await tx.$executeRawUnsafe(`DELETE FROM audit_log WHERE id=$1::bigint`, al[0].id); }), /append-only/i, "S12 audit_log DELETE");
    await assertInvariants(prisma);
  });

  await t.test("X3/X4/X5 negative-net draft allowed, confirm blocked, DB constraint blocks posted negative", async () => {
    const billId = await createDraftBill(prisma, {
      traderId: fx.t3, direction: "payable_to_trader", gross: "100.00",
      deductions: [{ typeId: fx.type("Labor", "payable_to_trader"), method: "fixed", value: "150.00" }],
    });
    const draft = await prisma.$queryRawUnsafe(`SELECT status, net_amount::text AS net FROM bills WHERE id=$1::bigint`, billId);
    assert.equal(draft[0].status, "draft");
    assert.equal(draft[0].net, "-50.00"); // X3
    await assert.rejects(() => bills.confirm(billId, null)); // X3 confirm rejected

    // X5 direct SQL confirm attempt blocked by the real named constraint
    const cons = await prisma.$queryRawUnsafe(
      `SELECT conname FROM pg_constraint WHERE conrelid='bills'::regclass AND contype='c' AND conname LIKE '%nonneg%'`
    );
    const constraintName = cons[0]?.conname ?? "chk_bills_net_nonneg_when_posted";
    const constraintPattern = new RegExp(constraintName.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
    await expectDbError(
      prisma.$transaction(async (tx) => {
        await tx.$executeRawUnsafe(`UPDATE bills SET status='confirmed', confirmed_at=now(), net_amount=-1, gross_amount=0, total_deductions=1 WHERE id=$1::bigint`, billId);
        throw new Error("rollback");
      }),
      constraintPattern,
      `X5 ${constraintName}`
    );

    // X4 cancel negative-net draft works
    await bills.cancel(billId, null);
    const cancelled = await prisma.$queryRawUnsafe(`SELECT status FROM bills WHERE id=$1::bigint`, billId);
    assert.equal(cancelled[0].status, "cancelled");
    await assertInvariants(prisma);
  });

  await t.test("vehicle bill posts mixed sales once and reverses on void", async () => {
    const { randomUUID } = require("node:crypto");
    const { businessToday } = require("../../src/lib/businessDate");
    const payments = require("../../src/services/payments.service");
    const expenses = require("../../src/services/expenseLedger.service");
    const reports = require("../../src/services/reports.service");
    const today = businessToday();
    const unitRows = await prisma.$queryRawUnsafe(
      `SELECT id::text AS id FROM units WHERE code = 'nag'`
    );
    assert.ok(unitRows[0], "nag unit must be seeded");
    const productRows = await prisma.$queryRawUnsafe(
      `INSERT INTO products (code, name_en, default_unit_id)
       VALUES ($1, $2, $3::bigint)
       RETURNING id::text AS id`,
      `VBT-${randomUUID()}`,
      "Vehicle Bill Test Product",
      unitRows[0].id
    );
    const purchaserRows = await prisma.$queryRawUnsafe(
      `INSERT INTO purchasers (name, is_active)
       VALUES ('Vehicle Purchaser A', TRUE), ('Vehicle Purchaser B', TRUE)
       RETURNING id::text AS id, name`
    );
    const purchaserA = purchaserRows.find(
      (row) => row.name === "Vehicle Purchaser A"
    );
    const purchaserB = purchaserRows.find(
      (row) => row.name === "Vehicle Purchaser B"
    );
    assert.ok(purchaserA && purchaserB);

    const vehicleNumber = `VB-${randomUUID()}`;
    const bill = await bills.create(
      {
        trader_id: fx.t3,
        direction: "payable_to_trader",
        bill_date: today,
        vehicle: {
          vehicle_number: vehicleNumber,
          arrival_date: today,
          incoming_items: [
            {
              product_id: productRows[0].id,
              item_name: "Test Nags",
              unit: "nag",
              quantity: "5",
            },
          ],
        },
      },
      null
    );
    const sales = [
      { payment_type: "cash", purchaser_id: null, rate: "200000.00" },
      { payment_type: "credit", purchaser_id: purchaserA.id, rate: "250000.00" },
      { payment_type: "credit", purchaser_id: purchaserB.id, rate: "200000.00" },
      { payment_type: "credit", purchaser_id: purchaserA.id, rate: "150000.00" },
      { payment_type: "credit", purchaser_id: purchaserB.id, rate: "200000.00" },
    ];
    for (const sale of sales) {
      await bills.addItem(
        bill.id,
        {
          item_name: "Test Nags",
          product_id: productRows[0].id,
          quantity: "1",
          unit: "nag",
          rate: sale.rate,
          purchaser_id: sale.purchaser_id,
          payment_type: sale.payment_type,
        },
        null
      );
    }
    await bills.addDeduction(
      bill.id,
      {
        deduction_type_id: fx.type("Mazdoori", "payable_to_trader"),
        calc_method: "fixed",
        value: "10000.00",
        note: "vehicle bill expense reversal coverage",
      },
      null
    );

    const confirmed = await bills.confirm(bill.id, null);
    assert.equal(confirmed.bill.cash_sales_total, "200000.00");
    assert.equal(confirmed.bill.credit_sales_total, "800000.00");
    assert.equal(confirmed.bill.gross_amount, "1000000.00");
    assert.equal(confirmed.purchaser_entries.length, 2);

    const purchaserSaleRows = await prisma.$queryRawUnsafe(
      `SELECT purchaser_id::text AS purchaser_id, debit::text AS debit
         FROM purchaser_ledger_entries
        WHERE source_type = 'bill' AND source_id = $1::bigint
          AND entry_type = 'sale'
        ORDER BY purchaser_id`,
      bill.id
    );
    assert.deepEqual(
      purchaserSaleRows.map((row) => [row.purchaser_id, row.debit]),
      [
        [purchaserA.id, "400000.00"],
        [purchaserB.id, "400000.00"],
      ]
    );

    const postLines = await prisma.$queryRawUnsafe(
      `SELECT a.code AS account_code,
              SUM(jl.debit)::text AS debit,
              SUM(jl.credit)::text AS credit
         FROM journal_entries je
         JOIN journal_lines jl ON jl.entry_id = je.id
         JOIN accounts a ON a.id = jl.account_id
        WHERE je.source_type = 'bill' AND je.source_id = $1::bigint
          AND je.kind = 'post'
        GROUP BY a.code`,
      bill.id
    );
    const lineByCode = new Map(postLines.map((row) => [row.account_code, row]));
    assert.equal(lineByCode.get("1200").debit, "800000.00");
    assert.equal(lineByCode.get("1000").debit, "200000.00");
    assert.equal(lineByCode.get("2000").credit, "990000.00");
    assert.equal(lineByCode.get("2100").credit, "10000.00");

    const cashBook = require("../../src/services/cashbook.service");
    const cashRows = await cashBook.cashBook({
      from: today,
      to: today,
      view: "lines",
      page: 1,
      limit: 100,
    });
    const cashLine = cashRows.rows.find(
      (row) => row.entry_id === confirmed.journal_entry.id
    );
    assert.equal(cashLine.cash_in, "200000.00");

    const khasra = await reports.dailySales({ from: today, to: today });
    const khasraBillRows = khasra.rows.filter((row) => row.bill_id === bill.id);
    assert.deepEqual(
      khasraBillRows.map((row) => [
        row.payment_type,
        row.purchaser_id,
        row.displayed_amount,
      ]),
      [
        ["cash", null, "200000.00"],
        ["credit", purchaserA.id, "400000.00"],
        ["credit", purchaserB.id, "400000.00"],
      ]
    );
    assert.ok(khasra.daily.find((row) => row.entry_date === today).reconciled);

    await expenses.createManual(
      {
        entry_date: today,
        category_code: "commission",
        amount: "123.45",
        payment_method: "cash",
        vehicle_id: bill.vehicle_id,
        notes: "vehicle report integration test",
      },
      null
    );
    const saafiReport = await reports.vehicleExpenseSaafi({
      from: today,
      to: today,
    });
    const saafiBill = saafiReport.rows.find((row) => row.bill_id === bill.id);
    assert.ok(saafiBill);
    assert.equal(saafiBill.gross, "1000000.00");
    assert.equal(saafiBill.other_deductions, "10000.00");
    assert.equal(saafiBill.vehicle_expenses, "123.45");
    assert.equal(saafiBill.total_deductions, "10000.00");
    assert.equal(saafiBill.saafi, "990000.00");

    const dailyCash = await reports.dailyCash({ from: today, to: today });
    const dailyCashRow = dailyCash.rows.find((row) => row.entry_date === today);
    assert.ok(dailyCashRow);
    assert.equal(dailyCashRow.naqad_receipts, dailyCashRow.cash_sales_lines);
    assert.equal(dailyCashRow.expenses, "123.45");
    assert.equal(dailyCashRow.naqad_reconciled, true);

    await assert.rejects(
      () => bills.confirm(bill.id, null),
      (error) => error.status === 409
    );
    const postCount = await prisma.$queryRawUnsafe(
      `SELECT COUNT(*)::int AS count FROM journal_entries
        WHERE source_type = 'bill' AND source_id = $1::bigint AND kind = 'post'`,
      bill.id
    );
    assert.equal(postCount[0].count, 1);

    const payment = await payments.record(
      bill.id,
      {
        amount: "1000.00",
        payment_date: today,
        idempotency_key: randomUUID(),
      },
      null
    );
    assert.equal(payment.purchaser_entry, null);
    const paymentLedgerRows = await prisma.$queryRawUnsafe(
      `SELECT COUNT(*)::int AS count FROM purchaser_ledger_entries
        WHERE source_type = 'bill_payment' AND bill_id = $1::bigint`,
      bill.id
    );
    assert.equal(paymentLedgerRows[0].count, 0);
    await payments.reverse(payment.payment.id, "restore vehicle due", null);

    const voided = await bills.voidBill(bill.id, "vehicle bill test void", null);
    assert.equal(voided.bill.status, "void");
    const afterVoid = await reports.vehicleExpenseSaafi({
      from: today,
      to: today,
    });
    assert.equal(
      afterVoid.rows.some((row) => row.bill_id === bill.id),
      false
    );
    assert.equal(voided.purchaser_reversals.length, 2);
    assert.equal(voided.expense_reversals.length, 1);
    assert.equal(voided.due.status, "void");
    assert.equal(voided.due.paid_amount, "0.00");
    const journalNetRows = await prisma.$queryRawUnsafe(
      `SELECT SUM(jl.debit - jl.credit)::text AS balance
         FROM journal_entries je
         JOIN journal_lines jl ON jl.entry_id = je.id
        WHERE je.source_type = 'bill' AND je.source_id = $1::bigint
          AND je.kind IN ('post', 'reversal')
        GROUP BY jl.account_id`,
      bill.id
    );
    assert.ok(journalNetRows.every((row) => row.balance === "0.00"));
    const expenseNetRows = await prisma.$queryRawUnsafe(
      `SELECT COUNT(*) FILTER (WHERE is_reversal = FALSE)::int AS posted,
              COUNT(*) FILTER (WHERE is_reversal = TRUE)::int AS reversed,
              SUM(CASE WHEN is_reversal THEN -amount ELSE amount END)::text AS balance
         FROM expense_entries
        WHERE source_type IN ('bill', 'bill_reversal') AND source_id = $1::bigint`,
      bill.id
    );
    assert.equal(expenseNetRows[0].posted, 1);
    assert.equal(expenseNetRows[0].reversed, 1);
    assert.equal(expenseNetRows[0].balance, "0.00");
    const purchaserNetRows = await prisma.$queryRawUnsafe(
      `SELECT purchaser_id::text AS purchaser_id,
              SUM(debit - credit)::text AS balance
         FROM purchaser_ledger_entries
        WHERE bill_id = $1::bigint
          AND source_type IN ('bill', 'bill_reversal')
        GROUP BY purchaser_id`,
      bill.id
    );
    assert.ok(purchaserNetRows.every((row) => row.balance === "0.00"));
    const vehicleRows = await prisma.$queryRawUnsafe(
      `SELECT v.status, sb.qty_received::text AS received,
              sb.qty_remaining::text AS remaining
         FROM vehicles v
         JOIN stock_batches sb ON sb.vehicle_id = v.id
        WHERE v.id = $1::bigint AND sb.product_id = $2::bigint`,
      bill.vehicle_id,
      productRows[0].id
    );
    assert.equal(vehicleRows[0].status, "void");
    assert.equal(vehicleRows[0].received, "5.000");
    assert.equal(vehicleRows[0].remaining, "5.000");

    const rebill = await bills.create(
      {
        trader_id: fx.t3,
        direction: "payable_to_trader",
        bill_date: today,
        vehicle: {
          vehicle_number: vehicleNumber,
          arrival_date: today,
          incoming_items: [
            {
              product_id: productRows[0].id,
              item_name: "Test Nags",
              unit: "nag",
              quantity: "2",
            },
          ],
        },
      },
      null
    );
    assert.equal(rebill.vehicle_id, bill.vehicle_id);
    await bills.addItem(
      rebill.id,
      {
        item_name: "Test Nags",
        product_id: productRows[0].id,
        quantity: "1",
        unit: "nag",
        rate: "100.00",
        purchaser_id: purchaserA.id,
        payment_type: "credit",
      },
      null
    );
    const confirmedRebill = await bills.confirm(rebill.id, null);
    const rebillBatch = await prisma.$queryRawUnsafe(
      `SELECT qty_received::text AS received,
              qty_remaining::text AS remaining
         FROM stock_batches
        WHERE receiving_id = $1::bigint AND product_id = $2::bigint`,
      confirmedRebill.stock_receiving.receiving_id,
      productRows[0].id
    );
    assert.deepEqual(rebillBatch, [
      { received: "2.000", remaining: "1.000" },
    ]);
    const repeatBill = await bills.create(
      {
        trader_id: fx.t3,
        direction: "payable_to_trader",
        vehicle: { vehicle_number: vehicleNumber, incoming_items: [] },
      },
      null
    );
    assert.notEqual(repeatBill.id, rebill.id);
    assert.equal(repeatBill.vehicle_id, bill.vehicle_id);
    assert.notEqual(repeatBill.bill_no, rebill.bill_no);

    const vehicleBills = await bills.list({
      vehicle_number: vehicleNumber,
      page: 1,
      limit: 20,
    });
    assert.equal(vehicleBills.total, 3);
    assert.deepEqual(
      new Set(vehicleBills.data.map((row) => row.id)),
      new Set([bill.id, rebill.id, repeatBill.id])
    );
    const billNumbers = new Set(vehicleBills.data.map((row) => row.bill_no));
    assert.equal(billNumbers.size, 3);
    for (const id of [bill.id, rebill.id, repeatBill.id]) {
      const separateBill = await bills.get(id);
      assert.equal(separateBill.vehicle.vehicle_number, vehicleNumber);
      assert.equal(separateBill.id, id);
    }
    assert.equal((await bills.get(bill.id)).vehicle_incoming_items[0].quantity, "5.000");
    assert.equal((await bills.get(rebill.id)).vehicle_incoming_items[0].quantity, "2.000");
    assert.deepEqual((await bills.get(repeatBill.id)).vehicle_incoming_items, []);
    await assertInvariants(prisma);
  });
});

test("integration: payments (requires TEST_DATABASE_URL)", async (t) => {
  const { prisma, bills, resetTransactionalTables, assertInvariants } = loadTestModules();
  const payments = require("../../src/services/payments.service");
  const cashbook = require("../../src/services/cashbook.service");
  const engine = require("../../src/accounting/engine");
  const { businessToday } = require("../../src/lib/businessDate");
  const { randomUUID } = require("node:crypto");

  t.after(async () => {
    engine.setTestHookAfterJournalInsert(null);
    await prisma.$disconnect();
  });

  await resetTransactionalTables(prisma);
  const fx = await seed(prisma);

  const key = () => randomUUID();
  const today = businessToday();
  const BILL_DATE = "2020-01-01";

  const readDue = async (billId) => {
    const rows = await prisma.$queryRawUnsafe(
      `SELECT paid_amount::text AS paid,
              outstanding_amount::text AS outstanding,
              status,
              due_date::text AS due_date
         FROM bill_dues WHERE bill_id=$1::bigint`,
      billId
    );
    return rows[0];
  };

  const cashBalance = async () => {
    const rows = await prisma.$queryRawUnsafe(
      `SELECT round(COALESCE(SUM(jl.debit - jl.credit), 0), 2)::text AS bal
         FROM journal_lines jl JOIN accounts a ON a.id = jl.account_id
        WHERE a.code = '1000'`
    );
    return rows[0].bal;
  };

  const confirmedPayable = async (gross = "100000.00", traderId = fx.t1) => {
    const id = await createDraftBill(prisma, {
      traderId,
      direction: "payable_to_trader",
      gross,
      billDate: BILL_DATE,
    });
    await bills.confirm(id, null);
    return id;
  };

  let partBill;
  let partPaymentId;

  await t.test("P1 part payment (payable)", async () => {
    partBill = await confirmedPayable();
    const out = await payments.record(
      partBill,
      { amount: "30000", payment_date: today, idempotency_key: key() },
      null
    );
    assert.equal(out.idempotent_replay, false);
    assert.equal(out.payment.status, "posted");
    assert.equal(out.payment.amount, "30000.00");
    partPaymentId = out.payment.id;

    const due = await readDue(partBill);
    assert.equal(due.paid, "30000.00");
    assert.equal(due.outstanding, "70000.00");
    assert.equal(due.status, "partial");

    const payableLine = out.journal_entry.lines.find((l) => l.account_code === "2000");
    const cashLine = out.journal_entry.lines.find((l) => l.account_code === "1000");
    assert.equal(payableLine.debit, "30000.00");
    assert.equal(cashLine.credit, "30000.00");

    const bal = await prisma.$queryRawUnsafe(
      `SELECT running_balance::text AS bal FROM v_trader_ledger
        WHERE trader_id=$1::bigint
        ORDER BY entry_date DESC, entry_id DESC, line_id DESC LIMIT 1`,
      fx.t1
    );
    assert.equal(bal[0].bal, "70000.00");
    await assertInvariants(prisma);
  });

  await t.test("P2 settle the rest", async () => {
    const out = await payments.record(
      partBill,
      { amount: "70000", payment_date: today, idempotency_key: key() },
      null
    );
    assert.equal(out.payment.amount, "70000.00");
    const due = await readDue(partBill);
    assert.equal(due.paid, "100000.00");
    assert.equal(due.outstanding, "0.00");
    assert.equal(due.status, "settled");
    await assertInvariants(prisma);
  });

  await t.test("P3 overpayment rejected, no row written", async () => {
    const billId = await confirmedPayable("1000.00", fx.t2);
    await assert.rejects(
      () => payments.record(billId, { amount: "1500", payment_date: today, idempotency_key: key() }, null),
      (err) => err.status === 409
    );
    const rows = await prisma.$queryRawUnsafe(
      `SELECT COUNT(*)::int AS c FROM payments WHERE bill_id=$1::bigint`,
      billId
    );
    assert.equal(rows[0].c, 0);
    await assertInvariants(prisma);
  });

  await t.test("P4 payment on draft rejected", async () => {
    const draft = await createDraftBill(prisma, {
      traderId: fx.t3,
      direction: "payable_to_trader",
      gross: "1000.00",
      billDate: BILL_DATE,
    });
    await assert.rejects(
      () => payments.record(draft, { amount: "100", payment_date: today, idempotency_key: key() }, null),
      (err) => err.status === 409
    );
    await assertInvariants(prisma);
  });

  await t.test("P5 payment on settled due rejected", async () => {
    const billId = await confirmedPayable("1000.00", fx.t2);
    await payments.record(billId, { amount: "1000", payment_date: today, idempotency_key: key() }, null);
    await assert.rejects(
      () => payments.record(billId, { amount: "1", payment_date: today, idempotency_key: key() }, null),
      (err) => err.status === 409
    );
    await assertInvariants(prisma);
  });

  await t.test("P6 idempotent replay returns the same payment", async () => {
    const billId = await confirmedPayable("5000.00", fx.t3);
    const k = key();
    const first = await payments.record(
      billId,
      { amount: "1000", payment_date: today, idempotency_key: k },
      null
    );
    const again = await payments.record(
      billId,
      { amount: "1000", payment_date: today, idempotency_key: k },
      null
    );
    assert.equal(again.idempotent_replay, true);
    assert.equal(again.payment.id, first.payment.id);
    assert.equal(again.payment.amount, "1000.00");

    const pcount = await prisma.$queryRawUnsafe(
      `SELECT COUNT(*)::int AS c FROM payments WHERE bill_id=$1::bigint`,
      billId
    );
    const jcount = await prisma.$queryRawUnsafe(
      `SELECT COUNT(*)::int AS c FROM journal_entries WHERE source_type='payment' AND source_id=$1::bigint`,
      first.payment.id
    );
    assert.equal(pcount[0].c, 1);
    assert.equal(jcount[0].c, 1);
    await assertInvariants(prisma);
  });

  await t.test("P7 same key, different bill rejected", async () => {
    const billA = await confirmedPayable("2000.00", fx.t2);
    const billB = await confirmedPayable("2000.00", fx.t3);
    const k = key();
    await payments.record(billA, { amount: "500", payment_date: today, idempotency_key: k }, null);
    await assert.rejects(
      () => payments.record(billB, { amount: "500", payment_date: today, idempotency_key: k }, null),
      (err) => err.status === 409
    );
    await assertInvariants(prisma);
  });

  await t.test("P8 reverse part payment returns the due to open", async () => {
    const billId = await confirmedPayable("10000.00", fx.t1);
    const paid = await payments.record(
      billId,
      { amount: "3000", payment_date: today, idempotency_key: key() },
      null
    );
    const reversed = await payments.reverse(paid.payment.id, "entered twice", null);
    assert.equal(reversed.payment.status, "reversed");
    assert.equal(reversed.payment.reverse_reason, "entered twice");

    const due = await readDue(billId);
    assert.equal(due.paid, "0.00");
    assert.equal(due.outstanding, "10000.00");
    assert.equal(due.status, "open");

    const rev = await prisma.$queryRawUnsafe(
      `SELECT COUNT(*)::int AS c FROM journal_entries
        WHERE source_type='payment' AND source_id=$1::bigint AND kind='reversal'`,
      paid.payment.id
    );
    assert.equal(rev[0].c, 1);
    await assertInvariants(prisma);
  });

  await t.test("P9 double reversal rejected", async () => {
    const billId = await confirmedPayable("10000.00", fx.t2);
    const paid = await payments.record(
      billId,
      { amount: "4000", payment_date: today, idempotency_key: key() },
      null
    );
    await payments.reverse(paid.payment.id, "first", null);
    await assert.rejects(
      () => payments.reverse(paid.payment.id, "second", null),
      (err) => err.status === 409
    );
    await assertInvariants(prisma);
  });

  await t.test("P10 receivable payment direction", async () => {
    const [fresh] = await prisma.$queryRawUnsafe(
      `INSERT INTO traders (name, phone) VALUES ('Trader Ten','0300-10') RETURNING id::text AS id`
    );
    const billId = await createDraftBill(prisma, {
      traderId: fresh.id,
      direction: "receivable_from_trader",
      gross: "50000.00",
      billDate: BILL_DATE,
    });
    await bills.confirm(billId, null);
    const out = await payments.record(
      billId,
      { amount: "20000", payment_date: today, idempotency_key: key() },
      null
    );
    const cashLine = out.journal_entry.lines.find((l) => l.account_code === "1000");
    const recvLine = out.journal_entry.lines.find((l) => l.account_code === "1100");
    assert.equal(cashLine.debit, "20000.00");
    assert.equal(recvLine.credit, "20000.00");
    assert.equal(recvLine.trader_id, fresh.id);

    const bal = await prisma.$queryRawUnsafe(
      `SELECT running_balance::text AS bal FROM v_trader_ledger
        WHERE trader_id=$1::bigint
        ORDER BY entry_date DESC, entry_id DESC, line_id DESC LIMIT 1`,
      fresh.id
    );
    assert.equal(bal[0].bal, "-30000.00");
    await assertInvariants(prisma);
  });

  await t.test("P11 void blocked until payments reversed", async () => {
    const billId = await confirmedPayable("8000.00", fx.t3);
    const paid = await payments.record(
      billId,
      { amount: "2500", payment_date: today, idempotency_key: key() },
      null
    );
    await assert.rejects(
      () => bills.voidBill(billId, "bad bill", null),
      /reverse payments first/i
    );
    await payments.reverse(paid.payment.id, "voiding bill", null);
    const voided = await bills.voidBill(billId, "bad bill", null);
    assert.equal(voided.bill.status, "void");
    const due = await readDue(billId);
    assert.equal(due.status, "void");
    await assertInvariants(prisma);
  });

  await t.test("P12 future and pre-bill payment dates rejected", async () => {
    const billId = await confirmedPayable("1000.00", fx.t1);
    await assert.rejects(
      () => payments.record(billId, { amount: "10", payment_date: "2999-01-01", idempotency_key: key() }, null),
      (err) => err.status === 400
    );
    await assert.rejects(
      () => payments.record(billId, { amount: "10", payment_date: "2019-12-31", idempotency_key: key() }, null),
      (err) => err.status === 400
    );
    await assertInvariants(prisma);
  });

  await t.test("P13 failure after payment journal insert rolls back atomically", async () => {
    const billId = await confirmedPayable("1000.00", fx.t2);
    engine.setTestHookAfterJournalInsert(async ({ kind }) => {
      if (kind === "payment-post") throw new Error("forced payment failure");
    });
    try {
      await assert.rejects(
        () =>
          payments.record(
            billId,
            { amount: "250", payment_date: today, idempotency_key: key() },
            null
          ),
        /forced payment failure/
      );
    } finally {
      engine.setTestHookAfterJournalInsert(null);
    }

    const pcount = await prisma.$queryRawUnsafe(
      `SELECT COUNT(*)::int AS c FROM payments WHERE bill_id=$1::bigint`,
      billId
    );
    const jcount = await prisma.$queryRawUnsafe(
      `SELECT COUNT(*)::int AS c FROM journal_entries
        WHERE source_type='payment' AND source_id IN (SELECT id FROM payments WHERE bill_id=$1::bigint)`,
      billId
    );
    assert.equal(pcount[0].c, 0);
    assert.equal(jcount[0].c, 0);
    const due = await readDue(billId);
    assert.equal(due.paid, "0.00");
    assert.equal(due.status, "open");
    await assertInvariants(prisma);
  });

  await t.test("P14 cash book matches the cash ledger", async () => {
    const expected = await cashBalance();
    const daily = await cashbook.cashBook({
      view: "daily",
      page: 1,
      limit: 20,
    });
    assert.equal(daily.closing_balance, expected);
    assert.ok(Array.isArray(daily.rows));

    const lines = await cashbook.cashBook({
      view: "lines",
      page: 1,
      limit: 100,
    });
    assert.equal(lines.closing_balance, expected);
    assert.equal(
      lines.totals.cash_in,
      (await prisma.$queryRawUnsafe(
        `SELECT round(COALESCE(SUM(cash_in),0),2)::text AS v FROM v_cash_book_lines`
      ))[0].v
    );
    await assertInvariants(prisma);
  });
});
