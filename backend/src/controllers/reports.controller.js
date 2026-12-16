const { asyncHandler } = require("../lib/async");
const { parse } = require("../lib/validate");
const { dateRangeQuerySchema } = require("../schemas/accounting");
const service = require("../services/reports.service");

const dailySales = asyncHandler(async (req, res) => {
  const query = parse(dateRangeQuerySchema, req.query);
  res.json(await service.dailySales(query));
});

const vehicleExpenseSaafi = asyncHandler(async (req, res) => {
  const query = parse(dateRangeQuerySchema, req.query);
  res.json(await service.vehicleExpenseSaafi(query));
});

const dailyCash = asyncHandler(async (req, res) => {
  const query = parse(dateRangeQuerySchema, req.query);
  res.json(await service.dailyCash(query));
});

module.exports = { dailySales, vehicleExpenseSaafi, dailyCash };
