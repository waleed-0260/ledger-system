async function traderLedgerRows(db, traderId, { from, to }) {
  return db.$queryRawUnsafe(
    `SELECT trader_id::text AS trader_id,
            entry_date::text AS entry_date,
            entry_id::text AS entry_id,
            entry_no,
            line_id::text AS line_id,
            account_code,
            account_name,
            description,
            debit::text AS debit,
            credit::text AS credit,
            running_balance::text AS running_balance
       FROM v_trader_ledger
      WHERE trader_id = $1::bigint
        AND ($2::date IS NULL OR entry_date >= $2::date)
        AND ($3::date IS NULL OR entry_date <= $3::date)
      ORDER BY entry_date ASC, entry_id ASC, line_id ASC`,
    traderId,
    from ?? null,
    to ?? null
  );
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

async function generalLedgerRows(db, accountId, { from, to }) {
  return db.$queryRawUnsafe(
    `SELECT account_id::text AS account_id,
            account_code,
            account_name,
            account_type,
            entry_date::text AS entry_date,
            entry_id::text AS entry_id,
            entry_no,
            line_id::text AS line_id,
            description,
            debit::text AS debit,
            credit::text AS credit,
            running_debit_minus_credit::text AS running_debit_minus_credit
       FROM v_general_ledger
      WHERE account_id = $1::bigint
        AND ($2::date IS NULL OR entry_date >= $2::date)
        AND ($3::date IS NULL OR entry_date <= $3::date)
      ORDER BY entry_date ASC, entry_id ASC, line_id ASC`,
    accountId,
    from ?? null,
    to ?? null
  );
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
  traderLedgerRows,
  traderClosingBalance,
  generalLedgerRows,
  trialBalanceRows,
};
