const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const Decimal = require("decimal.js");
const {
  buildBillPostingLines,
  buildPaymentPostingLines,
} = require("../src/accounting/postingRules");
const { ACCOUNT_CODES } = require("../src/accounting/accountCodes");

function accountsByCode() {
  const defs = [
    ["1000", "Cash in Hand"],
    ["1100", "Trader Receivable"],
    ["1200", "Purchaser Receivable"],
    ["2000", "Trader Payable"],
    ["2100", "Labor Charges Payable"],
    ["2200", "Freight Payable"],
    ["2300", "Market Fee Payable"],
    ["4000", "Goods Sold"],
    ["4100", "Commission Income"],
    ["5000", "Goods Purchased"],
    ["5200", "Inayat Sale"],
    ["6100", "Discount Allowed"],
  ];
  const map = {};
  defs.forEach(([code, name], index) => {
    map[code] = { id: String(index + 1), code, name };
  });
  return map;
}

function sum(lines, key) {
  return lines.reduce((total, line) => total.plus(line[key]), new Decimal(0));
}

function assertBalanced(lines) {
  assert.ok(lines.length >= 2);
  assert.equal(sum(lines, "debit").toFixed(2), sum(lines, "credit").toFixed(2));
}

function assertComponentsAllowedByDatabase(lines) {
  const sql = fs.readFileSync(
    path.join(
      __dirname,
      "../db/migrations/019_journal_entry_components.sql"
    ),
    "utf8"
  );
  const match = sql.match(/entry_component\s+IN\s*\(([^)]*)\)/);
  assert.ok(match, "journal component constraint is missing");
  const allowed = new Set(
    [...match[1].matchAll(/'([^']+)'/g)].map((value) => value[1])
  );
  for (const line of lines) {
    if (line.entry_component != null) {
      assert.ok(
        allowed.has(line.entry_component),
        `entry component ${line.entry_component} is not allowed by the database constraint`
      );
    }
  }
}

function find(lines, code) {
  return lines.filter((line) => line.account_code === code);
}

test("payable bill posts gross, deductions and trader payable", () => {
  const accounts = accountsByCode();
  const bill = {
    direction: "payable_to_trader",
    trader_id: "7",
    gross_amount: "100000.00",
    net_amount: "97500.00",
  };
  const deductions = [
    { account_code: "4100", amount: "2000.00", type_name: "Commission" },
    { account_code: "2100", amount: "500.00", type_name: "Labor" },
  ];

  const lines = buildBillPostingLines(bill, deductions, accounts);
  assertBalanced(lines);

  const purchased = find(lines, ACCOUNT_CODES.GOODS_PURCHASED);
  assert.equal(purchased.length, 1);
  assert.equal(purchased[0].debit, "100000.00");
  assert.equal(purchased[0].credit, "0.00");

  assert.equal(find(lines, "4100")[0].credit, "2000.00");
  assert.equal(find(lines, "2100")[0].credit, "500.00");

  const payable = find(lines, ACCOUNT_CODES.TRADER_PAYABLE);
  assert.equal(payable.length, 1);
  assert.equal(payable[0].credit, "97500.00");
  assert.equal(payable[0].trader_id, "7");

  // trader id only appears on the control-account line
  assert.equal(lines.filter((line) => line.trader_id).length, 1);
});

test("receivable bill posts trader receivable, discount and goods sold", () => {
  const accounts = accountsByCode();
  const bill = {
    direction: "receivable_from_trader",
    trader_id: "9",
    gross_amount: "100000.00",
    net_amount: "99000.00",
  };
  const deductions = [
    { account_code: "6100", amount: "1000.00", type_name: "Discount" },
  ];

  const lines = buildBillPostingLines(bill, deductions, accounts);
  assertBalanced(lines);

  const receivable = find(lines, ACCOUNT_CODES.TRADER_RECEIVABLE);
  assert.equal(receivable[0].debit, "99000.00");
  assert.equal(receivable[0].trader_id, "9");

  assert.equal(find(lines, "6100")[0].debit, "1000.00");

  const sold = find(lines, ACCOUNT_CODES.GOODS_SOLD);
  assert.equal(sold[0].credit, "100000.00");
});

test("vehicle bill debits Naqad cash and purchaser receivables", () => {
  const accounts = accountsByCode();
  const bill = {
    id: "72",
    vehicle_id: "14",
    direction: "payable_to_trader",
    trader_id: "7",
    gross_amount: "1000000.00",
    displayed_sales_total: "1000000.00",
    cash_sales_total: "200000.00",
    credit_sales_total: "800000.00",
    net_amount: "975000.00",
  };
  const deductions = [
    { account_code: "4100", amount: "25000.00", type_name: "Commission" },
  ];

  const lines = buildBillPostingLines(bill, deductions, accounts);
  assertBalanced(lines);
  assertComponentsAllowedByDatabase(lines);
  assert.equal(find(lines, "1200")[0].debit, "800000.00");
  assert.equal(find(lines, "1000")[0].debit, "200000.00");
  assert.equal(find(lines, "2000")[0].credit, "975000.00");
  assert.equal(find(lines, "4100")[0].credit, "25000.00");
  assert.equal(find(lines, "5000").length, 0);
  assert.equal(find(lines, "1100").length, 0);
});

