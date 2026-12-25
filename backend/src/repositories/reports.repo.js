const { readSettings } = require("./settings.repo");
const { soldLine } = require("./salesFilter");
const RANGE_FILTER = `($1::date IS NULL OR {date_column} >= $1::date)
  AND ($2::date IS NULL OR {date_column} <= $2::date)`;

const DAILY_CASH_CTES = `
  WITH journal_cash AS (
    SELECT je.entry_date,
           CASE
             WHEN je.source_type = 'bill'
              AND b.vehicle_id IS NOT NULL
              AND jl.entry_component = 'CASH_SALES'
             THEN jl.debit ELSE 0
           END AS naqad_receipts,
           CASE
             WHEN jl.debit > 0
              AND NOT (
                je.source_type = 'bill'
                AND b.vehicle_id IS NOT NULL
                AND jl.entry_component = 'CASH_SALES'
              )
             THEN jl.debit ELSE 0
           END AS other_receipts,
           CASE WHEN jl.credit > 0 THEN jl.credit ELSE 0 END AS payments,
           0::numeric AS expenses,
           0::numeric AS cash_sales_lines
      FROM journal_lines jl
      JOIN journal_entries je ON je.id = jl.entry_id
      JOIN accounts a ON a.id = jl.account_id
      LEFT JOIN bills b
        ON je.source_type = 'bill' AND b.id = je.source_id
      LEFT JOIN payments p
        ON je.source_type = 'payment' AND p.id = je.source_id
     WHERE a.code = '1000'
       AND je.kind = 'post'
       AND (je.source_type <> 'bill' OR b.status = 'confirmed')
       AND (je.source_type <> 'payment' OR p.status = 'posted')
  ),
  manual_cash_expenses AS (
    SELECT ee.entry_date,
           0::numeric AS naqad_receipts,
           0::numeric AS other_receipts,
           0::numeric AS payments,
           CASE WHEN ee.is_reversal THEN -ee.amount ELSE ee.amount END AS expenses,
           0::numeric AS cash_sales_lines
      FROM expense_entries ee
     WHERE ee.source_type = 'manual'
       AND ee.payment_method = 'cash'
       AND (
         ee.vehicle_id IS NULL
         OR EXISTS (
           SELECT 1
             FROM bills b
            WHERE b.vehicle_id = ee.vehicle_id
              AND b.status = 'confirmed'
         )
       )
  ),
  bill_cash_lines AS (
    SELECT b.bill_date AS entry_date,
           0::numeric AS naqad_receipts,
           0::numeric AS other_receipts,
           0::numeric AS payments,
           0::numeric AS expenses,
           COALESCE(SUM(bi.displayed_sales_amount), 0) AS cash_sales_lines
      FROM bills b
      JOIN v_bill_sales_lines bi ON bi.bill_id = b.id AND ${soldLine}
     WHERE b.status = 'confirmed'
       AND b.vehicle_id IS NOT NULL
       AND bi.payment_type = 'cash'
     GROUP BY b.bill_date
  ),
  movement_rows AS (
    SELECT * FROM journal_cash
    UNION ALL
    SELECT * FROM manual_cash_expenses
    UNION ALL
    SELECT * FROM bill_cash_lines
  ),
  daily AS (
    SELECT entry_date,
           SUM(naqad_receipts) AS naqad_receipts,
           SUM(other_receipts) AS other_receipts,
           SUM(payments) AS payments,
           SUM(expenses) AS expenses,
           SUM(cash_sales_lines) AS cash_sales_lines
      FROM movement_rows
     GROUP BY entry_date
  )
`;

function rangeParams({ from, to }) {
  return [from ?? null, to ?? null];
}

function rangeFilter(column) {
  return RANGE_FILTER.replaceAll("{date_column}", column);
}

