const { soldLine } = require("./salesFilter");
const { LAAGA_CONFIG } = require("../config/laagaConfig");

const BILL_COLUMNS = `
  b.id::text AS id,
  b.bill_no,
  b.trader_id::text AS trader_id,
  b.purchaser_id::text AS purchaser_id,
  b.vehicle_id::text AS vehicle_id,
  b.cash_sales_total::text AS cash_sales_total,
  b.credit_sales_total::text AS credit_sales_total,
  b.nags_sold_total::text AS nags_sold_total,
  p.name AS purchaser_name,
  p.code AS purchaser_code,
  v.vehicle_number AS vehicle_number,
  v.marka AS vehicle_marka,
  v.arrival_date::text AS vehicle_arrival_date,
  b.bill_date::text AS bill_date,
  b.status,
  b.direction,
  b.gross_amount::text AS gross_amount,
  b.total_deductions::text AS total_deductions,
  b.net_amount::text AS net_amount,
  b.inayat_sale_enabled,
  b.laaga_enabled,
  b.laaga_rate::text AS laaga_rate,
  b.laaga_unit,
  b.laaga_amount::text AS laaga_amount,
  b.actual_sales_total::text AS actual_sales_total,
  b.inayat_sale_total::text AS inayat_sale_total,
  b.displayed_sales_total::text AS displayed_sales_total,
  b.notes,
  b.confirmed_at,
  b.confirmed_by::text AS confirmed_by,
  b.voided_at,
  b.void_reason,
  b.created_at,
  b.updated_at,
  t.id::text AS trader__id,
  t.trader_code AS trader__code,
  t.name AS trader__name,
  t.marka AS trader__marka,
  t.phone AS trader__phone,
  t.is_active AS trader__is_active
`;

const ITEM_COLUMNS = `
  id::text AS id,
  bill_id::text AS bill_id,
  product_id::text AS product_id,
  item_name,
  purchaser_id::text AS purchaser_id,
  payment_type::text AS payment_type,
  quantity::text AS quantity,
  unit,
  rate::text AS rate,
  amount::text AS amount,
  actual_sales_rate::text AS actual_sales_rate,
  inayat_sale_method,
  inayat_sale_value::text AS inayat_sale_value,
  inayat_sale_rate::text AS inayat_sale_rate,
  inayat_sale_amount::text AS inayat_sale_amount,
  rate_with_inayat::text AS rate_with_inayat,
  actual_sales_amount::text AS actual_sales_amount,
  displayed_sales_amount::text AS displayed_sales_amount,
  created_at,
  updated_at
`;

const DEDUCTION_COLUMNS = `
  d.id::text AS id,
  d.bill_id::text AS bill_id,
  d.deduction_type_id::text AS deduction_type_id,
  dt.name AS type_name,
  dt.direction AS deduction_direction,
  dt.is_active AS type_is_active,
  a.id::text AS account_id,
  a.code AS account_code,
  a.name AS account_name,
  d.calc_method,
  d.value::text AS value,
  d.amount::text AS amount,
  d.note,
  d.created_at,
  d.updated_at
`;

const DEDUCTION_FROM = `
  bill_deductions d
  JOIN deduction_types dt ON dt.id = d.deduction_type_id
  JOIN accounts a        ON a.id = dt.account_id
`;

function mapBill(row) {
  if (!row) return null;
  return {
    id: row.id,
    bill_no: row.bill_no,
    trader_id: row.trader_id,
    purchaser_id: row.purchaser_id ?? null,
    vehicle_id: row.vehicle_id ?? null,
    cash_sales_total: row.cash_sales_total,
    credit_sales_total: row.credit_sales_total,
    nags_sold_total: row.nags_sold_total,
    purchaser_name: row.purchaser_name ?? null,
    purchaser_code: row.purchaser_code ?? null,
    vehicle: row.vehicle_id
      ? {
          id: row.vehicle_id,
          vehicle_number: row.vehicle_number,
          marka: row.vehicle_marka,
          arrival_date: row.vehicle_arrival_date,
        }
      : null,
    bill_date: row.bill_date,
    status: row.status,
    direction: row.direction,
    gross_amount: row.gross_amount,
    total_deductions: row.total_deductions,
    net_amount: row.net_amount,
    inayat_sale_enabled: row.inayat_sale_enabled,
    laaga_enabled: row.laaga_enabled,
    laaga_rate: row.laaga_rate,
    laaga_unit: row.laaga_unit,
    laaga_amount: row.laaga_amount,
    actual_sales_total: row.actual_sales_total,
    inayat_sale_total: row.inayat_sale_total,
    displayed_sales_total: row.displayed_sales_total,
    notes: row.notes,
    confirmed_at: row.confirmed_at,
    confirmed_by: row.confirmed_by,
    voided_at: row.voided_at,
    void_reason: row.void_reason,
    created_at: row.created_at,
    updated_at: row.updated_at,
    trader: {
      id: row.trader__id,
      trader_code: row.trader__code,
      name: row.trader__name,
      marka: row.trader__marka,
      phone: row.trader__phone,
      is_active: row.trader__is_active,
    },
  };
}

