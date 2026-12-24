const Decimal = require("decimal.js");
const { prisma } = require("../db");
const repo = require("../repositories/bills.repo");
const paymentsRepo = require("../repositories/payments.repo");
const deductionsRepo = require("../repositories/deductions.repo");
const { writeAudit } = require("../lib/audit");
const { businessToday } = require("../lib/businessDate");
const { badRequest, notFound, conflict } = require("../lib/errors");
const { recalculateBill } = require("./recalculate");
const { computeItem, computeBillTotals } = require("./inayatCalculator");
const { INAYAT_CONFIG } = require("../config/inayatConfig");
const { LAAGA_CONFIG } = require("../config/laagaConfig");
const { serializeCustomerBill } = require("./customerBillSerializer");
const { buildBillPostingLines } = require("../accounting/postingRules");
const {
  postBillConfirmation,
  reverseBillPosting,
  loadEntryWithLines,
  loadAccountsByCode,
} = require("../accounting/engine");
const {
  postBillExpenses,
  postBillLaaga,
  reverseBillExpenses,
} = require("./expenseLedger.service");
const { allocateSales, saveSales } = require("./vehicleSales");
const purchaserLedger = require("./purchaserLedger.service");
const stockLedger = require("./stock.service");

const TX_OPTIONS = { maxWait: 10000, timeout: 30000 };

function textOrNull(value) {
  if (value == null) return null;
  const trimmed = String(value).trim();
  return trimmed === "" ? null : trimmed;
}

async function lockDraft(tx, id) {
  const bill = await repo.findForUpdate(tx, id);
  if (!bill) throw notFound("bill not found");
  if (bill.status !== "draft") throw conflict("Bill is not editable");
  return bill;
}

// Every draft-bill write returns the same shape: current totals, every
// deduction amount (percent ones move when items move), and the touched item.
async function writeResult(tx, billId, item = null) {
  const totals = await recalculateBill(tx, billId);
  const deductions = await repo.listDeductions(tx, billId);
  return {
    bill: {
      id: billId,
      gross_amount: totals.gross_amount,
      total_deductions: totals.total_deductions,
      net_amount: totals.net_amount,
      actual_sales_total: totals.actual_sales_total,
      inayat_sale_total: totals.inayat_sale_total,
      displayed_sales_total: totals.displayed_sales_total,
      cash_sales_total: totals.cash_sales_total,
      credit_sales_total: totals.credit_sales_total,
      nags_sold_total: totals.nags_sold_total,
      laaga_enabled: totals.laaga_enabled,
      laaga_rate: totals.laaga_rate,
      laaga_unit: totals.laaga_unit,
      laaga_amount: totals.laaga_amount,
    },
    deductions,
    item,
    warnings: await repo.listVehicleWarnings(tx, billId),
  };
}

function laagaAuditSnapshot(bill) {
  return {
    enabled: bill.laaga_enabled,
    rate: bill.laaga_rate,
    unit: bill.laaga_unit,
    amount: bill.laaga_amount,
  };
}

async function auditLaagaRecalculation(tx, billId, oldBill, newBill, actorId) {
  const oldLaaga = laagaAuditSnapshot(oldBill);
  const newLaaga = laagaAuditSnapshot(newBill);
  if (
    oldLaaga.enabled === newLaaga.enabled &&
    oldLaaga.rate === newLaaga.rate &&
    oldLaaga.unit === newLaaga.unit &&
    oldLaaga.amount === newLaaga.amount
  ) {
    return;
  }
  await writeAudit(tx, {
    entityType: "bill",
    entityId: billId,
    action: "laaga_recalculate",
    oldData: oldLaaga,
    newData: newLaaga,
    actorId,
  });
}

async function insertIncomingSalesItem(tx, bill, payload, actorId) {
  let productId = payload.product_id ?? null;
  let incomingUnit = payload.unit.trim();
  if (payload.create_product) {
    const ensured = await stockLedger.ensureProductForVehicleBill(tx, {
      code: payload.product_code,
      name: payload.item_name,
      unit: incomingUnit,
      actorId,
    });
    productId = ensured.product_id;
    incomingUnit = ensured.unit;
  }
  const product = await stockLedger.validateBillProduct(tx, productId, incomingUnit);
  const paymentType = payload.payment_type ?? "cash";
  const purchaser = await validateItemPurchaser(tx, bill, {
    ...payload,
    payment_type: paymentType,
    purchaser_id: paymentType === "credit" ? payload.purchaser_id ?? null : null,
  });
  const unit = product.unit ?? incomingUnit;
  const rate = payload.rate ?? "0";
  const billItem = await repo.insertItem(tx, {
    bill_id: bill.id,
    product_id: product.product_id,
    item_name: payload.item_name.trim(),
    purchaser_id: purchaser?.purchaser_id ?? null,
    payment_type: paymentType,
    quantity: payload.quantity,
    unit,
    rate,
    inayat_sale_method: payload.inayat_sale_method ?? null,
    inayat_sale_value: payload.inayat_sale_value ?? 0,
  });
  const item = await repo.insertIncomingItem(tx, {
    bill_id: bill.id,
    vehicle_id: bill.vehicle_id,
    bill_item_id: billItem.id,
    product_id: product.product_id,
    item_name: payload.item_name.trim(),
    unit,
    quantity: payload.quantity,
    rate,
  });
  return { item, billItem };
}

