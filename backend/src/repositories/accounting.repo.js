async function traderLedgerPage(db, traderId, { from, to, search, page, limit }) {
  const params = [traderId];
  const filters = ["vl.trader_id = $1::bigint"];

  if (from) {
    params.push(from);
    filters.push(`vl.entry_date >= $${params.length}::date`);
  }
  if (to) {
    params.push(to);
    filters.push(`vl.entry_date <= $${params.length}::date`);
  }
  if (search) {
    params.push(`%${search}%`);
    const term = `$${params.length}`;
    filters.push(
      `(vl.entry_no ILIKE ${term}
        OR COALESCE(vl.description, '') ILIKE ${term}
        OR vl.account_code ILIKE ${term}
        OR vl.account_name ILIKE ${term}
        OR COALESCE(b.bill_no, '') ILIKE ${term})`
    );
  }

  const where = filters.join(" AND ");
  const source = `FROM v_trader_ledger vl
       JOIN journal_entries je ON je.id = vl.entry_id
       LEFT JOIN bills b ON je.source_type = 'bill' AND b.id = je.source_id`;

  const totalsRows = await db.$queryRawUnsafe(
    `SELECT COUNT(*)::int AS total,
            round(COALESCE(SUM(vl.debit), 0), 2)::text AS total_debit,
            round(COALESCE(SUM(vl.credit), 0), 2)::text AS total_credit
       ${source}
      WHERE ${where}`,
    ...params
  );

  const offset = (page - 1) * limit;
  const rows = await db.$queryRawUnsafe(
    `SELECT vl.trader_id::text AS trader_id,
            vl.entry_date::text AS entry_date,
            vl.entry_id::text AS entry_id,
            vl.entry_no,
            vl.line_id::text AS line_id,
            vl.account_code,
            vl.account_name,
            vl.description,
            vl.debit::text AS debit,
            vl.credit::text AS credit,
            vl.running_balance::text AS running_balance,
            vl.entry_component,
            vl.is_memo,
            vl.memo_amount::text AS memo_amount,
            je.source_type,
            CASE WHEN je.source_type = 'bill' THEN je.source_id::text END AS bill_id,
            b.bill_no
       ${source}
      WHERE ${where}
      ORDER BY vl.entry_date ASC, vl.entry_id ASC, vl.line_id ASC
      LIMIT $${params.length + 1}::int OFFSET $${params.length + 2}::int`,
    ...params,
    limit,
    offset
  );

  return {
    rows,
    total: totalsRows[0]?.total ?? 0,
    totals: {
      debit: totalsRows[0]?.total_debit ?? "0.00",
      credit: totalsRows[0]?.total_credit ?? "0.00",
    },
  };
}

async function traderOpeningBalance(db, traderId, from) {
  if (!from) return "0.00";
  const rows = await db.$queryRawUnsafe(
    `SELECT round(COALESCE(SUM(credit - debit), 0), 2)::text AS balance
       FROM v_trader_ledger
      WHERE trader_id = $1::bigint
        AND entry_date < $2::date`,
    traderId,
    from
  );
  return rows[0]?.balance ?? "0.00";
}

async function traderClosingBalance(db, traderId, to) {
  const rows = await db.$queryRawUnsafe(
    `SELECT round(COALESCE(SUM(credit - debit), 0), 2)::text AS balance
       FROM v_trader_ledger
      WHERE trader_id = $1::bigint
        AND ($2::date IS NULL OR entry_date <= $2::date)`,
    traderId,
    to ?? null
  );
  return rows[0]?.balance ?? "0.00";
}

async function generalLedgerPage(db, accountId, { from, to, search, page, limit }) {
  const params = [accountId];
  const filters = ["gl.account_id = $1::bigint"];

  if (from) {
    params.push(from);
    filters.push(`gl.entry_date >= $${params.length}::date`);
  }
  if (to) {
    params.push(to);
    filters.push(`gl.entry_date <= $${params.length}::date`);
  }
  if (search) {
    params.push(`%${search}%`);
    const term = `$${params.length}`;
    filters.push(
      `(gl.entry_no ILIKE ${term}
        OR COALESCE(gl.description, '') ILIKE ${term}
        OR COALESCE(b.bill_no, '') ILIKE ${term})`
    );
  }

  const where = filters.join(" AND ");
  const source = `FROM v_general_ledger gl
       JOIN journal_entries je ON je.id = gl.entry_id
       LEFT JOIN bills b ON je.source_type = 'bill' AND b.id = je.source_id`;

  const totalsRows = await db.$queryRawUnsafe(
    `SELECT COUNT(*)::int AS total,
            round(COALESCE(SUM(gl.debit), 0), 2)::text AS total_debit,
            round(COALESCE(SUM(gl.credit), 0), 2)::text AS total_credit
       ${source}
      WHERE ${where}`,
    ...params
  );

  const offset = (page - 1) * limit;
  const rows = await db.$queryRawUnsafe(
    `SELECT gl.account_id::text AS account_id,
            gl.account_code,
            gl.account_name,
            gl.account_type,
            gl.entry_date::text AS entry_date,
            gl.entry_id::text AS entry_id,
            gl.entry_no,
            gl.line_id::text AS line_id,
            gl.description,
            gl.debit::text AS debit,
            gl.credit::text AS credit,
            gl.running_debit_minus_credit::text AS running_debit_minus_credit,
            gl.entry_component,
            gl.is_memo,
            gl.memo_amount::text AS memo_amount,
            je.source_type,
            CASE WHEN je.source_type = 'bill' THEN je.source_id::text END AS bill_id,
            b.bill_no
       ${source}
      WHERE ${where}
      ORDER BY gl.entry_date ASC, gl.entry_id ASC, gl.line_id ASC
      LIMIT $${params.length + 1}::int OFFSET $${params.length + 2}::int`,
    ...params,
    limit,
    offset
  );

  return {
    rows,
    total: totalsRows[0]?.total ?? 0,
    totals: {
      debit: totalsRows[0]?.total_debit ?? "0.00",
      credit: totalsRows[0]?.total_credit ?? "0.00",
    },
  };
}

