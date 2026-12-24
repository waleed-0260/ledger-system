const Decimal = require("decimal.js");
const { prisma } = require("../db");
const { writeAudit } = require("../lib/audit");
const { badRequest, notFound, conflict } = require("../lib/errors");
const { calculateBillCollections } = require("./purchaserBillCollections");
const { businessToday } = require("../lib/businessDate");

const TX_OPTIONS = { maxWait: 10000, timeout: 30000 };

function normalizeName(value) {
  return String(value ?? "")
    .trim()
    .replace(/\s+/g, " ");
}

function normalizePhone(value) {
  if (value == null) return null;
  const raw = String(value).trim();
  if (!raw) return null;
  const hasPlus = raw.startsWith("+");
  const digits = raw.replace(/\D/g, "");
  if (!digits) return null;
  return `${hasPlus ? "+" : ""}${digits}`;
}

function textOrNull(value) {
  if (value == null) return null;
  const trimmed = String(value).trim();
  return trimmed === "" ? null : trimmed;
}

const PURCHASER_SELECT = `id::text AS id, code, COALESCE(buyer_number, code) AS buyer_number, name, phone, address,
  default_payment_type, notes, is_active, credit_limit::text AS credit_limit,
  opening_balance::text AS opening_balance, created_at`;

async function lockPurchaser(tx, id) {
  const rows = await tx.$queryRawUnsafe(
    `SELECT ${PURCHASER_SELECT}
       FROM purchasers WHERE id = $1::bigint FOR UPDATE`,
    id
  );
  return rows[0] ?? null;
}

async function balance(tx, purchaserId) {
  const rows = await tx.$queryRawUnsafe(
    `SELECT closing_balance::text AS balance
       FROM purchaser_ledger_entries
      WHERE purchaser_id = $1::bigint
      ORDER BY entry_date DESC, id DESC LIMIT 1`,
    purchaserId
  );
  return rows[0]?.balance ?? "0.00";
}

async function ensureOpeningEquityAccount(tx) {
  const rows = await tx.$queryRawUnsafe(
    `INSERT INTO accounts (code, name, type, is_system, is_active)
     VALUES ('3000', 'Opening Balance Equity', 'equity', TRUE, TRUE)
     ON CONFLICT (code) DO UPDATE SET name = EXCLUDED.name, is_active = TRUE
     RETURNING id::text AS id, code, name`
  );
  return rows[0];
}

async function postOpeningJournal(tx, { purchaser, amount, direction, entryDate, actorId, ledgerEntryId }) {
  const cash = await tx.$queryRawUnsafe(`SELECT id::text AS id FROM accounts WHERE code='1200'`);
  const equity = await tx.$queryRawUnsafe(`SELECT id::text AS id FROM accounts WHERE code='3000'`);
  if (!cash[0] || !equity[0]) throw badRequest("purchaser receivable or opening equity account is not configured");

  const journal = await tx.$queryRawUnsafe(
    `INSERT INTO journal_entries
       (entry_date,source_type,source_id,kind,description,created_by)
     VALUES ($1::date,'purchaser_opening',$2::bigint,'post',$3,$4::bigint)
     RETURNING id::text AS id`,
    entryDate,
    purchaser.id,
    `Opening balance for purchaser ${purchaser.name}`,
    actorId
  );
  await tx.$executeRawUnsafe(
    `INSERT INTO journal_lines (entry_id,account_id,debit,credit,line_note)
     VALUES ($1::bigint,$2::bigint,$3::numeric,$4::numeric,$5)`,
    journal[0].id,
    cash[0].id,
    direction === "debit" ? amount : "0.00",
    direction === "credit" ? amount : "0.00",
    `Purchaser ${purchaser.code} opening balance`
  );
  await tx.$executeRawUnsafe(
    `INSERT INTO journal_lines (entry_id,account_id,debit,credit,line_note)
     VALUES ($1::bigint,$2::bigint,$3::numeric,$4::numeric,$5)`,
    journal[0].id,
    equity[0].id,
    direction === "credit" ? amount : "0.00",
    direction === "debit" ? amount : "0.00",
    `Purchaser ${purchaser.code} opening balance`
  );
  await writeAudit(tx, {
    entityType: "purchaser_opening_journal",
    entityId: journal[0].id,
    action: "create",
    newData: { purchaser_id: purchaser.id, ledger_entry_id: ledgerEntryId, amount, direction },
    actorId,
  });
  return journal[0];
}

