const { prisma } = require("../db");
const repo = require("../repositories/bills.repo");
const { writeAudit } = require("../lib/audit");
const { badRequest, notFound, conflict } = require("../lib/errors");

const TX_OPTIONS = { maxWait: 5000, timeout: 15000 };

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

async function list({ status, trader_id, page, limit }) {
  const result = await repo.list(prisma, { status, trader_id, page, limit });
  return { ...result, page, limit };
}

async function get(id) {
  const bill = await repo.findById(prisma, id);
  if (!bill) throw notFound("bill not found");
  const items = await repo.listItems(prisma, id);
  return { ...bill, items };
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

      const id = await repo.insert(tx, {
        trader_id: payload.trader_id,
        bill_date: payload.bill_date ?? null,
        notes: textOrNull(payload.notes),
        created_by: actorId,
      });

      const bill = await repo.findById(tx, id);

      await writeAudit(tx, {
        entityType: "bill",
        entityId: id,
        action: "create",
        newData: bill,
        actorId,
      });

      return bill;
    },
    TX_OPTIONS
  );
}

async function update(id, payload, actorId) {
  return prisma.$transaction(
    async (tx) => {
      await lockDraft(tx, id);

      const fields = {};
      if (payload.bill_date !== undefined) fields.bill_date = payload.bill_date;
      if (payload.notes !== undefined) fields.notes = textOrNull(payload.notes);

      if (Object.keys(fields).length === 0) {
        throw badRequest("no valid fields to update");
      }

      const old = await repo.findById(tx, id);
      await repo.update(tx, id, fields);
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

async function addItem(billId, payload, actorId) {
  return prisma.$transaction(
    async (tx) => {
      await lockDraft(tx, billId);

      const item = await repo.insertItem(tx, {
        bill_id: billId,
        item_name: payload.item_name.trim(),
        quantity: payload.quantity,
        unit: textOrNull(payload.unit),
        rate: payload.rate,
      });

      const gross = await repo.recomputeGross(tx, billId);

      await writeAudit(tx, {
        entityType: "bill_item",
        entityId: item.id,
        action: "create",
        newData: item,
        actorId,
      });

      return {
        item,
        bill: { id: gross.id, gross_amount: gross.gross_amount },
      };
    },
    TX_OPTIONS
  );
}

async function updateItem(billId, itemId, payload, actorId) {
  return prisma.$transaction(
    async (tx) => {
      await lockDraft(tx, billId);

      const oldItem = await repo.findItem(tx, billId, itemId);
      if (!oldItem) throw notFound("item not found");

      const fields = {};
      if (payload.item_name !== undefined) {
        fields.item_name = payload.item_name.trim();
      }
      if (payload.quantity !== undefined) fields.quantity = payload.quantity;
      if (payload.unit !== undefined) fields.unit = textOrNull(payload.unit);
      if (payload.rate !== undefined) fields.rate = payload.rate;

      if (Object.keys(fields).length === 0) {
        throw badRequest("no valid fields to update");
      }

      const item = await repo.updateItem(tx, {
        bill_id: billId,
        item_id: itemId,
        fields,
      });
      if (!item) throw notFound("item not found");

      const gross = await repo.recomputeGross(tx, billId);

      await writeAudit(tx, {
        entityType: "bill_item",
        entityId: itemId,
        action: "update",
        oldData: oldItem,
        newData: item,
        actorId,
      });

      return {
        item,
        bill: { id: gross.id, gross_amount: gross.gross_amount },
      };
    },
    TX_OPTIONS
  );
}

async function deleteItem(billId, itemId, actorId) {
  return prisma.$transaction(
    async (tx) => {
      await lockDraft(tx, billId);

      const oldItem = await repo.findItem(tx, billId, itemId);
      if (!oldItem) throw notFound("item not found");

      await repo.deleteItem(tx, billId, itemId);
      const gross = await repo.recomputeGross(tx, billId);

      await writeAudit(tx, {
        entityType: "bill_item",
        entityId: itemId,
        action: "delete",
        oldData: oldItem,
        newData: null,
        actorId,
      });

      return {
        item: null,
        bill: { id: gross.id, gross_amount: gross.gross_amount },
      };
    },
    TX_OPTIONS
  );
}

async function recalculate(id, actorId) {
  return prisma.$transaction(
    async (tx) => {
      await lockDraft(tx, id);
      const gross = await repo.recomputeGross(tx, id);
      const bill = await repo.findById(tx, id);

      await writeAudit(tx, {
        entityType: "bill",
        entityId: id,
        action: "recalculate",
        newData: { gross_amount: gross.gross_amount },
        actorId,
      });

      return bill;
    },
    TX_OPTIONS
  );
}

module.exports = {
  list,
  get,
  create,
  update,
  cancel,
  addItem,
  updateItem,
  deleteItem,
  recalculate,
};