async function list({ status, trader_id, vehicle_number, page, limit }) {
  const result = await repo.list(prisma, {
    status,
    trader_id,
    vehicle_number,
    page,
    limit,
  });
  return { ...result, page, limit };
}

async function get(id) {
  const bill = await repo.findById(prisma, id);
  if (!bill) throw notFound("bill not found");

  const items = await repo.listItems(prisma, id);
  const vehicle_incoming_items = bill.vehicle_id
    ? await repo.listIncomingItems(prisma, id)
    : [];
  const warnings =
    bill.status === "draft" ? await repo.listVehicleWarnings(prisma, id) : [];
  const deductions = await repo.listDeductions(prisma, id);
  const due = await repo.findDue(prisma, id);
  const payments = await paymentsRepo.listByBill(prisma, id);
  const purchaser_collection =
    bill.purchaser_id && bill.status === "confirmed"
      ? await purchaserLedger.billCollection(prisma, bill.purchaser_id, id)
      : null;

  let journalEntry = null;
  const postEntryId = await repo.findPostEntryId(prisma, id);
  if (postEntryId) {
    journalEntry = await loadEntryWithLines(prisma, postEntryId);
  }

  return {
    ...bill,
    items,
    vehicle_incoming_items,
    warnings,
    deductions,
    journal_entry: journalEntry,
    due,
    payments,
    purchaser_collection,
  };
}

async function create(payload, actorId) {
  return prisma.$transaction(
    async (tx) => {
      const traders = await tx.$queryRawUnsafe(
        `SELECT id::text AS id, is_active FROM traders WHERE id = $1::bigint`,
        payload.trader_id
      );
      const trader = traders[0];
      if (!trader || !trader.is_active) {
        throw conflict("Trader not found or inactive");
      }

      if (payload.purchaser_id !== undefined) {
        const purchasers = await tx.$queryRawUnsafe(
          `SELECT id::text AS id, is_active FROM purchasers WHERE id = $1::bigint`,
          payload.purchaser_id
        );
        if (!purchasers[0]?.is_active) {
          throw badRequest("Purchaser not found or inactive");
        }
      }

      let vehicleId = null;
      if (payload.vehicle) {
        let vehicle = await repo.findVehicleForUpdate(
          tx,
          payload.vehicle.vehicle_number
        );
        if (!vehicle) {
          vehicle = await repo.insertVehicle(tx, {
            trader_id: payload.trader_id,
            vehicle_number: payload.vehicle.vehicle_number,
            marka: textOrNull(payload.vehicle.marka),
            arrival_date: payload.vehicle.arrival_date ?? businessToday(),
          });
        } else {
          await repo.updateVehicle(tx, vehicle.id, {
            trader_id: payload.trader_id,
            marka: textOrNull(payload.vehicle.marka),
            arrival_date: payload.vehicle.arrival_date ?? businessToday(),
          });
        }
        vehicleId = vehicle.id;
      }

      const id = await repo.insert(tx, {
        trader_id: payload.trader_id,
        purchaser_id: payload.purchaser_id,
        vehicle_id: vehicleId,
        direction: payload.direction,
        bill_date: payload.bill_date ?? businessToday(),
        notes: textOrNull(payload.notes),
        created_by: actorId,
        inayat_sale_enabled: payload.inayat_sale_enabled ?? false,
        laaga_enabled: payload.laaga_enabled ?? false,
        laaga_rate: payload.laaga_rate ?? LAAGA_CONFIG.DEFAULT_RATE,
        laaga_unit: payload.laaga_unit ?? LAAGA_CONFIG.DEFAULT_UNIT,
      });

      const incomingItems = [];
      if (payload.vehicle) {
        for (const incoming of payload.vehicle.incoming_items ?? []) {
          const created = await insertIncomingSalesItem(
            tx,
            { id, vehicle_id: vehicleId },
            incoming,
            actorId
          );
          incomingItems.push(created.item);
        }
      }

      await recalculateBill(tx, id);
      const bill = await repo.findById(tx, id);

      for (const item of incomingItems) {
        await writeAudit(tx, {
          entityType: "vehicle_incoming_item",
          entityId: item.id,
          action: "create",
          newData: item,
          actorId,
        });
      }
      await writeAudit(tx, {
        entityType: "bill",
        entityId: id,
        action: "create",
        newData: bill,
        actorId,
      });

      return {
        ...bill,
        vehicle_incoming_items: incomingItems,
        warnings: await repo.listVehicleWarnings(tx, id),
      };
    },
    TX_OPTIONS
  );
}