async function insertEntry(tx, {
  entryDate, purchaserId, billId = null, billNo = null, entryType,
  description = null, debit = "0.00", credit = "0.00",
  sourceType, sourceId = null, isReversal = false,
  reversesEntryId = null, notes = null, slipNo = null, createdBy = null,
}) {
  const d = new Decimal(String(debit));
  const c = new Decimal(String(credit));
  if (d.isNegative() || c.isNegative()) throw badRequest("ledger amounts cannot be negative");
  if (d.isZero() && c.isZero()) throw badRequest("entry amount must be greater than zero");
  if (!d.isZero() && !c.isZero()) throw badRequest("entry cannot have both debit and credit");

  const opening = new Decimal(await balance(tx, purchaserId));
  const closing = opening.plus(d).minus(c);
  let status = "credit";
  if (c.gt(0)) {
    status = c.eq(d) || closing.lte(0) ? "paid" : "partial";
  } else if (d.gt(0)) {
    status = "credit";
  }

  const rows = await tx.$queryRawUnsafe(
    `INSERT INTO purchaser_ledger_entries
       (entry_date, purchaser_id, bill_id, bill_no, entry_type, description,
         debit, credit, opening_balance, closing_balance, payment_status,
         source_type, source_id, is_reversal, reverses_entry_id, notes, slip_no, created_by)
      VALUES ($1::date,$2::bigint,$3::bigint,$4,$5,$6,$7::numeric,$8::numeric,
              $9::numeric,$10::numeric,$11,$12,$13::bigint,$14,$15::bigint,$16,$17,$18::bigint)
      RETURNING id::text AS id, entry_date::text AS entry_date,
        purchaser_id::text AS purchaser_id, bill_id::text AS bill_id, bill_no,
        entry_type, description, debit::text AS debit, credit::text AS credit,
        opening_balance::text AS opening_balance,
        closing_balance::text AS closing_balance, payment_status,
        source_type, source_id::text AS source_id, is_reversal,
        reverses_entry_id::text AS reverses_entry_id, notes, slip_no,
        created_by::text AS created_by, created_at`,
     entryDate, purchaserId, billId, billNo, entryType, description,
     d.toFixed(2), c.toFixed(2), opening.toFixed(2), closing.toFixed(2),
     status, sourceType, sourceId, isReversal, reversesEntryId, notes,
     textOrNull(slipNo), createdBy
   );
  return rows[0];
}

async function findDuplicates(tx, { name, phone, excludeId = null }) {
  const normName = normalizeName(name).toLowerCase();
  const normPhone = normalizePhone(phone);
  if (!normName || !normPhone) return [];
  const params = [normName, normPhone];
  let sql = `SELECT id::text AS id, code, COALESCE(buyer_number, code) AS buyer_number, name, phone, is_active
       FROM purchasers
      WHERE lower(regexp_replace(btrim(name), '\s+', ' ', 'g')) = $1
        AND regexp_replace(COALESCE(phone,''), '\D', '', 'g') = regexp_replace($2, '\D', '', 'g')`;
  if (excludeId) {
    params.push(excludeId);
    sql += ` AND id <> $${params.length}::bigint`;
  }
  sql += " ORDER BY id LIMIT 10";
  return tx.$queryRawUnsafe(sql, ...params);
}

async function create(payload, actorId) {
  const name = normalizeName(payload.name);
  const phone = normalizePhone(payload.phone);
  const address = textOrNull(payload.address);
  const notes = textOrNull(payload.notes);
  const openingDebit = new Decimal(String(payload.opening_balance ?? "0"));
  const openingCredit = new Decimal(String(payload.opening_credit ?? "0"));
  if (!openingDebit.gte(0) || !openingCredit.gte(0)) throw badRequest("opening debit and credit must be zero or greater");
  if (openingDebit.gt(0) && openingCredit.gt(0)) throw badRequest("opening balance cannot have both debit and credit");
  const openingDate = payload.opening_date ?? businessToday();

  return prisma.$transaction(async (tx) => {
    const duplicates = await findDuplicates(tx, { name, phone });
    if (duplicates.length > 0 && !payload.confirm_duplicate) {
      return { duplicate_warning: true, matches: duplicates };
    }

    const seq = await tx.$queryRawUnsafe(
      `SELECT nextval('purchaser_buyer_number_seq')::text AS n, nextval('purchaser_code_seq')::text AS c`
    );
    const buyerNumber = `B-${String(seq[0].n).padStart(6, "0")}`;
    const code = `P-${String(seq[0].c).padStart(6, "0")}`;

    const rows = await tx.$queryRawUnsafe(
      `INSERT INTO purchasers
         (code, buyer_number, name, phone, address, default_payment_type, notes, is_active, credit_limit, opening_balance, created_by)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9::numeric,$10::numeric,$11::bigint)
       RETURNING ${PURCHASER_SELECT}`,
      code,
      buyerNumber,
      name,
      phone,
      address,
      payload.default_payment_type ?? "credit",
      notes,
      payload.is_active ?? true,
      payload.credit_limit ?? null,
      openingDebit.toFixed(2),
      actorId
    );
    const purchaser = rows[0];

    let openingEntry = null;
    let openingJournal = null;
    if (openingDebit.gt(0) || openingCredit.gt(0)) {
      const direction = openingDebit.gt(0) ? "debit" : "credit";
      const amount = (openingDebit.gt(0) ? openingDebit : openingCredit).toFixed(2);
      await ensureOpeningEquityAccount(tx);
      openingEntry = await insertEntry(tx, {
        entryDate: openingDate,
        purchaserId: purchaser.id,
        entryType: "opening",
        description: "Opening balance",
        debit: openingDebit.toFixed(2),
        credit: openingCredit.toFixed(2),
        sourceType: "purchaser_opening",
        sourceId: purchaser.id,
        notes: "Opening balance",
        createdBy: actorId,
      });
      openingJournal = await postOpeningJournal(tx, {
        purchaser,
        amount,
        direction,
        entryDate: openingDate,
        actorId,
        ledgerEntryId: openingEntry.id,
      });
    }

    await writeAudit(tx, {
      entityType: "purchaser", entityId: purchaser.id, action: "create",
      newData: { ...purchaser, opening_entry_id: openingEntry?.id ?? null, opening_journal_id: openingJournal?.id ?? null },
      actorId,
    });
    return { ...purchaser, opening_entry: openingEntry, opening_journal_id: openingJournal?.id ?? null };
  }, TX_OPTIONS);
}
async function list({ search, type, active, page, limit }) {
  const params = [];
  const where = [];
  if (search) {
    params.push(`%${search}%`);
    const i = params.length;
    where.push(`(p.name ILIKE $${i} OR p.code ILIKE $${i} OR COALESCE(p.buyer_number,'') ILIKE $${i} OR COALESCE(p.phone,'') ILIKE $${i})`);
  }
  if (type) { params.push(type); where.push(`p.default_payment_type = $${params.length}`); }
  if (active === true || active === false) { params.push(active); where.push(`p.is_active = $${params.length}`); }
  const whereSql = where.length ? `WHERE ${where.join(" AND ")}` : "";
  const count = await prisma.$queryRawUnsafe(
    `SELECT COUNT(*)::int AS total FROM purchasers p ${whereSql}`, ...params
  );
  params.push(limit);
  const limitIndex = params.length;
  params.push((page - 1) * limit);
  const offsetIndex = params.length;
  const rows = await prisma.$queryRawUnsafe(
    `WITH latest AS (
       SELECT DISTINCT ON (purchaser_id) purchaser_id, closing_balance
       FROM purchaser_ledger_entries
       ORDER BY purchaser_id, entry_date DESC, id DESC
     ), received AS (
       SELECT purchaser_id, SUM(credit) AS total_received
       FROM purchaser_ledger_entries
       WHERE source_type IN ('receipt','bill_payment') AND is_reversal = FALSE
       GROUP BY purchaser_id
     )
     SELECT p.id::text AS id,p.code,COALESCE(p.buyer_number,p.code) AS buyer_number,p.name,p.phone,p.address,
            p.default_payment_type,p.notes,p.is_active,
            p.credit_limit::text AS credit_limit,p.opening_balance::text AS opening_balance,p.created_at,
            COALESCE(r.total_received,0.00::numeric)::text AS total_received,
            COALESCE(l.closing_balance,0)::text AS balance
       FROM purchasers p
       LEFT JOIN latest l ON l.purchaser_id=p.id
       LEFT JOIN received r ON r.purchaser_id=p.id
       ${whereSql}
       ORDER BY COALESCE(l.closing_balance,0) DESC,p.name,p.id
       LIMIT $${limitIndex} OFFSET $${offsetIndex}`,
    ...params
  );
  return { page, limit, total: count[0]?.total ?? 0, rows };
}

