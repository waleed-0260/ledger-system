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
      JOIN bill_items bi ON bi.bill_id = b.id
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
  const params = rangeParams({ from, to });
  const rows = await db.$queryRawUnsafe(
    `WITH active_bills AS (
       SELECT b.id AS bill_id, b.bill_no, b.bill_date, b.purchaser_id AS bill_purchaser_id,
              b.gross_amount, b.vehicle_id, b.trader_id,
              b.cash_sales_total, b.credit_sales_total, b.nags_sold_total,
              v.vehicle_number, v.marka AS vehicle_marka, t.name AS trader_name
         FROM bills b
         JOIN vehicles v ON v.id = b.vehicle_id
         JOIN traders t ON t.id = b.trader_id
        WHERE b.status = 'confirmed'
          AND b.vehicle_id IS NOT NULL
          AND ${rangeFilter("b.bill_date")}
     ),
     classified_sales AS (
       SELECT b.*,
              CASE
                WHEN bi.payment_type::text IN ('cash', 'credit')
                  THEN bi.payment_type::text
                WHEN COALESCE(bi.purchaser_id, b.bill_purchaser_id) IS NOT NULL
                  THEN 'credit'
                ELSE 'cash'
              END AS payment_type,
              CASE
                WHEN bi.payment_type::text = 'cash' THEN NULL
                WHEN bi.payment_type::text = 'credit'
                  THEN COALESCE(bi.purchaser_id, b.bill_purchaser_id)
                ELSE COALESCE(bi.purchaser_id, b.bill_purchaser_id)
              END AS purchaser_id,
              bi.quantity,
              bi.unit,
              bi.displayed_sales_amount
         FROM active_bills b
         JOIN bill_items bi ON bi.bill_id = b.bill_id
     )
     SELECT s.bill_date::text AS entry_date,
            s.bill_id::text AS bill_id,
            s.bill_no,
            s.vehicle_id::text AS vehicle_id,
            s.vehicle_number,
            s.vehicle_marka,
            s.trader_id::text AS trader_id,
            s.trader_name,
            s.payment_type,
            s.purchaser_id::text AS purchaser_id,
            CASE WHEN s.payment_type = 'cash'
                 THEN 'Naqad'
                 ELSE COALESCE(p.name, 'Unknown purchaser')
            END AS purchaser_name,
            p.code AS purchaser_code,
            COALESCE(SUM(
              CASE WHEN lower(btrim(s.unit)) IN ('nag', 'nags')
                   THEN s.quantity ELSE 0 END
            ), 0)::text AS nags,
            COALESCE(SUM(s.displayed_sales_amount), 0)::text AS displayed_amount,
            s.gross_amount::text AS bill_gross
       FROM classified_sales s
       LEFT JOIN purchasers p ON p.id = s.purchaser_id
      GROUP BY s.bill_date, s.bill_id, s.bill_no, s.vehicle_id,
               s.vehicle_number, s.vehicle_marka, s.trader_id, s.trader_name,
               s.payment_type, s.purchaser_id, p.name, p.code, s.gross_amount
      ORDER BY s.bill_date, s.vehicle_number, s.bill_no,
               s.payment_type, purchaser_name, s.purchaser_id`,
    ...params
  );

  const daily = await db.$queryRawUnsafe(
    `WITH active_bills AS (
       SELECT b.id, b.bill_date, b.gross_amount,
              b.cash_sales_total, b.credit_sales_total, b.nags_sold_total
         FROM bills b
        WHERE b.status = 'confirmed'
          AND b.vehicle_id IS NOT NULL
          AND ${rangeFilter("b.bill_date")}
     ),
     item_totals AS (
       SELECT bi.bill_id,
              SUM(bi.displayed_sales_amount) AS displayed_total
         FROM bill_items bi
         JOIN active_bills b ON b.id = bi.bill_id
        GROUP BY bi.bill_id
     )
     SELECT b.bill_date::text AS entry_date,
            COUNT(*)::int AS bill_count,
            round(SUM(b.gross_amount), 2)::text AS khasra_total,
            round(SUM(COALESCE(i.displayed_total, 0)), 2)::text AS sales_lines_total,
            round(SUM(b.cash_sales_total), 2)::text AS cash_total,
            round(SUM(b.credit_sales_total), 2)::text AS credit_total,
            round(SUM(b.nags_sold_total), 3)::text AS nags_total,
            (round(SUM(b.gross_amount), 2) =
             round(SUM(COALESCE(i.displayed_total, 0)), 2)
             AND round(SUM(b.gross_amount), 2) =
                 round(SUM(b.cash_sales_total + b.credit_sales_total), 2))
              AS reconciled
       FROM active_bills b
       LEFT JOIN item_totals i ON i.bill_id = b.id
      GROUP BY b.bill_date
      ORDER BY b.bill_date`,
    ...params
  );

  return { from: from ?? null, to: to ?? null, daily, rows };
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

module.exports = { dailySales, vehicleExpenseSaafi, dailyCash };
