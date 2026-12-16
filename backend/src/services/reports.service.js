const { prisma } = require("../db");
const repo = require("../repositories/reports.repo");
const { badRequest } = require("../lib/errors");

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
  validateRange(query);
  return prisma.$transaction(
    (tx) => repo.dailySales(tx, query),
    READ_OPTIONS
  );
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

module.exports = { dailySales, vehicleExpenseSaafi, dailyCash };
