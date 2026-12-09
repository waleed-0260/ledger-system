const { prisma } = require("../db");
const repo = require("../repositories/dues.repo");

function toFilters(query) {
  return {
    traderId: query.trader_id,
    direction: query.direction,
    status: query.status,
    from: query.from,
    to: query.to,
    search: query.search || undefined,
    page: query.page ?? 1,
    limit: query.limit ?? 20,
  };
}

// A due is derived as "overdue" only when a due date has been set and passed.
function statusLabel(row) {
  if (row.status === "void") return "void";
  if (row.is_overdue) return "overdue";
  return row.status;
}

function normalizeSummary(row) {
  return {
    payable: row?.payable ?? "0.00",
    receivable: row?.receivable ?? "0.00",
    payable_count: row?.payable_count ?? 0,
    receivable_count: row?.receivable_count ?? 0,
  };
}

async function listDues(query) {
  const filters = toFilters(query);
  const [list, summary] = await Promise.all([
    repo.list(prisma, filters),
    repo.summary(prisma, filters),
  ]);

  return {
    data: list.rows.map((row) => ({
      ...row,
      status_label: statusLabel(row),
    })),
    page: filters.page,
    limit: filters.limit,
    total: list.total,
    summary: normalizeSummary(summary),
  };
}

async function duesSummary(query) {
  return normalizeSummary(await repo.summary(prisma, toFilters(query)));
}

module.exports = { listDues, duesSummary };
