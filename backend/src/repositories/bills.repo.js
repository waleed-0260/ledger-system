const BILL_COLUMNS = `
  b.id::text AS id,
  b.bill_no,
  b.trader_id::text AS trader_id,
  b.bill_date::text AS bill_date,
  b.status,
  b.gross_amount::text AS gross_amount,
  b.notes,
  b.created_at,
  b.updated_at,
  t.id::text AS trader__id,
  t.trader_code AS trader__code,
  t.name AS trader__name,
  t.phone AS trader__phone
`;

const ITEM_COLUMNS = `
  id::text AS id,
  bill_id::text AS bill_id,
  item_name,
  quantity::text AS quantity,
  unit,
  rate::text AS rate,
  amount::text AS amount,
  created_at,
  updated_at
`;

function mapBill(row) {
  if (!row) return null;
  return {
    id: row.id,
    bill_no: row.bill_no,
    trader_id: row.trader_id,
    bill_date: row.bill_date,
    status: row.status,
    gross_amount: row.gross_amount,
    notes: row.notes,
    created_at: row.created_at,
    updated_at: row.updated_at,
    trader: {
      id: row.trader__id,
      trader_code: row.trader__code,
      name: row.trader__name,
      phone: row.trader__phone,
    },
  };
}

async function list(db, { status, trader_id, page, limit }) {
  const where = [];
  const params = [];

  if (status) {
    params.push(status);
    where.push(`b.status = $${params.length}`);
  }
  if (trader_id) {
    params.push(trader_id);
    where.push(`b.trader_id = $${params.length}::bigint`);
  }

  const whereSql = where.length ? `WHERE ${where.join(" AND ")}` : "";

  const countRows = await db.$queryRawUnsafe(
    `SELECT COUNT(*)::int AS total FROM bills b ${whereSql}`,
    ...params
  );
  const total = countRows[0]?.total ?? 0;

  const listParams = [...params, limit, (page - 1) * limit];
  const limitIdx = listParams.length - 1;
  const offsetIdx = listParams.length;

  const rows = await db.$queryRawUnsafe(
    `SELECT ${BILL_COLUMNS}
       FROM bills b
       JOIN traders t ON t.id = b.trader_id
       ${whereSql}
       ORDER BY b.created_at DESC, b.id DESC
       LIMIT $${limitIdx} OFFSET $${offsetIdx}`,
    ...listParams
  );

  return { data: rows.map(mapBill), total };
}

async function findById(db, id) {
  const rows = await db.$queryRawUnsafe(
    `SELECT ${BILL_COLUMNS}
       FROM bills b
       JOIN traders t ON t.id = b.trader_id
       WHERE b.id = $1::bigint`,
    id
  );
  return mapBill(rows[0]);
}

async function findForUpdate(db, id) {
  const rows = await db.$queryRawUnsafe(
    `SELECT id::text AS id, status, gross_amount::text AS gross_amount
       FROM bills
       WHERE id = $1::bigint
       FOR UPDATE`,
    id
  );
  return rows[0] ?? null;
}

async function insert(db, { trader_id, bill_date, notes, created_by }) {
  const rows = await db.$queryRawUnsafe(
    `INSERT INTO bills (trader_id, bill_date, notes, created_by)
     VALUES ($1::bigint, COALESCE($2::date, CURRENT_DATE), $3, $4::bigint)
     RETURNING id::text AS id`,
    trader_id,
    bill_date ?? null,
    notes ?? null,
    created_by ?? null
  );
  return rows[0].id;
}

async function update(db, id, fields) {
  const set = [];
  const params = [];

  if (fields.bill_date !== undefined) {
    params.push(fields.bill_date);
    set.push(`bill_date = $${params.length}::date`);
  }
  if (fields.notes !== undefined) {
    params.push(fields.notes);
    set.push(`notes = $${params.length}`);
  }

  set.push("updated_at = now()");
  params.push(id);
  const idIdx = params.length;

  await db.$executeRawUnsafe(
    `UPDATE bills SET ${set.join(", ")} WHERE id = $${idIdx}::bigint`,
    ...params
  );
}

async function cancel(db, id) {
  await db.$executeRawUnsafe(
    `UPDATE bills
        SET status = 'cancelled', updated_at = now()
      WHERE id = $1::bigint`,
    id
  );
}

async function listItems(db, billId) {
  return db.$queryRawUnsafe(
    `SELECT ${ITEM_COLUMNS}
       FROM bill_items
       WHERE bill_id = $1::bigint
       ORDER BY id ASC`,
    billId
  );
}

async function findItem(db, billId, itemId) {
  const rows = await db.$queryRawUnsafe(
    `SELECT ${ITEM_COLUMNS}
       FROM bill_items
       WHERE id = $1::bigint AND bill_id = $2::bigint`,
    itemId,
    billId
  );
  return rows[0] ?? null;
}

async function insertItem(db, { bill_id, item_name, quantity, unit, rate }) {
  const rows = await db.$queryRawUnsafe(
    `INSERT INTO bill_items (bill_id, item_name, quantity, unit, rate)
     VALUES ($1::bigint, $2, $3::numeric, $4, $5::numeric)
     RETURNING ${ITEM_COLUMNS}`,
    bill_id,
    item_name,
    quantity,
    unit,
    rate
  );
  return rows[0];
}

async function updateItem(db, { bill_id, item_id, fields }) {
  const set = [];
  const params = [];

  if (fields.item_name !== undefined) {
    params.push(fields.item_name);
    set.push(`item_name = $${params.length}`);
  }
  if (fields.quantity !== undefined) {
    params.push(fields.quantity);
    set.push(`quantity = $${params.length}::numeric`);
  }
  if (fields.unit !== undefined) {
    params.push(fields.unit);
    set.push(`unit = $${params.length}`);
  }
  if (fields.rate !== undefined) {
    params.push(fields.rate);
    set.push(`rate = $${params.length}::numeric`);
  }

  set.push("updated_at = now()");
  params.push(item_id);
  const itemIdx = params.length;
  params.push(bill_id);
  const billIdx = params.length;

  const rows = await db.$queryRawUnsafe(
    `UPDATE bill_items
        SET ${set.join(", ")}
      WHERE id = $${itemIdx}::bigint AND bill_id = $${billIdx}::bigint
      RETURNING ${ITEM_COLUMNS}`,
    ...params
  );
  return rows[0] ?? null;
}

async function deleteItem(db, billId, itemId) {
  const rows = await db.$queryRawUnsafe(
    `DELETE FROM bill_items
      WHERE id = $1::bigint AND bill_id = $2::bigint
      RETURNING ${ITEM_COLUMNS}`,
    itemId,
    billId
  );
  return rows[0] ?? null;
}

async function recomputeGross(db, billId) {
  const rows = await db.$queryRawUnsafe(
    `UPDATE bills
        SET gross_amount = COALESCE(
              (SELECT SUM(amount) FROM bill_items WHERE bill_id = $1::bigint),
              0
            ),
            updated_at = now()
      WHERE id = $1::bigint
      RETURNING id::text AS id, gross_amount::text AS gross_amount`,
    billId
  );
  return rows[0] ?? null;
}

module.exports = {
  list,
  findById,
  findForUpdate,
  insert,
  update,
  cancel,
  listItems,
  findItem,
  insertItem,
  updateItem,
  deleteItem,
  recomputeGross,
};
