const Decimal = require("decimal.js");
const { prisma } = require("../db");
const { writeAudit } = require("../lib/audit");
const { badRequest, notFound } = require("../lib/errors");
const { businessToday } = require("../lib/businessDate");

const CATEGORY_CODES = {
  commission: "commission",
  munshiana: "munshiana",
  bastoori: "bastoori",
  mazdoori: "mazdoori",
  laaga: "laaga",
  "local kiraaya": "local_kiraaya",
  "local kiraaye": "local_kiraaya",
  freight: "local_kiraaya",
  market: "other",
  discount: "other",
};

function inferCategoryCode(deduction) {
  const name = String(deduction.type_name ?? deduction.name ?? "").trim().toLowerCase();
  if (name.includes("commission")) return "commission";
  if (name.includes("munshiana") || name.includes("منشیانہ")) return "munshiana";
  if (name.includes("bastoori") || name.includes("bastori")) return "bastoori";
  if (name.includes("mazdoor") || name.includes("labor") || name.includes("labour")) return "mazdoori";
  if (name.includes("laaga")) return "laaga";
  if (name.includes("kiraay") || name.includes("kira") || name.includes("freight")) return "local_kiraaya";
  if (name.includes("market")) return "other";
  if (name.includes("discount")) return "other";
  return CATEGORY_CODES[name] ?? "other";
}

async function getCategory(client, code) {
  const rows = await client.$queryRawUnsafe(
    `SELECT id::text AS id, code, name_en, name_ur
       FROM expense_categories
      WHERE code = $1 AND is_active = TRUE
      FOR UPDATE`,
    code
  );
  if (!rows[0]) throw badRequest(`expense category "${code}" is not configured`);
  return rows[0];
}

async function nextBalance(client, categoryId) {
  const rows = await client.$queryRawUnsafe(
    `SELECT closing_balance::text AS closing_balance
       FROM expense_entries
      WHERE category_id = $1::bigint
      ORDER BY entry_date DESC, id DESC
      LIMIT 1
      FOR UPDATE`,
    categoryId
  );
  return rows[0]?.closing_balance ?? "0.00";
}

async function insertEntry(client, {
  entryDate,
  categoryId,
  amount,
  paidTo = null,
  paymentMethod = "cash",
  billId = null,
  traderId = null,
  vehicleId = null,
  sourceType,
  sourceId,
  isReversal = false,
  reversesEntryId = null,
  enteredBy = null,
  notes = null,
  createdBy = null,
}) {
  const value = new Decimal(String(amount ?? 0));
  if (value.isNegative()) throw badRequest("expense amount cannot be negative");
  if (value.isZero()) return null;

  const existing = await client.$queryRawUnsafe(
    `SELECT id::text AS id
       FROM expense_entries
      WHERE source_type = $1 AND source_id = $2::bigint AND category_id = $3::bigint
      LIMIT 1`,
    sourceType,
    sourceId,
    categoryId
  );
  if (existing[0]) return existing[0];

  const opening = await nextBalance(client, categoryId);
  const closing = isReversal
    ? new Decimal(opening).minus(value)
    : new Decimal(opening).plus(value);

  const rows = await client.$queryRawUnsafe(
    `INSERT INTO expense_entries
       (entry_date, category_id, amount, paid_to, payment_method, bill_id, trader_id, vehicle_id,
        source_type, source_id, entered_by, notes, is_reversal, reverses_entry_id,
        opening_balance, closing_balance, created_by)
     VALUES ($1::date, $2::bigint, $3::numeric, $4, $5, $6::bigint, $7::bigint, $8::bigint,
             $9, $10::bigint, $11, $12, $13, $14::bigint,
             $15::numeric, $16::numeric, $17::bigint)
     RETURNING id::text AS id`,
    entryDate,
    categoryId,
    value.toFixed(2),
    paidTo,
    paymentMethod,
    billId,
    traderId,
    vehicleId,
    sourceType,
    sourceId,
    enteredBy,
    notes,
    isReversal,
    reversesEntryId,
    opening,
    closing.toFixed(2),
    createdBy
  );
  return rows[0];
}

async function postBillExpenses(client, bill, deductions, actorId) {
  const amounts = new Map();
  for (const deduction of deductions ?? []) {
    const amount = new Decimal(String(deduction.amount ?? 0));
    if (amount.isZero()) continue;
    const code = inferCategoryCode(deduction);
    if (code === "laaga" && new Decimal(String(bill.laaga_amount ?? 0)).gt(0)) {
      continue;
    }
    amounts.set(code, (amounts.get(code) ?? new Decimal(0)).plus(amount));
  }

  const posted = [];
  for (const [code, amount] of amounts) {
    const category = await getCategory(client, code);
    const entry = await insertEntry(client, {
      entryDate: bill.bill_date,
      categoryId: category.id,
      amount: amount.toFixed(2),
      billId: bill.id,
      traderId: bill.trader_id,
      sourceType: "bill",
      sourceId: bill.id,
      enteredBy: "system (bill book)",
      notes: `Auto-posted from bill ${bill.bill_no}`,
      createdBy: actorId,
    });
    if (entry) posted.push({ ...entry, category_code: code, amount: amount.toFixed(2) });
  }

  await writeAudit(client, {
    entityType: "expense_ledger",
    entityId: bill.id,
    action: "bill_post",
    newData: { bill_id: bill.id, entries: posted },
    actorId,
  });
  return posted;
}