async function update(id, payload, actorId) {
  return prisma.$transaction(
    async (tx) => {
      const locked = await repo.findForUpdate(tx, id);
      if (!locked) throw notFound("bill not found");
      if (locked.status !== "draft") {
        if (
          payload.purchaser_id !== undefined &&
          String(payload.purchaser_id ?? "") !== String(locked.purchaser_id ?? "")
        ) {
          throw conflict("Purchaser can only be changed while the bill is a draft");
        }
        throw conflict("Bill is not editable");
      }

      const fields = {};
      if (payload.bill_date !== undefined) fields.bill_date = payload.bill_date;
      if (payload.notes !== undefined) fields.notes = textOrNull(payload.notes);
      if (payload.purchaser_id !== undefined) {
        if (payload.purchaser_id !== null) {
          const purchasers = await tx.$queryRawUnsafe(
            `SELECT id::text AS id, is_active FROM purchasers WHERE id = $1::bigint`,
            payload.purchaser_id
          );
          if (!purchasers[0]?.is_active) {
            throw badRequest("Purchaser not found or inactive");
          }
        }
        fields.purchaser_id = payload.purchaser_id;
      }
      if (payload.direction !== undefined) {
        if (payload.direction !== locked.direction) {
          const deductionCount = await repo.countDeductions(tx, id);
          if (deductionCount > 0) {
            throw conflict(
              "Remove all deductions before changing the bill direction"
            );
          }
        }
        fields.direction = payload.direction;
      }
      if (payload.inayat_sale_enabled !== undefined) {
        fields.inayat_sale_enabled = payload.inayat_sale_enabled;
        if (!payload.inayat_sale_enabled) {
          await repo.applyInayatToAllItems(tx, id, { method: null, value: 0 });
        }
      }
      if (payload.laaga_enabled !== undefined) {
        fields.laaga_enabled = payload.laaga_enabled;
      }
      if (payload.laaga_rate !== undefined) {
        fields.laaga_rate = payload.laaga_rate;
      }
      if (payload.laaga_unit !== undefined) {
        fields.laaga_unit = payload.laaga_unit;
      }

      if (Object.keys(fields).length === 0) {
        throw badRequest("no valid fields to update");
      }

      const old = await repo.findById(tx, id);
      await repo.update(tx, id, fields);
      await recalculateBill(tx, id);
      const updated = await repo.findById(tx, id);

      await writeAudit(tx, {
        entityType: "bill",
        entityId: id,
        action: "update",
        oldData: old,
        newData: updated,
        actorId,
      });

      return updated;
    },
    TX_OPTIONS
  );
}

async function cancel(id, actorId) {
  return prisma.$transaction(
    async (tx) => {
      await lockDraft(tx, id);
      const old = await repo.findById(tx, id);
      await repo.cancel(tx, id);
      const updated = await repo.findById(tx, id);

      await writeAudit(tx, {
        entityType: "bill",
        entityId: id,
        action: "cancel",
        oldData: old,
        newData: updated,
        actorId,
      });

      return updated;
    },
    TX_OPTIONS
  );
}

async function validateItemPurchaser(
  tx,
  bill,
  payload,
  oldItem = null,
  defaultPaymentType = null
) {
  const isVehicleBill = Boolean(bill.vehicle_id);
  const hasPaymentInput =
    payload.payment_type !== undefined || payload.purchaser_id !== undefined;
  if (!isVehicleBill) {
    if (hasPaymentInput) {
      throw badRequest("Purchaser/payment type is only supported for vehicle bills");
    }
    return null;
  }

  const paymentType =
    payload.payment_type ?? oldItem?.payment_type ?? defaultPaymentType;
  const purchaserId =
    payload.purchaser_id !== undefined
      ? payload.purchaser_id
      : oldItem?.purchaser_id ?? null;
  if (!paymentType) {
    throw badRequest("payment_type is required for vehicle bill items");
  }
  if (paymentType === "cash" && purchaserId != null) {
    throw badRequest("purchaser_id must be null for cash sales (Naqad)");
  }
  if (paymentType === "credit" && purchaserId == null) {
    throw badRequest("purchaser_id is required for credit sales");
  }
  if (paymentType === "credit") {
    const purchasers = await tx.$queryRawUnsafe(
      `SELECT id::text AS id, is_active FROM purchasers WHERE id = $1::bigint`,
      purchaserId
    );
    if (!purchasers[0]?.is_active) {
      throw badRequest("Purchaser not found or inactive");
    }
  }
  return { payment_type: paymentType, purchaser_id: purchaserId };
}

async function addIncomingItem(billId, payload, actorId) {
  return prisma.$transaction(
    async (tx) => {
      const oldBill = await lockDraft(tx, billId);
      if (!oldBill.vehicle_id) throw badRequest("Incoming goods are only supported for vehicle bills");

      const { item, billItem } = await insertIncomingSalesItem(
        tx,
        oldBill,
        payload,
        actorId
      );
      const result = await writeResult(tx, billId, billItem);

      await writeAudit(tx, {
        entityType: "vehicle_incoming_item",
        entityId: item.id,
        action: "create",
        newData: item,
        actorId,
      });
      await writeAudit(tx, {
        entityType: "bill_item",
        entityId: billItem.id,
        action: "create",
        newData: billItem,
        actorId,
      });
      await auditLaagaRecalculation(tx, billId, oldBill, result.bill, actorId);

      return {
        item,
        bill_item: billItem,
        bill: result.bill,
        deductions: result.deductions,
        vehicle_incoming_items: await repo.listIncomingItems(tx, billId),
        warnings: result.warnings,
      };
    },
    TX_OPTIONS
  );
}

