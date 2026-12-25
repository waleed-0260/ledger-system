const { dateSchema } = require("../schemas/common");
const { asyncHandler } = require("../lib/async");
const { parse } = require("../lib/validate");
const { getActor } = require("../db");
const {
  reportSettingsSchema,
  dailySalesQuerySchema,
} = require("../schemas/reports");
const { dateRangeQuerySchema } = require("../schemas/accounting");
const service = require("../services/reports.service");

const getSettings = asyncHandler(async (_req, res) => {
  res.json(await service.getSettings());
});

const updateSettings = asyncHandler(async (req, res) => {
  const body = parse(reportSettingsSchema, req.body);
  res.json(await service.updateSettings(body, getActor(req)));
});

const dailySales = asyncHandler(async (req, res) => {
  const query = parse(dailySalesQuerySchema, req.query);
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

const reconciliation = asyncHandler(async (req, res) => {
  res.json(await service.reconciliation({ to: parse(dateSchema.optional(), req.query.to) }));
});

module.exports = {
  reconciliation,
  getSettings,
  updateSettings,
  dailySales,
  vehicleExpenseSaafi,
  dailyCash,
};
