// Global business transaction history built from the append-only audit log.
// Each audit row is linked back to its bill and/or journal entry so the UI can
// reference the original document.
const BASE_CTE = `
WITH base AS (
  SELECT a.id,
         a.created_at,
         a.entity_type,
         a.action,
         a.entity_id,
         a.actor_id,
         a.old_data,
         a.new_data,
         CASE
           WHEN a.entity_type = 'bill' THEN a.entity_id
           WHEN a.entity_type IN ('bill_item', 'bill_deduction', 'payment')
             THEN COALESCE(
                    NULLIF(a.new_data->>'bill_id', '')::bigint,
                    NULLIF(a.old_data->>'bill_id', '')::bigint
                  )
           WHEN a.entity_type = 'journal_entry'
             THEN (SELECT je.source_id
                     FROM journal_entries je
                    WHERE je.id = a.entity_id
                      AND je.source_type = 'bill')
           ELSE NULL
         END AS bill_id,
         CASE WHEN a.entity_type = 'journal_entry' THEN a.entity_id END AS journal_entry_id,
         CASE WHEN a.entity_type = 'trader' THEN a.entity_id END AS trader_entity_id,
         NULLIF(a.new_data->'entry'->>'description', '') AS journal_description,
         NULLIF(a.new_data->>'reason', '') AS reason
    FROM audit_log a
),
enriched AS (
  SELECT b.*,
         bd.bill_no,
         bd.bill_date,
         bd.trader_id AS bill_trader_id,
         bd.gross_amount,
         bd.net_amount,
         bd.status AS bill_status,
         je.entry_no
    FROM base b
    LEFT JOIN bills bd ON bd.id = b.bill_id
    LEFT JOIN journal_entries je ON je.id = b.journal_entry_id
)
`;

function buildWhere(filters) {
  const params = [];
  const conditions = [];

  if (filters.from) {
    params.push(filters.from);
    conditions.push(`e.created_at >= $${params.length}::date`);
  }
  if (filters.to) {
    params.push(filters.to);
    conditions.push(`e.created_at < ($${params.length}::date + INTERVAL '1 day')`);
  }
  if (filters.traderId) {
    params.push(filters.traderId);
    conditions.push(
      `COALESCE(e.bill_trader_id, e.trader_entity_id) = $${params.length}::bigint`
    );
  }
  if (filters.entityType) {
    params.push(filters.entityType);
    conditions.push(`e.entity_type = $${params.length}`);
  }
  if (filters.action) {
    params.push(filters.action);
    conditions.push(`e.action = $${params.length}`);
  }
  if (filters.search) {
    params.push(`%${filters.search}%`);
    const term = `$${params.length}`;
    conditions.push(
      `(COALESCE(e.bill_no, '') ILIKE ${term}
        OR COALESCE(e.entry_no, '') ILIKE ${term}
        OR COALESCE(t.name, '') ILIKE ${term})`
    );
  }

  return {
    params,
    where: conditions.length ? `WHERE ${conditions.join(" AND ")}` : "",
  };
}

const TRADER_JOIN =
  "LEFT JOIN traders t ON t.id = COALESCE(e.bill_trader_id, e.trader_entity_id)";

async function list(db, filters) {
  const { params, where } = buildWhere(filters);
  const offset = (filters.page - 1) * filters.limit;

  const countRows = await db.$queryRawUnsafe(
    `${BASE_CTE}
     SELECT COUNT(*)::int AS total
       FROM enriched e
       ${TRADER_JOIN}
       ${where}`,
    ...params
  );

  const rows = await db.$queryRawUnsafe(
    `${BASE_CTE}
     SELECT e.id::text AS id,
            e.created_at,
            e.entity_type,
            e.action,
            e.entity_id::text AS entity_id,
            e.bill_id::text AS bill_id,
            e.bill_no,
            e.bill_date::text AS bill_date,
            e.journal_entry_id::text AS journal_entry_id,
            e.entry_no,
            COALESCE(e.bill_trader_id, e.trader_entity_id)::text AS trader_id,
            t.trader_code AS trader_code,
            t.name AS trader_name,
            e.gross_amount::text AS gross_amount,
            e.net_amount::text AS net_amount,
            e.bill_status,
            e.journal_description,
            e.reason,
            e.actor_id::text AS actor_id
       FROM enriched e
       ${TRADER_JOIN}
       ${where}
      ORDER BY e.created_at DESC, e.id DESC
      LIMIT $${params.length + 1}::int OFFSET $${params.length + 2}::int`,
    ...params,
    filters.limit,
    offset
  );

  return { rows, total: countRows[0]?.total ?? 0 };
}

module.exports = { list };