async function updateIncomingItem(billId, incomingId, payload, actorId) {
  return prisma.$transaction(
    async (tx) => {
      const oldBill = await lockDraft(tx, billId);
      const incoming = await repo.findIncomingItem(tx, billId, incomingId);
      if (!incoming) throw notFound("incoming item not found");

      const oldBillItem = incoming.bill_item_id
        ? await repo.findItem(tx, billId, incoming.bill_item_id)
        : null;
      const purchaser = await validateItemPurchaser(
        tx,
        oldBill,
        payload,
        oldBillItem ?? incoming,
        "cash"
      );
      const product = await stockLedger.validateBillProduct(
        tx,
        payload.product_id === undefined ? incoming.product_id : payload.product_id,
        payload.unit === undefined ? incoming.unit : payload.unit
      );

      const incomingFields = {};
      const billItemFields = {};
      if (payload.product_id !== undefined) {
        incomingFields.product_id = product.product_id;
        billItemFields.product_id = product.product_id;
      }
      if (payload.item_name !== undefined) {
        incomingFields.item_name = payload.item_name.trim();
        billItemFields.item_name = payload.item_name.trim();
      }
      if (payload.product_id !== undefined || payload.unit !== undefined) {
        incomingFields.unit = product.unit ?? incoming.unit;
        billItemFields.unit = product.unit ?? incoming.unit;
      }
      if (payload.quantity !== undefined) {
        incomingFields.quantity = payload.quantity;
        billItemFields.quantity = payload.quantity;
      }
      if (payload.rate !== undefined) {
        incomingFields.rate = payload.rate;
        billItemFields.rate = payload.rate ?? "0";
      }
      if (purchaser) {
        billItemFields.payment_type = purchaser.payment_type;
        billItemFields.purchaser_id = purchaser.purchaser_id;
      }
      if (payload.inayat_sale_method !== undefined) {
        billItemFields.inayat_sale_method = payload.inayat_sale_method;
      }
      if (payload.inayat_sale_value !== undefined) {
        billItemFields.inayat_sale_value = payload.inayat_sale_value;
      }

      let billItemId = incoming.bill_item_id;
      let billItem;
      if (!billItemId) {
        billItem = await repo.insertItem(tx, {
          bill_id: billId,
          product_id: incoming.product_id,
          item_name: incoming.item_name,
          purchaser_id: purchaser?.purchaser_id ?? null,
          payment_type: purchaser?.payment_type ?? "cash",
          quantity: payload.quantity ?? incoming.quantity,
          unit: incoming.unit,
          rate: (payload.rate ?? incoming.rate ?? "0") || "0",
          inayat_sale_method: payload.inayat_sale_method ?? null,
          inayat_sale_value: payload.inayat_sale_value ?? 0,
        });
        incomingFields.bill_item_id = billItem.id;
        billItemId = billItem.id;
      } else if (Object.keys(billItemFields).length > 0) {
        billItem = await repo.updateItem(tx, {
          bill_id: billId,
          item_id: billItemId,
          fields: billItemFields,
        });
      }
      const item = await repo.updateIncomingItem(tx, {
        bill_id: billId,
        item_id: incomingId,
        fields: incomingFields,
      });
      const result = await writeResult(tx, billId, billItem);

      await writeAudit(tx, {
        entityType: "vehicle_incoming_item",
        entityId: incomingId,
        action: "update",
        oldData: incoming,
        newData: item,
        actorId,
      });
      if (billItem) {
        await writeAudit(tx, {
          entityType: "bill_item",
          entityId: billItem.id,
          action: oldBillItem ? "update" : "create",
          oldData: oldBillItem,
          newData: billItem,
          actorId,
        });
      }
      await auditLaagaRecalculation(tx, billId, oldBill, result.bill, actorId);

      return {
        item,
        bill_item: billItem,
        bill: result.bill,
        deductions: result.deductions,
        vehicle_incoming_items: await repo.listIncomingItems(tx, billId),
        warnings: result.warnings,
      };
    },
    TX_OPTIONS
  );
}

async function deleteIncomingItem(billId, incomingId, actorId) {
  return prisma.$transaction(
    async (tx) => {
      const oldBill = await lockDraft(tx, billId);
      const incoming = await repo.findIncomingItem(tx, billId, incomingId);
      if (!incoming) throw notFound("incoming item not found");
      const oldBillItem = incoming.bill_item_id
        ? await repo.findItem(tx, billId, incoming.bill_item_id)
        : null;

      await repo.deleteIncomingItem(tx, billId, incomingId);
      if (incoming.bill_item_id) {
        await repo.deleteItem(tx, billId, incoming.bill_item_id);
      }
      const result = await writeResult(tx, billId, null);

      await writeAudit(tx, {
        entityType: "vehicle_incoming_item",
        entityId: incomingId,
        action: "delete",
        oldData: incoming,
        newData: null,
        actorId,
      });
      if (oldBillItem) {
        await writeAudit(tx, {
          entityType: "bill_item",
          entityId: oldBillItem.id,
          action: "delete",
          oldData: oldBillItem,
          newData: null,
          actorId,
        });
      }
      await auditLaagaRecalculation(tx, billId, oldBill, result.bill, actorId);

      return {
        ...result,
        removed_bill_item_id: incoming.bill_item_id,
        vehicle_incoming_items: await repo.listIncomingItems(tx, billId),
      };
    },
    TX_OPTIONS
  );
}

async function addItem(billId, payload, actorId) {
  return prisma.$transaction(
    async (tx) => {
      const oldBill = await lockDraft(tx, billId);
      const purchaser = await validateItemPurchaser(tx, oldBill, payload);
      const product = await stockLedger.validateBillProduct(
        tx,
        payload.product_id,
        payload.unit
      );

      const item = await repo.insertItem(tx, {
        bill_id: billId,
        product_id: product.product_id,
        item_name: payload.item_name.trim(),
        purchaser_id: purchaser?.purchaser_id ?? null,
        payment_type: purchaser?.payment_type ?? null,
        quantity: payload.quantity,
        unit: product.unit,
        rate: payload.rate,
        inayat_sale_method: payload.inayat_sale_method ?? null,
        inayat_sale_value: payload.inayat_sale_value ?? 0,
      });

      const result = await writeResult(tx, billId, item);

      await writeAudit(tx, {
        entityType: "bill_item",
        entityId: item.id,
        action: "create",
        newData: item,
        actorId,
      });

      await auditLaagaRecalculation(tx, billId, oldBill, result.bill, actorId);
      return result;
    },
    TX_OPTIONS
  );
}