async function postBillLaaga(client, bill, actorId) {
  const amount = new Decimal(String(bill.laaga_amount ?? 0));
  if (!amount.gt(0)) return null;

  const category = await getCategory(client, "laaga");
  const entry = await insertEntry(client, {
    entryDate: bill.bill_date,
    categoryId: category.id,
    amount: amount.toFixed(2),
    billId: bill.id,
    traderId: bill.trader_id,
    sourceType: "bill",
    sourceId: bill.id,
    enteredBy: "system (bill book)",
    notes: `Laaga from bill ${bill.bill_no}`,
    createdBy: actorId,
  });

  await writeAudit(client, {
    entityType: "expense_ledger",
    entityId: bill.id,
    action: "laaga_post",
    newData: {
      bill_id: bill.id,
      enabled: bill.laaga_enabled,
      rate: bill.laaga_rate,
      amount: amount.toFixed(2),
      entry_id: entry.id,
    },
    actorId,
  });
  return { ...entry, category_code: "laaga", amount: amount.toFixed(2) };
}

async function reverseBillExpenses(client, bill, reason, actorId) {
  const originalRows = await client.$queryRawUnsafe(
    `SELECT ee.id::text AS id, ee.category_id::text AS category_id,
            ee.amount::text AS amount
       FROM expense_entries ee
      WHERE ee.source_type = 'bill' AND ee.source_id = $1::bigint
        AND ee.is_reversal = FALSE
      ORDER BY ee.id`,
    bill.id
  );

  const reversed = [];
  for (const original of originalRows) {
    const category = await client.$queryRawUnsafe(
      `SELECT id::text AS id FROM expense_categories WHERE id = $1::bigint FOR UPDATE`,
      original.category_id
    );
    const entry = await insertEntry(client, {
      entryDate: businessToday(),
      categoryId: category[0].id,
      amount: original.amount,
      billId: bill.id,
      traderId: bill.trader_id,
      sourceType: "bill_reversal",
      sourceId: bill.id,
      isReversal: true,
      reversesEntryId: original.id,
      enteredBy: "system (bill book)",
      notes: reason,
      createdBy: actorId,
    });
    if (entry) reversed.push(entry);
  }

  await writeAudit(client, {
    entityType: "expense_ledger",
    entityId: bill.id,
    action: "bill_reverse",
    newData: { bill_id: bill.id, entries: reversed, reason },
    actorId,
  });
  return reversed;
}

function parseDate(value) {
  return typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value)
    ? value
    : null;
}

async function dailySummary({ from, to, categoryId }) {
  if (from && to && from > to) throw badRequest("from cannot be after to");
  const params = [];
  const where = [];
  if (from) { params.push(from); where.push(`ee.entry_date >= $${params.length}::date`); }
  if (to) { params.push(to); where.push(`ee.entry_date <= $${params.length}::date`); }
  if (categoryId) { params.push(categoryId); where.push(`ee.category_id = $${params.length}::bigint`); }
  const whereSql = where.length ? `WHERE ${where.join(" AND ")}` : "";
  const rows = await prisma.$queryRawUnsafe(
    `SELECT ee.entry_date::text AS entry_date,
            ec.id::text AS category_id,
            ec.code AS category_code,
            ec.name_en,
            ec.name_ur,
            COALESCE(SUM(CASE WHEN ee.is_reversal THEN -ee.amount ELSE ee.amount END), 0)::text AS amount
       FROM expense_entries ee
       JOIN expense_categories ec ON ec.id = ee.category_id
       ${whereSql}
       GROUP BY ee.entry_date, ec.id, ec.code, ec.name_en, ec.name_ur
       ORDER BY ee.entry_date DESC, ec.sort_order, ec.id`,
    ...params
  );
  return { from: parseDate(from), to: parseDate(to), category_id: categoryId ?? null, rows };
}