test("vehicle bill posting rejects mismatched cash and credit totals", () => {
  assert.throws(
    () =>
      buildBillPostingLines(
        {
          vehicle_id: "14",
          direction: "payable_to_trader",
          gross_amount: "100.00",
          displayed_sales_total: "100.00",
          cash_sales_total: "40.00",
          credit_sales_total: "50.00",
          net_amount: "100.00",
        },
        [],
        accountsByCode()
      ),
    /cash and credit sales totals/
  );
});

test("Laaga fields do not change bill journal postings", () => {
  const accounts = accountsByCode();
  const bill = {
    direction: "payable_to_trader",
    trader_id: "7",
    gross_amount: "1000.00",
    net_amount: "975.00",
  };
  const deductions = [{ account_code: "4100", amount: "25.00" }];
  const withoutLaaga = buildBillPostingLines(bill, deductions, accounts);
  const withLaaga = buildBillPostingLines(
    { ...bill, laaga_enabled: true, laaga_rate: "10.00", laaga_amount: "250.00" },
    deductions,
    accounts
  );

  assert.deepEqual(withLaaga, withoutLaaga);
});

test("multiple deductions with zero net omit the trader line", () => {
  const accounts = accountsByCode();
  const bill = {
    direction: "payable_to_trader",
    trader_id: "3",
    gross_amount: "1000.00",
    net_amount: "0.00",
  };
  const deductions = [
    { account_code: "4100", amount: "400.00" },
    { account_code: "2100", amount: "600.00" },
  ];

  const lines = buildBillPostingLines(bill, deductions, accounts);
  assertBalanced(lines);
  assert.equal(find(lines, ACCOUNT_CODES.TRADER_PAYABLE).length, 0);
  assert.equal(lines.length, 3);
});

test("rounds money to 2dp with half-up and stays balanced", () => {
  const accounts = accountsByCode();
  const bill = {
    direction: "payable_to_trader",
    trader_id: "1",
    gross_amount: "100.00",
    net_amount: "66.66",
  };
  const deductions = [{ account_code: "4100", amount: "33.335" }];

  const lines = buildBillPostingLines(bill, deductions, accounts);
  assertBalanced(lines);
  assert.equal(find(lines, "4100")[0].credit, "33.34");
});

test("throws when the posting does not balance", () => {
  const accounts = accountsByCode();
  const bill = {
    direction: "payable_to_trader",
    trader_id: "1",
    gross_amount: "100.00",
    net_amount: "90.00",
  };
  const deductions = [{ account_code: "2100", amount: "5.00" }];

  assert.throws(
    () => buildBillPostingLines(bill, deductions, accounts),
    /unbalanced/
  );
});

test("Inayat payable posting separates actual and Inayat without memo double count", () => {
  const accounts = accountsByCode();
  const bill = {
    id: "25",
    direction: "payable_to_trader",
    trader_id: "7",
    gross_amount: "122.00",
    actual_sales_total: "110.00",
    inayat_sale_total: "12.00",
    displayed_sales_total: "122.00",
    net_amount: "120.78",
  };
  const deductions = [
    { account_code: "4100", amount: "1.22", type_name: "Commission" },
  ];

  const lines = buildBillPostingLines(bill, deductions, accounts);
  assertBalanced(lines);

  const traderLines = lines.filter((line) => line.trader_id === "7");
  const actual = traderLines.filter(
    (line) => line.entry_component === "ACTUAL_SALES"
  );
  const inayat = traderLines.filter(
    (line) => line.entry_component === "INAYAT_SALE"
  );
  const memo = lines.filter((line) => line.is_memo);

  assert.equal(actual[0].credit, "110.00");
  assert.equal(inayat[0].credit, "12.00");
  assert.equal(memo.length, 1);
  assert.equal(memo[0].memo_amount, "122.00");
  assert.equal(memo[0].debit, "0.00");
  assert.equal(memo[0].credit, "0.00");

  const traderBalance = traderLines.reduce(
    (total, line) =>
      total.plus(line.credit).minus(line.debit),
    new Decimal(0)
  );
  assert.equal(traderBalance.toFixed(2), "120.78");
});

test("payable payment debits trader payable and credits cash", () => {
  const accounts = accountsByCode();
  const payment = {
    direction: "payable_to_trader",
    trader_id: "7",
    amount: "30000.00",
  };

  const lines = buildPaymentPostingLines(payment, accounts);
  assertBalanced(lines);
  assert.equal(lines.length, 2);

  const payable = find(lines, ACCOUNT_CODES.TRADER_PAYABLE);
  assert.equal(payable[0].debit, "30000.00");
  assert.equal(payable[0].credit, "0.00");
  assert.equal(payable[0].trader_id, "7");

  const cash = find(lines, ACCOUNT_CODES.CASH);
  assert.equal(cash[0].credit, "30000.00");
  assert.equal(cash[0].debit, "0.00");
  assert.equal(cash[0].trader_id, null);
});

