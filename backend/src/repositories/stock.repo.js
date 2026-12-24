const { readSettings } = require("./settings.repo");
const PRODUCT_SELECT = `
  p.id::text AS id,
  p.code,
  p.name_en,
  p.name_ur,
  p.category,
  p.default_unit_id::text AS default_unit_id,
  u.code AS unit_code,
  u.name AS unit_name,
  p.low_stock_threshold::text AS low_stock_threshold,
  p.is_active,
  COALESCE((
    SELECT e.closing_stock
      FROM stock_ledger_entries e
     WHERE e.product_id = p.id
     ORDER BY e.entry_date DESC, e.id DESC
     LIMIT 1
  ), 0)::text AS current_stock,
  COALESCE((
    SELECT json_agg(json_build_object(
      'trader_id', q.trader_id,
      'trader_name', q.trader_name,
      'quantity', q.quantity
    ) ORDER BY q.trader_name)
      FROM (
        SELECT b.trader_id::text AS trader_id,
               t.name AS trader_name,
               SUM(b.qty_remaining)::text AS quantity
          FROM stock_batches b
          JOIN traders t ON t.id = b.trader_id
         WHERE b.product_id = p.id AND b.qty_remaining <> 0
         GROUP BY b.trader_id, t.name
      ) q
  ), '[]'::json) AS trader_breakdown,
  (
    COALESCE((
      SELECT e.closing_stock
        FROM stock_ledger_entries e
       WHERE e.product_id = p.id
       ORDER BY e.entry_date DESC, e.id DESC
       LIMIT 1
    ), 0)
    - COALESCE((
      SELECT SUM(b.qty_remaining)
        FROM stock_batches b
       WHERE b.product_id = p.id
    ), 0)
  )::text AS unallocated_stock
`;

async function listUnits(db) {
  return db.$queryRawUnsafe(
    `SELECT id::text AS id, code, name FROM units ORDER BY id ASC`
  );
}

async function listProducts(db, { search, page, limit }) {
  const params = [];
  const filters = ["p.is_active = TRUE"];
  if (search) {
    params.push(`%${search}%`);
    filters.push(
      `(p.code ILIKE $${params.length} OR p.name_en ILIKE $${params.length} OR COALESCE(p.name_ur, '') ILIKE $${params.length} OR COALESCE(p.category, '') ILIKE $${params.length})`
    );
  }
  const whereSql = `WHERE ${filters.join(" AND ")}`;
  const countRows = await db.$queryRawUnsafe(
    `SELECT COUNT(*)::int AS total FROM products p ${whereSql}`,
    ...params
  );

  const listParams = [...params, limit, (page - 1) * limit];
  const limitIndex = listParams.length - 1;
  const offsetIndex = listParams.length;
  const rows = await db.$queryRawUnsafe(
    `SELECT ${PRODUCT_SELECT}
       FROM products p
       JOIN units u ON u.id = p.default_unit_id
       ${whereSql}
      ORDER BY p.name_en ASC, p.id ASC
      LIMIT $${limitIndex} OFFSET $${offsetIndex}`,
    ...listParams
  );
  return { rows, total: countRows[0]?.total ?? 0 };
}

async function findProduct(db, id) {
  const rows = await db.$queryRawUnsafe(
    `SELECT ${PRODUCT_SELECT}
       FROM products p
       JOIN units u ON u.id = p.default_unit_id
      WHERE p.id = $1::bigint`,
    id
  );
  return rows[0] ?? null;
}

async function lockProduct(db, id) {
  const rows = await db.$queryRawUnsafe(
    `SELECT p.id::text AS id, p.code, p.name_en, p.default_unit_id::text AS default_unit_id,
            p.is_active, u.code AS unit_code, u.name AS unit_name
       FROM products p
       JOIN units u ON u.id = p.default_unit_id
      WHERE p.id = $1::bigint
      FOR UPDATE OF p`,
    id
  );
  return rows[0] ?? null;
}

