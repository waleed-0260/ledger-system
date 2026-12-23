const Decimal = require("decimal.js");
const { prisma } = require("../db");
const repo = require("../repositories/stock.repo");
const { writeAudit } = require("../lib/audit");
const { businessToday } = require("../lib/businessDate");
const { badRequest, conflict, notFound } = require("../lib/errors");
const { allocateFromBatches, hasPositiveQuantity } = require("./stockRules");

const TX_OPTIONS = { maxWait: 10000, timeout: 30000 };

function nullableText(value) {
  if (value == null) return null;
  const text = String(value).trim();
  return text || null;
}

async function recalculateProductLedger(tx, productId) {
  await tx.$queryRawUnsafe(
    "SELECT set_config('app.allow_stock_recalculate', 'true', TRUE)",
  );
  await tx.$executeRawUnsafe(
    `WITH movements AS (
       SELECT id,
              CASE
                WHEN entry_type IN ('opening', 'receive') THEN stock_in
                WHEN entry_type = 'sale' THEN -stock_out
                WHEN entry_type = 'return_to_supplier' THEN -returned
                WHEN entry_type = 'buyer_return' THEN returned
                WHEN entry_type = 'adjustment' THEN stock_in - stock_out
              END AS movement
         FROM stock_ledger_entries
        WHERE product_id = $1::bigint
     ),
     balances AS (
       SELECT id,
              COALESCE(SUM(movement) OVER (
                ORDER BY entry_date, id
                ROWS BETWEEN UNBOUNDED PRECEDING AND 1 PRECEDING
              ), 0) AS opening_stock,
              SUM(movement) OVER (
                ORDER BY entry_date, id
                ROWS BETWEEN UNBOUNDED PRECEDING AND CURRENT ROW
              ) AS closing_stock
         FROM (
           SELECT e.id, e.entry_date, m.movement
             FROM stock_ledger_entries e
             JOIN movements m ON m.id = e.id
         ) ordered_movements
     )
     UPDATE stock_ledger_entries e
        SET opening_stock = b.opening_stock,
            closing_stock = b.closing_stock
       FROM balances b
      WHERE e.id = b.id`,
    productId,
  );
}

async function insertEntry(tx, entry) {
  const result = await repo.insertEntry(tx, {
    entryDate: entry.entryDate,
    productId: entry.productId,
    batchId: entry.batchId ?? null,
    traderId: entry.traderId ?? null,
    vehicleId: entry.vehicleId ?? null,
    receivingNo: entry.receivingNo ?? null,
    unitId: entry.unitId,
    entryType: entry.entryType,
    stockIn: entry.stockIn ?? "0",
    stockOut: entry.stockOut ?? "0",
    returned: entry.returned ?? "0",
    billId: entry.billId ?? null,
    billItemId: entry.billItemId ?? null,
    sourceType: entry.sourceType,
    sourceId: entry.sourceId ?? null,
    isReversal: entry.isReversal ?? false,
    reversesEntryId: entry.reversesEntryId ?? null,
    notes: entry.notes ?? null,
    createdBy: entry.createdBy ?? null,
  });
  await recalculateProductLedger(tx, entry.productId);
  return result;
}

async function loadLockedProducts(tx, productIds) {
  const uniqueIds = [...new Set(productIds.map(String))].sort(
    (left, right) => Number(left) - Number(right),
  );
  const products = new Map();
  for (const id of uniqueIds) {
    const product = await repo.lockProduct(tx, id);
    if (!product) throw badRequest(`Product ${id} not found`);
    products.set(id, product);
  }
  return products;
}

// function ensureProductUnit(product, unitId, unitLabel = null) {
//   if (unitId != null && String(unitId) !== product.default_unit_id) {
//     throw badRequest(
//       `Unit must match ${product.name_en}'s primary unit (${product.unit_code}); unit conversions are not enabled`
//     );
//   }
//   if (
//     unitLabel != null &&
//     String(unitLabel).trim().toLowerCase() !== product.unit_code.toLowerCase() &&
//     String(unitLabel).trim().toLowerCase() !== product.unit_name.toLowerCase()
//   ) {
//     throw badRequest(
//       `Unit must match ${product.name_en}'s primary unit (${product.unit_code}); unit conversions are not enabled`
//     );
//   }
// }

