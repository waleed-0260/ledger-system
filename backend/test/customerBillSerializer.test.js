const test = require("node:test");
const assert = require("node:assert/strict");
const {
  serializeCustomerBill,
} = require("../src/services/customerBillSerializer");

test("customer print DTO leaks no Inayat or actual-rate fields", () => {
  const payload = serializeCustomerBill({
    bill_no: "BILL-25",
    bill_date: "2026-12-13",
    direction: "payable_to_trader",
    status: "confirmed",
    trader: {
      trader_code: "TR-1",
      name: "Test Trader",
      marka: "Test Market",
      phone: null,
    },
    items: [
      {
        item_name: "Oranges",
        quantity: "10",
        unit: "kg",
        actual_sales_rate: "10.0000",
        rate_with_inayat: "11.0000",
        actual_sales_amount: "100.00",
        displayed_sales_amount: "110.00",
      },
    ],
    actual_sales_total: "100.00",
    displayed_sales_total: "110.00",
    laaga_enabled: true,
    laaga_rate: "10.00",
    laaga_amount: "250.00",
    total_deductions: "1.10",
    net_amount: "108.90",
    deductions: [
      { type_name: "Commission", amount: "1.10", note: null },
    ],
  });

  const json = JSON.stringify(payload).toLowerCase();
  assert.equal(json.includes("inayat"), false);
  assert.equal(json.includes("انایت"), false);
  assert.equal(json.includes("actual_sales"), false);
  assert.equal(json.includes("rate_with_inayat"), false);
  assert.equal(json.includes("laaga"), false);
  assert.equal(json.includes("250.00"), false);
  assert.equal(json.includes("10.0000"), false);
  assert.equal(payload.items[0].rate, "11.0000");
  assert.equal(payload.items[0].amount, "110.00");
  assert.equal(payload.sales_total, "110.00");
  assert.equal(payload.trader.name, "Test Trader");
  assert.equal(payload.trader.marka, "Test Market");
});
