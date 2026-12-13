const { asyncHandler } = require("../lib/async");
const { parse } = require("../lib/validate");
const { getActor } = require("../db");
const service = require("../services/expenseLedger.service");
const {
  manualExpenseSchema,
  expenseListQuerySchema,
  expenseDailyQuerySchema,
} = require("../schemas/expenses");

const dailySummary = asyncHandler(async (req, res) => {
  const query = parse(expenseDailyQuerySchema, req.query);
  res.json(await service.dailySummary(query));
});

const list = asyncHandler(async (req, res) => {
  const query = parse(expenseListQuerySchema, req.query);
  res.json(await service.listEntries(query));
});

const createManual = asyncHandler(async (req, res) => {
  const body = parse(manualExpenseSchema, req.body);
  res.status(201).json(await service.createManual(body, getActor(req)));
});

const recalculate = asyncHandler(async (req, res) => {
  res.json(await service.recalculate(getActor(req)));
});

module.exports = { dailySummary, list, createManual, recalculate };