async function dailySales(db, { from, to }) {
  return db.$queryRawUnsafe(
    `SELECT b.id::text AS bill_id,
            b.bill_no,
            b.bill_date::text AS bill_date,
            b.status,
            b.gross_amount::text AS gross_amount,
            b.displayed_sales_total::text AS displayed_sales_total,
            b.cash_sales_total::text AS cash_sales_total,
            b.credit_sales_total::text AS credit_sales_total,
            b.nags_sold_total::text AS nags_sold_total,
            b.trader_id::text AS trader_id,
            t.name AS trader_name,
            b.vehicle_id::text AS vehicle_id,
            v.vehicle_number,
            v.marka AS vehicle_marka,
            bi.id::text AS item_id,
            bi.sale_rate::text AS sale_rate,
            CASE WHEN b.vehicle_id IS NOT NULL
                 THEN (b.cash_sales_total + b.credit_sales_total)::text END AS sales_total,
            bi.product_id::text AS product_id,
            bi.item_name,
            bi.unit,
            bi.quantity::text AS quantity,
            bi.displayed_sales_amount::text AS displayed_sales_amount,
            CASE
              WHEN bi.payment_type::text IN ('cash', 'credit')
                THEN bi.payment_type::text
              WHEN COALESCE(bi.purchaser_id, b.purchaser_id) IS NOT NULL
                THEN 'credit'
              ELSE 'cash'
            END AS payment_type,
            COALESCE(bi.purchaser_id, b.purchaser_id)::text AS purchaser_id,
            p.name AS purchaser_name
       FROM bills b
       JOIN traders t ON t.id = b.trader_id
       LEFT JOIN vehicles v ON v.id = b.vehicle_id
       LEFT JOIN v_bill_sales_lines bi ON bi.bill_id = b.id AND ${soldLine}
       LEFT JOIN purchasers p
         ON p.id = COALESCE(bi.purchaser_id, b.purchaser_id)
      WHERE b.status = 'confirmed'
        AND (b.vehicle_id IS NULL OR bi.id IS NOT NULL)
        AND b.bill_date >= $1::date
        AND b.bill_date <= $2::date
      ORDER BY b.bill_date, v.vehicle_number NULLS LAST, b.bill_no, bi.id`,
    from,
    to
  );
}

const VEHICLE_SAAFII_CTES = `
  WITH active_bills AS (
    SELECT b.id AS bill_id, b.bill_no, b.bill_date,
           b.gross_amount, b.total_deductions, b.net_amount,
           b.vehicle_id, v.vehicle_number, v.marka AS vehicle_marka,
           b.trader_id, t.name AS trader_name
      FROM bills b
      JOIN vehicles v ON v.id = b.vehicle_id
      JOIN traders t ON t.id = b.trader_id
     WHERE b.status = 'confirmed'
       AND b.vehicle_id IS NOT NULL
       AND ${rangeFilter("b.bill_date")}
  ),
  bill_deduction_totals AS (
    SELECT d.bill_id,
           SUM(CASE WHEN a.code = '4100' THEN d.amount ELSE 0 END) AS commission
      FROM bill_deductions d
      JOIN deduction_types dt ON dt.id = d.deduction_type_id
      JOIN accounts a ON a.id = dt.account_id
      JOIN active_bills b ON b.bill_id = d.bill_id
     GROUP BY d.bill_id
  ),
  vehicle_expense_totals AS (
    SELECT ee.vehicle_id,
           SUM(CASE WHEN ee.is_reversal THEN -ee.amount ELSE ee.amount END) AS expenses
      FROM expense_entries ee
     WHERE ee.vehicle_id IS NOT NULL
       AND ee.source_type = 'manual'
       AND ${rangeFilter("ee.entry_date")}
     GROUP BY ee.vehicle_id
  ),
  report_rows AS (
    SELECT b.bill_date::text AS entry_date,
           b.bill_id::text AS bill_id,
           b.bill_no,
           b.vehicle_id::text AS vehicle_id,
           b.vehicle_number,
           b.vehicle_marka,
           b.trader_id::text AS trader_id,
           b.trader_name,
           b.gross_amount::text AS gross,
           COALESCE(d.commission, 0)::text AS commission,
           (b.total_deductions - COALESCE(d.commission, 0))::text AS other_deductions,
           COALESCE(e.expenses, 0)::text AS vehicle_expenses,
           b.total_deductions::text AS total_deductions,
           b.net_amount::text AS saafi
      FROM active_bills b
      LEFT JOIN bill_deduction_totals d ON d.bill_id = b.bill_id
      LEFT JOIN vehicle_expense_totals e ON e.vehicle_id = b.vehicle_id
  )
`;

async function vehicleExpenseSaafi(db, { from, to }) {
  const params = rangeParams({ from, to });
  const rows = await db.$queryRawUnsafe(
    `${VEHICLE_SAAFII_CTES}
     SELECT * FROM report_rows
      ORDER BY entry_date, vehicle_number, bill_no`,
    ...params
  );
  const totalsRows = await db.$queryRawUnsafe(
    `${VEHICLE_SAAFII_CTES}
     SELECT COUNT(*)::int AS bill_count,
            COALESCE(round(SUM(gross::numeric), 2), 0)::text AS gross,
            COALESCE(round(SUM(commission::numeric), 2), 0)::text AS commission,
            COALESCE(round(SUM(other_deductions::numeric), 2), 0)::text AS other_deductions,
            COALESCE(round(SUM(vehicle_expenses::numeric), 2), 0)::text AS vehicle_expenses,
            COALESCE(round(SUM(total_deductions::numeric), 2), 0)::text AS total_deductions,
            COALESCE(round(SUM(saafi::numeric), 2), 0)::text AS saafi
       FROM report_rows`,
    ...params
  );
  return {
    from: from ?? null,
    to: to ?? null,
    totals: totalsRows[0],
    rows,
  };
}