async function get(id) {
  const rows = await prisma.$queryRawUnsafe(
    `SELECT ${PURCHASER_SELECT} FROM purchasers WHERE id=$1::bigint`,
    id
  );
  if (!rows[0]) throw notFound("purchaser not found");
  return rows[0];
}

async function summary() {
  const rows = await prisma.$queryRawUnsafe(`
    WITH latest AS (
      SELECT DISTINCT ON (purchaser_id) purchaser_id, closing_balance
      FROM purchaser_ledger_entries
      ORDER BY purchaser_id, entry_date DESC, id DESC
    )
    SELECT
      COUNT(*)::int AS total,
      COUNT(*) FILTER (WHERE p.is_active = TRUE)::int AS active,
      COUNT(*) FILTER (WHERE p.is_active = FALSE)::int AS inactive,
      COUNT(*) FILTER (WHERE p.default_payment_type = 'cash')::int AS cash_default_count,
      COUNT(*) FILTER (WHERE p.default_payment_type = 'credit')::int AS credit_default_count,
      COALESCE(SUM(GREATEST(l.closing_balance, 0)),0)::text AS total_receivable,
      COALESCE(SUM(GREATEST(l.closing_balance, 0)),0)::text AS "totalOutstanding",
      COUNT(*) FILTER (WHERE p.is_active = FALSE AND COALESCE(l.closing_balance,0) <> 0)::int AS "inactiveWithBalance"
    FROM purchasers p
    LEFT JOIN latest l ON l.purchaser_id = p.id
  `);
  return rows[0];
}