async function updateItem(billId, itemId, payload, actorId) {
  return prisma.$transaction(
    async (tx) => {
      const oldBill = await lockDraft(tx, billId);

      const oldItem = await repo.findItem(tx, billId, itemId);
      if (!oldItem) throw notFound("item not found");
      const purchaser = await validateItemPurchaser(
        tx,
        oldBill,
        payload,
        oldItem
      );

      const product = await stockLedger.validateBillProduct(
        tx,
        payload.product_id === undefined ? oldItem.product_id : payload.product_id,
        payload.unit === undefined ? oldItem.unit : payload.unit
      );
      const fields = {};
      if (payload.product_id !== undefined) fields.product_id = product.product_id;
      if (payload.product_id !== undefined || payload.unit !== undefined) {
        fields.unit = product.unit;
      }
      if (payload.item_name !== undefined) {
        fields.item_name = payload.item_name.trim();
      }
      if (payload.quantity !== undefined) fields.quantity = payload.quantity;
      if (payload.unit !== undefined) fields.unit = textOrNull(payload.unit);
      if (payload.rate !== undefined) fields.rate = payload.rate;
      if (payload.inayat_sale_method !== undefined) {
        fields.inayat_sale_method = payload.inayat_sale_method;
      }
      if (payload.inayat_sale_value !== undefined) {
        fields.inayat_sale_value = payload.inayat_sale_value;
      }
      if (purchaser) {
        fields.payment_type = purchaser.payment_type;
        fields.purchaser_id = purchaser.purchaser_id;
      }

      if (Object.keys(fields).length === 0) {
        throw badRequest("no valid fields to update");
      }

      const item = await repo.updateItem(tx, {
        bill_id: billId,
        item_id: itemId,
        fields,
      });
      if (!item) throw notFound("item not found");

      const result = await writeResult(tx, billId, item);

      await writeAudit(tx, {
        entityType: "bill_item",
        entityId: itemId,
        action: "update",
        oldData: oldItem,
        newData: item,
        actorId,
      });

      await auditLaagaRecalculation(tx, billId, oldBill, result.bill, actorId);
      return result;
    },
    TX_OPTIONS
  );
}

async function purchaserSummary(id) {
  const bill = await repo.findById(prisma, id);
  if (!bill) throw notFound("bill not found");
  return {
    bill_id: bill.id,
    rows: await repo.purchaserSummary(prisma, id),
  };
}

async function deleteItem(billId, itemId, actorId) {
  return prisma.$transaction(
    async (tx) => {
      const oldBill = await lockDraft(tx, billId);

      const oldItem = await repo.findItem(tx, billId, itemId);
      if (!oldItem) throw notFound("item not found");

      await repo.deleteItem(tx, billId, itemId);
      const result = await writeResult(tx, billId, null);

      await writeAudit(tx, {
        entityType: "bill_item",
        entityId: itemId,
        action: "delete",
        oldData: oldItem,
        newData: null,
        actorId,
      });

      await auditLaagaRecalculation(tx, billId, oldBill, result.bill, actorId);
      return result;
    },
    TX_OPTIONS
  );
}

function assertValidPercent(calcMethod, value) {
  if (calcMethod === "percent" && new Decimal(String(value)).gt(100)) {
    throw badRequest("percent value must be between 0 and 100");
  }
}

async function addDeduction(billId, payload, actorId) {
  return prisma.$transaction(
    async (tx) => {
      const bill = await lockDraft(tx, billId);

      const type = await deductionsRepo.findType(tx, payload.deduction_type_id);
      if (!type) throw badRequest("deduction type not found");
      if (!type.is_active) throw badRequest("deduction type is inactive");
      if (type.direction !== bill.direction) {
        throw badRequest("deduction type does not match the bill direction");
      }
      assertValidPercent(payload.calc_method, payload.value);

      const id = await repo.insertDeduction(tx, {
        bill_id: billId,
        deduction_type_id: payload.deduction_type_id,
        calc_method: payload.calc_method,
        value: payload.value,
        note: textOrNull(payload.note),
      });

      const result = await writeResult(tx, billId, null);

      await writeAudit(tx, {
        entityType: "bill_deduction",
        entityId: id,
        action: "create",
        newData: { bill_id: billId, ...payload },
        actorId,
      });

      return result;
    },
    TX_OPTIONS
  );
}

async function updateDeduction(billId, deductionId, payload, actorId) {
  return prisma.$transaction(
    async (tx) => {
      await lockDraft(tx, billId);

      const old = await repo.findDeduction(tx, billId, deductionId);
      if (!old) throw notFound("deduction not found");

      const fields = {};
      if (payload.calc_method !== undefined) {
        fields.calc_method = payload.calc_method;
      }
      if (payload.value !== undefined) fields.value = payload.value;
      if (payload.note !== undefined) fields.note = textOrNull(payload.note);

      if (Object.keys(fields).length === 0) {
        throw badRequest("no valid fields to update");
      }

      const nextMethod = fields.calc_method ?? old.calc_method;
      const nextValue = fields.value ?? old.value;
      assertValidPercent(nextMethod, nextValue);

      await repo.updateDeduction(tx, {
        bill_id: billId,
        deduction_id: deductionId,
        fields,
      });

      const result = await writeResult(tx, billId, null);

      await writeAudit(tx, {
        entityType: "bill_deduction",
        entityId: deductionId,
        action: "update",
        oldData: old,
        newData: { bill_id: billId, ...fields },
        actorId,
      });

      return result;
    },
    TX_OPTIONS
  );
}

