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

function debitCreditMessage(balance) {
  const value = new Decimal(String(balance ?? 0));
  if (value.isZero()) return "Zero balance";
  return value.isPositive() ? "Debit balance" : "Credit balance";
}

async function traderLedger(traderId, { from, to, search, page, limit }) {
  const trader = await tradersRepo.findById(prisma, traderId);
  if (!trader) throw notFound("trader not found");

  const [pageData, opening, closing] = await Promise.all([
    repo.traderLedgerPage(prisma, traderId, { from, to, search, page, limit }),
    repo.traderOpeningBalance(prisma, traderId, from),
    repo.traderClosingBalance(prisma, traderId, to),
  ]);

  return {
    trader,
    from: from ?? null,
    to: to ?? null,
    search: search || null,
    page,
    limit,
    rows: pageData.rows,
    total: pageData.total,
    totals: pageData.totals,
    opening_balance: opening,
    closing_balance: closing,
    message: balanceMessage(closing),
  };
}

async function accountLedger(accountId, { from, to, search, page, limit }) {
  const account = await deductionsRepo.findAccount(prisma, accountId);
  if (!account) throw notFound("account not found");

  const [pageData, opening, closing] = await Promise.all([
    repo.generalLedgerPage(prisma, accountId, { from, to, search, page, limit }),
    repo.accountOpeningBalance(prisma, accountId, from),
    repo.accountClosingBalance(prisma, accountId, to),
  ]);

  return {
    account,
    from: from ?? null,
    to: to ?? null,
    search: search || null,
    page,
    limit,
    rows: pageData.rows,
    total: pageData.total,
    totals: pageData.totals,
    opening_balance: opening,
    closing_balance: closing,
    message: debitCreditMessage(closing),
  };
}

async function journalEntry(entryId) {
  const entry = await repo.findJournalEntry(prisma, entryId);
  if (!entry) throw notFound("journal entry not found");
  return entry;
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

module.exports = { traderLedger, accountLedger, journalEntry, trialBalance };
