const Decimal = require("decimal.js");
const { writeAudit } = require("../lib/audit");
const { businessToday } = require("../lib/businessDate");
const {
  buildBillPostingLines,
  buildPaymentPostingLines,
} = require("./postingRules");

const ENTRY_COLUMNS = `
  id::text AS id,
  entry_no,
  entry_date::text AS entry_date,
  source_type,
  source_id::text AS source_id,
  kind,
  reverses_entry_id::text AS reverses_entry_id,
  description,
  created_by::text AS created_by,
  created_at
`;

const ENTRY_LINE_COLUMNS = `
  jl.id::text AS id,
  jl.entry_id::text AS entry_id,
  jl.account_id::text AS account_id,
  a.code AS account_code,
  a.name AS account_name,
  jl.trader_id::text AS trader_id,
  jl.debit::text AS debit,
  jl.credit::text AS credit,
  jl.entry_component,
  jl.is_memo,
  jl.memo_amount::text AS memo_amount,
  jl.bill_id::text AS bill_id,
  jl.bill_item_id::text AS bill_item_id,
  jl.line_note
`;

async function loadBill(client, billId) {
  const rows = await client.$queryRawUnsafe(
    `SELECT b.id::text AS id,
            b.bill_no,
            b.direction,
            b.bill_date::text AS bill_date,
            b.gross_amount::text AS gross_amount,
            b.net_amount::text AS net_amount,
            b.total_deductions::text AS total_deductions,
            b.actual_sales_total::text AS actual_sales_total,
            b.inayat_sale_total::text AS inayat_sale_total,
            b.displayed_sales_total::text AS displayed_sales_total,
            b.vehicle_id::text AS vehicle_id,
            b.cash_sales_total::text AS cash_sales_total,
            b.credit_sales_total::text AS credit_sales_total,
            b.trader_id::text AS trader_id,
            t.name AS trader_name
       FROM bills b
       JOIN traders t ON t.id = b.trader_id
      WHERE b.id = $1::bigint`,
    billId
  );
  return rows[0] ?? null;
}

async function loadDeductions(client, billId) {
  return client.$queryRawUnsafe(
    `SELECT d.id::text AS id,
            d.amount::text AS amount,
            d.calc_method,
            d.value::text AS value,
            d.note,
            dt.name AS type_name,
            a.id::text AS account_id,
            a.code AS account_code,
            a.name AS account_name
       FROM bill_deductions d
       JOIN deduction_types dt ON dt.id = d.deduction_type_id
       JOIN accounts a        ON a.id = dt.account_id
      WHERE d.bill_id = $1::bigint
      ORDER BY d.id ASC`,
    billId
  );
}

async function loadAccountsByCode(client) {
  const rows = await client.$queryRawUnsafe(
    `SELECT id::text AS id, code, name FROM accounts`
  );
  const map = {};
  for (const row of rows) map[row.code] = row;
  return map;
}

async function loadEntryWithLines(client, entryId) {
  const rows = await client.$queryRawUnsafe(
    `SELECT ${ENTRY_COLUMNS} FROM journal_entries WHERE id = $1::bigint`,
    entryId
  );
  const entry = rows[0];
  if (!entry) return null;

  entry.lines = await client.$queryRawUnsafe(
    `SELECT ${ENTRY_LINE_COLUMNS}
       FROM journal_lines jl
       JOIN accounts a ON a.id = jl.account_id
      WHERE jl.entry_id = $1::bigint
      ORDER BY jl.id ASC`,
    entryId
  );
  return entry;
}

let _testHookAfterJournalInsert = null;

function setTestHookAfterJournalInsert(fn) {
  _testHookAfterJournalInsert = fn;
}

async function insertLines(client, entryId, lines) {
  for (const line of lines) {
    await client.$queryRawUnsafe(
      `INSERT INTO journal_lines
         (entry_id, account_id, trader_id, debit, credit, line_note,
          entry_component, is_memo, memo_amount, bill_id, bill_item_id)
       VALUES ($1::bigint, $2::bigint, $3::bigint, $4::numeric, $5::numeric, $6,
               $7, $8, $9::numeric, $10::bigint, $11::bigint)`,
      entryId,
      line.account_id,
      line.trader_id ?? null,
      line.debit,
      line.credit,
      line.note ?? null,
      line.entry_component ?? null,
      line.is_memo === true,
      line.memo_amount ?? "0.00",
      line.bill_id ?? null,
      line.bill_item_id ?? null
    );
  }
}

/**
 * Posts one balanced journal entry for a confirmed bill.
 * Must be called inside the caller's transaction, after the bill row is locked
 * and recalculateBill() has run. Never reads figures from request data.
 */
