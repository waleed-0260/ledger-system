async function openingBalance(db, from) {
  if (!from) return "0.00";
  const rows = await db.$queryRawUnsafe(
    `SELECT round(COALESCE(SUM(cash_in - cash_out), 0), 2)::text AS balance
       FROM v_cash_book_lines
      WHERE entry_date < $1::date`,
    from
  );
  return rows[0]?.balance ?? "0.00";
}

function rangeFilters({ from, to }, prefix = "") {
  const params = [];
  const filters = [];

  if (from) {
    params.push(from);
    filters.push(`${prefix}entry_date >= $${params.length}::date`);
  }
  if (to) {
    params.push(to);
    filters.push(`${prefix}entry_date <= $${params.length}::date`);
  }

  return { params, filters };
}

async function linesPage(db, { from, to, page, limit }) {
  const { params, filters } = rangeFilters({ from, to });
  const where = filters.length ? `WHERE ${filters.join(" AND ")}` : "";

  const totalsRows = await db.$queryRawUnsafe(
    `SELECT COUNT(*)::int AS total,
            round(COALESCE(SUM(cash_in), 0), 2)::text  AS cash_in,
            round(COALESCE(SUM(cash_out), 0), 2)::text AS cash_out
       FROM v_cash_book_lines
       ${where}`,
    ...params
  );

  const offset = (page - 1) * limit;
  const rows = await db.$queryRawUnsafe(
    `SELECT line_id::text AS line_id,
            entry_id::text AS entry_id,
            entry_no,
            entry_date::text AS entry_date,
            source_type,
            payment_id::text AS payment_id,
            payment_no,
            bill_id::text AS bill_id,
            direction,
            trader_id::text AS trader_id,
            trader_name,
            reference,
            description,
            cash_in::text AS cash_in,
            cash_out::text AS cash_out,
            running_balance::text AS running_balance
       FROM v_cash_book_lines
       ${where}
       ORDER BY entry_date ASC, entry_id ASC, line_id ASC
       LIMIT $${params.length + 1}::int OFFSET $${params.length + 2}::int`,
    ...params,
    limit,
    offset
  );

  return {
    rows,
    total: totalsRows[0]?.total ?? 0,
    totals: {
      cash_in: totalsRows[0]?.cash_in ?? "0.00",
      cash_out: totalsRows[0]?.cash_out ?? "0.00",
    },
  };
}

async function dailyRows(db, { from, to }) {
  const { params, filters } = rangeFilters({ from, to });
  const where = filters.length ? `WHERE ${filters.join(" AND ")}` : "";

  return db.$queryRawUnsafe(
    `SELECT entry_date::text AS entry_date,
            cash_in::text AS cash_in,
            cash_out::text AS cash_out,
            net_movement::text AS net_movement,
            closing_balance::text AS closing_balance
       FROM v_daily_cash_book
       ${where}
       ORDER BY entry_date ASC`,
    ...params
  );
}

module.exports = { openingBalance, linesPage, dailyRows };
