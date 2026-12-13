const { asyncHandler } = require("../lib/async");
const { parse } = require("../lib/validate");
const { getActor } = require("../db");
const service = require("../services/purchaserLedger.service");
const schemas = require("../schemas/purchasers");

const list = asyncHandler(async (req,res) => res.json(await service.list(parse(schemas.purchaserListSchema,req.query))));
const create = asyncHandler(async (req,res) => res.status(201).json(await service.create(parse(schemas.createPurchaserSchema,req.body),getActor(req))));
const get = asyncHandler(async (req,res) => res.json(await service.get(parse(schemas.idSchema,req.params.id))));
const statement = asyncHandler(async (req,res) => res.json(await service.statement(
  parse(schemas.idSchema,req.params.id),
  parse(schemas.purchaserStatementSchema,req.query)
)));
const receipt = asyncHandler(async (req,res) => res.json(await service.receipt(
  parse(schemas.idSchema,req.params.id),
  parse(schemas.receiptSchema,req.body),
  getActor(req)
)));
const adjustment = asyncHandler(async (req,res) => res.json(await service.adjustment(
  parse(schemas.idSchema,req.params.id),
  parse(schemas.adjustmentSchema,req.body),
  getActor(req)
)));
const returnRefund = asyncHandler(async (req,res) => res.json(await service.returnRefund(
  parse(schemas.idSchema,req.params.id),
  parse(schemas.returnRefundSchema,req.body),
  getActor(req)
)));
const outstanding = asyncHandler(async (_req,res) => res.json(await service.outstanding()));
const recalculate = asyncHandler(async (req,res) => res.json(await service.recalculate(getActor(req))));

module.exports = { list,create,get,statement,receipt,adjustment,returnRefund,outstanding,recalculate };