async function deleteDeduction(billId, deductionId, actorId) {
  return prisma.$transaction(
    async (tx) => {
      await lockDraft(tx, billId);

      const old = await repo.findDeduction(tx, billId, deductionId);
      if (!old) throw notFound("deduction not found");

      await repo.deleteDeduction(tx, billId, deductionId);
      const result = await writeResult(tx, billId, null);

      await writeAudit(tx, {
        entityType: "bill_deduction",
        entityId: deductionId,
        action: "delete",
        oldData: old,
        newData: { bill_id: billId },
        actorId,
      });

      return result;
    },
    TX_OPTIONS
  );
}

async function recalculate(id, actorId) {
  return prisma.$transaction(
    async (tx) => {
      await lockDraft(tx, id);
      const totals = await recalculateBill(tx, id);
      const bill = await repo.findById(tx, id);

      await writeAudit(tx, {
        entityType: "bill",
        entityId: id,
        action: "recalculate",
        newData: totals,
        actorId,
      });

      return bill;
    },
    TX_OPTIONS
  );
}

async function postingPreview(id, sales = []) {
  const bill = await repo.findById(prisma, id);
  if (!bill) throw notFound("bill not found");
  if (bill.status !== "draft") {
    throw conflict("Posting preview is only available for draft bills");
  }

  const deductions = await repo.listDeductions(prisma, id);
  const accountsByCode = await loadAccountsByCode(prisma);

  const allocation = bill.vehicle_id || sales.length
    ? allocateSales(bill, await repo.listItems(prisma, id), sales)
    : null;
  let lines;
  try {
    lines = buildBillPostingLines({ ...bill, ...allocation }, deductions, accountsByCode);
  } catch (err) {
    throw badRequest(err.message);
  }

  return {
    bill: {
      id: bill.id,
      direction: bill.direction,
      gross_amount: bill.gross_amount,
      total_deductions: bill.total_deductions,
      net_amount: bill.net_amount,
      inayat_sale_enabled: bill.inayat_sale_enabled,
      actual_sales_total: bill.actual_sales_total,
      inayat_sale_total: bill.inayat_sale_total,
      displayed_sales_total: bill.displayed_sales_total,
    },
    lines: lines.map((line) => ({
      account_id: line.account_id,
      account_code: line.account_code,
      account_name: accountsByCode[line.account_code]?.name ?? null,
      trader_id: line.trader_id,
      debit: line.debit,
      credit: line.credit,
      note: line.note,
      entry_component: line.entry_component ?? null,
      is_memo: line.is_memo ?? false,
      memo_amount: line.memo_amount ?? "0.00",
    })),
  };
}

async function validateVehicleBillConfirm(tx, bill, items) {
  if (!bill.vehicle_id) return;
  if (bill.direction !== "payable_to_trader") {
    throw badRequest("Vehicle bills must be payable to the trader");
  }

  for (const item of items) {
    if (item.payment_type === "cash") {
      if (item.purchaser_id != null) {
        throw badRequest("purchaser_id must be null for cash sales (Naqad)");
      }
      continue;
    }
    if (item.payment_type !== "credit" || item.purchaser_id == null) {
      throw badRequest(
        "Each vehicle bill item must be cash (Naqad) or have a purchaser for credit"
      );
    }
    const purchasers = await tx.$queryRawUnsafe(
      `SELECT is_active FROM purchasers WHERE id = $1::bigint`,
      item.purchaser_id
    );
    if (!purchasers[0]?.is_active) {
      throw badRequest("Purchaser not found or inactive");
    }
  }

  const warnings = await repo.listVehicleWarnings(tx, bill.id);
  if (warnings.length > 0) {
    const details = warnings
      .map(
        (warning) =>
          `${warning.product_name}: sold ${warning.sold_nags}, incoming ${warning.incoming_nags}`
      )
      .join("; ");
    throw badRequest(`Sold nags exceed vehicle incoming nags: ${details}`, {
      warnings,
    });
  }
}