async function update(id, payload, actorId) {
  return prisma.$transaction(async (tx) => {
    const old = await lockPurchaser(tx, id);
    if (!old) throw notFound("purchaser not found");
    const adjustmentDebit = new Decimal(String(payload.debit ?? "0"));
    const adjustmentCredit = new Decimal(String(payload.credit ?? "0"));
    if (!adjustmentDebit.gte(0) || !adjustmentCredit.gte(0)) throw badRequest("debit and credit must be zero or greater");
    if (adjustmentDebit.gt(0) && adjustmentCredit.gt(0)) throw badRequest("adjustment cannot have both debit and credit");
    const fields = {};
    if (payload.name !== undefined) fields.name = normalizeName(payload.name);
    if (payload.phone !== undefined) fields.phone = normalizePhone(payload.phone);
    if (payload.address !== undefined) fields.address = textOrNull(payload.address);
    if (payload.default_payment_type !== undefined) fields.default_payment_type = payload.default_payment_type;
    if (payload.notes !== undefined) fields.notes = textOrNull(payload.notes);
    const hasAdjustment = adjustmentDebit.gt(0) || adjustmentCredit.gt(0);
    if (Object.keys(fields).length === 0 && !hasAdjustment) throw badRequest("no valid fields to update");

    if (fields.name || fields.phone !== undefined) {
      const dupName = fields.name ?? old.name;
      const dupPhone = fields.phone !== undefined ? fields.phone : old.phone;
      const duplicates = await findDuplicates(tx, { name: dupName, phone: dupPhone, excludeId: id });
      if (duplicates.length > 0 && !payload.confirm_duplicate) {
        throw conflict("A purchaser with this name and phone already exists", { duplicates });
      }
    }

    let updatedPurchaser = old;
    if (Object.keys(fields).length > 0) {
      const sets = [];
      const values = [id];
      for (const [k, v] of Object.entries(fields)) {
        values.push(v);
        sets.push(`${k} = $${values.length}`);
      }
      const rows = await tx.$queryRawUnsafe(
        `UPDATE purchasers SET ${sets.join(", ")} WHERE id=$1::bigint RETURNING ${PURCHASER_SELECT}`,
        ...values
      );
      updatedPurchaser = rows[0];
      await writeAudit(tx, {
        entityType: "purchaser", entityId: id, action: "update",
        oldData: old, newData: updatedPurchaser, actorId,
      });
    }
    if (hasAdjustment) {
      const entry = await insertEntry(tx, {
        entryDate: businessToday(),
        purchaserId: id,
        entryType: "adjustment",
        description: "Manual purchaser balance adjustment",
        debit: adjustmentDebit.toFixed(2),
        credit: adjustmentCredit.toFixed(2),
        sourceType: "adjustment",
        notes: "Manual buyer balance adjustment",
        createdBy: actorId,
      });
      await writeAudit(tx, {
        entityType: "purchaser", entityId: id, action: "adjustment",
        newData: entry, actorId,
      });
    }
    return updatedPurchaser;
  }, TX_OPTIONS);
}

async function setActive(id, isActive, actorId) {
  return prisma.$transaction(async (tx) => {
    const purchaser = await lockPurchaser(tx, id);
    if (!purchaser) throw notFound("purchaser not found");
    if (!isActive) {
      const bal = new Decimal(await balance(tx, id));
      if (!bal.isZero()) {
        throw conflict(`Cannot deactivate purchaser with non-zero balance (${bal.toFixed(2)})`);
      }
    }
    const rows = await tx.$queryRawUnsafe(
      `UPDATE purchasers SET is_active=$2 WHERE id=$1::bigint RETURNING ${PURCHASER_SELECT}`,
      id, isActive
    );
    await writeAudit(tx, {
      entityType: "purchaser", entityId: id, action: isActive ? "reactivate" : "deactivate",
      oldData: purchaser, newData: rows[0], actorId,
    });
    return rows[0];
  }, TX_OPTIONS);
}

async function details(id, limit = 20) {
  const purchaser = await get(id);
  const bal = await balance(prisma, id);
  const rows = await prisma.$queryRawUnsafe(
    `SELECT id::text AS id, entry_date::text AS entry_date, bill_id::text AS bill_id, bill_no,
            entry_type, description, debit::text AS debit, credit::text AS credit,
             opening_balance::text AS opening_balance, closing_balance::text AS closing_balance,
             payment_status, source_type, source_id::text AS source_id, is_reversal, notes, slip_no, created_at
        FROM purchaser_ledger_entries WHERE purchaser_id=$1::bigint
       ORDER BY entry_date DESC, id DESC LIMIT $2::int`,
    id, limit
  );
  return { purchaser, balance: bal, entries: rows };
}

async function loadBillCollections(db, purchaserId) {
  const entries = await db.$queryRawUnsafe(
    `SELECT id::text AS id,entry_date::text AS entry_date,
            bill_id::text AS bill_id,entry_type,source_type,
            debit::text AS debit,credit::text AS credit
       FROM purchaser_ledger_entries
      WHERE purchaser_id=$1::bigint
      ORDER BY entry_date ASC,id ASC`,
    purchaserId
  );
  return calculateBillCollections(entries);
}

async function statement(id, { from, to, page, limit }) {
  const purchaser = await get(id);
  if (from && to && from > to) throw badRequest("from cannot be after to");
  const params = [id];
  const where = ["purchaser_id=$1::bigint"];
  if (from) { params.push(from); where.push(`entry_date >= $${params.length}::date`); }
  if (to) { params.push(to); where.push(`entry_date <= $${params.length}::date`); }
  const count = await prisma.$queryRawUnsafe(
    `SELECT COUNT(*)::int AS total FROM purchaser_ledger_entries WHERE ${where.join(" AND ")}`,
    ...params
  );
  params.push(limit);
  const li = params.length;
  params.push((page - 1) * limit);
  const oi = params.length;
  const rows = await prisma.$queryRawUnsafe(
    `SELECT id::text AS id,entry_date::text AS entry_date,
            purchaser_id::text AS purchaser_id,bill_id::text AS bill_id,bill_no,
            entry_type,description,debit::text AS debit,credit::text AS credit,
            opening_balance::text AS opening_balance,
            closing_balance::text AS closing_balance,payment_status,
             source_type,source_id::text AS source_id,is_reversal,
             reverses_entry_id::text AS reverses_entry_id,notes,slip_no,
             created_by::text AS created_by,created_at
        FROM purchaser_ledger_entries WHERE ${where.join(" AND ")}
       ORDER BY entry_date DESC,id DESC LIMIT $${li} OFFSET $${oi}`,
    ...params
  );
  const billCollections = await loadBillCollections(prisma, id);
  const rowsWithBillCollections = rows.map((row) => ({
    ...row,
    bill_collection:
      row.entry_type === "sale" && row.bill_id
        ? billCollections.get(String(row.bill_id)) ?? null
        : null,
  }));
  return {
    purchaser, page, limit, total: count[0]?.total ?? 0,
    balance: await balance(prisma, id), rows: rowsWithBillCollections,
  };
}

