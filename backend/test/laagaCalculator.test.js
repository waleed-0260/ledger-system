const test = require("node:test");
const assert = require("node:assert/strict");
const { calculateLaaga } = require("../src/services/laagaCalculator");
const { parse } = require("../src/lib/validate");
const { createBillSchema, updateBillSchema } = require("../src/schemas/bills");

test("calculates enabled Laaga from the selected unit quantity and rate", () => {
  assert.equal(calculateLaaga({ enabled: true, totalQuantity: "25", rate: "10" }), "250.00");
  assert.equal(calculateLaaga({ enabled: true, totalQuantity: "25", rate: "30" }), "750.00");
});

test("disabled Laaga is always zero", () => {
  assert.equal(calculateLaaga({ enabled: false, totalQuantity: "25", rate: "30" }), "0.00");
});

test("rounds calculated amounts to two decimal places", () => {
  assert.equal(calculateLaaga({ enabled: true, totalQuantity: "2.5", rate: "1.25" }), "3.13");
});

test("bill input schemas ignore client-sent Laaga amounts", () => {
  const create = parse(createBillSchema, {
    trader_id: "1",
    laaga_enabled: true,
    laaga_rate: "30",
    laaga_unit: "gram",
    laaga_amount: "999999",
  });
  const update = parse(updateBillSchema, { laaga_amount: "999999" });

  assert.equal(create.laaga_enabled, true);
  assert.equal(create.laaga_rate, "30");
  assert.equal(create.laaga_unit, "gram");
  assert.equal(Object.hasOwn(create, "laaga_amount"), false);
  assert.equal(Object.hasOwn(update, "laaga_amount"), false);
  assert.throws(() => parse(updateBillSchema, { laaga_unit: "liter" }));
});
