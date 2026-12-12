const test = require("node:test");
const assert = require("node:assert/strict");
const {
  computeItem,
  computeBillTotals,
  commissionBase,
} = require("../src/services/inayatCalculator");

test("per-unit doc example and display totals", () => {
  const result = computeItem({
    quantity: "100",
    actualRate: "1000",
    enabled: true,
    method: "per_unit",
    value: "100",
  });
  assert.equal(result.actualAmount, "100000.00");
  assert.equal(result.inayatAmount, "10000.00");
  assert.equal(result.rateWithInayat, "1100.0000");
  assert.equal(result.displayedAmount, "110000.00");
});

test("percent and fixed total methods", () => {
  const percent = computeItem({
    quantity: "100",
    actualRate: "1000",
    enabled: true,
    method: "percent",
    value: "10",
  });
  assert.equal(percent.inayatAmount, "10000.00");

  const fixed = computeItem({
    quantity: "100",
    actualRate: "1000",
    enabled: true,
    method: "fixed_total",
    value: "10000",
  });
  assert.equal(fixed.inayatRate, "100.0000");
  assert.equal(fixed.inayatAmount, "10000.00");
});

test("disabled, fractional quantity, and multiple-item totals", () => {
  const disabled = computeItem({
    quantity: "2.5",
    actualRate: "10",
    enabled: false,
  });
  assert.equal(disabled.inayatAmount, "0.00");
  assert.equal(disabled.rateWithInayat, "10.0000");

  const itemA = computeItem({
    quantity: "10",
    actualRate: "10",
    enabled: true,
    method: "per_unit",
    value: "1",
  });
  const itemB = computeItem({
    quantity: "2",
    actualRate: "5",
    enabled: true,
    method: "per_unit",
    value: "1",
  });
  assert.deepEqual(computeBillTotals([itemA, itemB]), {
    actual_sales_total: "110.00",
    inayat_sale_total: "12.00",
    displayed_sales_total: "122.00",
  });
  assert.equal(commissionBase("110.00", "122.00"), "122.00");
  assert.equal(commissionBase("110.00", "122.00", "actual"), "110.00");
});

test("rejects invalid values", () => {
  assert.throws(
    () =>
      computeItem({
        quantity: "0",
        actualRate: "10",
        enabled: true,
        method: "per_unit",
        value: "1",
      }),
    /greater than zero/
  );
  assert.throws(
    () =>
      computeItem({
        quantity: "1",
        actualRate: "10",
        enabled: true,
        method: "percent",
        value: "-1",
      }),
    /non-negative/
  );
});
