const test = require("node:test");
const assert = require("node:assert/strict");
const { calculateBillCollections } = require("../src/services/purchaserBillCollections");

function entry({
  id,
  date,
  billId = null,
  entryType,
  sourceType,
  debit = "0.00",
  credit = "0.00",
}) {
  return {
    id: String(id),
    entry_date: date,
    bill_id: billId,
    entry_type: entryType,
    source_type: sourceType,
    debit,
    credit,
  };
}

test("allocates purchaser receipts to the oldest outstanding bill first", () => {
  const collections = calculateBillCollections([
    entry({
      id: 1,
      date: "2026-01-01",
      billId: "bill-1",
      entryType: "sale",
      sourceType: "bill",
      debit: "3000.00",
    }),
    entry({
      id: 2,
      date: "2026-01-02",
      billId: "bill-2",
      entryType: "sale",
      sourceType: "bill",
      debit: "7000.00",
    }),
    entry({
      id: 3,
      date: "2026-01-03",
      entryType: "partial_payment",
      sourceType: "receipt",
      credit: "5000.00",
    }),
  ]);

  assert.deepEqual(collections.get("bill-1"), {
    billed_amount: "3000.00",
    paid_amount: "3000.00",
    outstanding_amount: "0.00",
  });
  assert.deepEqual(collections.get("bill-2"), {
    billed_amount: "7000.00",
    paid_amount: "2000.00",
    outstanding_amount: "5000.00",
  });
});

test("applies an advance receipt to a later bill", () => {
  const collections = calculateBillCollections([
    entry({
      id: 1,
      date: "2026-01-01",
      entryType: "partial_payment",
      sourceType: "receipt",
      credit: "2000.00",
    }),
    entry({
      id: 2,
      date: "2026-01-02",
      billId: "bill-1",
      entryType: "sale",
      sourceType: "bill",
      debit: "7000.00",
    }),
  ]);

  assert.deepEqual(collections.get("bill-1"), {
    billed_amount: "7000.00",
    paid_amount: "2000.00",
    outstanding_amount: "5000.00",
  });
});

test("bill-linked returns reduce outstanding without counting as receipts", () => {
  const collections = calculateBillCollections([
    entry({
      id: 1,
      date: "2026-01-01",
      billId: "bill-1",
      entryType: "sale",
      sourceType: "bill",
      debit: "7000.00",
    }),
    entry({
      id: 2,
      date: "2026-01-02",
      entryType: "partial_payment",
      sourceType: "receipt",
      credit: "2000.00",
    }),
    entry({
      id: 3,
      date: "2026-01-03",
      billId: "bill-1",
      entryType: "return_refund",
      sourceType: "return_refund",
      credit: "1000.00",
    }),
  ]);

  assert.deepEqual(collections.get("bill-1"), {
    billed_amount: "7000.00",
    paid_amount: "2000.00",
    outstanding_amount: "4000.00",
  });
});

test("vehicle bill collections are allocated from purchaser receipts, not bill payments", () => {
  const collections = calculateBillCollections([
    entry({
      id: 1,
      date: "2026-01-01",
      billId: "vehicle-bill",
      entryType: "sale",
      sourceType: "bill",
      debit: "800.00",
    }),
    entry({
      id: 2,
      date: "2026-01-02",
      billId: "vehicle-bill",
      entryType: "partial_payment",
      sourceType: "bill_payment",
      credit: "300.00",
    }),
    entry({
      id: 3,
      date: "2026-01-03",
      entryType: "partial_payment",
      sourceType: "receipt",
      credit: "200.00",
    }),
  ]);

  assert.deepEqual(collections.get("vehicle-bill"), {
    billed_amount: "800.00",
    paid_amount: "200.00",
    outstanding_amount: "600.00",
  });
});
