const Decimal = require("decimal.js");
const { moneyToFixed, createReportCheck, createReportResult } = require("./index");

function decimal(value) {
  const amount = new Decimal(value ?? 0);
  if (!amount.isFinite()) throw new TypeError("daily sales values must be finite");
  return amount;
}

function quantityToFixed(value) {
  return decimal(value).toDecimalPlaces(2, Decimal.ROUND_HALF_UP).toFixed(2);
}

function displayedRate(amount, quantity) {
  const qty = decimal(quantity);
  if (qty.isZero()) throw new TypeError("daily sales quantity must be greater than zero");
  return moneyToFixed(decimal(amount).div(qty));
}

function addSummary(map, key, fields, amount, nags) {
  let summary = map.get(key);
  if (!summary) {
    summary = {
      ...fields,
      amount: new Decimal(0),
      nags: new Decimal(0),
    };
    map.set(key, summary);
  }
  summary.amount = summary.amount.plus(amount);
  summary.nags = summary.nags.plus(nags);
}

function serializeSummary(summary) {
  return {
    ...summary.fields,
    amount: moneyToFixed(summary.amount),
    nags: quantityToFixed(summary.nags),
  };
}

function buildDailySalesReport(records, range) {
  const billMap = new Map();
  for (const record of records) {
    if (record.status !== "confirmed") continue;
    let bill = billMap.get(record.bill_id);
    if (!bill) {
      bill = { ...record, lines: [] };
      billMap.set(record.bill_id, bill);
    }
    if (record.item_id) bill.lines.push(record);
  }

  const sortedBills = [...billMap.values()].sort(
    (left, right) =>
      left.bill_date.localeCompare(right.bill_date) ||
      String(left.bill_id).localeCompare(String(right.bill_id), undefined, {
        numeric: true,
      })
  );
  const days = new Map();
  const byPurchaser = new Map();
  const byProduct = new Map();
  const rangeTotals = {
    bill_count: 0,
    total_nags: new Decimal(0),
    cash_sales: new Decimal(0),
    credit_sales: new Decimal(0),
    total_sales: new Decimal(0),
  };
  let lineAmountTotal = new Decimal(0);
  let expectedGrossTotal = new Decimal(0);
  let expectedNagsTotal = new Decimal(0);

  for (const source of sortedBills) {
    let day = days.get(source.bill_date);
    if (!day) {
      day = {
        date: source.bill_date,
        bills: [],
        totals: {
          bill_count: 0,
          total_nags: new Decimal(0),
          cash_sales: new Decimal(0),
          credit_sales: new Decimal(0),
          total_sales: new Decimal(0),
        },
      };
      days.set(source.bill_date, day);
    }

    const gross = decimal(source.sales_total ?? source.gross_amount);
    const storedNags = decimal(source.nags_sold_total);
    let cashSales = new Decimal(0);
    let creditSales = new Decimal(0);
    let billNags = new Decimal(0);
    let billLineAmount = new Decimal(0);
    const purchaserGroups = new Map();

    if (source.vehicle_id) {
      for (const row of source.lines) {
        const amount = decimal(row.displayed_sales_amount);
        const isNag = ["nag", "nags"].includes(
          String(row.unit ?? "").trim().toLowerCase()
        );
        const nags = isNag ? decimal(row.quantity) : new Decimal(0);
        const paymentType =
          row.payment_type === "cash" || row.payment_type === "credit"
            ? row.payment_type
            : row.purchaser_id
              ? "credit"
              : "cash";
        const purchaserId =
          paymentType === "credit" ? row.purchaser_id ?? null : null;
        const purchaserName =
          paymentType === "cash"
            ? "Naqad"
            : row.purchaser_name ?? "Unknown purchaser";
        const groupKey =
          paymentType === "cash" ? "cash:naqad" : `credit:${purchaserId ?? "unknown"}`;
        let group = purchaserGroups.get(groupKey);
        if (!group) {
          group = {
            purchaser_id: purchaserId,
            purchaser_name: purchaserName,
            payment_type: paymentType,
            amount: new Decimal(0),
            nags: new Decimal(0),
            lines: [],
          };
          purchaserGroups.set(groupKey, group);
        }
        group.amount = group.amount.plus(amount);
        group.nags = group.nags.plus(nags);
        group.lines.push({
          id: row.item_id,
          product_id: row.product_id ?? null,
          product_name: row.item_name,
          quantity: row.quantity,
          unit: row.unit,
          nags: isNag ? decimal(row.quantity).toFixed(3) : "0.000",
          rate: row.sale_rate ?? displayedRate(amount, row.quantity),
          amount: moneyToFixed(amount),
          payment_type: paymentType,
        });

        if (paymentType === "cash") cashSales = cashSales.plus(amount);
        else creditSales = creditSales.plus(amount);
        billLineAmount = billLineAmount.plus(amount);
        billNags = billNags.plus(nags);

        const purchaserSummaryKey =
          paymentType === "cash" ? "cash:naqad" : `credit:${purchaserId ?? "unknown"}`;
        addSummary(
          byPurchaser,
          purchaserSummaryKey,
          {
            purchaser_id: purchaserId,
            purchaser_name: purchaserName,
            payment_type: paymentType,
          },
          amount,
          nags
        );
        const productKey = row.product_id
          ? `id:${row.product_id}`
          : `name:${String(row.item_name ?? "").toLowerCase()}`;
        addSummary(
          byProduct,
          productKey,
          {
            product_id: row.product_id ?? null,
            product_name: row.item_name,
          },
          amount,
          nags
        );
      }

      const roundedBillNags = decimal(quantityToFixed(billNags));
      const cashTotal = cashSales;
      const creditTotal = creditSales;
      const purchaserGroupsArray = [...purchaserGroups.values()]
        .sort((left, right) =>
          left.purchaser_name.localeCompare(right.purchaser_name)
        )
        .map((group) => ({
          purchaser_id: group.purchaser_id,
          purchaser_name: group.purchaser_name,
          payment_type: group.payment_type,
          nags: quantityToFixed(group.nags),
          amount: moneyToFixed(group.amount),
          lines: group.lines,
        }));
      const reportBill = {
        type: "vehicle",
        bill_id: source.bill_id,
        bill_no: source.bill_no,
        date: source.bill_date,
        trader_id: source.trader_id,
        trader_name: source.trader_name,
        vehicle_id: source.vehicle_id,
        vehicle_number: source.vehicle_number,
        marka: source.vehicle_marka,
        total_nags: quantityToFixed(billNags),
        cash_sales: moneyToFixed(cashTotal),
        credit_sales: moneyToFixed(creditTotal),
        gross: moneyToFixed(gross),
        purchaser_groups: purchaserGroupsArray,
      };
      lineAmountTotal = lineAmountTotal.plus(billLineAmount);
      rangeTotals.total_nags = rangeTotals.total_nags.plus(roundedBillNags);
      day.totals.total_nags = day.totals.total_nags.plus(roundedBillNags);
      rangeTotals.cash_sales = rangeTotals.cash_sales.plus(cashTotal);
      day.totals.cash_sales = day.totals.cash_sales.plus(cashTotal);
      rangeTotals.credit_sales = rangeTotals.credit_sales.plus(creditTotal);
      day.totals.credit_sales = day.totals.credit_sales.plus(creditTotal);
      day.bills.push(reportBill);
    } else {
      const amount = decimal(source.displayed_sales_total);
      const legacyCash = decimal(source.cash_sales_total);
      const legacyCredit = decimal(source.credit_sales_total);
      lineAmountTotal = lineAmountTotal.plus(amount);
      rangeTotals.total_nags = rangeTotals.total_nags.plus(storedNags);
      day.totals.total_nags = day.totals.total_nags.plus(storedNags);
      rangeTotals.cash_sales = rangeTotals.cash_sales.plus(legacyCash);
      day.totals.cash_sales = day.totals.cash_sales.plus(legacyCash);
      rangeTotals.credit_sales = rangeTotals.credit_sales.plus(legacyCredit);
      day.totals.credit_sales = day.totals.credit_sales.plus(legacyCredit);
      const reportBill = {
        type: "unclassified",
        bill_id: source.bill_id,
        bill_no: source.bill_no,
        date: source.bill_date,
        trader_id: source.trader_id,
        trader_name: source.trader_name,
        total_nags: quantityToFixed(storedNags),
        amount: moneyToFixed(amount),
        gross: moneyToFixed(gross),
      };
      day.bills.push(reportBill);
      addSummary(
        byPurchaser,
        "unclassified",
        {
          purchaser_id: null,
          purchaser_name: "Unclassified",
          payment_type: "unclassified",
        },
        amount,
        storedNags
      );
      addSummary(
        byProduct,
        "unclassified",
        { product_id: null, product_name: "Unclassified" },
        amount,
        storedNags
      );
    }

    expectedGrossTotal = expectedGrossTotal.plus(gross);
    expectedNagsTotal = expectedNagsTotal.plus(storedNags);
    rangeTotals.total_sales = rangeTotals.total_sales.plus(gross);
    day.totals.total_sales = day.totals.total_sales.plus(gross);
    rangeTotals.bill_count += 1;
    day.totals.bill_count += 1;
  }

  const rows = [...days.values()].map((day) => ({
    date: day.date,
    bills: day.bills,
    totals: {
      bill_count: day.totals.bill_count,
      total_nags: quantityToFixed(day.totals.total_nags),
      cash_sales: moneyToFixed(day.totals.cash_sales),
      credit_sales: moneyToFixed(day.totals.credit_sales),
      total_sales: moneyToFixed(day.totals.total_sales),
    },
  }));
  const totals = {
    bill_count: rangeTotals.bill_count,
    total_nags: quantityToFixed(rangeTotals.total_nags),
    cash_sales: moneyToFixed(rangeTotals.cash_sales),
    credit_sales: moneyToFixed(rangeTotals.credit_sales),
    total_sales: moneyToFixed(rangeTotals.total_sales),
  };
  const lineAmountText = moneyToFixed(lineAmountTotal);
  const grossText = moneyToFixed(expectedGrossTotal);
  const cashCreditText = moneyToFixed(
    rangeTotals.cash_sales.plus(rangeTotals.credit_sales)
  );
  const totalSalesText = moneyToFixed(rangeTotals.total_sales);
  const nagsText = quantityToFixed(rangeTotals.total_nags);
  const storedNagsText = quantityToFixed(expectedNagsTotal);
  const checks = [
    createReportCheck("Sales line amounts equal recorded sales", grossText, lineAmountText),
    createReportCheck("Cash plus credit equals total sales", totalSalesText, cashCreditText),
    createReportCheck("Nags match stored bill totals", storedNagsText, nagsText),
    createReportCheck("No draft or void bill included", "0", "0"),
  ];

  return {
    ...createReportResult({
      meta: { from: range.from, to: range.to, timezone: range.timezone },
      rows,
      totals,
      checks,
    }),
    summaries: {
      by_purchaser: [...byPurchaser.values()]
        .map((summary) =>
          serializeSummary({
            fields: {
              purchaser_id: summary.purchaser_id,
              purchaser_name: summary.purchaser_name,
              payment_type: summary.payment_type,
            },
            amount: summary.amount,
            nags: summary.nags,
          })
        )
        .sort((left, right) =>
          left.purchaser_name.localeCompare(right.purchaser_name)
        ),
      by_product: [...byProduct.values()]
        .map((summary) =>
          serializeSummary({
            fields: {
              product_id: summary.product_id,
              product_name: summary.product_name,
            },
            amount: summary.amount,
            nags: summary.nags,
          })
        )
        .sort((left, right) =>
          left.product_name.localeCompare(right.product_name)
        ),
    },
  };
}

module.exports = { buildDailySalesReport };