async function billCollection(db, purchaserId, billId) {
  const billCollections = await loadBillCollections(db, purchaserId);
  return billCollections.get(String(billId)) ?? null;
}

async function receipt(id, payload, actorId) {
  return prisma.$transaction(async (tx) => {
    const purchaser = await lockPurchaser(tx, id);
    if (!purchaser) throw notFound("purchaser not found");
    if (!purchaser.is_active) throw badRequest("purchaser is inactive");
    const amount = new Decimal(String(payload.amount));
    if (!amount.gt(0)) throw badRequest("receipt amount must be greater than zero");

    if (payload.idempotency_key) {
      const existing = await tx.$queryRawUnsafe(
        `SELECT id::text AS id, source_id::text AS source_id, slip_no
           FROM purchaser_ledger_entries
          WHERE purchaser_id=$1::bigint AND source_type='receipt'
            AND notes=$2 LIMIT 1`,
        id,
        `idempotency:${payload.idempotency_key}`
      );
      if (existing[0]) {
        return { idempotent_replay: true, entry_id: existing[0].id,
          cash_book_entry_id: existing[0].source_id, slip_no: existing[0].slip_no };
      }
    }

    const sequence = await tx.$queryRawUnsafe(
      `SELECT nextval('purchaser_receipt_seq')::text AS id`
    );
    const sourceId = sequence[0].id;
    const opening = new Decimal(await balance(tx, id));
    const entry = await insertEntry(tx, {
      entryDate: payload.receipt_date, purchaserId: id,
      entryType: amount.eq(opening) ? "cash_received" : "partial_payment",
      description: "Purchaser receipt", credit: amount.toFixed(2),
      sourceType: "receipt", sourceId,
      notes: payload.idempotency_key
        ? `idempotency:${payload.idempotency_key}` : payload.notes ?? null,
      slipNo: payload.slip_no,
      createdBy: actorId,
    });

    const cash = await tx.$queryRawUnsafe(`SELECT id::text AS id FROM accounts WHERE code='1000'`);
    const receivable = await tx.$queryRawUnsafe(`SELECT id::text AS id FROM accounts WHERE code='1200'`);
    if (!cash[0] || !receivable[0]) throw badRequest("cash or receivable account is not configured");

    const journal = await tx.$queryRawUnsafe(
      `INSERT INTO journal_entries
         (entry_date,source_type,source_id,kind,description,created_by)
       VALUES ($1::date,'purchaser_receipt',$2::bigint,'post',$3,$4::bigint)
       RETURNING id::text AS id`,
      payload.receipt_date, sourceId,
      `Receipt from purchaser ${purchaser.name}`, actorId
    );
    await tx.$executeRawUnsafe(
      `INSERT INTO journal_lines (entry_id,account_id,debit,credit,line_note)
       VALUES ($1::bigint,$2::bigint,$3::numeric,0,$4)`,
      journal[0].id, cash[0].id, amount.toFixed(2),
      `Purchaser ${purchaser.code} receipt`
    );
    await tx.$executeRawUnsafe(
      `INSERT INTO journal_lines (entry_id,account_id,debit,credit,line_note)
       VALUES ($1::bigint,$2::bigint,0,$3::numeric,$4)`,
      journal[0].id, receivable[0].id, amount.toFixed(2),
      `Purchaser ${purchaser.code} receipt`
    );

    await writeAudit(tx, {
      entityType: "purchaser_receipt", entityId: entry.id, action: "create",
      newData: { entry, journal_entry_id: journal[0].id }, actorId,
    });
    return { idempotent_replay: false, entry, cash_book_entry_id: journal[0].id };
  }, TX_OPTIONS);
}

async function adjustment(id, payload, actorId) {
  return prisma.$transaction(async (tx) => {
    const purchaser = await lockPurchaser(tx, id);
    if (!purchaser) throw notFound("purchaser not found");
    if (!payload.reason || payload.reason.trim().length < 3)
      throw badRequest("adjustment reason is required");
    const amount = new Decimal(String(payload.amount));
    if (!amount.gt(0)) throw badRequest("adjustment amount must be greater than zero");
    const entry = await insertEntry(tx, {
      entryDate: payload.entry_date, purchaserId: id,
      entryType: "adjustment", description: "Purchaser adjustment",
      debit: payload.direction === "increase" ? amount.toFixed(2) : "0.00",
      credit: payload.direction === "decrease" ? amount.toFixed(2) : "0.00",
      sourceType: "adjustment", notes: payload.reason, createdBy: actorId,
    });
    await writeAudit(tx, {
      entityType: "purchaser", entityId: id, action: "adjustment",
      newData: entry, actorId,
    });
    return entry;
  }, TX_OPTIONS);
}

