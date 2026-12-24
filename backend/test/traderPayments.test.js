const test = require("node:test");
const assert = require("node:assert/strict");
const { allocateTraderPayment } = require("../src/services/payments.service");
const { traderPaymentSchema } = require("../src/schemas/payments");

const receive = "receivable_from_trader";
const pay = "payable_to_trader";
const rows = [
  { bill_id: "1", bill_date: "2025-02-01", direction: receive, outstanding_amount: "10.05" },
  { bill_id: "2", bill_date: "2025-02-02", direction: pay, outstanding_amount: "30.00" },
  { bill_id: "3", bill_date: "2025-02-03", direction: receive, outstanding_amount: "4.20" },
  { bill_id: "4", bill_date: "2025-02-04", direction: receive, outstanding_amount: "50.00" },
];
const payload = { direction: receive, payment_date: "2025-02-03", amount: "12.06" };

test("one recovery uses oldest eligible dues, exact cents and a partial final bill", () => {
  const parts = allocateTraderPayment(rows, payload);
  assert.deepEqual(parts.map(p => [p.bill_id, p.amount]), [["1", "10.05"], ["3", "2.01"]]);
  assert.equal(allocateTraderPayment(rows, { ...payload, amount: "10.05" }).length, 1);
  assert.equal(allocateTraderPayment(rows, { ...payload, amount: "14.25" })[1].amount, "4.20");
});

test("do not net opposite directions or include bills after the payment date", () => {
  assert.throws(() => allocateTraderPayment(rows, { ...payload, amount: "14.26" }), /exceeds/);
  assert.throws(() => allocateTraderPayment([], payload), /exceeds/);
  const payout = allocateTraderPayment(rows, { ...payload, direction: pay });
  assert.deepEqual(payout.map(p => p.bill_id), ["2"]);
});

test("batch API requires a valid split equal to the full payment", () => {
  const input = { ...payload, idempotency_key: "payment-123", allocations:
    allocateTraderPayment(rows, payload).map(({ bill_id, amount, outstanding_amount }) =>
      ({ bill_id, amount, outstanding_amount })) };
  assert.ok(traderPaymentSchema.safeParse(input).success);
  for (const amount of ["0", "-1", "bad", "12.061", "12.07"]) {
    assert.equal(traderPaymentSchema.safeParse({ ...input, amount }).success, false);
  }
  assert.equal(traderPaymentSchema.safeParse({ ...input, allocations: [] }).success, false);
});