async function listUnits() {
  return repo.listUnits(prisma);
}

async function listProducts({ search, page, limit }) {
  const result = await repo.listProducts(prisma, {
    search: nullableText(search),
    page,
    limit,
  });
  return { ...result, page, limit };
}

async function createProduct(payload, actorId) {
  return prisma.$transaction(async (tx) => {
    const units = await tx.$queryRawUnsafe(
      `SELECT id::text AS id, code FROM units WHERE id = $1::bigint`,
      payload.default_unit_id,
    );
    if (!units[0]) throw badRequest("Default unit not found");

    const productRows = await tx.$queryRawUnsafe(
      `INSERT INTO products
         (code, name_en, name_ur, category, default_unit_id, low_stock_threshold, created_by)
       VALUES (COALESCE($1, 'PR-' || lpad(nextval('product_code_seq')::text, 6, '0')),
               $2, $3, $4, $5::bigint, $6::numeric, $7::bigint)
       RETURNING id::text AS id`,
      nullableText(payload.code),
      payload.name_en.trim(),
      nullableText(payload.name_ur),
      nullableText(payload.category),
      payload.default_unit_id,
      payload.low_stock_threshold ?? null,
      actorId,
    );
    const openingStock = payload.current_stock ?? "0";
    if (new Decimal(openingStock).gt(0)) {
      await insertEntry(tx, {
        entryDate: businessToday(),
        productId: productRows[0].id,
        unitId: payload.default_unit_id,
        entryType: "opening",
        stockIn: openingStock,
        sourceType: "opening_stock",
        sourceId: productRows[0].id,
        notes: "Initial stock when product was created",
        createdBy: actorId,
      });
    }

    const product = await repo.findProduct(tx, productRows[0].id);

    await writeAudit(tx, {
      entityType: "product",
      entityId: product.id,
      action: "create",
      newData: product,
      actorId,
    });
    return product;
  }, TX_OPTIONS);
}

async function getStockSetting() {
  return { allow_negative_stock: await repo.getStockSetting(prisma) };
}

async function updateStockSetting(allowNegativeStock, actorId) {
  return prisma.$transaction(async (tx) => {
    const previous = await repo.getStockSetting(tx);
    const updated = await repo.updateStockSetting(tx, allowNegativeStock);
    await writeAudit(tx, {
      entityType: "stock_setting",
      entityId: 1,
      action: "update",
      oldData: { allow_negative_stock: previous },
      newData: { allow_negative_stock: updated },
      actorId,
    });
    return { allow_negative_stock: updated };
  }, TX_OPTIONS);
}

async function getProductLedger(productId, { page, limit }) {
  const product = await repo.findProduct(prisma, productId);
  if (!product) throw notFound("product not found");
  const result = await repo.listLedger(prisma, productId, { page, limit });
  return { product, ...result, page, limit };
}