async function list(db, { status, trader_id, vehicle_number, page, limit }) {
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
  if (vehicle_number) {
    params.push(vehicle_number);
    where.push(`LOWER(v.vehicle_number) = LOWER($${params.length})`);
  }

  const whereSql = where.length ? `WHERE ${where.join(" AND ")}` : "";

  const countRows = await db.$queryRawUnsafe(
    `SELECT COUNT(*)::int AS total
       FROM bills b
       LEFT JOIN vehicles v ON v.id = b.vehicle_id
       ${whereSql}`,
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
       LEFT JOIN purchasers p ON p.id = b.purchaser_id
       LEFT JOIN vehicles v ON v.id = b.vehicle_id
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
       LEFT JOIN purchasers p ON p.id = b.purchaser_id
       LEFT JOIN vehicles v ON v.id = b.vehicle_id
       WHERE b.id = $1::bigint`,
    id
  );
  return mapBill(rows[0]);
}

async function findVehicleForUpdate(db, vehicleNumber) {
  const rows = await db.$queryRawUnsafe(
    `SELECT id::text AS id, trader_id::text AS trader_id,
            vehicle_number, marka, arrival_date::text AS arrival_date
       FROM vehicles
      WHERE vehicle_number = $1 OR registration_no = $1
      ORDER BY id ASC
      LIMIT 1
      FOR UPDATE`,
    vehicleNumber
  );
  return rows[0] ?? null;
}

async function insertVehicle(db, { trader_id, vehicle_number, marka, arrival_date }) {
  const rows = await db.$queryRawUnsafe(
    `INSERT INTO vehicles
       (trader_id, registration_no, vehicle_number, marka, arrival_date)
     VALUES ($1::bigint, $2, $2, $3, COALESCE($4::date, CURRENT_DATE))
     ON CONFLICT (registration_no) DO UPDATE
       SET registration_no = EXCLUDED.registration_no
     RETURNING id::text AS id, trader_id::text AS trader_id,
               vehicle_number, marka, arrival_date::text AS arrival_date`,
    trader_id,
    vehicle_number,
    marka ?? null,
    arrival_date ?? null
  );
  return rows[0];
}

async function updateVehicle(db, vehicleId, { trader_id, marka, arrival_date }) {
  const rows = await db.$queryRawUnsafe(
    `UPDATE vehicles
        SET trader_id = $2::bigint,
            marka = COALESCE($3, marka),
            arrival_date = COALESCE($4::date, arrival_date),
            status = 'open'
      WHERE id = $1::bigint
      RETURNING id::text AS id, trader_id::text AS trader_id,
               vehicle_number, marka, arrival_date::text AS arrival_date`,
    vehicleId,
    trader_id,
    marka ?? null,
    arrival_date ?? null
  );
  return rows[0];
}

const INCOMING_ITEM_COLUMNS = `vii.id::text AS id,
       vii.bill_id::text AS bill_id,
       vii.vehicle_id::text AS vehicle_id,
       vii.bill_item_id::text AS bill_item_id,
       vii.product_id::text AS product_id,
       vii.item_name,
       vii.unit,
       vii.quantity::text AS quantity,
       COALESCE(bi.rate, vii.rate)::text AS rate,
       COALESCE(bi.payment_type::text, 'cash') AS payment_type,
       bi.purchaser_id::text AS purchaser_id,
       p.name AS purchaser_name,
       p.code AS purchaser_code,
       bi.inayat_sale_method,
       COALESCE(bi.inayat_sale_value, 0)::text AS inayat_sale_value,
       COALESCE(bi.actual_sales_rate, bi.rate, vii.rate)::text AS actual_sales_rate,
       COALESCE(bi.inayat_sale_rate, 0)::text AS inayat_sale_rate,
       COALESCE(bi.inayat_sale_amount, 0)::text AS inayat_sale_amount,
       COALESCE(bi.rate_with_inayat, bi.rate, vii.rate)::text AS rate_with_inayat,
       COALESCE(bi.actual_sales_amount, round(vii.quantity * COALESCE(vii.rate, 0), 2))::text AS actual_sales_amount,
       COALESCE(bi.displayed_sales_amount, round(vii.quantity * COALESCE(vii.rate, 0), 2))::text AS displayed_sales_amount,
       vii.created_at,
       bi.updated_at AS bill_item_updated_at`;

async function insertIncomingItem(db, { bill_id, vehicle_id, bill_item_id, product_id, item_name, unit, quantity, rate }) {
  const rows = await db.$queryRawUnsafe(
    `INSERT INTO vehicle_incoming_items
       (bill_id, vehicle_id, bill_item_id, product_id, item_name, unit, quantity, rate)
     VALUES ($1::bigint, $2::bigint, $3::bigint, $4::bigint, $5, $6, $7::numeric, $8::numeric)
     RETURNING id::text AS id, bill_id::text AS bill_id,
               vehicle_id::text AS vehicle_id,
               bill_item_id::text AS bill_item_id,
               product_id::text AS product_id, item_name, unit,
               quantity::text AS quantity, rate::text AS rate, created_at`,
    bill_id,
    vehicle_id,
    bill_item_id ?? null,
    product_id ?? null,
    item_name,
    unit,
    quantity,
    rate ?? null
  );
  return rows[0];
}

async function listIncomingItems(db, billId) {
  return db.$queryRawUnsafe(
    `SELECT ${INCOMING_ITEM_COLUMNS}
       FROM vehicle_incoming_items vii
       LEFT JOIN bill_items bi ON bi.id = vii.bill_item_id
       LEFT JOIN purchasers p ON p.id = bi.purchaser_id
      WHERE vii.bill_id = $1::bigint
      ORDER BY vii.id ASC`,
    billId
  );
}

async function findIncomingItem(db, billId, itemId) {
  const rows = await db.$queryRawUnsafe(
    `SELECT ${INCOMING_ITEM_COLUMNS}
       FROM vehicle_incoming_items vii
       LEFT JOIN bill_items bi ON bi.id = vii.bill_item_id
       LEFT JOIN purchasers p ON p.id = bi.purchaser_id
      WHERE vii.id = $1::bigint AND vii.bill_id = $2::bigint`,
    itemId,
    billId
  );
  return rows[0] ?? null;
}

async function updateIncomingItem(db, { bill_id, item_id, fields }) {
  const set = [];
  const params = [];
  if (fields.product_id !== undefined) {
    params.push(fields.product_id);
    set.push(`product_id = $${params.length}::bigint`);
  }
  if (fields.item_name !== undefined) {
    params.push(fields.item_name);
    set.push(`item_name = $${params.length}`);
  }
  if (fields.unit !== undefined) {
    params.push(fields.unit);
    set.push(`unit = $${params.length}`);
  }
  if (fields.quantity !== undefined) {
    params.push(fields.quantity);
    set.push(`quantity = $${params.length}::numeric`);
  }
  if (fields.rate !== undefined) {
    params.push(fields.rate);
    set.push(`rate = $${params.length}::numeric`);
  }
  if (fields.bill_item_id !== undefined) {
    params.push(fields.bill_item_id);
    set.push(`bill_item_id = $${params.length}::bigint`);
  }
  if (set.length === 0) return null;

  params.push(item_id);
  const itemIdx = params.length;
  params.push(bill_id);
  const billIdx = params.length;
  await db.$queryRawUnsafe(
    `UPDATE vehicle_incoming_items
        SET ${set.join(", ")}
      WHERE id = $${itemIdx}::bigint AND bill_id = $${billIdx}::bigint`,
    ...params
  );
  return findIncomingItem(db, bill_id, item_id);
}

async function deleteIncomingItem(db, billId, itemId) {
  const rows = await db.$queryRawUnsafe(
    `DELETE FROM vehicle_incoming_items
      WHERE id = $1::bigint AND bill_id = $2::bigint
      RETURNING id::text AS id, bill_item_id::text AS bill_item_id`,
    itemId,
    billId
  );
  return rows[0] ?? null;
}

async function listVehicleWarnings(db, billId) {
  return db.$queryRawUnsafe(
    `WITH sold AS (
       SELECT product_id,
              lower(btrim(item_name)) AS item_key,
              MIN(item_name) AS item_name,
              SUM(quantity) AS sold_nags
         FROM bill_items
        WHERE bill_id = $1::bigint
          AND lower(btrim(unit)) IN ('nag', 'nags')
        GROUP BY product_id, lower(btrim(item_name))
     ),
     incoming_by_product AS (
       SELECT vii.product_id, SUM(vii.quantity) AS qty
         FROM bills b
         JOIN vehicle_incoming_items vii ON vii.bill_id = b.id
        WHERE b.id = $1::bigint
          AND vii.product_id IS NOT NULL
          AND lower(btrim(vii.unit)) IN ('nag', 'nags')
        GROUP BY vii.product_id
     ),
     incoming_by_name AS (
       SELECT lower(btrim(vii.item_name)) AS item_key, SUM(vii.quantity) AS qty
         FROM bills b
         JOIN vehicle_incoming_items vii ON vii.bill_id = b.id
        WHERE b.id = $1::bigint
          AND vii.product_id IS NULL
          AND lower(btrim(vii.unit)) IN ('nag', 'nags')
        GROUP BY lower(btrim(vii.item_name))
     ),
     matched AS (
       SELECT s.product_id,
              s.item_key,
              COALESCE(p.name_en, s.item_name) AS product_name,
              COALESCE(
                ip.qty,
                (SELECT SUM(n.qty) FROM incoming_by_name n WHERE n.item_key = s.item_key),
                0
              ) AS incoming_nags,
              s.sold_nags
         FROM sold s
         LEFT JOIN products p ON p.id = s.product_id
         LEFT JOIN incoming_by_product ip ON ip.product_id = s.product_id
     )
     SELECT product_id::text AS product_id,
            product_name,
            incoming_nags::text AS incoming_nags,
            sold_nags::text AS sold_nags
       FROM matched
      WHERE sold_nags > incoming_nags
      ORDER BY product_name, product_id`,
    billId
  );
}

async function purchaserSummary(db, billId) {
  return db.$queryRawUnsafe(
    `SELECT COALESCE(bi.payment_type::text, 'cash') AS payment_type,
            bi.purchaser_id::text AS purchaser_id,
            COALESCE(p.name, 'Naqad') AS purchaser_name,
            p.code AS purchaser_code,
            COALESCE(SUM(
              CASE WHEN lower(btrim(bi.unit)) IN ('nag', 'nags')
                   THEN bi.quantity ELSE 0 END
            ), 0)::text AS nags,
            COALESCE(SUM(bi.displayed_sales_amount), 0)::text AS displayed_amount
       FROM v_bill_sales_lines bi
       JOIN bills b ON b.id = bi.bill_id AND ${soldLine}
       LEFT JOIN purchasers p ON p.id = bi.purchaser_id
      WHERE bi.bill_id = $1::bigint
      GROUP BY COALESCE(bi.payment_type::text, 'cash'),
               bi.purchaser_id, p.name, p.code
      ORDER BY payment_type, purchaser_name, bi.purchaser_id`,
    billId
  );
}

async function findForUpdate(db, id) {
  const rows = await db.$queryRawUnsafe(
    `SELECT id::text AS id,
            bill_no,
            trader_id::text AS trader_id,
            purchaser_id::text AS purchaser_id,
            vehicle_id::text AS vehicle_id,
            bill_date::text AS bill_date,
            status,
            direction,
            gross_amount::text AS gross_amount,
            total_deductions::text AS total_deductions,
            net_amount::text AS net_amount,
            inayat_sale_enabled,
            laaga_enabled,
            laaga_rate::text AS laaga_rate,
            laaga_unit,
            laaga_amount::text AS laaga_amount,
            actual_sales_total::text AS actual_sales_total,
            inayat_sale_total::text AS inayat_sale_total,
            displayed_sales_total::text AS displayed_sales_total,
            confirmed_at,
            voided_at
       FROM bills
       WHERE id = $1::bigint
       FOR UPDATE`,
    id
  );
  return rows[0] ?? null;
}

async function insert(
  db,
  {
    trader_id,
    purchaser_id = null,
    vehicle_id = null,
    direction,
    bill_date,
    notes,
    created_by,
    inayat_sale_enabled = false,
    laaga_enabled = false,
    laaga_rate,
    laaga_unit = LAAGA_CONFIG.DEFAULT_UNIT,
  }
) {
  const rows = await db.$queryRawUnsafe(
    `INSERT INTO bills
       (trader_id, purchaser_id, vehicle_id, direction, bill_date, notes, created_by, inayat_sale_enabled,
        laaga_enabled, laaga_rate, laaga_unit, actual_sales_total, inayat_sale_total, displayed_sales_total)
     VALUES ($1::bigint, $2::bigint, $3::bigint, $4, COALESCE($5::date, CURRENT_DATE), $6, $7::bigint, $8,
             $9, $10::numeric, $11, 0, 0, 0)
     RETURNING id::text AS id`,
    trader_id,
    purchaser_id,
    vehicle_id,
    direction,
    bill_date ?? null,
    notes ?? null,
    created_by ?? null,
    inayat_sale_enabled,
    laaga_enabled,
    laaga_rate,
    laaga_unit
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
  if (fields.direction !== undefined) {
    params.push(fields.direction);
    set.push(`direction = $${params.length}`);
  }
  if (fields.purchaser_id !== undefined) {
    params.push(fields.purchaser_id);
    set.push(`purchaser_id = $${params.length}::bigint`);
  }
  if (fields.inayat_sale_enabled !== undefined) {
    params.push(fields.inayat_sale_enabled);
    set.push(`inayat_sale_enabled = $${params.length}`);
  }
  if (fields.laaga_enabled !== undefined) {
    params.push(fields.laaga_enabled);
    set.push(`laaga_enabled = $${params.length}`);
    if (!fields.laaga_enabled) set.push("laaga_amount = 0");
  }
  if (fields.laaga_rate !== undefined) {
    params.push(fields.laaga_rate);
    set.push(`laaga_rate = $${params.length}::numeric`);
  }
  if (fields.laaga_unit !== undefined) {
    params.push(fields.laaga_unit);
    set.push(`laaga_unit = $${params.length}`);
  }

  set.push("updated_at = now()");
  params.push(id);
  const idIdx = params.length;

  await db.$executeRawUnsafe(
    `UPDATE bills SET ${set.join(", ")} WHERE id = $${idIdx}::bigint`,
    ...params
  );
}

async function setConfirmed(db, id, actorId) {
  await db.$executeRawUnsafe(
    `UPDATE bills
        SET status = 'confirmed',
            confirmed_at = now(),
            confirmed_by = $2::bigint,
            updated_at = now()
      WHERE id = $1::bigint`,
    id,
    actorId ?? null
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

async function setVoided(db, id, reason) {
  await db.$executeRawUnsafe(
    `UPDATE bills
        SET status = 'void',
            voided_at = now(),
            void_reason = $2,
            updated_at = now()
      WHERE id = $1::bigint`,
    id,
    reason
  );
}

async function setVehicleStatus(db, vehicleId, status) {
  if (!vehicleId) return;
  await db.$executeRawUnsafe(
    `UPDATE vehicles SET status = $2, updated_at = now()
      WHERE id = $1::bigint`,
    vehicleId,
    status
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

async function insertItem(
  db,
  {
    bill_id,
    product_id = null,
    item_name,
    purchaser_id = null,
    payment_type = null,
    quantity,
    unit,
    rate,
    inayat_sale_method = null,
    inayat_sale_value = 0,
  }
) {
  const rows = await db.$queryRawUnsafe(
    `INSERT INTO bill_items
       (bill_id, product_id, item_name, purchaser_id, payment_type, quantity, unit, rate,
        actual_sales_rate, inayat_sale_method, inayat_sale_value,
        rate_with_inayat, actual_sales_amount, displayed_sales_amount)
     VALUES ($1::bigint, $2::bigint, $3, $4::bigint, $5::bill_payment_type, $6::numeric, $7, $8::numeric,
             $8::numeric, $9, $10::numeric,
             $8::numeric, round($6::numeric * $8::numeric, 2), round($6::numeric * $8::numeric, 2))
     RETURNING ${ITEM_COLUMNS}`,
    bill_id,
    product_id,
    item_name,
    purchaser_id,
    payment_type,
    quantity,
    unit,
    rate,
    inayat_sale_method,
    inayat_sale_value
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
  if (fields.purchaser_id !== undefined) {
    params.push(fields.purchaser_id);
    set.push(`purchaser_id = $${params.length}::bigint`);
  }
  if (fields.payment_type !== undefined) {
    params.push(fields.payment_type);
    set.push(`payment_type = $${params.length}::bill_payment_type`);
  }
  if (fields.product_id !== undefined) {
    params.push(fields.product_id);
    set.push(`product_id = $${params.length}::bigint`);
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
    set.push(`actual_sales_rate = $${params.length}::numeric`);
  }
  if (fields.inayat_sale_method !== undefined) {
    params.push(fields.inayat_sale_method);
    set.push(`inayat_sale_method = $${params.length}`);
  }
  if (fields.inayat_sale_value !== undefined) {
    params.push(fields.inayat_sale_value);
    set.push(`inayat_sale_value = $${params.length}::numeric`);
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

async function countItems(db, billId) {
  const rows = await db.$queryRawUnsafe(
    `SELECT COUNT(*)::int AS count FROM bill_items WHERE bill_id = $1::bigint`,
    billId
  );
  return rows[0]?.count ?? 0;
}

async function applyInayatToAllItems(db, billId, { method, value }) {
  const rows = await db.$queryRawUnsafe(
    `UPDATE bill_items
        SET inayat_sale_method = $2,
            inayat_sale_value = $3::numeric,
            updated_at = now()
      WHERE bill_id = $1::bigint
      RETURNING id::text AS id`,
    billId,
    method,
    value
  );
  return rows.length;
}

async function listDeductions(db, billId) {
  return db.$queryRawUnsafe(
    `SELECT ${DEDUCTION_COLUMNS}
       FROM ${DEDUCTION_FROM}
      WHERE d.bill_id = $1::bigint
      ORDER BY d.id ASC`,
    billId
  );
}

async function findDeduction(db, billId, deductionId) {
  const rows = await db.$queryRawUnsafe(
    `SELECT ${DEDUCTION_COLUMNS}
       FROM ${DEDUCTION_FROM}
      WHERE d.id = $1::bigint AND d.bill_id = $2::bigint`,
    deductionId,
    billId
  );
  return rows[0] ?? null;
}

async function countDeductions(db, billId) {
  const rows = await db.$queryRawUnsafe(
    `SELECT COUNT(*)::int AS count FROM bill_deductions WHERE bill_id = $1::bigint`,
    billId
  );
  return rows[0]?.count ?? 0;
}

async function insertDeduction(db, { bill_id, deduction_type_id, calc_method, value, note }) {
  const rows = await db.$queryRawUnsafe(
    `INSERT INTO bill_deductions (bill_id, deduction_type_id, calc_method, value, note)
     VALUES ($1::bigint, $2::bigint, $3, $4::numeric, $5)
     RETURNING id::text AS id`,
    bill_id,
    deduction_type_id,
    calc_method,
    value,
    note ?? null
  );
  return rows[0].id;
}

async function updateDeduction(db, { bill_id, deduction_id, fields }) {
  const set = [];
  const params = [];

  if (fields.calc_method !== undefined) {
    params.push(fields.calc_method);
    set.push(`calc_method = $${params.length}`);
  }
  if (fields.value !== undefined) {
    params.push(fields.value);
    set.push(`value = $${params.length}::numeric`);
  }
  if (fields.note !== undefined) {
    params.push(fields.note);
    set.push(`note = $${params.length}`);
  }

  set.push("updated_at = now()");
  params.push(deduction_id);
  const dedIdx = params.length;
  params.push(bill_id);
  const billIdx = params.length;

  const rows = await db.$queryRawUnsafe(
    `UPDATE bill_deductions
        SET ${set.join(", ")}
      WHERE id = $${dedIdx}::bigint AND bill_id = $${billIdx}::bigint
      RETURNING id::text AS id`,
    ...params
  );
  return rows[0] ?? null;
}

async function deleteDeduction(db, billId, deductionId) {
  const rows = await db.$queryRawUnsafe(
    `DELETE FROM bill_deductions
      WHERE id = $1::bigint AND bill_id = $2::bigint
      RETURNING id::text AS id`,
    deductionId,
    billId
  );
  return rows[0] ?? null;
}

async function findDue(db, billId) {
  const rows = await db.$queryRawUnsafe(
    `SELECT id::text AS id,
            bill_id::text AS bill_id,
            trader_id::text AS trader_id,
            direction,
            original_amount::text AS original_amount,
            paid_amount::text AS paid_amount,
            outstanding_amount::text AS outstanding_amount,
            status,
            due_date::text AS due_date,
            created_at,
            updated_at
       FROM bill_dues
      WHERE bill_id = $1::bigint`,
    billId
  );
  return rows[0] ?? null;
}

// Same row as findDue, but takes a row lock so a concurrent payment cannot
// change paid_amount between the guard check and the void write. Callers must
// already hold the bill row lock (lock order: bill first, then dues).
async function findDueForUpdate(db, billId) {
  const rows = await db.$queryRawUnsafe(
    `SELECT id::text AS id,
            bill_id::text AS bill_id,
            trader_id::text AS trader_id,
            direction,
            original_amount::text AS original_amount,
            paid_amount::text AS paid_amount,
            outstanding_amount::text AS outstanding_amount,
            status,
            due_date::text AS due_date,
            created_at,
            updated_at
       FROM bill_dues
      WHERE bill_id = $1::bigint
      FOR UPDATE`,
    billId
  );
  return rows[0] ?? null;
}

async function voidDue(db, billId) {
  await db.$executeRawUnsafe(
    `UPDATE bill_dues
        SET status = 'void', updated_at = now()
      WHERE bill_id = $1::bigint`,
    billId
  );
}

async function findPostEntryId(db, billId) {
  const rows = await db.$queryRawUnsafe(
    `SELECT id::text AS id
       FROM journal_entries
      WHERE source_type = 'bill' AND source_id = $1::bigint AND kind = 'post'`,
    billId
  );
  return rows[0]?.id ?? null;
}

async function listHistory(db, billId) {
  return db.$queryRawUnsafe(
    `SELECT id::text AS id,
            entity_type,
            entity_id::text AS entity_id,
            action,
            old_data,
            new_data,
            actor_id::text AS actor_id,
            created_at
       FROM audit_log
      WHERE (entity_type = 'bill' AND entity_id = $1::bigint)
         OR (
              entity_type IN ('bill_item', 'bill_deduction')
              AND COALESCE(
                    NULLIF(new_data->>'bill_id', '')::bigint,
                    NULLIF(old_data->>'bill_id', '')::bigint
                  ) = $1::bigint
            )
      ORDER BY created_at DESC, id DESC`,
    billId
  );
}

module.exports = {
  list,
  findById,
  findVehicleForUpdate,
  insertVehicle,
  updateVehicle,
  insertIncomingItem,
  listIncomingItems,
  findIncomingItem,
  updateIncomingItem,
  deleteIncomingItem,
  listVehicleWarnings,
  purchaserSummary,
  findForUpdate,
  insert,
  update,
  cancel,
  setConfirmed,
  setVoided,
  setVehicleStatus,
  listItems,
  findItem,
  insertItem,
  updateItem,
  deleteItem,
  countItems,
  applyInayatToAllItems,
  listDeductions,
  findDeduction,
  countDeductions,
  insertDeduction,
  updateDeduction,
  deleteDeduction,
  findDue,
  findDueForUpdate,
  voidDue,
  findPostEntryId,
  listHistory,
};
