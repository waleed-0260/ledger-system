const Decimal = require("decimal.js");
const { writeAudit } = require("../lib/audit");
const { buildBillPostingLines } = require("./postingRules");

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

async function insertLines(client, entryId, lines) {
  for (const line of lines) {
    await client.$queryRawUnsafe(
      `INSERT INTO journal_lines (entry_id, account_id, trader_id, debit, credit, line_note)
       VALUES ($1::bigint, $2::bigint, $3::bigint, $4::numeric, $5::numeric, $6)`,
      entryId,
      line.account_id,
      line.trader_id ?? null,
      line.debit,
      line.credit,
      line.note ?? null
    );
  }
}

/**
 * Posts one balanced journal entry for a confirmed bill.
 * Must be called inside the caller's transaction, after the bill row is locked
 * and recalculateBill() has run. Never reads figures from request data.
 */
async function postBillConfirmation(client, billId, actorId) {
  const bill = await loadBill(client, billId);
  if (!bill) throw new Error(`bill ${billId} not found`);

  const deductions = await loadDeductions(client, billId);
  const accountsByCode = await loadAccountsByCode(client);
  const lines = buildBillPostingLines(bill, deductions, accountsByCode);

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
            line_note
       FROM journal_lines
      WHERE entry_id = $1::bigint
      ORDER BY id ASC`,
    original.id
  );

  const entryRows = await client.$queryRawUnsafe(
    `INSERT INTO journal_entries (entry_date, source_type, source_id, kind, reverses_entry_id, description, created_by)
     VALUES (CURRENT_DATE, 'bill', $1::bigint, 'reversal', $2::bigint, $3, $4::bigint)
     RETURNING id::text AS id`,
    billId,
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

module.exports = {
  postBillConfirmation,
  reverseBillPosting,
  loadEntryWithLines,
  loadAccountsByCode,
};