async function returnRefund(id, payload, actorId) {
  return prisma.$transaction(async (tx) => {
    const purchaser = await lockPurchaser(tx, id);
    if (!purchaser) throw notFound("purchaser not found");
    if (!payload.reason || payload.reason.trim().length < 3)
      throw badRequest("return/refund reason is required");
    const amount = new Decimal(String(payload.amount));
    if (!amount.gt(0)) throw badRequest("return/refund amount must be greater than zero");
    const original = payload.bill_id
      ? await tx.$queryRawUnsafe(
          `SELECT id::text AS id FROM purchaser_ledger_entries
           WHERE purchaser_id=$1::bigint AND bill_id=$2::bigint
             AND is_reversal=FALSE ORDER BY id DESC LIMIT 1`,
          id, payload.bill_id)
      : [];
    const entry = await insertEntry(tx, {
      entryDate: payload.entry_date, purchaserId: id,
      billId: payload.bill_id ?? null, billNo: payload.bill_no ?? null,
      entryType: "return_refund", description: "Purchaser return/refund",
      credit: amount.toFixed(2), sourceType: "return_refund",
      sourceId: payload.bill_id ?? null,
      isReversal: true, reversesEntryId: original[0]?.id ?? null,
      notes: payload.reason, createdBy: actorId,
    });
    await writeAudit(tx, {
      entityType: "purchaser", entityId: id, action: "return_refund",
      newData: entry, actorId,
    });
    return entry;
  }, TX_OPTIONS);
}

async function outstanding() {
  const rows = await prisma.$queryRawUnsafe(`
    WITH latest AS (
      SELECT DISTINCT ON (purchaser_id) purchaser_id, closing_balance, entry_date
      FROM purchaser_ledger_entries
      ORDER BY purchaser_id, entry_date DESC, id DESC
    )
    SELECT p.id::text AS id,p.code,COALESCE(p.buyer_number,p.code) AS buyer_number,p.name,p.phone,
           COALESCE(l.closing_balance,0)::text AS balance,
           COALESCE(SUM(CASE WHEN l.entry_date >= CURRENT_DATE-7 THEN l.closing_balance ELSE 0 END),0)::text AS bucket_0_7,
           COALESCE(SUM(CASE WHEN l.entry_date BETWEEN CURRENT_DATE-30 AND CURRENT_DATE-8 THEN l.closing_balance ELSE 0 END),0)::text AS bucket_8_30,
           COALESCE(SUM(CASE WHEN l.entry_date BETWEEN CURRENT_DATE-60 AND CURRENT_DATE-31 THEN l.closing_balance ELSE 0 END),0)::text AS bucket_31_60,
           COALESCE(SUM(CASE WHEN l.entry_date < CURRENT_DATE-60 THEN l.closing_balance ELSE 0 END),0)::text AS bucket_60_plus
    FROM purchasers p JOIN latest l ON l.purchaser_id=p.id
    WHERE l.closing_balance>0 AND p.is_active=TRUE
    GROUP BY p.id,p.code,p.buyer_number,p.name,p.phone,l.entry_date,l.closing_balance
    ORDER BY l.closing_balance DESC,p.name
  `);
  return { rows };
}

