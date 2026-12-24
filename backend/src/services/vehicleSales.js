const Decimal = require("decimal.js");
const { badRequest } = require("../lib/errors");

// Incoming lines are inventory. Only explicit Naqad rows produce cash.
function allocateSales(bill, items, sales) {
  if (!bill.vehicle_id) throw badRequest("Purchaser groups require a vehicle bill");
  const byId = new Map(items.map(item => [item.id, item]));
  const remaining = new Map();
  const splits = [];
  let cash = new Decimal(0);
  let credit = new Decimal(bill.credit_sales_total);
  for (const sale of sales) {
    const item = byId.get(sale.bill_item_id);
    if (!item?.product_id || item.product_id !== sale.product_id || item.payment_type !== "cash") {
      throw badRequest("Select an available vehicle product from this bill");
    }
    const available = remaining.get(item.id) ?? new Decimal(item.quantity);
    const left = available.minus(sale.quantity);
    if (left.lt(0)) throw badRequest("Quantity exceeds available stock for " + item.item_name);
    remaining.set(item.id, left);
    const amount = new Decimal(sale.quantity).times(sale.rate).toDecimalPlaces(2);
    if (!amount.gt(0) || amount.gte("1e12")) throw badRequest("Invalid purchaser sale amount");
    if (sale.purchaser_id === null) cash = cash.plus(amount);
    else credit = credit.plus(amount);
    splits.push({ ...sale, amount: amount.toFixed(2) });
  }
  const soldItems = [];
  let unsold = new Decimal(0);
  let nags = new Decimal(0);
  for (const item of items) {
    const quantity = new Decimal(item.quantity);
    const left = item.payment_type === "credit" ? new Decimal(0) : remaining.get(item.id) ?? quantity;
    const sold = quantity.minus(left);
    if (sold.gt(0)) {
      soldItems.push({ ...item, quantity: sold.toFixed(3) });
      if (/^nags?$/i.test(item.unit?.trim())) nags = nags.plus(sold);
    }
    if (left.gt(0)) {
      unsold = unsold.plus(new Decimal(item.displayed_sales_amount).times(left).div(quantity).toDecimalPlaces(2));
    }
  }
  if (cash.lt(0) || cash.gte("1e12") || credit.gte("1e12")) throw badRequest("Invalid purchaser totals");
  return {
    splits, soldItems, nags: nags.toFixed(3),
    unsold_amount: unsold.toFixed(2),
    cash_sales_total: cash.toFixed(2),
    credit_sales_total: credit.toFixed(2),
    sale_difference: cash.plus(credit).plus(unsold).minus(bill.displayed_sales_total).toFixed(2),
  };
}

async function saveSales(tx, bill, allocation) {
  const buyers = [...new Set(allocation.splits.map(s => s.purchaser_id).filter(Boolean))];
  const active = await tx.$queryRawUnsafe(
    `SELECT id::text FROM purchasers WHERE is_active
      AND id IN (SELECT value::bigint FROM jsonb_array_elements_text($1::jsonb))
      ORDER BY purchasers.id FOR UPDATE`, JSON.stringify(buyers)
  );
  if (active.length !== buyers.length) throw badRequest("Select an active purchaser for every group");
  await tx.$executeRawUnsafe(
    `INSERT INTO vehicle_sale_splits (bill_item_id, purchaser_id, quantity, rate, amount)
     SELECT bill_item_id, purchaser_id, quantity, rate, amount
       FROM jsonb_to_recordset($1::jsonb) AS x(
         bill_item_id bigint, purchaser_id bigint, quantity numeric, rate numeric, amount numeric)`,
    JSON.stringify(allocation.splits)
  );
  await tx.$executeRawUnsafe(
    `UPDATE bills SET nags_sold_total=$4::numeric, cash_sales_total=$2::numeric, credit_sales_total=$3::numeric
      WHERE id=$1::bigint AND status='draft'`,
    bill.id, allocation.cash_sales_total, allocation.credit_sales_total, allocation.nags
  );
}

module.exports = { allocateSales, saveSales };