async function postBillConfirmation(client, billId, actorId, saleDifference = "0.00", unsoldAmount = "0.00") {
  const bill = await loadBill(client, billId);
  if (!bill) throw new Error(`bill ${billId} not found`);

  const deductions = await loadDeductions(client, billId);
  const accountsByCode = await loadAccountsByCode(client);
  const lines = buildBillPostingLines({ ...bill, sale_difference: saleDifference, unsold_amount: unsoldAmount }, deductions, accountsByCode);

  const entryRows = await client.$queryRawUnsafe(
    `INSERT INTO journal_entries (entry_date, source_type, source_id, kind, description, created_by)
     VALUES ($1::date, 'bill', $2::bigint, 'post', $3, $4::bigint)
     RETURNING id::text AS id`,
    bill.bill_date,
    bill.id,
    `Bill ${bill.bill_no} - ${bill.trader_name}`,
    actorId ?? null
  );
  const entryId = entryRows[0].id;

  await insertLines(client, entryId, lines);

  if (typeof _testHookAfterJournalInsert === "function") {
    await _testHookAfterJournalInsert({
      client,
      kind: "bill-post",
      billId,
      entryId,
      lines,
    });
  }

  let due = null;
  if (new Decimal(bill.net_amount).gt(0)) {
    const dueRows = await client.$queryRawUnsafe(
      `INSERT INTO bill_dues (bill_id, trader_id, direction, original_amount, status)
       VALUES ($1::bigint, $2::bigint, $3, $4::numeric, 'open')
       RETURNING id::text AS id,
                 bill_id::text AS bill_id,
                 trader_id::text AS trader_id,
                 direction,
                 original_amount::text AS original_amount,
                 paid_amount::text AS paid_amount,
                 outstanding_amount::text AS outstanding_amount,
                 status,
                 created_at,
                 updated_at`,
      bill.id,
      bill.trader_id,
      bill.direction,
      bill.net_amount
    );
    due = dueRows[0] ?? null;
  }

  const entry = await loadEntryWithLines(client, entryId);

  await writeAudit(client, {
    entityType: "journal_entry",
    entityId: entryId,
    action: "post",
    newData: { entry },
    actorId,
  });

  return { entry, lines: entry.lines, due };
}

/**
 * Posts a reversal entry that mirrors the bill's original posting.
 * Journal rows are immutable, so corrections are always new entries.
 */
async function reverseBillPosting(client, billId, reason, actorId) {
  const originalRows = await client.$queryRawUnsafe(
    `SELECT id::text AS id, entry_no
       FROM journal_entries
      WHERE source_type = 'bill' AND source_id = $1::bigint AND kind = 'post'`,
    billId
  );
  const original = originalRows[0];
  if (!original) throw new Error(`no posted journal entry for bill ${billId}`);

  const originalLines = await client.$queryRawUnsafe(
    `SELECT account_id::text AS account_id,
            trader_id::text AS trader_id,
            debit::text AS debit,
            credit::text AS credit,
            entry_component,
            is_memo,
            memo_amount::text AS memo_amount,
            bill_id::text AS bill_id,
            bill_item_id::text AS bill_item_id,
            line_note
       FROM journal_lines
      WHERE entry_id = $1::bigint
      ORDER BY id ASC`,
    original.id
  );

  const entryRows = await client.$queryRawUnsafe(
    `INSERT INTO journal_entries (entry_date, source_type, source_id, kind, reverses_entry_id, description, created_by)
     VALUES ($1::date, 'bill', $2::bigint, 'reversal', $3::bigint, $4, $5::bigint)
     RETURNING id::text AS id`,
    businessToday(),
    billId,
    original.id,
    `Reversal of ${original.entry_no}: ${reason}`,
    actorId ?? null
  );
  const entryId = entryRows[0].id;

  for (const line of originalLines) {
    await client.$queryRawUnsafe(
      `INSERT INTO journal_lines
         (entry_id, account_id, trader_id, debit, credit, line_note,
          entry_component, is_memo, memo_amount, bill_id, bill_item_id)
       VALUES ($1::bigint, $2::bigint, $3::bigint, $4::numeric, $5::numeric, $6,
               $7, $8, $9::numeric, $10::bigint, $11::bigint)`,
      entryId,
      line.account_id,
      line.trader_id ?? null,
      line.is_memo ? "0.00" : line.credit,
      line.is_memo ? "0.00" : line.debit,
      line.line_note ?? null,
      line.entry_component ?? null,
      line.is_memo === true,
      line.memo_amount ?? "0.00",
      line.bill_id ?? billId,
      line.bill_item_id ?? null
    );
  }

  const entry = await loadEntryWithLines(client, entryId);

  await writeAudit(client, {
    entityType: "journal_entry",
    entityId: entryId,
    action: "reverse",
    newData: { entry, reason },
    actorId,
  });

  return entry;
}