async function dailyCash(db, { from, to }) {
  const params = rangeParams({ from, to });
  const rows = await db.$queryRawUnsafe(
    `${DAILY_CASH_CTES},
     opening AS (
       SELECT CASE WHEN $1::date IS NULL THEN 0
                   ELSE COALESCE(SUM(
                     naqad_receipts + other_receipts - payments - expenses
                   ) FILTER (WHERE entry_date < $1::date), 0)
              END AS balance
         FROM daily
     ),
     selected_days AS (
       SELECT *
         FROM daily
        WHERE ${rangeFilter("entry_date")}
     )
     SELECT d.entry_date::text AS entry_date,
            round(d.naqad_receipts, 2)::text AS naqad_receipts,
            round(d.other_receipts, 2)::text AS other_receipts,
            round(d.payments, 2)::text AS payments,
            round(d.expenses, 2)::text AS expenses,
            round(d.naqad_receipts + d.other_receipts, 2)::text AS cash_in,
            round(d.payments + d.expenses, 2)::text AS cash_out,
            round(d.naqad_receipts + d.other_receipts - d.payments - d.expenses, 2)::text AS net_movement,
            round(d.cash_sales_lines, 2)::text AS cash_sales_lines,
            (round(d.naqad_receipts, 2) = round(d.cash_sales_lines, 2)) AS naqad_reconciled,
            round(o.balance + COALESCE(
              SUM(d.naqad_receipts + d.other_receipts - d.payments - d.expenses)
              OVER (ORDER BY d.entry_date ROWS BETWEEN UNBOUNDED PRECEDING AND 1 PRECEDING),
              0
            ), 2)::text AS opening_balance,
            round(o.balance + SUM(
              d.naqad_receipts + d.other_receipts - d.payments - d.expenses
            ) OVER (ORDER BY d.entry_date ROWS BETWEEN UNBOUNDED PRECEDING AND CURRENT ROW), 2)::text
              AS closing_balance
       FROM selected_days d
       CROSS JOIN opening o
      ORDER BY d.entry_date`,
    ...params
  );

  const summaryRows = await db.$queryRawUnsafe(
    `${DAILY_CASH_CTES}
     SELECT COALESCE(round(SUM(naqad_receipts) FILTER (WHERE ${rangeFilter("entry_date")}), 2), 0)::text AS naqad_receipts,
            COALESCE(round(SUM(other_receipts) FILTER (WHERE ${rangeFilter("entry_date")}), 2), 0)::text AS other_receipts,
            COALESCE(round(SUM(payments) FILTER (WHERE ${rangeFilter("entry_date")}), 2), 0)::text AS payments,
            COALESCE(round(SUM(expenses) FILTER (WHERE ${rangeFilter("entry_date")}), 2), 0)::text AS expenses,
            COALESCE(round(SUM(naqad_receipts + other_receipts) FILTER (WHERE ${rangeFilter("entry_date")}), 2), 0)::text AS cash_in,
            COALESCE(round(SUM(payments + expenses) FILTER (WHERE ${rangeFilter("entry_date")}), 2), 0)::text AS cash_out,
            COALESCE(round(SUM(naqad_receipts + other_receipts - payments - expenses)
              FILTER (WHERE ${rangeFilter("entry_date")}), 2), 0)::text AS net_movement,
            COALESCE(round(SUM(cash_sales_lines) FILTER (WHERE ${rangeFilter("entry_date")}), 2), 0)::text AS cash_sales_lines,
            CASE WHEN $1::date IS NULL THEN '0.00'
                 ELSE COALESCE(round(SUM(
                   naqad_receipts + other_receipts - payments - expenses
                 ) FILTER (WHERE entry_date < $1::date), 2), 0)::text
            END AS opening_balance,
            COALESCE(round(SUM(
              naqad_receipts + other_receipts - payments - expenses
            ) FILTER (WHERE $2::date IS NULL OR entry_date <= $2::date), 2), 0)::text
              AS closing_balance,
            (COALESCE(round(SUM(naqad_receipts) FILTER (WHERE ${rangeFilter("entry_date")}), 2), 0) =
             COALESCE(round(SUM(cash_sales_lines) FILTER (WHERE ${rangeFilter("entry_date")}), 2), 0))
              AS naqad_reconciled
       FROM daily`,
    ...params
  );
  const totals = summaryRows[0];
  return {
    from: from ?? null,
    to: to ?? null,
    opening_balance: totals.opening_balance,
    closing_balance: totals.closing_balance,
    totals,
    rows,
  };
}