async function createReceiving(payload, actorId) {
  return prisma.$transaction(async (tx) => {
    const traders = await tx.$queryRawUnsafe(
      `SELECT id::text AS id, is_active FROM traders WHERE id = $1::bigint`,
      payload.trader_id,
    );
    if (!traders[0]?.is_active)
      throw badRequest("Trader not found or inactive");

    const products = await loadLockedProducts(
      tx,
      payload.lines.map((line) => line.product_id),
    );
    for (const line of payload.lines) {
      const product = products.get(String(line.product_id));
      if (!product.is_active)
        throw badRequest(`${product.name_en} is inactive`);
      // ensureProductUnit(product, line.unit_id);
    }

    const vehicleNo = nullableText(payload.vehicle_no);
    let vehicleId = null;
    if (vehicleNo) {
      const vehicles = await tx.$queryRawUnsafe(
        `INSERT INTO vehicles (registration_no)
         VALUES ($1)
         ON CONFLICT (registration_no) DO UPDATE
           SET registration_no = EXCLUDED.registration_no
         RETURNING id::text AS id`,
        vehicleNo,
      );
      vehicleId = vehicles[0].id;
    }

    const numberRows = await tx.$queryRawUnsafe(
      `SELECT 'GR-' || lpad(nextval('stock_receiving_no_seq')::text, 6, '0') AS receiving_no`,
    );
    const receivedDate = payload.received_date ?? businessToday();
    const receiving = await repo.insertReceiving(tx, {
      receivingNo: numberRows[0].receiving_no,
      traderId: payload.trader_id,
      vehicleId,
      receivedDate,
      notes: nullableText(payload.notes),
      createdBy: actorId,
    });

    const batches = [];
    for (const line of payload.lines) {
      const unitId =
        line.unit_id ?? products.get(String(line.product_id)).default_unit_id;
      const batch = await repo.insertBatch(tx, {
        productId: line.product_id,
        traderId: payload.trader_id,
        vehicleId,
        receivingId: receiving.id,
        receivingNo: receiving.receiving_no,
        receivedDate,
        unitId: unitId,
        quantity: line.quantity,
      });
      batches.push(batch);
      await insertEntry(tx, {
        entryDate: receivedDate,
        productId: line.product_id,
        batchId: batch.id,
        traderId: payload.trader_id,
        vehicleId,
        receivingNo: receiving.receiving_no,
        unitId: unitId,
        entryType: "receive",
        stockIn: line.quantity,
        sourceType: "receiving",
        sourceId: receiving.id,
        notes: nullableText(payload.notes),
        createdBy: actorId,
      });
    }

    await writeAudit(tx, {
      entityType: "stock_receiving",
      entityId: receiving.id,
      action: "create",
      newData: {
        ...receiving,
        trader_id: payload.trader_id,
        vehicle_no: vehicleNo,
        batches,
      },
      actorId,
    });
    return receiving;
  }, TX_OPTIONS);
}

async function consumeQuantity(
  tx,
  {
    product,
    productId,
    quantity,
    entryDate,
    sourceType,
    sourceId,
    billId = null,
    billItemId = null,
    notes = null,
    createdBy = null,
    allowNegativeStock,
    receivingId = null,
  },
) {
  const requested = new Decimal(String(quantity));
  let batches;
  let balance;
  if (receivingId != null) {
    batches = await repo.listBatchesForUpdate(
      tx,
      productId,
      entryDate,
      receivingId,
    );
    balance = batches.reduce(
      (total, batch) => total.plus(batch.qty_remaining),
      new Decimal(0),
    );
  } else {
    balance = new Decimal(await repo.getBalance(tx, productId, entryDate));
    batches = await repo.listBatchesForUpdate(tx, productId, entryDate);
  }

  if (
    (receivingId != null || !allowNegativeStock) &&
    balance.minus(requested).isNegative()
  ) {
    throw conflict(
      `${receivingId != null ? "Insufficient vehicle stock" : "Insufficient stock"} for ${product.name_en}: ${balance.toFixed(3)} ${product.unit_code} available, ${requested.toFixed(3)} required`,
      {
        product_id: String(productId),
        available: balance.toFixed(3),
        required: requested.toFixed(3),
        unit: product.unit_code,
      },
    );
  }

  const { allocations, remainder } = allocateFromBatches(requested, batches);
  let unallocated = new Decimal(remainder);
  const batchTotal = batches.reduce(
    (sum, batch) => sum.plus(batch.qty_remaining),
    new Decimal(0),
  );
  const unallocatedAvailable =
    receivingId != null
      ? new Decimal(0)
      : Decimal.max(balance.minus(batchTotal), 0);
  const unallocatedUsed = Decimal.min(unallocated, unallocatedAvailable);
  unallocated = unallocated.minus(unallocatedUsed);

  if (
    (receivingId != null || !allowNegativeStock) &&
    hasPositiveQuantity(unallocated)
  ) {
    throw conflict(
      `${receivingId != null ? "Insufficient vehicle stock" : "Insufficient stock"} for ${product.name_en}`,
    );
  }

  const entries = [];
  for (const { batch, quantity: allocated } of allocations) {
    await repo.updateBatchQuantity(tx, batch.id, `-${allocated}`);
    entries.push(
      await insertEntry(tx, {
        entryDate,
        productId,
        batchId: batch.id,
        traderId: batch.trader_id,
        vehicleId: batch.vehicle_id,
        receivingNo: batch.receiving_no,
        unitId: batch.unit_id,
        entryType: sourceType === "adjustment" ? "adjustment" : "sale",
        stockOut: allocated,
        billId,
        billItemId,
        sourceType,
        sourceId,
        notes,
        createdBy,
      }),
    );
  }

  const unallocatedUsedTotal = unallocatedUsed.plus(unallocated);
  if (hasPositiveQuantity(unallocatedUsedTotal)) {
    entries.push(
      await insertEntry(tx, {
        entryDate,
        productId,
        unitId: product.default_unit_id,
        entryType: sourceType === "adjustment" ? "adjustment" : "sale",
        stockOut: unallocatedUsedTotal.toFixed(3),
        billId,
        billItemId,
        sourceType,
        sourceId,
        notes,
        createdBy,
      }),
    );
  }
  return entries;
}

