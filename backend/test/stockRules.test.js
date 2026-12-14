const test = require("node:test");
const assert = require("node:assert/strict");
const {
  allocateFromBatches,
  hasPositiveQuantity,
  stockMovement,
} = require("../src/services/stockRules");
const { productSchema } = require("../src/schemas/stock");

test("stock sales allocate oldest batches first and preserve exact remainder", () => {
  const result = allocateFromBatches("7.125", [
    { id: "1", qty_remaining: "3.500" },
    { id: "2", qty_remaining: "2.125" },
  ]);

  assert.deepEqual(result, {
    allocations: [
      { batch: { id: "1", qty_remaining: "3.500" }, quantity: "3.500" },
      { batch: { id: "2", qty_remaining: "2.125" }, quantity: "2.125" },
    ],
    remainder: "1.500",
  });
});

test("exact batch allocation produces no remainder", () => {
  const result = allocateFromBatches("2.000", [
    { id: "1", qty_remaining: "5.000" },
  ]);
  assert.equal(result.allocations[0].quantity, "2.000");
  assert.equal(result.remainder, "0.000");
  assert.equal(hasPositiveQuantity(result.remainder), false);
  assert.equal(hasPositiveQuantity("0.001"), true);
});

test("product setup accepts non-negative current stock to three decimals", () => {
  const product = {
    name_en: "Apples",
    default_unit_id: "1",
    current_stock: "12.345",
  };
  assert.equal(productSchema.safeParse(product).success, true);
  assert.equal(
    productSchema.safeParse({ ...product, current_stock: "-1" }).success,
    false
  );
  assert.equal(
    productSchema.safeParse({ ...product, current_stock: "1.2345" }).success,
    false
  );
});

test("stock movement signs handle supplier and buyer returns", () => {
  assert.equal(
    stockMovement({
      entry_type: "return_to_supplier",
      stock_in: "0",
      stock_out: "0",
      returned: "1.250",
    }).toFixed(3),
    "-1.250"
  );
  assert.equal(
    stockMovement({
      entry_type: "buyer_return",
      stock_in: "0",
      stock_out: "0",
      returned: "1.250",
    }).toFixed(3),
    "1.250"
  );
  assert.equal(
    stockMovement({
      entry_type: "sale",
      stock_in: "0",
      stock_out: "2.125",
      returned: "0",
    }).toFixed(3),
    "-2.125"
  );
});
