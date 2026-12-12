const Decimal = require("decimal.js");
const { prisma } = require("../db");
const repo = require("../repositories/bills.repo");
const paymentsRepo = require("../repositories/payments.repo");
const deductionsRepo = require("../repositories/deductions.repo");
const { writeAudit } = require("../lib/audit");
const { businessToday } = require("../lib/businessDate");
const { badRequest, notFound, conflict } = require("../lib/errors");
const { recalculateBill } = require("./recalculate");
const { buildBillPostingLines } = require("../accounting/postingRules");
const {
  postBillConfirmation,
  reverseBillPosting,
  loadEntryWithLines,
  loadAccountsByCode,
} = require("../accounting/engine");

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
    },
    deductions,
    item,
  };
}

async function list({ status, trader_id, page, limit }) {
  const result = await repo.list(prisma, { status, trader_id, page, limit });
  return { ...result, page, limit };
}

async function get(id) {
  const bill = await repo.findById(prisma, id);
  if (!bill) throw notFound("bill not found");

  const items = await repo.listItems(prisma, id);
  const deductions = await repo.listDeductions(prisma, id);
  const due = await repo.findDue(prisma, id);
  const payments = await paymentsRepo.listByBill(prisma, id);

  let journalEntry = null;
  const postEntryId = await repo.findPostEntryId(prisma, id);
  if (postEntryId) {
    journalEntry = await loadEntryWithLines(prisma, postEntryId);
  }

  return {
    ...bill,
    items,
    deductions,
    journal_entry: journalEntry,
    due,
    payments,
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

      const id = await repo.insert(tx, {
        trader_id: payload.trader_id,
        direction: payload.direction,
        bill_date: payload.bill_date ?? businessToday(),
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
      const locked = await lockDraft(tx, id);

      const fields = {};
      if (payload.bill_date !== undefined) fields.bill_date = payload.bill_date;
      if (payload.notes !== undefined) fields.notes = textOrNull(payload.notes);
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

      const result = await writeResult(tx, billId, item);

      await writeAudit(tx, {
        entityType: "bill_item",
        entityId: item.id,
        action: "create",
        newData: item,
        actorId,
      });

      return result;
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

      const result = await writeResult(tx, billId, item);

      await writeAudit(tx, {
        entityType: "bill_item",
        entityId: itemId,
        action: "update",
        oldData: oldItem,
        newData: item,
        actorId,
      });

      return result;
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
      const result = await writeResult(tx, billId, null);

      await writeAudit(tx, {
        entityType: "bill_item",
        entityId: itemId,
        action: "delete",
        oldData: oldItem,
        newData: null,
        actorId,
      });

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

async function postingPreview(id) {
  const bill = await repo.findById(prisma, id);
  if (!bill) throw notFound("bill not found");
  if (bill.status !== "draft") {
    throw conflict("Posting preview is only available for draft bills");
  }

  const deductions = await repo.listDeductions(prisma, id);
  const accountsByCode = await loadAccountsByCode(prisma);

  let lines;
  try {
    lines = buildBillPostingLines(bill, deductions, accountsByCode);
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
    },
    lines: lines.map((line) => ({
      account_id: line.account_id,
      account_code: line.account_code,
      account_name: accountsByCode[line.account_code]?.name ?? null,
      trader_id: line.trader_id,
      debit: line.debit,
      credit: line.credit,
      note: line.note,
    })),
  };
}

async function confirm(id, actorId) {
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

      await repo.setConfirmed(tx, id, actorId);
      const posting = await postBillConfirmation(tx, id, actorId);
      const updated = await repo.findById(tx, id);

      await writeAudit(tx, {
        entityType: "bill",
        entityId: id,
        action: "confirm",
        oldData: { status: "draft" },
        newData: { bill: updated, journal_entry: posting.entry },
        actorId,
      });

      return {
        bill: updated,
        journal_entry: posting.entry,
        due: posting.due,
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
      await repo.setVoided(tx, id, reason);
      if (due) await repo.voidDue(tx, id);

      const updated = await repo.findById(tx, id);

      await writeAudit(tx, {
        entityType: "bill",
        entityId: id,
        action: "void",
        oldData: { status: "confirmed" },
        newData: { bill: updated, journal_entry: reversal, reason },
        actorId,
      });

      return {
        bill: updated,
        journal_entry: reversal,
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

module.exports = {
  list,
  get,
  create,
  update,
  cancel,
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
};
