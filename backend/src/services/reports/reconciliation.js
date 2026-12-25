const Decimal = require("decimal.js");
const { parseDateRange } = require("./dateRange");
const { businessToday } = require("../../lib/businessDate");
const { badRequest } = require("../../lib/errors");

function shift(date, offset) {
  const day = new Date(date + "T00:00:00Z");
  day.setUTCDate(day.getUTCDate() + offset);
  return day.toISOString().slice(0, 10);
}

function sixDays(to = businessToday()) {
  if (to > businessToday()) throw badRequest("End date cannot be in the future");
  parseDateRange({ to });
  return parseDateRange({ from: shift(to, -5), to });
}

const traderFields = ["gross", "deductions", "payable", "receivable", "received", "paid"];
const buyerFields = ["sales", "recovery", "linked"];
const cashFields = ["naqad_receipts", "cash_sales_lines", "cash_in", "payments", "expenses", "cash_out"];
const fields = [...traderFields, ...buyerFields, ...cashFields];

function zeros(keys) {
  return Object.fromEntries(keys.map(key => [key, "0.00"]));
}

function add(target, row, keys) {
  for (const key of keys) target[key] = new Decimal(target[key]).plus(row[key]).toFixed(2);
}

function party(map, row, keys) {
  if (!map.has(row.id)) map.set(row.id, { id: row.id, name: row.name, code: row.code, ...zeros(keys) });
  return map.get(row.id);
}

function reconcile(range, cash, activity) {
  const days = Array.from({ length: 6 }, (_, i) => ({ day: shift(range.from, i), ...zeros(fields) }));
  const byDate = new Map(days.map(day => [day.day, day]));
  const traders = new Map();
  const buyers = new Map();
  for (const row of cash.rows) add(byDate.get(row.entry_date), row, cashFields);
  for (const row of activity.traders) {
    add(party(traders, row, traderFields), row, traderFields);
    add(byDate.get(row.day), row, traderFields);
  }
  for (const row of activity.buyers) {
    const buyer = party(buyers, row, [...buyerFields, "opening", "closing"]);
    buyer.closing = new Decimal(buyer.closing).plus(row.movement).toFixed(2);
    if (!row.day) {
      buyer.opening = row.movement;
      continue;
    }
    add(buyer, row, buyerFields);
    add(byDate.get(row.day), row, buyerFields);
  }
  const totals = zeros([...fields, "outstanding", "advance", "difference"]);
  totals.buyer_opening = totals.buyer_closing = totals.adjustments = "0.00";
  for (const buyer of buyers.values()) {
    buyer.adjustments = new Decimal(buyer.closing).minus(buyer.opening).minus(buyer.sales)
      .plus(buyer.recovery).plus(buyer.linked).toFixed(2);
    totals.buyer_opening = new Decimal(totals.buyer_opening).plus(buyer.opening).toFixed(2);
    totals.buyer_closing = new Decimal(totals.buyer_closing).plus(buyer.closing).toFixed(2);
    totals.adjustments = new Decimal(totals.adjustments).plus(buyer.adjustments).toFixed(2);
    const key = new Decimal(buyer.closing).lt(0) ? "advance" : "outstanding";
    totals[key] = new Decimal(totals[key]).plus(new Decimal(buyer.closing).abs()).toFixed(2);
  }
  let balance = new Decimal(cash.opening_balance);
  let matched = true;
  for (const day of days) {
    add(totals, day, fields);
    balance = balance.plus(day.cash_in).minus(day.cash_out);
    day.closing = balance.toFixed(2);
    const salesDiff = new Decimal(day.naqad_receipts).minus(day.cash_sales_lines);
    const receiptsDiff = new Decimal(day.cash_in).minus(day.naqad_receipts).minus(day.received).minus(day.recovery);
    const paymentsDiff = new Decimal(day.payments).minus(day.paid);
    day.difference = salesDiff.plus(receiptsDiff).minus(paymentsDiff).toFixed(2);
    day.matched = [salesDiff, receiptsDiff, paymentsDiff].every(v => v.isZero());
    matched = matched && day.matched;
    totals.difference = new Decimal(totals.difference).plus(day.difference).toFixed(2);
  }
  totals.total_sales = new Decimal(totals.cash_sales_lines).plus(totals.sales).toFixed(2);
  totals.opening = cash.opening_balance;
  totals.closing = cash.closing_balance;
  totals.expected = new Decimal(totals.opening).plus(totals.cash_sales_lines).plus(totals.received)
    .plus(totals.recovery).minus(totals.paid).minus(totals.expenses).toFixed(2);
  return { ...range, matched: matched && balance.eq(totals.closing) && balance.eq(totals.expected),
    totals, days, traders: [...traders.values()], buyers: [...buyers.values()] };
}

module.exports = { sixDays, reconcile };