async function postBill(tx, bill, actorId) {
  if (bill.vehicle_id) {
    const purchaserTotals = await tx.$queryRawUnsafe(
      `SELECT purchaser_id::text AS purchaser_id,
              SUM(displayed_sales_amount)::text AS amount,
              string_agg(item_name || ' ' || quantity::text || ' ' || COALESCE(unit, '') ||
                         ' @ ' || COALESCE(sale_rate, round(displayed_sales_amount / NULLIF(quantity,0),2))::text ||
                         ' = ' || displayed_sales_amount::text, '; ' ORDER BY bill_item_id, id) AS details
         FROM v_bill_sales_lines
        WHERE bill_id = $1::bigint
          AND payment_type = 'credit'
          AND purchaser_id IS NOT NULL
        GROUP BY purchaser_id
        ORDER BY purchaser_id`,
      bill.id
    );
    const entries = [];
    for (const total of purchaserTotals) {
      const purchaser = await lockPurchaser(tx, total.purchaser_id);
      if (!purchaser) throw badRequest("purchaser does not exist");
      if (!purchaser.is_active) throw badRequest("purchaser is inactive");

      const amount = new Decimal(String(total.amount));
      if (!amount.gt(0)) continue;

      const existing = await tx.$queryRawUnsafe(
        `SELECT id::text AS id, entry_date::text AS entry_date,
                purchaser_id::text AS purchaser_id, bill_id::text AS bill_id,
                bill_no, entry_type, description, debit::text AS debit,
                credit::text AS credit, opening_balance::text AS opening_balance,
                closing_balance::text AS closing_balance, payment_status,
                source_type, source_id::text AS source_id, is_reversal,
                reverses_entry_id::text AS reverses_entry_id, notes,
                created_by::text AS created_by, created_at
           FROM purchaser_ledger_entries
          WHERE source_type = 'bill' AND source_id = $1::bigint
            AND purchaser_id = $2::bigint AND entry_type = 'sale'
          LIMIT 1`,
        bill.id,
        total.purchaser_id
      );
      if (existing[0]) {
        if (!new Decimal(existing[0].debit).eq(amount)) {
          throw conflict("Purchaser bill entry already exists with a different amount");
        }
        entries.push(existing[0]);
        continue;
      }

      const entry = await insertEntry(tx, {
        entryDate: bill.bill_date,
        purchaserId: total.purchaser_id,
        billId: bill.id,
        billNo: bill.bill_no,
        entryType: "sale",
        description: `Bill ${bill.bill_no} - ${total.details}`,
        debit: amount.toFixed(2),
        sourceType: "bill",
        sourceId: bill.id,
        notes: `Auto-posted from bill ${bill.bill_no}`,
        createdBy: actorId,
      });
      await writeAudit(tx, {
        entityType: "purchaser_ledger",
        entityId: total.purchaser_id,
        action: "bill_post",
        newData: { bill_id: bill.id, entry },
        actorId,
      });
      entries.push(entry);
    }
    return entries;
  }

  if (!bill.purchaser_id) return null;
  const purchaser = await lockPurchaser(tx, bill.purchaser_id);
  if (!purchaser) throw badRequest("purchaser does not exist");
  if (!purchaser.is_active) throw badRequest("purchaser is inactive");
  const amount = new Decimal(String(bill.net_amount));
  if (amount.isZero()) return null;
  const entry = await insertEntry(tx, {
    entryDate: bill.bill_date, purchaserId: bill.purchaser_id,
    billId: bill.id, billNo: bill.bill_no, entryType: "sale",
    description: `Bill ${bill.bill_no}`, debit: amount.toFixed(2),
    sourceType: "bill", sourceId: bill.id,
    notes: `Auto-posted from bill ${bill.bill_no}`, createdBy: actorId,
  });
  await writeAudit(tx, {
    entityType: "purchaser_ledger", entityId: bill.purchaser_id,
    action: "bill_post", newData: { bill_id: bill.id, entry }, actorId,
  });
  return entry;
}

async function postBillPayment(tx, { bill, payment }, actorId) {
  if (!bill.purchaser_id) return null;
  const purchaser = await lockPurchaser(tx, bill.purchaser_id);
  if (!purchaser) throw badRequest("purchaser does not exist");
  const amount = new Decimal(String(payment.amount));
  if (!amount.gt(0)) return null;

  const existing = await tx.$queryRawUnsafe(
    `SELECT id::text AS id
       FROM purchaser_ledger_entries
      WHERE source_type='bill_payment' AND source_id=$1::bigint
        AND purchaser_id=$2::bigint AND is_reversal=FALSE
      LIMIT 1`,
    payment.id, bill.purchaser_id
  );
  if (existing[0]) return existing[0];

  const opening = new Decimal(await balance(tx, bill.purchaser_id));
  const entry = await insertEntry(tx, {
    entryDate: payment.payment_date, purchaserId: bill.purchaser_id,
    billId: bill.id, billNo: bill.bill_no,
    entryType: amount.gte(opening) ? "cash_received" : "partial_payment",
    description: `Payment ${payment.payment_no ?? ""} for bill ${bill.bill_no}`.trim(),
    credit: amount.toFixed(2), sourceType: "bill_payment", sourceId: payment.id,
    notes: `Auto-posted from bill payment ${payment.payment_no ?? payment.id}`,
    createdBy: actorId,
  });
  await writeAudit(tx, {
    entityType: "purchaser_ledger", entityId: bill.purchaser_id,
    action: "bill_payment_post", newData: { bill_id: bill.id, payment_id: payment.id, entry }, actorId,
  });
  return entry;
}

async function reverseBillPayment(tx, { bill, payment, reason }, actorId) {
  if (!bill.purchaser_id) return null;
  const original = await tx.$queryRawUnsafe(
    `SELECT id::text AS id, credit::text AS credit
       FROM purchaser_ledger_entries
      WHERE source_type='bill_payment' AND source_id=$1::bigint
        AND purchaser_id=$2::bigint AND is_reversal=FALSE
      LIMIT 1`,
    payment.id, bill.purchaser_id
  );
  if (!original[0]) return null;
  const already = await tx.$queryRawUnsafe(
    `SELECT id::text AS id FROM purchaser_ledger_entries
      WHERE source_type='bill_payment_reversal' AND source_id=$1::bigint
        AND purchaser_id=$2::bigint LIMIT 1`,
    payment.id, bill.purchaser_id
  );
  if (already[0]) return already[0];

  const entry = await insertEntry(tx, {
    entryDate: payment.payment_date, purchaserId: bill.purchaser_id,
    billId: bill.id, billNo: bill.bill_no,
    entryType: "adjustment",
    description: `Reversal of payment ${payment.payment_no ?? ""} for bill ${bill.bill_no}`.trim(),
    debit: original[0].credit, sourceType: "bill_payment_reversal",
    sourceId: payment.id, isReversal: true,
    reversesEntryId: original[0].id, notes: reason, createdBy: actorId,
  });
  await writeAudit(tx, {
    entityType: "purchaser_ledger", entityId: bill.purchaser_id,
    action: "bill_payment_reverse", newData: { bill_id: bill.id, payment_id: payment.id, entry, reason }, actorId,
  });
  return entry;
}

