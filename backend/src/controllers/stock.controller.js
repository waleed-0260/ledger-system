const { asyncHandler } = require("../lib/async");
const { parse } = require("../lib/validate");
const { getActor } = require("../db");
const { idSchema } = require("../schemas/common");
const schemas = require("../schemas/stock");
const service = require("../services/stock.service");

const units = asyncHandler(async (_req, res) => {
  res.json(await service.listUnits());
});

const listProducts = asyncHandler(async (req, res) => {
  res.json(await service.listProducts(parse(schemas.stockListSchema, req.query)));
});

const createProduct = asyncHandler(async (req, res) => {
  res.status(201).json(
    await service.createProduct(parse(schemas.productSchema, req.body), getActor(req))
  );
});

const getSettings = asyncHandler(async (_req, res) => {
  res.json(await service.getStockSetting());
});

const updateSettings = asyncHandler(async (req, res) => {
  const body = parse(schemas.stockSettingSchema, req.body);
  res.json(await service.updateStockSetting(body.allow_negative_stock, getActor(req)));
});

const productLedger = asyncHandler(async (req, res) => {
  const productId = parse(idSchema, req.params.id);
  const query = parse(schemas.stockLedgerSchema, req.query);
  res.json(await service.getProductLedger(productId, query));
});

const createReceiving = asyncHandler(async (req, res) => {
  res.status(201).json(
    await service.createReceiving(parse(schemas.receivingSchema, req.body), getActor(req))
  );
});

const createAdjustment = asyncHandler(async (req, res) => {
  res.status(201).json(
    await service.createAdjustment(parse(schemas.adjustmentSchema, req.body), getActor(req))
  );
});

module.exports = {
  units,
  listProducts,
  createProduct,
  getSettings,
  updateSettings,
  productLedger,
  createReceiving,
  createAdjustment,
};