test("receivable payment debits cash and credits trader receivable", () => {
  const accounts = accountsByCode();
  const payment = {
    direction: "receivable_from_trader",
    trader_id: "9",
    amount: "20000.00",
  };

  const lines = buildPaymentPostingLines(payment, accounts);
  assertBalanced(lines);
  assert.equal(lines.length, 2);

  const cash = find(lines, ACCOUNT_CODES.CASH);
  assert.equal(cash[0].debit, "20000.00");

  const receivable = find(lines, ACCOUNT_CODES.TRADER_RECEIVABLE);
  assert.equal(receivable[0].credit, "20000.00");
  assert.equal(receivable[0].trader_id, "9");
  assert.equal(lines.filter((line) => line.trader_id).length, 1);
});

test("payment rules reject non-positive amounts and unknown directions", () => {
  const accounts = accountsByCode();

  assert.throws(
    () =>
      buildPaymentPostingLines(
        { direction: "payable_to_trader", trader_id: "1", amount: "0.00" },
        accounts
      ),
    /greater than zero/
  );

  assert.throws(
    () =>
      buildPaymentPostingLines(
        { direction: "sideways", trader_id: "1", amount: "10.00" },
        accounts
      ),
    /unknown payment direction/
  );
});

test("vehicle stock can be split among buyers without changing trader amounts", () => {
  const { allocateSales } = require("../src/services/vehicleSales");
  const bill = Object.freeze({
    id: "7", vehicle_id: "5", trader_id: "1", direction: "payable_to_trader",
    net_amount: "1100.00", gross_amount: "1100.00", displayed_sales_total: "1100.00",
    actual_sales_total: "1000.00", inayat_sale_total: "100.00",
    cash_sales_total: "1100.00", credit_sales_total: "0.00",
  });
  const item = Object.freeze({
    id: "3", product_id: "9", item_name: "Peas", quantity: "10",
    displayed_sales_amount: "1100.00", payment_type: "cash",
  });
  const sale = { bill_item_id: "3", product_id: "9", purchaser_id: "1", quantity: "2", rate: "100" };
  const second = { ...sale, purchaser_id: "2", quantity: "5", rate: "120" };
  const allocation = allocateSales(bill, [item], [sale, second]);
  assert.equal(allocation.cash_sales_total, "0.00");
  assert.equal(allocation.credit_sales_total, "800.00");
  assert.equal(allocation.unsold_amount, "330.00");
  assert.equal(allocation.sale_difference, "30.00");
  assert.equal(sum(allocation.splits, "quantity").toNumber(), 7);
  const lines = buildBillPostingLines({ ...bill, ...allocation }, [], accountsByCode());
  assert.equal(sum(lines, "debit").toFixed(2), sum(lines, "credit").toFixed(2));
  assert.equal(find(lines, "2000")[0].credit, "1100.00");
  assert.equal(find(lines, "1200")[0].debit, "800.00");
  assert.throws(() => allocateSales(bill, [item], [sale, second, second]), /exceeds/);
  assert.throws(() => allocateSales(bill, [item], [{ ...sale, product_id: "20" }]), /available/);
  const naqad = { ...sale, purchaser_id: null, rate: "125" };
  const mixed = allocateSales(bill, [item], [sale, naqad]);
  assert.equal(mixed.cash_sales_total, "250.00");
  assert.equal(mixed.credit_sales_total, "200.00");
  const posted = buildBillPostingLines({ ...bill, ...mixed }, [], accountsByCode());
  assert.equal(find(posted, "1000")[0].debit, "250.00");
  assert.equal(find(posted, "1200")[0].debit, "200.00");
  assert.equal(find(posted, "2000")[0].credit, "1100.00");
  assert.equal(mixed.soldItems[0].quantity, "4.000");
  assert.equal(find(posted, "5000")[0].debit, "660.00");
  const none = allocateSales(bill, [item], []);
  assert.equal(none.cash_sales_total, "0.00");
  assert.deepEqual(none.soldItems, []);
  assert.deepEqual(none.splits, []);
  const noSales = buildBillPostingLines({ ...bill, ...none }, [], accountsByCode());
  assert.equal(find(noSales, "1000").length, 0);
  assert.equal(find(noSales, "5000")[0].debit, "1100.00");
  const cashOnly = allocateSales(bill, [item], [{ ...naqad, quantity: "10" }]);
  assert.equal(cashOnly.cash_sales_total, "1250.00");
  assert.equal(cashOnly.credit_sales_total, "0.00");
  assert.equal(cashOnly.splits.length, 1);
  assert.throws(() => allocateSales(bill, [item], [sale, { ...naqad, quantity: "9" }]), /exceeds/);
  const full = allocateSales(bill, [item], [{ ...sale, quantity: "10" }]);
  assert.equal(full.cash_sales_total, "0.00");
  assert.equal(full.splits.length, 1);
  assert.equal(find(buildBillPostingLines({ ...bill, ...full }, [], accountsByCode()), "4000")[0].debit, "100.00");
});
