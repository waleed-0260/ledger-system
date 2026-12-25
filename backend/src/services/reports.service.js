const { sixDays, reconcile } = require("./reports/reconciliation");
const { prisma } = require("../db");
const repo = require("../repositories/reports.repo");
const { badRequest } = require("../lib/errors");
const { writeAudit } = require("../lib/audit");
const { parseDateRange } = require("./reports/dateRange");
const { buildDailySalesReport } = require("./reports/dailySalesReport");

const READ_OPTIONS = {
  isolationLevel: "RepeatableRead",
  maxWait: 10000,
  timeout: 30000,
};

function validateRange({ from, to }) {
  if (from && to && from > to) {
    throw badRequest("from cannot be after to");
  }
}

async function dailySales(query) {
  const range = parseDateRange(
    query.date
      ? { from: query.date, to: query.date }
      : { from: query.from, to: query.to }
  );
  return prisma.$transaction(async (tx) => {
    const records = await repo.dailySales(tx, range);
    return buildDailySalesReport(records, range);
  }, READ_OPTIONS);
}

async function vehicleExpenseSaafi(query) {
  validateRange(query);
  return prisma.$transaction(
    (tx) => repo.vehicleExpenseSaafi(tx, query),
    READ_OPTIONS
  );
}

async function dailyCash(query) {
  validateRange(query);
  return prisma.$transaction(
    (tx) => repo.dailyCash(tx, query),
    READ_OPTIONS
  );
}

async function getSettings() {
  return repo.getSettings(prisma);
}

async function updateSettings({ cycle_start_weekday }, actorId) {
  return prisma.$transaction(async (tx) => {
    const previous = await repo.getSettings(tx);
    const updated = await repo.updateCycleStartWeekday(tx, cycle_start_weekday);
    await writeAudit(tx, {
      entityType: "report_setting",
      entityId: 1,
      action: "update",
      oldData: previous,
      newData: updated,
      actorId,
    });
    return updated;
  }, READ_OPTIONS);
}

async function reconciliation({ to }) {
  const range = sixDays(to);
  return prisma.$transaction(async tx => {
    const cash = await repo.dailyCash(tx, range);
    const activity = await repo.reconciliationRows(tx, range);
    return reconcile(range, cash, activity);
  }, READ_OPTIONS);
}

module.exports = {
  reconciliation,
  dailySales,
  vehicleExpenseSaafi,
  dailyCash,
  getSettings,
  updateSettings,
};