async function listLedger(db, productId, { page, limit }) {
  const countRows = await db.$queryRawUnsafe(
    `SELECT COUNT(*)::int AS total
       FROM stock_ledger_entries
      WHERE product_id = $1::bigint`,
    productId
  );
  const rows = await db.$queryRawUnsafe(
    `SELECT e.id::text AS id,
            e.entry_date::text AS entry_date,
            e.entry_type,
            e.product_id::text AS product_id,
            e.batch_id::text AS batch_id,
            e.trader_id::text AS trader_id,
            t.name AS trader_name,
            e.vehicle_id::text AS vehicle_id,
            v.registration_no AS vehicle_no,
            e.receiving_no,
            e.unit_id::text AS unit_id,
            u.code AS unit_code,
            e.stock_in::text AS stock_in,
            e.stock_out::text AS stock_out,
            e.returned::text AS returned,
            e.opening_stock::text AS opening_stock,
            e.closing_stock::text AS closing_stock,
            e.bill_id::text AS bill_id,
            b.bill_no,
            e.source_type,
            e.source_id::text AS source_id,
            e.is_reversal,
            e.reverses_entry_id::text AS reverses_entry_id,
            e.notes,
            e.created_at
       FROM stock_ledger_entries e
       JOIN units u ON u.id = e.unit_id
       LEFT JOIN traders t ON t.id = e.trader_id
       LEFT JOIN vehicles v ON v.id = e.vehicle_id
       LEFT JOIN bills b ON b.id = e.bill_id
      WHERE e.product_id = $1::bigint
      ORDER BY e.entry_date DESC, e.id DESC
      LIMIT $2 OFFSET $3`,
    productId,
    limit,
    (page - 1) * limit
  );
  return { rows, total: countRows[0]?.total ?? 0 };
}

async function getStockSetting(db) {
  return (await readSettings(db)).allow_negative_stock;
}

async function getBalance(db, productId, entryDate) {
  const rows = await db.$queryRawUnsafe(
    `SELECT closing_stock::text AS balance
       FROM stock_ledger_entries
      WHERE product_id = $1::bigint AND entry_date <= $2::date
      ORDER BY entry_date DESC, id DESC
      LIMIT 1`,
    productId,
    entryDate
  );
  return rows[0]?.balance ?? "0.000";
}

async function listBatchesForUpdate(db, productId, entryDate, receivingId = null) {
  if (receivingId != null) {
    return db.$queryRawUnsafe(
      `SELECT id::text AS id,
              trader_id::text AS trader_id,
              vehicle_id::text AS vehicle_id,
              receiving_no,
              unit_id::text AS unit_id,
              qty_remaining::text AS qty_remaining
         FROM stock_batches
        WHERE product_id = $1::bigint
          AND received_date <= $2::date
          AND receiving_id = $3::bigint
          AND qty_remaining > 0
        ORDER BY received_date ASC, id ASC
        FOR UPDATE`,
      productId,
      entryDate,
      receivingId
    );
  }

  return db.$queryRawUnsafe(
    `SELECT id::text AS id,
            trader_id::text AS trader_id,
            vehicle_id::text AS vehicle_id,
            receiving_no,
            unit_id::text AS unit_id,
            qty_remaining::text AS qty_remaining
       FROM stock_batches
      WHERE product_id = $1::bigint
        AND received_date <= $2::date
        AND qty_remaining > 0
      ORDER BY received_date ASC, id ASC
      FOR UPDATE`,
    productId,
    entryDate
  );
}

async function updateBatchQuantity(db, batchId, delta) {
  await db.$executeRawUnsafe(
    `UPDATE stock_batches
        SET qty_remaining = qty_remaining + $2::numeric
      WHERE id = $1::bigint`,
    batchId,
    delta
  );
}

async function insertReceiving(db, {
  receivingNo,
  traderId,
  vehicleId,
  receivedDate,
  notes,
  createdBy,
}) {
  const rows = await db.$queryRawUnsafe(
    `INSERT INTO stock_receivings
       (receiving_no, trader_id, vehicle_id, received_date, notes, created_by)
     VALUES ($1, $2::bigint, $3::bigint, $4::date, $5, $6::bigint)
     RETURNING id::text AS id, receiving_no, received_date::text AS received_date`,
    receivingNo,
    traderId,
    vehicleId,
    receivedDate,
    notes,
    createdBy
  );
  return rows[0];
}

