const test = require("node:test");
const assert = require("node:assert/strict");
const { prisma } = require("../src/db");
const stockService = require("../src/services/stock.service");
const { stockMovement } = require("../src/services/stockRules");
const { receivingSchema, adjustmentSchema } = require("../src/schemas/stock");

test("stock in receiving creates batches, receive entries, and recalculates balances", async () => {
  const queries = [];
  const entries = [];
  let batchCounter = 0;
  const tx = {
    $queryRawUnsafe: async (sql, ...params) => {
      queries.push({ sql, params });
      if (sql.includes("FROM traders WHERE id")) return [{ id: "5", is_active: true }];
      if (sql.includes("FROM products p") && sql.includes("FOR UPDATE OF p")) {
        return [{
          id: "2",
          code: "MIRCH",
          name_en: "Mirch",
          default_unit_id: "1",
          is_active: true,
          unit_code: "nag",
          unit_name: "Nags",
        }];
      }
      if (sql.includes("INSERT INTO vehicles")) return [{ id: "7" }];
      if (sql.includes("nextval('stock_receiving_no_seq')")) return [{ receiving_no: "GR-000001" }];
      if (sql.includes("INSERT INTO stock_receivings")) {
        return [{ id: "10", receiving_no: "GR-000001", received_date: "2026-12-22" }];
      }
      if (sql.includes("INSERT INTO stock_batches")) {
        batchCounter += 1;
        return [{
          id: String(20 + batchCounter),
          product_id: "2",
          trader_id: "5",
          receiving_no: "GR-000001",
          qty_received: params[7],
        }];
      }
      if (sql.includes("INSERT INTO stock_ledger_entries")) {
        const entry = {
          id: String(30 + entries.length),
          product_id: params[1],
          batch_id: params[2],
          entry_type: params[7],
          stock_in: params[8],
          stock_out: params[9],
          returned: params[10],
          source_type: params[13],
          source_id: params[14],
        };
        entries.push(entry);
        return [entry];
      }
      return [];
    },
    $executeRawUnsafe: async (sql, ...params) => {
      queries.push({ sql, params });
      return 1;
    },
  };
  const originalTransaction = prisma.$transaction;
  prisma.$transaction = async (fn) => fn(tx);

  try {
    const receiving = await stockService.createReceiving({
      trader_id: "5",
      vehicle_no: "ABC-123",
      received_date: "2026-12-22",
      lines: [
        { product_id: "2", unit_id: "1", quantity: "10.500" },
        { product_id: "2", unit_id: "1", quantity: "4.250" },
      ],
    }, "9");

    assert.equal(receiving.receiving_no, "GR-000001");
    assert.equal(queries.filter((query) => query.sql.includes("INSERT INTO stock_batches")).length, 2);
    assert.equal(entries.length, 2);
    assert.deepEqual(entries.map((entry) => entry.entry_type), ["receive", "receive"]);
    assert.deepEqual(entries.map((entry) => entry.stock_in), ["10.500", "4.250"]);
    assert.deepEqual(entries.map((entry) => entry.source_type), ["receiving", "receiving"]);
    assert.equal(queries.filter((query) => query.sql.includes("WITH movements AS")).length, 2);
    assert.equal(queries.some((query) => query.sql.includes("INSERT INTO audit_log")), true);
  } finally {
    prisma.$transaction = originalTransaction;
  }
});

test("stock in and adjustment schemas and movement signs keep stock balances consistent", () => {
  const receiving = receivingSchema.safeParse({
    trader_id: "5",
    received_date: "2026-12-22",
    lines: [{ product_id: "2", unit_id: "1", quantity: "12.500" }],
  });
  assert.equal(receiving.success, true);
  assert.equal(receiving.data.lines[0].quantity, "12.500");
  assert.equal(receivingSchema.safeParse({
    trader_id: "5",
    lines: [{ product_id: "2", unit_id: "1", quantity: "0" }],
  }).success, false);

  const increase = adjustmentSchema.safeParse({
    product_id: "2",
    direction: "increase",
    quantity: "1.250",
    reason: "found extra stock",
  });
  const decrease = adjustmentSchema.safeParse({
    product_id: "2",
    direction: "decrease",
    quantity: "2.000",
    reason: "damaged goods",
  });
  assert.equal(increase.success, true);
  assert.equal(decrease.success, true);
  assert.equal(stockMovement({
    entry_type: "receive",
    stock_in: "12.500",
    stock_out: "0",
    returned: "0",
  }).toFixed(3), "12.500");
  assert.equal(stockMovement({
    entry_type: "adjustment",
    stock_in: "1.250",
    stock_out: "0",
    returned: "0",
  }).toFixed(3), "1.250");
  assert.equal(stockMovement({
    entry_type: "adjustment",
    stock_in: "0",
    stock_out: "2.000",
    returned: "0",
  }).toFixed(3), "-2.000");
});
