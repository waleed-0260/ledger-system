const Decimal = require("decimal.js");
const { prisma } = require("../db");
const repo = require("../repositories/cashbook.repo");
const { badRequest } = require("../lib/errors");

async function cashBook({ from, to, view, page, limit }) {
  if (from && to && from > to) {
    throw badRequest("from cannot be after to");
  }

  const opening = await repo.openingBalance(prisma, from);

  if (view === "lines") {
    const pageData = await repo.linesPage(prisma, { from, to, page, limit });
    const closing = new Decimal(opening)
      .plus(pageData.totals.cash_in)
      .minus(pageData.totals.cash_out)
      .toFixed(2);

    return {
      from: from ?? null,
      to: to ?? null,
      view,
      page,
      limit,
      opening_balance: opening,
      closing_balance: closing,
      totals: pageData.totals,
      rows: pageData.rows,
      total: pageData.total,
    };
  }

  const rows = await repo.dailyRows(prisma, { from, to });
  let cashIn = new Decimal(0);
  let cashOut = new Decimal(0);
  for (const row of rows) {
    cashIn = cashIn.plus(row.cash_in);
    cashOut = cashOut.plus(row.cash_out);
  }

  const closing =
    rows.length > 0 ? rows[rows.length - 1].closing_balance : opening;

  return {
    from: from ?? null,
    to: to ?? null,
    view: "daily",
    page: 1,
    limit: rows.length || 1,
    opening_balance: opening,
    closing_balance: closing,
    totals: {
      cash_in: cashIn.toFixed(2),
      cash_out: cashOut.toFixed(2),
    },
    rows,
    total: rows.length,
  };
}

module.exports = { cashBook };
