const Decimal = require("decimal.js");
const { prisma } = require("../db");
const repo = require("../repositories/accounting.repo");
const tradersRepo = require("../repositories/traders.repo");
const deductionsRepo = require("../repositories/deductions.repo");
const { notFound } = require("../lib/errors");

function balanceMessage(balance) {
  const value = new Decimal(String(balance ?? 0));
  if (value.isZero()) return "Settled";
  if (value.isPositive()) return "Business owes trader";
  return "Trader owes business";
}

async function traderLedger(traderId, { from, to }) {
  const trader = await tradersRepo.findById(prisma, traderId);
  if (!trader) throw notFound("trader not found");

  const rows = await repo.traderLedgerRows(prisma, traderId, { from, to });
  const closing = await repo.traderClosingBalance(prisma, traderId, to);

  return {
    trader,
    from: from ?? null,
    to: to ?? null,
    rows,
    closing_balance: closing,
    message: balanceMessage(closing),
  };
}

async function accountLedger(accountId, { from, to }) {
  const account = await deductionsRepo.findAccount(prisma, accountId);
  if (!account) throw notFound("account not found");

  const rows = await repo.generalLedgerRows(prisma, accountId, { from, to });

  return {
    account,
    from: from ?? null,
    to: to ?? null,
    rows,
  };
}

async function trialBalance(asOf) {
  const rows = await repo.trialBalanceRows(prisma, asOf);

  let totalDebit = new Decimal(0);
  let totalCredit = new Decimal(0);
  for (const row of rows) {
    totalDebit = totalDebit.plus(row.total_debit);
    totalCredit = totalCredit.plus(row.total_credit);
  }

  return {
    as_of: asOf ?? null,
    rows,
    totals: {
      debit: totalDebit.toFixed(2),
      credit: totalCredit.toFixed(2),
    },
    balanced: totalDebit.equals(totalCredit),
  };
}

module.exports = { traderLedger, accountLedger, trialBalance };
