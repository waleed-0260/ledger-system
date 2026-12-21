const test = require("node:test");
const assert = require("node:assert/strict");
const {
  createPurchaserSchema,
  updatePurchaserSchema,
  receiptSchema,
} = require("../src/schemas/purchasers");

test("create purchaser schema accepts opening balance and defaults", () => {
  const parsed = createPurchaserSchema.parse({
    name: "  Ali   Buyer  ",
    phone: " +92 300-1234567 ",
    opening_balance: "1500.50",
    opening_credit: "250.00",
  });
  assert.equal(parsed.name, "Ali   Buyer");
  assert.equal(parsed.opening_credit, "250.00");
  assert.equal(parsed.default_payment_type, "credit");
  assert.equal(parsed.confirm_duplicate, false);
});

test("create purchaser schema rejects negative opening balance format by schema type? no, service enforces", () => {
  const parsed = createPurchaserSchema.parse({ name: "A", opening_balance: "-1" });
  assert.equal(parsed.opening_balance, "-1");
});

test("update purchaser schema rejects empty payload", () => {
  assert.equal(updatePurchaserSchema.safeParse({}).success, false);
  assert.equal(updatePurchaserSchema.safeParse({ notes: "ok" }).success, true);
  assert.equal(updatePurchaserSchema.safeParse({ debit: "125.00" }).success, true);
  assert.equal(updatePurchaserSchema.safeParse({ credit: "75.00" }).success, true);
});

test("receipt schema accepts a slip number", () => {
  const parsed = receiptSchema.parse({
    receipt_date: "2026-01-02",
    amount: "250.00",
    slip_no: "  SLIP-250  ",
  });
  assert.equal(parsed.slip_no, "SLIP-250");
  assert.equal(receiptSchema.safeParse({ receipt_date: "2026-01-02", amount: "1", slip_no: null }).success, true);
});