async function accountOpeningBalance(db, accountId, from) {
  if (!from) return "0.00";
  const rows = await db.$queryRawUnsafe(
    `SELECT round(COALESCE(SUM(debit - credit), 0), 2)::text AS balance
       FROM v_general_ledger
      WHERE account_id = $1::bigint
        AND entry_date < $2::date`,
    accountId,
    from
  );
  return rows[0]?.balance ?? "0.00";
}

async function accountClosingBalance(db, accountId, to) {
  const rows = await db.$queryRawUnsafe(
    `SELECT round(COALESCE(SUM(debit - credit), 0), 2)::text AS balance
       FROM v_general_ledger
      WHERE account_id = $1::bigint
        AND ($2::date IS NULL OR entry_date <= $2::date)`,
    accountId,
    to ?? null
  );
  return rows[0]?.balance ?? "0.00";
}

async function findJournalEntry(db, entryId) {
  const entries = await db.$queryRawUnsafe(
    `SELECT id::text AS id,
            entry_no,
            entry_date::text AS entry_date,
            source_type,
            source_id::text AS source_id,
            kind,
            reverses_entry_id::text AS reverses_entry_id,
            description,
            created_by::text AS created_by,
            created_at
       FROM journal_entries
      WHERE id = $1::bigint`,
    entryId
  );
  const entry = entries[0];
  if (!entry) return null;

  const lines = await db.$queryRawUnsafe(
    `SELECT jl.id::text AS id,
            jl.entry_id::text AS entry_id,
            jl.account_id::text AS account_id,
            a.code AS account_code,
            a.name AS account_name,
            jl.trader_id::text AS trader_id,
            jl.debit::text AS debit,
            jl.credit::text AS credit,
            jl.entry_component,
            jl.is_memo,
            jl.memo_amount::text AS memo_amount,
            jl.bill_id::text AS bill_id,
            jl.bill_item_id::text AS bill_item_id,
            jl.line_note
       FROM journal_lines jl
       JOIN accounts a ON a.id = jl.account_id
      WHERE jl.entry_id = $1::bigint
      ORDER BY jl.id ASC`,
    entryId
  );

  let bill = null;
  if (entry.source_type === "bill") {
    const bills = await db.$queryRawUnsafe(
      `SELECT id::text AS id, bill_no, trader_id::text AS trader_id
         FROM bills
        WHERE id = $1::bigint`,
      entry.source_id
    );
    bill = bills[0] ?? null;
  }

  return { ...entry, lines, bill };
}

async function trialBalanceRows(db, asOf) {
  return db.$queryRawUnsafe(
    `SELECT a.id::text AS account_id,
            a.code AS account_code,
            a.name AS account_name,
            a.type AS account_type,
            round(COALESCE(t.total_debit, 0), 2)::text AS total_debit,
            round(COALESCE(t.total_credit, 0), 2)::text AS total_credit
       FROM accounts a
       LEFT JOIN (
         SELECT jl.account_id,
                SUM(jl.debit)  AS total_debit,
                SUM(jl.credit) AS total_credit
           FROM journal_lines jl
           JOIN journal_entries je ON je.id = jl.entry_id
          WHERE ($1::date IS NULL OR je.entry_date <= $1::date)
          GROUP BY jl.account_id
       ) t ON t.account_id = a.id
      ORDER BY a.code ASC`,
    asOf ?? null
  );
}

module.exports = {
  traderLedgerPage,
  traderOpeningBalance,
  traderClosingBalance,
  generalLedgerPage,
  accountOpeningBalance,
  accountClosingBalance,
  findJournalEntry,
  trialBalanceRows,
};