async function reverseBill(tx, bill, reason, actorId) {
  if (bill.vehicle_id) {
    const originals = await tx.$queryRawUnsafe(
      `SELECT id::text AS id, purchaser_id::text AS purchaser_id,
              debit::text AS debit
         FROM purchaser_ledger_entries
        WHERE source_type = 'bill' AND source_id = $1::bigint
          AND entry_type = 'sale' AND is_reversal = FALSE
        ORDER BY purchaser_id, id`,
      bill.id
    );
    const reversals = [];
    for (const original of originals) {
      const purchaser = await lockPurchaser(tx, original.purchaser_id);
      if (!purchaser) throw badRequest("purchaser does not exist");

      const existing = await tx.$queryRawUnsafe(
        `SELECT id::text AS id FROM purchaser_ledger_entries
          WHERE source_type = 'bill_reversal' AND source_id = $1::bigint
            AND purchaser_id = $2::bigint
            AND entry_type = 'return_refund'
          LIMIT 1`,
        bill.id,
        original.purchaser_id
      );
      if (existing[0]) continue;

      const entry = await insertEntry(tx, {
        entryDate: bill.bill_date,
        purchaserId: original.purchaser_id,
        billId: bill.id,
        billNo: bill.bill_no,
        entryType: "return_refund",
        description: `Reversal of bill ${bill.bill_no}`,
        credit: original.debit,
        sourceType: "bill_reversal",
        sourceId: bill.id,
        isReversal: true,
        reversesEntryId: original.id,
        notes: reason,
        createdBy: actorId,
      });
      await writeAudit(tx, {
        entityType: "purchaser_ledger",
        entityId: original.purchaser_id,
        action: "bill_reverse",
        newData: { bill_id: bill.id, entry, reason },
        actorId,
      });
      reversals.push(entry);
    }
    return reversals;
  }

  if (!bill.purchaser_id) return null;
  const original = await tx.$queryRawUnsafe(
    `SELECT id::text AS id,debit::text AS debit
       FROM purchaser_ledger_entries
      WHERE source_type='bill' AND source_id=$1::bigint
        AND purchaser_id=$2::bigint AND is_reversal=FALSE LIMIT 1`,
    bill.id, bill.purchaser_id
  );
  if (!original[0]) return null;
  const entry = await insertEntry(tx, {
    entryDate: bill.bill_date, purchaserId: bill.purchaser_id,
    billId: bill.id, billNo: bill.bill_no,
    entryType: "return_refund", description: `Reversal of bill ${bill.bill_no}`,
    credit: original[0].debit, sourceType: "bill_reversal",
    sourceId: bill.id, isReversal: true,
    reversesEntryId: original[0].id, notes: reason, createdBy: actorId,
  });
  await writeAudit(tx, {
    entityType: "purchaser_ledger", entityId: bill.purchaser_id,
    action: "bill_reverse", newData: { bill_id: bill.id, entry, reason }, actorId,
  });
  return entry;
}

async function recalculate(actorId) {
  return prisma.$transaction(async (tx) => {
    await tx.$executeRawUnsafe(
      `SELECT set_config('app.allow_purchaser_recalculate','true',true)`
    );
    const purchasers = await tx.$queryRawUnsafe(`SELECT id::text AS id FROM purchasers`);
    const mismatches = [];
    for (const p of purchasers) {
      const entries = await tx.$queryRawUnsafe(
        `SELECT id::text AS id,debit::text AS debit,credit::text AS credit,
                opening_balance::text AS opening_balance,
                closing_balance::text AS closing_balance
           FROM purchaser_ledger_entries
          WHERE purchaser_id=$1::bigint
          ORDER BY entry_date,id`,
        p.id
      );
      let balanceValue = new Decimal(0);
      for (const entry of entries) {
        const opening = balanceValue.toFixed(2);
        balanceValue = balanceValue.plus(entry.debit).minus(entry.credit);
        const closing = balanceValue.toFixed(2);
        if (entry.opening_balance !== opening || entry.closing_balance !== closing) {
          mismatches.push({ entry_id: entry.id, purchaser_id: p.id,
            stored_opening: entry.opening_balance, rebuilt_opening: opening,
            stored_closing: entry.closing_balance, rebuilt_closing: closing });
        }
        await tx.$executeRawUnsafe(
          `UPDATE purchaser_ledger_entries
           SET opening_balance=$2::numeric,closing_balance=$3::numeric
           WHERE id=$1::bigint`,
          entry.id, opening, closing
        );
      }
    }
    await writeAudit(tx, {
      entityType: "purchaser_ledger", entityId: 0, action: "recalculate",
      newData: { mismatch_count: mismatches.length, mismatches }, actorId,
    });
    return { mismatch_count: mismatches.length, mismatches };
  }, TX_OPTIONS);
}

module.exports = {
  create, list, get, summary, update, setActive, details, statement, billCollection, receipt, adjustment, returnRefund,
  outstanding, postBill, postBillPayment, reverseBillPayment, reverseBill, recalculate,
};
