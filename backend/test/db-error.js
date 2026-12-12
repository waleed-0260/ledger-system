// Shared by scripts/verify-ledger.js and the integration tests.
//
// expectDbError() proves that a database operation actually failed *and* that
// it failed for the reason we expect. A check that only proves "something
// threw" can pass because of a typo, a missing table, or a rollback sentinel,
// so this helper rejects a missing error, an empty error message, and a
// message that does not match the required pattern. It also prints the real
// Postgres/Prisma message so the output shows what was blocked.

function collectMessages(err, out, seen, depth) {
  if (err == null || depth > 6 || seen.has(err)) return;
  seen.add(err);

  const push = (value) => {
    if (typeof value === "string" && value.trim() !== "") {
      out.push(value.trim());
    }
  };

  if (typeof err === "string") {
    push(err);
    return;
  }

  // Prisma raw-query failures carry the real Postgres text in meta.message.
  if (err.meta && typeof err.meta === "object") {
    push(err.meta.message);
    for (const value of Object.values(err.meta)) push(value);
  }
  push(err.message);
  push(err.detail);
  push(err.hint);
  push(err.constraint);

  if (err.cause) {
    push(err.cause.message);
    collectMessages(err.cause, out, seen, depth + 1);
  }
}

function errorText(err) {
  const out = [];
  collectMessages(err, out, new Set(), 0);
  return out.join(" | ");
}

// Runs `promise`. Returns the error text when it rejects, or null when it
// resolves (i.e. nothing was blocked).
async function getDbErrorMessage(promise) {
  try {
    await promise;
    return null;
  } catch (err) {
    return errorText(err);
  }
}

async function expectDbError(promise, pattern, label = "database operation") {
  const text = await getDbErrorMessage(promise);

  if (text === null) {
    throw new Error(
      `${label}: expected a database error matching ${pattern}, but the operation succeeded (nothing was blocked)`
    );
  }
  if (text === "") {
    throw new Error(
      `${label}: the operation failed with an empty error message; cannot confirm it matches ${pattern}`
    );
  }

  const regex = pattern instanceof RegExp ? pattern : new RegExp(pattern);
  if (!regex.test(text)) {
    throw new Error(
      `${label}: database error did not match ${pattern}. Actual message: ${text}`
    );
  }

  console.log(`  [db blocked] ${label}: ${text}`);
  return text;
}

module.exports = { expectDbError, getDbErrorMessage, errorText };