async function loadPayment(client, paymentId) {
  const rows = await client.$queryRawUnsafe(
    `SELECT p.id::text AS id,
            p.payment_no,
            p.bill_id::text AS bill_id,
            p.trader_id::text AS trader_id,
            p.direction,
            p.payment_date::text AS payment_date,
            p.amount::text AS amount,
            p.status,
            b.bill_no,
            t.name AS trader_name,
            t.marka AS trader_marka
       FROM payments p
       JOIN bills   b ON b.id = p.bill_id
       JOIN traders t ON t.id = p.trader_id
      WHERE p.id = $1::bigint`,
    paymentId
  );
  return rows[0] ?? null;
}

/**
 * Posts the cash movement for one recorded payment. Caller has already locked
 * the bill, its due, and the payment row, and incremented dues.paid_amount.
 */
async function postPayment(client, paymentId, actorId) {
  const payment = await loadPayment(client, paymentId);
  if (!payment) throw new Error(`payment ${paymentId} not found`);

  const accountsByCode = await loadAccountsByCode(client);
  const lines = buildPaymentPostingLines(payment, accountsByCode);

  const entryRows = await client.$queryRawUnsafe(
    `INSERT INTO journal_entries (entry_date, source_type, source_id, kind, description, created_by)
     VALUES ($1::date, 'payment', $2::bigint, 'post', $3, $4::bigint)
     RETURNING id::text AS id`,
    payment.payment_date,
    payment.id,
    `Payment ${payment.payment_no} - Bill ${payment.bill_no} - ${payment.trader_name}`,
    actorId ?? null
  );
  const entryId = entryRows[0].id;

  await insertLines(client, entryId, lines);

  if (typeof _testHookAfterJournalInsert === "function") {
    await _testHookAfterJournalInsert({
      client,
      kind: "payment-post",
      paymentId: payment.id,
      billId: payment.bill_id,
      entryId,
      lines,
    });
  }

  const entry = await loadEntryWithLines(client, entryId);

  await writeAudit(client, {
    entityType: "payment",
    entityId: payment.id,
    action: "post",
    newData: { payment, entry },
    actorId,
  });

  return { entry, lines: entry.lines, payment };
}

/**
 * Posts a reversal entry that mirrors a payment's original posting. Payments
 * themselves are marked reversed by the service; journal rows stay immutable.
 */
async function reversePayment(client, paymentId, reason, actorId) {
  const payment = await loadPayment(client, paymentId);
  if (!payment) throw new Error(`payment ${paymentId} not found`);

  const originalRows = await client.$queryRawUnsafe(
    `SELECT id::text AS id, entry_no
       FROM journal_entries
      WHERE source_type = 'payment' AND source_id = $1::bigint AND kind = 'post'`,
    paymentId
  );
  const original = originalRows[0];
  if (!original) {
    throw new Error(`no posted journal entry for payment ${paymentId}`);
  }

  const originalLines = await client.$queryRawUnsafe(
    `SELECT account_id::text AS account_id,
            trader_id::text AS trader_id,
            debit::text AS debit,
            credit::text AS credit,
            line_note
       FROM journal_lines
      WHERE entry_id = $1::bigint
      ORDER BY id ASC`,
    original.id
  );

  const entryRows = await client.$queryRawUnsafe(
    `INSERT INTO journal_entries (entry_date, source_type, source_id, kind, reverses_entry_id, description, created_by)
     VALUES ($1::date, 'payment', $2::bigint, 'reversal', $3::bigint, $4, $5::bigint)
     RETURNING id::text AS id`,
    businessToday(),
    payment.id,
    original.id,
    `Reversal of ${original.entry_no}: ${reason}`,
    actorId ?? null
  );
  const entryId = entryRows[0].id;

  for (const line of originalLines) {
    await client.$queryRawUnsafe(
      `INSERT INTO journal_lines (entry_id, account_id, trader_id, debit, credit, line_note)
       VALUES ($1::bigint, $2::bigint, $3::bigint, $4::numeric, $5::numeric, $6)`,
      entryId,
      line.account_id,
      line.trader_id ?? null,
      line.credit,
      line.debit,
      line.line_note ?? null
    );
  }

  if (typeof _testHookAfterJournalInsert === "function") {
    await _testHookAfterJournalInsert({
      client,
      kind: "payment-reversal",
      paymentId: payment.id,
      billId: payment.bill_id,
      entryId,
      lines: originalLines,
    });
  }

  const entry = await loadEntryWithLines(client, entryId);

  await writeAudit(client, {
    entityType: "payment",
    entityId: payment.id,
    action: "reverse",
    newData: { payment, entry, reason },
    actorId,
  });

  return entry;
}

module.exports = {
  postBillConfirmation,
  reverseBillPosting,
  postPayment,
  reversePayment,
  loadEntryWithLines,
  loadAccountsByCode,
  setTestHookAfterJournalInsert,
};
