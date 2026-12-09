function buildWhere(filters, { includeDirection = true } = {}) {
  const params = [];
  const conditions = [];

  if (filters.traderId) {
    params.push(filters.traderId);
    conditions.push(`d.trader_id = $${params.length}::bigint`);
  }
  if (includeDirection && filters.direction) {
    params.push(filters.direction);
    conditions.push(`d.direction = $${params.length}`);
  }
  if (filters.from) {
    params.push(filters.from);
    conditions.push(`d.bill_date >= $${params.length}::date`);
  }
  if (filters.to) {
    params.push(filters.to);
    conditions.push(`d.bill_date <= $${params.length}::date`);
  }
  if (filters.search) {
    params.push(`%${filters.search}%`);
    const term = `$${params.length}`;
    conditions.push(
      `(d.bill_no ILIKE ${term}
        OR d.trader_name ILIKE ${term}
        OR d.trader_code ILIKE ${term})`
    );
  }
  if (filters.status) {
    if (filters.status === "overdue") {
      conditions.push("d.is_overdue = true");
    } else {
      params.push(filters.status);
      conditions.push(`d.status = $${params.length}`);
    }
  }

  return {
    params,
    where: conditions.length ? `WHERE ${conditions.join(" AND ")}` : "",
  };
}

async function list(db, filters) {
  const { params, where } = buildWhere(filters);
  const offset = (filters.page - 1) * filters.limit;

  const countRows = await db.$queryRawUnsafe(
    `SELECT COUNT(*)::int AS total
       FROM v_bill_dues d
       ${where}`,
    ...params
  );

  const rows = await db.$queryRawUnsafe(
    `SELECT d.id::text AS id,
            d.bill_id::text AS bill_id,
            d.bill_no,
            d.bill_date::text AS bill_date,
            d.bill_status,
            d.trader_id::text AS trader_id,
            d.trader_code,
            d.trader_name,
            d.direction,
            d.gross_amount::text AS gross_amount,
            d.total_deductions::text AS total_deductions,
            d.net_amount::text AS net_amount,
            d.original_amount::text AS original_amount,
            d.paid_amount::text AS paid_amount,
            d.outstanding_amount::text AS outstanding_amount,
            d.status,
            d.due_date::text AS due_date,
            d.is_overdue,
            d.created_at,
            d.updated_at
       FROM v_bill_dues d
       ${where}
      ORDER BY d.bill_date DESC, d.id DESC
      LIMIT $${params.length + 1}::int OFFSET $${params.length + 2}::int`,
    ...params,
    filters.limit,
    offset
  );

  return { rows, total: countRows[0]?.total ?? 0 };
}

async function summary(db, filters) {
  const { params, where } = buildWhere(filters, { includeDirection: false });
  const withVoidFilter = where
    ? `${where} AND d.status <> 'void'`
    : "WHERE d.status <> 'void'";

  const rows = await db.$queryRawUnsafe(
    `SELECT round(COALESCE(SUM(CASE WHEN d.direction = 'payable_to_trader'
                                     THEN d.outstanding_amount ELSE 0 END), 0), 2)::text AS payable,
            round(COALESCE(SUM(CASE WHEN d.direction = 'receivable_from_trader'
                                     THEN d.outstanding_amount ELSE 0 END), 0), 2)::text AS receivable,
            COUNT(*) FILTER (WHERE d.direction = 'payable_to_trader')::int AS payable_count,
            COUNT(*) FILTER (WHERE d.direction = 'receivable_from_trader')::int AS receivable_count
       FROM v_bill_dues d
       ${withVoidFilter}`,
    ...params
  );

  return (
    rows[0] ?? {
      payable: "0.00",
      receivable: "0.00",
      payable_count: 0,
      receivable_count: 0,
    }
  );
}

module.exports = { list, summary };
