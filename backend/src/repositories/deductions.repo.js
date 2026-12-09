const TYPE_COLUMNS = `
  dt.id::text AS id,
  dt.name,
  dt.direction,
  dt.account_id::text AS account_id,
  a.code AS account_code,
  a.name AS account_name,
  dt.default_calc_method,
  dt.default_value::text AS default_value,
  dt.is_active,
  dt.created_at
`;

const TYPE_FROM = `
  deduction_types dt
  JOIN accounts a ON a.id = dt.account_id
`;

async function listTypes(db, { direction, active }) {
  const where = [];
  const params = [];

  if (direction) {
    params.push(direction);
    where.push(`dt.direction = $${params.length}`);
  }
  if (active !== undefined) {
    params.push(active);
    where.push(`dt.is_active = $${params.length}`);
  }

  const whereSql = where.length ? `WHERE ${where.join(" AND ")}` : "";

  return db.$queryRawUnsafe(
    `SELECT ${TYPE_COLUMNS}
       FROM ${TYPE_FROM}
       ${whereSql}
      ORDER BY dt.direction ASC, dt.name ASC, dt.id ASC`,
    ...params
  );
}

async function findType(db, id) {
  const rows = await db.$queryRawUnsafe(
    `SELECT ${TYPE_COLUMNS}
       FROM ${TYPE_FROM}
      WHERE dt.id = $1::bigint`,
    id
  );
  return rows[0] ?? null;
}

async function findTypeByNameDirection(db, name, direction) {
  const rows = await db.$queryRawUnsafe(
    `SELECT id::text AS id
       FROM deduction_types
      WHERE lower(name) = lower($1) AND direction = $2`,
    name,
    direction
  );
  return rows[0] ?? null;
}

async function insertType(db, {
  name,
  direction,
  account_id,
  default_calc_method,
  default_value,
}) {
  const rows = await db.$queryRawUnsafe(
    `INSERT INTO deduction_types
       (name, direction, account_id, default_calc_method, default_value)
     VALUES ($1, $2, $3::bigint, $4, $5::numeric)
     RETURNING id::text AS id`,
    name,
    direction,
    account_id,
    default_calc_method,
    default_value ?? null
  );
  return rows[0].id;
}

async function updateType(db, id, fields) {
  const set = [];
  const params = [];

  if (fields.name !== undefined) {
    params.push(fields.name);
    set.push(`name = $${params.length}`);
  }
  if (fields.account_id !== undefined) {
    params.push(fields.account_id);
    set.push(`account_id = $${params.length}::bigint`);
  }
  if (fields.default_calc_method !== undefined) {
    params.push(fields.default_calc_method);
    set.push(`default_calc_method = $${params.length}`);
  }
  if (fields.default_value !== undefined) {
    params.push(fields.default_value);
    set.push(`default_value = $${params.length}::numeric`);
  }
  if (fields.is_active !== undefined) {
    params.push(fields.is_active);
    set.push(`is_active = $${params.length}`);
  }

  params.push(id);
  const idIdx = params.length;

  await db.$executeRawUnsafe(
    `UPDATE deduction_types SET ${set.join(", ")} WHERE id = $${idIdx}::bigint`,
    ...params
  );
}

async function listAccounts(db) {
  return db.$queryRawUnsafe(
    `SELECT id::text AS id,
            code,
            name,
            type,
            is_system,
            is_active,
            created_at
       FROM accounts
      ORDER BY code ASC`
  );
}

async function findAccount(db, id) {
  const rows = await db.$queryRawUnsafe(
    `SELECT id::text AS id, code, name, type, is_active
       FROM accounts
      WHERE id = $1::bigint`,
    id
  );
  return rows[0] ?? null;
}

module.exports = {
  listTypes,
  findType,
  findTypeByNameDirection,
  insertType,
  updateType,
  listAccounts,
  findAccount,
};
