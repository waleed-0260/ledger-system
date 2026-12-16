const test = require("node:test");
const assert = require("node:assert/strict");
const { buildDailySalesReport } = require("../src/services/reports/dailySalesReport");
const reportsRepo = require("../src/repositories/reports.repo");
const { dailySalesQuerySchema } = require("../src/schemas/reports");

function vehicleBillRecords() {
  const bill = {
    bill_id: "10",
    bill_no: "B-000010",
    bill_date: "2025-01-06",
    status: "confirmed",
    gross_amount: "1000000.00",
    displayed_sales_total: "1000000.00",
    cash_sales_total: "200000.00",
    credit_sales_total: "800000.00",
    nags_sold_total: "100.00",
    trader_id: "3",
    trader_name: "Trader A",
    vehicle_id: "5",
    vehicle_number: "TRK-5",
    vehicle_marka: "Isuzu",
  };
  const lines = [
    { item_id: "1", purchaser_id: null, purchaser_name: null, payment_type: "cash", item_name: "Apples", product_id: "21", quantity: "20", unit: "nag", rate: "9000.00", displayed_sales_amount: "200000.00" },
    { item_id: "2", purchaser_id: "31", purchaser_name: "Purchaser A", payment_type: "credit", item_name: "Apples", product_id: "21", quantity: "25", unit: "nag", rate: "10000.00", displayed_sales_amount: "250000.00" },
    { item_id: "3", purchaser_id: "32", purchaser_name: "Purchaser B", payment_type: "credit", item_name: "Apples", product_id: "21", quantity: "20", unit: "nag", rate: "10000.00", displayed_sales_amount: "200000.00" },
    { item_id: "4", purchaser_id: "33", purchaser_name: "Purchaser C", payment_type: "credit", item_name: "Oranges", product_id: "22", quantity: "15", unit: "nag", rate: "10000.00", displayed_sales_amount: "150000.00" },
    { item_id: "5", purchaser_id: "34", purchaser_name: "Purchaser D", payment_type: "credit", item_name: "Oranges", product_id: "22", quantity: "20", unit: "nag", rate: "10000.00", displayed_sales_amount: "200000.00" },
  ];
  return lines.map((line) => ({ ...bill, ...line }));
}

function legacyBillRecord() {
  return {
    bill_id: "20",
    bill_no: "B-000020",
    bill_date: "2025-01-07",
    status: "confirmed",
    gross_amount: "50000.00",
    displayed_sales_total: "50000.00",
    cash_sales_total: "10000.00",
    credit_sales_total: "40000.00",
    nags_sold_total: "2.00",
    trader_id: "4",
    trader_name: "Trader B",
    vehicle_id: null,
    vehicle_number: null,
    vehicle_marka: null,
    item_id: null,
  };
}

const range = {
  from: "2025-01-06",
  to: "2025-01-06",
  timezone: "Asia/Karachi",
};

test("daily sales reconciles Naqad and four purchasers and excludes void bills", () => {
  const voidBill = {
    ...vehicleBillRecords()[0],
    bill_id: "11",
    bill_no: "B-000011",
    status: "void",
    gross_amount: "900000.00",
    displayed_sales_total: "900000.00",
  };
  const report = buildDailySalesReport(
    [...vehicleBillRecords(), voidBill],
    range
  );

  assert.deepEqual(report.totals, {
    bill_count: 1,
    total_nags: "100.00",
    cash_sales: "200000.00",
    credit_sales: "800000.00",
    total_sales: "1000000.00",
  });
  assert.equal(report.rows[0].bills.length, 1);
  assert.equal(report.rows[0].bills[0].purchaser_groups.length, 5);
  assert.equal(report.rows[0].bills[0].purchaser_groups[0].lines[0].rate, "10000.00");
  assert.equal(report.checks.length, 4);
  assert.equal(report.checks.every((check) => check.ok), true);
  assert.doesNotMatch(JSON.stringify(report), /inayat|laaga/i);
});

test("legacy bills remain Unclassified while their stored split reconciles totals", () => {
  const report = buildDailySalesReport([legacyBillRecord()], {
    from: "2025-01-07",
    to: "2025-01-07",
    timezone: "Asia/Karachi",
  });

  assert.deepEqual(report.rows[0].bills[0], {
    type: "unclassified",
    bill_id: "20",
    bill_no: "B-000020",
    date: "2025-01-07",
    trader_id: "4",
    trader_name: "Trader B",
    total_nags: "2.00",
    amount: "50000.00",
    gross: "50000.00",
  });
  assert.equal(report.totals.cash_sales, "10000.00");
  assert.equal(report.totals.credit_sales, "40000.00");
  assert.equal(report.checks.every((check) => check.ok), true);
});

test("daily sales query restricts results to confirmed bills in the requested dates", async () => {
  let capturedSql = "";
  let capturedParams = [];
  await reportsRepo.dailySales(
    {
      $queryRawUnsafe: async (sql, ...params) => {
        capturedSql = sql;
        capturedParams = params;
        return [];
      },
    },
    { from: "2025-01-06", to: "2025-01-07" }
  );

  assert.match(capturedSql, /b\.status = 'confirmed'/);
  assert.match(capturedSql, /b\.bill_date >= \$1::date/);
  assert.match(capturedSql, /b\.bill_date <= \$2::date/);
  assert.deepEqual(capturedParams, ["2025-01-06", "2025-01-07"]);
  assert.doesNotMatch(capturedSql, /inayat|laaga/i);
});

test("daily sales accepts one date or a range, but not both forms", () => {
  assert.equal(dailySalesQuerySchema.safeParse({ date: "2025-01-06" }).success, true);
  assert.equal(
    dailySalesQuerySchema.safeParse({
      from: "2025-01-06",
      to: "2025-01-07",
    }).success,
    true
  );
  assert.equal(
    dailySalesQuerySchema.safeParse({
      date: "2025-01-06",
      from: "2025-01-06",
    }).success,
    false
  );
});