async function createAdjustment(payload, actorId) {
  return prisma.$transaction(async (tx) => {
    const product = await repo.lockProduct(tx, payload.product_id);
    if (!product) throw notFound("product not found");
    if (!product.is_active) throw badRequest("Product is inactive");

    const entryDate = payload.entry_date ?? businessToday();
    const adjustmentId = await repo.insertAdjustment(tx, {
      productId: payload.product_id,
      entryDate,
      direction: payload.direction,
      quantity: payload.quantity,
      reason: payload.reason,
      createdBy: actorId,
    });

    let entries;
    if (payload.direction === "increase") {
      entries = [
        await insertEntry(tx, {
          entryDate,
          productId: payload.product_id,
          unitId: product.default_unit_id,
          entryType: "adjustment",
          stockIn: payload.quantity,
          sourceType: "adjustment",
          sourceId: adjustmentId,
          notes: payload.reason,
          createdBy: actorId,
        }),
      ];
    } else {
      const allowNegativeStock = await repo.getStockSetting(tx);
      entries = await consumeQuantity(tx, {
        product,
        productId: payload.product_id,
        quantity: payload.quantity,
        entryDate,
        sourceType: "adjustment",
        sourceId: adjustmentId,
        notes: payload.reason,
        createdBy: actorId,
        allowNegativeStock,
      });
    }

    await writeAudit(tx, {
      entityType: "stock_adjustment",
      entityId: adjustmentId,
      action: "create",
      newData: { ...payload, entry_date: entryDate, entries },
      actorId,
    });
    return { adjustment_id: adjustmentId, entries };
  }, TX_OPTIONS);
}

async function validateBillProduct(tx, productId, unit) {
  if (productId == null) return { product_id: null, unit: nullableText(unit) };
  const rows = await tx.$queryRawUnsafe(
    `SELECT p.id::text AS id, p.name_en, p.is_active,
            p.default_unit_id::text AS default_unit_id, u.code AS unit_code
       FROM products p
       JOIN units u ON u.id = p.default_unit_id
      WHERE p.id = $1::bigint`,
    productId,
  );
  const product = rows[0];
  if (!product || !product.is_active)
    throw badRequest("Product not found or inactive");
return { product_id: product.id, unit: nullableText(unit) ?? product.unit_code };
}