async function insertBatch(db, {
  productId,
  traderId,
  vehicleId,
  receivingId,
  receivingNo,
  receivedDate,
  unitId,
  quantity,
}) {
  const rows = await db.$queryRawUnsafe(
    `INSERT INTO stock_batches
       (product_id, trader_id, vehicle_id, receiving_id, receiving_no,
        received_date, unit_id, qty_received, qty_remaining)
     VALUES ($1::bigint, $2::bigint, $3::bigint, $4::bigint, $5,
             $6::date, $7::bigint, $8::numeric, $8::numeric)
     RETURNING id::text AS id, product_id::text AS product_id,
       trader_id::text AS trader_id, receiving_no, qty_received::text AS qty_received`,
    productId,
    traderId,
    vehicleId,
    receivingId,
    receivingNo,
    receivedDate,
    unitId,
    quantity
  );
  return rows[0];
}

async function insertAdjustment(db, {
  productId,
  entryDate,
  direction,
  quantity,
  reason,
  createdBy,
}) {
  const rows = await db.$queryRawUnsafe(
    `INSERT INTO stock_adjustments
       (product_id, entry_date, direction, quantity, reason, created_by)
     VALUES ($1::bigint, $2::date, $3, $4::numeric, $5, $6::bigint)
     RETURNING id::text AS id`,
    productId,
    entryDate,
    direction,
    quantity,
    reason,
    createdBy
  );
  return rows[0].id;
}

async function insertEntry(db, entry) {
  const rows = await db.$queryRawUnsafe(
    `INSERT INTO stock_ledger_entries
       (entry_date, product_id, batch_id, trader_id, vehicle_id, receiving_no, unit_id,
        entry_type, stock_in, stock_out, returned, bill_id, bill_item_id,
        source_type, source_id, is_reversal, reverses_entry_id, notes, created_by)
     VALUES ($1::date, $2::bigint, $3::bigint, $4::bigint, $5::bigint, $6, $7::bigint,
             $8, $9::numeric, $10::numeric, $11::numeric, $12::bigint, $13::bigint,
             $14, $15::bigint, $16, $17::bigint, $18, $19::bigint)
     RETURNING id::text AS id, product_id::text AS product_id, batch_id::text AS batch_id,
       entry_type, stock_in::text AS stock_in, stock_out::text AS stock_out,
       returned::text AS returned`,
    entry.entryDate,
    entry.productId,
    entry.batchId,
    entry.traderId,
    entry.vehicleId,
    entry.receivingNo,
    entry.unitId,
    entry.entryType,
    entry.stockIn,
    entry.stockOut,
    entry.returned,
    entry.billId,
    entry.billItemId,
    entry.sourceType,
    entry.sourceId,
    entry.isReversal,
    entry.reversesEntryId,
    entry.notes,
    entry.createdBy
  );
  return rows[0];
}

async function listBillSaleEntries(db, billId) {
  return db.$queryRawUnsafe(
    `SELECT id::text AS id,
            product_id::text AS product_id,
            batch_id::text AS batch_id,
            trader_id::text AS trader_id,
            vehicle_id::text AS vehicle_id,
            receiving_no,
            unit_id::text AS unit_id,
            stock_out::text AS stock_out
       FROM stock_ledger_entries
      WHERE bill_id = $1::bigint
        AND entry_type = 'sale'
        AND is_reversal = FALSE
      ORDER BY product_id ASC, id ASC
      FOR UPDATE`,
    billId
  );
}

async function updateStockSetting(db, allowNegativeStock) {
  const rows = await db.$queryRawUnsafe(
    `INSERT INTO stock_settings (id, allow_negative_stock) VALUES (TRUE, $1::boolean)
      ON CONFLICT (id) DO UPDATE SET allow_negative_stock = EXCLUDED.allow_negative_stock, updated_at = now()
      RETURNING allow_negative_stock`,
    allowNegativeStock
  );
  return rows[0]?.allow_negative_stock ?? false;
}

module.exports = {
  listUnits,
  listProducts,
  findProduct,
  lockProduct,
  listLedger,
  getStockSetting,
  getBalance,
  listBatchesForUpdate,
  updateBatchQuantity,
  insertReceiving,
  insertBatch,
  insertAdjustment,
  insertEntry,
  listBillSaleEntries,
  updateStockSetting,
};
