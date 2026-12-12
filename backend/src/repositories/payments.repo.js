const PAYMENT_COLUMNS = `
  p.id::text AS id,
  p.payment_no,
  p.idempotency_key,
  p.bill_id::text AS bill_id,
  b.bill_no,
  p.trader_id::text AS trader_id,
  t.name AS trader_name,
  t.marka AS trader_marka,
  p.direction,
  p.payment_date::text AS payment_date,
  p.amount::text AS amount,
  p.method,
  p.reference,
  p.note,
  p.status,
  p.reversed_at,
  p.reverse_reason,
  p.created_by::text AS created_by,
  p.created_at,
  p.updated_at
`;

const PAYMENT_FROM = `
  payments p
  JOIN bills   b ON b.id = p.bill_id
  JOIN traders t ON t.id = p.trader_id
`;

const DUE_RETURNING = `
  id::text AS id,
  bill_id::text AS bill_id,
  trader_id::text AS trader_id,
  direction,
  original_amount::text AS original_amount,
  paid_amount::text AS paid_amount,
  outstanding_amount::text AS outstanding_amount,
  status,
  due_date::text AS due_date,
  created_at,
  updated_at
`;

async function findById(db, id) {
  const rows = await db.$queryRawUnsafe(
    `SELECT ${PAYMENT_COLUMNS} FROM ${PAYMENT_FROM} WHERE p.id = $1::bigint`,
    id
  );
  return rows[0] ?? null;
}

async function findByIdempotencyKey(db, key) {
  const rows = await db.$queryRawUnsafe(
    `SELECT ${PAYMENT_COLUMNS}
       FROM ${PAYMENT_FROM}
      WHERE p.idempotency_key = $1`,
    key
  );
  return rows[0] ?? null;
}

async function listByBill(db, billId) {
  return db.$queryRawUnsafe(
    `SELECT ${PAYMENT_COLUMNS}
       FROM ${PAYMENT_FROM}
      WHERE p.bill_id = $1::bigint
      ORDER BY p.created_at DESC, p.id DESC`,
    billId
  );
}

// Row lock on the payment only. Callers already hold the bill and due locks
// (lock order: bill -> dues -> payment) so this cannot deadlock with them.
async function findForUpdate(db, id) {
  const rows = await db.$queryRawUnsafe(
    `SELECT p.id::text AS id,
            p.payment_no,
            p.bill_id::text AS bill_id,
            p.trader_id::text AS trader_id,
            p.direction,
            p.payment_date::text AS payment_date,
            p.amount::text AS amount,
            p.status
       FROM payments p
      WHERE p.id = $1::bigint
      FOR UPDATE OF p`,
    id
  );
  return rows[0] ?? null;
}

async function insert(
  db,
  {
    idempotency_key,
    bill_id,
    trader_id,
    direction,
    payment_date,
    amount,
    method,
    reference,
    note,
    created_by,
  }
) {
  const rows = await db.$queryRawUnsafe(
    `INSERT INTO payments
       (idempotency_key, bill_id, trader_id, direction, payment_date, amount, method, reference, note, created_by)
     VALUES ($1, $2::bigint, $3::bigint, $4, $5::date, $6::numeric, $7, $8, $9, $10::bigint)
     RETURNING id::text AS id`,
    idempotency_key,
    bill_id,
    trader_id,
    direction,
    payment_date,
    amount,
    method,
    reference ?? null,
    note ?? null,
    created_by ?? null
  );
  return rows[0].id;
}

async function addToDues(db, billId, amount) {
  const rows = await db.$queryRawUnsafe(
    `UPDATE bill_dues
        SET paid_amount = paid_amount + $2::numeric,
            status = CASE
                       WHEN paid_amount + $2::numeric = original_amount THEN 'settled'
                       ELSE 'partial'
                     END,
            updated_at = now()
      WHERE bill_id = $1::bigint
      RETURNING ${DUE_RETURNING}`,
    billId,
    amount
  );
  return rows[0] ?? null;
}

async function subtractFromDues(db, billId, amount) {
  const rows = await db.$queryRawUnsafe(
    `UPDATE bill_dues
        SET paid_amount = paid_amount - $2::numeric,
            status = CASE
                       WHEN paid_amount - $2::numeric = 0 THEN 'open'
                       ELSE 'partial'
                     END,
            updated_at = now()
      WHERE bill_id = $1::bigint
      RETURNING ${DUE_RETURNING}`,
    billId,
    amount
  );
  return rows[0] ?? null;
}

async function setReversed(db, id, reason) {
  const rows = await db.$queryRawUnsafe(
    `UPDATE payments
        SET status = 'reversed',
            reversed_at = now(),
            reverse_reason = $2,
            updated_at = now()
      WHERE id = $1::bigint
      RETURNING id::text AS id`,
    id,
    reason
  );
  return rows[0]?.id ?? null;
}

async function updateDueDate(db, billId, dueDate) {
  await db.$executeRawUnsafe(
    `UPDATE bill_dues
        SET due_date = $2::date,
            updated_at = now()
      WHERE bill_id = $1::bigint`,
    billId,
    dueDate ?? null
  );
}

async function findPostEntryId(db, paymentId) {
  const rows = await db.$queryRawUnsafe(
    `SELECT id::text AS id
       FROM journal_entries
      WHERE source_type = 'payment' AND source_id = $1::bigint AND kind = 'post'`,
    paymentId
  );
  return rows[0]?.id ?? null;
}

module.exports = {
  findById,
  findByIdempotencyKey,
  listByBill,
  findForUpdate,
  insert,
  addToDues,
  subtractFromDues,
  setReversed,
  updateDueDate,
  findPostEntryId,
};
