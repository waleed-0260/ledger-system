const COLUMNS =
  "id::text AS id, trader_code, name, marka, phone, city, address, notes, is_active, created_at, updated_at";
const LIST_COLUMNS =
  "t.id::text AS id, t.trader_code, t.name, t.marka, t.phone, t.city, t.address, t.notes, t.is_active, t.created_at, t.updated_at";

const UPDATABLE = {
  name: "name",
  marka: "marka",
  phone: "phone",
  city: "city",
  address: "address",
  notes: "notes",
  is_active: "is_active",
};

async function list(db, { search, active, page, limit }) {
  const where = [];
  const params = [];

  if (search) {
    params.push(`%${search}%`);
    where.push(
      `(name ILIKE $${params.length} OR COALESCE(marka, '') ILIKE $${params.length} OR COALESCE(phone, '') ILIKE $${params.length} OR trader_code ILIKE $${params.length})`
    );
  }

  if (active !== undefined) {
    params.push(active);
    where.push(`is_active = $${params.length}`);
  }

  const whereSql = where.length ? `WHERE ${where.join(" AND ")}` : "";

  const countRows = await db.$queryRawUnsafe(
    `SELECT COUNT(*)::int AS total FROM traders ${whereSql}`,
    ...params
  );
  const total = countRows[0]?.total ?? 0;

  const listParams = [...params, limit, (page - 1) * limit];
  const limitIdx = listParams.length - 1;
  const offsetIdx = listParams.length;

  const data = await db.$queryRawUnsafe(
    `WITH trader_balances AS (
       SELECT trader_id,
              round(COALESCE(SUM(credit - debit), 0), 2)::text AS current_balance,
              round(COALESCE(SUM(credit), 0), 2)::text AS credit_amount
         FROM v_trader_ledger
        GROUP BY trader_id
     ), open_dues AS (
       SELECT d.trader_id,
              SUM(d.outstanding_amount) FILTER (WHERE d.direction='receivable_from_trader') AS receivable,
              SUM(d.outstanding_amount) FILTER (WHERE d.direction='payable_to_trader') AS payable
         FROM bill_dues d JOIN bills b ON b.id=d.bill_id
        WHERE b.status='confirmed' AND d.status IN ('open','partial')
        GROUP BY d.trader_id
     )
     SELECT COALESCE(od.receivable,0)::text AS receivable,
            COALESCE(od.payable,0)::text AS payable, ${LIST_COLUMNS},
            COALESCE(tb.current_balance, '0.00') AS current_balance,
            COALESCE(tb.credit_amount, '0.00') AS credit_amount
       FROM traders t
       LEFT JOIN open_dues od ON od.trader_id = t.id
       LEFT JOIN trader_balances tb ON tb.trader_id = t.id
       ${whereSql}
       ORDER BY t.name ASC, t.id ASC
       LIMIT $${limitIdx} OFFSET $${offsetIdx}`,
    ...listParams
  );

  return { data, total };
}

async function findById(db, id) {
  const rows = await db.$queryRawUnsafe(
    `SELECT ${COLUMNS} FROM traders WHERE id = $1::bigint`,
    id
  );
  return rows[0] ?? null;
}

async function findActiveByPhone(db, phone) {
  const rows = await db.$queryRawUnsafe(
    `SELECT id::text AS id, trader_code, name, marka, phone
       FROM traders
       WHERE phone = $1 AND is_active = TRUE
       LIMIT 1`,
    phone
  );
  return rows[0] ?? null;
}

async function insert(db, { name, marka, phone, city, address, notes }) {
  const rows = await db.$queryRawUnsafe(
    `INSERT INTO traders (name, marka, phone, city, address, notes)
     VALUES ($1, $2, $3, $4, $5, $6)
     RETURNING ${COLUMNS}`,
    name,
    marka,
    phone,
    city,
    address,
    notes
  );
  return rows[0];
}

async function update(db, id, fields) {
  const set = [];
  const params = [];

  for (const [key, column] of Object.entries(UPDATABLE)) {
    if (fields[key] !== undefined) {
      params.push(fields[key]);
      set.push(`${column} = $${params.length}`);
    }
  }

  set.push("updated_at = now()");
  params.push(id);
  const idIdx = params.length;

  const rows = await db.$queryRawUnsafe(
    `UPDATE traders
        SET ${set.join(", ")}
      WHERE id = $${idIdx}::bigint
      RETURNING ${COLUMNS}`,
    ...params
  );
  return rows[0] ?? null;
}

module.exports = {
  list,
  findById,
  findActiveByPhone,
  insert,
  update,
};
