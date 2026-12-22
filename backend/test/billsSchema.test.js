const test = require("node:test");
const assert = require("node:assert/strict");
const {
  createBillSchema,
  createItemSchema,
  listBillsQuerySchema,
  updateItemSchema,
} = require("../src/schemas/bills");

test("vehicle bill payload accepts arrival and incoming item details", () => {
  const parsed = createBillSchema.parse({
    trader_id: "1",
    vehicle: {
      vehicle_number: "ABC-123",
      marka: "Toyota",
      arrival_date: "2026-12-16",
      incoming_items: [
        {
          product_id: "2",
          item_name: "Tomatoes",
          unit: "nag",
          quantity: "10.000",
        },
      ],
    },
  });

  test("bill list accepts a vehicle number filter", () => {
    const parsed = listBillsQuerySchema.parse({
      vehicle_number: " ABC-123 ",
      page: "1",
      limit: "20",
    });

    assert.equal(parsed.vehicle_number, "ABC-123");
  });

  assert.equal(parsed.vehicle.incoming_items[0].quantity, "10.000");
  assert.equal(parsed.vehicle.incoming_items[0].product_id, "2");
});

test("vehicle bill incoming items allow new products with a code and an optional rate", () => {
  const parsed = createBillSchema.parse({
    trader_id: "1",
    vehicle: {
      vehicle_number: "ABC-123",
      incoming_items: [
        {
          create_product: true,
          product_code: "MIRCH-01",
          item_name: "Mirch",
          unit: "nag",
          quantity: "3.500",
          rate: "12.50",
        },
      ],
    },
  });

  assert.equal(parsed.vehicle.incoming_items[0].create_product, true);
  assert.equal(parsed.vehicle.incoming_items[0].product_code, "MIRCH-01");
  assert.equal(parsed.vehicle.incoming_items[0].product_id, undefined);
  assert.equal(parsed.vehicle.incoming_items[0].rate, "12.50");
  assert.equal(
    createBillSchema.safeParse({
      trader_id: "1",
      vehicle: {
        vehicle_number: "ABC-123",
        incoming_items: [
          { item_name: "Custom item", unit: "nag", quantity: "1", rate: "-2" },
        ],
      },
    }).success,
    false
  );
});

test("legacy bills and items remain valid without vehicle sale fields", () => {
  assert.equal(
    createBillSchema.parse({ trader_id: "1" }).vehicle,
    undefined
  );
  assert.equal(
    createItemSchema.parse({
      item_name: "Tomatoes",
      quantity: "1",
      unit: "nag",
      rate: "2",
    }).payment_type,
    undefined
  );
});

test("vehicle sale lines enforce purchaser rules for credit and Naqad", () => {
  const base = {
    item_name: "Tomatoes",
    quantity: "1",
    unit: "nag",
    rate: "2",
  };

  assert.equal(
    createItemSchema.safeParse({ ...base, payment_type: "credit" }).success,
    false
  );
  assert.equal(
    createItemSchema.safeParse({
      ...base,
      payment_type: "cash",
      purchaser_id: "3",
    }).success,
    false
  );
  assert.equal(
    createItemSchema.safeParse({
      ...base,
      payment_type: "credit",
      purchaser_id: "3",
    }).success,
    true
  );
  assert.equal(
    createItemSchema.safeParse({ ...base, payment_type: "cash" }).success,
    true
  );
  assert.equal(
    updateItemSchema.safeParse({ payment_type: "credit" }).success,
    true
  );
});