async function confirm(id, actorId, sales = []) {
  return prisma.$transaction(
    async (tx) => {
      const locked = await repo.findForUpdate(tx, id);
      if (!locked) throw notFound("bill not found");
      if (locked.status !== "draft") throw conflict("Bill is not a draft");

      await recalculateBill(tx, id);

      const bill = await repo.findById(tx, id);
      const items = await repo.listItems(tx, id);
      const deductions = await repo.listDeductions(tx, id);

      if (items.length === 0) {
        throw badRequest("Add at least one item before confirming");
      }
      if (!new Decimal(bill.gross_amount).gt(0)) {
        throw badRequest("Gross amount must be greater than zero");
      }
      if (new Decimal(bill.net_amount).isNegative()) {
        throw badRequest("Deductions exceed gross amount");
      }
      await validateVehicleBillConfirm(tx, bill, items);
      if (!bill.trader.is_active) {
        throw badRequest("Trader is inactive");
      }
      for (const deduction of deductions) {
        if (!deduction.type_is_active) {
          throw badRequest(
            `Deduction type "${deduction.type_name}" is inactive`
          );
        }
        if (deduction.deduction_direction !== bill.direction) {
          throw badRequest(
            `Deduction type "${deduction.type_name}" does not match the bill direction`
          );
        }
      }

      const allocation = bill.vehicle_id || sales.length ? allocateSales(bill, items, sales) : null;
      if (allocation) await saveSales(tx, bill, allocation);

      const stockReceiving = bill.vehicle_id
        ? await stockLedger.receiveVehicleBillItems(tx, { bill, actorId })
        : null;
      const stockEntries = await stockLedger.applyBillSale(tx, {
        bill,
        items: allocation?.soldItems ?? items,
        actorId,
        receivingId: stockReceiving?.receiving_id ?? null,
      });
      await repo.setConfirmed(tx, id, actorId);
      await repo.setVehicleStatus(tx, bill.vehicle_id, "billed");
      const posting = await postBillConfirmation(tx, id, actorId, allocation?.sale_difference, allocation?.unsold_amount);
      const expenseEntries = await postBillExpenses(tx, bill, deductions, actorId);
      const laagaEntry = await postBillLaaga(tx, bill, actorId);
      const purchaserEntry = await purchaserLedger.postBill(tx, bill, actorId);
      const updated = await repo.findById(tx, id);

      await writeAudit(tx, {
        entityType: "bill",
        entityId: id,
        action: "confirm",
        oldData: { status: "draft" },
        newData: { bill: updated, journal_entry: posting.entry },
        actorId,
      });

      const purchaserResult = bill.vehicle_id
        ? { purchaser_entries: purchaserEntry }
        : { purchaser_entry: purchaserEntry };
      return {
        bill: updated,
        journal_entry: posting.entry,
        due: posting.due,
        expense_entries: [...expenseEntries, ...(laagaEntry ? [laagaEntry] : [])],
        ...purchaserResult,
        ...(stockReceiving ? { stock_receiving: stockReceiving } : {}),
        stock_entries: stockEntries,
      };
    },
    TX_OPTIONS
  );
}

async function voidBill(id, reason, actorId) {
  return prisma.$transaction(
    async (tx) => {
      const bill = await repo.findForUpdate(tx, id);
      if (!bill) throw notFound("bill not found");
      if (bill.status !== "confirmed") {
        throw conflict("Only confirmed bills can be voided");
      }

      const due = await repo.findDueForUpdate(tx, id);
      if (due && new Decimal(due.paid_amount).gt(0)) {
        throw conflict("Reverse payments first");
      }

      const reversal = await reverseBillPosting(tx, id, reason, actorId);
      const expenseReversals = await reverseBillExpenses(tx, bill, reason, actorId);
      const purchaserReversal = await purchaserLedger.reverseBill(tx, bill, reason, actorId);
      const stockReversals = await stockLedger.reverseBillSale(tx, {
        bill,
        actorId,
        reason,
      });
      await repo.setVoided(tx, id, reason);
      await repo.setVehicleStatus(tx, bill.vehicle_id, "void");
      if (due) await repo.voidDue(tx, id);

      const updated = await repo.findById(tx, id);

      await writeAudit(tx, {
        entityType: "bill",
        entityId: id,
        action: "void",
        oldData: bill,
        newData: { bill: updated, journal_entry: reversal, reason },
        actorId,
      });

      const purchaserResult = bill.vehicle_id
        ? { purchaser_reversals: purchaserReversal }
        : { purchaser_reversal: purchaserReversal };
      return {
        bill: updated,
        journal_entry: reversal,
        expense_reversals: expenseReversals,
        ...purchaserResult,
        stock_reversals: stockReversals,
        due: due ? { ...due, status: "void" } : null,
      };
    },
    TX_OPTIONS
  );
}

async function history(id) {
  const bill = await repo.findById(prisma, id);
  if (!bill) throw notFound("bill not found");
  return repo.listHistory(prisma, id);
}

function previewLine(item, result) {
  return {
    item_id: item.id,
    item_name: item.item_name,
    quantity: item.quantity,
    unit: item.unit,
    actual_rate: result.actualRate,
    rate_with_inayat: result.rateWithInayat,
    actual_amount: result.actualAmount,
    inayat_rate: result.inayatRate,
    inayat_amount: result.inayatAmount,
    displayed_amount: result.displayedAmount,
  };
}

async function updateInayat(id, payload, actorId) {
  return prisma.$transaction(
    async (tx) => {
      await lockDraft(tx, id);
      const old = await repo.findById(tx, id);

      await repo.update(tx, id, { inayat_sale_enabled: payload.enabled });

      if (!payload.enabled) {
        await repo.applyInayatToAllItems(tx, id, { method: null, value: 0 });
      } else if (payload.method !== undefined || payload.value !== undefined) {
        await repo.applyInayatToAllItems(tx, id, {
          method: payload.method ?? INAYAT_CONFIG.DEFAULT_METHOD,
          value: payload.value ?? 0,
        });
      }

      await recalculateBill(tx, id);
      const bill = await repo.findById(tx, id);
      const deductions = await repo.listDeductions(tx, id);
      const items = await repo.listItems(tx, id);

      await writeAudit(tx, {
        entityType: "bill",
        entityId: id,
        action: payload.enabled ? "inayat_enable" : "inayat_disable",
        oldData: old,
        newData: bill,
        actorId,
      });

      return { bill, deductions, items };
    },
    TX_OPTIONS
  );
}

