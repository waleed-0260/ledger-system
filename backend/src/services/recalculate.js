const Decimal = require("decimal.js");
const { badRequest } = require("../lib/errors");
const { INAYAT_CONFIG } = require("../config/inayatConfig");
const { LAAGA_CONFIG } = require("../config/laagaConfig");
const { calculateLaaga } = require("./laagaCalculator");
const {
  computeItem,
  computeBillTotals,
  commissionBase,
} = require("./inayatCalculator");

// Shared bill recalculation (Boxes 6 and 7, Inayat Sale, and internal Laaga).
// The caller must already hold the bill row lock (SELECT ... FOR UPDATE) inside
// its transaction. Sales totals use inayatCalculator; Laaga is calculated
// separately and is never included in the bill's financial totals.
async function recalculateBill(client, billId) {
  const billRows = await client.$queryRawUnsafe(
    `SELECT id::text AS id, vehicle_id, inayat_sale_enabled, laaga_enabled,
            laaga_rate::text AS laaga_rate, laaga_unit
       FROM bills
      WHERE id = $1::bigint`,
    billId
  );
  const bill = billRows[0];
  if (!bill) throw badRequest("bill not found");

  const enabled = Boolean(bill.inayat_sale_enabled);

  const items = await client.$queryRawUnsafe(
    `SELECT id::text AS id,
            quantity::text AS quantity,
            unit,
            rate::text AS rate,
            inayat_sale_method,
            inayat_sale_value::text AS inayat_sale_value
       FROM bill_items
      WHERE bill_id = $1::bigint
      ORDER BY id ASC`,
    billId
  );
  const laagaUnitAliases = new Set(
    LAAGA_CONFIG.UNIT_ALIASES[bill.laaga_unit] ?? [bill.laaga_unit]
  );
  const totalQuantity = items.reduce(
    (total, item) =>
      laagaUnitAliases.has(String(item.unit ?? "").trim().toLowerCase())
        ? total.plus(item.quantity)
        : total,
    new Decimal(0)
  );
  const laagaAmount = calculateLaaga({
    enabled: Boolean(bill.laaga_enabled),
    totalQuantity: totalQuantity.toString(),
    rate: bill.laaga_rate,
  });

  const computed = [];
  for (const item of items) {
    let result;
    try {
      result = computeItem({
        quantity: item.quantity,
        actualRate: item.rate,
        enabled,
        method: item.inayat_sale_method,
        value: item.inayat_sale_value,
      });
    } catch (err) {
      throw badRequest(err.message);
    }

    computed.push(result);

    await client.$executeRawUnsafe(
      `UPDATE bill_items
          SET actual_sales_rate      = $2::numeric,
              inayat_sale_rate       = $3::numeric,
              inayat_sale_amount     = $4::numeric,
              rate_with_inayat       = $5::numeric,
              actual_sales_amount    = $6::numeric,
              displayed_sales_amount = $7::numeric,
              updated_at = now()
        WHERE id = $1::bigint`,
      item.id,
      result.actualRate,
      result.inayatRate,
      result.inayatAmount,
      result.rateWithInayat,
      result.actualAmount,
      result.displayedAmount
    );
  }

  const totals = computeBillTotals(computed);
  const salesRows = await client.$queryRawUnsafe(
    `SELECT COALESCE(SUM(
              CASE WHEN payment_type = 'credit'
                   THEN displayed_sales_amount ELSE 0 END
            ), 0)::text AS credit_sales_total,
            COALESCE(SUM(
              CASE WHEN payment_type IS DISTINCT FROM 'credit'
                   THEN displayed_sales_amount ELSE 0 END
            ), 0)::text AS cash_sales_total,
            COALESCE(SUM(
              CASE WHEN lower(btrim(unit)) IN ('nag', 'nags')
                   THEN quantity ELSE 0 END
            ), 0)::text AS nags_sold_total
       FROM bill_items
      WHERE bill_id = $1::bigint`,
    billId
  );
  const cashSalesTotal = new Decimal(salesRows[0].cash_sales_total);
  const creditSalesTotal = new Decimal(salesRows[0].credit_sales_total);
  if (!cashSalesTotal.plus(creditSalesTotal).eq(totals.displayed_sales_total)) {
    throw new Error("Cash and credit sales totals do not match displayed sales total");
  }

  await client.$executeRawUnsafe(
    `UPDATE bills
        SET actual_sales_total    = $2::numeric,
            inayat_sale_total     = $3::numeric,
            displayed_sales_total = $4::numeric,
            gross_amount          = $4::numeric,
            cash_sales_total      = $5::numeric,
            credit_sales_total    = $6::numeric,
            nags_sold_total       = $7::numeric,
            laaga_amount          = $8::numeric,
            updated_at = now()
      WHERE id = $1::bigint`,
    billId,
    totals.actual_sales_total,
    totals.inayat_sale_total,
    totals.displayed_sales_total,
    bill.vehicle_id ? "0.00" : cashSalesTotal.toFixed(2),
    creditSalesTotal.toFixed(2),
    new Decimal(salesRows[0].nags_sold_total).toFixed(2),
    laagaAmount
  );

  const deductionBase = commissionBase(
    totals.actual_sales_total,
    totals.displayed_sales_total,
    INAYAT_CONFIG.COMMISSION_BASIS
  );

  await client.$executeRawUnsafe(
    `UPDATE bill_deductions d
        SET amount = CASE d.calc_method
                       WHEN 'percent' THEN round($2::numeric * d.value / 100, 2)
                       ELSE round(d.value, 2)
                     END,
            updated_at = now()
      WHERE d.bill_id = $1::bigint`,
    billId,
    deductionBase
  );

  const rows = await client.$queryRawUnsafe(
    `UPDATE bills b
        SET total_deductions = COALESCE(
              (SELECT SUM(amount) FROM bill_deductions WHERE bill_id = b.id), 0
            ),
            net_amount = b.displayed_sales_total - COALESCE(
              (SELECT SUM(amount) FROM bill_deductions WHERE bill_id = b.id), 0
            ),
            updated_at = now()
      WHERE b.id = $1::bigint
      RETURNING gross_amount::text AS gross_amount,
                actual_sales_total::text AS actual_sales_total,
                inayat_sale_total::text AS inayat_sale_total,
                displayed_sales_total::text AS displayed_sales_total,
                cash_sales_total::text AS cash_sales_total,
                credit_sales_total::text AS credit_sales_total,
                nags_sold_total::text AS nags_sold_total,
                laaga_enabled,
                laaga_rate::text AS laaga_rate,
                laaga_unit,
                laaga_amount::text AS laaga_amount,
                total_deductions::text AS total_deductions,
                net_amount::text AS net_amount`,
    billId
  );
  return rows[0] ?? null;
}

module.exports = { recalculateBill };