async function ensureProductForVehicleBill(tx, { code, name, unit, actorId }) {
  const normalizedCode = nullableText(code);
  const normalizedName = String(name ?? "").trim();
const enteredUnit = nullableText(unit);  if (!normalizedCode)
    throw badRequest("Product code is required for a new product");
  if (!normalizedName)
    throw badRequest("Product name is required for a new product");

// Use the entered unit if configured, else "nag", else the first unit
const unitRows = await tx.$queryRawUnsafe(
  `SELECT id::text AS id, code
     FROM units
    ORDER BY CASE
               WHEN lower(btrim(code)) = lower($1) THEN 0
               WHEN lower(btrim(code)) = 'nag' THEN 1
               ELSE 2
             END, id
    LIMIT 1`,
  enteredUnit ?? "nag"
);
  const unitRow = unitRows[0];
  console.log("unitrow", unitRow)
  if (!unitRow) throw badRequest("No units are configured");

  const existingRows = await tx.$queryRawUnsafe(
    `SELECT p.id::text AS id, p.name_en, p.code,
            u.code AS unit_code
       FROM products p
       JOIN units u ON u.id = p.default_unit_id
      WHERE upper(btrim(p.code)) = upper($1)
         OR lower(btrim(p.name_en)) = lower($2)
      ORDER BY CASE WHEN upper(btrim(p.code)) = upper($1) THEN 0 ELSE 1 END
      LIMIT 1`,
    normalizedCode,
    normalizedName,
  );
  const existing = existingRows[0];
if (existing) {
  return { product_id: existing.id, unit: enteredUnit ?? existing.unit_code };
}

  const inserted = await tx.$queryRawUnsafe(
    `INSERT INTO products (code, name_en, default_unit_id, created_by)
     VALUES ($1, $2, $3::bigint, $4::bigint)
     RETURNING id::text AS id`,
    normalizedCode,
    normalizedName,
    unitRow.id,
    actorId ?? null,
  );
  const product = await repo.findProduct(tx, inserted[0].id);
  await writeAudit(tx, {
    entityType: "product",
    entityId: product.id,
    action: "create",
    newData: product,
    actorId,
  });
  return { product_id: product.id, unit: enteredUnit ?? product.unit_code };}

async function receiveVehicleBillItems(tx, { bill, actorId }) {
  const incoming = await tx.$queryRawUnsafe(
    `SELECT vii.id::text AS id,
            vii.product_id::text AS product_id,
            vii.item_name,
            vii.unit,
            vii.quantity::text AS quantity,
            v.arrival_date::text AS arrival_date
       FROM vehicle_incoming_items vii
       JOIN vehicles v ON v.id = vii.vehicle_id
      WHERE vii.bill_id = $1::bigint
        AND vii.product_id IS NOT NULL
      ORDER BY vii.id ASC`,
    bill.id,
  );
  if (incoming.length === 0) return null;

  const products = await loadLockedProducts(
    tx,
    incoming.map((item) => item.product_id),
  );
  for (const item of incoming) {
    const product = products.get(String(item.product_id));
    if (!product.is_active) throw badRequest(`${product.name_en} is inactive`);
    // ensureProductUnit(product, null, item.unit);
  }

  const numberRows = await tx.$queryRawUnsafe(
    `SELECT 'GR-' || lpad(nextval('stock_receiving_no_seq')::text, 6, '0') AS receiving_no`,
  );
  const receivedDate =
    incoming[0].arrival_date ?? bill.bill_date ?? businessToday();
  const receiving = await repo.insertReceiving(tx, {
    receivingNo: numberRows[0].receiving_no,
    traderId: bill.trader_id,
    vehicleId: bill.vehicle_id,
    receivedDate,
    notes: `Vehicle bill ${bill.bill_no}`,
    createdBy: actorId,
  });

  const batches = [];
  const entries = [];
  for (const item of incoming) {
    const product = products.get(String(item.product_id));
    const batch = await repo.insertBatch(tx, {
      productId: item.product_id,
      traderId: bill.trader_id,
      vehicleId: bill.vehicle_id,
      receivingId: receiving.id,
      receivingNo: receiving.receiving_no,
      receivedDate,
      unitId: product.default_unit_id,
      quantity: item.quantity,
    });
    batches.push(batch);
    entries.push(
      await insertEntry(tx, {
        entryDate: receivedDate,
        productId: item.product_id,
        batchId: batch.id,
        traderId: bill.trader_id,
        vehicleId: bill.vehicle_id,
        receivingNo: receiving.receiving_no,
        unitId: product.default_unit_id,
        entryType: "receive",
        stockIn: item.quantity,
        billId: bill.id,
        sourceType: "vehicle_bill_receive",
        sourceId: bill.id,
        notes: `Vehicle bill ${bill.bill_no}: ${item.item_name}`,
        createdBy: actorId,
      }),
    );
  }

  await writeAudit(tx, {
    entityType: "stock_receiving",
    entityId: receiving.id,
    action: "create",
    newData: {
      ...receiving,
      bill_id: bill.id,
      vehicle_id: bill.vehicle_id,
      batches,
      entries,
    },
    actorId,
  });
  return { ...receiving, receiving_id: receiving.id, batches, entries };
}