async function listEntries({ from, to, categoryId, categoryCode, billId, page, limit }) {
  if (from && to && from > to) throw badRequest("from cannot be after to");
  const params = [];
  const where = [];
  if (from) { params.push(from); where.push(`ee.entry_date >= $${params.length}::date`); }
  if (to) { params.push(to); where.push(`ee.entry_date <= $${params.length}::date`); }
  if (categoryId) { params.push(categoryId); where.push(`ee.category_id = $${params.length}::bigint`); }
  if (categoryCode) { params.push(categoryCode); where.push(`ec.code = $${params.length}`); }
  if (billId) { params.push(billId); where.push(`ee.bill_id = $${params.length}::bigint`); }
  const whereSql = where.length ? `WHERE ${where.join(" AND ")}` : "";
  const countRows = await prisma.$queryRawUnsafe(
    `SELECT COUNT(*)::int AS total
       FROM expense_entries ee
       JOIN expense_categories ec ON ec.id = ee.category_id
       ${whereSql}`,
    ...params
  );
  params.push(limit);
  const limitIndex = params.length;
  params.push((page - 1) * limit);
  const offsetIndex = params.length;
  const rows = await prisma.$queryRawUnsafe(
    `SELECT ee.id::text AS id, ee.entry_date::text AS entry_date,
            ee.category_id::text AS category_id, ec.code AS category_code,
            ec.name_en AS category_name_en, ec.name_ur AS category_name_ur,
            ee.amount::text AS amount, ee.paid_to, ee.payment_method,
            ee.bill_id::text AS bill_id, ee.trader_id::text AS trader_id,
            ee.vehicle_id::text AS vehicle_id, ee.source_type,
            ee.source_id::text AS source_id, ee.entered_by, ee.notes,
            ee.is_reversal, ee.reverses_entry_id::text AS reverses_entry_id,
            ee.opening_balance::text AS opening_balance,
            ee.closing_balance::text AS closing_balance,
            ee.created_by::text AS created_by, ee.created_at
       FROM expense_entries ee
       JOIN expense_categories ec ON ec.id = ee.category_id
       ${whereSql}
       ORDER BY ee.entry_date DESC, ee.id DESC
       LIMIT $${limitIndex} OFFSET $${offsetIndex}`,
    ...params
  );
  return {
    from: parseDate(from),
    to: parseDate(to),
    category_id: categoryId ?? null,
    category_code: categoryCode ?? null,
    bill_id: billId ?? null,
    page,
    limit,
    total: countRows[0]?.total ?? 0,
    rows,
  };
}

async function createManual(payload, actorId) {
  const row = await prisma.$transaction(async (tx) => {
    const category = await getCategory(tx, payload.category_code);
    const entry = await insertEntry(tx, {
      entryDate: payload.entry_date,
      categoryId: category.id,
      amount: payload.amount,
      paidTo: payload.paid_to ?? null,
      paymentMethod: payload.payment_method,
      paidTo: payload.paid_to,
      vehicleId: payload.vehicle_id,
      sourceType: "manual",
      sourceId: null,
      enteredBy: "logged-in user",
      notes: payload.notes,
      createdBy: actorId,
    });
    if (!entry) throw badRequest("amount must be greater than zero");
    const entries = await tx.$queryRawUnsafe(
      `SELECT ee.id::text AS id, ee.entry_date::text AS entry_date,
              ee.category_id::text AS category_id, ec.code AS category_code,
              ee.amount::text AS amount, ee.paid_to, ee.payment_method,
              ee.source_type, ee.entered_by, ee.notes,
              ee.opening_balance::text AS opening_balance,
              ee.closing_balance::text AS closing_balance
         FROM expense_entries ee
         JOIN expense_categories ec ON ec.id = ee.category_id
        WHERE ee.id = $1::bigint`,
      entry.id
    );
    await writeAudit(tx, {
      entityType: "expense_ledger",
      entityId: entry.id,
      action: "manual_create",
      newData: entries[0],
      actorId,
    });
    return entries[0];
  });
  return row;
}

async function recalculate(actorId) {
  return prisma.$transaction(async (tx) => {
    await tx.$executeRawUnsafe(
      `SELECT set_config('app.allow_expense_recalculate', 'true', true)`
    );
    const categories = await tx.$queryRawUnsafe(
      `SELECT id::text AS id, code FROM expense_categories ORDER BY id`
    );
    const mismatches = [];
    for (const category of categories) {
      const entries = await tx.$queryRawUnsafe(
        `SELECT id::text AS id,
                amount::text AS amount,
                is_reversal,
                opening_balance::text AS opening_balance,
                closing_balance::text AS closing_balance
           FROM expense_entries
          WHERE category_id = $1::bigint
          ORDER BY entry_date, id`,
        category.id
      );
      let balance = new Decimal(0);
      for (const entry of entries) {
        const opening = balance.toFixed(2);
        balance = entry.is_reversal
          ? balance.minus(entry.amount)
          : balance.plus(entry.amount);
        const closing = balance.toFixed(2);
        if (entry.opening_balance !== opening || entry.closing_balance !== closing) {
          mismatches.push({
            entry_id: entry.id,
            category_code: category.code,
            stored_opening: entry.opening_balance,
            rebuilt_opening: opening,
            stored_closing: entry.closing_balance,
            rebuilt_closing: closing,
          });
        }
        await tx.$executeRawUnsafe(
          `UPDATE expense_entries
              SET opening_balance = $2::numeric, closing_balance = $3::numeric
            WHERE id = $1::bigint`,
          entry.id,
          opening,
          closing
        );
      }
    }
    await writeAudit(tx, {
      entityType: "expense_ledger",
      entityId: 0,
      action: "recalculate",
      newData: { mismatch_count: mismatches.length, mismatches },
      actorId,
    });
    return { mismatch_count: mismatches.length, mismatches };
  });
}

module.exports = {
  inferCategoryCode,
  postBillExpenses,
  postBillLaaga,
  reverseBillExpenses,
  dailySummary,
  listEntries,
  createManual,
  recalculate,
};
