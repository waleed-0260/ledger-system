const { asyncHandler } = require("../lib/async");
const { parse } = require("../lib/validate");
const { idSchema } = require("../schemas/common");
const {
  ledgerQuerySchema,
  trialBalanceQuerySchema,
} = require("../schemas/accounting");
const service = require("../services/accounting.service");

const traderLedger = asyncHandler(async (req, res) => {
  const id = parse(idSchema, req.params.id);
  const query = parse(ledgerQuerySchema, req.query);
  res.json(await service.traderLedger(id, query));
});

const accountLedger = asyncHandler(async (req, res) => {
  const accountId = parse(idSchema, req.params.accountId);
  const query = parse(ledgerQuerySchema, req.query);
  res.json(await service.accountLedger(accountId, query));
});

const journalEntry = asyncHandler(async (req, res) => {
  const entryId = parse(idSchema, req.params.entryId);
  res.json(await service.journalEntry(entryId));
});

const trialBalance = asyncHandler(async (req, res) => {
  const query = parse(trialBalanceQuerySchema, req.query);
  res.json(await service.trialBalance(query.as_of));
});

module.exports = { traderLedger, accountLedger, journalEntry, trialBalance };