async function applyBillSale(tx, { bill, items, actorId, receivingId = null }) {
  const stockItems = items.filter((item) => item.product_id);
  if (stockItems.length === 0) return [];
  if (bill.vehicle_id && receivingId == null) {
    throw badRequest("Vehicle bill has no stock-in batch for its sale items");
  }

  const products = await loadLockedProducts(
    tx,
    stockItems.map((item) => item.product_id),
  );
  const allowNegativeStock = await repo.getStockSetting(tx);
  const stockEntryDate = businessToday();
  const entries = [];
  for (const item of stockItems) {
    const product = products.get(String(item.product_id));
    if (!product.is_active) throw badRequest(`${product.name_en} is inactive`);
    // ensureProductUnit(product, null, item.unit);
    entries.push(
      ...(await consumeQuantity(tx, {
        product,
        productId: item.product_id,
        quantity: item.quantity,
        entryDate: stockEntryDate,
        sourceType: "bill",
        sourceId: bill.id,
        billId: bill.id,
        billItemId: item.id,
        notes: `Sale on bill ${bill.bill_no}`,
        createdBy: actorId,
        allowNegativeStock,
        receivingId: bill.vehicle_id ? receivingId : null,
      })),
    );
  }
  return entries;
}

async function reverseBillSale(tx, { bill, actorId, reason }) {
  const sales = await repo.listBillSaleEntries(tx, bill.id);
  if (sales.length === 0) return [];

  const products = await loadLockedProducts(
    tx,
    sales.map((entry) => entry.product_id),
  );
  const reversals = [];
  const reversalDate = businessToday();
  for (const sale of sales) {
    const product = products.get(String(sale.product_id));
    if (sale.batch_id) {
      await repo.updateBatchQuantity(tx, sale.batch_id, sale.stock_out);
    }
    reversals.push(
      await insertEntry(tx, {
        entryDate: reversalDate,
        productId: sale.product_id,
        batchId: sale.batch_id,
        traderId: sale.trader_id,
        vehicleId: sale.vehicle_id,
        receivingNo: sale.receiving_no,
        unitId: sale.unit_id ?? product.default_unit_id,
        entryType: "buyer_return",
        returned: sale.stock_out,
        billId: bill.id,
        sourceType: "bill_void",
        sourceId: bill.id,
        isReversal: true,
        reversesEntryId: sale.id,
        notes: reason,
        createdBy: actorId,
      }),
    );
  }
  return reversals;
}

module.exports = {
  listUnits,
  listProducts,
  createProduct,
  getStockSetting,
  updateStockSetting,
  getProductLedger,
  createReceiving,
  createAdjustment,
  validateBillProduct,
  ensureProductForVehicleBill,
  receiveVehicleBillItems,
  applyBillSale,
  reverseBillSale,
};
