const Decimal = require("decimal.js");
const { prisma } = require("../db");
const repo = require("../repositories/payments.repo");
const billsRepo = require("../repositories/bills.repo");
const { writeAudit } = require("../lib/audit");
const { businessToday } = require("../lib/businessDate");
const { badRequest, notFound, conflict } = require("../lib/errors");
const {
  postPayment,
  reversePayment,
  loadEntryWithLines,
} = require("../accounting/engine");
const purchaserLedger = require("./purchaserLedger.service");

const TX_OPTIONS = { maxWait: 10000, timeout: 30000 };

function textOrNull(value) {
  if (value == null) return null;
  const trimmed = String(value).trim();
  return trimmed === "" ? null : trimmed;
}

async function replay(existing, billId, amount) {
  if (existing.bill_id !== String(billId)) {
    throw conflict("idempotency key already used for another bill");
  }
  if (!new Decimal(String(existing.amount)).eq(new Decimal(String(amount)))) {
    throw conflict("idempotency key already used with a different amount");
  }

  const due = await billsRepo.findDue(prisma, existing.bill_id);
  let journalEntry = null;
  const entryId = await repo.findPostEntryId(prisma, existing.id);
  if (entryId) journalEntry = await loadEntryWithLines(prisma, entryId);

  return {
    payment: existing,
    due,
    journal_entry: journalEntry,
    idempotent_replay: true,
  };
}

async function record(billId, payload, actorId) {
  const existing = await repo.findByIdempotencyKey(
    prisma,
    payload.idempotency_key
  );
  if (existing) return replay(existing, billId, payload.amount);

  try {
    return await prisma.$transaction(async (tx) => {
      // Lock order is bill -> dues -> payment. Never reverse it.
      const bill = await billsRepo.findForUpdate(tx, billId);
      if (!bill) throw notFound("bill not found");
      if (bill.status !== "confirmed") {
        throw conflict("Only confirmed bills can accept payments");
      }

      const today = businessToday();
      if (payload.payment_date > today) {
        throw badRequest("payment date cannot be in the future");
      }
      if (payload.payment_date < bill.bill_date) {
        throw badRequest("payment date cannot be before the bill date");
      }

      const due = await billsRepo.findDueForUpdate(tx, billId);
      if (!due) throw conflict("This bill has no outstanding due");
      if (due.status === "void") throw conflict("Bill is void");
      if (due.status === "settled") throw conflict("Bill is already settled");

      const amount = new Decimal(String(payload.amount));
      const outstanding = new Decimal(String(due.outstanding_amount));
      if (!amount.gt(0)) throw badRequest("amount must be greater than zero");
      if (amount.gt(outstanding)) {
        throw conflict("Payment exceeds the outstanding amount");
      }
      const amountText = amount.toFixed(2);

      const paymentId = await repo.insert(tx, {
        idempotency_key: payload.idempotency_key,
        bill_id: billId,
        trader_id: due.trader_id,
        direction: due.direction,
        payment_date: payload.payment_date,
        amount: amountText,
        method: "cash",
        reference: textOrNull(payload.reference),
        note: textOrNull(payload.note),
        created_by: actorId,
      });

      // Lock the new row before touching dues/posting (keeps the order).
      await repo.findForUpdate(tx, paymentId);

      const updatedDue = await repo.addToDues(tx, billId, amountText);
      const posting = await postPayment(tx, paymentId, actorId);
      const payment = await repo.findById(tx, paymentId);
      const purchaserEntry = bill.vehicle_id
        ? null
        : await purchaserLedger.postBillPayment(tx, { bill, payment }, actorId);

      return {
        payment,
        due: updatedDue,
        journal_entry: posting.entry,
        purchaser_entry: purchaserEntry,
        idempotent_replay: false,
      };
    }, TX_OPTIONS);
  } catch (err) {
    // A concurrent retry with the same key lost the insert race. Return the
    // winner's payment instead of a 500, provided the figures agree.
    if (err && err.code === "P2002") {
      const raced = await repo.findByIdempotencyKey(
        prisma,
        payload.idempotency_key
      );
      if (raced) return replay(raced, billId, payload.amount);
    }
    throw err;
  }
}

async function listForBill(billId) {
  const bill = await billsRepo.findById(prisma, billId);
  if (!bill) throw notFound("bill not found");
  return repo.listByBill(prisma, billId);
}

async function get(paymentId) {
  const payment = await repo.findById(prisma, paymentId);
  if (!payment) throw notFound("payment not found");

  let journalEntry = null;
  const entryId = await repo.findPostEntryId(prisma, paymentId);
  if (entryId) journalEntry = await loadEntryWithLines(prisma, entryId);

  return { ...payment, journal_entry: journalEntry };
}

async function reverse(paymentId, reason, actorId) {
  return prisma.$transaction(async (tx) => {
    const peek = await repo.findById(tx, paymentId);
    if (!peek) throw notFound("payment not found");

    // Lock bill -> dues -> payment.
    const bill = await billsRepo.findForUpdate(tx, peek.bill_id);
    if (!bill) throw notFound("bill not found");

    const due = await billsRepo.findDueForUpdate(tx, peek.bill_id);
    if (!due) throw conflict("payment has no due to reopen");

    const payment = await repo.findForUpdate(tx, paymentId);
    if (!payment) throw notFound("payment not found");
    if (payment.status === "reversed") {
      throw conflict("Payment is already reversed");
    }

    const entry = await reversePayment(tx, paymentId, reason, actorId);
    await repo.setReversed(tx, paymentId, reason);
    const updatedDue = await repo.subtractFromDues(
      tx,
      payment.bill_id,
      payment.amount
    );
    const updatedPayment = await repo.findById(tx, paymentId);
    const purchaserReversal = bill.vehicle_id
      ? null
      : await purchaserLedger.reverseBillPayment(
          tx,
          { bill, payment: updatedPayment, reason },
          actorId
        );

    return {
      payment: updatedPayment,
      due: updatedDue,
      journal_entry: entry,
      purchaser_reversal: purchaserReversal,
    };
  }, TX_OPTIONS);
}

async function setDueDate(billId, dueDate, actorId) {
  return prisma.$transaction(async (tx) => {
    const bill = await billsRepo.findForUpdate(tx, billId);
    if (!bill) throw notFound("bill not found");
    if (bill.status !== "confirmed") {
      throw conflict("Due dates apply only to confirmed bills");
    }

    const due = await billsRepo.findDueForUpdate(tx, billId);
    if (!due) throw conflict("This bill has no due");

    await repo.updateDueDate(tx, billId, dueDate ?? null);
    const updated = await billsRepo.findDue(tx, billId);

    await writeAudit(tx, {
      entityType: "bill_due",
      entityId: due.bill_id,
      action: "update_due_date",
      oldData: { due_date: due.due_date ?? null },
      newData: { due_date: dueDate ?? null },
      actorId,
    });

    return updated;
  }, TX_OPTIONS);
}

module.exports = { record, listForBill, get, reverse, setDueDate };