async function applyInayatToAll(id, payload, actorId) {
  return prisma.$transaction(
    async (tx) => {
      await lockDraft(tx, id);
      const old = await repo.findById(tx, id);

      await repo.update(tx, id, { inayat_sale_enabled: true });
      await repo.applyInayatToAllItems(tx, id, {
        method: payload.method,
        value: payload.value,
      });
      await recalculateBill(tx, id);

      const bill = await repo.findById(tx, id);
      const deductions = await repo.listDeductions(tx, id);
      const items = await repo.listItems(tx, id);

      await writeAudit(tx, {
        entityType: "bill",
        entityId: id,
        action: "inayat_apply_all",
        oldData: old,
        newData: { bill, method: payload.method, value: payload.value },
        actorId,
      });

      return { bill, deductions, items };
    },
    TX_OPTIONS
  );
}

async function previewInayat(id, { method, value }) {
  const bill = await repo.findById(prisma, id);
  if (!bill) throw notFound("bill not found");
  if (bill.status !== "draft") {
    throw conflict("Inayat preview is only available for draft bills");
  }

  const items = await repo.listItems(prisma, id);
  const preview = items.map((item) => {
    let result;
    try {
      result = computeItem({
        quantity: item.quantity,
        actualRate: item.rate,
        enabled: true,
        method,
        value,
      });
    } catch (err) {
      throw badRequest(err.message);
    }
    return previewLine(item, result);
  });

  return {
    method,
    value,
    items: preview,
    ...computeBillTotals(
      preview.map((line) => ({
        actualAmount: line.actual_amount,
        inayatAmount: line.inayat_amount,
        displayedAmount: line.displayed_amount,
      }))
    ),
  };
}

// Customer-safe print payload. Deliberately omits every Inayat field: the
// printed bill only ever shows the displayed (Rate 1) rate and amount.
async function printBill(id) {
  const data = await get(id);
  if (data.status !== "confirmed") {
    throw conflict("Only confirmed bills can be printed");
  }
  return serializeCustomerBill(data);
}

async function inayatReport({ from, to, traderId, includeCancelled }) {
  const params = [];
  const filters = ["b.inayat_sale_enabled = TRUE"];

  if (!includeCancelled) filters.push("b.status <> 'cancelled'");
  if (from) {
    params.push(from);
    filters.push(`b.bill_date >= $${params.length}::date`);
  }
  if (to) {
    params.push(to);
    filters.push(`b.bill_date <= $${params.length}::date`);
  }
  if (traderId) {
    params.push(traderId);
    filters.push(`b.trader_id = $${params.length}::bigint`);
  }

  const where = filters.length ? `WHERE ${filters.join(" AND ")}` : "";

  const summaryRows = await prisma.$queryRawUnsafe(
    `SELECT COALESCE(SUM(b.actual_sales_total),0)::text AS actual_total,
            COALESCE(SUM(b.inayat_sale_total),0)::text AS inayat_total,
            COALESCE(SUM(b.displayed_sales_total),0)::text AS displayed_total,
            COUNT(*)::int AS bill_count
       FROM bills b ${where}`,
    ...params
  );
  const traderRows = await prisma.$queryRawUnsafe(
    `SELECT b.trader_id::text AS trader_id,
            t.trader_code,
            t.name AS trader_name,
            t.marka AS trader_marka,
            COALESCE(SUM(b.actual_sales_total),0)::text AS actual_total,
            COALESCE(SUM(b.inayat_sale_total),0)::text AS inayat_total,
            COALESCE(SUM(b.displayed_sales_total),0)::text AS displayed_total,
            COUNT(*)::int AS bill_count
       FROM bills b
       JOIN traders t ON t.id = b.trader_id
       ${where}
       GROUP BY b.trader_id, t.trader_code, t.name, t.marka
       ORDER BY t.name ASC`,
    ...params
  );
  const dateRows = await prisma.$queryRawUnsafe(
    `SELECT b.bill_date::text AS bill_date,
            COALESCE(SUM(b.actual_sales_total),0)::text AS actual_total,
            COALESCE(SUM(b.inayat_sale_total),0)::text AS inayat_total,
            COALESCE(SUM(b.displayed_sales_total),0)::text AS displayed_total,
            COUNT(*)::int AS bill_count
       FROM bills b ${where}
       GROUP BY b.bill_date
       ORDER BY b.bill_date DESC`,
    ...params
  );
  const billRows = await prisma.$queryRawUnsafe(
    `SELECT b.id::text AS bill_id,
            b.bill_no,
            b.bill_date::text AS bill_date,
            b.trader_id::text AS trader_id,
            t.name AS trader_name,
            t.marka AS trader_marka,
            b.status,
            b.actual_sales_total::text AS actual_total,
            b.inayat_sale_total::text AS inayat_total,
            b.displayed_sales_total::text AS displayed_total
       FROM bills b
       JOIN traders t ON t.id = b.trader_id
       ${where}
       ORDER BY b.bill_date DESC, b.id DESC`,
    ...params
  );
  return {
    summary: summaryRows[0],
    traders: traderRows,
    dates: dateRows,
    bills: billRows,
  };
}

module.exports = {
  list,
  get,
  purchaserSummary,
  create,
  update,
  cancel,
  addIncomingItem,
  updateIncomingItem,
  deleteIncomingItem,
  addItem,
  updateItem,
  deleteItem,
  addDeduction,
  updateDeduction,
  deleteDeduction,
  recalculate,
  postingPreview,
  confirm,
  voidBill,
  history,
  updateInayat,
  applyInayatToAll,
  previewInayat,
  printBill,
  inayatReport,
};