async function getSettings(db) {
  const { cycle_start_weekday } = await readSettings(db);
  return { cycle_start_weekday };
}

async function updateCycleStartWeekday(db, weekday) {
  const rows = await db.$queryRawUnsafe(
    `INSERT INTO stock_settings (id, cycle_start_weekday) VALUES (TRUE, $1::smallint)
      ON CONFLICT (id) DO UPDATE SET cycle_start_weekday = EXCLUDED.cycle_start_weekday, updated_at = now()
      RETURNING cycle_start_weekday::int AS cycle_start_weekday`,
    weekday
  );
  return rows[0];
}

async function reconciliationRows(db, { from, to }) {
  // Group bills and payments separately: multiple payments must not multiply a bill.
  const traders = await db.$queryRawUnsafe(
    `WITH activity AS (
       SELECT b.bill_date AS day, b.trader_id,
              CASE WHEN b.direction='payable_to_trader' THEN b.gross_amount ELSE 0 END AS gross,
              CASE WHEN b.direction='payable_to_trader' THEN b.total_deductions ELSE 0 END AS deductions,
              CASE WHEN b.direction='payable_to_trader' THEN b.net_amount ELSE 0 END AS payable,
              CASE WHEN b.direction='receivable_from_trader' THEN b.net_amount ELSE 0 END AS receivable,
              0::numeric AS received, 0::numeric AS paid
         FROM bills b WHERE b.status='confirmed' AND b.bill_date BETWEEN $1::date AND $2::date
       UNION ALL
       SELECT p.payment_date, p.trader_id, 0, 0, 0, 0,
              CASE WHEN p.direction='receivable_from_trader' THEN p.amount ELSE 0 END,
              CASE WHEN p.direction='payable_to_trader' THEN p.amount ELSE 0 END
         FROM payments p
        WHERE p.status='posted' AND p.payment_date BETWEEN $1::date AND $2::date
     )
     SELECT day::text AS day, t.id::text AS id, t.name, t.trader_code AS code,
            sum(gross)::text AS gross, sum(deductions)::text AS deductions,
            sum(payable)::text AS payable, sum(receivable)::text AS receivable,
            sum(received)::text AS received, sum(paid)::text AS paid
       FROM activity JOIN traders t ON t.id=activity.trader_id
      GROUP BY t.id, day ORDER BY t.name, t.id, day`, from, to
  );

  // Carry all prior activity as one opening row per buyer. Linked bill payments
  // reduce the buyer balance too, but cash is already counted under traders.
  const buyers = await db.$queryRawUnsafe(
    `WITH activity AS (
       SELECT l.purchaser_id,
              CASE WHEN l.entry_date >= $1::date THEN l.entry_date END AS day,
              l.debit - l.credit AS movement,
              CASE WHEN l.entry_type='sale' AND NOT l.is_reversal AND b.status='confirmed'
                   THEN l.debit ELSE 0 END AS sales,
              CASE WHEN l.source_type='receipt' AND NOT l.is_reversal THEN l.credit ELSE 0 END AS recovery,
              CASE WHEN l.source_type='bill_payment' AND NOT l.is_reversal AND p.status='posted'
                   THEN l.credit ELSE 0 END AS linked
         FROM purchaser_ledger_entries l
         LEFT JOIN bills b ON b.id=l.bill_id
         LEFT JOIN payments p ON l.source_type='bill_payment' AND p.id=l.source_id
        WHERE l.entry_date <= $2::date
     )
     SELECT day::text AS day, buyer.id::text AS id, buyer.name, buyer.code,
            sum(movement)::text AS movement, sum(sales)::text AS sales,
            sum(recovery)::text AS recovery, sum(linked)::text AS linked
       FROM activity JOIN purchasers buyer ON buyer.id=activity.purchaser_id
      GROUP BY buyer.id, day
     HAVING day IS NOT NULL OR sum(movement) <> 0
      ORDER BY buyer.name, buyer.id, day NULLS FIRST`, from, to
  );
  return { traders, buyers };
}

module.exports = {
  reconciliationRows,
  dailySales,
  vehicleExpenseSaafi,
  dailyCash,
  getSettings,
  updateCycleStartWeekday,
};
